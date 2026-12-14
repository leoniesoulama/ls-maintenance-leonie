// =============================================================
// Onglet « En attente » du superviseur dans la Caisse (Mme SOULAMA, 14/12/2026) :
// « Le superviseur doit avoir un onglet où il peut consulter toutes les demandes en attente d'approbation, afin de
//   s'assurer aussi que les demandes sont bien effectuées. » Réponses : demandes de paiement de la Caisse, ses sites
// seulement (sites cochés pour lui dans Opérations > Paramètres, plus ses propres demandes), onglet dans la Caisse.
// Lecture seule : aucune action n'est donnée par cet onglet.
// =============================================================
import { listeSites } from "./controles.js";
import { etatDe } from "./etat.js";
import { estDemandeEntrainement } from "./entrainement.js";

/** États suivis : en attente de validation, validées à payer (ou payées en partie), rejetées récemment */
export const ETATS_SUPERVISEUR = ["attente", "a_payer", "paiement_partiel", "refuse"];
export const JOURS_REJETEES = 14;
const JOUR_MS = 86400000;

const estDans = (liste, uid) => (Array.isArray(liste) ? liste : []).some((x) => x?.uid === uid);
/**
 * Sites suivis par la personne : null = tous (responsables et coordinateurs des Opérations) ; sinon les sites cochés
 * pour elle comme superviseur ou dispatcheur (Hors site si habilitée) ; [] = aucun ; undefined = pas concernée.
 */
export function sitesSuperviseur(u, cfgOps) {
  if (!u?.uid) return undefined;
  if (estDans(cfgOps?.responsables, u.uid) || estDans(cfgOps?.coordinateurs, u.uid)) return null;
  const sup = (cfgOps?.superviseurs || []).filter((x) => x?.uid === u.uid);
  const dis = (cfgOps?.dispatcheurs || []).filter((x) => x?.uid === u.uid);
  if (!sup.length && !dis.length) return undefined;
  const s = new Set();
  for (const x of sup) { (x.sites || []).forEach((y) => s.add(y)); if (x.horsSite) s.add("Hors site"); }
  for (const x of dis) (x.sites || []).forEach((y) => s.add(y));
  return [...s];
}
/** L'onglet n'est proposé qu'aux superviseurs, dispatcheurs, responsables et coordinateurs des Opérations */
export const voitOngletSuperviseur = (u, cfgOps) => sitesSuperviseur(u, cfgOps) !== undefined;

/** Garde une demande : de ses sites (ou la sienne), état suivi, rejet de moins de 14 jours, jamais l'entraînement */
export function pourSuperviseur(d, { uid, sites, actuel = (s) => s, maintenant = Date.now() } = {}) {
  if (!d || estDemandeEntrainement(d)) return false;
  const etat = etatDe(d);
  if (!ETATS_SUPERVISEUR.includes(etat)) return false;
  if (etat === "refuse") {
    const at = Number(d.refus?.at) || Number(d.updatedAt) || Number(d.createdAt) || 0;
    if (!at || maintenant - at > JOURS_REJETEES * JOUR_MS) return false;
  }
  if (d.demandeur?.uid && d.demandeur.uid === uid) return true;
  if (sites === null) return true;
  const voulus = new Set((sites || []).map(actuel));
  return listeSites(d).some((s) => voulus.has(actuel(s)));
}

/** Compteurs de l'onglet */
export function compteSuperviseur(liste = []) {
  const c = { attente: 0, a_payer: 0, refuse: 0, montantAttente: 0, montantAPayer: 0 };
  for (const d of liste) {
    const e = etatDe(d);
    if (e === "attente") { c.attente += 1; c.montantAttente += Number(d.total) || 0; }
    else if (e === "a_payer" || e === "paiement_partiel") { c.a_payer += 1; c.montantAPayer += Number(d.total) || 0; }
    else if (e === "refuse") c.refuse += 1;
  }
  return c;
}
