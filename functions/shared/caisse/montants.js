// Calcul des montants d'une demande : lignes, frais de transfert, total.
import { formatF } from "./outils.js";

const MOBILE_MONEY = /mobile|wave|orange|mtn|moov/i;

/** Le mode de paiement est-il du mobile money (frais de transfert, numéro obligatoire) ? */
export const estMobileMoney = (mode) => MOBILE_MONEY.test(String(mode || ""));

// Rations : paiement par Wave seulement (décision de David du 10/11/2026 : toutes les rations se paient par Wave)
// Frais de route : comme les rations (David, 10/11/2026)
export const TYPES_WAVE_SEUL = ["ration", "route"];
export const MESSAGE_RATION_WAVE = "Les rations et les frais de route se paient uniquement par Wave (mobile money).";
/** Modes de paiement proposés pour une nature de demande */
export function modesPermis(type, modes = []) {
  if (!TYPES_WAVE_SEUL.includes(type)) return modes;
  const m = (modes || []).filter(estMobileMoney);
  return m.length ? m : modes;
}
/** Mode retenu : celui choisi s'il est permis, sinon le premier mode permis */
export function modeImpose(type, mode, modes = []) {
  const p = modesPermis(type, modes);
  return p.includes(mode) ? mode : p[0] || mode;
}
/** Le mode est-il permis pour cette nature de demande ? */
export const modePermis = (type, mode) => !TYPES_WAVE_SEUL.includes(type) || estMobileMoney(mode);

/** Ligne « pièce » : libellé descriptif et montant = arrondi(quantité × prix unitaire) */
export function lignePiece(piece) {
  const p = {
    fam: piece.fam || "", nom: piece.nom || "", pos: piece.pos || "", spec: piece.spec || "",
    ref: String(piece.ref || "").toUpperCase(), qual: piece.qual || "",
    qte: Number(piece.qte) || 0, pu: Number(piece.pu) || 0,
    engin: String(piece.engin || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40),
  };
  const lib = `${p.qte} × ${p.nom || "pièce à préciser"}`
    + (p.spec ? ` · ${p.spec}` : "")
    + (p.ref ? ` · réf. ${p.ref}` : "")
    + (p.pos ? ` · localisation de la pièce : ${p.pos}` : "")
    + ` · ${p.qual} · PU ${formatF(p.pu)}`;
  return { lib, mt: Math.round(p.qte * p.pu), piece: p };
}

/**
 * Totaux d'une demande.
 * montant = somme des lignes ; frais = arrondi(montant × fraisPct %) en mobile money, sinon 0.
 */
export function calculerTotaux(lignes, mode, fraisPct, { plafond, parLigne = false } = {}) {
  const montant = (lignes || []).reduce((s, l) => s + (Math.round(Number(l.mt)) || 0), 0);
  const pct = Number(fraisPct) || 0;
  // v638 (Mme SOULAMA, 01/01/2027) : Wave prend 1 % sans dépasser un plafond (5 000 F sur le reçu) par envoi ;
  // une demande dont chaque ligne part sur son propre numéro (rations, frais de route, paiements groupés) = un envoi par ligne
  const cap = Number(plafond) > 0 ? Number(plafond) : Infinity;
  const fraisDe = (m) => Math.min(Math.round((m * pct) / 100), cap);
  const frais = !estMobileMoney(mode) ? 0
    : parLigne ? (lignes || []).reduce((s, l) => s + fraisDe(Math.round(Number(l.mt)) || 0), 0)
    : fraisDe(montant);
  return { montant, frais, total: montant + frais };
}
/** Plafond des frais Wave par envoi, par défaut (reçu Wave du 01/01/2027 : 5 000 F pour 750 000 F) */
export const PLAFOND_FRAIS_DEFAUT = 5000;
/** Options du calcul des frais : plafond de la configuration, un envoi par ligne quand chaque ligne a son numéro Wave */
export const optionsFrais = (config, { lignes = [], groupe = [] } = {}) => ({
  plafond: config?.fraisPlafond ?? PLAFOND_FRAIS_DEFAUT,
  parLigne: (groupe || []).length > 0 || (lignes || []).some((l) => l && l.wave),
});
