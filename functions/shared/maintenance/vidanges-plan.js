// =============================================================
// Intervalle de vidange de chaque engin (v575, plan de maintenance préventive du 22/12/2026, fichier
// « Plan_maintenance_preventive_LS.xlsx » envoyé par Mme SOULAMA le 23/12/2026).
// Valeur du fichier (onglet PARC, colonne « Intervalle de vidange ») pour les engins qu'il nomme, sinon d'après la famille :
// bennes et tracteurs chinois 10 000 km ; Renault, Volvo, DAF 15 000 km et 1 an ; Mercedes 20 000 km et 1 an ;
// pick-up 5 000 km ou 6 mois ; motos 2 000 km ou 1 mois ; engins 250 h (règle PM1 de Tongon, gardée : le fichier
// propose 500 h, mais on ne rallonge jamais un intervalle sans analyse d'huile).
// Petit fichier à part (plan-preventif-vidanges.json) : lu par l'écran principal sans charger tout le plan.
// Aucune dépendance Firebase.
// =============================================================
import VIDANGES from "./plan-preventif-vidanges.json" with { type: "json" };

export const VIDANGE_DEFAUT = { km: 10000, h: 250 };
/** Par famille du registre, pour un engin que le fichier ne nomme pas */
export const VIDANGE_FAMILLE = {
  VL: { unite: "km", intervalle: 5000, jours: 180 },
  MOTOS: { unite: "km", intervalle: 2000, jours: 30 },
  CHANTIER: { unite: "h", intervalle: 250 },
};
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * Intervalle de vidange d'un engin du registre.
 * @param engin { id, alias, famille, compteur: "km" | "h" }
 * @returns { unite, intervalle, jours (null si pas de limite de durée), source: "plan" | "famille" | "defaut" }
 */
export function intervalleVidange(engin = {}) {
  const unite = engin.compteur === "h" ? "h" : "km";
  for (const k of [engin.id, ...(engin.alias || [])].map(cle)) {
    const v = VIDANGES.parEngin[k];
    if (v && v.unite === unite && v.intervalle > 0) return { unite, intervalle: v.intervalle, jours: v.jours || null, source: "plan" };
  }
  const f = VIDANGE_FAMILLE[engin.famille];
  if (f && f.unite === unite) return { unite, intervalle: f.intervalle, jours: f.jours || null, source: "famille" };
  return { unite, intervalle: VIDANGE_DEFAUT[unite], jours: null, source: "defaut" };
}
