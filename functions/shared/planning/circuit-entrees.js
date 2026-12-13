// =============================================================
// Circuit des entrées sur site (décision de Mme SOULAMA du 13/12/2026, remplace « seule la RH fait l'entrée ») :
// un superviseur fait l'entrée d'une personne sur un site, puis le coordinateur des Opérations la valide, puis la RH.
// L'entrée compte tout de suite (la personne peut être pointée sur le site) ; un refus du coordinateur ou de la RH
// l'annule et remet la personne sur son site d'avant. Présentation des écrans : celle de la Caisse.
//
// Document rh_demandes_entree/{id} :
//   { nom, cle, poste, site, actuel (site d'avant), statut, origine, at, par, entreePar, entreeAt,
//     avant: { site, entree }, validations: [{ etape, at, par, note, office }], refus: { etape, at, par, motif }, histo }
// Statuts : demandee (pointage refusé, personne n'a encore fait l'entrée) → attente_coordinateur → attente_rh → validee ;
//   refusee ; annulee (remplacée par une autre entrée ou une sortie). Anciens statuts : attente = demandee,
//   faite = validee, autre_site = annulee.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleSansOrdre, estGestionnairePlanning, peutReglerPlanning } from "./index.js";

export const ETAPES_ENTREE = [
  { k: "superviseur", court: "Superviseur", libelle: "Entrée par le superviseur" },
  { k: "coordinateur", court: "Coordinateur", libelle: "Validation du coordinateur" },
  { k: "rh", court: "RH", libelle: "Validation de la RH" },
];
export const STATUTS_ENTREE = {
  demandee: { libelle: "Entrée à faire par un superviseur", court: "À faire", couleur: "#ED7D31" },
  attente_coordinateur: { libelle: "En attente du coordinateur", court: "Coordinateur", couleur: "#FFC000" },
  attente_rh: { libelle: "En attente de la RH", court: "RH", couleur: "#2F75B5" },
  validee: { libelle: "Entrée validée", court: "Validée", couleur: "#00B050" },
  refusee: { libelle: "Entrée refusée", court: "Refusée", couleur: "#808080" },
  annulee: { libelle: "Entrée annulée", court: "Annulée", couleur: "#7030A0" },
};
const ANCIENS = { attente: "demandee", faite: "validee", autre_site: "annulee" };
export const statutEntree = (d) => ANCIENS[d?.statut] || (STATUTS_ENTREE[d?.statut] ? d.statut : "demandee");
export const enCours = (d) => ["demandee", "attente_coordinateur", "attente_rh"].includes(statutEntree(d));

const memeNom = (a, b) => !!a && !!b && cleSansOrdre(a) === cleSansOrdre(b);
const uidsDe = (liste) => (liste || []).map((x) => x.uid).filter(Boolean);
export const estDirection = (u) => peutReglerPlanning(u);
export const estCoordinateur = (u, cfgOps) => uidsDe(cfgOps?.coordinateurs).includes(u?.uid);
export const estRh = (u, cfgPlanning) => estGestionnairePlanning(u, cfgPlanning);
/** Font une entrée : superviseurs (tous sites), responsables et coordinateurs des Opérations, dispatcheurs du site,
 *  responsables Maintenance des Opérations, RH, Direction, support */
export function peutFaireEntree(u, { cfgOps, cfgPlanning, site = "" } = {}) {
  if (!u?.uid) return false;
  if (estDirection(u) || estRh(u, cfgPlanning)) return true;
  const o = cfgOps || {};
  if ([...uidsDe(o.superviseurs), ...uidsDe(o.responsables), ...uidsDe(o.coordinateurs), ...uidsDe(o.maintenance)].includes(u.uid)) return true;
  return (o.dispatcheurs || []).some((x) => x.uid === u.uid && (!site || (x.sites || []).includes(site)));
}

/** Étape en cours (k) d'une entrée, ou "" */
export const etapeEnCours = (d) => ({ demandee: "superviseur", attente_coordinateur: "coordinateur", attente_rh: "rh" })[statutEntree(d)] || "";

/** Qui fait l'étape en cours : jamais celui qui a fait l'entrée (la Direction et le support suppléent) */
export function peutAgirEntree(u, d, { cfgOps, cfgPlanning } = {}) {
  const e = etapeEnCours(d);
  if (!e || !u?.uid) return false;
  if (e === "superviseur") return peutFaireEntree(u, { cfgOps, cfgPlanning, site: d.site });
  if (d.entreePar?.uid === u.uid) return false;
  if (estDirection(u)) return true;
  return e === "coordinateur" ? estCoordinateur(u, cfgOps) : estRh(u, cfgPlanning);
}

/**
 * Statut après l'entrée faite par `u` : la RH la valide d'office (dernière étape) ; le coordinateur passe sa propre étape ;
 * les autres (superviseurs, Direction…) attendent le coordinateur. Renvoie aussi les validations d'office.
 */
export function statutApresEntree(u, { cfgOps, cfgPlanning, at = Date.now() } = {}) {
  const par = { uid: u.uid, nom: u.nom };
  if (estRh(u, cfgPlanning) && !estDirection(u)) {
    return { statut: "validee", validations: [{ etape: "coordinateur", at, par, office: true, note: "Entrée faite par la RH" }, { etape: "rh", at, par, office: true, note: "Entrée faite par la RH" }] };
  }
  if (estCoordinateur(u, cfgOps)) return { statut: "attente_rh", validations: [{ etape: "coordinateur", at, par, office: true, note: "Entrée faite par le coordinateur" }] };
  return { statut: "attente_coordinateur", validations: [] };
}

/** Statut après une validation de l'étape en cours */
export const statutApresValidation = (d) => (statutEntree(d) === "attente_coordinateur" ? "attente_rh" : "validee");

/** Frise de la carte (format de FriseCompacte) : « Superviseur – NOM », « Coordinateur – NOM », « RH – NOM » */
export function friseEntree(d, { cfgOps, gestionnairesRh = [] } = {}) {
  const s = statutEntree(d);
  if (s === "annulee") return [];
  const val = Object.fromEntries((d.validations || []).map((v) => [v.etape, v]));
  const coord = (cfgOps?.coordinateurs || []).map((x) => x.nom).filter(Boolean).join(", ");
  const rh = gestionnairesRh.filter(Boolean).join(", ");
  const ordre = ["superviseur", "coordinateur", "rh"];
  const ici = s === "refusee" ? d.refus?.etape : etapeEnCours(d);
  return ETAPES_ENTREE.map((e, i) => {
    const fait = e.k === "superviseur" ? !!d.entreePar : !!val[e.k];
    const nom = e.k === "superviseur" ? (d.entreePar?.nom || "") : val[e.k]?.par?.nom || (s === "refusee" && ici === e.k ? d.refus?.par?.nom : "") || (e.k === "coordinateur" ? coord : rh);
    let etat = "attente";
    if (fait) etat = "fait";
    else if (s === "refusee" && ici === e.k) etat = "refuse";
    else if (s !== "refusee" && ici === e.k) etat = "encours";
    else if (s === "validee" || ordre.indexOf(ici) > i) etat = "fait";
    return { titre: nom ? `${e.court} – ${nom}` : e.court, etat };
  });
}

/** Groupe d'affichage : 1 à faire par moi, 2 mes entrées en cours, 3 autres en cours, 4 terminées */
export function groupeEntree(d, u, ctx) {
  if (peutAgirEntree(u, d, ctx)) return 1;
  if (enCours(d)) return memeNom(d.entreePar?.nom, u?.nom) || d.entreePar?.uid === u?.uid || d.par?.uid === u?.uid ? 2 : 3;
  return 4;
}

/** Tri : groupe, puis la plus récente d'abord */
export const trierEntrees = (liste, u, ctx) => [...liste].sort((a, b) => groupeEntree(a, u, ctx) - groupeEntree(b, u, ctx) || (b.entreeAt || b.at || 0) - (a.entreeAt || a.at || 0));

/** Compteurs des tuiles (disjoints) */
export function compteursEntrees(liste, u, ctx) {
  const c = { moi: 0, demandee: 0, encours: 0, validee: 0, refusee: 0 };
  for (const d of liste) {
    const s = statutEntree(d);
    if (peutAgirEntree(u, d, ctx)) c.moi++;
    if (s === "demandee") c.demandee++;
    else if (s === "attente_coordinateur" || s === "attente_rh") c.encours++;
    else if (s === "validee") c.validee++;
    else if (s === "refusee") c.refusee++;
  }
  return c;
}

/** Ce qu'il faut faire pour annuler une entrée refusée sur la fiche du planning : null si la fiche a changé depuis */
export function retourApresRefus(fiche, d) {
  if (!fiche || fiche.entree?.demande !== d.id) return null;
  const site = d.avant?.site || "";
  return { site, entree: d.avant?.entree || null };
}
