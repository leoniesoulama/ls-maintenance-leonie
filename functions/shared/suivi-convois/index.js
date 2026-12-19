// =============================================================
// Suivi des convois (v509, demande de Mme SOULAMA du 19/12/2026) — logique pure, partagée par l'application et le serveur.
// L'agent de vidéosurveillance et de suivi des convois répond à trois questions : où est chaque véhicule, quelle est la
// dernière information confirmée, quelle action reste à faire. Les saisies du trajet alimentent le rapport de mission.
//   Mission → Véhicules (moteur, remorque, chauffeur, équipage, figés pour la mission) → Étapes de livraison (destination,
//   engins ou marchandises, quantités prévues).
//   Événements datés de l'heure réelle du fait (heure d'Abidjan = UTC) ; auteur et heure de saisie posés par le serveur.
//   Aucune intégration GPS ni caméra : toute position est une « Position déclarée » par l'agent, avec sa source.
// =============================================================
import { siteActuel } from "../sites.js";

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const texteLong = (s, max = 2000) => String(s ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const nombre = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };

/** Plaque sans espaces ni tirets, en majuscules : « AA 123-FZ 01 » = « AA123FZ01 » */
export const normPlaque = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const sansAccents = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// ---------------------------------------------------------------- Heure d'Abidjan (UTC)
/** « 2026-12-19T18:37 » (champ date et heure) → millisecondes, lu comme heure d'Abidjan */
export function versMs(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return null;
  const t = Date.parse(`${s.slice(0, 16)}:00Z`);
  return Number.isFinite(t) ? t : null;
}
/** Millisecondes → « 2026-12-19T18:37 » (valeur d'un champ date et heure, heure d'Abidjan) */
export const versChamp = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 16) : "");
/** « 19/12/2026 18:37 » */
export function dateHeure(ms) {
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
}
/** « 18 h 37 » (et la date si ce n'est pas le jour de `ref`) */
export function heureCourte(ms, ref = Date.now()) {
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms).toISOString();
  const h = `${d.slice(11, 13)} h ${d.slice(14, 16)}`;
  return d.slice(0, 10) === new Date(ref).toISOString().slice(0, 10) ? h : `${d.slice(8, 10)}/${d.slice(5, 7)} ${h}`;
}

// ---------------------------------------------------------------- Référentiels
export const TYPES_EVENEMENT = {
  depart: { libelle: "Départ", court: "Départ", statut: "en_route" },
  passage: { libelle: "Passage à un point de repère", court: "Passage", statut: "en_route" },
  arret: { libelle: "Arrêt", court: "Arrêt", statut: "arret" },
  reprise: { libelle: "Reprise de la route", court: "Reprise", statut: "en_route" },
  entree_site: { libelle: "Entrée sur site", court: "Entrée sur site", statut: "sur_site", arrivee: true },
  attente: { libelle: "Attente de déchargement", court: "Attente", statut: "attente", arrivee: true, attente: true },
  stationnement: { libelle: "Stationnement de nuit", court: "Stationnement", statut: "stationnement", attente: true },
  panne: { libelle: "Panne", court: "Panne", statut: "panne", alerte: true },
  perte_signal: { libelle: "Perte de signal", court: "Perte de signal", statut: "perte_signal", alerte: true, sansPosition: true },
  incident: { libelle: "Incident", court: "Incident", statut: null, alerte: true },
  dechargement: { libelle: "Fin de déchargement", court: "Déchargement", statut: "decharge" },
  reception: { libelle: "Réception confirmée", court: "Réception", statut: "receptionne" },
  comportement: { libelle: "Observation du chauffeur", court: "Comportement", statut: null, sansPosition: true, observation: true },
};
export const SOURCES = {
  camera: "Caméra", camera_int: "Caméra intérieure", gps: "GPS", chef_convoi: "Chef de convoi", chauffeur: "Chauffeur", superviseur: "Superviseur", hse: "HSE", autre: "Autre contact identifié",
};
export const STATUTS_VEHICULE = {
  a_partir: { libelle: "Pas encore parti", couleur: "#64748B" },
  en_route: { libelle: "En route", couleur: "#2E78D0" },
  arret: { libelle: "À l'arrêt", couleur: "#D97706" },
  sur_site: { libelle: "Sur site", couleur: "#7C3AED" },
  attente: { libelle: "En attente de déchargement", couleur: "#EA580C" },
  stationnement: { libelle: "Stationnement de nuit", couleur: "#4F46E5" },
  panne: { libelle: "En panne", couleur: "#DC2626" },
  perte_signal: { libelle: "Perte de signal", couleur: "#BE123C" },
  decharge: { libelle: "Déchargé, réception à confirmer", couleur: "#0D9488" },
  receptionne: { libelle: "Étape réceptionnée", couleur: "#059669" },
  termine: { libelle: "Toutes les livraisons faites", couleur: "#047857" },
};
export const MOTIFS_ALERTE = [
  "Panne", "Perte de signal", "Arrêt non prévu", "Retard important", "Incident sur la route", "Accident", "Problème de chargement",
  "Refus ou attente au déchargement", "Contrôle des forces de l'ordre", "Autre",
];
export const STATUTS_MISSION = {
  brouillon: { libelle: "Brouillon", couleur: "#64748B" },
  en_cours: { libelle: "En cours", couleur: "#2E78D0" },
  cloturee: { libelle: "Clôturée", couleur: "#059669" },
  annulee: { libelle: "Annulée", couleur: "#7C3AED" },
};

// ---------------------------------------------------------------- Droits
const dans = (liste, uid) => (Array.isArray(liste) ? liste : []).some((x) => x?.uid === uid);
const roleCaisse = (u) => u?.roleCaisse || u?.c || "";
/** Profil habilité (corrige, valide, annule une étape ou une mission) : responsable des opérations, coordinateur, Direction, support */
export const peutValiderSuivi = (u, cfg) => !!u?.uid && (u.support === true || roleCaisse(u) === "DG"
  || dans(cfg?.responsables, u.uid) || dans(cfg?.coordinateurs, u.uid));
/** Saisit les faits et prépare le rapport : agents de suivi désignés, dispatcheurs, et les profils habilités */
export const peutSaisirSuivi = (u, cfg) => peutValiderSuivi(u, cfg) || dans(cfg?.agentsSuivi, u?.uid) || dans(cfg?.dispatcheurs, u?.uid);
/** Consulte (missions, positions, pièces jointes) : ceux qui saisissent, plus les comptes du module Opérations */
export const peutConsulterSuivi = (u, cfg) => !!u?.uid && (peutSaisirSuivi(u, cfg) || u.support === true || ["DG", "RAF"].includes(roleCaisse(u))
  || (cfg?.acteurUids || []).includes(u.uid));

// ---------------------------------------------------------------- Mission : nettoyage et contrôles
const idCourt = (prefixe, i) => `${prefixe}${i + 1}`;
function nettoyerItem(x, i) {
  return {
    id: texte(x?.id, 40) || idCourt("i", i), designation: texte(x?.designation, 160), reference: texte(x?.reference, 80),
    quantite: Math.max(0, nombre(x?.quantite) ?? 0), unite: texte(x?.unite, 30) || "engin(s)",
  };
}
function nettoyerEtape(e, i) {
  const items = (Array.isArray(e?.items) ? e.items : []).slice(0, 40).map(nettoyerItem).filter((x) => x.designation || x.quantite);
  const destination = texte(e?.destination, 120);
  return {
    id: texte(e?.id, 40) || idCourt("e", i), destination, site: destination ? siteActuel(destination) : "", contact: texte(e?.contact, 120),
    items, ...(e?.annulee ? { annulee: e.annulee } : {}),
  };
}
export function nettoyerVehicule(v, i) {
  const etapes = (Array.isArray(v?.etapes) ? v.etapes : []).slice(0, 10).map(nettoyerEtape);
  return {
    id: texte(v?.id, 40) || idCourt("v", i), plaque: texte(v?.plaque, 40).toUpperCase(), remorque: texte(v?.remorque, 40).toUpperCase(),
    chauffeur: texte(v?.chauffeur, 80), telChauffeur: texte(v?.telChauffeur, 30), equipage: [...new Set((Array.isArray(v?.equipage) ? v.equipage : []).map((n) => texte(n, 80)).filter(Boolean))].slice(0, 10),
    chargement: texte(v?.chargement, 300), etapes, ...(Array.isArray(v?.corrections) ? { corrections: v.corrections } : {}),
  };
}
export function nettoyerMission(m) {
  return {
    client: texte(m?.client, 120), objet: texte(m?.objet, 300), depart: texte(m?.depart, 120), departPrevu: versMs(m?.departPrevu),
    chefConvoi: texte(m?.chefConvoi, 80), telChef: texte(m?.telChef, 30),
    agent: m?.agent?.uid ? { uid: texte(m.agent.uid, 128), nom: texte(m.agent.nom, 80) } : null,
    vehicules: (Array.isArray(m?.vehicules) ? m.vehicules : []).slice(0, 30).map(nettoyerVehicule),
  };
}
/** Contrôle au lancement (un brouillon peut rester incomplet) : liste des points à compléter */
export function controlerMission(m) {
  const ko = [];
  if (!m.client) ko.push("Le client");
  if (!m.objet) ko.push("L'objet de la mission");
  if (!m.depart) ko.push("Le point de départ");
  if (!Number.isFinite(m.departPrevu)) ko.push("La date et l'heure de départ prévues");
  if (!m.chefConvoi) ko.push("Le chef de convoi");
  if (!m.agent) ko.push("L'agent chargé du suivi");
  if (!m.vehicules.length) ko.push("Au moins un véhicule");
  const vues = new Set();
  m.vehicules.forEach((v, i) => {
    const n = `Véhicule ${i + 1}${v.plaque ? ` (${v.plaque})` : ""}`;
    if (!v.plaque) ko.push(`${n} : la plaque du véhicule moteur`);
    else if (vues.has(normPlaque(v.plaque))) ko.push(`${n} : déjà dans la mission (un véhicule s'ajoute une seule fois, puis reçoit plusieurs étapes)`);
    vues.add(normPlaque(v.plaque));
    if (!v.chauffeur) ko.push(`${n} : le chauffeur`);
    if (!v.etapes.length) ko.push(`${n} : au moins une étape de livraison`);
    v.etapes.forEach((e, j) => {
      if (!e.destination) ko.push(`${n}, étape ${j + 1} : la destination`);
      if (!e.items.length) ko.push(`${n}, étape ${j + 1} : les engins ou marchandises à livrer`);
      e.items.forEach((x, k) => { if (!x.designation || !(x.quantite > 0)) ko.push(`${n}, étape ${j + 1}, ligne ${k + 1} : désignation et quantité`); });
    });
  });
  return ko;
}
/** Changements d'une mission lancée : un changement de plaque, de remorque ou de chauffeur exige un motif (tracé) */
export function differencesMission(avant, apres) {
  const diff = [];
  for (const [k, lib] of [["client", "Client"], ["objet", "Objet"], ["depart", "Point de départ"], ["chefConvoi", "Chef de convoi"], ["telChef", "Contact du chef de convoi"]]) {
    if ((avant[k] || "") !== (apres[k] || "")) diff.push({ champ: lib, avant: avant[k] || "", apres: apres[k] || "", sensible: k === "client" });
  }
  if ((avant.departPrevu || null) !== (apres.departPrevu || null)) diff.push({ champ: "Départ prévu", avant: dateHeure(avant.departPrevu), apres: dateHeure(apres.departPrevu) });
  for (const v of apres.vehicules) {
    const a = avant.vehicules.find((x) => x.id === v.id);
    if (!a) { diff.push({ champ: `Véhicule ${v.plaque}`, avant: "", apres: "ajouté" }); continue; }
    for (const [k, lib] of [["plaque", "plaque"], ["remorque", "remorque"], ["chauffeur", "chauffeur"]]) {
      if ((a[k] || "") !== (v[k] || "")) diff.push({ champ: `${a.plaque} : ${lib}`, avant: a[k] || "", apres: v[k] || "", sensible: true, vehicule: v.id });
    }
    for (const e of v.etapes) {
      const ea = a.etapes.find((x) => x.id === e.id);
      if (!ea) diff.push({ champ: `${v.plaque} : étape ${e.destination}`, avant: "", apres: "ajoutée" });
      else if (ea.destination !== e.destination) diff.push({ champ: `${v.plaque} : destination`, avant: ea.destination, apres: e.destination, sensible: true, vehicule: v.id });
    }
  }
  for (const a of avant.vehicules) if (!apres.vehicules.some((x) => x.id === a.id)) diff.push({ champ: `Véhicule ${a.plaque}`, avant: "dans la mission", apres: "retiré", sensible: true, retrait: true, vehicule: a.id });
  return diff;
}

// ---------------------------------------------------------------- Comportement du chauffeur (caméras intérieures, v510)
// L'agent de suivi voit aussi l'intérieur de la cabine : il juge le comportement du chauffeur (bon comportement, ÉPI, petits
// comportements qui mettent en risque la sécurité ou l'activité). Une observation est un événement « comportement » du véhicule.
export const APPRECIATIONS = {
  bon: { libelle: "Bon comportement", court: "Bon", couleur: "#059669", rang: 0 },
  ameliorer: { libelle: "À améliorer", court: "À améliorer", couleur: "#D97706", rang: 1 },
  risque: { libelle: "Comportement à risque", court: "À risque", couleur: "#EA580C", rang: 2 },
  danger: { libelle: "Danger immédiat", court: "Danger", couleur: "#DC2626", rang: 3 },
};
/** ÉPI et équipements visibles à la caméra intérieure ; « ceinture » non attachée = comportement à risque */
export const EPI_CHAUFFEUR = [
  { cle: "ceinture", libelle: "Ceinture de sécurité attachée", grave: true },
  { cle: "gilet", libelle: "Gilet haute visibilité" },
  { cle: "chaussures", libelle: "Chaussures de sécurité" },
  { cle: "casque", libelle: "Casque à bord" },
];
export const ETATS_EPI = { oui: "Oui", non: "Non", nv: "Pas visible" };
/** Petits comportements qui peuvent mettre en risque la sécurité ou l'activité ; « grave » = au moins « à risque » */
export const RISQUES_CONDUITE = [
  { cle: "telephone", libelle: "Téléphone en main en roulant", groupe: "securite", grave: true },
  { cle: "fatigue", libelle: "Somnolence, fatigue (yeux qui se ferment, bâillements)", groupe: "securite", grave: true },
  { cle: "mains", libelle: "Une seule main ou aucune main sur le volant", groupe: "securite" },
  { cle: "regard", libelle: "Regard détourné de la route", groupe: "securite" },
  { cle: "brusque", libelle: "Conduite brusque ou vitesse excessive", groupe: "securite", grave: true },
  { cle: "alcool", libelle: "Signe d'alcool ou de produit (à vérifier)", groupe: "securite", grave: true },
  { cle: "cigarette", libelle: "Cigarette dans la cabine", groupe: "securite" },
  { cle: "manger", libelle: "Mange ou boit en roulant", groupe: "securite" },
  { cle: "ecouteurs", libelle: "Écouteurs ou musique trop forte", groupe: "securite" },
  { cle: "agressif", libelle: "Énervement, gestes agressifs", groupe: "securite" },
  { cle: "cabine", libelle: "Objets mal rangés, vue gênée", groupe: "securite" },
  { cle: "passager", libelle: "Passager ou marchandise non prévus à bord", groupe: "activite", grave: true },
  { cle: "detour", libelle: "Arrêt ou détour non autorisé", groupe: "activite" },
  { cle: "manipulation", libelle: "Manipulation suspecte (carburant, chargement)", groupe: "activite", grave: true },
  { cle: "camera", libelle: "Caméra masquée, déplacée ou débranchée", groupe: "activite", grave: true },
  { cle: "autre", libelle: "Autre comportement (à préciser)", groupe: "activite" },
];
export const GROUPES_RISQUE = { securite: "Sécurité", activite: "Activité" };
export const MESURES_COMPORTEMENT = [
  "Chauffeur appelé", "Chef de convoi prévenu", "Arrêt demandé", "Superviseur prévenu", "HSE prévenu", "Rappel au prochain arrêt",
];
export function nettoyerComportement(c) {
  const epi = {};
  for (const x of EPI_CHAUFFEUR) if (ETATS_EPI[c?.epi?.[x.cle]]) epi[x.cle] = c.epi[x.cle];
  const cles = new Set(RISQUES_CONDUITE.map((x) => x.cle));
  return {
    conducteur: texte(c?.conducteur, 80),
    appreciation: APPRECIATIONS[c?.appreciation] ? c.appreciation : "",
    epi,
    risques: [...new Set((Array.isArray(c?.risques) ? c.risques : []).filter((k) => cles.has(k)))],
    autre: texte(c?.autre, 200),
    mesures: [...new Set((Array.isArray(c?.mesures) ? c.mesures : []).filter((m) => MESURES_COMPORTEMENT.includes(m)))],
    consigne: texte(c?.consigne, 300),
  };
}
/** ÉPI vus non portés */
export const epiManquants = (c) => EPI_CHAUFFEUR.filter((x) => c?.epi?.[x.cle] === "non");
/** Appréciation la plus favorable possible d'après ce qui est coché : on ne peut pas dire « bon » avec un ÉPI manquant
 *  ou un comportement à risque */
export function appreciationMinimale(c) {
  const graves = (c?.risques || []).some((k) => RISQUES_CONDUITE.find((x) => x.cle === k)?.grave) || epiManquants(c).some((x) => x.grave);
  if (graves) return "risque";
  if ((c?.risques || []).length || epiManquants(c).length) return "ameliorer";
  return "bon";
}
export function controlerComportement(c) {
  const ko = [];
  if (!c.conducteur) ko.push("Le chauffeur observé");
  const manque = EPI_CHAUFFEUR.filter((x) => !c.epi?.[x.cle]);
  if (manque.length) ko.push(`ÉPI : répondre Oui, Non ou Pas visible pour ${manque.map((x) => x.libelle.toLowerCase()).join(", ")}`);
  if (c.risques?.includes("autre") && !c.autre) ko.push("Préciser l'autre comportement");
  if (!c.appreciation) ko.push("L'appréciation du comportement");
  else {
    const min = appreciationMinimale(c);
    if (APPRECIATIONS[c.appreciation].rang < APPRECIATIONS[min].rang) ko.push(`Avec ce qui est coché, l'appréciation ne peut pas être meilleure que « ${APPRECIATIONS[min].libelle} »`);
    if (c.appreciation !== "bon" && !c.mesures?.length) ko.push("La mesure prise (chauffeur appelé, chef de convoi prévenu…)");
    if (c.appreciation === "danger" && !c.mesures?.some((m) => m !== "Rappel au prochain arrêt")) ko.push("Danger immédiat : une mesure tout de suite (appel, arrêt demandé…)");
  }
  return ko;
}
/** Phrase courte d'une observation : « À risque — téléphone en main, gilet non porté » */
export function resumeComportement(c) {
  if (!c) return "";
  const points = [
    ...(c.risques || []).map((k) => (k === "autre" ? c.autre : RISQUES_CONDUITE.find((x) => x.cle === k)?.libelle)).filter(Boolean),
    ...epiManquants(c).map((x) => `${x.libelle.toLowerCase()} : non`),
  ];
  return `${APPRECIATIONS[c.appreciation]?.libelle || ""}${points.length ? ` — ${points.join(", ")}` : ""}`;
}
/** Bilan par chauffeur (observations non annulées) : nombre par appréciation, ÉPI manquants, comportements relevés */
export function syntheseComportement(evenements = [], missions = []) {
  const par = new Map();
  for (const e of actifs(evenements).filter((x) => x.type === "comportement" && x.comportement)) {
    const c = e.comportement;
    const k = sansAccents(c.conducteur).replace(/[^a-z0-9]+/g, " ").trim() || "?";
    if (!par.has(k)) par.set(k, { conducteur: c.conducteur, total: 0, bon: 0, ameliorer: 0, risque: 0, danger: 0, epi: {}, risques: {}, plaques: new Set(), derniere: null, observations: [] });
    const s = par.get(k);
    s.total++;
    if (s[c.appreciation] !== undefined) s[c.appreciation]++;
    for (const x of epiManquants(c)) s.epi[x.libelle] = (s.epi[x.libelle] || 0) + 1;
    for (const r of c.risques || []) { const l = r === "autre" ? (c.autre || "Autre") : RISQUES_CONDUITE.find((x) => x.cle === r)?.libelle; if (l) s.risques[l] = (s.risques[l] || 0) + 1; }
    const m = missions.find((x) => x.id === e.mission);
    const plaque = e.plaque || m?.vehicules?.find((v) => v.id === e.vehicule)?.plaque || "";
    if (plaque) s.plaques.add(plaque);
    s.observations.push({ id: e.id, at: e.at, plaque, ref: m?.ref || "", appreciation: c.appreciation, resume: resumeComportement(c), mesures: c.mesures, faits: e.faits });
    if (!s.derniere || e.at > s.derniere.at) s.derniere = { at: e.at, appreciation: c.appreciation };
  }
  return [...par.values()].map((s) => ({
    ...s, plaques: [...s.plaques], observations: s.observations.sort((a, b) => b.at - a.at),
    pire: s.danger ? "danger" : s.risque ? "risque" : s.ameliorer ? "ameliorer" : "bon",
  })).sort((a, b) => (APPRECIATIONS[b.pire].rang - APPRECIATIONS[a.pire].rang) || (b.risque + b.danger) - (a.risque + a.danger) || a.conducteur.localeCompare(b.conducteur));
}

/** Clé d'un nom, mots dans n'importe quel ordre (« KONATE OUMAR » = « OUMAR KONATE ») */
export const cleConducteur = (nom) => sansAccents(nom).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");
/**
 * Bilan du comportement au volant d'une personne (dossier RH, 19/12/2026) : observations non annulées dont le chauffeur
 * observé porte un des noms donnés (mots dans n'importe quel ordre), les plus récentes d'abord ; null s'il n'y en a pas.
 */
export function comportementPersonne(evenements = [], missions = [], noms = []) {
  const cles = new Set(noms.map(cleConducteur).filter(Boolean));
  const siens = (evenements || []).filter((e) => e?.type === "comportement" && e.comportement && cles.has(cleConducteur(e.comportement.conducteur)));
  const bilans = syntheseComportement(siens.map((e) => ({ ...e, comportement: { ...e.comportement, conducteur: noms[0] || e.comportement.conducteur } })), missions);
  return bilans[0] || null;
}

// ---------------------------------------------------------------- Événements
const actifs = (evts) => (evts || []).filter((e) => !e.annule);
const ordre = (a, b) => (a.at - b.at) || ((a.saisiLe || 0) - (b.saisiLe || 0));
export function nettoyerEvenement(e) {
  const type = TYPES_EVENEMENT[e?.type] ? e.type : "";
  const livres = (Array.isArray(e?.livres) ? e.livres : []).map((x) => ({ item: texte(x?.item, 40), quantite: Math.max(0, nombre(x?.quantite) ?? 0) })).filter((x) => x.item && x.quantite > 0);
  return {
    type, mission: texte(e?.mission, 60), vehicule: texte(e?.vehicule, 40), etape: texte(e?.etape, 40),
    at: versMs(e?.at), lieu: texte(e?.lieu, 160), faits: texteLong(e?.faits, 1500),
    source: SOURCES[e?.source] ? e.source : "", contact: texte(e?.contact, 120),
    prochainPoint: versMs(e?.prochainPoint), motif: texte(e?.motif, 300), consignePar: texte(e?.consignePar, 120), consigne: texte(e?.consigne, 300),
    aDestination: e?.aDestination === true, livres, receptionnaire: texte(e?.receptionnaire, 120), bonNumero: texte(e?.bonNumero, 60),
    piece: e?.piece?.path ? { path: texte(e.piece.path, 300), nom: texte(e.piece.nom, 160), pdf: e.piece.pdf === true } : null,
    pieceBon: e?.pieceBon?.path ? { path: texte(e.pieceBon.path, 300), nom: texte(e.pieceBon.nom, 160), pdf: e.pieceBon.pdf === true } : null,
    comportement: type === "comportement" ? nettoyerComportement(e?.comportement) : null,
  };
}
const MARGE_FUTUR_MS = 10 * 60 * 1000;
/** Contrôle d'un événement : renvoie la liste des points à corriger (vide = accepté) */
export function controlerEvenement(e, { mission, evenements = [], maintenant = Date.now() } = {}) {
  const ko = [];
  if (!e.type) ko.push("Le type d'événement");
  if (!Number.isFinite(e.at)) ko.push("La date et l'heure réelles du fait");
  else if (e.at > maintenant + MARGE_FUTUR_MS) ko.push("L'heure du fait ne peut pas être dans le futur");
  if (!e.lieu && !TYPES_EVENEMENT[e.type]?.sansPosition && !["stationnement", "attente"].includes(e.type)) ko.push("Le lieu");
  if (!e.source) ko.push("La source de l'information");
  if (e.source === "autre" && !e.contact) ko.push("Le nom du contact (source « autre »)");
  if (["stationnement", "attente"].includes(e.type)) {
    if (!e.lieu) ko.push("Le lieu exact");
    if (!e.motif) ko.push("Le motif");
    if (!e.consignePar) ko.push("La personne qui a donné la consigne");
    if (!Number.isFinite(e.prochainPoint)) ko.push("La date et l'heure du prochain point");
  }
  if (Number.isFinite(e.prochainPoint) && Number.isFinite(e.at) && e.prochainPoint <= e.at) ko.push("Le prochain point doit être après l'heure du fait");
  const v = mission?.vehicules?.find((x) => x.id === e.vehicule);
  if (!v) ko.push("Le véhicule de la mission");
  const etape = v?.etapes?.find((x) => x.id === e.etape);
  if (v && ["entree_site", "attente", "dechargement", "reception"].includes(e.type) && !etape) ko.push("L'étape de livraison concernée");
  if (etape?.annulee) ko.push("Cette étape a été annulée");
  if (e.type === "dechargement") {
    if (!e.livres.length) ko.push("Les engins ou quantités réellement déchargés");
    const deja = livresEtape(actifs(evenements).filter((x) => x.vehicule === e.vehicule), e.etape);
    for (const l of e.livres) {
      const it = etape?.items.find((x) => x.id === l.item);
      if (!it) ko.push("Une ligne déchargée n'appartient pas à l'étape");
      else if ((deja[l.item] || 0) + l.quantite > it.quantite) ko.push(`${it.designation} : ${(deja[l.item] || 0) + l.quantite} déchargé(s) pour ${it.quantite} prévu(s)`);
    }
  }
  if (e.type === "reception" && !e.receptionnaire) ko.push("Le nom du réceptionnaire");
  if (e.type === "comportement") ko.push(...controlerComportement(e.comportement || {}));
  return ko;
}

// ---------------------------------------------------------------- États calculés
/** Quantités déchargées par ligne (item) d'une étape */
export function livresEtape(evtsVehicule, etapeId) {
  const out = {};
  for (const e of actifs(evtsVehicule)) if (e.type === "dechargement" && e.etape === etapeId) for (const l of e.livres || []) out[l.item] = (out[l.item] || 0) + l.quantite;
  return out;
}
/** État d'une étape : prévu, livré, reste, horaires réels, réception, annulation */
export function etatEtape(etape, evtsVehicule) {
  const evts = actifs(evtsVehicule).filter((e) => e.etape === etape.id).sort(ordre);
  const livres = livresEtape(evtsVehicule, etape.id);
  const lignes = etape.items.map((x) => ({ ...x, livre: livres[x.id] || 0, reste: Math.max(0, x.quantite - (livres[x.id] || 0)) }));
  const prevu = lignes.reduce((s, x) => s + x.quantite, 0);
  const livre = lignes.reduce((s, x) => s + x.livre, 0);
  const premier = (t) => evts.find((e) => e.type === t) || null;
  const dernier = (t) => [...evts].reverse().find((e) => e.type === t) || null;
  const reception = dernier("reception");
  const arrivee = evts.find((e) => TYPES_EVENEMENT[e.type]?.arrivee || (e.type === "stationnement" && e.aDestination)) || null;
  const decharges = evts.filter((e) => e.type === "dechargement");
  const statut = etape.annulee ? "annulee" : reception ? "receptionnee" : livre >= prevu && prevu > 0 ? "dechargee" : livre > 0 ? "partielle" : arrivee ? "arrivee" : "a_venir";
  return {
    id: etape.id, destination: etape.destination, statut, lignes, prevu, livre, reste: Math.max(0, prevu - livre),
    depart: premier("depart"), entree: premier("entree_site") || arrivee, finDechargement: decharges.length ? decharges[decharges.length - 1] : null,
    dechargements: decharges, reception, arrivee, annulee: etape.annulee || null,
  };
}
export const ETAPE_FAITE = (s) => s === "receptionnee" || s === "annulee";
export const LIBELLES_ETAPE = {
  a_venir: "À venir", arrivee: "Arrivé, déchargement attendu", partielle: "Déchargement partiel", dechargee: "Déchargé, réception à confirmer",
  receptionnee: "Réceptionnée", annulee: "Annulée",
};

/** État d'un véhicule de la mission (tableau de bord, relève, rapport) */
export function etatVehicule(v, evenements, maintenant = Date.now()) {
  const tous = actifs(evenements).filter((e) => e.vehicule === v.id).sort(ordre);
  // Les observations du chauffeur (caméras intérieures) ne changent ni la position, ni le statut, ni le prochain point
  const observations = tous.filter((e) => TYPES_EVENEMENT[e.type]?.observation);
  const evts = tous.filter((e) => !TYPES_EVENEMENT[e.type]?.observation);
  const etapes = v.etapes.map((e) => etatEtape(e, evts));
  const enCours = etapes.find((e) => !ETAPE_FAITE(e.statut)) || null;
  const dernier = evts.length ? evts[evts.length - 1] : null;
  const positions = evts.filter((e) => e.lieu && !TYPES_EVENEMENT[e.type]?.sansPosition);
  const position = positions.length ? positions[positions.length - 1] : null;
  // Statut : dernier événement qui en donne un (un incident ne change pas le statut)
  let statut = "a_partir";
  for (const e of evts) { const s = TYPES_EVENEMENT[e.type]?.statut; if (s) statut = s; }
  if (statut === "stationnement" && dernier?.type === "stationnement" && dernier.aDestination) statut = "attente";
  if (!enCours && etapes.length) statut = "termine";
  // Un véhicule déchargé ou réceptionné qui a encore une étape repart : « en route » dès le départ ou la reprise suivante
  const pointEvt = [...evts].reverse().find((e) => e.type !== "incident") || null;
  const prochainPoint = enCours && pointEvt && Number.isFinite(pointEvt.prochainPoint) ? pointEvt.prochainPoint : null;
  const attenteDechargement = !!enCours && ["arrivee", "partielle"].includes(enCours.statut) && enCours.reste > 0;
  // Déchargement partiel : le véhicule reste en attente du solde
  if (statut === "decharge" && enCours?.statut === "partielle") statut = "attente";
  const consigne = (["stationnement", "attente"].includes(statut) || attenteDechargement)
    ? [...evts].reverse().find((e) => ["stationnement", "attente"].includes(e.type)) || null : null;
  return {
    id: v.id, plaque: v.plaque, remorque: v.remorque, chauffeur: v.chauffeur, statut, etapes, enCours,
    destination: enCours?.destination || "", dernier, position, prochainPoint, pointEchu: !!prochainPoint && prochainPoint <= maintenant,
    attenteDechargement, consigne,
    perteSignal: statut === "perte_signal",
    observations, derniereObservation: observations.length ? observations[observations.length - 1] : null,
  };
}

/** Alerte encore ouverte */
export const alerteOuverte = (a) => a && a.statut !== "resolue" && !a.annule;

/** Indicateurs du tableau de bord : chaque chiffre = nombre de lignes de sa liste */
export function tableauSuivi({ missions = [], evenements = [], alertes = [] }, maintenant = Date.now()) {
  const enCours = missions.filter((m) => m.statut === "en_cours");
  const evtsPar = new Map();
  for (const e of evenements) { if (!evtsPar.has(e.mission)) evtsPar.set(e.mission, []); evtsPar.get(e.mission).push(e); }
  const vehicules = [];
  for (const m of enCours) for (const v of m.vehicules || []) vehicules.push({ mission: m, ...etatVehicule(v, evtsPar.get(m.id) || [], maintenant) });
  const ouvertes = alertes.filter(alerteOuverte);
  const points = [
    ...vehicules.filter((v) => v.pointEchu).map((v) => ({ cle: `v|${v.mission.id}|${v.id}|${v.prochainPoint}`, sorte: "vehicule", mission: v.mission, vehicule: v, at: v.prochainPoint, libelle: `${v.plaque} : point de suivi prévu à ${heureCourte(v.prochainPoint, maintenant)}` })),
    ...ouvertes.filter((a) => Number.isFinite(a.echeance) && a.echeance <= maintenant).map((a) => ({ cle: `a|${a.id}|${a.echeance}`, sorte: "alerte", alerte: a, mission: missions.find((m) => m.id === a.mission) || null, at: a.echeance, libelle: `${a.plaque} : ${a.motif} — prochain point prévu à ${heureCourte(a.echeance, maintenant)}` })),
  ].sort((a, b) => a.at - b.at);
  return {
    enCours, vehicules,
    attente: vehicules.filter((v) => v.attenteDechargement),
    alertes: ouvertes.sort((a, b) => (a.detecteeLe || 0) - (b.detecteeLe || 0)),
    points,
  };
}

/** Recherche : plaque du moteur ou de la remorque (avec ou sans espaces ni tirets), référence, client, site, destination */
export function correspondMission(m, q) {
  const s = String(q ?? "").trim();
  if (!s) return true;
  const p = normPlaque(s);
  if (p.length >= 3 && (m.vehicules || []).some((v) => normPlaque(v.plaque).includes(p) || normPlaque(v.remorque).includes(p))) return true;
  const mots = sansAccents(s).split(/\s+/).filter(Boolean);
  const cible = sansAccents([m.ref, m.client, m.objet, m.depart, ...(m.vehicules || []).flatMap((v) => [v.plaque, v.remorque, v.chauffeur, ...v.etapes.map((e) => `${e.destination} ${e.site}`)])].join(" "));
  return mots.every((x) => cible.includes(x));
}

// ---------------------------------------------------------------- Alertes
export function nettoyerAlerte(a) {
  return {
    mission: texte(a?.mission, 60), vehicule: texte(a?.vehicule, 40), motif: MOTIFS_ALERTE.includes(a?.motif) ? a.motif : "",
    detail: texteLong(a?.detail, 1000), detecteeLe: versMs(a?.detecteeLe), prevenu: texte(a?.prevenu, 160), transmisLe: versMs(a?.transmisLe),
    consigne: texte(a?.consigne, 400), responsable: texte(a?.responsable, 120), echeance: versMs(a?.echeance), evenement: texte(a?.evenement, 60),
  };
}
export function controlerAlerte(a, { maintenant = Date.now() } = {}) {
  const ko = [];
  if (!a.motif) ko.push("Le motif");
  if (!Number.isFinite(a.detecteeLe)) ko.push("L'heure de détection");
  else if (a.detecteeLe > maintenant + MARGE_FUTUR_MS) ko.push("L'heure de détection ne peut pas être dans le futur");
  if (!a.prevenu) ko.push("La personne ou le service prévenu");
  if (!a.responsable) ko.push("Le responsable de l'action");
  if (!Number.isFinite(a.echeance)) ko.push("L'échéance du prochain point");
  if (Number.isFinite(a.transmisLe) && Number.isFinite(a.detecteeLe) && a.transmisLe < a.detecteeLe) ko.push("La transmission ne peut pas être avant la détection");
  return ko;
}

// ---------------------------------------------------------------- Relève
/** Contenu de la relève : par plaque, véhicules encore en route ou en attente, alertes ouvertes, actions à reprendre */
export function contenuReleve(donnees, maintenant = Date.now()) {
  const t = tableauSuivi(donnees, maintenant);
  const vehicules = t.vehicules.filter((v) => v.statut !== "termine").map((v) => ({
    mission: v.mission.id, ref: v.mission.ref, plaque: v.plaque, remorque: v.remorque, statut: v.statut, destination: v.destination,
    lieu: v.position?.lieu || "", lieuAt: v.position?.at || null, source: v.position?.source || "",
    consigne: v.consigne ? [v.consigne.motif, v.consigne.consigne, v.consigne.consignePar && `consigne de ${v.consigne.consignePar}`].filter(Boolean).join(" — ") : "",
    prochainPoint: v.prochainPoint, attente: v.attenteDechargement, reste: v.enCours?.reste || 0,
    comportement: v.derniereObservation ? { at: v.derniereObservation.at, conducteur: v.derniereObservation.comportement?.conducteur || "", appreciation: v.derniereObservation.comportement?.appreciation || "", resume: resumeComportement(v.derniereObservation.comportement) } : null,
  })).sort((a, b) => a.plaque.localeCompare(b.plaque));
  const alertes = t.alertes.map((a) => ({ id: a.id, ref: (donnees.missions || []).find((m) => m.id === a.mission)?.ref || "", plaque: a.plaque, motif: a.motif, responsable: a.responsable, consigne: a.consigne, echeance: a.echeance }));
  const actions = [
    ...t.points.map((p) => p.libelle),
    ...vehicules.filter((v) => v.attente).map((v) => `${v.plaque} : déchargement à saisir à ${v.destination} (${v.reste} restant)`),
    ...vehicules.filter((v) => v.statut === "decharge").map((v) => `${v.plaque} : réception à confirmer à ${v.destination} (réceptionnaire, bon)`),
    // Chauffeur jugé à risque ou en danger dans les 12 dernières heures : à surveiller par l'agent entrant
    ...vehicules.filter((v) => v.comportement && ["risque", "danger"].includes(v.comportement.appreciation) && maintenant - v.comportement.at <= 12 * 3600000)
      .map((v) => `${v.plaque} : chauffeur ${v.comportement.conducteur} à surveiller (${heureCourte(v.comportement.at, maintenant)}, ${v.comportement.resume})`),
  ];
  return { vehicules, alertes, actions };
}

// ---------------------------------------------------------------- Rapport et clôture
/** Étapes qui empêchent la clôture : ni réceptionnées ni annulées */
export function etapesOuvertes(mission, evenements) {
  const out = [];
  for (const v of mission.vehicules || []) {
    const ev = etatVehicule(v, evenements);
    for (const e of ev.etapes) if (!ETAPE_FAITE(e.statut)) out.push({ plaque: v.plaque, vehicule: v.id, etape: e.id, destination: e.destination, statut: e.statut, reste: e.reste });
  }
  return out;
}
const sommeParDesignation = (lignes, champ) => {
  const out = new Map();
  for (const l of lignes) out.set(l.designation, (out.get(l.designation) || 0) + l[champ]);
  return [...out].filter(([, n]) => n > 0).map(([d, n]) => `${n} ${d}`).join(", ");
};
/** Rapport de mission (intermédiaire tant qu'une étape reste ouverte) : identification, bilan par destination, détail par
 *  immatriculation, incidents et suites, conclusion et relève */
export function rapportMission(mission, { evenements = [], alertes = [], releves = [] } = {}, maintenant = Date.now()) {
  const evts = actifs(evenements).filter((e) => e.mission === mission.id);
  const vehicules = (mission.vehicules || []).map((v) => ({ v, ev: etatVehicule(v, evts, maintenant) }));
  const ouvertes = etapesOuvertes(mission, evts);
  const intermediaire = mission.statut !== "cloturee";
  const dates = evts.map((e) => e.at);
  const itineraire = [mission.depart, ...new Set(vehicules.flatMap(({ v }) => v.etapes.map((e) => e.destination)))].filter(Boolean).join(" → ");
  // Bilan par destination
  const dest = new Map();
  for (const { v, ev } of vehicules) for (const e of ev.etapes) {
    const k = e.destination || "—";
    if (!dest.has(k)) dest.set(k, { destination: k, vehicules: 0, arrives: 0, lignes: [], plaques: [] });
    const d = dest.get(k);
    d.vehicules++;
    if (e.statut !== "a_venir" && e.statut !== "annulee") d.arrives++;
    d.plaques.push({ plaque: v.plaque, statut: e.statut });
    if (e.statut !== "annulee") d.lignes.push(...e.lignes);
  }
  const bilan = [...dest.values()].map((d) => ({ ...d, livre: sommeParDesignation(d.lignes, "livre") || "Rien", attendu: sommeParDesignation(d.lignes, "reste") || "Rien" }));
  // Incidents : alertes et événements de panne, perte de signal, incident
  const incidents = [
    ...alertes.filter((a) => a.mission === mission.id && !a.annule).map((a) => ({
      sorte: "alerte", at: a.detecteeLe, plaque: a.plaque, titre: a.motif, faits: a.detail, prevenu: a.prevenu, transmisLe: a.transmisLe,
      decisions: [a.consigne, ...(a.suites || []).map((s) => `${dateHeure(s.at)} : ${s.texte}`)].filter(Boolean),
      statut: alerteOuverte(a) ? "Ouverte" : "Résolue", responsable: a.responsable, resolution: a.resolution?.texte || "", echeance: a.echeance,
    })),
    ...evts.filter((e) => ["panne", "perte_signal", "incident"].includes(e.type) && !alertes.some((a) => a.evenement === e.id && a.mission === mission.id)).map((e) => ({
      sorte: "evenement", at: e.at, plaque: mission.vehicules.find((v) => v.id === e.vehicule)?.plaque || "", titre: TYPES_EVENEMENT[e.type].libelle, faits: e.faits,
      prevenu: e.contact || SOURCES[e.source] || "", decisions: [], statut: "Consigné", responsable: "",
    })),
  ].sort((a, b) => (a.at || 0) - (b.at || 0));
  const suivis = vehicules.filter(({ ev }) => ev.statut !== "termine").map(({ v, ev }) => ({
    plaque: v.plaque, statut: STATUTS_VEHICULE[ev.statut]?.libelle || ev.statut, derniere: ev.dernier ? `${dateHeure(ev.dernier.at)} — ${TYPES_EVENEMENT[ev.dernier.type].libelle}${ev.position ? `, ${ev.position.lieu}` : ""}` : "Aucune information",
    prochainPoint: ev.prochainPoint, destination: ev.destination,
  }));
  const derniereReleve = [...releves].filter((r) => (r.missions || []).includes(mission.id) || !r.missions).sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
  return {
    intermediaire, ouvertes, cloturable: !ouvertes.length,
    identification: {
      ref: mission.ref, client: mission.client, objet: mission.objet, depart: mission.depart, departPrevu: mission.departPrevu,
      debut: dates.length ? Math.min(...dates) : null, fin: mission.cloture?.at || (dates.length ? Math.max(...dates) : null), itineraire,
      chefConvoi: [mission.chefConvoi, mission.telChef].filter(Boolean).join(" — "), agent: mission.agent?.nom || "", redacteur: mission.rapport?.par?.nom || mission.agent?.nom || "",
    },
    bilan,
    detail: vehicules.map(({ v, ev }) => ({
      plaque: v.plaque, remorque: v.remorque, chauffeur: v.chauffeur, equipage: v.equipage, chargement: v.chargement, statut: ev.statut,
      etapes: ev.etapes.map((e) => ({
        destination: e.destination, statut: e.statut, livre: sommeParDesignation(e.lignes, "livre") || "Rien", reste: sommeParDesignation(e.lignes, "reste"),
        depart: e.depart?.at || null, entree: e.entree?.at || null, finDechargement: e.finDechargement?.at || null, reception: e.reception?.at || null,
        receptionnaire: e.reception?.receptionnaire || "", bon: e.reception?.bonNumero || "", annulee: e.annulee?.motif || "",
      })),
      corrections: v.corrections || [],
    })),
    incidents, suivis, derniereReleve,
    comportement: syntheseComportement(evts, [mission]),
    conclusion: mission.rapport || {},
    derniereMaj: dates.length ? Math.max(...dates) : null,
  };
}
