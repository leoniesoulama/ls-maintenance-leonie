// =============================================================
// Camions du jour et « Réparé » (Mme SOULAMA, 16/12/2026).
// - vehiculesSurSites : les camions et engins présents sur chaque site ce jour-là, avec la même règle que l'accueil des
//   Opérations (preuve du jour : pointage d'un chauffeur, convoi, annonce ou clôture du superviseur, immobilisation ;
//   une affectation seule ne compte pas). Utilisé par le module Flotte et le tableau de bord de la Maintenance.
// - declarerRepare : un maintenancier déclare le camion réparé (ce qui a été fait) ; la panne est close, le camion
//   redevient opérationnel, les Opérations du site et la Direction sont prévenues, et le chauffeur aussi : il peut
//   reprendre le travail. Logique : shared/maintenance/reparation.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { indicateursAccueilOps } from "./shared/operations/indicateurs-accueil.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { cleMateriel, jourDe } from "./shared/maintenance/etats.js";
import { etapeCycle } from "./shared/maintenance/cycle.js";
import { peutDeclarerRepare, MESSAGE_REPARE_RESERVE, controlerRepare, chauffeursDeLaPanne, estOuverte, messageRepare } from "./shared/maintenance/reparation.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { horloge } from "./shared/pointage/index.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { lireCamionsJour } from "./clotures.js";
import { lireImmobilisations } from "./immobilisations.js";
import { changerEtat } from "./maintenance-parc.js";
import { envoyer } from "./pointage.js";

const db = () => getFirestore();
class ErreurRep extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurRep(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}

/** Camions et engins sur les sites un jour donné (tous sites), une ligne par véhicule */
export async function lireVehiculesSurSites(date) {
  await lireSitesConfig().catch(() => {});
  const aujourdhui = horloge().date;
  const [jours, convois, actives, parc, camionsJour, immobilisations] = await Promise.all([
    db().collection("pointage_jours").where("date", "==", date).get().then((s) => s.docs.map((d) => d.data())),
    db().collection("ops_convois").where("date", "==", date).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    db().collection("ops_affectations").where("type", "==", "vehicule").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))),
    lireCamionsJour(date).catch(() => null),
    lireImmobilisations(aujourdhui).catch(() => null),
  ]);
  const r = indicateursAccueilOps({ site: "", date, aujourdhui, actives, personnes: [], jours, parc, convois, alertes: [], immobilisations, camionsJour });
  return r.vehicules.lignes.map((v) => ({ cle: v.cle, nom: v.nom, site: v.site, etat: v.etat, type: v.type, sousTraitant: v.sousTraitant || "", preuves: v.preuves || [],
    affecteAilleurs: v.affecteAilleurs || "", etatMaintenance: v.etatMaintenance || "", cause: v.cause || "", jours: v.jours ?? null, ecartMaintenance: !!v.ecartMaintenance }));
}

async function vehiculesSurSites(request) {
  utilisateur(request);
  const aujourdhui = horloge().date;
  const d = String(request.data?.date || "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= aujourdhui ? d : aujourdhui;
  return { date, aujourdhui, vehicules: await lireVehiculesSurSites(date) };
}

/** Comptes actifs qui portent l'un de ces noms (mots dans n'importe quel ordre) */
async function uidsDesNoms(noms) {
  const cles = new Set(noms.map(cleSansOrdre).filter(Boolean));
  if (!cles.size) return [];
  const s = await db().collection("utilisateurs").get();
  return s.docs.filter((x) => x.data().actif !== false && cles.has(cleSansOrdre(x.data().nom))).map((x) => x.id);
}

/**
 * « Réparé » : { entreeId } pour un ticket de panne, ou { immat, chauffeurs } pour un camion immobilisé vu seulement au
 * pointage ; `note` = ce qui a été fait (obligatoire).
 */
async function declarerRepare(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutDeclarerRepare(u, cfg)) refus(MESSAGE_REPARE_RESERVE, "permission-denied");
  const v = request.data || {};
  const note = texte(v.note, 250);
  const erreur = controlerRepare({ note });
  if (erreur) refus(erreur);
  const at = Date.now();
  const par = { uid: u.uid, nom: u.nom };
  let immat = texte(v.immat, 30).toUpperCase();
  let chauffeurs = { noms: (Array.isArray(v.chauffeurs) ? v.chauffeurs : []).slice(0, 5).map((n) => texte(n, 80)).filter(Boolean), uids: [] };
  let entree = null;
  if (v.entreeId) {
    const ref = db().doc(`entries/${texte(v.entreeId, 80)}`);
    const s = await ref.get();
    if (!s.exists) refus("Panne introuvable.", "not-found");
    entree = { id: s.id, ...s.data() };
    if (!estOuverte(entree)) refus("Cette panne est déjà fermée.");
    immat = String(entree.camion || "").toUpperCase();
    chauffeurs = chauffeursDeLaPanne(entree);
  }
  if (!cleMateriel(immat)) refus("Camion manquant.");
  // Le camion : remis en service, sauf si une autre panne est encore ouverte sur lui
  const m = (await db().doc(`mnt_parc/${cleMateriel(immat)}`).get()).data();
  const autrePanne = m?.panneActive && (!entree || m.panneActive !== entree.id);
  let etat = m?.etat || null;
  if (!autrePanne) {
    const r = await changerEtat(immat, { repare: { par, at, note }, site: m?.site || entree?.site || null, panneActive: null });
    etat = r.apres.etat;
  }
  if (entree) {
    const t = entree.ts;
    const debut = (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || at;
    await db().doc(`entries/${entree.id}`).update({
      statut: "termine", closed_at: new Date(at).toISOString(), closed_by: u.nom, resolution_note: note, duration_ms: Math.max(0, at - debut),
      repare: { par, at, note },
      cycle: FieldValue.arrayUnion(etapeCycle("reparation", { at, par, note }), ...(autrePanne ? [] : [etapeCycle("cloture", { at: at + 1000, par, note: "Remis en service : déclaré réparé" })])),
    });
  }
  await db().collection("mnt_activite").doc(`repare_${cleMateriel(immat)}_${at}`).set({ site: m?.site || entree?.site || "Non affecté", nature: "mise_a_jour", materiel: cleMateriel(immat), at, cle: `repare_${cleMateriel(immat)}_${at}`, par });
  // Le chauffeur peut reprendre le travail
  const uids = [...new Set([...chauffeurs.uids, ...(await uidsDesNoms(chauffeurs.noms))])].filter((x) => x !== u.uid);
  const msg = messageRepare(immat, u.nom, note);
  const prevenus = autrePanne ? 0 : await envoyer(uids, { titre: msg.titre, corps: couperAuMot(msg.corps, 300), tag: `repare-${cleMateriel(immat)}-${jourDe(at)}` }).catch(() => 0);
  return { ok: true, immat, etat, autrePanne: !!autrePanne, chauffeurs: chauffeurs.noms, prevenus: autrePanne ? 0 : uids.length, envoyes: prevenus };
}

export const COMMANDES_REPARATIONS = { vehiculesSurSites, declarerRepare };
