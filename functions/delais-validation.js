// Délais de validation des demandes de paiement (demande de Mme SOULAMA du 21/12/2026) :
// « Mettre l'heure après chaque validation et qu'on sache combien de temps la personne a fait sans valider.
//   Mettre en action maintenant, alerte à la Direction quand une personne traîne. »
//
// - Commande `delaisValidation` (Direction, RAF, support) : ce qui attend maintenant (le plus ancien d'abord)
//   et, sur 30 jours, le temps moyen et le plus long de chaque personne.
// - Planificateur `retardsValidation` (toutes les heures, de 7 h à 21 h) : une étape (ou un paiement) en attente
//   depuis plus de 24 h → rappel à la personne qui doit agir et alerte regroupée à la Direction, une fois par palier
//   de 24 h (24 h, 48 h, 72 h…). Le premier passage après la mise en ligne envoie tout de suite ce qui traîne.
//   Les demandes d'achat de la Maintenance sont comprises : leur demande miroir de la Caisse porte les mêmes visas.
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { journaliser } from "./journal-notifications.js";
import { horloge } from "./shared/pointage/index.js";
import {
  DELAI_ALERTE_VALIDATION_H, retardDemande, cleRetard, messageRetardsDirection, messageRetardsValideur, delaisParPersonne, delaisCircuit, nommeurEtapes,
} from "./shared/caisse/delais.js";
import { rolesEtape, nomCle } from "./shared/caisse/permissions.js";

const db = () => getFirestore();
class Erreur extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new Erreur(code, m); };
const JOURS_STATS = 30;
const CHAMPS = ["num", "type", "typeNom", "total", "site", "service", "circuit", "etape", "statut", "etat", "createdAt", "histo", "infos",
  "paiement", "acomptes", "demandeur", "executant", "executantNom", "entrainement", "refus", "origine"];
const lire = (q) => (typeof q.select === "function" ? q.select(...CHAMPS) : q).get();
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));

/** Comptes actifs (nom, rôle Caisse, habilitation à payer) : pour nommer la personne qui doit agir */
async function lireComptes() {
  return (await db().collection("utilisateurs").get()).docs.map((c) => ({ id: c.id, ...c.data() })).filter((c) => c.actif !== false);
}

/** Demandes encore en cours (en attente de validation, ou validées et pas encore payées) */
export async function lireDemandesEnCours() {
  const [a, b] = await Promise.all([
    lire(db().collection("demandes").where("statut", "==", "attente")),
    lire(db().collection("demandes").where("etat", "==", "a_payer")),
  ]);
  const m = new Map();
  for (const d of [...docs(a), ...docs(b)]) if (!d.entrainement) m.set(d.id, d);
  return [...m.values()];
}

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  if (!(t.t === true || ["DG", "RAF"].includes(t.c))) refus("Réservé à la Direction et à la RAF.", "permission-denied");
  return { uid: request.auth.uid };
}

/** Écran « Délais de validation » : ce qui attend, et les délais de chacun sur 30 jours */
async function delaisValidation(request) {
  await utilisateur(request);
  const now = Date.now();
  const depuis = now - JOURS_STATS * 86400e3;
  const [enCours, recentes, comptes] = await Promise.all([
    lireDemandesEnCours(),
    lire(db().collection("demandes").where("createdAt", ">=", depuis)).then(docs),
    lireComptes(),
  ]);
  const nommer = nommeurEtapes(comptes);
  const m = new Map();
  for (const d of [...recentes, ...enCours]) if (!d.entrainement) m.set(d.id, d);
  const toutes = [...m.values()];
  const attentes = enCours.map((d) => {
    const { etapes, paiement } = delaisCircuit(d, now, DELAI_ALERTE_VALIDATION_H, nommer);
    const e = etapes.find((x) => x.etat === "encours");
    const infos = !!d.infos?.attente;
    if (e) return { id: d.id, num: d.num || d.id, type: d.typeNom || d.type || "", total: d.total || 0, site: d.site || "", demandeur: d.demandeur?.nom || "",
      sorte: "validation", qui: e.qui, label: e.label, depuis: e.arrivee, ms: e.ms, pause: e.pause || 0, retard: !infos && e.retard, infos };
    if (paiement?.enCours) return { id: d.id, num: d.num || d.id, type: d.typeNom || d.type || "", total: d.total || 0, site: d.site || "", demandeur: d.demandeur?.nom || "",
      sorte: "paiement", qui: paiement.qui, label: "Paiement", depuis: paiement.arrivee, ms: paiement.ms, retard: paiement.retard, infos: false };
    return null;
  }).filter(Boolean).sort((a, b) => b.ms - a.ms);
  return { seuilH: DELAI_ALERTE_VALIDATION_H, jours: JOURS_STATS, attentes, personnes: delaisParPersonne(toutes, now, { depuis, nommer }) };
}

// ---------------------------------------------------------------------------------------------- Alertes
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, n) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, n, "caisse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: n.titre, corps: n.corps, url: n.url || "/", tag: n.tag, urgent: n.urgent ? "1" : "" },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/** Comptes qui doivent agir : la personne nommée, sinon les comptes du rôle (jamais tous les superviseurs) */
function responsables(r, comptes) {
  if (r.sorte === "paiement") {
    const payeurs = comptes.filter((c) => c.payeur === true && ["CAISSE", "RAF"].includes(c.roleCaisse));
    const ex = payeurs.find((c) => c.id === r.executant);
    return ex ? [ex.id] : payeurs.map((c) => c.id);
  }
  if (r.nom) return comptes.filter((c) => nomCle(c.nom) === nomCle(r.nom)).map((c) => c.id);
  const roles = rolesEtape({ roles: r.roles, niveau: r.niveau }).filter((x) => x !== "SUP");
  // Validation finale et Direction : déjà prévenus par l'alerte de la Direction
  return comptes.filter((c) => roles.includes(c.roleCaisse) && c.roleCaisse !== "DG").map((c) => c.id);
}

/**
 * Passage du planificateur : les retards pas encore signalés à ce palier → rappel à chaque responsable,
 * alerte regroupée à la Direction. `retards_validation/{clé}` garde ce qui a été envoyé.
 */
export async function tournerRetardsValidation(now = Date.now()) {
  const h = horloge(now);
  if (h.minutes < 7 * 60 || h.minutes >= 21 * 60) return { envoyes: 0, retards: 0 };
  const [demandes, comptes] = await Promise.all([lireDemandesEnCours(), lireComptes()]);
  const nommer = nommeurEtapes(comptes);
  const retards = demandes.map((d) => retardDemande(d, now, DELAI_ALERTE_VALIDATION_H, nommer)).filter(Boolean);
  const nouveaux = [];
  for (const r of retards) {
    const ref = db().doc(`retards_validation/${cleRetard(r)}`);
    if ((await ref.get()).exists) continue;
    nouveaux.push({ r, ref });
  }
  await db().doc("config/retardsValidation").set({ dernierPassage: now, enRetard: retards.length }, { merge: true });
  if (!nouveaux.length) return { envoyes: 0, retards: retards.length };
  // Rappel à chaque personne qui doit agir (ses demandes en retard, toutes ensemble)
  const parUid = new Map();
  for (const { r } of nouveaux) for (const uid of responsables(r, comptes)) parUid.set(uid, [...(parUid.get(uid) || []), r]);
  let envoyes = 0;
  for (const [uid, l] of parUid) {
    const m = messageRetardsValideur(l);
    await prevenir([uid], { ...m, tag: `retard-${uid}-${h.date}-${h.minutes}` }).catch(() => 0);
    envoyes++;
  }
  // Direction : tout ce qui traîne maintenant (pas seulement les nouveaux), pour avoir la liste complète
  const direction = comptes.filter((c) => c.roleCaisse === "DG").map((c) => c.id);
  // Au plus une alerte toutes les 3 heures à la Direction ; elle reprend toujours toute la liste, rien n'est perdu
  const etat = (await db().doc("config/retardsValidation").get()).data() || {};
  const md = messageRetardsDirection(retards);
  if (md && direction.length && !(etat.directionLe && now - etat.directionLe < 3 * 3600e3)) {
    await prevenir(direction, { ...md, tag: `retards-direction-${h.date}-${h.minutes}` }).catch(() => 0);
    await db().doc("config/retardsValidation").set({ directionLe: now }, { merge: true });
    envoyes++;
  }
  for (const { r, ref } of nouveaux) await ref.set({ at: now, id: r.id, num: r.num, sorte: r.sorte, qui: r.qui, ms: r.ms, etape: String(r.etape) });
  return { envoyes, retards: retards.length, nouveaux: nouveaux.length };
}

export const retardsValidation = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "512MiB" },
  () => tournerRetardsValidation());

export const COMMANDES_DELAIS = { delaisValidation };
