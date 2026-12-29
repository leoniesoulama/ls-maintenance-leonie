// =============================================================
// Confirmation des camions par l'agent de suivi des convois (Mme SOULAMA, 29/12/2026) :
//   « ajouter une colonne pour la confirmation qui sera faite par M. Mpayoulou, l'agent de suivi de convoi. Lui aussi devra
//     cocher pour confirmer. Et à chaque fois qu'il cochera, ça lui demandera une confirmation si le camion a travaillé à
//     100 % ou s'il est tombé en panne. »
// Une confirmation par camion et par jour (ops_suivi_camions/{date}_{camion}). Elle peut être changée : l'ancienne reste
// dans l'historique. Aucune dépendance Firebase.
// =============================================================
import { cleMateriel } from "../maintenance/etats.js";

export const STATUTS_SUIVI_CAMION = {
  complet: { libelle: "A travaillé à 100 %", court: "100 %" },
  panne: { libelle: "Tombé en panne", court: "Panne" },
};
export const QUESTION_SUIVI_CAMION = "Le camion a-t-il travaillé à 100 % ou est-il tombé en panne ?";
export const MOMENTS_PANNE = ["En début de journée", "Pendant le travail", "En fin de journée", "Pendant le trajet"];
export const JOURS_MAX_SUIVI = 7;

export const idSuiviCamion = (date, immat) => `${date}_${cleMateriel(immat)}`;

const dansListe = (liste, uid) => (Array.isArray(liste) ? liste : []).some((x) => x?.uid === uid);
/** Confirme les camions : agents de suivi des convois (Opérations > Paramètres), Direction, support */
export const peutConfirmerSuiviCamion = (u, cfg) => !!u?.uid && (u.support === true || (u.roleCaisse || u.c) === "DG" || dansListe(cfg?.agentsSuivi, u.uid));

/** Contrôle d'une confirmation ; renvoie le message d'erreur ou "" */
export function controlerSuiviCamion(v = {}, aujourdhui) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ""))) return "Date manquante.";
  if (v.date > aujourdhui) return "On ne confirme pas un jour à venir.";
  const ecart = (Date.parse(aujourdhui) - Date.parse(v.date)) / 864e5;
  if (ecart > JOURS_MAX_SUIVI) return `On confirme au plus ${JOURS_MAX_SUIVI} jours en arrière.`;
  if (!cleMateriel(v.immat)) return "Camion manquant.";
  if (!STATUTS_SUIVI_CAMION[v.statut]) return "Choisissez : a travaillé à 100 % ou tombé en panne.";
  if (v.statut === "panne" && String(v.motif || "").trim().length < 3) return "Dites en quelques mots ce qui est tombé en panne.";
  return "";
}

/** Confirmation propre, prête à enregistrer */
export function nettoyerSuiviCamion(v = {}) {
  const panne = v.statut === "panne";
  return {
    date: v.date, immat: String(v.immat || "").trim().toUpperCase().slice(0, 40), site: String(v.site || "").slice(0, 80),
    statut: panne ? "panne" : "complet",
    motif: panne ? String(v.motif || "").trim().slice(0, 300) : "",
    moment: panne && MOMENTS_PANNE.includes(v.moment) ? v.moment : "",
  };
}

/** Index des confirmations par clé de camion, pour la liste du site */
export function indexSuiviCamions(confirmations = []) {
  const m = new Map();
  for (const c of confirmations) if (c?.immat) m.set(cleMateriel(c.immat), c);
  return m;
}

/** Texte de la notification quand l'agent de suivi signale une panne */
export function messagePanneSuivi(c, auteur) {
  const jour = String(c.date || "").split("-").reverse().join("/");
  return {
    titre: `⚠️ Panne signalée par le suivi : ${c.immat}`,
    corps: `${auteur} (suivi des convois) signale que ${c.immat}${c.site ? ` (${c.site})` : ""} est tombé en panne le ${jour}${c.moment ? `, ${c.moment.toLowerCase()}` : ""} : ${c.motif}`,
  };
}
