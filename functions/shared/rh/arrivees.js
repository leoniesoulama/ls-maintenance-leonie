// Arrivée d'une nouvelle personne (réorganisation validée par Mme SOULAMA le 12/12/2026) : quand une personne entre dans
// la liste du personnel, le HSE reçoit un rappel « a-t-elle reçu ses ÉPI ? » ; pour le personnel administratif, les RH
// reçoivent « ordinateur ou téléphone remis ? ». La remise d'ÉPI sort du stock HSE et s'inscrit dans le dossier RH.
const cle = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ")
  .split(/\s+/).filter(Boolean).sort().join(" ");

/** Personnes présentes après et absentes avant (noms comparés quel que soit l'ordre des mots) */
export function nouvellesArrivees(avant = [], apres = []) {
  const vus = new Set((Array.isArray(avant) ? avant : []).map((p) => cle(p?.nom)));
  return (Array.isArray(apres) ? apres : []).filter((p) => p?.nom && !vus.has(cle(p.nom)));
}

export const estAdministratifArrivee = (p) => String(p?.categorie || "").toUpperCase() === "ADMINISTRATION";

/** Messages à envoyer : { hse, rh } (rh seulement pour l'administratif) */
export function rappelsArrivee(p) {
  const qui = [p.nom, p.poste, p.site].filter(Boolean).join(" · ");
  return {
    hse: { titre: `👷 Nouvelle arrivée : ${p.nom}`, corps: `${qui}. A-t-elle reçu ses ÉPI ? Enregistrez la remise dans HSE > Stocks : elle s'inscrit dans son dossier RH.`, tag: `arrivee-hse-${cle(p.nom)}` },
    rh: estAdministratifArrivee(p)
      ? { titre: `💻 Nouvelle arrivée : ${p.nom}`, corps: `${qui}. Personnel administratif : ordinateur ou téléphone remis ?`, tag: `arrivee-rh-${cle(p.nom)}` }
      : null,
  };
}
