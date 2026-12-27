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

export const COMMANDES_RAPPORT_SOIR = { rapportSoir, listerRapportsSoir };
