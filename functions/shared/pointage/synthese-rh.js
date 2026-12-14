// =============================================================
// Tableau de bord de la RH : situation du jour (Mme SOULAMA, 14/12/2026 : « combien de personnes sont en travail
// aujourd'hui ? combien en congé ? combien en repos ? filtrer par site ; combien n'ont pas encore pointé »).
// Une personne = une catégorie : d'après sa journée pointée (même à confirmer), sinon congé RH, sinon « pas encore pointé ».
// Le site est celui du pointage ; pour une personne pas pointée, celui où elle est prévue (planning, entrée RH, Opérations).
// =============================================================
import { aPointeLe, sitePrevu } from "./mon-site.js";
import { situationDe } from "./index.js";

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
      lignes.push({ ...base, categorie: categorieJournee(j), site: j.site || SANS_SITE, situation: situationDe(j.situation)?.court || j.situation, etat: j.etat, nuit: j.service === "nuit", vehicule: j.details?.vehicule || "" });
    } else {
      const prevu = sitePrevu({ nom: m.nom, date, index, cases, affectations });
      lignes.push({ ...base, categorie: conge.has(m.cle) ? "conge" : "nonPointe", site: prevu?.site || SANS_SITE, prevu: prevu?.source || "", situation: conge.has(m.cle) ? "Congé accordé par la RH" : "" });
    }
  }
  // Pointés sans figurer dans la liste attendue
  for (const j of jours) {
    if (vus.has(j.cle) || !aPointeLe(j)) continue;
    lignes.push({ cle: j.cle, nom: j.nom, fonction: j.fonction || "", categorie: categorieJournee(j), site: j.site || SANS_SITE, situation: situationDe(j.situation)?.court || j.situation, etat: j.etat, nuit: j.service === "nuit", vehicule: j.details?.vehicule || "" });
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
