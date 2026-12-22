// =============================================================
// Factures clients, recouvrement et échéancier des dépenses par chèque (Mme SOULAMA, 22/12/2026). Logique :
// shared/financier/recouvrement.js. Collections (écrites uniquement ici, lues par la commande recouvrementFin : aucune
// règle Firestore à publier) :
//   fin_factures/{id}      facture client (n°, date, montants, déductions, net, échéance, origine, histo, annule)
//   fin_encaissements/{id} argent reçu d'un client (mode, banque, réf., factures, operationId du chèque client)
//   fin_relances/{id}      relance d'un client (type, note, promesse de paiement, prochaine relance)
//   fin_engagements/{id}   dépense à payer (fournisseur, mode prévu, échéance), chèque émis { num, banque, date,
//                          encaissementPrevu, operationId }, paiement
//   fin_alertes_echeances/{clé}  notification d'échéance déjà envoyée (une par engagement et par palier)
// Un encaissement par chèque crée aussi le chèque client dans fin_operations (onglet Client) ; un chèque émis pour un
// engagement crée le chèque fournisseur (onglet Fournisseur), pour le solde prévisionnel de la banque.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  nettoyerFacture, controlerFacture, nettoyerEncaissement, controlerEncaissement, nettoyerRelance, controlerRelance,
  nettoyerEngagement, controlerEngagement, peutSaisirRecouvrement, peutGererRecouvrement, cleClient,
  syntheseRecouvrement, syntheseEngagements, alertesEcheances, estDate, STATUTS_ENGAGEMENT, suivreCheques, chequesDe, resteAEmettre, MODES_PAIEMENT,
} from "./shared/financier/recouvrement.js";
import { nettoyerLignesCheques, controlerLignesCheques, alertesCheques, messageChequesBientot, messageChangementType } from "./shared/financier/cheques.js";
import { fusionnerConfigFin, banqueDe } from "./shared/financier/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { journaliser } from "./journal-notifications.js";
import { donneesDrive } from "./donnees-drive.js";
import { formatF } from "./shared/caisse/outils.js";
import { demandeDepuisEngagement } from "./shared/caisse/finance.js";
import { fusionnerConfig as fusionnerConfigCaisse } from "./shared/caisse/config.js";
import { executantParDefaut } from "./shared/terrain.js";

const db = () => getFirestore();
class ErreurRec extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRec(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10);

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
async function saisisseur(request) {
  const u = utilisateur(request);
  if (!peutSaisirRecouvrement(u)) refus("Réservé à la RAF, à la Direction et à la comptabilité.", "permission-denied");
  await exigerDeverrouillage(u.uid, "financier", u.support || u.roleCaisse === "DG");
  return u;
}
async function gestionnaire(request) {
  const u = await saisisseur(request);
  if (!peutGererRecouvrement(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  return u;
}
const lireConfig = async () => fusionnerConfigFin((await db().doc("fin_config/config").get()).data());
const tous = async (col) => (await db().collection(col).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const motifObligatoire = (m) => { const t = texte(m); if (t.length < 4) refus("Indiquer le motif."); return t; };

/** Clients connus : liste du Financier + factures + encaissements, une clé par client */
function clientsDe(cfg, factures, encaissements) {
  const m = new Map();
  for (const n of cfg.clients) m.set(cleClient(n), { cle: cleClient(n), nom: n });
  for (const x of [...factures, ...encaissements]) if (x.client && !m.has(x.client)) m.set(x.client, { cle: x.client, nom: x.clientNom || x.client });
  return [...m.values()];
}
/** État d'un engagement d'après ses chèques : tous débités dans l'onglet Fournisseur (et rien à couvrir) → payé */
const avecChequeSuivi = (e, ops) => suivreCheques(e, ops);

// ---------------------------------------------------------------- lecture
async function recouvrementFin(request) {
  const u = await saisisseur(request);
  const [cfg, factures, encaissements, relances, engagements, ops] = await Promise.all([
    lireConfig(), tous("fin_factures"), tous("fin_encaissements"), tous("fin_relances"), tous("fin_engagements"),
    db().collection("fin_operations").where("categorie", "in", ["client", "fournisseur"]).get(),
  ]);
  const opsMap = new Map(ops.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const engs = engagements.map((e) => avecChequeSuivi(e, opsMap));
  const clients = clientsDe(cfg, factures, encaissements);
  const jour = aujourdhui();
  const synthese = syntheseRecouvrement({ factures, encaissements, relances, delais: cfg.delaisClients || {} }, jour, { clients });
  const lies = new Set(encaissements.map((e) => e.operationId).filter(Boolean));
  const chequesNonRattaches = [...opsMap.values()].filter((o) => o.categorie === "client" && o.statut !== "annule" && o.statut !== "rejete" && !lies.has(o.id))
    .map((o) => ({ id: o.id, client: o.client, montant: o.montant, numero: o.numero, date: o.dateReception, statut: o.statut, facture: o.facture || "" }));
  return {
    jour, peutGerer: peutGererRecouvrement(u), clients, factures, encaissements, relances, engagements: engs, banques: cfg.banques,
    synthese: { ...synthese, clients: synthese.clients.map((c) => ({ ...c, factures: c.factures.map(alleger), encaissements: c.encaissements.map(alleger), relances: c.relances })) },
    echeancier: syntheseEngagements(engs, jour),
    chequesNonRattaches, repriseFaite: (await db().doc("fin_config/recouvrement").get()).data()?.reprise || null,
  };
}
const alleger = (x) => { const { histo, ...reste } = x; return reste; };

// ---------------------------------------------------------------- factures
async function enregistrerFactureFin(request) {
  const u = await saisisseur(request);
  const id = texte(request.data?.id, 80);
  const f = nettoyerFacture(request.data || {});
  const err = controlerFacture(f);
  if (err) refus(err);
  const cle = cleClient(f.client);
  const now = Date.now();
  if (id) {
    if (!peutGererRecouvrement(u)) refus("Modifier une facture : RAF ou Direction.", "permission-denied");
    const motif = motifObligatoire(request.data?.motif);
    const ref = db().doc(`fin_factures/${id}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Facture introuvable.", "not-found");
      if (s.data().annule) refus("Une facture annulée ne se modifie plus.");
      const avant = s.data();
      const champs = Object.keys(f).filter((k) => JSON.stringify(f[k] ?? "") !== JSON.stringify(avant[k] ?? ""));
      if (!champs.length) refus("Aucun changement.");
      tx.update(ref, { ...f, client: cle, clientNom: f.client, majLe: now,
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Modifiée", note: motif, champs, avant: Object.fromEntries(champs.map((k) => [k, avant[k] ?? ""])) }) });
    });
    return { ok: true, id };
  }
  const existants = await db().collection("fin_factures").where("num", "==", f.num).get();
  if (existants.docs.some((d) => !d.data().annule && d.data().client === cle)) refus(`La facture n° ${f.num} existe déjà pour ce client.`);
  const ref = db().collection("fin_factures").doc();
  await ref.set({ ...f, id: ref.id, client: cle, clientNom: f.client, origine: "saisie", par: signature(u), at: now,
    histo: [{ at: now, par: signature(u), action: "Enregistrée" }] });
  const cfg = await lireConfig();
  if (!cfg.clients.some((c) => cleClient(c) === cle)) await db().doc("fin_config/config").set({ clients: FieldValue.arrayUnion(f.client) }, { merge: true });
  return { ok: true, id: ref.id };
}
async function annulerFactureFin(request) {
  const u = await gestionnaire(request);
  const motif = motifObligatoire(request.data?.motif);
  const ref = db().doc(`fin_factures/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Facture introuvable.", "not-found");
  await ref.update({ annule: { at: Date.now(), par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Annulée", note: motif }) });
  return { ok: true };
}
/** Facture hors du point des arriérés (reprise) : la compter dans le solde, ou la laisser de côté */
async function compterFactureFin(request) {
  const u = await gestionnaire(request);
  const ref = db().doc(`fin_factures/${texte(request.data?.id, 80)}`);
  const compter = request.data?.compter === true;
  const motif = motifObligatoire(request.data?.motif);
  await ref.update({ exclu: !compter, aConfirmer: false, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: compter ? "Comptée dans le solde" : "Laissée hors du solde", note: motif }) });
  return { ok: true };
}

// ---------------------------------------------------------------- encaissements
async function enregistrerEncaissementFin(request) {
  const u = await saisisseur(request);
  const e = nettoyerEncaissement(request.data || {});
  const err = controlerEncaissement(e);
  if (err) refus(err);
  const cle = cleClient(e.client);
  const cfg = await lireConfig();
  const now = Date.now();
  const ref = db().collection("fin_encaissements").doc();
  const operationExistante = texte(request.data?.operationId, 60);
  let operationId = operationExistante || null;
  await db().runTransaction(async (tx) => {
    if (operationExistante) {
      const o = await tx.get(db().doc(`fin_operations/${operationExistante}`));
      if (!o.exists || o.data().categorie !== "client") refus("Chèque client introuvable.");
      const deja = await tx.get(db().collection("fin_encaissements").where("operationId", "==", operationExistante));
      if (deja.docs.some((d) => !d.data().annule)) refus("Ce chèque est déjà rattaché au recouvrement.");
    } else if (e.mode === "cheque") {
      // le chèque reçu apparaît aussi dans l'onglet Client (dépôt, encaissement, solde de la banque)
      const op = db().collection("fin_operations").doc();
      operationId = op.id;
      tx.set(op, {
        categorie: "client", id: op.id, montant: e.montant, dateReception: e.date, client: e.client, numero: e.ref, banqueEmettrice: e.banque,
        facture: e.factures.join(", "), dateDepot: "", banque: null, dateEncaissement: "", observation: e.observation, statut: "recu",
        pieces: [], doublons: [], par: signature(u), at: now, origine: { module: "recouvrement", id: ref.id },
        histo: [{ at: now, par: signature(u), action: "Enregistré depuis le recouvrement (reçu)" }],
      });
    }
    tx.set(ref, { ...e, id: ref.id, client: cle, clientNom: e.client, operationId, origine: "saisie", par: signature(u), at: now,
      histo: [{ at: now, par: signature(u), action: "Enregistré" }] });
  });
  if (!cfg.clients.some((c) => cleClient(c) === cle)) await db().doc("fin_config/config").set({ clients: FieldValue.arrayUnion(e.client) }, { merge: true });
  await prevenir(["DG"], { titre: `💰 Paiement reçu : ${e.client}`, corps: `${formatF(e.montant)} (${e.mode === "cheque" ? `chèque ${e.ref}` : e.mode}) le ${e.date.split("-").reverse().join("/")}.`, url: "/?module=financier", tag: `enc-${ref.id}` })
    .catch(() => {});
  return { ok: true, id: ref.id, operationId };
}
async function annulerEncaissementFin(request) {
  const u = await gestionnaire(request);
  const motif = motifObligatoire(request.data?.motif);
  const ref = db().doc(`fin_encaissements/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Encaissement introuvable.", "not-found");
  await ref.update({ annule: { at: Date.now(), par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Annulé", note: motif }) });
  return { ok: true };
}

// ---------------------------------------------------------------- relances
async function noterRelanceFin(request) {
  const u = await saisisseur(request);
  const r = nettoyerRelance(request.data || {});
  const err = controlerRelance(r);
  if (err) refus(err);
  const ref = db().collection("fin_relances").doc();
  await ref.set({ ...r, id: ref.id, client: cleClient(r.client), clientNom: r.client, par: signature(u), at: Date.now() });
  return { ok: true, id: ref.id };
}

// ---------------------------------------------------------------- engagements (dépenses à payer, chèques)
async function enregistrerEngagementFin(request) {
  const u = await saisisseur(request);
  const id = texte(request.data?.id, 80);
  const e = nettoyerEngagement(request.data || {});
  const err = controlerEngagement(e);
  if (err) refus(err);
  const now = Date.now();
  if (id) {
    if (!peutGererRecouvrement(u)) refus("Modifier : RAF ou Direction.", "permission-denied");
    const motif = motifObligatoire(request.data?.motif);
    const ref = db().doc(`fin_engagements/${id}`);
    const s = await ref.get();
    if (!s.exists) refus("Dépense introuvable.", "not-found");
    if (s.data().statut !== "a_payer") refus("Seule une dépense encore à payer se modifie.");
    await ref.update({ ...e, majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Modifiée", note: motif }) });
    return { ok: true, id };
  }
  const ref = db().collection("fin_engagements").doc();
  await ref.set({ ...e, id: ref.id, statut: "a_payer", origine: "saisie", par: signature(u), at: now, histo: [{ at: now, par: signature(u), action: "Enregistrée" }] });
  return { ok: true, id: ref.id };
}
// ---------------------------------------------------------------- Dépense « À payer » → demande de la Caisse
// Mme SOULAMA, 22/12/2026 : « tous les paiements doivent passer par la caisse ». Une dépense de l'échéancier devient
// une demande de paiement du service financier (validée par M. ou Mme SOULAMA seulement, cachée au reste de
// l'entreprise) ; elle est payée dans la Caisse, puis la dépense suit (chèque émis ou payée) par onDemandePayeeFinancier.
async function envoyerEngagementCaisse(request) {
  const u = await saisisseur(request);
  const id = texte(request.data?.id, 80);
  const ref = db().doc(`fin_engagements/${id}`);
  const snap = await ref.get();
  if (!snap.exists) refus("Dépense introuvable.", "not-found");
  const e = { id, ...snap.data() };
  if (e.annule || e.statut !== "a_payer") refus(`Seule une dépense « à payer » s'envoie en Caisse (elle est « ${STATUTS_ENGAGEMENT[e.statut]?.nom || e.statut} »).`);
  if (e.caisse?.id) refus(`Déjà envoyée en Caisse (${e.caisse.num}).`);
  if (chequesDe(e).length) refus("Des chèques sont déjà enregistrés pour cette dépense : ajoutez les chèques du reste, ou changez le type de paiement.");
  const [cfgCaisse, comptes] = await Promise.all([db().doc("caisse_config/config").get(), db().collection("utilisateurs").get()]);
  const config = fusionnerConfigCaisse(cfgCaisse.exists ? cfgCaisse.data() : null);
  const executant = executantParDefaut(comptes.docs.map((x) => ({ uid: x.id, ...x.data() })));
  if (!executant) refus("Aucune personne de la caisse n'est habilitée à payer : cochez « Habilité(e) à payer » dans Comptes.");
  const v = { ...demandeDepuisEngagement(e, { modes: config.modes, date: aujourdhui() }), executant: executant.uid, executantNom: executant.nom, demandeurNom: u.nom };
  const { creerDemandeAvec } = await import("./caisse.js");
  const r = await creerDemandeAvec({ uid: u.uid, nom: u.nom, roles: [u.roleCaisse].filter(Boolean), support: u.support }, { v, photos: [] });
  const now = Date.now();
  await db().doc(`demandes/${r.id}`).update({ origine: { module: "financier", engagement: id } });
  await ref.update({ statut: "en_caisse", caisse: { id: r.id, num: r.num, at: now, par: signature(u) },
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Envoyée en Caisse (demande ${r.num})` }) });
  return { ok: true, id: r.id, num: r.num };
}

/**
 * Suivi d'une dépense envoyée en Caisse, à chaque écriture de sa demande : payée par chèque → « chèque émis » (le chèque
 * fournisseur repris de la Caisse, fin_operations/caisse-{id}, sert au suivi du débit) ; payée autrement → « payée » ;
 * demande annulée → la dépense redevient « à payer ». Renvoie le nouveau statut, ou null.
 */
export async function suiviEngagementCaisse(id, avant, apres) {
  const eid = apres?.origine?.engagement || avant?.origine?.engagement;
  if (!eid || apres?.origine?.module !== "financier") return null;
  const ref = db().doc(`fin_engagements/${eid}`);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const e = snap.data();
  const now = Date.now();
  const sys = { uid: null, nom: "Caisse" };
  if (apres?.paiement && !avant?.paiement && e.statut === "en_caisse") {
    const date = new Date(Number(apres.paiement.at) || now).toISOString().slice(0, 10);
    const mode = String(apres.paiement.mode || apres.mode || "");
    if (/ch[eè]que/i.test(mode)) {
      const cheque = { num: texte(apres.paiement.ref, 40), date, banque: "", montant: e.montant, operationId: `caisse-${id}`, viaCaisse: id, at: now };
      await ref.update({ statut: "cheque_emis", cheque, cheques: [cheque],
        histo: FieldValue.arrayUnion({ at: now, par: apres.paiement.par || sys, action: `Chèque émis par la Caisse (demande ${apres.num || id})` }) });
      // Compte à rebours : l'échéance de la dépense devient la date prévue de passage du chèque (modifiable ensuite)
      if (estDate(e.echeance) && e.echeance >= date) {
        await db().doc(`fin_operations/caisse-${id}`).update({ encaissementPrevu: e.echeance, engagement: eid }).catch(() => {});
      } else await db().doc(`fin_operations/caisse-${id}`).update({ engagement: eid }).catch(() => {});
      return "cheque_emis";
    }
    await ref.update({ statut: "paye", paiement: { date, mode, ref: texte(apres.paiement.ref, 60), viaCaisse: id, par: apres.paiement.par || sys, at: now },
      histo: FieldValue.arrayUnion({ at: now, par: apres.paiement.par || sys, action: `Payée par la Caisse (demande ${apres.num || id}, ${mode})` }) });
    return "paye";
  }
  if (apres?.statut === "annule" && avant?.statut !== "annule" && e.statut === "en_caisse") {
    await ref.update({ statut: "a_payer", caisse: null,
      histo: FieldValue.arrayUnion({ at: now, par: sys, action: `Demande ${apres.num || id} annulée dans la Caisse : de nouveau à payer`, note: apres.annulation?.motif || "" }) });
    return "a_payer";
  }
  return null;
}

/**
 * Un ou plusieurs chèques (ou traites) émis pour une dépense (Mme SOULAMA, 22/12/2026 : « plusieurs chèques pour un
 * échéancier, pour un achat ») : chaque chèque a son numéro, son montant et sa date prévue de passage sur le compte ;
 * un chèque fournisseur par chèque dans l'onglet Fournisseur. Total ≤ reste à couvrir ; reste nul → « chèque émis ».
 */
async function emettreChequeEngagementFin(request) {
  const u = await saisisseur(request);
  const cfg = await lireConfig();
  const date = texte(request.data?.date, 10);
  const banqueCommune = texte(request.data?.banque, 40);
  if (!estDate(date)) refus("Indiquer la date d'émission.");
  const brutes = Array.isArray(request.data?.cheques) ? request.data.cheques
    : [{ numero: request.data?.num, montant: request.data?.montant, encaissementPrevu: request.data?.encaissementPrevu }];
  const ref = db().doc(`fin_engagements/${texte(request.data?.id, 80)}`);
  const now = Date.now();
  let nb = 0;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Dépense introuvable.", "not-found");
    const e = s.data();
    if (e.statut !== "a_payer") refus(`Impossible : la dépense est « ${STATUTS_ENGAGEMENT[e.statut]?.nom || e.statut} ».`);
    const reste = resteAEmettre(e);
    // un seul chèque sans montant : le reste à couvrir
    const lignes = nettoyerLignesCheques(brutes.map((l) => ({ ...l, banque: l?.banque || banqueCommune, montant: brutes.length === 1 && (l?.montant === undefined || l?.montant === "" || l?.montant === null) ? reste : l?.montant })));
    const err = controlerLignesCheques(lignes, { plafond: reste, dateMin: date, banques: cfg.banques });
    if (err) refus(err);
    const nouveaux = [];
    for (const l of lignes) {
      const op = db().collection("fin_operations").doc();
      tx.set(op, {
        categorie: "fournisseur", id: op.id, montant: l.montant, dateEmission: date, fournisseur: e.fournisseur, numero: l.numero, banque: l.banque,
        objet: e.designation, dateDebit: "", mode: "cheque", encaissementPrevu: l.encaissementPrevu || "", observation: lignes.length > 1 ? `Chèque de l'échéancier (${lignes.length} chèques)` : "",
        statut: "emis", pieces: [], doublons: [], reports: [], par: signature(u), at: now, origine: { module: "echeancier", id: ref.id }, engagement: ref.id,
        histo: [{ at: now, par: signature(u), action: "Émis depuis l'échéancier des dépenses" }],
      });
      nouveaux.push({ num: l.numero, montant: l.montant, banque: l.banque, nomBanque: banqueDe(cfg, l.banque)?.nom || "", date, encaissementPrevu: l.encaissementPrevu || "", operationId: op.id, par: signature(u), at: now });
    }
    const cheques = [...chequesDe(e), ...nouveaux];
    const couvert = cheques.reduce((x, c) => x + (Number(c.montant) || 0), 0) >= e.montant;
    tx.update(ref, { cheques, cheque: cheques[0], ...(couvert ? { statut: "cheque_emis" } : {}),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: lignes.length > 1 ? `${lignes.length} chèques émis (n° ${lignes.map((l) => l.numero).join(", ")})` : `Chèque n° ${lignes[0].numero} émis`,
        note: couvert ? "" : `Reste à couvrir : ${formatF(reste - lignes.reduce((x, l) => x + l.montant, 0))}` }) });
    nb = lignes.length;
  });
  return { ok: true, nb };
}

/**
 * Type de paiement d'une dépense changé (chèque, traite, virement, espèces, autre) : les chèques pas encore débités
 * sont annulés, la dépense redevient « à payer » avec son nouveau mode. La Direction est prévenue.
 */
async function changerModeEngagementFin(request) {
  const u = await saisisseur(request);
  const mode = texte(request.data?.mode, 20);
  const motif = motifObligatoire(request.data?.motif);
  if (!MODES_PAIEMENT[mode]) refus("Choisir le nouveau type de paiement.");
  const ref = db().doc(`fin_engagements/${texte(request.data?.id, 80)}`);
  const now = Date.now();
  let res = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Dépense introuvable.", "not-found");
    const e = s.data();
    if (e.statut === "en_caisse") refus(`Cette dépense est en Caisse (${e.caisse?.num || ""}) : le type de paiement se choisit au paiement dans la Caisse.`);
    if (!["a_payer", "cheque_emis"].includes(e.statut)) refus("Cette dépense n'est plus à payer.");
    const cheques = chequesDe(e);
    const opsRefs = cheques.filter((c) => c.operationId).map((c) => db().doc(`fin_operations/${c.operationId}`));
    const opsSnaps = await Promise.all(opsRefs.map((r) => tx.get(r)));
    const statutDe = new Map(opsSnaps.map((x) => [x.id, x.exists ? x.data().statut : null]));
    const aAnnuler = cheques.filter((c) => c.operationId && statutDe.get(c.operationId) === "emis");
    if (aAnnuler.some((c) => String(c.operationId).startsWith("caisse-"))) refus("Ce chèque vient d'un paiement de la Caisse : changez son type dans l'onglet Fournisseurs (chèque ou virement).");
    if (mode === e.modePrevu && !aAnnuler.length) refus("C'est déjà le type de paiement prévu.");
    for (const c of aAnnuler) {
      tx.update(db().doc(`fin_operations/${c.operationId}`), { statut: "annule", annulation: { motif: `Type de paiement changé (${MODES_PAIEMENT[mode]}) : ${motif}`, at: now, par: signature(u) },
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Annulé : type de paiement changé", note: motif }) });
    }
    const annules = new Set(aAnnuler.map((c) => c.operationId));
    const restants = cheques.map((c) => (annules.has(c.operationId) ? { ...c, annule: true, annuleLe: now } : c));
    const vivants = restants.filter((c) => !c.annule);
    tx.update(ref, { modePrevu: mode, cheques: restants, cheque: vivants[0] || null, statut: "a_payer",
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Type de paiement changé : ${MODES_PAIEMENT[e.modePrevu] || e.modePrevu} → ${MODES_PAIEMENT[mode]}${aAnnuler.length ? ` (${aAnnuler.length} chèque(s) annulé(s))` : ""}`, note: motif }) });
    res = { e, avant: e.modePrevu, annules: aAnnuler.length };
  });
  await prevenir(["DG"], { ...messageChangementType(`${res.e.fournisseur} (${res.e.designation})`, res.e.montant, res.avant, mode,
    motif + (res.annules ? ` · ${res.annules} chèque(s) annulé(s)` : ""), u.nom), tag: `type-paiement-eng-${ref.id}`, url: "/?module=financier&vue=echeancier" });
  return { ok: true, annules: res.annules };
}
/** Payée : par virement ou espèces directement, ou chèque débité (le chèque fournisseur passe « débité ») */
async function payerEngagementFin(request) {
  const u = await saisisseur(request);
  const date = texte(request.data?.date, 10);
  if (!estDate(date)) refus("Indiquer la date du paiement.");
  const ref = db().doc(`fin_engagements/${texte(request.data?.id, 80)}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Dépense introuvable.", "not-found");
    const e = s.data();
    if (!["a_payer", "cheque_emis"].includes(e.statut)) refus("Cette dépense n'est plus à payer.");
    const ids = chequesDe(e).map((c) => c.operationId).filter(Boolean);
    if (e.statut === "cheque_emis" && ids.length) {
      // Tous les chèques encore émis passent « débités » à cette date
      const snaps = await Promise.all(ids.map((i) => tx.get(db().doc(`fin_operations/${i}`))));
      const emis = snaps.filter((so) => so.exists && so.data().statut === "emis");
      if (emis.some((so) => date < so.data().dateEmission)) refus("La date du débit ne peut pas précéder l'émission du chèque.");
      for (const so of emis) tx.update(so.ref, { statut: "debite", dateDebit: date, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Débité (échéancier des dépenses)" }) });
    } else if (e.modePrevu === "cheque" || e.modePrevu === "traite") {
      const mode = texte(request.data?.mode, 20);
      if (!["virement", "especes", "autre"].includes(mode)) refus("Pour un chèque, enregistrez d'abord le chèque émis (numéro, banque).");
    }
    tx.update(ref, { statut: "paye", paiement: { date, mode: texte(request.data?.mode, 20) || e.modePrevu, ref: texte(request.data?.ref, 80), par: signature(u), at: now },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Payée" }) });
  });
  return { ok: true };
}
async function annulerEngagementFin(request) {
  const u = await gestionnaire(request);
  const motif = motifObligatoire(request.data?.motif);
  const ref = db().doc(`fin_engagements/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Dépense introuvable.", "not-found");
  if (s.data().statut === "paye") refus("Une dépense payée ne s'annule pas ici : annulez le chèque dans l'onglet Fournisseur.");
  if (s.data().statut === "en_caisse") refus(`Cette dépense est en Caisse (${s.data().caisse?.num || ""}) : annulez la demande dans la Caisse, elle redeviendra « à payer ».`);
  await ref.update({ statut: "annule", annule: { at: Date.now(), par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Annulée", note: motif }) });
  return { ok: true };
}

// ---------------------------------------------------------------- reprise du Drive (une fois, Direction / support)
async function importerRecouvrementDrive(request) {
  const u = utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Réservé à la Direction.", "permission-denied");
  const r = donneesDrive().recouvrement || {};
  const factures = r.factures || [], encaissements = r.encaissements || [], engagements = r.engagements || [];
  const apercu = request.data?.mode !== "importer";
  const [fx, ex, gx] = await Promise.all(["fin_factures", "fin_encaissements", "fin_engagements"].map((c) => db().collection(c).where("origine", "==", "drive").get()));
  const deja = new Set([...fx.docs, ...ex.docs, ...gx.docs].map((d) => d.id));
  const aFaire = [
    ...factures.map((f) => ["fin_factures", `drive-${f.id}`, { ...f, id: `drive-${f.id}`, cleDrive: f.id }]),
    ...encaissements.map((e) => ["fin_encaissements", `drive-${e.id}`, { ...e, id: `drive-${e.id}`, facture: e.facture ? `drive-${e.facture}` : null }]),
    ...engagements.map((g) => ["fin_engagements", `drive-${g.id}`, { ...g, id: `drive-${g.id}` }]),
  ].filter(([, id]) => !deja.has(id));
  const resume = {
    factures: factures.length, horsPoint: factures.filter((f) => f.exclu).length, encaissements: encaissements.length, engagements: engagements.length,
    aEcrire: aFaire.length, deja: deja.size, recapTotal: r.recapTotal || 0, lu: r.lu || null, ecarts: r.ecarts || [],
    aPayer: engagements.filter((g) => g.statut === "a_payer").reduce((s, g) => s + g.montant, 0),
  };
  if (apercu) return { ok: true, apercu: true, ...resume };
  const now = Date.now();
  for (let i = 0; i < aFaire.length; i += 400) {
    const lot = db().batch();
    for (const [col, id, d] of aFaire.slice(i, i + 400)) {
      lot.set(db().doc(`${col}/${id}`), { ...d, origine: "drive", par: signature(u), at: now, histo: [{ at: now, par: signature(u), action: `Repris du Drive (${d.source || ""})` }] });
    }
    await lot.commit();
  }
  await db().doc("fin_config/recouvrement").set({ reprise: { at: now, par: signature(u), lu: r.lu || null, ecrits: aFaire.length } }, { merge: true });
  return { ok: true, ...resume };
}

// ---------------------------------------------------------------- notifications
async function uidsDe(roles) {
  const s = await db().collection("utilisateurs").where("actif", "==", true).get();
  return s.docs.filter((d) => roles.includes(d.data().roleCaisse)).map((d) => d.id);
}
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(roles, message) {
  const uids = await uidsDe(roles);
  if (!uids.length) return 0;
  await journaliser(uids, message, "financier");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (jetons.length) {
    const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
      data: { titre: message.titre, corps: message.corps, url: message.url || "/?module=financier", tag: message.tag || "" }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
    await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  }
  return uids.length;
}
/**
 * Chaque jour à 8 h : dépenses à payer dans 3 jours, aujourd'hui ou en retard (une notification regroupée à la
 * comptabilité et à la Direction, une fois par dépense et par palier) ; le lundi, point des créances échues aux
 * mêmes personnes.
 */
export async function tournerEcheancesFinancier(jour = aujourdhui()) {
  const [engagementsBruts, opsSnap] = await Promise.all([tous("fin_engagements"), db().collection("fin_operations").where("categorie", "in", ["client", "fournisseur"]).get()]);
  const opsAttente = opsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const opsMap = new Map(opsAttente.map((o) => [o.id, o]));
  const engagements = engagementsBruts.map((e) => suivreCheques(e, opsMap));
  const alertes = alertesEcheances(engagements, jour);
  const nouvelles = [];
  for (const a of alertes) {
    const ref = db().doc(`fin_alertes_echeances/${a.cle.replace(/[/]/g, "_")}`);
    if ((await ref.get()).exists) continue;
    await ref.set({ ...a, engagement: { id: a.engagement.id, fournisseur: a.engagement.fournisseur, montant: a.engagement.montant }, at: Date.now() });
    nouvelles.push(a);
  }
  let envoyees = 0;
  if (nouvelles.length) {
    const libelle = { retard: "en retard", jour: "aujourd'hui", j3: "dans 3 jours ou moins" };
    const lignes = nouvelles.slice(0, 8).map((a) => `${a.engagement.fournisseur} ${formatF(a.engagement.montant)} (${libelle[a.palier]})`);
    const total = nouvelles.reduce((s, a) => s + a.engagement.montant, 0);
    envoyees = await prevenir(["DG", "RAF", "CAISSE"], {
      titre: `🗓 ${nouvelles.length} dépense(s) à payer : ${formatF(total)}`,
      corps: lignes.join(" · ") + (nouvelles.length > 8 ? ` … et ${nouvelles.length - 8} autre(s)` : ""), url: "/?module=financier", tag: `echeances-${jour}`,
    });
  }
  // Compte à rebours des chèques remis pas encore passés sur le compte (22/12/2026) : J-3, J-1, jour J, date dépassée
  const nouveauxCheques = [];
  for (const a of alertesCheques(opsAttente, jour)) {
    const ref = db().doc(`fin_alertes_echeances/${a.cle.replace(/[/]/g, "_")}`);
    if ((await ref.get()).exists) continue;
    await ref.set({ id: a.id, palier: a.palier, date: a.date, cle: a.cle, cheque: { id: a.op.id, categorie: a.op.categorie, numero: a.op.numero || "", montant: a.op.montant }, at: Date.now() });
    nouveauxCheques.push(a);
  }
  if (nouveauxCheques.length) {
    envoyees += await prevenir(["DG", "RAF", "CAISSE"], {
      ...messageChequesBientot(nouveauxCheques), tag: `cheques-${jour}`,
      url: nouveauxCheques.length === 1 ? `/?module=financier&operation=${nouveauxCheques[0].id}` : "/?module=financier&vue=cheques",
    });
  }
  if (new Date(`${jour}T12:00:00Z`).getUTCDay() === 1) {
    const [factures, encaissements, relances, cfg] = await Promise.all([tous("fin_factures"), tous("fin_encaissements"), tous("fin_relances"), lireConfig()]);
    const s = syntheseRecouvrement({ factures, encaissements, relances, delais: cfg.delaisClients || {} }, jour, { clients: clientsDe(cfg, factures, encaissements) });
    if (s.echu > 0) {
      const top = s.clients.filter((c) => c.echu > 0).slice(0, 5).map((c) => `${c.nom} ${formatF(c.echu)}`);
      await prevenir(["DG", "RAF", "CAISSE"], {
        titre: `📌 Recouvrement : ${formatF(s.echu)} échus`,
        corps: `${top.join(" · ")}. Plus de 90 jours : ${formatF(s.plus90)}. ${s.sansRelance.length} client(s) sans relance depuis 30 jours.`,
        url: "/?module=financier", tag: `recouvrement-${jour}`,
      });
    }
  }
  return { alertes: nouvelles.length, cheques: nouveauxCheques.length, envoyees };
}
export const echeancesFinancier = onSchedule({ schedule: "every day 08:00", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerEcheancesFinancier());

export const COMMANDES_RECOUVREMENT = {
  recouvrementFin, enregistrerFactureFin, annulerFactureFin, compterFactureFin, enregistrerEncaissementFin, annulerEncaissementFin,
  noterRelanceFin, enregistrerEngagementFin, emettreChequeEngagementFin, payerEngagementFin, annulerEngagementFin, importerRecouvrementDrive, envoyerEngagementCaisse,
  changerModeEngagementFin,
};
