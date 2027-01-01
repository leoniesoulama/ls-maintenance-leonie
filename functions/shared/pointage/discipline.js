// =============================================================
// Règles du pointage après le départ de décembre 2026 (Mme SOULAMA, 31/12/2026) :
//   1. aucune photo de la galerie pour un pointage, quel que soit le lieu : la photo est prise en direct ;
//   2. bureaux d'Abidjan (Siège LS, atelier « Abidjan ») : arrivée à 8 h 00, au-delà le pointage est marqué « en retard » ;
//   3. « Mission » et « Mixte » pour le personnel du siège : seulement avec un ordre de mission donné avant par un responsable ;
//   4. « Malade » : certificat médical à joindre dans les 48 heures ; pendant un jour déclaré malade, aucune validation.
// Logique pure, sans Firebase : utilisée par le serveur et par l'écran.
// =============================================================

export const MESSAGE_PHOTO_GALERIE = "Photo de la galerie refusée : la photo du pointage se prend en direct avec l'appareil photo de l'application, au moment du pointage, quel que soit le lieu.";

/** Une photo du pointage vient-elle de la galerie ? (matin, immatriculation, agent, fin de journée) */
export const photoDeGalerie = (v = {}) => v.photoGalerie === true || v.photoImmatGalerie === true || v.photoAgentGalerie === true;

// --- Bureaux d'Abidjan
export const SITES_BUREAU = ["Siège LS", "Abidjan"];
export const estBureau = (site) => SITES_BUREAU.includes(String(site || "").trim());
export const HEURE_ARRIVEE_BUREAU = 8 * 60; // 8 h 00, en minutes
/** Catégories du terrain (conduite, manutention) : elles voyagent, la règle de l'ordre de mission ne les vise pas */
const TERRAIN = /CONDU|CHAUFF|MANUTENTION|BACH|BENN/;
export const estTerrain = (m = {}) => TERRAIN.test(String(m.categorie || "").toUpperCase()) || /CHAUFF|OPERATEUR|CONDUCTEUR/.test(String(m.fonction || m.poste || "").toUpperCase());

const SITUATIONS_TRAVAIL = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "mission", "autre"];

/**
 * Retard d'arrivée aux bureaux d'Abidjan : minutes après 8 h 00 (0 = à l'heure). Seulement quand la personne pointe
 * elle-même, le jour même, sur une situation de travail ; pas pour le terrain.
 */
export function retardBureau({ site, situation, minutes, assiste = false, passe = false, membre = {} } = {}) {
  if (assiste || passe || !estBureau(site) || !SITUATIONS_TRAVAIL.includes(situation) || estTerrain(membre)) return 0;
  const m = Number(minutes);
  return Number.isFinite(m) && m > HEURE_ARRIVEE_BUREAU ? Math.round(m - HEURE_ARRIVEE_BUREAU) : 0;
}
export const texteRetard = (min) => {
  const m = Number(min) || 0;
  if (m <= 0) return "";
  const h = 8 + Math.floor(m / 60);
  const mm = m % 60;
  return `Arrivée à ${h} h ${String(mm).padStart(2, "0")} : ${m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`} de retard`;
};

// --- Ordre de mission
export const SITUATIONS_MISSION = ["mission", "mixte"];
/** Personnel du siège : administratif (catégorie ADMINISTRATION), ou hors terrain et pointé aux bureaux d'Abidjan */
export const missionExigee = ({ site, situation, membre = {} } = {}) => SITUATIONS_MISSION.includes(situation)
  && !estTerrain(membre) && (membre.administratif === true || /ADMINISTRATION/.test(String(membre.categorie || "").toUpperCase()) || estBureau(site));
export const MESSAGE_SANS_ORDRE = "Pas d'ordre de mission pour aujourd'hui : « Mission » et « Mixte » ne sont possibles qu'avec un ordre de mission enregistré avant le pointage par votre responsable. Sinon, pointez votre arrivée au bureau.";

/** Qui donne un ordre de mission : Direction, RAF, responsable technique, responsables des opérations, responsables Maintenance */
export function peutDonnerMission(u = {}, cfgOps = {}) {
  if (u.support || ["DG", "RAF", "TECH", "OPS", "N1"].includes(u.c || u.roleCaisse)) return true;
  if (u.m === "responsable" || u.roleMaintenance === "responsable") return true;
  const dans = (l) => (Array.isArray(l) ? l : []).some((x) => x?.uid === u.uid);
  return dans(cfgOps.responsables) || dans(cfgOps.coordinateurs) || dans(cfgOps.maintenance);
}

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const JOURS_MAX_MISSION = 15;

export function nettoyerMission(v = {}) {
  return { du: texte(v.du, 10), au: texte(v.au || v.du, 10), lieu: texte(v.lieu, 120), objet: texte(v.objet, 300), vehicule: texte(v.vehicule, 40).toUpperCase() };
}
/** Un ordre se donne le jour même ou à l'avance (jamais pour un jour passé : il ne justifie pas après coup) */
export function controlerMission(m, { aujourdhui } = {}) {
  if (!estDate(m.du) || !estDate(m.au)) return "Indiquez les dates de la mission.";
  if (m.au < m.du) return "La date de fin est avant la date de début.";
  if (aujourdhui && m.du < aujourdhui) return "Un ordre de mission se donne avant la mission : pas pour un jour passé.";
  if ((Date.parse(`${m.au}T00:00:00Z`) - Date.parse(`${m.du}T00:00:00Z`)) / 86400000 + 1 > JOURS_MAX_MISSION) return `Une mission dure ${JOURS_MAX_MISSION} jours au plus : faites un nouvel ordre ensuite.`;
  if (m.lieu.length < 3) return "Indiquez le lieu de la mission.";
  if (m.objet.length < 4) return "Indiquez l'objet de la mission.";
  return null;
}
/** Jours couverts par l'ordre */
export function joursMission(m) {
  const out = [];
  for (let d = m.du; d <= m.au && out.length < 31; d = ajouterJours(d, 1)) out.push(d);
  return out;
}
export const ordreValable = (o, date) => !!o && !o.annule && o.du <= date && date <= o.au;

// --- Maladie : certificat médical
export const DELAI_CERTIFICAT_H = 48;
export const JOURS_MAX_CERTIFICAT = 31;
export const MESSAGE_CERTIFICAT = "Joignez votre certificat médical (photo nette) dans les 48 heures : sans certificat, la journée est une absence non justifiée.";

export function nettoyerCertificat(v = {}) {
  return { du: texte(v.du, 10), au: texte(v.au || v.du, 10), medecin: texte(v.medecin, 120), note: texte(v.note, 300) };
}
export function controlerCertificat(c, { aujourdhui } = {}) {
  if (!estDate(c.du) || !estDate(c.au)) return "Indiquez les dates de l'arrêt écrites sur le certificat.";
  if (c.au < c.du) return "La date de fin est avant la date de début.";
  if ((Date.parse(`${c.au}T00:00:00Z`) - Date.parse(`${c.du}T00:00:00Z`)) / 86400000 + 1 > JOURS_MAX_CERTIFICAT) return `Un certificat couvre ${JOURS_MAX_CERTIFICAT} jours au plus.`;
  if (aujourdhui && c.du > ajouterJours(aujourdhui, 1)) return "Le certificat ne peut pas commencer après demain.";
  return null;
}
export const joursCertificat = (c) => joursMission(c);
/** Un jour malade est-il couvert par un certificat (pointage) ou un congé maladie justifié saisi par la RH ? */
export function jourCouvert(date, { certificats = [], congesRH = [] } = {}) {
  return certificats.some((c) => !c.annule && c.du <= date && date <= c.au)
    || congesRH.some((c) => c.nature === "maladie" && c.statut === "justifie" && (c.jours || []).includes(date));
}

/**
 * Journées malades à signaler : le jour J sans certificat au plus tard J + 2 (48 heures). Rappel à la personne dès J + 1.
 * `journees` : { date, cle, nom, uid, situation, etat, certificatAlerte?, certificatRappel? }
 */
export function maladesSansCertificat(journees = [], { aujourdhui, certificatsDe = () => [], congesDe = () => [] } = {}) {
  const rappels = [];
  const alertes = [];
  for (const j of journees) {
    if (j.situation !== "malade" || j.etat === "retournee" || !estDate(j.date)) continue;
    if (jourCouvert(j.date, { certificats: certificatsDe(j), congesRH: congesDe(j) })) continue;
    if (j.date <= ajouterJours(aujourdhui, -2) && !j.certificatAlerte) alertes.push(j);
    else if (j.date <= ajouterJours(aujourdhui, -1) && !j.certificatRappel) rappels.push(j);
  }
  return { rappels, alertes };
}

// --- Validations bloquées (maladie, fin de contrat)
/** Commandes qui valident, visent, confirment ou paient : refusées un jour déclaré malade et à la veille de la fin du contrat */
export const COMMANDES_VALIDATION = [
  "validerDemande", "validerDirectionDemande", "ajusterFraisDemande", "validerDemandesGroupe", "refuserDemande", "demanderInfosDemande", "deciderSansRecuDemande",
  "payerDemande", "payerAcompteDemande", "payerBlocDemandes", "refuserPaiementDemande",
  "deciderDemandePieces", "lierTicketDemande", "decisionPointage", "deciderEntreeSite", "faireEntreeSite",
  "deciderCongeRH", "deciderSanctionRH", "verifierPieceRH", "deciderInspectionHse", "viserRapportHse",
  "deciderBon", "confirmerReparation", "deciderRegularisation", "attesterRemiseEnService", "attesterLecture",
  "confirmerArrivee", "confirmerPresenceCoursier", "validerRotationGlobale", "validerLigneRotation", "deciderRetourHse",
  "confirmerRetourRations", "traiterCorrectionRation", "payerEngagementFin", "decisionActivite", "deciderEquivalence",
  "soumettreLotRations", "cloturerJourneeSite", "annoncerCamionsSite", "donnerOrdreMission",
];
export const estCommandeValidation = (type) => COMMANDES_VALIDATION.includes(type);
export const MESSAGE_VALIDATION_MALADE = "Vous êtes déclaré(e) malade aujourd'hui : pendant un arrêt maladie, vous ne validez, ne visez et ne payez rien. Votre responsable désigne un remplaçant.";
export const messageValidationFinContrat = (dateFin) => `Votre contrat se termine le ${String(dateFin).split("-").reverse().join("/")} : depuis la veille de cette date, vos droits de validation sont retirés. Transmettez les dossiers en cours à votre remplaçant.`;
/** Veille de la fin du contrat (les droits sont retirés à partir de ce jour-là) */
export const veilleFin = (dateFin) => (estDate(dateFin) ? ajouterJours(dateFin, -1) : "");
export const droitsRetires = (dateFin, aujourdhui) => !!veilleFin(dateFin) && aujourdhui >= veilleFin(dateFin);
