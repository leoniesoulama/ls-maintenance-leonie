/**
 * Pas de demande de paiement sans pointage du jour (décision de Mme SOULAMA du 26/12/2026 :
 * « aucune ration ou demande d'une personne qui n'a pas pointé » — toutes les demandes qu'elle crée).
 * Logique pure, partagée par le serveur (création d'une demande) et l'écran (avertissement).
 */
import { cleSansOrdre } from "../planning/index.js";
import { typeTransport } from "../caisse/groupe.js";

export const MESSAGE_POINTAGE_DEMANDE =
  "Vous n'avez pas pointé aujourd'hui : vous ne pouvez pas faire de demande de paiement. " +
  "Pointez d'abord votre arrivée dans l'application (Pointage). Si vous l'avez fait sans réseau, attendez qu'il soit envoyé, puis réessayez.";

/** Journée pointée qui compte : déclarée ou confirmée (une journée retournée est à refaire) */
export const journeeValable = (j) => !!j && j.etat !== "retournee" && !!j.situation;

/** La personne a-t-elle pointé ce jour-là ? Par son compte, sinon par son nom (mots dans n'importe quel ordre). */
export function aPointeLe(journees = [], { uid, nom } = {}) {
  const k = nom ? cleSansOrdre(nom) : "";
  return (journees || []).some((j) => journeeValable(j) && ((uid && (j.uid === uid || j.cle === `u:${uid}`)) || (k && j.nom && cleSansOrdre(j.nom) === k)));
}

/**
 * Demandes qui ne demandent pas de pointage :
 * - la Direction (DG) et le compte support ;
 * - le transport de départ sur site (la personne est chez elle, en repos : elle ne peut pas pointer le travail) ;
 * - les demandes préparées par l'application elle-même (rotations préparées) ;
 * - l'avance sur salaire et le prêt (Mme SOULAMA, 30/12/2026 : « même hors site, et même si on n'a pas pointé
 *   cette même journée ») : la personne peut être en repos, en congé ou chez elle.
 */
export const TYPES_SANS_POINTAGE = new Set(["avance", "pret"]);

export function exempteDePointage(u = {}, v = {}, { automatique = false } = {}) {
  if (automatique || u.support) return true;
  if ((u.roles || []).includes("DG")) return true;
  if (TYPES_SANS_POINTAGE.has(v.type)) return true;
  if (v.type === "transport" && typeTransport(v.groupe) === "remontee") return true;
  return false;
}
