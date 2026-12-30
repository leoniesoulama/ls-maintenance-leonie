// =============================================================
// Rapport du soir (Mme SOULAMA, 26/12/2026) : chaque jour à 21 h 30, collaborateurs qui n'ont rien saisi dans
// l'application, camions en panne et depuis quand, contrôles HSE non effectués. Gardé dans rapports_soir/{date} ;
// notification à Mme SOULAMA qui ouvre le PDF. Lu par commande (aucune règle à publier).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { horloge, fusionnerConfigPointage } from "./shared/pointage/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { inactifsDuJour, pannesDuRapport, hseDuRapport, messageRapportPret } from "./shared/rapports/discipline.js";
import { lireAnalyseImmobilisations } from "./immobilisations.js";
import { lireTableauHse } from "./hse-tableau.js";
import { prevenir } from "./arrivees.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { NOMS_RAPPORT_SOIR } from "./noms-acces.js";
import { activiteMois, tracesDuDoc, tracesSaisie } from "./shared/rapports/activite-mois.js";

const db = () => getFirestore();
class ErreurSoir extends Error { constructor(code, message) { super(message); this.code = code; } }

export async function calculerRapportSoir(date = horloge().date, maintenant = Date.now()) {
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const sel = (q, ...champs) => (typeof q.select === "function" ? q.select(...champs) : q);
  const lendemain = new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const [comptes, actions, entries, pneus, personnelDoc, journees, ops, rh, pointage, analyse, hse] = await Promise.all([
    lire(db().collection("utilisateurs")),
    lire(sel(db().collection("journal_actions").where("date", "==", date), "uid", "nom", "service")),
    lire(sel(db().collection("entries").where("ts", ">=", date).where("ts", "<", lendemain), "maintenancier", "ts", "doublon_de", "reprise")),
    lire(sel(db().collection("journal_pneus").where("date", "==", date), "saisiPar", "date")).catch(() => []),
    db().doc("caisse_config/personnel").get().catch(() => null),
    lire(sel(db().collection("pointage_jours").where("date", "==", date), "uid", "cle", "nom", "situation", "etat", "site", "declaration")),
    db().doc("ops_config/config").get(), db().doc("rh_config/config").get(), db().doc("pointage_config/config").get(),
    lireAnalyseImmobilisations(date).catch(() => ({ liste: [], aVerifier: [] })),
    lireTableauHse(date, maintenant).catch(() => ({ ind: {} })),
  ]);
  const cfgs = { cfgOps: fusionnerConfigOps(ops.data()), cfgRH: rh.data() || {}, cfgPointage: fusionnerConfigPointage(pointage.data() || null) };
  return {
    date, calculeLe: maintenant,
    inactifs: inactifsDuJour({ comptes, actions, entries, pneus, journees, personnel: personnelDoc?.data()?.personnel || [], cfgs }),
    pannes: pannesDuRapport(analyse.liste || [], analyse.aVerifier || []),
    hse: hseDuRapport(hse.ind || {}),
  };
}

async function destinataires() {
  const cles = new Set(NOMS_RAPPORT_SOIR.map(cleSansOrdre));
  return (await db().collection("utilisateurs").get()).docs.filter((d) => d.data().actif !== false && cles.has(cleSansOrdre(d.data().nom || ""))).map((d) => d.id);
}

export async function tournerRapportSoir(maintenant = Date.now()) {
  const date = horloge(maintenant).date;
  const r = await calculerRapportSoir(date, maintenant);
  const ref = db().doc(`rapports_soir/${date}`);
  const avant = (await ref.get()).data() || {};
  await ref.set({ ...r, notifieLe: avant.notifieLe || null });
  if (!avant.notifieLe) {
    const uids = await destinataires();
    await prevenir(uids, { ...messageRapportPret(r), tag: `rapport-soir-${date}`, url: `/?module=rapport_soir&date=${date}&pdf=1` }, "rapport_soir");
    await ref.set({ notifieLe: maintenant, destinataires: uids.length }, { merge: true });
  }
  return { date, rien: r.inactifs.rien, pannes: r.pannes.pannes.length };
}

export const rapportSoirQuotidien = onSchedule({ schedule: "30 21 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300, memory: "1GiB" }, () => tournerRapportSoir());

async function accesSoir(request) {
  if (!request.auth) throw new ErreurSoir("unauthenticated", "Connexion requise.");
  const t = request.auth.token || {};
  if (t.actif !== true) throw new ErreurSoir("permission-denied", "Compte inactif.");
  if (t.c === "DG" || t.t === true) return;
  const nom = (await db().doc(`utilisateurs/${request.auth.uid}`).get()).data()?.nom || request.auth.nom || "";
  if (!NOMS_RAPPORT_SOIR.map(cleSansOrdre).includes(cleSansOrdre(nom))) throw new ErreurSoir("permission-denied", "Rapport réservé à la Direction.");
}

/** Rapport d'un jour : gardé (après 21 h 30), sinon calculé en direct */
async function rapportSoir(request) {
  await accesSoir(request);
  const aujourdhui = horloge().date;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) && request.data.date <= aujourdhui ? request.data.date : aujourdhui;
  const garde = (await db().doc(`rapports_soir/${date}`).get()).data();
  if (garde && !request.data?.direct) return { ...garde, garde: true };
  return { ...(await calculerRapportSoir(date)), garde: false, direct: date === aujourdhui };
}

async function listerRapportsSoir(request) {
  await accesSoir(request);
  let q = db().collection("rapports_soir");
  if (typeof q.select === "function") q = q.select("date", "inactifs.rien", "notifieLe");
  return { jours: (await q.get()).docs.map((d) => ({ date: d.id, rien: d.data().inactifs?.rien ?? null })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 62) };
}

// ------------------------------------------------------------------ Activité du mois hors pointage (v628)
/** Collections lues en entier (petites) : toute trace datée du mois y est cherchée */
const COLLECTIONS_ENTIERES = ["mnt_demandes", "courses", "mnt_suivi_pieces", "mnt_bons", "hse_mouvements", "hse_inspections", "hse_rapports",
  "hse_formations", "rh_absences", "rh_conges", "rh_signalements", "rh_courriers", "rh_sanctions", "rh_candidatures", "rh_entretiens", "bons",
  "suivi_evenements", "suivi_missions", "ops_convois", "ops_equipes", "activites", "fin_operations", "fin_factures", "fin_encaissements",
  "fin_engagements", "rotations_preparees", "remplacements", "chauffeurs_mouvements"];
const cacheMois = new Map();

export async function calculerActiviteMois(mois, maintenant = Date.now()) {
  const debut = Date.parse(`${mois}-01T00:00:00Z`);
  const [an, m] = mois.split("-").map(Number);
  const fin = Math.min(Date.UTC(an, m, 1) - 1, maintenant);
  const j1 = `${mois}-01`, jFin = new Date(fin).toISOString().slice(0, 10);
  const lu = [], nonLu = [];
  const lire = async (nom, q) => {
    try { const r = (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() })); lu.push(nom); return r; }
    catch (e) { nonLu.push(nom); console.error(`Activité du mois, ${nom} :`, e.message); return []; }
  };
  const sel = (q, ...champs) => (typeof q.select === "function" ? q.select(...champs) : q);
  const c = (n) => db().collection(n);
  const [comptes, actions, demandes, entries, pneus, opsJournal, planningJournal, finJournal, journees, ops, rh, pointage, ...autres] = await Promise.all([
    lire("utilisateurs", c("utilisateurs")),
    lire("journal_actions", sel(c("journal_actions").where("date", ">=", j1).where("date", "<=", jFin), "uid", "nom", "type", "at", "date", "pour")),
    lire("demandes", sel(c("demandes").where("updatedAt", ">=", debut), "demandeur", "createdAt", "histo", "circuit", "paiement", "acomptes", "recusPaiement", "justificatif", "refus", "infos")),
    lire("entries", sel(c("entries"), "maintenancier", "ts", "closed_by", "closed_at", "modifie_par", "modifie_le", "modifications", "repare", "reprise", "doublon_de")),
    lire("journal_pneus", sel(c("journal_pneus").where("date", ">=", j1), "saisiPar", "date")),
    lire("ops_journal", c("ops_journal").where("at", ">=", debut)),
    lire("planning_journal", c("planning_journal").where("at", ">=", debut)),
    lire("fin_journal", c("fin_journal").where("at", ">=", debut)),
    lire("pointage_jours", sel(c("pointage_jours").where("date", ">=", j1).where("date", "<=", jFin), "uid", "cle", "nom", "date", "situation", "etat", "declaration", "decision")),
    db().doc("ops_config/config").get(), db().doc("rh_config/config").get(), db().doc("pointage_config/config").get(),
    ...COLLECTIONS_ENTIERES.map((n) => lire(n, c(n))),
  ]);
  const bornes = { debut, fin };
  const traces = [
    ...demandes.flatMap((d) => tracesDuDoc(d, { ...bornes, source: "Caisse" })),
    ...entries.flatMap((e) => tracesSaisie(e, bornes)),
    ...pneus.filter((x) => x.date >= j1 && x.date <= jFin).flatMap((x) => (x.saisiPar ? [{ uid: null, nom: x.saisiPar, at: Date.parse(`${x.date}T12:00:00Z`), source: "Registre des pneus" }] : [])),
    ...opsJournal.flatMap((d) => tracesDuDoc(d, { ...bornes, source: "Opérations" })),
    ...planningJournal.flatMap((d) => tracesDuDoc(d, { ...bornes, source: "Planning" })),
    ...finJournal.flatMap((d) => tracesDuDoc(d, { ...bornes, source: "Financier" })),
    ...autres.flatMap((docs, i) => docs.flatMap((d) => tracesDuDoc(d, { ...bornes, source: COLLECTIONS_ENTIERES[i] }))),
  ];
  const cfgs = { cfgOps: fusionnerConfigOps(ops.data()), cfgRH: rh.data() || {}, cfgPointage: fusionnerConfigPointage(pointage.data() || null) };
  return { ...activiteMois({ mois, comptes, actions, traces, journees, cfgs, maintenant }), calculeLe: maintenant, sourcesNonLues: nonLu };
}

/** Activité du mois hors pointage (Direction, support) : bureau, encadrement et coursiers */
async function activiteMoisHorsPointage(request) {
  await accesSoir(request);
  const ceMois = horloge().date.slice(0, 7);
  const mois = /^\d{4}-\d{2}$/.test(String(request.data?.mois || "")) && request.data.mois <= ceMois && request.data.mois >= "2026-10" ? request.data.mois : ceMois;
  const garde = cacheMois.get(mois);
  if (garde && !request.data?.direct && Date.now() - garde.calculeLe < 10 * 60000) return garde;
  const r = await calculerActiviteMois(mois);
  cacheMois.set(mois, r);
  return r;
}

export const COMMANDES_RAPPORT_SOIR = { rapportSoir, listerRapportsSoir, activiteMoisHorsPointage };
