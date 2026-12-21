// =============================================================
// Suivi des pièces (Mme SOULAMA, 20/12/2026) : de l'achat par le coursier jusqu'à la pose sur le camion.
//   1. le coursier achète la pièce (demande d'achat payée) — ou elle est achetée sur place / livrée au site ;
//   2. il la dépose à la gare ou chez un transporteur (compagnie, n° du colis, photo du reçu de dépôt) ;
//   3. le superviseur du site répond chaque jour « la pièce est-elle arrivée ? » ; oui → état, photo du colis,
//      personne du site à qui il l'a remise ; alerte au-delà de 3 jours sans arrivée ;
//   4. la personne qui l'a reçue confirme, puis répond chaque jour « la pièce est-elle posée ? » ; si elle remplace
//      une autre pièce : photo de la pièce abîmée et de la pièce posée, et ce que devient l'ancienne.
// Logique pure (aucune dépendance Firebase), utilisée par le serveur (functions/suivi-pieces.js) et l'application.
// =============================================================
import { ETATS_DEPOSEE } from "./stock-pose.js";

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const STATUTS_SUIVI = {
  a_acheter: { nom: "À acheter", qui: "Coursier", couleur: "#ED7D31", etape: 0 },
  achetee: { nom: "Achetée, à envoyer", qui: "Coursier", couleur: "#C99A00", etape: 1 },
  en_route: { nom: "En route vers le site", qui: "Superviseur du site", couleur: "#2F75B5", etape: 2 },
  remise: { nom: "Arrivée, à poser", qui: "Mécanicien", couleur: "#7030A0", etape: 3 },
  probleme: { nom: "Arrivée avec un problème", qui: "Maintenance", couleur: "#C00000", etape: 3 },
  posee: { nom: "Posée", couleur: "#00B050", etape: 4, clos: true },
  en_stock: { nom: "En stock sur le site", couleur: "#00B050", etape: 4, clos: true },
  annulee: { nom: "Annulée", couleur: "#808080", clos: true },
};
export const OUVERTS = Object.keys(STATUTS_SUIVI).filter((k) => !STATUTS_SUIVI[k].clos);
export const estClos = (s) => !!STATUTS_SUIVI[s?.statut]?.clos;
export const ETAPES_FRISE = ["Achetée", "Envoyée", "Arrivée", "Reçue", "Posée"];

export const ETATS_ARRIVEE = { bon: "En bon état et complète", abime: "Abîmée", incomplet: "Incomplète (il manque des pièces)", mauvaise: "Ce n'est pas la bonne pièce" };
export const RAISONS_NON_POSE = {
  pas_encore: "Pas encore eu le temps",
  camion_absent: "Le camion n'est pas là",
  autre_piece: "En attente d'une autre pièce",
  mauvaise: "Ce n'est pas la bonne pièce",
  outil: "Il manque un outil ou un spécialiste",
  autre: "Autre raison",
};
/** Ce que devient la pièce remplacée (sans « première pose » : elle remplace une pièce) */
export const DEVENIR_ANCIENNE = Object.fromEntries(Object.entries(ETATS_DEPOSEE).filter(([k]) => k !== "sans_objet"));
/** Alerte au-delà de 3 jours sans arrivée après l'envoi (réponse de Mme SOULAMA du 20/12/2026) */
export const DELAI_ARRIVEE_JOURS = 3;
const JOUR = 86400000;

/** Demande pour le stock du site (pas de camion à équiper : pas de question de pose) */
export const pourStock = (d) => d?.motifSansTicket?.code === "stock" || /STOCK/i.test(String(d?.immat || ""));
const estPneuLigne = (l) => /pneu/i.test(`${l?.famille || ""} ${l?.designation || ""}`) && !/chambre|valve|jante|rustine/i.test(String(l?.designation || ""));

/** Suivi créé au paiement de la demande d'achat (un par demande ; identifiant = n° de la demande) */
export function suiviDepuisDemande(d, now = Date.now()) {
  return {
    pdr: d.id, num: d.id, site: d.site || "", immat: d.immat || "", immats: d.immats || [], marque: d.marque || "",
    demandeur: d.demandeur || null, chauffeur: d.chauffeur || "", ticket: d.ticket?.numero || null, urgence: d.urgence || "normale",
    pourStock: pourStock(d),
    lignes: (d.lignes || []).map((l, index) => ({ index, designation: l.designation, ref: l.ref || "", qte: Number(l.qte) || 0, unite: l.unite || "", fournisseur: l.fournisseur || "",
      pneu: estPneuLigne(l), recue: Number(l.recue) || 0, montee: Number(l.montee) || 0, abandonnee: Number(l.abandonnee) || 0 })),
    statut: "a_acheter", ouvert: true, coursier: null, achat: null, envois: [], arrivees: [], remise: null, poses: [], nonPoses: [],
    creeLe: now, majLe: now, alertes: {}, relances: {},
    histo: [{ at: now, par: { uid: null, nom: "Caisse" }, action: "Demande payée : pièce à acheter", note: "" }],
  };
}
/** Quantités recopiées de la demande d'achat (reçues, posées, abandonnées) */
export function lignesDepuisDemande(s, d) {
  return (s.lignes || []).map((x) => {
    const l = d?.lignes?.[x.index] || {};
    return { ...x, recue: Number(l.recue) || 0, montee: Number(l.montee) || 0, abandonnee: Number(l.abandonnee) || 0, ...(l.remisEnStock ? { remisEnStock: Number(l.remisEnStock) || 0 } : {}) };
  });
}
export const resteAAttendre = (l) => Math.max(0, l.qte - l.recue - (l.abandonnee || 0));
export const resteAPoser = (l) => (l.pneu ? 0 : Math.max(0, l.recue - l.montee - (l.remisEnStock || 0))); // remisEnStock : rangée à la fermeture d'une panne
export const aPoser = (s) => (s?.pourStock ? [] : (s?.lignes || []).filter((l) => resteAPoser(l) > 0));
export const dernierEnvoi = (s) => (s?.envois || []).at(-1) || null;
export const resume = (s) => (s?.lignes || []).map((l) => `${l.qte} × ${l.designation}`).join(", ");

/** Depuis quand la pièce est attendue sur le site (dernier envoi, ou achat sur place) */
export const attendueDepuis = (s) => (s?.statut === "en_route" ? dernierEnvoi(s)?.at || s.achat?.at || s.majLe || 0 : null);
export const joursEnRoute = (s, now = Date.now()) => { const a = attendueDepuis(s); return a ? Math.floor((now - a) / JOUR) : 0; };
export const enRetard = (s, now = Date.now()) => s?.statut === "en_route" && joursEnRoute(s, now) >= DELAI_ARRIVEE_JOURS;

const h = (u, action, note = "", now = Date.now()) => ({ at: now, par: u ? { uid: u.uid || null, nom: u.nom || "" } : { uid: null, nom: "Système" }, action, note: texte(note, 300) });
const avec = (s, maj, u, action, note, now) => ({ ...s, ...maj, majLe: now, histo: [...(s.histo || []), h(u, action, note, now)] });
const exiger = (cond, message) => { if (!cond) throw new Error(message); };
const photoOk = (p) => !!(p && p.url && p.path);

/** Le coursier prend la pièce en charge (« Je m'en occupe ») */
export function prendre(s, u, now = Date.now()) {
  exiger(["a_acheter", "achetee"].includes(s.statut), "Cette pièce n'est plus à acheter.");
  return avec(s, { coursier: { uid: u.uid, nom: u.nom } }, u, "Prise en charge par le coursier", "", now);
}
/** Pièce achetée par le coursier, ou achetée sur place / livrée directement au site (le circuit passe à « arrivée ? ») */
export function acheter(s, v = {}, u, now = Date.now()) {
  exiger(s.statut === "a_acheter", "Cette pièce est déjà achetée.");
  const surPlace = v.surPlace === true;
  const achat = { at: now, par: { uid: u.uid, nom: u.nom }, mode: surPlace ? "sur_place" : "coursier", note: texte(v.note, 300), photo: photoOk(v.photo) ? v.photo : null };
  return avec(s, { achat, statut: surPlace ? "en_route" : "achetee", coursier: surPlace ? s.coursier : s.coursier || { uid: u.uid, nom: u.nom } }, u,
    surPlace ? "Achetée sur place ou livrée directement au site" : "Achetée par le coursier", achat.note, now);
}
/** Dépôt à la gare ou chez un transporteur (aussi un nouvel envoi après un problème à l'arrivée) */
export function deposer(s, v = {}, u, now = Date.now()) {
  const reste = (s.lignes || []).some((l) => resteAAttendre(l) > 0);
  exiger(["a_acheter", "achetee"].includes(s.statut) || (["probleme", "remise"].includes(s.statut) && reste), "Cette pièce n'est pas à envoyer.");
  const compagnie = texte(v.compagnie, 80);
  const colis = texte(v.colis, 60);
  exiger(compagnie.length >= 2, "Indiquer la gare, la compagnie ou le transporteur.");
  exiger(colis.length >= 1, "Indiquer le n° du colis (ou du ticket de dépôt).");
  exiger(photoOk(v.photoRecu), "Prendre la photo du reçu de dépôt.");
  const frais = Math.max(0, Math.round(Number(v.frais) || 0));
  const envoi = { n: (s.envois || []).length + 1, at: now, par: { uid: u.uid, nom: u.nom }, compagnie, colis, destination: texte(v.destination, 60) || s.site, frais: frais || null, photoRecu: v.photoRecu, note: texte(v.note, 300) };
  const achat = s.achat || { at: now, par: { uid: u.uid, nom: u.nom }, mode: "coursier", note: "", photo: null };
  return avec(s, { achat, envois: [...(s.envois || []), envoi], statut: "en_route", coursier: s.coursier || { uid: u.uid, nom: u.nom }, alertes: { ...(s.alertes || {}), retard: null } }, u,
    envoi.n > 1 ? `Nouvel envoi n° ${envoi.n}` : "Déposée à la gare / chez le transporteur", `${compagnie} · colis ${colis}${frais ? ` · frais ${frais} F` : ""}`, now);
}
/**
 * Arrivée confirmée par le superviseur : état, photo du colis, personne du site à qui la pièce est remise.
 * Renvoie le suivi et les quantités à réceptionner dans la demande d'achat (conformes / non conformes).
 */
export function arriver(s, v = {}, u, now = Date.now()) {
  exiger(s.statut === "en_route", "Cette pièce n'est pas attendue sur le site.");
  const etat = ETATS_ARRIVEE[v.etat] ? v.etat : null;
  exiger(etat, "Indiquer l'état de la pièce à l'arrivée.");
  exiger(photoOk(v.photo), "Prendre la photo de la pièce ou du colis reçu.");
  const note = texte(v.note, 300);
  exiger(etat === "bon" || note.length >= 3, "Expliquer le problème constaté.");
  const attendues = (s.lignes || []).filter((l) => resteAAttendre(l) > 0);
  exiger(attendues.length, "Plus rien à recevoir pour cette pièce.");
  const reception = attendues.map((l) => {
    const r = (v.lignes || []).find((x) => Number(x.index) === l.index);
    const max = resteAAttendre(l);
    const bonne = etat === "bon" ? max : Math.min(max, Math.max(0, Math.round(Number(r?.bonne) || 0)));
    const ko = etat === "incomplet" ? 0 : max - bonne;
    return { index: l.index, conforme: bonne, nonConforme: ko, motif: `${ETATS_ARRIVEE[etat]}${note ? ` : ${note}` : ""}` };
  });
  // Pièces manquantes (incomplète) : pas de non-conforme, elles restent attendues ; au moins une quantité reçue
  exiger(reception.some((x) => x.conforme + x.nonConforme > 0), etat === "incomplet" ? "Indiquer combien de pièces sont arrivées." : "Indiquer au moins une quantité.");
  const bonnes = reception.reduce((n, x) => n + x.conforme, 0);
  const remiseA = v.remiseA && texte(v.remiseA.nom, 80) ? { nom: texte(v.remiseA.nom, 80), uid: v.remiseA.uid || null, fonction: texte(v.remiseA.fonction, 60) } : null;
  exiger(!bonnes || remiseA, "Choisir la personne du site à qui la pièce a été remise.");
  const lignes = (s.lignes || []).map((l) => { const r = reception.find((x) => x.index === l.index); return r ? { ...l, recue: l.recue + r.conforme } : l; });
  const sansPose = s.pourStock || lignes.every((l) => l.pneu || resteAPoser(l) === 0);
  const statut = !bonnes ? "probleme" : sansPose ? (etat === "bon" && lignes.every((l) => resteAAttendre(l) === 0) ? "en_stock" : "probleme") : "remise";
  const arrivee = { at: now, par: { uid: u.uid, nom: u.nom }, etat, note, photo: v.photo, remiseA, envoi: dernierEnvoi(s)?.n || null, lignes: reception };
  const s2 = avec(s, { lignes, arrivees: [...(s.arrivees || []), arrivee], statut, remise: remiseA ? { ...remiseA, at: now, par: { uid: u.uid, nom: u.nom }, confirmeLe: null } : s.remise,
    ...(STATUTS_SUIVI[statut].clos ? { ouvert: false, closLe: now } : {}) }, u,
    `Arrivée sur le site : ${ETATS_ARRIVEE[etat]}`, `${remiseA ? `Remise à ${remiseA.nom}` : ""}${note ? ` · ${note}` : ""}`, now);
  return { suivi: s2, reception };
}
/** La personne qui a reçu la pièce confirme */
export function confirmerRemise(s, u, now = Date.now()) {
  exiger(s.remise && !s.remise.confirmeLe, "Rien à confirmer.");
  return avec(s, { remise: { ...s.remise, confirmeLe: now, confirmePar: { uid: u.uid, nom: u.nom } } }, u, "Pièce bien reçue", "", now);
}
/**
 * Pose déclarée : par ligne, quantité posée ; si elle remplace une autre pièce, photo de la pièce abîmée, photo de la
 * pièce posée et ce que devient l'ancienne. Renvoie le suivi et les montages à enregistrer dans la demande d'achat.
 */
export function poser(s, v = {}, u, now = Date.now()) {
  exiger(!estClos(s) && aPoser(s).length, "Cette pièce n'est pas à poser.");
  const montages = [];
  for (const x of Array.isArray(v.lignes) ? v.lignes : []) {
    const l = (s.lignes || []).find((y) => y.index === Number(x.index));
    if (!l) continue;
    const q = Math.round(Number(x.qte) || 0);
    if (!q) continue;
    exiger(q > 0 && q <= resteAPoser(l), `${l.designation} : quantité posée trop grande.`);
    const remplace = x.remplace === true;
    if (remplace) {
      exiger(photoOk(x.photoAncienne), `${l.designation} : photo de la pièce abîmée qui a été remplacée.`);
      exiger(photoOk(x.photoNouvelle), `${l.designation} : photo de la pièce posée.`);
      exiger(DEVENIR_ANCIENNE[x.ancienne], `${l.designation} : que devient la pièce remplacée ?`);
    } else exiger(x.remplace === false, `${l.designation} : la pièce remplace-t-elle une autre pièce ?`);
    montages.push({ index: l.index, qte: q, remplace, ancienne: remplace ? x.ancienne : "sans_objet", photoAncienne: remplace ? x.photoAncienne : null,
      photoNouvelle: photoOk(x.photoNouvelle) ? x.photoNouvelle : null, note: texte(x.note, 300), compteur: Number.isFinite(Number(x.compteur)) && x.compteur !== "" && x.compteur != null ? Number(x.compteur) : null });
  }
  exiger(montages.length, "Indiquer la pièce posée.");
  const lignes = (s.lignes || []).map((l) => { const m = montages.filter((x) => x.index === l.index).reduce((n, x) => n + x.qte, 0); return m ? { ...l, montee: l.montee + m } : l; });
  const fini = lignes.every((l) => l.pneu || (resteAPoser(l) === 0 && resteAAttendre(l) === 0));
  const poses = [...(s.poses || []), ...montages.map((m) => ({ ...m, at: now, par: { uid: u.uid, nom: u.nom } }))];
  const s2 = avec(s, { lignes, poses, statut: fini ? "posee" : s.statut, ...(fini ? { ouvert: false, closLe: now } : {}),
    remise: s.remise && !s.remise.confirmeLe ? { ...s.remise, confirmeLe: now, confirmePar: { uid: u.uid, nom: u.nom } } : s.remise }, u,
    `Posée : ${montages.map((m) => `${m.qte} × ${(s.lignes || []).find((l) => l.index === m.index)?.designation}`).join(", ")}`,
    montages.some((m) => m.remplace) ? `Remplace une pièce (${montages.filter((m) => m.remplace).map((m) => DEVENIR_ANCIENNE[m.ancienne]).join(", ")})` : "Première pose", now);
  return { suivi: s2, montages };
}
/** Pas encore posée : raison (la question revient chaque jour) */
export function pasPose(s, v = {}, u, now = Date.now()) {
  exiger(!estClos(s) && aPoser(s).length, "Cette pièce n'est pas à poser.");
  exiger(RAISONS_NON_POSE[v.raison], "Choisir la raison.");
  const note = texte(v.note, 300);
  exiger(v.raison !== "autre" || note.length >= 3, "Préciser la raison.");
  const r = { at: now, par: { uid: u.uid, nom: u.nom }, raison: v.raison, note };
  return avec(s, { nonPoses: [...(s.nonPoses || []), r], remise: s.remise && !s.remise.confirmeLe ? { ...s.remise, confirmeLe: now, confirmePar: { uid: u.uid, nom: u.nom } } : s.remise }, u,
    `Pas encore posée : ${RAISONS_NON_POSE[v.raison]}`, note, now);
}

/**
 * Actions possibles pour la personne. ctx = { coursier (compte coursier), achats (Caisse, Direction, Maintenance),
 * site (superviseur ou responsable du site), maintenance, direction }.
 */
export function actionsPossibles(s, u, ctx = {}) {
  if (!s || estClos(s)) return [];
  const moi = u?.uid;
  const recepteur = !!moi && s.remise?.uid === moi;
  const acheteur = ctx.coursier || ctx.achats;
  const out = [];
  if (s.statut === "a_acheter") {
    if (acheteur && s.coursier?.uid !== moi) out.push("prendre");
    if (acheteur) out.push("acheter", "deposer");
    if (ctx.site || ctx.maintenance) out.push("sur_place");
  }
  if (s.statut === "achetee" && acheteur) out.push("deposer");
  if (s.statut === "en_route" && (ctx.site || ctx.maintenance)) out.push("arriver");
  if (recepteur && s.remise && !s.remise.confirmeLe) out.push("confirmer");
  if (aPoser(s).length && (recepteur || ctx.site || ctx.maintenance)) out.push("poser", "pas_pose");
  if (["remise", "probleme"].includes(s.statut) && (s.lignes || []).some((l) => resteAAttendre(l) > 0) && acheteur) out.push("deposer");
  if ((s.envois || []).length && !dernierEnvoi(s)?.fraisDemande && acheteur) out.push("frais");
  return [...new Set(out)];
}

/** Questions du jour : qui doit répondre, pour quoi (une pièce peut attendre un reste et être à poser en même temps) */
export function questionsDuJour(s, now = Date.now()) {
  if (!s || estClos(s)) return [];
  const q = [];
  if (s.statut === "a_acheter") q.push({ a: "coursiers", sorte: "acheter" });
  if (s.statut === "achetee") q.push({ a: "coursier", sorte: "deposer" });
  if (s.statut === "en_route") q.push({ a: "site", sorte: "arrivee", retard: enRetard(s, now) });
  if (aPoser(s).length) q.push({ a: s.remise?.uid ? "recepteur" : "site", sorte: "pose" });
  if (s.statut === "probleme" && !aPoser(s).length) q.push({ a: "maintenance", sorte: "probleme" });
  return q;
}

/** Libellé d'une pièce pour les messages : « 2 × Filtre à huile pour AA-123-BC01 (Tongon) » */
export function libelleSuivi(s) {
  const p = (s?.lignes || []).map((l) => `${l.qte} × ${l.designation}`);
  const pieces = p.length > 2 ? `${p.slice(0, 2).join(", ")} et ${p.length - 2} autre(s)` : p.join(", ");
  return `${pieces}${s?.pourStock ? " (stock)" : s?.immat ? ` pour ${s.immat}` : ""}${s?.site ? ` (${s.site})` : ""}`;
}

/**
 * Réception ou montage faits directement dans la demande d'achat (ancienne manière) : le suivi suit la demande
 * (quantités, arrivée, pose, clôture). Renvoie null si rien ne change.
 */
export function syncAvecDemande(s, d, u, now = Date.now()) {
  if (!s || estClos(s)) return null;
  const lignes = lignesDepuisDemande(s, d);
  if (JSON.stringify(lignes) === JSON.stringify(s.lignes)) return null;
  const recu = lignes.some((l) => l.recue > 0);
  const avant = ["a_acheter", "achetee", "en_route"].includes(s.statut);
  const plusRien = lignes.every((l) => resteAAttendre(l) === 0);
  const toutPose = lignes.every((l) => l.pneu || resteAPoser(l) === 0);
  let statut = s.statut;
  if (avant && recu) statut = s.pourStock || toutPose ? (plusRien ? "en_stock" : "probleme") : "remise";
  if (!avant && plusRien && toutPose) statut = s.pourStock || !lignes.some((l) => l.montee > 0) ? "en_stock" : "posee";
  if (d?.statut === "annulee" || d?.statut === "refusee") statut = "annulee";
  const clos = !!STATUTS_SUIVI[statut]?.clos;
  return avec(s, { lignes, statut, ...(clos ? { ouvert: false, closLe: now } : {}),
    ...(avant && recu ? { arrivees: [...(s.arrivees || []), { at: now, par: u ? { uid: u.uid, nom: u.nom } : null, etat: "bon", note: "Réception enregistrée dans la demande d'achat", viaDemande: true }] } : {}) },
  u, statut === s.statut ? "Quantités mises à jour (demande d'achat)" : `${STATUTS_SUIVI[statut].nom} (demande d'achat)`, "", now);
}
