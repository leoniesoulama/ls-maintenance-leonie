// Notifications du service HSE (demande de Mme SOULAMA du 21/12/2026 : « toutes, à tous les comptes HSE, et signalez les
// chauffeurs qui ne font pas le rapport »). Logique pure : destinataires, textes, et listes calculées une fois par jour.
//
// Déjà envoyées ailleurs : inspections sans fiche (9 h, 14 h), points graves du contrôle avant départ, ÉPI, caméras,
// rapport du jour, demandes de paiement HSE, achats répétés. Ajoutées ici :
//   accident / incident déclaré, incident pneu, malade sur site, fatigue (fin de rotation, 20-22 jours sans repos),
//   jour puis nuit le même jour, reprise du travail après un contrôle d'alcool positif ou un refus, camion bloqué
//   qu'on essaie d'utiliser, petit défaut répété 3 jours au contrôle avant départ, papiers expirés sur un camion qui
//   travaille, ÉPI sous le seuil, permis / habilitation / aptitude qui expirent, pas de quart d'heure sécurité depuis
//   7 jours, arrivée d'une personne sur un site, chauffeurs sans rapport du soir (fin de journée non pointée).
import { cleNomRapport } from "./rapport-jour.js";
import { QUESTIONS_CAMION } from "../pointage/securite.js";
import { stockFaible } from "./stocks.js";
import { TYPES_ACCIDENT, GRAVITES } from "../maintenance/etats.js";
import { TYPES_INCIDENT_PNEU } from "../rh/tracabilite.js";

export const JOURS_DEFAUT_REPETE = 3;
export const JOURS_SANS_CAUSERIE = 7;
export const JOURS_APRES_ALCOOL = 3;
export const JOURS_PIECES = 30;
export const DELAI_RAPPEL_JOURS = 7; // une même liste n'est rappelée qu'une fois par semaine
export const TYPES_PIECES_HSE = { permis: "Permis de conduire", habilitation: "Habilitation / certification", aptitude: "Aptitude au poste" };
export const SITUATIONS_TRAVAIL_HSE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "autre"];
const VALIDEUR_HSE_NOM = "ANKRA KOMET YVES EMMANUEL";

const JOUR = 86400000;
export const decaler = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * JOUR).toISOString().slice(0, 10);
export const jourFr = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/");
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const horsSiteOuSiege = (site) => !site || /^(Siège LS|Hors site)$/i.test(String(site).trim());

/** Tous les comptes HSE : rôle Caisse HSE, M. ANKRA (responsable HSE), responsables HSE désignés dans les Opérations */
export const uidsHseDe = (users = [], cfg = {}, valideur = VALIDEUR_HSE_NOM) => [...new Set([
  ...users.filter((x) => x.actif !== false && (x.roleCaisse === "HSE" || cleNomRapport(x.nom) === cleNomRapport(valideur))).map((x) => x.uid),
  ...(cfg.hse || []).map((x) => x.uid),
].filter(Boolean))];

// ---------------------------------------------------------------- textes des alertes « au moment »
const lieuDe = (e) => [e.site, e.lieu].filter(Boolean).join(" · ");
export function messageAccident(e = {}) {
  const nature = TYPES_ACCIDENT[e.accident_type] || "Accident / incident";
  const grave = GRAVITES[e.accident_gravite] ? ` · gravité ${GRAVITES[e.accident_gravite].toLowerCase()}` : "";
  const immo = e.accident_immobilise ? " Le véhicule est immobilisé." : "";
  return {
    titre: `🚨 ${nature} — ${e.camion || "sans véhicule"}`,
    corps: `${lieuDe(e) || "Site non indiqué"}${grave}. ${String(e.description || "").trim()}${immo} Déclaré par ${String(e.maintenancier || "").split(" (")[0] || "?"}.`.replace(/\. \./g, ".").trim(),
    urgent: true,
  };
}
export function messageIncidentPneu(e = {}) {
  return {
    titre: `🛞 Incident pneu — ${e.camion || "?"}`,
    corps: `${lieuDe(e) || "Site non indiqué"}. ${TYPES_INCIDENT_PNEU[e.incident_type] || "Incident"}${e.position_pneu ? ` (position ${e.position_pneu})` : ""}. ${String(e.description || "").trim()}${e.chauffeur_nom ? ` Chauffeur : ${e.chauffeur_nom}.` : ""}`.trim(),
    urgent: /eclat|arrach/i.test(String(e.incident_type || "")),
  };
}
export function messageIncidentConvoi({ mission = {}, plaque = "", faits = "", lieu = "" }) {
  return { titre: `🚨 Incident en convoi — ${plaque}`, corps: `Mission ${mission.ref || ""}${lieu ? ` · ${lieu}` : ""}. ${faits}`.trim(), urgent: true };
}
export const messageMalade = ({ nom, site, date }) => ({
  titre: `🤒 Malade sur site — ${site}`, corps: `${nom} est déclaré(e) malade sur ${site} le ${jourFr(date)}. Suivi de santé à faire.`,
});
export const messageDoubleService = ({ nom, site, date }) => ({
  titre: `😴 Jour puis nuit — ${nom}`, corps: `${nom} a pointé un service de jour ET un service de nuit le ${jourFr(date)} (${site}). Risque de fatigue : vérifiez son repos.`,
});
export const messageApresAlcool = ({ nom, site, date, controle }) => ({
  titre: `🍺 Reprise après un test d'alcool — ${nom}`,
  corps: `${nom} pointe au travail le ${jourFr(date)} (${site}) alors que son contrôle du ${jourFr(controle.date)} était ${controle.alcool === "refus" ? "un refus du test" : "positif"}. À vérifier avant qu'il prenne le volant.`,
  urgent: true,
});
export const messageBlocageTente = ({ immats = [] }) => ({
  titre: `⛔ Camion bloqué par le HSE : utilisation tentée`,
  corps: `Quelqu'un a essayé de pointer ou de faire partir ${immats.join(", ")} alors qu'il est bloqué par le HSE. Le pointage ou le convoi a été refusé.`,
});
export const messageArrivee = ({ nom, site, poste }) => ({
  titre: `👷 Arrivée sur site — ${site}`, corps: `${nom}${poste ? ` (${poste})` : ""} arrive sur ${site}. Accueil sécurité et remise des ÉPI à faire.`,
});

/** Un contrôle d'alcool positif ou refusé dans les `jours` précédant `date` pour cette personne (le plus récent) */
const motsTries = (s) => cleNomRapport(s).split(" ").filter(Boolean).sort().join(" ");
export function controleAlcoolRecent({ rapports = [], nom, date, jours = JOURS_APRES_ALCOOL }) {
  const cle = motsTries(nom);
  if (!cle) return null;
  const debut = decaler(date, -jours);
  const l = [];
  for (const r of rapports) {
    const d = String(r.date || "");
    if (d < debut || d >= date) continue;
    for (const c of r.controles || []) {
      if (c.annule || !["positif", "refus"].includes(c.alcool)) continue;
      if (motsTries(c.nom) === cle) l.push({ date: d, alcool: c.alcool, site: r.site });
    }
  }
  return l.sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

// ---------------------------------------------------------------- listes du matin
/** Petit défaut répondu « Non » au contrôle avant départ, sur le même camion, 3 jours de suite finissant `date`
 * (seulement au 3e jour de la série : une alerte par série). Les points graves ont déjà leur alerte immédiate. */
export function defautsRepetes(docs = [], date, jours = JOURS_DEFAUT_REPETE) {
  const petits = QUESTIONS_CAMION.filter((q) => !q.grave);
  const non = new Map(); // véhicule|question → Set(dates)
  const infos = new Map();
  for (const d of docs) {
    const v = norm(d.vehicule);
    if (!v) continue;
    for (const q of petits) {
      if (d.reponses?.[q.cle] !== "non") continue;
      const k = `${v}|${q.cle}`;
      if (!non.has(k)) non.set(k, new Set());
      non.get(k).add(d.date);
      infos.set(v, { vehicule: d.vehicule, site: d.site || infos.get(v)?.site || "" });
    }
  }
  const res = new Map();
  for (const [k, dates] of non) {
    const suite = Array.from({ length: jours }, (_, i) => decaler(date, -i)).every((x) => dates.has(x));
    if (!suite || dates.has(decaler(date, -jours))) continue;
    const [v, q] = k.split("|");
    if (!res.has(v)) res.set(v, { ...infos.get(v), points: [] });
    res.get(v).points.push(petits.find((x) => x.cle === q).libelle);
  }
  return [...res.values()].sort((a, b) => String(a.site).localeCompare(String(b.site)) || String(a.vehicule).localeCompare(String(b.vehicule)));
}

/** Chauffeurs qui ont travaillé avec un camion et n'ont pas pointé leur fin de journée (rapport du soir) */
export function chauffeursSansRapport(journees = []) {
  const parSite = new Map();
  for (const j of journees) {
    if (j.etat === "retournee" || horsSiteOuSiege(j.site)) continue;
    const avecCamion = j.situation === "en_fonction_camion";
    const ouvert = (x) => x && x.situation === "en_fonction_camion" && x.soir?.etat !== "declaree";
    const manque = [];
    if (avecCamion && j.soir?.etat !== "declaree") manque.push(j.details?.vehicule || "");
    if (ouvert(j.second)) manque.push(`${j.second.details?.vehicule || ""} (nuit)`);
    if (!manque.length) continue;
    if (!parSite.has(j.site)) parSite.set(j.site, []);
    parSite.get(j.site).push({ nom: j.nom, vehicule: manque.filter(Boolean).join(", ") });
  }
  return [...parSite.entries()].map(([site, l]) => ({ site, chauffeurs: l.sort((a, b) => String(a.nom).localeCompare(String(b.nom))) }))
    .sort((a, b) => a.site.localeCompare(b.site));
}

/** Sites où l'on travaille et où aucun quart d'heure sécurité n'a été fait depuis `jours` jours */
export function sitesSansCauserie({ rapports = [], sitesActifs = [], date, jours = JOURS_SANS_CAUSERIE }) {
  const debut = decaler(date, -(jours - 1));
  const derniers = new Map();
  for (const r of rapports) {
    if (!(r.activites || []).some((a) => !a.annule && a.type === "causerie")) continue;
    if (String(r.date) > date) continue;
    if (!derniers.has(r.site) || derniers.get(r.site) < r.date) derniers.set(r.site, r.date);
  }
  return [...new Set(sitesActifs)].filter((s) => !horsSiteOuSiege(s) && !((derniers.get(s) || "") >= debut))
    .map((site) => ({ site, dernier: derniers.get(site) || null })).sort((a, b) => a.site.localeCompare(b.site));
}

/** Articles d'ÉPI au seuil ou sous le seuil, par site */
export function stocksSousSeuil(stocks = []) {
  return stocks.filter((s) => (s.rubrique || "epi") === "epi" && stockFaible(s))
    .map((s) => ({ cle: `stock|${s.site}|${s.designation || s.article}|${s.taille || ""}`, site: s.site, article: [s.designation || s.article, s.taille].filter(Boolean).join(" "),
      quantite: s.quantite || 0, seuil: s.seuil, rupture: (s.quantite || 0) <= 0 }))
    .sort((a, b) => b.rupture - a.rupture || String(a.site).localeCompare(String(b.site)));
}

/** Permis, habilitations et aptitudes expirés ou qui expirent dans `jours` jours (salariés présents, pièce en vigueur) */
export function piecesHse({ documents = [], salaries = new Map(), date, jours = JOURS_PIECES }) {
  const limite = decaler(date, jours);
  const ecartes = new Set(["remplace", "rejete", "archive", "archivee"]);
  const res = [];
  for (const d of documents) {
    if (!TYPES_PIECES_HSE[d.type] || ecartes.has(d.statut) || !d.fin) continue;
    const s = salaries.get(d.matricule);
    if (s && s.statut === "sorti") continue;
    const fin = String(d.fin).slice(0, 10);
    if (fin > limite) continue;
    res.push({ cle: `piece|${d.matricule}|${d.type}|${fin}`, nom: d.nom || s?.nom || d.matricule, type: TYPES_PIECES_HSE[d.type], fin, expire: fin < date });
  }
  return res.sort((a, b) => a.fin.localeCompare(b.fin));
}

/** Garde ce qui n'a pas été signalé depuis `delai` jours (`envoyes` : clé → date du dernier envoi) */
export const aSignaler = (items, envoyes = {}, date, delai = DELAI_RAPPEL_JOURS) =>
  items.filter((x) => !envoyes[x.cle] || envoyes[x.cle] <= decaler(date, -delai));

// ---------------------------------------------------------------- textes des listes du matin
const liste = (l, f, max = 12) => l.slice(0, max).map(f).join(" ; ") + (l.length > max ? ` ; et ${l.length - max} autre(s)` : "");
export function messagesDuMatin({ date, veille, sansRapport = [], defauts = [], papiers = [], stocks = [], pieces = [], causeries = [] }) {
  const m = [];
  const nbSans = sansRapport.reduce((n, s) => n + s.chauffeurs.length, 0);
  if (nbSans) m.push({ cle: "sans-rapport", titre: `📝 ${nbSans} chauffeur(s) sans rapport du soir — ${jourFr(veille)}`,
    corps: `Fin de journée non pointée : ${liste(sansRapport, (s) => `${s.site} : ${s.chauffeurs.map((c) => c.nom + (c.vehicule ? ` (${c.vehicule})` : "")).join(", ")}`, 8)}.` });
  if (defauts.length) m.push({ cle: "defauts", titre: `🔧 Défaut signalé 3 jours de suite — ${defauts.length} camion(s)`,
    corps: liste(defauts, (d) => `${d.vehicule}${d.site ? ` (${d.site})` : ""} : ${d.points.join(", ")}`) });
  if (papiers.length) m.push({ cle: "papiers", titre: `📄 Papiers expirés sur ${papiers.length} camion(s) au travail`,
    corps: liste(papiers, (p) => `${p.engin} : ${p.nom} expirée le ${jourFr(p.date)}`) });
  if (stocks.length) m.push({ cle: "stocks", titre: `🦺 ÉPI au seuil d'alerte — ${stocks.length} article(s)`,
    corps: liste(stocks, (s) => `${s.site} : ${s.article} (${s.rupture ? "rupture" : `${s.quantite} restant(s)`})`) });
  if (pieces.length) m.push({ cle: "pieces", titre: `🪪 ${pieces.length} pièce(s) de sécurité à renouveler`,
    corps: liste(pieces, (p) => `${p.nom} : ${p.type} ${p.expire ? "expiré(e) le" : "expire le"} ${jourFr(p.fin)}`) });
  if (causeries.length) m.push({ cle: "causeries", titre: `🗣️ Pas de quart d'heure sécurité depuis ${JOURS_SANS_CAUSERIE} jours`,
    corps: liste(causeries, (c) => `${c.site}${c.dernier ? ` (dernier le ${jourFr(c.dernier)})` : " (aucun)"}`) });
  return m.map((x) => ({ ...x, tag: `hse-matin-${x.cle}-${date}` }));
}
