// =============================================================
// Comptes « terrain » et espace chauffeur (v400, demande de Mme SOULAMA du 12/12/2026) — logique : shared/terrain.js.
//  - Comptes : chauffeurs, opérateurs d'engins, manutention de la liste du personnel sans compte → compte créé d'office
//    (connexion en touchant son nom, comme les maintenanciers ; jeton { tr: true, actif: true }, aucun rôle Maintenance
//    ni Caisse). À chaque changement de la liste du personnel, toutes les heures, et à la demande de la Direction.
//  - Espace chauffeur : transport, prêt / avance (demandes de la Caisse à son nom), ÉPI manquant (HSE prévenu),
//    mes jours et rations (lecture de ses pointages et des sommes reçues).
// =============================================================
import { getAuth } from "firebase-admin/auth";
import { estBenneur } from "./shared/bennages/index.js";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { randomInt } from "node:crypto";
import { motDePasseAleatoire } from "./mot-de-passe.js";
import {
  terrainsACreer, demandeTransport, demandeAvance, executantParDefaut, signalementEpi, resumeMois,
} from "./shared/terrain.js";
import { creerDemandeAvec } from "./caisse.js";
import { prevenir, destinataires } from "./arrivees.js";
import { historiqueSalarie } from "./shared/rh/historique.js";
import { libelleEtat, etatDe } from "./shared/caisse/etat.js";
import { gereStocksHse } from "./shared/hse/stocks.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { horloge } from "./shared/pointage/index.js";

const db = () => getFirestore();
const DOMAINE = "comptes.lslogistic-transport.com";
const MAX_PAR_PASSAGE = 80;

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };

const slug = (nom) => String(nom).normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "compte";

// ---------------------------------------------------------------- Comptes terrain
async function creerCompteTerrain(p) {
  const email = `${slug(p.nom)}-${randomInt(1000, 9999)}@${DOMAINE}`;
  const mdp = motDePasseAleatoire();
  const user = await getAuth().createUser({ email, password: mdp, displayName: p.nom });
  await getAuth().setCustomUserClaims(user.uid, { tr: true, actif: true });
  const batch = db().batch();
  batch.set(db().doc(`comptes_prives/${user.uid}`), { mdp });
  batch.set(db().doc(`annuaire/${user.uid}`), { nom: p.nom, categorie: p.categorie, email, actif: true, motDePasse: null, terrain: true, ...(estBenneur(p.poste) ? { benneur: true } : {}) });
  batch.set(db().doc(`utilisateurs/${user.uid}`), {
    nom: p.nom, poste: p.poste, categorie: p.categorie, site: p.site, roleMaintenance: null, roleCaisse: null, terrain: true, actif: true,
    email, creeLe: FieldValue.serverTimestamp(), creePar: null, origine: "liste du personnel (compte terrain)",
  });
  await batch.commit();
  return user.uid;
}

/** Crée les comptes manquants ; un verrou de 5 minutes évite deux passages en même temps (déclencheur + planificateur) */
export async function synchroniserComptesTerrain({ maintenant = Date.now() } = {}) {
  const verrou = db().doc("config/comptesTerrain");
  const libre = await db().runTransaction(async (tx) => {
    const s = await tx.get(verrou);
    if (s.exists && s.data().enCours && maintenant - s.data().enCours < 5 * 60000) return false;
    tx.set(verrou, { enCours: maintenant }, { merge: true });
    return true;
  });
  if (!libre) return { crees: [], occupe: true };
  const crees = [];
  try {
    const personnel = (await db().doc("caisse_config/personnel").get()).data()?.personnel || [];
    const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => d.data());
    for (const p of terrainsACreer(personnel, comptes).slice(0, MAX_PAR_PASSAGE)) {
      try { await creerCompteTerrain(p); crees.push(p.nom); } catch (e) { console.error("Compte terrain", p.nom, e?.message); }
    }
  } finally {
    await verrou.set({ enCours: null, dernierPassage: Date.now(), ...(crees.length ? { derniersCrees: crees } : {}) }, { merge: true });
  }
  return { crees };
}

export const onPersonnelComptesTerrain = onDocumentWritten({ document: "caisse_config/personnel", region: "europe-west1", timeoutSeconds: 300 }, async () => {
  const r = await synchroniserComptesTerrain();
  if (r.crees.length) console.log("Comptes terrain créés :", r.crees.join(", "));
});

export const comptesTerrainHoraire = onSchedule({ schedule: "every 60 minutes", region: "europe-west1", timeZone: "Africa/Abidjan", timeoutSeconds: 300 }, async () => {
  const r = await synchroniserComptesTerrain();
  if (r.crees.length) console.log("Comptes terrain créés :", r.crees.join(", "));
});

// ---------------------------------------------------------------- Commandes
function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte désactivé.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}

async function creerComptesTerrainMaintenant(request) {
  const u = connecte(request);
  if (u.roleCaisse !== "DG" && !u.support) refus("Réservé à la Direction.", "permission-denied");
  return synchroniserComptesTerrain();
}

async function utilisateursActifs() {
  return (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
}

/** Le demandeur : la personne connectée elle-même, comme un demandeur (SUP) de la Caisse */
async function demandeur(request) {
  const u = connecte(request);
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data() || {};
  return { u, profil, caisse: { uid: u.uid, nom: profil.nom || u.nom, roles: ["SUP"], support: false } };
}

async function demanderTransportTerrain(request) {
  const { caisse } = await demandeur(request);
  const executant = executantParDefaut(await utilisateursActifs());
  if (!executant) refus("Aucune personne de la caisse n'est habilitée à payer pour l'instant. Prévenez votre superviseur.");
  const r = demandeTransport(request.data || {}, { nom: caisse.nom, date: horloge().date, executant });
  if (r.erreur) refus(r.erreur, "invalid-argument");
  return creerDemandeAvec(caisse, { v: r.v, photos: [] });
}

async function demanderAvanceTerrain(request) {
  const { caisse, profil } = await demandeur(request);
  const executant = executantParDefaut(await utilisateursActifs());
  if (!executant) refus("Aucune personne de la caisse n'est habilitée à payer pour l'instant. Prévenez votre superviseur.");
  const r = demandeAvance(request.data || {}, { nom: caisse.nom, date: horloge().date, site: request.data?.site || profil.site, executant });
  if (r.erreur) refus(r.erreur, "invalid-argument");
  return creerDemandeAvec(caisse, { v: r.v, photos: [] });
}

async function signalerEpiManquant(request) {
  const { u, profil } = await demandeur(request);
  const r = signalementEpi(request.data || {});
  if (r.erreur) refus(r.erreur, "invalid-argument");
  const ref = db().collection("hse_signalements").doc();
  await ref.set({ ...r.s, type: "epi", statut: "ouvert", par: { uid: u.uid, nom: profil.nom || u.nom, poste: profil.poste || "" }, at: Date.now() });
  const d = await destinataires();
  await prevenir(d.hse, {
    titre: "ÉPI manquant signalé",
    corps: `${profil.nom || u.nom} (${r.s.site}) : ${r.s.articles.join(", ")}${r.s.taille ? ` — taille ${r.s.taille}` : ""}`.slice(0, 180),
    tag: `epi-${ref.id}`,
  }, "hse");
  return { ok: true, id: ref.id };
}

async function gestionnaireHse(request) {
  const u = connecte(request);
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data() || {};
  const configRH = (await db().doc("rh_config/config").get()).data() || {};
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const ok = u.roleCaisse === "DG" || gereStocksHse({ ...profil, uid: u.uid, roleCaisse: u.roleCaisse, support: u.support }, configRH)
    || cfgOps.hse.some((x) => x.uid === u.uid);
  if (!ok) refus("Réservé au service HSE.", "permission-denied");
  return { u, nom: profil.nom || u.nom };
}

async function listerSignalementsHse(request) {
  await gestionnaireHse(request);
  const s = await db().collection("hse_signalements").orderBy("at", "desc").limit(100).get();
  return { signalements: s.docs.map((d) => ({ id: d.id, ...d.data() })) };
}

async function traiterSignalementHse(request) {
  const { u, nom } = await gestionnaireHse(request);
  const id = String(request.data?.id || "");
  const ref = db().doc(`hse_signalements/${id}`);
  const s = await ref.get();
  if (!id || !s.exists) refus("Signalement introuvable.", "not-found");
  const note = String(request.data?.note || "").trim().slice(0, 300);
  await ref.set({ statut: "traite", traite: { uid: u.uid, nom, at: Date.now(), note } }, { merge: true });
  const par = s.data().par?.uid;
  if (par) await prevenir([par], { titre: "Votre demande d'ÉPI", corps: `Le service HSE a traité votre demande${note ? ` : ${note}` : "."}`.slice(0, 180), tag: `epi-${id}` }, "terrain");
  return { ok: true };
}

/** Mes jours et rations : mes pointages des deux derniers mois, les sommes reçues, mes demandes et leur état */
async function monEspaceTerrain(request) {
  const { u, profil } = await demandeur(request);
  const { date } = horloge();
  const depuis = new Date(Date.now() - 62 * 86400000).toISOString().slice(0, 10);
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [jours, demandes, miennes] = await Promise.all([
    lire(db().collection("pointage_jours").where("date", ">=", depuis)),
    lire(db().collection("demandes").where("date", ">=", depuis)),
    lire(db().collection("demandes").where("demandeur.uid", "==", u.uid)),
  ]);
  const h = historiqueSalarie({ nom: profil.nom || u.nom, uid: u.uid }, { jours, demandes });
  const mesDemandes = miennes.filter((d) => !d.entrainement)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 20)
    .map((d) => ({ id: d.id, num: d.num || "", type: d.type, typeNom: d.typeNom || d.type, objet: d.objet || "", total: d.total || 0, date: d.date || "", etat: etatDe(d), libelle: libelleEtat(d) }));
  return {
    ok: true, mois: date.slice(0, 7), resume: resumeMois(h.pointages, h.versements, date.slice(0, 7)),
    pointages: h.pointages.slice(0, 62), versements: h.versements.slice(0, 60), demandes: mesDemandes,
  };
}

export const COMMANDES_TERRAIN = {
  creerComptesTerrainMaintenant, demanderTransportTerrain, demanderAvanceTerrain, signalerEpiManquant,
  listerSignalementsHse, traiterSignalementHse, monEspaceTerrain,
};
