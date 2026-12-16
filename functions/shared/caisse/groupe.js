// Paiement groupé (« par masse ») : une demande qui paie plusieurs personnes d'un coup,
// chacune avec son numéro Wave et son montant (transport du personnel, salaires, heures
// supplémentaires, repas, avances, santé). Les lignes de la demande sont générées à partir
// de cette liste, côté application comme côté serveur.

export const TYPES_GROUPES = ["transport", "salaire", "heures_sup", "repas", "avance", "pret", "sante"];
export const peutEtreGroupe = (k) => TYPES_GROUPES.includes(k);
// Transport du personnel (demande du SAF du 13/10/2026) : toujours une ligne par trajet, dans cet ordre :
// libellé (trajet et motif), chauffeur (liste du personnel), numéro Wave (10 chiffres), montant ; tous obligatoires.
export const TYPES_PAR_TRAJET = ["transport"];
export const groupeParTrajet = (k) => TYPES_PAR_TRAJET.includes(k);
/**
 * Sens du trajet (propositions d'amélioration du 15/12/2026, choix de Mme SOULAMA) : obligatoire sur chaque ligne de
 * transport. Le paiement d'un « départ en repos » bloque le pointage sur site jusqu'au paiement d'une « remontée sur
 * site », qui ouvre une nouvelle rotation de 14 jours de présence (functions/shared/pointage/rotation.js).
 */
// 16/12/2026 (Mme SOULAMA) : deux types de demande de transport, « Départ sur site » et « Départ en repos », choisis
// une fois en tête de la demande (le sens de chaque trajet suit) ; « remontee » reste la clé enregistrée.
export const SENS_TRAJET = [
  { k: "remontee", libelle: "Départ sur site", court: "Départ sur site" },
  { k: "repos", libelle: "Départ en repos", court: "Départ en repos" },
  { k: "autre", libelle: "Autre trajet", court: "Autre" },
];
export const sensDe = (k) => SENS_TRAJET.find((x) => x.k === k) || null;
export const MESSAGE_SENS_TRAJET = "choisir le type de demande de transport : départ sur site, départ en repos ou autre trajet";
/** Type de la demande de transport : le sens commun à tous les trajets (vide s'ils diffèrent ou ne sont pas choisis) */
export const typeTransport = (groupe = []) => { const s = [...new Set((groupe || []).map((p) => p?.sens || ""))]; return s.length === 1 && sensDe(s[0]) ? s[0] : ""; };

/**
 * Personnes proposées dans un trajet (demande de Yannick SEKA, 17/10/2026 : conducteurs d'engins et superviseurs
 * absents de la liste) : tout le personnel, chauffeurs poids lourds, conducteurs d'engins et superviseurs / direction
 * de site d'abord, puis les autres ; ordre alphabétique dans chaque groupe.
 */
export function personnesTransport(personnes = []) {
  const rang = (p) => {
    const t = `${p.categorie || ""} ${p.poste || ""}`.toUpperCase();
    if (/CONDUITE POIDS|CHAUFFEUR/.test(t)) return 0;
    if (/CONDUITE D.ENGIN|OPERATEUR|OPÉRATEUR|CONDUCTEUR|MACHINISTE/.test(t)) return 1;
    if (/DIRECTION DE SITE|SUPERVISEUR/.test(t)) return 2;
    return 3;
  };
  return [...personnes].sort((a, b) => rang(a) - rang(b) || String(a.nom).localeCompare(String(b.nom)));
}

/** Numéro mobile money valide : 10 chiffres, ou 13 chiffres commençant par 225 */
export function waveValide(w) {
  const ch = String(w || "").replace(/\D/g, "");
  return ch.length === 10 || (ch.length === 13 && ch.startsWith("225"));
}

/** Liste nettoyée : [{ lib?, nom, wave, montant }] (lignes vides retirées, 500 au maximum) */
export function nettoyerGroupe(liste) {
  if (!Array.isArray(liste)) return [];
  return liste
    .map((p) => ({
      ...(String(p?.lib || "").trim() ? { lib: String(p.lib).replace(/\s+/g, " ").trim().slice(0, 160) } : {}),
      ...(sensDe(p?.sens) ? { sens: p.sens } : {}),
      nom: String(p?.nom || "").replace(/\s+/g, " ").trim().slice(0, 80),
      wave: String(p?.wave || "").replace(/[^\d+]/g, "").slice(0, 16),
      montant: Math.max(0, Math.round(Number(String(p?.montant ?? "").replace(/[\s ]/g, "")) || 0)),
    }))
    .filter((p) => p.lib || p.nom || p.montant || p.wave)
    .slice(0, 500);
}

/** Une ligne de montant par personne : « Transport personnel — KONE ALI », ou « [trajet] — KONE ALI » */
export const lignesDuGroupe = (groupe, typeNom) =>
  groupe.map((p) => ({ lib: `${p.lib || typeNom} — ${p.nom || "?"}`, mt: p.montant }));

/** Libellé du bénéficiaire d'un paiement groupé */
export const libelleGroupe = (groupe) => `Paiement groupé — ${groupe.length} personne(s)`;

/**
 * Saisie rapide : une personne par ligne, « nom ; numéro ; montant » (séparateurs ; ou tabulation,
 * comme un copier-coller depuis Excel). Un numéro seul est accepté (nom à compléter ensuite).
 */
export function lireSaisieRapide(texte) {
  return String(texte || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const morceaux = l.split(/[;\t]/).map((x) => x.trim());
    if (morceaux.length === 1 && /^[\d\s+]+$/.test(morceaux[0])) return { nom: "", wave: morceaux[0], montant: "" };
    const [nom = "", wave = "", montant = ""] = morceaux;
    return { nom, wave, montant };
  });
}
