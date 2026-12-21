// Ouvrir la fiche d'une panne depuis n'importe quel écran (v535) : App écoute l'événement et montre la fiche.
// ref = { id?, numero?, immat?, info? } — info = ce qui est connu quand aucune saisie n'existe
// (panne vue au pointage) : { site, cause, depuis, chauffeur, source, jours }.
export const EVT_PANNE = "ls-ouvrir-panne";

export function ouvrirPanne(ref = {}) {
  if (!ref || (!ref.id && !ref.numero && !ref.immat)) return;
  window.dispatchEvent(new CustomEvent(EVT_PANNE, { detail: ref }));
}
