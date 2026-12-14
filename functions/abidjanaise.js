// =============================================================
// Lecture des courses de l'appli de L'Abidjanaise d'Assurances (projet Firebase abidjanaise-fae0f), en lecture seule,
// pour la charge réelle des coursiers communs aux deux sociétés (Mme SOULAMA, 14/12/2026).
// L'appli de l'Abidjanaise ouvre sa base par une connexion anonyme : le serveur fait de même (API REST publique,
// clé web publique de cette appli), puis lit les courses « à faire ». Jamais bloquant : en cas d'échec, LS continue
// sans ces courses (`ok: false`).
// =============================================================
import { objetRest } from "./shared/coursiers/abidjanaise.js";

const PROJET = "abidjanaise-fae0f";
const CLE_WEB = "AIzaSyAGQHaDAO5BSsgj9jgTJ92O4ZYr2Y9iYPo"; // clé web publique de l'appli de l'Abidjanaise (pas un secret)
const DELAI_MS = 6000;
const MARGE_JETON_MS = 5 * 60000;

let jeton = null; // { id, rafraichir, expire }

async function appel(url, corps, entetes = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...entetes }, body: JSON.stringify(corps), signal: ctrl.signal });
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

/** Courses « à faire » de l'Abidjanaise : [{ id, data }] ; { ok: false } si la base ne répond pas */
export async function lireCoursesAbidjanaise() {
  try {
    const id = await jetonAbidjanaise();
    const reponse = await appel(`https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents:runQuery`, {
      structuredQuery: {
        from: [{ collectionId: "courses" }],
        where: { fieldFilter: { field: { fieldPath: "statut" }, op: "EQUAL", value: { stringValue: "a_faire" } } },
        limit: 500,
      },
    }, { Authorization: `Bearer ${id}` });
    const docs = (Array.isArray(reponse) ? reponse : []).filter((x) => x.document)
      .map((x) => ({ id: x.document.name.split("/").pop(), data: objetRest(x.document.fields) }));
    return { ok: true, docs };
  } catch (e) {
    console.warn("Abidjanaise : courses illisibles", e?.message || e);
    return { ok: false, docs: [] };
  }
}

/** Pour les tests : oublier le jeton gardé */
export const oublierJetonAbidjanaise = () => { jeton = null; };
