// =============================================================
// Pilotage : coefficients d'exploitation (Mme SOULAMA, 20/12/2026).
// Le carburant est en général payé par les clients sur les sites : coefficient d'exploitation DIRECTE visé = 60 % du
// chiffre d'affaires HT au plus (marge directe 40 %), global (amortissements et frais de structure compris) = 80 %.
// Normes internes de gestion, à affiner sur les charges réelles : la Direction peut les modifier (fusionnerObjectifs).
// Évaluation mensuelle et trimestrielle, par site et par immatriculation, sans jamais encourager à reporter une
// maintenance nécessaire (un ratio trop BAS est signalé « à vérifier », jamais félicité).
// Logique pure (aucune dépendance Firebase) : charges tirées des paiements de la Caisse, chiffre d'affaires des
// rapports d'activité quotidiens (part revenant à LS), masse salariale saisie chaque mois par la Direction ou Mme Tano.
// =============================================================
import { siteActuel } from "../sites.js";
import { estPneu } from "../maintenance/pieces.js";
import { categorieFinance } from "../caisse/categories-finance.js";

export const SIEGE = "Siège LS";
export const HORS_SITE = "Hors site";
export const SANS_SITE = "Sans site";

/** Charges directes et leur objectif sur le CA HT (%). Le carburant n'a pas d'objectif : il est d'ordinaire payé par le client. */
export const CATEGORIES_CHARGES = [
  { k: "maintenance", libelle: "Maintenance et pièces de rechange", court: "Maintenance", objectif: 10 },
  { k: "pneus", libelle: "Pneumatiques", court: "Pneus", objectif: 5 },
  { k: "salaires", libelle: "Salaires et charges sociales du personnel opérationnel", court: "Salaires", objectif: 25 },
  { k: "rations", libelle: "Rations, hébergement et logistique", court: "Rations", objectif: 10 },
  { k: "hse", libelle: "Assurances, HSE et autres charges opérationnelles", court: "HSE et autres", objectif: 5 },
  { k: "imprevus", libelle: "Imprévus d'exploitation", court: "Imprévus", objectif: 5 },
  { k: "carburant", libelle: "Carburant payé par LS", court: "Carburant", objectif: null },
];
export const CLES_CHARGES = CATEGORIES_CHARGES.map((c) => c.k);

/** Appréciation du coefficient d'exploitation directe (six niveaux, du vert au rouge) */
export const APPRECIATIONS = [
  { k: "excellent", max: 45, libelle: "Excellent", couleur: "#047857", fond: "#D1FAE5" },
  { k: "tres_bon", max: 55, libelle: "Très bon", couleur: "#059669", fond: "#ECFDF5" },
  { k: "bon", max: 60, libelle: "Bon", couleur: "#65A30D", fond: "#F7FEE7" },
  { k: "surveiller", max: 70, libelle: "À surveiller", couleur: "#D97706", fond: "#FFFBEB" },
  { k: "insuffisant", max: 80, libelle: "Insuffisant", couleur: "#EA580C", fond: "#FFF7ED" },
  { k: "critique", max: Infinity, libelle: "Critique", couleur: "#DC2626", fond: "#FEF2F2" },
];
export const SANS_ACTIVITE = { k: "sans_activite", libelle: "Pas d'activité", couleur: "#64748B", fond: "#F1F5F9" };
export const SANS_CA = { k: "sans_ca", libelle: "Charges sans chiffre d'affaires", couleur: "#DC2626", fond: "#FEF2F2" };

/** Ratio maintenance (pneus compris) / CA HT par type d'équipement (%), à adapter à l'âge et aux conditions */
export const TYPES_EQUIPEMENT = [
  { k: "routier", libelle: "Camions de transport routier", min: 8, max: 12 },
  { k: "benne", libelle: "Camions bennes sur sites miniers", min: 12, max: 15 },
  { k: "terrassement", libelle: "Engins lourds de terrassement", min: 12, max: 18 },
  { k: "dumper", libelle: "Dumpers miniers", min: 15, max: 20 },
];
export const AUTRE_EQUIPEMENT = { k: "autre", libelle: "Autres véhicules (sans objectif)", min: null, max: null };
const FAMILLES_ROUTIER = ["SEMI-REMORQUES", "CITERNES", "PLATEAUX", "PORTE-CHAR", "TRACTEURS"];

/** Objectifs 2027 (%) */
export const OBJECTIFS_2027 = { maintenancePneus: 15, direct: 60, global: 80, marge: 20 };

/** Simulation par défaut (exemple de la Direction) */
export const SIMULATION_DEFAUT = { ca: 100000000, maintenancePct: 15, autresPct: 45 };

// ---------------------------------------------------------------- Accès (réponse de Mme SOULAMA du 20/12/2026)
// M. et Mme SOULAMA (rôle DG), Mme Tano (RAF), et deux personnes de la comptabilité nommées côté serveur seulement.
const cleNomAcces = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
export function accesPilotage(u, nomsAutorises = []) {
  if (!u?.uid) return false;
  if (u.support === true || ["DG", "RAF"].includes(u.roleCaisse)) return true;
  const c = cleNomAcces(u.nom);
  return !!c && nomsAutorises.some((n) => cleNomAcces(n) === c);
}
/** Saisie de la masse salariale et des frais de structure : Direction, Mme Tano, support */
export const peutSaisirPilotage = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(u.roleCaisse));
/** Objectifs : Direction, support */
export const peutReglerObjectifs = (u) => !!u && (u.support === true || u.roleCaisse === "DG");
export const MESSAGE_PILOTAGE_RESERVE = "Le module Pilotage est réservé à M. et Mme SOULAMA et au service financier désigné par la Direction.";

export const MESSAGE_PAS_DE_REPORT = "Ne jamais reporter une maintenance nécessaire pour améliorer un ratio : un ratio trop bas est à vérifier, pas à féliciter.";

const nombre = (v, def = null, min = 0, max = 1000) => {
  if (v == null || String(v).trim() === "") return def;
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : def;
};
const entier = (v) => Math.max(0, Math.round(Number(v) || 0));
const pct = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/** Objectifs enregistrés par la Direction, complétés par les valeurs de départ */
export function fusionnerObjectifs(doc = {}) {
  const cat = doc?.categories || {};
  const categories = CATEGORIES_CHARGES.map((c) => ({ ...c, objectif: c.objectif == null ? null : nombre(cat[c.k], c.objectif, 0, 100) }));
  const eq = doc?.equipements || {};
  const equipements = TYPES_EQUIPEMENT.map((t) => {
    const min = nombre(eq[t.k]?.min, t.min, 0, 100); const max = nombre(eq[t.k]?.max, t.max, 0, 100);
    return { ...t, min: Math.min(min, max), max: Math.max(min, max) };
  });
  const o = doc?.objectifs2027 || {};
  const objectifs2027 = Object.fromEntries(Object.entries(OBJECTIFS_2027).map(([k, v]) => [k, nombre(o[k], v, 0, 100)]));
  const direct = categories.filter((c) => c.objectif != null).reduce((s, c) => s + c.objectif, 0);
  return { categories, equipements, objectifs2027, objectifDirect: Math.round(direct * 10) / 10, margeDirecte: Math.round((100 - direct) * 10) / 10 };
}
/** Contrôle d'une modification des objectifs (Direction) */
export function controlerObjectifs(v = {}) {
  const f = fusionnerObjectifs(v);
  if (f.objectifDirect > 100) return "Le total des objectifs de charges dépasse 100 % du chiffre d'affaires.";
  if (f.objectifs2027.direct > f.objectifs2027.global) return "Le coefficient direct visé ne peut pas dépasser le coefficient global.";
  return null;
}

/** Appréciation d'un coefficient (en %) ; sans CA : pas d'activité ou charges sans chiffre d'affaires */
export function appreciation(coef, { ca = 1, charges = 1 } = {}) {
  if (!(ca > 0)) return charges > 0 ? SANS_CA : SANS_ACTIVITE;
  if (coef == null) return SANS_ACTIVITE;
  return APPRECIATIONS.find((a) => coef < a.max) || APPRECIATIONS.at(-1);
}

/** Type d'équipement d'un engin du registre { famille, marque, modele } */
export function typeEquipement(engin) {
  if (!engin) return AUTRE_EQUIPEMENT.k;
  const texte = `${engin.marque || ""} ${engin.modele || ""} ${engin.libelle || ""}`.toUpperCase();
  if (/DUMP|TOMBEREAU/.test(texte)) return "dumper";
  if (engin.famille === "BENNES") return "benne";
  if (engin.famille === "CHANTIER") return "terrassement";
  if (FAMILLES_ROUTIER.includes(engin.famille)) return "routier";
  return AUTRE_EQUIPEMENT.k;
}
const equipementDe = (k, equipements = TYPES_EQUIPEMENT) => equipements.find((t) => t.k === k) || AUTRE_EQUIPEMENT;

/** Statut d'un ratio maintenance / CA par rapport à la fourchette de son type d'équipement */
export function statutRatio(ratio, type) {
  if (ratio == null) return { k: "sans_ca", libelle: "Pas de chiffre d'affaires", couleur: "#64748B" };
  if (type?.min == null) return { k: "libre", libelle: "Sans objectif", couleur: "#64748B" };
  if (ratio < type.min) return { k: "bas", libelle: "Bas : vérifier que l'entretien est fait", couleur: "#2563EB" };
  if (ratio <= type.max) return { k: "norme", libelle: "Dans la norme", couleur: "#059669" };
  if (ratio <= type.max * 1.5) return { k: "haut", libelle: "Au-dessus de l'objectif", couleur: "#D97706" };
  return { k: "tres_haut", libelle: "Très au-dessus", couleur: "#DC2626" };
}

/** Simulation de rentabilité d'un site */
export function simulation({ ca = SIMULATION_DEFAUT.ca, maintenancePct = SIMULATION_DEFAUT.maintenancePct, autresPct = SIMULATION_DEFAUT.autresPct } = {}) {
  const CA = entier(ca); const m = nombre(maintenancePct, 0, 0, 100); const a = nombre(autresPct, 0, 0, 100);
  const maintenance = Math.round((CA * m) / 100); const autres = Math.round((CA * a) / 100);
  const coef = Math.round((m + a) * 10) / 10;
  return { ca: CA, maintenancePct: m, autresPct: a, maintenance, autres, coef, marge: CA - maintenance - autres, margePct: Math.round((100 - coef) * 10) / 10, appreciation: appreciation(coef, { ca: CA }) };
}

// ---------------------------------------------------------------- Sites et engins
export const nomSite = (s) => {
  const t = String(s || "").trim();
  if (!t) return SANS_SITE;
  return siteActuel(t) || t;
};
/** Sites d'une demande (liste, sinon texte « A, B ») */
export function sitesDemande(d) {
  const l = Array.isArray(d?.sites) && d.sites.length ? d.sites : String(d?.site || "").split(",");
  const vus = [...new Set(l.map((s) => String(s || "").trim()).filter(Boolean).map(nomSite))];
  return vus.length ? vus : [SANS_SITE];
}
export const cleEngin = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const PAS_UN_ENGIN = /PAS DE CAMION|MALADE|POUR LE STOCK|SANS IMMATRICULATION|^STOCK$/i;
const enginValable = (s) => !!cleEngin(s) && !PAS_UN_ENGIN.test(String(s).trim());

/** Index du registre : clé (immatriculation ou alias) → engin */
export function indexRegistre(registre = []) {
  const m = new Map();
  for (const e of registre) {
    for (const id of [e.id, ...(e.alias || [])]) { const k = cleEngin(id); if (k && !m.has(k)) m.set(k, e); }
  }
  return m;
}

// ---------------------------------------------------------------- Classement des dépenses
const TYPES_RATIONS = ["ration", "repas", "transport", "transport_admin", "route", "mission", "loyer"];
const TYPES_SALAIRES = ["salaire", "heures_sup"];
const TYPES_PAS_CHARGE = ["avance", "pret"]; // prêts et avances : remboursés, ce n'est pas une charge
const majuscules = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const estPneuLigne = (l) => { const p = l?.piece || {}; return estPneu(p.nom || "", p.fam || "") || estPneu(l?.lib || ""); };

/** Catégorie de charge d'une ligne de demande (null = pas une charge d'exploitation) */
export function categorieLigne(d = {}, l = {}) {
  const t = d.type || ""; const svc = majuscules(d.service);
  // Paiement du service financier avec une catégorie détaillée (v561) : la catégorie dit la charge (ou « pas une charge »)
  const c = categorieFinance(l?.cat);
  if (c) return c.pilotage || null;
  if (TYPES_PAS_CHARGE.includes(t)) return null;
  if (t === "carburant") return "carburant";
  if (t === "pneu" || estPneuLigne(l)) return "pneus";
  if (TYPES_SALAIRES.includes(t)) return "salaires";
  if (TYPES_RATIONS.includes(t)) return "rations";
  if (["pieces", "mo"].includes(t) || svc === "MAINTENANCE") return "maintenance";
  if (t === "autre") return "imprevus";
  return "hse";
}

/** Parts d'une demande : une par ligne (montant de la ligne), sinon une seule part = le total */
function partsDemande(d) {
  const lignes = (Array.isArray(d.lignes) ? d.lignes : []).filter((l) => Number(l?.mt) > 0);
  if (!lignes.length) return [{ ligne: {}, poids: 1 }];
  const total = lignes.reduce((s, l) => s + Number(l.mt), 0);
  return lignes.map((l) => ({ ligne: l, poids: Number(l.mt) / total }));
}
/** Engins d'une ligne (son immatriculation), sinon ceux de la demande (10 au plus) */
function enginsLigne(d, l) {
  if (Array.isArray(l?.engins) && l.engins.length) { const e = [...new Set(l.engins.filter(enginValable))]; if (e.length && e.length <= 10) return e; }
  const propre = l?.engin || l?.piece?.engin;
  if (enginValable(propre)) return [propre];
  const camions = (Array.isArray(d.camions) && d.camions.length ? d.camions : String(d.camion || "").split(",")).map((s) => String(s || "").trim()).filter(enginValable);
  return camions.length && camions.length <= 10 ? [...new Set(camions)] : [];
}

/**
 * Charges d'une période, à partir des paiements de la Caisse (le montant réellement sorti, acomptes compris, frais de
 * transfert répartis sur les lignes). Une demande sur plusieurs sites est partagée à parts égales.
 * @param mouvements  caisse_mouvements de la période (type « paiement », montant négatif)
 * @param demandes    Map ou objet id → demande (champs utiles)
 * @param registre    engins du registre (type d'équipement, site)
 * @param salairesSaisis  true : la masse salariale est saisie pour la période → les salaires payés en Caisse ne sont pas recomptés
 */
export function chargesPeriode({ mouvements = [], demandes = {}, salairesSaisis = false } = {}) {
  const lire = (id) => (demandes instanceof Map ? demandes.get(id) : demandes[id]);
  const parSite = new Map(); const parEngin = new Map(); const sansDemande = []; let exclus = 0; let salairesCaisse = 0;
  const site = (nom) => {
    if (!parSite.has(nom)) parSite.set(nom, Object.fromEntries([["site", nom], ["details", []], ...CLES_CHARGES.map((k) => [k, 0])]));
    return parSite.get(nom);
  };
  const engin = (nom, s) => {
    const k = cleEngin(nom);
    if (!parEngin.has(k)) parEngin.set(k, { cle: k, nom: String(nom).trim(), site: s, maintenance: 0, pneus: 0, autres: 0, details: [] });
    return parEngin.get(k);
  };
  for (const m of mouvements) {
    if (m?.type !== "paiement" || !(Number(m.montant) < 0)) continue;
    const montant = Math.abs(Number(m.montant));
    const d = m.demande?.id ? lire(m.demande.id) : null;
    if (!d) { sansDemande.push({ montant, num: m.demande?.num || "", libelle: m.demande?.typeNom || "Paiement", site: nomSite(String(m.demande?.site || "").split(",")[0]), at: m.at || null }); continue; }
    if (d.entrainement) continue;
    const sitesD = sitesDemande(d);
    for (const { ligne, poids } of partsDemande(d)) {
      const sites = ligne?.site ? [nomSite(ligne.site)] : sitesD; // site d'imputation de la ligne (paiements du service financier)
      const cat = categorieLigne(d, ligne);
      const part = montant * poids;
      if (!cat) { exclus += part; continue; }
      if (cat === "salaires" && salairesSaisis) { salairesCaisse += part; continue; }
      const detail = { num: d.num || "", libelle: ligne.lib || d.objet || d.typeNom || d.type || "Dépense", type: d.typeNom || d.type || "", demande: m.demande.id, at: m.at || null };
      for (const s of sites) {
        const x = site(s); const v = part / sites.length;
        x[cat] += v; x.details.push({ ...detail, categorie: cat, montant: Math.round(v) });
      }
      const engins = enginsLigne(d, ligne);
      for (const e of engins) {
        const v = part / engins.length; const x = engin(e, sites[0]);
        if (cat === "maintenance" || cat === "pneus") x[cat] += v; else x.autres += v;
        x.details.push({ ...detail, categorie: cat, montant: Math.round(v) });
      }
    }
  }
  const arrondir = (x) => { for (const k of CLES_CHARGES) if (k in x) x[k] = Math.round(x[k]); return x; };
  return {
    sites: [...parSite.values()].map(arrondir),
    engins: [...parEngin.values()].map((e) => ({ ...e, maintenance: Math.round(e.maintenance), pneus: Math.round(e.pneus), autres: Math.round(e.autres) })),
    sansDemande, exclus: Math.round(exclus), salairesCaisse: Math.round(salairesCaisse),
  };
}

// ---------------------------------------------------------------- Saisie mensuelle (masse salariale, structure)
/** Saisie d'un mois : { salaires: { site: montant }, amortissements, fraisStructure, note } */
export function nettoyerSaisie(v = {}) {
  const salaires = {};
  for (const [s, mt] of Object.entries(v?.salaires || {})) {
    const n = entier(mt); const nom = nomSite(s);
    if (n > 0 && n <= 5e9 && nom !== SANS_SITE) salaires[nom] = (salaires[nom] || 0) + n;
  }
  return {
    salaires,
    amortissements: Math.min(entier(v?.amortissements), 5e10),
    fraisStructure: Math.min(entier(v?.fraisStructure), 5e10),
    note: String(v?.note || "").trim().slice(0, 500),
  };
}
export const moisValide = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ""));
/** Mois d'un trimestre (« 2026-T4 ») ou mois seul */
export function moisDePeriode(periode) {
  const t = /^(\d{4})-T([1-4])$/.exec(String(periode || ""));
  if (t) { const a = t[1]; const q = Number(t[2]); return [0, 1, 2].map((i) => `${a}-${String((q - 1) * 3 + i + 1).padStart(2, "0")}`); }
  return moisValide(periode) ? [periode] : [];
}
export const trimestreDe = (mois) => `${mois.slice(0, 4)}-T${Math.floor((Number(mois.slice(5, 7)) - 1) / 3) + 1}`;
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export function titrePeriode(periode) {
  const t = /^(\d{4})-T([1-4])$/.exec(String(periode || ""));
  if (t) return `${["1er", "2e", "3e", "4e"][Number(t[2]) - 1]} trimestre ${t[1]}`;
  const [a, m] = String(periode || "").split("-");
  return `${MOIS_FR[Number(m) - 1] || ""} ${a || ""}`.trim();
}

// ---------------------------------------------------------------- Coefficients
const vide = () => Object.fromEntries(CLES_CHARGES.map((k) => [k, 0]));
const estStructure = (s) => s === SIEGE || s === SANS_SITE;

/**
 * Coefficients d'exploitation d'une période.
 * @param ca        { sites: [{ site, caLs }], vehicules: [{ nom, site, type, sousTraitant, caLs, jours }] } (rapports du mois additionnés)
 * @param charges   chargesPeriode(...)
 * @param saisies   saisies nettoyées des mois de la période (salaires par site, amortissements, frais de structure)
 * @param registre  engins du registre
 */
export function coefficients({ ca = {}, charges = {}, saisies = [], registre = [], objectifs = fusionnerObjectifs() } = {}) {
  const idx = indexRegistre(registre);
  const salairesSaisis = saisies.some((s) => Object.keys(s.salaires || {}).length);
  const lignes = new Map();
  const ligne = (nom) => {
    const s = nomSite(nom);
    if (!lignes.has(s)) lignes.set(s, { site: s, ca: 0, ...vide(), details: [], salaireSaisi: false });
    return lignes.get(s);
  };
  for (const s of ca.sites || []) ligne(s.site).ca += Math.round(Number(s.caLs ?? s.ca) || 0);
  for (const s of charges.sites || []) {
    const x = ligne(s.site);
    for (const k of CLES_CHARGES) x[k] += s[k] || 0;
    x.details.push(...(s.details || []));
  }
  for (const sa of saisies) {
    for (const [s, mt] of Object.entries(sa.salaires || {})) { const x = ligne(s); x.salaires += mt; x.salaireSaisi = true; }
  }
  // Chaque site : total des charges directes, coefficient, appréciation, ratio maintenance + pneus
  const calculer = (x) => {
    const direct = CLES_CHARGES.reduce((s, k) => s + (x[k] || 0), 0);
    const coef = pct(direct, x.ca);
    const parts = Object.fromEntries(CLES_CHARGES.map((k) => [k, pct(x[k] || 0, x.ca)]));
    return {
      ...x, direct, coef, marge: x.ca - direct, margePct: x.ca > 0 ? Math.round((100 - coef) * 10) / 10 : null, parts,
      ratioMaintenance: pct((x.maintenance || 0) + (x.pneus || 0), x.ca),
      appreciation: appreciation(coef, { ca: x.ca, charges: direct }),
      ecarts: objectifs.categories.filter((c) => c.objectif != null && parts[c.k] != null && parts[c.k] > c.objectif).map((c) => ({ k: c.k, libelle: c.court, part: parts[c.k], objectif: c.objectif })),
      details: (x.details || []).sort((a, b) => b.montant - a.montant).slice(0, 300),
    };
  };
  const tous = [...lignes.values()].map(calculer);
  const sites = tous.filter((x) => !estStructure(x.site) && (x.ca || x.direct))
    .sort((a, b) => (b.ca > 0) - (a.ca > 0) || (b.coef ?? 0) - (a.coef ?? 0) || b.direct - a.direct || a.site.localeCompare(b.site));
  const structureSites = tous.filter((x) => estStructure(x.site));
  // Ensemble des sites (coefficient direct) et global (structure, amortissements compris)
  const ens = { site: "Ensemble des sites", ca: 0, ...vide(), details: [] };
  for (const x of sites) { ens.ca += x.ca; for (const k of CLES_CHARGES) ens[k] += x[k] || 0; }
  const ensemble = calculer(ens);
  const caHorsSites = structureSites.reduce((s, x) => s + x.ca, 0);
  const structureCaisse = structureSites.reduce((s, x) => s + x.direct, 0);
  const amortissements = saisies.reduce((s, x) => s + (x.amortissements || 0), 0);
  const fraisStructure = saisies.reduce((s, x) => s + (x.fraisStructure || 0), 0);
  const caTotal = ensemble.ca + caHorsSites;
  const chargesGlobales = ensemble.direct + structureCaisse + amortissements + fraisStructure;
  const coefGlobal = pct(chargesGlobales, caTotal);
  const global = {
    ca: caTotal, direct: ensemble.direct, structureCaisse, amortissements, fraisStructure, charges: chargesGlobales,
    coef: coefGlobal, marge: caTotal - chargesGlobales, margePct: coefGlobal == null ? null : Math.round((100 - coefGlobal) * 10) / 10,
    objectif: objectifs.objectifs2027.global, atteint: coefGlobal != null && coefGlobal <= objectifs.objectifs2027.global,
    completee: amortissements > 0 || fraisStructure > 0,
    detailsStructure: structureSites.flatMap((x) => x.details || []).sort((a, b) => b.montant - a.montant).slice(0, 200),
  };
  // Engins : CA (part LS) et maintenance + pneus ; sous-traitants exclus (leur maintenance n'est pas à la charge de LS)
  const engins = new Map();
  const engin = (nom) => {
    const k = cleEngin(nom);
    if (!engins.has(k)) {
      const e = idx.get(k);
      engins.set(k, { cle: k, nom: e?.id || String(nom).trim(), marque: e?.marque || "", famille: e?.famille || "", typeEquipement: typeEquipement(e), horsRegistre: !e, site: "", ca: 0, jours: 0, maintenance: 0, pneus: 0, autres: 0, details: [], sousTraitant: "" });
    }
    return engins.get(k);
  };
  for (const v of ca.vehicules || []) {
    if (!cleEngin(v.nom)) continue;
    const x = engin(v.nom);
    x.ca += Math.round(Number(v.caLs ?? v.ca) || 0); x.jours += v.jours || 0; x.site = nomSite(v.site) || x.site; if (v.sousTraitant) x.sousTraitant = v.sousTraitant;
  }
  for (const c of charges.engins || []) {
    const x = engin(c.nom);
    x.maintenance += c.maintenance || 0; x.pneus += c.pneus || 0; x.autres += c.autres || 0; if (!x.site) x.site = nomSite(c.site);
    x.details.push(...(c.details || []));
  }
  const listeEngins = [...engins.values()].filter((x) => !x.sousTraitant && (x.ca || x.maintenance || x.pneus)).map((x) => {
    const type = equipementDe(x.typeEquipement, objectifs.equipements);
    const ratio = pct(x.maintenance + x.pneus, x.ca);
    return { ...x, typeLibelle: type.libelle, min: type.min, max: type.max, ratio, statut: statutRatio(ratio, type), details: x.details.sort((a, b) => b.montant - a.montant).slice(0, 100) };
  }).sort((a, b) => ({ tres_haut: 0, sans_ca: 1, haut: 2, bas: 3, norme: 4, libre: 5 }[a.statut.k] ?? 9) - ({ tres_haut: 0, sans_ca: 1, haut: 2, bas: 3, norme: 4, libre: 5 }[b.statut.k] ?? 9)
    || (b.maintenance + b.pneus) - (a.maintenance + a.pneus) || a.nom.localeCompare(b.nom));
  // Synthèse par type d'équipement
  const parType = [...objectifs.equipements, AUTRE_EQUIPEMENT].map((t) => {
    const l = listeEngins.filter((e) => e.typeEquipement === t.k);
    const caT = l.reduce((s, e) => s + e.ca, 0); const mt = l.reduce((s, e) => s + e.maintenance + e.pneus, 0);
    const ratio = pct(mt, caT);
    return { ...t, engins: l.length, ca: caT, maintenance: mt, ratio, statut: statutRatio(ratio, t) };
  }).filter((t) => t.engins);
  const salairesManquants = sites.filter((x) => x.ca > 0 && !x.salaireSaisi).map((x) => x.site);
  const points = pointsPilotage({ ensemble, sites, global, engins: listeEngins, salairesSaisis, salairesManquants, objectifs });
  return {
    ensemble, sites, global, engins: listeEngins.slice(0, 400), parType, objectifs,
    salairesSaisis, salairesManquants, salairesCaisseIgnores: charges.salairesCaisse || 0,
    sansDemande: charges.sansDemande || [], exclus: charges.exclus || 0, points,
  };
}

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
/** Points à retenir, en phrases courtes */
export function pointsPilotage({ ensemble, sites = [], global = {}, engins = [], salairesSaisis, salairesManquants = [], objectifs = fusionnerObjectifs() }) {
  const p = [];
  if (!(ensemble.ca > 0)) p.push({ niveau: "info", texte: "Pas encore de chiffre d'affaires calculé pour cette période : ouvrez « Calculer les jours manquants »." });
  else p.push({ niveau: ensemble.coef <= objectifs.objectifDirect ? "ok" : "alerte", texte: `Coefficient d'exploitation directe de l'ensemble : ${ensemble.coef} % (objectif ${objectifs.objectifDirect} % au plus), ${ensemble.appreciation.libelle.toLowerCase()}. Marge directe : ${F(ensemble.marge)}.` });
  const critiques = sites.filter((s) => ["critique", "insuffisant", "sans_ca"].includes(s.appreciation.k));
  if (critiques.length) p.push({ niveau: "alerte", texte: `À traiter : ${critiques.map((s) => `${s.site} (${s.coef == null ? s.appreciation.libelle.toLowerCase() : `${s.coef} %`})`).join(", ")}.` });
  const bons = sites.filter((s) => ["excellent", "tres_bon"].includes(s.appreciation.k));
  if (bons.length) p.push({ niveau: "ok", texte: `Sites les plus rentables : ${bons.slice(0, 5).map((s) => `${s.site} (${s.coef} %)`).join(", ")}.` });
  if (ensemble.ca > 0 && ensemble.ratioMaintenance != null) p.push({ niveau: ensemble.ratioMaintenance <= objectifs.objectifs2027.maintenancePneus ? "ok" : "alerte", texte: `Maintenance et pneus : ${ensemble.ratioMaintenance} % du chiffre d'affaires (objectif 2027 : ${objectifs.objectifs2027.maintenancePneus} % au plus).` });
  const trop = engins.filter((e) => e.statut.k === "tres_haut");
  if (trop.length) p.push({ niveau: "alerte", texte: `${trop.length} camion(s) ou engin(s) avec une maintenance très au-dessus de l'objectif : ${trop.slice(0, 6).map((e) => e.nom).join(", ")}.` });
  const bas = engins.filter((e) => e.statut.k === "bas" && e.ca > 0);
  if (bas.length) p.push({ niveau: "info", texte: `${bas.length} engin(s) avec très peu de maintenance : vérifier que l'entretien est bien fait (${MESSAGE_PAS_DE_REPORT.split(":")[0].toLowerCase()}).` });
  if (!salairesSaisis) p.push({ niveau: "alerte", texte: "Masse salariale de la période non saisie : le coefficient est incomplet (onglet « Salaires »)." });
  else if (salairesManquants.length) p.push({ niveau: "alerte", texte: `Masse salariale non saisie pour : ${salairesManquants.join(", ")}.` });
  if (global.coef != null) p.push({ niveau: global.atteint ? "ok" : "alerte", texte: `Coefficient global : ${global.coef} % (objectif ${global.objectif} %)${global.completee ? "" : ", sans amortissements ni frais de structure saisis"}.` });
  return p;
}

/** Lignes d'export (Excel) des sites */
export function lignesExportPilotage(r, periode) {
  const entete = ["Période", "Site", "Chiffre d'affaires (F)", ...CATEGORIES_CHARGES.map((c) => `${c.court} (F)`), "Charges directes (F)", "Coefficient (%)", "Appréciation", "Maintenance + pneus (%)", "Marge directe (F)"];
  const ligne = (x) => [titrePeriode(periode), x.site, x.ca, ...CLES_CHARGES.map((k) => x[k] || 0), x.direct, x.coef ?? "", x.appreciation?.libelle || "", x.ratioMaintenance ?? "", x.marge];
  return [entete, ...r.sites.map(ligne), ligne(r.ensemble)];
}
export function lignesExportEngins(r, periode) {
  return [["Période", "Immatriculation", "Type", "Site", "Jours", "Chiffre d'affaires (F)", "Maintenance (F)", "Pneus (F)", "Ratio (%)", "Objectif (%)", "Statut"],
    ...r.engins.map((e) => [titrePeriode(periode), e.nom, e.typeLibelle, e.site, e.jours, e.ca, e.maintenance, e.pneus, e.ratio ?? "", e.min == null ? "" : `${e.min} à ${e.max}`, e.statut.libelle])];
}
