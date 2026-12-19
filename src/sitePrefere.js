// Site affiché par défaut dans les tableaux de bord (Opérations, Maintenance, Flotte, Pointage…), ou la vue générale ("").
// Depuis le 19/12/2026 (Mme SOULAMA), le site n'est plus demandé à l'entrée : il se change dans les filtres de chaque module,
// et le dernier site choisi est repris par les autres modules (gardé sur le téléphone, localStorage).
const CLE = "ls-site-prefere";
const lire = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
export const sitePrefere = () => lire(CLE) || "";
/** Retient le site choisi dans un filtre (« Tous les sites » = "") */
export function retenirSite(site) {
  try { localStorage.setItem(CLE, site || ""); } catch { /* stockage indisponible : sans effet */ }
}
/** Ancien nom, gardé pour les écrans qui l'utilisent (recherche de l'accueil, mode d'emploi) */
export const choisirSitePrefere = retenirSite;
