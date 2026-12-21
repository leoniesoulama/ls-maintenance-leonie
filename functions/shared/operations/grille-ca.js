// =============================================================
// Estimation du chiffre d'affaires (Mme SOULAMA, 19/12/2026 : « Données pour estimation chiffre d'affaires », dossier
// du Drive, lu sans rien y changer). Sources :
//   - TABLEAU_DE_BORD_DECEMBRE_2026, onglet PARAMETRES_FACTURATION : la grille des tarifs par activité (site, mode de
//     facturation, tarif) et la saisie journalière du 1er au 17/12/2026 (moyennes par camion et par jour) ;
//   - Repartition_CA_6_sites_corrigee.xlsx : le budget prévisionnel (CA prévu) d'octobre à décembre 2026, par centre
//     de profit, à 100 % et à 70 % ;
//   - RAPPORT_CA_SEMAINE_28SEPT_04OCT et RAPPORT_CA_OCTOBRE 2026 : tonnage moyen par voyage à Tengréla.
// Principe : chaque camion ou engin vu au travail ce jour-là (pointage, convoi, annonce ou clôture du superviseur)
// rapporte le CA de son activité. Si un convoi ou une journée de production donne la quantité réelle (tonnes, jours,
// voyages, heures, mois), on la prend ; sinon, on prend la moyenne observée (camion-jour) de l'activité.
// Les tarifs réglés par la Direction dans Opérations > Paramètres (par site) passent avant la grille du Drive.
// Sous-traitants : la part qui revient à LS est estimée à 31 % (décembre 2026 : 6 882 632 F facturés, 4 741 100 F
// reversés aux sous-traitants). Montants hors taxes. Aucune dépendance Firebase.
// =============================================================
import { siteActuel } from "../sites.js";
import { estVehiculeSuperviseur } from "../maintenance/vehicules-service.js";

export const SOURCE_GRILLE = "Tableau de bord de décembre 2026 (Drive), onglet Paramètres de facturation";
/** Part du CA qui revient à LS sur un camion de sous-traitant (décembre 2026 : 1 − 4 741 100 / 6 882 632) */
export const PART_LS_SOUS_TRAITANT = 0.311;

/**
 * Activités facturées (grille du Drive). mode : tonne | jour | voyage.
 * tonnesJour : tonnage moyen d'un camion par jour de travail, pour estimer le CA sans bon (tonne seulement).
 * centre : centre de profit du budget prévisionnel (Repartition_CA), « AUTRES » s'il n'y est pas.
 */
export const ACTIVITES_CA = {
  tongon_minerai: { libelle: "Tongon — minerai (Fonondara → mine)", mode: "tonne", tarif: 10162, tonnesJour: 44.1, centre: "TONGON" },
  tongon_agregats: { libelle: "Tongon — agrégats (mine → Fonondara)", mode: "tonne", tarif: 8710, tonnesJour: 29.7, centre: "TONGON" },
  tongon_porte_char: { libelle: "Tongon — porte-char (location 4 000 000 F / mois)", mode: "jour", tarif: 133333, centre: "LS MINING" },
  soubre_benne: { libelle: "PFO Soubré — benne (location)", mode: "jour", tarif: 180000, centre: "SOUBRE" },
  soubre_porte_char: { libelle: "PFO Soubré — porte-char (location 7 000 000 F / mois)", mode: "jour", tarif: 280000, centre: "SOUBRE" },
  bouna_benne: { libelle: "PFO Bouna — benne (location)", mode: "jour", tarif: 180000, centre: "AUTRES" },
  bereby_benne: { libelle: "PFO Grand-Béréby — benne (location)", mode: "jour", tarif: 180000, centre: "AUTRES" },
  bereby_gnt: { libelle: "PFO Grand-Béréby — benne GNT", mode: "tonne", tarif: 2400, tonnesJour: 95.6, centre: "AUTRES" },
  bereby_pelle: { libelle: "PFO Grand-Béréby / Gabiadji — pelle (location)", mode: "jour", tarif: 350000, centre: "GABIADJI" },
  nassian_benne: { libelle: "PFO Nassian — benne (location)", mode: "jour", tarif: 180000, centre: "AUTRES" },
  tengrela: { libelle: "Tengréla — minerai", mode: "tonne", tarif: 7000, tonnesJour: 38, centre: "TENGRELA" },
  tengrela_rock: { libelle: "Tengréla — rock", mode: "tonne", tarif: 1000, centre: "TENGRELA" },
  olodio_citerne: { libelle: "Olodio — citerne à huile (4 625 000 F / mois)", mode: "jour", tarif: 154167, centre: "OLODIO" },
  fonondara_bulldozer: { libelle: "Fonondara — bulldozer (30 834 000 F × 80 % / mois)", mode: "jour", tarif: 795716, centre: "LS MINING" },
  fonondara_citerne: { libelle: "Fonondara — citerne à carburant (9 078 900 F × 80 % / mois)", mode: "jour", tarif: 234294, centre: "LS MINING" },
  fonondara_compacteur: { libelle: "Fonondara — compacteur (17 130 000 F × 80 % / mois)", mode: "jour", tarif: 442065, centre: "LS MINING" },
  fonondara_niveleuse: { libelle: "Fonondara — niveleuse (22 611 600 F × 80 % / mois)", mode: "jour", tarif: 583525, centre: "LS MINING" },
  fonondara_pelle_cat: { libelle: "Fonondara — pelle Caterpillar (26 722 800 F × 80 % / mois)", mode: "jour", tarif: 689621, centre: "LS MINING" },
  tongon_pelle_cat: { libelle: "Tongon — pelle Caterpillar (26 722 800 F × 80 % / mois)", mode: "jour", tarif: 689621, centre: "LS MINING" },
  tongon_komatsu: { libelle: "Tongon — pelle Komatsu (21 378 240 F × 80 % / mois)", mode: "jour", tarif: 551697, centre: "LS MINING" },
  voyage_divo_bereby: { libelle: "PFO Divo — Grand-Béréby (voyage)", mode: "voyage", tarif: 800000, centre: "AUTRES" },
  voyage_ghana_odienne: { libelle: "PFO Ghana — Odienné (voyage)", mode: "voyage", tarif: 3000000, centre: "AUTRES" },
  voyage_korhogo_nassian: { libelle: "PFO Korhogo — Nassian (voyage)", mode: "voyage", tarif: 935000, centre: "AUTRES" },
  voyage_abidjan_odienne: { libelle: "PFO Abidjan — Odienné (voyage)", mode: "voyage", tarif: 1400000, centre: "AUTRES" },
  voyage_cia: { libelle: "CIA (voyage)", mode: "voyage", tarif: 2200000, centre: "AUTRES" },
};

const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Engins et camions dont l'activité est propre (par immatriculation ou numéro de série) */
export const ENGINS_CA = {
  HXA10349: "fonondara_bulldozer", AB901KT01: "fonondara_citerne", "57N00168": "fonondara_compacteur", W9F00894: "fonondara_niveleuse",
  TJT30325: "fonondara_pelle_cat", TJT30168: "tongon_pelle_cat", LPY330330: "tongon_komatsu", N330330: "tongon_komatsu",
  E7A53311: "bereby_pelle", FEK40280: "bereby_pelle", "1112LC01": "olodio_citerne", "20LB01": "olodio_citerne",
};
/** Porte-chars : l'activité dépend du site (Soubré ou Tongon) */
export const PORTE_CHARS_CA = ["AA631BJ01", "20261106WWCI01", "1106WWCI01", "20261103WWCI01", "1103WWCI01", "3138LU01"];
/** Camions des sous-traitants (liste des camions du tableau de bord et budget) */
export const SOUS_TRAITANTS_CA = {
  "215LC01": "ESB", "232LC01": "ESB", "52460WWCI01": "ESB", "52461WWCI01": "ESB", AB860HE03: "ESB",
  "730JR03": "BEEG LOGISTIC", "307KL03": "BEEG LOGISTIC", AA659CZ01: "2ACOM", "26LX01": "2ACOM", "8657WWCI01": "ABN TRANSPORT",
  AB676BJ01: "IVOIRE AUTO SERVICES", AB679BJ01: "IVOIRE AUTO SERVICES", AB766BJ01: "IVOIRE AUTO SERVICES", AB828BJ01: "IVOIRE AUTO SERVICES", AB829BJ01: "IVOIRE AUTO SERVICES",
};

/** Budget prévisionnel (CA prévu, Repartition_CA_6_sites_corrigee), par mois et centre de profit : [100 %, 70 %] */
export const BUDGET_CA = {
  "2026-10": { TENGRELA: [69160000, 48412000], GABIADJI: [8575000, 6002500], SOUBRE: [55600000, 38920000], TONGON: [345505000, 241853500], "LS MINING": [121108755, 121108755], OLODIO: [9250000, 6475000] },
  "2026-11": { TENGRELA: [69160000, 48412000], GABIADJI: [8050000, 6002500], SOUBRE: [52000000, 36400000], TONGON: [402412200, 281688540], "LS MINING": [121108755, 121108755], OLODIO: [9250000, 6475000] },
  "2026-12": { TENGRELA: [69160000, 48412000], GABIADJI: [8750000, 6002500], SOUBRE: [55600000, 38920000], TONGON: [402412200, 281688540], "LS MINING": [121108755, 121108755], OLODIO: [9250000, 6475000] },
};
export const LIBELLES_CENTRES = { TONGON: "Tongon (minerai, agrégats)", "LS MINING": "LS Mining (engins, porte-char de Tongon)", SOUBRE: "PFO Soubré", TENGRELA: "Tengréla", GABIADJI: "Gabiadji (pelle)", OLODIO: "Olodio", AUTRES: "Autres activités (hors budget)" };

const cleSite = (s) => String(siteActuel(s) || s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Activité par défaut d'un camion selon son site (null : à chiffrer par un convoi, ex. Hors site au voyage) */
export function activiteDuSite(site) {
  const k = cleSite(site);
  if (/soubre/.test(k)) return "soubre_benne";
  if (/bouna/.test(k)) return "bouna_benne";
  if (/bereby/.test(k)) return "bereby_benne";
  if (/gabiadji/.test(k)) return "bereby_pelle";
  if (/tengrela|kassere$/.test(k)) return "tengrela";
  if (/nassian/.test(k)) return "nassian_benne";
  if (/olodio/.test(k)) return "olodio_citerne";
  if (/tongon|kassere/.test(k)) return "tongon_minerai";
  return null;
}

/** Toutes les écritures d'un véhicule (nom, clé, alias du registre), normalisées */
function cles(v, flotte) {
  const out = new Set();
  const ajouter = (x) => { for (const p of String(x || "").split(/[\/(),]/)) { const n = norm(p.replace(/^V_/, "")); if (n.length >= 4) out.add(n); } };
  ajouter(v.nom); ajouter(v.immat); ajouter(v.cle);
  const f = v.fiche || null;
  if (f) { ajouter(f.nom); (f.alias || []).forEach(ajouter); }
  return [...out];
}
/** Fiche du registre (flotte intégrale) d'un véhicule */
function ficheDe(v, index) {
  for (const k of cles(v)) { const f = index.get(k); if (f) return f; }
  return null;
}
function indexFlotte(flotte = []) {
  const m = new Map();
  for (const f of flotte) for (const k of [f.cle, f.nom, ...(f.alias || [])]) { const n = norm(String(k || "").replace(/^V_/, "")); if (n) m.set(n, f); }
  return m;
}

/** Activité d'un véhicule un jour donné, sur un site donné */
export function activiteVehicule(v, site, fiche = null) {
  const toutes = cles({ ...v, fiche });
  for (const k of toutes) if (ENGINS_CA[k]) return ENGINS_CA[k];
  const porteChar = toutes.some((k) => PORTE_CHARS_CA.includes(k)) || /PORTE/i.test(String(fiche?.famille || ""));
  if (porteChar) return /soubre/.test(cleSite(site)) ? "soubre_porte_char" : "tongon_porte_char";
  return activiteDuSite(site);
}
/** Sous-traitant d'un véhicule (affectation des Opérations, sinon liste du tableau de bord) */
export function sousTraitantDe(v, fiche = null) {
  if (v.sousTraitant) return v.sousTraitant;
  for (const k of cles({ ...v, fiche })) if (SOUS_TRAITANTS_CA[k]) return SOUS_TRAITANTS_CA[k];
  return "";
}

const tarifRegle = (table, site) => {
  const s = siteActuel(site) || site;
  const n = Number(table?.[s] ?? table?.[site]);
  return n > 0 ? n : null;
};
/** Tarif d'une activité : celui de la Direction (par site) pour une activité de site, sinon la grille */
export function tarifActivite(cleAct, site, cfg = {}, { parVehicule = false } = {}) {
  const a = ACTIVITES_CA[cleAct];
  if (!a) return null;
  if (!parVehicule) {
    const t = a.mode === "tonne" ? tarifRegle(cfg.tarifs, site) : a.mode === "jour" ? tarifRegle(cfg.tarifsJour, site) : a.mode === "voyage" ? tarifRegle(cfg.tarifsVoyage, site) : null;
    if (t) return { tarif: t, source: "direction" };
  }
  return { tarif: a.tarif, source: "grille" };
}

const arrondi = (n) => Math.round(Number(n) || 0);
const unite = (mode) => (mode === "tonne" ? "t" : mode === "voyage" ? "voyage(s)" : mode === "heure" ? "h" : mode === "mois" ? "mois" : "j");

/** CA d'une ligne de convoi (quantité réelle) */
function caLigneConvoi(l, site, act, cfg) {
  const f = l.facturation || "tonnage";
  const parVehicule = !!act && (ENGINS_CA[act] || /porte_char/.test(act));
  if (f === "voyage") {
    const q = Number(l.duree) || 0; const t = tarifRegle(cfg.tarifsVoyage, site) || (ACTIVITES_CA[act]?.mode === "voyage" ? ACTIVITES_CA[act].tarif : null);
    return { quantite: q, mode: "voyage", tarif: t, montant: q && t ? q * t : 0, manque: q && !t };
  }
  if (f === "mois") {
    const q = Number(l.duree) || 0; const t = tarifRegle(cfg.tarifsMois, site);
    return { quantite: q, mode: "mois", tarif: t, montant: q && t ? q * t : 0, manque: q && !t };
  }
  if (f === "heure") {
    const q = Number(l.duree) || 0; const t = tarifRegle(cfg.tarifsHeure, site);
    return { quantite: q, mode: "heure", tarif: t, montant: q && t ? q * t : 0, manque: q && !t };
  }
  if (f === "jour" || f === "demi_journee") {
    const q = f === "jour" ? Number(l.duree) || 0 : (Number(l.duree) || 0) / 2;
    const t = (!parVehicule && tarifRegle(cfg.tarifsJour, site)) || (ACTIVITES_CA[act]?.mode === "jour" ? ACTIVITES_CA[act].tarif : null);
    return { quantite: q, mode: "jour", tarif: t, montant: q && t ? q * t : 0, manque: q && !t };
  }
  const q = Number(l.tonnage) || 0;
  const t = tarifRegle(cfg.tarifs, site) || (ACTIVITES_CA[act]?.mode === "tonne" ? ACTIVITES_CA[act].tarif : null);
  return { quantite: q, mode: "tonne", tarif: t, montant: q && t ? q * t : 0, manque: q && !t };
}

/**
 * Estimation du CA d'une journée.
 * @param vehicules camions et engins au travail ce jour-là [{ nom, cle?, site, type?, sousTraitant? }]
 * @param convois   convois et journées de production de la journée (partis ou arrivés), avec leurs quantités
 * @param flotte    flotte intégrale (registre : nom, cle, alias, famille) pour reconnaître porte-chars et engins
 * @param cfg       configuration des Opérations (tarifs réglés par la Direction)
 */
export function estimerCA({ vehicules = [], convois = [], flotte = [], cfg = {} }) {
  const idx = indexFlotte(flotte);
  const lignes = []; const nonChiffres = [];
  // Quantités réelles des convois, par véhicule
  const reel = new Map();
  for (const c of convois.filter((x) => ["en_route", "arrive"].includes(x.statut))) {
    for (const l of c.vehicules || []) {
      const v = { nom: l.immat, cle: l.cleVehicule };
      const fiche = ficheDe(v, idx);
      const k = fiche ? norm(fiche.nom) : norm(l.immat);
      const site = siteActuel(c.contexte) || c.contexte;
      const act = activiteVehicule(v, site, fiche);
      const r = caLigneConvoi(l, site, act, cfg);
      if (!r.quantite) continue;
      const e = reel.get(k) || { nom: fiche?.nom || l.immat, site, act, fiche, montant: 0, manque: false, details: [] };
      e.montant += r.montant; e.manque = e.manque || r.manque;
      e.details.push(`${String(Math.round(r.quantite * 100) / 100).replace(".", ",")} ${unite(r.mode)}${r.tarif ? ` × ${r.tarif.toLocaleString("fr-FR")} F` : " (tarif manquant)"}`);
      reel.set(k, e);
    }
  }
  const vus = new Set();
  const ajouter = ({ nom, site, act, fiche, sousTraitant, montant, source, calcul, manque, type = "" }) => {
    const st = sousTraitant || "";
    const a = ACTIVITES_CA[act] || null;
    const m = arrondi(montant);
    lignes.push({
      nom, site, activite: act || "", libelle: a?.libelle || "Activité à préciser", centre: a?.centre || "AUTRES", mode: a?.mode || "",
      montant: m, partLs: arrondi(st ? m * PART_LS_SOUS_TRAITANT : m), sousTraitant: st, source, calcul, manque: !!manque, type: fiche?.type || type || "",
    });
  };
  for (const v of vehicules) {
    const fiche = ficheDe(v, idx);
    const k = fiche ? norm(fiche.nom) : norm(v.nom);
    if (!k || vus.has(k)) continue;
    vus.add(k);
    // Véhicule de service des superviseurs (21/12/2026) : pas de chiffre d'affaires
    if (estVehiculeSuperviseur(v.nom) || estVehiculeSuperviseur(fiche?.nom)) continue;
    const site = siteActuel(v.site) || v.site;
    const st = sousTraitantDe(v, fiche);
    const r = reel.get(k);
    if (r) { ajouter({ nom: r.nom, site, act: r.act, fiche, sousTraitant: st, montant: r.montant, source: "bon", calcul: r.details.join(" + "), manque: r.manque, type: v.type }); continue; }
    const act = activiteVehicule(v, site, fiche);
    const a = ACTIVITES_CA[act];
    if (!a) { nonChiffres.push({ nom: fiche?.nom || v.nom, site, raison: "Activité inconnue pour ce site : à saisir dans un convoi (voyage, tonnage…)" }); continue; }
    const parVehicule = !!(ENGINS_CA[act] || /porte_char/.test(act) || act === "olodio_citerne");
    const t = tarifActivite(act, site, cfg, { parVehicule });
    if (a.mode === "tonne") {
      if (!a.tonnesJour) { nonChiffres.push({ nom: fiche?.nom || v.nom, site, raison: `${a.libelle} : tonnage à saisir (pas de moyenne)` }); continue; }
      ajouter({ nom: fiche?.nom || v.nom, site, act, fiche, type: v.type, sousTraitant: st, montant: a.tonnesJour * t.tarif, source: "moyenne",
        calcul: `${String(a.tonnesJour).replace(".", ",")} t (moyenne d'un camion par jour) × ${t.tarif.toLocaleString("fr-FR")} F` });
    } else if (a.mode === "jour") {
      ajouter({ nom: fiche?.nom || v.nom, site, act, fiche, type: v.type, sousTraitant: st, montant: t.tarif, source: "moyenne", calcul: `1 jour × ${t.tarif.toLocaleString("fr-FR")} F` });
    } else {
      nonChiffres.push({ nom: fiche?.nom || v.nom, site, raison: `${a.libelle} : nombre de voyages à saisir dans un convoi` });
    }
  }
  // Convois chiffrés d'un véhicule qui n'apparaît pas dans la liste du jour
  for (const [k, r] of reel) if (!vus.has(k)) { vus.add(k); ajouter({ nom: r.nom, site: r.site, act: r.act, fiche: r.fiche, sousTraitant: sousTraitantDe({ nom: r.nom }, r.fiche), montant: r.montant, source: "bon", calcul: r.details.join(" + "), manque: r.manque }); }

  lignes.sort((a, b) => a.site.localeCompare(b.site) || b.montant - a.montant || a.nom.localeCompare(b.nom));
  const parSite = {}; const parCentre = {};
  for (const l of lignes) {
    const s = (parSite[l.site] ||= { ca: 0, partLs: 0, vehicules: 0, moyennes: 0, bons: 0 });
    s.ca += l.montant; s.partLs += l.partLs; s.vehicules++; if (l.source === "bon") s.bons++; else s.moyennes++;
    const c = (parCentre[l.centre] ||= { ca: 0, partLs: 0 });
    c.ca += l.montant; c.partLs += l.partLs;
  }
  const total = lignes.reduce((s, l) => s + l.montant, 0);
  const partLs = lignes.reduce((s, l) => s + l.partLs, 0);
  return { total, partLs, partSousTraitants: total - partLs, lignes, nonChiffres, parSite, parCentre, viaBons: lignes.filter((l) => l.source === "bon").length, viaMoyennes: lignes.filter((l) => l.source === "moyenne").length };
}

const joursDuMois = (mois) => { const [a, m] = mois.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
/** CA prévu (budget) d'une journée, par centre : budget du mois ÷ nombre de jours du mois ; null si le mois n'a pas de budget */
export function caPrevuJour(date, parCentre = {}) {
  const mois = String(date || "").slice(0, 7);
  const b = BUDGET_CA[mois];
  if (!b) return null;
  const n = joursDuMois(mois);
  const centres = Object.entries(b).map(([centre, [p100, p70]]) => ({
    centre, libelle: LIBELLES_CENTRES[centre] || centre, prevu100: arrondi(p100 / n), prevu70: arrondi(p70 / n), estime: arrondi(parCentre[centre]?.ca || 0),
  }));
  if (parCentre.AUTRES?.ca) centres.push({ centre: "AUTRES", libelle: LIBELLES_CENTRES.AUTRES, prevu100: 0, prevu70: 0, estime: arrondi(parCentre.AUTRES.ca) });
  const total100 = centres.reduce((s, c) => s + c.prevu100, 0);
  const total70 = centres.reduce((s, c) => s + c.prevu70, 0);
  return { mois, jours: n, centres, total100, total70 };
}
