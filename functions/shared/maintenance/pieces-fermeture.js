// =============================================================
// Pièces à la fermeture d'une panne (Mme SOULAMA, 21/12/2026) : « lors de la clôture de la panne ajouter : si pièce
// achetée, qu'en est-il : placée ou remise en stock ? Qu'en est-il de l'ancienne pièce et de la nouvelle pièce ? »
// À la fermeture (complète ou partielle), on répond :
//   - « Une pièce a-t-elle été achetée ou changée pour cette panne ? » Oui / Non ;
//   - pour chaque pièce achetée (demandes d'achat liées au ticket) : nouvelle pièce posée, remise en stock du site,
//     ou pas encore posée (seulement si la réparation n'est pas complète) ;
//   - une pièce prise dans le stock du site et posée peut s'ajouter (elle passe ensuite par la validation des sorties) ;
//   - pour toute pièce posée : ce que devient l'ancienne pièce (rebut, conservée, retour fournisseur, garantie,
//     ou « sans objet » quand c'est une première pose).
// Logique pure (aucune dépendance Firebase) : application (ActionsPanne.jsx) et serveur (functions/reparations.js).
// =============================================================
import { ETATS_DEPOSEE } from "./stock-pose.js";

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const QUESTION_PIECES = "Une pièce a-t-elle été achetée ou changée pour cette panne ?";
export const DEVENIR_NOUVELLE = {
  posee: "Posée sur le camion",
  stock: "Remise en stock du site (pas utilisée)",
  attente: "Pas encore posée (arrive plus tard)",
};
export const DEVENIR_ANCIENNE = ETATS_DEPOSEE; // rebut, conservee, retour_fournisseur, garantie, sans_objet
export const SOURCES_PIECE = { demande: "Achetée (demande d'achat)", stock: "Prise dans le stock du site" };
export const MAX_PIECES_FERMETURE = 30;
export const MESSAGE_PIECES_QUESTION = "Dites si une pièce a été achetée ou changée pour cette panne.";

/** Remet en forme ce que l'application envoie : { achat: true | false | null, pieces: [...] } */
export function nettoyerPiecesFermeture(v = {}) {
  const achat = v?.achat === true ? true : v?.achat === false ? false : null;
  const pieces = (Array.isArray(v?.pieces) ? v.pieces : []).slice(0, MAX_PIECES_FERMETURE).map((p) => {
    const source = p?.source === "demande" ? "demande" : "stock";
    const nouvelle = DEVENIR_NOUVELLE[p?.nouvelle] ? p.nouvelle : "";
    const q = Number(String(p?.qte ?? "").replace(",", "."));
    return {
      source, pdr: source === "demande" ? texte(p?.pdr, 30) : "", index: source === "demande" ? Math.max(0, Math.round(Number(p?.index) || 0)) : null,
      designation: texte(p?.designation, 120), ref: texte(p?.ref, 60), qte: Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : 0,
      nouvelle: source === "stock" ? "posee" : nouvelle,
      ancienne: (source === "stock" || nouvelle === "posee") && DEVENIR_ANCIENNE[p?.ancienne] ? p.ancienne : "",
      note: texte(p?.note, 200),
    };
  });
  return { achat, pieces: achat ? pieces : [] };
}

/**
 * Contrôle avant la fermeture. complete = toute la panne réparée ; disponibles = { "PDR-…#index": quantité encore
 * à poser ou à ranger } (lu par le serveur dans les demandes liées). Renvoie le premier problème, ou null.
 */
export function controlerPiecesFermeture(v, { complete = true, disponibles = null } = {}) {
  const { achat, pieces } = nettoyerPiecesFermeture(v);
  if (achat === null) return MESSAGE_PIECES_QUESTION;
  if (!achat) return null;
  if (!pieces.length) return "Ajoutez la pièce achetée ou changée (ou répondez « Non »).";
  const parLigne = {};
  for (const p of pieces) {
    const nom = p.designation || "Pièce";
    if (!p.designation) return "Indiquez le nom de chaque pièce.";
    if (!(p.qte > 0)) return `${nom} : indiquez la quantité.`;
    if (p.source === "demande" && !p.pdr) return `${nom} : demande d'achat manquante.`;
    if (!p.nouvelle) return `${nom} : qu'en est-il de la nouvelle pièce (posée, remise en stock…) ?`;
    if (p.nouvelle === "attente" && complete) return `${nom} : si la pièce n'est pas encore posée, la réparation n'est pas complète (répondez « Non, il reste à faire ») ou indiquez « Remise en stock ».`;
    if (p.nouvelle === "posee" && !p.ancienne) return `${nom} : qu'en est-il de l'ancienne pièce (rebut, conservée, retour fournisseur, garantie ou première pose) ?`;
    if (p.source === "demande") {
      const k = `${p.pdr}#${p.index}`;
      parLigne[k] = (parLigne[k] || 0) + p.qte;
      if (disponibles && disponibles[k] == null) return `${nom} : cette ligne n'est pas dans une demande d'achat de cette panne.`;
      if (disponibles && parLigne[k] > disponibles[k] + 1e-9) return `${nom} : ${parLigne[k]} indiqué(s), mais il n'en reste que ${disponibles[k]} sur la demande ${p.pdr}.`;
    }
  }
  return null;
}

export const libelleNouvelle = (k) => DEVENIR_NOUVELLE[k] || "";
export const libelleAncienne = (k) => DEVENIR_ANCIENNE[k] || "";

/** « 2 × Filtre à gasoil : posée (ancienne : mise au rebut) ; 1 × Courroie : remise en stock du site » */
export function textePiecesFermeture(f) {
  if (!f) return "";
  if (f.achat === false) return "Aucune pièce achetée ni changée";
  return (f.pieces || []).map((p) => `${p.qte} × ${p.designation} : ${libelleNouvelle(p.nouvelle).toLowerCase()}${p.nouvelle === "posee" && p.ancienne ? ` (ancienne pièce : ${libelleAncienne(p.ancienne).toLowerCase()})` : ""}`).join(" ; ");
}

/** Quantité encore à poser ou à ranger sur une ligne de demande d'achat (commandée − posée − déjà rangée − abandonnée) */
export const resteLigneDemande = (l) => Math.max(0, (Number(l?.qte) || 0) - (Number(l?.montee) || 0) - (Number(l?.remisEnStock) || 0) - (Number(l?.abandonnee) || 0));
/** Quantité déjà reçue et pas encore posée ni rangée : ce qui peut être posé tout de suite dans la demande */
export const recuNonPose = (l) => Math.max(0, (Number(l?.recue) || 0) - (Number(l?.montee) || 0) - (Number(l?.remisEnStock) || 0));

/** Lignes des demandes d'achat d'une panne, proposées à la fermeture */
export function lignesProposees(demandes = []) {
  const out = [];
  for (const d of demandes) {
    (d.lignes || []).forEach((l, index) => {
      if (/pneu/i.test(`${l.famille || ""} ${l.designation || ""}`) && !/chambre|valve|jante|rustine/i.test(String(l.designation || ""))) return; // pneus : registre Pneumatiques
      const reste = resteLigneDemande(l);
      if (reste <= 0) return;
      out.push({ pdr: d.id, index, designation: l.designation || "", ref: l.ref || "", qte: Number(l.qte) || 0, recue: Number(l.recue) || 0, montee: Number(l.montee) || 0, reste, recuNonPose: recuNonPose(l), statut: d.statut || "" });
    });
  }
  return out;
}
