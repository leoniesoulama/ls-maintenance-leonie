// =============================================================
// Questions sur les ÉPI au pointage (Mme SOULAMA, 20/12/2026) et point des ÉPI.
//   pointage_epi/{AAAA-MM}_{clé}  { cle, nom, uid, site, mois, date, reponses, taille, note, aFournir, assiste, par, at }
//   (une réponse par personne et par mois ; lue par commandes, aucune règle Firestore à publier)
// Ce qui manque ou est usé devient un signalement « ÉPI manquant » (hse_signalements, origine pointage) ; le service HSE
// reçoit une seule notification par jour (synthèse de 18 h 30), pas une par personne.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  EPI_QUESTIONS, REPONSES_EPI, MESSAGE_EPI, DEBUT_EPI, moisEpi, idReponseEpi, epiConcerne, nettoyerReponsesEpi, epiAFournir, pointEpiCalcule,
} from "./shared/pointage/epi.js";
import { horloge, estSiege, SITUATIONS_TRAVAIL_SITE } from "./shared/pointage/index.js";
import { gereStocksHse } from "./shared/hse/stocks.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { prevenir, destinataires } from "./arrivees.js";

const db = () => getFirestore();
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };

/** La personne a-t-elle déjà répondu ce mois-ci ? */
export async function epiDejaRepondu({ cle, date }) {
  return (await db().doc(`pointage_epi/${idReponseEpi(moisEpi(date), cle)}`).get()).exists;
}

/**
 * Contrôle au pointage : null si rien n'est demandé (déjà répondu ce mois, pas une journée de travail, jour passé,
 * second service, file hors connexion) ; sinon les réponses propres. Refus si elles manquent.
 */
export async function controlerEpiPointage({ cle, date, situation, site, passe, second, depuisFile, reponses }) {
  if (depuisFile || !epiConcerne({ situation, site, passe, second, date })) return null;
  if (await epiDejaRepondu({ cle, date })) return null;
  const r = nettoyerReponsesEpi(reponses || {});
  if (r.erreur) refus(r.erreur, "failed-precondition");
  return r.v;
}

/** Enregistre les réponses du mois et, s'il manque quelque chose, un signalement pour le service HSE */
export async function enregistrerEpiPointage(v, { membre, site, date, assiste, par }) {
  const mois = moisEpi(date);
  const ref = db().doc(`pointage_epi/${idReponseEpi(mois, membre.cle)}`);
  const f = epiAFournir(v.reponses);
  const at = Date.now();
  await ref.set({
    cle: membre.cle, nom: membre.nom, uid: membre.uid || null, site, mois, date,
    reponses: v.reponses, taille: v.taille, note: v.note, aFournir: f.articles, assiste: !!assiste, par, at,
  });
  if (f.articles.length) {
    await db().collection("hse_signalements").doc().set({
      type: "epi", origine: "pointage", statut: "ouvert", articles: f.articles, taille: v.taille, site, note: v.note,
      par: { uid: membre.uid || null, nom: membre.nom, poste: membre.fonction || "" }, ...(assiste ? { saisiPar: par } : {}), at,
    });
  }
  return { aFournir: f.articles };
}

/** Pour l'écran du pointage : la question est-elle à poser à cette personne ce mois-ci ? */
export async function etatEpi({ membre, date }) {
  return { aRepondre: date >= DEBUT_EPI && !(await epiDejaRepondu({ cle: membre.cle, date })), questions: EPI_QUESTIONS, choix: REPONSES_EPI, message: MESSAGE_EPI };
}

// ---------------------------------------------------------------- Point des ÉPI
function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte désactivé.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}

async function accesPointEpi(u) {
  if (u.support || ["DG", "RAF"].includes(u.roleCaisse)) return true;
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data() || {};
  const configRH = (await db().doc("rh_config/config").get()).data() || {};
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  return gereStocksHse({ ...profil, uid: u.uid, roleCaisse: u.roleCaisse, support: u.support }, configRH) || cfgOps.hse.some((x) => x.uid === u.uid);
}

/** Point des ÉPI d'un mois : réponses au pointage comparées aux remises et au stock HSE */
async function pointEpi(request) {
  const u = connecte(request);
  if (!(await accesPointEpi(u))) refus("Réservé au service HSE, à la RAF et à la Direction.", "permission-denied");
  const mois = /^\d{4}-\d{2}$/.test(String(request.data?.mois || "")) ? request.data.mois : moisEpi(horloge().date);
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [reponses, mouvements, stocks, jours, signalements] = await Promise.all([
    lire(db().collection("pointage_epi").where("mois", "==", mois)),
    lire(db().collection("hse_mouvements").where("sorte", "==", "sortie")),
    lire(db().collection("hse_stocks").where("rubrique", "==", "epi")),
    lire(db().collection("pointage_jours").where("date", ">=", `${mois}-01`).where("date", "<=", `${mois}-31`).select("nom", "site", "situation", "etat")),
    lire(db().collection("hse_signalements").where("type", "==", "epi")),
  ]);
  const sorties = mouvements.filter((m) => m.rubrique === "epi" && !m.annule);
  const presents = jours.filter((j) => SITUATIONS_TRAVAIL_SITE.includes(j.situation) && j.etat !== "retournee" && j.site && !estSiege(j.site))
    .map((j) => ({ nom: j.nom, site: j.site }));
  const p = pointEpiCalcule({ reponses, sorties, stocks, presents, signalements });
  return {
    ok: true, mois, questions: EPI_QUESTIONS, ...p,
    reponses: reponses.map((r) => ({ nom: r.nom, site: r.site, date: r.date, reponses: r.reponses, taille: r.taille || "", note: r.note || "", assiste: !!r.assiste })),
    genereLe: Date.now(),
  };
}

export const COMMANDES_POINTAGE_EPI = { pointEpi };

// ---------------------------------------------------------------- Synthèse du jour au service HSE
export async function tournerSyntheseEpi(maintenant = Date.now()) {
  const { date } = horloge(maintenant);
  const etat = db().doc("config/epiPointage");
  if ((await etat.get()).data()?.dernier === date) return { deja: true };
  const docs = (await db().collection("pointage_epi").where("date", "==", date).get()).docs.map((d) => d.data());
  await etat.set({ dernier: date, majLe: FieldValue.serverTimestamp() }, { merge: true });
  const manque = docs.filter((d) => (d.aFournir || []).length);
  if (!docs.length) return { reponses: 0 };
  const parSite = {};
  for (const d of manque) parSite[d.site] = (parSite[d.site] || 0) + 1;
  const sites = Object.entries(parSite).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", ");
  const d = await destinataires();
  const dg = (await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get()).docs.filter((x) => x.data().actif !== false).map((x) => x.id);
  await prevenir([...d.hse, ...dg], {
    titre: "ÉPI : réponses du pointage",
    corps: manque.length
      ? `${docs.length} personne(s) ont répondu aujourd'hui ; ${manque.length} ont des ÉPI manquants ou usés (${sites}). Voir HSE > Stocks et dotations.`.slice(0, 200)
      : `${docs.length} personne(s) ont répondu aujourd'hui : tous leurs ÉPI sont en bon état.`,
    tag: `epi-pointage-${date}`,
  }, "hse");
  return { reponses: docs.length, manque: manque.length };
}

// Même passage de 18 h 30 : synthèse des contrôles de sécurité avant départ (20/12/2026)
export const syntheseEpiPointage = onSchedule({ schedule: "30 18 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 120 }, async () => {
  const { tournerSyntheseSecurite } = await import("./pointage-securite.js");
  await Promise.all([tournerSyntheseEpi(), tournerSyntheseSecurite().catch((e) => console.error("Synthèse sécurité :", e.message))]);
});
