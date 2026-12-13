// =============================================================
// « Mon site » du Pointage (Mme SOULAMA, 13/12/2026 : « quand le superviseur sélectionne son site, il doit avoir la vue des
// chauffeurs, opérateurs ou toute personne qui a pointé sur son site ; ceux qui ont pointé, ceux qui n'ont pas pointé »).
// Personnes attendues sur le site = case du planning du jour (relevé du Drive ou RH), sinon entrée RH (site de la fiche du
// planning), sinon affectation active des Opérations. Logique pure, partagée par l'écran et les tests.
// =============================================================
import { ficheIndex, clePlanning, cleSansOrdre } from "../planning/index.js";
import { memeSite, siteEntree } from "../planning/entrees.js";

const HORS_SITE = "Hors site";
const POINTEE = ["declaree", "validee", "retournee"];
/** La journée compte comme pointée (situation déclarée, même à confirmer ou retournée) */
export const aPointeLe = (j) => !!j && !!j.situation && POINTEE.includes(j.etat);

/**
 * Site où la personne est prévue ce jour-là, et pourquoi.
 * `cases` : Map clé du planning → { date: case } ; `affectations` : ops_affectations actives (type personne).
 */
export function sitePrevu({ nom, date, index, cases, affectations = [] }) {
  const fiche = ficheIndex(index, nom);
  const x = (fiche && cases?.get(clePlanning(fiche.nom))?.[date]) || cases?.get(clePlanning(nom))?.[date];
  // Une case reprise du pointage décrit ce qui a été pointé, pas ce qui est prévu
  if (x?.s && x.src !== "pointage" && x.s !== HORS_SITE) return { site: x.s, source: x.src === "drive" ? "Planning du Drive" : "Planning" };
  const entree = siteEntree(fiche);
  if (entree && entree !== HORS_SITE) return { site: entree, source: "Entrée RH" };
  const k = cleSansOrdre(nom);
  const a = affectations.find((y) => y && y.statut !== "clos" && y.type !== "vehicule" && y.contexte && y.contexte !== HORS_SITE && cleSansOrdre(y.nom || "") === k);
  if (a) return { site: a.contexte, source: "Opérations" };
  return null;
}

/**
 * Vue d'un site pour un jour : qui a pointé ici, qui est attendu ici et n'a pas pointé, qui est attendu ici mais a pointé
 * ailleurs, qui est en congé. Les personnes pointées ici sans être dans la liste du pointage sont ajoutées d'après leur journée.
 */
export function vueMonSite({ site, date, participants = [], jours = [], index = new Map(), cases = new Map(), affectations = [], enConge = [] }) {
  const parCle = new Map(jours.map((j) => [j.cle, j]));
  const conge = new Set(enConge);
  const pointes = []; const aPointer = []; const ailleurs = []; const conges = [];
  const vus = new Set();
  for (const m of participants) {
    vus.add(m.cle);
    const j = parCle.get(m.cle);
    const prevu = sitePrevu({ nom: m.nom, date, index, cases, affectations });
    const ici = !!prevu && memeSite(prevu.site, site);
    const ligne = { ...m, prevu };
    if (aPointeLe(j)) {
      if (memeSite(j.site, site)) pointes.push(ligne);
      else if (ici) ailleurs.push(ligne);
    } else if (ici) {
      if (conge.has(m.cle)) conges.push(ligne);
      else aPointer.push(ligne);
    }
  }
  // Pointés ici sans figurer dans la liste du pointage
  for (const j of jours) {
    if (vus.has(j.cle) || !aPointeLe(j) || !memeSite(j.site, site)) continue;
    pointes.push({ cle: j.cle, nom: j.nom, uid: j.uid || null, fonction: j.fonction || "", prevu: null });
  }
  const tri = (a, b) => String(a.nom).localeCompare(String(b.nom));
  pointes.sort((a, b) => (parCle.get(a.cle)?.etat === "validee") - (parCle.get(b.cle)?.etat === "validee") || tri(a, b));
  aPointer.sort(tri); ailleurs.sort(tri); conges.sort(tri);
  const confirmes = pointes.filter((m) => parCle.get(m.cle)?.etat === "validee").length;
  return {
    pointes, aPointer, ailleurs, conges,
    chiffres: { attendus: pointes.length + aPointer.length + ailleurs.length, pointes: pointes.length, confirmes, aConfirmer: pointes.length - confirmes, manquants: aPointer.length, ailleurs: ailleurs.length },
  };
}
