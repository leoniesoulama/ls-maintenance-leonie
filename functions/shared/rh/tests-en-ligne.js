// =============================================================
// Tests en ligne des candidats (v594, demande de Mme SOULAMA du 27/12/2026) : à l'entrée de l'application, « Je suis
// candidat » ; la RH ouvre une séance et donne un code ; le candidat se présente (nom, CNI, téléphone), prend sa photo,
// donne sa position, puis passe le test : QCM, questions avec une image (test visuel), réponses écrites.
// Les QCM et les questions avec image sont corrigés tout seuls ; les réponses écrites sont notées par la RH.
// Le candidat ne voit ni sa note ni les bonnes réponses : seulement « test envoyé ».
// Collections (lues et écrites par les commandes de functions/rh-tests-en-ligne.js, aucune règle à publier) :
//   rh_tests_en_ligne/{id}  { titre, consignes, dureeMin, questions [{ id, type, texte, image { path }, choix [], bonne, points }],
//                             retire, at, par, histo }
//   rh_seances_test/{id}    { testId, titre, posteId, poste, code, ouverte, expire, at, par, passages }
//   rh_passages_test/{id}   { seanceId, testId, titre, posteId, poste, candidat { nom, cni, telephone }, photo { path }, gps,
//                             questions (copie du test, bonnes réponses comprises), jeton, debut, finPrevue, fin, enRetard,
//                             reponses { qid: { choix | texte } }, auto { points, max, detail }, ecrits { qid: points },
//                             note (sur 100, quand tout est noté), statut en_cours | envoye | corrige, candidatureId, evaluationId }
// Images des questions : Storage rh/tests-en-ligne/… (dépôt par la RH ; le candidat les voit par lien signé).
// Photo du candidat : Storage rh/candidats/{passage}.jpg, écrite par le serveur.
// =============================================================
import { normaliserCni, cniValide, MESSAGE_CNI } from "./recrutement.js";

export const TYPES_QUESTION = {
  qcm: { libelle: "Choix multiple (une seule bonne réponse)", auto: true },
  image: { libelle: "Test visuel (question avec une image)", auto: true },
  ecrit: { libelle: "Réponse écrite (notée par la RH)", auto: false },
};
export const MAX_QUESTIONS = 60;
export const MAX_CHOIX = 6;
export const DUREE_DEFAUT_MIN = 30;
export const DUREE_MIN = 5;
export const DUREE_MAX = 180;
export const POINTS_MAX = 20;
/** Délai de grâce après la fin du temps (réseau lent) */
export const GRACE_MS = 2 * 60 * 1000;
export const MAX_PASSAGES_SEANCE = 300;
export const PREFIXE_IMAGES = "rh/tests-en-ligne/";
export const MESSAGE_CODE = "Code inconnu ou séance fermée. Demandez le code à la personne des ressources humaines.";
export const MESSAGE_PHOTO = "Prenez votre photo avec l'appareil photo : elle est obligatoire.";
export const MESSAGE_GPS = "Activez la localisation du téléphone : elle est obligatoire pour passer le test.";

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const texteLong = (s, max = 2000) => String(s ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max);
const chiffres = (s) => String(s ?? "").replace(/\D/g, "");
const entier = (v, min, max, defaut) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut; };

// ---------------------------------------------------------------- Le test (préparé par la RH)
export function nettoyerQuestion(q = {}, i = 0) {
  const type = TYPES_QUESTION[q.type] ? q.type : "qcm";
  const choix = type === "ecrit" ? [] : (Array.isArray(q.choix) ? q.choix : []).map((c) => texte(c, 200)).filter(Boolean).slice(0, MAX_CHOIX);
  const bonne = type === "ecrit" ? null : Number.isInteger(q.bonne) && q.bonne >= 0 && q.bonne < choix.length ? q.bonne : null;
  const path = texte(q.image?.path, 300);
  return {
    id: texte(q.id, 40) || `q${i + 1}`, type, texte: texteLong(q.texte, 1000), choix, bonne,
    image: path ? { path } : null, points: entier(q.points, 1, POINTS_MAX, 1),
  };
}
export function nettoyerTest(v = {}) {
  const questions = (Array.isArray(v.questions) ? v.questions : []).slice(0, MAX_QUESTIONS).map(nettoyerQuestion);
  // identifiants uniques
  const vus = new Set();
  questions.forEach((q, i) => { if (vus.has(q.id)) q.id = `q${i + 1}_${Math.random().toString(36).slice(2, 6)}`; vus.add(q.id); });
  return { titre: texte(v.titre, 120), consignes: texteLong(v.consignes, 1500), dureeMin: entier(v.dureeMin, DUREE_MIN, DUREE_MAX, DUREE_DEFAUT_MIN), questions };
}
export function controlerTest(t) {
  if (t.titre.length < 3) return "Indiquez le nom du test.";
  if (!t.questions.length) return "Ajoutez au moins une question.";
  for (const [i, q] of t.questions.entries()) {
    const n = `Question ${i + 1}`;
    if (q.texte.length < 3 && !(q.type === "image" && q.image)) return `${n} : écrivez la question.`;
    if (q.type === "image" && !q.image) return `${n} : ajoutez l'image du test visuel.`;
    if (q.image && (!q.image.path.startsWith(PREFIXE_IMAGES) || q.image.path.includes(".."))) return `${n} : image refusée.`;
    if (q.type !== "ecrit") {
      if (q.choix.length < 2) return `${n} : proposez au moins 2 réponses.`;
      if (q.bonne === null) return `${n} : indiquez la bonne réponse.`;
    }
  }
  return null;
}
export const totalPoints = (questions = []) => questions.reduce((s, q) => s + (q.points || 1), 0);
export const aDesEcrits = (questions = []) => questions.some((q) => q.type === "ecrit");

/** Ce que voit le candidat : jamais la bonne réponse */
export const questionsPourCandidat = (questions = [], liens = {}) => questions.map((q) => ({
  id: q.id, type: q.type, texte: q.texte, choix: q.choix, points: q.points, image: q.image ? (liens[q.id] || null) : null,
}));

// ---------------------------------------------------------------- La séance (code donné par la RH)
export function nouveauCode(aleatoire = Math.random) {
  return String(Math.floor(aleatoire() * 900000) + 100000);
}
export const normaliserCode = (c) => chiffres(c).slice(0, 6);
/** Fin de la séance : ce soir à 23 h 59 (Abidjan = UTC), sauf durée demandée en heures (1 à 72) */
export function finSeance(maintenant, heures) {
  const h = Number(heures);
  if (Number.isFinite(h) && h >= 1) return maintenant + Math.min(72, Math.round(h)) * 3600000;
  const d = new Date(maintenant);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59);
}
export const seanceOuverte = (s, maintenant) => !!s && s.ouverte === true && (s.expire || 0) > maintenant;

// ---------------------------------------------------------------- Le candidat
export function nettoyerCandidat(v = {}) {
  return { nom: texte(v.nom, 100).toUpperCase(), cni: normaliserCni(v.cni), telephone: chiffres(v.telephone).slice(-10) };
}
export function controlerCandidat(c) {
  if (c.nom.length < 3 || !/\s/.test(c.nom)) return "Écrivez votre nom et vos prénoms.";
  if (!cniValide(c.cni)) return MESSAGE_CNI.replace("du candidat", "de votre pièce d'identité").replace("le retrouver", "vous retrouver");
  if (c.telephone.length !== 10) return "Écrivez votre numéro de téléphone (10 chiffres).";
  return null;
}
export function nettoyerGps(g) {
  const lat = Number(g?.lat), lng = Number(g?.lng), precision = Number(g?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, precision: Number.isFinite(precision) ? Math.round(precision) : null };
}
export const lienCarte = (g) => (g ? `https://www.google.com/maps?q=${g.lat},${g.lng}` : "");

// ---------------------------------------------------------------- Réponses et correction
export function nettoyerReponses(questions = [], reponses = {}) {
  const r = {};
  for (const q of questions) {
    const x = reponses?.[q.id];
    if (x == null) continue;
    if (q.type === "ecrit") { const t = texteLong(typeof x === "object" ? x.texte : x); if (t) r[q.id] = { texte: t }; }
    else { const c = Number(typeof x === "object" ? x.choix : x); if (Number.isInteger(c) && c >= 0 && c < q.choix.length) r[q.id] = { choix: c }; }
  }
  return r;
}
/** QCM et tests visuels : corrigés tout seuls */
export function corrigerAuto(questions = [], reponses = {}) {
  let points = 0, max = 0;
  const detail = {};
  for (const q of questions) {
    if (q.type === "ecrit") continue;
    max += q.points;
    const juste = reponses[q.id]?.choix === q.bonne;
    if (juste) points += q.points;
    detail[q.id] = juste;
  }
  return { points, max, detail };
}
export function nettoyerNotesEcrits(questions = [], notes = {}) {
  const r = {};
  for (const q of questions) {
    if (q.type !== "ecrit") continue;
    const v = notes?.[q.id];
    if (v === "" || v == null) continue;
    const n = Number(String(v).replace(",", "."));
    if (Number.isFinite(n)) r[q.id] = Math.max(0, Math.min(q.points, Math.round(n * 2) / 2));
  }
  return r;
}
/** Note sur 100 quand toutes les réponses écrites sont notées (sinon null) */
export function noteSur100Passage(questions = [], auto = { points: 0 }, ecrits = {}) {
  const tot = totalPoints(questions);
  if (!tot) return null;
  const qe = questions.filter((q) => q.type === "ecrit");
  if (qe.some((q) => typeof ecrits[q.id] !== "number")) return null;
  const pts = (auto.points || 0) + qe.reduce((s, q) => s + ecrits[q.id], 0);
  return Math.round((pts / tot) * 10000) / 100;
}
export const ecritsANoter = (p) => (p?.questions || []).filter((q) => q.type === "ecrit" && typeof p.ecrits?.[q.id] !== "number").length;

/** Temps dépassé (avec 2 minutes de grâce pour un réseau lent) */
export const enRetard = (p, maintenant) => !!p?.finPrevue && maintenant > p.finPrevue + GRACE_MS;

export const STATUTS_PASSAGE = { en_cours: "En cours", envoye: "À corriger", corrige: "Noté" };

/** Sortie de l'application pendant le test (v595, Mme SOULAMA : « dès qu'il sort, l'application se referme et le test est
 *  terminé ») : autre application, appel, écran éteint, page fermée ou rechargée, test rouvert avec le code. */
export const RAISONS_SORTIE = {
  sortie: "A quitté l'application (autre application, appel, écran éteint)",
  fermeture: "A fermé l'application",
  rechargement: "A rechargé ou rouvert la page",
  rouvert: "A rouvert le test avec le code",
};
export const MESSAGE_TEST_ROUVERT = "Vous avez quitté l'application pendant le test : il est terminé. La personne des ressources humaines vous contactera.";
export function nettoyerSortie(s, maintenant) {
  if (!s || typeof s !== "object") return null;
  const raison = RAISONS_SORTIE[s.raison] ? s.raison : "sortie";
  const at = Number(s.at);
  return { raison, libelle: RAISONS_SORTIE[raison], at: maintenant, atAppareil: Number.isFinite(at) ? at : null };
}
