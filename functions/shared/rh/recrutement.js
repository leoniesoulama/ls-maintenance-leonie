// =============================================================
// Recrutement (Mme SOULAMA, 16/12/2026 : rubrique « Recrutement » de « RH aujourd'hui » : postes ouverts, candidatures à
// examiner, entretiens du jour). Saisi par la RH ; chaque candidature et chaque entretien sont rattachés à un poste, donc à
// son site (le siège = « Siège LS »).
// Collections (lues et écrites par les commandes de functions/rh-recrutement.js, aucune règle à publier) :
//   rh_postes/{id}        { intitule, site, service, responsable { uid, nom }, nombre, etat, description, at, par, histo }
//   rh_candidatures/{id}  { posteId, poste, site, nom, cni, telephone, recuLe, cv { path, nom, pdf }, statut, note,
//                           evaluations [{ id, type, intitule, date, note, sur, appreciation, commentaire, entretienId, at, par, annulee }],
//                           at, par, histo }
//   rh_entretiens/{id}    { candidatureId, posteId, poste, site, candidat, date, heure, interlocuteur, lieu, lien, statut, compteRendu, note, histo }
//   rh_tests_vierges/{id} { titre, categorie, description, fichier { path, nom, type }, at, par, retire }
// CV : Storage rh/dossiers/RECRUTEMENT/… ; tests vierges : rh/tests/… (dépôt seulement, ouverture par lien signé du serveur).
// v538 (Mme SOULAMA, 21/12/2026) : n° de CNI de chaque candidat (recherche par nom ou CNI), notes des tests et de
// l'entretien, tests vierges à télécharger.
// v539 (Mme SOULAMA, 21/12/2026) : notes sur 100 ; « Recrutée » avec sa date (qui peut venir après) ; « Retenue pour plus
// tard » = candidature gardée, la personne peut être recrutée plus tard selon les besoins (vivier).
// =============================================================
export const ETATS_POSTE = {
  ouvert: { libelle: "Ouvert", ouvert: true },
  candidatures: { libelle: "Candidatures reçues", ouvert: true },
  entretiens: { libelle: "Entretiens en cours", ouvert: true },
  offre: { libelle: "Offre faite", ouvert: true },
  pourvu: { libelle: "Pourvu", ouvert: false },
  annule: { libelle: "Annulé", ouvert: false },
};
export const STATUTS_CANDIDATURE = {
  a_examiner: "À examiner",
  retenue: "Présélectionnée",
  entretien: "Entretien prévu",
  reserve: "Retenue pour plus tard",
  embauchee: "Recrutée",
  refusee: "Refusée",
};
/** Candidatures closes : plus de décision (sauf la date de recrutement, et l'annulation d'un recrutement) */
export const STATUTS_CLOS = ["refusee", "embauchee"];
/** La date de recrutement peut être fixée jusqu'à 90 jours à l'avance (prise de poste prévue) */
export const JOURS_MAX_DATE_RECRUTEMENT = 90;
export const STATUTS_ENTRETIEN = { prevu: "Prévu", fait: "Fait", annule: "Annulé" };
export const MAX_POSTES = 50;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const estHeure = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ""));
const chiffres = (s) => String(s ?? "").replace(/\D/g, "");

export const posteOuvert = (p) => !!ETATS_POSTE[p?.etat]?.ouvert;

export function nettoyerPoste(v = {}) {
  return {
    intitule: texte(v.intitule, 120), site: texte(v.site, 80), service: texte(v.service, 80),
    responsable: v.responsable?.nom ? { uid: texte(v.responsable.uid, 80) || null, nom: texte(v.responsable.nom, 100) } : null,
    nombre: Math.max(1, Math.min(MAX_POSTES, Number(v.nombre) || 1)), description: texte(v.description, 1000),
    etat: ETATS_POSTE[v.etat] ? v.etat : "ouvert",
  };
}
export function controlerPoste(p) {
  if (p.intitule.length < 3) return "Indiquez l'intitulé du poste.";
  if (!p.site && !p.service) return "Indiquez le site ou le service demandeur.";
  return null;
}

/** N° de CNI (ou autre pièce d'identité) : lettres et chiffres seulement, en majuscules */
export const normaliserCni = (s) => String(s ?? "").toUpperCase().normalize("NFD").replace(/[^A-Z0-9]/g, "").slice(0, 24);
export const MESSAGE_CNI = "Indiquez le n° de la CNI du candidat (au moins 5 lettres ou chiffres) : il sert à le retrouver.";
export const cniValide = (c) => normaliserCni(c).length >= 5;
/** CNI masquée dans les listes (« …1234 ») ; complète dans la fiche */
export const cniMasquee = (c) => { const n = normaliserCni(c); return n ? `…${n.slice(-4)}` : ""; };

export function nettoyerCandidature(v = {}) {
  const cv = v.cv?.path ? { path: texte(v.cv.path, 300), nom: texte(v.cv.nom, 120) || "CV", pdf: !!v.cv.pdf } : null;
  return {
    posteId: texte(v.posteId, 80), nom: texte(v.nom, 100).toUpperCase(), cni: normaliserCni(v.cni), telephone: chiffres(v.telephone).slice(-10),
    recuLe: texte(v.recuLe, 10), cv, note: texte(v.note, 1000),
  };
}
/** Téléphone du candidat : obligatoire (v619), 10 chiffres */
export const MESSAGE_TELEPHONE_CANDIDAT = "Indiquez le numéro de téléphone du candidat (10 chiffres).";
export const telephoneCandidatValide = (t) => /^\d{10}$/.test(String(t || ""));
export function controlerCandidature(c, { aujourdhui } = {}) {
  if (!c.posteId) return "Choisissez le poste visé.";
  if (c.nom.length < 3) return "Indiquez le nom du candidat.";
  if (!cniValide(c.cni)) return MESSAGE_CNI;
  if (!telephoneCandidatValide(c.telephone)) return MESSAGE_TELEPHONE_CANDIDAT;
  if (!estDate(c.recuLe)) return "Indiquez la date de réception de la candidature.";
  if (aujourdhui && c.recuLe > aujourdhui) return "La date de réception ne peut pas être dans le futur.";
  if (c.cv && (!c.cv.path.startsWith("rh/dossiers/RECRUTEMENT/") || c.cv.path.includes(".."))) return "Fichier du CV refusé.";
  return null;
}
/**
 * Décision sur une candidature. « Recrutée » peut porter sa date (`dateRecrutement`, facultative : elle peut venir après).
 * Un recrutement peut être annulé (la personne n'est pas venue…) : retour en « Retenue pour plus tard » ou refus, motif exigé.
 */
export function deciderCandidature(c, decision, note = "", { dateRecrutement = "", aujourdhui } = {}) {
  if (!STATUTS_CANDIDATURE[decision] || decision === "a_examiner") return { erreur: "Décision inconnue." };
  if (c.statut === "refusee") return { erreur: "Cette candidature est déjà close." };
  if (c.statut === "embauchee") {
    if (!["reserve", "refusee"].includes(decision)) return { erreur: "Cette personne est déjà recrutée." };
    if (texte(note).length < 3) return { erreur: "Indiquez pourquoi le recrutement est annulé." };
  }
  if (decision === c.statut) return { erreur: `La candidature est déjà « ${STATUTS_CANDIDATURE[decision]} ».` };
  if (decision === "refusee" && texte(note).length < 3) return { erreur: "Indiquez le motif du refus." };
  if (decision === "embauchee" && dateRecrutement) {
    const err = controlerDateRecrutement(dateRecrutement, { recuLe: c.recuLe, aujourdhui });
    if (err) return { erreur: err };
  }
  return { statut: decision };
}
export function controlerDateRecrutement(d, { recuLe, aujourdhui } = {}) {
  if (!estDate(d)) return "Date de recrutement invalide.";
  if (recuLe && estDate(recuLe) && d < recuLe) return "La date de recrutement est avant la réception de la candidature.";
  if (aujourdhui && (Date.parse(`${d}T00:00:00Z`) - Date.parse(`${aujourdhui}T00:00:00Z`)) / 86400000 > JOURS_MAX_DATE_RECRUTEMENT) {
    return `La date de recrutement ne peut pas dépasser ${JOURS_MAX_DATE_RECRUTEMENT} jours à l'avance.`;
  }
  return null;
}
/** Recrutée sans date : à compléter */
export const dateRecrutementManquante = (c) => c?.statut === "embauchee" && !c?.recrutement?.date;

// ---------------------------------------------------------------- Notes des tests et de l'entretien
export const TYPES_EVALUATION = {
  test_ecrit: "Test écrit",
  test_pratique: "Test pratique / de conduite",
  entretien: "Entretien",
  autre: "Autre test",
};
/** Barème des notes (v539 : sur 100) */
export const BAREME = 100;
export const APPRECIATIONS_EVAL = { tres_bien: "Très bien", bien: "Bien", moyen: "Moyen", insuffisant: "Insuffisant" };
const nombre = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return String(v ?? "").trim() === "" || !Number.isFinite(n) ? null : Math.round(n * 100) / 100; };

export function nettoyerEvaluation(v = {}) {
  const sur = nombre(v.sur);
  return {
    type: TYPES_EVALUATION[v.type] ? v.type : "", intitule: texte(v.intitule, 120), date: texte(v.date, 10),
    note: nombre(v.note), sur: sur && sur > 0 ? Math.min(sur, 1000) : BAREME,
    appreciation: APPRECIATIONS_EVAL[v.appreciation] ? v.appreciation : "", commentaire: texte(v.commentaire, 1000),
    entretienId: texte(v.entretienId, 80) || null,
  };
}
export function controlerEvaluation(e, { aujourdhui, noteFacultative = false } = {}) {
  if (!e.type) return "Choisissez le type de test.";
  if (!estDate(e.date)) return "Indiquez la date du test.";
  if (aujourdhui && e.date > aujourdhui) return "La date du test ne peut pas être dans le futur.";
  // Registre (v618) : un entretien ou un test peut être noté plus tard
  if (e.note === null) return noteFacultative ? null : "Indiquez la note obtenue.";
  if (e.note < 0 || e.note > e.sur) return `La note doit être entre 0 et ${e.sur}.`;
  return null;
}
/** Note ramenée sur 100 (les notes déjà saisies sur 20 sont converties) */
export const noteSur100 = (e) => (e && Number.isFinite(e.note) && e.sur > 0 ? Math.round((e.note / e.sur) * 10000) / 100 : null);
export const evaluationsValables = (c) => (c?.evaluations || []).filter((e) => !e.annulee);
/** Moyenne sur 100 des notes non annulées (null si aucune) */
export function moyenneCandidat(c) {
  const n = evaluationsValables(c).map(noteSur100).filter((x) => x !== null);
  return n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 100) / 100 : null;
}
export const texteNote = (e) => (e?.note === null || e?.note === undefined ? "note à venir" : `${String(e.note).replace(".", ",")}/${e.sur}`);

// ---------------------------------------------------------------- Recherche
const plat = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Un candidat se retrouve par les mots de son nom (dans n'importe quel ordre), son n° de CNI (en entier ou en partie),
 *  son téléphone, le poste ou le site */
export function candidatCorrespond(c, q) {
  const t = String(q ?? "").trim();
  if (!t) return true;
  const cniQ = normaliserCni(t);
  if (cniQ.length >= 3 && /\d/.test(cniQ) && normaliserCni(c.cni).includes(cniQ)) return true;
  const ch = chiffres(t);
  if (ch.length >= 4 && chiffres(c.telephone).includes(ch)) return true;
  const foin = plat(`${c.nom} ${c.poste} ${c.site}`);
  return plat(t).split(/\s+/).filter(Boolean).every((m) => foin.includes(m));
}
/** Autres candidatures de la même personne (même n° de CNI) */
export const autresCandidatures = (c, toutes = []) => (normaliserCni(c?.cni)
  ? toutes.filter((x) => x.id !== c.id && normaliserCni(x.cni) === normaliserCni(c.cni))
  : []);

// ---------------------------------------------------------------- Tests vierges à télécharger
export const CATEGORIES_TEST = {
  test_ecrit: "Test écrit",
  test_pratique: "Test pratique / de conduite",
  grille_entretien: "Grille d'entretien",
  autre: "Autre document",
};
export const TYPES_FICHIER_TEST = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "image/jpeg": "jpg",
  "image/png": "png",
};
export function nettoyerTestVierge(v = {}) {
  const f = v.fichier || {};
  return {
    titre: texte(v.titre, 120), categorie: CATEGORIES_TEST[v.categorie] ? v.categorie : "autre", description: texte(v.description, 500),
    fichier: f.path ? { path: texte(f.path, 300), nom: texte(f.nom, 160) || "Test", type: TYPES_FICHIER_TEST[f.type] ? f.type : "" } : null,
  };
}
export function controlerTestVierge(t) {
  if (t.titre.length < 3) return "Indiquez le nom du test.";
  if (!t.fichier) return "Choisissez le fichier du test vierge.";
  if (!t.fichier.type) return "Formats acceptés : PDF, Word, Excel, JPG, PNG.";
  if (!t.fichier.path.startsWith("rh/tests/") || t.fichier.path.includes("..")) return "Fichier refusé.";
  return null;
}

export function nettoyerEntretien(v = {}) {
  const lien = texte(v.lien, 300);
  return {
    candidatureId: texte(v.candidatureId, 80), date: texte(v.date, 10), heure: texte(v.heure, 5),
    interlocuteur: texte(v.interlocuteur, 100), lieu: texte(v.lieu, 160), lien: /^https?:\/\//i.test(lien) ? lien : "",
  };
}
export function controlerEntretien(e) {
  if (!e.candidatureId) return "Choisissez la candidature.";
  if (!estDate(e.date)) return "Indiquez la date de l'entretien.";
  if (!estHeure(e.heure)) return "Indiquez l'heure de l'entretien (ex. 10:30).";
  if (e.interlocuteur.length < 3) return "Indiquez l'interlocuteur de LS.";
  if (!e.lieu && !e.lien) return "Indiquez le lieu ou le lien de la visioconférence.";
  return null;
}

// ---------------------------------------------------------------- Indicateurs (mêmes listes que l'écran)
const memeSiteSimple = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const auSite = (s) => (x) => !s || memeSiteSimple(x.site, s);

/** Postes ouverts, candidatures à examiner (première revue RH), entretiens d'une date, rangés par heure */
export function indicateursRecrutement({ postes = [], candidatures = [], entretiens = [], date, site = "" }) {
  const ouverts = postes.filter(posteOuvert).filter(auSite(site))
    .map((p) => ({ ...p, candidatures: candidatures.filter((c) => c.posteId === p.id && c.statut !== "refusee").length, avancement: ETATS_POSTE[p.etat]?.libelle || p.etat }))
    .sort((a, b) => String(a.intitule).localeCompare(String(b.intitule)));
  const aExaminer = candidatures.filter((c) => c.statut === "a_examiner").filter(auSite(site))
    .sort((a, b) => String(a.recuLe).localeCompare(String(b.recuLe)) || String(a.nom).localeCompare(String(b.nom)));
  const duJour = entretiens.filter((e) => e.date === date && e.statut !== "annule").filter(auSite(site))
    .sort((a, b) => String(a.heure).localeCompare(String(b.heure)) || String(a.candidat).localeCompare(String(b.candidat)));
  return { postesOuverts: ouverts, candidaturesAExaminer: aExaminer, entretiens: duJour };
}
