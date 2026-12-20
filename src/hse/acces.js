// Accès au module HSE, séparé de l'écran (v334)
import { VALIDEUR_HSE } from "../../functions/shared/caisse/circuit.js";

export const estRhHabilite = (s, configRH) => !!s?.uid && !!s?.roleCaisse && (configRH?.habiliteUids || []).includes(s.uid);
// Premier valideur des demandes HSE (06/11/2026) : ouvre le module et voit toutes les demandes du service
export const estValideurHse = (s) => !!s?.roleCaisse && s.roleCaisse !== "DG" && String(s?.nom || "").trim().toUpperCase() === VALIDEUR_HSE;
export const accesHse = (s, configRH) => !!(s?.support || ["HSE", "RAF", "CAISSE", "DG"].includes(s?.roleCaisse) || estRhHabilite(s, configRH) || estValideurHse(s));
// Rédige le rapport journalier HSE (lien rapide « Faire mon rapport du jour », 20/12/2026) : profil HSE, M. ANKRA, support
export const redigeRapportHse = (s) => !!(s?.support || s?.roleCaisse === "HSE" || estValideurHse(s));
export const CLE_RAPPORT_DIRECT = "ls-rapport-hse-direct";
/** Lien rapide : le rapport s'ouvre directement sur le site où la personne est pointée (ou le site donné), à l'étape voulue */
export const ouvrirMonRapportHse = (section = "", site = "") => {
  try { sessionStorage.setItem(CLE_RAPPORT_DIRECT, JSON.stringify({ section, site })); } catch { /* rien */ }
};
// Agent HSE (profil HSE) : ouvre le module sur « Ma journée » (20/12/2026)
export const estAgentHse = (s) => s?.roleCaisse === "HSE";
