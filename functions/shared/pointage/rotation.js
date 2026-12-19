// =============================================================
// Rotations des chauffeurs (propositions d'amélioration du 15/12/2026, réponses de Mme SOULAMA) :
// - une rotation commence au paiement du transport de « remontée sur site » (sens choisi sur chaque ligne de transport) ;
//   à défaut, après le dernier départ en repos payé ou le dernier jour de congé ; jamais avant le 16/12/2026
//   (DEBUT_ROTATIONS), pour que personne ne perde une ration sans avoir reçu l'alerte des 3 jours ;
// - au-delà de 14 jours de présence sur site dans la rotation, le chauffeur sort de la liste des rations (15e jour) ;
// - 3 jours avant la fin (11e jour), le chauffeur, la RH et le superviseur du site sont prévenus ;
// - dès le paiement du transport de départ en repos, plus de pointage sur site jusqu'au paiement d'une remontée ;
// - après 7 jours de repos, le chauffeur est proposé parmi les premiers pour une remontée ; parmi eux, les moins
//   sollicités d'abord (jours travaillés sur le mois en cours, affichés à côté du nom).
// Jour de présence sur site = journée pointée (déclarée ou confirmée, pas retournée) sur un site, hors Siège LS et
// Hors site, au travail, en repos sur site ou malade sur site.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleMotsTries } from "../caisse/personnel.js";

export const JOURS_ROTATION = 14;
/**
 * Tongon (Mme SOULAMA, 17/12/2026) : 12 jours de travail par rotation ; 3 jours avant, le chauffeur est averti qu'il devra
 * descendre et prévenir son superviseur pour être remplacé ; au 13e jour, plus de ration. Repos de 7 jours au moins.
 */
export const JOURS_ROTATION_SITE = { Tongon: 12 };
export const joursRotationSite = (site) => JOURS_ROTATION_SITE[String(site || "").trim()] || JOURS_ROTATION;
export const JOURS_REPOS_MIN = 7;
export const SITES_REPOS_MIN = ["Tongon"];
export const JOURS_AVANT_ALERTE = 3;
export const JOURS_REPOS_PRIORITE = 7;
export const DEBUT_ROTATIONS = "2026-12-16";
const HORS = ["Hors site", "Siège LS", ""];
const PRESENCE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "repos", "malade"];
const TRAVAIL = { en_fonction_camion: 1, sans_camion: 1, mixte: 1, demi_journee: 0.5 };
const ETATS = ["declaree", "validee"];

const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (date, n) => jourIso(Date.parse(`${date}T12:00:00Z`) + n * 864e5);
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5);
export const clePersonne = (nom) => cleMotsTries(nom);

/** Journée de présence sur site */
export const presenceSurSite = (j) => !!j && ETATS.includes(j.etat) && PRESENCE.includes(j.situation) && !HORS.includes(String(j.site || "").trim());
/** Moment du paiement d'une demande (paiement complet, sinon premier acompte) */
export const momentPaiement = (d) => Number(d?.paiement?.at) || Math.min(...(Array.isArray(d?.acomptes) ? d.acomptes : []).map((a) => Number(a?.at) || Infinity));

/** Trajets payés avec un sens repos / remontée : [{ cle, nom, sens, at, date, num, site, id }] */
export function trajetsPayes(demandes = []) {
  const r = [];
  for (const d of demandes) {
    if (!d || d.type !== "transport" || ["refuse", "annule"].includes(d.statut)) continue;
    const at = momentPaiement(d);
    if (!Number.isFinite(at)) continue;
    for (const p of Array.isArray(d.groupe) ? d.groupe : []) {
      if (!p?.nom || !["repos", "remontee"].includes(p.sens)) continue;
      r.push({ cle: clePersonne(p.nom), nom: p.nom, sens: p.sens, at, date: jourIso(at), num: d.num || "", site: d.site || "", id: d.id || "" });
    }
  }
  return r.sort((a, b) => a.at - b.at);
}

/**
 * Index par personne : cle → { nom, presences: Set(dates), sites: Map(date → site), conges: [dates], trajets: [...],
 * travail: Map(date → part), fonction, uid }
 */
export function indexRotations(journees = [], trajets = [], prolongations = []) {
  const m = new Map();
  const de = (cle, nom) => {
    if (!m.has(cle)) m.set(cle, { cle, nom, presences: new Set(), sites: new Map(), conges: [], trajets: [], travail: new Map(), fonction: "", uid: null, prolongations: [] });
    return m.get(cle);
  };
  for (const j of journees) {
    if (!j?.nom || !j.date) continue;
    const x = de(clePersonne(j.nom), j.nom);
    if (j.fonction) x.fonction = j.fonction;
    if (j.uid) x.uid = j.uid;
    if (presenceSurSite(j)) { x.presences.add(j.date); x.sites.set(j.date, j.site); }
    if (ETATS.includes(j.etat) && j.situation === "conge") x.conges.push(j.date);
    if (ETATS.includes(j.etat) && TRAVAIL[j.situation]) x.travail.set(j.date, Math.max(x.travail.get(j.date) || 0, TRAVAIL[j.situation]));
  }
  for (const t of trajets) de(t.cle, t.nom).trajets.push(t);
  // Prolongations de la rotation accordées par la RH (18/12/2026)
  for (const p of prolongations) if (p?.cle && p.jusquau && !p.annule) de(p.cle, p.nom).prolongations.push(p);
  for (const x of m.values()) {
    x.conges.sort();
    // Une prolongation annule le départ en repos payé juste avant (19/12/2026) : la personne reste sur le site
    x.trajetsAnnules = [];
    x.trajets = trajetsApresProlongations(x.trajets, x.prolongations, x.trajetsAnnules);
    // Début réel de la rotation prolongée : calculé sans le départ annulé, au jour de la prolongation
    x.prolongations = x.prolongations.map((p) => ({ ...p, debutEffectif: debutRotation(x, jourIso(Number(p.at) || Date.now())) }));
  }
  return m;
}

/**
 * Départs en repos annulés par une prolongation (Mme SOULAMA, 19/12/2026 : cas de OUATTARA Oula, transport de repos payé
 * puis revenu dans la caisse, prolongé par la RH) : un départ en repos payé après la dernière remontée et avant la
 * prolongation ne compte plus (ni repos, ni nouvelle rotation, ni repos minimum de 7 jours). `annules` reçoit les trajets retirés.
 */
export function trajetsApresProlongations(trajets = [], prolongations = [], annules = []) {
  const l = [...trajets].sort((a, b) => a.at - b.at);
  const actives = (prolongations || []).filter((p) => p && !p.annule && Number(p.at));
  if (!actives.length) return l;
  const retirer = new Set();
  for (const p of actives) {
    const avant = l.filter((t) => t.at <= Number(p.at));
    const derniereRemontee = [...avant].reverse().find((t) => t.sens === "remontee");
    for (const t of avant) if (t.sens === "repos" && (!derniereRemontee || t.at > derniereRemontee.at)) retirer.add(t);
  }
  for (const t of retirer) annules.push(t);
  return l.filter((t) => !retirer.has(t));
}

/** Début de la rotation en cours au jour `date` (AAAA-MM-JJ) */
export function debutRotation(x, date) {
  let debut = DEBUT_ROTATIONS;
  const plusTard = (d) => { if (d > debut) debut = d; };
  for (const t of x?.trajets || []) {
    if (t.date > date) break;
    if (t.sens === "remontee") plusTard(t.date);
    else if (t.sens === "repos") plusTard(plus(t.date, 1));
  }
  for (const c of x?.conges || []) if (c <= date) plusTard(plus(c, 1));
  return debut;
}

/** Rang du jour `date` dans la rotation (nombre de jours de présence sur site du début au jour compris) */
export function rangRotation(x, date) {
  const debut = debutRotation(x, date);
  let n = 0;
  for (const d of x?.presences || []) if (d >= debut && d <= date) n++;
  return { debut, rang: n };
}

/** Le jour `date` dépasse-t-il les 14 jours de présence de la rotation ? (la journée doit être une présence) */
export const auDelaDeLaRotation = (x, date) => !!x?.presences?.has(date) && !prolongeLe(x, date) && rangRotation(x, date).rang > joursRotationSite(x.sites?.get(date));

/**
 * Prolongation de la rotation par la RH (Mme SOULAMA, 18/12/2026 : « permettre à Fatima de prolonger un chauffeur qui doit
 * descendre ; quand elle fait la modification, il continue à percevoir les rations ») : du début de la rotation en cours
 * au jour de la prolongation jusqu'au jour fixé compris, la fin de rotation ne coupe plus la ration ni la ligne de ration
 * de la Caisse, et ni l'alerte de fin de rotation ni la proposition du transport ne sont envoyées.
 */
export const JOURS_MAX_PROLONGATION = 21;
export const prolongationLe = (x, date) => (x?.prolongations || []).find((p) => {
  if (p.annule || p.jusquau < date) return false;
  const debut = p.debutEffectif && (!p.debut || p.debutEffectif < p.debut) ? p.debutEffectif : p.debut;
  return !debut || date >= debut;
}) || null;
export const prolongeLe = (x, date) => !!prolongationLe(x, date);
export function controlerProlongation({ nom, jusquau, motif, aujourdhui }) {
  if (!String(nom || "").trim()) return "Choisissez la personne.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jusquau || ""))) return "Indiquez jusqu’à quel jour la personne reste sur le site.";
  if (jusquau < aujourdhui) return "La date de fin ne peut pas être passée.";
  if (ecart(aujourdhui, jusquau) > JOURS_MAX_PROLONGATION) return `Une prolongation ne dépasse pas ${JOURS_MAX_PROLONGATION} jours : refaites-en une plus tard si besoin.`;
  if (String(motif || "").trim().length < 4) return "Indiquez le motif de la prolongation.";
  return "";
}
export const texteProlongation = (p) => ({
  titre: "Rotation prolongée",
  corps: `${p.nom} reste sur ${p.site || "le site"} jusqu’au ${fr(p.jusquau)} (décision de ${p.par?.nom || "la RH"} : ${p.motif}). Ses rations continuent jusqu’à cette date.`,
});

/** État de la rotation à `aujourdhui` : { debut, jours, reste, dernier, site, departPrevu } */
export function etatRotation(x, aujourdhui) {
  const { debut, rang } = rangRotation(x, aujourdhui);
  const jours = [...(x?.presences || [])].filter((d) => d >= debut && d <= aujourdhui).sort();
  const dernier = jours[jours.length - 1] || "";
  const site = dernier ? x.sites.get(dernier) || "" : "";
  const max = joursRotationSite(site);
  const reste = Math.max(0, max - rang);
  return { debut, jours: rang, reste, dernier, site, max, departPrevu: dernier ? plus(dernier, reste + 1) : "" };
}

/** En repos : le dernier trajet payé est un départ en repos (aucune remontée payée après) → { depuis, num, site } */
export function enRepos(x, maintenant = Date.now()) {
  const l = (x?.trajets || []).filter((t) => t.at <= maintenant);
  const t = l[l.length - 1];
  return t?.sens === "repos" ? { depuis: t.date, num: t.num, site: t.site, at: t.at } : null;
}
export const SITUATIONS_PERMISES_EN_REPOS = ["conge", "malade"];
export const messageEnRepos = (nom, r) =>
  `${String(nom || "").toUpperCase()} est en repos depuis le ${r.depuis.split("-").reverse().join("/")} (transport de départ en repos payé${r.num ? `, demande ${r.num}` : ""}) : pas de pointage sur site avant le paiement de son transport de remontée. En repos, seuls « Congé / permission » et « Malade » se déclarent.`;

/**
 * Jours de repos au jour `aujourdhui` : le repos commence au premier jour sans présence sur site à partir du paiement
 * du départ (le chauffeur peut encore pointer le jour du paiement). 0 si la personne n'est pas en repos.
 */
export function joursDeRepos(x, aujourdhui, maintenant = Date.now()) {
  const r = enRepos(x, maintenant);
  if (!r) return { enRepos: false, jours: 0, depuis: "" };
  let d = r.depuis;
  while (x.presences.has(d) && d <= aujourdhui) d = plus(d, 1);
  return { enRepos: true, depuis: d, jours: d > aujourdhui ? 0 : ecart(d, aujourdhui) + 1, num: r.num };
}

/** Jours travaillés sur le mois de `aujourdhui` (demi-journée = 0,5) */
export function joursTravaillesMois(x, aujourdhui) {
  const mois = aujourdhui.slice(0, 7);
  let n = 0;
  for (const [d, part] of x?.travail || []) if (d.slice(0, 7) === mois && d <= aujourdhui) n += part;
  return n;
}

/**
 * Chauffeurs proposés pour une remontée sur site : [{ nom, cle, enRepos, joursRepos, reposDepuis, prioritaire,
 * joursTravailles }] ; d'abord les prioritaires (7 jours de repos ou plus), puis les autres en repos, puis le reste ;
 * dans chaque groupe, les moins sollicités d'abord (jours travaillés du mois), puis par nom.
 * `personnes` = [{ nom }] (liste proposée), `index` = indexRotations.
 */
export function candidatsRemontee(personnes = [], index = new Map(), aujourdhui, maintenant = Date.now()) {
  const vu = new Set();
  const r = [];
  for (const p of personnes) {
    const cle = clePersonne(p?.nom);
    if (!cle || vu.has(cle)) continue;
    vu.add(cle);
    const x = index.get(cle);
    const repos = joursDeRepos(x, aujourdhui, maintenant);
    r.push({ nom: p.nom, cle, enRepos: repos.enRepos, joursRepos: repos.jours, reposDepuis: repos.depuis, prioritaire: repos.enRepos && repos.jours >= JOURS_REPOS_PRIORITE,
      joursTravailles: joursTravaillesMois(x, aujourdhui) });
  }
  const groupe = (c) => (c.prioritaire ? 0 : c.enRepos ? 1 : 2);
  return r.sort((a, b) => groupe(a) - groupe(b) || a.joursTravailles - b.joursTravailles || String(a.nom).localeCompare(String(b.nom)));
}

/**
 * Alertes 3 jours avant la fin de la rotation : personnes (chauffeurs) dont la rotation en cours a atteint 11 jours de
 * présence (ou plus, rattrapage) sans dépasser 14, présentes sur site il y a 2 jours au plus.
 * → [{ cle, nom, uid, site, jours, reste, debut, departPrevu, cleAlerte }]
 */
export function alertesFinRotation(index = new Map(), aujourdhui, { estChauffeur = () => true, maintenant = Date.now() } = {}) {
  const r = [];
  for (const x of index.values()) {
    if (!estChauffeur(x) || enRepos(x, maintenant) || prolongeLe(x, aujourdhui)) continue;
    const e = etatRotation(x, aujourdhui);
    if (e.jours < e.max - JOURS_AVANT_ALERTE || e.jours > e.max || !e.dernier || ecart(e.dernier, aujourdhui) > 2) continue;
    r.push({ cle: x.cle, nom: x.nom, uid: x.uid, ...e, cleAlerte: `${x.cle.replace(/[^A-Z0-9]+/g, "_")}_${e.debut}` });
  }
  return r;
}
const fr = (d) => (d ? d.split("-").reverse().join("/") : "");
export const texteAlerteRotation = (a) => ({
  titre: "Fin de rotation dans 3 jours",
  corps: `${a.nom} : ${a.jours} jours de présence sur ${a.site || "le site"} depuis le ${fr(a.debut)}, plus que ${a.reste} jour(s). Départ en repos prévu le ${fr(a.departPrevu)} (après le ${a.max || JOURS_ROTATION}e jour, il ne figure plus dans les rations). Désignez son remplaçant : Pointage > Remplacements.`,
});
/** Message au chauffeur lui-même (Tongon, 17/12/2026) */
export const texteAlerteRotationChauffeur = (a) => ({
  titre: "Vous devrez descendre dans 3 jours",
  corps: `Vous avez ${a.jours} jours de travail sur ${a.site || "le site"} depuis le ${fr(a.debut)} : plus que ${a.reste} jour(s). Prévenez dès maintenant votre superviseur : il doit vous faire remplacer. `
    + `À partir du ${(a.max || JOURS_ROTATION) + 1}e jour (${fr(a.departPrevu)}), vous ne pourrez plus faire de demande de ration. Le soir de votre ${a.max || JOURS_ROTATION}e jour, l'application vous proposera de faire votre demande de transport pour quitter le site.`,
});
/**
 * Chauffeurs en fin de rotation pour l'écran de la RH (18/12/2026) : rotation en cours à 3 jours ou moins de la fin, ou
 * dépassée, présents sur site il y a 2 jours au plus, pas en repos ; avec la prolongation en cours s'il y en a une.
 */
export function finsDeRotation(index = new Map(), aujourdhui, { estChauffeur = () => true, maintenant = Date.now() } = {}) {
  const r = [];
  for (const x of index.values()) {
    if (!estChauffeur(x) || enRepos(x, maintenant)) continue;
    const e = etatRotation(x, aujourdhui);
    if (!e.dernier || e.jours < e.max - JOURS_AVANT_ALERTE || ecart(e.dernier, aujourdhui) > 2) continue;
    const p = prolongationLe(x, aujourdhui) || (x.prolongations || []).filter((q) => !q.annule && q.jusquau >= aujourdhui).sort((a, b) => b.at - a.at)[0] || null;
    r.push({ cle: x.cle, nom: x.nom, site: e.site, jours: e.jours, max: e.max, debut: e.debut, depasse: e.jours > e.max, prolongation: p });
  }
  return r.sort((a, b) => b.jours - a.jours || String(a.nom).localeCompare(String(b.nom)));
}
export const RAISON_FIN_ROTATION = "Fin de la rotation (12 jours de travail à Tongon, 14 jours ailleurs) : repos à prendre";

/**
 * Repos de 7 jours au moins (Tongon, 17/12/2026) : départ du site le lendemain du paiement du transport de départ en repos ;
 * pas de reprise du travail avant 7 jours de repos. → { bloque, depuis, reprise, num } (bloque faux sans départ en repos)
 */
export function reposMinimum(x, date, maintenant = Date.now()) {
  const repos = (x?.trajets || []).filter((t) => t.sens === "repos" && t.at <= maintenant && t.date < date);
  const t = repos[repos.length - 1];
  if (!t) return { bloque: false };
  const reprise = plus(t.date, 1 + JOURS_REPOS_MIN);
  return { bloque: date < reprise, depuis: plus(t.date, 1), reprise, num: t.num };
}
export const messageReposMinimum = (nom, r) =>
  `${String(nom || "").toUpperCase()} est en repos depuis le ${fr(r.depuis)} : pas de reprise du travail avant 7 jours de repos, soit le ${fr(r.reprise)}. En repos, seuls « Congé / permission » et « Malade » se déclarent.`;

/**
 * Fin du repos dans 3 jours (Tongon, 17/12/2026) : le chauffeur doit faire sa demande de transport pour le jour du départ
 * vers le site (fin des 7 jours) et confirmer le site. → [{ cle, nom, uid, site, depuis, depart, cleAlerte }]
 */
export function alertesFinRepos(index = new Map(), aujourdhui, { estChauffeur = () => true, sites = SITES_REPOS_MIN, maintenant = Date.now() } = {}) {
  const r = [];
  for (const x of index.values()) {
    if (!estChauffeur(x)) continue;
    const t = enRepos(x, maintenant);
    if (!t) continue;
    const derniere = [...(x.presences || [])].filter((d) => d <= t.depuis).sort().pop();
    const site = (derniere && x.sites.get(derniere)) || t.site || "";
    if (!sites.includes(site)) continue;
    const depart = plus(t.depuis, 1 + JOURS_REPOS_MIN);
    if (aujourdhui < plus(depart, -JOURS_AVANT_ALERTE) || aujourdhui >= depart) continue;
    r.push({ cle: x.cle, nom: x.nom, uid: x.uid, site, depuis: plus(t.depuis, 1), depart, cleAlerte: `${x.cle.replace(/[^A-Z0-9]+/g, "_")}_repos_${t.depuis}` });
  }
  return r;
}
export const texteAlerteFinRepos = (a) => ({
  titre: "Fin de votre repos : demande de transport à faire",
  corps: `Votre repos se termine. Faites dès maintenant votre demande de transport pour le départ vers ${a.site} le ${fr(a.depart)} (Mon espace > Mon transport, « Départ sur site »), et confirmez le site. `
    + "Dès votre arrivée sur le site, pointez dans l'application pour confirmer votre arrivée : votre position est vérifiée, et vos rations commencent à partir de ce jour-là.",
});
