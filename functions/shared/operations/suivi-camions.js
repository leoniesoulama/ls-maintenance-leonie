// =============================================================
// Confirmation des camions par l'agent de suivi des convois (Mme SOULAMA, 29/12/2026) :
//   « ajouter une colonne pour la confirmation qui sera faite par M. Mpayoulou, l'agent de suivi de convoi. Lui aussi devra
//     cocher pour confirmer. Et à chaque fois qu'il cochera, ça lui demandera une confirmation si le camion a travaillé à
//     100 % ou s'il est tombé en panne. »
// Une confirmation par camion et par jour (ops_suivi_camions/{date}_{camion}). Elle peut être changée : l'ancienne reste
// dans l'historique. Aucune dépendance Firebase.
// =============================================================
import { cleMateriel } from "../maintenance/etats.js";

// v623 (Mme SOULAMA, 30/12/2026) : « Il doit confirmer si le camion a effectué son convoi du début à la fin sans problème » ;
// « quand il confirme le convoi d'un camion, cela génère un bon attendu avec l'immatriculation, la date et l'heure ».
// Ancien statut « panne » (v612) : lu comme un problème de type panne.
export const STATUTS_SUIVI_CAMION = {
  complet: { libelle: "Convoi fait du début à la fin, sans problème", court: "Fait" },
  probleme: { libelle: "Problème pendant le convoi", court: "Problème" },
  panne: { libelle: "Tombé en panne", court: "Panne" },
};
export const QUESTION_SUIVI_CAMION = "Le camion a-t-il fait son convoi du début à la fin, sans problème ?";
/** Ce qui s'est passé ; `precision` : il faut dire en quelques mots ce qui s'est passé */
export const PROBLEMES_CONVOI = {
  panne: { libelle: "Panne", precision: true, urgent: true },
  accident: { libelle: "Accident", precision: true, urgent: true },
  arret: { libelle: "Arrêt non prévu" },
  detour: { libelle: "Détour" },
  retard: { libelle: "Gros retard" },
  pas_parti: { libelle: "Pas parti" },
  chargement: { libelle: "Chargement mal fait" },
  autre: { libelle: "Autre", precision: true },
};
export const MOMENTS_CONVOI = ["Avant le chargement", "Au chargement", "En route, camion chargé", "Au déchargement", "Au retour"];
export const MOMENTS_PANNE = MOMENTS_CONVOI;
export const JOURS_MAX_SUIVI = 7;

/** Une confirmation dit-elle qu'il y a eu un problème ? (ancien statut « panne » compris) */
export const estProblemeSuivi = (c) => c?.statut === "probleme" || c?.statut === "panne";
/** Type du problème (« panne » pour l'ancien statut) */
export const problemeDe = (c) => (c?.statut === "panne" ? "panne" : PROBLEMES_CONVOI[c?.probleme] ? c.probleme : c?.statut === "probleme" ? "autre" : "");
/** Phrase courte : « Fait du début à la fin » ou « Panne, en route, camion chargé : crevaison » */
export function libelleSuivi(c) {
  if (!c) return "À confirmer";
  if (!estProblemeSuivi(c)) return "Convoi fait du début à la fin, sans problème";
  const p = PROBLEMES_CONVOI[problemeDe(c)]?.libelle || "Problème";
  return [p, c.moment ? c.moment.toLowerCase() : ""].filter(Boolean).join(", ") + (c.motif ? ` : ${c.motif}` : "") + (c.lieu ? ` (${c.lieu})` : "");
}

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
  if (!STATUTS_SUIVI_CAMION[v.statut]) return "Répondez : convoi fait du début à la fin, ou problème pendant le convoi.";
  if (!estProblemeSuivi(v)) return "";
  const p = v.statut === "panne" ? "panne" : v.probleme;
  if (!PROBLEMES_CONVOI[p]) return "Dites ce qui s'est passé : panne, accident, arrêt, détour…";
  if (!MOMENTS_CONVOI.includes(v.moment) && v.statut !== "panne") return "Dites à quel moment.";
  if (PROBLEMES_CONVOI[p].precision && String(v.motif || "").trim().length < 3) return `${PROBLEMES_CONVOI[p].libelle} : dites en quelques mots ce qui s'est passé.`;
  return "";
}

/** Confirmation propre, prête à enregistrer */
export function nettoyerSuiviCamion(v = {}) {
  const pb = estProblemeSuivi(v);
  return {
    date: v.date, immat: String(v.immat || "").trim().toUpperCase().slice(0, 40), site: String(v.site || "").slice(0, 80),
    service: v.service === "nuit" ? "nuit" : "jour",
    statut: pb ? "probleme" : "complet",
    probleme: pb ? (v.statut === "panne" ? "panne" : v.probleme) : "",
    motif: pb ? String(v.motif || "").trim().slice(0, 300) : "",
    moment: pb && MOMENTS_CONVOI.includes(v.moment) ? v.moment : "",
    lieu: pb ? String(v.lieu || "").trim().slice(0, 120) : "",
  };
}

/** Index des confirmations par clé de camion, pour la liste du site */
export function indexSuiviCamions(confirmations = []) {
  const m = new Map();
  for (const c of confirmations) if (c?.immat) m.set(cleMateriel(c.immat), c);
  return m;
}

/** Texte de la notification quand l'agent de suivi signale un problème pendant le convoi */
export function messagePanneSuivi(c, auteur) {
  const jour = String(c.date || "").split("-").reverse().join("/");
  const p = PROBLEMES_CONVOI[problemeDe(c)] || { libelle: "Problème" };
  return {
    titre: `${p.urgent ? "🚨" : "⚠️"} ${p.libelle} pendant le convoi : ${c.immat}`,
    corps: `${auteur} (suivi des convois) signale pour ${c.immat}${c.site ? ` (${c.site})` : ""}, le ${jour} : ${libelleSuivi(c)}`,
  };
}
export const urgentSuivi = (c) => !!PROBLEMES_CONVOI[problemeDe(c)]?.urgent;
