// =============================================================
// Pointage : jours passés, une seule fois par personne et par jour, service de nuit (Mme SOULAMA, 13/12/2026).
// « Le superviseur peut faire des pointages des jours passés. Il ne peut pas pointer une même personne deux fois, pour
//   l'ensemble du personnel : ni deux fois un jour, ni jour et nuit. La nuit aussi c'est possible, mais seulement sur les
//   sites de Tongon et Fonondara. »
// Une journée (pointage_jours/{date}_{clé}) porte `service: "nuit"` pour un service de nuit (rien = jour). Le service de
// nuit appartient au jour où il commence ; sa fin se pointe le lendemain matin (fin de service de la veille, v222).
// =============================================================
import { cleMotsPointage, horloge, situationDe } from "./index.js";
import { siteActuel } from "../sites.js";

/**
 * Sites où le service de nuit existe : Tongon et Fonondara (13/12/2026) ; Tongon Machine pour les opérateurs et
 * PFO Soubré pour le porte-char (Mme SOULAMA, 14/12/2026). `famille` : seule cette famille d'engin y travaille de nuit.
 */
export const REGLES_NUIT = [
  { site: "Tongon" }, { site: "Fonondara/Boundiali" },
  { site: "Tongon Machine" }, { site: "Tongon 2 Machine" },
  { site: "PFO Soubré", famille: "PORTE-CHAR" },
];
export const SITES_NUIT = REGLES_NUIT.map((r) => r.site);
const memeSite = (a, b) => { const x = String(a || "").trim(); const y = String(b || "").trim(); return !!x && (x === y || siteActuel(x) === siteActuel(y)); };
export const regleNuit = (site) => REGLES_NUIT.find((r) => memeSite(site, r.site)) || null;
export const nuitPermise = (site) => !!regleNuit(site);
export const MESSAGE_NUIT_SITE = "Le service de nuit ne se pointe qu'à Tongon, Tongon Machine, Fonondara et PFO Soubré (porte-char).";
export const MESSAGE_NUIT_PORTE_CHAR = "À PFO Soubré, le service de nuit est réservé au porte-char : choisissez « En fonction avec camion » et le porte-char.";
const cleImmat = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Famille d'un véhicule dans le registre du parc (immatriculation ou ancienne plaque) */
export function familleVehicule(vehicule, registre = []) {
  const k = cleImmat(vehicule);
  if (!k) return "";
  const e = registre.find((x) => cleImmat(x.id) === k || (x.alias || []).some((a) => cleImmat(a) === k));
  return e?.famille || "";
}
/** Situations possibles la nuit : un travail sur le site */
export const SITUATIONS_NUIT = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"];
export const MESSAGE_NUIT_SITUATION = "Service de nuit : choisissez une situation de travail (avec camion, sans camion, demi-journée ou mixte).";

/** « Travail de jour » ou « Travail de nuit » à choisir pour toute situation de travail (Mme SOULAMA, 13/12/2026) */
export const serviceExige = (situation) => SITUATIONS_NUIT.includes(situation);
export const MESSAGE_SERVICE = "Choisissez « Travail de jour » ou « Travail de nuit ». Si le choix n'apparaît pas, mettez à jour l'application.";
/** Service envoyé : "jour", "nuit" ou "" (pas choisi) ; `nuit: true` des anciennes versions vaut « nuit » */
export const serviceChoisi = (v) => (v?.service === "nuit" || v?.nuit === true ? "nuit" : v?.service === "jour" ? "jour" : "");

/**
 * Contrôle du service choisi. `service` fourni (même vide) : le choix est obligatoire pour une situation de travail ;
 * sans `service` (anciens appels), jour par défaut.
 */
export function controlerService({ nuit = false, site = "", situation = "", service, famille } = {}) {
  // Siège = administratif (14/12/2026) : ni jour / nuit à choisir, toujours de jour
  if (String(site || "").trim() === "Siège LS") return null;
  if (service !== undefined) {
    if (serviceExige(situation) && !["jour", "nuit"].includes(service)) return MESSAGE_SERVICE;
    nuit = service === "nuit";
  }
  if (!nuit) return null;
  const regle = regleNuit(site);
  if (!regle) return MESSAGE_NUIT_SITE;
  if (situation && !SITUATIONS_NUIT.includes(situation)) return MESSAGE_NUIT_SITUATION;
  // Famille imposée (porte-char à PFO Soubré) : contrôlée quand la famille du véhicule est connue (undefined = pas vérifié)
  if (regle.famille && ((situation && situation !== "en_fonction_camion") || (famille !== undefined && famille !== regle.famille))) return MESSAGE_NUIT_PORTE_CHAR;
  return null;
}
/**
 * Heures de service d'un site (Mme SOULAMA, 15/12/2026) : Tongon Machine, jour 6 h – 18 h, nuit 18 h – 6 h.
 * Un site absent n'a pas d'heures fixées.
 */
export const HORAIRES_SERVICE = {
  "Tongon Machine": { jour: ["06:00", "18:00"], nuit: ["18:00", "06:00"] },
  "Tongon 2 Machine": { jour: ["06:00", "18:00"], nuit: ["18:00", "06:00"] },
};
const enMinutes = (hh) => { const [h, m] = String(hh).split(":").map(Number); return h * 60 + m; };
const heureLisible = (hh) => { const [h, m] = String(hh).split(":").map(Number); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
export const horairesSite = (site) => { const k = Object.keys(HORAIRES_SERVICE).find((x) => memeSite(site, x)); return k ? HORAIRES_SERVICE[k] : null; };
/** « 6 h – 18 h » (ou "" si le site n'a pas d'heures fixées) */
export function libelleHoraire(site, service) {
  const h = horairesSite(site)?.[service === "nuit" ? "nuit" : "jour"];
  return h ? `${heureLisible(h[0])} – ${heureLisible(h[1])}` : "";
}
/**
 * Un service de nuit appartient au jour où il commence : pointé après minuit et avant la fin de la nuit (6 h à
 * Tongon Machine), il compte pour la veille. Renvoie la date à retenir.
 */
export function dateDuService({ date, minutes, service, site }) {
  const h = horairesSite(site)?.nuit;
  if (service !== "nuit" || !h || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return date;
  const debut = enMinutes(h[0]); const fin = enMinutes(h[1]);
  return fin < debut && minutes < fin ? decaler(date, -1) : date;
}
export const libelleService = (j) => (j?.service === "nuit" ? "Service de nuit" : "Service de jour");

/** Combien de jours en arrière un responsable peut pointer (pointage assisté seulement) */
export const JOURS_MAX_PASSE = 7;
const JOUR_MS = 86400000;
const decaler = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * JOUR_MS).toISOString().slice(0, 10);
/** Plus ancien jour pointable après coup */
export const premierJourPasse = (aujourdhui = horloge().date) => decaler(aujourdhui, -JOURS_MAX_PASSE);

/**
 * Date d'un pointage d'un jour passé : seulement pour un responsable (pointage assisté), jamais dans le futur ni pour
 * aujourd'hui (le jour même suit le pointage ordinaire), au plus JOURS_MAX_PASSE jours en arrière.
 * Renvoie { date } ou { erreur }.
 */
export function controlerDatePassee(datePassee, { aujourdhui = horloge().date, assiste = false } = {}) {
  const d = String(datePassee || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { erreur: "Date du jour à pointer invalide." };
  if (!assiste) return { erreur: "Seul un responsable peut pointer un jour passé, pour une autre personne." };
  if (d >= aujourdhui) return { erreur: "Pour aujourd'hui, pointez normalement (sans choisir de jour passé)." };
  if (d < premierJourPasse(aujourdhui)) return { erreur: `Un jour passé se pointe au plus ${JOURS_MAX_PASSE} jours en arrière : au-delà, à régulariser avec les RH.` };
  return { date: d };
}

/** Une journée compte comme pointée : situation déclarée et pas retournée par le responsable (une journée retournée se refait) */
export const journeePointee = (j) => !!(j?.situation && situationDe(j.situation) && j.etat !== "retournee");

/**
 * Journée déjà pointée pour cette personne ce jour-là (jour ou nuit) : même clé, ou même nom (mots dans n'importe quel
 * ordre) sous une autre clé. `id` = la journée qu'on écrit, ignorée si elle est retournée.
 */
export function jourDejaPointe(jours = [], { cle = "", nom = "" } = {}) {
  const mots = cleMotsPointage(nom);
  return jours.find((j) => journeePointee(j) && (j.cle === cle || (mots && cleMotsPointage(j.nom) === mots))) || null;
}

const heure = (ms) => (Number(ms) ? new Date(Number(ms)).toISOString().slice(11, 16) : "");
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
/** Message clair du refus d'un deuxième pointage */
export function messageDejaPointe(j) {
  const par = j?.declaration?.assiste ? ` par ${j.declaration.par?.nom || "un responsable"}` : "";
  const quand = heure(j?.declaration?.recuLe);
  return `${j?.nom || "Cette personne"} est déjà pointé(e) le ${jourFr(j?.date)} (${libelleService(j).toLowerCase()}${j?.site ? `, ${j.site}` : ""}${par}${quand ? ` à ${quand}` : ""}). `
    + "Une personne ne se pointe qu'une seule fois par jour, de jour ou de nuit. "
    + "En cas d'erreur : la personne qui a fait le pointage le corrige elle-même dans les 2 heures (« Corriger mon pointage ») ; ensuite, un responsable de la gestion des pointages ou la RAF le modifie.";
}

/**
 * Double pointage des porte-chars (propositions d'amélioration du 15/12/2026, point 9) : pour la fonction CHAUFFEUR
 * PORTE-CHAR seulement, un service de jour ET un service de nuit peuvent être déclarés pour la même date de service,
 * quand les deux ont été travaillés. Le second service est enregistré à part dans la journée (`second`), avec sa propre
 * confirmation et sa propre fin de service ; la fonction est contrôlée à l'enregistrement.
 */
export const estPorteChar = (fonction) => /^\s*CHAUFFEURS?\s+PORTE[\s-]*CHARS?\s*$/i.test(String(fonction || ""));
export const SITUATIONS_SECOND_SERVICE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"];
export const MESSAGE_SECOND_PORTE_CHAR = "Le second service (jour et nuit le même jour) est réservé à la fonction CHAUFFEUR PORTE-CHAR.";
/** Contrôle du second service : null si possible, sinon le message */
export function controlerSecondService({ fonction, jour, service, situation }) {
  if (!estPorteChar(fonction)) return MESSAGE_SECOND_PORTE_CHAR;
  if (!jour?.situation || jour.etat === "retournee") return "Déclarez d'abord le premier service de la journée.";
  if (!["jour", "nuit"].includes(service)) return "Choisissez le service : travail de jour ou travail de nuit.";
  if (service === (jour.service === "nuit" ? "nuit" : "jour")) return `Le service ${service === "nuit" ? "de nuit" : "de jour"} est déjà pointé : le second service est l'autre.`;
  if (jour.second?.situation && jour.second.etat !== "retournee") return "Le second service de cette journée est déjà pointé.";
  if (!SITUATIONS_SECOND_SERVICE.includes(situation)) return "Le second service est un service de travail (avec ou sans camion, demi-journée ou journée mixte).";
  return null;
}
/** Second service ouvert à cette personne ce jour-là (pour proposer le bouton) */
export const secondServicePossible = (jour) => !!jour?.situation && jour.etat !== "retournee" && estPorteChar(jour.fonction) && !(jour.second?.situation && jour.second.etat !== "retournee");
export const autreService = (jour) => (jour?.service === "nuit" ? "jour" : "nuit");
