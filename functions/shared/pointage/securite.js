/**
 * Questions de sécurité HSE avant départ (Mme SOULAMA, 20/12/2026 : « et les questions au niveau sécurité HSE avant départ » ;
 * réponses : au pointage du matin, chaque jour ; un « non » à un point grave PRÉVIENT seulement, il ne bloque pas).
 * Chaque jour, la personne qui pointe « En fonction avec camion / engin » répond, avant d'enregistrer son pointage, à deux
 * séries de questions : elle-même (repos, alcool et médicaments, santé, ÉPI, briefing) et son camion (freins, direction,
 * pneus, feux…). Une réponse « Non » à un point grave (freins, direction, pneus, repos, alcool, santé) prévient tout de suite
 * le HSE, les superviseurs du site et, pour le camion, la Maintenance ; les autres « Non » vont dans la synthèse du soir.
 * Chaque question est posée pour que « Oui » veuille dire « tout va bien ».
 */
import { estSiege } from "./index.js";

/** Première journée où les questions sont posées (lendemain de la mise en ligne) */
export const DEBUT_SECURITE = "2026-12-21";

export const QUESTIONS_CHAUFFEUR = [
  { cle: "repos", libelle: "Je me suis bien reposé (au moins 10 heures depuis mon dernier service)", grave: true },
  { cle: "alcool", libelle: "Je n'ai pris ni alcool, ni drogue, ni médicament qui endort", grave: true },
  { cle: "sante", libelle: "Je me sens en bonne santé pour conduire", grave: true },
  { cle: "epi", libelle: "Je porte mes ÉPI (casque, chaussures de sécurité, gilet)", grave: false },
  { cle: "briefing", libelle: "J'ai reçu le briefing sécurité du jour", grave: false },
];

export const QUESTIONS_CAMION = [
  { cle: "freins", libelle: "Les freins fonctionnent bien (essai fait)", grave: true },
  { cle: "direction", libelle: "La direction est normale (pas de jeu, pas de bruit)", grave: true },
  { cle: "pneus", libelle: "Les pneus et les écrous sont en bon état", grave: true },
  { cle: "feux", libelle: "Les feux, les clignotants et le gyrophare marchent", grave: false },
  { cle: "recul", libelle: "Le klaxon et l'avertisseur de recul marchent", grave: false },
  { cle: "ceinture", libelle: "La ceinture de sécurité fonctionne", grave: false },
  { cle: "extincteur", libelle: "L'extincteur est à bord et plombé", grave: false },
  { cle: "fuites", libelle: "Pas de fuite (huile, gasoil, eau) sous le camion", grave: false },
  { cle: "retro", libelle: "Les rétroviseurs et le pare-brise sont en bon état", grave: false },
  { cle: "chargement", libelle: "Le chargement est bien arrimé ou bâché", grave: false, pasConcerne: true },
];

export const TOUTES_QUESTIONS = [
  ...QUESTIONS_CHAUFFEUR.map((q) => ({ ...q, groupe: "chauffeur" })),
  ...QUESTIONS_CAMION.map((q) => ({ ...q, groupe: "camion" })),
];

export const REPONSES_SECURITE = {
  oui: { libelle: "Oui", court: "Oui" },
  non: { libelle: "Non", court: "Non" },
  nc: { libelle: "Pas concerné", court: "Pas concerné" },
};

export const MESSAGE_SECURITE = "Répondez d'abord aux questions de sécurité avant départ (vous et votre camion).";

export const idSecurite = (date, cle) => `${date}_${String(cle || "").replace(/[/]/g, "_")}`;

/** Les questions sont posées chaque jour à qui pointe avec un camion ou un engin, le jour même, pas pour un second service */
export function securiteConcernee({ situation, site, passe = false, second = false, date = "" } = {}) {
  if (passe || second) return false;
  if (date && date < DEBUT_SECURITE) return false;
  if (situation !== "en_fonction_camion") return false;
  return !estSiege(site);
}

/** Réponses propres : une réponse pour chaque question ; « Pas concerné » seulement là où c'est prévu */
export function nettoyerReponsesSecurite(d = {}) {
  const src = d && typeof d === "object" ? d.reponses || {} : {};
  const reponses = {};
  const manque = [];
  for (const q of TOUTES_QUESTIONS) {
    const r = String(src[q.cle] || "");
    if (r === "oui" || r === "non" || (r === "nc" && q.pasConcerne)) reponses[q.cle] = r;
    else manque.push(q.libelle);
  }
  if (manque.length) return { erreur: `${MESSAGE_SECURITE} Il manque ${manque.length} réponse(s).` };
  return { v: { reponses, note: String(d.note || "").trim().slice(0, 300) } };
}

/** Points répondus « Non » : graves d'abord, puis les autres, chacun avec son groupe */
export function pointsNon(reponses = {}) {
  const non = TOUTES_QUESTIONS.filter((q) => reponses[q.cle] === "non");
  return {
    graves: non.filter((q) => q.grave).map(({ cle, libelle, groupe }) => ({ cle, libelle, groupe })),
    autres: non.filter((q) => !q.grave).map(({ cle, libelle, groupe }) => ({ cle, libelle, groupe })),
  };
}

/** Résumé court pour la journée et l'Équipe du jour */
export function resumeSecurite(reponses = {}) {
  const p = pointsNon(reponses);
  return {
    ok: !p.graves.length && !p.autres.length,
    graves: p.graves.map((x) => x.cle),
    autres: p.autres.map((x) => x.cle),
    camion: [...p.graves, ...p.autres].some((x) => x.groupe === "camion"),
  };
}

export const libelleQuestion = (cle) => TOUTES_QUESTIONS.find((q) => q.cle === cle)?.libelle || cle;

/** Texte de l'alerte immédiate (points graves) */
export function messageAlerteGrave({ nom, site, vehicule, graves = [], note = "" }) {
  const pts = graves.map((g) => g.libelle).join(" ; ");
  return {
    titre: `⚠️ Sécurité avant départ : ${vehicule || nom}`,
    corps: `${nom}${site ? ` · ${site}` : ""}${vehicule ? ` · ${vehicule}` : ""} a répondu NON : ${pts}.${note ? ` Précision : ${note}.` : ""} Le pointage n'est pas bloqué : décidez si le départ peut se faire.`,
  };
}

/** Synthèse du jour (HSE, Direction) à partir des réponses enregistrées */
export function syntheseSecurite(docs = []) {
  const parSite = {};
  const parQuestion = Object.fromEntries(TOUTES_QUESTIONS.map((q) => [q.cle, 0]));
  let graves = 0;
  let avecNon = 0;
  for (const d of docs) {
    const r = d.reponses || {};
    const site = d.site || "Sans site";
    parSite[site] ||= { reponses: 0, graves: 0, autres: 0 };
    parSite[site].reponses += 1;
    const p = pointsNon(r);
    if (p.graves.length) { graves += 1; parSite[site].graves += 1; }
    if (p.graves.length || p.autres.length) avecNon += 1;
    if (!p.graves.length && p.autres.length) parSite[site].autres += 1;
    for (const q of TOUTES_QUESTIONS) if (r[q.cle] === "non") parQuestion[q.cle] += 1;
  }
  return { reponses: docs.length, graves, avecNon, parSite, parQuestion };
}

// ---------------------------------------------------------------- Freinage (Mme SOULAMA, 20/12/2026)
// « Freinage : alerte aux Opérations, à SOULAMA et à la Maintenance ; demander chaque jour à la Maintenance du site, à
// Boris et à Loïc si c'est réparé ou pas ; si oui, demander au chauffeur pour confirmation ; s'il dit non, renvoyer aux
// personnes concernées. » Un « Non » aux freins ouvre (ou complète) un ticket de panne marqué `freinage` ; le camion n'est
// pas bloqué (panne qui laisse travailler). Chaque matin, la question « réparé ? » est posée tant que le ticket est ouvert.
// 20/12/2026 (réponse « Oui ») : même suivi pour la direction et les pneus et écrous. Le champ du ticket garde le nom
// `freinage` ; `freinage.points` dit quels points sont en cause (anciens tickets sans `points` = freins).
export const POINTS_SUIVIS = { freins: "Freinage", direction: "Direction", pneus: "Pneus et écrous" };
export const pointsSuivis = (reponses = {}) => Object.keys(POINTS_SUIVIS).filter((k) => reponses?.[k] === "non");
export const estFreinage = (reponses = {}) => pointsSuivis(reponses).length > 0;
export const pointsDuTicket = (f) => (Array.isArray(f?.points) && f.points.length ? f.points.filter((k) => POINTS_SUIVIS[k]) : ["freins"]);
/** « Freinage », « Freinage et direction », « Freinage, direction et pneus et écrous » */
export function libellePoints(points = ["freins"]) {
  const l = (points.length ? points : ["freins"]).map((k, i) => (i ? POINTS_SUIVIS[k].toLowerCase() : POINTS_SUIVIS[k]));
  return l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}` : l[0];
}
const PHRASES_POINTS = { freins: "les freins ne fonctionnent pas bien", direction: "la direction ne répond pas bien", pneus: "les pneus ou les écrous ne sont pas en bon état" };

export function messageFreinage({ nom, site, vehicule, note = "", date = "", points = ["freins"] }) {
  const pts = points.length ? points : ["freins"];
  const phrase = pts.map((k) => PHRASES_POINTS[k]).join(" ; ");
  return {
    titre: `🛑 ${libellePoints(pts)} signalé${pts.length > 1 ? "s" : ""} : ${vehicule || nom}`,
    corps: `${nom}${site ? ` · ${site}` : ""}${date ? ` · ${date.split("-").reverse().join("/")}` : ""} : ${phrase}${note ? ` (« ${note} »)` : ""}. Un ticket de panne est ouvert ; le pointage n'est pas bloqué. Maintenance : vérifiez et dites si c'est réparé.`,
  };
}

/** Tickets ouverts pour un freinage, à qui la question du jour n'a pas encore été posée */
export function freinagesARelancer(entrees = [], jour) {
  return entrees.filter((e) => e && e.type === "panne" && e.freinage && e.statut !== "termine" && e.camion
    && !(e.freinage.questions || []).includes(jour));
}

/** Question du jour à la Maintenance */
export function questionFreinage(e, jour) {
  const depuis = Number(e.freinage?.depuis) || 0;
  const jours = depuis ? Math.max(1, Math.round((Date.parse(`${jour}T12:00:00Z`) - depuis) / 86400000) + 1) : null;
  const dernier = (e.freinage?.suivi || []).slice(-1)[0];
  const immat = String(e.camion || "").toUpperCase();
  return {
    titre: `🛑 ${libellePoints(pointsDuTicket(e.freinage))} de ${immat} : est-ce réparé ?`,
    corps: `${e.site || "Site ?"} · signalé${depuis ? ` le ${new Date(depuis).toISOString().slice(0, 10).split("-").reverse().join("/")}` : ""}${jours ? ` (jour ${jours})` : ""}${e.chauffeur_nom ? ` par ${e.chauffeur_nom}` : ""}.${dernier ? ` Dernière réponse : pas encore réparé (${dernier.par?.nom || ""}).` : ""} Répondez dans Maintenance > Tableau de bord > Pannes du site : « Réparé » (le chauffeur confirmera à son pointage) ou « Pas encore ».`,
  };
}
