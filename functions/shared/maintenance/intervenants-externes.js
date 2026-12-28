// =============================================================
// Intervenants externes (demande de Loïc, accord de Mme SOULAMA du 28/12/2026) : certaines réparations sont faites
// par des prestataires extérieurs (garage, atelier, soudeurs hors de la mine). On peut les choisir comme intervenant ou
// comme réparateur d'une panne, à côté des maintenanciers de LS. Ils n'ont pas de compte : personne ne touche
// « Avoir reçu » pour eux, le temps de leur bon commence dès l'attribution.
// Pour ajouter un prestataire : l'ajouter ici, puis mettre en ligne (fonctions comprises).
// =============================================================
export const INTERVENANTS_EXTERNES = ["Garage Ely", "Atelier Africauto", "Soudeur Silo", "Soudeur Korhogo"];
export const GROUPE_EXTERNES = "INTERVENANTS EXTERNES";

const cle = (n) => String(n || "").split(" (")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const CLES = new Set(INTERVENANTS_EXTERNES.map(cle));

/** Le nom est-il celui d'un prestataire extérieur ? */
export const estIntervenantExterne = (nom) => CLES.has(cle(nom));
/** Tous les noms sont des prestataires extérieurs (au moins un) */
export const tousExternes = (noms) => Array.isArray(noms) && noms.length > 0 && noms.every(estIntervenantExterne);
