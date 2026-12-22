// =============================================================
// Lecture des courses de l'appli de L'Abidjanaise d'Assurances (projet Firebase abidjanaise-fae0f), en lecture seule,
// pour la charge réelle des coursiers communs aux deux sociétés (Mme SOULAMA, 14/12/2026).
// L'appli de l'Abidjanaise ouvre sa base par une connexion anonyme : le serveur fait de même (API REST publique,
// clé web publique de cette appli), puis lit les courses « à faire ». Jamais bloquant : en cas d'échec, LS continue
// sans ces courses (`ok: false`).
// =============================================================
import { objetRest, versRest, OUVERTS_ABJ, FERMES_ABJ, courseAbjAGarder, debutFinisAbj } from "./shared/coursiers/abidjanaise.js";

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
  "priorite", "contact", "tel", "attente", "arriveeLs", "createdAt", "demandePar",
  // v570 : courses terminées (faites ou annulées) des 14 derniers jours
  "faiteAt", "faiteHeure", "faitePar", "moyen", "remisA", "noteLs", "gps", "photoLs", "annuleeAt", "annuleePar", "motifAnnul"];
let memo = null; // { docs, lu }
let pauseJusqua = 0;

/** Course allégée pour la copie partagée (seulement ce que LS affiche ; pas de photo) */
export function allegerCourseAbj(data = {}) {
  const out = {};
  for (const k of CHAMPS_GARDES) {
    const v = data[k];
    if (v === undefined) continue;
    if (k === "demandePar" || k === "faitePar" || k === "annuleePar") out[k] = { nom: String(v?.nom || "") };
    else if (k === "gps") out[k] = v && Number.isFinite(Number(v.lat)) ? { lat: Number(v.lat), lng: Number(v.lng) } : null;
    else if (k === "photoLs") out[k] = /^https:\/\//.test(String(v || "")) ? String(v).slice(0, 1000) : "";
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

async function lireRequete(id, where, limit = 500) {
  const reponse = await appel(`https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents:runQuery`, {
    structuredQuery: { from: [{ collectionId: "courses" }], where, limit },
  }, { Authorization: `Bearer ${id}` });
  return (Array.isArray(reponse) ? reponse : []).filter((x) => x.document)
    .map((x) => ({ id: x.document.name.split("/").pop(), data: objetRest(x.document.fields) }));
}

// v570 : la base de l'Abidjanaise est petite (quota de lectures) : toutes les 2 minutes, seulement les courses ouvertes et
// celles d'aujourd'hui ; les courses terminées des 13 jours précédents une fois par heure (`anciens` de la copie partagée).
const ANCIENS_MS = 60 * 60000;
let memoAnciens = null; // { docs, lu }
const filtreStatutOuvert = { fieldFilter: { field: { fieldPath: "statut" }, op: "IN", value: { arrayValue: { values: OUVERTS_ABJ.map((x) => ({ stringValue: x })) } } } };
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10); // Abidjan = UTC
const allege = (liste) => liste.map(({ id, data }) => ({ id, data: allegerCourseAbj(data) }));
const sansDoublon = (...listes) => { const vus = new Map(); for (const d of listes.flat()) if (d && !vus.has(d.id)) vus.set(d.id, d); return [...vus.values()]; };
/** Course terminée avant aujourd'hui (rangée avec les « anciens ») */
const estAncienne = (d, aujourdhui) => FERMES_ABJ.includes(d?.statut) && String(d.date || "") < aujourdhui
  && jourIso(Number(d.statut === "faite" ? d.faiteAt : d.annuleeAt) || 0) < aujourdhui;

/** Courses ouvertes + courses d'aujourd'hui (prévues ou terminées aujourd'hui), sans doublon */
async function lireDirect(maintenant = Date.now()) {
  const id = await jetonAbidjanaise();
  const aujourdhui = jourIso(maintenant);
  const [ouvertes, duJour, finies] = await Promise.all([
    lireRequete(id, filtreStatutOuvert),
    lireRequete(id, { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: aujourdhui } } }, 200),
    lireRequete(id, { fieldFilter: { field: { fieldPath: "faiteAt" }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(Date.parse(`${aujourdhui}T00:00:00Z`)) } } }, 200),
  ]);
  return sansDoublon(ouvertes, duJour, finies).filter((d) => courseAbjAGarder(d.data, aujourdhui));
}

/** Courses terminées des 14 derniers jours (avant aujourd'hui) : une lecture par heure au plus, jamais bloquant */
async function lireAnciens(maintenant, copie, ref) {
  if (memoAnciens && maintenant - memoAnciens.lu < ANCIENS_MS) return memoAnciens.docs;
  if (copie?.anciens && maintenant - Number(copie.anciensLu || 0) < ANCIENS_MS) {
    memoAnciens = { docs: copie.anciens, lu: Number(copie.anciensLu) };
    return copie.anciens;
  }
  try {
    const debut = debutFinisAbj(maintenant);
    const aujourdhui = jourIso(maintenant);
    const id = await jetonAbidjanaise();
    const docs = allege((await lireRequete(id, { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: debut } } }, 400))
      .filter((d) => courseAbjAGarder(d.data, debut) && estAncienne(d.data, aujourdhui)));
    memoAnciens = { docs, lu: maintenant };
    if (ref) await ref.set({ anciens: docs, anciensLu: maintenant }, { merge: true }).catch(() => {});
    return docs;
  } catch (e) {
    console.warn("Abidjanaise : courses terminées illisibles", e?.message || e);
    memoAnciens = { docs: memoAnciens?.docs || copie?.anciens || [], lu: maintenant };
    return memoAnciens.docs;
  }
}

/** Courses ouvertes et terminées récentes (v570) de l'Abidjanaise : [{ id, data }] ; { ok: false } si la base ne répond pas et qu'aucune copie récente n'existe */
export async function lireCoursesAbidjanaise(maintenant = Date.now()) {
  const avecAnciens = (docs, anciens) => sansDoublon(docs, anciens || memoAnciens?.docs || []);
  if (memo && maintenant - memo.lu < CACHE_MS) return { ok: true, docs: avecAnciens(memo.docs) };
  let ref = null; let copie = null;
  try { ref = await refCopie(); const s = await ref.get(); copie = s.exists ? s.data() : null; } catch { ref = null; }
  if (copie?.docs && maintenant - Number(copie.lu || 0) < CACHE_MS) {
    memo = { docs: copie.docs, lu: Number(copie.lu) };
    if (copie.anciens && !memoAnciens) memoAnciens = { docs: copie.anciens, lu: Number(copie.anciensLu || 0) };
    return { ok: true, docs: avecAnciens(copie.docs, copie.anciens) };
  }
  if (maintenant < Math.max(pauseJusqua, Number(copie?.pauseJusqua || 0))) {
    const r = depuisCopie(copie, maintenant);
    return r.ok ? { ...r, docs: avecAnciens(r.docs, copie?.anciens) } : r;
  }
  try {
    const docs = allege(await lireDirect(maintenant));
    memo = { docs, lu: maintenant };
    if (ref) await ref.set({ docs, lu: maintenant, pauseJusqua: 0 }, { merge: true }).catch(() => {});
    return { ok: true, docs: avecAnciens(docs, await lireAnciens(maintenant, copie, ref)) };
  } catch (e) {
    console.warn("Abidjanaise : courses illisibles", e?.message || e);
    if (/quota|exhausted|429/i.test(String(e?.message || ""))) {
      pauseJusqua = maintenant + PAUSE_MS;
      if (ref) await ref.set({ pauseJusqua, refus: String(e?.message || "").slice(0, 200), refusLe: maintenant }, { merge: true }).catch(() => {});
    }
    const r = depuisCopie(copie, maintenant);
    return r.ok ? { ...r, docs: avecAnciens(r.docs, copie?.anciens) } : r;
  }
}

/** Écrit dans la copie partagée des courses lues directement par un téléphone (la base refuse le serveur) */
export async function enregistrerCopieAbidjanaise(docs, maintenant = Date.now()) {
  const debut = debutFinisAbj(maintenant);
  const liste = (Array.isArray(docs) ? docs : []).slice(0, 500)
    .filter((d) => d && typeof d.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(d.id) && d.data && courseAbjAGarder(d.data, debut))
    .map((d) => ({ id: d.id, data: allegerCourseAbj(d.data) }));
  const aujourdhui = jourIso(maintenant);
  const recents = liste.filter((d) => !estAncienne(d.data, aujourdhui));
  const anciens = liste.filter((d) => estAncienne(d.data, aujourdhui));
  memo = { docs: recents, lu: maintenant };
  if (anciens.length) memoAnciens = { docs: anciens, lu: maintenant };
  const ref = await refCopie();
  await ref.set({ docs: recents, lu: maintenant, source: "telephone", ...(anciens.length ? { anciens, anciensLu: maintenant } : {}) }, { merge: true });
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
export const oublierJetonAbidjanaise = () => { jeton = null; equipe = null; memo = null; memoAnciens = null; pauseJusqua = 0; };
