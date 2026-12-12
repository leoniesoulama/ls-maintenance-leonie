// =============================================================
// Avances et prêts (Mme SOULAMA, 12/12/2026) : une nouvelle demande d'avance ou de prêt est bloquée tant que la dernière
// demande de la même personne date de moins de 2 mois. Les demandes refusées ou annulées ne comptent pas.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleMotsTries } from "./personnel.js";

export const DELAI_AVANCE_MOIS = 2;
const EXCLUS = ["refuse", "annule"];

/** Personnes qui recevraient l'avance ou le prêt (paiement groupé), sinon le bénéficiaire */
export const personnesAvance = (d) => (Array.isArray(d?.groupe) && d.groupe.length ? d.groupe.map((p) => p?.nom) : [d?.benef]).filter(Boolean);
const dateDe = (d) => (Number(d?.createdAt) || Date.parse(`${d?.date}T12:00:00Z`) || 0);
/** Même jour, 2 mois plus tard (fin de mois ramenée au dernier jour du mois) */
export function ajouterMois(ms, n = DELAI_AVANCE_MOIS) {
  const x = new Date(ms);
  const fin = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n + 1, 0)).getUTCDate();
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, Math.min(x.getUTCDate(), fin), x.getUTCHours(), x.getUTCMinutes());
}

/** Avances ou prêts de moins de 2 mois pour les personnes de la demande : [{ nom, num, le, possibleLe }] */
export function avancesTropRecentes(v, autres = [], maintenant = Date.now()) {
  if (v?.type !== "avance") return [];
  const r = [];
  for (const nom of personnesAvance(v)) {
    const k = cleMotsTries(nom);
    const precedentes = autres
      .filter((d) => d && d.type === "avance" && d.id !== v.id && !EXCLUS.includes(d.statut) && personnesAvance(d).some((n) => cleMotsTries(n) === k))
      .sort((a, b) => dateDe(b) - dateDe(a));
    const der = precedentes[0];
    if (!der) continue;
    const possible = ajouterMois(dateDe(der));
    if (possible > maintenant) r.push({ nom: String(nom).toUpperCase().trim(), num: der.num || "", le: dateDe(der), possibleLe: possible });
  }
  return r;
}

const jour = (ms) => new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/");
export const texteAvancesRecentes = (l) =>
  `Avance ou prêt impossible pour l'instant : ${l.map((x) => `${x.nom} a déjà fait une demande le ${jour(x.le)}${x.num ? ` (${x.num})` : ""}, nouvelle demande possible à partir du ${jour(x.possibleLe)}`).join(" ; ")}. Il faut attendre ${DELAI_AVANCE_MOIS} mois entre deux demandes d'avance ou de prêt.`;
