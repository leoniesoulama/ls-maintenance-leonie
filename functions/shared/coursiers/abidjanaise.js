// =============================================================
// Courses de l'appli de L'Abidjanaise d'Assurances vues dans le module Coursiers de LS (Mme SOULAMA, 14/12/2026 :
// « voir les courses de Kofi de l'Abidjanaise afin de mesurer réellement le nombre de courses qu'il a à faire »).
// L'appli de l'Abidjanaise garde ses courses dans sa propre base (projet abidjanaise-fae0f, collection `courses` :
// coursier, coursierNom, lieu, objet, date, heure, priorite, statut a_faire | faite | annulee, demandePar, type recup).
// Elles sont lues en lecture seule par le serveur de LS, ajoutées à la charge du coursier, jamais modifiées ici.
// =============================================================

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

/** Course de l'Abidjanaise mise au format du module Coursiers de LS (lecture seule, statut « à faire » seulement) */
export function courseDepuisAbidjanaise(id, d, coursier) {
  return {
    id: `abj-${id}`, source: "abidjanaise", lectureSeule: true,
    num: "Abidjanaise", statut: "a_faire",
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
export function coursesAbidjanaise(docs = [], coursiersLs = []) {
  const out = [];
  for (const { id, data } of docs) {
    if (!data || data.statut !== "a_faire") continue;
    const c = coursierLsPour(data.coursierNom, coursiersLs);
    if (c) out.push(courseDepuisAbidjanaise(id, data, c));
  }
  return out;
}

export const MESSAGE_COURSE_ABIDJANAISE = "Cette course vient de l'appli de L'Abidjanaise : elle se gère dans cette appli.";
