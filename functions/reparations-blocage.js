// =============================================================
// Ration bloquée tant qu'une réparation n'est pas confirmée (Mme SOULAMA, 30/12/2026) : le chauffeur de la panne tant
// qu'il n'a pas répondu oui ou non ; le superviseur attendu du site après 72 heures sans réponse du superviseur.
// Lecture seule, sans dépendance lourde : utilisé par le calcul des rations (rations.js), la Caisse (caisse.js) et
// « Demander ma ration du jour ». Logique : shared/maintenance/reparation.js (blocageReparation).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { cleSansOrdre } from "./shared/planning/index.js";
import { blocageReparation, DEBUT_BLOCAGE_REPARATION } from "./shared/maintenance/reparation.js";

const db = () => getFirestore();
let cache = null;

/** Réparations à confirmer qui peuvent bloquer une ration (déclarées depuis le 31/12/2026) */
export async function lireReparationsBloquantes(now = Date.now()) {
  if (cache && now - cache.lu < 60000) return cache.liste;
  const s = await db().collection("mnt_reparations").where("statut", "==", "a_confirmer").get();
  const liste = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => Number(r.at) >= DEBUT_BLOCAGE_REPARATION);
  cache = { lu: now, liste };
  return liste;
}
export const oublierReparationsBloquantes = () => { cache = null; };

/** Fonction (nom) → blocage { id, immat, role, at } ou null ; jamais bloquant si la lecture échoue */
export async function blocageReparationPour(now = Date.now()) {
  const liste = await lireReparationsBloquantes(now).catch((e) => { console.error("Réparations à confirmer :", e.message); return []; });
  return (nom) => blocageReparation(liste, nom, now, cleSansOrdre);
}
