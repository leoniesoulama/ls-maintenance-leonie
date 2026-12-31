// =============================================================
// Module RH V2 — lot RH1 : dossier numérique par salarié (cahier « Module RH » V2.0 du 16/10/2026).
// Logique pure : shared/rh/dossiers.js. Écritures uniquement ici (règles : lecture seule côté application).
//
// Collections :
//   rh_salaries/{matricule}   { matricule, nom, cleNom, poste, categorie, groupe, site, uid, statut, dateEntree, histo }
//   rh_config/matricules      { dernier } compteur des matricules (LS-0001…)
//   rh_config/referentiel     { types, paliers } pièces attendues par groupe RH
//   rh_documents/{id}         pièce : matricule, uid, nom, type, titre, dates, fin, catégories, statut, version,
//                             remplace / remplacePar, confidentiel, fichier { path, nom, pdf } (jamais de lien), histo
//   rh_secrets/{id}           numéro complet d'une pièce (aucune lecture côté application : commande voirNumeroRH)
//   rh_alertes/{clé}          alertes d'échéance (une par pièce et par palier), notifications envoyées une fois
//   rh_audit/{id}             journal « qui, quoi, quand, pourquoi » (ajout seul)
// Fichiers : Storage rh/dossiers/{matricule}/… sans lecture directe ; ouverture par lien signé de 5 minutes
// (ouvrirPieceRH), tracée dans le journal. Le compte de service doit pouvoir signer (rôle « Créateur de jetons du
// compte de service » sur lui-même).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  cleNom, salariesACreer, controlerSalarie, formatMatricule, numeroMatricule, GROUPES_RH, fusionnerReferentiel, typePiece,
  controlerPiece, masquer, enVigueur, palierAlerte, cleAlerteRH, libellePalier, gereDossiers, accesMonDossier, visibleParSalarie,
} from "./shared/rh/dossiers.js";
import { fusionnerConfigRH, peutParametrerRH, congeDansLePointage } from "./shared/rh/index.js";
import { nettoyerLigneContrat, controlerContrat, groupeContrat, alerteContratDue, cleAlerteContrat, joursAvantFin, TYPES_CONTRAT } from "./shared/rh/contrats.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { historiqueSalarie } from "./shared/rh/historique.js";
import { casesParCle, planAlignement, personnelAligne, parcoursSites } from "./shared/rh/alignement.js";
import { clePlanning, cleSansOrdre, estGestionnairePlanning } from "./shared/planning/index.js";
import { joursPersonne, casesDesLignes, totauxJours, debutFenetre, joursDuMois, joursPeriode, journalDuMois, MAX_JOURS_PERIODE } from "./shared/jours-travailles.js";
import { siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { clePersonneOps } from "./shared/operations/index.js";
import { validerPersonnel } from "./shared/caisse/personnel.js";
import { telephonesConnus, telValide } from "./shared/rh/telephones.js";
import { comportementPersonne } from "./shared/suivi-convois/index.js";
import { caPersonne, conduitesPersonne, voitCaSalarie, MESSAGE_CA_SALARIE } from "./shared/flotte/chiffre-affaires.js";
import { donneesDrive } from "./donnees-drive.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { plateKey } from "./shared/maintenance/parc-base.js";
import { getAuth } from "firebase-admin/auth";
import { nettoyerSortie, controlerSortie, libelleSortie, lignesDuPersonnel, apercuSortie, cleMots } from "./shared/rh/sortie.js";
import { controlerFusion, planFusion, MOTIF_FUSION, LIBELLES_CHAMPS } from "./shared/rh/fusion.js";

const db = () => getFirestore();
class ErreurRH extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRH(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC
const DUREE_LIEN_MS = 5 * 60000;

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const lireConfig = async () => fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
const lireReferentiel = async () => fusionnerReferentiel((await db().doc("rh_config/referentiel").get()).data());

/** Gestionnaire RH (RAF, Direction, support, habilités) avec le module déverrouillé */
export async function gestionnaire(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  if (!gereDossiers(u, config)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  return { u, config };
}
/** Le salarié lui-même (mot de passe personnel obligatoire) : sa fiche */
async function salarieConnecte(u) {
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data();
  if (!accesMonDossier(u, profil)) refus("Votre dossier n'est consultable qu'avec un mot de passe personnel.", "permission-denied");
  const s = await db().collection("rh_salaries").where("uid", "==", u.uid).limit(1).get();
  if (s.empty) refus("Aucune fiche RH n'est rattachée à votre compte. Adressez-vous au service RH.", "not-found");
  return s.docs[0].data();
}

/** Journal d'audit (ajout seul) ; `tx` facultatif pour l'écrire dans la même transaction */
function auditer(u, action, objet, details = {}, tx = null) {
  const ref = db().collection("rh_audit").doc();
  const ligne = { at: Date.now(), par: signature(u), role: u.support ? "SUPPORT" : u.roleCaisse || "SALARIE", action, objet, ...details };
  return tx ? tx.set(ref, ligne) : ref.set(ligne);
}

const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=rh" }, "rh");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=rh", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
async function uidsGestionnaires(config) {
  const snap = await db().collection("utilisateurs").where("roleCaisse", "in", ["DG", "RAF"]).get();
  return [...snap.docs.filter((d) => d.data().actif !== false).map((d) => d.id), ...(config.habiliteUids || [])];
}

// ---------------------------------------------------------------- Salariés et matricules
/** Crée les fiches manquantes depuis la liste du personnel et les comptes (une fois, puis pour les nouveaux noms) */
async function initialiserSalariesRH(request) {
  const { u } = await gestionnaire(request);
  return { ok: true, crees: await creerFichesManquantes(u) };
}

/** Crée les dossiers RH des personnes de la liste du personnel (et des comptes) qui n'en ont pas encore */
export async function creerFichesManquantes(u) {
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  const listeComptes = comptes.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const crees = await db().runTransaction(async (tx) => {
    const existants = (await tx.get(db().collection("rh_salaries"))).docs.map((d) => d.data());
    const compteur = (await tx.get(db().doc("rh_config/matricules"))).data()?.dernier || 0;
    const base = Math.max(compteur, ...existants.map((s) => numeroMatricule(s.matricule)));
    const nouveaux = salariesACreer(personnel.data()?.personnel || [], listeComptes,
      [...existants, ...(base ? [{ matricule: formatMatricule(base), nom: "" }] : [])]);
    if (nouveaux.length > 450) refus("Trop de fiches à créer en une fois.");
    const now = Date.now();
    for (const s of nouveaux) {
      tx.create(db().doc(`rh_salaries/${s.matricule}`), { ...s, cleNom: cleNom(s.nom), statut: "actif", dateEntree: "", creeLe: now, par: signature(u),
        histo: [{ at: now, par: signature(u), action: "Fiche créée depuis la liste du personnel", poste: s.poste, groupe: s.groupe }] });
    }
    if (nouveaux.length) {
      tx.set(db().doc("rh_config/matricules"), { dernier: numeroMatricule(nouveaux.at(-1).matricule) }, { merge: true });
      auditer(u, "creation_salarie", "rh_salaries", { nombre: nouveaux.length, de: nouveaux[0].matricule, a: nouveaux.at(-1).matricule }, tx);
    }
    return nouveaux.length;
  });
  return crees;
}

const champsSalarie = (v) => ({
  nom: texte(v.nom, 80).toUpperCase(), poste: texte(v.poste, 80), categorie: texte(v.categorie, 60), groupe: texte(v.groupe, 40),
  site: texte(v.site, 60), dateEntree: texte(v.dateEntree, 10), uid: texte(v.uid, 60) || null,
  // Chauffeur communautaire (recruté au village de l'exploitation, sans contrat) — 23/10/2026
  communautaire: v.communautaire === true ? true : null,
});
/** Nouvelle fiche (embauche) : matricule suivant du compteur */
async function creerSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const s = champsSalarie(request.data || {});
  const err = controlerSalarie(s);
  if (err) refus(err);
  const matricule = await db().runTransaction(async (tx) => {
    const ref = db().doc("rh_config/matricules");
    const dernier = (await tx.get(ref)).data()?.dernier || 0;
    if (s.uid && !(await tx.get(db().collection("rh_salaries").where("uid", "==", s.uid).limit(1))).empty) refus("Ce compte est déjà rattaché à une autre fiche.");
    const m = formatMatricule(dernier + 1);
    const now = Date.now();
    tx.set(ref, { dernier: dernier + 1 }, { merge: true });
    tx.create(db().doc(`rh_salaries/${m}`), { ...s, matricule: m, cleNom: cleNom(s.nom), statut: "actif", creeLe: now, par: signature(u),
      histo: [{ at: now, par: signature(u), action: "Fiche créée", poste: s.poste, groupe: s.groupe }] });
    auditer(u, "creation_salarie", `rh_salaries/${m}`, { matricule: m }, tx);
    return m;
  });
  return { ok: true, matricule };
}

/** Modification : poste, groupe, site, compte rattaché, statut ; chaque changement reste dans l'historique */
async function modifierSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const ref = db().doc(`rh_salaries/${texte(v.matricule, 20)}`);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) refus("Fiche introuvable.", "not-found");
    const avant = snap.data();
    // Statut : seulement par « Sortie de l'entreprise » / « Réintégrer » (v539), qui appliquent la sortie partout
    const apres = { ...champsSalarie({ ...avant, ...v }), statut: avant.statut === "sorti" ? "sorti" : "actif" };
    const err = controlerSalarie(apres);
    if (err) refus(err);
    if (apres.uid && apres.uid !== avant.uid && !(await tx.get(db().collection("rh_salaries").where("uid", "==", apres.uid).limit(1))).empty) {
      refus("Ce compte est déjà rattaché à une autre fiche.");
    }
    const changes = Object.keys(apres).filter((k) => (apres[k] ?? "") !== (avant[k] ?? ""));
    if (!changes.length) refus("Aucun changement.");
    const motif = texte(v.motif);
    const now = Date.now();
    tx.update(ref, { ...apres, cleNom: cleNom(apres.nom), majLe: now,
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Modification", champs: changes, avant: Object.fromEntries(changes.map((k) => [k, avant[k] ?? ""])),
        apres: Object.fromEntries(changes.map((k) => [k, apres[k] ?? ""])), motif }) });
    // Le compte rattaché change : les pièces suivent (droit de lecture du salarié)
    if (changes.includes("uid")) {
      const pieces = await tx.get(db().collection("rh_documents").where("matricule", "==", avant.matricule));
      pieces.docs.forEach((d) => tx.update(d.ref, { uid: apres.uid || null }));
    }
    auditer(u, "modification_salarie", ref.path, { matricule: avant.matricule, champs: changes, motif }, tx);
  });
  return { ok: true };
}

// ---------------------------------------------------------------- Sortie de l'entreprise (v539)
/** Compte de l'application de la personne : celui rattaché à la fiche, sinon un seul compte aux mêmes mots du nom */
async function compteDuSalarie(s) {
  if (s.uid) {
    const d = await db().doc(`utilisateurs/${s.uid}`).get();
    if (d.exists) return { uid: d.id, ...d.data() };
  }
  const noms = [s.nom, ...(s.autresNoms || [])].map(cleMots).filter(Boolean);
  const tous = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
  const trouves = tous.filter((c) => noms.includes(cleMots(c.nom)));
  return trouves.length === 1 ? trouves[0] : null;
}
/** Fiche du planning (mêmes mots du nom) */
async function ficheDuPlanning(s) {
  const direct = await db().doc(`planning/${clePlanning(s.nom)}`).get();
  if (direct.exists) return { ref: direct.ref, ...direct.data() };
  const cle = cleSansOrdre(s.nom);
  const tous = (await db().collection("planning").get()).docs.filter((d) => cleSansOrdre(d.data().nom) === cle);
  return tous.length === 1 ? { ref: tous[0].ref, ...tous[0].data() } : null;
}
/** Ouvre ou ferme le compte (mêmes droits qu'avant ; jamais un compte de la Direction) */
async function changerActifCompte(c, actif, u, motif) {
  const profil = { roleMaintenance: c.roleMaintenance || null, roleCaisse: c.roleCaisse || null, terrain: c.terrain === true };
  await getAuth().setCustomUserClaims(c.uid, {
    ...(profil.roleMaintenance ? { m: profil.roleMaintenance } : {}), ...(profil.roleCaisse ? { c: profil.roleCaisse } : {}),
    ...(profil.terrain ? { tr: true } : {}), actif,
  });
  await getAuth().updateUser(c.uid, { disabled: !actif });
  if (!actif) await getAuth().revokeRefreshTokens(c.uid);
  const now = Date.now();
  await db().doc(`utilisateurs/${c.uid}`).set({ actif, modifieLe: now, modifiePar: u.uid, sortieRH: actif ? null : { at: now, par: signature(u), motif } }, { merge: true });
  await db().doc(`annuaire/${c.uid}`).set({ actif }, { merge: true });
}

/**
 * Sortie de l'entreprise d'un salarié. `mode: "apercu"` : ce que la sortie va faire, sans rien écrire.
 * Sinon : fiche « sortie », retrait de la liste du personnel et du planning, affectation des Opérations close, compte fermé.
 */
async function sortieSalarieRH(request) {
  const { u } = await gestionnaire(request);
  return executerSortie(u, request.data || {});
}
/** Sortie de l'entreprise (aussi faite d'office le lendemain de la fin d'un contrat après démission : rh-demissions.js) */
export async function executerSortie(u, v = {}) {
  const ref = db().doc(`rh_salaries/${texte(v.matricule, 20)}`);
  const snap = await ref.get();
  if (!snap.exists) refus("Fiche introuvable.", "not-found");
  const s = snap.data();
  if (s.statut === "sorti") refus("Cette personne est déjà sortie de l'entreprise.");
  const [personnelDoc, planning, compte, affSnap] = await Promise.all([
    db().doc("caisse_config/personnel").get(), ficheDuPlanning(s), compteDuSalarie(s), db().doc(`ops_affectations/${clePersonneOps(s.nom)}`).get(),
  ]);
  const personnel = Array.isArray(personnelDoc.data()?.personnel) ? personnelDoc.data().personnel : [];
  const affectation = affSnap.exists ? affSnap.data() : null;
  const apercu = apercuSortie({ salarie: s, personnel, planning, affectation, compte: compte && compte.uid !== u.uid ? compte : null });
  if (v.mode === "apercu") return { ok: true, mode: "apercu", apercu };

  const so = nettoyerSortie(v);
  const err = controlerSortie(so, { aujourdhui: aujourdhui(), dateEntree: s.dateEntree });
  if (err) refus(err, "invalid-argument");
  const libelle = libelleSortie(so);
  const motifTexte = `Sortie de l'entreprise le ${so.date.split("-").reverse().join("/")} : ${libelle}`;
  const now = Date.now();
  const atSortie = Math.min(now, Date.parse(`${so.date}T18:00:00Z`));
  const fait = { personnel: [], planning: false, affectation: false, compte: false };

  // 1. Liste du personnel (transaction, relue au moment d'écrire) ; les lignes retirées sont gardées sur la fiche
  const refPers = db().doc("caisse_config/personnel");
  await db().runTransaction(async (tx) => {
    const p = await tx.get(refPers);
    const liste = Array.isArray(p.data()?.personnel) ? p.data().personnel : [];
    const retirees = lignesDuPersonnel(liste, [s.nom, ...(s.autresNoms || [])]);
    fait.personnel = retirees;
    if (!retirees.length) return;
    const cles = new Set(retirees.map((x) => x.nom));
    const { personnel: propre, erreurs } = validerPersonnel(liste.filter((x) => !cles.has(x.nom)));
    if (erreurs.length) refus(erreurs.slice(0, 3).join(" "), "invalid-argument");
    tx.set(refPers, { personnel: propre, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
  });
  // 2. Planning
  if (planning && !planning.retire) {
    await planning.ref.update({ retire: true, retireLe: now, majLe: now, majPar: signature(u), sortieEntreprise: so.date,
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Retiré(e) du planning", note: motifTexte }) });
    fait.planning = true;
  }
  // 3. Affectation des Opérations
  if (affectation?.statut === "actif") {
    const a = affectation;
    const lot = db().batch();
    lot.set(db().collection("ops_mouvements").doc(), { ...a, statut: "clos", jusqu: atSortie, closPar: signature(u), motifCloture: motifTexte });
    if (a.sejourId) lot.update(db().doc(`ops_sejours/${a.sejourId}`), { departAt: atSortie, clos: true, closPar: signature(u) });
    lot.update(affSnap.ref, { statut: "clos", jusqu: atSortie, majLe: now, par: signature(u) });
    lot.set(db().collection("ops_journal").doc(), { at: now, par: signature(u), action: "Sortie de l'entreprise (RH)", cle: a.cle, nom: a.nom, contexte: a.contexte, motif: motifTexte });
    await lot.commit();
    fait.affectation = true;
  }
  // 4. Compte de l'application (jamais la Direction, jamais son propre compte)
  if (compte && compte.actif !== false && compte.roleCaisse !== "DG" && compte.uid !== u.uid) {
    try { await changerActifCompte(compte, false, u, motifTexte); fait.compte = true; } catch (e) { console.error("Sortie → compte :", e); }
  }
  // 5. Fiche RH
  await ref.update({ statut: "sorti", majLe: now,
    sortie: { ...so, at: now, par: signature(u), personnel: fait.personnel, planning: fait.planning, affectation: fait.affectation, compte: fait.compte ? compte.uid : null },
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: motifTexte, motif: so.observation }) });
  await auditer(u, "sortie_salarie", ref.path, { matricule: s.matricule, motif: libelle, date: so.date });
  return { ok: true, fait: { personnel: fait.personnel.length, planning: fait.planning, affectation: fait.affectation, compte: fait.compte } };
}

/** Réintégration (sortie saisie par erreur, ou retour) : liste du personnel et compte rouverts ; l'entrée sur un site reste à faire */
async function reintegrerSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const motif = texte(v.motif, 300);
  if (motif.length < 3) refus("Indiquez le motif de la réintégration.", "invalid-argument");
  const ref = db().doc(`rh_salaries/${texte(v.matricule, 20)}`);
  const snap = await ref.get();
  if (!snap.exists) refus("Fiche introuvable.", "not-found");
  const s = snap.data();
  if (s.statut !== "sorti") refus("Cette personne n'est pas sortie de l'entreprise.");
  if (s.sortie?.fusionneDans) refus(`Ce dossier en double a été fusionné dans ${s.sortie.fusionneDans} : utilisez ce dossier.`);
  const so = s.sortie || {};
  const now = Date.now();
  // Liste du personnel : lignes retirées par la sortie, sinon une ligne tirée de la fiche
  const lignes = (so.personnel && so.personnel.length ? so.personnel : [{ nom: s.nom, poste: s.poste || "", categorie: s.categorie || "", site: "" }])
    .map((p) => ({ ...p, site: "" }));
  const refPers = db().doc("caisse_config/personnel");
  let ajoutees = 0;
  await db().runTransaction(async (tx) => {
    const p = await tx.get(refPers);
    const liste = Array.isArray(p.data()?.personnel) ? p.data().personnel : [];
    const deja = new Set(liste.map((x) => cleMots(x.nom)));
    const nouvelles = lignes.filter((x) => !deja.has(cleMots(x.nom)));
    ajoutees = nouvelles.length;
    if (!nouvelles.length) return;
    const { personnel: propre, erreurs } = validerPersonnel([...liste, ...nouvelles]);
    if (erreurs.length) refus(erreurs.slice(0, 3).join(" "), "invalid-argument");
    tx.set(refPers, { personnel: propre, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
  });
  let compte = false;
  if (so.compte) {
    const d = await db().doc(`utilisateurs/${so.compte}`).get();
    if (d.exists && d.data().actif === false) {
      try { await changerActifCompte({ uid: d.id, ...d.data() }, true, u, motif); compte = true; } catch (e) { console.error("Réintégration → compte :", e); }
    }
  }
  await ref.update({ statut: "actif", sortie: null, site: "", majLe: now,
    sorties: FieldValue.arrayUnion({ ...so, reintegre: { at: now, par: signature(u), motif } }),
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Réintégré(e) dans l'entreprise", motif }) });
  await auditer(u, "reintegration_salarie", ref.path, { matricule: s.matricule, motif });
  return { ok: true, personnel: ajoutees, compte };
}


// ---------------------------------------------------------------- Fusion de deux dossiers de la même personne (v622)
/**
 * `mode: "apercu"` : ce que la fusion va changer, sans rien écrire. Sinon : pièces et numéros passés au dossier gardé,
 * champs manquants repris, autres noms ; le dossier en double est fermé sans les effets d'une sortie (liste du
 * personnel, planning, Opérations et compte inchangés).
 */
async function fusionnerDossiersRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const refG = db().doc(`rh_salaries/${texte(v.garder, 20)}`);
  const refA = db().doc(`rh_salaries/${texte(v.absorber, 20)}`);
  const [sg, sa] = await Promise.all([refG.get(), refA.get()]);
  const g = sg.exists ? sg.data() : null;
  const a = sa.exists ? sa.data() : null;
  const err = controlerFusion(g, a);
  if (err) refus(err);
  const plan = planFusion(g, a, { nom: v.nom });
  const piecesA = await db().collection("rh_documents").where("matricule", "==", a.matricule).get();
  const apercu = { garder: g.matricule, absorber: a.matricule, nom: plan.nom, autresNoms: plan.autresNoms, pieces: piecesA.docs.length,
    repris: plan.repris.map((k) => LIBELLES_CHAMPS[k] || "Chauffeur communautaire") };
  if (v.mode === "apercu") return { ok: true, mode: "apercu", apercu };
  const motif = texte(v.motif, 300);
  if (motif.length < 3) refus("Indiquez le motif de la fusion (ex. même personne, vérifié sur la pièce d'identité).", "invalid-argument");

  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const [g2, a2] = await Promise.all([tx.get(refG), tx.get(refA)]);
    const err2 = controlerFusion(g2.exists ? g2.data() : null, a2.exists ? a2.data() : null);
    if (err2) refus(err2);
    const p2 = planFusion(g2.data(), a2.data(), { nom: v.nom });
    if (p2.maj.uid && !(await tx.get(db().collection("rh_salaries").where("uid", "==", p2.maj.uid).limit(2))).docs.every((d) => [g.matricule, a.matricule].includes(d.id))) {
      refus("Ce compte est déjà rattaché à une autre fiche.");
    }
    const nomFinal = p2.maj.nom || g2.data().nom;
    tx.update(refG, { ...p2.maj, cleNom: cleNom(nomFinal), majLe: now,
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Fusion : dossier ${a.matricule} (« ${a.nom} ») repris dans ce dossier`, motif,
        champs: p2.repris, apres: Object.fromEntries(p2.repris.map((k) => [k, k === "contrat" ? "repris" : String(p2.maj[k] ?? "")])) }) });
    tx.update(refA, { statut: "sorti", fusionneDans: g.matricule, cleNom: `fusionne-${a.matricule}`, majLe: now,
      sortie: { date: aujourdhui(), motif: MOTIF_FUSION, fusionneDans: g.matricule, observation: motif, at: now, par: signature(u),
        personnel: [], planning: false, affectation: false, compte: null },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Dossier en double : fusionné dans ${g.matricule} (« ${nomFinal} »)`, motif }) });
    auditer(u, "fusion_dossiers", refG.path, { garder: g.matricule, absorber: a.matricule, motif }, tx);
  });
  // Pièces et numéros (par lots, après la transaction : les fiches sont déjà fusionnées)
  const uid = (await refG.get()).data()?.uid || null;
  const docsA = (await db().collection("rh_documents").where("matricule", "==", a.matricule).get()).docs;
  for (let i = 0; i < docsA.length; i += 200) {
    const lot = db().batch();
    for (const d of docsA.slice(i, i + 200)) {
      lot.update(d.ref, { matricule: g.matricule, uid, fusionDe: a.matricule });
      const sec = await db().doc(`rh_secrets/${d.id}`).get();
      if (sec.exists) lot.update(sec.ref, { matricule: g.matricule });
    }
    await lot.commit();
  }
  return { ok: true, matricule: g.matricule, pieces: docsA.length, repris: apercu.repris, nom: plan.nom };
}

// ---------------------------------------------------------------- Pièces
async function fichierPropre(f, matricule) {
  if (!f || typeof f.path !== "string" || !f.path.startsWith(`rh/dossiers/${matricule}/`) || f.path.includes("..")) refus("Fichier manquant.");
  const [existe] = await getStorage().bucket().file(f.path).exists();
  if (!existe) refus("Le fichier n'a pas été reçu : renvoyez-le.");
  return { path: f.path, nom: texte(f.nom, 120) || "Document", pdf: !!f.pdf };
}

/**
 * Dépôt d'une pièce (ou d'une nouvelle version : `remplace` = pièce précédente, conservée avec le statut « remplacée »).
 * Gestionnaire : peut valider en même temps (`valider`) ; salarié : sa propre fiche, types non confidentiels, « à vérifier ».
 */
async function deposerPieceRH(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const config = await lireConfig();
  const estGestionnaire = gereDossiers(u, config);
  let sal;
  if (estGestionnaire) {
    await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
    const s = await db().doc(`rh_salaries/${texte(v.matricule, 20)}`).get();
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    sal = s.data();
  } else {
    sal = await salarieConnecte(u);
  }
  const ref = await lireReferentiel();
  const piece = {
    type: texte(v.type, 40), titre: texte(v.titre, 120), dateDocument: texte(v.dateDocument, 10), fin: texte(v.fin, 10),
    categories: (Array.isArray(v.categories) ? v.categories : []).map((c) => texte(c, 4).toUpperCase()).filter(Boolean).slice(0, 12),
    emetteur: texte(v.emetteur, 120), observation: texte(v.observation, 500),
    ...(v.mois ? { mois: texte(v.mois, 7) } : {}),
  };
  const err = controlerPiece(piece, ref);
  if (err) refus(err);
  const t = typePiece(ref, piece.type);
  if (!estGestionnaire && (t.confidentiel || t.id === "fiche_paie")) refus("Ce type de document est déposé par le service RH.", "permission-denied");
  const fichier = await fichierPropre(v.fichier, sal.matricule);
  const numero = t.numero ? texte(v.numero, 40) : "";
  const valider = estGestionnaire && v.valider === true;
  const docRef = db().collection("rh_documents").doc();
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    let version = 1; let precedent = null;
    if (v.remplace) {
      const p = await tx.get(db().doc(`rh_documents/${texte(v.remplace, 60)}`));
      if (!p.exists || p.data().matricule !== sal.matricule) refus("Pièce à remplacer introuvable.", "not-found");
      if (!enVigueur(p.data())) refus("Cette pièce a déjà été remplacée ou archivée.");
      if (p.data().type !== piece.type) refus("Une nouvelle version garde le même type de pièce.");
      if (!estGestionnaire && p.data().uid !== u.uid) refus("Pièce introuvable.", "not-found");
      precedent = p; version = (p.data().version || 1) + 1;
    }
    const histo = [{ at: now, par: signature(u), action: version > 1 ? `Version ${version} déposée` : "Déposée" }];
    if (valider) histo.push({ at: now, par: signature(u), action: "Validée au dépôt" });
    tx.set(docRef, {
      id: docRef.id, matricule: sal.matricule, nom: sal.nom, uid: sal.uid || null, ...piece, libelleType: t.libelle, rubrique: t.rubrique,
      confidentiel: !!t.confidentiel, numeroMasque: masquer(numero), fichier, version, remplace: precedent?.id || null, remplacePar: null,
      statut: valider ? "valide" : "a_verifier", depot: { at: now, par: signature(u), parLeSalarie: !estGestionnaire },
      verification: valider ? { at: now, par: signature(u), decision: "valide" } : null, histo,
    });
    if (numero) tx.set(db().doc(`rh_secrets/${docRef.id}`), { numero, matricule: sal.matricule });
    if (precedent) {
      tx.update(precedent.ref, { statut: "remplace", remplacePar: docRef.id, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Remplacée par la version ${version}` }) });
    }
    auditer(u, version > 1 ? "nouvelle_version" : "depot", `rh_documents/${docRef.id}`, { matricule: sal.matricule, type: piece.type, version }, tx);
  });
  if (!estGestionnaire) {
    await prevenir(await uidsGestionnaires(config), { titre: "📄 Pièce RH à vérifier", corps: "Un salarié a déposé une pièce dans son dossier.", tag: `rh-depot-${docRef.id}` })
      .catch((e) => console.error("Notification dépôt RH :", e));
  }
  // Fiche de paie déposée par la RH : le salarié est prévenu ; le lien ouvre son dossier administratif (accueils du 16/12/2026)
  if (t.id === "fiche_paie") {
    await prevenirSalarieFichePaie(sal, piece.mois, docRef.id).catch((e) => console.error("Notification fiche de paie :", e));
  }
  return { ok: true, id: docRef.id };
}

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const libelleMois = (m) => { const [a, n] = String(m || "").split("-"); return MOIS_FR[Number(n) - 1] ? `${MOIS_FR[Number(n) - 1]} ${a}` : String(m || ""); };
/** Compte du salarié : celui rattaché à la fiche, sinon le compte actif de même nom (mots dans n'importe quel ordre) */
export async function uidDuSalarie(sal) {
  if (sal?.uid) return sal.uid;
  const cle = cleSansOrdre(sal?.nom);
  if (!cle) return null;
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() }))
    .filter((c) => c.actif !== false && cleSansOrdre(c.nom) === cle);
  return comptes.length === 1 ? comptes[0].uid : null;
}
async function prevenirSalarieFichePaie(sal, mois, id) {
  const uid = await uidDuSalarie(sal);
  if (!uid) return;
  const message = { titre: "📄 Votre fiche de paie est disponible", corps: `Fiche de paie de ${libelleMois(mois)} : touchez pour l'ouvrir dans votre dossier.`, tag: `paie-${id}`, url: "/?espace=dossier" };
  await journaliser([uid], message, "rh");
  const jetons = (await db().collection("push_tokens").where("uid", "==", uid).get()).docs;
  if (!jetons.length) return;
  await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token), data: { titre: message.titre, corps: message.corps, url: message.url, tag: message.tag } });
}

/** Vérification : validée ou rejetée (motif obligatoire) */
async function verifierPieceRH(request) {
  const { u } = await gestionnaire(request);
  const decision = request.data?.decision === "valide" ? "valide" : request.data?.decision === "rejete" ? "rejete" : null;
  if (!decision) refus("Décision invalide.");
  const motif = texte(request.data?.motif);
  if (decision === "rejete" && motif.length < 4) refus("Indiquer le motif du rejet.");
  const ref = db().doc(`rh_documents/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pièce introuvable.", "not-found");
    if (!["a_verifier", "valide"].includes(s.data().statut) || (decision === "valide" && s.data().statut === "valide")) refus("Cette pièce n'est pas à vérifier.");
    const now = Date.now();
    tx.update(ref, { statut: decision, verification: { at: now, par: signature(u), decision, motif },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: decision === "valide" ? "Validée" : "Rejetée", note: motif }) });
    auditer(u, decision === "valide" ? "verification" : "rejet", ref.path, { matricule: s.data().matricule, motif }, tx);
  });
  return { ok: true };
}

/** Archivage (pièce plus utile) : motif obligatoire ; rien n'est effacé */
async function archiverPieceRH(request) {
  const { u } = await gestionnaire(request);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'archivage.");
  const ref = db().doc(`rh_documents/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pièce introuvable.", "not-found");
    if (!enVigueur(s.data())) refus("Cette pièce n'est plus en vigueur.");
    const now = Date.now();
    tx.update(ref, { statut: "archive", archivage: { at: now, par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Archivée", note: motif }) });
    auditer(u, "archivage", ref.path, { matricule: s.data().matricule, motif }, tx);
  });
  return { ok: true };
}

/** Pièce lisible par la personne : gestionnaire, ou le salarié pour ses pièces non confidentielles */
async function pieceLisible(u, id) {
  const s = await db().doc(`rh_documents/${texte(id, 60)}`).get();
  if (!s.exists) refus("Pièce introuvable.", "not-found");
  const p = s.data();
  const config = await lireConfig();
  if (gereDossiers(u, config)) {
    await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
    return p;
  }
  await salarieConnecte(u);
  if (!visibleParSalarie(p, u.uid)) refus("Pièce introuvable.", "not-found");
  return p;
}

/** Ouverture d'un fichier : lien signé valable 5 minutes, ouverture tracée */
async function ouvrirPieceRH(request) {
  const u = utilisateur(request);
  const p = await pieceLisible(u, request.data?.id);
  // Pièce déposée au pointage (16/12/2026) : recto (`fichier`) et verso (`verso`)
  const f = request.data?.face === "verso" && p.verso?.path ? p.verso : p.fichier;
  let url;
  try {
    [url] = await getStorage().bucket().file(f.path).getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4" });
  } catch (e) {
    console.error("Lien signé RH :", e);
    refus("Le serveur ne peut pas encore ouvrir les pièces (droit de signature manquant). Prévenez le support.", "internal");
  }
  await auditer(u, "ouverture", `rh_documents/${p.id}`, { matricule: p.matricule, type: p.type, version: p.version, face: f === p.verso ? "verso" : "recto" });
  return { ok: true, url, pdf: !!f.pdf, expire: Date.now() + DUREE_LIEN_MS };
}

/** Numéro complet d'une pièce (affiché masqué partout ailleurs) : consultation tracée */
async function voirNumeroRH(request) {
  const u = utilisateur(request);
  const p = await pieceLisible(u, request.data?.id);
  const s = await db().doc(`rh_secrets/${p.id}`).get();
  await auditer(u, "numero", `rh_documents/${p.id}`, { matricule: p.matricule, type: p.type });
  return { ok: true, numero: s.data()?.numero || "" };
}

/** Référentiel des pièces : RAF, Direction, support */
async function enregistrerReferentielRH(request) {
  const u = utilisateur(request);
  if (!peutParametrerRH(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const r = fusionnerReferentiel(request.data || {});
  await db().doc("rh_config/referentiel").set({ ...r, majLe: Date.now(), majPar: signature(u) });
  await auditer(u, "referentiel", "rh_config/referentiel", { types: r.types.length });
  return { ok: true };
}

/** Export (PDF / CSV) fabriqué sur l'appareil : seulement tracé ici */
async function tracerExportRH(request) {
  const { u } = await gestionnaire(request);
  await auditer(u, "export", texte(request.data?.objet, 120), { format: texte(request.data?.format, 10), lignes: Number(request.data?.lignes) || 0 });
  return { ok: true };
}

// ---------------------------------------------------------------- Alertes d'échéance (planificateur quotidien)
export async function tournerAlertesRH(jour = aujourdhui()) {
  const [config, ref, docs] = await Promise.all([lireConfig(), lireReferentiel(), db().collection("rh_documents").where("fin", ">", "").get()]);
  const gestionnaires = await uidsGestionnaires(config);
  let creees = 0;
  for (const d of docs.docs) {
    const p = d.data();
    const palier = palierAlerte(p, jour, ref.paliers);
    if (palier == null) continue;
    const cle = cleAlerteRH(d.id, palier);
    const aRef = db().doc(`rh_alertes/${cle}`);
    const creee = await db().runTransaction(async (tx) => {
      if ((await tx.get(aRef)).exists) return false;
      tx.set(aRef, { cle, regle: "EXPIRATION", palier, document: d.id, matricule: p.matricule, nom: p.nom, type: p.type, libelleType: p.libelleType, fin: p.fin,
        statut: "active", at: Date.now(), destinataires: gestionnaires, acquittements: {} });
      return true;
    });
    if (!creee) continue;
    creees++;
    // Notification sans donnée sensible (écran verrouillé) ; au jour J, le titulaire aussi
    await prevenir([...gestionnaires, ...(palier === 0 && p.uid ? [p.uid] : [])], {
      titre: palier === 0 ? "⛔ Pièce RH expirée" : `⏳ Pièce RH : ${libellePalier(palier)}`,
      corps: "Ouvrez le module RH pour voir le dossier concerné.", tag: `rh-${cle}`,
    }).catch((e) => console.error("Notification échéance RH :", e));
  }
  // Fins de contrat (Mme SOULAMA, 23/10/2026) : la Direction et les RH sont prévenus 5 jours avant (une fois par contrat)
  const contrats = await db().collection("rh_salaries").where("contrat.fin", ">", "").get();
  for (const d of contrats.docs) {
    const s = d.data();
    if (s.statut === "sorti" || !alerteContratDue(s.contrat, jour)) continue;
    const cle = cleAlerteContrat(s.matricule, s.contrat.fin);
    const aRef = db().doc(`rh_alertes/${cle}`);
    const n = joursAvantFin(s.contrat, jour);
    const creee = await db().runTransaction(async (tx) => {
      if ((await tx.get(aRef)).exists) return false;
      tx.set(aRef, { cle, regle: "FIN_CONTRAT", palier: n, matricule: s.matricule, nom: s.nom, type: "contrat", libelleType: `Contrat de travail (${s.contrat.type === "cdd" ? "CDD" : "contrat"})`, fin: s.contrat.fin,
        statut: "active", at: Date.now(), destinataires: gestionnaires, acquittements: {} });
      return true;
    });
    if (!creee) continue;
    creees++;
    await prevenir(gestionnaires, {
      titre: n === 0 ? "📄 Fin de contrat aujourd'hui" : `📄 Fin de contrat dans ${n} jour${n > 1 ? "s" : ""}`,
      corps: `${s.nom} — fin le ${s.contrat.fin.split("-").reverse().join("/")}. Ouvrez le module RH.`, tag: `rh-${cle}`,
    }).catch((e) => console.error("Notification fin de contrat :", e));
  }
  console.log(`Alertes RH : ${creees} nouvelle(s) sur ${docs.size} pièce(s) datée(s) et ${contrats.size} contrat(s)`);
  return creees;
}
export const alertesRH = onSchedule({ schedule: "every day 06:00", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerAlertesRH());

// ---------------------------------------------------------------- Contrats (demande de Mme SOULAMA du 23/10/2026)
const contratPropre = (c, u, source) => ({ debut: c.debut, fin: c.fin, type: c.type, fonction: c.fonction, observation: c.observation, source, majLe: Date.now(), par: signature(u) });
/**
 * Import du tableur des contrats (lignes lues dans l'application) : rattachement par le nom (une seule fiche) ;
 * sinon, si demandé, création de la fiche (matricule suivant). Renvoie les noms non trouvés et les homonymes.
 */
async function importerContratsRH(request) {
  const { u } = await gestionnaire(request);
  // Chaque ligne peut porter le rattachement choisi à l'écran : `matricule` (même personne, autre orthographe) ou `creer`
  const brutes = (Array.isArray(request.data?.lignes) ? request.data.lignes : []).slice(0, 300);
  const lignes = brutes.map((r) => ({ ...nettoyerLigneContrat(r), matricule: texte(r?.matricule, 20), creer: r?.creer === true }));
  const creerTous = request.data?.creerManquants === true;
  const salaries = (await db().collection("rh_salaries").get()).docs.map((d) => d.data());
  const res = { misAJour: 0, crees: 0, nonTrouves: [], ambigus: [], erreurs: [] };
  for (const c of lignes) {
    const err = controlerContrat(c);
    if (err) { res.erreurs.push(`${c.nom || "?"} : ${err}`); continue; }
    const choisie = c.matricule ? salaries.find((s) => s.matricule === c.matricule) : null;
    if (c.matricule && !choisie) { res.erreurs.push(`${c.nom} : fiche ${c.matricule} introuvable`); continue; }
    const memes = choisie ? [choisie] : salaries.filter((s) => s.cleNom === cleNom(c.nom));
    if (memes.length > 1) { res.ambigus.push(c.nom); continue; }
    const now = Date.now();
    if (memes.length === 1) {
      const s = memes[0];
      await db().doc(`rh_salaries/${s.matricule}`).update({ contrat: contratPropre(c, u, "import"), ...(c.contact && !s.telephone ? { telephone: c.contact } : {}), ...(c.debut && !s.dateEntree ? { dateEntree: c.debut } : {}),
        ...(choisie && cleNom(c.nom) !== s.cleNom ? { autresNoms: FieldValue.arrayUnion(c.nom) } : {}),
        majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Contrat importé : ${TYPES_CONTRAT[c.type] || "type ?"}${c.fin ? `, fin le ${c.fin.split("-").reverse().join("/")}` : ""}${choisie && cleNom(c.nom) !== s.cleNom ? ` (nom au contrat : ${c.nom})` : ""}` }) });
      auditer(u, "import_contrat", `rh_salaries/${s.matricule}`, { matricule: s.matricule });
      res.misAJour++;
    } else if (c.creer || creerTous) {
      const m = await db().runTransaction(async (tx) => {
        const ref = db().doc("rh_config/matricules");
        let n = ((await tx.get(ref)).data()?.dernier || 0) + 1;
        // Matricule déjà pris (fiche créée hors compteur) : on passe au suivant
        for (let k = 0; k < 50 && (await tx.get(db().doc(`rh_salaries/${formatMatricule(n)}`))).exists; k++) n++;
        const mat = formatMatricule(n);
        tx.set(ref, { dernier: n }, { merge: true });
        tx.create(db().doc(`rh_salaries/${mat}`), { nom: c.nom, cleNom: cleNom(c.nom), poste: c.fonction, categorie: c.categorie, groupe: groupeContrat(c.categorie, c.fonction), site: "", dateEntree: c.debut, uid: null,
          telephone: c.contact, matricule: mat, statut: "actif", creeLe: now, par: signature(u), contrat: contratPropre(c, u, "import"),
          histo: [{ at: now, par: signature(u), action: "Fiche créée à l'import des contrats" }] });
        return mat;
      });
      salaries.push({ matricule: m, cleNom: cleNom(c.nom) });
      auditer(u, "creation_salarie", `rh_salaries/${m}`, { matricule: m, source: "import_contrats" });
      res.crees++;
    } else res.nonTrouves.push(c.nom);
  }
  return res;
}
/** Chauffeurs communautaires (sans contrat) : marquer / retirer plusieurs fiches à la fois */
async function marquerCommunautairesRH(request) {
  const { u } = await gestionnaire(request);
  const matricules = [...new Set((Array.isArray(request.data?.matricules) ? request.data.matricules : []).map((m) => texte(m, 20)).filter(Boolean))].slice(0, 300);
  const valeur = request.data?.valeur !== false;
  if (!matricules.length) refus("Aucune fiche choisie.", "invalid-argument");
  let n = 0;
  for (const m of matricules) {
    const ref = db().doc(`rh_salaries/${m}`);
    const s = await ref.get();
    if (!s.exists || (s.data().communautaire === true) === valeur) continue;
    const now = Date.now();
    await ref.update({ communautaire: valeur ? true : null, majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: valeur ? "Marqué chauffeur communautaire (sans contrat)" : "N'est plus chauffeur communautaire" }) });
    n++;
  }
  auditer(u, "communautaires", "rh_salaries", { nombre: n, valeur });
  return { ok: true, n };
}
/** Contrat saisi ou corrigé à la main sur la fiche (gestionnaires RH) */
async function enregistrerContratRH(request) {
  const { u } = await gestionnaire(request);
  const c = nettoyerLigneContrat({ ...request.data, nom: "x" });
  const err = controlerContrat(c);
  if (err) refus(err);
  const ref = db().doc(`rh_salaries/${texte(request.data?.matricule, 20)}`);
  const s = await ref.get();
  if (!s.exists) refus("Fiche introuvable.", "not-found");
  const now = Date.now();
  await ref.update({ contrat: contratPropre(c, u, "saisie"), majLe: now,
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Contrat : ${TYPES_CONTRAT[c.type] || "type ?"}${c.debut ? ` du ${c.debut.split("-").reverse().join("/")}` : ""}${c.fin ? ` au ${c.fin.split("-").reverse().join("/")}` : ""}`, motif: texte(request.data?.motif) }) });
  auditer(u, "contrat", ref.path, { matricule: s.id });
  return { ok: true };
}

/** Acquittement d'une alerte (prise en charge), sans la supprimer */
async function acquitterAlerteRH(request) {
  const { u } = await gestionnaire(request);
  const ref = db().doc(`rh_alertes/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Alerte introuvable.", "not-found");
  const note = texte(request.data?.note);
  await ref.update({ [`acquittements.${u.uid}`]: { nom: u.nom, at: Date.now(), note }, ...(request.data?.clore ? { statut: "close", close: { at: Date.now(), par: signature(u), note } } : {}) });
  return { ok: true };
}

// ---------------------------------------------------------------- Historique complet (04/11/2026)
/**
 * Pointages, sommes reçues et dépenses créées ou rattachées d'un salarié, sur les 12 derniers mois, lus dans le
 * Pointage, la Caisse et la Maintenance (aucune copie) ; consultation tracée dans le journal d'audit.
 */
export const MOIS_HISTORIQUE = 12;
async function historiqueSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const matricule = texte(request.data?.matricule, 20);
  const fiche = await db().doc(`rh_salaries/${matricule}`).get();
  if (!matricule || !fiche.exists) refus("Salarié introuvable.", "not-found");
  const s = fiche.data();
  const compte = s.uid ? (await db().doc(`utilisateurs/${s.uid}`).get()).data() : null;
  const depuis = new Date(Date.now() - MOIS_HISTORIQUE * 31 * 86400000).toISOString().slice(0, 10);
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [jours, demandes, entries, mntDemandes] = await Promise.all([
    lire(db().collection("pointage_jours").where("date", ">=", depuis)),
    lire(db().collection("demandes").where("date", ">=", depuis)),
    lire(db().collection("entries").where("type", "in", ["panne", "incident_pneu", "reparation"])),
    lire(db().collection("mnt_demandes")),
  ]);
  const h = historiqueSalarie({ nom: s.nom, uid: s.uid || null, autresNoms: compte?.nom ? [compte.nom] : [] },
    { jours, demandes, entries, mntDemandes: mntDemandes.filter((m) => !m.creeLe || m.creeLe >= Date.parse(depuis)) });
  const recent = (l) => l.filter((x) => !x.date || x.date >= depuis).slice(0, 500);
  const [pointages, versements, depenses] = [recent(h.pointages), recent(h.versements), recent(h.depenses)];
  // Sites où le collaborateur a été (planning, Drive compris, et pointage) et affectations des Opérations (12/12/2026)
  const cles = [...new Set([s.nom, compte?.nom, ...(s.autresNoms || [])].filter(Boolean).map(clePlanning))].slice(0, 10);
  const moisDepuis = depuis.slice(0, 7);
  const lignes = cles.length ? (await db().collection("planning_lignes").where("cle", "in", cles).get()).docs.map((d) => d.data()).filter((l) => String(l.mois) >= moisDepuis) : [];
  const parCle = casesParCle(lignes);
  const parcours = parcoursSites({ cases: cles.flatMap((k) => parCle.get(k) || []), pointages: h.pointages.filter((p) => !p.date || p.date >= depuis), aujourdhui: aujourdhui() });
  const cleOps = clePersonneOps(s.nom);
  const [mouvements, active] = await Promise.all([
    db().collection("ops_mouvements").where("cle", "==", cleOps).get().then((q) => q.docs.map((d) => d.data())).catch(() => []),
    db().doc(`ops_affectations/${cleOps}`).get().then((d) => (d.exists ? d.data() : null)).catch(() => null),
  ]);
  const jourDe = (v) => { const n = typeof v === "number" ? v : Date.parse(v || ""); return Number.isFinite(n) ? new Date(n).toISOString().slice(0, 10) : ""; };
  const affectations = [...mouvements, ...(active?.statut === "actif" ? [active] : [])]
    .map((a) => ({ site: a.contexte || "", du: jourDe(a.depuis), au: a.statut === "actif" ? "" : jourDe(a.jusqu), transit: !!a.transit, motif: a.motifCloture || a.mission || "", origine: a.origine || "" }))
    .filter((a) => a.site && (!a.au || a.au >= depuis)).sort((a, b) => String(b.du).localeCompare(String(a.du))).slice(0, 100);
  await auditer(u, "historique", `rh_salaries/${matricule}`, { matricule });
  return { ok: true, depuis, matricule, nom: s.nom, site: s.site || "", pointages, versements, depenses, sites: parcours.periodes.slice(0, 200), totauxSites: parcours.totaux, affectations,
    totaux: { journees: pointages.length, travail: pointages.filter((p) => p.travail).length, sites: [...new Set(pointages.map((p) => p.site).filter(Boolean))],
      verse: versements.reduce((t, v) => t + v.montant, 0), depenses: depenses.reduce((t, x) => t + (x.montant || 0), 0) } };
}

/**
 * Aligne le fichier RH sur le planning (Mme SOULAMA, 12/12/2026) : site actuel de chaque personne (dernière case du planning,
 * Drive ou pointage compris) recopié dans la liste du personnel et dans les dossiers RH ; personnes du planning absentes de la
 * liste ajoutées (avec leur dossier RH) ; orthographes proches laissées à la RH. Mode « apercu » : rien n'est écrit.
 */
async function alignerRhSurPlanning(request) {
  const { u } = await gestionnaire(request);
  return alignerFichierRh(u, request.data?.mode === "appliquer" ? "appliquer" : "apercu");
}

/**
 * Alignement du fichier RH (liste du personnel, dossiers) : à la demande (bouton de RH > Dossiers), à l'alignement initial
 * des entrées et chaque jour (planificateur). Une fois les entrées RH actives (12/12/2026), le site retenu est celui où la
 * RH a fait entrer la personne ; avant, la dernière case du planning.
 */
export async function alignerFichierRh(u, mode = "apercu") {
  const jour = aujourdhui();
  const m = jour.slice(0, 7);
  const [y, n] = m.split("-").map(Number);
  const precedent = n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, "0")}`;
  const [fiches, lignes, perso, salaries, cfgPlanning] = await Promise.all([
    db().collection("planning").get().then((q) => q.docs.map((d) => d.data())),
    db().collection("planning_lignes").where("mois", "in", [precedent, m]).get().then((q) => q.docs.map((d) => d.data())),
    db().doc("caisse_config/personnel").get(),
    db().collection("rh_salaries").get().then((q) => q.docs.map((d) => ({ matricule: d.id, ...d.data() }))),
    db().doc("planning_config/config").get(),
  ]);
  const personnel = Array.isArray(perso.data()?.personnel) ? perso.data().personnel : [];
  if (!personnel.length) refus("La liste du personnel n'est pas encore chargée.");
  const entrees = Number(cfgPlanning.data()?.entreesRH?.depuis) > 0;
  const plan = planAlignement({ fiches, cases: casesParCle(lignes), personnel, salaries, aujourdhui: jour, entrees });
  const resume = { personnel: plan.personnel.length, salaries: plan.salaries.length, aAjouter: plan.aAjouter.length, aVerifier: plan.aVerifier.length };
  if (mode === "apercu") return { ok: true, mode, plan, resume };
  if (!resume.personnel && !resume.salaries && !resume.aAjouter) return { ok: true, mode, plan, resume, crees: 0 };

  const now = Date.now();
  const source = entrees ? "entrée RH" : "planning";
  // 1. Liste du personnel (une transaction, relue au moment d'écrire)
  const ref = db().doc("caisse_config/personnel");
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const liste = Array.isArray(snap.data()?.personnel) ? snap.data().personnel : [];
    const { personnel: propre, erreurs } = validerPersonnel(personnelAligne(liste, plan));
    if (erreurs.length) refus(erreurs.slice(0, 3).join(" "), "invalid-argument");
    tx.set(ref, { personnel: propre, source: "Alignée sur le planning", modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
  });
  // 2. Dossiers RH : site
  for (let i = 0; i < plan.salaries.length; i += 400) {
    const lot = db().batch();
    for (const x of plan.salaries.slice(i, i + 400)) {
      lot.update(db().doc(`rh_salaries/${x.matricule}`), { site: x.apres, majLe: now,
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Site aligné sur le ${source} : ${x.avant || "—"} → ${x.apres}${x.date ? ` (relevé du ${x.date})` : ""}` }) });
    }
    await lot.commit();
  }
  // 3. Dossiers RH des personnes ajoutées
  const crees = plan.aAjouter.length ? await creerFichesManquantes(u) : 0;
  await auditer(u, "alignement_planning", "rh_salaries", { ...resume, crees });
  return { ok: true, mode, plan, resume, crees };
}

/**
 * Numéros de téléphone connus recopiés dans les dossiers RH (v421, Mme SOULAMA du 13/12/2026) et dans la liste du
 * personnel : seulement là où il n'y a pas encore de numéro (shared/rh/telephones.js). Mode « apercu » : rien n'est écrit.
 */
export async function completerTelephones(u, mode = "apercu") {
  const depuis = Date.now() - 400 * 864e5;
  const [salaries, perso, demandes] = await Promise.all([
    db().collection("rh_salaries").get().then((q) => q.docs.map((d) => ({ matricule: d.id, ...d.data() }))),
    db().doc("caisse_config/personnel").get(),
    db().collection("demandes").where("createdAt", ">=", depuis).select("lignes", "groupe", "createdAt", "statut").get().then((q) => q.docs.map((d) => d.data())),
  ]);
  const personnel = Array.isArray(perso.data()?.personnel) ? perso.data().personnel : [];
  const plan = telephonesConnus({ salaries, personnel, demandes });
  const resume = { dossiers: plan.salaries.length, personnel: plan.personnel.length, sansNumero: salaries.filter((s) => s.statut !== "sorti" && !telValide(s.telephone)).length - plan.salaries.length, numerosPartages: plan.partages.length };
  if (mode !== "appliquer" || (!plan.salaries.length && !plan.personnel.length)) return { ok: true, mode, plan, resume };
  const now = Date.now();
  for (let i = 0; i < plan.salaries.length; i += 400) {
    const lot = db().batch();
    for (const x of plan.salaries.slice(i, i + 400)) {
      lot.update(db().doc(`rh_salaries/${x.matricule}`), { telephone: x.telephone, telephoneMajLe: now, majLe: now,
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Téléphone ajouté : ${x.telephone} (${x.source})` }) });
    }
    await lot.commit();
  }
  if (plan.personnel.length) {
    const ref = db().doc("caisse_config/personnel");
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const liste = Array.isArray(snap.data()?.personnel) ? snap.data().personnel : [];
      const tels = new Map(plan.personnel.map((x) => [x.nom, x.telephone]));
      const suite = liste.map((p) => (!p.telephone && tels.has(p.nom) ? { ...p, telephone: tels.get(p.nom) } : p));
      const { personnel: propre, erreurs } = validerPersonnel(suite);
      if (erreurs.length) refus(erreurs.slice(0, 3).join(" "), "invalid-argument");
      tx.set(ref, { personnel: propre, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    });
  }
  await auditer(u, "telephones_completes", "rh_salaries", resume);
  return { ok: true, mode, plan, resume };
}
async function completerTelephonesRH(request) {
  const { u } = await gestionnaire(request);
  return completerTelephones(u, request.data?.mode === "appliquer" ? "appliquer" : "apercu");
}

/**
 * Chaque jour (12/12/2026) : « ce sont les superviseurs qui feront rentrer les données et son fichier sera aligné » ;
 * seulement une fois les entrées RH actives.
 */
const ALIGNEMENT_AUTO = { uid: "systeme", nom: "Alignement automatique" };
export async function tournerAlignementRh() {
  const cfg = (await db().doc("planning_config/config").get()).data();
  // Téléphones connus (v421) : chaque jour, même avant les entrées RH ; jamais bloquant pour l'alignement
  const tel = await completerTelephones(ALIGNEMENT_AUTO, "appliquer").then((r) => r.resume).catch((e) => ({ erreur: e.message }));
  if (!(Number(cfg?.entreesRH?.depuis) > 0)) return { ok: true, actif: false, telephones: tel };
  const r = await alignerFichierRh(ALIGNEMENT_AUTO, "appliquer");
  return { ...r, resume: { ...(r.resume || {}), telephones: tel } };
}
export const alignementRhQuotidien = onSchedule({ schedule: "every day 05:30", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 },
  () => tournerAlignementRh().then((r) => console.log("Alignement RH :", JSON.stringify(r.resume || r))));


// ---------------------------------------------------------------- Jours travaillés (13/12/2026)
/**
 * Nombre de jours travaillés d'un salarié, chauffeur ou opérateur sur les 12 derniers mois (pointage et planning du Drive ;
 * logique : shared/jours-travailles.js), avec le détail jour par jour. `matricule` (dossier RH) ou `nom` (planning) ;
 * sans l'un ni l'autre : soi-même. Lecture : la personne elle-même, les gestionnaires RH, les gestionnaires du planning,
 * la Direction, la RAF et le support.
 */
async function joursTravaillesPersonne(request) {
  const u = utilisateur(request);
  const matricule = texte(request.data?.matricule, 20);
  const nomDemande = texte(request.data?.nom, 120);
  let nom = u.nom; let uid = u.uid; let autres = [];
  if (matricule) {
    const f = await db().doc(`rh_salaries/${matricule}`).get();
    if (!f.exists) refus("Salarié introuvable.", "not-found");
    const s = f.data();
    nom = s.nom; uid = s.uid || null; autres = s.autresNoms || [];
    if (uid) { const c = (await db().doc(`utilisateurs/${uid}`).get()).data(); if (c?.nom) autres.push(c.nom); }
  } else if (nomDemande) { nom = nomDemande; uid = null; }
  const soi = uid === u.uid || cleSansOrdre(nom) === cleSansOrdre(u.nom);
  if (!soi) {
    const [cfgRh, cfgPlanning] = await Promise.all([lireConfig(), db().doc("planning_config/config").get().then((d) => d.data())]);
    const ok = u.support || ["DG", "RAF"].includes(u.roleCaisse) || gereDossiers(u, cfgRh) || estGestionnairePlanning(u, cfgPlanning);
    if (!ok) refus("Les jours travaillés d'une autre personne sont réservés à la RH, au planning et à la Direction.", "permission-denied");
  }
  const jour = aujourdhui();
  const depuis = debutFenetre(jour);
  const noms = [...new Set([nom, ...autres].filter(Boolean))];
  const motsCherches = new Set(noms.map(cleSansOrdre));
  // Fiches du planning de la personne (nom dans n'importe quel ordre des mots)
  const fiches = (await db().collection("planning").get()).docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((f) => motsCherches.has(cleSansOrdre(f.nom)));
  const cles = [...new Set([...noms.map(clePlanning), ...fiches.map((f) => f.cle || f.id)].filter(Boolean))].slice(0, 30);
  const lignes = cles.length ? (await db().collection("planning_lignes").where("cle", "in", cles).get()).docs.map((d) => d.data())
    .filter((l) => String(l.mois) >= depuis.slice(0, 7)) : [];
  const nomsPointage = [...new Set([...noms, ...fiches.map((f) => f.nom)].filter(Boolean))].slice(0, 30);
  const [parUid, parNom] = await Promise.all([
    uid ? db().collection("pointage_jours").where("uid", "==", uid).get().then((q) => q.docs.map((d) => d.data())) : [],
    db().collection("pointage_jours").where("nom", "in", nomsPointage).get().then((q) => q.docs.map((d) => d.data())),
  ]);
  const pointages = [...new Map([...parUid, ...parNom].map((p) => [`${p.date}_${p.cle}`, p])).values()];
  const cases = casesDesLignes(lignes);
  const r = joursPersonne({ cases, pointages, depuis, aujourdhui: jour });
  // Journal jour par jour d'un mois (16/12/2026) : mois demandé dans la fenêtre des 12 mois, sinon le mois en cours
  const moisDemande = /^\d{4}-\d{2}$/.test(String(request.data?.mois || "")) ? request.data.mois : jour.slice(0, 7);
  const mois = moisDemande > jour.slice(0, 7) || moisDemande < depuis.slice(0, 7) ? jour.slice(0, 7) : moisDemande;
  const conges = (await db().collection("rh_conges").where("agent", "in", noms.slice(0, 30)).get()).docs.map((d) => d.data()).filter(congeDansLePointage);
  const journal = journalDuMois({ cases, pointages, conges, mois, aujourdhui: jour });
  return { ok: true, nom, depuis, aujourdhui: jour, jours: r.jours.slice(0, 400), prevus: r.prevus.length, total: totauxJours(r.jours).total,
    ceMois: joursDuMois(r.jours, jour.slice(0, 7)), journal };
}

/**
 * Jours travaillés sur jours dus de tout le personnel, sur une période (Mme SOULAMA, 16/12/2026 : « consulter dans RH le
 * nombre de jours travaillés sur le nombre de jours qu'il aurait dû travailler sur cette période ; extraire tous les jours
 * travaillés »). 62 jours au plus. Lecture : RH, Direction, RAF, support, gestionnaires du planning.
 */
async function joursTravaillesPeriodeRH(request) {
  const u = utilisateur(request);
  const [cfgRh, cfgPlanning] = await Promise.all([lireConfig(), db().doc("planning_config/config").get().then((d) => d.data())]);
  if (!(u.support || ["DG", "RAF"].includes(u.roleCaisse) || gereDossiers(u, cfgRh) || estGestionnairePlanning(u, cfgPlanning))) {
    refus("Réservé à la RH, au planning et à la Direction.", "permission-denied");
  }
  const jour = aujourdhui();
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
  let fin = dateOk(request.data?.fin) ? request.data.fin : jour;
  if (fin > jour) fin = jour;
  const debut = dateOk(request.data?.debut) ? request.data.debut : `${fin.slice(0, 7)}-01`;
  if (debut > fin) refus("Période inversée.", "invalid-argument");
  const nb = Math.round((Date.parse(`${fin}T12:00:00Z`) - Date.parse(`${debut}T12:00:00Z`)) / 86400000) + 1;
  if (nb > MAX_JOURS_PERIODE) refus(`Choisissez une période de ${MAX_JOURS_PERIODE} jours au plus.`, "invalid-argument");
  await lireSitesConfig();
  const mois = [];
  for (let m = debut.slice(0, 7); m <= fin.slice(0, 7);) { mois.push(m); const [a, b] = m.split("-").map(Number); m = b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, "0")}`; }
  const [personnel, pointages, lignes, fiches, conges] = await Promise.all([
    db().doc("caisse_config/personnel").get().then((d) => d.data()?.personnel || []),
    db().collection("pointage_jours").where("date", ">=", debut).where("date", "<=", fin).get().then((q) => q.docs.map((d) => d.data())),
    db().collection("planning_lignes").where("mois", "in", mois.slice(0, 10)).get().then((q) => q.docs.map((d) => d.data())),
    db().collection("planning").get().then((q) => q.docs.map((d) => d.data())),
    db().collection("rh_conges").get().then((q) => q.docs.map((d) => d.data())),
  ]);
  const retenus = conges.filter(congeDansLePointage);
  const cases = casesDesLignes(lignes).filter((x) => x.date >= debut && x.date <= fin).map((x) => ({ ...x, s: x.s ? siteActuel(x.s) : "" }));
  const r = joursPeriode({
    personnel, pointages: pointages.map((p) => ({ ...p, site: siteActuel(p.site) })), cases, fiches, conges: retenus, debut, fin, aujourdhui: jour,
  });
  return { ok: true, debut, fin, aujourdhui: jour, lignes: r.lignes };
}

/**
 * Comportement au volant d'un salarié (19/12/2026, réponse « Oui » de Mme SOULAMA) : observations de l'agent de suivi des
 * convois aux caméras intérieures (Suivi des convois), retrouvées par le nom (mots dans n'importe quel ordre, autres noms
 * de la fiche et nom du compte compris). Lecture : la personne elle-même, la RH, le planning, la Direction, la RAF.
 */
async function comportementSalarieRH(request) {
  const u = utilisateur(request);
  const matricule = texte(request.data?.matricule, 20);
  let nom = u.nom; let uid = u.uid; let autres = [];
  if (matricule) {
    const f = await db().doc(`rh_salaries/${matricule}`).get();
    if (!f.exists) refus("Salarié introuvable.", "not-found");
    const s = f.data();
    nom = s.nom; uid = s.uid || null; autres = s.autresNoms || [];
    if (uid) { const c = (await db().doc(`utilisateurs/${uid}`).get()).data(); if (c?.nom) autres.push(c.nom); }
  }
  const soi = uid === u.uid || cleSansOrdre(nom) === cleSansOrdre(u.nom);
  if (!soi) {
    const [cfgRh, cfgPlanning] = await Promise.all([lireConfig(), db().doc("planning_config/config").get().then((d) => d.data())]);
    const ok = u.support || ["DG", "RAF"].includes(u.roleCaisse) || gereDossiers(u, cfgRh) || estGestionnairePlanning(u, cfgPlanning);
    if (!ok) refus("Le comportement au volant d'une autre personne est réservé à la RH, au planning et à la Direction.", "permission-denied");
  }
  const evts = (await db().collection("suivi_evenements").where("type", "==", "comportement").get()).docs.map((d) => d.data());
  const noms = [...new Set([nom, ...autres].filter(Boolean))];
  const ids = [...new Set(evts.map((e) => e.mission).filter(Boolean))].slice(0, 100);
  const missions = (await Promise.all(ids.map((id) => db().doc(`suivi_missions/${id}`).get().catch(() => null))))
    .filter((d) => d?.exists).map((d) => ({ ...d.data(), id: d.id }));
  return { nom, bilan: comportementPersonne(evts, missions, noms) };
}


/**
 * Chiffre d'affaires estimé d'un salarié (Mme SOULAMA, 20/12/2026 : « le faire aussi pour les salariés dans leur dossier,
 * mais visible que par Adama et moi ») : CA de chaque véhicule qu'il a conduit, le jour où il l'a conduit (pointage avec
 * camion, convoi comme conducteur), partagé entre les chauffeurs du même véhicule ce jour-là. 12 derniers mois.
 * Réservé au rôle Direction (M. et Mme SOULAMA), jamais au compte support. Logique : shared/flotte/chiffre-affaires.js.
 */
const CHAMPS_CA = ["date", "nom", "cle", "uid", "situation", "etat", "details", "soir.changement", "second"];
const allege = (q) => (typeof q.select === "function" ? q.select(...CHAMPS_CA) : q);
async function chiffreAffairesSalarie(request) {
  const u = utilisateur(request);
  if (!voitCaSalarie(u)) refus(MESSAGE_CA_SALARIE, "permission-denied");
  const matricule = texte(request.data?.matricule, 20);
  if (!matricule) refus("Salarié non précisé.");
  const f = await db().doc(`rh_salaries/${matricule}`).get();
  if (!f.exists) refus("Salarié introuvable.", "not-found");
  const s = f.data();
  const autres = [...(s.autresNoms || [])];
  if (s.uid) { const c = (await db().doc(`utilisateurs/${s.uid}`).get()).data(); if (c?.nom) autres.push(c.nom); }
  const noms = [...new Set([s.nom, ...autres].filter(Boolean))].slice(0, 30);
  const jour = aujourdhui();
  const depuis = debutFenetre(jour);
  const [parUid, parNom, convois, regDoc, cfgDoc] = await Promise.all([
    s.uid ? allege(db().collection("pointage_jours").where("uid", "==", s.uid)).get().then((q) => q.docs.map((d) => d.data())) : [],
    allege(db().collection("pointage_jours").where("nom", "in", noms)).get().then((q) => q.docs.map((d) => d.data())),
    db().collection("ops_convois").where("departAt", ">=", Date.parse(`${depuis}T00:00:00Z`)).get().then((q) => q.docs.map((d) => d.data())),
    db().doc("mnt_config/parc").get().then((d) => d.data() || {}),
    db().doc("ops_config/config").get().then((d) => d.data()),
  ]);
  const journees = [...new Map([...parUid, ...parNom].filter((p) => p.date >= depuis).map((p) => [`${p.date}_${p.cle}`, p])).values()];
  const flotte = fusionnerRegistre(regDoc.fiches || {}).map((e) => ({ nom: String(e.id).toUpperCase(), cle: plateKey(e.id), alias: (e.alias || []).map(plateKey), famille: e.famille || "" }));
  // Autres chauffeurs des mêmes véhicules les mêmes jours (pour partager le CA)
  const vehicules = [...new Set(conduitesPersonne({ journees, convois, noms }).map((c) => c.vehicule))].slice(0, 30);
  const tous = [];
  for (let i = 0; i < vehicules.length; i += 10) {
    const lot = vehicules.slice(i, i + 10);
    for (const champ of ["details.vehicule", "soir.changement.vehicule"]) {
      const q = await allege(db().collection("pointage_jours").where(champ, "in", lot)).get();
      q.docs.forEach((d) => { const x = d.data(); if (x.date >= depuis) tous.push(x); });
    }
  }
  const autresJours = [...new Map(tous.map((p) => [`${p.date}_${p.cle}`, p])).values()].filter((p) => !journees.some((j) => j.date === p.date && j.cle === p.cle));
  const ca = caPersonne({ journees, tous: autresJours, convois, noms, flotte, cfg: fusionnerConfigOps(cfgDoc), depuis, aujourdhui: jour, drive: donneesDrive().ca });
  return { ok: true, nom: s.nom, depuis, aujourdhui: jour, ...ca, lignes: ca.lignes.slice(0, 400), nonChiffres: ca.nonChiffres.slice(0, 200) };
}

export const COMMANDES_RH_DOSSIERS = {
  chiffreAffairesSalarie, historiqueSalarieRH, joursTravaillesPersonne, comportementSalarieRH, joursTravaillesPeriodeRH, alignerRhSurPlanning, completerTelephonesRH,
  initialiserSalariesRH, creerSalarieRH, modifierSalarieRH, sortieSalarieRH, reintegrerSalarieRH, fusionnerDossiersRH, deposerPieceRH, verifierPieceRH, archiverPieceRH, ouvrirPieceRH, voirNumeroRH,
  enregistrerReferentielRH, tracerExportRH, acquitterAlerteRH, importerContratsRH, enregistrerContratRH, marquerCommunautairesRH,
};
export { GROUPES_RH };
