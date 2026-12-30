// =============================================================
// Bons de travail attendus par le service financier (Mme SOULAMA, 13/12/2026).
// « Chaque journée travaillée confirmée grâce au pointage donne droit à un bon. Ce bon sera appelé par son immatriculation
//   et la date du jour, avec la précision si c'est jour ou nuit, et notifier le nombre de bons en attente au service
//   financier. Le superviseur doit avoir un onglet qui lui montre les bons attendus par le service financier, avec un
//   décompte. Après 7 jours, notification urgente au superviseur ; après 8 jours, à la Direction générale, et au
//   superviseur une notification lui disant qu'il est responsable et qu'il pénalise l'entreprise. »
// Réponses du 13/12/2026 : le superviseur joint la photo et le n° du bon, la finance confirme (un refus le rend de nouveau
// attendu) ; le décompte part de la confirmation du pointage par le superviseur.
// Un bon = un véhicule + une date + jour / nuit (bons/{clé}). Plusieurs chauffeurs sur le même véhicule, le même jour et
// le même service : un seul bon.
// =============================================================
import { situationDe, DEBUT_JOURNEE_SOIR, libelleJourneeSoir } from "../pointage/index.js";
import { estVehiculeSuperviseur } from "../maintenance/vehicules-service.js";

export const JOURS_URGENT = 7;
export const JOURS_DIRECTION = 8;
/**
 * Tongon (Mme SOULAMA, 17/12/2026) : « chaque jour confirmé donne droit à un bon. Si un bon est manquant 10 jours plus tard,
 * envoyez une notification qui demande de retrancher 5 000 F au chauffeur qui dit avoir travaillé alors que son camion était
 * à l'arrêt » — à la Finance (RAF, Caisse), à la Direction et au chauffeur lui-même.
 */
export const JOURS_RETENUE = 10;
export const MONTANT_RETENUE = 5000;
export const SITES_RETENUE = ["Tongon"];
export const DEBUT_RETENUE = "2026-12-18";
export const retenueApplicable = (b) => SITES_RETENUE.includes(String(b?.site || "").trim()) && String(b?.date || "") >= DEBUT_RETENUE;
const JOUR_MS = 86400000;

export const STATUTS_BON = {
  attendu: { libelle: "Attendu par la finance", couleur: "#C00000" },
  remis: { libelle: "Remis, à confirmer par la finance", couleur: "#2F75B5" },
  recu: { libelle: "Reçu par la finance", couleur: "#00B050" },
  annule: { libelle: "Annulé (journée plus confirmée)", couleur: "#808080" },
  non_produit: { libelle: "Pas de bon : journée non complète", couleur: "#9CA3AF" },
};
/** Rôles Caisse du service financier : voient tous les bons, confirment la réception */
export const ROLES_FINANCE_BONS = ["RAF", "CAISSE"];

export const cleImmat = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const serviceDe = (j) => (j?.service === "nuit" ? "nuit" : "jour");
export const cleBon = (plaque, date, service) => `${cleImmat(plaque) || "X"}_${date}_${service === "nuit" ? "nuit" : "jour"}`;
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
/** Nom du bon : immatriculation, date, jour ou nuit */
export const libelleBon = (b) => `${b?.plaque || "?"} · ${jourFr(b?.date)} · ${b?.service === "nuit" ? "Nuit" : "Jour"}`;

/**
 * Bons d'une journée de pointage : seulement une journée confirmée par le superviseur, sur une situation avec véhicule ;
 * un changement de camion dans la journée donne aussi un bon pour le second véhicule.
 */
export function bonsDeJournee(j) {
  // Second service d'un porte-char (15/12/2026) : ses bons à part (autre service, même date)
  const seconds = j?.second?.situation ? bonsDeJournee({ ...j.second, date: j.date, site: j.second.site || j.site }) : [];
  return [...bonsDuService(j), ...seconds.filter((b) => !bonsDuService(j).some((x) => x.cle === b.cle))];
}
/**
 * Règle du 15/12/2026 (journées du 16/12/2026 et après) : le bon naît de la confirmation du chauffeur le soir
 * (« journée complète sur votre camion, sans panne ni arrêt »), pas de la confirmation du matin par le superviseur.
 * Journée non complète (panne ou arrêt qui a empêché la journée) : bon en grisé avec le motif (`produit: false`).
 * Une journée retournée par le superviseur ne donne pas de bon. Avant le 16/12 : l'ancienne règle (journée confirmée).
 */
export const regleDuSoir = (j) => String(j?.date || "") >= DEBUT_JOURNEE_SOIR;
function etatDuBon(j) {
  if (!regleDuSoir(j)) return j.etat === "validee" ? { produit: true, motif: "", depuis: Number(j.decision?.at) || null } : null;
  if (!["declaree", "validee"].includes(j.etat) || !["declaree", "validee"].includes(j.soir?.etat) || !j.soir?.journee) return null;
  const x = j.soir.journee;
  return { produit: x.complete === true, motif: libelleJourneeSoir(x), panne: !!x.panne, depuis: Number(j.soir.declaration?.recuLe) || null };
}
function bonsDuService(j) {
  if (!j || !situationDe(j.situation)?.vehicule) return [];
  const etat = etatDuBon(j);
  if (!etat) return [];
  // Véhicule de service des superviseurs (21/12/2026) : pas de bon de travail
  const plaques = [j.details?.vehicule, j.soir?.changement?.vehicule].map((p) => String(p || "").trim().toUpperCase()).filter((p) => p && !estVehiculeSuperviseur(p));
  const vus = new Set();
  return plaques.filter((p) => { const k = cleImmat(p); if (!k || vus.has(k)) return false; vus.add(k); return true; })
    .map((plaque) => ({ cle: cleBon(plaque, j.date, serviceDe(j)), plaque, date: j.date, service: serviceDe(j), site: j.site || "", ...etat }));
}

/**
 * État d'un bon d'après les journées qui le composent (`etats` = { idJournée: { produit, motif, panne } }) : attendu dès
 * qu'une journée est complète (plusieurs chauffeurs sur le même camion), sinon non produit avec le premier motif.
 * Une journée sans état (bons d'avant le 16/12) compte comme complète.
 */
export function syntheseEtats(journees = [], etats = {}) {
  const l = journees.map((id) => etats[id] || { produit: true, motif: "" });
  const produit = l.some((e) => e.produit !== false);
  const sans = l.find((e) => e.produit === false);
  return { produit, motif: produit ? "" : sans?.motif || "", panne: !produit && l.some((e) => e.panne) };
}

/**
 * Clôture du soir par le superviseur (Mme SOULAMA, 16/12/2026 : « confirmer les camions qui ont travaillé afin de pouvoir
 * valider les bons en attente ») : sa décision l'emporte sur la réponse du chauffeur. A travaillé (journée complète ou
 * demi-journée) → bon attendu ; n'a pas travaillé → pas de bon, avec le motif du superviseur.
 */
export function avecCloture(agg, cloture) {
  if (typeof cloture?.travaille !== "boolean") return agg;
  return cloture.travaille ? { produit: true, motif: "", panne: false }
    : { produit: false, motif: `Superviseur : ${cloture.motif || "n'a pas travaillé"}`, panne: /panne/i.test(cloture.motif || "") };
}
/**
 * Confirmation du convoi par l'agent de suivi (v623, Mme SOULAMA, 30/12/2026 : « quand il confirme le convoi d'un camion, cela
 * génère un bon attendu avec l'immatriculation, la date et l'heure »). Convoi fait du début à la fin → bon attendu, même si le
 * chauffeur n'a pas encore pointé sa fin de journée. Un problème signalé ne retire pas le bon : le chauffeur et le superviseur
 * décident. La clôture du soir du superviseur reste prioritaire.
 */
export function avecSuivi(agg, suivi) {
  if (suivi?.statut !== "complet") return agg;
  return { produit: true, motif: "", panne: false };
}
export const heureDe = (ms) => (Number.isFinite(Number(ms)) && ms ? new Date(Number(ms)).toISOString().slice(11, 16) : "");
export const libelleSuiviBon = (s) => (s?.statut === "complet" ? `Convoi confirmé par le suivi des convois${s.par?.nom ? ` (${s.par.nom})` : ""} le ${jourFr(new Date(Number(s.at)).toISOString().slice(0, 10))} à ${heureDe(s.at)}` : "");
export const libelleCloture = (c) => (typeof c?.travaille !== "boolean" ? ""
  : c.travaille ? `Validé par le superviseur : ${c.duree === "demi" ? "demi-journée" : "journée complète"}` : `Superviseur : n'a pas travaillé (${c.motif || "?"})`);

/** Différence des bons d'une journée avant / après une écriture : { ajouter, retirer } (clés) */
export function diffBons(avant, apres) {
  const a = new Map(bonsDeJournee(avant).map((b) => [b.cle, b]));
  const n = new Map(bonsDeJournee(apres).map((b) => [b.cle, b]));
  return {
    ajouter: [...n.values()].filter((b) => !a.has(b.cle)),
    retirer: [...a.keys()].filter((k) => !n.has(k)),
    garder: [...n.values()].filter((b) => a.has(b.cle)),
  };
}

/** Jours écoulés depuis la confirmation du pointage (le décompte s'arrête à la remise du bon) */
export const joursAttente = (b, now = Date.now()) => (Number(b?.confirmeLe) ? Math.max(0, Math.floor((now - Number(b.confirmeLe)) / JOUR_MS)) : 0);
/** Niveau : normal (0 à 6 jours), urgent (7 jours), direction (8 jours et plus) ; null si le bon n'est plus attendu */
export function niveauBon(b, now = Date.now()) {
  if (b?.statut !== "attendu") return null;
  const j = joursAttente(b, now);
  return j >= JOURS_DIRECTION ? "direction" : j >= JOURS_URGENT ? "urgent" : "normal";
}
/** Jours restants avant l'alerte urgente (0 si déjà en retard) */
export const joursRestants = (b, now = Date.now()) => Math.max(0, JOURS_URGENT - joursAttente(b, now));
/** Texte du décompte affiché sur un bon attendu */
export function texteDecompte(b, now = Date.now()) {
  const j = joursAttente(b, now);
  if (j >= JOURS_RETENUE && retenueApplicable(b)) return `${j} jours sans bon : retenue de 5 000 F demandée au chauffeur`;
  if (j >= JOURS_DIRECTION && retenueApplicable(b)) return `${j} jours de retard : signalé à la Direction ; au ${JOURS_RETENUE}e jour, retenue de 5 000 F au chauffeur`;
  if (j >= JOURS_DIRECTION) return `${j} jours de retard : signalé à la Direction`;
  if (j >= JOURS_URGENT) return `${j} jours : urgent, la Direction sera prévenue demain`;
  const r = JOURS_URGENT - j;
  return `Jour ${j} sur ${JOURS_URGENT} : encore ${r} jour${r > 1 ? "s" : ""} avant l'alerte urgente`;
}

/** Alertes à envoyer pour un bon (une seule fois chacune) : ["J7"], ["J8"], ou les deux en rattrapage */
export function alertesDues(b, now = Date.now()) {
  if (b?.statut !== "attendu") return [];
  const j = joursAttente(b, now);
  const deja = b.alertes || {};
  return [j >= JOURS_URGENT && !deja.J7 && "J7", j >= JOURS_DIRECTION && !deja.J8 && "J8", j >= JOURS_RETENUE && retenueApplicable(b) && !deja.J10 && "J10"].filter(Boolean);
}

const millier = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
/** Retenue de 5 000 F : message à la Finance et à la Direction (tous les bons concernés) */
export const messageRetenueFinance = (liste) => ({
  titre: `Bon${liste.length > 1 ? "s" : ""} manquant${liste.length > 1 ? "s" : ""} depuis ${JOURS_RETENUE} jours : retenue de ${millier(MONTANT_RETENUE)} F`,
  corps: `Retrancher ${millier(MONTANT_RETENUE)} F à chaque chauffeur qui a déclaré avoir travaillé alors que son camion était à l'arrêt : `
    + liste.map((b) => `${(b.chauffeurs || []).join(", ") || "chauffeur ?"} (${libelleBon(b)})`).join(" ; ") + ".",
});
/** Retenue de 5 000 F : message au chauffeur */
export const messageRetenueChauffeur = (b) => ({
  titre: `Retenue de ${millier(MONTANT_RETENUE)} F : bon manquant`,
  corps: `Aucun bon n'a été remis pour le camion ${b.plaque || "?"} le ${jourFr(b.date)} (${b.service === "nuit" ? "nuit" : "jour"}), ${JOURS_RETENUE} jours après votre journée déclarée au travail sur ce camion. `
    + `Le camion est considéré à l'arrêt : ${millier(MONTANT_RETENUE)} F vont vous être retranchés. Si le bon existe, remettez-le vite à votre superviseur.`,
});

export const messageUrgent = (liste) => ({
  titre: `URGENT : ${liste.length} bon${liste.length > 1 ? "s" : ""} non remis depuis 7 jours`,
  corps: `Remettez au service financier les bons : ${liste.map(libelleBon).join(", ")}. Demain, la Direction générale sera prévenue.`,
});
export const messageResponsable = (liste) => ({
  titre: `Bons non remis depuis 8 jours : vous êtes responsable`,
  corps: `Vous êtes responsable des bons ${liste.map(libelleBon).join(", ")}, attendus par le service financier depuis 8 jours. `
    + "Ce retard pénalise l'entreprise : sans bon, les journées ne peuvent pas être facturées. Remettez-les aujourd'hui.",
});
export const messageDirection = (liste, superviseurs = []) => ({
  titre: `${liste.length} bon${liste.length > 1 ? "s" : ""} non remis depuis 8 jours`,
  corps: `${liste.map(libelleBon).join(", ")}${superviseurs.length ? ` · Responsable(s) : ${superviseurs.join(", ")}` : ""}. Ces journées ne peuvent pas être facturées.`,
});

/** Compteurs d'une liste de bons */
export function compteBons(bons = [], now = Date.now()) {
  const c = { attendus: 0, remis: 0, recus: 0, urgents: 0, retard: 0, nonProduits: 0 };
  for (const b of bons) {
    if (b.statut === "attendu") {
      c.attendus += 1;
      const n = niveauBon(b, now);
      if (n === "urgent") c.urgents += 1;
      if (n === "direction") c.retard += 1;
    } else if (b.statut === "remis") c.remis += 1;
    else if (b.statut === "recu") c.recus += 1;
    else if (b.statut === "non_produit") c.nonProduits += 1;
  }
  return c;
}
export const messageResumeFinance = (c) => ({
  titre: `Bons de travail : ${c.attendus} en attente`,
  corps: `${c.attendus} bon${c.attendus > 1 ? "s" : ""} attendu${c.attendus > 1 ? "s" : ""} des superviseurs`
    + `${c.retard ? ` (dont ${c.retard} depuis 8 jours ou plus)` : c.urgents ? ` (dont ${c.urgents} urgent${c.urgents > 1 ? "s" : ""})` : ""}`
    + `, ${c.remis} remis à confirmer.`,
});

/** Remise du bon par le superviseur : n° du bon et photo exigés */
export function controlerRemise({ numero = "", photo = null } = {}) {
  if (String(numero || "").trim().length < 2) return "Indiquez le numéro du bon.";
  if (!photo?.path || !/^photos\/bl\//.test(photo.path)) return "Prenez la photo du bon.";
  return null;
}

const estDans = (liste, uid) => (Array.isArray(liste) ? liste : []).some((x) => x?.uid === uid);
export const estFinanceBons = (u) => !!u && (u.support || u.roleCaisse === "DG" || ROLES_FINANCE_BONS.includes(u.roleCaisse));
/**
 * Sites dont la personne voit les bons : null = tous (finance, Direction, support, responsables et coordinateurs des
 * Opérations) ; sinon les sites du superviseur ou du dispatcheur. Elle voit aussi toujours les bons des journées qu'elle a
 * confirmées.
 */
export function sitesBons(u, cfgOps) {
  if (!u) return [];
  if (estFinanceBons(u) || estDans(cfgOps?.responsables, u.uid) || estDans(cfgOps?.coordinateurs, u.uid)) return null;
  const s = new Set();
  for (const x of cfgOps?.superviseurs || []) if (x?.uid === u.uid) { (x.sites || []).forEach((y) => s.add(y)); if (x.horsSite) s.add("Hors site"); }
  for (const x of cfgOps?.dispatcheurs || []) if (x?.uid === u.uid) (x.sites || []).forEach((y) => s.add(y));
  return [...s];
}
export const voitBon = (u, b, sites) => sites === null || (sites || []).includes(b?.site) || (b?.superviseurUids || []).includes(u?.uid);
/** Remettre un bon : responsables, coordinateurs, superviseurs et dispatcheurs du site, ou qui a confirmé la journée */
export function peutRemettreBon(u, b, cfgOps) {
  if (!u || !b) return false;
  if (u.support || u.roleCaisse === "DG") return true;
  if (estDans(cfgOps?.responsables, u.uid) || estDans(cfgOps?.coordinateurs, u.uid)) return true;
  if ((b.superviseurUids || []).includes(u.uid)) return true;
  if ((cfgOps?.superviseurs || []).some((x) => x?.uid === u.uid)) return true; // v100 : tout superviseur écrit partout
  return (cfgOps?.dispatcheurs || []).some((x) => x?.uid === u.uid && (x.sites || []).includes(b.site));
}
/** Confirmer ou refuser la réception : service financier (RAF, caisse), Direction, support */
export const peutConfirmerBon = (u) => estFinanceBons(u);

/** Superviseurs à prévenir pour un bon : ceux qui ont confirmé les journées, et les superviseurs du site */
export function uidsSuperviseursBon(b, cfgOps) {
  return [...new Set([
    ...(b?.superviseurUids || []),
    ...(cfgOps?.superviseurs || []).filter((x) => (x.sites || []).includes(b?.site)).map((x) => x.uid),
  ].filter(Boolean))];
}
