// =============================================================
// Rapport d'activité quotidien (Mme SOULAMA, 19/12/2026) — serveur. Logique : shared/rapports/quotidien.js.
// - rapportsActiviteQuotidiens : chaque jour à 8 h (bilan d'hier) et à 20 h (point du jour), rapport gardé dans
//   rapports_activite/{date}_{matin|soir} et notification « rapport prêt » aux personnes autorisées ;
// - listerRapportsQuotidiens : les rapports gardés (le bilan d'hier est calculé tout de suite s'il manque) ;
// - rapportQuotidien : un rapport ; aujourd'hui avant 20 h, « en direct » (calculé, pas gardé) ;
// - genererRapportQuotidien : recalculer un rapport gardé (Direction, support).
// Réservé à la Direction (DG), au service financier (RAF, caisse) et à deux personnes nommées (ci-dessous, jamais dans
// le code de l'application). Lu et écrit par commandes : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { horloge } from "./shared/pointage/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { syntheseAccueil } from "./shared/operations/accueil.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { flotteIntegrale } from "./shared/rapports/index.js";
import {
  accesRapportQuotidien, MESSAGE_RAPPORT_RESERVE, rapportQuotidien, depensesDuJour, dateDuMoment, idRapportQuotidien,
  momentDeLHeure, dernierAttendu, messageRapportPret, resumeRapport, rapportMensuel,
} from "./shared/rapports/quotidien.js";
import { calculerRapport } from "./rapports.js";
import { caParPeriodes, moisDuCa } from "./shared/rapports/ca-periodes.js";
import { joursDrive, rapportsAvecDrive, avecCaDrive, factureDuMois, SOURCE_CA_DRIVE, SOURCE_FACTURES_DRIVE } from "./shared/drive/donnees.js";
import { donneesDrive } from "./donnees-drive.js";
import { lireAnalyseImmobilisations } from "./immobilisations.js";
import { prevenir } from "./arrivees.js";

const db = () => getFirestore();
import { NOMS_RAPPORT_QUOTIDIEN } from "./noms-acces.js";
export { NOMS_RAPPORT_QUOTIDIEN };
const COLLECTION = "rapports_activite";

class Erreur extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new Erreur(code, m); };
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const profil = t.t === true ? {} : ((await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {});
  const u = { uid: request.auth.uid, roleCaisse: t.c || null, support: t.t === true, nom: profil.nom || t.name || "" };
  if (!accesRapportQuotidien(u, NOMS_RAPPORT_QUOTIDIEN)) refus(MESSAGE_RAPPORT_RESERVE, "permission-denied");
  return u;
}

/** Comptes qui reçoivent le rapport */
export async function destinatairesRapport() {
  const s = await db().collection("utilisateurs").get();
  return s.docs.filter((d) => {
    const p = d.data() || {};
    return p.actif !== false && accesRapportQuotidien({ uid: d.id, roleCaisse: p.roleCaisse, nom: p.nom }, NOMS_RAPPORT_QUOTIDIEN);
  }).map((d) => d.id);
}

/** Calcule le rapport d'une journée (sans l'écrire) */
export async function calculerRapportQuotidien(date, moment, maintenant = Date.now()) {
  const aujourdhui = horloge(maintenant).date;
  const de = Date.parse(`${date}T00:00:00Z`); const a = Date.parse(`${date}T23:59:59.999Z`);
  const vide = () => [];
  const [synth, convois, cfgBrut, mouvements, demandes, parc, regDoc, immo] = await Promise.all([
    calculerRapport("jour", date, maintenant),
    db().collection("ops_convois").where("date", "==", date).get().then(docs).catch(vide),
    db().doc("ops_config/config").get().then((d) => d.data() || {}).catch(() => ({})),
    db().collection("caisse_mouvements").where("at", ">=", de).where("at", "<=", a).get().then(docs).catch(vide),
    db().collection("demandes").where("createdAt", ">=", de).where("createdAt", "<=", a)
      .select("num", "type", "typeNom", "objet", "benef", "site", "service", "total", "statut", "entrainement").get().then(docs).catch(vide),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(vide),
    db().doc("mnt_config/parc").get().then((d) => d.data() || {}).catch(() => ({})),
    lireAnalyseImmobilisations(aujourdhui, { enCache: true }).catch(() => ({ liste: [], aVerifier: [] })),
  ]);
  const cfg = fusionnerConfigOps(cfgBrut);
  const accueil = syntheseAccueil({ du: date, au: date, convois, tarifs: cfg.tarifs, tarifsJour: cfg.tarifsJour, tarifsHeure: cfg.tarifsHeure, tarifsVoyage: cfg.tarifsVoyage, tarifsMois: cfg.tarifsMois });
  const flotte = flotteIntegrale(fusionnerRegistre(regDoc.fiches || {}), parc);
  const r = rapportQuotidien({
    date, moment, synth, accueil, flotte, genereLe: maintenant, convois, cfgOps: cfg,
    immobilisations: immo.liste || [], aVerifier: immo.aVerifier || [],
    depenses: depensesDuJour({ mouvements, demandes }),
  });
  // L'état des pannes est celui du moment du rapport (la Maintenance ne garde pas l'état d'un jour passé)
  r.pannesAuMoment = date < aujourdhui && moment === "soir";
  return r;
}

/** Calcule, écrit et, si demandé, notifie ; une seule notification par rapport */
export async function produireRapport(date, moment, { maintenant = Date.now(), notifier = false } = {}) {
  const r = await calculerRapportQuotidien(date, moment, maintenant);
  const ref = db().doc(`${COLLECTION}/${idRapportQuotidien(date, moment)}`);
  const avant = (await ref.get()).data() || {};
  await ref.set({ ...r, notifieLe: avant.notifieLe || null });
  if (notifier && !avant.notifieLe) {
    const uids = await destinatairesRapport();
    const m = messageRapportPret(r);
    await prevenir(uids, { ...m, tag: `rapport-activite-${idRapportQuotidien(date, moment)}` }, "rapport_jour");
    await ref.set({ notifieLe: maintenant, destinataires: uids.length }, { merge: true });
  }
  return r;
}

/** Planificateur (8 h et 20 h) ; le bilan d'hier manquant est aussi fait */
export async function tournerRapportsQuotidiens(maintenant = Date.now()) {
  const { date: aujourdhui, minutes } = horloge(maintenant);
  const moment = momentDeLHeure(Math.floor(minutes / 60));
  if (!moment) return { rien: true };
  const date = dateDuMoment(moment, aujourdhui);
  const r = await produireRapport(date, moment, { maintenant, notifier: true });
  return { id: idRapportQuotidien(date, moment), ca: r.totaux.ca };
}

export const rapportsActiviteQuotidiens = onSchedule({ schedule: "0 8,20 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "1GiB", timeoutSeconds: 300 }, async () => {
  await tournerRapportsQuotidiens(Date.now());
});

// ---------------------------------------------------------------- Commandes
/** « Le Drive partout » : CA du Drive pour les journées saisies dans ses tableaux de bord (sans rien réécrire en base) */
function avecDrive(rapports, de, a) {
  const jours = joursDrive(donneesDrive().ca, { depuis: de, jusqua: a });
  return rapports.map((r) => (r && jours.has(r.date) ? avecCaDrive(r, jours.get(r.date)) : r));
}
const unAvecDrive = (r) => (r?.date ? avecDrive([r], r.date, r.date)[0] : r);

async function listerRapportsQuotidiens(request) {
  await utilisateur(request);
  const maintenant = Date.now();
  const { date: aujourdhui } = horloge(maintenant);
  // « possibilité de consulter déjà le rapport d'hier » : calculé tout de suite s'il manque (sans notification)
  const hier = ajouterJours(aujourdhui, -1);
  const refHier = db().doc(`${COLLECTION}/${idRapportQuotidien(hier, "matin")}`);
  if (!(await refHier.get()).exists) await produireRapport(hier, "matin", { maintenant });
  const s = await db().collection(COLLECTION).where("date", ">=", ajouterJours(aujourdhui, -62))
    .select("date", "moment", "titre", "genereLe", "totaux").get();
  const liste = avecDrive(s.docs.map((d) => ({ ...d.data() })), ajouterJours(aujourdhui, -62), aujourdhui).map((r) => resumeRapport(r))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.moment === "soir") - (a.moment === "soir"));
  return { liste, aujourdhui, heure: Math.floor(horloge(maintenant).minutes / 60), attendu: dernierRapportAttendu(maintenant) };
}

async function rapportQuotidienCmd(request) {
  await utilisateur(request);
  const maintenant = Date.now();
  const { date: aujourdhui } = horloge(maintenant);
  const v = request.data || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date <= aujourdhui ? v.date : aujourdhui;
  const moment = v.moment === "matin" ? "matin" : "soir";
  if (v.direct === true || (date === aujourdhui && moment === "soir")) {
    const ref = await db().doc(`${COLLECTION}/${idRapportQuotidien(date, moment)}`).get();
    if (ref.exists && v.direct !== true) return { rapport: unAvecDrive(ref.data()) };
    if (date === aujourdhui) return { rapport: { ...(await calculerRapportQuotidien(date, "soir", maintenant)), direct: true, titre: "En direct — aujourd'hui" } };
  }
  const ref = db().doc(`${COLLECTION}/${idRapportQuotidien(date, moment)}`);
  const d = await ref.get();
  if (d.exists) return { rapport: unAvecDrive(d.data()) };
  if (date === aujourdhui && moment === "matin") refus("Le bilan d'aujourd'hui sera prêt demain à 8 h. Ouvrez le rapport en direct.");
  return { rapport: unAvecDrive(await produireRapport(date, moment, { maintenant })) };
}

async function genererRapportQuotidien(request) {
  const u = await utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Seule la Direction peut recalculer un rapport gardé.", "permission-denied");
  const { date: aujourdhui } = horloge();
  const v = request.data || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date <= aujourdhui ? v.date : null;
  if (!date) refus("Date invalide.");
  const moment = v.moment === "matin" ? "matin" : "soir";
  return { rapport: await produireRapport(date, moment, {}) };
}

// ---------------------------------------------------------------- Rapport du mois (v514)
/** Premier mois proposé (budget et grille de tarifs disponibles) */
export const PREMIER_MOIS_RAPPORT = "2026-10";
/** Chiffre d'affaires par mois : depuis janvier 2026 (facturé de la comptabilité ; CA du jour du Drive depuis juin) */
export const PREMIER_MOIS_CA = "2026-01";
const moisValide = (m, aujourdhui) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || "")) && m >= PREMIER_MOIS_RAPPORT && m <= aujourdhui.slice(0, 7);
export function moisProposes(aujourdhui) {
  const l = []; let m = aujourdhui.slice(0, 7);
  while (m >= PREMIER_MOIS_RAPPORT && l.length < 24) {
    l.push(m);
    const [a, mm] = m.split("-").map(Number);
    m = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`;
  }
  return l;
}

async function rapportMensuelActivite(request) {
  await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const v = request.data || {};
  const mois = moisValide(v.mois, aujourdhui) ? v.mois : aujourdhui.slice(0, 7);
  const s = await db().collection(COLLECTION).where("date", ">=", `${mois}-01`).where("date", "<=", `${mois}-31`).get();
  // « Le Drive partout » : les journées saisies dans les tableaux de bord du Drive prennent le CA du Drive
  const drive = donneesDrive();
  const rapports = rapportsAvecDrive(s.docs.map((d) => d.data()), joursDrive(drive.ca, { depuis: `${mois}-01`, jusqua: aujourdhui < `${mois}-31` ? aujourdhui : `${mois}-31` }));
  const rapport = rapportMensuel({ mois, rapports, aujourdhui });
  rapport.facture = factureDuMois(drive.factures, mois);
  rapport.joursDrive = rapports.filter((r) => r.drive && String(r.date).startsWith(`${mois}-`)).map((r) => r.date).filter((d, i, l) => l.indexOf(d) === i).length;
  return { rapport, mois, moisProposes: moisProposes(aujourdhui) };
}

/** Calcule et garde le rapport d'une journée passée qui n'en a pas (sans notification) */
async function preparerJourRapport(request) {
  await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const date = String(request.data?.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= aujourdhui || date < `${PREMIER_MOIS_RAPPORT}-01`) refus("Journée invalide : seulement une journée passée, depuis octobre 2026.");
  const [m, sr] = await Promise.all(["matin", "soir"].map((mo) => db().doc(`${COLLECTION}/${idRapportQuotidien(date, mo)}`).get()));
  if (m.exists || sr.exists) return { date, deja: true };
  const r = await produireRapport(date, "matin", {});
  return { date, ca: r.totaux.ca };
}

// ---------------------------------------------------------------- CA par jour, par mois, mois en cours (21/12/2026)
// Lu dans les rapports gardés ; aujourd'hui = rapport « en direct » (gardé 5 minutes en mémoire, il est long à calculer).
let directCache = { at: 0, date: "", r: null };
async function caPeriodes(request) {
  await utilisateur(request);
  const drive = donneesDrive();
  const maintenant = Date.now();
  const { date: aujourdhui } = horloge(maintenant);
  const v = request.data || {};
  const site = typeof v.site === "string" ? v.site.slice(0, 80) : "";
  const plusAncien = moisDuCa(aujourdhui, PREMIER_MOIS_CA).slice(-1)[0];
  const s = await db().collection(COLLECTION).where("date", ">=", `${plusAncien}-01`)
    .select("date", "moment", "totaux", "sites").get();
  // « Le Drive partout » : une journée saisie dans les tableaux de bord du Drive prend le CA du Drive
  const rapports = rapportsAvecDrive(s.docs.map((d) => d.data()), joursDrive(drive.ca, { depuis: `${plusAncien}-01`, jusqua: aujourdhui }));
  let direct = null;
  if (!rapports.some((r) => r.date === aujourdhui) && v.direct !== false) {
    if (directCache.date === aujourdhui && maintenant - directCache.at < 5 * 60 * 1000) direct = directCache.r;
    else {
      try {
        const r = await calculerRapportQuotidien(aujourdhui, "soir", maintenant);
        direct = { date: r.date, moment: "soir", totaux: r.totaux, sites: r.sites };
        directCache = { at: maintenant, date: aujourdhui, r: direct };
      } catch { direct = null; }
    }
  }
  return {
    ...caParPeriodes({ rapports, direct, aujourdhui, site, premier: PREMIER_MOIS_CA, premierRapport: PREMIER_MOIS_RAPPORT, factures: drive.factures }),
    directIndisponible: !direct && !rapports.some((r) => r.date === aujourdhui),
    drive: { extrait: drive.ca.extrait || null, couverture: drive.ca.couverture || {}, sourceCa: SOURCE_CA_DRIVE, sourceFactures: SOURCE_FACTURES_DRIVE },
  };
}

/** Dernier rapport attendu (pour l'écran) */
export const dernierRapportAttendu = (maintenant = Date.now()) => { const h = horloge(maintenant); return dernierAttendu(h.date, Math.floor(h.minutes / 60)); };

export const COMMANDES_RAPPORTS_QUOTIDIENS = { listerRapportsQuotidiens, rapportQuotidien: rapportQuotidienCmd, genererRapportQuotidien, rapportMensuelActivite, preparerJourRapport, caPeriodes };
