// Rotations préparées à l'avance (Mme SOULAMA, 25/12/2026) : le superviseur prépare le transport d'une rotation (départ
// sur site, départ en repos) jusqu'à 2 semaines avant le départ. Il fait deux validations : d'abord ligne par ligne
// (validation détaillée), puis l'ensemble (validation globale). La demande n'entre dans la Caisse que 24 heures avant le
// départ (la veille) : avant, aucun paiement n'est possible. Elle suit ensuite le circuit habituel du transport.
import { sensDe, waveValide } from "./groupe.js";
import { formatDate } from "./outils.js";

export const JOURS_AVANCE_MAX = 14;
export const MAX_LIGNES_ROTATION = 60;
export const STATUTS_ROTATION = {
  a_valider: { libelle: "À valider", couleur: "#ED7D31" },
  validee: { libelle: "Validée — attend son entrée en Caisse", couleur: "#2F75B5" },
  en_caisse: { libelle: "Dans la Caisse", couleur: "#00B050" },
  erreur: { libelle: "Refusée à l'entrée en Caisse", couleur: "#C00000" },
  annulee: { libelle: "Annulée", couleur: "#808080" },
  expiree: { libelle: "Date passée", couleur: "#808080" },
};
export const MESSAGE_TRANSPORT_A_L_AVANCE = "Transport à plus de 24 heures du départ : préparez-le dans « Rotations à l'avance » ; il entrera dans la Caisse la veille du départ";

const iso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");
export const decaler = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const chiffres = (s) => String(s || "").replace(/\D/g, "").slice(0, 13);

/** Jour d'entrée dans la Caisse : la veille du départ (24 heures avant) */
export const dateEntreeCaisse = (dateDepart) => (iso(dateDepart) ? decaler(dateDepart, -1) : "");
/** Paiement d'un transport : pas avant 24 heures du départ (la veille) */
export const transportTropTot = (d, aujourdhui) => d?.type === "transport" && iso(d.date) && iso(aujourdhui) && d.date > decaler(aujourdhui, 1);

/** Date de départ permise : du lendemain à 14 jours */
export function controlerDateDepart(date, aujourdhui) {
  if (!iso(date)) return "Choisissez la date du départ.";
  if (date <= aujourdhui) return "La date du départ doit être au plus tôt demain.";
  if (date > decaler(aujourdhui, JOURS_AVANCE_MAX)) return `Préparation possible jusqu'à ${JOURS_AVANCE_MAX} jours avant le départ (au plus tard le ${formatDate(decaler(aujourdhui, JOURS_AVANCE_MAX))}).`;
  return "";
}

/** Rotation nettoyée (sans les validations, qui sont remises à zéro à chaque modification) */
export function nettoyerRotation(r = {}) {
  const lignes = (Array.isArray(r.lignes) ? r.lignes : []).map((l) => ({
    nom: texte(l?.nom, 80), trajet: texte(l?.trajet, 120), wave: chiffres(l?.wave),
    montant: Math.max(0, Math.round(Number(String(l?.montant ?? "").replace(/[\s ]/g, "")) || 0)),
  })).filter((l) => l.nom || l.trajet || l.montant || l.wave).slice(0, MAX_LIGNES_ROTATION);
  return {
    sens: sensDe(r.sens) ? r.sens : "", site: texte(r.site, 60), dateDepart: iso(r.dateDepart),
    compagnie: texte(r.compagnie, 80), obs: texte(r.obs, 300), lignes,
  };
}

/** Contrôles avant d'enregistrer : renvoie la liste des problèmes (vide = bon) */
export function controlerRotation(r, aujourdhui) {
  const pb = [];
  if (!r.sens) pb.push("Choisissez le type : départ sur site, départ en repos ou autre trajet.");
  if (!r.site) pb.push("Choisissez le site.");
  const e = controlerDateDepart(r.dateDepart, aujourdhui);
  if (e) pb.push(e);
  if (!r.lignes.length) pb.push("Ajoutez au moins une personne.");
  r.lignes.forEach((l, i) => {
    const manque = [!l.nom && "le nom", l.trajet.length < 3 && "le trajet", !waveValide(l.wave) && "le numéro Wave (10 chiffres)", !(l.montant > 0) && "le montant"].filter(Boolean);
    if (manque.length) pb.push(`Ligne ${i + 1}${l.nom ? ` (${l.nom})` : ""} : ${manque.join(", ")}.`);
  });
  return pb;
}

export const lignesValidees = (r) => (r.lignes || []).filter((l) => l.validee).length;
export const toutesValidees = (r) => (r.lignes || []).length > 0 && (r.lignes || []).every((l) => l.validee);
export const total = (r) => (r.lignes || []).reduce((s, l) => s + (Number(l.montant) || 0), 0);

/** Validation détaillée d'une ligne (ou retrait) */
export function validerLigne(r, index, ok, { par, at }) {
  if (r.statut !== "a_valider") throw new Error("Cette rotation n'est plus à valider : modifiez-la pour la reprendre.");
  if (!Number.isInteger(index) || index < 0 || index >= r.lignes.length) throw new Error("Ligne introuvable.");
  const lignes = r.lignes.map((l, i) => (i === index ? { ...l, validee: ok ? { par, at } : null } : l));
  return { ...r, lignes, histo: [...(r.histo || []), { at, par, action: `${ok ? "Ligne validée" : "Validation retirée"} : ${r.lignes[index].nom}` }] };
}

/** Validation globale : seulement quand chaque ligne est validée */
export function validerGlobal(r, { par, at, aujourdhui }) {
  if (r.statut !== "a_valider") throw new Error("Cette rotation n'est plus à valider.");
  if (!toutesValidees(r)) throw new Error(`Validez d'abord chaque ligne (${lignesValidees(r)} sur ${r.lignes.length}).`);
  const e = controlerDateDepart(r.dateDepart, aujourdhui);
  if (e && r.dateDepart <= aujourdhui) throw new Error(e);
  return { ...r, statut: "validee", validationGlobale: { par, at }, entree: dateEntreeCaisse(r.dateDepart),
    histo: [...(r.histo || []), { at, par, action: `Validation globale (${r.lignes.length} personne(s), ${total(r)} F)` }] };
}

/** La rotation doit-elle entrer dans la Caisse maintenant ? (la veille du départ ou après) */
export const doitEntrerEnCaisse = (r, aujourdhui) => r?.statut === "validee" && iso(r.dateDepart) && aujourdhui >= dateEntreeCaisse(r.dateDepart) && r.dateDepart >= aujourdhui;
/** Rotation validée dont le départ est passé sans entrée en Caisse */
export const estExpiree = (r, aujourdhui) => ["validee", "a_valider"].includes(r?.statut) && iso(r.dateDepart) && r.dateDepart < aujourdhui;

/** Valeurs de la demande de transport de la Caisse fabriquée à partir de la rotation */
export function demandeDepuisRotation(r, { executant }) {
  const sens = sensDe(r.sens);
  return {
    type: "transport", service: "Opération", site: r.site, sites: [r.site], date: r.dateDepart,
    objet: `Rotation du ${formatDate(r.dateDepart)} — ${sens?.court || "transport"} (${r.lignes.length} personne(s))`.slice(0, 200),
    lignes: [], groupe: r.lignes.map((l) => ({ lib: l.trajet, sens: r.sens, nom: l.nom, wave: l.wave, montant: l.montant })),
    mode: "Mobile money (Wave)", benef: "", wave: "", fournisseur: r.compagnie || "Transport du personnel",
    obs: [`Rotation préparée le ${formatDate(new Date(r.at || Date.now()).toISOString().slice(0, 10))} par ${r.par?.nom || "le superviseur"}, validée ligne par ligne puis globalement.`, r.obs].filter(Boolean).join(" ").slice(0, 300),
    demandeurNom: r.par?.nom || "", executant: executant?.uid || "", executantNom: executant?.nom || "",
  };
}

/** Forme « demande » d'une rotation encore préparée, pour le contrôle des doublons */
export const commeDemande = (r) => ({
  type: "transport", date: r.dateDepart, preparee: true, entree: dateEntreeCaisse(r.dateDepart), aValider: r.statut === "a_valider", statut: r.statut,
  num: `rotation préparée par ${r.par?.nom || "un superviseur"}`, groupe: (r.lignes || []).map((l) => ({ nom: l.nom, sens: r.sens })), id: r.id,
});
