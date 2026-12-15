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
export function indexRotations(journees = [], trajets = []) {
  const m = new Map();
  const de = (cle, nom) => {
    if (!m.has(cle)) m.set(cle, { cle, nom, presences: new Set(), sites: new Map(), conges: [], trajets: [], travail: new Map(), fonction: "", uid: null });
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
  for (const x of m.values()) { x.trajets.sort((a, b) => a.at - b.at); x.conges.sort(); }
  return m;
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
export const auDelaDeLaRotation = (x, date) => !!x?.presences?.has(date) && rangRotation(x, date).rang > JOURS_ROTATION;

/** État de la rotation à `aujourdhui` : { debut, jours, reste, dernier, site, departPrevu } */
export function etatRotation(x, aujourdhui) {
  const { debut, rang } = rangRotation(x, aujourdhui);
  const jours = [...(x?.presences || [])].filter((d) => d >= debut && d <= aujourdhui).sort();
  const dernier = jours[jours.length - 1] || "";
  const reste = Math.max(0, JOURS_ROTATION - rang);
  return { debut, jours: rang, reste, dernier, site: dernier ? x.sites.get(dernier) || "" : "", departPrevu: dernier ? plus(dernier, reste + 1) : "" };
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
    if (!estChauffeur(x) || enRepos(x, maintenant)) continue;
    const e = etatRotation(x, aujourdhui);
    if (e.jours < JOURS_ROTATION - JOURS_AVANT_ALERTE || e.jours > JOURS_ROTATION || !e.dernier || ecart(e.dernier, aujourdhui) > 2) continue;
    r.push({ cle: x.cle, nom: x.nom, uid: x.uid, ...e, cleAlerte: `${x.cle.replace(/[^A-Z0-9]+/g, "_")}_${e.debut}` });
  }
  return r;
}
const fr = (d) => (d ? d.split("-").reverse().join("/") : "");
export const texteAlerteRotation = (a) => ({
  titre: "Fin de rotation dans 3 jours",
  corps: `${a.nom} : ${a.jours} jours de présence sur ${a.site || "le site"} depuis le ${fr(a.debut)}, plus que ${a.reste} jour(s). Départ en repos prévu le ${fr(a.departPrevu)} (après le ${JOURS_ROTATION}e jour, il ne figure plus dans les rations). Désignez son remplaçant : Pointage > Remplacements.`,
});
export const RAISON_FIN_ROTATION = `Au-delà de ${JOURS_ROTATION} jours de présence dans la rotation : repos à prendre`;
