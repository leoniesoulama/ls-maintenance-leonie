// Ration du service Maintenance (Mme SOULAMA, 26/12/2026) : « Le service de maintenance, pour pouvoir prétendre à la ration,
// devra pointer le matin et le soir et entrer les informations pendant la journée. Sinon, ils ne pourront pas recevoir de
// ration s'ils n'ont entré aucune donnée. » Logique pure, partagée entre le calcul des rations du Pointage et la Caisse.
import { cleSansOrdre } from "../planning/index.js";

/** Première journée concernée : la règle s'applique à partir du lendemain de la décision */
export const DEBUT_RATION_MAINTENANCE = "2026-12-27";
/** Journées de travail : c'est là qu'une saisie est attendue (repos, malade, congé, mission ne sont pas concernés) */
export const SITUATIONS_TRAVAIL_MAINTENANCE = ["en_fonction_camion", "sans_camion", "demi_journee", "autre"];
/** L'encadrement (responsable, assistant, superviseur…) et le coursier ne relèvent pas de cette règle */
const ENCADREMENT = /RESPONSABLE|ASSISTANT|SUPERVISEUR|COORDINAT|DIRECT|COURSIER|\bCHEF\b/;
const METIERS = /MAINTEN|MECANIC|SOUDEUR|SOUDURE|PNEUMATIC|GRAISSEUR|ELECTRO|TOLIER|HYDRAUL|VULCANIS|MOTORIST/;
const majuscules = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** La personne fait-elle partie du service Maintenance (mécanicien, aide, soudeur, pneumaticien, graisseur…) ? */
export function estServiceMaintenance({ fonction = "", poste = "", categorie = "" } = {}) {
  const f = majuscules(`${fonction} ${poste}`);
  if (ENCADREMENT.test(f)) return false;
  return /MAINT/.test(majuscules(categorie)) || METIERS.test(f);
}

/** Clé d'une personne dans l'index des saisies : nom sans le rôle entre parenthèses, mots dans n'importe quel ordre */
export const cleSaisie = (nom, date) => `${date}|${cleSansOrdre(String(nom || "").replace(/\(.*?\)/g, " "))}`;

/**
 * Index des saisies faites dans la journée : clé `date|nom` → nombre. Sources :
 *  - saisies de la Maintenance (`entries` : panne, réparation, vidange, pièce, journalière…) au nom de leur auteur ;
 *  - opérations du registre des pneus (`journal_pneus`, champ `saisiPar`) ;
 *  - actions de la Maintenance passées par une commande (`journal_actions` du service « maintenance » : fermer une panne,
 *    « Avoir reçu » un bon d'intervention, réception et pose d'une pièce, journal du jour…).
 */
export function indexSaisies({ entries = [], pneus = [], actions = [] } = {}) {
  const m = new Map();
  const ajouter = (nom, date) => {
    if (!nom || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return;
    const k = cleSaisie(nom, date);
    m.set(k, (m.get(k) || 0) + 1);
  };
  for (const e of entries) if (!e?.doublon_de) ajouter(e?.maintenancier, String(e?.date || e?.ts || "").slice(0, 10));
  for (const p of pneus) ajouter(p?.saisiPar, String(p?.date || p?.ts || "").slice(0, 10));
  for (const a of actions) if (a?.service === "maintenance") ajouter(a?.nom, a?.date);
  return m;
}

const jour = (d) => String(d || "").split("-").reverse().join("/");
const veille = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

/**
 * Applique la règle à une journée dont le droit est déjà calculé (`d`). `saisies` = nombre de saisies de la personne ce
 * jour-là ; `aujourdhui` = date du jour. Une journée du jour (ou d'hier pour la fin de journée, pointable le lendemain
 * avant midi) reste « à confirmer » ; une journée passée sans fin de journée ou sans saisie n'a pas de ration.
 */
export function regleMaintenance(j, d, { saisies = 0, aujourdhui } = {}) {
  if (!d || d.sorte !== "droit" || !j || String(j.date || "") < DEBUT_RATION_MAINTENANCE) return d;
  if (!SITUATIONS_TRAVAIL_MAINTENANCE.includes(j.situation)) return d;
  const soir = j.soirEtat ?? j.soir?.etat ?? "";
  if (soir !== "declaree") {
    return j.date >= veille(aujourdhui)
      ? { sorte: "a_confirmer", montant: null, raison: "Maintenance : fin de journée pas encore pointée", maintenance: "soir" }
      : { sorte: "sans_droit", montant: 0, raison: "Maintenance : fin de journée non pointée le soir", maintenance: "soir" };
  }
  if (!saisies) {
    return j.date >= aujourdhui
      ? { sorte: "a_confirmer", montant: null, raison: "Maintenance : aucune donnée saisie pour l'instant aujourd'hui", maintenance: "saisie" }
      : { sorte: "sans_droit", montant: 0, raison: `Maintenance : aucune donnée saisie dans l'application le ${jour(j.date)}`, maintenance: "saisie" };
  }
  return { ...d, raison: `${d.raison} · ${saisies} saisie${saisies > 1 ? "s" : ""} dans la journée` };
}

/** Pour la Caisse : raison d'un refus de ration à un maintenancier ce jour-là (« soir », « saisie »), sinon "" */
export function blocageMaintenance(j, { saisies = 0 } = {}) {
  if (!j || String(j.date || "") < DEBUT_RATION_MAINTENANCE || !SITUATIONS_TRAVAIL_MAINTENANCE.includes(j.situation)) return "";
  if ((j.soirEtat ?? j.soir?.etat ?? "") !== "declaree") return "soir";
  return saisies ? "" : "saisie";
}
export const LIBELLES_BLOCAGE_MAINTENANCE = {
  soir: "maintenance : fin de journée pas pointée le soir",
  saisie: "maintenance : aucune donnée saisie dans l'application ce jour-là",
};
export const CONSEILS_BLOCAGE_MAINTENANCE = {
  soir: "Le maintenancier pointe sa fin de journée le soir (Pointage → Ma journée). Sans pointage du matin ET du soir, pas de ration.",
  saisie: "Le maintenancier doit entrer lui-même ses travaux de la journée dans l'application (panne, réparation, pièce changée, vidange, pneus…). Sans aucune saisie ce jour-là, pas de ration.",
};
