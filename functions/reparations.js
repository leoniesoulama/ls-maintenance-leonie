// =============================================================
// Camions du jour et « Réparé » (Mme SOULAMA, 16/12/2026).
// - vehiculesSurSites : les camions et engins présents sur chaque site ce jour-là, avec la même règle que l'accueil des
//   Opérations (preuve du jour : pointage d'un chauffeur, convoi, annonce ou clôture du superviseur, immobilisation ;
//   une affectation seule ne compte pas). Utilisé par le module Flotte et le tableau de bord de la Maintenance.
// - declarerRepare : un maintenancier déclare le camion réparé (ce qui a été fait) ; la panne est close, le camion
//   redevient opérationnel, les Opérations du site et la Direction sont prévenues, et le chauffeur aussi : il peut
//   reprendre le travail. Logique : shared/maintenance/reparation.js.
// =============================================================
import { oublierReparationsBloquantes } from "./reparations-blocage.js";
import { validateursDuSite } from "./shared/pointage/validateurs.js";
import { VALIDEUR_HSE } from "./shared/caisse/circuit.js";
import { lireExternes, nomsNonEnregistres, noterPrestationsExternes, enregistrerIntervenantExterne } from "./intervenants-externes.js";
import { SPECIALITE_AUTRE } from "./shared/maintenance/intervenants-externes.js";
import { nettoyerCategoriePanne, manquesCategoriePanne, messageCategoriePanne } from "./shared/maintenance/categories-pannes.js";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { indicateursAccueilOps } from "./shared/operations/indicateurs-accueil.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { cleMateriel, jourDe } from "./shared/maintenance/etats.js";
import { etapeCycle, intervenantsDe } from "./shared/maintenance/cycle.js";
import {
  peutDeclarerRepare, MESSAGE_REPARE_RESERVE, controlerRepare, chauffeursDeLaPanne, estOuverte, messageRepare,
  peutAffecterPanne, MESSAGE_AFFECTER_RESERVE, controlerFermeture, nettoyerReparateurs, dateReparation, texteReparation,
  reparationsPourPointage, controlerReponsesChauffeur, appliquerReponseReparation,
  hseDemandePour, rolesPourReparation, heuresRestantesSuperviseur, DELAI_SUPERVISEUR_H, DEBUT_BLOCAGE_REPARATION, ROLES_REPARATION,
  ETATS_BLOQUANTS, messageCamionEnPanne, panneAnnoncee, MOTIF_PANNE_ANNONCE, ETATS_PANNE_TOLERES, messagePanneConduite, alertePanneConduite,
} from "./shared/maintenance/reparation.js";
import { peutEcrireSur, HORS_SITE } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { horloge } from "./shared/pointage/index.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { libellePoints, pointsDuTicket } from "./shared/pointage/securite.js";
import { lireCamionsJour } from "./clotures.js";
import { lireImmobilisations, lireAnalyseImmobilisations, oublierImmobilisations } from "./immobilisations.js";
import { changerEtat } from "./maintenance-parc.js";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { montageTx } from "./maintenance-pieces.js";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { texteIntervention } from "./shared/maintenance/intervention.js";
import { estEncadrementVehicule } from "./shared/maintenance/vehicules-service.js";
import { personnesOps } from "./shared/operations/index.js";
import { syncAvecDemande } from "./shared/maintenance/suivi-pieces.js";
import { peutCloturer } from "./shared/maintenance/pieces.js";
import { encadrementRefuse, estEncadrement } from "./reparateurs-encadrement.js";
import { MESSAGE_FERMETURE_SANS_REPARATEUR } from "./shared/maintenance/reparateurs-autorises.js";
import { nettoyerPiecesFermeture, controlerPiecesFermeture, lignesProposees, recuNonPose, textePiecesFermeture, libelleNouvelle } from "./shared/maintenance/pieces-fermeture.js";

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
  const [jours, convois, actives, parc, camionsJour, immobilisations, bonsTravail] = await Promise.all([
    db().collection("pointage_jours").where("date", "==", date).get().then((s) => s.docs.map((d) => d.data())),
    db().collection("ops_convois").where("date", "==", date).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    db().collection("ops_affectations").where("type", "==", "vehicule").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))),
    lireCamionsJour(date).catch(() => null),
    lireImmobilisations(aujourdhui).catch(() => null),
    // Bons de travail du jour (21/12/2026) : un bon attendu = le camion a travaillé
    db().collection("bons").where("date", "==", date).get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => null),
  ]);
  const r = indicateursAccueilOps({ site: "", date, aujourdhui, actives, personnes: [], jours, parc, convois, alertes: [], immobilisations, camionsJour, bonsTravail });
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
const msTs = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || 0;

/**
 * Affecter un ou plusieurs maintenanciers à une panne ouverte (Loïc, la Maintenance, la Direction ; 21/12/2026).
 * { entreeId, intervenants: [noms] } — remplace la liste. Le cycle du ticket et la notification aux maintenanciers
 * suivent par le déclencheur de la Maintenance (suivreTicket).
 */
async function affecterPanne(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutAffecterPanne(u, cfg)) refus(MESSAGE_AFFECTER_RESERVE, "permission-denied");
  const v = request.data || {};
  const intervenants = (Array.isArray(v.intervenants) ? v.intervenants : []).map((n) => texte(n, 120)).filter(Boolean).slice(0, 10);
  if (!intervenants.length) refus("Choisissez au moins un maintenancier.");
  // Un superviseur ne se déclare jamais maintenancier (26/12/2026)
  const refusEnc = await encadrementRefuse(intervenants);
  if (refusEnc) refus(refusEnc);
  const ref = db().doc(`entries/${texte(v.entreeId, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Panne introuvable.", "not-found");
  const e = s.data();
  if (!estOuverte({ id: s.id, ...e }) && !(e.type === "panne" && e.statut !== "termine")) refus("Cette panne est déjà fermée.");
  // Intervenant externe (28/12/2026) : un nom inconnu doit d'abord être enregistré (nom, spécialité, région)
  { const r = await nomsNonEnregistres(intervenants, { deja: Array.isArray(e.ot_intervenants) ? e.ot_intervenants : [] }); if (r) refus(r); }
  const ctxPrest = { panne: s.id, camion: e.camion || "", site: e.site || "" };
  // Bon d'intervention (22/12/2026) : le temps prévu (minutes) est donné avec le maintenancier ; une ancienne version de
  // l'application qui ne l'envoie pas garde l'attribution d'avant, sauf si la panne a déjà son bon (temps alors exigé)
  const dureeMin = Number(v.dureeMin);
  const avecBon = "dureeMin" in v || (await db().doc(`mnt_bons/${s.id}`).get()).exists;
  if (avecBon) {
    const { attribuerBon } = await import("./bons-intervention.js");
    const b = await attribuerBon(s.id, { id: s.id, ...e }, { par: u.nom, parUid: u.uid, maintenanciers: intervenants, dureeMin });
    await ref.update({ ot_intervenants: [...new Set(intervenants)], affecte_par: u.nom, affecte_le: Date.now(), maj_par: u.nom });
    await noterPrestationsExternes(intervenants, ctxPrest);
    return { ok: true, intervenants: b.attribution.maintenanciers, dureeMin: b.attribution.dureeMin, statut: b.statut, bon: b.num };
  }
  await ref.update({ ot_intervenants: [...new Set(intervenants)], affecte_par: u.nom, affecte_le: Date.now(), maj_par: u.nom });
  await noterPrestationsExternes(intervenants, ctxPrest);
  return { ok: true, intervenants: [...new Set(intervenants)].map((n) => n.split(" (")[0]) };
}

/**
 * « Réparé » : { entreeId } pour un ticket de panne, ou { immat, chauffeurs } pour un camion vu seulement au pointage.
 * note = ce qui a été fait. Fermeture (21/12/2026) : reparateurs (qui a réparé), date (réparation définitive), complete
 * (toute la panne réparée ?) ; si non : reste (ce qui reste à faire) et roule (le camion travaille en attendant).
 * Sans ces champs (anciennes versions de l'application) : réparé par l'auteur, maintenant, réparation complète.
 */
async function declarerRepare(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutDeclarerRepare(u, cfg)) refus(MESSAGE_REPARE_RESERVE, "permission-denied");
  const v = request.data || {};
  const note = texte(v.note, 250);
  const erreur = controlerRepare({ note });
  if (erreur) refus(erreur);
  const maintenant = Date.now();
  const reparateurs = v.reparateurs ? nettoyerReparateurs(v.reparateurs) : [u.nom].filter(Boolean);
  // Un superviseur ne se déclare jamais maintenancier (26/12/2026) : ni comme réparateur choisi, ni par défaut
  if (!v.reparateurs && (await estEncadrement(u.nom))) refus(MESSAGE_FERMETURE_SANS_REPARATEUR);
  { const r = await encadrementRefuse(reparateurs); if (r) refus(r); }
  // Intervenant externe (28/12/2026) : un nom inconnu doit d'abord être enregistré
  if (v.reparateurs) {
    const eDeja = v.entreeId ? (await db().doc(`entries/${texte(v.entreeId, 80)}`).get().catch(() => null))?.data?.() : null;
    const r = await nomsNonEnregistres(reparateurs, { deja: eDeja ? intervenantsDe(eDeja) : [] });
    if (r) refus(r);
  }
  const complete = v.complete === false ? false : true;
  const reste = texte(v.reste, 250);
  const roule = v.roule === true;
  const dateRep = v.date ? dateReparation(v.date) : maintenant;
  if (v.reparateurs || v.date || v.complete === false) {
    const e2 = controlerFermeture({ note, reparateurs, date: dateRep, complete, reste, roule: complete ? undefined : (v.roule === true || v.roule === false ? v.roule : undefined) }, { maintenant });
    if (e2) refus(e2);
  }
  const at = maintenant;
  const par = { uid: u.uid, nom: u.nom };
  const fiche = { reparateurs, date: dateRep, complete, ...(complete ? {} : { reste, roule }) };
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
    const debut = msTs(entree.ts);
    if (debut && dateRep < debut - 60000) refus("La date de la réparation ne peut pas être avant la déclaration de la panne.");
  }
  if (!cleMateriel(immat)) refus("Camion manquant.");
  if (!complete && !entree) refus("Une réparation partielle se note sur la fiche de la panne.");
  // v563 : classement de la panne (système, sous-système, organe, cause) ; obligatoire pour fermer entièrement une panne
  // (une ancienne version de l'application, qui ne l'envoie pas, passe encore)
  let classement = null;
  if (entree && v.classement && typeof v.classement === "object") {
    classement = nettoyerCategoriePanne({ ...entree, ...v.classement });
    delete classement.diag_symptome;
    if (complete) {
      const manques = manquesCategoriePanne(classement, "fermeture");
      if (manques.length) refus(messageCategoriePanne(manques));
    }
  }
  // Pièces (21/12/2026) : posée ou remise en stock, et ce que devient l'ancienne ; contrôlées avant toute écriture
  let piecesFiche = null;
  if (v.pieces !== undefined) {
    piecesFiche = nettoyerPiecesFermeture(v.pieces);
    const demandes = entree ? await demandesDeLaPanne(entree.id) : [];
    const disponibles = Object.fromEntries(lignesProposees(demandes).map((l) => [`${l.pdr}#${l.index}`, l.reste]));
    const pb = controlerPiecesFermeture(piecesFiche, { complete, disponibles });
    if (pb) refus(pb);
    piecesFiche = { achat: piecesFiche.achat, pieces: await appliquerPieces({ u, entree, immat, pieces: piecesFiche, fiche, at }), at, par: { uid: u.uid, nom: u.nom } };
  }
  if (!complete) {
    if (classement && Object.keys(classement).length) await db().doc(`entries/${entree.id}`).update(classement);
    return reparationPartielle({ u, cfg, entree, immat, note, fiche, at, pieces: piecesFiche });
  }
  // Le camion : remis en service, sauf si une autre panne est encore ouverte sur lui
  const m = (await db().doc(`mnt_parc/${cleMateriel(immat)}`).get()).data();
  const autrePanne = m?.panneActive && (!entree || m.panneActive !== entree.id);
  let etat = m?.etat || null;
  if (!autrePanne) {
    const r = await changerEtat(immat, { repare: { par, at, note }, site: m?.site || entree?.site || null, panneActive: null, panneRoulante: null });
    etat = r.apres.etat;
  }
  if (entree) {
    const t = entree.ts;
    const debut = (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || at;
    const deja = new Set(intervenantsDe(entree).map(cleSansOrdre));
    const ajouts = reparateurs.filter((n) => !deja.has(cleSansOrdre(n)));
    await db().doc(`entries/${entree.id}`).update({
      statut: "termine", closed_at: new Date(dateRep).toISOString(), closed_by: u.nom, resolution_note: note, duration_ms: Math.max(0, dateRep - debut),
      repare: { par, at, note, ...fiche }, reparateurs, ...(piecesFiche ? { pieces_fermeture: piecesFiche } : {}), ...(classement || {}),
      ...(classement && classement.diag_composant ? { diagnostic_a_completer: false } : {}),
      ...(ajouts.length ? { ot_intervenants: [...(Array.isArray(entree.ot_intervenants) ? entree.ot_intervenants : []), ...ajouts] } : {}),
      cycle: FieldValue.arrayUnion(etapeCycle("reparation", { at, par, note: `${texteReparation(fiche)} : ${note}${piecesFiche ? `. Pièces : ${textePiecesFermeture(piecesFiche)}` : ""}` }), ...(autrePanne ? [] : [etapeCycle("cloture", { at: at + 1000, par, note: "Remis en service : déclaré réparé" })])),
    });
    await noterPrestationsExternes(reparateurs, { panne: entree.id, camion: entree.camion || immat, site: entree.site || "" });
  }
  await db().collection("mnt_activite").doc(`repare_${cleMateriel(immat)}_${at}`).set({ site: m?.site || entree?.site || "Non affecté", nature: "mise_a_jour", materiel: cleMateriel(immat), at, cle: `repare_${cleMateriel(immat)}_${at}`, par });
  // Confirmation demandée (16/12/2026) : au superviseur du site et au responsable des opérations, et au chauffeur (au pointage)
  const site = siteActuel(m?.site || entree?.site || "") || m?.site || entree?.site || "";
  let reparation = null;
  // 30/12/2026 : superviseur attendu du site (valideur titulaire du pointage, sinon superviseurs des Opérations cochés pour
  // ce site) : 72 h pour répondre, sinon sa ration est bloquée ; M. ANKRA (HSE) confirme aussi à Tongon et Fonondara
  const attendus = autrePanne ? [] : await superviseursAttendus(cfg, site, u.uid);
  const hseDemande = !autrePanne && hseDemandePour(site);
  if (!autrePanne) {
    reparation = { superviseursAttendus: attendus, superviseursCles: attendus.map((x) => cleSansOrdre(x.nom)).filter(Boolean), hseDemande, hse: null, id: `${cleMateriel(immat)}_${at}`, cle: cleMateriel(immat), immat, site, entreeId: entree?.id || null, numero: entree?.ticket_numero || entree?.ot_numero || "",
      panne: entree?.description || "", par, at, note, ...fiche, roulante: entree?.roule === true, freinage: !!entree?.freinage, ...(entree?.freinage ? { points: pointsDuTicket(entree.freinage) } : {}), chauffeurs: chauffeurs.noms, chauffeursUids: chauffeurs.uids, chauffeursCles: chauffeurs.noms.map(cleSansOrdre),
      statut: "a_confirmer", superviseur: null, chauffeur: null, ...(piecesFiche ? { pieces: piecesFiche } : {}) };
    await db().doc(`mnt_reparations/${reparation.id}`).set(reparation);
    await db().doc(`mnt_parc/${cleMateriel(immat)}`).set({ reparationAConfirmer: reparation.id }, { merge: true });
  }
  const uids = [...new Set([...chauffeurs.uids, ...(await uidsDesNoms(chauffeurs.noms))])].filter((x) => x !== u.uid);
  const msg = messageRepare(immat, reparateurs.join(", ") || u.nom, note);
  if (!autrePanne) {
    oublierReparationsBloquantes();
    await prevenir(uids, { titre: `🔧 ${immat} déclaré réparé : confirmez (oui ou non)`,
      corps: couperAuMot(`${msg.corps} Confirmez maintenant s'il est bien réparé. Tant que vous n'avez pas répondu, votre ration ne peut pas être demandée.`, 300),
      tag: `repare-${cleMateriel(immat)}-${jourDe(at)}` }, URL_CONFIRMER).catch(() => 0);
    await prevenir([...attendus.map((x) => x.uid), ...superviseursEtResponsables(cfg, site)].filter((x) => x !== u.uid), {
      titre: `🔧 ${immat} déclaré réparé : à confirmer sous ${DELAI_SUPERVISEUR_H} h`,
      corps: couperAuMot(`${site || "Site ?"} · réparé par ${u.nom} : ${note}. Le superviseur du site a ${DELAI_SUPERVISEUR_H} heures pour confirmer ou infirmer, sinon sa ration est bloquée.`, 300),
      tag: `repare-conf-${reparation.id}` }, URL_CONFIRMER).catch(() => 0);
    if (hseDemande) {
      await prevenir((await uidsDesNoms([VALIDEUR_HSE])).filter((x) => x !== u.uid), { titre: `🦺 ${immat} déclaré réparé (${site}) : à confirmer`,
        corps: couperAuMot(`Réparé par ${u.nom} : ${note}. Confirmez s'il est bien réparé (oui ou non).`, 300), tag: `repare-hse-${reparation.id}` }, URL_CONFIRMER).catch(() => 0);
    }
  }
  return { ok: true, immat, etat, autrePanne: !!autrePanne, chauffeurs: chauffeurs.noms, prevenus: autrePanne ? 0 : uids.length, reparation: reparation?.id || null };
}

// ---------------------------------------------------------------- Pièces à la fermeture (21/12/2026)
const STATUTS_ACHAT = ["approuvee", "commandee", "en_livraison", "recue_partielle", "recue", "montee", "cloturee"];
/** Demandes d'achat de pièces liées à la panne (achat autorisé ou plus loin) */
async function demandesDeLaPanne(id) {
  const snap = await db().collection("mnt_demandes").where("lien", "==", id).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => STATUTS_ACHAT.includes(d.statut) && d.typeDemande !== "prestation");
}
/** Pièces proposées à la fermeture d'une panne (lignes des demandes d'achat encore à poser ou à ranger) */
async function piecesDeLaPanne(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutAffecterPanne(u, cfg)) refus(MESSAGE_AFFECTER_RESERVE, "permission-denied");
  const id = texte(request.data?.entreeId, 80);
  if (!id) return { lignes: [] };
  return { lignes: lignesProposees(await demandesDeLaPanne(id)) };
}
/**
 * Applique les pièces : pièce achetée posée et déjà reçue → montage dans la demande (sortie du stock du site, saisie
 * « pièce changée », pièce déposée) ; pas encore reçue → notée, la pose se confirmera dans le suivi des pièces ;
 * remise en stock → la ligne est rangée (plus de question « posée ? ») ; pièce du stock posée → saisie « pièce
 * changée » à valider (sortie de stock). Une erreur sur une demande ne bloque pas la fermeture : elle est notée.
 */
async function appliquerPieces({ u, entree, immat, pieces, fiche, at }) {
  if (!pieces?.achat) return [];
  const technicien = fiche.reparateurs?.[0] || u.nom;
  const ot = entree?.ticket_numero || entree?.ot_numero || "";
  const datePose = new Date(fiche.date || at).toISOString().slice(0, 10);
  const site = entree?.site || "";
  const resultat = pieces.pieces.map((p) => ({ ...p }));
  const parPdr = {};
  resultat.forEach((p) => { if (p.source === "demande") (parPdr[p.pdr] ||= []).push(p); });
  for (const [pdr, liste] of Object.entries(parPdr)) {
    const ref = db().doc(`mnt_demandes/${pdr}`);
    const sRef = db().doc(`mnt_suivi_pieces/${pdr}`);
    try {
      await db().runTransaction(async (tx) => {
        const suivi = await tx.get(sRef);
        const s = await tx.get(ref);
        const d = { id: pdr, ...s.data() };
        const montages = [];
        const stock = {};
        const pris = {};
        for (const p of liste) {
          const l = d.lignes?.[p.index] || {};
          if (p.nouvelle === "posee") {
            const libre = recuNonPose(l) - (pris[p.index] || 0);
            if (libre + 1e-9 >= p.qte) {
              montages.push({ index: p.index, qte: p.qte, technicien, ot, note: `Fermeture de la panne ${ot}`.trim(), pose: { immat, datePose, deposee: { etat: p.ancienne } } });
              pris[p.index] = (pris[p.index] || 0) + p.qte;
              p.fait = "Posée : sortie de la demande d'achat et du stock du site";
            } else p.fait = "Pas encore reçue dans la demande : la réception et la pose se confirment dans le suivi des pièces";
          } else if (p.nouvelle === "stock") {
            stock[p.index] = (stock[p.index] || 0) + p.qte;
            p.fait = (Number(l.recue) || 0) > (Number(l.montee) || 0) ? "Rangée dans le stock du site" : "Ira dans le stock du site à sa réception";
          } else p.fait = "À poser plus tard";
        }
        let fin = montages.length ? await montageTx(tx, { ref, id: pdr, u, montages, now: at }) : d;
        if (Object.keys(stock).length) {
          const lignes = fin.lignes.map((x, i) => (stock[i] ? { ...x, remisEnStock: (Number(x.remisEnStock) || 0) + stock[i] } : x));
          const toutFini = lignes.every((x) => x.montee + (x.abandonnee || 0) + (x.remisEnStock || 0) >= x.qte) && lignes.every((x) => (Number(x.recue) || 0) + (x.abandonnee || 0) >= x.qte);
          let statut = fin.statut;
          if (toutFini && ["recue", "recue_partielle", "montee"].includes(statut)) statut = "montee";
          const n = { ...fin, lignes, statut };
          if (statut === "montee" && peutCloturer(n)) n.statut = "cloturee";
          tx.update(ref, { lignes, statut: n.statut, ...(n.statut === "cloturee" ? { clotureeLe: at } : {}), majLe: at,
            histo: FieldValue.arrayUnion({ at: at + 50, par: { uid: u.uid, nom: u.nom }, action: `Remis en stock : ${Object.entries(stock).map(([i, q]) => `${q} × ${d.lignes?.[i]?.designation || "?"}`).join(", ")}`, note: `Fermeture de la panne ${ot}`.trim() }) });
          fin = n;
        }
        if (suivi.exists) {
          const sy = syncAvecDemande(suivi.data(), fin, u, at);
          if (sy) tx.set(sRef, sy);
        }
      });
      liste.forEach((p) => { p.rapprochee = !/^Pas encore reçue/.test(p.fait || ""); });
    } catch (er) {
      liste.forEach((p) => { p.rapprochee = false; p.fait = `Non enregistrée dans la demande : ${texte(er?.message, 150)}`; });
    }
  }
  // Pièce prise dans le stock du site et posée : saisie « pièce changée » à valider (sortie du stock comme d'habitude)
  for (const p of resultat.filter((x) => x.source === "stock")) {
    await db().collection("entries").add({ ts: Timestamp.fromMillis(at), type: "piece_changee", maintenancier: technicien, statut: "termine", site, camion: immat,
      piece: p.designation, quantite: p.qte, provenance: "stock", ancienne_piece: p.ancienne, ticket_lie: entree?.id || null, ot_numero: ot || null,
      origine: "fermeture_panne", description: `Posée à la fermeture de la panne ${ot}`.trim() + (p.note ? ` · ${p.note}` : ""), saisi_par: u.nom });
    p.fait = "Sortie du stock à valider (Contrôle)";
    p.rapprochee = true;
  }
  return resultat.map((p) => ({ ...p, libelle: libelleNouvelle(p.nouvelle) }));
}

/**
 * Corriger « qui a réparé » sur une panne déjà fermée (21/12/2026 : sur les anciennes pannes, c'est le nom de la
 * personne qui a fermé, souvent le superviseur, qui apparaissait). Maintenance, Loïc, Direction ; motif obligatoire.
 */
async function corrigerReparateurs(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const reparateurs = nettoyerReparateurs(request.data?.reparateurs);
  if (!reparateurs.length) refus("Indiquez qui a réparé (au moins un maintenancier).");
  { const r = await encadrementRefuse(reparateurs); if (r) refus(r); }
  const ref = db().doc(`entries/${texte(request.data?.entreeId, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Panne introuvable.", "not-found");
  const e = s.data();
  { const r = await nomsNonEnregistres(reparateurs, { deja: intervenantsDe(e) }); if (r) refus(r); }
  // La personne qui a fermé la panne (souvent le superviseur) indique elle-même le réparateur (21/12/2026)
  const auteurFermeture = !!u.nom && cleSansOrdre(String(e.closed_by || "").split(" (")[0]) === cleSansOrdre(u.nom);
  if (!peutAffecterPanne(u, cfg) && !auteurFermeture) refus("Le réparateur se corrige par la personne qui a fermé la panne, la Maintenance, Loïc ou la Direction.", "permission-denied");
  const motif = texte(request.data?.motif, 200) || (auteurFermeture ? "Réparateur indiqué par la personne qui a fermé la panne" : "");
  if (motif.length < 4) refus("Indiquez le motif de la correction.");
  if (!["panne", "accident"].includes(e.type) || (e.statut !== "termine" && !e.closed_at)) refus("Seule une panne fermée se corrige ici ; une panne ouverte se ferme avec « Fermer la panne ».");
  const at = Date.now();
  const avant = Array.isArray(e.reparateurs) && e.reparateurs.length ? e.reparateurs : (Array.isArray(e.repare?.reparateurs) ? e.repare.reparateurs : []);
  const deja = new Set(intervenantsDe(e).map(cleSansOrdre));
  const ajouts = reparateurs.filter((n) => !deja.has(cleSansOrdre(n)));
  const repare = e.repare && typeof e.repare === "object" ? { ...e.repare, reparateurs }
    : { reparateurs, date: msTs(e.closed_at) || null, complete: true, note: e.resolution_note || "", par: { uid: null, nom: String(e.closed_by || "").split(" (")[0] }, corrige: true };
  await ref.update({ reparateurs, repare, maj_par: u.nom,
    ...(ajouts.length ? { ot_intervenants: [...(Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []), ...ajouts] } : {}),
    corrections_reparateurs: FieldValue.arrayUnion({ at, par: { uid: u.uid, nom: u.nom }, avant, apres: reparateurs, motif }) });
  await noterPrestationsExternes(reparateurs, { panne: s.id, camion: e.camion || "", site: e.site || "" });
  return { ok: true, reparateurs };
}

// ---------------------------------------------------------------- Pannes fermées sans « qui a réparé » (21/12/2026)
// Mme SOULAMA : « demander aux personnes concernées, les superviseurs concernés, de corriger par notification ; ils
// devront corriger avec un menu déroulant ». Pannes fermées depuis JOURS_A_COMPLETER jours sans réparateur indiqué.
export const JOURS_A_COMPLETER = 120;
const CHAMPS_PANNE = ["type", "statut", "closed_at", "closed_by", "reparateurs", "repare", "ot_intervenants", "intervenant_pneu", "camion", "site", "description",
  "ticket_numero", "ot_numero", "ts", "doublon_de", "resolution_note", "types_depannage"];
async function lirePannesACompleter(now = Date.now()) {
  const q = db().collection("entries").where("type", "in", ["panne", "accident"]);
  const snap = await (typeof q.select === "function" ? q.select(...CHAMPS_PANNE) : q).get();
  const depuis = now - JOURS_A_COMPLETER * 86400000;
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => !e.doublon_de && (e.statut === "termine" || e.closed_at) && msTs(e.closed_at) >= depuis && texteIntervention(e).aCompleter)
    .sort((a, b) => msTs(b.closed_at) - msTs(a.closed_at));
}
const leger = (e) => ({ id: e.id, camion: e.camion || "", site: e.site || "", description: e.description || "", numero: e.ticket_numero || e.ot_numero || "",
  closed_at: e.closed_at || null, ferme_par: String(e.closed_by || "").split(" (")[0], travaux: e.resolution_note || "", depannage: Array.isArray(e.types_depannage) ? e.types_depannage : [] });
/** Maintenanciers à proposer (catégorie Maintenance de la liste du personnel, sans encadrement), avec le poste */
async function maintenanciersListe() {
  const p = (await db().doc("caisse_config/personnel").get()).data();
  return personnesOps(p?.personnel || [], []).filter((x) => /MAINT/i.test(x.categorie) && !estEncadrementVehicule(x))
    .map((x) => ({ nom: x.nom, poste: x.poste || "", site: "" })).sort((a, b) => a.nom.localeCompare(b.nom))
    .concat((await lireExternes()).map((x) => ({ nom: x.nom, poste: `Intervenant externe · ${x.specialite === SPECIALITE_AUTRE ? x.precision || "autre" : x.specialite}`,
      site: x.localisation || x.region || "" })));
}
/** Les pannes à compléter de la personne (celles qu'elle a fermées) ; toutes pour la Maintenance, Loïc et la Direction */
async function pannesSansReparateur(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const tout = peutAffecterPanne(u, cfg);
  const moi = cleSansOrdre(u.nom);
  const liste = (await lirePannesACompleter()).filter((e) => tout || (moi && cleSansOrdre(String(e.closed_by || "").split(" (")[0]) === moi));
  return { pannes: liste.slice(0, 300).map(leger), tout, maintenanciers: await maintenanciersListe() };
}
/**
 * Chaque heure, une fois par jour et par personne à partir de 7 h : la personne qui a fermé des pannes sans indiquer le
 * réparateur reçoit une notification jusqu'à ce que ce soit corrigé.
 */
export async function tournerReparateursACompleter(now = Date.now()) {
  const h = horloge(now);
  if (h.minutes < 7 * 60) return { envoyes: 0 };
  const ref = db().doc("config/reparateursACompleter");
  const etat = (await ref.get()).data() || {};
  const envois = { ...(etat.envois || {}) };
  const pannes = await lirePannesACompleter(now);
  const parNom = {};
  for (const e of pannes) { const n = String(e.closed_by || "").split(" (")[0].trim(); if (n) (parNom[cleSansOrdre(n)] ||= { nom: n, pannes: [] }).pannes.push(e); }
  const comptes = (await db().collection("utilisateurs").get()).docs.filter((x) => x.data().actif !== false);
  let envoyes = 0;
  for (const [cle, g] of Object.entries(parNom)) {
    const c = comptes.find((x) => cleSansOrdre(x.data().nom) === cle);
    if (!c || envois[c.id] === h.date) continue;
    const n = g.pannes.length;
    const camions = [...new Set(g.pannes.map((e) => String(e.camion || "").toUpperCase()).filter(Boolean))].slice(0, 6).join(", ");
    await prevenir([c.id], { titre: `🔧 ${n} panne${n > 1 ? "s" : ""} fermée${n > 1 ? "s" : ""} sans le nom du réparateur`,
      corps: couperAuMot(`Vous avez fermé ${n > 1 ? "ces pannes" : "cette panne"} (${camions}) sans indiquer quel maintenancier a réparé. Choisissez-le dans la liste : touchez ce message.`, 300),
      tag: `reparateurs-${h.date}` }, "/?module=reparateurs").catch(() => 0);
    envois[c.id] = h.date;
    envoyes++;
  }
  await ref.set({ envois, dernierPassage: now, aCompleter: pannes.length }, { merge: true });
  return { envoyes, pannes: pannes.length };
}
export const reparateursACompleter = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "512MiB" },
  async () => { await tournerReparateursACompleter(); await tournerRappelsReparations().catch((e) => console.error("Rappels des réparations :", e.message)); });

/** Réparation partielle : la panne reste ouverte ; le camion travaille en attendant ou reste immobilisé */
async function reparationPartielle({ u, cfg, entree, immat, note, fiche, at, pieces = null }) {
  const par = { uid: u.uid, nom: u.nom };
  const deja = new Set(intervenantsDe(entree).map(cleSansOrdre));
  const ajouts = fiche.reparateurs.filter((n) => !deja.has(cleSansOrdre(n)));
  const ligne = { at, par, note, ...fiche, ...(pieces ? { pieces } : {}) };
  const maj = {
    reparations_partielles: FieldValue.arrayUnion(ligne), maj_par: u.nom,
    ...(ajouts.length ? { ot_intervenants: [...(Array.isArray(entree.ot_intervenants) ? entree.ot_intervenants : []), ...ajouts], affecte_par: u.nom } : {}),
    cycle: FieldValue.arrayUnion(etapeCycle("intervention", { at, par, note: `${texteReparation(fiche)} : ${note}. Reste : ${fiche.reste}${pieces ? `. Pièces : ${textePiecesFermeture(pieces)}` : ""}` })),
  };
  const cle = cleMateriel(immat);
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  let etat = m?.etat || null;
  if (fiche.roule) {
    // Le camion peut travailler en attendant : panne roulante (le ticket reste ouvert, délai de 7 jours)
    if (entree.roule !== true) Object.assign(maj, { roule: true, roule_depuis: at });
    const autrePanne = m?.panneActive && m.panneActive !== entree.id && m.panneRoulante?.id !== m.panneActive;
    if (!autrePanne) {
      const r = await changerEtat(immat, { repare: { par, at, note: `Réparation partielle : ${note}`, source: "reparation_partielle" }, site: m?.site || entree.site || null,
        panneActive: entree.id, panneRoulante: { id: entree.id, depuis: at, motif: fiche.reste } });
      etat = r.apres.etat;
    }
  } else if (entree.roule === true) {
    maj.roule = false; // le déclencheur de la Maintenance immobilise le camion
  }
  await db().doc(`entries/${entree.id}`).update(maj);
  const site = siteActuel(m?.site || entree.site || "") || m?.site || entree.site || "";
  await prevenir([...superviseursEtResponsables(cfg, site), ...await uidsDirectionEtMaintenance(cfg)].filter((x) => x && x !== u.uid), {
    titre: `🔧 ${immat} : réparation partielle`,
    corps: couperAuMot(`${site || "Site ?"} · ${texteReparation(fiche)} : ${note}. Reste : ${fiche.reste}. ${fiche.roule ? "Le camion travaille en attendant." : "Le camion reste immobilisé."}`, 300),
    tag: `repare-partiel-${entree.id}-${at}` }, "/?vue=dispo").catch(() => 0);
  return { ok: true, partielle: true, immat, etat, roule: fiche.roule };
}

// ---------------------------------------------------------------- Confirmation de la réparation
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message, url = "/") {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url, tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Superviseurs du site (cochés pour ce site) et responsables des opérations */
const superviseursEtResponsables = (cfg, site) => [
  ...(cfg.superviseurs || []).filter((x) => (site === HORS_SITE ? x.horsSite : (x.sites || []).map((y) => siteActuel(y) || y).includes(site))).map((x) => x.uid),
  ...(cfg.responsables || []).map((x) => x.uid),
];
async function uidsDirectionEtMaintenance(cfg) {
  const s = await db().collection("utilisateurs").get();
  return [...s.docs.filter((d) => d.data().actif !== false && (d.data().roleCaisse === "DG" || d.data().roleCaisse === "TECH" || d.data().roleMaintenance === "responsable")).map((d) => d.id),
    ...(cfg.maintenance || []).map((x) => x.uid)];
}

export const URL_CONFIRMER = "/?module=reparations_conf";
/** Superviseur(s) attendu(s) du site : valideur(s) titulaire(s) du pointage, sinon superviseurs des Opérations cochés pour ce site */
async function superviseursAttendus(cfg, site, sauf = "") {
  const p = (await db().doc("pointage_config/config").get().catch(() => null))?.data?.() || {};
  let l = validateursDuSite(p, site).map((x) => ({ uid: x.uid, nom: x.nom || "" }));
  if (!l.length) l = (cfg.superviseurs || []).filter((x) => (site === HORS_SITE ? x.horsSite : (x.sites || []).map((y) => siteActuel(y) || y).includes(site))).map((x) => ({ uid: x.uid, nom: x.nom }));
  return l.filter((x) => x.uid && x.uid !== sauf).slice(0, 10);
}

/** Une réponse négative : le camion repasse en panne, la panne est rouverte, tout le monde est prévenu */
async function contester(r, cfg) {
  const roleNon = ["superviseur", "chauffeur", "hse"].find((k) => r[k]?.reponse === "non") || "chauffeur";
  const qui = r[roleNon];
  const role = roleNon === "superviseur" ? "le superviseur" : roleNon === "hse" ? "le HSE" : "le chauffeur";
  const motif = `Réparation contestée par ${role} ${qui.par?.nom || ""} : ${qui.motif}`;
  if (r.roulante && r.entreeId) {
    // Panne qui laisse travailler (freinage signalé au contrôle avant départ) : le camion n'est pas bloqué, le ticket revient
    await db().doc(`mnt_parc/${r.cle}`).set({ reparationAConfirmer: null, panneActive: r.entreeId,
      panneRoulante: { id: r.entreeId, depuis: qui.at, motif } }, { merge: true });
  } else {
    await changerEtat(r.immat, { etat: "panne", at: qui.at, motif, source: "reparation_contestee", sourceId: r.id, par: qui.par, site: r.site || null,
      ...(r.entreeId ? { panneActive: r.entreeId } : {}) }).catch((e) => console.error("Réparation contestée :", e.message));
    await db().doc(`mnt_parc/${r.cle}`).set({ reparationAConfirmer: null }, { merge: true });
  }
  if (r.entreeId) {
    await db().doc(`entries/${r.entreeId}`).update({ statut: "en_cours", closed_at: null, closed_by: null, duration_ms: null,
      ...(r.roulante ? { roule: true, ...(r.freinage ? { "freinage.suivi": FieldValue.arrayUnion({ at: qui.at, par: qui.par, reponse: "conteste", note: motif }) } : {}) } : {}),
      reouvertures: FieldValue.arrayUnion({ at: qui.at, par: qui.par, motif, reparation: r.id }),
      cycle: FieldValue.arrayUnion(etapeCycle("intervention", { at: qui.at, par: qui.par, note: motif })) }).catch(() => {});
  }
  const autres = [];
  if (r.freinage) {
    // Freinage (20/12/2026) : renvoyé à toutes les personnes concernées (Direction, Opérations, Maintenance du site, Loïc)
    const { destinatairesImmobilisation } = await import("./immobilisations.js");
    const dm = await destinatairesImmobilisation().catch(() => ({ centraux: [], parSite: new Map() }));
    autres.push(...dm.centraux, ...(dm.parSite.get(r.site) || []), ...(cfg.coordinateurs || []).map((x) => x.uid));
  }
  const uids = [...await uidsDirectionEtMaintenance(cfg), ...superviseursEtResponsables(cfg, r.site), ...autres, r.par?.uid].filter((x) => x && x !== qui.par?.uid);
  await prevenir(uids, { titre: `❌ ${r.immat} : ${r.freinage ? `${libellePoints(pointsDuTicket(r)).toLowerCase()} pas réparé` : "réparation contestée"}`, corps: couperAuMot(`${r.site || ""} · ${motif}. Réparé par ${r.par?.nom || "?"} le ${jourDe(r.at).split("-").reverse().join("/")}. ${r.roulante ? "Le ticket est rouvert ; la question sera reposée chaque jour à la Maintenance." : "Le camion repasse en panne."}`, 300),
    tag: `repare-non-${r.id}` }, "/?vue=dispo");
}
/** Les deux « oui » : le maintenancier est prévenu */
async function apresReponse(r, cfg) {
  if (r.statut === "contestee") return contester(r, cfg);
  if (r.statut === "confirmee") {
    await db().doc(`mnt_parc/${r.cle}`).set({ reparationAConfirmer: null }, { merge: true });
    await prevenir([r.par?.uid], { titre: `✅ ${r.immat} : réparation confirmée`, corps: `Confirmée par ${r.superviseur?.par?.nom || "le superviseur"} et ${r.chauffeur?.par?.nom || "le chauffeur"}.`, tag: `repare-ok-${r.id}` }, "/?vue=dispo").catch(() => 0);
  }
}

async function repondre(id, reponse) {
  const ref = db().doc(`mnt_reparations/${id}`);
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Réparation introuvable.", "not-found");
    let apres;
    try { apres = appliquerReponseReparation(s.data(), reponse); } catch (e) { refus(e.message); }
    tx.set(ref, apres);
    return apres;
  });
  oublierReparationsBloquantes();
  return r;
}

/** Superviseur ou responsable des opérations : « le camion est-il bien réparé ? » */
async function confirmerReparation(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const v = request.data || {};
  const s = await db().doc(`mnt_reparations/${texte(v.id, 80)}`).get();
  if (!s.exists) refus("Réparation introuvable.", "not-found");
  if (!(u.support || u.roleCaisse === "DG" || peutEcrireSur(u, cfg, s.data().site || HORS_SITE))) refus("Réservé aux superviseurs et aux responsables des opérations.", "permission-denied");
  const r = await repondre(s.id, { role: "superviseur", reponse: v.reponse, motif: texte(v.motif, 250), par: { uid: u.uid, nom: u.nom }, at: Date.now() });
  await apresReponse(r, cfg);
  return { ok: true, statut: r.statut };
}

/** Rôles de la personne connectée (chauffeur, superviseur, HSE) */
const estAnkra = (u) => cleSansOrdre(u.nom) === cleSansOrdre(VALIDEUR_HSE);
const estSuperviseurDe = (u, cfg, r) => superviseursEtResponsables(cfg, r.site || "").includes(u.uid) || (cfg.coordinateurs || []).some((x) => x.uid === u.uid);
function rolesDe(u, cfg, r, { secours = false } = {}) {
  const roles = rolesPourReparation(r, { uid: u.uid, cle: cleSansOrdre(u.nom), superviseur: estSuperviseurDe(u, cfg, r) || (secours && (u.support || u.roleCaisse === "DG" || peutEcrireSur(u, cfg, r.site || HORS_SITE))), hse: estAnkra(u) || (secours && u.support) });
  return roles;
}
const slimRep = (r, roles, now) => ({ id: r.id, immat: r.immat, site: r.site, numero: r.numero, panne: r.panne, note: r.note, par: r.par?.nom || "", at: r.at, roles,
  reparateurs: r.reparateurs || [], chauffeurs: r.chauffeurs || [], superviseur: r.superviseur ? { reponse: r.superviseur.reponse, nom: r.superviseur.par?.nom || "" } : null,
  chauffeur: r.chauffeur ? { reponse: r.chauffeur.reponse, nom: r.chauffeur.par?.nom || "" } : null, hseDemande: !!r.hseDemande,
  hse: r.hse ? { reponse: r.hse.reponse, nom: r.hse.par?.nom || "" } : null, heuresRestantes: heuresRestantesSuperviseur(r, now), bloquant: Number(r.at) >= DEBUT_BLOCAGE_REPARATION });

/** « Réparations à confirmer » de la personne connectée (chauffeur de la panne, superviseur du site, HSE à Tongon et Fonondara) */
async function mesReparationsAConfirmer(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const now = Date.now();
  const s = await db().collection("mnt_reparations").where("statut", "==", "a_confirmer").get();
  const liste = s.docs.map((d) => ({ id: d.id, ...d.data() })).map((r) => ({ r, roles: rolesDe(u, cfg, r) })).filter((x) => x.roles.length)
    .sort((a, b) => a.r.at - b.r.at).map(({ r, roles }) => slimRep(r, roles, now));
  return { reparations: liste, delai: DELAI_SUPERVISEUR_H, roles: ROLES_REPARATION };
}

/** Réponse « oui, réparé » ou « non » : { id, role, reponse, motif } */
async function repondreReparation(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const v = request.data || {};
  const s = await db().doc(`mnt_reparations/${texte(v.id, 80)}`).get();
  if (!s.exists) refus("Réparation introuvable.", "not-found");
  const roles = rolesDe(u, cfg, { id: s.id, ...s.data() }, { secours: true });
  const role = roles.includes(v.role) ? v.role : roles[0];
  if (!role) refus("Vous n'avez pas à confirmer cette réparation, ou vous avez déjà répondu.", "permission-denied");
  const r = await repondre(s.id, { role, reponse: v.reponse, motif: texte(v.motif, 250), par: { uid: u.uid, nom: u.nom }, at: Date.now() });
  await apresReponse(r, cfg);
  return { ok: true, statut: r.statut, role };
}

/**
 * Rappels (toutes les heures) : 48 h après la réparation, le superviseur attendu qui n'a pas répondu est prévenu qu'il reste
 * 24 h ; à 72 h, il est prévenu que sa ration est bloquée ; le chauffeur sans réponse aussi, une fois par jour.
 */
export async function tournerRappelsReparations(now = Date.now()) {
  if (horloge(now).minutes < 7 * 60) return 0;
  const s = await db().collection("mnt_reparations").where("statut", "==", "a_confirmer").get();
  let n = 0;
  for (const d of s.docs) {
    const r = { id: d.id, ...d.data() };
    if (!(Number(r.at) >= DEBUT_BLOCAGE_REPARATION)) continue;
    const age = now - r.at;
    const rap = r.rappels || {};
    const maj = {};
    const sup = (r.superviseursAttendus || []).map((x) => x.uid);
    if (!r.superviseur && sup.length && age >= 48 * 3600000 && age < DELAI_SUPERVISEUR_H * 3600000 && !rap.h48) {
      await prevenir(sup, { titre: `⏳ ${r.immat} : réparation à confirmer, plus que ${heuresRestantesSuperviseur(r, now)} h`, corps: `${r.site || ""} · réparé par ${r.par?.nom || "?"}. Sans réponse à ${DELAI_SUPERVISEUR_H} h, votre ration sera bloquée.`, tag: `repare-h48-${r.id}` }, URL_CONFIRMER).catch(() => 0);
      maj["rappels.h48"] = now; n++;
    }
    if (!r.superviseur && sup.length && age >= DELAI_SUPERVISEUR_H * 3600000 && !rap.h72) {
      await prevenir(sup, { titre: `⛔ ${r.immat} : votre ration est bloquée`, corps: `Vous n'avez pas confirmé la réparation de ${r.immat} (${r.site || ""}) en ${DELAI_SUPERVISEUR_H} heures. Répondez oui ou non : la ration revient dès la réponse.`, tag: `repare-h72-${r.id}` }, URL_CONFIRMER).catch(() => 0);
      maj["rappels.h72"] = now; n++;
    }
    const jour = jourDe(now);
    if (!r.chauffeur && (r.chauffeurs || []).length && age >= 20 * 3600000 && rap.chauffeur !== jour) {
      const uids = [...new Set([...(r.chauffeursUids || []), ...(await uidsDesNoms(r.chauffeurs))])];
      await prevenir(uids, { titre: `🔧 ${r.immat} : confirmez la réparation`, corps: `Est-il bien réparé ? Répondez oui ou non. Tant que vous n'avez pas répondu, votre ration ne peut pas être demandée.`, tag: `repare-ch-${r.id}` }, URL_CONFIRMER).catch(() => 0);
      maj["rappels.chauffeur"] = jour; n++;
    }
    if (Object.keys(maj).length) await d.ref.update(maj);
  }
  return n;
}

/** Réparations à confirmer et contestées récentes (14 jours), d'un site ou de tous */
async function listerReparations(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const depuis = Date.now() - 14 * 86400000;
  const s = await db().collection("mnt_reparations").where("at", ">=", depuis).get();
  const site = texte(request.data?.site, 80);
  const liste = s.docs.map((d) => d.data()).filter((r) => (!site || r.site === site) && r.statut !== "confirmee")
    .sort((a, b) => b.at - a.at).map(({ chauffeursUids, chauffeursCles, ...r }) => r); // eslint-disable-line no-unused-vars
  return { reparations: liste, peutConfirmer: !!(u.support || u.roleCaisse === "DG" || peutEcrireSur(u, cfg, site || HORS_SITE)) };
}

/** Pour le formulaire du pointage : réparations à confirmer par cette personne (camion pointé, ou dernier chauffeur) */
export async function reparationsAConfirmer({ vehicule = "", nom = "" }) {
  const s = await db().collection("mnt_reparations").where("statut", "==", "a_confirmer").get();
  return reparationsPourPointage({ reparations: s.docs.map((d) => d.data()), vehicule, nom, cleNom: cleSansOrdre });
}
async function reparationsPourPointageCmd(request) {
  utilisateur(request);
  const vehicule = texte(request.data?.vehicule, 40);
  const { obligatoires, facultatives } = await reparationsAConfirmer({ vehicule, nom: texte(request.data?.nom, 120) });
  const slim = (r) => ({ id: r.id, immat: r.immat, site: r.site, numero: r.numero, panne: r.panne, note: r.note, par: r.par?.nom || "", at: r.at });
  const panne = vehicule ? await situationPanne(vehicule) : null;
  return { obligatoires: obligatoires.map(slim), facultatives: facultatives.map(slim), enPanne: panne?.bloque ? panne.message : null, panneSignalee: panne && !panne.bloque ? panne.message : null };
}

// ---------------------------------------------------------------- Camions en panne au pointage (16/12/2026)
/**
 * Le camion est-il en panne (Maintenance, ou annoncé en panne ce matin par le superviseur) ?
 * → { bloque, message, immat, motif } ou null. Depuis le 28/12/2026, seul l'arrêt complet bloque le pointage « avec camion » ;
 * la panne et l'attente de pièce sont acceptées avec une alerte à la Maintenance et à la Direction.
 */
export async function situationPanne(vehicule, date = horloge().date) {
  const cle = cleMateriel(vehicule);
  if (!cle) return null;
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  if (m && ETATS_BLOQUANTS.includes(m.etat)) {
    const debut = m.episode?.debut || m.depuis;
    const info = { immat: m.immat || vehicule.toUpperCase(), motif: m.motif || "", depuis: debut ? jourDe(debut).split("-").reverse().join("/") : "" };
    return ETATS_PANNE_TOLERES.includes(m.etat)
      ? { bloque: false, message: messagePanneConduite(info.immat, info), immat: info.immat, motif: info.motif }
      : { bloque: true, message: messageCamionEnPanne(info.immat, info), immat: info.immat, motif: info.motif };
  }
  const annonces = (await db().collection("pointage_annonces").where("date", "==", date).get()).docs.map((d) => d.data());
  const a = panneAnnoncee(annonces, vehicule);
  if (!a) return null;
  const par = a.par ? `le superviseur ${a.par}` : "le superviseur";
  return { bloque: false, message: messagePanneConduite(vehicule.toUpperCase(), { par, motif: "annoncé ce matin" }), immat: vehicule.toUpperCase(), motif: "annoncé en panne ce matin" };
}
/** Message bloquant seulement (arrêt complet), sinon null */
export async function camionEnPanne(vehicule, date = horloge().date) {
  const r = await situationPanne(vehicule, date);
  return r?.bloque ? r.message : null;
}
/**
 * Alerte « travaille sur un camion en panne » : une seule fois par camion, personne, jour et contexte
 * (alertes_vehicule_panne, écrit par les fonctions), à la Direction, M. Boris (TECH) et aux responsables de la Maintenance.
 * Ne lève jamais d'erreur.
 */
export async function alerterCamionEnPanne({ immat, personne = "", site = "", motif = "", contexte = "pointage", date = horloge().date }) {
  try {
    const cle = cleMateriel(immat);
    if (!cle) return false;
    const ref = db().doc(`alertes_vehicule_panne/${cle}_${date}_${cleSansOrdre(personne || "inconnu").replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}_${contexte}`);
    const nouveau = await db().runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.set(ref, { immat, personne, site, motif, contexte, date, at: Date.now() });
      return true;
    });
    if (!nouveau) return false;
    const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
    const msg = alertePanneConduite({ immat, personne, site, motif, contexte });
    await prevenir(await uidsDirectionEtMaintenance(cfg), { ...msg, tag: `panne-conduite-${cle}-${date}` }, "/?vue=dispo");
    return true;
  } catch (e) {
    console.error("Alerte camion en panne :", e.message);
    return false;
  }
}

/** Pannes ouvertes d'un camion (ticket actif, et saisies « panne » ouvertes de la même immatriculation) */
async function pannesOuvertesDe(immat, m) {
  const ids = new Set([m?.panneActive].filter(Boolean));
  const s = await db().collection("entries").where("camion", "==", immat).get().catch(() => ({ docs: [] }));
  for (const d of s.docs) if (estOuverte({ id: d.id, ...d.data() })) ids.add(d.id);
  return [...ids];
}

/** Remet en service un camion pointé au travail (ou annoncé au travail) alors qu'il était déclaré en panne */
export async function regulariserCamion({ immat, par, note, source = "regularisation" }) {
  const cle = cleMateriel(immat);
  const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
  if (!m || !ETATS_BLOQUANTS.includes(m.etat)) return { immat, fait: false };
  const at = Date.now();
  const pannes = await pannesOuvertesDe(m.immat || immat, m);
  await changerEtat(m.immat || immat, { repare: { par, at, note, motif: `Régularisé : ${note}`, source }, site: m.site || null, panneActive: null, silencieux: true });
  for (const id of pannes) {
    const ref = db().doc(`entries/${id}`);
    const e = (await ref.get()).data();
    if (!estOuverte(e)) continue;
    const t = e.ts;
    const debut = (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || at;
    await ref.update({ statut: "termine", closed_at: new Date(at).toISOString(), closed_by: par.nom, resolution_note: `Régularisé : ${note}`, duration_ms: Math.max(0, at - debut),
      regularisation: { par, at, note, source },
      cycle: FieldValue.arrayUnion(etapeCycle("cloture", { at, par, note: `Régularisé : ${note}` })) });
  }
  return { immat: m.immat || immat, site: m.site || "", fait: true, pannes: pannes.length };
}

const peutRegulariser = (u, cfg) => u.support || ["DG", "TECH"].includes(u.roleCaisse) || u.roleMaintenance === "responsable" || (cfg.maintenance || []).some((x) => x.uid === u.uid);
const jj = (d) => String(d || "").split("-").reverse().join("/");

/** Camions en panne à la Maintenance mais pointés au travail par un chauffeur depuis : aperçu, puis remise en service */
async function regulariserCamionsTravail(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutRegulariser(u, cfg)) refus("Réservé à la Direction, à M. Boris et au responsable de la Maintenance.", "permission-denied");
  const { aVerifier } = await lireAnalyseImmobilisations();
  const liste = aVerifier.filter((x) => ETATS_BLOQUANTS.includes(x.etat));
  if (request.data?.mode !== "appliquer") return { mode: "apercu", camions: liste };
  const par = { uid: u.uid, nom: u.nom };
  const faits = [];
  for (const x of liste) {
    const r = await regulariserCamion({ immat: x.immat, par, note: `au travail le ${jj(x.dernierTravail)} (${(x.preuve || "pointage").toLowerCase()}${x.chauffeur ? `, ${x.chauffeur}` : ""})` }).catch((e) => ({ immat: x.immat, erreur: e.message }));
    faits.push({ ...x, ...r });
  }
  const ok = faits.filter((x) => x.fait);
  oublierImmobilisations();
  if (ok.length) {
    const s = await db().collection("utilisateurs").get();
    const uids = [...s.docs.filter((d) => d.data().actif !== false && (d.data().roleCaisse === "DG" || d.data().roleCaisse === "TECH" || d.data().roleMaintenance === "responsable")).map((d) => d.id), ...(cfg.maintenance || []).map((x) => x.uid)];
    await prevenir(uids.filter((x) => x !== u.uid), { titre: `🔧 ${ok.length} camion${ok.length > 1 ? "s" : ""} remis en service (régularisation)`,
      corps: couperAuMot(`En panne à la Maintenance mais vus au travail : ${ok.map((x) => `${x.immat}${x.site ? ` (${x.site})` : ""}`).join(", ")}. Par ${u.nom}.`, 600), tag: `regul-${Date.now()}` }, "/?vue=dispo").catch(() => 0);
  }
  return { mode: "appliquer", faits };
}

/**
 * Annonce du matin (clotures.js) : un camion annoncé « en panne » par le superviseur devient une panne de la Maintenance
 * (ticket, camion indisponible) ; un camion que la Maintenance a en panne mais que le superviseur annonce au travail est
 * remis en service (régularisation, la Maintenance est prévenue).
 */
export async function suitesAnnonce({ lignes, site, par }) {
  const res = { pannes: [], regularises: [] };
  for (const v of lignes) {
    const cle = cleMateriel(v.plaque);
    const m = (await db().doc(`mnt_parc/${cle}`).get()).data();
    if (v.travail && m && ETATS_BLOQUANTS.includes(m.etat)) {
      const r = await regulariserCamion({ immat: v.plaque, par, note: `annoncé au travail ce matin par le superviseur ${par.nom}`, source: "annonce" }).catch(() => null);
      if (r?.fait) res.regularises.push(v.plaque);
    } else if (!v.travail && v.motif === MOTIF_PANNE_ANNONCE && !(m && ETATS_BLOQUANTS.includes(m.etat)) && !m?.panneActive) {
      const now = Date.now();
      await db().collection("entries").doc().set({ ts: Timestamp.fromMillis(now), type: "panne", maintenancier: par.nom, camion: v.plaque, site,
        description: `Panne annoncée au pointage du matin par le superviseur ${par.nom}`, statut: "en_cours", gravite: "moyenne",
        closed_at: null, closed_by: null, resolution_note: null, duration_ms: null, origine: "pointage", declarant: par, chauffeur_nom: (v.chauffeurs || [])[0] || "",
        photoURL: null, t0: now, diagnostic_a_completer: true, annonce: true });
      res.pannes.push(v.plaque);
    }
  }
  if (res.regularises.length) {
    const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
    const s = await db().collection("utilisateurs").get();
    const uids = [...s.docs.filter((d) => d.data().actif !== false && (d.data().roleCaisse === "TECH" || d.data().roleMaintenance === "responsable")).map((d) => d.id), ...(cfg.maintenance || []).map((x) => x.uid)];
    await prevenir(uids, { titre: `🔧 ${site} : ${res.regularises.length} camion(s) en panne annoncé(s) au travail`,
      corps: couperAuMot(`${res.regularises.join(", ")} : annoncés au travail ce matin par ${par.nom}. Remis en service ; vérifiez si besoin.`, 300), tag: `annonce-regul-${site}-${Date.now()}` }, "/?vue=dispo").catch(() => 0);
  }
  return res;
}

/** Pointage : contrôle avant l'enregistrement (refus si la réponse manque), puis enregistrement des réponses */
export async function controlerReparationsPointage({ vehicule, nom, situation, reponses }) {
  const { obligatoires, facultatives } = await reparationsAConfirmer({ vehicule, nom });
  const erreur = controlerReponsesChauffeur({ obligatoires, facultatives, reponses: reponses || {}, situation });
  if (erreur) refus(erreur);
  return [...obligatoires, ...facultatives].filter((r) => ["oui", "non"].includes(reponses?.[r.id]?.reponse));
}
export async function enregistrerReparationsPointage(liste, reponses, par) {
  if (!liste?.length) return [];
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const res = [];
  for (const r0 of liste) {
    try {
      const r = await repondre(r0.id, { role: "chauffeur", reponse: reponses[r0.id].reponse, motif: texte(reponses[r0.id].motif, 250), par, at: Date.now() });
      await apresReponse(r, cfg);
      res.push({ immat: r.immat, statut: r.statut });
    } catch (e) { console.error("Réponse du chauffeur :", e.message); }
  }
  return res;
}

export const COMMANDES_REPARATIONS = { mesReparationsAConfirmer, repondreReparation, enregistrerIntervenantExterne, vehiculesSurSites, declarerRepare, piecesDeLaPanne, corrigerReparateurs, pannesSansReparateur, affecterPanne, confirmerReparation, listerReparations, reparationsPourPointage: reparationsPourPointageCmd, regulariserCamionsTravail };
