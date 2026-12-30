// =============================================================
// Bons de travail attendus par le service financier (Mme SOULAMA, 13/12/2026). Logique pure : shared/bons/index.js.
//   onPointageJourBons   déclencheur sur pointage_jours : une journée confirmée avec véhicule crée (ou complète) son bon ;
//                        une journée qui n'est plus confirmée (retour, correction, suppression) est retirée du bon
//   listerBons           bons visibles (finance, Direction : tous ; superviseurs : leurs sites et leurs journées)
//   remettreBon          superviseur : n° et photo du bon → « remis » (le décompte s'arrête)
//   deciderBon           service financier : bon reçu, ou refusé (motif) → de nouveau attendu
//   alertesBons          planificateur (toutes les heures) : 7 jours → urgent au superviseur ; 8 jours → Direction, et au
//                        superviseur « vous êtes responsable, vous pénalisez l'entreprise »
//   resumeBonsFinance    planificateur (8 h) : nombre de bons en attente au service financier
// Tout passe par les fonctions : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import {
  diffBons, libelleBon, alertesDues, compteBons, controlerRemise, sitesBons, voitBon, peutRemettreBon, peutConfirmerBon,
  uidsSuperviseursBon, syntheseEtats, avecCloture, libelleCloture, cleBon, regleDuSoir as regleSoir, messageUrgent, messageResponsable, messageDirection, messageResumeFinance, ROLES_FINANCE_BONS,
  messageRetenueFinance, messageRetenueChauffeur, JOURS_RETENUE, MONTANT_RETENUE, avecSuivi, heureDe, libelleSuiviBon, cleImmat,
} from "./shared/bons/index.js";
import { fusionnerConfigOps, accesOps } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { journaliser } from "./journal-notifications.js";
import { bonsAvecBennages } from "./shared/bennages/index.js";
import { bennagesDepuis } from "./bennages.js";

const db = () => getFirestore();
class ErreurBon extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurBon(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lireConfigOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}

// ---------------------------------------------------------------- Notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message, { url = "/?module=pointage", urgent = false } = {}) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { ...message, corps: couperAuMot(message.corps, 400), url };
  await journaliser(liste, msg, url.includes("financier") ? "financier" : "pointage");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url: msg.url, tag: msg.tag || "bons" },
    webpush: { headers: { Urgency: urgent ? "high" : "normal", TTL: "43200" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
async function uidsRoles(roles) {
  const s = await db().collection("utilisateurs").where("roleCaisse", "in", roles).get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}

// ---------------------------------------------------------------- Création depuis le pointage
/** Applique l'écriture d'une journée de pointage aux bons (exportée pour les tests) */
export async function appliquerJourneeAuxBons(id, avant, apres) {
  if (avant || apres) await lireSitesConfig();
  const ram = (j) => (j ? { ...j, site: siteActuel(j.site) } : j);
  const { ajouter, retirer, garder } = diffBons(ram(avant), ram(apres));
  const confirmation = apres?.decision?.valide ? apres.decision : null;
  const chauffeur = apres?.nom || avant?.nom || "";
  for (const b of [...ajouter, ...garder]) {
    const ref = db().doc(`bons/${b.cle}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const x = s.exists ? s.data() : null;
      const journees = [...new Set([...(x?.journees || []), id])];
      const chauffeurs = [...new Set([...(x?.chauffeurs || []), chauffeur].filter(Boolean))];
      const superviseurUids = [...new Set([...(x?.superviseurUids || []), confirmation?.par?.uid].filter(Boolean))];
      const superviseurs = [...new Set([...(x?.superviseurs || []), confirmation?.par?.nom].filter(Boolean))];
      const etatJ = { produit: b.produit !== false, motif: b.motif || "", panne: !!b.panne };
      const etats = { ...(x?.etats || {}), [id]: etatJ };
      const agg = avecCloture(avecSuivi(syntheseEtats(journees, etats), x?.suivi), x?.cloture);
      const avantStatut = x?.statut || null;
      let statut = avantStatut;
      if (!x || avantStatut === "annule") statut = agg.produit ? "attendu" : "non_produit";
      else if (avantStatut === "non_produit" && agg.produit) statut = "attendu";
      else if (avantStatut === "attendu" && !agg.produit) statut = "non_produit";
      const memeEtat = JSON.stringify(x?.etats?.[id] || null) === JSON.stringify(etatJ);
      if (x && statut === avantStatut && memeEtat && journees.length === (x.journees || []).length && chauffeurs.length === (x.chauffeurs || []).length) return;
      const devientAttendu = statut === "attendu" && avantStatut !== "attendu";
      const action = !x ? (agg.produit ? (b.depuis && b.motif === "" && regleSoir(b) ? "Bon attendu (journée complète confirmée par le chauffeur)" : "Bon attendu (journée confirmée)") : `Pas de bon : ${agg.motif}`)
        : avantStatut === "annule" ? (agg.produit ? "Bon de nouveau attendu (journée confirmée)" : `Pas de bon : ${agg.motif}`)
        : statut !== avantStatut ? (statut === "attendu" ? "Bon attendu (journée complète confirmée)" : `Pas de bon : ${agg.motif}`)
        : `Journée ajoutée : ${chauffeur}`;
      tx.set(ref, {
        ...b, libelle: libelleBon(b), journees, chauffeurs, superviseurUids, superviseurs, etats, statut,
        motif: agg.motif, panne: agg.panne,
        ...(devientAttendu ? { confirmeLe: Number(b.depuis || confirmation?.at) || Date.now(), alertes: {} } : {}),
        ...(!x || avantStatut === "annule" ? { creeLe: Date.now() } : {}),
        histo: FieldValue.arrayUnion({ at: Date.now(), action, par: confirmation?.par || null }),
        majLe: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
  }
  for (const cle of retirer) {
    const ref = db().doc(`bons/${cle}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) return;
      const x = s.data();
      const journees = (x.journees || []).filter((j) => j !== id);
      const etats = { ...(x.etats || {}) };
      delete etats[id];
      const ouvert = ["attendu", "non_produit"].includes(x.statut);
      const annule = !journees.length && ouvert && x.suivi?.statut !== "complet";
      const agg = avecCloture(avecSuivi(syntheseEtats(journees, etats), x.suivi), x.cloture);
      const statut = annule ? "annule" : ouvert ? (agg.produit ? "attendu" : "non_produit") : x.statut;
      tx.set(ref, {
        journees, etats, statut, ...(ouvert && !annule ? { motif: agg.motif, panne: agg.panne } : {}),
        ...(statut === "attendu" && x.statut !== "attendu" ? { confirmeLe: Date.now(), alertes: {} } : {}),
        histo: FieldValue.arrayUnion({ at: Date.now(), action: annule ? "Bon annulé : la journée n'est plus confirmée" : "Journée retirée du bon (plus confirmée)" }),
        majLe: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
  }
  return { ajoutes: ajouter.length, retires: retirer.length };
}

/**
 * Clôture du soir (16/12/2026) : la décision du superviseur sur chaque véhicule est posée sur son bon (créé s'il manque,
 * quand le chauffeur n'a pas encore pointé sa fin de journée). Un bon déjà remis ou reçu garde son état.
 */
export async function appliquerClotureAuxBons({ date, site, vehicules = [], par }) {
  const at = Date.now();
  let attendus = 0;
  for (const v of vehicules) {
    if (!v.decision) continue;
    const cloture = { ...v.decision, par, at };
    const ref = db().doc(`bons/${cleBon(v.plaque, date, v.service)}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const x = s.exists ? s.data() : null;
      if (x?.cloture && JSON.stringify({ ...x.cloture, par: null, at: null }) === JSON.stringify({ ...cloture, par: null, at: null })) return;
      const journees = [...new Set([...(x?.journees || []), ...(v.journees || [])])];
      const chauffeurs = [...new Set([...(x?.chauffeurs || []), ...(v.chauffeurs || []).map((c) => c.nom)].filter(Boolean))];
      const ouvert = !x || ["attendu", "non_produit", "annule"].includes(x.statut);
      const agg = avecCloture(avecSuivi(syntheseEtats(journees, x?.etats || {}), x?.suivi), cloture);
      const statut = ouvert ? (agg.produit ? "attendu" : "non_produit") : x.statut;
      const base = { cle: ref.id, plaque: v.plaque, date, service: v.service, site, libelle: libelleBon({ plaque: v.plaque, date, service: v.service }) };
      tx.set(ref, {
        ...(x ? {} : { ...base, etats: {}, creeLe: at }), journees, chauffeurs, cloture, duree: v.decision.duree || null,
        superviseurUids: [...new Set([...(x?.superviseurUids || []), par?.uid].filter(Boolean))],
        superviseurs: [...new Set([...(x?.superviseurs || []), par?.nom].filter(Boolean))],
        ...(ouvert ? { statut, motif: agg.motif, panne: agg.panne } : {}),
        ...(ouvert && statut === "attendu" && x?.statut !== "attendu" ? { confirmeLe: at, alertes: {} } : {}),
        histo: FieldValue.arrayUnion({ at, action: libelleCloture(cloture), par: par || null }),
        majLe: FieldValue.serverTimestamp(),
      }, { merge: true });
      if (statut === "attendu") attendus += 1;
    });
  }
  return { attendus };
}

/**
 * Confirmation du convoi par l'agent de suivi (v623) : convoi fait du début à la fin → bon attendu (créé s'il manque), avec
 * l'immatriculation, la date, le service et l'heure de la confirmation. Une réponse changée en « problème » retire la
 * confirmation du bon (le bon reste s'il a d'autres raisons d'être attendu, sinon il est annulé).
 * Renvoie { cle, libelle, statut, cree } ou null.
 */
export async function appliquerSuiviAuxBons({ date, plaque, site = "", service = "jour", suivi = null }) {
  if (!date || !cleImmat(plaque)) return null;
  const ref = db().doc(`bons/${cleBon(plaque, date, service)}`);
  let res = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const x = s.exists ? s.data() : null;
    const complet = suivi?.statut === "complet";
    if (!x && !complet) return;
    if (!complet && x?.suivi?.statut !== "complet") return;
    const at = Number(suivi?.at) || Date.now();
    const journees = x?.journees || [];
    const agg = avecCloture(avecSuivi(syntheseEtats(journees, x?.etats || {}), complet ? suivi : null), x?.cloture);
    const ouvert = !x || ["attendu", "non_produit", "annule"].includes(x.statut);
    const sansRaison = !journees.length && typeof x?.cloture?.travaille !== "boolean";
    const statut = !ouvert ? x.statut : agg.produit ? "attendu" : sansRaison ? "annule" : "non_produit";
    const base = { cle: ref.id, plaque: String(plaque).trim().toUpperCase(), date, service: service === "nuit" ? "nuit" : "jour", site };
    const action = complet ? `${libelleSuiviBon(suivi)} : bon attendu` : "Le suivi des convois signale un problème : confirmation du convoi retirée";
    tx.set(ref, {
      ...(x ? {} : { ...base, libelle: libelleBon(base), journees: [], chauffeurs: [], etats: {}, creeLe: at }),
      suivi: complet ? { statut: "complet", par: suivi.par || null, at, heure: heureDe(at) } : FieldValue.delete(),
      ...(complet && !x?.heure ? { heure: heureDe(at) } : {}),
      ...(ouvert ? { statut, motif: agg.motif, panne: agg.panne } : {}),
      ...(ouvert && statut === "attendu" && x?.statut !== "attendu" ? { confirmeLe: at, alertes: {} } : {}),
      histo: FieldValue.arrayUnion({ at, action, par: suivi?.par || null }),
      majLe: FieldValue.serverTimestamp(),
    }, { merge: true });
    res = { cle: ref.id, libelle: libelleBon(x || base), statut, cree: !x, heure: heureDe(at) };
  });
  return res;
}

export const onPointageJourBons = onDocumentWritten({ document: "pointage_jours/{id}", region: "europe-west1" }, async (event) => {
  const avant = event.data?.before?.exists ? event.data.before.data() : null;
  const apres = event.data?.after?.exists ? event.data.after.data() : null;
  await appliquerJourneeAuxBons(event.params.id, avant, apres).catch((e) => console.error("Bons :", e.message));
});

// ---------------------------------------------------------------- Commandes
async function listerBons(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  const sites = sitesBons(u, cfg);
  const recents = Date.now() - 30 * 86400000;
  const [ouverts, recus] = await Promise.all([
    db().collection("bons").where("statut", "in", ["attendu", "remis", "non_produit"]).get(),
    db().collection("bons").where("recuLe", ">=", recents).get(),
  ]);
  // Journées non complètes (15/12/2026) : bons en grisé avec le motif, 14 derniers jours
  const depuisGris = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const bons = [...ouverts.docs.filter((d) => d.data().statut !== "non_produit" || String(d.data().date || "") >= depuisGris), ...recus.docs.filter((d) => d.data().statut === "recu")].map((d) => ({ cle: d.id, ...d.data() })).filter((b) => voitBon(u, b, sites))
    .map((b) => ({ ...b, peutRemettre: peutRemettreBon(u, b, cfg) }));
  // Bennages (16/12/2026) : chaque camion benné = un voyage estimé sur son bon
  const depuisBen = new Date(Date.now() - 32 * 86400000).toISOString().slice(0, 10);
  let bennages = [];
  try { bennages = await bennagesDepuis(depuisBen); } catch { bennages = []; }
  const visibles = bennages.filter((b) => sites === null || (sites || []).includes(b.site));
  const avec = bonsAvecBennages(bons, visibles);
  return { bons: avec.bons, bennagesSansBon: avec.sansBon.slice(0, 200), sites, finance: peutConfirmerBon(u), compte: compteBons(bons), maintenant: Date.now() };
}

async function remettreBon(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  const cle = texte(request.data?.cle, 80);
  const numero = texte(request.data?.numero, 40);
  const p = request.data?.photo;
  const photo = p?.path && /^photos\/bl\/[\w.-]+$/.test(String(p.path)) ? { path: String(p.path), url: String(p.url || "").slice(0, 600), at: Number(p.at) || Date.now() } : null;
  const erreur = controlerRemise({ numero, photo });
  if (erreur) refus(erreur, "invalid-argument");
  const ref = db().doc(`bons/${cle}`);
  let bon = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Bon introuvable.", "not-found");
    bon = { cle, ...s.data() };
    if (!peutRemettreBon(u, bon, cfg)) refus("Réservé aux superviseurs du site.", "permission-denied");
    if (bon.statut !== "attendu") refus(bon.statut === "recu" ? "Ce bon est déjà reçu par la finance." : "Ce bon est déjà remis.");
    tx.update(ref, {
      statut: "remis", remise: { numero, photo, par: { uid: u.uid, nom: u.nom }, at: Date.now() },
      histo: FieldValue.arrayUnion({ at: Date.now(), action: `Bon remis (n° ${numero})`, par: { uid: u.uid, nom: u.nom } }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true, libelle: libelleBon(bon) };
}

async function deciderBon(request) {
  const u = await utilisateur(request);
  if (!peutConfirmerBon(u)) refus("Réservé au service financier.", "permission-denied");
  const cle = texte(request.data?.cle, 80);
  const recu = request.data?.decision === "recu";
  const motif = texte(request.data?.motif, 300);
  if (!recu && motif.length < 4) refus("Indiquez pourquoi le bon est refusé.", "invalid-argument");
  const ref = db().doc(`bons/${cle}`);
  let bon = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Bon introuvable.", "not-found");
    bon = { cle, ...s.data() };
    if (bon.statut !== "remis" && !(recu && bon.statut === "attendu")) refus("Ce bon n'est pas à confirmer.");
    const par = { uid: u.uid, nom: u.nom };
    tx.update(ref, recu
      ? { statut: "recu", recuLe: Date.now(), reception: { par, at: Date.now() }, histo: FieldValue.arrayUnion({ at: Date.now(), action: "Bon reçu par la finance", par }), majLe: FieldValue.serverTimestamp() }
      : { statut: "attendu", refus: FieldValue.arrayUnion({ at: Date.now(), par, motif, remise: bon.remise || null }), remise: null, histo: FieldValue.arrayUnion({ at: Date.now(), action: "Bon refusé par la finance", motif, par }), majLe: FieldValue.serverTimestamp() });
  });
  if (!recu) {
    const cfg = await lireConfigOps();
    await prevenir(uidsSuperviseursBon(bon, cfg), { titre: `Bon refusé : ${libelleBon(bon)}`, corps: `Le service financier a refusé le bon : ${motif}. Remettez-le de nouveau.`, tag: `bon-${cle}` }, { urgent: true })
      .catch((e) => console.error("Bon refusé :", e.message));
  }
  return { ok: true };
}

/**
 * Accueil des Opérations (19/12/2026, Mme SOULAMA : « les bons ne sont pas comptabilisés ») : bons de travail d'un jour, tous
 * statuts sauf annulé, allégés. Comptes des Opérations : tous les sites (ils voient déjà convois et pointages) ; sinon les sites
 * du superviseur, comme la liste des bons.
 */
async function bonsDuJour(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) ? request.data.date : new Date().toISOString().slice(0, 10);
  const sites = accesOps(u, cfg) ? null : sitesBons(u, cfg);
  const s = await db().collection("bons").where("date", "==", date).get();
  const bons = s.docs.map((d) => ({ cle: d.id, ...d.data() }))
    .filter((b) => b.statut !== "annule" && voitBon(u, b, sites))
    .map((b) => ({
      cle: b.cle, plaque: b.plaque || "", date: b.date, service: b.service === "nuit" ? "nuit" : "jour", site: siteActuel(b.site || "") || b.site || "",
      statut: b.statut || "attendu", numero: b.remise?.numero || "", photo: b.remise?.photo?.url || "", chauffeurs: (b.chauffeurs || []).slice(0, 6),
      motif: b.motif || "", superviseurs: (b.superviseurs || []).slice(0, 4), confirmeLe: Number(b.confirmeLe) || null, recuLe: Number(b.recuLe) || null,
      duree: b.duree || b.cloture?.duree || null, remisLe: Number(b.remise?.at) || null, superviseurUids: (b.superviseurUids || []).slice(0, 20),
      heure: b.heure || b.suivi?.heure || "", suivi: b.suivi ? { statut: b.suivi.statut, heure: b.suivi.heure || "", par: b.suivi.par?.nom || "" } : null,
    }));
  return { date, bons };
}

/** Direction : bons des journées déjà confirmées depuis une date (mise en service, rien d'avant n'est repris par défaut) */
async function rattraperBonsPointage(request) {
  const u = await utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Réservé à la Direction.", "permission-denied");
  const depuis = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.depuis || "")) ? request.data.depuis : new Date().toISOString().slice(0, 10);
  const s = await db().collection("pointage_jours").where("date", ">=", depuis).get();
  let ajoutes = 0;
  for (const d of s.docs) if (["validee", "declaree"].includes(d.data().etat)) ajoutes += (await appliquerJourneeAuxBons(d.id, null, d.data())).ajoutes;
  return { depuis, journees: s.size, bons: ajoutes };
}

export const COMMANDES_BONS = { listerBons, remettreBon, deciderBon, rattraperBonsPointage, bonsDuJour };

// ---------------------------------------------------------------- Planificateurs
/** 7 jours : urgent au superviseur ; 8 jours : Direction, et au superviseur « vous êtes responsable » (exportée pour les tests) */
export async function tournerAlertesBons(now = Date.now()) {
  const s = await db().collection("bons").where("statut", "==", "attendu").get();
  const bons = s.docs.map((d) => ({ cle: d.id, ref: d.ref, ...d.data() })).map((b) => ({ ...b, dues: alertesDues(b, now) })).filter((b) => b.dues.length);
  if (!bons.length) return { urgents: 0, direction: 0, retenues: 0 };
  const cfg = await lireConfigOps();
  const parSup = { J7: new Map(), J8: new Map() };
  for (const b of bons) for (const a of b.dues.filter((x) => x !== "J10")) for (const uid of uidsSuperviseursBon(b, cfg)) {
    if (!parSup[a].has(uid)) parSup[a].set(uid, []);
    parSup[a].get(uid).push(b);
  }
  for (const [uid, l] of parSup.J7) await prevenir([uid], { ...messageUrgent(l), tag: "bons-urgent" }, { urgent: true }).catch((e) => console.error("Bons J7 :", e.message));
  for (const [uid, l] of parSup.J8) await prevenir([uid], { ...messageResponsable(l), tag: "bons-responsable" }, { urgent: true }).catch((e) => console.error("Bons J8 :", e.message));
  const direction = bons.filter((b) => b.dues.includes("J8"));
  if (direction.length) {
    const noms = [...new Set(direction.flatMap((b) => b.superviseurs || []))];
    await prevenir(await uidsRoles(["DG"]), { ...messageDirection(direction, noms), tag: "bons-direction" }, { url: "/?module=financier", urgent: true }).catch((e) => console.error("Bons Direction :", e.message));
  }
  // Tongon (17/12/2026) : 10 jours sans bon → retenue de 5 000 F au chauffeur (Finance, Direction, chauffeur)
  const retenues = bons.filter((b) => b.dues.includes("J10"));
  if (retenues.length) {
    await prevenir([...new Set([...await uidsRoles(ROLES_FINANCE_BONS), ...await uidsRoles(["DG"])])], { ...messageRetenueFinance(retenues), tag: "bons-retenue" }, { url: "/?module=financier", urgent: true })
      .catch((e) => console.error("Bons retenue :", e.message));
    for (const b of retenues) {
      const uids = (await Promise.all((b.journees || []).map((id) => db().doc(`pointage_jours/${id}`).get()))).map((d) => d.data()?.uid).filter(Boolean);
      if (uids.length) await prevenir([...new Set(uids)], { ...messageRetenueChauffeur(b), tag: `bon-retenue-${b.cle}` }, { urgent: true }).catch((e) => console.error("Retenue chauffeur :", e.message));
    }
  }
  for (const b of bons) {
    const action = b.dues.includes("J10") ? `${JOURS_RETENUE} jours sans bon : retenue de ${MONTANT_RETENUE} F demandée (Finance, Direction, chauffeur)`
      : b.dues.includes("J8") ? "8 jours : Direction prévenue, superviseur déclaré responsable" : "7 jours : alerte urgente au superviseur";
    await b.ref.update({
      alertes: { ...(b.alertes || {}), ...Object.fromEntries(b.dues.map((a) => [a, now])) },
      ...(b.dues.includes("J10") ? { retenue: { montant: MONTANT_RETENUE, demandeeLe: now, chauffeurs: b.chauffeurs || [] } } : {}),
      histo: FieldValue.arrayUnion({ at: now, action }),
    });
  }
  return { urgents: bons.filter((b) => b.dues.includes("J7")).length, direction: direction.length, retenues: retenues.length };
}
export const alertesBons = onSchedule({ schedule: "0 * * * *", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerAlertesBons().catch((e) => console.error("Alertes bons :", e.message));
});

/** Nombre de bons en attente, chaque matin, au service financier (exportée pour les tests) */
export async function tournerResumeBonsFinance(now = Date.now()) {
  const s = await db().collection("bons").where("statut", "in", ["attendu", "remis"]).get();
  const c = compteBons(s.docs.map((d) => d.data()), now);
  if (!c.attendus && !c.remis) return c;
  await prevenir(await uidsRoles(ROLES_FINANCE_BONS), { ...messageResumeFinance(c), tag: "bons-finance" }, { url: "/?module=financier" });
  return c;
}
export const resumeBonsFinance = onSchedule({ schedule: "0 8 * * *", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerResumeBonsFinance().catch((e) => console.error("Résumé bons :", e.message));
});
