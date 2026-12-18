// =============================================================
// Lecture des courses de l'appli de L'Abidjanaise d'Assurances (projet Firebase abidjanaise-fae0f), en lecture seule,
// pour la charge réelle des coursiers communs aux deux sociétés (Mme SOULAMA, 14/12/2026).
// L'appli de l'Abidjanaise ouvre sa base par une connexion anonyme : le serveur fait de même (API REST publique,
// clé web publique de cette appli), puis lit les courses « à faire ». Jamais bloquant : en cas d'échec, LS continue
// sans ces courses (`ok: false`).
// =============================================================
import { objetRest, versRest, OUVERTS_ABJ } from "./shared/coursiers/abidjanaise.js";

const PROJET = "abidjanaise-fae0f";
const CLE_WEB = "AIzaSyAGQHaDAO5BSsgj9jgTJ92O4ZYr2Y9iYPo"; // clé web publique de l'appli de l'Abidjanaise (pas un secret)
const DELAI_MS = 6000;
const MARGE_JETON_MS = 5 * 60000;

let jeton = null; // { id, rafraichir, expire }

async function appel(url, corps, entetes = {}, methode = "POST") {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const r = await fetch(url, { method: methode, headers: { "Content-Type": "application/json", ...entetes }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
    return j;
  } finally { clearTimeout(t); }
}

/** Jeton d'accès anonyme, gardé tant qu'il est valable (une seule connexion anonyme par instance du serveur) */
async function jetonAbidjanaise(maintenant = Date.now()) {
  if (jeton && jeton.expire - MARGE_JETON_MS > maintenant) return jeton.id;
  if (jeton?.rafraichir) {
    try {
      const r = await appel(`https://securetoken.googleapis.com/v1/token?key=${CLE_WEB}`, { grant_type: "refresh_token", refresh_token: jeton.rafraichir });
      jeton = { id: r.id_token, rafraichir: r.refresh_token, expire: maintenant + Number(r.expires_in || 3600) * 1000 };
      return jeton.id;
    } catch { jeton = null; }
  }
  const r = await appel(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${CLE_WEB}`, { returnSecureToken: true });
  jeton = { id: r.idToken, rafraichir: r.refreshToken, expire: maintenant + Number(r.expiresIn || 3600) * 1000 };
  return jeton.id;
}

// v453 (Mme SOULAMA, 15/12/2026 : « Koffi ne voit pas les courses de l'Abidjanaise », « ça doit être visible depuis LS ») :
// la base de l'Abidjanaise refusait la lecture du serveur (« Quota exceeded ») parce que chaque écran ouvert la relisait
// toutes les 45 s. Une seule lecture toutes les 2 minutes pour tout le monde, gardée dans `config/coursesAbidjanaise` ;
// en cas de refus, la dernière lecture (12 h au plus) est rendue et le serveur se tait 10 minutes.
const CACHE_MS = 2 * 60000;
const PAUSE_MS = 10 * 60000;
const GARDE_MS = 12 * 3600000;
const CHAMPS_GARDES = ["coursier", "coursierNom", "statut", "type", "date", "heure", "lieu", "zone", "precisionZone", "objet",
  "priorite", "contact", "tel", "attente", "arriveeLs", "createdAt", "demandePar"];
let memo = null; // { docs, lu }
let pauseJusqua = 0;

/** Course allégée pour la copie partagée (seulement ce que LS affiche ; pas de photo) */
export function allegerCourseAbj(data = {}) {
  const out = {};
  for (const k of CHAMPS_GARDES) {
    const v = data[k];
    if (v === undefined) continue;
    if (k === "demandePar") out[k] = { nom: String(v?.nom || "") };
    else if (typeof v === "string") out[k] = v.slice(0, 1000);
    else out[k] = v;
  }
  return out;
}

const refCopie = async () => {
  const { getFirestore } = await import("firebase-admin/firestore");
  return getFirestore().doc("config/coursesAbidjanaise");
};
const depuisCopie = (copie, maintenant) => (copie?.docs && maintenant - Number(copie.lu || 0) < GARDE_MS
  ? { ok: true, docs: copie.docs, lu: copie.lu, ancien: true } : { ok: false, docs: [] });

async function lireDirect() {
  const id = await jetonAbidjanaise();
  const reponse = await appel(`https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: "courses" }],
      where: { fieldFilter: { field: { fieldPath: "statut" }, op: "IN", value: { arrayValue: { values: OUVERTS_ABJ.map((x) => ({ stringValue: x })) } } } },
      limit: 500,
    },
  }, { Authorization: `Bearer ${id}` });
  return (Array.isArray(reponse) ? reponse : []).filter((x) => x.document)
    .map((x) => ({ id: x.document.name.split("/").pop(), data: objetRest(x.document.fields) }));
}

/** Courses « à faire » de l'Abidjanaise : [{ id, data }] ; { ok: false } si la base ne répond pas et qu'aucune copie récente n'existe */
export async function lireCoursesAbidjanaise(maintenant = Date.now()) {
  if (memo && maintenant - memo.lu < CACHE_MS) return { ok: true, docs: memo.docs };
  let ref = null; let copie = null;
  try { ref = await refCopie(); const s = await ref.get(); copie = s.exists ? s.data() : null; } catch { ref = null; }
  if (copie?.docs && maintenant - Number(copie.lu || 0) < CACHE_MS) {
    memo = { docs: copie.docs, lu: Number(copie.lu) };
    return { ok: true, docs: copie.docs };
  }
  if (maintenant < Math.max(pauseJusqua, Number(copie?.pauseJusqua || 0))) return depuisCopie(copie, maintenant);
  try {
    const docs = (await lireDirect()).map(({ id, data }) => ({ id, data: allegerCourseAbj(data) }));
    memo = { docs, lu: maintenant };
    if (ref) await ref.set({ docs, lu: maintenant, pauseJusqua: 0 }).catch(() => {});
    return { ok: true, docs };
  } catch (e) {
    console.warn("Abidjanaise : courses illisibles", e?.message || e);
    if (/quota|exhausted|429/i.test(String(e?.message || ""))) {
      pauseJusqua = maintenant + PAUSE_MS;
      if (ref) await ref.set({ pauseJusqua, refus: String(e?.message || "").slice(0, 200), refusLe: maintenant }, { merge: true }).catch(() => {});
    }
    return depuisCopie(copie, maintenant);
  }
}

/** Écrit dans la copie partagée des courses lues directement par un téléphone (la base refuse le serveur) */
export async function enregistrerCopieAbidjanaise(docs, maintenant = Date.now()) {
  const liste = (Array.isArray(docs) ? docs : []).slice(0, 300)
    .filter((d) => d && typeof d.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(d.id) && d.data && OUVERTS_ABJ.includes(d.data.statut))
    .map((d) => ({ id: d.id, data: allegerCourseAbj(d.data) }));
  memo = { docs: liste, lu: maintenant };
  const ref = await refCopie();
  await ref.set({ docs: liste, lu: maintenant, source: "telephone" }, { merge: true });
  return liste.length;
}

const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents`;
let equipe = null; // { liste, lu }

/** Équipe de l'Abidjanaise (settings/config.equipe), gardée 10 minutes */
export async function equipeAbidjanaise(maintenant = Date.now()) {
  if (equipe && maintenant - equipe.lu < 10 * 60000) return equipe.liste;
  const id = await jetonAbidjanaise(maintenant);
  const d = await appel(`${DOCS}/settings/config`, undefined, { Authorization: `Bearer ${id}` }, "GET");
  equipe = { liste: Array.isArray(objetRest(d.fields).equipe) ? objetRest(d.fields).equipe : [], lu: maintenant };
  return equipe.liste;
}

/** Écrit (ou retire, `champs` null) la copie d'une course de LS dans la base de l'Abidjanaise : `courses_ls/{id}` */
export async function ecrireCourseLsChezAbidjanaise(idCourse, champs) {
  const id = await jetonAbidjanaise();
  const url = `${DOCS}/courses_ls/${encodeURIComponent(idCourse)}`;
  if (!champs) {
    await appel(url, undefined, { Authorization: `Bearer ${id}` }, "DELETE").catch((e) => { if (!/NOT_FOUND|404/.test(e.message)) throw e; });
    return;
  }
  // Seuls les champs écrits par LS sont remplacés : les `retours` saisis dans l'appli de l'Abidjanaise restent (v451)
  const masque = Object.keys(champs).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  await appel(`${url}?${masque}`, { fields: Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, versRest(v)])) }, { Authorization: `Bearer ${id}` }, "PATCH");
}

/** Copies `courses_ls` gérées dans l'appli de l'Abidjanaise (coursier sans compte LS) : [{ id, data }] (v451) */
export async function lireCoursesLsGereesAbidjanaise() {
  const id = await jetonAbidjanaise();
  const reponse = await appel(`${DOCS}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: "courses_ls" }],
      where: { fieldFilter: { field: { fieldPath: "gestion" }, op: "EQUAL", value: { stringValue: "abidjanaise" } } },
      limit: 500,
    },
  }, { Authorization: `Bearer ${id}` });
  return (Array.isArray(reponse) ? reponse : []).filter((x) => x.document)
    .map((x) => ({ id: x.document.name.split("/").pop(), data: objetRest(x.document.fields) }));
}

/** Une course de l'Abidjanaise (`courses/{id}`), ou null si elle n'existe pas */
export async function lireCourseAbidjanaise(idCourse) {
  const id = await jetonAbidjanaise();
  try {
    const d = await appel(`${DOCS}/courses/${encodeURIComponent(idCourse)}`, undefined, { Authorization: `Bearer ${id}` }, "GET");
    return objetRest(d.fields);
  } catch (e) {
    if (/NOT_FOUND|404/.test(e.message)) return null;
    throw e;
  }
}

/** Met à jour seulement les champs donnés d'une course existante de l'Abidjanaise (v439) */
export async function majCourseAbidjanaise(idCourse, champs) {
  const id = await jetonAbidjanaise();
  const masque = Object.keys(champs).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  await appel(`${DOCS}/courses/${encodeURIComponent(idCourse)}?${masque}&currentDocument.exists=true`,
    { fields: Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, versRest(v)])) }, { Authorization: `Bearer ${id}` }, "PATCH");
}

/** Pour les tests : oublier le jeton et l'équipe gardés */
export const oublierJetonAbidjanaise = () => { jeton = null; equipe = null; memo = null; pauseJusqua = 0; };
