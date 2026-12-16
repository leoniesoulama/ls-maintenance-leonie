// =============================================================
// Recrutement (Mme SOULAMA, 16/12/2026 : rubrique « Recrutement » de « RH aujourd'hui » : postes ouverts, candidatures à
// examiner, entretiens du jour). Saisi par la RH ; chaque candidature et chaque entretien sont rattachés à un poste, donc à
// son site (le siège = « Siège LS »).
// Collections (lues et écrites par les commandes de functions/rh-recrutement.js, aucune règle à publier) :
//   rh_postes/{id}        { intitule, site, service, responsable { uid, nom }, nombre, etat, description, at, par, histo }
//   rh_candidatures/{id}  { posteId, poste, site, nom, telephone, recuLe, cv { path, nom, pdf }, statut, note, at, par, histo }
//   rh_entretiens/{id}    { candidatureId, posteId, poste, site, candidat, date, heure, interlocuteur, lieu, lien, statut, compteRendu, histo }
// CV : Storage rh/dossiers/RECRUTEMENT/… (dépôt seulement, ouverture par lien signé du serveur).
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
  retenue: "Retenue",
  entretien: "Entretien prévu",
  refusee: "Refusée",
  embauchee: "Embauchée",
};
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

export function nettoyerCandidature(v = {}) {
  const cv = v.cv?.path ? { path: texte(v.cv.path, 300), nom: texte(v.cv.nom, 120) || "CV", pdf: !!v.cv.pdf } : null;
  return {
    posteId: texte(v.posteId, 80), nom: texte(v.nom, 100).toUpperCase(), telephone: chiffres(v.telephone).slice(-10),
    recuLe: texte(v.recuLe, 10), cv, note: texte(v.note, 1000),
  };
}
export function controlerCandidature(c, { aujourdhui } = {}) {
  if (!c.posteId) return "Choisissez le poste visé.";
  if (c.nom.length < 3) return "Indiquez le nom du candidat.";
  if (c.telephone && c.telephone.length !== 10) return "Le numéro de téléphone doit avoir 10 chiffres.";
  if (!estDate(c.recuLe)) return "Indiquez la date de réception de la candidature.";
  if (aujourdhui && c.recuLe > aujourdhui) return "La date de réception ne peut pas être dans le futur.";
  if (c.cv && (!c.cv.path.startsWith("rh/dossiers/RECRUTEMENT/") || c.cv.path.includes(".."))) return "Fichier du CV refusé.";
  return null;
}
/** Décision de la première revue (ou suite) d'une candidature */
export function deciderCandidature(c, decision, note = "") {
  if (!STATUTS_CANDIDATURE[decision] || decision === "a_examiner") return { erreur: "Décision inconnue." };
  if (["refusee", "embauchee"].includes(c.statut)) return { erreur: "Cette candidature est déjà close." };
  if (decision === "refusee" && texte(note).length < 3) return { erreur: "Indiquez le motif du refus." };
  return { statut: decision };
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
