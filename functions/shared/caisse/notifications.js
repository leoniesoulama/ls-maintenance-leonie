// Notification au valideur suivant (cahier SAF du 12/10/2026, point 7) : pour les rations et le
// transport du personnel, chaque fois qu'une demande arrive à une étape (création, validation de
// l'étape précédente, renvoi après correction), les personnes de cette étape reçoivent une notification.
import { formatF } from "./outils.js";
import { niveauAttendu } from "./etat.js";
import { rolesEtape } from "./permissions.js";

/**
 * Demande d'informations (v108) : une question prévient le demandeur, une réponse prévient l'auteur de la question.
 * { uids, titre, corps, tag } ou null.
 */
export function notificationInfos(avant, apres, id = "") {
  const n = (x) => x?.infos?.echanges?.length || 0;
  if (!apres || n(apres) <= n(avant)) return null;
  const ech = apres.infos.echanges;
  const dernier = ech[ech.length - 1];
  const tag = `caisse-infos-${id || apres.num}`;
  if (dernier.sorte === "question") {
    const uids = [...new Set([apres.demandeur?.uid, apres.histo?.[0]?.by?.uid].filter(Boolean))];
    return { uids, titre: `❓ Informations demandées : ${apres.num}`, corps: `${dernier.by?.nom || "La Direction"} : ${dernier.texte}`.slice(0, 200), tag };
  }
  const q = [...ech].reverse().find((x) => x.sorte === "question");
  return { uids: q?.by?.uid ? [q.by.uid] : [], titre: `✅ Réponse reçue : ${apres.num}`, corps: `${dernier.by?.nom || "Le demandeur"} : ${dernier.texte || "photo jointe"}`.slice(0, 200), tag };
}

/** Paiement refusé (point 19) : le demandeur (et la personne qui a saisi la demande) est prévenu */
export function notificationRefusPaiement(avant, apres, id = "") {
  if (!apres?.refus?.paiement || apres.statut !== "refuse" || avant?.statut === "refuse") return null;
  const uids = [...new Set([apres.demandeur?.uid, apres.histo?.[0]?.by?.uid].filter(Boolean))];
  return { uids, titre: `⛔ Paiement refusé : ${apres.num}`, corps: `${apres.refus.by?.nom || "La caisse"} : ${apres.refus.motif} — corrigez puis renvoyez la demande.`.slice(0, 200), tag: `caisse-refus-paiement-${id || apres.num}` };
}

export const TYPES_NOTIFIES = ["ration", "transport", "route", "prestation"];

/** Achat répété (90 jours) : notification à la Direction technique et au HSE, une seule fois par demande */
export function notificationRepetition(avant, apres, id = "") {
  if (!apres?.repetition?.achats?.length || avant?.repetition?.achats?.length) return null;
  if (apres.statut === "annule" || apres.statut === "refuse") return null;
  const r = apres.repetition.achats[0];
  const autres = apres.repetition.achats.length - 1;
  return {
    titre: `⚠️ Achat répété : ${r.piece} pour ${r.engin}${autres > 0 ? ` (+${autres})` : ""}`,
    corps: [apres.num, `déjà acheté dans les ${apres.repetition.jours} jours (${r.achats.map((a) => a.num).join(", ")})`,
      apres.repetition.motif && `Motif : ${apres.repetition.motif}`, apres.demandeur?.nom && `Demandé par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-repetition-${id || apres.num}`,
  };
}

/**
 * Notification à envoyer après l'écriture d'une demande, ou null.
 * @returns {{ roles: string[], nom: string|null, titre: string, corps: string, tag: string }|null}
 */
export function notificationValidation(avant, apres, id = "") {
  if (!apres || apres.statut !== "attente") return null;
  const e = (apres.circuit || [])[apres.etape];
  // Même étape : rien, sauf si l'étape a changé (circuit ajusté par la Direction le 30/11/2026)
  const cle = (x) => `${x?.label || ""}|${x?.nom || ""}`;
  if (avant && avant.statut === "attente" && avant.etape === apres.etape
    && cle(avant.circuit?.[avant.etape]) === cle(e)) return null;
  // Validation finale SOULAMA : M. et Mme SOULAMA sont prévenus pour toutes les demandes
  if (!e || (!TYPES_NOTIFIES.includes(apres.type) && !e.finale && !e.hse && e.niveau !== "N1")) return null;
  // Étape décidée dans le module Maintenance (demande de pièces) : la Maintenance prévient elle-même le valideur
  if (e.maintenance) return null;
  return {
    roles: rolesEtape(e), nom: e.nom || null,
    titre: `🧾 À valider (${niveauAttendu(apres)}) : ${apres.typeNom || apres.type} ${formatF(apres.total)}`,
    corps: [apres.num, apres.site, apres.demandeur?.nom && `Demandée par ${apres.demandeur.nom}`].filter(Boolean).join(" · "),
    tag: `caisse-${id || apres.num}`,
    // Responsable HSE : il voit les demandes du service dans le module HSE (06/11/2026)
    // Accueils du 16/12/2026 : la notification ouvre directement la demande (selon les droits du destinataire)
    url: e.hse ? "/?module=hse" : `/?module=caisse&demande=${encodeURIComponent(id || "")}`,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Suivi par le demandeur et avis urgent au payeur (demande de Mme SOULAMA du 19/12/2026)
// « Quand un demandeur fait une demande de paiement, envoyer une notification à chaque étape de validation
//   de sa demande, et une notification urgente au payeur quand c'est ok. »
// ---------------------------------------------------------------------------------------------------------
const nbFaits = (d) => (Array.isArray(d?.circuit) ? d.circuit : []).filter((e) => e?.fait).length;
const estPayee = (d) => !!d?.paiement;
const acomptes = (d) => (Array.isArray(d?.acomptes) ? d.acomptes.length : 0);
const libelleDemande = (d) => `${d?.typeNom || d?.type || "Demande"} ${formatF(d?.total)}`;
/** Miroir d'une demande d'achat de la Maintenance : la Maintenance prévient elle-même la décision finale et le refus */
const estMiroirPdr = (d, id) => !!d?.origine?.pdr || String(id || "").startsWith("pdr-");

/** Comptes qui suivent la demande : le demandeur et la personne qui l'a saisie, sauf celui qui vient d'agir */
export function suiveursDemande(d, acteurUid = null) {
  return [...new Set([d?.demandeur?.uid, d?.histo?.[0]?.by?.uid].filter(Boolean))].filter((u) => u !== acteurUid);
}

/**
 * Notification au demandeur à chaque étape de sa demande, ou null :
 * étape validée (avec la suivante), demande entièrement validée, refusée, payée (ou acompte), annulée par un autre.
 * @returns {{ uids: string[], titre: string, corps: string, tag: string, url: string }|null}
 */
export function notificationDemandeur(avant, apres, id = "") {
  if (!avant || !apres) return null;
  const num = apres.num || id;
  const url = `/?module=caisse&demande=${encodeURIComponent(id || "")}`;
  const tag = `caisse-suivi-${id || num}`;
  const miroir = estMiroirPdr(apres, id);
  const sortie = (acteur, titre, corps) => {
    const uids = suiveursDemande(apres, acteur);
    return uids.length ? { uids, titre, corps: corps.slice(0, 240), tag, url } : null;
  };

  // Payée (paiement complet) ou acompte versé
  if (estPayee(apres) && !estPayee(avant)) {
    const p = apres.paiement;
    return sortie(p.by?.uid, `💰 Demande payée : ${num}`,
      [libelleDemande(apres), p.mode && `Mode : ${p.mode}`, p.by?.nom && `Payée par ${p.by.nom}`].filter(Boolean).join(" · "));
  }
  if (acomptes(apres) > acomptes(avant)) {
    const a = apres.acomptes[apres.acomptes.length - 1];
    return sortie(a?.by?.uid, `💰 Acompte versé : ${num}`,
      [`${formatF(a?.montant)} sur ${formatF(apres.total)}`, a?.mode && `Mode : ${a.mode}`].filter(Boolean).join(" · "));
  }
  // Annulée par une autre personne
  if (apres.statut === "annule" && avant.statut !== "annule") {
    const by = apres.annulation?.by;
    return sortie(by?.uid, `🚫 Demande annulée : ${num}`,
      [libelleDemande(apres), by?.nom && `Annulée par ${by.nom}`, apres.annulation?.motif && `Motif : ${apres.annulation.motif}`].filter(Boolean).join(" · "));
  }
  // Refusée par un valideur (le refus de paiement a sa propre notification)
  if (apres.statut === "refuse" && avant.statut !== "refuse" && !apres.refus?.paiement && !miroir) {
    const by = apres.refus?.by;
    return sortie(by?.uid, `⛔ Demande refusée : ${num}`,
      [libelleDemande(apres), by?.nom && `Refusée par ${by.nom}`, apres.refus?.motif && `Motif : ${apres.refus.motif}`].filter(Boolean).join(" · "));
  }
  // Une étape de plus a été validée
  if (nbFaits(apres) > nbFaits(avant)) {
    const faits = apres.circuit.filter((e) => e?.fait);
    const dernier = [...faits].sort((x, y) => (x.fait.at || 0) - (y.fait.at || 0)).at(-1);
    const total = apres.circuit.length;
    const etape = `Étape ${faits.length} sur ${total}`;
    const qui = dernier?.fait?.by?.nom ? ` par ${dernier.fait.by.nom}` : "";
    if (apres.statut === "valide") {
      if (miroir) return null;
      return sortie(dernier?.fait?.by?.uid, `✅ Demande entièrement validée : ${num}`,
        `${libelleDemande(apres)} · ${dernier?.label || "Validation finale"}${qui} · Toutes les validations sont faites : en attente de paiement par la caisse.`);
    }
    if (apres.statut !== "attente") return null;
    return sortie(dernier?.fait?.by?.uid, `✅ ${etape} validée : ${num}`,
      `${libelleDemande(apres)} · ${dernier?.label || "Validation"}${qui} · Prochaine étape : ${niveauAttendu(apres)}`);
  }
  return null;
}

/**
 * Avis urgent au payeur : la demande vient d'avoir toutes ses validations et n'est pas encore payée.
 * `executant` = uid du payeur désigné (sinon tous les payeurs habilités).
 * @returns {{ executant: string|null, titre: string, corps: string, tag: string, url: string, urgent: true }|null}
 */
export function notificationPayeur(avant, apres, id = "") {
  if (!apres || apres.statut !== "valide" || avant?.statut === "valide") return null;
  if (estPayee(apres)) return null;
  const num = apres.num || id;
  return {
    executant: apres.executant || null,
    titre: `🚨 URGENT — À payer : ${libelleDemande(apres)}`,
    corps: [num, apres.site, apres.benef && `Bénéficiaire : ${apres.benef}`, apres.mode && `Mode : ${apres.mode}`,
      "Toutes les validations sont faites."].filter(Boolean).join(" · ").slice(0, 240),
    tag: `caisse-payer-${id || num}`,
    url: `/?module=caisse&demande=${encodeURIComponent(id || "")}`,
    urgent: true,
  };
}
