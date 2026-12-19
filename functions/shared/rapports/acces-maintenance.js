// Accès au rapport de la Maintenance (v515), léger : lu par le portail de l'application sans charger tout le rapport.
import { SUPPLEANTS_VALIDATION } from "../maintenance/pieces.js";

/** Accès : M. Boris (rôle TECH), le responsable de la Maintenance, les noms passés par le serveur (Loïc), la Direction, le support */
const cleNom = (s) => String(s || "").split(" (")[0].toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");
export function accesRapportMaintenance(u, nomsAutorises = []) {
  if (!u) return false;
  if (u.support === true || u.roleCaisse === "DG" || u.roleCaisse === "TECH" || u.roleMaintenance === "responsable") return true;
  return nomsAutorises.some((n) => cleNom(n) === cleNom(u.nom));
}
/** Tuile et module dans l'application (Loïc par la liste des suppléants de M. Boris, déjà connue de l'application) */
export const voitRapportMaintenance = (u) => accesRapportMaintenance(u, SUPPLEANTS_VALIDATION);
