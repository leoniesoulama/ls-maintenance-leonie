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
//                             oraux { qid: { path, mime, octets, duree, mesures, reflexion, at, envoi, tardif } } (v596),
//                             note (sur 100, quand tout est noté), statut en_cours | envoye | corrige, candidatureId, evaluationId }
// Images des questions : Storage rh/tests-en-ligne/… (dépôt par la RH ; le candidat les voit par lien signé).
// Photo du candidat : Storage rh/candidats/{passage}.jpg, écrite par le serveur.
// v596 (Mme SOULAMA : « des tests où il pourra répondre par voie orale pour voir s'il titube ou pas ») : question « orale ».
// Le candidat répond à voix haute, une seule fois ; l'enregistrement va dans Storage rh/candidats/oral/{passage}/… ;
// l'application mesure les hésitations (temps avant de parler, pauses, silence : analyserFluidite) ; la RH écoute et note.
// =============================================================
import { normaliserCni, cniValide, MESSAGE_CNI } from "./recrutement.js";

export const TYPES_QUESTION = {
  qcm: { libelle: "Choix multiple (une seule bonne réponse)", auto: true },
  image: { libelle: "Test visuel (question avec une image)", auto: true },
  ecrit: { libelle: "Réponse écrite (notée par la RH)", auto: false },
  oral: { libelle: "Réponse orale (enregistrée, notée par la RH)", auto: false },
};
/** Questions notées par la RH (pas de bonne réponse à cocher) */
export const noteeParRh = (q) => q?.type === "ecrit" || q?.type === "oral";
export const DUREE_ORAL_DEFAUT = 60;
export const DUREE_ORAL_MIN = 15;
export const DUREE_ORAL_MAX = 180;
export const MAX_QUESTIONS = 80;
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
  const choix = noteeParRh({ type }) ? [] : (Array.isArray(q.choix) ? q.choix : []).map((c) => texte(c, 200)).filter(Boolean).slice(0, MAX_CHOIX);
  const bonne = noteeParRh({ type }) ? null : Number.isInteger(q.bonne) && q.bonne >= 0 && q.bonne < choix.length ? q.bonne : null;
  const path = texte(q.image?.path, 300);
  return {
    id: texte(q.id, 40) || `q${i + 1}`, type, texte: texteLong(q.texte, 1000), choix, bonne,
    image: path ? { path } : null, points: entier(q.points, 1, POINTS_MAX, 1),
    ...(type === "oral" ? { dureeOral: entier(q.dureeOral, DUREE_ORAL_MIN, DUREE_ORAL_MAX, DUREE_ORAL_DEFAUT) } : {}),
    // v606 : partie du test (affichée au candidat), corrigé pour la RH (jamais envoyé au candidat), question éliminatoire
    partie: texte(q.partie, 80), corrige: texteLong(q.corrige, 2000), eliminatoire: !noteeParRh({ type }) && q.eliminatoire === true,
  };
}
export function nettoyerTest(v = {}) {
  const questions = (Array.isArray(v.questions) ? v.questions : []).slice(0, MAX_QUESTIONS).map(nettoyerQuestion);
  // identifiants uniques
  const vus = new Set();
  questions.forEach((q, i) => { if (vus.has(q.id)) q.id = `q${i + 1}_${Math.random().toString(36).slice(2, 6)}`; vus.add(q.id); });
  return { titre: texte(v.titre, 120), consignes: texteLong(v.consignes, 1500), dureeMin: entier(v.dureeMin, DUREE_MIN, DUREE_MAX, DUREE_DEFAUT_MIN), questions,
    melanger: v.melanger === true, guideRh: texteLong(v.guideRh, 2000) };
}
export function controlerTest(t) {
  if (t.titre.length < 3) return "Indiquez le nom du test.";
  if (!t.questions.length) return "Ajoutez au moins une question.";
  for (const [i, q] of t.questions.entries()) {
    const n = `Question ${i + 1}`;
    if (q.texte.length < 3 && !(q.type === "image" && q.image)) return `${n} : écrivez la question.`;
    if (q.type === "image" && !q.image) return `${n} : ajoutez l'image du test visuel.`;
    if (q.image && (!q.image.path.startsWith(PREFIXE_IMAGES) || q.image.path.includes(".."))) return `${n} : image refusée.`;
    if (!noteeParRh(q)) {
      if (q.choix.length < 2) return `${n} : proposez au moins 2 réponses.`;
      if (q.bonne === null) return `${n} : indiquez la bonne réponse.`;
    }
  }
  return null;
}
export const totalPoints = (questions = []) => questions.reduce((s, q) => s + (q.points || 1), 0);
/** Le test a des réponses à noter par la RH (écrites ou orales) */
export const aDesEcrits = (questions = []) => questions.some(noteeParRh);
export const nbOraux = (questions = []) => questions.filter((q) => q.type === "oral").length;

/** Ce que voit le candidat : jamais la bonne réponse */
export const questionsPourCandidat = (questions = [], liens = {}) => questions.map((q) => ({
  id: q.id, type: q.type, texte: q.texte, choix: q.choix, points: q.points, image: q.image ? (liens[q.id] || null) : null, partie: q.partie || "",
  ...(q.type === "oral" ? { dureeOral: q.dureeOral || DUREE_ORAL_DEFAUT } : {}),
}));

/** v606 : l'ordre des réponses est mélangé pour chaque candidat (deux voisins n'ont pas la même lettre pour la bonne
 *  réponse). La copie du test gardée dans le passage porte le nouvel ordre : la correction reste juste. */
export function melangerChoix(questions = [], aleatoire = Math.random) {
  return questions.map((q) => {
    if (noteeParRh(q) || !Array.isArray(q.choix) || q.choix.length < 2) return q;
    const ordre = q.choix.map((_, i) => i);
    for (let i = ordre.length - 1; i > 0; i--) { const j = Math.floor(aleatoire() * (i + 1)); [ordre[i], ordre[j]] = [ordre[j], ordre[i]]; }
    return { ...q, choix: ordre.map((i) => q.choix[i]), bonne: q.bonne === null || q.bonne === undefined ? null : ordre.indexOf(q.bonne) };
  });
}

/** v606 : résultat par partie (A, B…) ; les réponses écrites et orales comptent quand la RH les a notées */
export function resultatsParPartie(questions = [], auto = null, ecrits = {}) {
  const parties = [];
  const index = new Map();
  for (const q of questions) {
    const nom = q.partie || "Sans partie";
    if (!index.has(nom)) { index.set(nom, { partie: nom, points: 0, max: 0, aNoter: 0 }); parties.push(index.get(nom)); }
    const r = index.get(nom);
    r.max += q.points || 1;
    if (noteeParRh(q)) { if (typeof ecrits?.[q.id] === "number") r.points += ecrits[q.id]; else r.aNoter += 1; }
    else if (auto?.detail?.[q.id]) r.points += q.points || 1;
  }
  return parties.map((r) => ({ ...r, pourcent: r.max ? Math.round((r.points / r.max) * 100) : 0 }));
}
/** v606 : questions éliminatoires fausses (ou sans réponse) */
export const eliminatoiresFausses = (questions = [], auto = null) => (auto ? questions.filter((q) => q.eliminatoire && !auto.detail?.[q.id]) : []);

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
    if (x == null || q.type === "oral") continue; // l'oral arrive par testCandidatOral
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
    if (noteeParRh(q)) continue;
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
    if (!noteeParRh(q)) continue;
    const v = notes?.[q.id];
    if (v === "" || v == null) continue;
    const n = Number(String(v).replace(",", "."));
    if (Number.isFinite(n)) r[q.id] = Math.max(0, Math.min(q.points, Math.round(n * 2) / 2));
  }
  return r;
}
/** Note sur 100 quand toutes les réponses écrites et orales sont notées (sinon null) */
export function noteSur100Passage(questions = [], auto = { points: 0 }, ecrits = {}) {
  const tot = totalPoints(questions);
  if (!tot) return null;
  const qe = questions.filter(noteeParRh);
  if (qe.some((q) => typeof ecrits[q.id] !== "number")) return null;
  const pts = (auto.points || 0) + qe.reduce((s, q) => s + ecrits[q.id], 0);
  return Math.round((pts / tot) * 10000) / 100;
}
export const ecritsANoter = (p) => (p?.questions || []).filter((q) => noteeParRh(q) && typeof p.ecrits?.[q.id] !== "number").length;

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

// ---------------------------------------------------------------- Réponses orales (v596)
/** Le téléphone mesure le volume du micro toutes les 100 ms (0 à 100) pendant l'enregistrement */
export const PAS_NIVEAUX_MS = 100;
export const MAX_NIVEAUX = Math.ceil((DUREE_ORAL_MAX * 1000) / PAS_NIVEAUX_MS) + 50;
/** Envoi en morceaux (une commande Firestore fait au plus 1 Mo) */
export const TAILLE_MORCEAU = 600000; // caractères base64 (≈ 450 Ko)
export const MAX_MORCEAUX = 10;
export const MAX_AUDIO_OCTETS = 4 * 1024 * 1024;
export const MIN_AUDIO_OCTETS = 1000;
export const TYPES_AUDIO = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/x-m4a": "m4a" };
export const typeAudio = (mime) => { const t = String(mime || "").split(";")[0].trim().toLowerCase(); return TYPES_AUDIO[t] ? t : null; };
/** Pause comptée : au moins 1,5 seconde de silence entre deux moments de parole */
export const PAUSE_MS = 1500;

export function nettoyerNiveaux(a) {
  return (Array.isArray(a) ? a : []).slice(0, MAX_NIVEAUX).map((v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0; });
}

export const FLUIDITE = {
  fluide: { libelle: "Parle sans hésiter", couleur: "vert" },
  hesitations: { libelle: "Quelques hésitations", couleur: "orange" },
  beaucoup: { libelle: "Beaucoup d'hésitations", couleur: "rouge" },
  rien: { libelle: "Presque rien dit", couleur: "gris" },
};

/** Mesure des hésitations d'après le volume du micro (niveaux toutes les 100 ms).
 *  Seuil de parole adapté au bruit de fond (le plus bas des niveaux). C'est une indication : la RH écoute et juge. */
export function analyserFluidite(niveauxBruts, { pas = PAS_NIVEAUX_MS, reflexion = null } = {}) {
  const n = nettoyerNiveaux(niveauxBruts);
  const duree = n.length * pas;
  const tries = [...n].sort((a, b) => a - b);
  const rang = (x) => (tries.length ? tries[Math.min(tries.length - 1, Math.floor(tries.length * x))] : 0);
  // Bruit de fond = les mesures les plus basses ; le seuil ne dépasse jamais la moitié des mesures les plus fortes
  const seuil = Math.max(6, Math.min(Math.round(rang(0.05) * 2 + 3), Math.round(rang(0.9) / 2)));
  const parle = n.map((v) => v >= seuil);
  // Début de la parole : au moins 3 mesures de suite (0,3 s) au-dessus du seuil
  let debut = -1;
  for (let i = 0; i + 2 < parle.length; i++) if (parle[i] && parle[i + 1] && parle[i + 2]) { debut = i; break; }
  let fin = -1;
  for (let i = parle.length - 1; i >= 0; i--) if (parle[i]) { fin = i; break; }
  const ref = Number(reflexion);
  const base = { duree, seuil, reflexion: Number.isFinite(ref) && ref >= 0 ? Math.min(Math.round(ref), 3600000) : null };
  if (debut < 0) return { ...base, delaiDebut: null, dureeParole: 0, pauses: 0, plusLonguePause: 0, partSilence: 1, niveau: "rien" };
  let dureeParole = 0, pauses = 0, plusLonguePause = 0, silence = 0, courant = 0;
  for (let i = debut; i <= fin; i++) {
    if (parle[i]) {
      dureeParole += pas;
      if (courant) { if (courant >= PAUSE_MS) pauses++; plusLonguePause = Math.max(plusLonguePause, courant); silence += courant; courant = 0; }
    } else courant += pas;
  }
  const etendue = (fin - debut + 1) * pas;
  const partSilence = etendue ? Math.round((silence / etendue) * 100) / 100 : 0;
  const delaiDebut = debut * pas;
  let niveau = "fluide";
  if (dureeParole < 1500) niveau = "rien";
  else if (delaiDebut > 8000 || pauses >= 4 || plusLonguePause > 5000 || partSilence > 0.5) niveau = "beaucoup";
  else if (delaiDebut > 4000 || pauses >= 2 || plusLonguePause > 3000 || partSilence > 0.35) niveau = "hesitations";
  return { ...base, delaiDebut, dureeParole, pauses, plusLonguePause, partSilence, niveau };
}

const sec = (ms) => `${String(Math.round(ms / 100) / 10).replace(".", ",")} s`;
/** Phrase lisible pour la RH */
export function texteFluidite(m) {
  if (!m) return "";
  if (m.niveau === "rien") return "L'application n'a presque pas entendu de parole : écoutez l'enregistrement.";
  const p = [`A commencé à parler après ${sec(m.delaiDebut)}`, `a parlé ${sec(m.dureeParole)}`,
    m.pauses ? `${m.pauses} pause${m.pauses > 1 ? "s" : ""} de plus de 1,5 s (la plus longue : ${sec(m.plusLonguePause)})` : "aucune longue pause"];
  if (m.reflexion != null) p.push(`temps de lecture avant d'enregistrer : ${sec(m.reflexion)}`);
  return `${p.join(", ")}.`;
}
