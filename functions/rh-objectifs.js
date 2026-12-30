// =============================================================
// Objectifs du service RH (Mme SOULAMA, 30/12/2026). Logique : shared/rh/objectifs.js.
// Commandes : objectifsRH { date } (mesure en direct), historiqueObjectifsRH { mois } (relevés de 18 h, rapport du mois).
// Planificateur objectifsRHQuotidiens : chaque jour ouvré à 18 h (la RH ne travaille pas le week-end), relevé gardé dans
// rh_objectifs/{date} et notification à Mme KOUMA OUMOU et Mme Soro (YTE FATIMAH KPILE). Lu par commandes : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { fusionnerReferentiel } from "./shared/rh/dossiers.js";
import { presencesRH, accesRhAujourdhui, RH_NOMMES, PRISE_JOUR_DEFAUT } from "./shared/rh/aujourdhui.js";
import { objectifsRH, activiteEquipe, messageObjectifs, releveAllege } from "./shared/rh/objectifs.js";
import { indexPlanning, cleSansOrdre } from "./shared/planning/index.js";
import { finsDeRotation } from "./shared/pointage/rotation.js";
import { lireSitesConfig } from "./parametres.js";
import { prevenir } from "./arrivees.js";

const db = () => getFirestore();
class ErreurObjectifs extends Error { constructor(code, message) { super(message); this.code = code; } }
const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
const plus = (j, n) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const liste = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const sel = (q, ...champs) => (typeof q.select === "function" ? q.select(...champs) : q);

/** Équipe RH suivie : Mme YTE et Mme KOUMA (par leur nom), et les habilités RH */
export async function equipeRH() {
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  const cles = new Set(RH_NOMMES.map(cleSansOrdre));
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((c) => c.actif !== false);
  const nommees = comptes.filter((c) => cles.has(cleSansOrdre(c.nom || "")));
  const habilites = comptes.filter((c) => (cfg.habiliteUids || []).includes(c.uid) && !nommees.some((n) => n.uid === c.uid));
  return { nommees: nommees.map((c) => ({ uid: c.uid, nom: c.nom })), equipe: [...nommees, ...habilites].map((c) => ({ uid: c.uid, nom: c.nom })) };
}

/** Mesure de tous les objectifs d'un jour (en direct jusqu'à l'heure donnée) */
export async function calculerObjectifsRH(date, maintenant = Date.now()) {
  await lireSitesConfig();
  const aujourdhui = jourDe(maintenant);
  const passe = date < aujourdhui;
  const instant = passe ? Date.parse(`${date}T23:59:00Z`) : maintenant;
  const heure = passe ? "23:59" : new Date(maintenant).toISOString().slice(11, 16);
  const veille = plus(date, -1);
  const mois = [...new Set([plus(date, -40), veille, date].map((j) => j.slice(0, 7)))];
  const { lireParticipants, lireConfigPointage } = await import("./pointage.js");
  const { casesDesMois } = await import("./planning.js");
  const { lireArrivees } = await import("./arrivees-transport.js");
  const { lireIndexRotations } = await import("./rotations.js");
  const { estChauffeur } = await import("./shared/rations/index.js");
  const [participants, configPointage, jours, congesJour, congesCertif, planningDocs, cases, affectations, demandes, entrees, salaries, pieces, refDoc,
    entretiens, passages, absences, syntheseDoc, arrivees, indexRot, actions, equipe] = await Promise.all([
    lireParticipants(),
    lireConfigPointage(),
    liste(db().collection("pointage_jours").where("date", "in", [veille, date])),
    liste(db().collection("rh_conges").where("fin", ">=", veille)),
    liste(db().collection("rh_conges").where("statut", "==", "justificatif_attente")),
    liste(db().collection("planning")),
    casesDesMois(mois),
    liste(db().collection("ops_affectations")),
    liste(db().collection("demandes").where("type", "in", ["transport", "ration", "repas"]).where("createdAt", ">=", Date.parse(`${plus(date, -45)}T00:00:00Z`))),
    liste(db().collection("rh_demandes_entree").orderBy("at", "desc").limit(300)),
    liste(db().collection("rh_salaries")),
    liste(sel(db().collection("rh_documents"), "matricule", "type", "statut", "fin", "debut", "mois", "at", "depot", "remplace", "archive")),
    db().doc("rh_config/referentiel").get(),
    liste(db().collection("rh_entretiens").where("statut", "==", "prevu")),
    liste(sel(db().collection("rh_passages_test").where("statut", "==", "envoye"), "statut", "fin", "titre", "candidat")),
    liste(db().collection("rh_absences").where("date", ">=", plus(date, -6))),
    db().doc(`planning_syntheses/${date.slice(0, 7)}`).get(),
    passe ? Promise.resolve([]) : lireArrivees(aujourdhui).catch(() => []),
    passe ? Promise.resolve(new Map()) : lireIndexRotations({ au: aujourdhui, joursAvant: 75 }).catch(() => new Map()),
    liste(sel(db().collection("journal_actions").where("date", "==", date), "uid", "nom", "type")),
    equipeRH(),
  ]);
  const index = indexPlanning(planningDocs);
  const pres = presencesRH({ date, heure, aujourdhui, participants, jours, conges: congesJour, index, cases, affectations, heureDefaut: configPointage.heure || PRISE_JOUR_DEFAUT });
  const fins = passe ? [] : finsDeRotation(indexRot, aujourdhui, { estChauffeur: (x) => estChauffeur(x.fonction) });
  const r = objectifsRH({
    date, aujourdhui, heure, maintenant: instant, salaries, pieces, referentiel: fusionnerReferentiel(refDoc.data()),
    attendus: pres.attendus, jours, absences, conges: congesCertif, demandes, entrees, arrivees, fins,
    synthese: syntheseDoc.exists ? syntheseDoc.data() : null, entretiens, passages,
  });
  return { ...r, activite: activiteEquipe(actions, equipe.equipe), equipe: equipe.equipe.map((e) => e.nom) };
}

/** Relevé du soir : gardé, puis notification aux deux responsables RH (une fois par jour) */
export async function tournerObjectifsRH(maintenant = Date.now()) {
  const date = jourDe(maintenant);
  const r = await calculerObjectifsRH(date, maintenant);
  const ref = db().doc(`rh_objectifs/${date}`);
  const avant = (await ref.get()).data() || {};
  await ref.set({ ...releveAllege(r, r.activite), notifieLe: avant.notifieLe || null, at: maintenant });
  if (avant.notifieLe) return { date, notifie: false };
  const { nommees } = await equipeRH();
  await prevenir(nommees.map((n) => n.uid), { ...messageObjectifs(r), tag: `objectifs-rh-${date}`, url: `/?module=rh&objectifs=${date}` }, "rh");
  await ref.set({ notifieLe: Date.now() }, { merge: true });
  return { date, notifie: true, destinataires: nommees.length };
}

export const objectifsRHQuotidiens = onSchedule({ schedule: "0 18 * * 1-5", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300, memory: "1GiB" },
  () => tournerObjectifsRH());

// ---------------------------------------------------------------- Commandes
async function autorise(request) {
  if (!request.auth) throw new ErreurObjectifs("unauthenticated", "Connexion requise.");
  const t = request.auth.token || {};
  if (t.actif !== true) throw new ErreurObjectifs("permission-denied", "Compte inactif.");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!accesRhAujourdhui(u, cfg)) throw new ErreurObjectifs("permission-denied", "Réservé au service RH et à la Direction.");
  return u;
}

/** Objectifs d'un jour : en direct (aujourd'hui, ou un jour passé recalculé), ou relevé de 18 h gardé */
async function objectifsRHCommande(request) {
  await autorise(request);
  const aujourdhui = jourDe(Date.now());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) && request.data.date <= aujourdhui ? request.data.date : aujourdhui;
  if (date < aujourdhui && !request.data?.direct) {
    const garde = (await db().doc(`rh_objectifs/${date}`).get()).data();
    if (garde) return { ...garde, garde: true };
  }
  return { ...(await calculerObjectifsRH(date)), garde: false, direct: date === aujourdhui };
}

/** Relevés de 18 h d'un mois (rapport d'activité du mois) */
async function historiqueObjectifsRH(request) {
  await autorise(request);
  const mois = /^\d{4}-\d{2}$/.test(String(request.data?.mois || "")) ? request.data.mois : jourDe(Date.now()).slice(0, 7);
  const releves = await liste(db().collection("rh_objectifs").where("date", ">=", `${mois}-01`).where("date", "<=", `${mois}-31`));
  return { mois, releves: releves.sort((a, b) => a.date.localeCompare(b.date)) };
}

export const COMMANDES_RH_OBJECTIFS = { objectifsRH: objectifsRHCommande, historiqueObjectifsRH };
