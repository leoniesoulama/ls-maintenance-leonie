// Module Pointage — logique métier pure (aucune dépendance Firebase), partagée entre l'application
// et les Cloud Functions. Cahier des charges « Pointage et rapport d'activité » V1.1 du 13/10/2026,
// étape 1 (pointage sans argent) ; réponses de la Direction du 14/10/2026 : photo obligatoire, GPS
// facultatif ; précisions de David : pas d'horaires de service, DEUX pointages par jour — le matin
// (8 h : situation du jour, compteur de départ) et le soir (21 h : fin de journée, compteur de fin) ;
// les superviseurs changent de site : tous les superviseurs sont responsables de tous les sites ;
// les chauffeurs ne sont pas fixes sur un site non plus (« ça tourne ») : une seule liste de personnes
// attendues, et chacun indique chaque matin le site où il se trouve.
//
// Une « journée » = une personne × une date (heure d'Abidjan = UTC, sans changement d'heure) :
//   attendu → declaree → validee | retournee (re-déclarable) ; non_renseignee à la clôture de la fenêtre.
// Le silence ne vaut jamais absence (NTF-06) : « non renseignée » reste une anomalie à traiter.

import { clePlanning, cleSansOrdre } from "../planning/index.js";
import { nettoyerValidateurs, validateurUids } from "./validateurs.js";
import { nettoyerMarges } from "./zones.js";
import { estVehiculeSuperviseur } from "../maintenance/vehicules-service.js";

/** Responsables du pointage par leur nom, pour tout le personnel (demandes de David du 02/11/2026) ; réglages : Direction seule */
// Réorganisation du 12/12/2026 (Mme SOULAMA) : le pointage relève des RH ; Mme TANO et la caisse n'y ont plus accès
export const RESPONSABLES_POINTAGE = ["YTE FATIMAH KPILE"];
export const estResponsableNomme = (nom) => RESPONSABLES_POINTAGE.some((n) => clePlanning(n) === clePlanning(nom));
/** Pointent sur tous les sites (Mme SOULAMA, 13/12/2026), en plus de la Direction et des responsables des Opérations */
export const POINTEURS_TOUS_SITES = ["KONE TILOKENI"];
export const pointeTousSites = (nom) => POINTEURS_TOUS_SITES.some((n) => clePlanning(n) === clePlanning(nom));

/** Situations du jour (PNT-09, NTF-02) */
// `soir` : la situation appelle le pointage de fin de journée (pas pour malade ni congé)
export const SITUATIONS = [
  { k: "en_fonction_camion", libelle: "En fonction avec camion / engin", court: "Avec camion", surSite: true, vehicule: true, photo: true, soir: true },
  { k: "sans_camion", libelle: "Sur site sans camion", court: "Sans camion", surSite: true, motif: true, photo: true, soir: true },
  { k: "demi_journee", libelle: "Demi-journée", court: "Demi-journée", surSite: true, photo: true, soir: true },
  { k: "mixte", libelle: "Journée mixte (siège puis site, montée, descente, deux sites)", court: "Mixte", surSite: true, lieu: true, photo: true, soir: true },
  { k: "repos", libelle: "Repos sur site", court: "Repos", surSite: true, photo: true, soir: true },
  { k: "malade", libelle: "Malade", court: "Malade", surSite: false, photo: false, soir: false },
  { k: "conge", libelle: "Congé / permission", court: "Congé", surSite: false, photo: false, soir: false },
  { k: "mission", libelle: "Mission / déplacement", court: "Mission", surSite: false, lieu: true, photo: true, soir: true },
  { k: "autre", libelle: "Autre (préciser)", court: "Autre", surSite: false, commentaire: true, photo: true, soir: true },
];
export const situationDe = (k) => SITUATIONS.find((s) => s.k === k) || null;

/**
 * Présent sur le site ce jour-là (Mme SOULAMA, 16/12/2026 : « tant que ces personnes ne sont pas sur le site, tu ne peux
 * pas dire affectées ; ce que je veux, ce sont les personnes qui sont sur le site, qui travaillent ou pas, mais sur le
 * site ; pareil pour le siège ») : journée pointée sur un site (ou au siège), ni retournée, ni congé, ni mission.
 * Au travail, en repos sur site, malade sur site, autre : présent. Une affectation seule ne suffit pas.
 */
export const SITUATIONS_ABSENT_DU_SITE = ["conge", "mission"];
export function estSurPlace(j) {
  if (!j?.situation || SITUATIONS_ABSENT_DU_SITE.includes(j.situation)) return false;
  if (j.etat === "retournee" || j.etat === "attendu" || j.etat === "non_renseignee") return false;
  const site = String(j.site || "").trim();
  return !!site && site !== "Hors site";
}
/** Au travail sur le site (avec ou sans camion, demi-journée, mixte) */
export const SITUATIONS_TRAVAIL_SITE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"];
export const auTravailSurPlace = (j) => estSurPlace(j) && SITUATIONS_TRAVAIL_SITE.includes(j.situation);

/**
 * Siège = administratif (Mme SOULAMA, 14/12/2026 : « pour toutes les personnes sélectionnant le siège, pas la peine de
 * demander si elle a un camion ; le siège égale administratif ») : au siège, pas de situation avec camion ni de repos sur
 * site ; « Sur site sans camion » devient « Au bureau », sans motif à choisir ni photo (le motif est posé d'office).
 */
export const SIEGE = "Siège LS";
export const estSiege = (site) => String(site || "").trim() === SIEGE;
export const SITUATIONS_SIEGE = ["sans_camion", "demi_journee", "mixte", "mission", "malade", "conge", "autre"];
export const MOTIF_SIEGE = "Travail au siège (administratif)";
export const MESSAGE_SIEGE_CAMION = "Au siège, pas de camion à déclarer : choisissez « Au bureau ».";
/** Situations proposées selon le site choisi */
export const situationsDuSite = (site) => (estSiege(site) ? SITUATIONS.filter((x) => SITUATIONS_SIEGE.includes(x.k)) : SITUATIONS);

/**
 * Superviseurs (Mme SOULAMA, 16/12/2026) : « les superviseurs travaillent sans camion, pas la peine de leur demander s'ils
 * sont sans camion ; ils n'ont pas besoin d'être confirmés, ils se confirment eux-mêmes, et la localisation confirmera la
 * zone du site qu'ils gèrent ». Superviseur = fonction contenant « superviseur » (superviseur de site, assistant, HSE).
 */
export const estSuperviseurFonction = (f) => /SUPERVIS/i.test(String(f || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
export const MOTIF_SUPERVISEUR = "Supervision du site";
/**
 * Personnel non chauffeur (maintenanciers, soudeurs, débâcheurs, magasiniers… ; Mme SOULAMA, 26/12/2026, guide des
 * maintenanciers) : « Sur site sans camion » devient « Au travail sur le site », sans la question des chauffeurs ; le motif
 * « Travail sans camion » est posé d'office (leur ration ne dépend pas du motif). Fonction et catégorie inconnues : la
 * question reste (on ne devine pas).
 */
const sansAccents = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export function estNonChauffeur(p = {}) {
  const t = `${sansAccents(p.fonction ?? p.poste)} ${sansAccents(p.categorie)}`.trim();
  if (!t) return false;
  if (/CONDU|CHAUFF|OPERAT/.test(t)) return false;
  return !estSuperviseurFonction(t);
}
export const MESSAGE_SUPERVISEUR_CAMION = "Les superviseurs travaillent sans camion : choisissez « Supervision », ou « Véhicule de service » avec le MAZDA, le MITSUBISHI ou un JAC.";
/**
 * Situations proposées selon le site et la personne. Un superviseur garde « avec camion » pour les seuls véhicules de
 * service des superviseurs (MAZDA, MITSUBISHI, JAC : décision de Mme SOULAMA du 21/12/2026).
 */
export const situationsPour = (site, superviseur = false) => situationsDuSite(site);

/** Motifs « sur site sans camion » (VEH-03) */
/**
 * Chauffeur sur site sans son camion (Mme SOULAMA, 16/12/2026) : « leur poser la question : agent de bennage, commissionné
 * par un superviseur pour faire certaines choses, ou repos à la villa. Agent de bennage ou commissionné : ration de 5 000 F ;
 * les courses du superviseur ne doivent pas dépasser 2 jours ». Repos à la villa : ration de repos.
 */
export const MOTIF_BENNAGE = "Agent de bennage";
export const MOTIF_COMMISSION = "Commissionné par un superviseur";
export const MOTIF_VILLA = "Repos à la villa";
/**
 * Bâchage / débâchage (Mme SOULAMA, 23/12/2026, à la demande d'un collaborateur) : un chauffeur sur le site sans son camion
 * qui bâche ou débâche les camions : ration de 1 000 F (montant fixe, pas au barème), sur tous les sites.
 */
export const MOTIF_BACHAGE = "Bâcheur / Débâcheur";
export const RATION_BACHAGE = 1000;
/** Tongon (17/12/2026) : deuxième chauffeur sur un camion déjà pointé « avec camion » au même service : ration de 2 500 F */
export const MOTIF_CAMION_PARTAGE = "Deuxième chauffeur sur le camion";
/** Courses pour un superviseur : 2 jours au plus sur 14 jours glissants */
export const MAX_JOURS_COMMISSION = 2;
export const FENETRE_COMMISSION_JOURS = 14;
export const messageCommissionDepassee = (jours = []) => `Déjà ${jours.length} jours de courses pour un superviseur (${jours.map((d) => d.split("-").reverse().slice(0, 2).join("/")).join(", ")}) : `
  + `c'est ${MAX_JOURS_COMMISSION} jours au plus sur ${FENETRE_COMMISSION_JOURS} jours. Choisissez une autre situation (agent de bennage, repos à la villa…).`;
/** Jours de courses pour un superviseur dans les 13 jours qui précèdent `date` (journées non retournées) */
export function joursCommission(journees = [], date) {
  const debut = new Date(Date.parse(`${date}T12:00:00Z`) - (FENETRE_COMMISSION_JOURS - 1) * 86400000).toISOString().slice(0, 10);
  return [...new Set(journees.filter((j) => j && j.date >= debut && j.date < date && j.etat !== "retournee" && j.situation === "sans_camion"
    && j.details?.motif === MOTIF_COMMISSION).map((j) => j.date))].sort();
}
export const MOTIF_TRAVAIL = "Travail sans camion";
/** Situations sans camion qu'on peut choisir (Mme SOULAMA, 20/12/2026 : « ils doivent forcément mettre une situation, pas de autre »). */
export const MOTIFS_CHOIX_SANS_CAMION = [MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_BACHAGE, MOTIF_TRAVAIL, MOTIF_VILLA, "Camion en panne", MOTIF_CAMION_PARTAGE];
/** Anciens motifs (avant le 20/12/2026), gardés pour lire l'historique : plus proposés ni acceptés à la saisie. */
export const MOTIFS_ANCIENS_SANS_CAMION = ["Attente", "Aide", "Formation", "Entretien"];
export const MOTIFS_SANS_CAMION = [...MOTIFS_CHOIX_SANS_CAMION, ...MOTIFS_ANCIENS_SANS_CAMION];
/** Camion en panne (Mme SOULAMA, 12/12/2026) : la ration du chauffeur est réduite (2 500 F au barème) */
export const MOTIF_PANNE = "Camion en panne";
export const MESSAGE_RATION_PANNE = "Camion en panne : votre ration de ce jour sera de 2 500 F.";

// =============================================================
// Journée complète confirmée le soir (Mme SOULAMA, 15/12/2026) : « Le kilométrage pour le soir n'est pas obligatoire, mais
// le pointage est obligatoire et ils doivent confirmer qu'ils ont eu une journée entière sur leur camion sans panne, sans
// arrêt. Dès lors qu'ils confirment, il y aura un bon produit pour ce travail (bon attendu : date, immatriculation, site).
// S'ils disent qu'il y a eu une panne, leur poser la question si cela les a empêchés de faire la journée complète. Non : le
// bon est attendu. Oui : notification à tout le monde, et le bon en grisé avec le motif dans la liste en attente. » Motif
// choisi dans une liste. Même question pour un arrêt sans panne. Obligatoire à partir des journées du 16/12/2026.
// =============================================================
export const DEBUT_JOURNEE_SOIR = "2026-12-16";
export const QUESTION_JOURNEE = "Avez-vous eu une journée complète sur votre camion, sans panne ni arrêt ?";
export const QUESTION_EMPECHE = "Cela vous a-t-il empêché de faire la journée complète ?";
export const AUTRE_MOTIF_SOIR = "Autre (à préciser)";
export const MOTIFS_PANNE_SOIR = ["Moteur", "Boîte de vitesses / embrayage", "Freinage", "Électricité / batterie", "Pneus / crevaison",
  "Hydraulique / benne", "Fuite (huile, eau, gasoil)", "Accident", AUTRE_MOTIF_SOIR];
export const MOTIFS_ARRET_SOIR = ["Pas de programme (en attente)", "Attente de chargement", "Attente de déchargement", "Pas de carburant",
  "Route fermée / pluie", "Arrêt demandé par le client", AUTRE_MOTIF_SOIR];
export const REPONSES_JOURNEE = [
  { k: "oui", libelle: "Oui, journée complète" },
  { k: "panne", libelle: "Non : il y a eu une panne" },
  { k: "arret", libelle: "Non : il y a eu un arrêt (sans panne)" },
];
/** Réponse du soir nettoyée : { reponse, motif, precision, empeche, complete, panne } ou null */
export function nettoyerJourneeSoir(x) {
  if (!x || typeof x !== "object" || !REPONSES_JOURNEE.some((r) => r.k === x.reponse)) return null;
  const t = (s, m) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, m);
  if (x.reponse === "oui") return { reponse: "oui", motif: "", precision: "", empeche: null, complete: true, panne: false };
  const liste = x.reponse === "panne" ? MOTIFS_PANNE_SOIR : MOTIFS_ARRET_SOIR;
  const motif = liste.includes(x.motif) ? x.motif : "";
  const empeche = x.empeche === true ? true : x.empeche === false ? false : null;
  return { reponse: x.reponse, motif, precision: t(x.precision, 200), empeche, complete: empeche === false, panne: x.reponse === "panne" };
}
/** Contrôle de la réponse du soir (liste d'erreurs) */
export function controlerJourneeSoir(x) {
  const j = nettoyerJourneeSoir(x);
  if (!j) return [`Répondez à la question : « ${QUESTION_JOURNEE} »`];
  if (j.reponse === "oui") return [];
  const e = [];
  if (!j.motif) e.push(j.panne ? "Choisissez le motif de la panne dans la liste." : "Choisissez le motif de l'arrêt dans la liste.");
  else if (j.motif === AUTRE_MOTIF_SOIR && j.precision.length < 4) e.push("Précisez le motif.");
  if (j.empeche === null) e.push(`Répondez : « ${QUESTION_EMPECHE} »`);
  return e;
}
/** La journée confirmée le soir donne-t-elle un bon ? true / false ; null = pas encore de réponse */
export const journeeProductive = (soir) => (soir?.journee ? soir.journee.complete === true : null);
/** Libellé du motif d'une journée non complète */
export const libelleJourneeSoir = (j) => (!j || j.complete ? "" : `${j.panne ? "Panne" : "Arrêt"} : ${j.motif === AUTRE_MOTIF_SOIR ? j.precision || "autre" : j.motif}${j.motif !== AUTRE_MOTIF_SOIR && j.precision ? ` (${j.precision})` : ""}`);
/**
 * Kilométrage cohérent (Mme SOULAMA, 12/12/2026) : un compteur qui recule ou qui avance plus qu'un camion ne peut rouler
 * est refusé. Au plus 1 200 km (ou 24 h d'horamètre) par jour écoulé depuis le dernier relevé.
 */
export const MAX_PAR_JOUR = { km: 1200, h: 24 };
export const MESSAGE_VERITE_COMPTEUR = "Un kilométrage faux fait perdre la ration du jour et expose à une sanction.";
const joursEcoules = (de, a) => {
  const x = Date.parse(`${de}T00:00:00Z`); const y = Date.parse(`${a}T00:00:00Z`);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.max(1, Math.round((y - x) / 86400000)) : 1;
};
const jjmm = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d.slice(5).split("-").reverse().join("/") : "");
/** Contrôle d'un saut de compteur ; `de` : relevé précédent { valeur, date } ; `a` : { valeur, date } ; @returns message ou null */
export function sautImpossible(de, a, unite = "km") {
  const v0 = Number(de?.valeur); const v1 = Number(a?.valeur);
  if (!Number.isFinite(v0) || !Number.isFinite(v1)) return null;
  const u = unite === "h" ? "h" : "km";
  const max = MAX_PAR_JOUR[u] * joursEcoules(de.date || a.date, a.date || de.date);
  if (v1 - v0 <= max) return null;
  return `Ce ${u === "h" ? "compteur horaire" : "kilométrage"} n'est pas possible : ${(v1 - v0).toLocaleString("fr-FR")} ${u} de plus que le dernier relevé (${v0.toLocaleString("fr-FR")} ${u}${de.date ? ` le ${jjmm(de.date)}` : ""}). Vérifiez le compteur. ${MESSAGE_VERITE_COMPTEUR}`;
}

export const ETATS_JOUR = {
  attendu: { libelle: "Situation non déclarée", couleur: "#ED7D31" },
  declaree: { libelle: "Déclarée – à confirmer", couleur: "#FFC000" },
  validee: { libelle: "Confirmée par le responsable", couleur: "#00B050" },
  retournee: { libelle: "Retournée – à corriger", couleur: "#C00000" },
  non_renseignee: { libelle: "Non renseignée (fin de journée)", couleur: "#C00000" },
};

/** États du pointage du soir */
export const ETATS_SOIR = {
  attendu: { libelle: "Fin de journée non pointée", couleur: "#ED7D31" },
  declaree: { libelle: "Fin de journée pointée", couleur: "#00B050" },
  non_renseignee: { libelle: "Fin de journée non renseignée", couleur: "#C00000" },
};

export const MOMENTS = ["matin", "soir"];

export const CONFIG_POINTAGE_DEFAUT = {
  heure: "08:00", // pointage du matin
  fin: "20:00", // clôture des rappels du matin
  heureSoir: "21:00", // pointage du soir (fin de journée)
  finSoir: "23:30", // clôture des rappels du soir
  actif: false, // pointage en service (rappels, accès des personnes attendues)
  sitesPilotes: [], // pilote sur tous les sites à la fois (décision de David du 08/11/2026) : attendus = inscrits du planning
  superviseurs: [], // responsables de TOUS les sites [{ uid, nom }] : les superviseurs changent de site
  rhUids: [], // destinataires RH du point de fin de journée
};

const hhmm = (s, defaut) => (/^\d{2}:\d{2}$/.test(String(s || "")) ? String(s) : defaut);
const minutes = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

/** Configuration complète et propre */
export function fusionnerConfigPointage(c) {
  const x = { ...CONFIG_POINTAGE_DEFAUT, ...(c || {}) };
  x.heure = hhmm(x.heure, CONFIG_POINTAGE_DEFAUT.heure);
  x.fin = hhmm(x.fin, CONFIG_POINTAGE_DEFAUT.fin);
  if (minutes(x.fin) <= minutes(x.heure)) x.fin = CONFIG_POINTAGE_DEFAUT.fin;
  x.heureSoir = hhmm(x.heureSoir, CONFIG_POINTAGE_DEFAUT.heureSoir);
  x.finSoir = hhmm(x.finSoir, CONFIG_POINTAGE_DEFAUT.finSoir);
  if (minutes(x.heureSoir) < minutes(x.fin)) x.heureSoir = CONFIG_POINTAGE_DEFAUT.heureSoir;
  if (minutes(x.finSoir) <= minutes(x.heureSoir)) x.finSoir = CONFIG_POINTAGE_DEFAUT.finSoir;
  // Ancienne configuration par site (v62-v63) : en service dès qu'un site était coché
  x.actif = c?.actif !== undefined ? c.actif === true : Array.isArray(c?.sitesActifs) && c.sitesActifs.length > 0;
  delete x.sitesActifs;
  const vus = new Set();
  x.superviseurs = (Array.isArray(x.superviseurs) ? x.superviseurs : [])
    .filter((s) => s?.uid && !vus.has(s.uid) && vus.add(s.uid))
    .map((s) => ({ uid: String(s.uid), nom: String(s.nom || "").trim().slice(0, 80) }));
  // Valideurs par site (Mme SOULAMA, 14/12/2026) : ajoutés aux responsables du Pointage (sauf la RH nommée, lectrice)
  x.validateursSites = nettoyerValidateurs(x.validateursSites);
  // Le valideur « là où il se trouve » (clé "*") n'est pas ajouté aux responsables : il valide sur son seul site du jour
  for (const v of Object.entries(x.validateursSites).filter(([k]) => k !== "*").flatMap(([, l]) => l)) {
    if (vus.has(v.uid) || estResponsableNomme(v.nom)) continue;
    vus.add(v.uid);
    x.superviseurs.push({ uid: v.uid, nom: v.nom, validateur: true });
  }
  // Suppléants du valideur absent (16/12/2026) : lecture des journées comme les valideurs
  const sup = nettoyerValidateurs(x.suppleantsSites);
  delete sup["*"];
  x.suppleantsSites = sup;
  x.validateurUids = [...new Set([...validateurUids(x.validateursSites), ...validateurUids(sup)])];
  // Suppression d'un pointage erroné, même confirmé (Mme SOULAMA, 15/12/2026 : « donner l'autorisation à Seka ») :
  // en plus de la RAF, de la Direction et du support
  const vusS = new Set();
  x.suppresseurs = (Array.isArray(x.suppresseurs) ? x.suppresseurs : [])
    .filter((s) => s?.uid && !vusS.has(String(s.uid)) && vusS.add(String(s.uid)))
    .map((s) => ({ uid: String(s.uid), nom: String(s.nom || "").replace(/\s+/g, " ").trim().slice(0, 80) }));
  x.suppresseurUids = x.suppresseurs.map((s) => s.uid);
  // Gestion des pointages, tous sites (18/12/2026) : ils lisent les journées de tous les sites comme les valideurs
  x.validateurUids = [...new Set([...x.validateurUids, ...x.suppresseurUids])];
  // Rayon de pointage élargi par personne (18/12/2026)
  x.margesZone = nettoyerMarges(x.margesZone);
  // Pointage assisté permis même à Tongon (Mme SOULAMA, 21/12/2026 : « Landry aimerait pointer à la place de certains
  // chauffeurs ») : ces personnes sont aussi responsables du Pointage ; la journée reste à confirmer par le valideur.
  const vusA = new Set();
  x.assistesAutonome = (Array.isArray(x.assistesAutonome) ? x.assistesAutonome : [])
    .filter((s) => s?.uid && !vusA.has(String(s.uid)) && vusA.add(String(s.uid)))
    .map((s) => ({ uid: String(s.uid), nom: String(s.nom || "").replace(/\s+/g, " ").trim().slice(0, 80) }));
  x.assistesAutonomeUids = x.assistesAutonome.map((s) => s.uid);
  for (const a of x.assistesAutonome) if (!x.superviseurs.some((s) => s.uid === a.uid)) x.superviseurs.push({ uid: a.uid, nom: a.nom, assisteAutonome: true });
  x.superviseurUids = x.superviseurs.map((s) => s.uid);
  x.rhUids = [...new Set((Array.isArray(x.rhUids) ? x.rhUids : []).map(String).filter(Boolean))];
  // Tous les sites en service (08/11/2026) : un ancien choix d'un seul site enregistré est ignoré
  x.sitesPilotes = [];
  return x;
}

/**
 * Coordinateurs des Opérations = responsables du Pointage (demande de David du 05/11/2026, TRAORE IBRAHIMA) : ajoutés
 * aux responsables (Équipe du jour, pointage assisté, confirmation, rappels, alertes) sans être enregistrés dans les
 * Réglages du Pointage ; retirés d'office s'ils ne sont plus coordinateurs.
 */
export function avecCoordinateurs(config, cfgOps) {
  const coord = (Array.isArray(cfgOps?.coordinateurs) ? cfgOps.coordinateurs : []).filter((x) => x?.uid);
  const deja = new Set(config.superviseurUids || []);
  const ajouts = coord.filter((x) => !deja.has(x.uid)).map((x) => ({ uid: String(x.uid), nom: String(x.nom || "").trim().slice(0, 80), coordinateur: true }));
  if (!ajouts.length) return config;
  return { ...config, superviseurs: [...(config.superviseurs || []), ...ajouts], superviseurUids: [...(config.superviseurUids || []), ...ajouts.map((x) => x.uid)] };
}

/** Fenêtre d'un pointage (matin ou soir) en minutes depuis minuit */
export function fenetre(config, moment = "matin") {
  const c = fusionnerConfigPointage(config);
  return moment === "soir" ? { debut: minutes(c.heureSoir), fin: minutes(c.finSoir) } : { debut: minutes(c.heure), fin: minutes(c.fin) };
}

/** Période de service du pointage, fixée par le serveur : chaque remise en service repart de ce jour */
export function periodeService(avant, actif, date) {
  if (actif) return { enServiceDepuis: (avant?.actif && avant.enServiceDepuis) || date, arreteLe: null };
  return { enServiceDepuis: avant?.enServiceDepuis || null, arreteLe: avant?.actif ? date : avant?.arreteLe || null };
}

/**
 * Cadence des sollicitations (section 22) : à l'heure prévue, +30 min, +1 h, puis toutes les 2 h
 * jusqu'à la fin de la fenêtre. Rang 2 (2e rappel) : alerte nominative aux responsables.
 * @returns minutes depuis minuit de chaque envoi
 */
export function cadenceRappels(config, moment = "matin") {
  const { debut, fin } = fenetre(config, moment);
  const l = [debut, debut + 30, debut + 60];
  for (let t = debut + 180; t < fin; t += 120) l.push(t);
  return l.filter((t) => t < fin);
}
export const RANG_ESCALADE = 2;

/** Date métier (AAAA-MM-JJ) et minutes depuis minuit, heure d'Abidjan (UTC+0) */
export function horloge(ms = Date.now()) {
  const d = new Date(ms);
  const date = d.toISOString().slice(0, 10);
  return { date, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** Prochain rang de sollicitation dû (ou null), sachant les rangs déjà envoyés */
export function rangDu(config, minutesMaintenant, dejaEnvoyes = [], moment = "matin") {
  const cad = cadenceRappels(config, moment);
  let dernier = -1;
  cad.forEach((t, i) => { if (t <= minutesMaintenant) dernier = i; });
  if (dernier < 0 || dejaEnvoyes.includes(dernier)) return null;
  return dernier;
}

/** La fenêtre (matin ou soir) est-elle close ? */
export const fenetreClose = (config, minutesMaintenant, moment = "matin") => minutesMaintenant >= fenetre(config, moment).fin;

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/** Clé d'une personne : son compte, sinon son nom (personnel sans compte, pointé par son responsable) */
export const clePersonne = (m) => (m?.uid ? `u:${m.uid}` : `n:${norm(m?.nom).replace(/[^a-z0-9]+/g, "-")}`);
/** Clé d'un site (identifiant de document) */
export const cleSite = (site) => norm(site).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
/** Identifiant du document d'une journée */
export const idJour = (date, cle) => `${date}_${cle}`.replace(/[^\w:.-]/g, "-");

/** Document de la liste unique des personnes attendues (pointage_equipes/tous) */
export const ID_PARTICIPANTS = "tous";

/** Personnes attendues au pointage, nettoyées, sans doublon. Les responsables sont dans la configuration. */
export function nettoyerEquipe(e) {
  const vus = new Set();
  const membres = (Array.isArray(e?.membres) ? e.membres : [])
    .map((m) => ({ nom: String(m?.nom || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 80), uid: m?.uid ? String(m.uid) : null, fonction: String(m?.fonction || "").trim().slice(0, 60) }))
    .filter((m) => m.nom.length >= 3)
    .map((m) => ({ ...m, cle: clePersonne(m) }))
    .filter((m) => !vus.has(m.cle) && vus.add(m.cle));
  return { membres };
}

/**
 * Liste des personnes attendues à partir des documents `pointage_equipes` : la liste unique « tous »,
 * ou à défaut l'union des anciennes équipes par site (v62-v63).
 */
export function participantsDe(docs) {
  const tous = (docs || []).find((d) => d.id === ID_PARTICIPANTS);
  if (tous) return tous.membres || [];
  const vus = new Set();
  return (docs || []).flatMap((d) => d.membres || []).filter((m) => m?.cle && !vus.has(m.cle) && vus.add(m.cle));
}

/**
 * Chauffeurs ajoutés au personnel → Pointage (demande de David du 04/11/2026, cas de KONATE OUMAR) : la liste du pointage
 * est celle des chauffeurs et conducteurs d'engins du personnel ; tout chauffeur ajouté ensuite dans Caisse > Paramètres >
 * Personnel est attendu tout de suite, sans retoucher les Réglages (même clé que s'il y avait été ajouté à la main).
 */
export const CATEGORIES_POINTAGE = ["CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS"];
/**
 * Débâcheurs (décision de David du 10/11/2026, signalement de Tongon) : attendus d'office comme les chauffeurs, avec droit
 * à la ration. Reconnus par la catégorie MANUTENTION ou par le poste (« DEBACHEUR », « Bâcheur », « aide chauffeur (bâcheur) »).
 */
export const CATEGORIES_POINTAGE_AUTRES = ["MANUTENTION"];
const POSTE_DEBACHEUR = /B[AÂ]CH/i;
/**
 * Maintenanciers de terrain (signalement de Tongon du 10/11/2026 : 11 maintenanciers absents du pointage, donc sans ration) :
 * catégorie MAINTENANCE attendue d'office (mécaniciens, pneumaticiens, graisseurs, aides…), sauf l'encadrement
 * (responsable, assistant, superviseur) et le coursier, qui ne font pas de journée sur site.
 */
export const CATEGORIES_POINTAGE_MAINTENANCE = ["MAINTENANCE"];
const POSTE_ENCADREMENT = /RESPONSABLE|ASSISTANT|SUPERVISEUR|COURSIER/i;
/**
 * Réorganisation du 12/12/2026 (Mme SOULAMA) : « même l'administratif doit pointer pour prétendre à un salaire ».
 * Tout le personnel de la liste est attendu au pointage ; les anciennes règles par catégorie restent pour mémoire.
 */
export const attenduDOffice = (p) => !!String(p?.nom || "").trim();
export const attenduDOfficeAvant = (p) => {
  const cat = String(p?.categorie || "").toUpperCase();
  const poste = String(p?.poste || "");
  return CATEGORIES_POINTAGE.includes(cat) || CATEGORIES_POINTAGE_AUTRES.includes(cat) || POSTE_DEBACHEUR.test(poste)
    || (CATEGORIES_POINTAGE_MAINTENANCE.includes(cat) && !POSTE_ENCADREMENT.test(poste));
};
/** Personnel administratif (catégorie ADMINISTRATION de la liste du personnel) : pas de photo au pointage (12/12/2026) */
export const CATEGORIES_ADMINISTRATIVES = ["ADMINISTRATION"];
export const estAdministratif = (m) => CATEGORIES_ADMINISTRATIVES.includes(String(m?.categorie || "").toUpperCase());
/** Mêmes mots dans n'importe quel ordre (« KONATE OUMAR » = « OUMAR KONATE ») */
export const cleMotsPointage = (nom) => String(nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
const FONCTION_CONDUITE = /CHAUFF|CONDUC|OP[EÉ]RAT/i;
/**
 * Synchro complète (demande de David du 04/11/2026, deux KONATE OUMAR) : la liste du pointage suit la liste du personnel.
 * 1. Un nom n'apparaît qu'une fois, quel que soit l'ordre des mots : on garde la ligne reliée à un compte, sinon celle qui
 *    porte le nom exact du personnel, sinon la première.
 * 2. Un chauffeur / conducteur sans compte retiré du personnel n'est plus attendu (seulement si la liste du personnel est lue).
 * 3. Les chauffeurs et conducteurs d'engins du personnel absents de la liste sont ajoutés.
 * Les journées déjà enregistrées ne sont jamais touchées.
 */
export function avecChauffeursDuPersonnel(participants = [], personnel = []) {
  const pers = (Array.isArray(personnel) ? personnel : []).filter((p) => p?.nom);
  const exacts = new Set(pers.map((p) => clePlanning(p.nom)));
  const mots = new Set(pers.map((p) => cleMotsPointage(p.nom)));
  const rang = (m) => (m.uid ? 0 : exacts.has(clePlanning(m.nom)) ? 1 : 2);
  const garde = new Map();
  for (const m of participants) {
    if (!m?.nom) continue;
    if (pers.length && !m.uid && FONCTION_CONDUITE.test(String(m.fonction || "")) && !mots.has(cleMotsPointage(m.nom))) continue;
    const k = cleMotsPointage(m.nom);
    const avant = garde.get(k);
    if (!avant || rang(m) < rang(avant)) garde.set(k, m);
  }
  const categorieDe = new Map(pers.map((p) => [cleMotsPointage(p.nom), String(p.categorie || "")]));
  const retenus = participants.filter((m) => m?.nom && garde.get(cleMotsPointage(m.nom)) === m)
    .map((m) => (m.categorie || !categorieDe.get(cleMotsPointage(m.nom)) ? m : { ...m, categorie: categorieDe.get(cleMotsPointage(m.nom)) }));
  const vus = new Set(retenus.map((m) => cleMotsPointage(m.nom)));
  const ajouts = pers
    .filter((p) => attenduDOffice(p) && !vus.has(cleMotsPointage(p.nom)) && vus.add(cleMotsPointage(p.nom)))
    .map((p) => ({ nom: String(p.nom).replace(/\s+/g, " ").trim().toUpperCase(), uid: null, fonction: String(p.poste || "").slice(0, 60), categorie: String(p.categorie || ""), cle: clePersonne({ nom: p.nom }) }));
  return [...retenus, ...ajouts];
}

/**
 * Planning → Pointage (demande du 04/11/2026) : une personne attendue sans compte relié reçoit le compte actif portant
 * exactement son nom (un seul), sans changer sa clé : elle se pointe elle-même, voit sa journée et reçoit les rappels.
 */
export function avecComptes(participants, comptes = []) {
  const parNom = new Map();
  comptes.filter((c) => c?.uid && c.actif !== false).forEach((c) => { const k = clePlanning(c.nom); parNom.set(k, parNom.has(k) ? null : c.uid); });
  const pris = new Set(participants.map((m) => m.uid).filter(Boolean));
  return participants.map((m) => {
    if (m.uid) return m;
    const uid = parNom.get(clePlanning(m.nom));
    if (!uid || pris.has(uid)) return m;
    pris.add(uid);
    return { ...m, uid };
  });
}

/**
 * Superviseurs dans la liste du pointage (signalement du 09/11/2026 : OUATTARA IBRAHIMA, superviseur, introuvable dans
 * l'Équipe du jour) : chaque responsable du Pointage (superviseurs et coordinateurs des Réglages) qui n'est ni chauffeur de la
 * liste ni inscrit au planning y est ajouté sous la clé de son compte (`u:{uid}`, la même que « Ma journée ») ; un autre
 * responsable peut ainsi le retrouver, le pointer et confirmer sa journée. Les responsables nommés du siège (RH, finances)
 * ne sont pas ajoutés : ils ne sont pas attendus sur site.
 */
export function avecSuperviseurs(participants = [], config = {}) {
  const l = [...(participants || [])];
  const uids = new Set(l.map((m) => m.uid).filter(Boolean));
  const noms = new Set(l.map((m) => cleSansOrdre(m.nom)));
  for (const s of config?.superviseurs || []) {
    if (!s?.uid || !s.nom || uids.has(s.uid) || estResponsableNomme(s.nom) || noms.has(cleSansOrdre(s.nom))) continue;
    const nom = String(s.nom).replace(/\s+/g, " ").trim().toUpperCase();
    l.push({ cle: clePersonne({ uid: s.uid }), nom, uid: String(s.uid), fonction: s.coordinateur ? "Coordinateur" : "Superviseur" });
    uids.add(s.uid); noms.add(cleSansOrdre(nom));
  }
  return l;
}

/** La personne connectée dans la liste : par son compte ; un superviseur du Pointage peut toujours se pointer lui-même */
export function membreConnecte(participants, u, config) {
  const m = participants.find((x) => x.uid && x.uid === u.uid);
  if (m) return m;
  return (config?.superviseurUids || []).includes(u.uid) ? { cle: clePersonne({ uid: u.uid }), nom: u.nom, uid: u.uid, fonction: "Superviseur" } : null;
}

/**
 * Lecture de tous les pointages : RH habilités seulement (réorganisation du 12/12/2026 : chaque service ne voit que son site,
 * seuls les RH et la Direction voient tout ; le service financier reçoit la liste du 18 et la synthèse de paie)
 */
export const ROLES_LECTURE_POINTAGE = [];

/**
 * Sites dont une personne voit le pointage (réorganisation du 12/12/2026) : `null` = tous les sites (Direction, support, RH,
 * responsables et coordinateurs des Opérations) ; sinon la liste de ses sites (superviseurs et dispatcheurs des Opérations,
 * Hors site compris s'il y est habilité). Liste vide = aucun site attribué : rien à voir tant que la Direction ne coche pas.
 */
export function sitesVisiblesPointage(u, cfgOps, { habiliteUids = [], gestionnaireUids = [] } = {}) {
  if (!u) return [];
  if (u.roleCaisse === "DG" || u.support || estResponsableNomme(u.nom) || pointeTousSites(u.nom) || habiliteUids.includes(u.uid) || gestionnaireUids.includes(u.uid)) return null;
  const est = (l) => (Array.isArray(l) ? l : []).some((x) => x?.uid === u.uid);
  if (est(cfgOps?.responsables) || est(cfgOps?.coordinateurs)) return null;
  const sites = new Set();
  for (const s of cfgOps?.superviseurs || []) {
    if (s?.uid !== u.uid) continue;
    (s.sites || []).forEach((x) => sites.add(x));
    if (s.horsSite) sites.add("Hors site");
  }
  for (const d of cfgOps?.dispatcheurs || []) if (d?.uid === u.uid) (d.sites || []).forEach((x) => sites.add(x));
  return [...sites].sort();
}
export const lecteurPointage = (u, habiliteUids = []) => !!u && (ROLES_LECTURE_POINTAGE.includes(u.roleCaisse) || habiliteUids.includes(u.uid));

/**
 * Personnes attendues au pointage = inscrits du planning (processus de Mme SOULAMA, 08/11/2026 : la RH planifie, le superviseur
 * pointe), même absents de la liste ; `sites` vide = tous les sites (pilote sur tous les sites à la fois)
 */
export function attendusPilote(participants, planningDocs, sites = []) {
  const parCle = new Map((participants || []).map((m) => [clePlanning(m.nom), m]));
  // Même personne avec les mots dans un autre ordre (« KONATE OUMAR » au planning, « OUMAR KONATE » dans la liste)
  const parMots = new Map();
  for (const m of participants || []) { const k = cleSansOrdre(m.nom); parMots.set(k, parMots.has(k) ? null : m); }
  return (planningDocs || []).filter((d) => d && !d.retire && (!sites?.length || sites.includes(d.site)))
    .map((d) => parCle.get(clePlanning(d.nom)) || parMots.get(cleSansOrdre(d.nom)) || { cle: clePersonne({ nom: d.nom }), nom: d.nom, uid: null, fonction: d.poste || "" });
}

/**
 * Personnes proposées aux superviseurs pour le pointage (décision de David du 08/11/2026) : tout le personnel de la liste,
 * planifié ou non, en repos ou non, plus les inscrits du planning absents de la liste. Le planning ne bloque plus le
 * pointage ; il sert aux rappels et la ration reste liée au pointage confirmé.
 */
export function attendusTous(participants = [], planningDocs = []) {
  const l = [...(participants || [])];
  const cles = new Set(l.map((m) => clePlanning(m.nom)));
  const mots = new Set(l.map((m) => cleSansOrdre(m.nom)));
  for (const d of planningDocs || []) {
    if (!d?.nom || d.retire || cles.has(clePlanning(d.nom)) || mots.has(cleSansOrdre(d.nom))) continue;
    l.push({ cle: clePersonne({ nom: d.nom }), nom: d.nom, uid: null, fonction: d.poste || "" });
    cles.add(clePlanning(d.nom)); mots.add(cleSansOrdre(d.nom));
  }
  return l;
}

/** Dernier site déclaré par la personne (pour proposer le même le lendemain) */
export const dernierSite = (jours) => (jours || []).find((j) => j.site)?.site || "";

/**
 * Contrôle d'une déclaration (PNT-09, VEH-01 à VEH-03, NTF-07) ; `dernierCompteur` = dernière valeur
 * connue du véhicule (VEH-04). @returns liste d'erreurs (vide = recevable)
 */
/** Réorganisation du 12/12/2026 : localisation obligatoire pour tous ; « Hors site » toujours précisé */
export const MESSAGE_GPS_OBLIGATOIRE = "Localisation obligatoire pour pointer : activez la localisation du téléphone, puis réessayez.";
/** Siège (14/12/2026, Mme SOULAMA) : une photo OU la localisation, l'une des deux suffit */
export const MESSAGE_SIEGE_PREUVE = "Au siège : prenez une photo ou activez la localisation du téléphone (l'un des deux suffit).";
export const MESSAGE_PRECISION_HORS_SITE = "Hors site : précisez où vous êtes (ville, garage, client, trajet).";
export const gpsValide = (g) => g != null && g.lat != null && g.lng != null && Number.isFinite(Number(g.lat)) && Number.isFinite(Number(g.lng))
  && Math.abs(Number(g.lat)) <= 90 && Math.abs(Number(g.lng)) <= 180;

export function controlerDeclaration(v, { dernierCompteur = null, dateDernier = "", date = "", assiste = false, administratif = false, superviseur = false, nonChauffeur = false, registre = null } = {}) {
  const e = [];
  const s = situationDe(v?.situation);
  if (!s) return ["Choisir la situation du jour."];
  if (!String(v.site || "").trim()) e.push("Indiquer le site où vous êtes aujourd'hui (le siège, un site ou « Hors site »).");
  if (String(v.site || "").trim() === "Hors site" && String(v.precisionSite || "").trim().length < 3) e.push(MESSAGE_PRECISION_HORS_SITE);
  const siege = estSiege(v.site);
  if (siege) { if (!gpsValide(v.gps) && !v.photo) e.push(MESSAGE_SIEGE_PREUVE); }
  else if (!gpsValide(v.gps)) e.push(MESSAGE_GPS_OBLIGATOIRE);
  if (siege && !SITUATIONS_SIEGE.includes(s.k)) return [...e, MESSAGE_SIEGE_CAMION];
  if (siege) administratif = true;
  // Superviseur (16/12/2026) : sans camion, sans motif à choisir ni photo obligatoire ; la localisation fait foi
  // … sauf avec un véhicule de service des superviseurs (21/12/2026)
  if (superviseur && s.vehicule && String(v.vehicule || "").trim() && !estVehiculeSuperviseur(v.vehicule, registre)) return [...e, MESSAGE_SUPERVISEUR_CAMION];
  if (superviseur) administratif = true;
  if (s.vehicule) {
    if (!String(v.vehicule || "").trim()) e.push("Choisir le camion ou l'engin.");
    const n = Number(v.compteur);
    if (v.compteur === "" || v.compteur === null || v.compteur === undefined || !Number.isFinite(n) || n < 0) {
      e.push(v.unite === "h" ? "Saisir l'horamètre de départ." : "Saisir le kilométrage de départ.");
    } else if (dernierCompteur !== null && n < dernierCompteur) {
      e.push(`Ce ${v.unite === "h" ? "compteur horaire" : "kilométrage"} n'est pas possible : il est inférieur au dernier relevé de ce véhicule (${dernierCompteur} ${v.unite === "h" ? "h" : "km"}). Vérifiez le compteur, ou demandez au superviseur de corriger ce relevé. ${MESSAGE_VERITE_COMPTEUR}`);
    } else if (dernierCompteur !== null) {
      const saut = sautImpossible({ valeur: dernierCompteur, date: dateDernier }, { valeur: n, date }, v.unite);
      if (saut) e.push(saut);
    }
  }
  if (s.motif && !siege && !superviseur && !nonChauffeur && !MOTIFS_CHOIX_SANS_CAMION.includes(v.motif)) e.push("Choisissez ce que vous faites sans camion : bennage, courses pour un superviseur, bâcheur / débâcheur, travail sur le site sans camion, repos à la villa, camion en panne ou deuxième chauffeur.");
  if (s.motif && !siege && !superviseur && v.motif === MOTIF_COMMISSION && String(v.superviseurCommission || "").trim().length < 3) e.push("Indiquer le superviseur qui vous a commissionné.");
  if (s.motif && !siege && !superviseur && v.motif === MOTIF_CAMION_PARTAGE && !String(v.camionPartage || "").trim()) e.push("Indiquer le camion sur lequel vous êtes deuxième chauffeur.");
  if (s.lieu && String(v.lieu || "").trim().length < 3) e.push("Indiquer le lieu ou le trajet.");
  if (s.commentaire && String(v.commentaire || "").trim().length < 4) e.push("Préciser la situation (commentaire obligatoire).");
  if (s.photo && !v.photo && !(administratif && !s.vehicule)) e.push(s.vehicule ? "Photo du compteur obligatoire." : "Photo obligatoire.");
  if (assiste && String(v.motifAssistance || "").trim().length < 4) e.push("Indiquer pourquoi vous pointez à la place de la personne.");
  return e;
}

/** Le pointage du soir est-il attendu pour cette journée ? (situation du matin déclarée, hors malade / congé) */
/** Situations du siège qui gardent une fin de journée : la journée quitte le siège (mixte, mission) */
export const SOIR_AU_SIEGE = ["mixte", "mission"];
/**
 * Fin de service attendue (Mme SOULAMA, 18/12/2026 : « tous les collaborateurs doivent pointer leurs arrivées et fin de
 * service ») : siège compris, alors que la v430 l'avait retirée au siège. `SOIR_AU_SIEGE` reste pour l'historique.
 */
export const soirAttendu = (j) => !!situationDe(j?.situation)?.soir && ["declaree", "validee", "retournee"].includes(j?.etat);
/** Rappel affiché à chaque pointage (18/12/2026) */
export const MESSAGE_ARRIVEE_FIN = "Pointez votre arrivée dès que vous arrivez, et votre fin de service avant de partir. Sans les deux, votre journée n'est pas complète.";
/**
 * Photo de l'agent (Mme SOULAMA, 18/12/2026 : « lors des pointages il y a normalement la photo de l'agent ») : à partir du
 * 19/12/2026, sur tous les sites, siège compris, chaque pointage d'arrivée porte une photo de la personne prise en direct
 * (jamais la galerie), en plus de la photo du compteur pour un chauffeur. Pas pour malade ni congé (la personne n'est pas
 * là), ni pour un jour passé pointé après coup, ni pour le second service d'un porte-char (déjà photographié le matin).
 * À Tongon (pointage autonome), la photo du pointage est déjà celle de la personne.
 */
export const DEBUT_PHOTO_AGENT = "2026-12-19";
export const MESSAGE_PHOTO_AGENT = "Prenez la photo de la personne, en direct : elle est obligatoire à chaque pointage.";
export const MESSAGE_PHOTO_AGENT_GALERIE = "La photo de la personne doit être prise en direct avec l'appareil photo de l'application : une photo de la galerie n'est pas acceptée.";
export function photoAgentExigee({ situation, date = "", passe = false, second = false } = {}) {
  const s = situationDe(situation);
  return !!s?.photo && String(date || "") >= DEBUT_PHOTO_AGENT && !passe && !second;
}
/** Photo de la personne d'une journée : photo de l'agent, ou à Tongon la photo du pointage autonome */
export const photoDeLaPersonne = (j) => j?.photoAgent?.url ? j.photoAgent : j?.autonome && j?.photo?.url ? j.photo : null;

/** Fin de journée pas encore pointée */
export const soirOuvert = (j) => soirAttendu(j) && j?.soir?.etat !== "declaree";

/**
 * Service de nuit (remarque d'un superviseur du 08/11/2026 : service de 18 h à 4 h le lendemain) : la fin de journée de
 * la veille se pointe le lendemain matin, jusqu'à midi ; au-delà, elle se régularise avec les RH.
 */
export const HEURE_LIMITE_VEILLE = 12;
export const veilleDe = (date) => new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
export const finDeVeillePossible = (ms = Date.now()) => horloge(ms).minutes < HEURE_LIMITE_VEILLE * 60;

const plaque = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const nombreSaisi = (x) => (x === "" || x === null || x === undefined ? NaN : Number(x));

/**
 * Changement de camion pendant la journée (signalement d'un superviseur du 13/11/2026 : chauffeurs partis de Fonondara
 * pour Hors site sur un camion plateau) : compteur de l'ancien camion à la remise, nouveau camion et son compteur à la
 * prise. Le compteur de fin est alors celui du nouveau camion. @returns changement nettoyé, ou null
 */
export function nettoyerChangement(c) {
  if (!c || typeof c !== "object" || !String(c.vehicule || "").trim()) return null;
  const n = (x) => (x === "" || x === null || x === undefined || !Number.isFinite(Number(x)) ? "" : Number(x));
  return { vehicule: String(c.vehicule).trim().toUpperCase().slice(0, 40), unite: c.unite === "h" ? "h" : "km", compteurRemise: n(c.compteurRemise), compteurPrise: n(c.compteurPrise) };
}

/**
 * Contrôle du pointage du soir (PNT-04, VEH-02) : compteur de fin ≥ départ (même valeur acceptée avec
 * un motif : attente, pas de déplacement), photo obligatoire. Avec un changement de camion : remise de l'ancien ≥ départ,
 * prise du nouveau ≥ son dernier relevé connu (`dernierNouveau`), fin ≥ prise. @returns liste d'erreurs
 */
export function controlerFinDeJournee(v, jour, { assiste = false, dernierNouveau = null, administratif = false } = {}) {
  const e = [];
  const s = situationDe(jour?.situation);
  if (!s?.soir) return ["Aucun pointage du soir pour cette situation."];
  // Journée complète confirmée le soir (15/12/2026) : obligatoire avec un camion à partir du 16/12/2026 ; le kilométrage
  // de fin devient facultatif (sauf changement de camion)
  const journee = s.vehicule ? nettoyerJourneeSoir(v.journee) : null;
  if (s.vehicule && (v.journee || String(jour?.date || "") >= DEBUT_JOURNEE_SOIR)) e.push(...controlerJourneeSoir(v.journee));
  // Camion tombé en panne dans la journée (ancien formulaire) : un compteur inchangé est expliqué par la panne
  const panne = !!s.vehicule && ((v.panne === true && !journee) || (journee && !journee.complete));
  if (v.panne === true && !journee && v.changement) e.push("Camion en panne : ne cochez pas « J'ai changé de camion » en même temps.");
  const ch = s.vehicule ? nettoyerChangement(v.changement) : null;
  if (s.vehicule && v.changement && !ch) e.push("Choisir le nouveau camion.");
  if (ch) {
    const depart = Number(jour.details?.compteur);
    const h0 = jour.details?.unite === "h";
    const remise = nombreSaisi(ch.compteurRemise);
    const prise = nombreSaisi(ch.compteurPrise);
    const h = ch.unite === "h";
    if (plaque(ch.vehicule) === plaque(jour.details?.vehicule)) e.push("Le nouveau camion est le même que celui du matin.");
    if (!Number.isFinite(remise) || remise < 0) e.push(`Saisir ${h0 ? "l'horamètre" : "le kilométrage"} de ${jour.details?.vehicule || "l'ancien camion"} quand vous l'avez laissé.`);
    else if (Number.isFinite(depart) && remise < depart) e.push(`${jour.details?.vehicule} : le compteur à la remise ne peut pas être inférieur au départ du matin (${depart} ${h0 ? "h" : "km"}).`);
    if (!Number.isFinite(prise) || prise < 0) e.push(`Saisir ${h ? "l'horamètre" : "le kilométrage"} de ${ch.vehicule} quand vous l'avez pris.`);
    else if (dernierNouveau !== null && prise < dernierNouveau) e.push(`${ch.vehicule} : compteur à la prise inférieur au dernier relevé de ce véhicule (${dernierNouveau} ${h ? "h" : "km"}) : vérifiez, ou demandez au superviseur de corriger ce relevé.`);
    const n = Number(v.compteurFin);
    if (v.compteurFin === "" || v.compteurFin == null || !Number.isFinite(n) || n < 0) e.push(h ? "Saisir l'horamètre de fin du nouveau camion." : "Saisir le kilométrage de fin du nouveau camion.");
    else if (Number.isFinite(prise) && n < prise) e.push(`${ch.vehicule} : le compteur de fin ne peut pas être inférieur à la prise (${prise} ${h ? "h" : "km"}).`);
    else if (Number.isFinite(prise) && n === prise && remise === depart && String(v.motifEcart || "").trim().length < 4) e.push("Compteurs inchangés : indiquez pourquoi (attente, pas de déplacement…).");
  } else if (s.vehicule) {
    const depart = Number(jour.details?.compteur);
    const n = Number(v.compteurFin);
    const h = jour.details?.unite === "h";
    const facultatif = !!journee || String(jour?.date || "") >= DEBUT_JOURNEE_SOIR;
    if (v.compteurFin === "" || v.compteurFin == null) { if (!facultatif) e.push(h ? "Saisir l'horamètre de fin." : "Saisir le kilométrage de fin."); }
    else if (!Number.isFinite(n) || n < 0) e.push(h ? "Horamètre de fin invalide." : "Kilométrage de fin invalide.");
    else if (Number.isFinite(depart) && n < depart) e.push(`Le compteur de fin ne peut pas être inférieur au départ (${depart} ${h ? "h" : "km"}) : si vous avez changé de camion pendant la journée, cochez « J'ai changé de camion ».`);
    else if (Number.isFinite(depart) && n === depart && !panne && String(v.motifEcart || "").trim().length < 4) e.push("Compteur inchangé : indiquez pourquoi (attente, pas de déplacement, camion en panne…).");
    else if (Number.isFinite(depart)) {
      const saut = sautImpossible({ valeur: depart, date: jour.date }, { valeur: n, date: jour.date }, h ? "h" : "km");
      if (saut) e.push(saut.replace("que le dernier relevé", "que le départ du matin"));
    }
  }
  // Siège = administratif (14/12/2026) : pas de photo sans camion
  const sansPhoto = !s.vehicule && (administratif || estSiege(jour?.site));
  if (!v.photo && !sansPhoto) e.push(s.vehicule ? "Photo du compteur obligatoire." : "Photo obligatoire.");
  if (assiste && String(v.motifAssistance || "").trim().length < 4) e.push("Indiquer pourquoi vous pointez à la place de la personne.");
  return e;
}

/** Distance (km) ou durée (h) de la journée, calculée, jamais saisie (VEH-02) */
export function ecartCompteur(j) {
  const a = Number(j?.details?.compteur);
  const b = Number(j?.soir?.compteurFin);
  const ch = j?.soir?.changement;
  if (ch) {
    // Changement de camion : distance sur l'ancien (départ → remise) + sur le nouveau (prise → fin)
    const r = nombreSaisi(ch.compteurRemise);
    const p = nombreSaisi(ch.compteurPrise);
    return [a, r, p, b].every(Number.isFinite) && r >= a && b >= p ? (r - a) + (b - p) : null;
  }
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? b - a : null;
}

/** Résumé d'une journée pour la liste de l'équipe */
export function resumeJour(j) {
  const s = situationDe(j?.situation);
  if (!s) return "";
  const d = j.details || {};
  if (s.vehicule) {
    const ecart = ecartCompteur(j);
    const ch = j.soir?.changement;
    if (ch) return `${s.court} · ${d.vehicule || ""} → ${ch.vehicule} (changement de camion)${ecart !== null ? ` · ${ecart} ${d.unite === "h" ? "h" : "km"}` : ""}`;
    return `${s.court} · ${d.vehicule || ""} · ${d.compteur ?? ""} ${d.unite === "h" ? "h" : "km"}${ecart !== null ? ` → ${j.soir.compteurFin} (${ecart} ${d.unite === "h" ? "h" : "km"})` : ""}`;
  }
  if (s.motif) return `${s.court} · ${d.motif || ""}`;
  if (s.lieu) return `${s.court} · ${d.lieu || ""}`;
  if (s.commentaire) return `${s.court} · ${d.commentaire || ""}`;
  return s.court;
}

/** Comptes de l'équipe du jour : attendus, déclarés, confirmés, manquants */
export function bilanEquipe(membres, jours) {
  const parCle = new Map((jours || []).map((j) => [j.cle, j]));
  const b = { attendus: membres.length, declares: 0, valides: 0, manquants: 0, aCorriger: 0, soirAttendus: 0, soirPointes: 0 };
  for (const m of membres) {
    const j = parCle.get(m.cle);
    if (soirAttendu(j)) { b.soirAttendus += 1; if (j.soir?.etat === "declaree") b.soirPointes += 1; }
    const etat = j?.etat || "attendu";
    if (etat === "validee") { b.valides += 1; b.declares += 1; } else if (etat === "declaree") b.declares += 1;
    else if (etat === "retournee") { b.aCorriger += 1; b.declares += 1; } else b.manquants += 1;
  }
  return b;
}
