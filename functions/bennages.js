// =============================================================
// Bennages (Mme SOULAMA, 16/12/2026) : chaque camion benné = un trajet complet = un voyage estimé sur son bon.
//   enregistrerBennage   le benneur (poste « Benneur ») ou l'encadrement : camion, heure, photo ; site du pointage du jour
//   listerBennages       les siens (benneur) ou ceux des sites de l'encadrement, sur une date
//   annulerBennage       l'auteur pendant 30 minutes, ensuite un superviseur ou la Direction (motif)
// Collection `bennages`, lue et écrite par commandes : aucune règle à publier. Logique : shared/bennages/index.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { controlerBennage, estBenneur, peutAnnulerBennage, serviceDuBennage, recapBennages } from "./shared/bennages/index.js";
import { cleImmat } from "./shared/bons/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { cleMotsTries } from "./shared/caisse/personnel.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { siteActuel } from "./shared/sites.js";
import { idJour, MOTIF_BENNAGE } from "./shared/pointage/index.js";

const db = () => getFirestore();
class ErreurBennage extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurBennage(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDans = (liste, uid) => (liste || []).some((x) => (x?.uid || x) === uid);

/** Compte, poste et droits */
async function contexte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const [profil, cfgSnap] = await Promise.all([db().doc(`utilisateurs/${u.uid}`).get(), db().doc("ops_config/config").get()]);
  const p = profil.data() || {};
  if (!u.nom) u.nom = p.nom || "";
  const cfgOps = fusionnerConfigOps(cfgSnap.data());
  let benneur = estBenneur(p.poste) || estBenneur(p.fonction);
  if (!benneur && u.nom) {
    const liste = (await db().doc("caisse_config/personnel").get()).data()?.personnel || [];
    const k = cleMotsTries(u.nom);
    benneur = liste.some((x) => cleMotsTries(x?.nom) === k && estBenneur(x?.poste));
  }
  const encadrement = u.support || u.roleCaisse === "DG" || estDans(cfgOps.responsables, u.uid) || estDans(cfgOps.coordinateurs, u.uid)
    || estDans(cfgOps.superviseurs, u.uid) || estDans(cfgOps.dispatcheurs, u.uid);
  return { u, benneur, encadrement, cfgOps, profil: p };
}

/** Journée de pointage du jour de la personne connectée */
async function journeeDuJour(u, date) {
  const direct = await db().doc(`pointage_jours/${idJour(date, `u:${u.uid}`)}`).get();
  if (direct.exists) return direct.data();
  const s = await db().collection("pointage_jours").where("uid", "==", u.uid).where("date", "==", date).limit(1).get();
  return s.docs[0]?.data() || null;
}
/** Chauffeur pointé « sur site sans camion » comme agent de bennage ce jour-là (16/12/2026) */
const agentDeBennage = (j) => !!j && j.etat !== "retournee" && j.situation === "sans_camion" && j.details?.motif === MOTIF_BENNAGE;

/** Site du jour du benneur : son pointage du jour, sinon le site choisi à l'écran */
async function siteDuJour(u, date, choisi, jour) {
  const j = jour === undefined ? await journeeDuJour(u, date) : jour;
  if (j?.site && j.etat !== "retournee") return { site: siteActuel(j.site), source: "pointage" };
  const c = texte(choisi, 80);
  return c ? { site: siteActuel(c), source: "choisi" } : null;
}

async function enregistrerBennage(request) {
  const { u, benneur, encadrement } = await contexte(request);
  const maintenant = Date.now();
  const jour = await journeeDuJour(u, new Date(maintenant).toISOString().slice(0, 10));
  if (!benneur && !encadrement && !agentDeBennage(jour)) refus("Saisie des bennages réservée aux benneurs, aux agents de bennage du jour et aux superviseurs.", "permission-denied");
  const d = request.data || {};
  const at = Number(d.at) || maintenant;
  const immat = texte(d.immat, 30).toUpperCase();
  const p = d.photo;
  const photo = p?.path && /^photos\/bennages\/[\w.-]+$/.test(String(p.path)) ? { path: String(p.path), url: String(p.url || "").slice(0, 600) } : null;
  const jourAt = new Date(at).toISOString().slice(0, 10);
  const veilleAt = new Date(at - 86400000).toISOString().slice(0, 10);
  const derniers = (await db().collection("bennages").where("date", "in", [jourAt, veilleAt]).get()).docs.map((x) => x.data())
    .filter((b) => b.cle === cleImmat(immat));
  const erreur = controlerBennage({ immat, at, photo, maintenant, derniers });
  if (erreur) refus(erreur, "invalid-argument");
  const date = new Date(maintenant).toISOString().slice(0, 10);
  const lieu = await siteDuJour(u, date, d.site, jour);
  if (!lieu) refus("Pointez-vous d'abord, ou choisissez le site du bennage.", "invalid-argument");
  const registre = fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {});
  const engin = registre.find((e) => [e.id, ...(e.alias || [])].some((x) => cleImmat(x) === cleImmat(immat)));
  const bon = serviceDuBennage(at);
  const ref = db().collection("bennages").doc();
  const doc = {
    immat: engin?.id || immat, cle: cleImmat(engin?.id || immat), horsRegistre: !engin, at, date: new Date(at).toISOString().slice(0, 10),
    bonDate: bon.date, service: bon.service, site: lieu.site, siteSource: lieu.source, photo, note: texte(d.note, 200),
    par: { uid: u.uid, nom: u.nom }, recuLe: maintenant, annule: null, majLe: FieldValue.serverTimestamp(),
  };
  await ref.set(doc);
  return { ok: true, id: ref.id, immat: doc.immat, site: doc.site, service: doc.service, bonDate: doc.bonDate };
}

async function listerBennages(request) {
  const { u, benneur, encadrement, cfgOps } = await contexte(request);
  if (!benneur && !encadrement && !agentDeBennage(await journeeDuJour(u, new Date().toISOString().slice(0, 10)))) refus("Réservé aux benneurs, aux agents de bennage du jour et aux superviseurs.", "permission-denied");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.date || "")) ? request.data.date : new Date().toISOString().slice(0, 10);
  const s = await db().collection("bennages").where("date", "==", date).get();
  let liste = s.docs.map((x) => ({ id: x.id, ...x.data() }));
  if (!encadrement) liste = liste.filter((b) => b.par?.uid === u.uid);
  else if (!(u.support || u.roleCaisse === "DG" || estDans(cfgOps.responsables, u.uid) || estDans(cfgOps.coordinateurs, u.uid))) {
    const mes = new Set([...(cfgOps.superviseurs || []), ...(cfgOps.dispatcheurs || [])].filter((x) => x?.uid === u.uid).flatMap((x) => x.sites || []));
    liste = liste.filter((b) => mes.has(b.site) || b.par?.uid === u.uid);
  }
  const maintenant = Date.now();
  liste = liste.sort((a, b) => b.at - a.at).map((b) => ({ ...b, majLe: null, peutAnnuler: peutAnnulerBennage(u, b, { encadrement, maintenant }) }));
  return { date, bennages: liste, recap: recapBennages(liste), benneur, encadrement };
}

async function annulerBennage(request) {
  const { u, encadrement } = await contexte(request);
  const id = texte(request.data?.id, 60);
  const motif = texte(request.data?.motif, 200);
  if (motif.length < 3) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const ref = db().doc(`bennages/${id}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Bennage introuvable.", "not-found");
    if (!peutAnnulerBennage(u, s.data(), { encadrement })) refus("Annulation possible par l'auteur pendant 30 minutes, ensuite par un superviseur.", "permission-denied");
    tx.update(ref, { annule: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif }, majLe: FieldValue.serverTimestamp() });
  });
  return { ok: true };
}

/** Bennages depuis une date (bons de travail) */
export async function bennagesDepuis(date) {
  const s = await db().collection("bennages").where("date", ">=", date).get();
  return s.docs.map((x) => x.data());
}

export const COMMANDES_BENNAGES = { enregistrerBennage, listerBennages, annulerBennage };
