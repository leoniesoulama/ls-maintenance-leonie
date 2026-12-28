// =============================================================
// Rations payées en dehors de l'application (v605, 28/12/2026)
// Cas des rations de Tongon du 14 au 20/12/2026, payées par Wave en dehors de l'application : leurs lots ont été annulés,
// ce qui remettait les journées au calcul (un superviseur pouvait les renvoyer, l'application pouvait les ajouter d'elle-même).
// La Finance (RAF, caisse, Direction, support) marque ces journées « payées en dehors de l'application », avec un justificatif
// (fichier joint ou photo, obligatoire) et un motif : chaque journée reçoit rations_droits/{date}_{cle} { horsApplication: true },
// qui l'engage pour toujours (lots, ajout automatique, Caisse, rations à rétablir). Une erreur s'annule avec un motif.
// =============================================================

export const MAX_JOURS_HORS = 31;
export const MAX_LIGNES_HORS = 480; // une transaction Firestore : 500 écritures au plus
export const MAX_JUSTIFICATIFS_HORS = 10;
export const MESSAGE_JUSTIFICATIF_HORS = "Joignez au moins un justificatif (fichier ou photo) du paiement fait en dehors de l'application.";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUTS_FINIS = ["refuse", "annule"];

/** Une journée est-elle déjà engagée (payée ou en cours de paiement) ? `demande` = la demande liée au droit, s'il y en a une */
export function droitEngage(droit, demande) {
  if (!droit || droit.libere) return false;
  if (droit.horsApplication) return true;
  return !!demande && !STATUTS_FINIS.includes(demande.statut);
}

/** Qui peut marquer des rations payées en dehors de l'application : la Finance et la Direction */
export const peutMarquerHorsApp = (u) => !!u && (u.support === true || ["DG", "RAF", "CAISSE"].includes(u.c));
/** Qui peut annuler un marquage fait par erreur : RAF, Direction, support */
export const peutAnnulerHorsApp = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(u.c));

const nbJours = (du, au) => Math.round((Date.parse(`${au}T00:00:00Z`) - Date.parse(`${du}T00:00:00Z`)) / 864e5) + 1;

/** Contrôle de la période (avant le calcul) */
export function controlerPeriodeHors({ site, du, au }, aujourdhui) {
  if (!String(site || "").trim()) return "Choisissez le site.";
  if (!DATE.test(du || "") || !DATE.test(au || "")) return "Indiquez la période (du … au …).";
  if (au < du) return "La date de fin est avant la date de début.";
  if (aujourdhui && au > aujourdhui) return "La période ne peut pas aller au-delà d'aujourd'hui.";
  if (nbJours(du, au) > MAX_JOURS_HORS) return `${MAX_JOURS_HORS} jours au plus par marquage : faites-en plusieurs.`;
  return "";
}

/** Journées du calcul à marquer : les droits et les journées à confirmer, sauf celles décochées (`exclus` = ids) */
export function lignesHorsApp(r, exclus = []) {
  const sauf = new Set(Array.isArray(exclus) ? exclus.map(String) : []);
  const ligne = (l) => ({
    id: l.id, date: l.date, cle: l.cle, nom: l.nom, poste: l.poste || "", engin: l.engin || "",
    sorte: l.sorte, montant: l.sorte === "droit" ? Number(l.montant) || 0 : null, raison: l.raison || "",
  });
  return [...(r?.droits || []), ...(r?.aConfirmer || [])].filter((l) => l.id && !sauf.has(String(l.id))).map(ligne)
    .sort((a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom));
}

/** Contrôle du marquage (après le calcul) */
export function controlerMarquageHors({ motif, justificatifs, lignes }) {
  if (String(motif || "").trim().length < 4) return "Indiquez le motif (4 caractères au moins) : comment et quand ces rations ont été payées.";
  if (!Array.isArray(justificatifs) || !justificatifs.length) return MESSAGE_JUSTIFICATIF_HORS;
  if (!Array.isArray(lignes) || !lignes.length) return "Aucune journée à marquer : cochez au moins une personne.";
  if (lignes.length > MAX_LIGNES_HORS) return `${MAX_LIGNES_HORS} journées au plus par marquage : réduisez la période.`;
  return "";
}

export const totalHors = (lignes) => (lignes || []).reduce((t, l) => t + (Number(l.montant) || 0), 0);

/** Document rations_droits d'une journée marquée */
export const droitHors = (l, { id, now, ancien }) => ({
  date: l.date, cle: l.cle, horsApplication: true, hors: id, montant: l.montant, lot: null, demande: null, at: now,
  ...(ancien ? { ancien: { lot: ancien.lot || null, demande: ancien.demande || null, montant: ancien.montant ?? null } } : {}),
});

/** Texte de la notification à la Direction */
export function messageHorsApp(m) {
  const jours = m.du === m.au ? `du ${m.du.split("-").reverse().join("/")}` : `du ${m.du.split("-").reverse().join("/")} au ${m.au.split("-").reverse().join("/")}`;
  return {
    titre: `Rations payées hors application : ${m.site}`,
    corps: `${m.par?.nom || "La Finance"} a marqué ${m.lignes.length} journée(s) de rations ${jours} comme payées en dehors de l'application (${new Intl.NumberFormat("fr-FR").format(m.total).replace(/\u202f|\u00a0/g, " ")} F). Motif : ${m.motif}`,
    tag: `rations-hors-${m.id}`,
  };
}
