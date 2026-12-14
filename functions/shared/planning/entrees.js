// =============================================================
// Entrées et sorties de site par la RH (décision de Mme SOULAMA du 12/12/2026) : au quotidien, la RH ne modifie rien ;
// elle fait seulement entrer une personne sur un site, et l'en fait sortir. Chaque jour, les superviseurs saisissent
// (pointage, Opérations) et le fichier RH s'aligne. Tant que la RH n'a pas fait entrer une personne sur un site, le
// superviseur ne peut ni la pointer sur ce site, ni l'y affecter : une demande d'entrée part alors à la RH, et le
// coordinateur des Opérations est prévenu. La RH fait une entrée à chaque changement de site.
// L'entrée RH = le site de la fiche du planning (planning/{clé}.site), posé par la RH (inscription, changement de site,
// demande traitée). La règle s'applique à partir de `planning_config/config.entreesRH.depuis` (alignement initial).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { clePlanning, cleSansOrdre, ficheIndex } from "./index.js";
import { posteDepuisFonction } from "./depuis-pointage.js";
import { siteActuel, cleSite } from "../sites.js";
import { siteDuPersonnel } from "../caisse/personnel.js";

export const HORS_SITE = "Hors site";
/** Situations du pointage qui ne mettent pas la personne sur le site (pas d'entrée RH exigée) */
export const SITUATIONS_SANS_ENTREE = ["conge"];
export const SUITE_DEMANDE = "La demande est envoyée aux superviseurs du site et au coordinateur : dès qu'un superviseur fait l'entrée (Pointage > Entrées), c'est possible ; le coordinateur et la RH la valident ensuite.";

/** La règle s'applique (après l'alignement initial) */
export const entreesActives = (cfg) => Number(cfg?.entreesRH?.depuis) > 0;
const nomSite = (s) => {
  const x = String(s || "").trim();
  return x ? String(siteActuel(siteDuPersonnel(x)) || "").trim() : "";
};
export const memeSite = (a, b) => !!nomSite(a) && cleSite(nomSite(a)) === cleSite(nomSite(b));
/** Site où la RH a fait entrer la personne ("" : aucun, ou sortie faite) */
export const siteEntree = (fiche) => (fiche && !fiche.retire && fiche.site ? nomSite(fiche.site) : "");

export const messageSansEntree = (nom, site, actuel) =>
  `${nom} n'a pas d'entrée sur ${site}${actuel ? ` (il ou elle est entré(e) sur ${actuel})` : ""}. Il faut d'abord faire son entrée sur ce site.`;

/**
 * Contrôle d'une mise sur site (pointage, arrivée, affectation). null si permis ; sinon { nom, site, actuel, message }.
 * Permis : règle pas encore active, aucun site, « Hors site », congé, ou entrée RH sur ce site.
 */
export function controleEntree({ cfg, index, nom, site, situation }) {
  // Siège = administratif (14/12/2026) : les entrées de site ne concernent que les sites
  if (!entreesActives(cfg) || !site || memeSite(site, HORS_SITE) || memeSite(site, "Siège LS") || SITUATIONS_SANS_ENTREE.includes(situation)) return null;
  const actuel = siteEntree(ficheIndex(index, nom));
  if (actuel && memeSite(actuel, site)) return null;
  return { nom, site: nomSite(site), actuel, message: messageSansEntree(nom, nomSite(site), actuel) };
}

/** Identifiant d'une demande : une seule ouverte par personne et par site */
export const idDemandeEntree = (nom, site) => `${cleSansOrdre(nom).replace(/ /g, "_") || "X"}__${cleSite(nomSite(site)).replace(/[^a-z0-9]+/gi, "_") || "X"}`;

const jourDe = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString().slice(0, 10) : "");
const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));

/**
 * Alignement initial (12/12/2026 : « étant donné qu'elle n'est pas là, aligner tout ») : chaque personne active reçoit
 * une entrée RH sur son site actuel, pour que personne ne soit bloqué le lendemain.
 * Site actuel : la plus récente des sources datées (dernière case du planning, Drive ou pointage ; affectation des
 * Opérations), sinon le site de la fiche du planning, sinon celui de la liste du personnel. « Hors site » et les sites
 * inconnus ne comptent pas. Une fiche retirée par la RH n'est jamais réinscrite.
 * @returns { entrees: [{ cle, nom, site, source, date, action: inscrire | changer | confirmer, avant, poste }], sansSite: [nom], retires: [nom] }
 */
export function entreesInitiales({ fiches = [], cases = new Map(), personnel = [], affectations = [], pointages = [], sites = [], aujourdhui = "" } = {}) {
  const connus = new Map(sites.filter((s) => !memeSite(s, HORS_SITE)).map((s) => [cleSite(nomSite(s)), nomSite(s)]));
  const valide = (s) => connus.get(cleSite(nomSite(s))) || "";
  const affParMots = new Map();
  for (const a of affectations) {
    if (a?.statut === "actif" && !a.transit && a.nom && valide(a.contexte)) affParMots.set(cleSansOrdre(a.nom), a);
  }
  // Journées pointées (déclarées ou confirmées, même pas encore reprises dans le planning) : dernière par personne
  const pointeParMots = new Map();
  for (const j of pointages) {
    if (!j?.nom || !["declaree", "validee"].includes(j.etat) || !jourValide(j.date) || (aujourdhui && j.date > aujourdhui) || !valide(j.site)) continue;
    const k = cleSansOrdre(j.nom); const d = pointeParMots.get(k);
    if (!d || j.date > d.date || (j.date === d.date && j.etat === "validee")) pointeParMots.set(k, j);
  }
  const persoParMots = new Map(personnel.filter((p) => p?.nom).map((p) => [cleSansOrdre(p.nom), p]));
  const retires = new Set(); const vus = new Set(); const personnes = [];
  for (const f of fiches) {
    if (!f?.nom) continue;
    const k = cleSansOrdre(f.nom);
    if (f.retire) { if (!fiches.some((g) => !g.retire && cleSansOrdre(g.nom) === k)) retires.add(k); continue; }
    if (vus.has(k)) continue;
    vus.add(k); personnes.push({ nom: f.nom, fiche: f, perso: persoParMots.get(k) || null });
  }
  for (const p of personnel) {
    if (!p?.nom) continue;
    const k = cleSansOrdre(p.nom);
    if (vus.has(k) || retires.has(k)) continue;
    vus.add(k); personnes.push({ nom: p.nom, fiche: null, perso: p });
  }
  const out = { entrees: [], sansSite: [], retires: [...retires].map((k) => fiches.find((f) => cleSansOrdre(f.nom) === k)?.nom || k) };
  for (const { nom, fiche, perso } of personnes) {
    const k = cleSansOrdre(nom);
    let cas = null;
    for (const x of cases.get(clePlanning(nom)) || cases.get(fiche?.id) || []) {
      if (!jourValide(x.date) || (aujourdhui && x.date > aujourdhui) || !valide(x.s)) continue;
      if (!cas || x.date >= cas.date) cas = { site: valide(x.s), date: x.date, source: x.src === "drive" ? "Planning du Drive" : x.src === "pointage" ? "Pointage" : "Planning RH" };
    }
    const a = affParMots.get(k);
    // Une affectation active vaut à la date de sa dernière mise à jour (elle décrit la situation actuelle)
    const ops = a ? { site: valide(a.contexte), date: jourDe(a.majLe || a.depuis), source: "Opérations" } : null;
    const p = pointeParMots.get(k);
    const pointe = p ? { site: valide(p.site), date: p.date, source: p.etat === "validee" ? "Pointage" : "Pointage (à confirmer)" } : null;
    // À date égale : le pointage, puis le planning, puis les Opérations
    const rang = { pointe: 0, cas: 1, ops: 2 };
    const datees = [pointe && { ...pointe, r: rang.pointe }, cas && { ...cas, r: rang.cas }, ops && { ...ops, r: rang.ops }].filter(Boolean)
      .sort((x, y) => (y.date || "").localeCompare(x.date || "") || x.r - y.r);
    const choix = datees[0]
      || (valide(fiche?.site) ? { site: valide(fiche.site), date: "", source: "Fiche du planning" } : null)
      || (valide(perso?.site) ? { site: valide(perso.site), date: "", source: "Liste du personnel" } : null);
    if (!choix) { out.sansSite.push(nom); continue; }
    const avant = siteEntree(fiche);
    out.entrees.push({
      cle: fiche?.id || clePlanning(nom), nom: String(fiche?.nom || nom).toUpperCase(), site: choix.site, source: choix.source, date: choix.date,
      action: !fiche ? "inscrire" : avant && memeSite(avant, choix.site) ? "confirmer" : "changer", avant,
      poste: fiche?.poste || posteDepuisFonction(`${perso?.categorie || ""} ${perso?.poste || ""}`),
    });
  }
  out.entrees.sort((x, y) => x.site.localeCompare(y.site) || x.nom.localeCompare(y.nom));
  out.sansSite.sort();
  return out;
}

/** Résumé chiffré de l'alignement initial */
export const resumeEntrees = (plan) => ({
  personnes: plan.entrees.length,
  inscrire: plan.entrees.filter((e) => e.action === "inscrire").length,
  changer: plan.entrees.filter((e) => e.action === "changer").length,
  confirmer: plan.entrees.filter((e) => e.action === "confirmer").length,
  sansSite: plan.sansSite.length,
  parSite: Object.entries(plan.entrees.reduce((m, e) => ({ ...m, [e.site]: (m[e.site] || 0) + 1 }), {})).map(([site, n]) => ({ site, n })).sort((a, b) => b.n - a.n),
});

/**
 * Écarts entre les entrées sur site (fiches du planning) et les affectations actives des Opérations (13/12/2026 :
 * « synchroniser toutes les informations »). Une personne en route (transit) est laissée de côté.
 * @returns { affecter: [{ nom, site, avant }], sansEntree: [{ nom, site }] } — sansEntree : affectée dans les
 *   Opérations sur un site sans entrée (signalé, jamais retiré d'office)
 */
export function ecartsEntreesOps({ fiches = [], affectations = [] } = {}) {
  const affParMots = new Map();
  for (const a of affectations) if (a?.type === "personne" && a.statut === "actif" && a.nom) affParMots.set(cleSansOrdre(a.nom), a);
  const vus = new Set();
  const out = { affecter: [], sansEntree: [] };
  for (const f of fiches) {
    if (!f?.nom || f.retire) continue;
    const k = cleSansOrdre(f.nom);
    if (vus.has(k)) continue;
    vus.add(k);
    const site = siteEntree(f);
    const a = affParMots.get(k);
    if (a?.transit) continue;
    if (site && !memeSite(site, HORS_SITE)) {
      if (!a || !memeSite(a.contexte, site)) out.affecter.push({ nom: f.nom, site, avant: a?.contexte || "" });
    } else if (a && !memeSite(a.contexte, HORS_SITE)) out.sansEntree.push({ nom: f.nom, site: a.contexte });
  }
  for (const [k, a] of affParMots) {
    if (!vus.has(k) && !a.transit && !memeSite(a.contexte, HORS_SITE)) out.sansEntree.push({ nom: a.nom, site: a.contexte });
  }
  out.affecter.sort((x, y) => x.site.localeCompare(y.site) || x.nom.localeCompare(y.nom));
  out.sansEntree.sort((x, y) => x.site.localeCompare(y.site) || x.nom.localeCompare(y.nom));
  return out;
}
