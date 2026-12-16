// =============================================================
// Fiches de paie déposées par la RH (accueils du 16/12/2026) : dépôt du mois en une fois. Chaque fichier est rattaché
// à un salarié d'après son nom de fichier : le matricule (« LS-0123 ») s'il y figure, sinon le nom de la personne.
// La RH vérifie et corrige chaque ligne avant l'envoi. Logique pure.
// =============================================================
import { similariteNoms } from "./contrats.js";
import { cleMotsTries } from "../caisse/personnel.js";

const nomDuFichier = (f) => String(f || "").replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_\-.]+/g, " ")
  .replace(/\b(fiche|fiches|bulletin|bulletins|paie|paye|salaire|de|du|des|novembre|decembre|décembre|janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre)\b/gi, " ")
  .replace(/\d+/g, " ").replace(/\s+/g, " ").trim();

/** Salarié d'un fichier : { matricule, nom, sur } ; sur = matricule lu, ou nom identique ; sinon le plus proche (≥ 0,75) à vérifier */
export function rapprocherFichier(fichier, salaries = []) {
  const actifs = salaries.filter((s) => s?.matricule && s.statut !== "sorti");
  const m = /LS[\s_-]?(\d{4})/i.exec(String(fichier || ""));
  if (m) {
    const s = actifs.find((x) => x.matricule === `LS-${m[1]}`);
    if (s) return { matricule: s.matricule, nom: s.nom, sur: true };
  }
  const nom = nomDuFichier(fichier);
  if (nom.length < 3) return null;
  const notes = actifs.map((s) => ({ matricule: s.matricule, nom: s.nom, score: similariteNoms(nom, s.nom) })).sort((a, b) => b.score - a.score);
  const [premier, second] = notes;
  if (!premier || premier.score < 0.75) return null;
  // Deux personnes aussi proches : à choisir à la main
  if (second && second.score === premier.score) return { matricule: "", nom: "", sur: false };
  return { matricule: premier.matricule, nom: premier.nom, sur: cleMotsTries(nom) === cleMotsTries(premier.nom) };
}

/** Contrôle avant envoi : un salarié par fichier, pas deux fichiers pour le même salarié ce mois-là */
export function controlerDepotFiches(lignes = [], mois) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mois || ""))) return "Choisir le mois des fiches de paie.";
  const retenues = lignes.filter((l) => !l.ignorer);
  if (!retenues.length) return "Aucune fiche à envoyer.";
  if (retenues.some((l) => !l.matricule)) return "Choisir le salarié de chaque fichier (ou l'écarter).";
  const vus = new Set();
  for (const l of retenues) { if (vus.has(l.matricule)) return "Deux fichiers sont rattachés au même salarié."; vus.add(l.matricule); }
  return null;
}
