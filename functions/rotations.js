// =============================================================
// Rotations des chauffeurs (propositions d'amélioration du 15/12/2026) : lecture des trajets payés et des journées de
// pointage, candidats pour une remontée sur site. Logique : functions/shared/pointage/rotation.js.
// Les alertes « fin de rotation dans 3 jours » sont envoyées par le planificateur du Pointage (pointage.js).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  trajetsPayes, indexRotations, candidatsRemontee, enRepos, clePersonne, messageEnRepos, SITUATIONS_PERMISES_EN_REPOS,
  reposMinimum, messageReposMinimum, SITES_REPOS_MIN, DEBUT_ROTATIONS,
} from "./shared/pointage/rotation.js";

const db = () => getFirestore();
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Trajets payés (départ en repos, remontée) des demandes de transport */
export async function lireTrajets() {
  const snap = await db().collection("demandes").where("type", "==", "transport").get();
  return trajetsPayes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

/**
 * Index des rotations : journées de pointage des `joursAvant` jours qui précèdent `au` (une rotation ne commence jamais
 * avant le 16/12/2026 : DEBUT_ROTATIONS, appliqué dans la logique).
 */
export async function lireIndexRotations({ au = jourIso(Date.now()), joursAvant = 75 } = {}) {
  const depuis = jourIso(Date.parse(`${au}T12:00:00Z`) - joursAvant * 864e5);
  const [jours, trajets] = await Promise.all([
    db().collection("pointage_jours").where("date", ">=", depuis).where("date", "<=", au).get(),
    lireTrajets(),
  ]);
  return indexRotations(jours.docs.map((d) => d.data()), trajets);
}

/**
 * Pointage pendant le repos (point 2) : dès le paiement du transport de départ en repos, plus de pointage sur site
 * jusqu'au paiement d'une remontée. Seuls « Congé / permission » et « Malade » restent possibles. La Direction et le
 * support passent outre (pointage assisté).
 */
export async function bloquerSiEnRepos({ nom, situation, u, site = "", date = "" }) {
  if (!nom || SITUATIONS_PERMISES_EN_REPOS.includes(situation) || u?.support || u?.c === "DG") return;
  const cle = clePersonne(nom);
  const trajets = (await lireTrajets()).filter((t) => t.cle === cle);
  const r = enRepos({ trajets });
  if (r) throw new HttpsError("failed-precondition", messageEnRepos(nom, r));
  // Tongon (17/12/2026) : pas de reprise du travail avant 7 jours de repos, même si la remontée est déjà payée
  if (SITES_REPOS_MIN.includes(site) && date >= DEBUT_ROTATIONS) {
    const m = reposMinimum({ trajets }, date);
    if (m.bloque) throw new HttpsError("failed-precondition", messageReposMinimum(nom, m));
  }
}

/**
 * Rang du jour dans la rotation d'une personne (Tongon : proposition du transport le soir du 12e jour). Lecture limitée à
 * ses journées. → { rang, max, site } ou null
 */
export async function rangDuJour({ cle, nom, date }) {
  const { joursRotationSite, rangRotation } = await import("./shared/pointage/rotation.js");
  const [jours, trajets] = await Promise.all([
    db().collection("pointage_jours").where("cle", "==", cle).get(),
    lireTrajets(),
  ]);
  const x = indexRotations(jours.docs.map((d) => d.data()).filter((j) => j.date >= DEBUT_ROTATIONS && j.date <= date), trajets.filter((t) => t.cle === clePersonne(nom))).get(clePersonne(nom));
  if (!x?.presences?.has(date)) return null;
  const site = x.sites.get(date);
  return { rang: rangRotation(x, date).rang, max: joursRotationSite(site), site };
}

/** Candidats pour une remontée sur site (points 4 et 5) : `noms` = personnes proposées dans le formulaire */
async function candidatsRemonteeCommande(request) {
  if (!request.auth?.uid || request.auth.token?.actif === false) throw new HttpsError("unauthenticated", "Connexion requise.");
  const noms = (Array.isArray(request.data?.noms) ? request.data.noms : []).map((n) => String(n || "").slice(0, 80)).filter(Boolean).slice(0, 600);
  const aujourdhui = jourIso(Date.now());
  const index = await lireIndexRotations({ au: aujourdhui, joursAvant: 75 });
  return { aujourdhui, candidats: candidatsRemontee(noms.map((nom) => ({ nom })), index, aujourdhui) };
}

export const COMMANDES_ROTATIONS = { candidatsRemontee: candidatsRemonteeCommande };
