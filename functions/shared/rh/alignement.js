// =====================================================================
// Fichier RH aligné sur le planning (demande de Mme SOULAMA du 12/12/2026 : « le fichier RH n'est pas à jour, il doit être
// aligné avec le planning du Drive, et ils continueront la suite »). Logique pure, sans Firebase :
//   - planAlignement : site actuel de chaque personne d'après le planning (dernière case connue, Drive ou pointage compris),
//     à recopier dans la liste du personnel et dans les dossiers RH ; personnes du planning absentes de la liste à ajouter ;
//     orthographes proches laissées à vérifier par la RH (rien n'est écrit pour elles).
//   - parcoursSites : les sites où le collaborateur a été, en périodes (pour l'historique de son dossier RH).
// =====================================================================
import { clePlanning, cleSansOrdre } from "../planning/index.js";
import { siteDuPersonnel, nomsProches } from "../caisse/personnel.js";

const texte = (s, max = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));
const memeSite = (a, b) => texte(siteDuPersonnel(a)).toUpperCase() === texte(siteDuPersonnel(b)).toUpperCase();

/** Cases du planning par clé : planning_lignes { cle, mois, j: { JJ: { c, s, e, src } } } → Map cle → [{ date, c, s, e, src }] */
export function casesParCle(lignes = []) {
  const m = new Map();
  for (const l of lignes) {
    if (!l?.cle || !/^\d{4}-\d{2}$/.test(String(l.mois || ""))) continue;
    const liste = m.get(l.cle) || [];
    for (const [jj, x] of Object.entries(l.j || {})) {
      if (!x || typeof x !== "object") continue;
      liste.push({ date: `${l.mois}-${String(jj).padStart(2, "0")}`, c: x.c || "", s: texte(x.s, 60), e: x.e || "", src: x.src || "rh" });
    }
    m.set(l.cle, liste);
  }
  for (const liste of m.values()) liste.sort((a, b) => a.date.localeCompare(b.date));
  return m;
}

/** Dernier site connu au planning (jusqu'à aujourd'hui) : { site, date, source } ou null */
export function dernierSite(cases = [], aujourdhui) {
  let r = null;
  for (const x of cases) {
    if (!x.s || !jourValide(x.date) || (aujourdhui && x.date > aujourdhui)) continue;
    if (!r || x.date >= r.date) r = { site: x.s, date: x.date, source: x.src || "rh" };
  }
  return r;
}

/** Catégorie de la liste du personnel d'après le poste du planning */
const CATEGORIE_DU_POSTE = {
  chauffeur: "CONDUITE POIDS LOURDS", maintenancier: "MAINTENANCE", superviseur: "DIRECTION DE SITE",
  bacheur: "MANUTENTION", administratif: "ADMINISTRATION",
};
export function categorieDepuisPoste(poste, fonction = "") {
  const f = texte(fonction).toUpperCase();
  if (/NIVELEUSE|PELLE|BULL|COMPACTEUR|CHARGEUSE|OPERATEUR|OPÉRATEUR|CONDUCTEUR D.?ENGIN/.test(f)) return "CONDUITE D'ENGINS";
  return CATEGORIE_DU_POSTE[poste] || (/CHAUFF/.test(f) ? "CONDUITE POIDS LOURDS" : /BACH|BÂCH|APPRENTI/.test(f) ? "MANUTENTION" : "AUTRES");
}

/**
 * Ce qu'il faut changer pour aligner le fichier RH sur le planning.
 * @param fiches     fiches du planning (planning/{clé} : nom, site, poste, fonction, retire)
 * @param cases      Map clé → cases (casesParCle)
 * @param personnel  liste du personnel (caisse_config/personnel)
 * @param salaries   dossiers RH (rh_salaries)
 * @param entrees    entrées RH actives : site de l'entrée (fiche du planning), jamais une case ni « Hors site »
 */
export function planAlignement({ fiches = [], cases = new Map(), personnel = [], salaries = [], aujourdhui, entrees = false } = {}) {
  const parMots = new Map(personnel.map((p) => [cleSansOrdre(p.nom), p]));
  const dossiers = new Map();
  for (const s of salaries) if (s?.statut !== "sorti" && s?.nom) dossiers.set(cleSansOrdre(s.nom), s);
  const out = { personnel: [], salaries: [], aAjouter: [], aVerifier: [] };
  const vus = new Set();
  for (const f of fiches) {
    if (!f?.nom || f.retire) continue;
    const k = cleSansOrdre(f.nom);
    if (!k || vus.has(k)) continue;
    vus.add(k);
    // Entrées RH actives (12/12/2026) : le site est celui où la RH a fait entrer la personne (vide après une sortie)
    const d = entrees ? (f.entree?.site ? { site: f.site, date: f.entree.at ? new Date(f.entree.at).toISOString().slice(0, 10) : "", source: "entree" } : null)
      : dernierSite(cases.get(clePlanning(f.nom)) || [], aujourdhui);
    const brut = texte(entrees ? f.site : d?.site || f.site, 60);
    const site = /^hors site$/i.test(brut) ? "" : brut;
    const p = parMots.get(k);
    if (!p) {
      const proches = nomsProches(f.nom, personnel);
      if (proches.length) out.aVerifier.push({ nom: texte(f.nom).toUpperCase(), proches: proches.map((x) => x.nom), site });
      else out.aAjouter.push({ nom: texte(f.nom).toUpperCase(), poste: texte(f.fonction || f.poste), categorie: categorieDepuisPoste(f.poste, f.fonction), site: siteDuPersonnel(site) });
    } else if (site && !memeSite(p.site, site)) {
      out.personnel.push({ nom: p.nom, avant: p.site || "", apres: siteDuPersonnel(site), date: d?.date || "", source: d?.source || "fiche" });
    }
    const s = dossiers.get(k);
    if (s && site && !memeSite(s.site, site)) {
      out.salaries.push({ matricule: s.matricule, nom: s.nom, avant: s.site || "", apres: siteDuPersonnel(site), date: d?.date || "", source: d?.source || "fiche" });
    }
  }
  return out;
}

/** Applique les sites et les ajouts à la liste du personnel (rien n'est retiré, rien d'autre n'est changé) */
export function personnelAligne(personnel = [], plan) {
  const sites = new Map((plan?.personnel || []).map((x) => [x.nom, x.apres]));
  const liste = personnel.map((p) => (sites.has(p.nom) ? { ...p, site: sites.get(p.nom) } : p));
  const noms = new Set(liste.map((p) => cleSansOrdre(p.nom)));
  for (const a of plan?.aAjouter || []) {
    if (noms.has(cleSansOrdre(a.nom))) continue;
    noms.add(cleSansOrdre(a.nom));
    liste.push({ nom: a.nom, poste: a.poste, categorie: a.categorie, site: a.site });
  }
  return liste;
}

const LIB_SOURCE = { drive: "Planning du Drive", pointage: "Pointage", rh: "Planning RH" };
const jourSuivant = (j) => new Date(Date.parse(`${j}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

/**
 * Parcours du collaborateur par site : un site par jour (journée pointée d'abord, sinon case du planning),
 * jours consécutifs sur le même site regroupés en une période. Plus récentes d'abord.
 */
export function parcoursSites({ cases = [], pointages = [], aujourdhui } = {}) {
  const jours = new Map();
  for (const x of cases) {
    if (!x.s || !jourValide(x.date) || (aujourdhui && x.date > aujourdhui)) continue;
    jours.set(x.date, { site: siteDuPersonnel(x.s), source: LIB_SOURCE[x.src] || LIB_SOURCE.rh });
  }
  for (const p of pointages) {
    if (!p?.site || !jourValide(p.date) || (aujourdhui && p.date > aujourdhui)) continue;
    jours.set(p.date, { site: siteDuPersonnel(p.site), source: LIB_SOURCE.pointage });
  }
  const dates = [...jours.keys()].sort();
  const periodes = [];
  for (const date of dates) {
    const { site, source } = jours.get(date);
    const der = periodes.at(-1);
    if (der && memeSite(der.site, site) && jourSuivant(der.au) === date) {
      der.au = date; der.jours += 1; if (!der.sources.includes(source)) der.sources.push(source);
    } else periodes.push({ site, du: date, au: date, jours: 1, sources: [source] });
  }
  const totaux = {};
  for (const p of periodes) totaux[p.site] = (totaux[p.site] || 0) + p.jours;
  return { periodes: periodes.reverse(), totaux: Object.entries(totaux).map(([site, jours]) => ({ site, jours })).sort((a, b) => b.jours - a.jours) };
}
