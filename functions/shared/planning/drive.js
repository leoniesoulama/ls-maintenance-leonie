// =============================================================
// Reprise des plannings superviseur du Drive (demande de Mme SOULAMA du 12/12/2026) : « mettre à jour chaque planning à
// partir du dernier enregistrement des plannings du Drive de chaque site, camion, engin et personne ». Le Drive décrit les
// faits réels sur site : pour les jours et les personnes qu'il couvre, il l'emporte sur le pointage et sur ce que la RH
// avait prévu (gardé dans `prevu`) ; pour le reste, c'est la RH. Le dernier jour relevé donne aussi le site actuel de
// chaque camion, engin et personne (affectations des Opérations). Logique pure (aucune dépendance Firebase).
// =============================================================
import { clePlanning, cleSansOrdre, POSTES_PLANNING } from "./index.js";
import { CODES_GRILLE, estTravail } from "./grille.js";
import { prevuDe, posteDepuisFonction, caseDuDrive, caseDuPointage } from "./depuis-pointage.js";
import { similariteNoms } from "../rh/contrats.js";

export const SOURCE_DRIVE = { uid: "drive", nom: "Planning du Drive (reprise)" };
export const MAX_CASES_DRIVE = 6000;
/** Ration notée par le superviseur pour la journée (FCFA) : au plus ce montant, sinon ignorée */
export const MAX_RATION_DRIVE = 100000;
const ration = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 && n <= MAX_RATION_DRIVE ? n : 0; };
export const MAX_RESSOURCES_DRIVE = 800;
/** Ressemblance à partir de laquelle deux noms désignent la même personne (faute de frappe, mot en plus) */
export const SEUIL_MEME_NOM = 0.9;
/** Entre deux noms d'un même relevé du Drive (même nombre de mots, un mot identique) : faute de frappe probable */
export const SEUIL_FAUTE_DRIVE = 0.85;
/** En dessous de SEUIL_MEME_NOM mais au-dessus de ce seuil : nom à vérifier par la RH, jamais inscrit d'office */
export const SEUIL_A_VERIFIER = 0.8;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");
const nomPropre = (s) => texte(String(s || "").split(" (")[0], 80).toUpperCase();
export const plaque = (s) => String(s || "").toUpperCase().replace(/\s+/g, "").slice(0, 30);

/** Fichier de reprise (préparé à partir des classeurs du Drive) nettoyé ; les lignes incomplètes sont écartées */
export function nettoyerReprise(d = {}) {
  const cases = (Array.isArray(d.cases) ? d.cases : []).slice(0, MAX_CASES_DRIVE).map((x) => ({
    nom: nomPropre(x?.nom), date: date(x?.date), c: CODES_GRILLE[x?.c] ? x.c : "", s: texte(x?.s, 60), e: plaque(x?.e), n: texte(x?.n, 200), fonction: texte(x?.fonction, 60), r: ration(x?.r),
  })).filter((x) => x.nom && x.date && x.c && x.s);
  const personnes = (Array.isArray(d.personnes) ? d.personnes : []).slice(0, MAX_RESSOURCES_DRIVE).map((x) => ({
    nom: nomPropre(x?.nom), site: texte(x?.site, 60), date: date(x?.date), fonction: texte(x?.fonction, 60),
  })).filter((x) => x.nom && x.site && x.date);
  const vehicules = (Array.isArray(d.vehicules) ? d.vehicules : []).slice(0, MAX_RESSOURCES_DRIVE).map((x) => ({
    immat: plaque(x?.immat), libelle: texte(x?.libelle, 80), site: texte(x?.site, 60), date: date(x?.date), etat: texte(x?.etat, 40),
    sousTraitant: !!x?.sousTraitant, nature: x?.nature === "engin" ? "engin" : "camion",
  })).filter((x) => x.immat.length >= 3 && x.site && x.date);
  const fichiers = (Array.isArray(d.fichiers) ? d.fichiers : []).slice(0, 100).map((f) => ({
    fichier: texte(f?.fichier, 120), site: texte(f?.site, 60), du: date(f?.du), au: date(f?.au), jours: Number(f?.jours) || 0,
  }));
  return { source: texte(d.source, 300), cases, personnes, vehicules, fichiers, historique: d.historique === true };
}

const mots = (nom) => clePlanning(nom).split(" ").filter(Boolean);
/** Nom avec un numéro (« DOUMBIA SOULEYMANE 2 ») : homonyme d'une autre personne, rapproché seulement à l'identique */
const avecNumero = (nom) => /\d/.test(clePlanning(nom));
/** Même nombre de mots, au moins un mot identique, chaque mot proche d'un mot de l'autre nom (« FOUDAHAN » / « FOUNDANAHN ») */
function fauteDeFrappe(a, b) {
  if (a.length !== b.length || !a.some((w) => b.includes(w))) return false;
  const reste = [...b];
  for (const w of a) {
    const i = reste.findIndex((v) => v === w || similariteNoms(v, w) >= 0.75);
    if (i < 0) return false;
    reste.splice(i, 1);
  }
  return similariteNoms(a.join(" "), b.join(" ")) >= SEUIL_FAUTE_DRIVE;
}
/** Nom incomplet (un seul mot, ex. « FANGNIGUE ») : jamais rattaché ni inscrit d'office */
export const nomIncomplet = (nom) => mots(nom).length < 2;

/**
 * Noms du Drive écrits de plusieurs façons (« N'CHO NERESSE » / « N'CHO NERESSE YAVO », « COULIBALY FOUDAHAN » /
 * « COULIBALY FOUNDANAHN ») : Map nom → nom retenu (celui qui a le plus de mots, puis le plus fréquent).
 */
export function fusionnerNomsDrive(noms = []) {
  const freq = new Map();
  for (const n of noms) if (n && !nomIncomplet(n)) freq.set(n, (freq.get(n) || 0) + 1);
  const liste = [...freq.keys()].sort((a, b) => mots(b).length - mots(a).length || freq.get(b) - freq.get(a) || a.localeCompare(b));
  const retenu = new Map();
  for (const n of liste) {
    const m = new Set(mots(n));
    const chef = [...new Set(retenu.values())].find((r) => {
      const mr = mots(r);
      // Mêmes mots, ou tous ses mots dans le nom retenu (au moins deux), ou orthographe très proche (même nombre de mots)
      const inclus = m.size >= 2 && [...m].every((w) => mr.includes(w));
      if (cleSansOrdre(r) === cleSansOrdre(n)) return true;
      if (avecNumero(r) || avecNumero(n)) return false; // « DOUMBIA SOULEYMANE 2 » : homonyme, jamais rapproché
      return inclus || fauteDeFrappe(mr, [...m]);
    });
    retenu.set(n, chef || n);
  }
  return retenu;
}

/**
 * Personne de l'application pour un nom du Drive : fiche du planning (même nom ou mêmes mots), sinon liste du personnel ou
 * compte, sinon orthographe très proche d'un seul nom connu ; sinon le nom du Drive (inscription d'office). null : nom incomplet.
 * Nom inconnu mais proche (≥ 0,8) d'un nom connu : « a_verifier » (la RH rattache ; rien n'est écrit pour lui).
 * @returns {{ nom, via: "planning"|"personnel"|"proche"|"a_verifier"|"drive", fiche?, proches? }|null}
 */
export function resoudreNom(nom, { fiches = [], connus = [] } = {}) {
  if (!nom || nomIncomplet(nom)) return null;
  const k = clePlanning(nom); const ks = cleSansOrdre(nom);
  const f = fiches.filter((x) => clePlanning(x.nom) === k || x.id === k);
  if (f.length === 1) return { nom: f[0].nom, via: "planning", fiche: f[0] };
  const fs = fiches.filter((x) => cleSansOrdre(x.nom) === ks);
  if (fs.length === 1) return { nom: fs[0].nom, via: "planning", fiche: fs[0] };
  const c = [...new Set(connus.filter((x) => cleSansOrdre(x) === ks))];
  if (c.length === 1) return { nom: c[0], via: "personnel" };
  const proches = avecNumero(nom) ? [] : [...new Set([...fiches.map((x) => x.nom), ...connus])].filter((x) => !avecNumero(x) && similariteNoms(x, nom) >= SEUIL_MEME_NOM);
  if (proches.length === 1) {
    const fiche = fiches.find((x) => x.nom === proches[0]);
    return { nom: proches[0], via: "proche", ...(fiche ? { fiche } : {}) };
  }
  // Nom inconnu mais proche d'une personne connue : pas d'inscription d'office (doublon probable), la RH rattache
  const douteux = avecNumero(nom) ? [] : [...new Set([...fiches.map((x) => x.nom), ...connus])]
    .filter((x) => !avecNumero(x) && similariteNoms(x, nom) >= SEUIL_A_VERIFIER).sort((a, b) => similariteNoms(b, nom) - similariteNoms(a, nom)).slice(0, 3);
  if (douteux.length) return { nom: k, via: "a_verifier", proches: douteux };
  return { nom: k, via: "drive" };
}

/** Case de la grille relevée dans le Drive ; ce que la RH avait prévu ce jour-là reste dans `prevu` */
export function caseDrive(l, avant) {
  // Journée pointée et confirmée dans l'application : elle reste (correctif du 12/12/2026), le relevé du Drive est gardé à côté
  // `r` : ration notée par le superviseur ce jour-là (13/12/2026), gardée aussi quand le pointage confirmé l'emporte
  if (caseDuPointage(avant)) return { ...avant, drive: { c: l.c, s: l.s, ...(l.e && estTravail(l.c) ? { e: l.e } : {}), ...(l.r ? { r: l.r } : {}) } };
  const prevu = prevuDe(avant);
  return {
    c: l.c, s: l.s, n: l.n || `Planning du Drive : ${l.s}`, ...(l.e && estTravail(l.c) ? { e: l.e } : {}), ...(l.r ? { r: l.r } : {}), src: "drive",
    ...(prevu ? { prevu } : {}),
  };
}
const sansTrace = (x) => JSON.stringify({ ...x, par: undefined, at: undefined });

/**
 * Cases d'une personne après la reprise : { jours, ecrits }. Deux lignes le même jour (jour et nuit, deux fichiers) : le
 * poste de jour l'emporte, une case avec camion complète l'autre.
 */
export function appliquerDrive(jours = {}, lignes = []) {
  const parDate = new Map();
  for (const l of lignes) {
    const x = parDate.get(l.date);
    if (!x) { parDate.set(l.date, { ...l }); continue; }
    // Même personne deux fois le même jour (jour et nuit, deux classeurs) : une seule ration, la plus forte
    const garde = x.c === "N" && l.c === "J" ? { ...l, e: l.e || x.e } : { ...x, e: x.e || l.e };
    garde.r = Math.max(x.r || 0, l.r || 0);
    if (x.s !== l.s && garde.n && !garde.n.includes(l.s) && !garde.n.includes(x.s)) garde.n = `${garde.n} · aussi ${garde === x ? l.s : x.s}`;
    parDate.set(l.date, garde);
  }
  const r = { ...jours }; const ecrits = [];
  for (const [d, l] of parDate) {
    const x = caseDrive(l, r[d]);
    if (r[d] && sansTrace(r[d]) === sansTrace(x)) continue;
    r[d] = x; ecrits.push(d);
  }
  return { jours: r, ecrits: ecrits.sort() };
}

/** Inscription d'office d'une personne relevée dans le Drive : dernier site, poste d'après la fonction, début = premier jour */
export function inscriptionDepuisDrive(nom, lignes = []) {
  const l = [...lignes].sort((a, b) => a.date.localeCompare(b.date));
  if (!l.length) return null;
  const derniere = l[l.length - 1];
  const poste = posteDepuisFonction(l.map((x) => x.fonction).filter(Boolean).pop() || "chauffeur");
  return {
    nom, poste: POSTES_PLANNING[poste] ? poste : "chauffeur", site: derniere.s, debut: l[0].date, finPrevue: "", situation: "activite",
    note: "Inscrit(e) d'office : relevé(e) dans le planning superviseur du Drive", origine: "drive",
  };
}

/**
 * Affectation des Opérations à poser pour le dernier jour relevé : « garder » (déjà sur ce site), « ignorer » (raison :
 * information plus récente, convoi ou transit en cours) ou « poser » (ferme l'affectation actuelle s'il y en a une).
 */
export function decisionAffectation(active, cible) {
  // Ce qu'un superviseur a enregistré dans l'application le jour relevé ou après l'emporte sur le Drive (correctif du
  // 12/12/2026 : l'import avait remis en poste deux chauffeurs sortis en repos le jour même)
  const jourDe = (ms) => (Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)).toISOString().slice(0, 10) : "");
  const jourCible = jourDe(cible.depuis);
  if (!active) return { action: "poser" };
  if (active.statut !== "actif") {
    const sortie = jourDe(active.jusqu);
    if (sortie && jourCible && sortie >= jourCible) return { action: "ignorer", raison: `sorti(e) de ${active.contexte} le ${sortie.split("-").reverse().join("/")} dans l'application` };
    return { action: "poser" };
  }
  if (active.transit) return { action: "ignorer", raison: `en route vers ${active.contexte}` };
  if (active.contexte === cible.contexte) return { action: "garder" };
  if (Number(active.depuis) > cible.depuis || (active.origine !== "drive" && jourDe(active.depuis) && jourDe(active.depuis) >= jourCible)) {
    return { action: "ignorer", raison: `déjà à ${active.contexte} depuis une date plus récente` };
  }
  return { action: "poser" };
}

/** Le dernier enregistrement de chaque clé (le plus récent l'emporte ; à égalité, le dernier lu) */
export function derniers(liste = [], cle) {
  const m = new Map();
  for (const x of liste) { const k = cle(x); if (!k) continue; const y = m.get(k); if (!y || x.date >= y.date) m.set(k, x); }
  return [...m.values()];
}

/** Heure retenue pour un jour relevé : 8 h (heure d'Abidjan = UTC) */
export const instantDuJour = (d) => Date.parse(`${d}T08:00:00Z`);
export { caseDuDrive };
