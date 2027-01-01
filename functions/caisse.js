// =============================================================
// Caisse — actions sur les demandes de dépenses, exécutées côté serveur.
//
// Appelées par traiterCommande (comptes.js) : l'application ne peut jamais écrire
// une demande directement (règles Firestore). Chaque action relit la demande dans
// une transaction et applique la transition partagée (shared/caisse/transitions.js),
// qui vérifie les permissions avec les rôles du jeton de connexion.
//
// Collections :
//   demandes/{id}          une demande (montants en entiers FCFA, dates en millisecondes)
//   compteurs/LS-AAMM      { n } compteur du mois (numéros LS-AAMM-NNN)
//   caisse_config/config   paramètres (DG) ; à défaut, CONFIG_DEFAUT
// Photos : Storage photos/caisse/… (envoyées par l'application avant l'action).
// Rations : la liste `beneficiaires` est nettoyée par shared/caisse/transitions.js (v31).
// =============================================================
import { regleMaintenancePour } from "./rations-maintenance.js";
import { blocageReparationPour } from "./reparations-blocage.js";
import { texteBlocageReparation } from "./shared/maintenance/reparation.js";
import { blocageMaintenance } from "./shared/rations/maintenance.js";
import { lireConfirmes } from "./waves-caisse.js";
import { ecartsWavesConfirmes, texteEcartsWave, paiementDejaEnvoye } from "./shared/caisse/waves.js";
import { propagerNom, propagerTelephone, propagerPoste } from "./parametres.js";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import personnelInitial from "./shared/personnel-initial.json" with { type: "json" };
import { verifierCodePersonnel, definirCodePersonnel } from "./code-personnel.js";
import { verifierNouveauSite } from "./shared/sites.js";
import { estDemandeEntrainement, PREFIXE_ENTRAINEMENT } from "./shared/caisse/entrainement.js";
import { lireIndexRotations } from "./rotations.js";
import { auDelaDeLaRotation, clePersonne as clePersonneRotation } from "./shared/pointage/rotation.js";
import { fusionnerConfigPointage, horloge as horlogePointage } from "./shared/pointage/index.js";
import { toujoursAutorise } from "./noms-acces.js";
import { aPointeLe, exempteDePointage, MESSAGE_POINTAGE_DEMANDE } from "./shared/pointage/demande-pointage.js";
import { estChauffeur } from "./shared/rations/index.js";
import { plafondAvance, textePlafondAvance, ancienneteInsuffisante, texteAnciennete } from "./shared/caisse/avances.js";
import { MAX_BLOC, typePaiement, libelleType, refusDansBloc, sortieDemande, numeroBloc } from "./shared/caisse/bloc-paiement.js";
import { estCarburant, vehiculesCarburant, relevesConnus, cleVehicule, MESSAGE_COMPTEUR_HS_RESERVE } from "./shared/caisse/carburant.js";
import { cleMotsTries } from "./shared/caisse/personnel.js";
import {
  ROLES, fusionnerConfig, validerConfig, cleCompteur, formaterNumero, moisDe, ErreurMetier,
  creerDemande as transitionCreer, valider, refuser, refuserPaiement, payerAcompte, resteAPayer, acomptesDe, montantSaisi, demanderInfos, repondreInfos, deciderSansRecu, justificatifsEnRetard, texteRetardJustificatif, payer, joindreRecuPaiement, joindreJustificatif, modifier, annuler,
  validerPersonnel, ajouterPersonne, droitAjoutPersonne, modifierPersonneListe, avecEtat, etatDe, ajouterValidationFinale, ajusterCircuitN1Rh, decalerJours, JOURS_REPETITION,
  peutRecompterSolde, codeCaisseValide, montantMouvement, ROLES_PAYEURS, payeurDirection,
  COMPTES, compteDuMode, soldeWaveInsuffisant,
  normaliserSerie, cleSerie, controlerReception, pneusDeReception, transfererVersSite, retourAuDepot,
  ligneJournalCaisse, MAX_PNEUS_OPERATION, aujourdhui, MAX_PROFORMAS,
  achatMaintenanceHorsCouloir, MESSAGE_ACHAT_PAR_LA_MAINTENANCE, demandeHorsModuleHse, MESSAGE_HSE_PAR_LE_MODULE,
  sortieDuPaiement, ajusterFrais, peutAjusterFrais, validerDirection, sansJustificatif, dispenserJustificatif, motifDispenseDevine,
} from "./shared/caisse/index.js";
import { planningSiBlocage, casesDesMois } from "./planning.js";
import { bloquerSiSanction } from "./sanctions-blocage.js";
import { personnesSousSanction } from "./shared/rh/sanctions.js";
import { refusNourriture, moisDesNourritures, texteRefusNourriture } from "./shared/planning/grille.js";
import { datesAPointer, indexPresences, refusPresence, texteRefusPresence, clePresence } from "./shared/rations/presence.js";
import { nonChauffeursRoute, texteNonChauffeursRoute } from "./shared/caisse/lignes.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { texteDoublons } from "./shared/caisse/doublons.js";
import { MESSAGE_TRANSPORT_A_L_AVANCE, decaler } from "./shared/caisse/rotations-preparees.js";
import { doublonsDe } from "./doublons-demandes.js";

const db = () => getFirestore();

class ErreurCaisse extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Utilisateur Caisse à partir de l'appelant : { uid, nom, roles } */
function utilisateurCaisse(request) {
  if (!request.auth) throw new ErreurCaisse("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || !ROLES[t.c]) throw new ErreurCaisse("permission-denied", "Accès à la Caisse requis.");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roles: [t.c], support: t.t === true };
}

async function lireConfig() {
  const snap = await db().doc("caisse_config/config").get();
  return fusionnerConfig(snap.exists ? snap.data() : null);
}

/** Erreurs métier (règle non respectée) → message lisible pour l'application */
function metier(fn) {
  try { return fn(); } catch (e) {
    if (e instanceof ErreurMetier) throw new ErreurCaisse("failed-precondition", e.message);
    throw e;
  }
}

const PREFIXE_STOCKAGE = "photos/caisse/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";

/** Référence de photo envoyée par l'application (seuls les fichiers de la caisse sont acceptés) */
function photoPropre(p, now) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_STOCKAGE)) return null;
  const url = String(p.url || "");
  if (!url.startsWith(PREFIXE_URL)) return null;
  return {
    id: String(p.id || p.path.slice(PREFIXE_STOCKAGE.length)).slice(0, 80),
    label: String(p.label || "Photo").slice(0, 60),
    at: Number(p.at) || now, path: p.path, url,
    ...(p.pdf === true || /\.pdf$/i.test(p.path) ? { pdf: true } : {}), ...(p.nom ? { nom: String(p.nom).slice(0, 120) } : {}),
  };
}
const photosPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, 20).map((p) => photoPropre(p, now)).filter(Boolean);

/** Proformas envoyées : fichier de la caisse vérifié, puis champs saisis (nettoyés par shared/caisse/proformas.js) */
const proformasPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, MAX_PROFORMAS).map((p) => {
  const f = photoPropre(p, now);
  return f && { ...f, nom: p.nom, pdf: !!p.pdf, fournisseur: p.fournisseur, montant: p.montant, retenue: !!p.retenue };
}).filter(Boolean);
/** Relevés de compteur d'une demande de carburant : photo de la caisse vérifiée (15/12/2026) */
const relevesPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, 30).filter((r) => r && r.engin).map((r) => ({
  engin: String(r.engin).slice(0, 40), valeur: r.horsService === true ? null : r.valeur, unite: r.unite === "h" ? "h" : "km", enDirect: r.enDirect === true,
  ...(r.horsService === true ? { horsService: true } : {}),
  photo: photoPropre(r.photo, now),
}));
/** Valeurs du formulaire avec des proformas et des photos de compteur vérifiées */
const valeursPropres = (v, now) => ({ ...(v || {}), proformas: proformasPropres(v?.proformas, now), releves: relevesPropres(v?.releves, now) });

/**
 * Derniers relevés connus des véhicules d'une demande de carburant : pointage (pointage_compteurs) et demandes de
 * carburant récentes (`autres`, sinon lues ici : 120 derniers jours).
 */
async function relevesConnusServeur(v, autres = null, saufId = "") {
  if (!estCarburant(v)) return {};
  const vehicules = vehiculesCarburant(v);
  if (!vehicules.length) return {};
  const refs = vehicules.map((e) => db().doc(`pointage_compteurs/${cleVehicule(e)}`));
  const docs = await db().getAll(...refs);
  const compteurs = docs.map((x, i) => (x.exists ? { vehicule: vehicules[i], ...x.data() } : null)).filter(Boolean);
  const demandes = autres || (await db().collection("demandes").where("type", "==", "carburant")
    .where("createdAt", ">=", Date.now() - 120 * 86400000).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  return relevesConnus({ compteurs, demandes, saufId });
}

/**
 * « Le compteur ne fonctionne pas » (carburant) : jamais au choix des chauffeurs
 * (Mme SOULAMA, 16/12/2026 : « ne faire cette option que pour Namory, sinon les chauffeurs vont être malhonnêtes »).
 * Permis : pour tout véhicule, aux personnes nommées ici ; pour tous, sur les véhicules dont la Direction a signalé
 * le compteur hors service (16/12/2026 : motos G01AB202601131 et G01AB202601130). Gardé côté serveur seulement.
 */
const COMPTEUR_HS_PERMIS = ["TRAORE NAMORY"].map(cleMotsTries);
export const VEHICULES_COMPTEUR_HS = ["AB-402-AS-01", "G01AB202601131", "G01AB202601130"].map(cleVehicule);
const peutCompteurHs = (u) => !!u?.nom && COMPTEUR_HS_PERMIS.includes(cleMotsTries(u.nom));
export const compteurHsPermis = (u, engin) => peutCompteurHs(u) || VEHICULES_COMPTEUR_HS.includes(cleVehicule(engin));
function controlerCompteurHs(u, v) {
  if (estCarburant(v) && (v.releves || []).some((r) => r?.horsService && !compteurHsPermis(u, r.engin))) {
    throw new ErreurCaisse("failed-precondition", MESSAGE_COMPTEUR_HS_RESERVE);
  }
}

/** Derniers relevés connus pour le formulaire de carburant (tout membre de la Caisse) */
async function relevesCarburant(request) {
  const u = utilisateurCaisse(request);
  const camions = (Array.isArray(request.data?.camions) ? request.data.camions : []).map((c) => String(c || "").slice(0, 40)).slice(0, 30);
  return {
    connus: await relevesConnusServeur({ type: "carburant", camions }, null, String(request.data?.sauf || "")),
    horsServicePermis: peutCompteurHs(u),
    // Véhicules de la demande dont le compteur est signalé hors service (case cochée d'office)
    vehiculesHs: camions.filter((c) => VEHICULES_COMPTEUR_HS.includes(cleVehicule(c))).map(cleVehicule),
  };
}

/** Demandes datées des 90 jours qui précèdent `date` (contrôle des achats répétés) */
async function demandesRecentes(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return [];
  const snap = await db().collection("demandes").where("date", ">=", decalerJours(date, -JOURS_REPETITION)).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Pas de demande de paiement sans pointage du jour (Mme SOULAMA, 26/12/2026), sauf exceptions (exempteDePointage) */
export async function controlerPointageDemande(u, v, now = Date.now(), automatique = false) {
  if (exempteDePointage(u, v, { automatique })) return;
  if (toujoursAutorise(u.nom)) return; // Mme TANO : demandes possibles même sans pointage (31/12/2026)
  const cfg = fusionnerConfigPointage((await db().doc("pointage_config/config").get()).data() || null);
  if (!cfg.actif) return;
  const jour = horlogePointage(now).date;
  let q = db().collection("pointage_jours").where("date", "==", jour);
  if (typeof q.select === "function") q = q.select("uid", "cle", "nom", "situation", "etat");
  const journees = (await q.get()).docs.map((d) => d.data());
  if (!aPointeLe(journees, { uid: u.uid, nom: u.nom })) throw new ErreurCaisse("failed-precondition", MESSAGE_POINTAGE_DEMANDE);
}

/** Nouvelle demande : numéro LS-AAMM-NNN attribué dans la même transaction que l'écriture */
async function creerDemande(request) {
  // rotationId : seulement l'entrée automatique d'une rotation préparée (jamais envoyé par l'application)
  return creerDemandeAvec(utilisateurCaisse(request), { ...(request.data || {}), rotationId: "", urgence: false });
}

/**
 * Création d'une demande pour un utilisateur déjà identifié : la Caisse (rôle lu dans le jeton) ou l'espace chauffeur
 * (v400 : transport, prêt / avance demandés par le chauffeur lui-même, comme un demandeur SUP).
 */
export async function creerDemandeAvec(u, data) {
  const now = Date.now();
  const v = valeursPropres(data?.v, now);
  const config = await lireConfig();
  const photos = photosPropres(data?.photos, now);
  if (achatMaintenanceHorsCouloir(v)) throw new ErreurCaisse("failed-precondition", MESSAGE_ACHAT_PAR_LA_MAINTENANCE);
  controlerCompteurHs(u, v);
  // Retrait d'urgence d'un chauffeur (v613) : transmis d'office par le serveur, jamais par l'application
  await controlerPointageDemande(u, v, now, !!data?.rotationId || data?.urgence === true);
  // Module HSE (SAF, 04/11/2026) : le profil HSE ne crée que des demandes du service HSE
  if (demandeHorsModuleHse(u.roles, v)) throw new ErreurCaisse("failed-precondition", MESSAGE_HSE_PAR_LE_MODULE);
  await controlerPlanningNourriture(v);
  await controlerAvances(v, now);
  await controlerWavesConfirmes(v);
  await controlerDoublons(v, "", { now, depuisRotation: !!data?.rotationId, rotationId: String(data?.rotationId || "") });
  // Point 15 : justificatif en retard de plus de 48 h → nouvelles demandes bloquées
  if (u.uid) {
    const miennes = (await db().collection("demandes").where("demandeur.uid", "==", u.uid).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
    const retard = justificatifsEnRetard(miennes, u.uid, now);
    if (retard.length) throw new ErreurCaisse("failed-precondition", texteRetardJustificatif(retard));
  }
  const autres = await demandesRecentes(v.date);
  const relevesConnus = await relevesConnusServeur(v, estCarburant(v) ? null : autres);
  // Contrôles avant de consommer un numéro (lève une erreur si un contrôle bloque)
  metier(() => transitionCreer(v, u, config, { now, num: "", photos, autres, relevesConnus }));
  const mois = moisDe(v.date);
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new ErreurCaisse("invalid-argument", "Date invalide.");
  // Sites d'entraînement (v376) : numérotation à part ENT-AAMM-NNN, la suite des numéros LS reste continue
  const prefixe = estDemandeEntrainement(v) ? PREFIXE_ENTRAINEMENT : "LS";
  const refCompteur = db().doc(`compteurs/${cleCompteur(prefixe, mois)}`);
  const refDemande = db().collection("demandes").doc();
  return db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero(prefixe, mois, n);
    const d = metier(() => transitionCreer(v, u, config, { now, num, photos, autres, relevesConnus }));
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refDemande, d);
    return { id: refDemande.id, num, etape: d.circuit[0]?.label || "" };
  });
}

/**
 * Applique une transition à une demande existante, dans une transaction.
 * `ensuite(tx, d, u, now)` : écritures supplémentaires dans la même transaction (solde de la caisse).
 */
async function agir(request, appliquer, ensuite = null, utilisateur = null) {
  const u = utilisateur || utilisateurCaisse(request);
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  const config = await lireConfig();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    const now = Date.now();
    // État affiché (à payer, justificatif en attente…) recopié à chaque action : voir shared/caisse/etat.js
    const d = avecEtat(metier(() => appliquer(snap.data(), u, config, now)));
    tx.set(ref, d);
    if (ensuite) ensuite(tx, d, u, now);
    return { id, num: d.num, statut: d.statut };
  });
}

const texte = (s, max = 300) => String(s || "").trim().slice(0, max);

/** v638 : la Direction valide une demande qui attend d'autres valideurs : « paiement » (tout de suite) ou « accord » (d'avance) */
const validerDirectionDemande = (request) => agir(request, (d, u, config, now) =>
  validerDirection(d, u, config, { now, mode: String(request.data?.mode || ""), note: texte(request.data?.note) }));

/** v638 : frais Wave corrigés avant le paiement (payeur de la demande, RAF, Direction) */
const ajusterFraisDemande = async (request) => {
  const u = await utilisateurAvecPayeur(request);
  return agir(request, (d, x, config, now) => ajusterFrais(d, x, { now, frais: Number(request.data?.frais), motif: texte(request.data?.motif, 200) }), null, u);
};

const validerDemande = (request) => agir(request, (d, u, config, now) =>
  valider(d, u, config, { now, note: texte(request.data?.note) }));

/** Validation groupée (demande de Léonie, 14/10/2026) : 50 demandes au plus, chacune validée séparément
 *  avec les mêmes contrôles qu'une validation une à une ; une demande refusée n'empêche pas les autres. */
export const MAX_VALIDATION_GROUPEE = 50;
async function validerDemandesGroupe(request) {
  const ids = [...new Set((Array.isArray(request.data?.ids) ? request.data.ids : []).map(String).filter(Boolean))];
  if (!ids.length) throw new ErreurCaisse("invalid-argument", "Aucune demande choisie.");
  if (ids.length > MAX_VALIDATION_GROUPEE) throw new ErreurCaisse("invalid-argument", `${MAX_VALIDATION_GROUPEE} demandes au plus à la fois.`);
  const u = utilisateurCaisse(request);
  const note = texte(request.data?.note);
  const validees = [];
  const erreurs = [];
  for (const id of ids) {
    try {
      const r = await agir({ ...request, data: { id } }, (d, x, config, now) => valider(d, x, config, { now, note }), null, u);
      validees.push(r.num);
    } catch (e) {
      erreurs.push({ id, message: e.message || "Erreur" });
    }
  }
  return { validees, erreurs };
}

const refuserDemande = (request) => agir(request, (d, u, config, now) =>
  refuser(d, u, config, { now, motif: texte(request.data?.motif) }));

/** « Refuser le paiement » (formation du 19/10/2026, point 19) : retour au demandeur avec motif */
// L'habilitation à payer est dans le profil, pas dans le jeton : sans elle, une caissière habilitée (Mme KONE
// TILOKENI) voyait le bouton « Refuser le paiement » mais le serveur refusait (26/10/2026)
const refuserPaiementDemande = async (request) => agir(request, (d, u, config, now) =>
  refuserPaiement(d, u, config, { now, motif: texte(request.data?.motif) }), null, await utilisateurAvecPayeur(request));

/** Demande d'informations complémentaires au demandeur, et sa réponse (v108, demande de la Direction du 18/10/2026) */
const demanderInfosDemande = (request) => agir(request, (d, u, config, now) =>
  demanderInfos(d, u, config, { now, question: texte(request.data?.question, 1000) }));
const repondreInfosDemande = (request) => agir(request, (d, u, config, now) =>
  repondreInfos(d, u, config, { now, reponse: texte(request.data?.reponse, 1000), photos: photosPropres(request.data?.photos, now) }));

// Solde de la caisse (voir shared/caisse/solde.js)
// Soldes par compte (shared/caisse/tresorerie.js) : caisse_solde/actuel = Wave, /especes, /banque
const refSolde = (compte = "wave") => db().doc(`caisse_solde/${(COMPTES[compte] || COMPTES.wave).doc}`);
const compteSaisi = (c) => (COMPTES[c] ? c : "wave");
/** Demande résumée dans un mouvement (filtres des opérations journalières, point 8) */
const resumeDemande = (id, d) => ({
  id, num: d.num, objet: d.objet, benef: d.benef, mode: d.paiement?.mode || d.mode,
  site: d.site || "", service: d.service || "", type: d.type || "", typeNom: d.typeNom || "", demandeur: d.demandeur?.nom || "",
});
const signature = (u) => ({ uid: u.uid, nom: u.nom });
function ecrireMouvement(tx, m) {
  tx.set(db().collection("caisse_mouvements").doc(), { ...m, enregistreLe: FieldValue.serverTimestamp() });
}

// =============================================================
// Code individuel de caisse (cahier SAF, point 11)
// codes_caisse/{uid} : { empreinte, sel, essais } — jamais lisible par l'application (règles).
// Seuls les comptes Caisse habilités par la Direction (utilisateurs.payeur) en ont un. 5 erreurs
// de suite bloquent le code jusqu'à sa réinitialisation par la Direction.
// =============================================================
const refCode = (uid) => db().doc(`codes_caisse/${uid}`);
/** Utilisateur Caisse avec son habilitation à payer lue dans le profil (sans erreur s'il n'est pas habilité) */
async function utilisateurAvecPayeur(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.some((r) => ROLES_PAYEURS.includes(r))) return u;
  const p = await db().doc(`utilisateurs/${u.uid}`).get();
  return { ...u, payeur: p.exists && p.data().payeur === true };
}
/** Compte Caisse habilité à payer (le jeton donne le rôle, le profil donne l'habilitation) */
async function profilPayeur(request) {
  const u = utilisateurCaisse(request);
  // Direction (01/01/2027) : paie elle-même quand la caisse est indisponible, avec son code personnel
  if (payeurDirection(u)) return { ...u, payeur: true, direction: true };
  const p = u.roles.some((r) => ROLES_PAYEURS.includes(r)) ? await db().doc(`utilisateurs/${u.uid}`).get() : null;
  if (!p?.exists || p.data().payeur !== true) {
    throw new ErreurCaisse("permission-denied", "Vous n'êtes pas habilité(e) à faire les opérations de caisse : voyez avec la Direction.");
  }
  return { ...u, payeur: true };
}

/** Direction : code oublié ou bloqué — la personne en choisira un nouveau */
async function reinitialiserCodeCaisse(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const uid = String(request.data?.uid || "");
  if (!uid) throw new ErreurCaisse("invalid-argument", "Compte manquant.");
  await refCode(uid).delete();
  await db().doc(`utilisateurs/${uid}`).set({ codeCaisse: false }, { merge: true });
  return { ok: true };
}

/** Direction : habilite (ou non) un compte Caisse à payer et à approvisionner, avec son code */
async function habiliterPayeur(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const uid = String(request.data?.uid || "");
  const p = uid ? await db().doc(`utilisateurs/${uid}`).get() : null;
  if (!p?.exists || !ROLES_PAYEURS.includes(p.data().roleCaisse)) throw new ErreurCaisse("failed-precondition", "Seul un compte Caisse ou RAF peut être habilité à payer.");
  await db().doc(`utilisateurs/${uid}`).set({ payeur: request.data?.payeur === true }, { merge: true });
  return { ok: true };
}

/** Paiement : la demande passe « payée » et son total sort du solde, dans la même transaction */
const payerDemande = async (request) => {
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  return payerApresCode(request, payeur);
};
// Le total sort du compte du mode de paiement (Wave, espèces, banque). Un paiement Wave est refusé si le
// solde Wave connu ne le permet pas (point 6) ; la validation, elle, n'est jamais bloquée par le solde.
async function payerApresCode(request, u, { bloc = "", recusBloc = [] } = {}) {
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  await controlerAvanceAuPaiement(id);
  const config = await lireConfig();
  const confirmes = await lireConfirmes();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    // v582 : jamais d'argent sur un autre numéro que celui confirmé par la personne ; v603 : sauf argent déjà
    // parti sur le numéro de la demande, déclaré par la caisse (motif), jamais dans un bloc
    // v604 : commentaire changé pour forcer le redéploiement des fonctions (v603 restée « Skipped (No changes detected) »)
    const ecartsWave = ecartsWavesConfirmes(snap.data(), confirmes);
    const now = Date.now();
    let horsConfirme = null;
    if (ecartsWave.length) {
      if (bloc) throw new ErreurCaisse("failed-precondition", texteEcartsWave(ecartsWave, { paiement: true }));
      try {
        horsConfirme = paiementDejaEnvoye(ecartsWave, { dejaEnvoye: request.data?.dejaEnvoye === true, motif: request.data?.motifDejaEnvoye, par: signature(u), now });
      } catch (e) { throw new ErreurCaisse("failed-precondition", e.message); }
    }
    const mode = config.modes.includes(request.data?.mode) ? request.data.mode : snap.data().mode;
    const compte = compteDuMode(mode);
    const solde = await tx.get(refSolde(compte));
    // Demande déjà payée en partie (acomptes, SAF 23/10/2026) : seul le reste sort du compte
    const total = acomptesDe(snap.data()).length ? resteAPayer(snap.data()) : Number(snap.data().total) || 0;
    if (compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), total)) {
      throw new ErreurCaisse("failed-precondition",
        `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    const d = avecEtat(metier(() => payer(snap.data(), u, config, {
      now, mode, ref: texte(request.data?.ref, 120), photo: photoPropre(request.data?.photo, now), envoye: bloc ? true : request.data?.envoye === true,
      // v638 : frais réellement pris par Wave (jamais dans un bloc : ils se corrigent dans la fiche avant)
      ...(bloc ? {} : { fraisReels: request.data?.fraisReels, motifFrais: texte(request.data?.motifFrais, 200) }),
    })));
    // Argent réellement sorti : après correction des frais, ou le reste et les frais du dernier envoi
    const sortie = sortieDuPaiement(snap.data(), d);
    if (sortie > total && compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), sortie)) {
      throw new ErreurCaisse("failed-precondition", `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    if (horsConfirme) {
      d.paiement = { ...d.paiement, horsConfirme };
      d.histo.push({ at: now, by: signature(u), action: `Argent déjà envoyé sur le numéro de la demande (autre que le numéro confirmé) : ${horsConfirme.lignes.map((l) => l.nom).join(", ")}`, note: horsConfirme.motif });
    }
    if (bloc) {
      d.paiement = { ...d.paiement, bloc };
      // v639 : autres pages du justificatif du paiement de masse (export Wave, reçus) jointes à chaque demande du bloc
      if (recusBloc.length) {
        const deja = (d.recusPaiement || []).length;
        d.recusPaiement = [...(d.recusPaiement || []), ...recusBloc.map((p, i) => ({ id: `r${deja + i + 1}`, at: now, by: signature(u), photo: p, note: `Justificatif du bloc ${bloc}` }))];
      }
      d.histo[d.histo.length - 1] = { ...d.histo.at(-1), note: [d.histo.at(-1).note, `Bloc de paiement ${bloc}`].filter(Boolean).join(" · ") };
    }
    tx.set(ref, d);
    tx.set(refSolde(compte), { montant: FieldValue.increment(-sortie), majLe: FieldValue.serverTimestamp() }, { merge: true });
    const notes = [acomptesDe(snap.data()).length ? "Paiement du reste (après acomptes)" : "", bloc ? `Bloc ${bloc}` : "",
      d.frais !== snap.data().frais && !acomptesDe(snap.data()).length ? `Frais Wave corrigés : ${new Intl.NumberFormat("fr-FR").format(d.frais)} F` : ""].filter(Boolean).join(" · ");
    ecrireMouvement(tx, { type: "paiement", compte, montant: -sortie, at: now, par: signature(u), demande: resumeDemande(id, d), ...(bloc ? { bloc } : {}), ...(notes ? { note: notes } : {}) });
    return { id, num: d.num, statut: d.statut, total: sortie, horsConfirme };
  }).then(async (r) => {
    if (r.horsConfirme) {
      try {
        const { prevenirRoles } = await import("./financier.js");
        await prevenirRoles(["DG"], {
          titre: `Paiement sur un numéro non confirmé — ${r.num}`,
          corps: `${u.nom} a enregistré le paiement de ${r.num} : argent déjà envoyé sur le numéro de la demande, pas sur le numéro confirmé (${r.horsConfirme.lignes.map((l) => l.nom).join(", ")}). Motif : ${r.horsConfirme.motif}`,
          url: `/?module=caisse&demande=${r.id}`, tag: `caisse-hors-confirme-${r.id}`,
        });
      } catch (e) { console.error("Avis Direction (paiement hors numéro confirmé)", e); }
    }
    const { horsConfirme: _h, ...reste } = r;
    return reste;
  });
}

/**
 * Paiement d'un bloc (Mme SOULAMA, 14/12/2026 : « par bloc de paiement et par type de paiement ») : un seul type de
 * paiement par bloc (Wave, espèces, chèque…), 50 demandes au plus, un seul code personnel. Le bloc reçoit son numéro
 * BP-AAMM-NNN (blocs_paiement/{num}) ; chaque demande est payée dans sa propre transaction, avec les mêmes contrôles
 * qu'une à une, et porte le numéro du bloc. Une demande refusée n'empêche pas les autres. Wave : refusé d'entrée si le
 * solde Wave connu ne couvre pas tout le bloc.
 */
async function payerBlocDemandes(request) {
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  const ids = [...new Set((Array.isArray(request.data?.ids) ? request.data.ids : []).map(String).filter(Boolean))];
  if (!ids.length) throw new ErreurCaisse("invalid-argument", "Aucune demande dans le bloc.");
  if (ids.length > MAX_BLOC) throw new ErreurCaisse("invalid-argument", `${MAX_BLOC} demandes au plus par bloc.`);
  const type = typePaiement(request.data?.type || request.data?.mode);
  const lues = await Promise.all(ids.map((id) => db().doc(`demandes/${id}`).get()));
  const erreurs = [];
  const aPayerIci = [];
  for (const [i, s] of lues.entries()) {
    const d = s.exists ? { id: s.id, ...s.data() } : null;
    const refus = refusDansBloc(d, type);
    if (refus) erreurs.push({ id: ids[i], num: d?.num || "", message: refus });
    else aPayerIci.push(d);
  }
  if (!aPayerIci.length) throw new ErreurCaisse("failed-precondition", erreurs[0]?.message || "Aucune demande à payer dans ce bloc.");
  const totalBloc = aPayerIci.reduce((t, d) => t + sortieDemande(d), 0);
  if (type === "wave") {
    const s = await refSolde("wave").get();
    if (s.exists && soldeWaveInsuffisant(Number(s.data().montant), totalBloc)) {
      throw new ErreurCaisse("failed-precondition",
        `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(s.data().montant)} F) pour ce bloc de ${new Intl.NumberFormat("fr-FR").format(totalBloc)} F : approvisionnez le compte Wave ou retirez des demandes.`);
    }
  }
  // Numéro du bloc, réservé avant les paiements
  const now = Date.now();
  const mois = new Date(now).toISOString().slice(0, 7);
  const refCompteur = db().doc(`compteurs/BP-${mois}`);
  const num = await db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const numero = numeroBloc(mois, n);
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(db().doc(`blocs_paiement/${numero}`), { num: numero, type, libelle: libelleType(type), statut: "en_cours", at: now, par: signature(payeur), ids: aPayerIci.map((d) => d.id) });
    return numero;
  });
  // Justificatif du paiement de masse (v639) : plusieurs fichiers (photo ou PDF) ; le premier = reçu du paiement de chaque demande
  const justifs = [...(request.data?.photo ? [request.data.photo] : []), ...(Array.isArray(request.data?.photos) ? request.data.photos : [])]
    .slice(0, MAX_JUSTIFS_BLOC).map((x) => photoPropre(x, now)).filter(Boolean);
  const payees = [];
  for (const d of aPayerIci) {
    try {
      const r = await payerApresCode({ ...request, data: { id: d.id, mode: d.mode, ref: request.data?.ref, photo: justifs[0] || null } }, payeur, { bloc: num, recusBloc: justifs.slice(1) });
      payees.push({ id: d.id, num: r.num, total: r.total });
    } catch (e) {
      erreurs.push({ id: d.id, num: d.num || "", message: e.message || "Erreur" });
    }
  }
  const total = payees.reduce((t, p) => t + (Number(p.total) || 0), 0);
  await db().doc(`blocs_paiement/${num}`).set({
    statut: payees.length ? (erreurs.length ? "partiel" : "paye") : "echec", payees, erreurs, total, ref: texte(request.data?.ref, 120),
    // v642 : rations, transport du personnel… seuls dans le bloc = aucun justificatif demandé
    sansJustificatif: aPayerIci.every((d) => sansJustificatif(d)),
    photo: justifs[0] || null, photos: justifs, finLe: Date.now(),
  }, { merge: true });
  return { num, payees, erreurs, total };
}
const MAX_JUSTIFS_BLOC = 5;

/** v639 : justificatif du paiement de masse joint après coup à un bloc déjà payé (chaque demande payée le reçoit) */
async function joindreJustificatifBloc(request) {
  const u = await utilisateurAvecPayeur(request);
  if (!u.payeur && !u.support && !u.roles.some((r) => ["RAF", "DG"].includes(r))) {
    throw new ErreurCaisse("permission-denied", "Réservé à la caisse habilitée à payer, à la RAF et à la Direction.");
  }
  const num = String(request.data?.num || "");
  const refBloc = db().doc(`blocs_paiement/${num}`);
  const snap = await refBloc.get();
  if (!num || !snap.exists) throw new ErreurCaisse("not-found", "Bloc de paiement introuvable.");
  const now = Date.now();
  const photos = (Array.isArray(request.data?.photos) ? request.data.photos : []).slice(0, MAX_JUSTIFS_BLOC).map((x) => photoPropre(x, now)).filter(Boolean);
  if (!photos.length) throw new ErreurCaisse("invalid-argument", "Joignez au moins un fichier (photo ou PDF).");
  const bloc = snap.data();
  const erreurs = [];
  for (const p of bloc.payees || []) {
    try {
      await agir({ ...request, data: { id: p.id } }, (d, x, config, t) => joindreRecuPaiement(d, x, config, { now: t, photos, note: `Justificatif du bloc ${num}` }), null, u);
    } catch (e) { erreurs.push({ id: p.id, num: p.num || "", message: e.message || "Erreur" }); }
  }
  const tous = [...(bloc.photos || (bloc.photo ? [bloc.photo] : [])), ...photos];
  await refBloc.set({ photos: tous, photo: tous[0], justifieLe: now, justifiePar: signature(u) }, { merge: true });
  return { num, fichiers: tous.length, erreurs };
}

/** Derniers blocs de paiement (caisse habilitée, RAF, Direction, support) — lus par commande, aucune règle à publier */
async function listerBlocsPaiement(request) {
  const u = await utilisateurAvecPayeur(request);
  if (!u.payeur && !u.support && !u.roles.some((r) => ["RAF", "DG"].includes(r))) {
    throw new ErreurCaisse("permission-denied", "Réservé à la caisse habilitée à payer, à la RAF et à la Direction.");
  }
  const s = await db().collection("blocs_paiement").orderBy("at", "desc").limit(40).get();
  return { blocs: s.docs.map((x) => ({ id: x.id, ...x.data() })) };
}

/**
 * Acompte (paiement partiel, demande du SAF du 23/10/2026) : payeur habilité avec son code ; le montant de l'acompte
 * sort du compte de son mode dans la même transaction ; le dernier acompte solde la demande.
 */
const payerAcompteDemande = async (request) => {
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  await controlerAvanceAuPaiement(id);
  const config = await lireConfig();
  const confirmes = await lireConfirmes();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    // v582 : jamais d'argent sur un autre numéro que celui confirmé par la personne
    const ecartsWave = ecartsWavesConfirmes(snap.data(), confirmes);
    if (ecartsWave.length) throw new ErreurCaisse("failed-precondition", texteEcartsWave(ecartsWave, { paiement: true }));
    const now = Date.now();
    const mode = config.modes.includes(request.data?.mode) ? request.data.mode : snap.data().mode;
    const compte = compteDuMode(mode);
    const montant = montantSaisi(request.data?.montant);
    const solde = await tx.get(refSolde(compte));
    if (compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), montant)) {
      throw new ErreurCaisse("failed-precondition", `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    const d = avecEtat(metier(() => payerAcompte(snap.data(), payeur, config, {
      now, montant, mode, date: texte(request.data?.date, 10), ref: texte(request.data?.ref, 120), photo: photoPropre(request.data?.photo, now),
      frais: request.data?.frais,
    })));
    // v638 : l'acompte et les frais Wave de cet envoi sortent du compte
    const sortie = sortieDuPaiement(snap.data(), d);
    if (sortie > montant && compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), sortie)) {
      throw new ErreurCaisse("failed-precondition", `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    tx.set(ref, d);
    tx.set(refSolde(compte), { montant: FieldValue.increment(-sortie), majLe: FieldValue.serverTimestamp() }, { merge: true });
    const fa = d.acomptes.at(-1)?.frais;
    ecrireMouvement(tx, { type: "paiement", compte, montant: -sortie, at: now, par: signature(payeur), demande: resumeDemande(id, d), note: `Acompte n° ${d.acomptes.length}${fa ? ` (dont ${new Intl.NumberFormat("fr-FR").format(fa)} F de frais Wave)` : ""}` });
    return { id, num: d.num, statut: d.statut, reste: resteAPayer(d) };
  });
};

/** Recomptage du solde : RAF et Direction (et le support) */
function exigerRecomptage(request) {
  const u = utilisateurCaisse(request);
  if (!peutRecompterSolde({ ...u, support: request.auth.token.t === true })) {
    throw new ErreurCaisse("permission-denied", "Réservé à la RAF et à la Direction générale.");
  }
  return u;
}

/** Approvisionnement : RAF et Direction, ou caisse habilitée avec son code (point 11) */
async function exigerApprovisionnement(request) {
  const u = utilisateurCaisse(request);
  if (peutRecompterSolde({ ...u, support: request.auth.token.t === true })) return u;
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  return payeur;
}

/** Approvisionnement de la caisse : le solde augmente */
async function approvisionnerCaisse(request) {
  const u = await exigerApprovisionnement(request);
  const montant = montantMouvement(request.data?.montant);
  if (!montant) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const compte = compteSaisi(request.data?.compte);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    tx.set(refSolde(compte), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, { type: "appro", compte, montant, at: now, par: signature(u), note: texte(request.data?.note) });
  });
  return { ok: true };
}

/** Solde de départ ou recomptage : le solde devient le montant compté (l'écart est tracé) */
async function definirSoldeCaisse(request) {
  const u = exigerRecomptage(request);
  const brut = Math.round(Number(String(request.data?.montant ?? "").replace(/[\s ]/g, "")));
  if (!Number.isFinite(brut) || brut < 0) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const compte = compteSaisi(request.data?.compte);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(refSolde(compte));
    const avant = s.exists ? Number(s.data().montant) || 0 : null;
    tx.set(refSolde(compte), { montant: brut, definiLe: FieldValue.serverTimestamp(), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, {
      type: "solde", compte, montant: brut, avant, ecart: avant === null ? null : brut - avant,
      at: now, par: signature(u), note: texte(request.data?.note),
    });
  });
  return { ok: true };
}

/** Reçu de paiement / preuve de transfert, joint par la caisse */
const joindreRecuPaiementDemande = (request) => agir(request, (d, u, config, now) =>
  joindreRecuPaiement(d, u, config, { now, photo: photoPropre(request.data?.photo, now), photos: photosPropres(request.data?.photos, now), note: texte(request.data?.note), acompteId: texte(request.data?.acompteId, 10) }));

/** Pièce justificative de la dépense (et photo des articles achetés), jointe par le demandeur */
const joindreJustificatifDemande = (request) => agir(request, (d, u, config, now) =>
  joindreJustificatif(d, u, config, {
    now, photo: photoPropre(request.data?.photo, now), photoArticles: photoPropre(request.data?.photoArticles, now), note: texte(request.data?.note),
    sansRecu: texte(request.data?.sansRecu), nature: texte(request.data?.nature, 30),
  }));
/**
 * Pièce justificative d'une demande d'achat de la Maintenance (miroir `pdr-…`), jointe depuis la Maintenance
 * (26/10/2026) : le maintenancier demandeur n'a pas toujours de rôle Caisse. Mêmes règles que dans la Caisse
 * (facture, reçu d'achat ou reçu de prestation ; jamais la preuve de transfert Wave ; « pas de reçu » motivé).
 */
const joindreJustificatifPdr = (request) => {
  if (!request.auth || request.auth.token.actif !== true) throw new ErreurCaisse("permission-denied", "Compte actif requis.");
  const pdr = String(request.data?.pdr || "");
  if (!pdr) throw new ErreurCaisse("invalid-argument", "Demande d'achat manquante.");
  const t = request.auth.token;
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roles: ROLES[t.c] ? [t.c] : [], support: t.t === true };
  return agir({ ...request, data: { ...request.data, id: `pdr-${pdr}` } }, (d, u2, config, now) => {
    if (d.origine?.pdr !== pdr) throw new Error("Demande d'achat introuvable dans la Caisse.");
    return joindreJustificatif(d, u2, config, {
      now, photo: photoPropre(request.data?.photo, now), note: texte(request.data?.note),
      sansRecu: texte(request.data?.sansRecu), nature: texte(request.data?.nature, 30),
    });
  }, null, u);
};
/** Opération sans reçu validée ou refusée par la Direction (formation du 19/10/2026, point 15) */
// v642 : ration ou transport saisi sous une autre nature : dispensé de justificatif (caisse, RAF, Direction, support)
const dispenserJustificatifDemande = (request) => agir(request, (d, u, config, now) =>
  dispenserJustificatif(d, u, config, { now, motif: String(request.data?.motif || ""), note: texte(request.data?.note) }));

/** Dispense en groupe (Mme SOULAMA, 01/01/2027) : anciennes rations / transports saisis sous une autre nature,
 *  100 au plus ; chacune dans sa transaction, motif deviné de l'objet ; une refusée n'empêche pas les autres */
export const MAX_DISPENSE_GROUPEE = 100;
async function dispenserJustificatifsGroupe(request) {
  const ids = [...new Set((Array.isArray(request.data?.ids) ? request.data.ids : []).map(String).filter(Boolean))];
  if (!ids.length) throw new ErreurCaisse("invalid-argument", "Aucune demande choisie.");
  if (ids.length > MAX_DISPENSE_GROUPEE) throw new ErreurCaisse("invalid-argument", `${MAX_DISPENSE_GROUPEE} demandes au plus à la fois.`);
  const u = utilisateurCaisse(request);
  const faites = [];
  const erreurs = [];
  for (const id of ids) {
    try {
      const r = await agir({ ...request, data: { id } }, (d, x, config, now) =>
        dispenserJustificatif(d, x, config, { now, motif: motifDispenseDevine(d), note: "Réglé en groupe" }), null, u);
      faites.push(r.num);
    } catch (e) {
      erreurs.push({ id, message: e.message || "Erreur" });
    }
  }
  return { faites, erreurs };
}

const deciderSansRecuDemande = (request) => agir(request, (d, u, config, now) =>
  deciderSansRecu(d, u, config, { now, decision: request.data?.decision === "valider" ? "valider" : "refuser", note: texte(request.data?.note) }));

/**
 * Recopie l'état affiché dans les demandes écrites avant la v52 (sans champ `etat`), une seule fois :
 * lancé automatiquement par l'application d'un compte DG ou support. Marqueur : caisse_config/migrations.etats
 */
async function recalculerEtatsDemandes(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").get();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const etat = etatDe(doc.data());
    if (doc.data().etat === etat) continue;
    batch.update(doc.ref, { etat });
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { etats: Date.now() }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Validation finale de M. ou Mme SOULAMA (v67) ajoutée aux demandes déjà en circuit, une seule fois :
 * lancé automatiquement par le premier compte DG qui ouvre la Caisse. Marqueur : caisse_config/migrations.finale
 */
async function migrerValidationFinale(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").where("statut", "in", ["attente", "valide"]).get();
  const now = Date.now();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const d = ajouterValidationFinale(doc.data(), now);
    if (!d) continue;
    batch.set(doc.ref, avecEtat(d));
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { finale: now }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Rectification de la Direction du 30/11/2026 : rations, transport et carburant des opérations en attente remis au
 * circuit N1 (TRAORE IBRAHIMA) → RH (Mme SORO, rations et transport) → RAF → SOULAMA, une seule fois : lancé
 * automatiquement par le premier compte DG qui ouvre la Caisse. Marqueur : caisse_config/migrations.circuitN1Rh
 */
async function ajusterCircuitsN1Rh(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").where("type", "in", ["ration", "transport", "carburant"]).where("statut", "==", "attente").get();
  const now = Date.now();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const d = ajusterCircuitN1Rh(doc.data(), now);
    if (!d) continue;
    batch.set(doc.ref, avecEtat(d));
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { circuitN1Rh: now }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Mouvements écrits avant la v57 : compte (tous sur le solde Wave) et résumé de la demande complétés
 * (filtres des opérations journalières, lecture par le N1). Une seule fois : migrations.mouvements
 */
async function completerMouvements(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("caisse_mouvements").get();
  const demandes = new Map();
  let batch = db().batch();
  let n = 0;
  for (const doc of snap.docs) {
    const m = doc.data();
    const maj = {};
    if (!m.compte) maj.compte = "wave";
    if (m.type === "paiement" && m.demande?.id && m.demande.type === undefined) {
      if (!demandes.has(m.demande.id)) demandes.set(m.demande.id, await db().doc(`demandes/${m.demande.id}`).get());
      const d = demandes.get(m.demande.id);
      if (d.exists) maj.demande = { ...resumeDemande(m.demande.id, d.data()), mode: m.demande.mode || d.data().mode };
    }
    if (!Object.keys(maj).length) continue;
    batch.update(doc.ref, maj);
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { mouvements: Date.now() }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

// Planning (SAF, 29/10/2026) : pas de droit à la nourriture sans inscription, ni un jour non travaillé au calendrier (blocage actif)
async function controlerPlanningNourriture(v) {
  // Sites d'entraînement (v376) : ni planning, ni pointage, ni sanction (personne n'y travaille réellement)
  if (estDemandeEntrainement(v)) return;
  // Sanction validée (mise à pied, licenciement) : ni ration, ni plat, ni transport, ni frais de route (David, 10/11/2026)
  await bloquerSiSanction(personnesSousSanction(v));
  // Frais de route : chauffeurs de la liste du personnel seulement (David, 10/11/2026)
  if (v?.type === "route") {
    const s = await db().doc("caisse_config/personnel").get();
    const registre = fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {});
    const non = nonChauffeursRoute(v, s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [], registre);
    if (non.length) throw new ErreurCaisse("failed-precondition", texteNonChauffeursRoute(non));
  }
  const p = await planningSiBlocage();
  const refus = p ? refusNourriture(v, p.index, await casesDesMois(moisDesNourritures(v))) : [];
  if (refus.length) throw new ErreurCaisse("failed-precondition", texteRefusNourriture(refus));
  // Processus de Mme SOULAMA (08/11/2026) : ration ou plat seulement pour une personne pointée et confirmée ce jour-là
  const dates = datesAPointer(v);
  if (!dates.length && !refusPresence(v).length) return;
  const { jours, engages } = await presencesDuPointage(dates);
  const absents = refusPresence(v, indexPresences(jours), new Set(engages));
  if (absents.length) throw new ErreurCaisse("failed-precondition", texteRefusPresence(absents, v.type));
}

/**
 * Journées du pointage de ces dates (nom, date, site, situation, état, fin de journée, panne seulement) et journées déjà engagées dans un lot de
 * rations du Pointage dont la demande n'est ni rejetée ni annulée (clés nom + date)
 */
async function presencesDuPointage(dates) {
  const ds = [...new Set(dates)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 30);
  if (!ds.length) return { jours: [], engages: [] };
  const brut = (await db().collection("pointage_jours").where("date", "in", ds).get()).docs.map((x) => x.data());
  const jours = brut.map((j) => ({ nom: j.nom, date: j.date, cle: j.cle, site: j.site || "", situation: j.situation || "", etat: j.etat || "attendu", fonction: j.fonction || "",
    // Fin de journée pointée le soir, camion en panne (12/12/2026) : ration exigée le soir, réduite si panne
    soirEtat: j.soir?.etat || "", panne: !!(j.soir?.panne || j.details?.motif === "Camion en panne"), camionPartage: j.details?.motif === "Deuxième chauffeur sur le camion", bachage: j.details?.motif === "Bâcheur / Débâcheur" }));
  // Rotation des chauffeurs (15/12/2026) : au-delà de 14 jours de présence dans la rotation, plus de ration
  const au = [...ds].sort().pop();
  const rotations = jours.some((j) => estChauffeur(j.fonction)) ? await lireIndexRotations({ au, joursAvant: 120 }) : new Map();
  for (const j of jours) if (estChauffeur(j.fonction) && auDelaDeLaRotation(rotations.get(clePersonneRotation(j.nom)), j.date)) j.finRotation = true;
  // Service Maintenance (26/12/2026) : pas de ration sans pointage du soir ni sans au moins une saisie dans la journée
  const maint = await regleMaintenancePour([...ds].sort()[0], au);
  for (const j of jours) { const m = maint(j); const b = m ? blocageMaintenance(j, m) : ""; if (b) j.maintenance = b; }
  // Réparation à confirmer (30/12/2026) : pas de ration tant que le chauffeur n'a pas répondu (le superviseur : après 72 h)
  const bloqueRep = await blocageReparationPour();
  for (const j of jours) { const b = bloqueRep(j.nom); if (b) j.reparation = texteBlocageReparation(b); }
  const confirmes = jours.filter((j) => j.etat === "validee" && j.cle);
  const droits = await Promise.all(confirmes.map((j) => db().doc(`rations_droits/${j.date}_${j.cle}`).get()));
  const demandesLues = new Map();
  const engages = [];
  for (let i = 0; i < confirmes.length; i++) {
    const x = droits[i];
    if (!x.exists || x.data().libere) continue;
    // Payée en dehors de l'application (v605) : déjà engagée
    if (x.data().horsApplication) { engages.push(clePresence(confirmes[i].nom, confirmes[i].date)); continue; }
    const id = x.data().demande;
    if (!demandesLues.has(id)) demandesLues.set(id, id ? (await db().doc(`demandes/${id}`).get()).data() : null);
    const dem = demandesLues.get(id);
    if (dem && !["refuse", "annule"].includes(dem.statut)) engages.push(clePresence(confirmes[i].nom, confirmes[i].date));
  }
  return { jours: jours.map(({ cle, ...j }) => j), engages };
}

/** Pointages confirmés pour le formulaire de ration ou de plat (tout membre de la Caisse) */
async function presencesNourriture(request) {
  utilisateurCaisse(request);
  const dates = Array.isArray(request.data?.dates) ? request.data.dates.map(String) : [];
  return presencesDuPointage(dates);
}

/**
 * Prêt et avance sur salaire (propositions du 15/12/2026) : un an d'ancienneté pour un prêt (dossier RH) ; plafond de
 * 100 000 F d'avances payées sur 3 mois, puis 3 mois de blocage une fois le plafond atteint.
 */
async function controlerAvances(v, maintenant = Date.now(), id = "") {
  if (v?.type === "pret") {
    const salaries = (await db().collection("rh_salaries").get()).docs.map((x) => x.data());
    const l = ancienneteInsuffisante(v, salaries, new Date(maintenant).toISOString().slice(0, 10));
    if (l.length) throw new ErreurCaisse("failed-precondition", texteAnciennete(l));
  }
  if (v?.type !== "avance") return;
  const autres = (await db().collection("demandes").where("type", "==", "avance").get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const trop = plafondAvance({ ...v, id }, autres, maintenant);
  if (trop.length) throw new ErreurCaisse("failed-precondition", textePlafondAvance(trop));
}

/**
 * Une personne, une demande (Mme SOULAMA, 25/12/2026) : même demande pour la même personne et le même jour refusée
 * (sauf jour / nuit) ; avance ou prêt encore en cours refusé. Le message dit où en est la première demande.
 * Transport à plus de 24 heures du départ : préparé dans « Rotations à l'avance » (pas dans la Caisse), sauf
 * l'entrée automatique de la rotation la veille du départ (`depuisRotation`).
 */
export async function controlerDoublons(v, id = "", { now = Date.now(), depuisRotation = false, rotationId = "" } = {}) {
  const aujourdhui = new Date(now).toISOString().slice(0, 10);
  if (!depuisRotation && v?.type === "transport" && /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date > decaler(aujourdhui, 1)) {
    throw new ErreurCaisse("failed-precondition", MESSAGE_TRANSPORT_A_L_AVANCE);
  }
  const liste = await doublonsDe(v, { id, rotationId, now });
  if (liste.length) throw new ErreurCaisse("failed-precondition", texteDoublons(liste));
}

/** v582 : une demande ne peut pas mettre un autre numéro que celui confirmé par la personne elle-même */
async function controlerWavesConfirmes(v) {
  const ecarts = ecartsWavesConfirmes(v, await lireConfirmes());
  if (ecarts.length) throw new ErreurCaisse("failed-precondition", texteEcartsWave(ecarts));
}

/** Au paiement d'une avance : le plafond est revérifié avec les avances payées entre-temps (seules les payées comptent) */
async function controlerAvanceAuPaiement(id) {
  const d = (await db().doc(`demandes/${id}`).get()).data();
  if (d?.type !== "avance" || (Array.isArray(d.acomptes) && d.acomptes.length)) return;
  await controlerAvances(d, Date.now(), id);
}

const modifierDemande = async (request) => {
  await controlerPlanningNourriture(valeursPropres(request.data?.v, Date.now()));
  await controlerDoublons(valeursPropres(request.data?.v, Date.now()), String(request.data?.id || ""), { now: Date.now() });
  await controlerAvances(valeursPropres(request.data?.v, Date.now()), Date.now(), String(request.data?.id || ""));
  await controlerWavesConfirmes(valeursPropres(request.data?.v, Date.now()));
  const autres = await demandesRecentes(request.data?.v?.date);
  const relevesConnus = await relevesConnusServeur(request.data?.v || {}, null, String(request.data?.id || ""));
  return agir(request, (d, u, config, now) => {
    if (demandeHorsModuleHse(u.roles, request.data?.v)) throw new ErreurCaisse("failed-precondition", MESSAGE_HSE_PAR_LE_MODULE);
    controlerCompteurHs(u, valeursPropres(request.data?.v, now));
    return modifier(d, valeursPropres(request.data?.v, now), u, config, { now, nouvellesPhotos: photosPropres(request.data?.photos, now), autres, relevesConnus });
  });
};

const annulerDemande = (request) => agir(request, (d, u, config, now) =>
  annuler(d, u, config, { now, motif: texte(request.data?.motif) }));

/** Paramètres de la caisse : réservés à la DG */
async function enregistrerConfigCaisse(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Paramètres réservés à la Direction générale.");
  const { config, erreurs } = validerConfig(request.data?.config);
  if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.join(" "));
  await db().doc("caisse_config/config").set({
    ...config, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom },
  });
  return { ok: true };
}

/** Liste du personnel (bénéficiaires) : enregistrée par la DG depuis les Paramètres */
async function enregistrerPersonnel(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  // Sans liste fournie : liste de départ (paie de septembre 2026)
  const initiale = !Array.isArray(request.data?.personnel);
  const { personnel, erreurs } = validerPersonnel(initiale ? personnelInitial.personnel : request.data.personnel);
  if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.slice(0, 5).join(" "));
  await db().doc("caisse_config/personnel").set({
    personnel, source: initiale ? personnelInitial.source : "Modifiée dans les Paramètres",
    modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom },
  });
  return { nombre: personnel.length };
}

/** Modification ou retrait d'une personne (tableau du personnel) : Direction et support ; transaction sur la liste */
async function modifierPersonneCaisse(request) {
  const u = { ...utilisateurCaisse(request), support: request.auth.token.t === true };
  if (!u.roles.includes("DG") && !u.support) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  const ref = db().doc("caisse_config/personnel");
  const p = request.data?.personne || null;
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    const { personnel, erreurs } = modifierPersonneListe(liste, request.data?.nomAvant, p);
    if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.slice(0, 3).join(" "));
    tx.set(ref, { personnel, source: "Modifiée dans les Paramètres", modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } }, { merge: true });
    return { nombre: personnel.length };
  });
  const avant = String(request.data?.nomAvant || "").replace(/\s+/g, " ").trim().toUpperCase();
  const apres = String(p?.nom || "").replace(/\s+/g, " ").trim().toUpperCase();
  const suite = p && apres && apres !== avant ? await propagerNom(avant, apres, u) : {};
  if (p && apres) suite.dossierRh = await propagerTelephone(apres, p.telephone, u).catch(() => 0);
  if (p && apres) suite.poste = await propagerPoste(apres, p.poste, u).catch(() => ({}));
  return { ...res, suite };
}

/** Ajout d'une personne à la liste : Direction, RAF, support ; superviseurs : chauffeurs seulement ; le reste de la liste n'est pas touché */
async function ajouterPersonneCaisse(request) {
  const u = { ...utilisateurCaisse(request), support: request.auth.token.t === true };
  const droit = droitAjoutPersonne(u, (await db().doc("ops_config/config").get()).data());
  if (!droit) throw new ErreurCaisse("permission-denied", "Réservé à la RAF, à la Direction générale et aux superviseurs (chauffeurs).");
  const ref = db().doc("caisse_config/personnel");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    if (!liste.length) throw new ErreurCaisse("failed-precondition", "La liste du personnel n'est pas encore chargée.");
    const { personnel, nom, erreurs } = ajouterPersonne(liste, request.data?.personne, { chauffeursSeulement: droit === "chauffeurs", confirmeProche: request.data?.confirmeProche === true });
    if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs[0]);
    tx.set(ref, { personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } }, { merge: true });
    return { nom, nombre: personnel.length };
  });
}

/** Sites ajoutés par l'administrateur (DG ou support) : config/sites { ajouts } */
async function modifierSites(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG") && request.auth.token.t !== true) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  const ref = db().doc("config/sites");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const ajouts = s.exists && Array.isArray(s.data().ajouts) ? s.data().ajouts : [];
    let liste;
    if (request.data?.action === "retirer") {
      liste = ajouts.filter((n) => n !== request.data?.nom);
    } else {
      const r = verifierNouveauSite(request.data?.nom, ajouts);
      if (r.erreur) throw new ErreurCaisse("invalid-argument", r.erreur);
      liste = [...ajouts, r.nom];
    }
    tx.set(ref, { ajouts: liste, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } });
    return { ajouts: liste };
  });
}

// ---------- Pneus (registre unique partagé avec la Maintenance) ----------
const ROLES_PNEUS = ["CAISSE", "RAF", "DG", "TECH", "OPS"];
function exigerPneus(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.some((r) => ROLES_PNEUS.includes(r)) && request.auth.token.t !== true) {
    throw new ErreurCaisse("permission-denied", "Réservé à la caisse, à la RAF, à la DG et aux responsables.");
  }
  return u;
}
/** Règle non respectée dans une opération pneu (Error simple) → message lisible */
function regle(fn) {
  try { return fn(); } catch (e) {
    if (e instanceof ErreurCaisse) throw e;
    throw new ErreurCaisse("failed-precondition", e.message);
  }
}
const series = (l) => [...new Set((Array.isArray(l) ? l : []).map(normaliserSerie).filter(Boolean))];

/** Réception d'un lot : numéro PN-AAMM-NNN, pneus créés au dépôt, journal, dans une seule transaction */
async function receptionnerLotPneus(request) {
  // Avenant V94 (§7.1) : le stock physique des pneus est alimenté dans la Maintenance (Stock > Pneumatiques) ;
  // la Caisse consulte les lots, achats et paiements
  throw new ErreurCaisse("failed-precondition", "Les lots de pneus se reçoivent maintenant dans la Maintenance (Stock > Pneumatiques > Réception d'un lot). La Caisse les consulte.");
  // eslint-disable-next-line no-unreachable
  const u = exigerPneus(request);
  const d = request.data || {};
  const liste = (Array.isArray(d.series) ? d.series : []).map(normaliserSerie).filter(Boolean);
  if (liste.length > MAX_PNEUS_OPERATION) throw new ErreurCaisse("invalid-argument", `${MAX_PNEUS_OPERATION} pneus maximum par réception.`);
  const v = {
    date: texte(d.v?.date, 10), fourn: texte(d.v?.fourn, 80), fact: texte(d.v?.fact, 60), marque: texte(d.v?.marque, 40),
    dim: texte(d.v?.dim, 40), qual: texte(d.v?.qual, 20) || "Neuf", pu: Math.round(Number(d.v?.pu) || 0),
    qte: parseInt(d.v?.qte, 10) || 0, dem: texte(d.v?.dem, 20), note: texte(d.v?.note), series: liste,
  };
  const mois = moisDe(v.date);
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new ErreurCaisse("invalid-argument", "Date invalide.");
  const config = await lireConfig();
  const now = Date.now();
  const photos = photosPropres(d.photos, now);
  const refCompteur = db().doc(`compteurs/${cleCompteur("PN", mois)}`);
  return db().runTransaction(async (tx) => {
    const refs = liste.map((s) => db().doc(`pneus/${cleSerie(s)}`));
    const snaps = refs.length ? await tx.getAll(...refs) : [];
    const existants = {};
    snaps.forEach((s) => { if (s.exists) existants[s.id] = s.data(); });
    const ctl = controlerReception(v, { pneus: existants, photos: photos.length, demandes: [], aujourdhui: aujourdhui() });
    if (ctl.bloquant) throw new ErreurCaisse("failed-precondition", ctl.checks.find((c) => c.s === "ko").m);
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const lot = formaterNumero("PN", mois, n);
    const pneus = pneusDeReception(v, { lot, depot: config.depot, now, utilisateur: u });
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(db().doc(`lots_pneus/${lot}`), {
      num: lot, date: v.date, fournisseur: v.fourn, fact: v.fact, marque: v.marque.toUpperCase(), dim: v.dim, qual: v.qual,
      pu: v.pu, qte: v.qte, total: v.pu * v.qte, dem: v.dem, note: v.note, photos, series: pneus.map((p) => p.serial),
      par: { uid: u.uid, nom: u.nom }, createdAt: now,
    });
    for (const p of pneus) {
      tx.set(db().doc(`pneus/${p.cle}`), { ...p, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db().collection("journal_pneus").doc(), {
        ...ligneJournalCaisse({ now, type: "STOCK - ENTREE", pneu: p, site: config.depot, utilisateur: u, obs: `Achat ${lot} · ${v.fourn} · ${v.fact}`, bon: lot }),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    return { lot, nombre: pneus.length };
  });
}

/** Applique une règle (envoi ou retour) à une liste de pneus, avec journal, dans une transaction */
async function deplacerPneus(request, appliquer) {
  const u = exigerPneus(request);
  const liste = series(request.data?.series);
  if (!liste.length) throw new ErreurCaisse("invalid-argument", "Aucun pneu sélectionné.");
  if (liste.length > MAX_PNEUS_OPERATION) throw new ErreurCaisse("invalid-argument", `${MAX_PNEUS_OPERATION} pneus maximum à la fois.`);
  const config = await lireConfig();
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const refs = liste.map((s) => db().doc(`pneus/${cleSerie(s)}`));
    const snaps = await tx.getAll(...refs);
    const operations = snaps.map((s, i) => {
      if (!s.exists) throw new ErreurCaisse("not-found", `Pneu ${liste[i]} introuvable.`);
      return { ref: refs[i], ...regle(() => appliquer(s.data(), config)) };
    });
    for (const o of operations) {
      tx.set(o.ref, { ...o.pneu, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db().collection("journal_pneus").doc(), {
        ...ligneJournalCaisse({ now, type: o.type, pneu: o.pneu, site: o.pneu.lieu || "", utilisateur: u, obs: o.note }),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    return { nombre: operations.length };
  });
}

/** Envoi vers un site (pneus au dépôt ou sur un site, non montés) */
const transfererPneus = (request) => {
  const site = texte(request.data?.site, 60);
  return deplacerPneus(request, (pneu) => transfererVersSite(pneu, {
    site, remisA: texte(request.data?.remisA, 80), convoi: texte(request.data?.convoi, 40),
  }));
};

/** Retour au dépôt de pneus restés sur un site */
const retournerPneusAuDepot = (request) => deplacerPneus(request, (pneu, config) =>
  retourAuDepot(pneu, { depot: config.depot, motif: texte(request.data?.motif) }));

export const COMMANDES_CAISSE = {
  creerDemande, relevesCarburant, ajusterFraisDemande, validerDirectionDemande, validerDemande, validerDemandesGroupe, refuserDemande, refuserPaiementDemande, payerAcompteDemande, demanderInfosDemande, repondreInfosDemande, deciderSansRecuDemande, dispenserJustificatifDemande, dispenserJustificatifsGroupe, payerDemande, payerBlocDemandes, listerBlocsPaiement, joindreJustificatifBloc, joindreRecuPaiementDemande, joindreJustificatifDemande, joindreJustificatifPdr,
  recalculerEtatsDemandes, completerMouvements, migrerValidationFinale, ajusterCircuitsN1Rh, definirCodeCaisse: definirCodePersonnel, reinitialiserCodeCaisse, habiliterPayeur,
  modifierDemande, annulerDemande, enregistrerConfigCaisse, enregistrerPersonnel, ajouterPersonne: ajouterPersonneCaisse, modifierPersonne: modifierPersonneCaisse,
  approvisionnerCaisse, definirSoldeCaisse, modifierSites, presencesNourriture,
  receptionnerLotPneus, transfererPneus, retournerPneusAuDepot,
};
