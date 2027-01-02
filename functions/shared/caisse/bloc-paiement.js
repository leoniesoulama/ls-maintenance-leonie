// =============================================================
// Bloc de paiement (Mme SOULAMA, 14/12/2026 : « les demandes validées peuvent être assemblées en un bloc avec les
// intitulés et les numéros de paiement, pour faciliter le traitement de la caisse »).
//
// Les demandes validées et pas encore payées sont mises bout à bout : une ligne par personne à payer, avec le n° de
// la demande, l'intitulé, le bénéficiaire, le numéro Wave et le montant à envoyer. La caisse copie ou télécharge le
// bloc, fait ses envois, puis marque chaque demande payée dans sa fiche (avec son code personnel) : rien n'est payé
// d'office ici.
//  - Ration, frais de route : une ligne par ligne de la demande (chaque personne a son numéro).
//  - Paiement groupé, transport du personnel : une ligne par personne du groupe.
//  - Autres demandes : une seule ligne (bénéficiaire global, numéro Wave de la demande).
//  - Demande déjà payée en partie : une seule ligne, le reste à payer.
// Montant à envoyer = montant de la ligne, hors frais de transfert (les frais sont comptés à part, par demande).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { wavesNonConfirmesAuPaiement, texteWavesNonConfirmes } from "./waves.js";
import { montantPaye, resteAPayer } from "./acomptes.js";
import { estMobileMoney } from "./montants.js";
import { estDemandeEntrainement } from "./entrainement.js";

const arrondi = (x) => Math.round(Number(x) || 0);
const chiffres = (w) => String(w ?? "").replace(/\D/g, "");
const texte = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const fmt = (n) => new Intl.NumberFormat("fr-FR").format(arrondi(n)).replace(/ | /g, " ");

/** Toutes les étapes du circuit validées, validation finale comprise (Mme SOULAMA, 14/12/2026 : le bloc se fait
 *  seulement après toutes les validations) */
export const toutValide = (d) => d?.statut === "valide" && (d.circuit || []).every((e) => e?.fait);
/** Demande entièrement validée, pas encore soldée (paiement partiel compris), jamais l'entraînement */
export const aPayer = (d) => toutValide(d) && !d?.paiement && !estDemandeEntrainement(d);

/** Intitulé d'une demande payée en une seule ligne */
export function intituleDemande(d) {
  const objet = texte(d?.objet);
  if (objet) return objet;
  const libs = (d?.lignes || []).map((l) => texte(l?.lib)).filter(Boolean);
  if (libs.length) return libs.slice(0, 2).join(" ; ") + (libs.length > 2 ? ` (+${libs.length - 2})` : "");
  return texte(d?.typeNom || d?.type) || "Dépense";
}

/** Lignes à payer d'une demande */
export function lignesPaiement(d) {
  const base = { id: d.id, num: d.num || "", site: texte(d.site), nature: texte(d.typeNom || d.type), mode: texte(d.mode), wave: "" };
  if (montantPaye(d) > 0) {
    return [{ ...base, cle: `${d.id}-reste`, intitule: `${intituleDemande(d)} — reste à payer (déjà payé ${fmt(montantPaye(d))} F)`,
      nom: texte(d.benef), wave: chiffres(d.wave), montant: resteAPayer(d), reste: true }];
  }
  const groupe = Array.isArray(d.groupe) ? d.groupe.filter((p) => p && (p.nom || p.montant)) : [];
  if (groupe.length) {
    return groupe.map((p, i) => ({ ...base, cle: `${d.id}-g${i}`, intitule: texte(p.lib) || intituleDemande(d), nom: texte(p.nom), wave: chiffres(p.wave), montant: arrondi(p.montant) }));
  }
  const lignes = Array.isArray(d.lignes) ? d.lignes : [];
  if (["ration", "route"].includes(d.type) && lignes.some((l) => l?.benef)) {
    return lignes.map((l, i) => ({ ...base, cle: `${d.id}-l${i}`, intitule: texte(l.lib) || intituleDemande(d), nom: texte(l.benef), wave: chiffres(l.wave), montant: arrondi(l.mt) }));
  }
  return [{ ...base, cle: `${d.id}-u`, intitule: intituleDemande(d), nom: texte(d.benef), wave: chiffres(d.wave), montant: arrondi(d.montant ?? d.total) }];
}

/** Le bloc : lignes des demandes, rangées par n° de demande ; frais de transfert à part */
export function blocPaiement(demandes = []) {
  const liste = demandes.filter(aPayer).sort((a, b) => String(a.num || "").localeCompare(String(b.num || ""), "fr", { numeric: true }));
  const lignes = liste.flatMap(lignesPaiement);
  const frais = liste.filter((d) => montantPaye(d) === 0 && estMobileMoney(d.mode)).reduce((s, d) => s + arrondi(d.frais), 0);
  return { demandes: liste, lignes, frais };
}

/**
 * Un seul envoi par numéro Wave : les lignes d'un même numéro sont additionnées (n° de demande et intitulés gardés).
 * Une ligne sans numéro reste seule. `nomsDifferents` signale un même numéro donné à deux noms (à vérifier).
 */
export function regrouperParNumero(lignes = []) {
  const par = new Map();
  const seules = [];
  for (const l of lignes) {
    if (!l.wave) { seules.push({ ...l, nums: [l.num], intitules: [l.intitule], nb: 1 }); continue; }
    const g = par.get(l.wave);
    if (!g) { par.set(l.wave, { ...l, cle: `w-${l.wave}`, nums: [l.num], intitules: [l.intitule], noms: [l.nom], nb: 1 }); continue; }
    g.montant += l.montant;
    g.nb += 1;
    if (!g.nums.includes(l.num)) g.nums.push(l.num);
    g.intitules.push(l.intitule);
    if (l.nom && !g.noms.some((n) => n.toUpperCase() === l.nom.toUpperCase())) g.noms.push(l.nom);
  }
  const groupes = [...par.values()].map((g) => ({
    ...g, num: g.nums.join(", "), intitule: g.nb > 1 ? `${g.nb} paiements : ${g.intitules.join(" ; ")}` : g.intitule,
    nom: g.noms.filter(Boolean).join(" / "), nomsDifferents: g.noms.filter(Boolean).length > 1,
  }));
  return [...groupes, ...seules];
}

/** Totaux du bloc */
export function totauxBloc(lignes = [], frais = 0) {
  const montant = lignes.reduce((s, l) => s + arrondi(l.montant), 0);
  return {
    lignes: lignes.length, montant, frais: arrondi(frais), total: montant + arrondi(frais),
    sansNumero: lignes.filter((l) => estMobileMoney(l.mode) && !l.wave).length,
    nomsDifferents: lignes.filter((l) => l.nomsDifferents).length,
  };
}

export const COLONNES_BLOC = ["N° demande", "Intitulé", "Bénéficiaire", "N° Wave", "Montant", "Mode", "Site"];
export const ligneBloc = (l) => [l.num, l.intitule, l.nom, l.wave, arrondi(l.montant), l.mode, l.site];

/** Texte à coller (tableur, message) : une ligne par envoi, colonnes séparées par des tabulations */
export function texteBloc(lignes = []) {
  return [COLONNES_BLOC, ...lignes.map(ligneBloc)].map((r) => r.map((v) => String(v ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
}

// =============================================================
// Blocs par type de paiement et paiement d'un bloc (Mme SOULAMA, 14/12/2026 : « par bloc de paiement et par type de
// paiement »). Un bloc ne contient qu'un type : Wave (tout le mobile money), Espèces, Chèque, Virement…
// Le bloc se paie en une fois, avec un seul code personnel : chaque demande est payée séparément (mêmes contrôles
// qu'une à une) et porte le n° du bloc (BP-AAMM-NNN).
// =============================================================
export const MAX_BLOC = 50;
const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Type de paiement d'un mode : « wave » pour tout le mobile money, sinon le mode lui-même (sans accents ni casse) */
export function typePaiement(mode) {
  if (estMobileMoney(mode)) return "wave";
  const m = sansAccent(mode).toLowerCase().trim();
  if (/espece/.test(m)) return "especes";
  if (/cheque/.test(m)) return "cheque";
  if (/virement/.test(m)) return "virement";
  return m || "autre";
}
export const LIBELLES_TYPE = { wave: "Wave", especes: "Espèces", cheque: "Chèque", virement: "Virement" };
export const libelleType = (t, mode = "") => LIBELLES_TYPE[t] || texte(mode) || "Autre";
const ORDRE_TYPES = ["wave", "especes", "cheque", "virement"];

/** Les demandes à payer, rangées par type de paiement : [{ type, libelle, demandes, total }] (Wave d'abord) */
export function blocsParType(demandes = []) {
  const par = new Map();
  for (const d of demandes.filter(aPayer)) {
    const t = typePaiement(d.mode);
    if (!par.has(t)) par.set(t, { type: t, libelle: libelleType(t, d.mode), demandes: [], total: 0 });
    const b = par.get(t);
    b.demandes.push(d);
    b.total += montantPaye(d) > 0 ? resteAPayer(d) : arrondi(d.total);
  }
  const rang = (t) => (ORDRE_TYPES.includes(t) ? ORDRE_TYPES.indexOf(t) : 99);
  return [...par.values()].sort((a, b) => rang(a.type) - rang(b.type) || a.libelle.localeCompare(b.libelle, "fr"));
}

/** Ce qui sort de la caisse pour une demande (reste après acomptes, sinon total frais compris) */
export const sortieDemande = (d) => (montantPaye(d) > 0 ? resteAPayer(d) : arrondi(d.total));

/**
 * Contrôle d'une demande avant de la payer dans un bloc : à payer, du même type de paiement que le bloc.
 * Renvoie un message, ou "" si la demande peut être payée.
 */
export function refusDansBloc(d, type, { personnel = null } = {}) {
  if (!d) return "Demande introuvable.";
  if (estDemandeEntrainement(d)) return "Demande d'entraînement : jamais payée.";
  if (d.paiement) return "Déjà payée.";
  if (!toutValide(d)) return "Pas encore validée par tout le circuit (validation finale comprise).";
  if (typePaiement(d.mode) !== type) return `Mode « ${texte(d.mode) || "?"} » : elle n'est pas dans ce bloc (${libelleType(type)}).`;
  // v647 : aucun paiement Wave sans numéro confirmé par la personne
  if (type === "wave" && personnel) {
    const manquants = wavesNonConfirmesAuPaiement(d, personnel);
    if (manquants.length) return texteWavesNonConfirmes(manquants);
  }
  return "";
}

/** Numéro d'un bloc : BP-AAMM-NNN */
export const numeroBloc = (mois, n) => `BP-${String(mois).slice(2, 4)}${String(mois).slice(5, 7)}-${String(n).padStart(3, "0")}`;

// =============================================================
// Fichier de paiement groupé Wave (Bulk Pay) — modèle transmis par Mme SOULAMA le 14/12/2026 :
// Customer Name | Telephone Number | Amount | Currency | Reason for Payment | National ID | Reference
// Une ligne par envoi du bloc Wave ; numéro au format international (+225 et les 10 chiffres) ; devise XOF.
// Les envois sans numéro Wave ne sont pas mis dans le fichier (ils sont comptés à part).
// =============================================================
export const COLONNES_WAVE = ["Customer Name", "Telephone Number", "Amount", "Currency", "Reason for Payment", "National ID", "Reference"];
export const MAX_MOTIF_WAVE = 100;

/** Numéro au format attendu par Wave : +225 suivi des 10 chiffres (Côte d'Ivoire) */
export function telephoneWave(w) {
  const c = chiffres(w);
  if (c.length === 10) return `+225${c}`;
  if (c.length === 13 && c.startsWith("225")) return `+${c}`;
  if (c.length === 15 && c.startsWith("00225")) return `+${c.slice(2)}`;
  return "";
}
const motifCourt = (s) => {
  const t = texte(s);
  if (t.length <= MAX_MOTIF_WAVE) return t;
  const coupe = t.slice(0, MAX_MOTIF_WAVE - 1);
  return `${coupe.slice(0, coupe.lastIndexOf(" ") > 40 ? coupe.lastIndexOf(" ") : coupe.length)}…`;
};

/** Lignes du fichier Wave : { lignes (en-tête compris), envois, montant, ignores [lignes sans numéro valable] } */
export function fichierWave(lignes = []) {
  const ok = [];
  const ignores = [];
  for (const l of lignes) {
    const tel = telephoneWave(l.wave);
    if (!tel || arrondi(l.montant) <= 0) { ignores.push(l); continue; }
    ok.push([texte(l.nom) || "—", tel, arrondi(l.montant), "XOF", motifCourt(l.intitule), "", texte(l.num)]);
  }
  return { lignes: [COLONNES_WAVE, ...ok], envois: ok.length, montant: ok.reduce((t, r) => t + r[2], 0), ignores };
}
