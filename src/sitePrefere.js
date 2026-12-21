// Site affiché par défaut dans les tableaux de bord (Opérations, Maintenance, Flotte, Pointage…), ou la vue générale ("").
// Depuis le 19/12/2026 (Mme SOULAMA), le site n'est plus demandé à l'entrée : il se change dans les filtres de chaque module,
// et le dernier site choisi est repris par les autres modules (gardé sur le téléphone, localStorage).
import { cibleVoirComme } from "./voirComme";

const CLE = "ls-site-prefere";
// Vision d'un collaborateur (v544) : le site choisi sur le téléphone de la Direction n'est pas celui du collaborateur.
// Pendant la vision, le site se retient à part, pour l'onglet seulement (sessionStorage), et part vide :
// chaque écran prend alors le site par défaut du collaborateur (ses sites, son site du jour).
const cleVision = () => { const c = cibleVoirComme(); return c?.uid ? `ls-site-prefere-vision-${c.uid}` : null; };
const lire = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
export const sitePrefere = () => {
  const v = cleVision();
  if (v) { try { return sessionStorage.getItem(v) || ""; } catch { return ""; } }
  return lire(CLE) || "";
};
/** Retient le site choisi dans un filtre (« Tous les sites » = "") */
export function retenirSite(site) {
  const v = cleVision();
  try {
    if (v) sessionStorage.setItem(v, site || "");
    else localStorage.setItem(CLE, site || "");
  } catch { /* stockage indisponible : sans effet */ }
}
/** Ancien nom, gardé pour les écrans qui l'utilisent (recherche de l'accueil, mode d'emploi) */
export const choisirSitePrefere = retenirSite;
