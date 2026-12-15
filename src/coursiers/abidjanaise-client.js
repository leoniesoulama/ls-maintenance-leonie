// =============================================================
// Lecture directe de l'appli de L'Abidjanaise depuis le téléphone (v453, 15/12/2026, « Koffi ne voit pas les courses
// de l'Abidjanaise ») : le serveur de LS lit la base de l'Abidjanaise par son API REST, qui répond « Quota exceeded »
// depuis le 15/12/2026, alors que l'accès des applis (SDK) fonctionne. Quand le serveur n'a pas pu lire, le téléphone
// lit lui-même les courses à faire (connexion anonyme, comme l'appli de l'Abidjanaise) et peut y enregistrer
// « Course faite », « En attente » et « De retour sur place » avec les mêmes contrôles que le serveur.
// Rien n'est gardé dans la base de LS.
// =============================================================
import { initializeApp, getApps } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { initializeFirestore, collection, query, where, getDocs, doc, getDoc, updateDoc } from "firebase/firestore";
import { OUVERTS_ABJ, courseDepuisAbidjanaise, champsVersAbidjanaise, MESSAGE_COURSE_ABIDJANAISE } from "../../functions/shared/coursiers/abidjanaise.js";
import { agirSurCourse } from "../../functions/shared/coursiers/index.js";

// Configuration web publique de l'appli de l'Abidjanaise (pas un secret)
const CONFIG = {
  apiKey: "AIzaSyAGQHaDAO5BSsgj9jgTJ92O4ZYr2Y9iYPo",
  authDomain: "abidjanaise-fae0f.firebaseapp.com",
  projectId: "abidjanaise-fae0f",
  appId: "1:262504187184:web:ce432f7ae490e5a0ee34f5",
};
const NOM = "abidjanaise";
let pret = null;

function base() {
  if (!pret) {
    pret = (async () => {
      const app = getApps().find((a) => a.name === NOM) || initializeApp(CONFIG, NOM);
      const auth = getAuth(app);
      if (!auth.currentUser) await signInAnonymously(auth);
      return initializeFirestore(app, { experimentalForceLongPolling: true });
    })().catch((e) => { pret = null; throw e; });
  }
  return pret;
}

/** Valeurs Firestore → valeurs simples (dates en millisecondes), comme la lecture du serveur */
function simple(v) {
  if (v && typeof v.toMillis === "function") return v.toMillis();
  if (Array.isArray(v)) return v.map(simple);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, simple(x)]));
  return v;
}

/** Courses à faire et en attente de l'Abidjanaise : [{ id, data }] */
export async function lireCoursesAbidjanaiseClient() {
  const db = await base();
  const s = await getDocs(query(collection(db, "courses"), where("statut", "in", OUVERTS_ABJ)));
  return s.docs.map((d) => ({ id: d.id, data: simple(d.data()) }));
}

/** Action sur une course de l'Abidjanaise enregistrée depuis le téléphone (mêmes contrôles que le serveur) */
export async function agirCourseAbidjanaiseClient(c, action, u, donnees = {}) {
  const idAbj = String(c.id).replace(/^abj-/, "");
  const db = await base();
  const ref = doc(db, "courses", idAbj);
  const s = await getDoc(ref);
  if (!s.exists()) throw new Error("Cette course n'existe plus dans l'appli de L'Abidjanaise.");
  const d = simple(s.data());
  if (!OUVERTS_ABJ.includes(d.statut)) throw new Error("Cette course a déjà été traitée dans l'appli de L'Abidjanaise.");
  if (d.type === "recup") throw new Error(MESSAGE_COURSE_ABIDJANAISE);
  const now = Date.now();
  const aujourdhui = new Date(now).toISOString().slice(0, 10); // Abidjan = UTC
  const course = courseDepuisAbidjanaise(idAbj, d, c.coursier);
  const res = agirSurCourse(course, action, u, donnees, now, aujourdhui);
  await updateDoc(ref, champsVersAbidjanaise(action, res, u, d, now));
  return { ok: true, abidjanaise: true };
}
