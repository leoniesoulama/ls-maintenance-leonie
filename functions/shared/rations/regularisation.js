// =============================================================
// Rations à rétablir (Mme SOULAMA, 20/12/2026) : « toute personne sur site a une ration, c'est le montant qui diffère ».
// Les journées « sans camion » des chauffeurs payées 0 F depuis le 1er décembre sont reprises une par une :
//   1. le chauffeur coche ce qu'il faisait ce jour-là (notification, écran « Rations à rétablir ») ;
//   2. le superviseur valideur du site confirme (ou corrige, ou refuse avec un motif) ;
//   3. la journée confirmée revient au calcul des rations du Pointage, au montant de la case : circuit habituel de la Caisse.
// Pour une personne sans compte, le superviseur coche et confirme directement.
// Collection rations_regul/{id de la journée} ; la journée garde un résumé dans pointage_jours.regulRation.
// =============================================================
import { cleSansOrdre } from "../planning/index.js";
import { MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_VILLA, MOTIF_BACHAGE, MOTIF_CAMION_PARTAGE, MOTIF_PANNE } from "../pointage/index.js";

/** Première journée reprise */
export const DEBUT_REGUL = "2026-12-01";

/** Les sept cases de la fiche de vérification ; montant = barème plein, réduit, ou rien */
export const CHOIX_REGUL = [
  { k: "bennage", libelle: "Bennage", sous: "Agent de bennage sur le site", montant: "plein" },
  { k: "commission", libelle: "Courses pour un superviseur", sous: "Commissionné par un superviseur", montant: "plein" },
  { k: "travail", libelle: "Travail sur le site sans camion", sous: "Aide, attente, entretien, formation…", montant: "reduit" },
  { k: "villa", libelle: "Repos à la villa", sous: "Sur le site, au repos", montant: "reduit" },
  { k: "panne", libelle: "Camion en panne", sous: "Sur le site, camion immobilisé", montant: "reduit" },
  { k: "partage", libelle: "Deuxième chauffeur sur le camion", sous: "Un autre chauffeur conduisait", montant: "reduit" },
  { k: "absent", libelle: "Pas sur le site ce jour-là", sous: "Pointage fait par erreur", montant: "zero" },
];
export const choixRegul = (k) => CHOIX_REGUL.find((c) => c.k === k) || null;

export const ETATS_REGUL = {
  a_remplir: "À cocher par le chauffeur",
  proposee: "À confirmer par le superviseur",
  validee: "Confirmée : ration rétablie",
};

const SIEGE = "Siège LS";
const HORS = "Hors site";
/** Motifs qui donnaient déjà un montant (le chauffeur avait bien précisé) : pas de reprise */
const MOTIFS_DEJA_PAYES = [MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_VILLA, MOTIF_BACHAGE, MOTIF_CAMION_PARTAGE, MOTIF_PANNE];

/** Journée « sans camion » d'un chauffeur qui était à 0 F avant le 20/12/2026 et n'a pas encore été reprise */
export function journeeARegulariser(j, { chauffeur = false, aujourdHui = new Date().toISOString().slice(0, 10) } = {}) {
  if (!j || !chauffeur || j.situation !== "sans_camion") return false;
  if (!j.date || j.date < DEBUT_REGUL || j.date > aujourdHui) return false;
  if (!j.site || j.site === SIEGE || j.site === HORS) return false;
  if (j.etat === "retournee") return false;
  if (MOTIFS_DEJA_PAYES.includes(j.details?.motif)) return false;
  if (j.exception?.etat === "validee") return false;
  if (j.regulRation) return false;
  return true;
}

/** Montant d'une case à une date, d'après le barème de la date */
export function montantChoix(k, bareme) {
  const c = choixRegul(k);
  if (!c || !bareme) return null;
  return c.montant === "plein" ? bareme.plein : c.montant === "reduit" ? bareme.reduit : 0;
}

/** Droit d'une journée reprise (appelé par droitJour) : null si la journée n'est pas reprise */
export function droitRegul(j, bareme) {
  const r = j?.regulRation;
  if (!r) return null;
  if (r.etat === "validee") {
    const c = choixRegul(r.choix);
    if (!c) return null;
    if (c.montant === "zero") return { sorte: "sans_droit", montant: 0, raison: "Pas sur le site ce jour-là (confirmé par le superviseur)" };
    return { sorte: "droit", montant: montantChoix(r.choix, bareme), raison: `${c.libelle} (rétabli, confirmé par le superviseur)` };
  }
  return { sorte: "a_confirmer", montant: null,
    raison: r.etat === "proposee" ? "Ration à rétablir : le superviseur doit confirmer la case cochée par le chauffeur" : "Ration à rétablir : le chauffeur doit cocher ce qu'il faisait ce jour-là" };
}

/** La personne est-elle celle de la journée ? (compte, sinon mêmes mots du nom) */
export const estLaPersonne = (r, u) => (!!r?.uid && r.uid === u?.uid) || (!!u?.nom && !!r?.nom && cleSansOrdre(r.nom) === cleSansOrdre(u.nom));

const propre = (s, n = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Réponse du chauffeur (ou du superviseur pour une personne sans compte) */
export function repondre(r, { choix, note }, u, now = Date.now()) {
  if (!r) throw new Error("Journée introuvable.");
  if (r.etat === "validee") throw new Error(`Journée du ${r.date} déjà confirmée par le superviseur.`);
  if (!choixRegul(choix)) throw new Error("Cochez une des sept situations.");
  const n = propre(note);
  return { ...r, etat: "proposee", choix, note: n, reponse: { par: { uid: u.uid, nom: u.nom }, at: now }, refus: null,
    histo: [...(r.histo || []), { at: now, par: u.nom, action: `Situation cochée : ${choixRegul(choix).libelle}${n ? ` (${n})` : ""}` }] };
}

/** Décision du superviseur : valider (avec la case choisie, éventuellement corrigée) ou refuser avec un motif */
export function decider(r, { decision, choix, motif }, u, now = Date.now()) {
  if (!r) throw new Error("Journée introuvable.");
  if (r.etat === "validee") throw new Error(`Journée du ${r.date} déjà confirmée.`);
  if (estLaPersonne(r, u) && !u.direction) throw new Error("Vous ne pouvez pas confirmer votre propre journée.");
  if (decision === "refuser") {
    const m = propre(motif);
    if (m.length < 4) throw new Error("Indiquez le motif du refus.");
    return { ...r, etat: "a_remplir", refus: { motif: m, par: u.nom, at: now }, choix: null,
      histo: [...(r.histo || []), { at: now, par: u.nom, action: `Refusé : ${m}` }] };
  }
  if (decision !== "valider") throw new Error("Décision inconnue.");
  const k = choix || r.choix;
  if (!choixRegul(k)) throw new Error("Choisissez la situation avant de confirmer.");
  if (r.etat !== "proposee" && !r.sansCompte && !u.direction) throw new Error(`Le chauffeur doit d'abord cocher sa situation du ${r.date}.`);
  const corrige = r.choix && k !== r.choix;
  return { ...r, etat: "validee", choix: k, decision: { par: { uid: u.uid, nom: u.nom }, at: now, corrige: !!corrige, ancien: corrige ? r.choix : null },
    histo: [...(r.histo || []), { at: now, par: u.nom, action: `Confirmé : ${choixRegul(k).libelle}${corrige ? ` (corrigé, le chauffeur avait coché « ${choixRegul(r.choix)?.libelle} »)` : ""}` }] };
}

/** Résumé gardé dans la journée du pointage */
export const resumeJournee = (r) => ({ id: r.id, etat: r.etat, choix: r.choix || null, ...(r.decision ? { par: r.decision.par?.nom || "", at: r.decision.at } : {}) });

/** Journées déjà nourries par une demande de la Caisse faite à la main : clé « nom sans ordre|date » */
export const cleNourrie = (nom, date) => `${cleSansOrdre(nom)}|${date}`;

/** Message envoyé au chauffeur */
const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
export function messageChauffeur(n, du, au) {
  const p = n > 1 ? `${n} journées` : "1 journée";
  [du, au] = [fr(du), fr(au)];
  return { titre: "💰 Rations à rétablir", corps: `Vous avez ${p} sans camion (${du === au ? `le ${du}` : `du ${du} au ${au}`}) payée(s) 0 F. Touchez ici et cochez ce que vous faisiez chaque jour ; votre superviseur confirmera et la ration sera payée.` };
}
