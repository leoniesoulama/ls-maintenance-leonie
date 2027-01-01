// =============================================================
// Frais Wave ajustés avant le paiement (v638, Mme SOULAMA, 01/01/2027) : l'application compte 1 % (au plus le
// plafond par envoi) ; la caisse corrige les frais pour qu'ils soient ceux que Wave a vraiment pris (reçu Wave).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { estMobileMoney } from "./montants.js";
import { acomptesDe } from "./acomptes.js";
import { peutPayer } from "./permissions.js";
import { ErreurMetier } from "./transitions.js";

const arrondi = (x) => Math.round(Number(x) || 0);
const fr = (n) => new Intl.NumberFormat("fr-FR").format(arrondi(n));
export const MOTIF_FRAIS_DEFAUT = "Frais réellement pris par Wave";

/** Frais proposés pour un envoi de `m` F : 1 % au plus le plafond */
export function fraisEnvoi(m, config = {}) {
  const pct = Number(config.fraisPct ?? 1) || 0;
  const cap = Number(config.fraisPlafond ?? 5000);
  const f = Math.round((arrondi(m) * pct) / 100);
  return cap > 0 ? Math.min(f, cap) : f;
}

/** Peut corriger les frais : payeur de la demande, RAF, Direction, support ; mobile money ; rien encore payé */
export function peutAjusterFrais(d, u) {
  if (!d || !estMobileMoney(d.mode) || d.paiement || acomptesDe(d).length) return false;
  if (!["attente", "valide"].includes(d.statut)) return false;
  const roles = u?.roles || [];
  return !!u?.support || roles.includes("RAF") || roles.includes("DG") || peutPayer(d, u);
}

/** Message d'erreur des frais saisis, ou "" */
export function controlerFrais(d, frais) {
  const f = Number(frais);
  if (!Number.isFinite(f) || f < 0 || Math.round(f) !== f) return "Indiquez les frais en francs (nombre entier, 0 ou plus).";
  const montant = arrondi(d?.montant ?? (arrondi(d?.total) - arrondi(d?.frais)));
  if (f > Math.max(100000, Math.round(montant * 0.1))) return `Frais trop élevés (${fr(f)} F) pour un envoi de ${fr(montant)} F.`;
  return "";
}

/** Nouvelle demande avec les frais corrigés ; total = montant + frais ; trace dans `fraisAjustes` et l'historique */
export function ajusterFrais(d, u, { now, frais, motif = "" }) {
  if (!peutAjusterFrais(d, u)) throw new ErreurMetier("Vous ne pouvez pas corriger les frais de cette demande.");
  const err = controlerFrais(d, frais);
  if (err) throw new ErreurMetier(err);
  const f = arrondi(frais);
  const avant = arrondi(d.frais);
  const montant = arrondi(d.montant ?? (arrondi(d.total) - avant));
  if (f === avant) return d;
  const m = String(motif || "").trim().slice(0, 200) || MOTIF_FRAIS_DEFAUT;
  const by = { uid: u?.uid || "", nom: u?.nom || "" };
  return {
    ...d, montant, frais: f, total: montant + f,
    fraisAjustes: [...(d.fraisAjustes || []), { at: now, by, avant, apres: f, motif: m }],
    histo: [...(d.histo || []), { at: now, by, action: `Frais Wave corrigés : ${fr(avant)} F → ${fr(f)} F`, note: m }],
    updatedAt: now,
  };
}

/** Frais d'un acompte (ce que Wave a pris pour cet envoi) : 0 hors mobile money */
export function fraisAcompte(d, montant, saisis, config) {
  if (!estMobileMoney(d?.mode)) return 0;
  if (saisis === undefined || saisis === null || saisis === "") return fraisEnvoi(montant, config);
  return arrondi(saisis);
}

/** Argent sorti de la caisse par une opération de paiement : ce qui part au bénéficiaire et les frais de cet envoi */
export function sortieDuPaiement(avant, apres) {
  const a = acomptesDe(apres);
  if (!acomptesDe(avant).length && !a.length) return arrondi(apres.total);
  const dernier = a[a.length - 1] || {};
  return arrondi(dernier.montant) + arrondi(dernier.frais);
}
