// =============================================================
// Module Pointage — commandes serveur et rappels (cahier des charges V1.1, étape 1 : sans argent)
//
// Collections (écrites uniquement ici) :
//   pointage_config/config        { heure, fin, heureSoir, finSoir, actif, superviseurs, superviseurUids, rhUids }
//   pointage_equipes/tous         { membres: [{ cle, nom, uid, fonction }] } — liste unique des personnes attendues
//                                 (les chauffeurs ne sont pas fixes sur un site : le site est déclaré chaque matin)
//   pointage_jours/{date}_{cle}   une journée par personne : situation du matin, détails, photo, GPS, état,
//                                 rappels, historique ; `soir` = pointage de fin de journée (compteur de fin)
//   pointage_compteurs/{vehicule} dernier compteur déclaré (contrôle VEH-04)
// Deux pointages par jour (précision de David du 14/10/2026) : matin (8 h) et soir (21 h). Les responsables
// (superviseurs) sont communs à tous les sites, car ils changent de site.
// Commandes (branchées dans traiterCommande) : declarerSituation, declarerFinDeJournee, decisionPointage,
// enregistrerEquipePointage, enregistrerConfigPointage, congesDuJourPointage. Planificateur : rappelsPointage (toutes
// les 15 min). Lien RH (cahier RH V2, §09) : une personne en congé validé n'est plus attendue ni relancée ; l'écran du
// responsable n'en reçoit que le nom, jamais la nature ni le motif.
// Hors connexion (TEC-03, TEC-04) : une déclaration porte `horsLigneId` (une seule prise en compte, `horsLigneIds`) et
// `heureAppareil` ; reprise de la file (`depuisFile`), une déclaration qui ne peut pas être retenue n'est jamais perdue :
// elle reste sur la journée (`tentatives`), visible du responsable. Pointage assisté hors connexion : envoyé par le
// responsable, code personnel saisi ; la date de saisie reste visible, jamais antidatée en silence (NTF-05).
//   pointage_alertes/{clé}_{début}  alerte J20 / J22 d'une série de jours travaillés (une seule, mise à jour ; close au repos)
// =============================================================
import { ajouterRationApresConfirmation } from "./rations.js";
import { avecSitesMobiles } from "./pointage-mobiles.js";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { synthesePointageJour } from "./shared/operations/accueil.js";
import {
  situationDe, controlerDeclaration, fusionnerConfigPointage, avecCoordinateurs, nettoyerEquipe, cleSite, idJour, horloge, participantsDe, ID_PARTICIPANTS, avecSuperviseurs,
  attendusTous, avecComptes, avecChauffeursDuPersonnel, membreConnecte, rangDu, fenetreClose, fenetre, RANG_ESCALADE, MOTIFS_SANS_CAMION, MOTIFS_CHOIX_SANS_CAMION, MOTIF_COMMISSION, joursCommission, messageCommissionDepassee, FENETRE_COMMISSION_JOURS, MAX_JOURS_COMMISSION, controlerFinDeJournee, nettoyerChangement, soirAttendu, veilleDe, finDeVeillePossible, HEURE_LIMITE_VEILLE, estResponsableNomme, periodeService, estAdministratif, estSiege, MOTIF_SIEGE,
  nettoyerJourneeSoir, libelleJourneeSoir, estSuperviseurFonction, MOTIF_SUPERVISEUR, estNonChauffeur, MOTIF_TRAVAIL,
  photoAgentExigee, MESSAGE_PHOTO_AGENT, MESSAGE_PHOTO_AGENT_GALERIE,
} from "./shared/pointage/index.js";
import { confirmationSuperviseur, siteControle, margeDe, nettoyerMarges } from "./shared/pointage/zones.js";
import { dateDeclaration } from "./shared/pointage/attente.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { controlerDatePassee, controlerService, serviceChoisi, jourDejaPointe, messageDejaPointe, regleNuit, familleVehicule, dateDuService, controlerSecondService } from "./shared/pointage/jour-nuit.js";
import { nettoyerValidateurs, validateurUids, peutValiderSite, validateursDuSite, messageValidateur, SITE_MOBILE, mobilesDuSite, suppleantsDuSite, estValideurTitulaire } from "./shared/pointage/validateurs.js";
import { peutCorrigerPointage, peutSupprimerPointage, correctionPointage, bloqueParRations, resumeCorrection, estGestionnairePointage, correctionAuteur, correctionSuperviseurPossible, annulationAuteur, MOTIF_ANNULATION_AUTEUR } from "./shared/pointage/correction.js";
import { compteurJours, palierDe, ecartPlanning, SEUIL_ALERTE, localisationManquante, MESSAGE_LOCALISATION_ECART } from "./shared/pointage/compteur.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { enCongeLe } from "./shared/rh/tracabilite.js";
import { cleNom } from "./shared/rh/dossiers.js";
import { tousLesSites, siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { clePersonneOps, rapprochementPointage } from "./shared/operations/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { exigerMotDePasse } from "./mot-de-passe.js";
import { planningSiBlocage, casesDesMois } from "./planning.js";
import { verifierEntree } from "./planning-entrees.js";
import { bloquerSiSanction, lireSanctions } from "./sanctions-blocage.js";
import { bloquerSiEnRepos, lireIndexRotations, rangDuJour } from "./rotations.js";
import { alertesFinRotation, texteAlerteRotation, texteAlerteRotationChauffeur, alertesFinRepos, texteAlerteFinRepos } from "./shared/pointage/rotation.js";
import { estAutonome, controlerAutonome, camionDejaPris, messageCamionPris, MOTIF_CAMION_PARTAGE } from "./shared/pointage/autonome.js";
import { estChauffeur } from "./shared/rations/index.js";
import { bloquerSiVehiculeHse } from "./hse-inspections.js";
import { sanctionLe } from "./shared/rh/sanctions.js";
import { periodeListe, nonPointes, messageListe } from "./shared/pointage/non-pointes.js";
import { inscrit, MESSAGE_NON_INSCRIT, cleSansOrdre, clePlanning } from "./shared/planning/index.js";
import { droitDuJour } from "./shared/planning/grille.js";
import { syntheseJourRH as syntheseJourRH_, comptesJour, joursTravaillesRH, avecJoursTravailles, JOURS_ROTATION_RH } from "./shared/pointage/synthese-rh.js";
import { indexPlanning } from "./shared/planning/index.js";
import { accesRH } from "./shared/rh/index.js";
import { lireCoursiers } from "./coursiers.js";
import { etatClotureSite, annonceManquante, roleCamionsDe } from "./clotures.js";
import { messageNonDecides, roleCamions, messageRoleCamions } from "./shared/pointage/cloture.js";
import { reclamationDe, deposerAuPointage } from "./pieces-pointage.js";
import { controlerEpiPointage, enregistrerEpiPointage, etatEpi } from "./pointage-epi.js";
import { controlerSecuritePointage, enregistrerSecuritePointage, etatSecurite } from "./pointage-securite.js";
import { messageRappelPieces, messageBlocagePieces } from "./shared/rh/pieces-pointage.js";
import { photoDeGalerie, MESSAGE_PHOTO_GALERIE, retardBureau } from "./shared/pointage/discipline.js";
import { controlerOrdreMission } from "./pointage-discipline.js";
import { estJourneeCoursier, memeNomCoursier, MESSAGE_COURSIER_SIEGE, MESSAGE_CONFIRMATION_COURSIER, peutConfirmerPresenceCoursier } from "./shared/coursiers/index.js";

const db = () => getFirestore();
const SITUATIONS_AU_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];

class ErreurPointage extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurPointage(code, m); };

/** Compte actif ; `admin` = Direction ou support */
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", admin: t.c === "DG" || t.t === true, c: t.c || null, support: t.t === true };
}

// Coordinateurs des Opérations ajoutés aux responsables (05/11/2026)
const lireConfig = async () => {
  const [p, o] = await Promise.all([db().doc("pointage_config/config").get(), db().doc("ops_config/config").get()]);
  let brut = p.exists && p.data()?.validateursSites === undefined ? { ...p.data(), validateursSites: await validateursInitiaux() } : p.data();
  if (p.exists && brut?.suppresseurs === undefined) brut = { ...brut, suppresseurs: await suppresseursInitiaux() };
  if (p.exists && !brut?.gestionnairesInitiaux) brut = { ...brut, suppresseurs: await gestionnairesInitiaux(brut) };
  if (p.exists && !brut?.mobilesInitiaux) brut = { ...brut, validateursSites: await mobilesInitiaux(brut.validateursSites) };
  if (p.exists && !brut?.suppleantsInitiaux) brut = { ...brut, suppleantsSites: await suppleantsInitiaux(brut) };
  if (p.exists && !brut?.margesInitiales) brut = { ...brut, margesZone: await margesInitiales(brut) };
  if (p.exists && !brut?.assistesInitiaux) brut = { ...brut, assistesAutonome: await assistesInitiaux(brut) };
  const c = avecCoordinateurs(fusionnerConfigPointage(brut), o.data());
  return avecSitesMobiles(c);
};

export const lireConfigPointage = () => lireConfig();

/** Valideur « là où il se trouve » (15/12/2026) : posé une fois, réglable ensuite dans Pointage > Réglages */
const MOBILES_INITIAUX = ["N'DRI KONAN ERIC-LANDRY"];
async function mobilesInitiaux(actuels = {}) {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const ajout = MOBILES_INITIAUX.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n))).filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
  const v = nettoyerValidateurs({ ...(actuels || {}), [SITE_MOBILE]: [...((actuels || {})[SITE_MOBILE] || []), ...ajout] });
  await db().doc("pointage_config/config").set({ validateursSites: v, validateurUids: validateurUids(v), mobilesInitiaux: true }, { merge: true });
  return v;
}

/**
 * Rayon de pointage élargi (Mme SOULAMA, 18/12/2026 : « permettre à M. Badji de pointer jusqu'à 200 km autour de lui ») :
 * posé une fois, réglable ensuite dans Pointage > Réglages
 */
const MARGES_INITIALES = [{ nom: "BADJI OMAR", km: 200 }];
async function margesInitiales(brut = {}) {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const ajout = MARGES_INITIALES.map((m) => ({ m, l: comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(m.nom)) }))
    .filter((x) => x.l.length === 1).map(({ m, l: [c] }) => ({ uid: c.uid, nom: c.nom, km: m.km }));
  const v = nettoyerMarges([...(Array.isArray(brut.margesZone) ? brut.margesZone : []), ...ajout]);
  await db().doc("pointage_config/config").set({ margesZone: v, margesInitiales: true }, { merge: true });
  return v;
}

/**
 * Suppléant du valideur absent (Mme SOULAMA, 16/12/2026 : « quand Stone n'est pas là, Landry peut remplacer Stone ») :
 * posé une fois, réglable ensuite dans Pointage > Réglages
 */
const SUPPLEANTS_INITIAUX = { Tongon: ["N'DRI KONAN ERIC-LANDRY"] };
async function suppleantsInitiaux(brut = {}) {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const actuels = { ...(brut.suppleantsSites || {}) };
  for (const [site, noms] of Object.entries(SUPPLEANTS_INITIAUX)) {
    const ajout = noms.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n))).filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
    actuels[site] = [...(actuels[site] || []), ...ajout];
  }
  const v = nettoyerValidateurs(actuels);
  delete v[SITE_MOBILE];
  const uids = [...new Set([...validateurUids(nettoyerValidateurs(brut.validateursSites)), ...validateurUids(v)])];
  await db().doc("pointage_config/config").set({ suppleantsSites: v, validateurUids: uids, suppleantsInitiaux: true }, { merge: true });
  return v;
}

/**
 * Valideurs de départ (Mme SOULAMA, 14/12/2026), posés une seule fois dans pointage_config/config, puis réglables par la
 * Direction dans Pointage > Réglages. Les noms restent côté serveur ; chaque nom est rattaché à son compte actif.
 */
const VALIDATEURS_INITIAUX = {
  "Siège LS": ["YTE FATIMAH KPILE"],
  "Tongon": ["ONDZIE PANA SERGE JAELY STONE"],
  "Tongon Machine": ["SEKA ASSOH YANNICK MAX"],
  "Gabiadji": ["SEKA ASSOH YANNICK MAX"],
  "PFO Grand-Béréby": ["SEKA ASSOH YANNICK MAX"],
  "PFO-Bouna": ["CAMARA MAMADOU"],
  "PFO Soubré": ["CAMARA MAMADOU"],
  "Hors site": ["TRAORE IBRAHIMA"],
};
/** Suppression des pointages erronés, même confirmés (Mme SOULAMA, 15/12/2026) : posée une fois, réglable ensuite */
const SUPPRESSEURS_INITIAUX = ["SEKA ASSOH YANNICK MAX"];
export async function suppresseursInitiaux() {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const liste = SUPPRESSEURS_INITIAUX.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n)))
    .filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
  await db().doc("pointage_config/config").set({ suppresseurs: liste, suppresseurUids: liste.map((x) => x.uid) }, { merge: true });
  return liste;
}
/**
 * Gestion des pointages, tous sites (Mme SOULAMA, 18/12/2026 : « James, Stone et Seka pourront confirmer, supprimer ou
 * modifier ») : ajoutés une fois à la liste (`suppresseurs`), réglable ensuite dans Pointage > Réglages
 */
const GESTIONNAIRES_INITIAUX = ["KAMARA JAMES IBRAHIM", "ONDZIE PANA SERGE JAELY STONE", "SEKA ASSOH YANNICK MAX"];
async function gestionnairesInitiaux(brut = {}) {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const ajout = GESTIONNAIRES_INITIAUX.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n))).filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
  const liste = [];
  for (const x of [...(Array.isArray(brut.suppresseurs) ? brut.suppresseurs : []), ...ajout]) if (x?.uid && !liste.some((y) => y.uid === x.uid)) liste.push({ uid: x.uid, nom: x.nom || "" });
  const uids = liste.map((x) => x.uid);
  const lecteurs = [...new Set([...(Array.isArray(brut.validateurUids) ? brut.validateurUids : []), ...uids])];
  await db().doc("pointage_config/config").set({ suppresseurs: liste, suppresseurUids: uids, validateurUids: lecteurs, gestionnairesInitiaux: true }, { merge: true });
  return liste;
}
/** Pointage assisté permis même à Tongon (Mme SOULAMA, 21/12/2026) : posé une fois, réglable ensuite dans les Réglages */
const ASSISTES_INITIAUX = ["N'DRI KONAN ERIC-LANDRY"];
async function assistesInitiaux(brut = {}) {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const ajout = ASSISTES_INITIAUX.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n))).filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
  const liste = [];
  for (const x of [...(Array.isArray(brut.assistesAutonome) ? brut.assistesAutonome : []), ...ajout]) if (x?.uid && !liste.some((y) => y.uid === x.uid)) liste.push({ uid: x.uid, nom: x.nom || "" });
  await db().doc("pointage_config/config").set({ assistesAutonome: liste, assistesInitiaux: true }, { merge: true });
  return liste;
}
export async function validateursInitiaux() {
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }))
    .filter((c) => c.actif !== false && c.nom);
  const out = {};
  for (const [site, noms] of Object.entries(VALIDATEURS_INITIAUX)) {
    out[site] = noms.map((n) => comptes.filter((c) => cleSansOrdre(c.nom) === cleSansOrdre(n)))
      .filter((l) => l.length === 1).map(([c]) => ({ uid: c.uid, nom: c.nom }));
  }
  const propre = nettoyerValidateurs(out);
  await db().doc("pointage_config/config").set({ validateursSites: propre, validateurUids: validateurUids(propre) }, { merge: true });
  return propre;
}

const PREFIXE_PHOTO = "photos/pointage/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
/** Photo envoyée par l'application : seuls les fichiers du pointage sont acceptés */
function photoPropre(p, galerie = false) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_PHOTO) || !String(p.url || "").startsWith(PREFIXE_URL)) return null;
  // Photo importée de la galerie (04/11/2026) : acceptée, mais signalée au responsable (elle peut être ancienne)
  return { id: String(p.id || "").slice(0, 80), path: p.path, url: String(p.url), at: Number(p.at) || Date.now(), ...(galerie ? { galerie: true } : {}) };
}
/** Position ponctuelle (facultative) */
function gpsPropre(g) {
  const lat = Number(g?.lat); const lng = Number(g?.lng); const precision = Number(g?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, precision: Number.isFinite(precision) ? Math.round(precision) : null };
}
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleVehicule = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || "X";

/** Personnes attendues au pointage (liste unique, ou anciennes équipes par site) */
export async function lireParticipants() {
  const snap = await db().collection("pointage_equipes").get();
  const personnel = (await db().doc("caisse_config/personnel").get()).data()?.personnel || [];
  const liste = avecChauffeursDuPersonnel(participantsDe(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), personnel);
  const config = await lireConfig();
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, nom: d.data().nom, actif: d.data().actif }));
  // Décision de David du 08/11/2026 : tout le personnel est proposé aux superviseurs, planifié ou non, en repos ou non
  // Superviseurs et coordinateurs du Pointage dans la liste (09/11/2026), sous la clé de leur compte
  return avecComptes(avecSuperviseurs(attendusTous(liste, (await db().collection("planning").get()).docs.map((d) => d.data())), config), comptes);
}

/** Clés des personnes en congé validé par les RH ce jour-là */
async function personnesEnConge(participants, date) {
  const conges = (await db().collection("rh_conges").where("jours", "array-contains", date).get()).docs.map((d) => d.data());
  const enConge = enCongeLe(conges, date);
  return new Set(participants.filter((m) => enConge.has(cleNom(m.nom))).map((m) => m.cle));
}

/**
 * Un responsable (superviseur, commun à tous les sites) ou la Direction.
 * La RH (Mme SOULAMA, 13/12/2026) ne pointe pas, ne confirme pas : elle lit tous les sites et tout le personnel ;
 * le pointage est fait par les superviseurs et par la personne elle-même.
 */
const estResponsable = (u, config) => u.admin || (config.superviseurUids.includes(u.uid) && !estResponsableNomme(u.nom));
/** Lecture de tous les pointages : responsables, RH nommée, habilités RH */
async function estLecteurPointage(u, config) {
  if (estResponsable(u, config) || estResponsableNomme(u.nom)) return true;
  return ((await db().doc("rh_config/config").get()).data()?.habiliteUids || []).includes(u.uid);
}

/**
 * Déclaration de la situation du jour, par la personne elle-même ou, en pointage assisté (PNT-05),
 * par un responsable (ou la Direction) : auteur, motif et heure sont conservés.
 * Une seule journée par personne et par date ; une journée confirmée ne se modifie plus ici.
 */
async function declarerSituation(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  const participants = await lireParticipants();
  // Pour soi : la personne retrouvée par son compte (clé de la liste gardée), ou le superviseur lui-même
  const soi = !v.cle || v.cle === `u:${u.uid}` || participants.some((m) => m.cle === v.cle && m.uid === u.uid);
  const moi = soi ? membreConnecte(participants, u, config) : null;
  const cle = soi ? moi?.cle || `u:${u.uid}` : String(v.cle);
  const assiste = !soi;
  // Pointage assisté : la date du téléphone seulement à la reprise de la file, signalée (NTF-05)
  let { date, horsLigne, horlogeSuspecte, tropAncienne } = dateDeclaration(assiste && !v.depuisFile ? {} : v);
  // Jour passé (Mme SOULAMA, 13/12/2026) : un responsable pointe après coup, au plus JOURS_MAX_PASSE jours en arrière
  const passe = !!v.datePassee;
  if (passe) {
    const p = controlerDatePassee(v.datePassee, { aujourdhui: horloge().date, assiste });
    if (p.erreur) refus(p.erreur, "invalid-argument");
    date = p.date; tropAncienne = false;
  }
  const idHorsLigne = texte(v.horsLigneId, 60);
  const second = v.second === true;
  // Correction par son auteur dans les 2 heures (Mme SOULAMA, 18/12/2026) : réseau obligatoire, jamais un jour passé
  const corriger = v.corriger === true && !second;
  if (corriger && (v.depuisFile || passe)) refus("La correction d'un pointage demande le réseau et se fait le jour même.");
  if (!config.actif) refus("Le pointage n'est pas encore en service.");
  if (tropAncienne) refus("Déclaration trop ancienne : à régulariser avec les RH.");
  // Aucune photo de la galerie pour un pointage, quel que soit le lieu (Mme SOULAMA, 31/12/2026)
  if (photoDeGalerie(v)) refus(MESSAGE_PHOTO_GALERIE, "invalid-argument");
  // Service de nuit : seulement à Tongon et Fonondara, sur une situation de travail
  // « Travail de jour » ou « Travail de nuit » obligatoire (13/12/2026) ; une déclaration gardée hors connexion par une
  // ancienne version passe en jour
  const service = serviceChoisi(v) || (v.depuisFile ? "jour" : "");
  const nuit = service === "nuit";
  // Nuit à PFO Soubré : porte-char seulement (14/12/2026) : famille lue dans le registre du parc
  const regle = nuit ? regleNuit(texte(v.site, 80)) : null;
  const famille = regle?.famille ? familleVehicule(texte(v.vehicule, 40), fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {})) : undefined;
  const erreurService = controlerService({ service, site: texte(v.site, 80), situation: texte(v.situation, 40), famille });
  if (erreurService) refus(erreurService, "invalid-argument");
  // Heures de service du site (Tongon Machine, 15/12/2026) : une nuit pointée entre minuit et 6 h compte pour la veille
  let minutesArrivee = null;
  if (!passe) {
    const heure = Number(v.heureAppareil);
    const quand = v.horsLigneId && Number.isFinite(heure) && heure > 0 && !horlogeSuspecte ? heure : Date.now();
    minutesArrivee = horloge(quand).minutes;
    date = dateDuService({ date, minutes: minutesArrivee, service, site: texte(v.site, 80) });
  }
  const membre = moi || participants.find((m) => m.cle === cle);
  if (!membre) refus("Cette personne n'est pas dans la liste des personnes attendues au pointage.");
  // Sanction validée (mise à pied, licenciement) : aucun pointage ce jour-là (David, 10/11/2026)
  await bloquerSiSanction([{ nom: membre.nom, date }]);
  // Repos (15/12/2026) : transport de départ en repos payé → plus de pointage sur site jusqu'au paiement de la remontée
  await bloquerSiEnRepos({ nom: membre.nom, situation: texte(v.situation, 40), u, site: siteActuel(texte(v.site, 80)) || texte(v.site, 80), date });
  // Pièces d'identité (Mme SOULAMA, 16/12/2026) : à partir du 22/12/2026, pas de pointage sans CNI ni permis déposés dans
  // le dossier RH (dépôt possible au pointage, déblocage dès le dépôt). Pas pour un jour passé, un second service ni la file
  // hors connexion.
  if (!second && !passe && !v.depuisFile) {
    const pieces = await reclamationDe({ uid: membre.uid, nom: membre.nom, date }).catch(() => null);
    if (pieces?.bloque) refus(messageBlocagePieces(pieces, { assiste }));
  }
  // Véhicule bloqué par le HSE (refus validé par la Direction, 13/12/2026) : pas de pointage sur ce véhicule
  if (situationDe(v.situation)?.vehicule) await bloquerSiVehiculeHse([texte(v.vehicule, 40)]);
  // Décision de David du 08/11/2026 : le planning ne bloque plus le pointage (personne non planifiée ou en repos : pointable) ;
  // l'écart avec une case du planning reste signalé dans la journée (ecartPlanning)
  const ajouts = await lireSitesConfig();
  const site = texte(v.site, 80);
  // Coursiers (14/12/2026) : ils partent toujours du siège, leur pointage se fait au « Siège LS »
  const coursiers = await lireCoursiers();
  if (coursiers.some((c) => (membre.uid && c.uid === membre.uid) || memeNomCoursier(c.nom, membre.nom)) && !estSiege(site)) refus(MESSAGE_COURSIER_SIEGE, "invalid-argument");
  if (site && !tousLesSites(ajouts).includes(site)) refus("Site inconnu.", "invalid-argument");
  // Pointage autonome à Tongon (Mme SOULAMA, 17/12/2026) : chacun se pointe seul, photo de lui prise en direct (et de
  // l'immatriculation pour la ration de 5 000 F), position dans la zone du site ; dans la zone, journée confirmée d'office
  // Régularisation d'un jour passé (19/12/2026, cas de OUATTARA Oula) : la Direction, le support et les gestionnaires des
  // pointages peuvent pointer un jour passé à Tongon pour la personne, avec un motif (journée à confirmer)
  // Pointage assisté permis à Tongon (21/12/2026) : personnes désignées (Landry) ; journée à confirmer par le valideur
  const regulTongon = (passe && assiste && (u.admin || estGestionnairePointage(u, config))) || (assiste && (config.assistesAutonomeUids || []).includes(u.uid));
  const autonome = estAutonome(siteActuel(site) || site, date) && !!situationDe(v.situation) && !regulTongon;
  let controleAuto = null;
  if (autonome) {
    const zonesA = (await db().doc(`pointage_zones/${cleSite(siteControle(site) || site)}`).get()).data()?.zones || [];
    controleAuto = controlerAutonome({
      site, assiste, photo: photoPropre(v.photo), galerie: v.photoGalerie === true, avecCamion: !!situationDe(v.situation)?.vehicule,
      immat: photoPropre(v.photoImmat), immatGalerie: v.photoImmatGalerie === true, gps: gpsPropre(v.gps), zones: zonesA,
      marge: margeDe(config, { uid: membre.uid, nom: membre.nom, fonction: membre.fonction, categorie: membre.categorie }),
    });
    if (controleAuto.erreur) refus(controleAuto.erreur, "failed-precondition");
  }
  // Photo de l'agent (Mme SOULAMA, 18/12/2026) : à partir du 19/12/2026, sur tous les sites, photo de la personne prise en
  // direct à chaque pointage d'arrivée (à Tongon, la photo du pointage autonome l'est déjà)
  const photoAgent = !autonome && !second ? photoPropre(v.photoAgent) : null;
  if (!autonome && photoAgentExigee({ situation: texte(v.situation, 40), date, passe, second })) {
    if (!photoAgent) refus(MESSAGE_PHOTO_AGENT, "failed-precondition");
    if (v.photoAgentGalerie === true) refus(MESSAGE_PHOTO_AGENT_GALERIE, "failed-precondition");
  }
  // Entrées de site par la RH (12/12/2026) : pas de pointage sur un site où la RH ne l'a pas fait entrer ; la demande part
  // à la RH et au coordinateur
  const sansEntree = await verifierEntree({ nom: membre.nom, site, situation: texte(v.situation, 40), u, origine: assiste ? "pointage assisté" : "pointage" });
  if (sansEntree) refus(sansEntree);
  if (assiste && !estResponsable(u, config) && !regulTongon) {
    refus("Seul un responsable peut pointer pour une autre personne.", "permission-denied");
  }
  if (assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const s = situationDe(v.situation);
  // Ordre de mission (31/12/2026) : au siège, « Mission » et « Mixte » seulement avec un ordre donné avant par un responsable
  const membreSiege = { ...membre, administratif: estAdministratif(membre) };
  const om = second ? { ordre: null, erreur: null } : await controlerOrdreMission({ site, situation: s?.k, membre: membreSiege, date, assiste, passe, depuisFile: !!v.depuisFile });
  if (om.erreur) refus(om.erreur, "failed-precondition");
  // Arrivée aux bureaux d'Abidjan après 8 h 00 : marquée « en retard » (sans bloquer)
  const retard = second || corriger ? 0 : retardBureau({ site, situation: s?.k, minutes: minutesArrivee, assiste, passe, membre: membreSiege });
  // Réparation à confirmer (Mme SOULAMA, 16/12/2026) : le chauffeur qui pointe sur un camion déclaré réparé dit s'il est bien
  // réparé (obligatoire) ; le dernier chauffeur du camion peut aussi répondre. Pas pour un jour passé ni la file hors connexion.
  const repar = !second && !passe && !v.depuisFile && s ? await import("./reparations.js") : null;
  const reparationsRepondues = repar ? await repar.controlerReparationsPointage({ vehicule: s.vehicule ? texte(v.vehicule, 40) : "", nom: membre.nom, situation: s.k, reponses: v.reparations }) : [];
  // ÉPI (Mme SOULAMA, 20/12/2026) : une fois par mois, chaque personne au travail (hors siège) dit pour chaque ÉPI si elle
  // l'a en bon état, usé, ou pas ; obligatoire avant le pointage (pas pour un jour passé, un second service, la file hors
  // connexion, ni une correction déjà faite ce mois)
  const epi = await controlerEpiPointage({ cle, date, situation: texte(v.situation, 40), site: texte(v.site, 80), passe, second, depuisFile: !!v.depuisFile, reponses: v.epi });
  // Sécurité HSE avant départ (Mme SOULAMA, 20/12/2026) : chaque jour, qui pointe avec un camion répond aux questions sur
  // lui-même et son camion ; un « non » à un point grave prévient sans bloquer
  const securite = await controlerSecuritePointage({ cle, date, situation: texte(v.situation, 40), site: texte(v.site, 80), passe, second, depuisFile: !!v.depuisFile, reponses: v.securite });
  // Camion déclaré en panne (Maintenance, ou annoncé en panne ce matin par le superviseur) : pas de pointage « avec camion »
  // dessus (16/12/2026) ; un camion dont la réparation est confirmée oui au même pointage n'est plus en panne
  // Depuis le 28/12/2026 (Mme SOULAMA) : la panne et l'attente de pièce n'empêchent plus de pointer, la Maintenance et la
  // Direction sont prévenues ; l'arrêt complet bloque toujours
  let panneConduite = null;
  if (repar && s.vehicule) {
    const enPanne = await repar.situationPanne(texte(v.vehicule, 40), date);
    if (enPanne?.bloque) refus(enPanne.message);
    panneConduite = enPanne;
  }
  // Annonce du matin (Mme SOULAMA, 16/12/2026) : le superviseur (ou le responsable des opérations) dit d'abord, pour chaque
  // camion de son site, s'il travaille aujourd'hui. Pas pour une déclaration gardée hors connexion (réseau absent).
  if (!assiste && !second && !passe && !v.depuisFile && s) {
    const manque = await annonceManquante({ uid: u.uid, fonction: membre.fonction, site, date, situation: s.k });
    if (manque) refus(manque);
  }
  // Superviseurs (Mme SOULAMA, 16/12/2026) : sans camion ; ils se confirment eux-mêmes, la localisation confirmant la zone
  const superviseur = !second && estSuperviseurFonction(membre.fonction);
  // Personnel non chauffeur (26/12/2026) : « Au travail sur le site », motif posé d'office, pas la question des chauffeurs
  const nonChauffeur = !second && !superviseur && estNonChauffeur(membre);
  // Véhicule de service des superviseurs (21/12/2026) : le registre retrouve un JAC immatriculé depuis
  const registreSup = superviseur && s?.vehicule ? fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {}) : null;
  const siteZone = superviseur && !assiste ? siteControle(site) : "";
  const zonesSite = siteZone ? (await db().doc(`pointage_zones/${cleSite(siteZone)}`).get()).data()?.zones || [] : [];
  const confirmation = superviseur && !assiste && s ? confirmationSuperviseur({ site, situation: s.k, gps: gpsPropre(v.gps), zones: zonesSite, marge: margeDe(config, { uid: membre.uid, nom: membre.nom, fonction: membre.fonction, categorie: membre.categorie }) }) : null;
  const details = {
    ...(s?.vehicule ? { vehicule: texte(v.vehicule, 40).toUpperCase(), compteur: v.compteur === "" || v.compteur == null ? "" : Number(v.compteur), unite: v.unite === "h" ? "h" : "km" } : {}),
    // Siège = administratif (14/12/2026) : « Au bureau », motif posé d'office
    ...(s?.motif ? { motif: estSiege(site) ? MOTIF_SIEGE : superviseur ? MOTIF_SUPERVISEUR : nonChauffeur ? MOTIF_TRAVAIL : MOTIFS_CHOIX_SANS_CAMION.includes(v.motif) ? v.motif : "" } : {}),
    ...(s?.motif && !estSiege(site) && !superviseur && !nonChauffeur && v.motif === MOTIF_COMMISSION ? { superviseurCommission: texte(v.superviseurCommission, 80) } : {}),
    ...(s?.motif && !estSiege(site) && !superviseur && !nonChauffeur && v.motif === MOTIF_CAMION_PARTAGE ? { camionPartage: texte(v.camionPartage, 40).toUpperCase() } : {}),
    ...(s?.lieu ? { lieu: texte(v.lieu, 120) } : {}),
    ...(s?.commentaire || v.commentaire ? { commentaire: texte(v.commentaire, 300) } : {}),
  };
  const photo = photoPropre(v.photo, v.photoGalerie === true);
  const photoImmat = autonome && s?.vehicule ? photoPropre(v.photoImmat) : null;
  // Lien avec les Opérations : site d'affectation et écart avec le site déclaré (cahier Opérations V5, §5.2 et §7.3)
  const affectation = (await db().doc(`ops_affectations/${clePersonneOps(membre.nom)}`).get()).data();
  const rappro = rapprochementPointage(affectation, site);
  // Écart avec une case remplie du planning (NTF-08) : signalé au responsable, sans rien bloquer
  const ecart = ecartPlanning(await casesDesMois([date.slice(0, 7)]), membre.nom, date, s?.k, site);
  // Décisions de David du 09/11/2026 : en cas d'écart avec le planning, la localisation du téléphone est obligatoire,
  // sauf en pointage assisté (le responsable pointe pour une autre personne)
  if (!assiste && !estSiege(site) && localisationManquante(ecart, gpsPropre(v.gps))) refus(`${ecart}. ${MESSAGE_LOCALISATION_ECART}`, "failed-precondition");
  // Courses pour un superviseur (16/12/2026) : 2 jours au plus sur 14 jours glissants
  if (details.motif === MOTIF_COMMISSION && s?.k === "sans_camion") {
    const refs = Array.from({ length: FENETRE_COMMISSION_JOURS - 1 }, (_, i) => db().doc(`pointage_jours/${idJour(new Date(Date.parse(`${date}T12:00:00Z`) - (i + 1) * 86400000).toISOString().slice(0, 10), cle)}`));
    const prec = (await Promise.all(refs.map((r) => r.get()))).filter((x) => x.exists).map((x) => x.data());
    const deja = joursCommission(prec, date);
    if (deja.length >= MAX_JOURS_COMMISSION) refus(messageCommissionDepassee(deja), "failed-precondition");
  }
  const refJour = db().doc(`pointage_jours/${idJour(date, cle)}`);
  const refCompteur = s?.vehicule ? db().doc(`pointage_compteurs/${cleVehicule(details.vehicule)}`) : null;
  const now = Date.now();
  // Second service : la fonction est contrôlée à l'enregistrement (liste du pointage, sinon liste du personnel)
  const fonctionSecond = second ? membre.fonction || ((await db().doc("caisse_config/personnel").get()).data()?.personnel || [])
    .find((p) => cleSansOrdre(p?.nom) === cleSansOrdre(membre.nom))?.poste || "" : "";
  await db().runTransaction(async (tx) => {
    const jour = await tx.get(refJour);
    const compteur = refCompteur ? await tx.get(refCompteur) : null;
    const memeJour = (await tx.get(db().collection("pointage_jours").where("date", "==", date))).docs.map((d) => ({ id: d.id, ...d.data() }));
    if (idHorsLigne && (jour.data()?.horsLigneIds || []).includes(idHorsLigne)) return;
    // Tongon (17/12/2026) : un seul chauffeur « avec camion » par camion et par service ; l'autre touche 2 500 F
    if (autonome && s?.vehicule) {
      const pris = camionDejaPris(memeJour, { vehicule: details.vehicule, service, cle, nom: membre.nom });
      if (pris) refus(messageCamionPris(details.vehicule, pris), "failed-precondition");
    }
    // Second service d'un porte-char (15/12/2026) : enregistré à part dans la même journée
    if (second) return declarerSecondService(tx, { refJour, refCompteur, jour, compteur, membre: { ...membre, fonction: fonctionSecond }, v, details, s, site, photo, service, date, cle, u, assiste, passe, horsLigne, horlogeSuspecte, idHorsLigne, now, controleAuto, photoImmat });
    const etat = jour.exists ? jour.data().etat : "attendu";
    // Correction par son auteur dans les 2 heures (18/12/2026) : tous les contrôles sont refaits ; une journée comprise
    // dans un lot de rations ne se corrige pas ici
    const ancien = corriger ? jour.data() : null;
    if (corriger) {
      const c = correctionAuteur(ancien, u.uid, now);
      if (!c.ok) refus(c.raison, "failed-precondition");
      const droit = await tx.get(db().doc(`rations_droits/${date}_${cle}`));
      const bloque = bloqueParRations(droit.exists ? droit.data() : null);
      if (bloque) refus(bloque);
    }
    const refAncien = corriger && ancien?.details?.vehicule && cleVehicule(ancien.details.vehicule) !== cleVehicule(details.vehicule || "")
      ? db().doc(`pointage_compteurs/${cleVehicule(ancien.details.vehicule)}`) : null;
    const compteurAncien = refAncien ? await tx.get(refAncien) : null;
    if (etat === "validee" && !corriger) refus("Cette journée est déjà confirmée par le responsable : demandez-lui une correction.");
    // Une seule fois par personne et par jour, de jour ou de nuit (13/12/2026) : même clé, ou même nom sous une autre clé.
    // Une journée retournée par le responsable se refait.
    const deja = jourDejaPointe(corriger ? memeJour.filter((x) => x.id !== refJour.id && x.cle !== cle) : memeJour, { cle, nom: membre.nom });
    if (deja) refus(messageDejaPointe(deja));
    // Reprise de la file : une déclaration plus récente, ou d'une autre personne, n'est pas remplacée en silence
    const existante = jour.data()?.situation ? jour.data().declaration : null;
    if (v.depuisFile && existante && (existante.par?.uid !== u.uid || (existante.heureAppareil || existante.recuLe || 0) > Number(v.heureAppareil))) {
      refus("Une autre déclaration existe déjà pour ce jour.");
    }
    // Un relevé plus récent du véhicule est déjà connu : il ne sert pas de borne et reste le dernier relevé
    const plusRecent = compteur?.exists && compteur.data().date > date;
    // Dernier relevé d'un autre jour (une nouvelle déclaration le même jour remplace la précédente)
    const dernier = plusRecent ? null : compteur?.exists && compteur.data().date !== date ? Number(compteur.data().valeur) : compteur?.exists ? Number(compteur.data().avant ?? NaN) : null;
    // Date du dernier relevé : sert au contrôle du saut de compteur (au plus 1 200 km / 24 h par jour écoulé)
    const dateDernier = plusRecent || !compteur?.exists ? "" : compteur.data().date !== date ? compteur.data().date : compteur.data().dateAvant || "";
    const erreurs = controlerDeclaration({ ...v, ...details, site, photo: photo || photoAgent, gps: gpsPropre(v.gps) }, {
      dernierCompteur: Number.isFinite(dernier) ? dernier : null, dateDernier, date, assiste, administratif: estAdministratif(membre), superviseur, nonChauffeur, registre: registreSup,
    });
    if (erreurs.length) refus(erreurs[0], "invalid-argument");
    const auteur = { uid: u.uid, nom: u.nom };
    const auto = !!confirmation?.auto || !!controleAuto?.auto;
    const histo = (jour.exists ? jour.data().histo || [] : []).concat([{
      at: now, par: auteur, action: `${corriger ? "Pointage corrigé par son auteur (moins de 2 h)" : etat === "retournee" ? "Situation refaite après retour" : "Situation déclarée"}${nuit ? " (service de nuit)" : ""}${passe ? " (jour passé, pointé après coup)" : ""}${horsLigne ? " (hors connexion)" : ""}`,
      situation: s.k, ...(assiste ? { assiste: true, motif: texte(v.motifAssistance, 200) } : {}),
    }], controleAuto ? [{
      at: now, par: auteur, action: controleAuto.auto ? "Confirmée d'office (pointage autonome, position vérifiée)" : "À confirmer par le valideur du site", motif: controleAuto.raison,
    }] : confirmation ? [{
      at: now, par: auteur, action: auto ? "Confirmée d'office (superviseur)" : "À confirmer par le valideur du site (superviseur)", motif: confirmation.raison,
    }] : []);
    tx.set(refJour, {
      date, cle, nom: membre.nom, uid: membre.uid || null, fonction: membre.fonction || "",
      site, siteKey: cleSite(site), superviseurUids: config.superviseurUids,
      affectationOps: rappro ? { site: rappro.siteAffecte, transit: rappro.transit } : null, ecartSite: !!rappro?.ecart, ecartPlanning: ecart,
      etat: auto ? "validee" : "declaree", situation: s.k, service: nuit ? "nuit" : "jour", details, photo: photo || null, gps: gpsPropre(v.gps),
      precisionSite: site === "Hors site" ? texte(v.precisionSite, 120) : "",
      declaration: {
        par: auteur, assiste, motifAssistance: assiste ? texte(v.motifAssistance, 200) : "",
        heureAppareil: Number(v.heureAppareil) || null, recuLe: now, horsLigne, horlogeSuspecte, ...(passe ? { apresCoup: true } : {}),
      },
      decision: auto ? { par: auteur, at: now, valide: true, auto: true, motif: controleAuto ? `Pointage autonome : ${controleAuto.raison}` : `Superviseur : ${confirmation.raison}` } : null,
      ...(controleAuto ? { autonome: { auto: !!controleAuto.auto, raison: controleAuto.raison, km: controleAuto.controle?.km ?? null } } : {}),
      ...(photoImmat ? { photoImmat } : {}),
      ...(photoAgent ? { photoAgent } : {}),
      ...(corriger ? {} : { retard: retard || null }),
      ...(om.ordre ? { ordreMission: { id: om.ordre.id, numero: om.ordre.numero || "", lieu: om.ordre.lieu || "", par: om.ordre.par?.nom || "" } } : {}),
      ...(superviseur ? { superviseur: true, confirmationAuto: confirmation ? { auto, raison: confirmation.raison, statut: confirmation.controle?.statut || null } : null } : {}),
      histo, majLe: FieldValue.serverTimestamp(),
      ...(corriger ? {
        corrections: FieldValue.arrayUnion({ at: now, par: auteur, motif: "Correction par l'auteur (moins de 2 h)", auteur: true,
          avant: { situation: ancien.situation || "", site: ancien.site || "", vehicule: ancien.details?.vehicule || "", compteur: ancien.details?.compteur ?? "", motif: ancien.details?.motif || "" } }),
        ...(!s.vehicule && ancien.photoImmat ? { photoImmat: FieldValue.delete() } : {}),
      } : {}),
      ...(idHorsLigne ? { horsLigneIds: FieldValue.arrayUnion(idHorsLigne) } : {}),
      ...(jour.exists ? {} : { rappels: [], escalade: null }),
    }, { merge: true });
    // Correction : l'ancien camion retrouve le relevé d'avant ce pointage (s'il n'a pas été relevé depuis)
    if (compteurAncien?.exists && compteurAncien.data().date === date && compteurAncien.data().cle === cle) {
      const a = compteurAncien.data();
      tx.set(refAncien, { vehicule: a.vehicule, valeur: a.avant ?? null, unite: a.unite, date: a.dateAvant || "", cle: null, avant: null, dateAvant: "", majLe: FieldValue.serverTimestamp() });
    }
    if (refCompteur && !plusRecent) {
      const avant = compteur?.exists ? (compteur.data().date === date ? compteur.data().avant ?? null : compteur.data().valeur) : null;
      const dateAvant = compteur?.exists ? (compteur.data().date === date ? compteur.data().dateAvant || "" : compteur.data().date || "") : "";
      tx.set(refCompteur, { vehicule: details.vehicule, valeur: details.compteur, unite: details.unite, date, cle, avant, dateAvant, majLe: FieldValue.serverTimestamp() });
    }
  });
  // Superviseur confirmé d'office : sa ration rejoint la demande du site déjà envoyée ce jour-là, comme une confirmation
  const ration = confirmation?.auto || controleAuto?.auto ? await ajouterRationApresConfirmation(u, idJour(date, cle)).catch(() => null) : null;
  const epiEnregistre = epi
    ? await enregistrerEpiPointage(epi, { membre, site: texte(v.site, 80), date, assiste, par: { uid: u.uid, nom: u.nom } }).catch(() => null)
    : null;
  const securiteEnregistree = securite
    ? await enregistrerSecuritePointage(securite, { membre, site: texte(v.site, 80), date, vehicule: texte(v.vehicule, 40).toUpperCase(), assiste, par: { uid: u.uid, nom: u.nom }, config, idJournee: idJour(date, cle) }).catch((e) => { console.error("Sécurité avant départ :", e.message); return null; })
    : null;
  const reparations = repar && reparationsRepondues.length
    ? await repar.enregistrerReparationsPointage(reparationsRepondues, v.reparations, { uid: assiste ? u.uid : membre.uid || u.uid, nom: assiste ? `${membre.nom} (pointé par ${u.nom})` : membre.nom }).catch(() => [])
    : [];
  if (panneConduite) {
    await repar.alerterCamionEnPanne({ immat: panneConduite.immat, personne: membre.nom, site: texte(v.site, 80), motif: panneConduite.motif, contexte: "pointage", date });
    await refJour.set({ vehiculeEnPanne: { immat: panneConduite.immat, motif: panneConduite.motif, at: Date.now() } }, { merge: true }).catch(() => null);
  }
  return { ok: true, date, ...(retard ? { retard } : {}), ...(panneConduite ? { vehiculeEnPanne: true, message: panneConduite.message } : {}), ...(controleAuto ? { confirmee: !!controleAuto.auto, raison: controleAuto.raison } : confirmation ? { confirmee: confirmation.auto, raison: confirmation.raison } : {}), ...(ration ? { ration } : {}), ...(reparations.length ? { reparations } : {}), ...(epiEnregistre ? { epi: epiEnregistre } : {}), ...(securiteEnregistree ? { securite: securiteEnregistree } : {}) };
}

/** Second service d'un porte-char : contrôles, compteur, écriture dans `second` (transaction en cours) */
async function declarerSecondService(tx, { refJour, refCompteur, jour, compteur, membre, v, details, s, site, photo, service, date, cle, u, assiste, passe, horsLigne, horlogeSuspecte, idHorsLigne, now, controleAuto = null, photoImmat = null }) {
  const j = jour.exists ? jour.data() : null;
  const err = controlerSecondService({ fonction: membre.fonction, jour: j, service, situation: s?.k });
  if (err) refus(err, "failed-precondition");
  // Dernier relevé du véhicule : celui du jour s'il existe déjà (fin du premier service), sinon le précédent
  const plusRecent = compteur?.exists && compteur.data().date > date;
  const dernier = plusRecent || !compteur?.exists ? null : Number(compteur.data().valeur);
  const dateDernier = plusRecent || !compteur?.exists ? "" : compteur.data().date;
  const erreurs = controlerDeclaration({ ...v, ...details, site, photo, gps: gpsPropre(v.gps) }, {
    dernierCompteur: Number.isFinite(dernier) ? dernier : null, dateDernier, date, assiste, administratif: estAdministratif(membre),
  });
  if (erreurs.length) refus(erreurs[0], "invalid-argument");
  const auteur = { uid: u.uid, nom: u.nom };
  tx.update(refJour, {
    second: {
      service, situation: s.k, site, details, photo: photo || null, gps: gpsPropre(v.gps), soir: null, ...(photoImmat ? { photoImmat } : {}),
      // Tongon (17/12/2026) : position dans la zone → second service confirmé d'office
      etat: controleAuto?.auto ? "validee" : "declaree",
      decision: controleAuto?.auto ? { par: auteur, at: now, valide: true, auto: true, motif: `Pointage autonome : ${controleAuto.raison}` } : null,
      precisionSite: site === "Hors site" ? texte(v.precisionSite, 120) : "",
      declaration: { par: auteur, assiste, motifAssistance: assiste ? texte(v.motifAssistance, 200) : "", heureAppareil: Number(v.heureAppareil) || null, recuLe: now, horsLigne, horlogeSuspecte, ...(passe ? { apresCoup: true } : {}) },
    },
    histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Second service déclaré (${service === "nuit" ? "nuit" : "jour"}, porte-char)`, situation: s.k, ...(assiste ? { assiste: true, motif: texte(v.motifAssistance, 200) } : {}) }),
    majLe: FieldValue.serverTimestamp(),
    ...(idHorsLigne ? { horsLigneIds: FieldValue.arrayUnion(idHorsLigne) } : {}),
  });
  if (refCompteur && !plusRecent) {
    tx.set(refCompteur, { vehicule: details.vehicule, valeur: details.compteur, unite: details.unite, date, cle, avant: Number.isFinite(dernier) ? dernier : null, dateAvant: dateDernier, second: true, majLe: FieldValue.serverTimestamp() });
  }
}

/**
 * Pointage du soir (fin de journée, PNT-04 / VEH-02) : compteur de fin pour un véhicule (≥ départ ; même
 * valeur avec un motif), photo obligatoire. Par la personne, ou par un responsable en pointage assisté.
 */
async function declarerFinDeJournee(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  const participants = await lireParticipants();
  const soi = !v.cle || v.cle === `u:${u.uid}` || participants.some((m) => m.cle === v.cle && m.uid === u.uid);
  const cle = soi ? membreConnecte(participants, u, config)?.cle || `u:${u.uid}` : String(v.cle);
  const assiste = !soi;
  const d = dateDeclaration(assiste && !v.depuisFile ? {} : v);
  const { horsLigne, horlogeSuspecte, tropAncienne } = d;
  // Service de nuit (08/11/2026) : la fin de journée de la veille se pointe le lendemain matin, jusqu'à midi
  const veille = v.veille === true;
  if (veille && !finDeVeillePossible(horsLigne && !horlogeSuspecte ? Number(v.heureAppareil) : Date.now())) {
    refus(`La fin de service de la veille se pointe avant ${HEURE_LIMITE_VEILLE} h : au-delà, à régulariser avec les RH.`);
  }
  // Jour passé (13/12/2026) : la fin de journée d'un jour pointé après coup, par un responsable
  let date = veille ? veilleDe(d.date) : d.date;
  if (v.datePassee && !veille) {
    const p = controlerDatePassee(v.datePassee, { aujourdhui: horloge().date, assiste });
    if (p.erreur) refus(p.erreur, "invalid-argument");
    date = p.date;
  }
  const idHorsLigne = texte(v.horsLigneId, 60);
  if (tropAncienne && !v.datePassee) refus("Déclaration trop ancienne : à régulariser avec les RH.");
  if (photoDeGalerie(v)) refus(MESSAGE_PHOTO_GALERIE, "invalid-argument");
  // Régularisation d'un jour passé à Tongon (19/12/2026) : Direction, support, gestionnaires des pointages
  const regulTongonSoir = (!!v.datePassee && !veille && assiste && (u.admin || estGestionnairePointage(u, config))) || (assiste && (config.assistesAutonomeUids || []).includes(u.uid));
  if (assiste && !estResponsable(u, config) && !regulTongonSoir) refus("Seul un responsable peut pointer pour une autre personne.", "permission-denied");
  if (assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const photo = photoPropre(v.photo, v.photoGalerie === true);
  const ref = db().doc(`pointage_jours/${idJour(date, cle)}`);
  // Superviseur (Mme SOULAMA, 16/12/2026) : « le soir, pour valider sa journée, il devra confirmer les camions qui ont
  // travaillé » — sa fin de journée attend la clôture des véhicules de jour de son site
  if (!assiste && v.second !== true && !veille) {
    const mien = (await ref.get()).data();
    // Superviseur ou responsable des opérations (M. KAMARA, 16/12/2026)
    const siteSup = mien && (estSuperviseurFonction(mien.fonction) || await roleCamionsDe(u.uid, mien.fonction)) ? siteControle(mien.site) : "";
    if (siteSup && !estSiege(siteSup)) {
      const { nonDecides } = await etatClotureSite(siteSup, date);
      if (nonDecides.length) refus(messageNonDecides(siteSup, nonDecides));
    }
  }
  // Pointage autonome à Tongon (17/12/2026) : fin de journée par la personne elle-même, photo de lui en direct, position
  // dans la zone du site
  const avantSoir = (await ref.get()).data();
  const jSoir = v.second === true ? (avantSoir?.second ? { ...avantSoir.second, date: avantSoir.date, fonction: avantSoir.fonction, nom: avantSoir.nom } : null) : avantSoir;
  const autonome = !!jSoir && estAutonome(siteActuel(jSoir.site) || jSoir.site, date) && !regulTongonSoir;
  if (autonome) {
    const zonesA = (await db().doc(`pointage_zones/${cleSite(siteControle(jSoir.site) || jSoir.site)}`).get()).data()?.zones || [];
    const c = controlerAutonome({ site: jSoir.site, assiste, photo, galerie: v.photoGalerie === true, gps: gpsPropre(v.gps), zones: zonesA, soir: true,
      marge: margeDe(config, { uid: jSoir.uid, nom: jSoir.nom, fonction: jSoir.fonction }) });
    if (c.erreur) refus(c.erreur, "failed-precondition");
  }
  const now = Date.now();
  let aPrevenir = null;
  let roulante = null;
  await db().runTransaction(async (tx) => {
    aPrevenir = null;
    const s = await tx.get(ref);
    if (idHorsLigne && (s.data()?.horsLigneIds || []).includes(idHorsLigne)) return;
    // Second service d'un porte-char (15/12/2026) : sa propre fin de service
    const enSecond = v.second === true;
    if (enSecond && !s.data()?.second?.situation) refus("Aucun second service à fermer pour cette journée.");
    const j = enSecond ? { ...s.data().second, date: s.data().date } : s.data();
    if (!s.exists || !soirAttendu(j)) refus(veille ? "Aucune journée de la veille à fermer pour cette personne." : "Déclarez d'abord la situation du matin.");
    const vehicule = situationDe(j.situation)?.vehicule;
    // Changement de camion pendant la journée (13/11/2026) : le compteur de fin est celui du nouveau camion
    const changement = vehicule ? nettoyerChangement(v.changement) : null;
    const refCompteur = vehicule && j.details?.vehicule ? db().doc(`pointage_compteurs/${cleVehicule(j.details.vehicule)}`) : null;
    const refNouveau = changement ? db().doc(`pointage_compteurs/${cleVehicule(changement.vehicule)}`) : null;
    const compteur = refCompteur ? await tx.get(refCompteur) : null;
    const nouveau = refNouveau ? await tx.get(refNouveau) : null;
    // Dernier relevé du nouveau camion (même règle que le matin) : un relevé plus récent ne sert pas de borne
    const nPlusRecent = !!(nouveau?.exists && nouveau.data().date > date);
    const nDernier = !nouveau?.exists || nPlusRecent ? null : nouveau.data().date !== date ? Number(nouveau.data().valeur)
      : nouveau.data().cle === cle ? Number(nouveau.data().avant ?? NaN) : Number(nouveau.data().valeur);
    const erreurs = controlerFinDeJournee({ ...v, photo }, j, { assiste, dernierNouveau: Number.isFinite(nDernier) ? nDernier : null, administratif: estSuperviseurFonction(j.fonction) });
    if (erreurs.length) refus(erreurs[0], "invalid-argument");
    const auteur = { uid: u.uid, nom: u.nom };
    // Journée complète confirmée le soir (15/12/2026) : kilométrage facultatif ; une panne qui a empêché la journée
    // complète réduit la ration (soir.panne) et prévient tout le monde (après l'écriture)
    const journee = vehicule ? nettoyerJourneeSoir(v.journee) : null;
    const saisi = v.compteurFin !== "" && v.compteurFin !== null && v.compteurFin !== undefined && Number.isFinite(Number(v.compteurFin));
    const panneSoir = journee ? journee.panne && journee.empeche === true : v.panne === true && !changement;
    if (journee?.panne && journee.empeche && !(j.soir?.journee?.panne && j.soir?.journee?.empeche)) aPrevenir = { j, journee };
    // 16/12/2026 : panne qui n'a pas empêché la journée → ticket « le camion travaille encore » (7 jours au plus)
    else if (journee?.reponse === "panne" && !journee.empeche && !(j.soir?.journee?.reponse === "panne")) roulante = { j, journee };
    const soir = {
      etat: "declaree",
      ...(vehicule ? { compteurFin: saisi ? Number(v.compteurFin) : null, motifEcart: texte(v.motifEcart, 200), changement, panne: panneSoir, ...(journee ? { journee } : {}) } : {}),
      commentaire: texte(v.commentaire, 300), photo, gps: gpsPropre(v.gps),
      declaration: { par: auteur, assiste, motifAssistance: assiste ? texte(v.motifAssistance, 200) : "", heureAppareil: Number(v.heureAppareil) || null, recuLe: now, horsLigne, horlogeSuspecte },
      rappels: j.soir?.rappels || [], escalade: j.soir?.escalade || null,
    };
    tx.update(ref, {
      [enSecond ? "second.soir" : "soir"]: soir,
      histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `${enSecond ? "Second service : " : ""}${j.soir?.etat === "declaree" ? "Fin de journée corrigée" : "Fin de journée pointée"}${veille ? " le lendemain (service de nuit)" : ""}${horsLigne ? " (hors connexion)" : ""}${changement ? ` · changement de camion : ${j.details?.vehicule} → ${changement.vehicule}` : ""}${journee ? (journee.complete ? " · journée complète confirmée" : ` · journée non complète (${libelleJourneeSoir(journee)})`) : v.panne === true && vehicule && !changement ? " · camion en panne" : ""}`,
        ...(assiste ? { assiste: true, motif: soir.declaration.motifAssistance } : {}) }),
      majLe: FieldValue.serverTimestamp(),
      ...(idHorsLigne ? { horsLigneIds: FieldValue.arrayUnion(idHorsLigne) } : {}),
    });
    if (refCompteur && (saisi || changement) && !(compteur.exists && compteur.data().date > date)) {
      tx.set(refCompteur, {
        vehicule: j.details.vehicule, valeur: changement ? Number(changement.compteurRemise) : Number(v.compteurFin), unite: j.details.unite, date, cle, fin: true, majLe: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    if (refNouveau && !nPlusRecent) {
      // Le nouveau camion garde son relevé précédent (« avant ») : une correction de cette fin de journée reste contrôlée
      const avant = nouveau?.exists ? (nouveau.data().date === date && nouveau.data().cle === cle ? nouveau.data().avant ?? null : nouveau.data().valeur) : null;
      tx.set(refNouveau, {
        vehicule: changement.vehicule, valeur: Number(v.compteurFin), unite: changement.unite, date, cle, fin: true, avant, changement: true, majLe: FieldValue.serverTimestamp(),
      });
    }
  });
  // Panne qui a empêché la journée complète : ticket dans la Maintenance et notification à tout le monde (jamais bloquant)
  if (aPrevenir) await prevenirPanneBloquante({ ...aPrevenir, date, u, config }).catch((e) => console.error("Panne du soir :", e.message));
  if (roulante && roulante.j.details?.vehicule) {
    const { COMMANDES_MAINTENANCE } = await import("./maintenance-parc.js");
    await COMMANDES_MAINTENANCE.declarerPanneTerrain({ auth: { uid: u.uid, nom: u.nom, token: { actif: true } }, data: {
      immat: roulante.j.details.vehicule, chauffeur: roulante.j.nom || u.nom, roule: true, site: roulante.j.site || "",
      description: `Panne signalée en fin de journée (${date.split("-").reverse().join("/")}) : ${libelleJourneeSoir(roulante.journee)}. Le camion a pu travailler.` } })
      .catch((e) => console.error("Panne roulante du soir :", e.message));
  }
  // Tongon (17/12/2026) : le soir du 12e jour de travail, l'application propose la demande de transport pour quitter le site
  let proposerTransport = null;
  if (autonome && v.second !== true && estChauffeur(jSoir.fonction)) {
    const r = await rangDuJour({ cle, nom: jSoir.nom, date }).catch(() => null);
    if (r && r.rang >= r.max) proposerTransport = { rang: r.rang, max: r.max, site: r.site };
  }
  return { ok: true, panneBloquante: !!aPrevenir, ...(proposerTransport ? { proposerTransport } : {}) };
}

/**
 * Panne du soir qui a empêché la journée complète (15/12/2026) : « envoyer une notification à toutes les personnes du
 * service ; prévenir tout le monde » → valideurs et superviseurs du site, coordinateurs et responsables des Opérations,
 * Maintenance, RH et Direction. La panne entre aussi dans la Maintenance (ticket, ou signalement ajouté au ticket actif).
 */
async function prevenirPanneBloquante({ j, journee, date, u, config }) {
  const vehicule = j.details?.vehicule || "";
  const motif = libelleJourneeSoir(journee);
  const { COMMANDES_MAINTENANCE } = await import("./maintenance-parc.js");
  await COMMANDES_MAINTENANCE.declarerPanneTerrain({ auth: { uid: u.uid, nom: u.nom, token: { actif: true } }, data: {
    immat: vehicule, chauffeur: j.nom || u.nom, description: `Panne déclarée en fin de journée (${date.split("-").reverse().join("/")}) : ${motif}. Journée non complète.`, gravite: "grave", site: j.site || "" } })
    .catch((e) => console.error("Ticket panne du soir :", e.message));
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const rh = (await db().doc("rh_config/config").get()).data()?.habiliteUids || [];
  const dg = (await db().collection("utilisateurs").where("roleCaisse", "in", ["DG", "TECH"]).get()).docs.filter((d) => d.data().actif !== false).map((d) => d.id);
  const site = siteActuel(j.site);
  const uids = [
    ...validateursDuSite(config, site).map((x) => x.uid), ...mobilesDuSite(config, site).map((x) => x.uid), ...suppleantsDuSite(config, site).map((x) => x.uid), ...(config.rhUids || []), ...rh,
    ...(cfgOps.superviseurs || []).filter((x) => (x.sites || []).some((y) => siteActuel(y) === site)).map((x) => x.uid),
    ...(cfgOps.coordinateurs || []).map((x) => x.uid), ...(cfgOps.responsables || []).map((x) => x.uid), ...(cfgOps.maintenance || []).map((x) => x.uid),
    ...dg,
  ].filter((x) => x && x !== u.uid);
  await envoyer([...new Set(uids)], {
    titre: `🛑 Panne : ${vehicule} n'a pas fait sa journée`,
    corps: `${j.nom || ""} · ${site || "site ?"} · ${date.split("-").reverse().join("/")} : ${motif}. Pas de bon pour cette journée. Pensez au remplaçant si besoin.`,
    tag: `panne-soir-${cleVehicule(vehicule)}-${date}`,
  });
}

/** Le responsable confirme une journée, ou la retourne avec motif (VAL-01) */
async function decisionPointage(request) {
  const u = utilisateur(request);
  const id = String(request.data?.id || "");
  const valider = request.data?.decision === "valider";
  const motif = texte(request.data?.motif, 200);
  if (!valider && motif.length < 4) refus("Indiquez le motif du retour.", "invalid-argument");
  const ref = db().doc(`pointage_jours/${id}`);
  const config = await lireConfig();
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const coursiers = await lireCoursiers();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Journée introuvable.", "not-found");
    const j = s.data();
    // Présence des coursiers au siège : confirmée seulement par Mme YTE (RH), depuis le module Coursiers (14/12/2026)
    // v481 (Mme SOULAMA, 16/12/2026) : Mme YTE confirme aussi les coursiers depuis le Pointage (plus seulement dans le module Coursiers)
    const coursier = estJourneeCoursier(j, coursiers);
    if (coursier && !peutConfirmerPresenceCoursier(u)) refus(MESSAGE_CONFIRMATION_COURSIER, "permission-denied");
    // Valideur du site (Mme SOULAMA, 14/12/2026) ; la Direction le supplée ; ailleurs, tout responsable du Pointage
    // Gestion des pointages, tous sites (18/12/2026) : les personnes désignées confirment partout
    if (!coursier && !peutValiderSite({ uid: u.uid, direction: u.admin || estGestionnairePointage(u, config), general: estResponsable(u, config) }, config, j.site)) {
      refus(validateursDuSite(config, j.site).length ? messageValidateur(config, j.site) : "Réservé aux responsables.", "permission-denied");
    }
    // v481 : le valideur titulaire d'un site confirme sa propre journée sur ce site (Mme YTE au siège) ; tracé « par elle-même »
    const soiMeme = !!(j.uid && j.uid === u.uid);
    if (soiMeme && !estValideurTitulaire(config, j.site, u.uid)) refus("Vous ne pouvez pas confirmer votre propre journée.", "permission-denied");
    if (!["declaree", "retournee", "validee"].includes(j.etat)) refus("Aucune situation déclarée à confirmer.");
    const decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: valider, motif, ...(soiMeme ? { soiMeme: true } : {}) };
    // Second service d'un porte-char (15/12/2026) : confirmé ou retourné à part
    if (request.data?.second === true) {
      if (!j.second?.situation) refus("Aucun second service à confirmer.");
      tx.update(ref, {
        "second.etat": valider ? "validee" : "retournee", "second.decision": decision,
        histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: `Second service ${valider ? "confirmé" : "retourné"}`, motif }),
        majLe: FieldValue.serverTimestamp(),
      });
      return;
    }
    tx.update(ref, {
      etat: valider ? "validee" : "retournee", decision,
      histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? (soiMeme ? "Confirmée par elle-même / lui-même (valideur du site)" : "Confirmée") : "Retournée", motif }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  // Confirmée par le superviseur après l'envoi des rations du site : ajoutée directement à la demande du jour (13/12/2026)
  const ration = valider && request.data?.second !== true ? await ajouterRationApresConfirmation(u, id) : null;
  return { ok: true, ...(ration ? { ration } : {}) };
}

/** Direction (ou support) : liste unique des personnes attendues (les responsables sont dans la configuration) */
async function enregistrerEquipePointage(request) {
  const u = utilisateur(request);
  if (!u.admin) refus("Réservé à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const e = nettoyerEquipe(request.data || {});
  await db().doc(`pointage_equipes/${ID_PARTICIPANTS}`).set({ ...e, majLe: FieldValue.serverTimestamp(), majPar: { uid: u.uid, nom: u.nom } });
  return { ok: true, membres: e.membres.length };
}

/** Direction (ou support) : heures des deux pointages, sites en service, responsables, destinataires RH */
async function enregistrerConfigPointage(request) {
  const u = utilisateur(request);
  if (!u.admin) refus("Réservé à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const avant = await lireConfig();
  // Une ancienne version de l'écran n'envoie pas les valideurs par site : ils sont gardés
  const c = fusionnerConfigPointage({ ...(request.data || {}), ...(request.data?.validateursSites === undefined ? { validateursSites: avant.validateursSites } : {}),
    ...(request.data?.suppresseurs === undefined ? { suppresseurs: avant.suppresseurs } : {}),
    ...(request.data?.suppleantsSites === undefined ? { suppleantsSites: avant.suppleantsSites } : {}),
    ...(request.data?.margesZone === undefined ? { margesZone: avant.margesZone } : {}),
    ...(request.data?.assistesAutonome === undefined ? { assistesAutonome: avant.assistesAutonome } : {}) });
  const service = periodeService(avant, c.actif, horloge().date);
  await db().doc("pointage_config/config").set({ ...c, ...service, majLe: FieldValue.serverTimestamp(), majPar: { uid: u.uid, nom: u.nom } });
  // Responsables (superviseurs) : mot de passe personnel obligatoire (décision de David du 14/10/2026)
  const comptes = await exigerMotDePasse("pointage", c.superviseurUids);
  return { ok: true, comptes };
}

/** Équipe du jour : personnes en congé aujourd'hui (clés seulement) */
async function congesDuJourPointage(request) {
  const u = utilisateur(request);
  if (!await estLecteurPointage(u, await lireConfig())) refus("Réservé aux responsables.", "permission-denied");
  return { cles: [...await personnesEnConge(await lireParticipants(), horloge().date)] };
}

/**
 * Tableau de bord de la RH (Mme SOULAMA, 14/12/2026) : au travail, en repos, en congé, malades, pas encore pointés,
 * par site. Lecture seule pour le module RH (RAF, Direction, habilités RH) et les lecteurs du Pointage.
 */
async function syntheseJourRH(request) {
  const u = utilisateur(request);
  const rhCfg = (await db().doc("rh_config/config").get()).data() || {};
  const config = await lireConfig();
  if (!accesRH(u, rhCfg) && !await estLecteurPointage(u, config)) refus("Réservé au service RH et à la Direction.", "permission-denied");
  await lireSitesConfig();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) && request.data.date <= horloge().date ? request.data.date : horloge().date;
  const participants = await lireParticipants();
  const [jours, enConge, planningDocs, cases, affectations] = await Promise.all([
    db().collection("pointage_jours").where("date", "==", date).get().then((x) => x.docs.map((d) => d.data())),
    personnesEnConge(participants, date),
    db().collection("planning").get().then((x) => x.docs.map((d) => d.data())),
    casesDesMois([date.slice(0, 7)]),
    db().collection("ops_affectations").get().then((x) => x.docs.map((d) => d.data())),
  ]);
  const r = syntheseJourRH_({ date, participants, jours: jours.map((j) => ({ ...j, site: siteActuel(j.site) })), enConge: [...enConge], index: indexPlanning(planningDocs), cases, affectations });
  r.lignes = r.lignes.map((l) => ({ ...l, site: l.site === "Site non connu" ? l.site : siteActuel(l.site) }));
  // Rotation (15/12/2026) : jours travaillés des 30 derniers jours, pour classer qui travaille le plus et le moins
  const debut = new Date(Date.parse(`${date}T12:00:00Z`) - (JOURS_ROTATION_RH - 1) * 86400000).toISOString().slice(0, 10);
  // Seulement les champs utiles (mémoire du serveur, 18/12/2026)
  const qRecents = db().collection("pointage_jours").where("date", ">=", debut).where("date", "<=", date);
  const recents = await (qRecents.select ? qRecents.select("nom", "cle", "date", "situation", "etat", "uid") : qRecents).get().then((x) => x.docs.map((d) => d.data()));
  r.lignes = avecJoursTravailles(r.lignes, joursTravaillesRH(recents, debut, date));
  return { date, aujourdhui: horloge().date, ...r, ...comptesJour(r.lignes), lignes: r.lignes, debut30: debut };
}

/** Reprise de la file du téléphone : ce que le serveur ne peut pas retenir reste sur la journée, pour le responsable */
const avecTentative = (commande) => async (request) => {
  const v = request.data || {};
  try { return await commande(request); } catch (e) {
    if (!v.depuisFile || !v.horsLigneId || !(e instanceof ErreurPointage) || !["failed-precondition", "invalid-argument"].includes(e.code)) throw e;
    const u = utilisateur(request);
    const config = await lireConfig();
    const cle = v.cle ? String(v.cle) : `u:${u.uid}`;
    if (cle !== `u:${u.uid}` && !estResponsable(u, config)) throw e;
    const date = v.veille === true ? veilleDe(dateDeclaration(v).date) : /^\d{4}-\d{2}-\d{2}$/.test(String(v.datePassee || "")) ? String(v.datePassee) : dateDeclaration(v).date;
    const ref = db().doc(`pointage_jours/${idJour(date, cle)}`);
    const jour = await ref.get();
    const id = texte(v.horsLigneId, 60);
    if ((jour.data()?.horsLigneIds || []).includes(id)) return { ok: true };
    const membre = (await lireParticipants()).find((m) => m.cle === cle) || { cle, nom: u.nom, uid: u.uid };
    await ref.set({
      ...(jour.exists ? {} : { ...baseJour(date, membre, config), etat: date < horloge().date ? "non_renseignee" : "attendu" }),
      horsLigneIds: FieldValue.arrayUnion(id),
      tentatives: FieldValue.arrayUnion({ id, at: Date.now(), par: { uid: u.uid, nom: u.nom }, heureAppareil: Number(v.heureAppareil) || null, motif: e.message, moment: request.data?.compteurFin !== undefined ? "soir" : "matin",
        situation: texte(v.situation, 40), site: texte(v.site, 80), vehicule: texte(v.vehicule, 40).toUpperCase(), compteur: texte(v.compteur ?? v.compteurFin, 20), photo: photoPropre(v.photo) }),
      majLe: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { ok: true, nonRetenue: e.message };
  }
};

/** Dernier relevé connu d'un véhicule (affiché au pointage, pour le corriger s'il est faux) */
async function dernierCompteurPointage(request) {
  utilisateur(request);
  const vehicule = texte(request.data?.vehicule, 40).toUpperCase();
  if (!vehicule) return { releve: null };
  const x = (await db().doc(`pointage_compteurs/${cleVehicule(vehicule)}`).get()).data();
  if (!x || x.valeur === "" || x.valeur == null) return { releve: null };
  const jour = x.cle && x.date ? (await db().doc(`pointage_jours/${idJour(x.date, x.cle)}`).get()).data() : null;
  return { releve: { valeur: Number(x.valeur), unite: x.unite || "km", date: x.date || "", fin: !!x.fin, nom: jour?.nom || "", corrige: x.corrige || null } };
}

/** Derniers relevés de plusieurs engins (saisie de la Maintenance, 01/01/2027) : le compteur relevé par le chauffeur
 *  est proposé ; chaque engin peut porter ses anciennes plaques (`alias`) : le relevé le plus récent est gardé */
async function derniersCompteursEngins(request) {
  utilisateur(request);
  const liste = (Array.isArray(request.data?.vehicules) ? request.data.vehicules : []).slice(0, 60);
  const releves = {};
  for (const x of liste) {
    const id = texte(typeof x === "string" ? x : x?.id, 40).toUpperCase();
    if (!id) continue;
    const plaques = [id, ...(Array.isArray(x?.alias) ? x.alias : []).map((a) => texte(a, 40).toUpperCase()).filter(Boolean)].slice(0, 5);
    let best = null;
    for (const pl of [...new Set(plaques)]) {
      const c = (await db().doc(`pointage_compteurs/${cleVehicule(pl)}`).get()).data();
      if (!c || c.valeur === "" || c.valeur == null || !Number.isFinite(Number(c.valeur))) continue;
      if (!best || String(c.date || "") > String(best.date || "")) best = c;
    }
    if (!best) continue;
    const jour = best.cle && best.date ? (await db().doc(`pointage_jours/${idJour(best.date, best.cle)}`).get()).data() : null;
    releves[id] = { valeur: Number(best.valeur), unite: best.unite || "km", date: best.date || "", fin: !!best.fin, nom: jour?.nom || "" };
  }
  return { releves };
}

/**
 * Correction d'un relevé de compteur mal saisi (demande d'un superviseur du 08/11/2026) : un responsable, avec son code
 * personnel, remplace la dernière valeur connue du véhicule par la bonne, avec un motif. La journée du relevé est corrigée
 * aussi (compteur du matin ou du soir), l'ancienne valeur et l'auteur restent dans l'historique.
 */
async function corrigerDernierCompteur(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  if (!estResponsable(u, config)) refus("Seul un responsable peut corriger un relevé de compteur.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const vehicule = texte(v.vehicule, 40).toUpperCase();
  const valeur = Number(v.valeur);
  const motif = texte(v.motif, 200);
  if (!vehicule) refus("Indiquez le véhicule.", "invalid-argument");
  if (v.valeur === "" || v.valeur == null || !Number.isFinite(valeur) || valeur < 0) refus("Indiquez la bonne valeur du compteur.", "invalid-argument");
  if (motif.length < 4) refus("Indiquez le motif de la correction.", "invalid-argument");
  const refCompteur = db().doc(`pointage_compteurs/${cleVehicule(vehicule)}`);
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  let resultat = null;
  await db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    if (!c.exists) refus("Aucun relevé connu pour ce véhicule.", "not-found");
    const x = c.data();
    const ancienne = Number(x.valeur);
    if (ancienne === valeur) refus("C'est déjà la valeur enregistrée.", "invalid-argument");
    const refJour = x.cle && x.date ? db().doc(`pointage_jours/${idJour(x.date, x.cle)}`) : null;
    const jour = refJour ? await tx.get(refJour) : null;
    const correction = { at: now, par: auteur, ancienne, nouvelle: valeur, motif, moment: x.fin ? "soir" : "matin" };
    if (jour?.exists) {
      const j = jour.data();
      const ch = j.soir?.changement;
      // Après un changement de camion : le soir du nouveau camion = compteur de fin (borne : la prise) ; l'ancien = sa remise
      const surNouveau = !!(x.fin && ch && cleVehicule(ch.vehicule) === cleVehicule(vehicule));
      const surRemise = !!(x.fin && ch && !surNouveau);
      if (x.fin) {
        const depart = surNouveau ? Number(ch.compteurPrise) : Number(j.details?.compteur);
        if ((surNouveau ? ch.compteurPrise : j.details?.compteur) !== "" && Number.isFinite(depart) && valeur < depart) {
          refus(surNouveau ? `Le compteur du soir ne peut pas être inférieur à celui de la prise du camion (${depart}).`
            : `Le compteur du soir ne peut pas être inférieur à celui du matin (${depart}) : corrigez d'abord le relevé du matin avec le responsable.`, "invalid-argument");
        }
      }
      const unite = x.unite === "h" ? "h" : "km";
      tx.update(refJour, {
        ...(surRemise ? { "soir.changement.compteurRemise": valeur } : x.fin ? { "soir.compteurFin": valeur } : { "details.compteur": valeur }),
        correctionsCompteur: FieldValue.arrayUnion(correction),
        histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Compteur ${x.fin ? "du soir" : "du matin"} corrigé : ${ancienne} → ${valeur} ${unite}`, motif }),
        majLe: FieldValue.serverTimestamp(),
      });
    }
    tx.update(refCompteur, { valeur, corrige: correction, majLe: FieldValue.serverTimestamp() });
    resultat = { ancienne, valeur, date: x.date || "" };
  });
  return { ok: true, ...resultat };
}

/**
 * Correction d'un pointage par la RAF, la Direction ou le support (demande de David du 22/11/2026 : les superviseurs se
 * trompent parfois) : situation, site, camion, compteurs, précisions ; motif obligatoire, ancien et nouveau contenu tracés
 * (`corrections`, `histo`). L'état de la journée (confirmée ou non) est gardé. Une journée comprise dans un lot de rations
 * non libéré ne change ni de situation ni de site.
 */
async function corrigerPointage(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  // Le superviseur valideur du site corrige aussi les pointages de son site (20/12/2026) : contrôle fait sur la journée lue
  const general = peutCorrigerPointage({ uid: u.uid, role: u.c, support: u.support }, config);
  const valideSite = (site) => !!site && peutValiderSite({ uid: u.uid, direction: false, general: estResponsable(u, config) }, config, site);
  if (!general && !estResponsable(u, config) && !validateurUids({ ...(config.validateursSites || {}), ...Object.fromEntries(Object.entries(config.suppleantsSites || {}).map(([k, x]) => [`s_${k}`, x])) }).includes(u.uid)) refus("Modification réservée à la RAF, à la Direction, au support, aux responsables de la gestion des pointages et au superviseur valideur du site.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const v = request.data || {};
  const id = texte(v.id, 160);
  const motif = texte(v.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de la modification.", "invalid-argument");
  const ajouts = await lireSitesConfig();
  const ref = db().doc(`pointage_jours/${id}`);
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  let resume = "";
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || !s.data().situation) refus("Pointage introuvable.", "not-found");
    const j = s.data();
    if (!general) {
      if (!valideSite(j.site)) refus("Modification réservée à la RAF, à la Direction, au support, aux responsables de la gestion des pointages et au superviseur valideur du site.", "permission-denied");
      const p = correctionSuperviseurPossible(j);
      if (!p.ok) refus(p.raison, "permission-denied");
    }
    const droit = await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`));
    const c = correctionPointage(j, v, tousLesSites(ajouts));
    if (c.erreurs.length) refus(c.erreurs[0], "invalid-argument");
    if (!general && c.maj.site && !valideSite(c.maj.site)) refus("Vous ne pouvez déplacer ce pointage que vers un site que vous validez.", "permission-denied");
    const bloque = bloqueParRations(droit.exists ? droit.data() : null, c.champs);
    if (bloque) refus(bloque);
    resume = resumeCorrection(c.champs);
    tx.update(ref, {
      ...c.maj, siteKey: cleSite(c.maj.site),
      ...(c.sansSoir ? { soir: FieldValue.delete() } : {}),
      corrections: FieldValue.arrayUnion({ at: now, par: auteur, motif, champs: c.champs }),
      histo: FieldValue.arrayUnion({ at: now, par: auteur, action: `Pointage modifié : ${resume}`, motif }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true, resume };
}

/**
 * Suppression d'un pointage par la RAF, la Direction ou le support (même demande) : la journée est copiée dans
 * `suppressions` (contenu, auteur, date, motif) avant d'être supprimée ; la personne redevient « à pointer » ce jour-là.
 */
async function supprimerPointage(request) {
  const u = utilisateur(request);
  if (!peutSupprimerPointage({ uid: u.uid, role: u.c, support: u.support }, await lireConfig())) refus("Suppression réservée à la RAF, à la Direction, au support et aux responsables de la gestion des pointages (Réglages).", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const id = texte(request.data?.id, 160);
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de la suppression.", "invalid-argument");
  const ref = db().doc(`pointage_jours/${id}`);
  const trace = db().collection("suppressions").doc();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pointage introuvable (déjà supprimé ?).", "not-found");
    const j = s.data();
    const droit = await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`));
    const bloque = bloqueParRations(droit.exists ? droit.data() : null);
    if (bloque) refus(bloque);
    tx.set(trace, { collection: "pointage_jours", libelle: `Pointage du ${j.date} — ${j.nom}`, docId: id, donnees: j, motif, par: { uid: u.uid, nom: u.nom }, at: Date.now() });
    tx.delete(ref);
  });
  return { ok: true, trace: trace.id };
}

/**
 * Annulation d'un pointage par son auteur dans les 2 heures (accord de Mme SOULAMA du 25/12/2026) : la journée est copiée
 * dans `suppressions` puis retirée ; le dernier relevé du véhicule revient à celui d'avant si ce pointage l'avait posé.
 */
async function annulerMonPointage(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 160);
  if (!id) refus("Pointage introuvable.", "invalid-argument");
  const motif = texte(request.data?.motif, 300) || MOTIF_ANNULATION_AUTEUR;
  const ref = db().doc(`pointage_jours/${id}`);
  const avant = await ref.get();
  if (!avant.exists) refus("Pointage introuvable (déjà annulé ?).", "not-found");
  // Pointage assisté : le responsable qui l'a fait garde son code personnel, comme pour pointer
  if (avant.data().declaration?.assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const trace = db().collection("suppressions").doc();
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pointage introuvable (déjà annulé ?).", "not-found");
    const j = s.data();
    const a = annulationAuteur(j, u.uid, now);
    if (!a.ok) refus(a.raison, "failed-precondition");
    const droit = await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`));
    const bloque = bloqueParRations(droit.exists ? droit.data() : null);
    if (bloque) refus(bloque);
    const refCompteur = j.details?.vehicule ? db().doc(`pointage_compteurs/${cleVehicule(j.details.vehicule)}`) : null;
    const compteur = refCompteur ? await tx.get(refCompteur) : null;
    if (compteur?.exists && compteur.data().date === j.date && compteur.data().cle === j.cle && !compteur.data().second) {
      const c = compteur.data();
      tx.set(refCompteur, { vehicule: c.vehicule, valeur: c.avant ?? null, unite: c.unite, date: c.dateAvant || "", cle: null, avant: null, dateAvant: "", majLe: FieldValue.serverTimestamp() });
    }
    tx.set(trace, { collection: "pointage_jours", libelle: `Pointage du ${j.date} — ${j.nom}`, docId: id, donnees: j, motif, annulationAuteur: true, par: { uid: u.uid, nom: u.nom }, at: now });
    tx.delete(ref);
  });
  return { ok: true, trace: trace.id };
}

/** Personne visée par une commande du pointage : soi, ou (pointage assisté) une personne de la liste, pour un responsable */
function personneVisee(u, config, participants, cle) {
  const soi = !cle || cle === `u:${u.uid}` || participants.some((m) => m.cle === cle && m.uid === u.uid);
  if (soi) return { membre: membreConnecte(participants, u, config) || { cle: `u:${u.uid}`, uid: u.uid, nom: u.nom }, assiste: false };
  if (!estResponsable(u, config)) refus("Seul un responsable peut agir pour une autre personne.", "permission-denied");
  const membre = participants.find((m) => m.cle === String(cle));
  if (!membre) refus("Cette personne n'est pas dans la liste des personnes attendues au pointage.");
  return { membre, assiste: true };
}

/** Pièces réclamées au pointage (CNI, permis) pour soi ou pour la personne pointée par un responsable */
async function piecesPointage(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const { membre, assiste } = personneVisee(u, config, await lireParticipants(), request.data?.cle);
  const etat = await reclamationDe({ uid: membre.uid, nom: membre.nom, date: horloge().date });
  return { ok: true, etat: etat ? { ...etat, rappel: messageRappelPieces(etat, { assiste }), blocage: messageBlocagePieces(etat, { assiste }) } : null };
}

/** ÉPI : la question du mois est-elle à poser à cette personne (soi, ou la personne pointée par un responsable) ? */
async function epiPointage(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const { membre } = personneVisee(u, config, await lireParticipants(), request.data?.cle);
  return { ok: true, ...(await etatEpi({ membre, date: horloge().date })) };
}

/** Sécurité avant départ : les questions du jour sont-elles à poser (soi, ou la personne pointée par un responsable) ? */
async function securitePointage(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const { membre } = personneVisee(u, config, await lireParticipants(), request.data?.cle);
  return { ok: true, ...(await etatSecurite({ membre, date: horloge().date })) };
}

/** Dépôt au pointage : photo du recto et du verso (ou « je n'ai pas de permis »), pièce « à vérifier » par la RH */
async function deposerPiecePointage(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  const v = request.data || {};
  const { membre, assiste } = personneVisee(u, config, await lireParticipants(), v.cle);
  if (assiste) await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  try {
    return await deposerAuPointage({ membre, v: { type: texte(v.type, 20), recto: v.recto, verso: v.verso, sansPermis: v.sansPermis === true, numero: v.numero }, par: { uid: u.uid, nom: u.nom }, assiste });
  } catch (e) {
    if (e instanceof ErreurPointage) throw e;
    return refus(e.message, e.code || "failed-precondition");
  }
}

export const COMMANDES_POINTAGE = { piecesPointage, epiPointage, securitePointage, deposerPiecePointage, corrigerPointage, supprimerPointage, annulerMonPointage, declarerSituation: avecTentative(declarerSituation), declarerFinDeJournee: avecTentative(declarerFinDeJournee), decisionPointage, enregistrerEquipePointage, enregistrerConfigPointage, congesDuJourPointage, syntheseJourRH, dernierCompteurPointage, derniersCompteursEngins, corrigerDernierCompteur };

// ---------------------------------------------------------------
// Rappels (sections 21 à 23) : une sollicitation par personne attendue et par jour ; rappels selon la
// cadence ; alerte nominative aux responsables après le 2e rappel ; à la fin de la fenêtre, « non
// renseignée » (jamais une absence) et point aux responsables et aux RH. Une réponse arrête tout.
// ---------------------------------------------------------------
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

export async function envoyer(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=pointage" }, "pointage");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=pointage", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  const echecs = res.responses.map((r, i) => (r.success ? null : `${r.error?.code || "?"} : ${r.error?.message || ""}`)).filter(Boolean);
  if (echecs.length) console.warn(`Échecs d'envoi (${echecs.length}) :`, [...new Set(echecs)].join(" | "));
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/** Champs communs d'une journée créée ou complétée par le planificateur */
const baseJour = (date, m, config) => ({
  date, cle: m.cle, nom: m.nom, uid: m.uid || null, fonction: m.fonction || "", superviseurUids: config.superviseurUids,
});

export async function tournerRappels(maintenant = Date.now()) {
  const config = await lireConfig();
  if (!config.actif) return { personnes: 0 };
  const { date, minutes } = horloge(maintenant);
  // Un passage utile seulement pendant une fenêtre (matin ou soir) ou juste après sa clôture
  const dans = (moment) => { const f = fenetre(config, moment); return minutes >= f.debut && minutes < f.fin + 30; };
  const moments = ["matin", "soir"].filter(dans);
  if (!moments.length) return { personnes: 0 };
  const participants = await lireParticipants();
  // Pas de rappel du matin aux personnes en congé, ni (blocage actif) à celles que l'Équipe du jour n'attend pas
  const enConge = await personnesEnConge(participants, date);
  const planning = await planningSiBlocage();
  const cases = planning ? await casesDesMois([date.slice(0, 7)]) : null;
  const sanctions = await lireSanctions();
  // Superviseurs et responsable des opérations (16/12/2026) : le rappel leur dit leur rôle (camions du site matin et soir)
  const cfgOpsRoles = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const dispense = (m) => enConge.has(m.cle) || !!sanctionLe(sanctions, m.nom, date) || (planning && !droitDuJour(planning.index, cases, m.nom, date, { situation: true }).ok);
  let envois = 0;
  for (const moment of moments) {
    const soirMoment = moment === "soir";
    const close = fenetreClose(config, minutes, moment);
    {
      const manquants = [];
      for (const m of participants) {
        const ref = db().doc(`pointage_jours/${idJour(date, m.cle)}`);
        const snap = await ref.get();
        const j = snap.exists ? snap.data() : null;
        // Matin : tant que la situation n'est pas déclarée. Soir : seulement après une situation de travail
        // ou de présence, tant que la fin de journée n'est pas pointée. Une réponse arrête tout (NTF-03).
        const enAttente = soirMoment ? soirAttendu(j) && j.soir?.etat !== "declaree" && j.soir?.etat !== "non_renseignee"
          : (j?.etat || "attendu") === "attendu";
        if (!enAttente || (!soirMoment && dispense(m))) continue;
        const suivi = soirMoment ? j.soir || {} : j || {};
        if (close) {
          await ref.set(soirMoment
            ? { soir: { ...suivi, etat: "non_renseignee", clotureLe: maintenant }, majLe: FieldValue.serverTimestamp() }
            : { ...baseJour(date, m, config), etat: "non_renseignee", clotureLe: maintenant, majLe: FieldValue.serverTimestamp() }, { merge: true });
          manquants.push(m.nom);
          continue;
        }
        const rang = rangDu(config, minutes, (suivi.rappels || []).map((r) => r.rang), moment);
        if (rang === null) continue;
        const titre = soirMoment
          ? (rang === 0 ? "🌙 Pointage du soir : fin de journée" : `⏰ Rappel ${rang} : fin de journée non pointée`)
          : (rang === 0 ? "🕗 Pointage : déclarez votre situation du jour" : `⏰ Rappel ${rang} : situation du jour non déclarée`);
        const role = m.uid ? roleCamions({ uid: m.uid, fonction: m.fonction }, cfgOpsRoles) : null;
        const n = m.uid ? await envoyer([m.uid], { titre, corps: role ? `${messageRoleCamions(role, moment)} Touchez pour pointer.` : soirMoment ? "Pointez votre fin de service avant de partir. Touchez pour pointer." : "Pointez votre arrivée maintenant, puis votre fin de service avant de partir. Touchez pour pointer.", tag: `pointage-${moment}-${date}` }) : 0;
        envois += n;
        const rappels = [...(suivi.rappels || []), { rang, at: maintenant, remis: n > 0 }];
        // Après le 2e rappel (ou tout de suite pour une personne sans compte) : alerte aux responsables
        const escalader = (rang >= RANG_ESCALADE || !m.uid) && !suivi.escalade;
        const escalade = escalader ? { at: maintenant, rang } : suivi.escalade || null;
        await ref.set(soirMoment
          ? { soir: { ...suivi, etat: "attendu", rappels, escalade }, majLe: FieldValue.serverTimestamp() }
          : { ...baseJour(date, m, config), etat: "attendu", rappels, escalade, majLe: FieldValue.serverTimestamp() }, { merge: true });
        if (escalader) manquants.push(m.nom);
      }
      if (manquants.length) {
        const quoi = soirMoment ? "fin(s) de journée" : "situation(s) du jour";
        // Réorganisation du 12/12/2026 : les RH reçoivent la liste des non-pointés dès l'heure du pointage (matin)
        const rh = soirMoment && !close ? [] : await destinatairesRH(config);
        envois += await envoyer([...config.superviseurUids, ...rh], {
          titre: close ? `📋 Pointage : ${manquants.length} ${quoi} non renseignée(s)` : `⚠️ Pointage : ${manquants.length} ${quoi} non pointée(s)`,
          corps: manquants.slice(0, 8).join(", ") + (manquants.length > 8 ? "…" : "") + (close ? "" : " — relancez ou pointez pour eux"),
          tag: `pointage-equipe-${date}-${moment}${close ? "-fin" : ""}`,
        });
      }
    }
  }
  return { personnes: participants.length, moments, envois };
}

/** RH du pointage : les comptes RH des Réglages et les habilités RH (module RH) */
async function destinatairesRH(config) {
  const habilites = (await db().doc("rh_config/config").get()).data()?.habiliteUids || [];
  return [...new Set([...(config.rhUids || []), ...habilites])];
}

/**
 * Liste mensuelle des non-pointés (12/12/2026) : le 18, veille de l'arrêt des salaires, aux RH, à Mme TANO (RAF), au
 * coordinateur des Opérations et à la Direction. Une seule fois par mois (`pointage_listes/{AAAA-MM}`, lu par commande).
 */
export async function tournerListeNonPointes(maintenant = Date.now()) {
  const config = await lireConfig();
  const { date } = horloge(maintenant);
  const periode = periodeListe(date);
  if (!config.actif || !periode) return { envoye: false };
  const ref = db().doc(`pointage_listes/${periode.mois}`);
  if ((await ref.get()).exists) return { envoye: false, deja: true };
  const participants = await lireParticipants();
  const jours = (await db().collection("pointage_jours").where("date", ">=", periode.debut).where("date", "<=", periode.fin).get()).docs.map((d) => d.data());
  const conges = new Map();
  for (const d of periode.dates) conges.set(d, await personnesEnConge(participants, d));
  const sanctions = await lireSanctions();
  const liste = nonPointes(participants, jours, periode.dates, (m, d) => conges.get(d)?.has(m.cle) || !!sanctionLe(sanctions, m.nom, d));
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const comptes = (await db().collection("utilisateurs").where("roleCaisse", "in", ["RAF", "DG"]).get()).docs.filter((d) => d.data().actif !== false).map((d) => d.id);
  const destinataires = [...new Set([...(await destinatairesRH(config)), ...comptes, ...cfgOps.coordinateurs.map((x) => x.uid)])];
  await ref.set({ mois: periode.mois, debut: periode.debut, fin: periode.fin, liste, destinataires, at: maintenant });
  const envois = await envoyer(destinataires, { ...messageListe(liste, periode), tag: `pointage-non-pointes-${periode.mois}` });
  return { envoye: true, personnes: liste.length, envois };
}
export const listeNonPointes = onSchedule({ schedule: "0 7 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerListeNonPointes());

/** ALT05 : alerte aux responsables, aux RH et aux Opérations à J20 puis J22 ; mise à jour de la même alerte, close au repos */
export async function tournerAlertesJours(maintenant = Date.now()) {
  const config = await lireConfig();
  if (!config.actif || !config.enServiceDepuis) return { alertes: 0 };
  const { date } = horloge(maintenant);
  const lignes = (await db().collection("pointage_jours").where("date", ">=", config.enServiceDepuis).get()).docs.map((d) => d.data());
  const ouvertes = (await db().collection("pointage_alertes").where("statut", "==", "active").get()).docs;
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  // Le HSE est aussi prévenu (fatigue, 21/12/2026)
  const hse = await import("./alertes-hse.js").then((m) => m.lireUidsHse()).catch(() => []);
  const destinataires = [...new Set([...config.superviseurUids, ...config.rhUids, ...cfgOps.responsables.map((x) => x.uid), ...hse])];
  const vues = new Set();
  let envois = 0;
  for (const m of await lireParticipants()) {
    const c = compteurJours(lignes.filter((j) => j.cle === m.cle), date, config.enServiceDepuis);
    const palier = palierDe(c.n);
    if (!palier) continue;
    const id = `${m.cle}_${c.debut}`;
    vues.add(id);
    const ref = db().doc(`pointage_alertes/${id}`);
    const avant = (await ref.get()).data();
    await ref.set({ cle: m.cle, nom: m.nom, n: c.n, palier, debut: c.debut, incomplet: c.incomplet, statut: "active", superviseurUids: config.superviseurUids,
      at: avant?.at || maintenant, maj: maintenant }, { merge: true });
    if (palier > (avant?.palier || 0)) {
      envois += await envoyer(destinataires, { titre: palier >= SEUIL_ALERTE ? `🔴 ${c.incomplet ? "Au moins " : ""}${c.n} jours travaillés : relève à organiser` : `⚠️ ${c.incomplet ? "Au moins " : ""}${c.n} jours travaillés : relève à préparer`,
        corps: `${m.nom}, sans repos confirmé`, tag: `pointage-jours-${id}-${palier}` });
    }
  }
  await Promise.all(ouvertes.filter((d) => !vues.has(d.id)).map((d) => d.ref.update({ statut: "close", closeLe: maintenant })));
  return { alertes: vues.size, envois };
}
export const alertesJoursPointage = onSchedule({ schedule: "30 22 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerAlertesJours());

/**
 * Fin de rotation dans 3 jours (propositions du 15/12/2026, point 3) : au 11e jour de présence sur site de la rotation,
 * le chauffeur, la RH et le superviseur du site sont prévenus (site, date prévue du départ en repos). Une seule fois par
 * rotation (`pointage_rotations/{personne}_{début}`).
 */
export async function tournerAlertesRotation(maintenant = Date.now()) {
  const config = await lireConfig();
  if (!config.actif) return { alertes: 0 };
  const { date } = horloge(maintenant);
  const index = await lireIndexRotations({ au: date, joursAvant: 75 });
  const alertes = alertesFinRotation(index, date, { estChauffeur: (x) => estChauffeur(x.fonction), maintenant });
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
  const rh = [...await destinatairesRH(config), ...comptes.filter((x) => estResponsableNomme(x.nom)).map((x) => x.uid)];
  const hse = await import("./alertes-hse.js").then((m) => m.lireUidsHse()).catch(() => []); // fatigue : le HSE aussi (21/12/2026)
  let envois = 0;
  for (const a of alertes) {
    const ref = db().doc(`pointage_rotations/${a.cleAlerte}`);
    if ((await ref.get()).exists) continue;
    const site = siteActuel(a.site) || a.site;
    const superviseurs = [...validateursDuSite(config, site).map((x) => x.uid), ...cfgOps.superviseurs.filter((x) => (x.sites || []).includes(site)).map((x) => x.uid)];
    const chauffeur = a.uid || comptes.find((x) => cleSansOrdre(x.nom) === cleSansOrdre(a.nom))?.uid || null;
    const destinataires = [...new Set([chauffeur, ...rh, ...superviseurs, ...hse].filter(Boolean))];
    await ref.set({ cle: a.cle, nom: a.nom, site, jours: a.jours, debut: a.debut, departPrevu: a.departPrevu, destinataires, at: maintenant });
    // Tongon (17/12/2026) : le chauffeur reçoit son propre message (prévenir son superviseur, plus de ration au 13e jour)
    const autres = destinataires.filter((x) => x !== chauffeur);
    envois += await envoyer(autres, { ...texteAlerteRotation({ ...a, site }), tag: `rotation-${a.cleAlerte}` });
    if (chauffeur) envois += await envoyer([chauffeur], { ...texteAlerteRotationChauffeur({ ...a, site }), tag: `rotation-${a.cleAlerte}` });
  }
  // Fin du repos dans 3 jours (Tongon, 17/12/2026) : demande de transport pour le jour du départ vers le site
  for (const a of alertesFinRepos(index, date, { estChauffeur: (x) => estChauffeur(x.fonction), maintenant })) {
    const ref = db().doc(`pointage_rotations/${a.cleAlerte}`);
    if ((await ref.get()).exists) continue;
    const chauffeur = a.uid || comptes.find((x) => cleSansOrdre(x.nom) === cleSansOrdre(a.nom))?.uid || null;
    await ref.set({ cle: a.cle, nom: a.nom, site: a.site, repos: a.depuis, depart: a.depart, destinataires: chauffeur ? [chauffeur] : [], at: maintenant });
    if (chauffeur) envois += await envoyer([chauffeur], { ...texteAlerteFinRepos(a), tag: `repos-${a.cleAlerte}` });
  }
  return { alertes: alertes.length, envois };
}
export const alertesRotationChauffeurs = onSchedule({ schedule: "30 7 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerAlertesRotation());

export const rappelsPointage = onSchedule(
  { schedule: "every 15 minutes", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 },
  async () => { const r = await tournerRappels(); if (r.personnes) console.log("Rappels pointage :", JSON.stringify(r)); }
);

/**
 * Synthèse du jour par site (sans nom) pour l'accueil des Opérations : déclarés, au travail, repos, malades, congés.
 * Recalculée à chaque journée écrite ; lisible par tout compte actif (`pointage_synthese/{date}`).
 */
export async function recalculerSynthesePointage(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
  const jours = (await db().collection("pointage_jours").where("date", "==", date).get()).docs.map((d) => d.data());
  const parSite = synthesePointageJour(jours);
  await db().doc(`pointage_synthese/${date}`).set({ date, parSite, maj: Date.now() });
  return parSite;
}
export const onPointageJourEcrit = onDocumentWritten({ document: "pointage_jours/{id}", region: "europe-west1" }, async (event) => {
  const d = event.data?.after?.data() || event.data?.before?.data();
  if (d?.date) await recalculerSynthesePointage(d.date).catch((e) => console.error("Synthèse pointage :", e.message));
});

