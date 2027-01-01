// Configuration de la caisse : fusion avec les valeurs par défaut et validation
// avant enregistrement (Paramètres, réservés à la DG).
import { CONFIG_DEFAUT, ROLES } from "./config-defaut.js";
import { SITES } from "../sites.js";
import { SEUIL_SOLDE_DEFAUT } from "./solde.js";
import { PLAFOND_FRAIS_DEFAUT } from "./montants.js";
import { TYPES_FINANCE, SERVICE_FINANCE, estTypeFinance } from "./finance.js";

// Prestation de service : rapport d'évolution du 15/10/2026 (ajoutée aux configurations déjà enregistrées)
const TYPES_IMPOSES = ["salaire", "heures_sup", "repas", "avance", "pret", "sante", "transport_admin", "prestation"];
// Salaire : RAF puis Direction (Mme Koné ne valide plus aucune demande, décision du 12/10/2026)
export const CIRCUIT_SALAIRE = [{ role: "RAF" }, { role: "DG" }];
// Rations et transport du personnel (cahier SAF, point 7) : valideur N1 (TRAORE IBRAHIMA), puis RAF, puis Direction
export const CIRCUIT_TRANSPORT_RATION = [{ role: "N1", niveau: "N1" }, { role: "RAF" }, { role: "DG" }];
// Frais de route (demande du SAF du 26/10/2026) : même premier valideur N1 (TRAORE IBRAHIMA)
// Prestations de service (David, 10/11/2026) : TRAORE IBRAHIMA (responsable opérations, N1) puis la RAF, plus Boris en 1er valideur
// Rations et transport des chauffeurs (rectification de la Direction du 30/11/2026, annule la v366) : M. TRAORE IBRAHIMA
// (N1) reste valideur n° 1 ; Mme SORO (YTE FATIMAH KPILE, responsable RH, qui tient le planning des chauffeurs) est
// valideur n° 2 pour vérifier le planning et la présence sur site ; puis RAF, puis Direction.
export const VALIDEUR_RH_RATIONS = "YTE FATIMAH KPILE";
export const CIRCUIT_RATION = [{ role: "N1", niveau: "N1" }, { role: "SUP", nom: VALIDEUR_RH_RATIONS, niveau: "RH" }, { role: "RAF" }, { role: "DG" }];
const TYPES_CIRCUIT_RH = ["ration", "transport"];
const TYPES_CIRCUIT_N1 = ["route", "prestation"];
// Carburant du service Opération (même rectification : le N1 valide toutes les demandes de paiement des opérations) :
// N1 → RAF → Direction ; le carburant des autres services garde le circuit par palier (circuit.js).
export const TYPES_N1_OPERATION = ["carburant"];
/** Circuit imposé d'un type (ou rien) */
// Transport / ration du personnel administratif (demande du SAF du 13/10/2026) : RAF puis Direction, sans le N1
const circuitImpose = (k) => (k === "salaire" || k === "transport_admin" ? CIRCUIT_SALAIRE
  : TYPES_CIRCUIT_RH.includes(k) ? CIRCUIT_RATION
  : TYPES_CIRCUIT_N1.includes(k) ? CIRCUIT_TRANSPORT_RATION : null);

const LISTES = ["seuils", "services", "types", "modes", "modeles", "catalogue", "pneuDims", "pneuMarques", "postesRation", "postesHse", "destinatairesRepetition"];

/** Configuration complète : valeurs enregistrées, complétées par les valeurs par défaut */
export function fusionnerConfig(enregistree) {
  const c = { ...JSON.parse(JSON.stringify(CONFIG_DEFAUT)), ...(enregistree || {}) };
  for (const k of LISTES) {
    if (!Array.isArray(c[k]) || (!c[k].length && CONFIG_DEFAUT[k]?.length)) c[k] = JSON.parse(JSON.stringify(CONFIG_DEFAUT[k] || []));
  }
  if (typeof c.depot !== "string" || !c.depot.trim()) c.depot = CONFIG_DEFAUT.depot;
  // Sites : liste commune à la Maintenance et à la Caisse (functions/shared/sites.js)
  c.sites = [...SITES];
  if (!(Number(c.seuilSolde) >= 0)) c.seuilSolde = SEUIL_SOLDE_DEFAUT;
  // v638 : plafond des frais Wave par envoi (reçu Wave du 01/01/2027 : 5 000 F)
  if (!(Number(c.fraisPlafond) >= 0)) c.fraisPlafond = PLAFOND_FRAIS_DEFAUT;
  // Types demandés par la Direction (octobre 2026) : ajoutés avant « Autre » s'ils manquent ;
  // le salaire suit toujours le circuit RAF → DG, dans cet ordre.
  for (const t of CONFIG_DEFAUT.types.filter((x) => TYPES_IMPOSES.includes(x.k))) {
    if (!c.types.some((x) => x.k === t.k)) c.types = [...c.types.slice(0, -1), JSON.parse(JSON.stringify(t)), c.types[c.types.length - 1]];
  }
  // Paiements du service financier (22/12/2026) : types ajoutés avant « Autre », toujours au service Comptabilité
  for (const t of TYPES_FINANCE) {
    if (!c.types.some((x) => x.k === t.k)) c.types = [...c.types.slice(0, -1), { ...t }, c.types[c.types.length - 1]];
  }
  c.types = c.types.map((t) => (estTypeFinance(t.k) ? { ...t, service: SERVICE_FINANCE } : t));
  if (!c.services.some((x) => x.nom === SERVICE_FINANCE)) c.services = [...c.services, { nom: SERVICE_FINANCE, prealable: false, role: "RAF" }];
  c.types = c.types.map((t) => (circuitImpose(t.k) ? { ...t, circuit: circuitImpose(t.k) } : t));
  // Prêt et avance séparés (propositions du 15/12/2026) : l'ancien type « Prêt / avance sur salaire » devient l'avance
  c.types = c.types.map((t) => (t.k === "avance" && /pr[eê]t/i.test(t.nom || "") ? { ...t, nom: "Avance sur salaire" } : t));
  // Rations : aucun justificatif (Mme SOULAMA, 16/12/2026 ; remplace la photo imposée d'octobre 2026)
  c.types = c.types.map((t) => (t.k === "ration" ? { ...t, photo: false } : t));
  // Chèque : mode de paiement demandé par la Direction (octobre 2026), ajouté s'il manque
  if (!c.modes.some((m) => /ch[eè]que/i.test(m))) c.modes = [...c.modes, "Chèque"];
  return c;
}

const texte = (s) => String(s ?? "").trim();
const listeTextes = (l) => [...new Set((Array.isArray(l) ? l : []).map(texte).filter(Boolean))];

/**
 * Nettoie et vérifie une configuration saisie.
 * @returns {{ config: object, erreurs: string[] }}
 */
export function validerConfig(saisie) {
  const erreurs = [];
  const c = saisie || {};
  const seuilSolde = c.seuilSolde === undefined || c.seuilSolde === "" ? SEUIL_SOLDE_DEFAUT : Math.round(Number(c.seuilSolde));
  if (!(seuilSolde >= 0)) erreurs.push("Seuil d'alerte du solde : montant positif.");
  const fraisPct = Number(c.fraisPct);
  if (!(fraisPct >= 0 && fraisPct <= 10)) erreurs.push("Frais de transfert : entre 0 et 10 %.");
  const fraisPlafond = c.fraisPlafond === undefined || c.fraisPlafond === "" ? PLAFOND_FRAIS_DEFAUT : Math.round(Number(c.fraisPlafond));
  if (!(fraisPlafond >= 0)) erreurs.push("Plafond des frais Wave : montant positif (0 = pas de plafond).");

  const seuils = (Array.isArray(c.seuils) ? c.seuils : []).map((s, i) => ({
    nom: texte(s.nom) || `Palier ${i + 1}`,
    max: s.max === null || s.max === "" || s.max === undefined ? null : Math.round(Number(s.max)),
    mode: s.mode === "tous" ? "tous" : "un",
    roles: (s.roles || []).filter((r) => ROLES[r]),
    photo: !!s.photo,
  }));
  if (!seuils.length) erreurs.push("Au moins un palier.");
  seuils.forEach((s, i) => {
    const dernier = i === seuils.length - 1;
    if (dernier && s.max !== null) erreurs.push(`${s.nom} : le dernier palier doit être sans plafond.`);
    if (!dernier && !(s.max > 0)) erreurs.push(`${s.nom} : plafond manquant.`);
    if (i > 0 && !dernier && seuils[i - 1].max !== null && s.max <= seuils[i - 1].max) {
      erreurs.push(`${s.nom} : le plafond doit dépasser celui du palier précédent.`);
    }
    if (!s.roles.length) erreurs.push(`${s.nom} : au moins un rôle validateur.`);
  });

  const services = (Array.isArray(c.services) ? c.services : [])
    .map((s) => ({ nom: texte(s.nom), prealable: !!s.prealable, role: ROLES[s.role] ? s.role : "DG" }))
    .filter((s) => s.nom);
  if (!services.length) erreurs.push("Au moins un service.");

  const types = (Array.isArray(c.types) ? c.types : [])
    .map((t) => ({
      k: texte(t.k), nom: texte(t.nom), icon: texte(t.icon) || "dots",
      service: services.some((s) => s.nom === t.service) ? t.service : services[0]?.nom || "",
      poste: texte(t.poste), photo: !!t.photo && texte(t.k) !== "ration", camion: !!t.camion,
      ...(circuitImpose(texte(t.k)) ? { circuit: circuitImpose(texte(t.k)) } : {}),
    }))
    .filter((t) => t.k && t.nom);
  if (!types.length) erreurs.push("Au moins un type de dépense.");
  if (new Set(types.map((t) => t.k)).size !== types.length) erreurs.push("Deux types de dépense ont le même code.");

  const catalogue = (Array.isArray(c.catalogue) ? c.catalogue : [])
    .map((f) => ({ fam: texte(f.fam), pieces: listeTextes(f.pieces) }))
    .filter((f) => f.fam);

  const config = {
    fraisPct, fraisPlafond, dgPartout: !!c.dgPartout, seuilSolde, seuils, services, types,
    sites: [...SITES], modes: listeTextes(c.modes), modeles: listeTextes(c.modeles),
    catalogue, depot: texte(c.depot), pneuDims: listeTextes(c.pneuDims), pneuMarques: listeTextes(c.pneuMarques),
    destinatairesRepetition: listeTextes(c.destinatairesRepetition).map((x) => x.toUpperCase()),
    postesRation: listeTextes(c.postesRation).filter((x) => !/^autre/i.test(x)).length
      ? listeTextes(c.postesRation).filter((x) => !/^autre/i.test(x)) : [...CONFIG_DEFAUT.postesRation],
    postesHse: listeTextes(c.postesHse).length ? listeTextes(c.postesHse) : [...CONFIG_DEFAUT.postesHse],
    equipe: [],
  };
  if (!config.modes.length) erreurs.push("Au moins un mode de paiement.");
  if (!config.depot) erreurs.push("Nom du dépôt manquant.");
  return { config, erreurs };
}
