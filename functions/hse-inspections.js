// =============================================================
// Module HSE — inspection quotidienne des véhicules (Mme SOULAMA, 13/12/2026). Logique pure : shared/hse/inspections.js.
//   listerInspectionsHse   véhicules à inspecter du jour (Opérations + pointage), fiches du jour, refus à trancher, blocages
//   enregistrerInspectionHse  fiche remplie par un HSE ; « Non » → en attente de la Direction (pas encore bloquant)
//   deciderInspectionHse   Direction : confirmer le refus (véhicule bloqué) ou laisser travailler (motif)
//   leverBlocageHse        Direction : débloquer un véhicule (motif) ; une inspection acceptée le débloque aussi
//   rappelInspectionsHse   planificateur (9 h et 14 h) : véhicules encore sans fiche, à tous les comptes HSE
// Bloquant : convois, camion journalier et pointage sur un véhicule bloqué (bloquerSiVehiculeHse). Tout passe par les
// fonctions : aucune règle Firestore à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  nettoyerInspection, controlerInspection, scoreInspection, statutInitialInspection, deciderInspection, vehiculesAInspecter,
  resteAInspecter, vehiculesBloques, texteBlocageHse, peutInspecter, peutDeciderInspection, cleVehiculeHse, RESULTATS_INSPECTION,
} from "./shared/hse/inspections.js";
import { VALIDEUR_HSE } from "./shared/caisse/circuit.js";
import { fusionnerConfigOps, HORS_SITE } from "./shared/operations/index.js";
import { tousLesSites, siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { journaliser } from "./journal-notifications.js";
import { alerteHse } from "./alertes-hse.js";
import { messageBlocageTente } from "./shared/hse/alertes.js";

const db = () => getFirestore();
class ErreurInspection extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurInspection(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC
const jourLisible = (d) => String(d || "").split("-").reverse().join("/");
const lireConfigOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}

// ---------------------------------------------------------------- Destinataires et notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { ...message, corps: couperAuMot(message.corps, 300), url: "/?module=hse" };
  await journaliser(liste, msg, "hse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url: msg.url, tag: msg.tag || "inspection-hse" },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
const cleNom = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
/** Tous les comptes HSE (réponse du 13/12/2026) : profil HSE, responsables HSE des Opérations, M. ANKRA */
async function uidsHse(cfgOps) {
  const s = await db().collection("utilisateurs").get();
  const actifs = s.docs.filter((d) => d.data().actif !== false);
  return [...new Set([
    ...actifs.filter((d) => d.data().roleCaisse === "HSE" || cleNom(d.data().nom) === cleNom(VALIDEUR_HSE)).map((d) => d.id),
    ...(cfgOps.hse || []).map((x) => x.uid),
  ])];
}
async function uidsDirection() {
  const s = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get();
  return s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}
/** Superviseurs, responsables et coordinateurs du site, responsables Maintenance */
const uidsTerrain = (cfg, site) => [
  ...(cfg.superviseurs || []).filter((x) => !site || (x.sites || []).includes(site)).map((x) => x.uid),
  ...(cfg.responsables || []).map((x) => x.uid), ...(cfg.coordinateurs || []).map((x) => x.uid), ...(cfg.maintenance || []).map((x) => x.uid),
];

// ---------------------------------------------------------------- Lecture
const lireBlocages = async () => (await db().collection("hse_blocages").where("actif", "==", true).get()).docs.map((d) => ({ cle: d.id, ...d.data() }));

/** Refuse l'opération si un des véhicules est bloqué par un refus du HSE validé par la Direction */
export async function bloquerSiVehiculeHse(immats) {
  const l = (immats || []).filter(Boolean);
  if (!l.length) return;
  const b = vehiculesBloques(await lireBlocages(), l);
  if (b.length) {
    // Le HSE est prévenu une fois par jour et par camion (21/12/2026)
    const immats = b.map((x) => x.immat || x.vehicule || x.id || x).map(String);
    await alerteHse({ ...messageBlocageTente({ immats }), url: "/?module=hse&vue=inspections" },
      { cle: `blocage_${new Date().toISOString().slice(0, 10)}_${immats.join("-")}` }).catch(() => {});
    throw Object.assign(new Error(texteBlocageHse(b)), { code: "failed-precondition" });
  }
}

export async function etatDuJour(date) {
  await lireSitesConfig(); // anciens noms de sites ramenés au nom actuel
  const [affectations, pointages, inspections, enAttente, blocages] = await Promise.all([
    db().collection("ops_affectations").where("type", "==", "vehicule").get(),
    db().collection("pointage_jours").where("date", "==", date).get(),
    db().collection("hse_inspections").where("date", "==", date).get(),
    db().collection("hse_inspections").where("statut", "==", "refus_attente").get(),
    lireBlocages(),
  ]);
  const fiches = inspections.docs.map((d) => ({ id: d.id, ...d.data() }));
  const vehicules = vehiculesAInspecter({
    date, horsSite: HORS_SITE,
    affectations: affectations.docs.map((d) => ({ ...d.data(), contexte: siteActuel(d.data().contexte) })),
    pointages: pointages.docs.map((d) => ({ ...d.data(), site: siteActuel(d.data().site) })),
    inspections: fiches, blocages,
  });
  return { vehicules, fiches, attente: enAttente.docs.map((d) => ({ id: d.id, ...d.data() })), blocages };
}

async function listerInspectionsHse(request) {
  const u = await utilisateur(request);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) ? request.data.date : aujourdhui();
  const cfg = await lireConfigOps();
  const e = await etatDuJour(date);
  return {
    date, ...e, reste: resteAInspecter(e.vehicules),
    droits: { inspecter: peutInspecter(u, cfg), decider: peutDeciderInspection(u) },
  };
}

/** Fiches d'un véhicule (dossier de l'engin, module Flotte) */
export async function inspectionsDuVehicule(immat, max = 60) {
  const cle = cleVehiculeHse(immat);
  if (!cle) return { inspections: [], blocage: null };
  const [s, b] = await Promise.all([db().collection("hse_inspections").where("cle", "==", cle).get(), db().doc(`hse_blocages/${cle}`).get()]);
  return {
    inspections: s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, c) => (c.at || 0) - (a.at || 0)).slice(0, max),
    blocage: b.exists && b.data().actif ? b.data() : null,
  };
}

// ---------------------------------------------------------------- Écriture
async function enregistrerInspectionHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!peutInspecter(u, cfg)) refus("Réservé au service HSE.", "permission-denied");
  const i = nettoyerInspection(request.data || {});
  const erreur = controlerInspection(i, { aujourdhui: aujourdhui(), sites: tousLesSites(await lireSitesConfig()) });
  if (erreur) refus(erreur, "invalid-argument");
  const cle = cleVehiculeHse(i.immat);
  const statut = statutInitialInspection(i);
  const score = scoreInspection(i.notes);
  const now = Date.now();
  const ref = db().collection("hse_inspections").doc();
  const refBlocage = db().doc(`hse_blocages/${cle}`);
  let debloque = null;
  await db().runTransaction(async (tx) => {
    const b = await tx.get(refBlocage);
    tx.set(ref, {
      ...i, cle, score, statut, par: signature(u), at: now, decision: null,
      histo: [{ at: now, par: signature(u), action: i.travail ? "Inspection : véhicule accepté au travail" : "Inspection : véhicule refusé, en attente de la Direction", note: RESULTATS_INSPECTION[i.resultat] }],
    });
    // Une inspection acceptée remet au travail un véhicule bloqué (après réparation)
    if (i.travail && b.exists && b.data().actif) {
      debloque = b.data();
      tx.update(refBlocage, { actif: false, leve: { at: now, par: signature(u), motif: "Nouvelle inspection acceptée par le HSE", inspection: ref.id } });
    }
  });
  const quoi = `${i.immat} (${i.site}, ${jourLisible(i.date)})`;
  if (!i.travail) {
    await prevenir(await uidsDirection(), { titre: "Refus du HSE à valider", corps: `${u.nom} refuse que ${quoi} travaille : ${i.observations}. Votre validation bloquera le véhicule.`, tag: `insp-${ref.id}` });
    await prevenir(uidsTerrain(cfg, i.site), { titre: "Véhicule refusé par le HSE", corps: `${quoi} : ${i.observations}. En attente de la décision de la Direction.`, tag: `insp-${ref.id}` });
  } else if (score.nc > 0) {
    await prevenir((cfg.maintenance || []).map((x) => x.uid), { titre: "Inspection HSE : points à réparer", corps: `${quoi} : ${score.nc} point(s) en mauvais état. ${i.observations}`, tag: `insp-${ref.id}` });
  }
  if (debloque) {
    await prevenir([...(await uidsDirection()), ...uidsTerrain(cfg, i.site)], { titre: "Véhicule remis au travail", corps: `${quoi} : nouvelle inspection acceptée par ${u.nom}. Le blocage est levé.`, tag: `insp-${ref.id}` });
  }
  return { ok: true, id: ref.id, statut, debloque: !!debloque };
}

async function deciderInspectionHse(request) {
  const u = await utilisateur(request);
  if (!peutDeciderInspection(u)) refus("Réservé à la Direction.", "permission-denied");
  const id = texte(request.data?.id, 60);
  const decision = request.data?.decision;
  const motif = texte(request.data?.motif, 300);
  const ref = db().doc(`hse_inspections/${id}`);
  const now = Date.now();
  let insp = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Inspection introuvable.", "not-found");
    insp = s.data();
    const r = deciderInspection(insp, decision, motif);
    if (r.erreur) refus(r.erreur);
    tx.update(ref, {
      statut: r.statut, decision: { at: now, par: signature(u), decision, motif },
      histo: [...(insp.histo || []), { at: now, par: signature(u), action: decision === "confirmer" ? "Refus validé par la Direction : véhicule bloqué" : "Refus non retenu : le véhicule peut travailler", note: motif }],
    });
    if (decision === "confirmer") {
      tx.set(db().doc(`hse_blocages/${insp.cle}`), {
        cle: insp.cle, immat: insp.immat, site: insp.site, actif: true, inspection: id, depuis: now, par: signature(u), motif: motif || insp.observations, leve: null,
      });
    }
  });
  const cfg = await lireConfigOps();
  const quoi = `${insp.immat} (${insp.site})`;
  const message = decision === "confirmer"
    ? { titre: "Véhicule bloqué", corps: `${quoi} : refus du HSE validé par ${u.nom}. Plus de convoi ni de pointage sur ce véhicule jusqu'à une nouvelle inspection acceptée.` }
    : { titre: "Véhicule autorisé à travailler", corps: `${quoi} : la Direction (${u.nom}) n'a pas retenu le refus du HSE. ${motif}` };
  await prevenir([insp.par?.uid, ...(await uidsHse(cfg)), ...uidsTerrain(cfg, insp.site)], { ...message, tag: `insp-${id}` });
  return { ok: true };
}

async function leverBlocageHse(request) {
  const u = await utilisateur(request);
  if (!peutDeciderInspection(u)) refus("Réservé à la Direction.", "permission-denied");
  const cle = cleVehiculeHse(request.data?.cle);
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquer le motif du déblocage.", "invalid-argument");
  const ref = db().doc(`hse_blocages/${cle}`);
  const s = await ref.get();
  if (!s.exists || !s.data().actif) refus("Ce véhicule n'est pas bloqué.");
  await ref.update({ actif: false, leve: { at: Date.now(), par: signature(u), motif, inspection: null } });
  const cfg = await lireConfigOps();
  await prevenir([...(await uidsHse(cfg)), ...uidsTerrain(cfg, s.data().site)], { titre: "Véhicule débloqué", corps: `${s.data().immat} : débloqué par ${u.nom}. ${motif}`, tag: `insp-blocage-${cle}` });
  return { ok: true };
}

export const COMMANDES_HSE_INSPECTIONS = { listerInspectionsHse, enregistrerInspectionHse, deciderInspectionHse, leverBlocageHse };

// ---------------------------------------------------------------- Rappel aux HSE
export async function tournerRappelInspections(date = aujourdhui()) {
  const e = await etatDuJour(date);
  const r = resteAInspecter(e.vehicules);
  if (!r.total) return { total: 0, envoyes: 0 };
  const cfg = await lireConfigOps();
  const detail = r.parSite.map((x) => `${x.site} (${x.n})`).join(", ");
  const envoyes = await prevenir(await uidsHse(cfg), {
    titre: "Inspections HSE à faire", corps: `${r.total} véhicule(s) enregistré(s) ou pointé(s) aujourd'hui sans fiche d'inspection : ${detail}.`, tag: `insp-rappel-${date}`,
  });
  return { total: r.total, envoyes };
}
export const rappelInspectionsHse = onSchedule({ schedule: "0 9,14 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerRappelInspections());
