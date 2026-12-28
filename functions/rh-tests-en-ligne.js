// =============================================================
// Tests en ligne des candidats (v594, Mme SOULAMA, 27/12/2026). Logique : shared/rh/tests-en-ligne.js.
// Côté RH (compte RH, Direction) : listerTestsEnLigne, imagesTestEnLigne, enregistrerTestEnLigne, retirerTestEnLigne, ouvrirSeanceTest,
// fermerSeanceTest, passageTestEnLigne, corrigerPassageTest.
// Côté candidat, SANS connexion (règles Firestore et SANS_CONNEXION de comptes.js) : testCandidatOuvrir (code de la
// séance, identité, photo, position), testCandidatEnvoyer (réponses). v596 : testCandidatInfo (le code est-il bon, le test a-t-il
// des questions orales : le micro est essayé avant de commencer) et testCandidatOral (réponse orale, envoyée en morceaux). Le candidat ne reçoit jamais les bonnes réponses ni
// sa note. Le test envoyé est rattaché à sa candidature (même n° de CNI) ou en crée une « à examiner ».
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { contexteCommande } from "./code-personnel.js";
import { MODELES_TESTS, resumeModeles } from "./modeles-tests/index.js";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { accesRhAujourdhui } from "./shared/rh/aujourdhui.js";
import { journaliser } from "./journal-notifications.js";
import {
  nettoyerTest, controlerTest, questionsPourCandidat, nouveauCode, normaliserCode, finSeance, seanceOuverte, nettoyerCandidat,
  controlerCandidat, nettoyerGps, nettoyerReponses, corrigerAuto, nettoyerNotesEcrits, noteSur100Passage, aDesEcrits, enRetard,
  totalPoints, nettoyerSortie, ecritsANoter, nbOraux, typeAudio, nettoyerNiveaux, analyserFluidite, TYPES_AUDIO, TAILLE_MORCEAU, MAX_MORCEAUX,
  MAX_AUDIO_OCTETS, MIN_AUDIO_OCTETS, GRACE_MS, melangerChoix, PREFIXE_IMAGES, MESSAGE_TEST_ROUVERT, MESSAGE_CODE, MESSAGE_PHOTO, MESSAGE_GPS, MAX_PASSAGES_SEANCE, TYPES_QUESTION, STATUTS_PASSAGE,
} from "./shared/rh/tests-en-ligne.js";

const db = () => getFirestore();
class ErreurTest extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurTest(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
const liste = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const MAX_PHOTO_OCTETS = 600 * 1024;

async function autorise(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!accesRhAujourdhui(u, cfg)) refus("Réservé au service RH et à la Direction.", "permission-denied");
  return { u, cfg };
}

async function lien(path, minutes) {
  try {
    const [url] = await getStorage().bucket().file(path).getSignedUrl({ action: "read", expires: Date.now() + minutes * 60000, version: "v4" });
    return url;
  } catch (e) {
    console.error("Lien signé (tests en ligne) :", e.message);
    return null;
  }
}

// ================================================================ Côté RH
async function listerTestsEnLigne(request) {
  const { u } = await autorise(request);
  // v607 : les modèles prêts à l'emploi s'installent tout seuls à la première ouverture (jamais réinstallés après un retrait par la RH)
  await installerModelesManquants(u);
  const depuis = Date.now() - 62 * 86400000;
  const [tests, seances, passages, postes] = await Promise.all([
    liste(db().collection("rh_tests_en_ligne")),
    liste(db().collection("rh_seances_test").where("at", ">=", depuis)),
    liste(db().collection("rh_passages_test").where("debut", ">=", depuis)),
    liste(db().collection("rh_postes")),
  ]);
  const now = Date.now();
  return {
    tests: tests.filter((t) => !t.retire).map(({ histo, ...t }) => ({ ...t, total: totalPoints(t.questions) }))
      .sort((a, b) => String(a.titre).localeCompare(String(b.titre), "fr")),
    seances: seances.map((s) => ({ ...s, active: seanceOuverte(s, now) })).sort((a, b) => b.at - a.at),
    passages: passages.map(({ questions, jeton, reponses, ...p }) => ({
      ...p, oraux: undefined, nbQuestions: (questions || []).length, ecritsANoter: ecritsANoter({ questions, ecrits: p.ecrits }), nbOraux: nbOraux(questions),
    })).sort((a, b) => b.debut - a.debut),
    postes: postes.filter((p) => !["pourvu", "annule"].includes(p.etat)).map((p) => ({ id: p.id, intitule: p.intitule, site: p.site || p.service || "" })),
    types: Object.fromEntries(Object.entries(TYPES_QUESTION).map(([k, v]) => [k, v.libelle])),
    statuts: STATUTS_PASSAGE,
    // v606 : modèles prêts à l'emploi (titre et chiffres seulement) et, pour chacun, le test déjà installé
    modeles: resumeModeles().map((m) => ({ ...m, installe: tests.find((t) => t.modele === m.id && !t.retire)?.id || null })),
  };
}

/** v606 : installer un modèle de test (images copiées dans Storage, test créé ; la RH peut ensuite le modifier).
 *  Déjà installé : renvoie le test existant, sauf « encore » (deuxième copie, par exemple pour une version modifiée). */
async function installerModeleTestRH(request) {
  const { u } = await autorise(request);
  const id = texte(request.data?.modele, 60);
  const m = Object.prototype.hasOwnProperty.call(MODELES_TESTS, id) ? MODELES_TESTS[id] : null;
  if (!m) refus("Modèle inconnu.", "not-found");
  const deja = (await liste(db().collection("rh_tests_en_ligne").where("modele", "==", id))).find((t) => !t.retire);
  if (deja && request.data?.encore !== true) return { ok: true, id: deja.id, deja: true };
  return { ok: true, id: await installerModele(u, id, db().collection("rh_tests_en_ligne").doc()) };
}

/** v607 : modèles jamais installés (aucun test, même retiré, qui en vient) : installés sous un identifiant fixe
 *  (« modele-… », create : deux ouvertures en même temps n'en font qu'un). Pas en « voir comme » (lecture seule). */
async function installerModelesManquants(u) {
  if (contexteCommande.getStore()?.voirComme) return;
  for (const id of Object.keys(MODELES_TESTS)) {
    try {
      const ref = db().doc(`rh_tests_en_ligne/modele-${id}`);
      if ((await ref.get()).exists) continue;
      if ((await liste(db().collection("rh_tests_en_ligne").where("modele", "==", id))).length) continue;
      await installerModele(u, id, ref, true);
    } catch (e) {
      if (!/already exists|ALREADY_EXISTS/i.test(String(e?.message || e?.code))) console.error("Installation automatique du modèle", id, e.message);
    }
  }
}

async function installerModele(u, id, ref, auto = false) {
  const m = MODELES_TESTS[id];
  const bucket = getStorage().bucket();
  const chemins = {};
  for (const fichier of [...new Set(m.questions.map((x) => x.image?.fichier).filter(Boolean))]) {
    const path = `${PREFIXE_IMAGES}modeles/${id}/${fichier}`;
    const contenu = readFileSync(new URL(`./modeles-tests/${m.dossier}/${fichier}`, import.meta.url));
    await bucket.file(path).save(contenu, { contentType: fichier.endsWith(".png") ? "image/png" : "image/jpeg", resumable: false });
    chemins[fichier] = path;
  }
  const t = nettoyerTest({ ...m, questions: m.questions.map(({ image, ...x }) => ({ ...x, image: image?.fichier ? { path: chemins[image.fichier] } : null })) });
  const err = controlerTest(t);
  if (err) refus(`Modèle incomplet : ${err}`);
  const now = Date.now();
  const action = `Test installé ${auto ? "automatiquement " : ""}depuis le modèle « ${m.titre} » (${t.questions.length} questions)`;
  const doc = { ...t, modele: id, retire: false, at: now, par: signature(u), histo: [{ at: now, par: signature(u), action }] };
  if (auto) await ref.create(doc); else await ref.set(doc);
  return ref.id;
}

async function enregistrerTestEnLigne(request) {
  const { u } = await autorise(request);
  const t = nettoyerTest(request.data);
  const err = controlerTest(t);
  if (err) refus(err, "invalid-argument");
  const images = t.questions.filter((q) => q.image).map((q) => q.image.path);
  for (const p of images) {
    const [existe] = await getStorage().bucket().file(p).exists().catch(() => [false]);
    if (!existe) refus("Une image n'a pas été reçue : renvoyez-la.");
  }
  const id = texte(request.data?.id, 80);
  const now = Date.now();
  if (id) {
    const ref = db().doc(`rh_tests_en_ligne/${id}`);
    const s = await ref.get();
    if (!s.exists || s.data().retire) refus("Test introuvable.", "not-found");
    await ref.update({ ...t, majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Test modifié (${t.questions.length} questions)` }) });
    return { ok: true, id };
  }
  const ref = db().collection("rh_tests_en_ligne").doc();
  await ref.set({ ...t, retire: false, at: now, par: signature(u), histo: [{ at: now, par: signature(u), action: `Test créé (${t.questions.length} questions)` }] });
  return { ok: true, id: ref.id };
}

async function retirerTestEnLigne(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_tests_en_ligne/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists || s.data().retire) refus("Test introuvable.", "not-found");
  await ref.update({ retire: true, retireLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Test retiré" }) });
  return { ok: true };
}

/** Images d'un test (pour le modifier) : liens valables 30 minutes */
async function imagesTestEnLigne(request) {
  await autorise(request);
  const s = await db().doc(`rh_tests_en_ligne/${texte(request.data?.id, 80)}`).get();
  if (!s.exists) refus("Test introuvable.", "not-found");
  const images = {};
  for (const q of s.data().questions || []) if (q.image?.path) images[q.image.path] = await lien(q.image.path, 30);
  return { ok: true, images };
}

/** La RH ouvre une séance : un code à 6 chiffres, valable jusqu'à ce soir (ou le nombre d'heures demandé) */
async function ouvrirSeanceTest(request) {
  const { u } = await autorise(request);
  const t = await db().doc(`rh_tests_en_ligne/${texte(request.data?.testId, 80)}`).get();
  if (!t.exists || t.data().retire) refus("Test introuvable.", "not-found");
  let poste = null;
  const posteId = texte(request.data?.posteId, 80);
  if (posteId) {
    const p = await db().doc(`rh_postes/${posteId}`).get();
    if (!p.exists) refus("Poste introuvable.", "not-found");
    poste = { id: p.id, intitule: p.data().intitule, site: p.data().site || p.data().service || "" };
  }
  const now = Date.now();
  const ouvertes = await liste(db().collection("rh_seances_test").where("ouverte", "==", true));
  const pris = new Set(ouvertes.filter((s) => seanceOuverte(s, now)).map((s) => s.code));
  let code = nouveauCode();
  for (let i = 0; i < 20 && pris.has(code); i++) code = nouveauCode();
  if (pris.has(code)) refus("Trop de séances ouvertes : fermez-en une.");
  const ref = db().collection("rh_seances_test").doc();
  const seance = { testId: t.id, titre: t.data().titre, posteId: poste?.id || null, poste: poste?.intitule || "", site: poste?.site || "",
    code, ouverte: true, expire: finSeance(now, request.data?.heures), at: now, par: signature(u), passages: 0 };
  await ref.set(seance);
  return { ok: true, id: ref.id, code, expire: seance.expire };
}

async function fermerSeanceTest(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_seances_test/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Séance introuvable.", "not-found");
  await ref.update({ ouverte: false, fermeLe: Date.now(), fermePar: signature(u) });
  return { ok: true };
}

async function passageTestEnLigne(request) {
  await autorise(request);
  const s = await db().doc(`rh_passages_test/${texte(request.data?.id, 80)}`).get();
  if (!s.exists) refus("Test introuvable.", "not-found");
  const { jeton, ...p } = s.data();
  const photo = p.photo?.path ? await lien(p.photo.path, 10) : null;
  const images = {};
  for (const q of p.questions || []) if (q.image?.path) images[q.id] = await lien(q.image.path, 10);
  const audios = {};
  for (const [qid, o] of Object.entries(p.oraux || {})) if (o?.path) audios[qid] = await lien(o.path, 30);
  const test = p.testId ? (await db().doc(`rh_tests_en_ligne/${p.testId}`).get()).data() : null;
  return { ok: true, passage: { id: s.id, ...p }, photo, images, audios, guideRh: test?.guideRh || "" };
}

/** Notes des réponses écrites ; quand tout est noté, la note sur 100 va dans la candidature */
async function corrigerPassageTest(request) {
  const { u } = await autorise(request);
  const ref = db().doc(`rh_passages_test/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Test introuvable.", "not-found");
  const p = s.data();
  if (p.statut === "en_cours") refus("Le candidat n'a pas encore envoyé son test.");
  const ecrits = { ...(p.ecrits || {}), ...nettoyerNotesEcrits(p.questions, request.data?.notes) };
  const note = noteSur100Passage(p.questions, p.auto, ecrits);
  const maj = { ecrits, note, commentaire: texte(request.data?.commentaire, 1000) || p.commentaire || "", corrigeLe: Date.now(), corrigePar: signature(u) };
  if (note !== null) {
    maj.statut = "corrige";
    maj.evaluationId = await noterCandidature(p.candidatureId, p, note, u, p.evaluationId);
  }
  await ref.update({ ...maj, histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: note === null ? "Correction en cours" : `Corrigé : ${String(note).replace(".", ",")}/100` }) });
  return { ok: true, note };
}

/** Note du test dans la fiche du candidat (une ancienne note du même test est annulée, rien ne s'efface) */
async function noterCandidature(candidatureId, p, note, u, ancienne) {
  if (!candidatureId) return null;
  const ref = db().doc(`rh_candidatures/${candidatureId}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return null;
    const par = u ? signature(u) : { uid: null, nom: "Test en ligne" };
    const now = Date.now();
    let evals = s.data().evaluations || [];
    if (ancienne) evals = evals.map((x) => (x.id === ancienne && !x.annulee ? { ...x, annulee: true, annulation: { at: now, par, motif: "Test en ligne corrigé à nouveau" } } : x));
    const ev = { id: `ev${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, type: "test_ecrit", intitule: `Test en ligne : ${p.titre}`,
      date: jourDe(p.debut), note, sur: 100, appreciation: "", commentaire: "", entretienId: null, passageId: p.id || null, at: now, par, annulee: false };
    tx.update(ref, { evaluations: [...evals, ev], histo: FieldValue.arrayUnion({ at: now, par, action: `Note test en ligne (${p.titre}) : ${String(note).replace(".", ",")}/100` }) });
    return ev.id;
  });
}

// ================================================================ Côté candidat (sans connexion)
async function testCandidatOuvrir(request) {
  const d = request.data || {};
  const code = normaliserCode(d.code);
  if (code.length !== 6) refus("Le code a 6 chiffres. Demandez-le à la personne des ressources humaines.", "invalid-argument");
  const now = Date.now();
  const seances = (await liste(db().collection("rh_seances_test").where("code", "==", code))).filter((s) => seanceOuverte(s, now));
  if (!seances.length) refus(MESSAGE_CODE, "not-found");
  const seance = seances[0];
  const c = nettoyerCandidat(d);
  const err = controlerCandidat(c);
  if (err) refus(err, "invalid-argument");
  const gps = nettoyerGps(d.gps);
  if (!gps) refus(MESSAGE_GPS, "invalid-argument");
  const t = await db().doc(`rh_tests_en_ligne/${seance.testId}`).get();
  if (!t.exists || t.data().retire) refus(MESSAGE_CODE, "not-found");
  const test = t.data();

  // Même personne, même séance : reprise si le test est en cours (téléphone rechargé), refus s'il est déjà envoyé
  const memes = (await liste(db().collection("rh_passages_test").where("seanceId", "==", seance.id))).filter((p) => p.candidat?.cni === c.cni);
  const envoye = memes.find((p) => p.statut !== "en_cours");
  if (envoye) refus("Vous avez déjà passé ce test. Merci, la personne des ressources humaines vous contactera.");
  // Test déjà commencé puis rouvert avec le code : le candidat est sorti de l'application, le test est terminé
  const enCours = memes.find((p) => p.statut === "en_cours");
  if (enCours) {
    await terminerPassage(db().doc(`rh_passages_test/${enCours.id}`), { ...enCours }, {}, nettoyerSortie({ raison: "rouvert" }, now), now);
    refus(MESSAGE_TEST_ROUVERT);
  }

  const photo = String(d.photo || "");
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(photo);
  if (!m) refus(MESSAGE_PHOTO, "invalid-argument");
  const octets = Buffer.from(m[1], "base64");
  if (octets.length < 2000 || octets.length > MAX_PHOTO_OCTETS) refus("Photo illisible ou trop lourde : reprenez-la.", "invalid-argument");

  const ref = db().collection("rh_passages_test").doc();
  const path = `rh/candidats/${ref.id}.jpg`;
  await getStorage().bucket().file(path).save(octets, { contentType: "image/jpeg", resumable: false });
  const jeton = randomBytes(18).toString("hex");
  const passage = {
    seanceId: seance.id, testId: t.id, titre: test.titre, posteId: seance.posteId || null, poste: seance.poste || "", site: seance.site || "",
    candidat: c, photo: { path }, gps, questions: test.melanger ? melangerChoix(test.questions) : test.questions, consignes: test.consignes || "", dureeMin: test.dureeMin,
    jeton, debut: now, finPrevue: now + test.dureeMin * 60000, fin: null, enRetard: false, reponses: {}, auto: null, ecrits: {}, note: null,
    statut: "en_cours", candidatureId: null, evaluationId: null, histo: [{ at: now, action: "Test commencé" }],
  };
  await db().runTransaction(async (tx) => {
    const sref = db().doc(`rh_seances_test/${seance.id}`);
    const ss = await tx.get(sref);
    if ((ss.data()?.passages || 0) >= MAX_PASSAGES_SEANCE) refus("Cette séance est complète. Prévenez la personne des ressources humaines.");
    tx.set(ref, passage);
    tx.update(sref, { passages: (ss.data()?.passages || 0) + 1 });
  });
  return reponseOuverture(ref.id, passage, test, jeton);
}

async function reponseOuverture(id, passage, test, jeton) {
  const minutes = (passage.dureeMin || test.dureeMin) + 30;
  const liens = {};
  for (const q of passage.questions || []) if (q.image?.path) liens[q.id] = await lien(q.image.path, minutes);
  return {
    ok: true, passageId: id, jeton, titre: passage.titre, consignes: passage.consignes || "", dureeMin: passage.dureeMin,
    debut: passage.debut, finPrevue: passage.finPrevue, questions: questionsPourCandidat(passage.questions, liens),
  };
}

/** Avant de commencer (v596) : le code est-il bon, et le test a-t-il des questions orales (micro à essayer) ? */
async function testCandidatInfo(request) {
  const code = normaliserCode(request.data?.code);
  if (code.length !== 6) refus("Le code a 6 chiffres. Demandez-le à la personne des ressources humaines.", "invalid-argument");
  const now = Date.now();
  const seance = (await liste(db().collection("rh_seances_test").where("code", "==", code))).find((s) => seanceOuverte(s, now));
  if (!seance) refus(MESSAGE_CODE, "not-found");
  const t = await db().doc(`rh_tests_en_ligne/${seance.testId}`).get();
  if (!t.exists || t.data().retire) refus(MESSAGE_CODE, "not-found");
  const qs = t.data().questions || [];
  return { ok: true, titre: t.data().titre, dureeMin: t.data().dureeMin, nbQuestions: qs.length, oral: nbOraux(qs) };
}

/** Réponse orale (v596) : une seule fois par question, envoyée en morceaux ; le serveur mesure les hésitations */
async function testCandidatOral(request) {
  const d = request.data || {};
  const pid = texte(d.passageId, 80);
  const ref = db().doc(`rh_passages_test/${pid}`);
  const now = Date.now();
  const s = await ref.get();
  if (!s.exists || !d.jeton || s.data().jeton !== String(d.jeton)) refus("Test introuvable. Prévenez la personne des ressources humaines.", "not-found");
  const p = s.data();
  const q = (p.questions || []).find((x) => x.id === texte(d.questionId, 60) && x.type === "oral");
  if (!q) refus("Question introuvable.", "invalid-argument");
  const envoi = texte(d.envoi, 40).replace(/[^A-Za-z0-9_-]/g, "");
  if (!envoi) refus("Envoi incomplet : réessayez.", "invalid-argument");
  const deja = p.oraux?.[q.id];
  if (deja) { if (deja.envoi === envoi) return { ok: true, deja: true }; refus("Vous avez déjà répondu à cette question : une seule réponse orale."); }
  // Le test doit être en cours (ou terminé il y a moins de 5 minutes : l'envoi était en route au moment de la fin)
  const tardif = p.statut !== "en_cours";
  if (tardif && !(p.fin && now - p.fin < 5 * 60000)) refus("Le test est terminé.");
  if (!tardif && now > p.finPrevue + GRACE_MS) refus("Le temps du test est fini.");
  const mime = typeAudio(d.mime);
  if (!mime) refus("Format d'enregistrement non reconnu.", "invalid-argument");
  const total = Math.round(Number(d.parties)), i = Math.round(Number(d.partie));
  if (!(total >= 1 && total <= MAX_MORCEAUX && i >= 0 && i < total)) refus("Envoi incomplet : réessayez.", "invalid-argument");
  const morceau = String(d.morceau || "");
  if (!morceau || morceau.length > TAILLE_MORCEAU + 8 || !/^[A-Za-z0-9+/=]+$/.test(morceau)) refus("Enregistrement illisible : réessayez.", "invalid-argument");
  const bucket = getStorage().bucket();
  const dossier = `rh/candidats/oral/${pid}`;
  const partie = (k) => bucket.file(`${dossier}/${q.id}-${envoi}.part${k}`);
  await partie(i).save(Buffer.from(morceau, "utf8"), { contentType: "text/plain", resumable: false });
  if (i < total - 1) return { ok: true, partie: i };

  // Dernier morceau : on rassemble
  let b64 = "";
  for (let k = 0; k < total; k++) {
    const [existe] = await partie(k).exists();
    if (!existe) refus("Un morceau de l'enregistrement manque : réessayez l'envoi.");
    const [contenu] = await partie(k).download();
    b64 += contenu.toString("utf8");
  }
  const octets = Buffer.from(b64, "base64");
  if (octets.length < MIN_AUDIO_OCTETS || octets.length > MAX_AUDIO_OCTETS) refus("Enregistrement vide ou trop lourd.", "invalid-argument");
  const path = `${dossier}/${q.id}.${TYPES_AUDIO[mime]}`;
  await bucket.file(path).save(octets, { contentType: mime, resumable: false });
  for (let k = 0; k < total; k++) await partie(k).delete().catch(() => {});
  const niveaux = nettoyerNiveaux(d.niveaux);
  const mesures = analyserFluidite(niveaux, { reflexion: d.reflexion });
  const oral = { path, mime, octets: octets.length, duree: mesures.duree, mesures, at: now, envoi, tardif };
  const enregistre = await db().runTransaction(async (tx) => {
    const ss = await tx.get(ref);
    const o = ss.data()?.oraux || {};
    if (o[q.id]) return o[q.id].envoi === envoi;
    tx.update(ref, { oraux: { ...o, [q.id]: oral }, histo: FieldValue.arrayUnion({ at: now, action: `Réponse orale enregistrée (question ${(p.questions || []).indexOf(q) + 1})${tardif ? " après la fin du test" : ""}` }) });
    return true;
  });
  if (!enregistre) refus("Vous avez déjà répondu à cette question : une seule réponse orale.");
  return { ok: true };
}

async function testCandidatEnvoyer(request) {
  const d = request.data || {};
  const ref = db().doc(`rh_passages_test/${texte(d.passageId, 80)}`);
  const now = Date.now();
  const s = await ref.get();
  if (!s.exists || !d.jeton || s.data().jeton !== String(d.jeton)) refus("Test introuvable. Prévenez la personne des ressources humaines.", "not-found");
  const p = s.data();
  if (p.statut !== "en_cours") return { ok: true, deja: true };
  await terminerPassage(ref, { ...p, id: s.id }, d.reponses, nettoyerSortie(d.sortie, now), now);
  return { ok: true };
}

/** Fin du test : réponses corrigées, candidature rattachée, RH prévenue. `sortie` : le candidat a quitté l'application. */
async function terminerPassage(ref, p, reponsesBrutes, sortie, now) {
  const reponses = nettoyerReponses(p.questions, reponsesBrutes);
  const auto = corrigerAuto(p.questions, reponses);
  const ecrits = {};
  const note = aDesEcrits(p.questions) ? null : noteSur100Passage(p.questions, auto, ecrits);
  const retard = enRetard(p, now);
  const candidatureId = await rattacherCandidature(p, now);
  const action = sortie ? `Test terminé : ${sortie.libelle.toLowerCase()}` : `Test envoyé${retard ? " après la fin du temps" : ""}`;
  const maj = { reponses, auto, ecrits, note, fin: now, enRetard: retard, sortie: sortie || null, statut: note === null ? "envoye" : "corrige", candidatureId,
    histo: FieldValue.arrayUnion({ at: now, action }) };
  if (note !== null) maj.evaluationId = await noterCandidature(candidatureId, { ...p, id: p.id || ref.id }, note, null, null);
  await ref.update(maj);
  await prevenirRh(p, note, sortie).catch((e) => console.error("Avis test en ligne :", e.message));
}

/** La candidature de la même personne (n° de CNI), sinon une nouvelle « à examiner » */
async function rattacherCandidature(p, now) {
  const memes = (await liste(db().collection("rh_candidatures").where("cni", "==", p.candidat.cni)))
    .filter((c) => c.statut !== "refusee").sort((a, b) => (b.at || 0) - (a.at || 0));
  const meme = memes.find((c) => !p.posteId || c.posteId === p.posteId) || memes[0];
  const action = { at: now, par: { uid: null, nom: "Test en ligne" }, action: `Test en ligne passé : ${p.titre}` };
  if (meme) {
    await db().doc(`rh_candidatures/${meme.id}`).update({ histo: FieldValue.arrayUnion(action), ...(p.candidat.telephone && !meme.telephone ? { telephone: p.candidat.telephone } : {}) });
    return meme.id;
  }
  const ref = db().collection("rh_candidatures").doc();
  await ref.set({
    posteId: p.posteId || "", poste: p.poste || `Candidature spontanée (${p.titre})`, site: p.site || "", nom: p.candidat.nom, cni: p.candidat.cni,
    telephone: p.candidat.telephone, recuLe: jourDe(now), cv: null, note: "", statut: "a_examiner", source: "test_en_ligne",
    at: now, par: { uid: null, nom: "Test en ligne" }, histo: [{ ...action, action: `Candidature créée par le test en ligne (${p.titre})` }],
  });
  if (p.posteId) {
    const pr = db().doc(`rh_postes/${p.posteId}`);
    const ps = await pr.get();
    if (ps.exists && ps.data().etat === "ouvert") await pr.update({ etat: "candidatures" });
  }
  return ref.id;
}

async function prevenirRh(p, note, sortie) {
  const seance = await db().doc(`rh_seances_test/${p.seanceId}`).get();
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  const uids = [...new Set([seance.data()?.par?.uid, ...(cfg.habiliteUids || [])].filter(Boolean))];
  if (!uids.length) return;
  await journaliser(uids, {
    titre: "Test en ligne envoyé",
    corps: `${p.candidat.nom} a terminé « ${p.titre} »${sortie ? " en quittant l'application" : ""}${note === null ? ` : réponses ${nbOraux(p.questions) ? "écrites ou orales" : "écrites"} à noter.` : "."}`,
    url: "/?module=rh&vue=recrutement", tag: `test-${p.seanceId}`,
  }, "rh");
}

export const COMMANDES_TESTS_EN_LIGNE = {
  listerTestsEnLigne, imagesTestEnLigne, enregistrerTestEnLigne, retirerTestEnLigne, installerModeleTestRH, ouvrirSeanceTest, fermerSeanceTest, passageTestEnLigne, corrigerPassageTest,
  testCandidatOuvrir, testCandidatEnvoyer, testCandidatInfo, testCandidatOral,
};
/** Commandes possibles sans connexion (à ajouter aux règles Firestore des commandes) */
export const TESTS_SANS_CONNEXION = ["testCandidatOuvrir", "testCandidatEnvoyer", "testCandidatInfo", "testCandidatOral"];
