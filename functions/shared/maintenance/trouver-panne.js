// =============================================================
// Retrouver la panne d'un camion (v535, demande de Mme SOULAMA du 21/12/2026 : « quand on clique sur les pannes,
// impossible de voir quelle est la panne ; ça doit être possible de consulter partout où la panne est signifiée »).
// Partout où un camion est dit en panne (tableaux de bord, immobilisations, Opérations, Flotte, Pointage…), toucher
// la ligne ouvre la fiche de la panne : la saisie elle-même si son identifiant est connu, sinon la panne ouverte la
// plus récente du camion, sinon (panne vue seulement au pointage) ce qui est connu et les dernières pannes du camion.
// =============================================================
import { cleMateriel } from "./etats.js";

/** Types de saisies qui sont une panne ou un incident pour ce besoin */
export const TYPES_PANNE = ["panne", "accident", "incident_pneu", "attente_piece", "reparation"];

const ms = (ts) => {
  if (!ts) return 0;
  if (typeof ts === "number") return ts;
  if (typeof ts === "string") return Date.parse(ts) || 0;
  if (ts.seconds != null) return ts.seconds * 1000;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  return 0;
};

const ouverte = (e) => e.statut !== "termine";

/**
 * entries : saisies de la Maintenance ; ref = { id, numero, immat } ; cleDe(plaque) = clé commune (alias compris).
 * Renvoie { entree, recentes } : entree = la saisie à montrer (ou null) ; recentes = les 5 dernières pannes du camion.
 */
export function trouverPanne(entries = [], ref = {}, cleDe = cleMateriel) {
  const liste = Array.isArray(entries) ? entries : [];
  const parId = ref.id ? liste.find((e) => e.id === ref.id) : null;
  if (parId) return { entree: parId, recentes: [] };
  const num = String(ref.numero || "").trim();
  if (num) {
    const n = liste.find((e) => e.ticket_numero === num || e.ot_numero === num);
    if (n) return { entree: n, recentes: [] };
  }
  const k = ref.immat ? cleDe(ref.immat) : "";
  if (!k) return { entree: null, recentes: [] };
  const duCamion = liste
    .filter((e) => TYPES_PANNE.includes(e.type) && !e.doublon_de && e.camion && cleDe(e.camion) === k)
    .sort((a, b) => ms(b.ts) - ms(a.ts));
  const prio = (e) => (e.type === "panne" ? 0 : e.type === "accident" ? 1 : e.type === "attente_piece" ? 2 : 3);
  const ouvertes = duCamion.filter(ouverte).sort((a, b) => prio(a) - prio(b) || ms(b.ts) - ms(a.ts));
  return { entree: ouvertes[0] || null, recentes: duCamion.slice(0, 5) };
}
