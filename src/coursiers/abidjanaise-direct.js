// =============================================================
// v453 (Mme SOULAMA, 15/12/2026 : « Koffi ne voit pas les courses de l'Abidjanaise », « ça doit être visible depuis LS ») :
// quand la base de l'Abidjanaise refuse le serveur de LS (quota), le téléphone la lit lui-même, comme l'appli de
// l'Abidjanaise (connexion anonyme, base séparée de celle de LS), et enregistre directement la course faite ou mise en
// attente. Rien de la base de LS n'est touché ici.
// =============================================================
import { initializeApp, getApps } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { initializeFirestore, memoryLocalCache, collection, query, where, onSnapshot, doc, getDoc, updateDoc } from "firebase/firestore";
import { bloquerSiVoirComme } from "../voirComme";
import { debutFinisAbj } from "../../functions/shared/coursiers/abidjanaise.js";

const CONFIG = {
  apiKey: "AIzaSyAGQHaDAO5BSsgj9jgTJ92O4ZYr2Y9iYPo", // clé web publique de l'appli de l'Abidjanaise (pas un secret)
  authDomain: "abidjanaise-fae0f.firebaseapp.com",
  projectId: "abidjanaise-fae0f",
  appId: "1:262504187184:web:ce432f7ae490e5a0ee34f5",
};
const OUVERTS = ["a_faire", "en_attente"];
let base = null;

async function baseAbidjanaise() {
  if (base) return base;
  base = (async () => {
    const app = getApps().find((a) => a.name === "abidjanaise") || initializeApp(CONFIG, "abidjanaise");
    const auth = getAuth(app);
    if (!auth.currentUser) await signInAnonymously(auth);
    return initializeFirestore(app, { experimentalForceLongPolling: true, localCache: memoryLocalCache() });
  })();
  try { return await base; } catch (e) { base = null; throw e; }
}

/**
 * Courses ouvertes de l'Abidjanaise, et (v570) celles des 14 derniers jours (pour les courses déjà faites), suivies en
 * direct : cb({ ok, docs: [{ id, data }] }) ; renvoie l'arrêt
 */
export function suivreCoursesAbidjanaise(cb) {
  const stops = []; let fini = false;
  const parts = { ouvertes: null, recentes: [] };
  const envoyer = () => {
    if (!parts.ouvertes) return;
    const vus = new Map();
    for (const d of [...parts.ouvertes, ...parts.recentes]) if (!vus.has(d.id)) vus.set(d.id, d);
    cb({ ok: true, docs: [...vus.values()] });
  };
  const docsDe = (s) => s.docs.map((d) => ({ id: d.id, data: d.data() }));
  baseAbidjanaise().then((db) => {
    if (fini) return;
    stops.push(onSnapshot(query(collection(db, "courses"), where("statut", "in", OUVERTS)),
      (s) => { parts.ouvertes = docsDe(s); envoyer(); },
      () => cb({ ok: false, docs: [] })));
    stops.push(onSnapshot(query(collection(db, "courses"), where("date", ">=", debutFinisAbj())),
      (s) => { parts.recentes = docsDe(s); envoyer(); },
      () => {}));
  }).catch(() => cb({ ok: false, docs: [] }));
  return () => { fini = true; stops.forEach((f) => f()); };
}

export async function lireCourseAbidjanaiseDirect(id) {
  const db = await baseAbidjanaise();
  const s = await getDoc(doc(db, "courses", id));
  return s.exists() ? s.data() : null;
}

/** Valeurs sans `undefined` (refusées par Firestore) */
const propre = (v) => (Array.isArray(v) ? v.map(propre) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, propre(x)])) : v);

export async function majCourseAbidjanaiseDirect(id, champs) {
  const db = await baseAbidjanaise();
  bloquerSiVoirComme();
  await updateDoc(doc(db, "courses", id), propre(champs));
}
