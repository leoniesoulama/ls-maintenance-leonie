// Accès au module Pointage, séparé de l'écran pour que le portail le calcule sans charger tout le module (v334)
import { metierDe, peutValiderActivites } from "../../functions/shared/activites/index.js";
import { estResponsableNomme } from "../../functions/shared/pointage/index.js";

export const ROLES_RATIONS = ["OPS", "N1", "RAF", "CAISSE"];

/**
 * Accès au module : Direction / support ; une fois en service, les responsables, les personnes attendues (par leur compte
 * ou inscrites au planning sous le nom de leur compte), la RH habilitée et le service financier (lecture, 04/11/2026)
 */
export function accesPointage(session, config, docsEquipes, { inscrit = false, habiliteUids = [] } = {}) {
  if (!session) return false;
  if (session.roleCaisse === "DG" || session.support || estResponsableNomme(session.nom) || metierDe(session) || peutValiderActivites(session)) return true;
  if (!config?.actif) return false;
  // Réorganisation du 12/12/2026 : tout le personnel pointe (administratif compris) ; le module est ouvert à tout compte actif
  return session.actif !== false;
}

