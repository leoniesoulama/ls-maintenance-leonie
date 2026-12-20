// =============================================================
// Questions de sécurité HSE avant départ, au pointage du matin (Mme SOULAMA, 20/12/2026).
//   pointage_securite/{date}_{clé}  { cle, nom, uid, site, date, vehicule, reponses, note, graves, autres, assiste, par, at }
//   (une réponse par personne et par jour ; lue par commandes, aucune règle Firestore à publier)
// Un « Non » à un point grave PRÉVIENT tout de suite (HSE, superviseurs et valideurs du site, opérations ; Maintenance si
// c'est le camion) sans bloquer le pointage ; les autres « Non » vont dans la synthèse du soir (18 h 30).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import {
  QUESTIONS_CHAUFFEUR, QUESTIONS_CAMION, REPONSES_SECURITE, MESSAGE_SECURITE, DEBUT_SECURITE, idSecurite, securiteConcernee,
  nettoyerReponsesSecurite, pointsNon, resumeSecurite, messageAlerteGrave, syntheseSecurite, libelleQuestion,
} from "./shared/pointage/securite.js";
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
  const url = `/?module=${module}`;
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
  }
  return [...new Set(uids)].filter((x) => x && x !== exclure);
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
    prevenus = await envoyer(uids, { ...m, urgent: true, tag: `securite-${idSecurite(date, membre.cle)}` });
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

export const COMMANDES_POINTAGE_SECURITE = { controlesAvantDepart };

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
