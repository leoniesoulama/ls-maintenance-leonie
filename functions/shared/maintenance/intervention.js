// =============================================================
// Qui est intervenu sur une panne, et le détail de la panne (demande de Mme SOULAMA du 21/12/2026 : « le maintenancier
// qui a intervenu doit être visible dans le dossier du camion et partout où la panne apparaît, et les détails de la
// panne »). Logique pure, sans Firebase : utilisée par l'application (Flotte, Maintenance, Opérations, rapports) et
// par le serveur (immobilisations, rapports).
// =============================================================

import { GRAVITES as LIBELLES_GRAVITE, NOMS_SYSTEMES } from "./etats.js";
import { nomCause, textePneuPanne } from "./categories-pannes.js";
import { textePiecesFermeture } from "./pieces-fermeture.js";

const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || null : typeof t?.toMillis === "function" ? t.toMillis()
  : typeof t?.seconds === "number" ? t.seconds * 1000 : typeof t?._seconds === "number" ? t._seconds * 1000 : null);
const nomSeul = (n) => String(n?.nom || n || "").split(" (")[0].replace(/\s+/g, " ").trim();
const cle = (n) => nomSeul(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(" ").filter(Boolean).sort().join(" ");
const liste = (l) => (Array.isArray(l) ? l : []).map(nomSeul).filter(Boolean);
const date = (ms) => {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
function sansDoublon(noms) {
  const vus = new Set();
  return noms.filter((n) => { const k = cle(n); if (!k || vus.has(k)) return false; vus.add(k); return true; });
}

/** Les maintenanciers d'une panne : affectés, ceux qui ont réparé, ceux des réparations partielles */
export function resumeIntervention(e) {
  if (!e) return { affectes: [], reparateurs: [], tous: [], repare: null, partielles: [], ferme: false };
  // Incident de pneu : le pneumaticien déclaré compte comme intervenant
  const affectes = sansDoublon([...liste(e.ot_intervenants), ...(e.intervenant_pneu ? [nomSeul(e.intervenant_pneu)] : [])]);
  const repareChamp = e.repare && typeof e.repare === "object" ? e.repare : null;
  const reparateurs = sansDoublon([...liste(e.reparateurs), ...liste(repareChamp?.reparateurs)]);
  const partielles = (Array.isArray(e.reparations_partielles) ? e.reparations_partielles : []).map((p) => ({
    at: msDe(p.date) || msDe(p.at), reparateurs: liste(p.reparateurs), note: String(p.note || ""), reste: String(p.reste || ""), roule: p.roule,
    par: nomSeul(p.par),
  })).sort((a, b) => (a.at || 0) - (b.at || 0));
  const ferme = e.statut === "termine" || !!e.closed_at;
  const repare = repareChamp || (ferme ? {} : null);
  const fermePar = nomSeul(e.closed_by);
  // Anciennes saisies : le nom gardait le rôle (« BAMBA YAO (Mécanicien) ») ; un maintenancier qui a fermé a réparé
  const roleFermeture = (String(e.closed_by || "").match(/\(([^)]*)\)\s*$/) || [])[1] || "";
  const fermeParMaintenancier = !!roleFermeture && !/SUPERVIS|RESPONSABLE|COORDINAT|DIRECT|CHEF|ASSISTANT|ADMIN/i.test(roleFermeture.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  return {
    affectes,
    reparateurs,
    // Tous ceux qui sont intervenus, sans doublon : ceux qui ont réparé d'abord
    // (panne fermée sans « qui a réparé » : la personne qui a fermé n'en fait pas partie)
    tous: sansDoublon([...reparateurs, ...partielles.flatMap((p) => p.reparateurs),
      ...affectes.filter((n) => reparateurs.length || !ferme || fermeParMaintenancier || n !== (nomSeul(repareChamp?.par) || fermePar))]),
    affectePar: nomSeul(e.affecte_par),
    affecteLe: msDe(e.affecte_le),
    partielles,
    ferme,
    repare: repare ? {
      date: msDe(repareChamp?.date) || msDe(e.closed_at) || msDe(repareChamp?.at),
      complete: repareChamp?.complete !== false,
      note: String(repareChamp?.note || e.resolution_note || ""),
      par: nomSeul(repareChamp?.par) || fermePar,
      parMaintenancier: !repareChamp && fermeParMaintenancier,
    } : null,
  };
}

/** Noms de ceux qui sont intervenus (pour une liste) */
export const maintenanciersPanne = (e) => resumeIntervention(e).tous;

/**
 * Une phrase courte : « Réparée par A, B le 12/12/2026 », « Maintenancier : A », « Aucun maintenancier affecté ».
 * `aucun` = vrai quand il faut le signaler (panne ouverte sans personne).
 */
export function texteIntervention(e) {
  const r = resumeIntervention(e);
  // Historique repris du groupe WhatsApp (27/12/2026) : rien à compléter, la suite n'était pas toujours écrite
  if (e?.reprise && r.ferme && !r.reparateurs.length && !r.affectes.length) {
    return { texte: e.cloture_inconnue ? "Repris du groupe WhatsApp · suite non indiquée" : "Repris du groupe WhatsApp · maintenancier non indiqué", aucun: false, ferme: true };
  }
  if (r.ferme && r.repare) {
    const quand = r.repare.date ? ` le ${date(r.repare.date)}` : "";
    // « Réparée par » seulement quand qui a réparé a été indiqué (fermeture depuis le 21/12/2026, ou correction) ;
    // la personne qui a fermé (souvent le superviseur) n'est jamais présentée comme réparateur.
    if (r.reparateurs.length) return { texte: `Réparée par ${r.reparateurs.join(", ")}${quand}`, aucun: false, ferme: true };
    if (r.repare.parMaintenancier && r.repare.par) return { texte: `Réparée par ${r.repare.par}${quand}`, aucun: false, ferme: true };
    const affectes = r.affectes.filter((n) => n !== r.repare.par);
    const fermee = `Fermée${quand}${r.repare.par ? ` par ${r.repare.par}` : ""}`;
    if (affectes.length) return { texte: `Maintenancier : ${affectes.join(", ")} · ${fermee}`, aucun: false, ferme: true };
    return { texte: `${fermee} · réparateur non indiqué`, aucun: false, ferme: true, aCompleter: true };
  }
  const derniere = r.partielles.at(-1);
  if (derniere) {
    const qui = r.tous.join(", ");
    return { texte: `Réparation partielle${derniere.at ? ` le ${date(derniere.at)}` : ""}${qui ? ` · ${qui}` : ""}`, aucun: false, ferme: false, partielle: true };
  }
  if (r.affectes.length) return { texte: `Maintenancier : ${r.affectes.join(", ")}`, aucun: false, ferme: false };
  return { texte: "Aucun maintenancier affecté", aucun: true, ferme: false };
}


/**
 * Le détail d'une panne en quelques lignes { cle, libelle, valeur } : constat, diagnostic, cause, action, ce qui a été
 * réparé, ce qui reste à faire. Les lignes vides sont retirées.
 */
/** Pièces notées à la fermeture (complète et partielles), 21/12/2026 */
export function textePieces(e) {
  const f = [...(Array.isArray(e?.reparations_partielles) ? e.reparations_partielles.map((x) => x?.pieces) : []), e?.pieces_fermeture].filter(Boolean);
  const avec = f.filter((x) => x.achat);
  if (avec.length) return avec.map(textePiecesFermeture).filter(Boolean).join(" ; ");
  return f.some((x) => x.achat === false) ? "Aucune pièce achetée ni changée" : "";
}
export function detailsPanne(e) {
  if (!e) return [];
  const r = resumeIntervention(e);
  const diag = [NOMS_SYSTEMES[e.diag_systeme] || e.diag_systeme, e.diag_sous_systeme, e.diag_composant].map((x) => String(x || "").trim()).filter(Boolean).join(" › ");
  const depannage = Array.isArray(e.types_depannage) ? e.types_depannage.filter(Boolean).join(", ") : "";
  const reste = r.ferme ? "" : (r.partielles.at(-1)?.reste || "");
  const travaux = r.repare?.note || r.partielles.at(-1)?.note || "";
  const lignes = [
    { cle: "constat", libelle: "Constat", valeur: String(e.description || "").trim() },
    { cle: "diagnostic", libelle: "Diagnostic", valeur: diag },
    { cle: "symptome", libelle: "Symptôme", valeur: String(e.diag_symptome || "").trim() },
    { cle: "pneu", libelle: "Pneu concerné", valeur: textePneuPanne(e) },
    { cle: "cause", libelle: "Cause", valeur: [nomCause(e.diag_cause_cat), String(e.diag_cause || "").trim()].filter(Boolean).join(" : ") },
    { cle: "gravite", libelle: "Gravité", valeur: LIBELLES_GRAVITE[e.diag_gravite || e.gravite] || String(e.diag_gravite || e.gravite || "") },
    { cle: "depannage", libelle: "Dépannage", valeur: depannage },
    { cle: "action", libelle: "Action prévue", valeur: r.ferme ? "" : String(e.diag_action || "").trim() },
    { cle: "travaux", libelle: r.ferme ? "Travaux réalisés" : "Déjà réparé", valeur: String(travaux).trim() },
    { cle: "pieces", libelle: "Pièces", valeur: textePieces(e) },
    { cle: "reste", libelle: "Reste à faire", valeur: String(reste).trim() },
  ];
  return lignes.filter((l) => l.valeur);
}
