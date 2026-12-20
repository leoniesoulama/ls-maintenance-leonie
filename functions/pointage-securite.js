// =============================================================
// Questions de sécurité HSE avant départ, au pointage du matin (Mme SOULAMA, 20/12/2026).
//   pointage_securite/{date}_{clé}  { cle, nom, uid, site, date, vehicule, reponses, note, graves, autres, assiste, par, at }
//   (une réponse par personne et par jour ; lue par commandes, aucune règle Firestore à publier)
// Un « Non » à un point grave PRÉVIENT tout de suite (HSE, superviseurs et valideurs du site, opérations ; Maintenance si
// c'est le camion) sans bloquer le pointage ; les autres « Non » vont dans la synthèse du soir (18 h 30).
// =============================================================
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getMessaging } from "firebase-admin/messaging";
import {
  QUESTIONS_CHAUFFEUR, QUESTIONS_CAMION, REPONSES_SECURITE, MESSAGE_SECURITE, DEBUT_SECURITE, idSecurite, securiteConcernee,
  nettoyerReponsesSecurite, pointsNon, resumeSecurite, messageAlerteGrave, syntheseSecurite, libelleQuestion,
  messageFreinage, freinagesARelancer, questionFreinage, pointsSuivis, libellePoints,
} from "./shared/pointage/securite.js";
import { cleMateriel } from "./shared/maintenance/etats.js";
import { SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { couperAuMot } from "./shared/texte.js";
import { horloge } from "./shared/pointage/index.js";
import { validateursDuSite, mobilesDuSite, suppleantsDuSite } from "./shared/pointage/validateurs.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { journaliser } from "./journal-notifications.js";
import { destinataires } from "./arrivees.js";

const db = () => getFirestore();
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

/** Notification (journal + téléphones), urgente si demandé */
async function envoyer(uids, message, module = "hse") {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  const url = message.url || `/?module=${module}`;
  await journaliser(liste, { ...message, url }, module);
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url, tag: message.tag || "", urgent: message.urgent ? "1" : "" },
    webpush: { headers: { Urgency: message.urgent ? "high" : "normal", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

export async function securiteDejaRepondue({ cle, date }) {
  return (await db().doc(`pointage_securite/${idSecurite(date, cle)}`).get()).exists;
}

/**
 * Contrôle au pointage : null si rien n'est demandé (pas avec camion, jour passé, second service, déjà répondu aujourd'hui) ;
 * sinon les réponses propres. Refus si elles manquent, sauf pour une déclaration gardée hors connexion (réponses prises si
 * elles sont complètes, sinon rien).
 */
export async function controlerSecuritePointage({ cle, date, situation, site, passe, second, depuisFile, reponses }) {
  if (!securiteConcernee({ situation, site, passe, second, date })) return null;
  if (await securiteDejaRepondue({ cle, date })) return null;
  const r = nettoyerReponsesSecurite(reponses || {});
  if (r.erreur) {
    if (depuisFile) return null;
    refus(r.erreur, "failed-precondition");
  }
  return r.v;
}

/** Personnes à prévenir d'un point grave sur un site */
async function destinatairesGrave({ config, site, camion, exclure }) {
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const s = siteActuel(site);
  const d = await destinataires();
  const uids = [
    ...d.hse,
    ...validateursDuSite(config, s).map((x) => x.uid), ...mobilesDuSite(config, s).map((x) => x.uid), ...suppleantsDuSite(config, s).map((x) => x.uid),
    ...(cfgOps.superviseurs || []).filter((x) => (x.sites || []).some((y) => siteActuel(y) === s)).map((x) => x.uid),
    ...(cfgOps.responsables || []).map((x) => x.uid), ...(cfgOps.coordinateurs || []).map((x) => x.uid),
  ];
  if (camion) {
    const tech = (await db().collection("utilisateurs").where("roleCaisse", "==", "TECH").get()).docs.filter((x) => x.data().actif !== false).map((x) => x.id);
    const respMnt = (await db().collection("utilisateurs").where("roleMaintenance", "==", "responsable").get()).docs.filter((x) => x.data().actif !== false).map((x) => x.id);
    uids.push(...tech, ...respMnt, ...(cfgOps.maintenance || []).map((x) => x.uid));
    // 20/12/2026 : un problème sur le camion prévient aussi la Direction (M. et Mme SOULAMA), Loïc et la Maintenance du site
    const { destinatairesImmobilisation } = await import("./immobilisations.js");
    const dm = await destinatairesImmobilisation().catch(() => ({ centraux: [], parSite: new Map() }));
    uids.push(...dm.centraux, ...(dm.parSite.get(s) || []));
  }
  return [...new Set(uids)].filter((x) => x && x !== exclure);
}

// ---------------------------------------------------------------- Freinage signalé : ticket et suivi chaque jour (20/12/2026)
/**
 * « Non » aux freins : ticket de panne marqué `freinage` (le camion n'est pas bloqué : panne qui laisse travailler),
 * ou signalement ajouté au ticket déjà ouvert sur le camion. Renvoie l'identifiant du ticket.
 */
export async function ouvrirTicketFreinage({ vehicule, site, membre, note, par, at = Date.now(), points = ["freins"] }) {
  const immat = String(vehicule || "").toUpperCase();
  const cle = cleMateriel(immat);
  if (!cle) return null;
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  const description = `${libellePoints(points)} signalé${points.length > 1 ? "s" : ""} au contrôle avant départ par ${membre.nom}${note ? ` : ${note}` : ""}`;
  const signalement = { at, par, description, gravite: "critique", origine: "securite", chauffeur: membre.nom };
  if (m?.panneActive) {
    const ref = db().doc(`entries/${m.panneActive}`);
    const e = (await ref.get()).data();
    if (e && e.statut !== "termine") {
      await ref.update({ signalements: FieldValue.arrayUnion(signalement),
        ...(e.freinage ? { "freinage.dernier": at, "freinage.points": FieldValue.arrayUnion(...points) } : { freinage: { depuis: at, dernier: at, chauffeur: membre.nom, points, questions: [], suivi: [] } }) });
      return m.panneActive;
    }
  }
  const ref = db().collection("entries").doc();
  await ref.set({ ts: Timestamp.fromMillis(at), type: "panne", maintenancier: membre.nom, camion: immat, site: m?.site || site || "Hors site", description,
    statut: "en_cours", gravite: "critique", closed_at: null, closed_by: null, resolution_note: null, duration_ms: null, origine: "pointage", declarant: par,
    chauffeur_nom: membre.nom, photoURL: null, t0: at, diagnostic_a_completer: true, roule: true, roule_depuis: at,
    freinage: { depuis: at, dernier: at, chauffeur: membre.nom, points, questions: [], suivi: [] } });
  return ref.id;
}

/** Maintenance du site, M. Boris (TECH) et Loïc : à qui la question du jour est posée */
async function destinatairesQuestionFreinage(site) {
  const { destinatairesImmobilisation } = await import("./immobilisations.js");
  const dm = await destinatairesImmobilisation().catch(() => ({ parSite: new Map() }));
  const loic = new Set(SUPPLEANTS_VALIDATION.map(cleSansOrdre));
  const u = (await db().collection("utilisateurs").get()).docs.filter((d) => d.data().actif !== false);
  return [...new Set([
    ...u.filter((d) => d.data().roleCaisse === "TECH" || loic.has(cleSansOrdre(d.data().nom))).map((d) => d.id),
    ...(dm.parSite.get(siteActuel(site) || site) || []),
  ])];
}

/** Chaque jour, à partir de 7 h : « le freinage de … est-il réparé ? », tant que le ticket est ouvert */
export async function tournerQuestionsFreinage(maintenant = Date.now()) {
  const jour = new Date(maintenant).toISOString().slice(0, 10);
  const entrees = (await db().collection("entries").where("type", "==", "panne").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  let posees = 0;
  for (const e of freinagesARelancer(entrees, jour)) {
    const uids = await destinatairesQuestionFreinage(e.site);
    const q = questionFreinage(e, jour);
    await envoyer(uids, { titre: q.titre, corps: couperAuMot(q.corps, 400), tag: `freinage-${e.id}-${jour}`, urgent: true, url: "/?module=maintenance&vue=dispo" }, "maintenance").catch(() => 0);
    await db().doc(`entries/${e.id}`).update({ "freinage.questions": FieldValue.arrayUnion(jour) });
    posees += 1;
  }
  return { posees };
}
export const questionsFreinageQuotidiennes = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => {
  if (new Date().getUTCHours() < 7) return null;
  return tournerQuestionsFreinage();
});

/** Réponse « Pas encore réparé » à la question du jour (la question revient demain) */
async function freinagePasRepare(request) {
  const u = connecte(request);
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const { peutDeclarerRepare } = await import("./shared/maintenance/reparation.js");
  if (!peutDeclarerRepare({ ...u, roleMaintenance: u.m }, cfgOps) && !SUPPLEANTS_VALIDATION.map(cleSansOrdre).includes(cleSansOrdre(u.nom))) {
    refus("Réservé à la Maintenance et à la Direction.", "permission-denied");
  }
  const id = String(request.data?.entreeId || "").slice(0, 80);
  const ref = db().doc(`entries/${id}`);
  const e = (await ref.get()).data();
  if (!e?.freinage) refus("Ticket de suivi introuvable.", "not-found");
  if (e.statut === "termine") refus("Ce ticket est déjà fermé.");
  const note = String(request.data?.note || "").trim().slice(0, 250);
  const ligne = { at: Date.now(), par: { uid: u.uid, nom: u.nom }, reponse: "non", note };
  await ref.update({ "freinage.suivi": FieldValue.arrayUnion(ligne) });
  return { ok: true };
}

/** Enregistre les réponses du jour, les recopie dans la journée et prévient tout de suite en cas de point grave */
export async function enregistrerSecuritePointage(v, { membre, site, date, vehicule, assiste, par, config, idJournee }) {
  const p = pointsNon(v.reponses);
  const resume = resumeSecurite(v.reponses);
  const at = Date.now();
  await db().doc(`pointage_securite/${idSecurite(date, membre.cle)}`).set({
    cle: membre.cle, nom: membre.nom, uid: membre.uid || null, site, date, vehicule: vehicule || "",
    reponses: v.reponses, note: v.note, graves: resume.graves, autres: resume.autres, assiste: !!assiste, par, at,
  });
  if (idJournee) await db().doc(`pointage_jours/${idJournee}`).set({ securite: { ...resume, note: v.note || "", at } }, { merge: true });
  let prevenus = 0;
  if (p.graves.length) {
    const uids = await destinatairesGrave({ config, site, camion: p.graves.some((g) => g.groupe === "camion"), exclure: par?.uid });
    const m = messageAlerteGrave({ nom: membre.nom, site, vehicule, graves: p.graves, note: v.note });
    let ticket = null;
    const points = pointsSuivis(v.reponses);
    if (points.length && vehicule) {
      ticket = await ouvrirTicketFreinage({ vehicule, site, membre, note: v.note, par, at, points }).catch((e) => { console.error("Ticket freinage :", e.message); return null; });
    }
    const msg = points.length ? messageFreinage({ nom: membre.nom, site, vehicule, note: v.note, date, points }) : m;
    prevenus = await envoyer(uids, { ...msg, corps: points.length && p.graves.length > points.length ? `${msg.corps} Autres points : ${m.corps}` : msg.corps,
      urgent: true, tag: `securite-${idSecurite(date, membre.cle)}` });
    if (ticket && idJournee) await db().doc(`pointage_jours/${idJournee}`).set({ securite: { ticketFreinage: ticket } }, { merge: true });
    return { ...resume, prevenus, ticketFreinage: ticket };
  }
  return { ...resume, prevenus };
}

/** Pour l'écran du pointage : les questions sont-elles à poser aujourd'hui ? */
export async function etatSecurite({ membre, date }) {
  return {
    aRepondre: date >= DEBUT_SECURITE && !(await securiteDejaRepondue({ cle: membre.cle, date })),
    chauffeur: QUESTIONS_CHAUFFEUR, camion: QUESTIONS_CAMION, choix: REPONSES_SECURITE, message: MESSAGE_SECURITE,
  };
}

// ---------------------------------------------------------------- Contrôles avant départ d'une journée (HSE, Direction)
function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte désactivé.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true, m: t.m || null };
}

async function accesControles(u) {
  if (u.support || ["DG", "RAF", "HSE", "TECH", "OPS", "N1"].includes(u.roleCaisse) || u.m === "responsable") return true;
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  return [...cfgOps.hse, ...cfgOps.responsables, ...cfgOps.coordinateurs, ...cfgOps.superviseurs, ...(cfgOps.maintenance || [])].some((x) => x.uid === u.uid);
}

async function controlesAvantDepart(request) {
  const u = connecte(request);
  if (!(await accesControles(u))) refus("Réservé au HSE, aux opérations, à la Maintenance et à la Direction.", "permission-denied");
  const auj = horloge().date;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) && request.data.date <= auj ? request.data.date : auj;
  const docs = (await db().collection("pointage_securite").where("date", "==", date).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const lignes = docs.map((d) => {
    const p = pointsNon(d.reponses || {});
    return {
      id: d.id, nom: d.nom, site: d.site || "", vehicule: d.vehicule || "", note: d.note || "", assiste: !!d.assiste, at: d.at || 0,
      reponses: d.reponses || {}, graves: p.graves.map((x) => x.libelle), autres: p.autres.map((x) => x.libelle),
    };
  }).sort((a, b) => (b.graves.length - a.graves.length) || (b.autres.length - a.autres.length) || a.nom.localeCompare(b.nom));
  return { ok: true, date, lignes, synthese: syntheseSecurite(docs), chauffeur: QUESTIONS_CHAUFFEUR, camion: QUESTIONS_CAMION };
}

export const COMMANDES_POINTAGE_SECURITE = { controlesAvantDepart, freinagePasRepare };

// ---------------------------------------------------------------- Synthèse du soir (HSE, Direction)
export async function tournerSyntheseSecurite(maintenant = Date.now()) {
  const { date } = horloge(maintenant);
  const etat = db().doc("config/securitePointage");
  if ((await etat.get()).data()?.dernier === date) return { deja: true };
  const docs = (await db().collection("pointage_securite").where("date", "==", date).get()).docs.map((d) => d.data());
  await etat.set({ dernier: date, majLe: FieldValue.serverTimestamp() }, { merge: true });
  if (!docs.length) return { reponses: 0 };
  const s = syntheseSecurite(docs);
  const plus = Object.entries(s.parQuestion).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, n]) => `${libelleQuestion(k)} (${n})`).join(" ; ");
  const d = await destinataires();
  const dg = (await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get()).docs.filter((x) => x.data().actif !== false).map((x) => x.id);
  await envoyer([...d.hse, ...dg], {
    titre: "Sécurité avant départ : synthèse du jour",
    corps: s.avecNon
      ? `${s.reponses} contrôle(s) aujourd'hui ; ${s.avecNon} avec au moins un « non » dont ${s.graves} point(s) grave(s). Le plus souvent : ${plus}. Voir HSE > Contrôles avant départ.`.slice(0, 240)
      : `${s.reponses} contrôle(s) aujourd'hui : tout est en ordre.`,
    tag: `securite-synthese-${date}`,
  });
  return { reponses: s.reponses, graves: s.graves };
}
