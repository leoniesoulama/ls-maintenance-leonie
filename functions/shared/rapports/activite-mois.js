// =============================================================
// Activité du mois, hors pointage (Mme SOULAMA, 30/12/2026) : « qui n'est pas actif sur l'application, à part chauffeur,
// opérateur, maintenancier, débâcheur et benneur… pour tout le mois de décembre, hors pointage bien sûr ».
// Pour chaque compte du bureau, de l'encadrement et des coursiers : jours où la personne a fait autre chose que pointer
// (demande, validation, paiement, saisie, course, opération, rapport…), dernière action, jours pointés.
// Sources : journal des actions (depuis le 20/12/2026) et traces gardées dans les fiches (historiques « par » / « by »
// datés, auteur d'une saisie, demandeur…). Logique pure, sans Firebase.
// =============================================================
import { cleSansOrdre } from "../planning/index.js";
import { espaceDe } from "../espaces.js";
import { estServiceMaintenance } from "../rations/maintenance.js";
import { COMMANDES_IGNOREES } from "../pilotage/activite.js";

/** Commandes du pointage (la sienne ou celle des autres) : pas une activité « hors pointage » */
export const COMMANDES_POINTAGE = ["declarerSituation", "declarerFinDeJournee", "decisionPointage", "annulerMonPointage", "corrigerPointage",
  "supprimerPointage", "deposerPiecePointage", "demanderEntreeRH", "confirmerPresenceCoursier", "corrigerDernierCompteur"];
/** Gestes personnels, jamais comptés comme travail */
export const COMMANDES_PERSONNELLES = [...COMMANDES_IGNOREES, "confirmerSensibilisation", "confirmerMonNumeroWave", "demanderMaRation"];
const NOMS_IGNORES = new Set(["", "reprise whatsapp", "systeme", "maintenance", "pointage (reprise automatique)", "support technique"]);

const nomSeul = (n) => String(n || "").split(" (")[0].trim();
const cle = (n) => cleSansOrdre(nomSeul(n));
const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Une date quelconque (ms, ISO, Timestamp Firestore) en millisecondes, ou null */
export function enMs(v) {
  if (v == null) return null;
  if (typeof v === "number") return v > 1e11 ? v : v > 1e9 ? v * 1000 : null;
  if (typeof v === "string") { const t = Date.parse(v.length === 10 ? `${v}T12:00:00Z` : v); return Number.isFinite(t) ? t : null; }
  if (typeof v.toMillis === "function") return v.toMillis();
  const s = v.seconds ?? v._seconds;
  return typeof s === "number" ? s * 1000 : null;
}
/** Une personne (objet { uid, nom } ou nom écrit) */
function personne(v) {
  if (!v) return null;
  if (typeof v === "string") { const nom = nomSeul(v); return NOMS_IGNORES.has(nom.toLowerCase()) ? null : { uid: null, nom }; }
  if (typeof v === "object" && (v.uid || v.nom)) {
    const nom = nomSeul(v.nom);
    if (!v.uid && NOMS_IGNORES.has(nom.toLowerCase())) return null;
    return { uid: v.uid || null, nom };
  }
  return null;
}
const CHAMPS_PERSONNE = ["by", "par", "auteur", "saisiPar", "creePar", "demandeur", "declarant", "valideur", "redacteur"];
const CHAMPS_DATE = ["at", "creeLe", "createdAt", "date", "ts", "le"];

/**
 * Traces d'activité d'une fiche entre debut et fin (ms) : chaque objet daté qui nomme son auteur
 * (historique, validation, paiement, réception…), et l'auteur de la fiche elle-même à sa date.
 */
export function tracesDuDoc(doc, { debut, fin, source = "", profondeur = 4 } = {}) {
  const out = [];
  const voir = (o, p) => {
    if (!o || typeof o !== "object" || p < 0) return;
    if (Array.isArray(o)) { for (const x of o.slice(0, 400)) voir(x, p - 1); return; }
    if (typeof o.toMillis === "function") return;
    const d = CHAMPS_DATE.map((k) => enMs(o[k])).find((x) => x != null);
    if (d != null && d >= debut && d <= fin) {
      for (const k of CHAMPS_PERSONNE) { const pe = personne(o[k]); if (pe) out.push({ ...pe, at: d, source }); }
    }
    for (const [k, v] of Object.entries(o)) if (v && typeof v === "object" && !CHAMPS_PERSONNE.includes(k)) voir(v, p - 1);
  };
  voir(doc, profondeur);
  return out;
}

/** Saisies de la Maintenance : auteur, fermeture, modifications, réparation */
export function tracesSaisie(e, { debut, fin }) {
  if (!e || e.reprise || e.doublon_de) return [];
  const out = [];
  const ajouter = (p, d, source) => { const pe = personne(p); const t = enMs(d); if (pe && t != null && t >= debut && t <= fin) out.push({ ...pe, at: t, source }); };
  ajouter(e.maintenancier, e.ts, "Saisie Maintenance");
  ajouter(e.closed_by, e.closed_at, "Fermeture d'une tâche");
  ajouter(e.modifie_par, e.modifie_le, "Modification d'une tâche");
  for (const m of e.modifications || []) ajouter(m.par, m.at, "Modification d'une tâche");
  if (e.repare) ajouter(e.repare.par, e.repare.at, "Réparation déclarée");
  return out;
}

/** Comptes concernés : bureau, encadrement et coursiers (ni Direction, ni chauffeurs, opérateurs, manutention, maintenance) */
export function comptesConcernes(comptes = [], cfgs = {}) {
  return comptes.filter((c) => {
    const uid = c.uid || c.id || null;
    if (c.actif === false || c.sortieRH || c.roleCaisse === "DG" || !c.nom) return false;
    if (estServiceMaintenance({ poste: c.poste, categorie: c.categorie })) return false;
    const e = espaceDe({ uid, roleCaisse: c.roleCaisse || null, roleMaintenance: c.roleMaintenance || null, terrain: c.terrain === true }, c, cfgs);
    return e === "general" || e === "coursier";
  });
}

export const STATUTS_ACTIVITE = {
  rien: { libelle: "Rien du tout dans le mois", ordre: 0 },
  pointage_seul: { libelle: "A seulement pointé", ordre: 1 },
  pointage_autres: { libelle: "A seulement pointé et confirmé des pointages", ordre: 2 },
  actif: { libelle: "Actif", ordre: 3 },
};

/**
 * Activité du mois hors pointage.
 * - mois : « AAAA-MM » ; maintenant : ms (le mois en cours s'arrête à maintenant)
 * - comptes : profils `utilisateurs` ; actions : journal des actions du mois (uid, nom, type, at, date, pour)
 * - traces : traces tirées des fiches ({ uid, nom, at, source }) ; journees : journées de pointage du mois
 */
export function activiteMois({ mois, comptes = [], actions = [], traces = [], journees = [], cfgs = {}, maintenant = Date.now() } = {}) {
  const debut = Date.parse(`${mois}-01T00:00:00Z`);
  const [a, m] = mois.split("-").map(Number);
  const fin = Math.min(Date.UTC(a, m, 1) - 1, maintenant);
  const concernes = comptesConcernes(comptes, cfgs);
  const index = new Map();
  const parNom = new Map();
  for (const c of concernes) {
    const uid = c.uid || c.id;
    const f = { uid, nom: c.nom, poste: c.poste || c.categorie || "", site: c.site || "", creeLe: enMs(c.creeLe),
      travail: new Map(), pointage: new Set(), pointageAutres: new Set(), derniere: null };
    index.set(uid, f);
    const k = cle(c.nom);
    parNom.set(k, parNom.has(k) ? null : f); // homonymes : jamais par le nom seul
  }
  const fiche = (uid, nom) => (uid && index.get(uid)) || (nom ? parNom.get(cle(nom)) || null : null);
  const noter = (f, at, quoi) => {
    if (!f || at == null || at < debut || at > fin) return;
    const j = jourDe(at);
    const l = f.travail.get(j) || [];
    if (l.length < 6 && !l.includes(quoi)) l.push(quoi);
    f.travail.set(j, l);
    if (!f.derniere || at > f.derniere.at) f.derniere = { at, quoi };
  };
  let journalDepuis = null;
  for (const x of actions) {
    const at = enMs(x.at) ?? enMs(x.date);
    if (at != null && (!journalDepuis || at < journalDepuis)) journalDepuis = at;
    const f = fiche(x.uid, x.nom);
    if (!f || COMMANDES_PERSONNELLES.includes(x.type)) continue;
    if (COMMANDES_POINTAGE.includes(x.type)) {
      const soi = ["declarerSituation", "declarerFinDeJournee", "annulerMonPointage", "deposerPiecePointage", "demanderEntreeRH"].includes(x.type) && (!x.pour || x.pour === `u:${f.uid}`);
      if (at != null && at >= debut && at <= fin) (soi ? f.pointage : f.pointageAutres).add(jourDe(at));
      continue;
    }
    noter(f, at, x.type);
  }
  for (const t of traces) noter(fiche(t.uid, t.nom), t.at, t.source || "Fiche");
  for (const j of journees) {
    if (!j?.situation || j.etat === "retournee") continue;
    const d = j.declaration || {};
    if (d.assiste === true) { const f = fiche(d.par?.uid, d.par?.nom); if (f && j.date) f.pointageAutres.add(j.date); }
    else { const f = fiche(j.uid || (String(j.cle || "").startsWith("u:") ? j.cle.slice(2) : null), j.nom); if (f && j.date) f.pointage.add(j.date); }
    const dec = j.decision;
    if (dec && !dec.auto && dec.par) { const f = fiche(dec.par.uid, dec.par.nom); if (f && j.date) f.pointageAutres.add(j.date); }
  }
  const personnes = [...index.values()].map((f) => {
    const jours = [...f.travail.keys()].sort();
    const statut = jours.length ? "actif" : f.pointageAutres.size ? "pointage_autres" : f.pointage.size ? "pointage_seul" : "rien";
    return { uid: f.uid, nom: f.nom, poste: f.poste, site: f.site, creeLe: f.creeLe && f.creeLe >= debut ? f.creeLe : null,
      statut, libelle: STATUTS_ACTIVITE[statut].libelle, joursActifs: jours.length, joursPointes: f.pointage.size, joursPointageAutres: f.pointageAutres.size,
      derniere: f.derniere ? { date: jourDe(f.derniere.at), quoi: f.derniere.quoi } : null,
      detail: jours.map((j) => ({ date: j, quoi: f.travail.get(j) })) };
  });
  const tri = (x, y) => STATUTS_ACTIVITE[x.statut].ordre - STATUTS_ACTIVITE[y.statut].ordre || x.joursActifs - y.joursActifs || x.nom.localeCompare(y.nom, "fr");
  personnes.sort(tri);
  const compte = (s) => personnes.filter((p) => p.statut === s).length;
  return { mois, debut: jourDe(debut), fin: jourDe(fin), journalDepuis: journalDepuis ? jourDe(journalDepuis) : null, total: personnes.length,
    inactifs: personnes.filter((p) => p.statut !== "actif"), actifs: personnes.filter((p) => p.statut === "actif"),
    compteurs: { rien: compte("rien"), pointage_seul: compte("pointage_seul"), pointage_autres: compte("pointage_autres"), actif: compte("actif") } };
}

const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const libelleMois = (mois) => `${NOMS_MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;

/** Lignes pour le PDF / Excel (format de sectionsDesLignes) */
export function lignesActiviteMois(r) {
  const L = [[`Activité du mois hors pointage : ${libelleMois(r.mois)}`], [`Bureau, encadrement et coursiers, du ${fr(r.debut)} au ${fr(r.fin)}`], []];
  L.push(["En bref", "Nombre"], ["Rien du tout dans le mois", r.compteurs.rien], ["A seulement pointé", r.compteurs.pointage_seul],
    ["A seulement pointé et confirmé des pointages", r.compteurs.pointage_autres], [`Actifs (sur ${r.total})`, r.compteurs.actif], []);
  L.push([`Pas actifs hors pointage (${r.inactifs.length})`, "Poste", "Site", "Situation", "Jours pointés"],
    ...r.inactifs.map((p) => [p.nom, p.poste, p.site, p.libelle + (p.creeLe ? ` (compte créé le ${fr(jourDe(p.creeLe))})` : ""), p.joursPointes]), []);
  L.push([`Actifs, du moins au plus actif (${r.actifs.length})`, "Poste", "Site", "Jours actifs", "Dernière action"],
    ...r.actifs.map((p) => [p.nom, p.poste, p.site, p.joursActifs, p.derniere ? `${fr(p.derniere.date)} : ${p.derniere.quoi}` : ""]), []);
  L.push(["À savoir"], [`Le journal de toutes les actions existe depuis le ${fr(r.journalDepuis || "2026-12-20")}. Avant, seules les traces gardées dans les fiches comptent (demandes, validations, paiements, saisies, courses, opérations, rapports…).`]);
  return L;
}
