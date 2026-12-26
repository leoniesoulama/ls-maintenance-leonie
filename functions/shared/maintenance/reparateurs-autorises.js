// =============================================================
// Un superviseur ne se déclare jamais maintenancier (Mme SOULAMA, 26/12/2026).
// Le nom d'un superviseur, d'un coordinateur, d'un responsable ou d'un chef n'est jamais accepté comme maintenancier
// affecté à une panne, réparateur ou maintenancier intervenant (incident de pneu, pneumaticien). Il ferme la panne,
// mais le nom écrit est celui du mécanicien qui a réparé.
// Même règle que les listes de l'écran depuis la v549 (estEncadrementVehicule : poste, fonction ou catégorie), plus les
// superviseurs, coordinateurs et responsables nommés dans Opérations > Paramètres.
// =============================================================
import { estEncadrementVehicule } from "./vehicules-service.js";
import { cleSansOrdre } from "../planning/index.js";

const nomSeul = (n) => String(n ?? "").split(" (")[0].replace(/\s+/g, " ").trim();
const LISTES_OPS = ["superviseurs", "coordinateurs", "responsables"];

/**
 * Noms de l'encadrement : Map(clé sans ordre des mots → nom).
 * personnel = liste du personnel [{ nom, poste, categorie }] ; comptes = [{ nom, poste, categorie }] ; cfgOps = config des Opérations.
 * Un nom présent dans la liste du personnel avec un poste de maintenance n'est retenu que si son poste est d'encadrement.
 */
export function indexEncadrement({ personnel = [], comptes = [], cfgOps = {} } = {}) {
  const index = new Map();
  const ajouter = (n) => { const nom = nomSeul(n); if (nom) index.set(cleSansOrdre(nom), nom); };
  for (const p of personnel || []) if (p && estEncadrementVehicule(p)) ajouter(p.nom);
  for (const c of comptes || []) if (c && c.actif !== false && estEncadrementVehicule({ poste: c.poste, categorie: c.categorie })) ajouter(c.nom);
  for (const k of LISTES_OPS) for (const x of cfgOps?.[k] || []) ajouter(x?.nom ?? x);
  return index;
}

export const estEncadrementNom = (nom, index) => !!nomSeul(nom) && !!index?.has?.(cleSansOrdre(nomSeul(nom)));

/** Noms refusés parmi une liste (sans doublon, dans l'ordre) */
export function encadrementParmi(noms, index) {
  const vus = new Set(); const out = [];
  for (const n of Array.isArray(noms) ? noms : [noms]) {
    const nom = nomSeul(n);
    if (!nom || !estEncadrementNom(nom, index)) continue;
    const k = cleSansOrdre(nom);
    if (!vus.has(k)) { vus.add(k); out.push(nom); }
  }
  return out;
}

export const sansEncadrement = (noms, index) => (Array.isArray(noms) ? noms : []).filter((n) => !estEncadrementNom(n, index));

export const MESSAGE_ENCADREMENT_REPARATEUR = (noms) =>
  `${noms.join(", ")} : un superviseur, un coordinateur ou un responsable ne peut pas être déclaré maintenancier. `
  + "Choisissez le mécanicien qui a réellement fait le travail.";

export const MESSAGE_FERMETURE_SANS_REPARATEUR =
  "Indiquez qui a réparé : choisissez le mécanicien. Un superviseur ne peut pas se déclarer maintenancier. Mettez l'application à jour si le choix n'apparaît pas.";
