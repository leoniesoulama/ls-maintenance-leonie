// =============================================================
// Mode d'emploi (16/12/2026) : journal des recherches et des consultations, questions écrites par la Direction,
// synthèse calculée chaque jour (questions les plus consultées, recherches restées sans réponse) pour améliorer le
// mode d'emploi au fil des jours. Collections lues et écrites par les commandes seulement (aucune règle à publier) :
//   aide_journal/{auto}   { sorte, texte, question, module, nb, espace, at }  (aucun nom)
//   aide_questions/{id}   { q, module, etapes, mots, vue, source, actif, creeLe, majLe, par }
//   aide_config/traitees  { textes: [texte normalisé] }  (recherches traitées : réponse écrite ou ignorée)
//   aide_stats/synthese   { populaires, sansReponse, pasUtiles, calculeLe }
// =============================================================
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  nettoyerJournal, syntheseJournal, peutGererAide, nettoyerQuestionAjoutee, controlerQuestionAjoutee, normaliser,
} from "./shared/aide/index.js";

const db = () => getFirestore();
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };
const JOUR = 24 * 3600 * 1000;
export const JOURS_SYNTHESE = 30;
const JOURS_CONSERVATION = 120;

function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, support: t.t === true };
}
const cfgParametres = async () => (await db().doc("parametres_config/config").get()).data() || {};
async function exigerGestion(u) {
  if (!peutGererAide(u, await cfgParametres())) refus("Réservé à la Direction et au responsable des paramètres.", "permission-denied");
}
const lireTraitees = async () => (await db().doc("aide_config/traitees").get()).data()?.textes || [];

/** Calcule la synthèse des 30 derniers jours */
export async function calculerSyntheseAide(maintenant = Date.now()) {
  const s = await db().collection("aide_journal").where("at", ">=", maintenant - JOURS_SYNTHESE * JOUR).get();
  return syntheseJournal(s.docs.map((d) => d.data()), await lireTraitees());
}

// ---------------------------------------------------------------- Commandes
/** Tout compte actif : note une recherche, une consultation, un avis ou une question posée (sans nom) */
async function noterAide(request) {
  connecte(request);
  const e = nettoyerJournal(request.data || {});
  if (!e) return { ok: false };
  await db().collection("aide_journal").add({ ...e, at: Date.now() });
  return { ok: true };
}

/** Questions écrites par la Direction (pour tous), et la synthèse (populaires pour tous, le reste pour la gestion) */
async function lireAide(request) {
  const u = connecte(request);
  const gestion = peutGererAide(u, await cfgParametres());
  const [qs, stats] = await Promise.all([
    db().collection("aide_questions").where("actif", "==", true).get(),
    gestion ? calculerSyntheseAide() : db().doc("aide_stats/synthese").get().then((d) => d.data() || {}),
  ]);
  const questions = qs.docs.map((d) => {
    const x = d.data();
    return { id: d.id, q: x.q, module: x.module, etapes: x.etapes || [], mots: x.mots || [], vue: x.vue || "", majLe: x.majLe || x.creeLe || null };
  });
  return {
    gestion, questions,
    populaires: stats.populaires || [],
    ...(gestion ? { sansReponse: stats.sansReponse || [], pasUtiles: stats.pasUtiles || [] } : {}),
  };
}

/** Direction / responsable des paramètres : écrire (ou corriger) une question et sa réponse */
async function enregistrerQuestionAide(request) {
  const u = connecte(request);
  await exigerGestion(u);
  const x = nettoyerQuestionAjoutee(request.data || {});
  const err = controlerQuestionAjoutee(x);
  if (err) refus(err, "invalid-argument");
  const id = String(request.data?.id || "").replace(/[^A-Za-z0-9_-]/g, "");
  const ref = id ? db().doc(`aide_questions/${id}`) : db().collection("aide_questions").doc();
  const avant = id ? await ref.get() : null;
  if (id && !avant?.exists) refus("Question introuvable.", "not-found");
  const par = { uid: u.uid, nom: u.nom };
  await ref.set({ ...x, actif: true, majLe: Date.now(), par, ...(avant?.exists ? {} : { creeLe: Date.now() }) }, { merge: true });
  // La recherche d'origine est traitée : elle sort de la liste « sans réponse »
  if (x.source) await db().doc("aide_config/traitees").set({ textes: FieldValue.arrayUnion(normaliser(x.source)) }, { merge: true });
  return { ok: true, id: ref.id };
}

/** Retirer une question écrite (elle reste en base, marquée inactive) */
async function retirerQuestionAide(request) {
  const u = connecte(request);
  await exigerGestion(u);
  const id = String(request.data?.id || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!id) refus("Question manquante.", "invalid-argument");
  await db().doc(`aide_questions/${id}`).set({ actif: false, retireLe: Date.now(), retirePar: { uid: u.uid, nom: u.nom } }, { merge: true });
  return { ok: true };
}

/** Écarter une recherche sans réponse (faute de frappe, hors sujet) */
async function ignorerRechercheAide(request) {
  const u = connecte(request);
  await exigerGestion(u);
  const t = normaliser(request.data?.texte);
  if (!t) refus("Texte manquant.", "invalid-argument");
  await db().doc("aide_config/traitees").set({ textes: FieldValue.arrayUnion(t) }, { merge: true });
  return { ok: true };
}

export const COMMANDES_AIDE = { noterAide, lireAide, enregistrerQuestionAide, retirerQuestionAide, ignorerRechercheAide };

// ---------------------------------------------------------------- Chaque jour
/** Synthèse du jour + nettoyage du journal (entrées de plus de 120 jours) */
export async function tournerSyntheseAide(maintenant = Date.now()) {
  const synthese = await calculerSyntheseAide(maintenant);
  await db().doc("aide_stats/synthese").set({ ...synthese, calculeLe: maintenant });
  const vieux = await db().collection("aide_journal").where("at", "<", maintenant - JOURS_CONSERVATION * JOUR).limit(400).get();
  for (const d of vieux.docs) await d.ref.delete();
  return { ...synthese, supprimes: vieux.docs.length };
}
export const syntheseAideQuotidienne = onSchedule(
  { schedule: "20 5 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 },
  () => tournerSyntheseAide(),
);
