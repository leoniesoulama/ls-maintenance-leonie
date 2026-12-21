// Vision d'un collaborateur (v543) : une commande de lecture déposée par la Direction avec
// `__voirComme: uid` est exécutée au nom de ce collaborateur ; toute autre commande est refusée.
import { HttpsError } from "firebase-functions/v2/https";
import { estLectureVoirComme, peutVoirComme, MESSAGE_VOIR_COMME } from "./shared/voir-comme.js";

/** Renvoie { data, auth } à utiliser pour la commande. `lireUtilisateur(uid)` = getAuth().getUser */
export async function preparerVoirComme(type, data, auth, lireUtilisateur) {
  if (!data || data.__voirComme === undefined) return { data: data || {}, auth };
  if (!auth || !peutVoirComme(auth.token)) throw new HttpsError("permission-denied", "Vision d'un collaborateur réservée à la Direction.");
  if (!estLectureVoirComme(type)) throw new HttpsError("permission-denied", MESSAGE_VOIR_COMME);
  const vu = await Promise.resolve().then(() => lireUtilisateur(String(data.__voirComme))).catch(() => null);
  if (!vu) throw new HttpsError("not-found", "Collaborateur introuvable.");
  const { __voirComme, ...reste } = data;
  return {
    data: reste,
    auth: { uid: vu.uid, nom: vu.displayName || "", token: { ...(vu.customClaims || {}), t: false }, voirCommePar: auth.uid },
  };
}
