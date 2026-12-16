// =============================================================
// Paramètres du lien d'arrivée (« /?module=maintenance&vue=pieces&pdr=… » : notifications, fiche Caisse, Opérations),
// lus une seule fois au chargement. L'adresse affichée suit ensuite le module ouvert (App.jsx) : un rafraîchissement
// rouvre le module où l'on était, pas celui d'un ancien lien (demande de David du 09/11/2026).
// =============================================================
export const LIEN_ENTRANT = (() => { try { return new URLSearchParams(window.location.search); } catch { return new URLSearchParams(); } })();

/** Valeur du lien lue une seule fois (ex. « demande » d'une notification de la Caisse) : rouvrir le module plus tard ne la reprend pas */
const consommes = new Set();
export function consommerLien(cle) {
  if (consommes.has(cle)) return null;
  consommes.add(cle);
  return LIEN_ENTRANT.get(cle);
}
