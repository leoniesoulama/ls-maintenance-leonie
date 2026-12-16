// =============================================================
// Pièces d'identité réclamées au pointage (Mme SOULAMA, 16/12/2026) : à partir du 17/12/2026, chaque personne dont le
// dossier RH n'a pas sa CNI ou son permis de conduire doit en déposer la photo recto verso, lisible, au moment du
// pointage. Rappel pendant 5 jours ; à partir du 22/12/2026, elle ne peut plus pointer tant que la pièce manque.
// Déblocage dès le dépôt (la RH vérifie ensuite ; une pièce rejetée est de nouveau réclamée). Réponses du 16/12/2026 :
// CNI et permis pour tous ; une personne qui n'a pas de permis le déclare (sauf chauffeurs et conducteurs d'engins).
// Aucune dépendance Firebase.
// =============================================================
import { enVigueur, CONDUCTEURS } from "./dossiers.js";

export const DEBUT_RECLAMATION = "2026-12-17";
export const DATE_BLOCAGE_PIECES = "2026-12-22";
export const PIECES_RECLAMEES = ["identite", "permis"];
export const LIBELLES_PIECES = { identite: "Carte nationale d'identité (CNI)", permis: "Permis de conduire" };
export const LIBELLES_COURTS = { identite: "CNI", permis: "permis de conduire" };
const JOUR_MS = 86400000;

/** Peut déclarer « je n'ai pas de permis » : pas un chauffeur ni un conducteur d'engins */
export const peutSansPermis = (salarie) => !CONDUCTEURS.includes(salarie?.groupe);

/** Types réclamés encore manquants : aucune pièce en vigueur (une pièce rejetée, remplacée ou archivée ne compte pas) */
export function piecesManquantes({ salarie, pieces = [] }) {
  if (!salarie || salarie.statut === "sorti") return [];
  return PIECES_RECLAMEES.filter((type) => {
    if (type === "permis" && salarie.sansPermis && peutSansPermis(salarie)) return false;
    return !pieces.some((p) => p?.type === type && p.matricule === salarie.matricule && enVigueur(p));
  });
}

const ecart = (de, a) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / JOUR_MS);
const DATE_LISIBLE = (d) => { const [a, m, j] = String(d).split("-"); return `${j}/${m}/${a}`; };

/**
 * État de la réclamation un jour donné : null avant le 17/12/2026 ou si rien ne manque ; sinon les pièces manquantes,
 * le nombre de jours avant le blocage et `bloque` à partir du 22/12/2026.
 */
export function etatReclamation({ salarie, pieces, date }) {
  if (!salarie || !date || date < DEBUT_RECLAMATION) return null;
  const types = piecesManquantes({ salarie, pieces });
  if (!types.length) return null;
  const bloque = date >= DATE_BLOCAGE_PIECES;
  return {
    matricule: salarie.matricule, nom: salarie.nom,
    manquantes: types.map((type) => ({ type, libelle: LIBELLES_PIECES[type] })),
    bloque, joursRestants: bloque ? 0 : ecart(date, DATE_BLOCAGE_PIECES), dateBlocage: DATE_BLOCAGE_PIECES,
    peutSansPermis: types.includes("permis") && peutSansPermis(salarie),
  };
}

const liste = (manquantes) => manquantes.map((m) => LIBELLES_COURTS[m.type] || m.type).join(" et ");

/** Rappel affiché au pointage (avant le blocage) */
export function messageRappelPieces(etat, { assiste = false } = {}) {
  if (!etat) return "";
  const qui = assiste ? `Le dossier de ${etat.nom} n'a pas` : "Votre dossier n'a pas";
  const n = etat.joursRestants;
  return `${qui} : ${liste(etat.manquantes)}. Prenez une photo lisible du recto et du verso. `
    + (etat.bloque ? "Le pointage est bloqué tant que la pièce n'est pas déposée."
      : `Il reste ${n} jour${n > 1 ? "s" : ""} : à partir du ${DATE_LISIBLE(etat.dateBlocage)}, ${assiste ? "il ou elle ne pourra" : "vous ne pourrez"} plus pointer sans ${n > 1 || etat.manquantes.length > 1 ? "ces pièces" : "cette pièce"}.`);
}

/** Refus du pointage à partir du 22/12/2026 */
export function messageBlocagePieces(etat, { assiste = false } = {}) {
  if (!etat?.bloque) return "";
  return `${assiste ? `${etat.nom} ne peut pas être pointé(e)` : "Vous ne pouvez pas pointer"} : il manque dans le dossier RH ${liste(etat.manquantes)}. `
    + "Déposez la photo du recto et du verso (lisible) ici, au pointage : le pointage est débloqué dès le dépôt.";
}

/** Contrôle d'un dépôt fait au pointage */
export function controlerDepotPointage(v, salarie) {
  if (!PIECES_RECLAMEES.includes(v?.type)) return "Pièce inconnue.";
  if (v.sansPermis) {
    if (v.type !== "permis") return "Seul le permis peut être déclaré absent.";
    if (!peutSansPermis(salarie)) return "Un chauffeur ou un conducteur d'engins doit déposer son permis de conduire.";
    return null;
  }
  if (!v.recto?.path) return "Prenez la photo du recto.";
  if (!v.verso?.path) return "Prenez la photo du verso.";
  if (v.recto.path === v.verso.path) return "Le recto et le verso doivent être deux photos différentes.";
  return null;
}
