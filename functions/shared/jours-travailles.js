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

import { cleSansOrdre } from "./planning/index.js";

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
    // Clôture du soir par le superviseur (16/12/2026) : demi-journée si son véhicule est confirmé en demi-journée
    const cl = p.cloture || null;
    const demi = p.situation === "demi_journee" || cl?.duree === "demi";
    jours.set(p.date, {
      date: p.date, valeur: demi ? 0.5 : 1, site: p.site || d.site || "", engin: d.vehicule || p.vehicule || "",
      libelle: `${LIBELLES_SITUATION[p.situation] || p.situation}${cl ? (cl.nonTravail ? ` · véhicule arrêté (${cl.nonTravail})` : cl.duree === "demi" ? " · demi-journée (superviseur)" : " · validé le soir par le superviseur") : ""}`,
      source: "pointage", statut: p.etat === "validee" ? "confirme" : "a_confirmer",
      nuit: p.service === "nuit", panne: !!p.soir?.panne, ...(cl ? { cloture: { duree: cl.duree, par: cl.par?.nom || "", nonTravail: cl.nonTravail || "" } } : {}),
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

// ---------------------------------------------------------------- Jours dus (RH, 16/12/2026)
// « Possibilité de consulter dans RH le nombre de jours travaillés sur le nombre de jours qu'il aurait dû travailler sur
//   cette période. Possibilité d'extraire tous les jours travaillés. »
// Jours dus = jours de la période (depuis son arrivée si elle est plus tardive, jusqu'à aujourd'hui) moins les jours de repos,
// de congé et de maladie (pointage, planning ou congé accordé par la RH). Un jour sans rien (ni pointage, ni planning)
// reste dû : « pas de pointage, pas de salaire ».
const CODES_NON_DUS = { R: "repos", C: "conges", P: "conges", MA: "maladie" };
const SITUATIONS_NON_DUES = { repos: "repos", conge: "conges", malade: "maladie" };
export const MAX_JOURS_PERIODE = 62;
const jourSuivant = (d) => new Date(Date.parse(`${d}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
export function datesEntre(debut, fin) {
  const out = [];
  if (!jourValide(debut) || !jourValide(fin) || debut > fin) return out;
  for (let d = debut; d <= fin && out.length < 400; d = jourSuivant(d)) out.push(d);
  return out;
}

/**
 * @param jours      jours travaillés (joursPersonne(...).jours)
 * @param conges     dates de congé accordé par la RH (Set ou tableau)
 * @param entree     premier jour connu de la personne (arrivée) : les jours d'avant ne sont pas dus
 */
export function joursDus({ jours = [], cases = [], pointages = [], conges = [], debut, fin, aujourdhui, entree = "" }) {
  const borneFin = aujourdhui && fin > aujourdhui ? aujourdhui : fin;
  const depart = entree && entree > debut ? entree : debut;
  const dates = datesEntre(depart, borneFin);
  const travail = new Map(jours.map((j) => [j.date, j]));
  const pointe = new Map();
  for (const p of pointages) if (p && p.etat !== "retournee" && !pointe.has(p.date)) pointe.set(p.date, p);
  const caseDu = new Map();
  for (const x of cases) if (x?.date) caseDu.set(x.date, x);
  const enConge = conges instanceof Set ? conges : new Set(conges);
  const r = { periode: dates.length, travailles: 0, nuit: 0, demi: 0, repos: 0, conges: 0, maladie: 0, nonPointes: [], dus: 0, taux: null };
  for (const d of dates) {
    const t = travail.get(d);
    if (t) { r.travailles += t.valeur; if (t.nuit) r.nuit += 1; if (t.valeur < 1) r.demi += 1; continue; }
    const raison = SITUATIONS_NON_DUES[pointe.get(d)?.situation] || CODES_NON_DUS[caseDu.get(d)?.c] || (enConge.has(d) ? "conges" : "");
    if (raison) r[raison] += 1; else r.nonPointes.push(d);
  }
  r.travailles = arrondi(r.travailles);
  r.dus = r.periode - r.repos - r.conges - r.maladie;
  r.taux = r.dus > 0 ? Math.round((r.travailles / r.dus) * 100) : null;
  return r;
}

/**
 * Jours travaillés et jours dus de tout le personnel sur une période (RH).
 * @param personnel  liste du personnel [{ nom, poste, categorie, site }]
 * @param pointages  journées pointage_jours de la période
 * @param cases      cases du planning (casesDesLignes) de la période, avec `nom`
 * @param fiches     fiches du planning [{ nom, debut, site, retire }]
 * @param conges     congés RH [{ agent, jours: [...] }] déjà retenus (accordés, maladie non annulée)
 * @returns { lignes: [{ nom, fonction, categorie, site, ...joursDus, jours: [[date, valeur, "J"|"N", "C"|"A", site, engin, libelle]] }] }
 */
export function joursPeriode({ personnel = [], pointages = [], cases = [], fiches = [], conges = [], debut, fin, aujourdhui }) {
  const gens = new Map();
  const ajouter = (nom, x = {}) => {
    const k = cleSansOrdre(nom);
    if (!k) return null;
    const g = gens.get(k) || { nom: String(nom).trim(), fonction: "", categorie: "", site: "", pointages: [], cases: [], conges: new Set(), entree: "" };
    for (const [c, v] of Object.entries(x)) if (v && !g[c]) g[c] = v;
    gens.set(k, g);
    return g;
  };
  for (const p of personnel) ajouter(p.nom, { fonction: p.poste || p.fonction || "", categorie: p.categorie || "", site: p.site || "" });
  for (const f of fiches) { if (f?.retire) continue; const g = ajouter(f.nom, { site: f.site || "" }); if (g && jourValide(f.debut) && (!g.entree || f.debut < g.entree)) g.entree = f.debut; }
  for (const p of pointages) { const g = ajouter(p.nom, { fonction: p.fonction || "" }); if (g) g.pointages.push(p); }
  for (const x of cases) { const g = ajouter(x.nom); if (g) g.cases.push(x); }
  for (const c of conges) { const g = gens.get(cleSansOrdre(c.agent)); if (g) for (const d of c.jours || []) g.conges.add(d); }
  const lignes = [];
  for (const g of gens.values()) {
    const { jours } = joursPersonne({ cases: g.cases, pointages: g.pointages, depuis: debut, aujourdhui: fin < aujourdhui ? fin : aujourdhui });
    const premier = [...g.pointages.map((p) => p.date), ...g.cases.map((x) => x.date)].filter(jourValide).sort()[0] || "";
    // Arrivée : la fiche du planning, sinon (personne hors liste du personnel) son premier jour connu dans la période
    const connu = personnel.some((p) => cleSansOrdre(p.nom) === cleSansOrdre(g.nom));
    const entree = g.entree || (connu ? "" : premier);
    const d = joursDus({ jours, cases: g.cases, pointages: g.pointages, conges: g.conges, debut, fin, aujourdhui, entree });
    const sites = new Map();
    for (const j of jours) if (j.site) sites.set(j.site, (sites.get(j.site) || 0) + j.valeur);
    const site = [...sites.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || g.site || "";
    lignes.push({
      nom: g.nom, fonction: g.fonction, categorie: g.categorie, site, ...d,
      jours: jours.slice().reverse().map((j) => [j.date, j.valeur, j.nuit ? "N" : "J", j.statut === "confirme" ? "C" : "A", j.site || "", j.engin || "", j.libelle || ""]),
    });
  }
  return { lignes: lignes.sort((a, b) => a.nom.localeCompare(b.nom)) };
}
