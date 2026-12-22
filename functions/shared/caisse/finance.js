// =============================================================
// Paiements du service financier dans la Caisse (Mme SOULAMA, 22/12/2026) : « Tous les paiements doivent passer par la
// caisse. Quand ce sont des paiements demandés directement par le service financier, c'est nous qui validons, et le
// reste de l'entreprise ne les voit pas. Incorporer dans la caisse les différents types de paiements, et la possibilité
// qu'un paiement puisse engendrer plusieurs objets et plusieurs véhicules. »
// Réponses du même jour : types fournisseurs et sous-traitants, CNPS / impôts et taxes, banque, charges fixes ;
// validation par M. ou Mme SOULAMA seulement (un seul suffit) ; les dépenses « À payer » du Financier passent d'office
// par la Caisse.
//
// Demande du service financier = service « Comptabilité » ou l'un des types ci-dessous. Elle n'est faite que par la
// RAF, la comptabilité (rôle CAISSE), la Direction ou le support ; circuit = validation finale seule ; elle est
// « confidentielle » : seuls la RAF, la comptabilité, la Direction et le support la voient (et son demandeur).
// Logique pure : aucune dépendance Firebase.
// =============================================================

import { CATEGORIES_FINANCE, CATALOGUE_FINANCE, categorieDepuisEngagement, MESSAGE_CATEGORIE } from "./categories-finance.js";

export const SERVICE_FINANCE = "Comptabilité";

/** Types de paiement du service financier (ajoutés à la configuration de la Caisse, avant « Autre ») */
export const TYPES_FINANCE = [
  { k: "fin_fournisseur", nom: "Facture fournisseur / sous-traitant", icon: "facture", service: SERVICE_FINANCE, poste: "Fournisseurs et sous-traitants", photo: false, camion: false },
  { k: "fin_cnps", nom: "CNPS", icon: "cnps", service: SERVICE_FINANCE, poste: "CNPS", photo: false, camion: false },
  { k: "fin_impot", nom: "Impôts et taxes", icon: "impot", service: SERVICE_FINANCE, poste: "Impôts et taxes", photo: false, camion: false },
  { k: "fin_banque", nom: "Banque : traite, prêt, frais", icon: "banque", service: SERVICE_FINANCE, poste: "Banque", photo: false, camion: false },
  { k: "fin_charges", nom: "Charges fixes : assurance, loyer, eau, électricité, internet, téléphone", icon: "charges", service: SERVICE_FINANCE, poste: "Charges fixes", photo: false, camion: false },
];
export const CLES_FINANCE = TYPES_FINANCE.map((t) => t.k);
export const estTypeFinance = (k) => CLES_FINANCE.includes(k);

/** La demande est-elle une demande du service financier ? (service Comptabilité ou type financier) */
export const estDemandeFinance = (v) => !!v && (estTypeFinance(v.type) || String(v.service || "").trim() === SERVICE_FINANCE);
/** Demande à cacher au reste de l'entreprise (marquée à la création ; les anciennes d'après leur type et service) */
export const estConfidentielle = (d) => !!d && (d.confidentiel === true || estDemandeFinance(d));

const roles = (u) => [...(Array.isArray(u?.roles) ? u.roles : []), ...(u?.roleCaisse ? [u.roleCaisse] : [])];
/** Service financier et Direction : RAF, comptabilité (CAISSE), DG, support */
export const ROLES_FINANCE = ["DG", "RAF", "CAISSE"];
export const estServiceFinancier = (u) => !!u && (u.support === true || roles(u).some((r) => ROLES_FINANCE.includes(r)));
export const MESSAGE_FINANCE_RESERVE = "Les paiements du service financier (service Comptabilité) sont réservés à la RAF, à la comptabilité et à la Direction.";

/** Une demande confidentielle est-elle visible pour cette personne ? (sinon : son demandeur seulement) */
export const voitDemandeFinance = (d, u) => !estConfidentielle(d) || estServiceFinancier(u) || (!!u?.uid && d?.demandeur?.uid === u.uid);
/** Retire d'une liste les demandes que la personne ne doit pas voir */
export const sansConfidentielles = (liste, u) => (estServiceFinancier(u) ? liste : (liste || []).filter((d) => voitDemandeFinance(d, u)));

// ---------------------------------------------------------------- Lignes : plusieurs objets, plusieurs véhicules
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Véhicules d'une ligne : majuscules, sans doublon (30 au plus) */
export function nettoyerEngins(l) {
  const brut = Array.isArray(l?.engins) ? l.engins : l?.engin ? [l.engin] : [];
  const vus = new Set();
  return brut.map((e) => texte(e, 40).toUpperCase()).filter((e) => e && !vus.has(e) && vus.add(e)).slice(0, 30);
}
/** Ligne d'un paiement du service financier : objet, référence (n° de facture…), catégorie détaillée, site d'imputation,
 * véhicules, montant */
export function nettoyerLigneFinance(l) {
  const engins = nettoyerEngins(l);
  const ref = texte(l?.ref, 60);
  const cat = CATEGORIES_FINANCE[l?.cat] ? l.cat : "";
  const site = texte(l?.site, 60);
  return { lib: texte(l?.lib, 200), mt: Math.round(Number(l?.mt) || 0), ...(ref ? { ref } : {}), ...(cat ? { cat } : {}), ...(site ? { site } : {}),
    ...(l?.catAuto && cat ? { catAuto: true } : {}), engins, ...(engins.length ? { engin: engins[0] } : {}) };
}
/** La catégorie appartient-elle à la nature de paiement ? (service Comptabilité sans nature financière : toutes) */
export const categorieDeLaNature = (cat, type) => !!CATEGORIES_FINANCE[cat] && (!CATALOGUE_FINANCE[type] || CATEGORIES_FINANCE[cat].type === type);
/** Contrôle des lignes : un objet, une catégorie de la nature et un montant sur chaque ligne (les véhicules sont facultatifs) */
export function controlerLignesFinance(lignes, { ok, ko, warn }, type = "") {
  const fautives = (lignes || []).map((l, i) => (texte(l.lib).length >= 2 && l.mt > 0 ? null : i + 1)).filter(Boolean);
  const sansCat = (lignes || []).map((l, i) => (categorieDeLaNature(l.cat, type) ? null : i + 1)).filter(Boolean);
  const pl = (t) => (t.length > 1 ? "s" : "");
  if (fautives.length) ko(`Objet et montant obligatoires sur chaque ligne (ligne${pl(fautives)} ${fautives.join(", ")})`);
  if (sansCat.length) ko(`${MESSAGE_CATEGORIE} Ligne${pl(sansCat)} ${sansCat.join(", ")}.`);
  const auto = (lignes || []).map((l, i) => (l.catAuto ? i + 1 : null)).filter(Boolean);
  if (auto.length && warn) warn(`Catégorie proposée d'office (ligne${pl(auto)} ${auto.join(", ")}) : vérifiez-la.`);
  if (!fautives.length && !sansCat.length && (lignes || []).length) {
    const v = new Set((lignes || []).flatMap((l) => l.engins || []));
    ok(`${lignes.length} objet(s) catégorisé(s)${v.size ? `, ${v.size} véhicule(s)` : ""}`);
  }
}

// ---------------------------------------------------------------- Dépenses « À payer » du Financier → Caisse
/** Type de paiement de la Caisse d'après la catégorie d'une dépense de l'échéancier */
export function typeDepuisEngagement(e) {
  if (CATEGORIES_FINANCE[e?.cat]) return CATEGORIES_FINANCE[e.cat].type;
  const c = String(e?.categorie || "");
  if (c === "cnps") return "fin_cnps";
  if (c === "impot" || c === "impots") return "fin_impot";
  if (c === "banque" || c === "traite" || c === "pret") return "fin_banque";
  if (["charges", "assurance", "loyer", "electricite", "eau", "telephone", "internet"].includes(c)) return "fin_charges";
  return "fin_fournisseur";
}
/** Mode de paiement de la Caisse d'après le mode prévu de la dépense */
export function modeDepuisEngagement(e, modes = []) {
  const m = String(e?.modePrevu || "");
  const trouve = (re, defaut) => modes.find((x) => re.test(x)) || defaut;
  if (m === "especes") return trouve(/esp[eè]ces/i, "Espèces");
  if (m === "virement" || m === "traite" || m === "prelevement") return trouve(/virement/i, "Virement bancaire");
  if (m === "wave" || m === "mobile") return trouve(/wave|mobile/i, "Mobile money (Wave)");
  return trouve(/ch[eè]que/i, "Chèque");
}
/** Valeurs de la demande de la Caisse créée pour une dépense de l'échéancier */
export function demandeDepuisEngagement(e, { modes = [], date } = {}) {
  const type = typeDepuisEngagement(e);
  const t = TYPES_FINANCE.find((x) => x.k === type);
  const lib = texte(e.designation || e.fournisseur, 200) || t.nom;
  const objetBrut = [lib, texte(e.fournisseur, 120)].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(" — ");
  const objet = objetBrut.length >= 8 ? objetBrut : `${t.nom} : ${objetBrut}`;
  const obs = [e.modePrevu === "traite" ? "Traite" : "", e.echeance ? `Échéance du ${e.echeance.split("-").reverse().join("/")}` : "", texte(e.observation, 300)].filter(Boolean).join(" · ");
  return {
    type, typeNom: t.nom, service: SERVICE_FINANCE, date: date || new Date().toISOString().slice(0, 10),
    sites: [e.site || "Siège LS"], site: e.site || "Siège LS", objet,
    lignes: [{ lib, mt: Math.round(Number(e.montant) || 0), ...(e.facture ? { ref: texte(e.facture, 60) } : {}), cat: categorieDepuisEngagement(e),
      ...(e.cat ? {} : { catAuto: true }), ...(e.site ? { site: texte(e.site, 60) } : {}), engins: [] }],
    mode: modeDepuisEngagement(e, modes), benef: texte(e.fournisseur, 120), fournisseur: texte(e.fournisseur, 120), obs,
  };
}
