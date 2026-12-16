// =============================================================
// Clôture de la journée d'un site par le superviseur (Mme SOULAMA, 16/12/2026). Logique pure : shared/pointage/cloture.js.
//   apercuCloture        véhicules et personnes du site à une date, avec la proposition tirée du pointage
//   cloturerJourneeSite  décisions du superviseur → pointage_clotures/{date}_{cleSite}, bons de travail (attendus ou pas de
//                        bon), journées des personnes (`cloture`, visible dans leur dossier), notifications : Direction (nombre
//                        de camions et d'engins), service financier (immatriculations, chauffeurs, opérateurs, journée
//                        complète ou demi-journée, jour et nuit), RH (personnes au travail)
//   listerClotures       clôtures d'une période (finance, Direction, RH, superviseurs)
//   etatClotureSite      (pour la fin de journée du superviseur) véhicules du jour pas encore confirmés
// Lecture et écriture par les commandes : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import {
  journeeDuSite, appliquerDecisions, nonDecides, personnesApresCloture, resumeCloture, messageDirectionCloture,
  messageFinanceCloture, messageRhCloture,
} from "./shared/pointage/cloture.js";
import { cleSite, estSuperviseurFonction, estResponsableNomme, horloge } from "./shared/pointage/index.js";
import { peutValiderSite } from "./shared/pointage/validateurs.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { accesRH } from "./shared/rh/index.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { journaliser } from "./journal-notifications.js";
import { appliquerClotureAuxBons } from "./bons.js";
import { lireConfigPointage } from "./pointage.js";

const db = () => getFirestore();
class ErreurCloture extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurCloture(code, m); };
const JOURS_MAX = 7;
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", c: t.c || null, roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  u.admin = u.support || u.c === "DG";
  return u;
}
function dateDemandee(v) {
  const aujourdhui = horloge().date;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : aujourdhui;
  if (d > aujourdhui) refus("On ne clôture pas une journée à venir.", "invalid-argument");
  if (d < decaler(aujourdhui, -JOURS_MAX)) refus(`Clôture possible sur les ${JOURS_MAX} derniers jours seulement.`, "invalid-argument");
  return d;
}
const lireRegistre = async () => fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {});
const idCloture = (date, site) => `${date}_${cleSite(site)}`;

/** Journées de la date, sites ramenés au nom actuel (second service compris) */
async function journeesDu(date) {
  await lireSitesConfig();
  return (await db().collection("pointage_jours").where("date", "==", date).get()).docs.map((d) => {
    const j = { id: d.id, ...d.data() };
    return { ...j, site: siteActuel(j.site), ...(j.second ? { second: { ...j.second, site: siteActuel(j.second.site || j.site) } } : {}) };
  });
}

const dans = (l, uid) => (Array.isArray(l) ? l : []).some((x) => x?.uid === uid);
/** Clôturer : valideurs du site, superviseurs et responsables du pointage et des Opérations, superviseur pointé sur le site */
export function peutCloturer(u, { config, cfgOps, journees = [], site }) {
  if (!u) return false;
  if (u.admin) return true;
  if (peutValiderSite({ uid: u.uid }, config, site)) return true;
  if ((config?.superviseurUids || []).includes(u.uid) && !estResponsableNomme(u.nom)) return true;
  if (dans(cfgOps?.responsables, u.uid) || dans(cfgOps?.coordinateurs, u.uid) || dans(cfgOps?.superviseurs, u.uid)) return true;
  if ((cfgOps?.dispatcheurs || []).some((x) => x?.uid === u.uid && (x.sites || []).includes(site))) return true;
  return journees.some((j) => j.uid === u.uid && j.site === site && estSuperviseurFonction(j.fonction));
}

/** Véhicules, décisions déjà prises, personnes et résumé d'un site à une date */
async function etatJournee(site, date) {
  const [journees, registre, s] = await Promise.all([journeesDu(date), lireRegistre(), db().doc(`pointage_clotures/${idCloture(date, site)}`).get()]);
  const ancienne = s.exists ? s.data() : null;
  const anciennes = Object.fromEntries((ancienne?.vehicules || []).filter((v) => v.decision).map((v) => [v.cle, v.decision]));
  const base = journeeDuSite({ journees, site, date, registre });
  return { journees, base, ancienne, anciennes };
}

/** Pour la fin de journée du superviseur : véhicules de jour du site pas encore confirmés */
export async function etatClotureSite(site, date) {
  const { base, anciennes } = await etatJournee(site, date);
  const { vehicules } = appliquerDecisions(base.vehicules, {}, anciennes);
  return { nonDecides: nonDecides(vehicules, "jour") };
}

const lireConfigs = async () => {
  const [config, o] = await Promise.all([lireConfigPointage(), db().doc("ops_config/config").get()]);
  return { config, cfgOps: fusionnerConfigOps(o.data()) };
};
function siteDemande(v) {
  const site = siteActuel(String(v || "").trim());
  if (!site || site === "Hors site") refus("Choisissez le site à clôturer.", "invalid-argument");
  return site;
}

async function apercuCloture(request) {
  const u = await utilisateur(request);
  await lireSitesConfig();
  const site = siteDemande(request.data?.site);
  const date = dateDemandee(request.data?.date);
  const [{ base, ancienne, anciennes, journees }, { config, cfgOps }] = await Promise.all([etatJournee(site, date), lireConfigs()]);
  const { vehicules } = appliquerDecisions(base.vehicules, {}, anciennes);
  const personnes = personnesApresCloture(base.personnes, vehicules);
  return {
    site, date, vehicules, personnes, resume: resumeCloture(vehicules, personnes),
    cloture: ancienne ? { par: ancienne.par || null, at: ancienne.at || null, version: ancienne.version || 1 } : null,
    peut: peutCloturer(u, { config, cfgOps, journees, site }),
  };
}

// ---------------------------------------------------------------- Notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message, url, module) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { ...message, corps: couperAuMot(message.corps, 480), url };
  await journaliser(liste, msg, module);
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url, tag: msg.tag || "cloture" },
    webpush: { headers: { Urgency: "normal", TTL: "43200" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Direction, service financier (RAF, caisse) et RH (comptes RH du pointage, habilités RH, RH nommée) */
async function destinataires(config) {
  const [comptes, rh] = await Promise.all([db().collection("utilisateurs").get(), db().doc("rh_config/config").get()]);
  const actifs = comptes.docs.filter((d) => d.data().actif !== false).map((d) => ({ uid: d.id, ...d.data() }));
  return {
    direction: actifs.filter((x) => x.roleCaisse === "DG").map((x) => x.uid),
    finance: actifs.filter((x) => ["RAF", "CAISSE"].includes(x.roleCaisse)).map((x) => x.uid),
    rh: [...new Set([...(config.rhUids || []), ...(rh.data()?.habiliteUids || []), ...actifs.filter((x) => estResponsableNomme(x.nom)).map((x) => x.uid)])],
  };
}

async function cloturerJourneeSite(request) {
  const u = await utilisateur(request);
  await lireSitesConfig();
  const site = siteDemande(request.data?.site);
  const date = dateDemandee(request.data?.date);
  const [{ base, ancienne, anciennes, journees }, { config, cfgOps }] = await Promise.all([etatJournee(site, date), lireConfigs()]);
  if (!peutCloturer(u, { config, cfgOps, journees, site })) refus("Réservé aux superviseurs du site et à la Direction.", "permission-denied");
  const { erreur, vehicules } = appliquerDecisions(base.vehicules, request.data?.decisions || {}, anciennes);
  if (erreur) refus(erreur, "invalid-argument");
  const reste = nonDecides(vehicules, "jour");
  if (reste.length) refus(`Confirmez aussi : ${reste.map((v) => v.plaque).join(", ")} (a travaillé ou non).`, "invalid-argument");
  const personnes = personnesApresCloture(base.personnes, vehicules);
  const resume = resumeCloture(vehicules, personnes);
  const par = { uid: u.uid, nom: u.nom };
  const at = Date.now();
  const signature = JSON.stringify({ v: vehicules.map((v) => [v.cle, v.decision]), p: personnes.map((p) => [p.nom, p.service, p.duree]) });
  const change = !ancienne || ancienne.signature !== signature;
  const version = (ancienne?.version || 0) + (change ? 1 : 0);
  await db().doc(`pointage_clotures/${idCloture(date, site)}`).set({
    date, site, vehicules, personnes: personnes.map(({ id, chemin, ...p }) => ({ ...p, journee: id })), resume, par, at, version, signature,
    histo: FieldValue.arrayUnion({ at, par, action: ancienne ? `Clôture mise à jour (version ${version})` : "Journée clôturée", resume }),
    majLe: FieldValue.serverTimestamp(),
  }, { merge: true });
  // Bons de travail : la décision du superviseur l'emporte
  const bons = await appliquerClotureAuxBons({ date, site, vehicules, par }).catch((e) => { console.error("Clôture / bons :", e.message); return { attendus: 0 }; });
  // Journées des personnes : `cloture` (visible dans leur dossier, jours travaillés)
  const parId = new Map(journees.map((j) => [j.id, j]));
  let lot = db().batch(); let n = 0;
  for (const p of personnes) {
    const j = parId.get(p.id);
    if (!j) continue;
    const cl = { duree: p.duree, nonTravail: p.nonTravail || "", site, par, at };
    const avant = p.chemin ? j.second?.cloture : j.cloture;
    if (avant && avant.duree === cl.duree && (avant.nonTravail || "") === cl.nonTravail) continue;
    lot.update(db().doc(`pointage_jours/${p.id}`), { [`${p.chemin}cloture`]: cl, histo: FieldValue.arrayUnion({ at, par, action: `Journée du site clôturée par le superviseur : ${cl.duree === "demi" ? "demi-journée" : "journée complète"}${cl.nonTravail ? ` (véhicule arrêté : ${cl.nonTravail})` : ""}` }) });
    if (++n >= 400) { await lot.commit(); lot = db().batch(); n = 0; }
  }
  if (n) await lot.commit();
  let notifies = false;
  if (change) {
    const d = await destinataires(config);
    const majour = !!ancienne;
    await Promise.all([
      prevenir(d.direction, { ...messageDirectionCloture({ site, date, resume, majour }), tag: `cloture-dg-${idCloture(date, site)}` }, "/?module=financier", "pointage"),
      prevenir(d.finance, { ...messageFinanceCloture({ site, date, vehicules, resume, majour }), tag: `cloture-fin-${idCloture(date, site)}` }, "/?module=financier", "financier"),
      prevenir(d.rh, { ...messageRhCloture({ site, date, personnes, majour }), tag: `cloture-rh-${idCloture(date, site)}` }, "/?module=rh", "rh"),
    ]).catch((e) => console.error("Clôture / notifications :", e.message));
    notifies = true;
  }
  return { ok: true, site, date, resume, version, bonsAttendus: bons.attendus, notifies };
}

/** Finance, Direction, RH, responsables du pointage et acteurs des Opérations */
async function listerClotures(request) {
  const u = await utilisateur(request);
  await lireSitesConfig();
  const [{ config, cfgOps }, rh] = await Promise.all([lireConfigs(), db().doc("rh_config/config").get()]);
  const finance = u.admin || ["RAF", "CAISSE"].includes(u.c);
  const ok = finance || accesRH(u, rh.data() || {}) || (config.superviseurUids || []).includes(u.uid) || estResponsableNomme(u.nom)
    || dans(cfgOps.responsables, u.uid) || dans(cfgOps.coordinateurs, u.uid) || dans(cfgOps.superviseurs, u.uid) || (cfgOps.dispatcheurs || []).some((x) => x?.uid === u.uid);
  if (!ok) refus("Réservé au service financier, à la RH, aux superviseurs et à la Direction.", "permission-denied");
  const aujourdhui = horloge().date;
  const fin = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.fin || "")) ? request.data.fin : aujourdhui;
  let debut = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.debut || "")) ? request.data.debut : decaler(fin, -6);
  if (debut > fin) refus("Période inversée.", "invalid-argument");
  if (debut < decaler(fin, -61)) debut = decaler(fin, -61);
  const s = await db().collection("pointage_clotures").where("date", ">=", debut).where("date", "<=", fin).get();
  const clotures = s.docs.map((d) => {
    const x = d.data();
    return { id: d.id, date: x.date, site: siteActuel(x.site), resume: x.resume || {}, par: x.par || null, at: x.at || null, version: x.version || 1,
      vehicules: (x.vehicules || []).map((v) => ({ cle: v.cle, plaque: v.plaque, service: v.service, type: v.type, chauffeurs: v.chauffeurs || [], decision: v.decision || null })),
      personnes: (x.personnes || []).map((p) => ({ nom: p.nom, fonction: p.fonction || "", service: p.service, duree: p.duree, operateur: !!p.operateur, vehicules: p.vehicules || [], nonTravail: p.nonTravail || "" })) };
  }).sort((a, b) => (a.date === b.date ? a.site.localeCompare(b.site) : b.date.localeCompare(a.date)));
  return { debut, fin, clotures, finance };
}

export const COMMANDES_CLOTURES = { apercuCloture, cloturerJourneeSite, listerClotures };
