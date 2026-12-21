// =============================================================
// Confirmation de lecture des notifications (demande de Mme SOULAMA du 21/12/2026) :
// « Pour toutes notifications, émettre une case pour confirmation de lecture ; au bout de 24 h, m'informer si rien n'est fait. »
//
// Planificateur `lecturesNotifications` (toutes les heures, de 7 h à 21 h) : chaque notification envoyée depuis plus de 24 h
// est contrôlée une seule fois (`lectureControle`, `nonLusA24h`) ; chaque destinataire qui n'a pas coché « J'ai lu »
// reçoit un rappel (au plus un par jour) et la Direction reçoit une alerte regroupée (au plus toutes les 3 heures).
// Ne sont pas suivis : la Direction (comptes DG), les comptes désactivés ou inconnus (support), les rappels de lecture.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { journaliser } from "./journal-notifications.js";
import { horloge } from "./shared/pointage/index.js";
import {
  DELAI_LECTURE_H, FENETRE_LECTURE_JOURS, MODULE_LECTURE, INTERVALLE_DIRECTION_H,
  aControler, parPersonne, messageRappelLecture, messageLectureDirection,
} from "./shared/notifications-lecture.js";

const db = () => getFirestore();
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
const H = 3600e3;

async function prevenir(uids, n) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, n, MODULE_LECTURE);
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: n.titre, corps: n.corps, url: n.url || "/", tag: n.tag || "", urgent: "" },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/** Passage du planificateur (exporté pour les tests) */
export async function tournerLecturesNotifications(now = Date.now()) {
  const h = horloge(now);
  if (h.minutes < 7 * 60 || h.minutes >= 21 * 60) return { controlees: 0, envoyes: 0 };
  const depuis = now - (DELAI_LECTURE_H * H + FENETRE_LECTURE_JOURS * 86400e3);
  let q = db().collection("notifications").where("at", ">=", depuis).where("at", "<=", now - DELAI_LECTURE_H * H);
  if (typeof q.select === "function") q = q.select("uids", "lus", "at", "titre", "module", "lectureControle");
  const [notifs, comptes] = await Promise.all([
    q.get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
  ]);
  const actifs = new Map(comptes.filter((c) => c.actif !== false && !c.sortieRH).map((c) => [c.id, c]));
  const suivis = (uid) => actifs.has(uid) && actifs.get(uid).roleCaisse !== "DG";
  const controles = aControler(notifs, { now, suivis });
  if (!controles.length) return { controlees: 0, envoyes: 0 };
  // Chaque notification n'est contrôlée qu'une fois : les destinataires en retard sont gardés pour l'écran
  for (const c of controles) {
    await db().doc(`notifications/${c.id}`).set({ lectureControle: now, nonLusA24h: c.nonLus }, { merge: true });
  }
  const noms = new Map([...actifs].map(([id, c]) => [id, c.nom]));
  const enRetard = controles.filter((c) => c.nonLus.length);
  const personnes = parPersonne(enRetard, noms);
  if (!personnes.length) return { controlees: controles.length, envoyes: 0 };
  const ref = db().doc("config/lecturesNotifications");
  const etat = (await ref.get()).data() || {};
  const rappels = { ...(etat.rappels || {}) };
  let envoyes = 0;
  // Rappel à chaque personne (au plus un par jour)
  for (const p of personnes) {
    if (rappels[p.uid] && now - rappels[p.uid] < 20 * H) continue;
    await prevenir([p.uid], { ...messageRappelLecture(p), tag: `lecture-${p.uid}-${h.date}` }).catch(() => 0);
    rappels[p.uid] = now;
    envoyes++;
  }
  // Direction : les retards pas encore signalés s'accumulent, envoyés au plus toutes les 3 heures
  const attente = { ...(etat.attente || {}) };
  for (const p of personnes) attente[p.uid] = { nom: p.nom, n: (attente[p.uid]?.n || 0) + p.n, plusAncien: Math.min(attente[p.uid]?.plusAncien || p.plusAncien, p.plusAncien), titres: p.titres };
  const direction = comptes.filter((c) => c.actif !== false && c.roleCaisse === "DG").map((c) => c.id);
  let directionLe = etat.directionLe || 0;
  let reste = attente;
  if (direction.length && !(directionLe && now - directionLe < INTERVALLE_DIRECTION_H * H)) {
    const liste = Object.entries(attente).map(([uid, x]) => ({ uid, ...x })).sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom));
    const total = liste.reduce((s, p) => s + p.n, 0);
    const m = messageLectureDirection(liste, total);
    if (m) {
      await prevenir(direction, { ...m, tag: `lecture-direction-${h.date}-${h.minutes}` }).catch(() => 0);
      envoyes++;
      directionLe = now;
      reste = {};
    }
  }
  // Nettoyage des rappels de plus de 7 jours
  for (const [uid, t] of Object.entries(rappels)) if (now - t > 7 * 86400e3) delete rappels[uid];
  await ref.set({ dernierPassage: now, rappels, attente: reste, directionLe }, { merge: false });
  return { controlees: controles.length, envoyes, personnes: personnes.length };
}

export const lecturesNotifications = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "512MiB" },
  () => tournerLecturesNotifications());
