// =============================================================
// « RH aujourd'hui » et recrutement (cahier et maquette de Mme SOULAMA du 16/12/2026). Logique : shared/rh/aujourdhui.js,
// shared/rh/recrutement.js. Tout est lu et écrit par commandes (aucune règle Firestore à publier).
// Commandes : rhAujourdhui (lecture du tableau), listerRecrutementRH, creerPosteRH, modifierPosteRH, ajouterCandidatureRH,
// deciderCandidatureRH, planifierEntretienRH, majEntretienRH, ouvrirCvRH ; v538 : modifierCandidatureRH (n° de CNI…),
// noterCandidatureRH (notes des tests), annulerNoteRH, ajouterTestViergeRH, retirerTestViergeRH, ouvrirTestViergeRH.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { fusionnerReferentiel, completude as completudeDossier } from "./shared/rh/dossiers.js";
import {
  presencesRH, mouvementsRH, dossiersRH, reprisesRH, pointagesParSite, actionsDuMatin, accesRhAujourdhui, PRISE_JOUR_DEFAUT,
} from "./shared/rh/aujourdhui.js";
import {
  nettoyerPoste, controlerPoste, nettoyerCandidature, controlerCandidature, deciderCandidature, nettoyerEntretien, controlerEntretien,
  indicateursRecrutement, ETATS_POSTE, STATUTS_CANDIDATURE, STATUTS_ENTRETIEN,
  normaliserCni, cniValide, MESSAGE_CNI, nettoyerEvaluation, controlerEvaluation, texteNote, TYPES_EVALUATION, APPRECIATIONS_EVAL,
  nettoyerTestVierge, controlerTestVierge, CATEGORIES_TEST, controlerDateRecrutement, STATUTS_CLOS, BAREME,
  MESSAGE_TELEPHONE_CANDIDAT, telephoneCandidatValide,
} from "./shared/rh/recrutement.js";
import { indexPlanning } from "./shared/planning/index.js";
import { validateursDuSite, mobilesDuSite, suppleantsDuSite } from "./shared/pointage/validateurs.js";
import { siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";

const db = () => getFirestore();
class ErreurRhJour extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRhJour(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const maintenant = () => new Date(); // Abidjan = UTC
const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
const decaler = (j, n) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const DUREE_LIEN_MS = 5 * 60 * 1000;

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
async function autorise(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!accesRhAujourdhui(u, cfg)) refus("Réservé au service RH et à la Direction.", "permission-denied");
  return { u, cfg };
}
const liste = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));

// ---------------------------------------------------------------- Tableau du jour
async function rhAujourdhui(request) {
  await autorise(request);
  await lireSitesConfig();
  const now = maintenant();
  const aujourdhui = jourDe(now);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) && request.data.date <= aujourdhui ? request.data.date : aujourdhui;
  const heure = date < aujourdhui ? "23:59" : now.toISOString().slice(11, 16);
  const veille = decaler(date, -1);
  const mois = [...new Set([decaler(date, -40), veille, date, decaler(date, 10)].map((j) => j.slice(0, 7)))];
  const { lireParticipants, lireConfigPointage } = await import("./pointage.js");
  const { casesDesMois } = await import("./planning.js");
  const [participants, configPointage, jours, conges, planningDocs, cases, affectations, demandes, remplacements, entrees, salaries, pieces, refDoc,
    postes, candidatures, entretiens] = await Promise.all([
    lireParticipants(),
    lireConfigPointage(),
    liste(db().collection("pointage_jours").where("date", "in", [veille, date])),
    liste(db().collection("rh_conges").where("fin", ">=", decaler(date, -1))),
    liste(db().collection("planning")),
    casesDesMois(mois),
    liste(db().collection("ops_affectations")),
    liste(db().collection("demandes").where("type", "in", ["transport", "ration", "repas"]).where("createdAt", ">=", Date.parse(`${decaler(date, -60)}T00:00:00Z`))),
    liste(db().collection("remplacements").where("dateDebut", ">=", decaler(date, -10))),
    liste(db().collection("rh_demandes_entree").orderBy("at", "desc").limit(300)),
    liste(db().collection("rh_salaries")),
    liste(db().collection("rh_documents")),
    db().doc("rh_config/referentiel").get(),
    liste(db().collection("rh_postes")),
    liste(db().collection("rh_candidatures")),
    liste(db().collection("rh_entretiens").where("date", ">=", decaler(date, -1))),
  ]);
  const index = indexPlanning(planningDocs);
  const superviseurs = (s) => [...validateursDuSite(configPointage, s), ...mobilesDuSite(configPointage, s), ...suppleantsDuSite(configPointage, s)].map((x) => x.nom);
  const pres = presencesRH({ date, heure, aujourdhui, participants, jours, conges, index, cases, affectations, superviseurs, heureDefaut: configPointage.heure || PRISE_JOUR_DEFAUT });
  const mouv = mouvementsRH({ date, demandes: demandes.filter((d) => !d.entrainement), remplacements, entrees, jours, participants, index, cases });
  const ref = fusionnerReferentiel(refDoc.data());
  const dossiers = dossiersRH({ aujourdhui: date, salaries, pieces, completude: (s) => completudeDossier(s, pieces, ref, date), demandes });
  // Feuille de présence des rations à vérifier : lignes et circuit, pour la voir sans quitter l'écran
  const feuilles = Object.fromEntries(demandes.filter((d) => dossiers.rations.some((r) => r.demande === d.id)).map((d) => [d.id, {
    num: d.num || "", site: d.site || "", total: d.total || 0, statut: d.statut, etape: d.etape,
    circuit: (d.circuit || []).map((e) => ({ niveau: e.niveau || e.role || "", nom: e.nom || "", fait: !!e.fait, par: e.fait?.by?.nom || "", at: e.fait?.at || null })),
    lignes: (d.lignes || []).map((l) => ({ date: l.date || "", nom: l.benef || l.nom || "", poste: l.poste || "", montant: Number(l.mt || l.montant || 0), wave: l.wave ? "oui" : "" })),
  }]));
  const recrutement = indicateursRecrutement({ postes, candidatures, entretiens, date });
  const absents = [...pres.repos, ...pres.conge, ...pres.arret];
  const reprises = reprisesRH({ date, absents });
  const actions = date === aujourdhui ? actionsDuMatin({ releves: mouv.releves, rations: dossiers.rations, entretiens: recrutement.entretiens, ...dossiers }) : [];
  const sites = [...new Set([...pres.attendus, ...pres.plusTard, ...absents].map((l) => l.site))].filter(Boolean)
    .sort((a, b) => (a === "Site non connu") - (b === "Site non connu") || a.localeCompare(b));
  return {
    date, aujourdhui, heure, situation: date < aujourdhui ? "fin" : "heure",
    presences: { attendus: pres.attendus, plusTard: pres.plusTard },
    repos: pres.repos, conge: pres.conge, arret: pres.arret.map((l) => ({ ...l, statut: "Arrêt (maladie)" })), reprises,
    montees: mouv.montees, arrivees: mouv.arrivees, descentes: mouv.descentes, releves: mouv.releves,
    habilitations: dossiers.habilitations, piecesManquantes: dossiers.piecesManquantes, rations: dossiers.rations, feuilles,
    recrutement: {
      postesOuverts: recrutement.postesOuverts.map(({ histo, description, ...p }) => p),
      candidaturesAExaminer: recrutement.candidaturesAExaminer.map(({ histo, ...c }) => c),
      entretiens: recrutement.entretiens.map(({ histo, ...e }) => e),
    },
    parSite: pointagesParSite(pres.attendus, pres.plusTard, jours.filter((j) => j.date === date)).map((x) => ({ ...x, site: x.site === "Site non connu" ? x.site : siteActuel(x.site) })),
    actions, sites,
  };
}

// ---------------------------------------------------------------- Recrutement
async function listerRecrutementRH(request) {
  await autorise(request);
  const [postes, candidatures, entretiens, tests, envoyes] = await Promise.all([
    liste(db().collection("rh_postes")), liste(db().collection("rh_candidatures")), liste(db().collection("rh_entretiens")),
    liste(db().collection("rh_tests_vierges")),
    liste(db().collection("rh_passages_test").where("statut", "==", "envoye")).catch(() => []),
  ]);
  // Registre (v618) : tests en ligne envoyés, pas encore corrigés (sans réponses ni photo)
  const passagesACorriger = envoyes.map((p) => ({ id: p.id, candidatureId: p.candidatureId || "", nom: p.candidat?.nom || "", cni: p.candidat?.cni || "",
    telephone: p.candidat?.telephone || "", date: p.debut ? jourDe(p.debut) : "", titre: p.titre || "" }));
  const testsVierges = tests.filter((t) => !t.retire).map(({ histo, ...t }) => t)
    .sort((a, b) => (a.categorie || "").localeCompare(b.categorie || "") || (a.titre || "").localeCompare(b.titre || "", "fr"));
  return { postes, candidatures, entretiens, testsVierges, passagesACorriger, etats: ETATS_POSTE, statuts: STATUTS_CANDIDATURE, statutsEntretien: STATUTS_ENTRETIEN,
    typesEvaluation: TYPES_EVALUATION, appreciations: APPRECIATIONS_EVAL, categoriesTest: CATEGORIES_TEST, bareme: BAREME };
}

async function creerPosteRH(request) {
  const { u } = await autorise(request);
  const p = nettoyerPoste(request.data);
  const err = controlerPoste(p);
  if (err) refus(err, "invalid-argument");
  const now = Date.now();
  const ref = db().collection("rh_postes").doc();
  await ref.set({ ...p, at: now, par: signature(u), histo: [{ at: now, par: signature(u), action: `Poste ouvert : ${p.intitule} (${p.site || p.service})` }] });
  return { ok: true, id: ref.id };
}

async function modifierPosteRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_postes/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Poste introuvable.", "not-found");
  const p = nettoyerPoste({ ...s.data(), ...request.data });
  const err = controlerPoste(p);
  if (err) refus(err, "invalid-argument");
  const changes = [];
  if (p.etat !== s.data().etat) changes.push(`état : ${ETATS_POSTE[p.etat].libelle}`);
  if (p.intitule !== s.data().intitule) changes.push(`intitulé : ${p.intitule}`);
  if (p.site !== s.data().site) changes.push(`site : ${p.site}`);
  if ((p.responsable?.nom || "") !== (s.data().responsable?.nom || "")) changes.push(`responsable : ${p.responsable?.nom || "aucun"}`);
  await ref.update({ ...p, majLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Poste modifié${changes.length ? ` (${changes.join(", ")})` : ""}` }) });
  return { ok: true };
}

async function ajouterCandidatureRH(request) {
  const { u } = await autorise(request);
  const c = nettoyerCandidature(request.data);
  const err = controlerCandidature(c, { aujourdhui: jourDe(Date.now()) });
  if (err) refus(err, "invalid-argument");
  const poste = await db().doc(`rh_postes/${c.posteId}`).get();
  if (!poste.exists) refus("Poste introuvable.", "not-found");
  if (c.cv) {
    const [existe] = await getStorage().bucket().file(c.cv.path).exists().catch(() => [false]);
    if (!existe) refus("Le CV n'a pas été reçu : renvoyez-le.");
  }
  const memes = (await liste(db().collection("rh_candidatures").where("cni", "==", c.cni))).filter((x) => x.cni === c.cni);
  const now = Date.now();
  const ref = db().collection("rh_candidatures").doc();
  await ref.set({ ...c, poste: poste.data().intitule, site: poste.data().site || poste.data().service || "", statut: "a_examiner", at: now, par: signature(u),
    histo: [{ at: now, par: signature(u), action: `Candidature reçue le ${c.recuLe.split("-").reverse().join("/")}` }] });
  if (poste.data().etat === "ouvert") await poste.ref.update({ etat: "candidatures" });
  // Même n° de CNI déjà enregistré : la personne a déjà été vue (autre poste, autre session de tests)
  const dejaVu = memes.map((x) => ({ id: x.id, nom: x.nom, poste: x.poste, statut: x.statut, recuLe: x.recuLe }));
  return { ok: true, id: ref.id, dejaVu };
}

async function modifierCandidatureRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Candidature introuvable.", "not-found");
  const avant = s.data();
  const d = request.data || {};
  const maj = {};
  if (d.nom !== undefined) { const n = texte(d.nom, 100).toUpperCase(); if (n.length < 3) refus("Indiquez le nom du candidat.", "invalid-argument"); maj.nom = n; }
  if (d.cni !== undefined) { const c = normaliserCni(d.cni); if (!cniValide(c)) refus(MESSAGE_CNI, "invalid-argument"); maj.cni = c; }
  if (d.telephone !== undefined) {
    maj.telephone = String(d.telephone ?? "").replace(/\D/g, "").slice(-10);
    if (!telephoneCandidatValide(maj.telephone) && (maj.telephone || avant.telephone)) refus(MESSAGE_TELEPHONE_CANDIDAT, "invalid-argument");
  }
  if (d.note !== undefined) maj.note = texte(d.note, 1000);
  const changes = Object.keys(maj).filter((k) => maj[k] !== (avant[k] ?? ""));
  if (!changes.length) return { ok: true, inchange: true };
  const libelles = { nom: "nom", cni: "n° de CNI", telephone: "téléphone", note: "note" };
  await ref.update({ ...maj, majLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Fiche modifiée (${changes.map((k) => libelles[k]).join(", ")})` }) });
  if (maj.nom) {
    const ents = await liste(db().collection("rh_entretiens").where("candidatureId", "==", s.id));
    await Promise.all(ents.map((e) => db().doc(`rh_entretiens/${e.id}`).update({ candidat: maj.nom })));
  }
  return { ok: true };
}

/** Note d'un test (écrit, pratique, entretien…) : ajoutée à la fiche du candidat */
async function noterCandidatureRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Candidature introuvable.", "not-found");
  const e = nettoyerEvaluation(request.data);
  const err = controlerEvaluation(e, { aujourdhui: jourDe(Date.now()) });
  if (err) refus(err, "invalid-argument");
  const ev = { id: `ev${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...e, at: Date.now(), par: signature(u), annulee: false };
  await ref.update({ evaluations: FieldValue.arrayUnion(ev),
    histo: FieldValue.arrayUnion({ at: ev.at, par: signature(u), action: `Note ${TYPES_EVALUATION[e.type].toLowerCase()}${e.intitule ? ` (${e.intitule})` : ""} : ${texteNote(e)}` }) });
  return { ok: true, id: ev.id };
}

/** Une note se corrige en l'annulant (motif) puis en saisissant la bonne : rien ne s'efface */
async function annulerNoteRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 3) refus("Indiquez le motif de l'annulation de la note.", "invalid-argument");
  const evId = texte(request.data?.evaluationId, 80);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Candidature introuvable.", "not-found");
    const evals = s.data().evaluations || [];
    const ev = evals.find((x) => x.id === evId);
    if (!ev || ev.annulee) refus("Note introuvable ou déjà annulée.", "not-found");
    tx.update(ref, { evaluations: evals.map((x) => (x.id === evId ? { ...x, annulee: true, annulation: { at: Date.now(), par: signature(u), motif } } : x)),
      histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Note annulée (${texteNote(ev)}) : ${motif}` }) });
    return { ok: true };
  });
}

async function deciderCandidatureRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Candidature introuvable.", "not-found");
  const note = texte(request.data?.note, 500);
  const dateRecrutement = texte(request.data?.dateRecrutement, 10);
  const r = deciderCandidature(s.data(), texte(request.data?.decision, 20), note, { dateRecrutement, aujourdhui: jourDe(Date.now()) });
  if (r.erreur) refus(r.erreur, "invalid-argument");
  const now = Date.now();
  const recrutement = r.statut === "embauchee" ? { date: dateRecrutement || null, at: now, par: signature(u) }
    : s.data().statut === "embauchee" ? null : s.data().recrutement || null;
  const annule = s.data().statut === "embauchee" ? "Recrutement annulé · " : "";
  await ref.update({ statut: r.statut, revue: { at: now, par: signature(u), note }, recrutement,
    histo: FieldValue.arrayUnion({ at: now, par: signature(u),
      action: `${annule}${STATUTS_CANDIDATURE[r.statut]}${r.statut === "embauchee" && dateRecrutement ? ` le ${dateRecrutement.split("-").reverse().join("/")}` : ""}${note ? ` : ${note}` : ""}` }) });
  return { ok: true };
}

/** Date de recrutement d'une personne recrutée (elle peut venir après la décision) */
async function dateRecrutementRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Candidature introuvable.", "not-found");
  if (s.data().statut !== "embauchee") refus("Cette personne n'est pas marquée « Recrutée ».");
  const date = texte(request.data?.date, 10);
  const err = controlerDateRecrutement(date, { recuLe: s.data().recuLe, aujourdhui: jourDe(Date.now()) });
  if (err) refus(err, "invalid-argument");
  const avant = s.data().recrutement?.date || null;
  if (avant === date) refus("Aucun changement.");
  const now = Date.now();
  await ref.update({ recrutement: { ...(s.data().recrutement || {}), date, majLe: now, majPar: signature(u) },
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Date de recrutement : ${avant ? `${avant.split("-").reverse().join("/")} → ` : ""}${date.split("-").reverse().join("/")}` }) });
  return { ok: true };
}

async function planifierEntretienRH(request) {
  const { u } = await autorise(request);
  const e = nettoyerEntretien(request.data);
  const err = controlerEntretien(e);
  if (err) refus(err, "invalid-argument");
  const c = await db().doc(`rh_candidatures/${e.candidatureId}`).get();
  if (!c.exists) refus("Candidature introuvable.", "not-found");
  if (STATUTS_CLOS.includes(c.data().statut)) refus("Cette candidature est close.");
  const now = Date.now();
  const ref = db().collection("rh_entretiens").doc();
  await ref.set({ ...e, posteId: c.data().posteId, poste: c.data().poste, site: c.data().site, candidat: c.data().nom, statut: "prevu", at: now, par: signature(u),
    histo: [{ at: now, par: signature(u), action: `Entretien prévu le ${e.date.split("-").reverse().join("/")} à ${e.heure} avec ${e.interlocuteur}` }] });
  await c.ref.update({ statut: "entretien", histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Entretien prévu le ${e.date.split("-").reverse().join("/")} à ${e.heure}` }) });
  const poste = await db().doc(`rh_postes/${c.data().posteId}`).get();
  if (poste.exists && ["ouvert", "candidatures"].includes(poste.data().etat)) await poste.ref.update({ etat: "entretiens" });
  return { ok: true, id: ref.id };
}

async function majEntretienRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_entretiens/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Entretien introuvable.", "not-found");
  const statut = texte(request.data?.statut, 10);
  if (!["fait", "annule"].includes(statut)) refus("Choix inconnu.", "invalid-argument");
  const compteRendu = texte(request.data?.compteRendu, 1000);
  if (statut === "annule" && compteRendu.length < 3) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  // Entretien fait : la note de l'entretien (facultative) va aussi sur la fiche du candidat
  let ev = null;
  if (statut === "fait" && request.data?.note !== undefined && String(request.data.note ?? "").trim() !== "") {
    const e = nettoyerEvaluation({ ...request.data, type: "entretien", date: s.data().date, intitule: s.data().poste, commentaire: compteRendu, entretienId: s.id });
    const err = controlerEvaluation(e, { aujourdhui: jourDe(Date.now()) });
    if (err) refus(err, "invalid-argument");
    ev = { id: `ev${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...e, at: Date.now(), par: signature(u), annulee: false };
  }
  await ref.update({ statut, compteRendu, ...(ev ? { note: { note: ev.note, sur: ev.sur, appreciation: ev.appreciation } } : {}), majLe: Date.now(),
    histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Entretien ${STATUTS_ENTRETIEN[statut].toLowerCase()}${ev ? ` (note ${texteNote(ev)})` : ""}${compteRendu ? ` : ${compteRendu}` : ""}` }) });
  if (ev && s.data().candidatureId) {
    const cref = db().doc(`rh_candidatures/${s.data().candidatureId}`);
    if ((await cref.get()).exists) await cref.update({ evaluations: FieldValue.arrayUnion(ev), histo: FieldValue.arrayUnion({ at: ev.at, par: signature(u), action: `Note de l'entretien : ${texteNote(ev)}` }) });
  }
  return { ok: true };
}

async function ouvrirCvRH(request) {
  await autorise(request);
  const s = await db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`).get();
  if (!s.exists || !s.data().cv?.path) refus("Pas de CV pour cette candidature.", "not-found");
  let url;
  try {
    [url] = await getStorage().bucket().file(s.data().cv.path).getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4" });
  } catch (e) {
    console.error("Lien du CV :", e);
    refus("Le serveur ne peut pas ouvrir le CV pour l'instant. Prévenez le support.", "internal");
  }
  return { ok: true, url, pdf: !!s.data().cv.pdf };
}

// ---------------------------------------------------------------- Tests vierges à télécharger
async function lienFichier(path, nom) {
  try {
    const [url] = await getStorage().bucket().file(path).getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4",
      responseDisposition: `attachment; filename="${String(nom || "test").replace(/[^\w.\- ]/g, "_")}"` });
    return url;
  } catch (e) {
    console.error("Lien du test vierge :", e);
    return refus("Le serveur ne peut pas ouvrir ce fichier pour l'instant. Prévenez le support.", "internal");
  }
}

async function ajouterTestViergeRH(request) {
  const { u } = await autorise(request);
  const t = nettoyerTestVierge(request.data);
  const err = controlerTestVierge(t);
  if (err) refus(err, "invalid-argument");
  const [existe] = await getStorage().bucket().file(t.fichier.path).exists().catch(() => [false]);
  if (!existe) refus("Le fichier n'a pas été reçu : renvoyez-le.");
  const now = Date.now();
  const ref = db().collection("rh_tests_vierges").doc();
  await ref.set({ ...t, retire: false, at: now, par: signature(u), histo: [{ at: now, par: signature(u), action: `Test vierge ajouté : ${t.titre}` }] });
  return { ok: true, id: ref.id };
}

async function retirerTestViergeRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_tests_vierges/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists || s.data().retire) refus("Test introuvable.", "not-found");
  await ref.update({ retire: true, retireLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Test retiré de la liste" }) });
  return { ok: true };
}

async function ouvrirTestViergeRH(request) {
  await autorise(request);
  const s = await db().doc(`rh_tests_vierges/${texte(request.data?.id, 80)}`).get();
  if (!s.exists || s.data().retire || !s.data().fichier?.path) refus("Test introuvable.", "not-found");
  const url = await lienFichier(s.data().fichier.path, s.data().fichier.nom);
  return { ok: true, url, nom: s.data().fichier.nom };
}


// ---------------------------------------------------------------- Registre des entretiens et des tests (v618)
// Mme SOULAMA (30/12/2026) : « la totalité des entretiens et des tests effectués, avec les noms et prénoms, la CNI et les
// dates ; Oumou et Fatima vont remplir ». Une saisie retrouve la personne par son n° de CNI (sinon crée sa candidature) et
// ajoute l'entretien ou le test sur sa fiche ; la note peut venir plus tard.
async function enregistrerRegistreRH(request) {
  const { u } = await autorise(request);
  const d = request.data || {};
  const aujourdhui = jourDe(Date.now());
  const nom = texte(d.nom, 100).toUpperCase();
  const cni = normaliserCni(d.cni);
  const telephone = String(d.telephone ?? "").replace(/\D/g, "").slice(-10);
  if (nom.length < 3) refus("Indiquez le nom et les prénoms de la personne.", "invalid-argument");
  if (!cniValide(cni)) refus(MESSAGE_CNI, "invalid-argument");
  if (telephone && telephone.length !== 10) refus(MESSAGE_TELEPHONE_CANDIDAT, "invalid-argument");
  const e = nettoyerEvaluation(d);
  const err = controlerEvaluation(e, { aujourdhui, noteFacultative: true });
  if (err) refus(err, "invalid-argument");
  const posteId = texte(d.posteId, 80);
  let poste = null;
  if (posteId) {
    const ps = await db().doc(`rh_postes/${posteId}`).get();
    if (!ps.exists) refus("Poste introuvable.", "not-found");
    poste = { id: ps.id, ...ps.data() };
  }
  const now = Date.now();
  const ev = { id: `ev${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...e, at: now, par: signature(u), annulee: false, registre: true };
  const action = { at: now, par: signature(u), action: `${TYPES_EVALUATION[e.type]} du ${e.date.split("-").reverse().join("/")}${e.intitule ? ` (${e.intitule})` : ""} : ${texteNote(e)}` };
  const memes = (await liste(db().collection("rh_candidatures").where("cni", "==", cni))).filter((c) => c.cni === cni && c.statut !== "refusee")
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  const meme = memes.find((c) => !posteId || c.posteId === posteId) || memes[0];
  // Téléphone obligatoire (v619), sauf s'il est déjà sur la fiche de la même CNI
  if (!telephone && !meme?.telephone) refus(MESSAGE_TELEPHONE_CANDIDAT, "invalid-argument");
  if (meme) {
    const histos = [action];
    if (telephone && meme.telephone && telephone !== meme.telephone) histos.push({ at: now, par: signature(u), action: `Téléphone changé (registre) : ${meme.telephone} → ${telephone}` });
    await db().doc(`rh_candidatures/${meme.id}`).update({ evaluations: FieldValue.arrayUnion(ev), histo: FieldValue.arrayUnion(...histos),
      ...(telephone && telephone !== meme.telephone ? { telephone } : {}) });
    return { ok: true, id: meme.id, nouvelle: false, nom: meme.nom };
  }
  const ref = db().collection("rh_candidatures").doc();
  await ref.set({
    posteId: poste?.id || "", poste: poste?.intitule || texte(d.poste, 120) || "Sans poste précis", site: poste?.site || poste?.service || texte(d.site, 80) || "",
    nom, cni, telephone, recuLe: e.date, cv: null, note: "", statut: "a_examiner", source: "registre", evaluations: [ev],
    at: now, par: signature(u), histo: [{ at: now, par: signature(u), action: "Personne ajoutée depuis le registre des entretiens et tests" }, action],
  });
  if (poste && poste.etat === "ouvert") await db().doc(`rh_postes/${poste.id}`).update({ etat: "candidatures" });
  return { ok: true, id: ref.id, nouvelle: true, nom };
}

/** Mettre la note d'un entretien ou d'un test enregistré sans note */
async function completerNoteRH(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_candidatures/${texte(request.data?.id, 80)}`);
  const evId = texte(request.data?.evaluationId, 80);
  const aujourdhui = jourDe(Date.now());
  const fait = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Candidature introuvable.", "not-found");
    const evals = s.data().evaluations || [];
    const i = evals.findIndex((x) => x.id === evId && !x.annulee);
    if (i < 0) refus("Entretien ou test introuvable.", "not-found");
    if (evals[i].note !== null && evals[i].note !== undefined) refus("Cette note est déjà mise : annulez-la puis saisissez la bonne.");
    const e = nettoyerEvaluation({ ...evals[i], note: request.data?.note, appreciation: request.data?.appreciation ?? evals[i].appreciation,
      commentaire: request.data?.commentaire ?? evals[i].commentaire });
    const err = controlerEvaluation(e, { aujourdhui });
    if (err) refus(err, "invalid-argument");
    const maj = [...evals];
    maj[i] = { ...evals[i], note: e.note, sur: e.sur, appreciation: e.appreciation, commentaire: e.commentaire, noteLe: Date.now(), notePar: signature(u) };
    tx.update(ref, { evaluations: maj, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: `Note mise (${TYPES_EVALUATION[e.type].toLowerCase()} du ${e.date.split("-").reverse().join("/")}) : ${texteNote(e)}` }) });
    return true;
  });
  return { ok: fait };
}

export const COMMANDES_RH_AUJOURDHUI = {
  enregistrerRegistreRH, completerNoteRH,
  rhAujourdhui, listerRecrutementRH, creerPosteRH, modifierPosteRH, ajouterCandidatureRH, deciderCandidatureRH, dateRecrutementRH, planifierEntretienRH, majEntretienRH, ouvrirCvRH,
  modifierCandidatureRH, noterCandidatureRH, annulerNoteRH, ajouterTestViergeRH, retirerTestViergeRH, ouvrirTestViergeRH,
};
