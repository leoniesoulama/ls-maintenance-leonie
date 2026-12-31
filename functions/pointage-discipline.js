// =============================================================
// Règles après le départ de décembre 2026 (Mme SOULAMA, 31/12/2026), côté serveur :
//   - contrôle central : un jour déclaré « Malade » (journée pas retournée), et à partir de la veille de la fin du
//     contrat (démission enregistrée par la RH), aucune commande de validation (COMMANDES_VALIDATION) ;
//   - ordres de mission du personnel du siège : pointage_missions/{id} { numero, nom, cleNom, uid, du, au, lieu, objet,
//     vehicule, par, at, annule } ; « Mission » et « Mixte » au siège exigent un ordre valable le jour du pointage ;
//   - certificats médicaux : pointage_certificats/{id} { cle, nom, cleNom, uid, du, au, photo, medecin, note, par, at } ;
//   - chaque matin (à partir de 9 h) : rappel du certificat le lendemain du premier jour malade, alerte RH + Direction à
//     48 heures ; liste des journées des bureaux d'Abidjan d'hier pas encore confirmées, à la RH.
// Tout est lu et écrit par commandes : aucune règle Firestore à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  estCommandeValidation, MESSAGE_VALIDATION_MALADE, messageValidationFinContrat, droitsRetires,
  nettoyerMission, controlerMission, joursMission, ordreValable, peutDonnerMission, missionExigee, MESSAGE_SANS_ORDRE,
  nettoyerCertificat, controlerCertificat, joursCertificat, maladesSansCertificat, estBureau, texteRetard,
} from "./shared/pointage/discipline.js";
import { horloge } from "./shared/pointage/index.js";
import { cleMots } from "./shared/rh/sortie.js";
import { toujoursAutorise } from "./noms-acces.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { prevenir, destinataires } from "./arrivees.js";

const db = () => getFirestore();
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => horloge().date;
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dateFr = (d) => String(d || "").split("-").reverse().join("/");

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || null, m: t.m || null, support: t.t === true };
}
async function uidsDirection() {
  const s = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}
/** Compte d'une personne par son nom (mots dans n'importe quel ordre, un seul compte) */
async function uidParNom(nom) {
  const cle = cleMots(nom);
  if (!cle) return null;
  const tous = (await db().collection("utilisateurs").get()).docs.filter((d) => d.data().actif !== false && cleMots(d.data().nom) === cle);
  return tous.length === 1 ? tous[0].id : null;
}

// ---------------------------------------------------------------- Contrôle central des validations
/** Journées du jour de la personne (par son compte, puis par son nom) */
async function journeesDuJour(auth, date) {
  const [parUid, parNom] = await Promise.all([
    db().collection("pointage_jours").where("uid", "==", auth.uid).where("date", "==", date).get(),
    auth.nom ? db().collection("pointage_jours").where("nom", "==", auth.nom).where("date", "==", date).get() : Promise.resolve({ docs: [] }),
  ]);
  const vus = new Map();
  for (const d of [...parUid.docs, ...parNom.docs]) vus.set(d.id, d.data());
  return [...vus.values()];
}
/**
 * Appelé par traiterCommande avant toute commande : refuse une validation un jour déclaré malade, ou à partir de la
 * veille de la fin du contrat. Jamais pour le support. Une erreur de lecture ne bloque pas (on ne gêne pas le travail).
 */
export async function controlerValidation(type, auth) {
  if (!estCommandeValidation(type) || !auth?.uid || auth.token?.t === true) return;
  if (toujoursAutorise(auth.nom)) return; // Mme TANO : toujours ses validations, même en arrêt maladie (31/12/2026)
  const date = aujourdhui();
  let malade = false;
  let fin = null;
  try {
    const [jours, profil] = await Promise.all([journeesDuJour(auth, date), db().doc(`utilisateurs/${auth.uid}`).get()]);
    malade = jours.some((j) => j.situation === "malade" && j.etat !== "retournee");
    fin = profil.data()?.finContrat || null;
  } catch (e) {
    console.error("Contrôle des validations :", e.message);
    return;
  }
  if (malade) refus(MESSAGE_VALIDATION_MALADE, "permission-denied");
  if (fin?.statut === "en_cours" && droitsRetires(fin.dateFin, date)) refus(messageValidationFinContrat(fin.dateFin), "permission-denied");
}

// ---------------------------------------------------------------- Ordres de mission
async function lireCfgOps() {
  return fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
}
/** Ordre de mission valable ce jour-là pour cette personne (par le nom, mots dans le désordre), ou null */
export async function ordreDuJour({ nom, date }) {
  const cle = cleMots(nom);
  if (!cle) return null;
  const s = await db().collection("pointage_missions").where("cleNom", "==", cle).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).find((o) => ordreValable(o, date)) || null;
}
/** Contrôle au pointage : message d'erreur si « Mission » / « Mixte » demande un ordre qui manque, sinon null */
export async function controlerOrdreMission({ site, situation, membre, date, assiste, passe, depuisFile }) {
  if (passe || depuisFile || !missionExigee({ site, situation, membre })) return { ordre: null, erreur: null };
  const ordre = await ordreDuJour({ nom: membre?.nom, date });
  return ordre ? { ordre, erreur: null } : { ordre: null, erreur: assiste ? MESSAGE_SANS_ORDRE.replace("votre responsable", "un responsable").replace("Sinon, pointez votre arrivée au bureau.", "Sinon, pointez son arrivée au bureau.") : MESSAGE_SANS_ORDRE };
}

async function donnerOrdreMission(request) {
  const u = utilisateur(request);
  const cfgOps = await lireCfgOps();
  if (!peutDonnerMission(u, cfgOps)) refus("Seul un responsable (Direction, RAF, responsable technique ou des opérations) donne un ordre de mission.", "permission-denied");
  const v = request.data || {};
  const nom = texte(v.nom, 120);
  if (!nom) refus("Choisissez la personne.", "invalid-argument");
  if (cleMots(nom) === cleMots(u.nom) && u.c !== "DG" && !u.support) refus("On ne se donne pas un ordre de mission à soi-même : demandez-le à votre responsable.", "permission-denied");
  const m = nettoyerMission(v);
  const err = controlerMission(m, { aujourdhui: aujourdhui() });
  if (err) refus(err, "invalid-argument");
  const annee = m.du.slice(0, 4);
  const compteur = db().doc(`compteurs/OM-${annee}`);
  const ref = db().collection("pointage_missions").doc();
  const uid = await uidParNom(nom);
  let numero = "";
  await db().runTransaction(async (tx) => {
    const c = await tx.get(compteur);
    const n = (Number(c.data()?.n) || 0) + 1;
    numero = `OM-${annee}-${String(n).padStart(3, "0")}`;
    tx.set(compteur, { n }, { merge: true });
    tx.set(ref, { numero, nom, cleNom: cleMots(nom), uid: uid || null, ...m, par: signature(u), at: Date.now(), annule: false });
  });
  if (uid) {
    await prevenir([uid], {
      titre: `Ordre de mission ${numero}`,
      corps: `${u.nom} vous donne une mission du ${dateFr(m.du)}${m.au !== m.du ? ` au ${dateFr(m.au)}` : ""} : ${m.objet} (${m.lieu}). Pointez « Mission » ou « Mixte » ces jours-là.`,
      tag: `om-${ref.id}`,
    }, "pointage").catch(() => {});
  }
  return { ok: true, id: ref.id, numero, jours: joursMission(m).length };
}

async function annulerOrdreMission(request) {
  const u = utilisateur(request);
  const cfgOps = await lireCfgOps();
  const v = request.data || {};
  const motif = texte(v.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const ref = db().doc(`pointage_missions/${texte(v.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Ordre introuvable.", "not-found");
  const o = s.data();
  if (o.par?.uid !== u.uid && u.c !== "DG" && !u.support && !peutDonnerMission(u, cfgOps)) refus("Seul l'auteur de l'ordre ou la Direction l'annule.", "permission-denied");
  if (o.annule) return { ok: true };
  await ref.update({ annule: true, annulation: { par: signature(u), at: Date.now(), motif } });
  return { ok: true };
}

/** Ordres de mission : ceux que je peux donner (tous, 30 jours), et les miens */
async function listerOrdresMission(request) {
  const u = utilisateur(request);
  const cfgOps = await lireCfgOps();
  const peut = peutDonnerMission(u, cfgOps);
  const depuis = ajouterJours(aujourdhui(), -30);
  const [tous, miens] = await Promise.all([
    peut ? db().collection("pointage_missions").where("au", ">=", depuis).get() : Promise.resolve({ docs: [] }),
    db().collection("pointage_missions").where("cleNom", "==", cleMots(u.nom)).get(),
  ]);
  const lignes = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0));
  return { ok: true, peut, ordres: lignes(tous).slice(0, 200), miens: lignes(miens).filter((o) => o.au >= depuis).slice(0, 50) };
}

// ---------------------------------------------------------------- Certificats médicaux
const PREFIXE_PHOTO = "photos/pointage/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
function photoPropre(p) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_PHOTO) || !String(p.url || "").startsWith(PREFIXE_URL)) return null;
  return { path: p.path, url: String(p.url), at: Number(p.at) || Date.now() };
}

async function joindreCertificatMaladie(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const { rh } = await destinataires();
  const estRh = rh.includes(u.uid) || u.support || ["DG", "RAF"].includes(u.c);
  const pourAutre = texte(v.nom, 120) && cleMots(v.nom) !== cleMots(u.nom);
  if (pourAutre && !estRh) refus("Seule la RH joint un certificat pour une autre personne.", "permission-denied");
  const nom = pourAutre ? texte(v.nom, 120) : u.nom;
  const c = nettoyerCertificat(v);
  const err = controlerCertificat(c, { aujourdhui: aujourdhui() });
  if (err) refus(err, "invalid-argument");
  const photo = photoPropre(v.photo);
  if (!photo) refus("Prenez en photo le certificat médical.", "invalid-argument");
  const uid = pourAutre ? await uidParNom(nom) : u.uid;
  const ref = db().collection("pointage_certificats").doc();
  await ref.set({ nom, cleNom: cleMots(nom), uid: uid || null, ...c, photo, par: signature(u), at: Date.now(), annule: false });
  // Journées « Malade » couvertes : marquées pour l'affichage
  const marques = [];
  for (const date of joursCertificat(c)) {
    const s = await db().collection("pointage_jours").where("date", "==", date).where("situation", "==", "malade").get();
    for (const d of s.docs) {
      const j = d.data();
      if ((uid && j.uid === uid) || cleMots(j.nom) === cleMots(nom)) { await d.ref.update({ certificat: { id: ref.id, at: Date.now() } }); marques.push(date); }
    }
  }
  await prevenir(rh.filter((x) => x !== u.uid), {
    titre: `Certificat médical reçu : ${nom}`,
    corps: `Arrêt du ${dateFr(c.du)} au ${dateFr(c.au)}${pourAutre ? ` (joint par ${u.nom})` : ""}. Original à remettre à la RH au retour.`,
    tag: `certif-${ref.id}`,
  }, "rh").catch(() => {});
  return { ok: true, id: ref.id, jours: marques.length };
}

/** Certificats : les miens ; la RH et la Direction voient ceux des 60 derniers jours */
async function listerCertificats(request) {
  const u = utilisateur(request);
  const { rh } = await destinataires();
  const estRh = rh.includes(u.uid) || u.support || ["DG", "RAF"].includes(u.c);
  const depuis = ajouterJours(aujourdhui(), -60);
  const s = estRh
    ? await db().collection("pointage_certificats").where("au", ">=", depuis).get()
    : await db().collection("pointage_certificats").where("cleNom", "==", cleMots(u.nom)).get();
  const liste = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 300);
  return { ok: true, rh: estRh, certificats: liste };
}

// ---------------------------------------------------------------- Contrôles du matin
/** Journées « Malade » sans certificat (rappel à J+1, alerte à J+2) et journées d'hier des bureaux non confirmées */
export async function tournerDisciplinePointage({ date = aujourdhui(), minutes = horloge().minutes, force = false } = {}) {
  const etatRef = db().doc("config/disciplinePointage");
  const etat = (await etatRef.get()).data() || {};
  if (!force && (minutes < 9 * 60 || etat.dernier === date)) return { fait: false };
  await etatRef.set({ dernier: date, at: Date.now() }, { merge: true });
  const dates = Array.from({ length: 9 }, (_, i) => ajouterJours(date, -(i + 1)));
  const docs = (await Promise.all(dates.map((d) => db().collection("pointage_jours").where("date", "==", d).where("situation", "==", "malade").get()))).flatMap((s) => s.docs);
  const journees = docs.map((d) => ({ ref: d.ref, ...d.data() }));
  const [certSnap, congesSnap] = await Promise.all([
    db().collection("pointage_certificats").where("au", ">=", ajouterJours(date, -45)).get(),
    db().collection("rh_conges").where("nature", "==", "maladie").get().catch(() => ({ docs: [] })),
  ]);
  const certificats = certSnap.docs.map((d) => d.data());
  const conges = congesSnap.docs.map((d) => d.data());
  const memePersonne = (j, x) => (j.uid && x.uid && j.uid === x.uid) || cleMots(j.nom) === cleMots(x.nom || x.agent);
  const { rappels, alertes } = maladesSansCertificat(journees, {
    aujourdhui: date,
    certificatsDe: (j) => certificats.filter((c) => memePersonne(j, c)),
    congesDe: (j) => conges.filter((c) => memePersonne(j, c)),
  });
  for (const j of rappels) {
    if (j.uid) await prevenir([j.uid], { titre: "Certificat médical à joindre", corps: `Vous avez pointé « Malade » le ${dateFr(j.date)}. Joignez votre certificat dans l'application (Pointage › Ma journée) : sans certificat dans les 48 heures, la journée est une absence non justifiée.`, tag: `certif-rappel-${j.date}` }, "pointage").catch(() => {});
    await j.ref.update({ certificatRappel: date });
  }
  const { rh } = await destinataires();
  if (alertes.length) {
    const direction = await uidsDirection();
    const noms = [...new Set(alertes.map((j) => `${j.nom} (${dateFr(j.date)})`))];
    await prevenir([...rh, ...direction], {
      titre: `${alertes.length} journée(s) malade sans certificat`,
      corps: `Plus de 48 heures sans certificat médical : ${noms.slice(0, 8).join(", ")}${noms.length > 8 ? "…" : ""}. À traiter comme absence non justifiée si rien n'arrive.`,
      tag: `certif-alerte-${date}`,
    }, "rh").catch(() => {});
    for (const j of alertes) await j.ref.update({ certificatAlerte: date });
  }
  // Bureaux d'Abidjan : journées d'hier pas encore confirmées
  const hier = ajouterJours(date, -1);
  const hierSnap = await db().collection("pointage_jours").where("date", "==", hier).get();
  const nonConfirmees = hierSnap.docs.map((d) => d.data()).filter((j) => estBureau(j.site) && j.etat === "declaree" && j.situation && j.situation !== "malade" && j.situation !== "conge");
  if (nonConfirmees.length && rh.length) {
    const noms = nonConfirmees.map((j) => `${j.nom}${j.retard ? ` (${texteRetard(j.retard)})` : ""}`);
    await prevenir(rh, {
      titre: `${nonConfirmees.length} pointage(s) du siège d'hier à confirmer`,
      corps: `Journées du ${dateFr(hier)} pas encore confirmées : ${noms.slice(0, 8).join(", ")}${noms.length > 8 ? "…" : ""}. Pointage › Équipe du jour, site Siège LS.`,
      tag: `siege-${hier}`,
    }, "pointage").catch(() => {});
  }
  return { fait: true, rappels: rappels.length, alertes: alertes.length, siege: nonConfirmees.length };
}

export const disciplinePointageQuotidien = onSchedule({ schedule: "0 * * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 180 }, async () => {
  await tournerDisciplinePointage();
});

export const COMMANDES_DISCIPLINE = { donnerOrdreMission, annulerOrdreMission, listerOrdresMission, joindreCertificatMaladie, listerCertificats };
