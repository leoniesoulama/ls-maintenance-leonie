// =============================================================
// Courses de l'appli de L'Abidjanaise d'Assurances vues dans le module Coursiers de LS (Mme SOULAMA, 14/12/2026 :
// « voir les courses de Kofi de l'Abidjanaise afin de mesurer réellement le nombre de courses qu'il a à faire »).
// L'appli de l'Abidjanaise garde ses courses dans sa propre base (projet abidjanaise-fae0f, collection `courses` :
// coursier, coursierNom, lieu, objet, date, heure, priorite, statut a_faire | faite | annulee, demandePar, type recup).
// Elles sont lues en lecture seule par le serveur de LS, ajoutées à la charge du coursier, jamais modifiées ici.
// =============================================================

import { ZONES, ZONE_AUTRE, zoneDepuisTexte, libelleCourse, texteAttente, CAUSES_ATTENTE, MOYENS_COURSE, agirSurCourse } from "./index.js";

/**
 * Coursier de l'Abidjanaise sans compte LS (M. OUATTARA Aziz, Mme SOULAMA, 15/12/2026) : il apparaît dans le module
 * Coursiers de LS avec un identifiant qui commence par ce préfixe ; les courses de LS qu'on lui confie sont gérées
 * dans l'appli de l'Abidjanaise (copie `courses_ls`, `gestion: "abidjanaise"`), qui renvoie ses actions (`retours`).
 */
export const PREFIXE_EXTERNE = "abj-ext-";
export const estCoursierExterne = (x) => String(x?.uid || "").startsWith(PREFIXE_EXTERNE);

const sansAccents = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const mots = (n) => sansAccents(n).split(" ").filter((m) => m.length > 1);

/** Valeur Firestore (API REST) → valeur JavaScript */
export function valeurRest(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return !!v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valeurRest);
  if ("mapValue" in v) return objetRest(v.mapValue.fields);
  return null;
}
export const objetRest = (fields = {}) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, valeurRest(v)]));

/**
 * Coursier de LS correspondant à un coursier de l'Abidjanaise : tous les mots du nom le plus court se retrouvent
 * dans l'autre (« KOFFI Djaki » = « DJAKI KOFFI BRAHIMAN »), et un seul coursier de LS correspond. Sinon null.
 */
export function coursierLsPour(nomAbj, coursiersLs = []) {
  const a = mots(nomAbj);
  if (a.length < 2) return null;
  const trouves = coursiersLs.filter((c) => {
    const b = mots(c.nom);
    const [court, long] = a.length <= b.length ? [a, b] : [b, a];
    return court.length >= 2 && court.every((m) => long.includes(m));
  });
  return trouves.length === 1 ? trouves[0] : null;
}

/** Statuts encore ouverts dans l'appli de l'Abidjanaise (à faire, en attente sur place) */
export const OUVERTS_ABJ = ["a_faire", "en_attente"];
/**
 * v570 (Mme SOULAMA, 22/12/2026 : « les courses de Koffi ne sont pas vues en intégralité ») : les courses terminées
 * (faites ou annulées) des derniers jours sont lues aussi, pour qu'une course de l'Abidjanaise confirmée dans LS ne
 * disparaisse pas de LS (onglet « Effectuées aujourd'hui », historique du coursier, « faites aujourd'hui »).
 */
export const FERMES_ABJ = ["faite", "annulee"];
export const JOURS_FINIS_ABJ = 14;
const jourDe = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString().slice(0, 10) : ""); // Abidjan = UTC
/** Premier jour gardé pour les courses terminées (AAAA-MM-JJ) */
export const debutFinisAbj = (maintenant = Date.now()) => jourDe(maintenant - JOURS_FINIS_ABJ * 86400000);
/** Course de l'Abidjanaise à montrer dans LS : ouverte, ou terminée depuis `debut` (jour de la course ou de la fin) */
export function courseAbjAGarder(d, debut = "") {
  if (!d) return false;
  if (OUVERTS_ABJ.includes(d.statut)) return true;
  if (!FERMES_ABJ.includes(d.statut)) return false;
  const jour = jourDe(d.statut === "faite" ? d.faiteAt : d.annuleeAt) || String(d.date || "");
  return !debut || jour >= debut || String(d.date || "") >= debut;
}

/** Course de l'Abidjanaise mise au format du module Coursiers de LS (lecture seule) */
export function courseDepuisAbidjanaise(id, d, coursier) {
  const zone = ZONES.includes(d.zone) ? d.zone : zoneDepuisTexte(d.lieu);
  const attente = d.statut === "en_attente" && d.attente ? {
    cause: CAUSES_ATTENTE[d.attente.cause] ? d.attente.cause : "autre", precision: String(d.attente.precision || ""),
    repasser: String(d.attente.repasser || ""), at: Number(d.attente.at) || 0,
  } : null;
  const statut = FERMES_ABJ.includes(d.statut) || d.statut === "en_attente" ? d.statut : "a_faire";
  const ferme = FERMES_ABJ.includes(statut);
  const fini = statut === "faite" ? {
    at: Number(d.faiteAt) || 0, date: jourDe(d.faiteAt) || String(d.date || ""),
    par: { nom: String(d.faitePar?.nom || d.coursierNom || "") },
    ...(MOYENS_COURSE[d.moyen] ? { moyen: d.moyen } : {}),
    ...(d.remisA ? { remisA: String(d.remisA) } : {}), ...(d.noteLs ? { note: String(d.noteLs) } : {}),
    ...(d.gps && Number.isFinite(Number(d.gps.lat)) ? { gps: { lat: Number(d.gps.lat), lng: Number(d.gps.lng) } } : {}),
    ...(/^https:\/\//.test(String(d.photoLs || "")) ? { photo: { url: String(d.photoLs) } } : {}),
  } : null;
  const annulation = statut === "annulee" ? {
    at: Number(d.annuleeAt) || 0, par: { nom: String(d.annuleePar?.nom || "") }, motif: String(d.motifAnnul || ""),
  } : null;
  return {
    id: `abj-${id}`, source: "abidjanaise", lectureSeule: ferme || d.type === "recup" || estCoursierExterne(coursier), recup: d.type === "recup",
    num: "Abidjanaise", statut,
    ...(fini ? { fini } : {}), ...(annulation ? { annulation } : {}),
    zone, precisionZone: zone === ZONE_AUTRE ? String(d.precisionZone || "") : "",
    ...(attente ? { attente } : {}),
    ...(d.arriveeLs?.at ? { arrivee: { at: Number(d.arriveeLs.at) || 0, par: { nom: String(d.arriveeLs.par?.nom || "") }, ...(d.arriveeLs.gps ? { gps: d.arriveeLs.gps } : { sansGps: true }) } } : {}),
    motif: d.type === "recup" ? "Récupération d'un paiement" : "Course Abidjanaise",
    destination: "Autre lieu", precisionLieu: String(d.lieu || "Lieu non précisé"),
    objet: String(d.objet || ""), date: String(d.date || ""), heureLimite: String(d.heure || ""),
    urgence: d.priorite === "urgent" ? "urgente" : "normale",
    contact: String(d.contact || ""), telephone: String(d.tel || ""),
    coursier: { uid: coursier.uid, nom: coursier.nom },
    coursierAbidjanaise: String(d.coursierNom || ""),
    demandeur: { uid: null, nom: `${d.demandePar?.nom || "Quelqu'un"} (Abidjanaise)` },
    creeLe: Number(d.createdAt) || 0, majLe: Number(d.createdAt) || 0,
    histo: [],
  };
}

/** Documents bruts de l'Abidjanaise → courses ouvertes des coursiers reconnus dans LS */
export function coursesAbidjanaise(docs = [], coursiersLs = [], debut = "") {
  const out = [];
  const vus = new Set();
  for (const { id, data } of docs) {
    if (!data || vus.has(id) || !courseAbjAGarder(data, debut)) continue;
    vus.add(id);
    const c = coursierLsPour(data.coursierNom, coursiersLs);
    if (c) out.push(courseDepuisAbidjanaise(id, data, c));
  }
  return out;
}

export const MESSAGE_COURSE_ABIDJANAISE = "Cette course de récupération d'argent vient de l'appli de L'Abidjanaise : elle se confirme dans cette appli.";

// =============================================================
// v439 (Mme SOULAMA, 14/12/2026 : « Monsieur Kofi confirmera les courses de l'Abidjanaise dans l'application de LS ») :
// le coursier commun confirme dans LS ses courses de l'Abidjanaise (faite, mise en attente, de retour sur place) ;
// le serveur de LS écrit le résultat dans la course de l'Abidjanaise (`courses/{id}`), au format de cette appli.
// Les récupérations d'argent (type recup) restent à confirmer dans l'appli de l'Abidjanaise.
// =============================================================

const heureDe = (at) => new Date(at).toISOString().slice(11, 16); // Abidjan = UTC

/**
 * Champs à écrire dans la course de l'Abidjanaise après une action faite dans LS.
 * `res` = résultat de `agirSurCourse` (déjà contrôlé), `doc` = course telle que lue dans la base de l'Abidjanaise.
 */
export function champsVersAbidjanaise(action, res, u, doc = {}, now = Date.now()) {
  const par = { nom: `${u.nom} (appli LS)` };
  if (action === "terminer") {
    const f = res.maj.fini || {};
    return {
      statut: "faite", faiteAt: now, faiteHeure: heureDe(now), attente: null, faiteDepuis: "ls", faitePar: par,
      moyen: f.moyen || "", remisA: f.remisA || "", noteLs: f.note || "",
      gps: f.gps ? { lat: f.gps.lat, lng: f.gps.lng, acc: f.gps.precision ?? null } : null,
      photoLs: f.photo?.url || "",
    };
  }
  if (action === "attendre") {
    const a = res.maj.attente;
    const att = { cause: a.cause, precision: a.precision || "", repasser: a.repasser || "", at: now, heure: heureDe(now), par };
    return { statut: "en_attente", attente: att, attentes: [...(Array.isArray(doc.attentes) ? doc.attentes : []), att] };
  }
  if (action === "reprendre") return { statut: "a_faire", attente: null, reprisAt: now };
  if (action === "arriver") {
    const a = res.maj.arrivee || {};
    return { arriveeLs: { at: now, heure: heureDe(now), par, gps: a.gps ? { lat: a.gps.lat, lng: a.gps.lng, acc: a.gps.precision ?? null } : null } };
  }
  throw new Error("Action impossible sur cette course.");
}

// =============================================================
// Sens inverse (Mme SOULAMA, 14/12/2026 : « les deux entreprises doivent voir les courses de Koffi ») : chaque course
// de LS d'un coursier commun est recopiée dans la base de l'Abidjanaise, collection `courses_ls` (un document par
// course de LS, même identifiant), en lecture seule pour l'appli de l'Abidjanaise.
// =============================================================

/** Membre de l'équipe de l'Abidjanaise (poste Coursier) correspondant à un coursier de LS, sinon null */
export function membreAbidjanaisePour(nomLs, equipe = []) {
  const coursiers = equipe.filter((m) => m && m.k && m.nom && m.role === "COURSIER");
  const trouves = coursiers.filter((m) => coursierLsPour(m.nom, [{ uid: m.k, nom: nomLs }]));
  return trouves.length === 1 ? trouves[0] : null;
}

const STATUT_VERS_ABJ = { a_faire: "a_faire", en_cours: "en_route", en_attente: "en_attente", faite: "faite", echec: "non_faite", annulee: "annulee" };

/** Document `courses_ls/{id}` écrit dans la base de l'Abidjanaise pour une course de LS */
export function courseVersAbidjanaise(c, membre, maintenant = Date.now()) {
  const lieu = c.destination === "Autre lieu" ? c.precisionLieu || "" : c.destination || "";
  const zone = c.zone === ZONE_AUTRE ? c.precisionZone || ZONE_AUTRE : c.zone || "";
  const heure = (at) => (at ? new Date(at).toISOString().slice(11, 16) : "");
  return {
    source: "ls", num: String(c.num || ""),
    coursier: membre.k, coursierNom: membre.nom,
    zone, lieu: [zone, lieu].filter(Boolean).join(" · ") || "Lieu à préciser",
    objet: [libelleCourse(c).split(" → ")[0], c.objet].filter(Boolean).join(" : "),
    date: String(c.date || ""), heure: String(c.heureLimite || ""),
    priorite: c.urgence === "urgente" ? "urgent" : "normal",
    contact: String(c.contact || ""), tel: String(c.telephone || ""),
    statut: STATUT_VERS_ABJ[c.statut] || "a_faire",
    attente: c.statut === "en_attente" && c.attente ? { cause: c.attente.cause, texte: texteAttente(c.attente), at: c.attente.at || 0 } : null,
    faiteHeure: c.statut === "faite" ? heure(c.fini?.at) : "",
    demandePar: { nom: `${c.demandeur?.nom || "LS"} (LS)` },
    // Coursier sans compte LS : il gère la course dans l'appli de l'Abidjanaise (v451)
    gestion: estCoursierExterne(c.coursier) ? "abidjanaise" : "ls",
    refusRetour: c.retourRefus?.message ? String(c.retourRefus.message) : "",
    retoursPris: Array.isArray(c.retoursAbj) ? c.retoursAbj.length : 0,
    majLe: maintenant,
  };
}

// =============================================================
// v451 : actions faites dans l'appli de l'Abidjanaise par un coursier sans compte LS, sur une course de LS
// (`courses_ls/{id}.retours` : [{ id, action, at, par: { k, nom }, cause, precision, repasser, moyen, remisA, note,
// gps: { lat, lng, acc }, pointage }]). Le serveur de LS les applique dans l'ordre, une seule fois chacune.
// =============================================================
export const ACTIONS_RETOUR = ["demarrer", "attendre", "reprendre", "terminer", "echec"];

/** Retours pas encore appliqués à la course de LS, dans l'ordre */
export function retoursAAppliquer(doc, course) {
  const pris = new Set(course?.retoursAbj || []);
  return (Array.isArray(doc?.retours) ? doc.retours : [])
    .filter((r) => r && r.id && !pris.has(String(r.id)))
    .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}

const txt = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Données d'un retour mises au format de `agirSurCourse` */
export function donneesRetour(r = {}) {
  const lat = Number(r.gps?.lat); const lng = Number(r.gps?.lng);
  const gps = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng, precision: Number.isFinite(Number(r.gps?.acc)) ? Math.round(Number(r.gps.acc)) : null } : null;
  return {
    cause: CAUSES_ATTENTE[r.cause] ? r.cause : "", precision: txt(r.precision, 200),
    repasser: /^\d{2}:\d{2}$/.test(String(r.repasser || "")) ? r.repasser : "",
    moyen: MOYENS_COURSE[r.moyen] ? r.moyen : "", remisA: txt(r.remisA, 120), note: txt(r.note, 300), motif: txt(r.motif, 200),
    gps,
    // La photo reste dans l'appli de l'Abidjanaise (pointage du coursier) : LS garde la référence
    photo: r.pointage ? { source: "abidjanaise", pointage: String(r.pointage), at: Number(r.at) || 0 } : null,
  };
}

/**
 * Applique un retour à la course de LS : le coursier est l'auteur ; une course « à faire » est d'abord mise en route.
 * @returns { maj, histos } ou lève une erreur (message lisible)
 */
export function appliquerRetour(course, r, aujourdhui = "") {
  if (!ACTIONS_RETOUR.includes(r?.action)) throw new Error("Action inconnue.");
  const at = Number(r.at) || Date.now();
  const u = { uid: course.coursier?.uid, nom: course.coursier?.nom };
  const qui = txt(r.par?.nom, 80);
  const d = donneesRetour(r);
  let c = { ...course };
  const histos = [];
  const marque = (h) => ({ ...h, note: [h.note, `saisi dans l'appli de L'Abidjanaise${qui ? ` par ${qui}` : ""}`].filter(Boolean).join(" · ") });
  if (c.statut === "a_faire" && r.action !== "demarrer") {
    const dep = agirSurCourse(c, "demarrer", u, {}, at, aujourdhui);
    c = { ...c, ...dep.maj }; histos.push(marque(dep.histo));
  }
  const res = agirSurCourse(c, r.action, u, d, at, aujourdhui);
  c = { ...c, ...res.maj }; histos.push(marque(res.histo));
  const { histo: _h, ...maj } = c;
  for (const k of Object.keys(maj)) if (maj[k] === course[k]) delete maj[k];
  return { maj, histos };
}

/** Champ JavaScript → valeur Firestore (API REST) */
export function versRest(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(versRest) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, versRest(x)])) } };
  return { stringValue: String(v) };
}
