// Vision d'un collaborateur (v543) : la Direction voit l'application comme un collaborateur la voit,
// en consultation seulement. L'état est gardé pour l'onglet (sessionStorage) : il survit au rafraîchissement.
import { MESSAGE_VOIR_COMME } from "../functions/shared/voir-comme.js";
import { oublierVues } from "./vuePersistante";

const CLE = "ls-voir-comme";
const EVT = "ls-voir-comme";
let etat = (() => {
  try { return JSON.parse(sessionStorage.getItem(CLE) || "null"); } catch { return null; }
})();

/** Collaborateur regardé ({ uid, nom, par }) ou null */
export const cibleVoirComme = () => etat;
export const voirCommeActif = () => !!etat?.uid;

/** Commence la vision : `par` = uid du compte de la Direction (la vision s'arrête si un autre compte se connecte) */
export function demarrerVoirComme(cible, par) {
  etat = { uid: cible.uid, nom: cible.nom || "", poste: cible.poste || "", par };
  // Le collaborateur arrive sur sa première page, comme lui (écrans gardés de la Direction oubliés)
  oublierVues();
  try {
    sessionStorage.setItem(CLE, JSON.stringify(etat));
    sessionStorage.removeItem("ls-vue-arrivee-service");
    sessionStorage.removeItem("ls-module");
  } catch {}
  window.dispatchEvent(new Event(EVT));
}

export function arreterVoirComme() {
  if (!etat) return;
  etat = null;
  try {
    sessionStorage.removeItem(CLE);
    sessionStorage.removeItem("ls-module");
  } catch {}
  window.dispatchEvent(new Event(EVT));
}

export const surChangementVoirComme = (f) => {
  window.addEventListener(EVT, f);
  return () => window.removeEventListener(EVT, f);
};

/** Erreur levée par toute écriture tentée pendant la vision */
export const erreurVoirComme = () => Object.assign(new Error(MESSAGE_VOIR_COMME), { code: "permission-denied" });

/** À placer avant toute écriture directe (Firestore, fichiers) */
export function bloquerSiVoirComme() {
  if (voirCommeActif()) throw erreurVoirComme();
}
