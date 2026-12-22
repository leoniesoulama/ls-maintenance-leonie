// Bouton « fin de service » de l'accueil général (22/12/2026) : quelle action proposer à la personne connectée.
import { soirAttendu, soirOuvert } from "./index.js";

const A_REFAIRE = ["attendu", "non_renseignee", "retournee"];

/**
 * @param {{ jour: object|null, veille: object|null, finVeillePossible: boolean }} p
 * @returns {{ etat: "veille"|"arrivee"|"fin"|"fait"|"rien", texte?: string }}
 */
export function etatFinService({ jour, veille, finVeillePossible }) {
  // Service de nuit d'hier encore ouvert : à fermer d'abord (jusqu'à midi)
  if (finVeillePossible && soirOuvert(veille)) return { etat: "veille" };
  if (!jour || A_REFAIRE.includes(jour.etat || "attendu")) return { etat: "arrivee" };
  if (soirOuvert(jour)) return { etat: "fin" };
  if (soirAttendu(jour)) return { etat: "fait", texte: "Fin de service pointée aujourd'hui. Bonne soirée !" };
  return { etat: "fait", texte: "Pointage du jour fait." };
}
