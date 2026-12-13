// =============================================================
// Jours travaillés (Mme SOULAMA, 13/12/2026 : « tous les dossiers des camions doivent avoir le nombre de jours qu'ils ont
// travaillé ; pareil pour les dossiers des chauffeurs, opérateurs ou salariés, avec la possibilité de consulter quand on
// clique dessus »). Logique pure, partagée par l'écran et le serveur. Rien n'est ressaisi : on lit ce qui existe déjà.
//
// Personne : un jour compte s'il est
//   - pointé au travail (en fonction avec camion, sans camion, mission, journée mixte ; demi-journée = 0,5 jour),
//     déclaré ou confirmé (un pointage retourné ne compte pas) ;
//   - sinon relevé au travail dans le planning du Drive (faits réels sur site) ou recopié du pointage confirmé.
//   Une case seulement prévue par la RH, sans pointage ni relevé du Drive, ne compte pas : elle est indiquée à part.
// Engin : un jour compte s'il est
//   - parti en convoi ou en journée de production (Opérations) ;
//   - pointé par un chauffeur sur cet engin (déclaré ou confirmé ; retourné : non) ;
//   - inscrit sur la case d'un chauffeur au travail dans le planning du Drive.
// Un même jour n'est jamais compté deux fois. Les jours à venir ne comptent pas.
// =============================================================

const SITUATIONS_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];
const LIBELLES_SITUATION = {
  en_fonction_camion: "En fonction avec camion / engin", sans_camion: "Sur site sans camion", mission: "Mission / déplacement",
  mixte: "Journée mixte", demi_journee: "Demi-journée",
};
const CODES_TRAVAIL = {
  J: "Poste de jour", N: "Poste de nuit", V: "En voyage / mission", M: "Maintenance / garage", B: "Base Abidjan / attente", F: "Formation",
};
export const MOIS_JOURS_TRAVAILLES = 12;

const plate = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));
const dansFenetre = (date, depuis, aujourdhui) => jourValide(date) && (!depuis || date >= depuis) && (!aujourdhui || date <= aujourdhui);

/** Premier jour de la fenêtre : il y a `mois` mois, au 1er du mois (ex. 13/12/2026, 12 mois → 01/01/2026) */
export function debutFenetre(aujourdhui, mois = MOIS_JOURS_TRAVAILLES) {
  const [a, m] = String(aujourdhui).slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - (mois - 1), 1));
  return d.toISOString().slice(0, 10);
}

/** Cases d'un document de mois du planning : [{ date, c, s, e, src, nom, cle }] */
export function casesDesLignes(lignes = []) {
  const out = [];
  for (const l of lignes) {
    if (!l || !/^\d{4}-\d{2}$/.test(String(l.mois || ""))) continue;
    for (const [jj, x] of Object.entries(l.j || {})) {
      if (!x || typeof x !== "object") continue;
      out.push({ date: `${l.mois}-${String(jj).padStart(2, "0")}`, c: x.c || "", s: x.s || "", e: x.e || "", src: x.src || "rh", nom: l.nom || "", cle: l.cle || "",
        // Ration notée par le superviseur dans le planning du Drive (gardée sous `drive` quand le pointage confirmé l'emporte)
        r: Number(x.r || x.drive?.r) || 0 });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Case constatée (Drive ou pointage confirmé), et non une simple prévision de la RH */
const caseConstatee = (x) => x.src === "drive" || x.src === "pointage";
const libelleCase = (x) => CODES_TRAVAIL[x.c] || x.c;
const sourceCase = (x) => (x.src === "drive" ? "drive" : "planning_pointage");

// ---------------------------------------------------------------- Personne
/**
 * @param cases      cases du planning de la personne (casesDesLignes)
 * @param pointages  journées pointage_jours de la personne
 * @returns { jours: [{ date, valeur, site, engin, libelle, source, statut, nuit }], prevus: [{ date, site, libelle }] }
 */
export function joursPersonne({ cases = [], pointages = [], depuis = "", aujourdhui = "" } = {}) {
  const jours = new Map();
  const rationDu = new Map();
  for (const x of cases) if (x.r > 0 && dansFenetre(x.date, depuis, aujourdhui)) rationDu.set(x.date, Math.max(rationDu.get(x.date) || 0, x.r));
  const pointes = new Set();
  for (const p of pointages) {
    if (!p || !dansFenetre(p.date, depuis, aujourdhui)) continue;
    pointes.add(p.date);
    if (p.etat === "retournee" || !SITUATIONS_TRAVAIL.includes(p.situation)) continue;
    const d = p.details || {};
    const prec = jours.get(p.date);
    if (prec && prec.statut === "confirme" && p.etat !== "validee") continue;
    jours.set(p.date, {
      date: p.date, valeur: p.situation === "demi_journee" ? 0.5 : 1, site: p.site || d.site || "", engin: d.vehicule || p.vehicule || "",
      libelle: LIBELLES_SITUATION[p.situation] || p.situation, source: "pointage", statut: p.etat === "validee" ? "confirme" : "a_confirmer",
      nuit: p.service === "nuit", panne: !!p.soir?.panne,
    });
  }
  const prevus = [];
  for (const x of cases) {
    if (!dansFenetre(x.date, depuis, aujourdhui) || !CODES_TRAVAIL[x.c]) continue;
    if (jours.has(x.date) || pointes.has(x.date)) continue;
    if (!caseConstatee(x)) { prevus.push({ date: x.date, site: x.s || "", libelle: libelleCase(x) }); continue; }
    jours.set(x.date, { date: x.date, valeur: 1, site: x.s || "", engin: x.e || "", libelle: libelleCase(x), source: sourceCase(x), statut: "confirme", nuit: x.c === "N", panne: false });
  }
  for (const j of jours.values()) if (rationDu.has(j.date)) j.ration = rationDu.get(j.date);
  return { jours: [...jours.values()].sort((a, b) => b.date.localeCompare(a.date)), prevus: prevus.sort((a, b) => b.date.localeCompare(a.date)) };
}

// ---------------------------------------------------------------- Engin
/** Cases du planning où un chauffeur est au travail sur cet engin (Drive ou pointage confirmé) */
export function casesEngin(cases = [], cles) {
  return cases.filter((x) => x.e && cles.has(plate(x.e)) && CODES_TRAVAIL[x.c] && caseConstatee(x));
}

/**
 * @param conduite lignes de conduite de l'engin (conduiteEngin : convois, journées de production, pointages)
 * @param cases    cases du planning sur cet engin (casesEngin)
 * @returns { jours: [{ date, valeur, site, conducteurs, sources, statut, km }] }
 */
export function joursEngin({ conduite = [], cases = [], depuis = "", aujourdhui = "" } = {}) {
  const jours = new Map();
  const ajouter = (date, { site, nom, source, confirme, km }) => {
    if (!dansFenetre(date, depuis, aujourdhui)) return;
    const j = jours.get(date) || { date, valeur: 1, site: "", conducteurs: [], sources: [], statut: "a_confirmer", km: null };
    if (site && !j.site) j.site = site;
    if (nom && nom !== "—" && !j.conducteurs.some((n) => plate(n) === plate(nom))) j.conducteurs.push(nom);
    if (!j.sources.includes(source)) j.sources.push(source);
    if (confirme) j.statut = "confirme";
    if (km != null && Number.isFinite(Number(km))) j.km = (j.km || 0) + Number(km);
    jours.set(date, j);
  };
  for (const l of conduite) {
    if (l.statut === "retournee") continue;
    ajouter(l.date, { site: l.site, nom: l.nom, source: l.source === "pointage" ? "pointage" : l.source, confirme: l.statut !== "a_confirmer", km: l.km });
  }
  for (const x of cases) ajouter(x.date, { site: x.s, nom: x.nom, source: sourceCase(x), confirme: true, km: null });
  return { jours: [...jours.values()].sort((a, b) => b.date.localeCompare(a.date)) };
}

// ---------------------------------------------------------------- Totaux
const arrondi = (n) => Math.round(n * 10) / 10;
/** Total, confirmés, à confirmer, par mois (avec les jours du mois) et par site */
export function totauxJours(jours = []) {
  const mois = new Map();
  const sites = new Map();
  let total = 0; let confirmes = 0; let demi = 0; let rations = 0;
  for (const j of jours) {
    total += j.valeur; if (j.statut === "confirme") confirmes += j.valeur; if (j.valeur < 1) demi++; rations += j.ration || 0;
    const m = j.date.slice(0, 7);
    const x = mois.get(m) || { mois: m, jours: 0, confirmes: 0, rations: 0, liste: [] };
    x.jours += j.valeur; if (j.statut === "confirme") x.confirmes += j.valeur; x.rations += j.ration || 0; x.liste.push(j);
    mois.set(m, x);
    const s = j.site || "Site non précisé";
    sites.set(s, (sites.get(s) || 0) + j.valeur);
  }
  return {
    total: arrondi(total), confirmes: arrondi(confirmes), aConfirmer: arrondi(total - confirmes), demi, rations,
    mois: [...mois.values()].map((x) => ({ ...x, jours: arrondi(x.jours), confirmes: arrondi(x.confirmes) })).sort((a, b) => b.mois.localeCompare(a.mois)),
    sites: [...sites.entries()].map(([site, n]) => ({ site, jours: arrondi(n) })).sort((a, b) => b.jours - a.jours),
  };
}
/** Jours du mois en cours */
export const joursDuMois = (jours = [], mois) => arrondi(jours.filter((j) => j.date.startsWith(mois)).reduce((s, j) => s + j.valeur, 0));

export const LIBELLES_SOURCE = {
  pointage: "Pointage", drive: "Planning du Drive", planning_pointage: "Planning (pointage confirmé)", convoi: "Convoi", journee: "Journée de production",
};
