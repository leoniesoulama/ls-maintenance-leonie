// =============================================================
// Mode d'emploi et recherche dans un module (16/12/2026) : liaison entre les écrans et l'hôte (main.jsx).
// L'application donne le contexte (modules du compte, engins, personnes, ouverture d'un écran) ; un écran demande
// l'ouverture du mode d'emploi ou de la recherche d'un module par un événement. Rien de lourd ici : le contenu est
// chargé à la demande par l'hôte.
// =============================================================
import { appeler } from "../session";

let ctx = { modules: [], engins: [], personnes: [], sites: [], espace: "", ouvrir: null, session: null };

/** Contexte donné par l'application à chaque rendu */
export const definirContexteAide = (c) => { ctx = { ...ctx, ...c }; };
export const contexteAide = () => ctx;

/** Ouvre le mode d'emploi (chapitre ou question facultatifs) */
export const ouvrirAide = (o = {}) => window.dispatchEvent(new CustomEvent("ls-aide", { detail: { sorte: "guide", ...o } }));
/** Ouvre la recherche dans un module */
export const ouvrirRecherche = (module) => window.dispatchEvent(new CustomEvent("ls-aide", { detail: { sorte: "recherche", module } }));

/** Journal du mode d'emploi (sans nom ; jamais bloquant) */
export function noterAide(d) {
  if (!ctx.session?.uid || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  appeler("noterAide", { ...d, espace: ctx.espace || "" }).catch(() => { /* jamais bloquant */ });
}
