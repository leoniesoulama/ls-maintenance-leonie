// =============================================================
// Parc du jour (Mme SOULAMA, 16/12/2026 : « pareil » que les personnes, dans la Flotte et le tableau de bord de la
// Maintenance) : un camion ou un engin n'est compté sur un site que s'il y a une preuve ce jour-là (pointage d'un
// chauffeur, convoi, annonce ou clôture du superviseur, immobilisation sur le site). Sans preuve, il reste dans le parc
// (« tout le parc ») mais sur aucun site. Un camion pointé au travail ce jour-là est opérationnel, même si son état n'a
// pas été confirmé dans la Maintenance depuis 48 h. Aucune dépendance Firebase.
// =============================================================
import { cleMateriel, estIndisponible } from "./etats.js";

export const PAS_VU = "Sans preuve ce jour-là";

/** Map clé matériel → ligne du serveur (vehiculesSurSites) */
export const presencesDe = (vehicules = []) => new Map((vehicules || []).map((v) => [v.cle || cleMateriel(v.nom), v]));

/**
 * Matériels du parc de la Maintenance (mnt_parc) avec leur site du jour ; les véhicules présents qui ne sont pas encore
 * dans le parc (sous-traitants, hors registre) sont ajoutés.
 * @returns [{ ...m, site, siteParc, preuves, auTravail, horsParc }]
 */
export function parcDuJour({ parc = [], vehicules = [], maintenant = Date.now() }) {
  const pres = presencesDe(vehicules);
  const vus = new Set();
  const res = parc.map((m) => {
    const cle = m.cle || cleMateriel(m.immat);
    vus.add(cle);
    const v = pres.get(cle);
    const auTravail = v?.etat === "travail";
    const confirme = auTravail && !estIndisponible(m.etat) && m.etat !== "repos";
    return { ...m, siteParc: m.site || "", site: v?.site || PAS_VU, preuves: v?.preuves || [], auTravail,
      ...(confirme ? { etat: "operationnel", confirmeLe: maintenant, confirmeParLeJour: true } : {}) };
  });
  for (const [cle, v] of pres) {
    if (vus.has(cle)) continue;
    res.push({ cle, immat: v.nom, categorie: v.type === "Engin" ? "engin" : "camion", sousTraitant: v.sousTraitant || "", site: v.site, siteParc: "", preuves: v.preuves || [],
      auTravail: v.etat === "travail", horsParc: true,
      etat: v.etat === "immobilise" ? "panne" : v.etat === "travail" ? "operationnel" : "a_confirmer", confirmeLe: v.etat === "travail" ? maintenant : null, motif: v.cause || "" });
  }
  return res;
}
