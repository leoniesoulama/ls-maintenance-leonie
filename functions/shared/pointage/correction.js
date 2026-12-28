// =============================================================
// Correction et suppression d'un pointage (demande de David du 22/11/2026 : « les superviseurs se trompent parfois
// de pointage ») : réservées à la RAF, à la Direction et au support technique, toujours avec un motif.
// Logique pure, partagée par l'application et le serveur (functions/pointage.js).
// =============================================================
import { situationDe, MOTIFS_CHOIX_SANS_CAMION } from "./index.js";

/** Rôles Caisse autorisés (plus le compte support) */
export const ROLES_CORRECTION_POINTAGE = ["RAF", "DG"];
/**
 * Gestion des pointages, tous sites (Mme SOULAMA, 18/12/2026 : « James, Stone et Seka pourront confirmer, supprimer ou
 * modifier ») : personnes désignées dans Pointage > Réglages (`config.suppresseurUids`, liste créée le 15/12/2026 pour la
 * suppression et étendue à la confirmation et à la modification). `u` = { uid }
 */
export const estGestionnairePointage = (u, config = {}) => !!u?.uid && (config?.suppresseurUids || []).includes(u.uid);
/** `u` = { uid, role (rôle Caisse), support } ; `config` = configuration du Pointage (gestionnaires désignés) */
export const peutCorrigerPointage = (u, config = {}) => !!u && (u.support === true || ROLES_CORRECTION_POINTAGE.includes(u.role) || estGestionnairePointage(u, config));
/**
 * Correction par le superviseur valideur du site (Mme SOULAMA, 20/12/2026 : « le superviseur doit pouvoir corriger s'ils
 * font une erreur afin de payer quand même ») : pointages de son site, des 31 derniers jours, avec un motif ; le site ne
 * peut être changé que pour un autre site qu'il valide (contrôle serveur). Une journée dans un lot de rations reste bloquée
 * comme pour la RAF (`bloqueParRations`).
 */
export const JOURS_CORRECTION_SUPERVISEUR = 31;
export function correctionSuperviseurPossible(j, aujourdHui = new Date().toISOString().slice(0, 10)) {
  if (!j?.situation || !j.date) return { ok: false, raison: "Aucun pointage à corriger." };
  const ecart = (Date.parse(`${aujourdHui}T00:00:00Z`) - Date.parse(`${j.date}T00:00:00Z`)) / 86400000;
  if (ecart > JOURS_CORRECTION_SUPERVISEUR) return { ok: false, raison: `Pointage de plus de ${JOURS_CORRECTION_SUPERVISEUR} jours : demandez la modification à la RAF ou à la Direction.` };
  return { ok: true };
}
/** Suppression d'un pointage erroné, même déjà confirmé : mêmes personnes que la modification. `u` = { uid, role, support } */
export const peutSupprimerPointage = (u, config = {}) => peutCorrigerPointage(u, config);

/**
 * Correction par son auteur (Mme SOULAMA, 18/12/2026 : « pour tous les sites, possibilité de modifier le pointage en cas
 * d'erreur pendant 2 heures maximum ») : la personne qui a fait le pointage (elle-même, ou le responsable en pointage
 * assisté) le refait, avec tous les contrôles, dans les 2 heures, tant que la fin de journée n'est pas pointée.
 */
export const DELAI_CORRECTION_AUTEUR_MS = 2 * 3600 * 1000;
export const MESSAGE_CORRECTION_TARDIVE = "Plus de 2 heures depuis le pointage : demandez la modification à un responsable de la gestion des pointages ou à la RAF.";
export function correctionAuteur(j, uid, now = Date.now()) {
  if (!j?.situation || !uid) return { ok: false, raison: "Aucun pointage à corriger." };
  if (j.declaration?.par?.uid !== uid) return { ok: false, raison: "Seule la personne qui a fait ce pointage peut le corriger." };
  if (!["declaree", "validee"].includes(j.etat)) return { ok: false, raison: "Ce pointage ne peut plus être corrigé ici." };
  if (j.soir?.etat === "declaree") return { ok: false, raison: "La fin de journée est déjà pointée : la correction n'est plus possible ici." };
  if (j.second?.situation) return { ok: false, raison: "Un second service est déjà pointé : demandez la modification à un responsable." };
  const t = Number(j.declaration?.recuLe) || 0;
  const reste = t + DELAI_CORRECTION_AUTEUR_MS - now;
  if (!t || reste <= 0) return { ok: false, raison: MESSAGE_CORRECTION_TARDIVE };
  return { ok: true, reste };
}
/**
 * Annulation par son auteur (proposition de Stephane Konan, accord de Mme SOULAMA du 25/12/2026 : « si l'application
 * disposait d'une annulation de pointage, cela éviterait de valider le pointage quand le réseau est instable ») : la
 * personne qui a fait le pointage (elle-même, ou le responsable en pointage assisté) l'annule dans les 2 heures, tant
 * que personne ne l'a confirmé (une confirmation d'office, sans geste du valideur, ne compte pas), sans fin de journée
 * ni second service. Une journée comprise dans un lot de rations reste bloquée (contrôle serveur, `bloqueParRations`).
 * La journée est copiée dans `suppressions` avant d'être retirée : la personne peut pointer de nouveau.
 */
export const MOTIF_ANNULATION_AUTEUR = "Annulé par son auteur (erreur ou réseau instable)";
export function annulationAuteur(j, uid, now = Date.now()) {
  if (!j?.situation || !uid) return { ok: false, raison: "Aucun pointage à annuler." };
  if (j.declaration?.par?.uid !== uid) return { ok: false, raison: "Seule la personne qui a fait ce pointage peut l'annuler." };
  if (j.etat === "validee" && !j.decision?.auto) return { ok: false, raison: "Ce pointage est déjà confirmé par le responsable : demandez-lui de le retourner." };
  if (!["declaree", "validee"].includes(j.etat)) return { ok: false, raison: "Ce pointage ne peut plus être annulé ici." };
  if (j.soir?.etat === "declaree") return { ok: false, raison: "La fin de journée est déjà pointée : l'annulation n'est plus possible ici." };
  if (j.second?.situation) return { ok: false, raison: "Un second service est déjà pointé : demandez la correction à un responsable." };
  const t = Number(j.declaration?.recuLe) || 0;
  const reste = t + DELAI_CORRECTION_AUTEUR_MS - now;
  if (!t || reste <= 0) return { ok: false, raison: "Plus de 2 heures depuis le pointage : demandez la correction à un responsable de la gestion des pointages ou à la RAF." };
  return { ok: true, reste };
}
/** « encore 1 h 25 » */
export const texteReste = (ms) => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nombre = (x) => (x === "" || x == null ? "" : Number(x));
const montrer = (x) => (x === "" || x == null ? "—" : String(x));

/**
 * Nouvelle version d'une journée à partir de la saisie de correction `v`
 * { situation, site, vehicule, compteur, unite, motifSansCamion, lieu, commentaire, compteurFin }.
 * Renvoie { erreurs, maj (champs à écrire), champs [{ libelle, avant, apres }], sansSoir }.
 */
export function correctionPointage(j, v = {}, sites = []) {
  const erreurs = [];
  const s = situationDe(v.situation);
  if (!s) erreurs.push("Choisissez la situation.");
  const site = texte(v.site, 80);
  if (s?.surSite && !site) erreurs.push("Indiquez le site.");
  if (site && sites.length && !sites.includes(site)) erreurs.push("Site inconnu.");
  const details = {};
  if (s?.vehicule) {
    details.vehicule = texte(v.vehicule, 40).toUpperCase();
    details.compteur = nombre(v.compteur);
    details.unite = v.unite === "h" ? "h" : "km";
    if (!details.vehicule) erreurs.push("Indiquez le camion ou l'engin.");
    if (details.compteur !== "" && (!Number.isFinite(details.compteur) || details.compteur < 0)) erreurs.push("Compteur du matin invalide.");
  }
  if (s?.motif) {
    details.motif = MOTIFS_CHOIX_SANS_CAMION.includes(v.motifSansCamion) ? v.motifSansCamion : "";
    // 20/12/2026 : une situation obligatoire, pas de « autre ». Un ancien motif (Attente, Aide…) reste seulement s'il n'est pas changé.
    const actuel = j?.details?.motif || "";
    if (!details.motif && v.motifSansCamion && v.motifSansCamion === actuel) details.motif = actuel;
    if (!details.motif && !/si[eè]ge/i.test(site)) erreurs.push("Choisissez la situation sans camion (pas de « autre »).");
  }
  if (s?.lieu) details.lieu = texte(v.lieu, 120);
  if (s?.commentaire || texte(v.commentaire, 300)) details.commentaire = texte(v.commentaire, 300);
  if (s?.commentaire && !details.commentaire) erreurs.push("Précisez la situation.");
  const avecSoir = !!(s?.soir && j?.soir?.etat === "declaree" && s?.vehicule && j?.soir?.compteurFin != null);
  const compteurFin = avecSoir ? nombre(v.compteurFin) : null;
  if (avecSoir) {
    if (compteurFin === "" || !Number.isFinite(compteurFin) || compteurFin < 0) erreurs.push("Indiquez le compteur de fin de journée.");
    else if (details.compteur !== "" && Number.isFinite(details.compteur) && compteurFin < details.compteur && !j?.soir?.changement) {
      erreurs.push("Le compteur du soir ne peut pas être inférieur à celui du matin.");
    }
  }

  // Champs changés, pour l'historique
  const d0 = j?.details || {};
  const champs = [];
  const comparer = (libelle, avant, apres) => { if (montrer(avant) !== montrer(apres)) champs.push({ libelle, avant: montrer(avant), apres: montrer(apres) }); };
  comparer("Situation", situationDe(j?.situation)?.court || j?.situation, s?.court || v.situation);
  comparer("Site", j?.site, site);
  comparer("Camion / engin", d0.vehicule, details.vehicule);
  comparer("Compteur du matin", d0.compteur, details.compteur);
  comparer("Motif sans camion", d0.motif, details.motif);
  comparer("Lieu", d0.lieu, details.lieu);
  comparer("Précision", d0.commentaire, details.commentaire);
  if (avecSoir) comparer("Compteur du soir", j?.soir?.compteurFin, compteurFin);
  if (!erreurs.length && !champs.length) erreurs.push("Aucun changement.");

  const maj = { situation: s?.k || "", site, details, ...(avecSoir ? { "soir.compteurFin": compteurFin } : {}) };
  // Situation sans fin de journée (malade, congé) : l'ancienne fin de journée n'a plus lieu d'être
  const sansSoir = !!(s && !s.soir && j?.soir);
  return { erreurs, maj, champs, sansSoir };
}

/** Une journée engagée dans un lot de rations non libéré ne change ni de situation ni de site, et ne se supprime pas */
export function bloqueParRations(droit, champs = null) {
  if (!droit || droit.libere) return "";
  if (champs && !champs.some((c) => ["Situation", "Site"].includes(c.libelle))) return "";
  if (droit.horsApplication) return "Ration de cette journée payée en dehors de l'application (marquée par la Finance) : la RAF ou la Direction doit d'abord annuler ce marquage dans la Caisse.";
  return `Journée déjà comprise dans un lot de rations${droit.lot ? ` (${droit.lot})` : ""} : rejeter ou annuler la demande de rations d'abord, ou clôturer la remise.`;
}

/** Texte de l'historique : « Situation : Repos → Avec camion ; Site : A → B » */
export const resumeCorrection = (champs = []) => champs.map((c) => `${c.libelle} : ${c.avant} → ${c.apres}`).join(" ; ");
