// =============================================================
// Véhicules de service des superviseurs (Mme SOULAMA, 21/12/2026 : « 19847WWCI01 MAZDA P-50, véhicule superviseur :
// permettre au superviseur et responsable de mettre leurs noms pour ce véhicule pour toute opération. Il y a aussi le
// JAC et la Mitsubishi »).
// Repérés par `service: "superviseur"` dans le registre de départ (parc-base.js) ; une nouvelle immatriculation garde
// l'ancienne en alias, le véhicule reste reconnu. Pour ces véhicules :
//   - un superviseur peut se pointer « avec le véhicule de service » (les autres camions lui restent fermés) ;
//   - superviseurs, responsables et coordinateurs sont proposés comme conducteur (panne, demande d'achat, frais de route…) ;
//   - pas de bon de travail ni de chiffre d'affaires : ce n'est pas un véhicule de production.
// =============================================================
import { ENGINS_BASE, plateKey } from "./parc-base.js";

export const SERVICE_SUPERVISEUR = "superviseur";
/** Clés (sans tirets ni espaces) des véhicules de service du registre de départ, alias compris */
export const CLES_VEHICULES_SUPERVISEUR = new Set(ENGINS_BASE.filter((e) => e.service === SERVICE_SUPERVISEUR)
  .flatMap((e) => [e.id, ...(e.alias || [])]).map(plateKey).filter(Boolean));

/**
 * Le véhicule est-il un véhicule de service des superviseurs ? `registre` (facultatif) = registre fusionné
 * (fusionnerRegistre, ou ENGINS / REGISTRE de l'application) : retrouve aussi un véhicule immatriculé depuis.
 */
export function estVehiculeSuperviseur(plaque, registre = null) {
  const k = plateKey(plaque);
  if (!k) return false;
  if (CLES_VEHICULES_SUPERVISEUR.has(k)) return true;
  for (const e of registre || []) {
    const cles = [e.id, e.cle, ...(e.alias || [])].map(plateKey);
    if (!cles.includes(k)) continue;
    if (e.service === SERVICE_SUPERVISEUR || cles.some((c) => CLES_VEHICULES_SUPERVISEUR.has(c))) return true;
  }
  return false;
}

/** Personne autorisée à se mettre sur un véhicule de service : superviseur, responsable, coordinateur (poste ou catégorie) */
const sansAccents = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export const estEncadrementVehicule = (p) => {
  const t = typeof p === "string" ? sansAccents(p) : sansAccents(`${p?.poste || ""} ${p?.fonction || ""} ${p?.categorie || ""}`);
  return /SUPERVIS|RESPONSABLE|COORDINAT|DIRECTION DE SITE|CHEF D/.test(t);
};

/**
 * Noms proposés comme conducteur d'un véhicule : les chauffeurs, plus, pour un véhicule de service, les superviseurs et
 * responsables (en tête). `personnes` = [{ nom, poste, categorie }] ; `estChauffeur` = règle de la liste appelante.
 */
export function conducteursPossibles(personnes = [], { vehicule = "", registre = null, estChauffeur = () => true } = {}) {
  const tri = (l) => [...new Set(l.map((p) => p.nom).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const chauffeurs = tri(personnes.filter((p) => estChauffeur(p)));
  if (!estVehiculeSuperviseur(vehicule, registre)) return { encadrement: [], chauffeurs };
  const encadrement = tri(personnes.filter((p) => estEncadrementVehicule(p) && !chauffeurs.includes(p.nom)));
  return { encadrement, chauffeurs };
}

export const MESSAGE_VEHICULE_SERVICE = "Véhicule de service des superviseurs : superviseurs et responsables peuvent s'y inscrire comme conducteur.";
