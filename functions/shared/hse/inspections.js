// =============================================================
// Module HSE — inspection quotidienne des véhicules (Mme SOULAMA, 13/12/2026 : fiche « Inspection Equipment Camion
// Benne » à remplir par le HSE pour chaque camion, chaque jour ; à la fin, le HSE dit s'il accepte, oui ou non, que le
// véhicule travaille ; tout véhicule enregistré sur un site par le superviseur ou pointé par un chauffeur doit être inspecté).
// Réponses du 13/12/2026 : chaque jour ; tous les comptes HSE ; même grille pour tous les camions et engins (« non
// concerné » pour un point sans objet) ; un refus du HSE ne bloque le véhicule qu'après validation de la Direction.
// Logique pure, partagée par l'application et les Cloud Functions (functions/hse-inspections.js).
//
//   hse_inspections/{id} { date, site, immat, cle, chauffeur, poste (jour | nuit), compteur, unite, dommage, dommageTexte,
//                          notes { item: G | B | CO | NA }, commentaires { item: texte }, resultat (A–E), travail (bool),
//                          observations, score { points, conformes, nc, pourcent }, statut, par, at,
//                          decision { at, par, motif } | null, histo [] }
//   hse_blocages/{cle}   { cle, immat, site, actif, inspection, depuis, par, motif, leve { at, par, motif, inspection } }
// =============================================================
import { VALIDEUR_HSE } from "../caisse/circuit.js";

/** Grille de la fiche papier, dans son ordre (« Gantes » de la fiche = jantes) */
export const GROUPES_INSPECTION = [
  { k: "acces_benne", libelle: "Accès benne", items: [["poignees_benne", "Poignées"], ["marche_pieds_benne", "Marche-pieds"]] },
  { k: "divers", libelle: "Divers", items: [["extincteur", "Extincteur"], ["kit_antipollution", "Kit anti-pollution"], ["num_identifiant", "Numéro d'identifiant"], ["qualif_operateur", "Qualifications de l'opérateur"]] },
  { k: "documentation", libelle: "Documentation", items: [["mode_emploi", "Mode d'emploi"], ["carnet_entretien", "Carnet d'entretien"], ["dossier_inspection", "Dossier d'inspection"]] },
  { k: "cabine", libelle: "Cabine", items: [["siege", "Siège"], ["ceinture", "Ceinture de sécurité"], ["appareils_electroniques", "Appareils électroniques"], ["pictogrammes", "Pictogrammes / signalétique"], ["poignees_cabine", "Poignées"], ["pedales", "Pédales"], ["pare_brise", "Pare-brise / essuie-glace"], ["retroviseurs", "Rétroviseurs"]] },
  { k: "moteur", libelle: "Moteur", items: [["echappement", "Échappement"], ["capot", "Capot"], ["batteries", "Batteries et fixation"], ["flexibles_moteur", "Flexibles hydrauliques"], ["niveaux", "Niveau des liquides (huile, refroidissement)"], ["fuites", "Fuites"]] },
  { k: "avertissement", libelle: "Dispositifs d'avertissement", items: [["klaxon", "Klaxon et alarme de recul"], ["gyrophare", "Gyrophare"], ["feux", "Phares, clignotants, feux stop, feux de recul"]] },
  { k: "hydraulique", libelle: "Hydraulique", items: [["cylindres", "Cylindres"], ["flexibles", "Flexibles"], ["raccords", "Raccords hydrauliques"]] },
  { k: "acces_cabine", libelle: "Accès cabine", items: [["poignees_acces", "Poignées"], ["marche_acces", "Marche"]] },
  { k: "mouvement", libelle: "Moyens de mouvement", items: [["pneus", "Pneus"], ["jantes", "Jantes"], ["ecrous", "Écrous"], ["frein", "Frein"], ["frein_main", "Frein à main"]] },
];
export const ITEMS_INSPECTION = GROUPES_INSPECTION.flatMap((g) => g.items.map(([k, libelle]) => ({ k, libelle, groupe: g.k })));
const CLES_ITEMS = new Set(ITEMS_INSPECTION.map((x) => x.k));

/** Codes de la fiche : G bon état, B mauvais état ou absent, CO point corrigé (fermé) ; NA ajouté pour les engins */
export const NOTES_INSPECTION = { G: "Bon état", B: "Mauvais / absent", CO: "Corrigé", NA: "Non concerné" };
export const RESULTATS_INSPECTION = {
  A: "Accepté",
  B: "Accepté, à réparer",
  C: "Réparations à faire avant de travailler",
  D: "Refusé : grosse réparation à faire",
  E: "Refusé : non réparable",
};
export const STATUTS_INSPECTION = {
  acceptee: "Accepté au travail",
  refus_attente: "Refus du HSE : en attente de la Direction",
  refus_confirme: "Refus validé : véhicule bloqué",
  refus_leve: "Refus non retenu par la Direction",
};
export const JOURS_RETARD_MAX = 2; // une fiche peut être saisie pour hier ou avant-hier, jamais pour demain

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
/** Clé d'un véhicule : plaque sans tiret ni espace, en majuscules (AA-721-FZ01 = AA721FZ01) */
export const cleVehiculeHse = (immat) => String(immat || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30);
const cleNomHse = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/** Qui remplit la fiche : profil HSE, responsables HSE des Opérations, M. ANKRA (valideur HSE), support */
export function peutInspecter(u, cfgOps = {}) {
  if (!u?.uid) return false;
  if (u.support || u.roleCaisse === "HSE") return true;
  if ((cfgOps?.hse || []).some((x) => x?.uid === u.uid)) return true;
  return !!u.roleCaisse && u.roleCaisse !== "DG" && cleNomHse(u.nom) === cleNomHse(VALIDEUR_HSE);
}
/** Qui tranche un refus : la Direction (et le support pour les essais) */
export const peutDeciderInspection = (u) => !!(u?.support || u?.roleCaisse === "DG");

/** Saisie nettoyée */
export function nettoyerInspection(v = {}) {
  const notes = {}; const commentaires = {};
  for (const it of ITEMS_INSPECTION) {
    const n = v?.notes?.[it.k];
    if (Object.hasOwn(NOTES_INSPECTION, n)) notes[it.k] = n;
    const c = texte(v?.commentaires?.[it.k], 200);
    if (c && notes[it.k] === "B") commentaires[it.k] = c;
  }
  const n = (x) => (x === "" || x == null || !Number.isFinite(Number(String(x).replace(",", "."))) ? null : Number(String(x).replace(",", ".")));
  return {
    date: estDate(v.date) ? v.date : "", site: texte(v.site, 80), immat: texte(v.immat, 30).toUpperCase(),
    chauffeur: texte(v.chauffeur, 80), poste: v.poste === "nuit" ? "nuit" : "jour",
    compteur: n(v.compteur), unite: v.unite === "h" ? "h" : "km",
    dommage: v.dommage === true, dommageTexte: v.dommage === true ? texte(v.dommageTexte, 300) : "",
    notes, commentaires, resultat: Object.hasOwn(RESULTATS_INSPECTION, v.resultat) ? v.resultat : "",
    travail: v.travail === true ? true : v.travail === false ? false : null,
    observations: texte(v.observations, 1000),
  };
}

/** Points comptés, conformes (bon ou corrigé), non-conformités et pourcentage (comme la fiche : « Score ») */
export function scoreInspection(notes = {}) {
  let points = 0; let conformes = 0; let nc = 0;
  for (const k of CLES_ITEMS) {
    const x = notes[k];
    if (!x || x === "NA") continue;
    points += 1;
    if (x === "B") nc += 1; else conformes += 1;
  }
  return { points, conformes, nc, pourcent: points ? Math.round((conformes / points) * 100) : 0 };
}

/** Points de la grille encore sans réponse */
export const pointsManquants = (notes = {}) => ITEMS_INSPECTION.filter((it) => !notes[it.k]);

/** Message d'erreur, ou null */
export function controlerInspection(i, { aujourdhui, sites = [] } = {}) {
  if (!i.date) return "Indiquer la date de l'inspection.";
  if (aujourdhui && i.date > aujourdhui) return "L'inspection ne peut pas être datée de demain.";
  if (aujourdhui && Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${i.date}T00:00:00Z`) > JOURS_RETARD_MAX * 86400000) return `Inspection trop ancienne (au plus ${JOURS_RETARD_MAX} jours en arrière).`;
  if (!i.site) return "Choisir le site.";
  if (sites.length && !sites.includes(i.site)) return "Site inconnu.";
  if (!cleVehiculeHse(i.immat)) return "Indiquer le camion ou l'engin inspecté.";
  const manque = pointsManquants(i.notes);
  if (manque.length) return `Fiche incomplète : ${manque.length} point(s) sans réponse (${manque.slice(0, 3).map((x) => x.libelle).join(", ")}${manque.length > 3 ? "…" : ""}).`;
  if (scoreInspection(i.notes).points === 0) return "Au moins un point doit être inspecté (tout est « non concerné »).";
  if (i.dommage && i.dommageTexte.length < 3) return "Décrire le dommage à rapporter.";
  if (!i.resultat) return "Choisir le résultat de l'inspection (A à E).";
  if (i.travail === null) return "Répondre à la question : acceptez-vous que le véhicule travaille ?";
  if (i.travail && ["D", "E"].includes(i.resultat)) return "Résultat « refusé » (D ou E) : répondre Non à la question du travail, ou corriger le résultat.";
  if (!i.travail && i.resultat === "A") return "Résultat « accepté » (A) : répondre Oui à la question du travail, ou corriger le résultat.";
  const nc = scoreInspection(i.notes).nc;
  if ((nc > 0 || !i.travail) && i.observations.length < 4) return i.travail ? "Indiquer en commentaire ce qui est à réparer." : "Indiquer pourquoi le véhicule ne peut pas travailler.";
  return null;
}

/** Statut à l'enregistrement : un « Non » attend la Direction, il ne bloque pas encore le véhicule */
export const statutInitialInspection = (i) => (i.travail ? "acceptee" : "refus_attente");

/** Décision de la Direction sur un refus : « confirmer » bloque le véhicule, « lever » le laisse travailler */
export function deciderInspection(insp, decision, motif) {
  if (insp?.statut !== "refus_attente") return { erreur: "Ce refus a déjà été traité." };
  if (!["confirmer", "lever"].includes(decision)) return { erreur: "Décision inconnue." };
  if (decision === "lever" && texte(motif).length < 4) return { erreur: "Indiquer pourquoi le véhicule peut quand même travailler." };
  return { statut: decision === "confirmer" ? "refus_confirme" : "refus_leve" };
}

/** Inspection du jour la plus récente pour un véhicule (une ré-inspection remplace la précédente) */
export function derniereInspection(inspections = [], cle, date) {
  return inspections.filter((x) => x.cle === cle && (!date || x.date === date)).sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
}

/**
 * Véhicules à inspecter pour une journée : affectés à un site dans les Opérations (enregistrés par le superviseur) ou
 * déclarés au pointage par un chauffeur ce jour-là (avec un changement de camion éventuel). Hors site exclu.
 * Renvoie [{ cle, immat, site, sources: ["operations" | "pointage"], chauffeurs [], inspection, bloque }] trié par site.
 */
export function vehiculesAInspecter({ date, affectations = [], pointages = [], inspections = [], blocages = [], horsSite = "Hors site" }) {
  const parCle = new Map();
  const ajouter = (immat, site, source, chauffeur) => {
    const cle = cleVehiculeHse(immat);
    if (!cle || !site || site === horsSite) return;
    const x = parCle.get(cle) || { cle, immat: String(immat).toUpperCase(), site, sources: [], chauffeurs: [] };
    if (source === "pointage" || !x.sources.length) x.site = site; // le site du pointage du jour l'emporte
    if (!x.sources.includes(source)) x.sources.push(source);
    if (chauffeur && !x.chauffeurs.includes(chauffeur)) x.chauffeurs.push(chauffeur);
    parCle.set(cle, x);
  };
  for (const a of affectations) {
    if (a?.type === "vehicule" && a.statut === "actif" && !a.transit) ajouter(a.nom, a.contexte, "operations");
  }
  for (const j of pointages) {
    if (j?.date !== date || !["declaree", "validee"].includes(j.etat)) continue;
    const site = j.site || j.details?.site;
    if (j.details?.vehicule) ajouter(j.details.vehicule, site, "pointage", j.nom);
    if (j.soir?.changement?.vehicule) ajouter(j.soir.changement.vehicule, site, "pointage", j.nom);
  }
  const actifs = new Map(blocages.filter((b) => b?.actif).map((b) => [b.cle, b]));
  return [...parCle.values()].map((x) => ({ ...x, inspection: derniereInspection(inspections, x.cle, date), bloque: actifs.get(x.cle) || null }))
    .sort((a, b) => a.site.localeCompare(b.site) || a.immat.localeCompare(b.immat));
}

/** Compte par site des véhicules encore sans fiche (rappel aux HSE) */
export function resteAInspecter(liste = []) {
  const parSite = new Map();
  for (const x of liste) if (!x.inspection) parSite.set(x.site, (parSite.get(x.site) || 0) + 1);
  return { total: [...parSite.values()].reduce((s, n) => s + n, 0), parSite: [...parSite.entries()].map(([site, n]) => ({ site, n })) };
}

/** Véhicules bloqués parmi une liste de plaques ; blocages : documents hse_blocages */
export function vehiculesBloques(blocages = [], immats = []) {
  const actifs = new Map(blocages.filter((b) => b?.actif).map((b) => [b.cle, b]));
  return [...new Set(immats.map(cleVehiculeHse).filter(Boolean))].map((k) => actifs.get(k)).filter(Boolean);
}
export const texteBlocageHse = (l) => `Véhicule bloqué par le HSE (refus validé par la Direction) : ${l.map((b) => b.immat).join(", ")}. Une nouvelle inspection acceptée par le HSE le remet au travail.`;
