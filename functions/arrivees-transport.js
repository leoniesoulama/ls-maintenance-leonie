// =============================================================
// Arrivées par transport (Mme SOULAMA, 29/12/2026) : chauffeurs dont le transport « Départ sur site » est payé vers un
// site, affichés dans la liste de ce site jusqu'à ce que Mme Soro (RH) fasse leur rotation, depuis les Opérations ou le
// module RH. Logique : functions/shared/operations/arrivees-transport.js. Collection rotations_faites (écrite et lue par
// ces commandes seulement : aucune règle Firestore à publier).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { arriveesATourner, cleArrivee, JOURS_ARRIVEES } from "./shared/operations/arrivees-transport.js";
import { fusionnerConfigOps, accesOps } from "./shared/operations/index.js";
import { estResponsableNomme } from "./shared/pointage/index.js";
import { cleMotsTries } from "./shared/caisse/personnel.js";
import { siteActuel } from "./shared/sites.js";

const db = () => getFirestore();
const refus = (m, code = "failed-precondition") => { throw new HttpsError(code, m); };
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);

async function utilisateur(request) {
  if (!request.auth?.uid) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || "", c: t.c || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}
async function droits(u) {
  const [ops, pt, rh] = await Promise.all([db().doc("ops_config/config").get(), db().doc("pointage_config/config").get(), db().doc("rh_config/config").get()]);
  const cfg = fusionnerConfigOps(ops.data());
  const rhUids = [...(pt.data()?.rhUids || []), ...(rh.data()?.habiliteUids || [])];
  const rotation = !!(u.support || u.c === "DG" || estResponsableNomme(u.nom) || rhUids.includes(u.uid));
  return { cfg, rotation, lecture: rotation || accesOps(u, cfg) || ["RAF", "CAISSE"].includes(u.c) };
}

/** Arrivées à tourner (tous les sites, ou un site) */
export async function lireArrivees(aujourdhui = jourIso(Date.now())) {
  const { lireTrajets } = await import("./rotations.js");
  const depuis = Date.parse(`${aujourdhui}T12:00:00Z`) - (JOURS_ARRIVEES + 1) * 864e5;
  const [trajets, aff, fiches, faites] = await Promise.all([
    lireTrajets(),
    db().collection("ops_affectations").where("statut", "==", "actif").get(),
    db().collection("planning").get(),
    db().collection("rotations_faites").where("at", ">=", depuis).get(),
  ]);
  const affectations = aff.docs.map((d) => d.data()).filter((a) => a.type === "personne" && !a.transit).map((a) => ({ nom: a.nom, contexte: a.contexte, depuis: Number(a.depuis) || 0 }));
  const entrees = fiches.docs.map((d) => d.data()).filter((f) => !f.retire && f.entree?.site).map((f) => ({ nom: f.nom, site: f.entree.site, at: Number(f.entree.at) || 0 }));
  return arriveesATourner({ trajets, affectations, entrees, faites: new Set(faites.docs.map((d) => d.id)), aujourdhui });
}

async function arriveesParTransport(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  if (!d.lecture) refus("Réservé aux Opérations, à la RH et à la Direction.", "permission-denied");
  const site = texte(request.data?.site, 80);
  const aujourdhui = jourIso(Date.now());
  const liste = (await lireArrivees(aujourdhui)).filter((a) => !site || a.site === (siteActuel(site) || site));
  return { aujourdhui, peut: d.rotation, arrivees: liste };
}

/** Rotation faite par la RH : entrée sur le site (Opérations et planning suivent), puis l'arrivée sort de la liste */
async function faireRotationArrivee(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  if (!d.rotation) refus("La rotation est faite par la RH (Mme Soro) ou la Direction.", "permission-denied");
  const nom = texte(request.data?.nom, 80).toUpperCase();
  const site = siteActuel(texte(request.data?.site, 80)) || texte(request.data?.site, 80);
  const id = texte(request.data?.id, 120);
  if (!nom || !site) refus("Chauffeur ou site manquant.", "invalid-argument");
  const arrivee = (await lireArrivees()).find((a) => a.cle === cleMotsTries(nom) && a.site === site && (!id || a.id === id));
  if (!arrivee) refus("Cette arrivée n'est plus à tourner (déjà faite, ou transport introuvable).", "not-found");
  const { realiserEntree, alignerOps } = await import("./planning-entrees.js");
  let note = "Entrée sur site faite";
  try {
    await realiserEntree({ uid: u.uid, nom: u.nom, c: u.c, support: u.support }, { nom: arrivee.nom, site, note: `Rotation après transport payé${arrivee.num ? ` (${arrivee.num})` : ""}`, origine: "rotation" });
  } catch (e) {
    // Déjà entré(e) sur ce site, ou entrée déjà faite et en attente de validation : l'affectation des Opérations suit
    if (!/déjà/i.test(String(e?.message || ""))) throw e;
    note = String(e.message);
    await alignerOps({ uid: u.uid, nom: u.nom, c: u.c, support: u.support }, { nom: arrivee.nom, site, motif: `Rotation après transport payé${arrivee.num ? ` (${arrivee.num})` : ""}` }).catch(() => {});
  }
  await db().doc(`rotations_faites/${cleArrivee(arrivee.id, arrivee.cle)}`).set({
    nom: arrivee.nom, cle: arrivee.cle, site, demande: { id: arrivee.id, num: arrivee.num }, transportLe: arrivee.date, at: Date.now(), par: { uid: u.uid, nom: u.nom }, note,
  });
  return { ok: true, note };
}

export const COMMANDES_ARRIVEES_TRANSPORT = { arriveesParTransport, faireRotationArrivee };
