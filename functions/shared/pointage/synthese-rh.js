// =============================================================
// Tableau de bord de la RH : situation du jour (Mme SOULAMA, 14/12/2026 : « combien de personnes sont en travail
// aujourd'hui ? combien en congé ? combien en repos ? filtrer par site ; combien n'ont pas encore pointé »).
// Une personne = une catégorie : d'après sa journée pointée (même à confirmer), sinon congé RH, sinon « pas encore pointé ».
// Le site est celui du pointage ; pour une personne pas pointée, celui où elle est prévue (planning, entrée RH, Opérations).
// =============================================================
import { aPointeLe, sitePrevu } from "./mon-site.js";
import { situationDe, estSurPlace } from "./index.js";

export const CATEGORIES_JOUR = [
  { k: "travail", libelle: "Au travail" },
  { k: "repos", libelle: "En repos" },
  { k: "conge", libelle: "En congé" },
  { k: "malade", libelle: "Malades" },
  { k: "autre", libelle: "Mission, autre" },
  { k: "nonPointe", libelle: "Pas encore pointé" },
];
export const SANS_SITE = "Site non connu";
const TRAVAIL = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"];

/** Catégorie d'une journée pointée */
export function categorieJournee(j) {
  if (TRAVAIL.includes(j?.situation)) return "travail";
  if (j?.situation === "repos") return "repos";
  if (j?.situation === "conge") return "conge";
  if (j?.situation === "malade") return "malade";
  return "autre";
}

/**
 * Situation du jour de tout le personnel attendu : { lignes, compte, parSite, sites }.
 * `enConge` : clés des personnes en congé accordé par la RH ce jour-là.
 */
export function syntheseJourRH({ date, participants = [], jours = [], enConge = [], index = new Map(), cases = new Map(), affectations = [] }) {
  const parCle = new Map(jours.map((j) => [j.cle, j]));
  const conge = new Set(enConge);
  const lignes = [];
  const vus = new Set();
  for (const m of participants) {
    vus.add(m.cle);
    const j = parCle.get(m.cle);
    const base = { cle: m.cle, nom: m.nom, fonction: m.fonction || "" };
    if (aPointeLe(j)) {
      lignes.push({ ...base, categorie: categorieJournee(j), site: j.site || SANS_SITE, situation: situationDe(j.situation)?.court || j.situation, etat: j.etat, nuit: j.service === "nuit", vehicule: j.details?.vehicule || "", surPlace: estSurPlace(j) });
    } else {
      const prevu = sitePrevu({ nom: m.nom, date, index, cases, affectations });
      lignes.push({ ...base, categorie: conge.has(m.cle) ? "conge" : "nonPointe", site: prevu?.site || SANS_SITE, prevu: prevu?.source || "", situation: conge.has(m.cle) ? "Congé accordé par la RH" : "" });
    }
  }
  // Pointés sans figurer dans la liste attendue
  for (const j of jours) {
    if (vus.has(j.cle) || !aPointeLe(j)) continue;
    lignes.push({ cle: j.cle, nom: j.nom, fonction: j.fonction || "", categorie: categorieJournee(j), site: j.site || SANS_SITE, situation: situationDe(j.situation)?.court || j.situation, etat: j.etat, nuit: j.service === "nuit", vehicule: j.details?.vehicule || "", surPlace: estSurPlace(j) });
  }
  lignes.sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
  return { lignes, ...comptesJour(lignes) };
}

const vide = () => Object.fromEntries([...CATEGORIES_JOUR.map((c) => [c.k, 0]), ["total", 0]]);
/** Compteurs d'une liste (et par site) : utilisés aussi pour un filtre de site à l'écran */
export function comptesJour(lignes = []) {
  const compte = vide();
  const parSite = {};
  for (const l of lignes) {
    compte[l.categorie] += 1; compte.total += 1;
    const s = (parSite[l.site] ||= vide());
    s[l.categorie] += 1; s.total += 1;
  }
  const sites = Object.keys(parSite).sort((a, b) => (a === SANS_SITE) - (b === SANS_SITE) || a.localeCompare(b));
  return { compte, parSite, sites };
}

// ---------------------------------------------------------------- Rotation (Mme SOULAMA, 15/12/2026)
// « Voir les personnes sur le site, en repos, au travail, celles qui travaillent le plus et le moins » : jours travaillés
// sur les 30 derniers jours, d'après les journées pointées (déclarées ou confirmées) : travail, mission (1), demi-journée (0,5).
export const JOURS_ROTATION_RH = 30;
const cleMots = (nom) => String(nom || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");
/** Map (clé de la journée et nom sans ordre des mots) → jours travaillés entre `debut` et `fin` compris */
export function joursTravaillesRH(jours = [], debut, fin) {
  const parCle = new Map();
  const parNom = new Map();
  const vus = new Set();
  for (const j of jours) {
    if (!aPointeLe(j) || j.etat === "retournee" || j.date < debut || j.date > fin) continue;
    const travail = categorieJournee(j) === "travail" || j.situation === "mission";
    if (!travail) continue;
    const nom = cleMots(j.nom);
    const cle = `${nom || j.cle}|${j.date}`;
    if (vus.has(cle)) continue; // une seule journée par personne et par jour
    vus.add(cle);
    const part = j.situation === "demi_journee" ? 0.5 : 1;
    if (j.cle) parCle.set(j.cle, (parCle.get(j.cle) || 0) + part);
    if (nom) parNom.set(nom, (parNom.get(nom) || 0) + part);
  }
  return { parCle, parNom };
}
/** Ajoute `jours30` à chaque ligne de la synthèse du jour */
export function avecJoursTravailles(lignes = [], { parCle, parNom }) {
  return lignes.map((l) => ({ ...l, jours30: parCle.get(l.cle) ?? parNom.get(cleMots(l.nom)) ?? 0 }));
}
/** Classement de la rotation : `plus` (du plus au moins) ou `moins` (du moins au plus), à nombre égal par nom */
export function classerParJours(lignes = [], sens = "plus") {
  const f = sens === "moins" ? 1 : -1;
  return [...lignes].sort((a, b) => f * ((a.jours30 || 0) - (b.jours30 || 0)) || String(a.nom).localeCompare(String(b.nom)));
}
