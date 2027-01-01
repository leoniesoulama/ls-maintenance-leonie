// Compteur proposé dans la saisie de la Maintenance (Mme SOULAMA, 01/01/2027 : « le kilométrage relevé grâce aux
// chauffeurs est proposé à partir de la date la plus récente, l'appli vérifie la cohérence et signale en cas de
// soucis »). Le dernier relevé connu = le plus récent entre la dernière saisie de la Maintenance et le dernier pointage
// du chauffeur (pointage_compteurs). Le contrôle signale, il ne bloque pas.
import { sautImpossible } from "../pointage/index.js";

const jour = (x) => String(x || "").slice(0, 10);
const fr = (n) => Number(n).toLocaleString("fr-FR");
const jjmm = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(jour(d)) ? jour(d).slice(5).split("-").reverse().join("/") : "");

/**
 * @param saisie  { value, ts } dernière saisie de la Maintenance (ou null)
 * @param pointage { valeur, unite, date, nom, fin } dernier relevé du chauffeur (ou null)
 * @param unite "km" | "heures"
 * @returns { valeur, date, source: "pointage" | "saisie", nom, propose } ou null ; `propose` : valeur à proposer
 */
export function dernierReleveConnu(saisie, pointage, unite = "km") {
  const u = unite === "heures" ? "h" : "km";
  const s = saisie && Number.isFinite(Number(saisie.value)) ? { valeur: Number(saisie.value), date: jour(saisie.ts), source: "saisie", nom: "" } : null;
  const p = pointage && Number.isFinite(Number(pointage.valeur)) && (pointage.unite || "km") === u
    ? { valeur: Number(pointage.valeur), date: jour(pointage.date), source: "pointage", nom: pointage.nom || "", fin: !!pointage.fin } : null;
  const r = !s ? p : !p ? s : p.date > s.date || (p.date === s.date && p.valeur >= s.valeur) ? p : s;
  return r ? { ...r, propose: r.source === "pointage" } : null;
}

/** Texte du relevé : « 152 300 km relevé par KOUASSI JEAN le 30/12 (pointage) » */
export function texteReleve(r, unite = "km") {
  if (!r) return "";
  const u = unite === "heures" ? "h" : "km";
  const qui = r.source === "pointage" ? ` relevé par ${r.nom || "le chauffeur"}` : " (saisie de la Maintenance)";
  return `${fr(r.valeur)} ${u}${qui}${r.date ? ` le ${jjmm(r.date)}` : ""}${r.source === "pointage" ? (r.fin ? " · fin de journée" : " · pointage") : ""}`;
}

/**
 * Cohérence d'une valeur saisie avec le dernier relevé : null si rien à signaler, sinon { niveau, message }.
 * « bas » : plus petit que le dernier relevé ; « saut » : plus que possible depuis ce relevé (1 200 km ou 24 h par jour).
 */
export function controleCompteur(valeur, dernier, unite = "km", aujourdhui = jour(new Date().toISOString())) {
  const v = Number(valeur);
  if (valeur === "" || valeur == null || !Number.isFinite(v) || !dernier) return null;
  const u = unite === "heures" ? "h" : "km";
  if (v < dernier.valeur) return { niveau: "bas", message: `Plus bas que le dernier relevé : ${texteReleve(dernier, unite)}. Vérifiez le compteur.` };
  const m = sautImpossible({ valeur: dernier.valeur, date: dernier.date }, { valeur: v, date: aujourdhui }, u);
  return m ? { niveau: "saut", message: m } : null;
}
