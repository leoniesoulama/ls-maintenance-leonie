// =============================================================
// Recherche dans la Caisse (v638, Mme SOULAMA, 01/01/2027 : « aussi efficace que celle de la caisse de l'Abidjanaise »).
// Cherche dans toutes les demandes qu'on peut voir, tous mois et tous états : numéro, objet, bénéficiaire,
// fournisseur, personnes des lignes, numéros Wave, camions, site, service, nature, mode, montants, dates,
// observations, demandeur, exécutant, état, référence du paiement. Chaque mot doit se trouver ;
// un mot de chiffres se trouve aussi sans les espaces (« 757500 » trouve « 757 500 »).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { norm } from "./outils.js";
import { libelleEtat } from "./etat.js";

const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? `${s} ${String(s).split("-").reverse().join("/")}` : "");
const montant = (n) => (Number(n) ? `${Math.round(Number(n))} ${new Intl.NumberFormat("fr-FR").format(Math.round(Number(n))).replace(/\s/g, " ")}` : "");

/** Texte cherché d'une demande */
export function texteDemande(d) {
  if (!d) return "";
  const parts = [
    d.num, d.objet, d.benef, d.fournisseur, d.typeNom, d.type, d.service, d.site, (d.sites || []).join(" "), d.mode, d.wave,
    d.camion, (d.camions || []).join(" "), d.chauffeur, (d.chauffeurs || []).join(" "), (d.beneficiaires || []).join(" "),
    d.posteHse, d.obs, d.observations, d.note, d.demandeur?.nom, d.executantNom, d.paiement?.ref, d.paiement?.bloc,
    date(d.date), montant(d.total), montant(d.montant),
    (() => { try { return libelleEtat(d); } catch { return ""; } })(),
    ...(d.lignes || []).flatMap((l) => [l.lib, l.benef, l.wave, l.engin, l.trajet, l.nature, l.poste, l.chauffeur, l.ref, l.piece?.nom, l.piece?.ref, date(l.date), montant(l.mt)]),
    ...(d.groupe || []).flatMap((g) => [g.nom, g.wave, g.lib, montant(g.montant)]),
  ];
  return norm(parts.filter(Boolean).join(" "));
}

/** La demande contient-elle tous les mots de la recherche ? */
export function correspondDemande(d, recherche, texte = texteDemande(d)) {
  const mots = norm(recherche).split(" ").filter(Boolean);
  if (!mots.length) return false;
  const sansEspaces = texte.replace(/\s/g, "");
  return mots.every((m) => texte.includes(m) || (/^\d[\d\s.,]*$/.test(m) && sansEspaces.includes(m.replace(/[\s.,]/g, ""))));
}

/**
 * Demandes trouvées, les plus récentes d'abord ; `total` = montant des trouvées hors refusées et annulées.
 * @returns {{ trouvees: object[], nombre: number, total: number, affichees: object[] }}
 */
export function rechercherDemandes(demandes, recherche, { max = 60 } = {}) {
  const trouvees = (demandes || []).filter((d) => correspondDemande(d, recherche))
    .sort((a, b) => (Number(b.createdAt) || Date.parse(b.date || 0) || 0) - (Number(a.createdAt) || Date.parse(a.date || 0) || 0));
  const total = trouvees.filter((d) => !["refuse", "annule"].includes(d.statut)).reduce((s, d) => s + (Math.round(Number(d.total)) || 0), 0);
  return { trouvees, nombre: trouvees.length, total, affichees: trouvees.slice(0, max) };
}
