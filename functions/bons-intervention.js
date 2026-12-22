// =============================================================
// Bons d'intervention (Mme SOULAMA, 22/12/2026) — serveur. Logique : shared/maintenance/bons-intervention.js.
// - creerBonPanne : appelé à l'ouverture d'un ticket de panne (maintenance-parc.js) : mnt_bons/{id de la panne},
//   superviseurs de maintenance prévenus (responsables Maintenance du site, sinon tous ; M. Boris, rôle TECH).
// - attribuerBon : appelé par la commande affecterPanne (reparations.js) avec le temps prévu ; maintenanciers prévenus en
//   URGENCE, ils cochent « Avoir reçu ».
// - recevoirBonIntervention (commande) : le temps commence ; validation au maintenancier, à Loïc, à Mme SOULAMA et aux
//   responsables du site.
// - Planificateur bonsInterventionSuivi (15 min) : 2 h sans attribution → Loïc ; 4 h → Maintenance du site + superviseurs
//   du site ; « Avoir reçu » pas coché après 1 h → rappel ; temps dépassé → alerte.
// - terminerBonPanne : la panne est fermée (déclencheur de la Maintenance).
// Collection mnt_bons lue par commande seulement : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  nouveauBon, appliquerAttribution, appliquerRecu, terminerBon, escaladeDue, appliquerEscalade, rappelRecuDu, depassementDu,
  peutRecevoir, controlerAttribution, resumeBon, trierBons, nettoyerMaintenanciers,
  messageACreer, messageEscalade, messageAttribution, messageRecu, messageRappelRecu, messageDepassement,
} from "./shared/maintenance/bons-intervention.js";
import { fusionnerConfigOps, HORS_SITE } from "./shared/operations/index.js";
import { fusionnerConfigPointage } from "./shared/pointage/index.js";
import { validateursDuSite } from "./shared/pointage/validateurs.js";
import { SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import { peutAffecterPanne } from "./shared/maintenance/reparation.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { siteActuel } from "./shared/sites.js";

const db = () => getFirestore();
/** « à moi » : Mme SOULAMA (nom du compte, côté serveur seulement) */
const NOMS_VALIDATION_DIRECTION = ["SOULAMA LEONIE"];
const OUVERTS = ["a_attribuer", "attribue", "en_cours"];

class ErreurBon extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurBon(code, m); };
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const prevenir = async (...a) => (await import("./maintenance-parc.js")).prevenir(...a);
const memeSite = (a, b) => (siteActuel(a) || a) === (siteActuel(b) || b);

// ---------------------------------------------------------------- Destinataires
async function contexte() {
  const [utilisateurs, cfgOps, cfgPointage] = await Promise.all([
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => u.actif !== false)),
    db().doc("ops_config/config").get().then((s) => fusionnerConfigOps(s.data())),
    db().doc("pointage_config/config").get().then((s) => fusionnerConfigPointage(s.data())).catch(() => ({})),
  ]);
  return { utilisateurs, cfgOps, cfgPointage };
}
const parNoms = (utilisateurs, noms) => {
  const cles = new Set(noms.map(cleSansOrdre).filter(Boolean));
  return utilisateurs.filter((u) => cles.has(cleSansOrdre(u.nom))).map((u) => u.uid);
};
const loic = (ctx) => parNoms(ctx.utilisateurs, SUPPLEANTS_VALIDATION);
const direction = (ctx) => parNoms(ctx.utilisateurs, NOMS_VALIDATION_DIRECTION);
/** Responsables de site : superviseurs du site (Opérations) et valideurs du pointage du site */
function responsablesSite(ctx, site) {
  const s = site || HORS_SITE;
  return [...(ctx.cfgOps.superviseurs || []).filter((x) => (s === HORS_SITE ? x.horsSite : (x.sites || []).some((y) => memeSite(y, s)))).map((x) => x.uid),
    ...validateursDuSite(ctx.cfgPointage, s).map((x) => x.uid)];
}
/** Maintenance du site (comptes Maintenance affectés au site, sinon entrée sur site du planning) */
async function maintenanceDuSite(site) {
  const { destinatairesImmobilisation } = await import("./immobilisations.js");
  const d = await destinatairesImmobilisation().catch(() => null);
  if (!d) return [];
  for (const [s, uids] of d.parSite) if (memeSite(s, site)) return [...uids];
  return [];
}
/** Superviseurs de maintenance : responsables Maintenance du site (sinon tous), responsables Maintenance des Opérations, M. Boris (TECH) */
async function superviseursMaintenance(ctx, site) {
  const responsables = ctx.utilisateurs.filter((u) => u.roleMaintenance === "responsable");
  const duSite = new Set(await maintenanceDuSite(site));
  const ici = responsables.filter((u) => duSite.has(u.uid));
  return [...(ici.length ? ici : responsables).map((u) => u.uid), ...(ctx.cfgOps.maintenance || []).map((x) => x.uid),
    ...ctx.utilisateurs.filter((u) => u.roleCaisse === "TECH").map((u) => u.uid)];
}
const maintenanciers = (ctx, b) => parNoms(ctx.utilisateurs, b.attribution?.maintenanciers || []);
const lienBon = (b) => `/?module=maintenance&vue=bons_intervention&bon=${encodeURIComponent(b.entreeId)}`;
const lienMaintenancier = (b) => `/?espace=intervention&id=${encodeURIComponent(b.entreeId)}`;

// ---------------------------------------------------------------- Création, attribution, fin
const refBon = (id) => db().doc(`mnt_bons/${id}`);
async function ecrireBon(b) {
  await refBon(b.entreeId).set(b);
  await db().doc(`entries/${b.entreeId}`).update({ bon_intervention: resumeBon(b) }).catch(() => {});
}

/** Nouvelle panne (pas un doublon) : bon « à attribuer », superviseurs de maintenance prévenus */
export async function creerBonPanne(id, e) {
  const ref = refBon(id);
  if ((await ref.get()).exists) return null;
  const b = nouveauBon(id, e);
  await ecrireBon(b);
  const ctx = await contexte();
  await prevenir(await superviseursMaintenance(ctx, b.site), messageACreer(b), lienBon(b), { urgent: false }).catch(() => {});
  return b;
}

/**
 * Attribution par le superviseur (commande affecterPanne) : maintenanciers + temps prévu. Bon créé s'il manque (panne
 * d'avant les bons). Maintenanciers prévenus en URGENCE ; la notification « panne attribuée » du déclencheur ne repart pas.
 */
export async function attribuerBon(id, e, { par, parUid, maintenanciers: noms, dureeMin }) {
  const err = controlerAttribution({ maintenanciers: noms, dureeMin });
  if (err) refus(err);
  const s = await refBon(id).get();
  const base = s.exists ? s.data() : nouveauBon(id, { ...e, id });
  if (["termine", "annule"].includes(base.statut)) refus("Le bon de cette panne est déjà terminé.");
  const b = appliquerAttribution(base, { par, parUid, maintenanciers: nettoyerMaintenanciers(noms), dureeMin });
  await ecrireBon(b);
  const ctx = await contexte();
  if (b.statut === "attribue") await prevenir(maintenanciers(ctx, b).filter((x) => x !== parUid), messageAttribution(b), lienMaintenancier(b), { urgent: true }).catch(() => {});
  return b;
}

/** Panne fermée : bon terminé (temps réel, dépassement) */
export async function terminerBonPanne(id, e) {
  const s = await refBon(id).get();
  if (!s.exists) return null;
  const avant = s.data();
  const at = Date.parse(e?.closed_at || "") || Date.now();
  const b = terminerBon(avant, { at, par: e?.closed_by || "" });
  if (b !== avant) await ecrireBon(b);
  return b;
}

// ---------------------------------------------------------------- Commandes
async function recevoirBonIntervention(request) {
  const u = utilisateur(request);
  const id = String(request.data?.entreeId || "").slice(0, 80);
  const ref = refBon(id);
  const b = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Bon d'intervention introuvable.", "not-found");
    const avant = s.data();
    if (avant.statut === "en_cours") refus("« Avoir reçu » est déjà coché pour ce bon.");
    if (!peutRecevoir(avant, u)) refus(avant.statut === "a_attribuer" ? "Ce bon n'est pas encore attribué." : "Seul le maintenancier à qui le bon est attribué peut cocher « Avoir reçu ».", "permission-denied");
    const apres = appliquerRecu(avant, { par: u.nom, uid: u.uid });
    tx.set(ref, apres);
    tx.update(db().doc(`entries/${id}`), { bon_intervention: resumeBon(apres) });
    return apres;
  });
  // Validation : maintenancier(s), Loïc, Mme SOULAMA, responsables du site
  const ctx = await contexte();
  await prevenir([...maintenanciers(ctx, b), ...loic(ctx), ...direction(ctx), ...responsablesSite(ctx, b.site)], messageRecu(b), lienBon(b)).catch(() => {});
  return { ok: true, finPrevue: b.finPrevue, dureeMin: b.attribution.dureeMin };
}

/** Bons ouverts + terminés depuis 7 jours ; droits de la personne */
async function listerBonsIntervention(request) {
  const u = utilisateur(request);
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const depuis = Date.now() - 7 * 86400000;
  const [ouverts, finis] = await Promise.all([
    db().collection("mnt_bons").where("statut", "in", OUVERTS).get(),
    db().collection("mnt_bons").where("fin.at", ">=", depuis).get().catch(() => ({ docs: [] })),
  ]);
  const vus = new Set();
  const bons = [...ouverts.docs, ...finis.docs].map((d) => d.data()).filter((b) => !vus.has(b.entreeId) && vus.add(b.entreeId));
  return { bons: trierBons(bons).slice(0, 300), droits: { attribuer: peutAffecterPanne(u, cfgOps) } };
}

export const COMMANDES_BONS_INTERVENTION = { recevoirBonIntervention, listerBonsIntervention };

// ---------------------------------------------------------------- Suivi (escalade, rappels, dépassement)
export async function tournerBonsIntervention(now = Date.now()) {
  const s = await db().collection("mnt_bons").where("statut", "in", OUVERTS).get();
  if (s.empty) return { traites: 0 };
  const ctx = await contexte();
  let traites = 0;
  for (const d of s.docs) {
    let b = d.data();
    // Panne fermée sans que le bon ait suivi (sécurité)
    const e = (await db().doc(`entries/${b.entreeId}`).get()).data();
    if (!e || e.statut === "termine" || e._supprime) { await ecrireBon(e ? terminerBon(b, { at: Date.parse(e.closed_at || "") || now, par: e.closed_by || "" }) : { ...b, statut: "annule" }); continue; }
    const niveau = escaladeDue(b, now);
    if (niveau) {
      b = appliquerEscalade(b, niveau, now);
      await ecrireBon(b);
      const uids = niveau === 1 ? loic(ctx) : [...await maintenanceDuSite(b.site), ...responsablesSite(ctx, b.site), ...loic(ctx)];
      await prevenir(uids, messageEscalade(b, niveau), lienBon(b), { urgent: niveau === 2 }).catch(() => {});
      traites++;
    }
    if (rappelRecuDu(b, now)) {
      b = { ...b, rappels: { ...b.rappels, nonRecu: now }, histo: [...(b.histo || []), { at: now, texte: "1 heure sans « Avoir reçu » : rappel au maintenancier" }] };
      await ecrireBon(b);
      await prevenir([...maintenanciers(ctx, b), b.attribution?.parUid], messageRappelRecu(b), lienMaintenancier(b), { urgent: true }).catch(() => {});
      traites++;
    }
    if (depassementDu(b, now)) {
      b = { ...b, rappels: { ...b.rappels, depasse: now }, histo: [...(b.histo || []), { at: now, texte: "Temps prévu dépassé : alerte" }] };
      await ecrireBon(b);
      await prevenir([...maintenanciers(ctx, b), b.attribution?.parUid, ...loic(ctx), ...direction(ctx)], messageDepassement(b), lienBon(b)).catch(() => {});
      traites++;
    }
  }
  return { traites };
}
export const bonsInterventionSuivi = onSchedule({ schedule: "every 15 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerBonsIntervention());
