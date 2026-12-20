// =============================================================
// Suivi des pièces (Mme SOULAMA, 20/12/2026) : achat par le coursier, dépôt à la gare, arrivée sur le site
// (superviseur, personne à qui la pièce est remise), pose (photos de la pièce abîmée et de la pièce posée).
// Logique : shared/maintenance/suivi-pieces.js. Réception et montage passent par la demande d'achat (stock, saisies).
//
// Collection (écrite uniquement ici et par la demande d'achat) :
//   mnt_suivi_pieces/{PDR-…}   un suivi par demande d'achat de pièces payée (lu par commande : aucune règle à publier)
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { journaliser } from "./journal-notifications.js";
import { receptionTx, montageTx } from "./maintenance-pieces.js";
import {
  suiviDepuisDemande, prendre, acheter, deposer, arriver, confirmerRemise, poser, pasPose, actionsPossibles, questionsDuJour, enRetard, joursEnRoute,
  lignesDepuisDemande, libelleSuivi, dernierEnvoi, estClos, ETATS_ARRIVEE, RAISONS_NON_POSE, OUVERTS, syncAvecDemande,
} from "./shared/maintenance/suivi-pieces.js";
import { estPrestation, SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import { fusionnerConfigOps, peutEcrireSur } from "./shared/operations/index.js";
import { validateursDuSite, suppleantsDuSite, mobilesDuSite } from "./shared/pointage/validateurs.js";
import { posteCoursier, ROLE_COURSIER } from "./shared/coursiers/index.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
class ErreurSuivi extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurSuivi(code, m); };
const metier = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurSuivi) throw e; refus(e.message); } };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
const aujourdhui = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const jjmm = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().slice(0, 2).join("/") : "");

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lien = (id) => `/?module=suivi_pieces&suivi=${encodeURIComponent(id)}`;
async function prevenir(uids, message) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const url = message.url || "/?module=suivi_pieces";
  await journaliser(liste, { ...message, url }, "maintenance");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: couperAuMot(message.corps || "", 300), url, tag: message.tag || "suivi-pieces", ...(message.urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

// ---------------------------------------------------------------- Qui fait quoi
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const lireCfgPointage = async () => (await db().doc("pointage_config/config").get()).data() || {};
const lireUtilisateurs = async () => (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
const estCoursierCompte = (x) => x?.roleCaisse === ROLE_COURSIER || posteCoursier(x?.poste);
const loic = new Set(SUPPLEANTS_VALIDATION.map(cleSansOrdre));

/** Contexte commun d'une lecture : configurations et comptes */
async function contexte() {
  const [cfgOps, cfgPointage, utilisateurs] = await Promise.all([lireCfgOps(), lireCfgPointage(), lireUtilisateurs()]);
  return { cfgOps, cfgPointage, utilisateurs };
}
/** Droits de la personne pour un suivi (coursier, achats, superviseur du site, Maintenance) */
function droits(u, s, ctx) {
  const compte = ctx.utilisateurs.find((x) => x.uid === u.uid) || {};
  const site = siteActuel(s?.site || "") || s?.site || "";
  const pointage = [...validateursDuSite(ctx.cfgPointage, site), ...suppleantsDuSite(ctx.cfgPointage, site), ...mobilesDuSite(ctx.cfgPointage, site)].some((x) => x.uid === u.uid);
  const direction = u.support || u.roleCaisse === "DG";
  return {
    coursier: estCoursierCompte({ ...compte, roleCaisse: compte.roleCaisse || u.roleCaisse }),
    achats: direction || ["CAISSE", "RAF", "TECH"].includes(u.roleCaisse) || u.roleMaintenance === "responsable",
    site: direction || peutEcrireSur(u, ctx.cfgOps, site) || pointage,
    maintenance: direction || u.roleCaisse === "TECH" || u.roleMaintenance === "responsable" || (ctx.cfgOps.maintenance || []).some((x) => x.uid === u.uid) || loic.has(cleSansOrdre(u.nom)),
  };
}
const coursiersUids = (ctx) => ctx.utilisateurs.filter(estCoursierCompte).map((x) => x.uid);
/** Superviseurs du site : superviseurs des Opérations qui ont ce site, valideurs, suppléants et « là où il se trouve » du pointage */
function superviseursSite(ctx, site) {
  const s = siteActuel(site || "") || site;
  return [
    ...(ctx.cfgOps.superviseurs || []).filter((x) => (x.sites || []).some((y) => (siteActuel(y) || y) === s)).map((x) => x.uid),
    ...validateursDuSite(ctx.cfgPointage, s).map((x) => x.uid), ...suppleantsDuSite(ctx.cfgPointage, s).map((x) => x.uid),
  ];
}
/** Maintenance centrale : M. Boris (TECH), responsables Maintenance, Loïc */
const maintenanceCentrale = (ctx) => [
  ...ctx.utilisateurs.filter((x) => x.roleCaisse === "TECH" || x.roleMaintenance === "responsable" || loic.has(cleSansOrdre(x.nom))).map((x) => x.uid),
  ...(ctx.cfgOps.maintenance || []).map((x) => x.uid),
];
const directionUids = (ctx) => ctx.utilisateurs.filter((x) => x.roleCaisse === "DG").map((x) => x.uid);

// ---------------------------------------------------------------- Création (paiement de la demande d'achat)
/**
 * Suivi créé au paiement d'une demande d'achat de pièces (jamais pour une prestation) ; une seule fois par demande.
 * Une demande déjà « en livraison » (transporteur indiqué par la Caisse) commence en route.
 */
export async function creerSuiviPiece(d, now = Date.now()) {
  if (!d?.id || estPrestation(d)) return false;
  const ref = db().doc(`mnt_suivi_pieces/${d.id}`);
  let s = suiviDepuisDemande(d, now);
  if (d.statut === "en_livraison" && d.livraison) {
    s = { ...s, statut: "en_route", achat: { at: d.livraison.at || now, par: d.livraison.par || null, mode: "coursier", note: "", photo: null },
      envois: [{ n: 1, at: d.livraison.at || now, par: d.livraison.par || null, compagnie: d.livraison.transporteur || "", colis: d.livraison.reference || "", destination: s.site, frais: null, photoRecu: null, note: "Indiqué par la Caisse" }] };
  }
  try { await ref.create(s); } catch { return false; }
  const ctx = await contexte();
  if (s.statut === "a_acheter") {
    await prevenir(coursiersUids(ctx), { titre: `🛒 Pièce à acheter : ${libelleSuivi(s)}`, corps: `${d.id} · payée par la Caisse. Achetez-la puis déposez-la à la gare.`, url: lien(d.id), tag: `suivi-${d.id}-achat` }).catch(() => {});
  }
  return true;
}

// ---------------------------------------------------------------- Lecture
/** Suivis ouverts et fermés depuis 30 jours, avec les actions possibles pour la personne */
async function listerSuiviPieces(request) {
  const u = utilisateur(request);
  const now = Date.now();
  const [ouverts, fermes, ctx] = await Promise.all([
    db().collection("mnt_suivi_pieces").where("ouvert", "==", true).get(),
    db().collection("mnt_suivi_pieces").where("closLe", ">=", now - 30 * 86400000).get(),
    contexte(),
  ]);
  const vus = new Map();
  for (const x of [...ouverts.docs, ...fermes.docs]) vus.set(x.id, { id: x.id, ...x.data() });
  const suivis = [...vus.values()].map((s) => ({ ...s, histo: (s.histo || []).slice(-30), actions: actionsPossibles(s, u, droits(u, s, ctx)), retard: enRetard(s, now), jours: joursEnRoute(s, now) }))
    .sort((a, b) => (b.majLe || 0) - (a.majLe || 0));
  const d = droits(u, {}, ctx);
  return { suivis, moi: { uid: u.uid, coursier: d.coursier, achats: d.achats, maintenance: d.maintenance }, maintenant: now };
}

/** Personnes présentes sur le site de la pièce aujourd'hui (pointées, ou affectées au site), mécaniciens d'abord */
async function personnesSitePiece(request) {
  const u = utilisateur(request);
  const id = texte(request.data?.id, 30);
  const s = (await db().doc(`mnt_suivi_pieces/${id}`).get()).data();
  if (!s) refus("Suivi introuvable.", "not-found");
  const site = siteActuel(s.site || "") || s.site;
  const [jours, affect, utilisateurs] = await Promise.all([
    db().collection("pointage_jours").where("date", "==", aujourdhui()).get().then((x) => x.docs.map((d) => d.data())).catch(() => []),
    db().collection("ops_affectations").where("type", "==", "personne").get().then((x) => x.docs.map((d) => d.data())).catch(() => []),
    lireUtilisateurs(),
  ]);
  const parCle = new Map();
  const ajouter = (nom, uid, fonction, pointe) => {
    const k = cleSansOrdre(nom);
    if (!k) return;
    const ancien = parCle.get(k);
    const compte = uid ? { uid } : utilisateurs.find((x) => cleSansOrdre(x.nom) === k);
    parCle.set(k, { nom: ancien?.nom || texte(nom, 80), uid: ancien?.uid || compte?.uid || null, fonction: ancien?.fonction || texte(fonction || compte?.poste, 60), pointe: !!(ancien?.pointe || pointe) });
  };
  for (const j of jours) if ((siteActuel(j.site || "") || j.site) === site && j.etat !== "retournee") ajouter(j.nom, j.uid, j.fonction, true);
  for (const a of affect) if (a.statut === "actif" && !a.transit && (siteActuel(a.contexte || "") || a.contexte) === site) ajouter(a.nom, a.uid, a.poste, false);
  ajouter(u.nom, u.uid, "", false);
  const meca = (p) => /MECA|MÉCA|MAINT|SOUD|ELEC|ÉLEC|PNEU|GRAISS|MAGASIN/i.test(p.fonction || "");
  const personnes = [...parCle.values()].sort((a, b) => Number(meca(b)) - Number(meca(a)) || Number(b.pointe) - Number(a.pointe) || a.nom.localeCompare(b.nom));
  return { site, personnes };
}

// ---------------------------------------------------------------- Actions
const PREFIXE = "photos/suivi/";
function photoSuivi(p) {
  if (!p || typeof p !== "object") return null;
  const path = texte(p.path, 200); const url = String(p.url || "").slice(0, 600);
  return path.startsWith(PREFIXE) && url.startsWith("https://firebasestorage.googleapis.com/") ? { path, url, galerie: p.galerie === true } : null;
}
const BESOIN = { prendre: "acheteur", acheter: "acheteur", sur_place: "site", deposer: "acheteur", arriver: "site", confirmer: null, poser: null, pas_pose: null, frais: "acheteur" };

async function agirSuiviPiece(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const id = texte(v.id, 30);
  const action = String(v.action || "");
  if (!(action in BESOIN)) refus("Action inconnue.", "invalid-argument");
  const ctx = await contexte();
  const sRef = db().doc(`mnt_suivi_pieces/${id}`);
  const dRef = db().doc(`mnt_demandes/${id}`);
  const now = Date.now();
  let avant = null; let apres = null; let extra = {};
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(sRef);
    if (!snap.exists) refus("Suivi introuvable.", "not-found");
    avant = { id, ...snap.data() };
    const permis = actionsPossibles(avant, u, droits(u, avant, ctx));
    const cle = action === "sur_place" ? "sur_place" : action;
    if (!permis.includes(cle)) refus(estClos(avant) ? "Ce suivi est terminé." : "Cette action ne vous revient pas pour cette pièce.", "permission-denied");
    let s = null;
    if (action === "prendre") s = metier(() => prendre(avant, u, now));
    else if (action === "acheter" || action === "sur_place") s = metier(() => acheter(avant, { surPlace: action === "sur_place", note: v.note, photo: photoSuivi(v.photo) }, u, now));
    else if (action === "deposer") s = metier(() => deposer(avant, { compagnie: v.compagnie, colis: v.colis, destination: v.destination, frais: v.frais, note: v.note, photoRecu: photoSuivi(v.photoRecu) }, u, now));
    else if (action === "confirmer") s = metier(() => confirmerRemise(avant, u, now));
    else if (action === "pas_pose") s = metier(() => pasPose(avant, { raison: v.raison, note: v.note }, u, now));
    else if (action === "frais") {
      const demandeId = texte(v.demandeId, 60);
      const dem = (await tx.get(db().doc(`demandes/${demandeId}`))).data();
      if (!dem || dem.demandeur?.uid !== u.uid) refus("Demande de frais introuvable.", "not-found");
      const envois = [...(avant.envois || [])];
      envois[envois.length - 1] = { ...envois.at(-1), fraisDemande: { id: demandeId, num: dem.num || demandeId } };
      s = { ...avant, envois, majLe: now, histo: [...(avant.histo || []), { at: now, par: { uid: u.uid, nom: u.nom }, action: `Frais d'envoi demandés dans la Caisse (${dem.num || demandeId})`, note: "" }] };
    } else if (action === "arriver") {
      const r = metier(() => arriver(avant, { etat: v.etat, lignes: v.lignes, note: v.note, photo: photoSuivi(v.photo), remiseA: v.remiseA }, u, now));
      const env = dernierEnvoi(avant);
      const bl = env?.colis ? `Colis ${env.colis}${env.compagnie ? ` (${env.compagnie})` : ""}` : "Achat sur place";
      const n = await receptionTx(tx, { ref: dRef, id, u, lignesRecues: r.reception, bl, photo: r.suivi.arrivees.at(-1).photo, observation: `Suivi des pièces : ${ETATS_ARRIVEE[v.etat]}${v.note ? ` · ${texte(v.note, 200)}` : ""}`, now, autoriserDemandeur: true });
      s = { ...r.suivi, lignes: lignesDepuisDemande(r.suivi, n) };
    } else if (action === "poser") {
      const lignesV = (Array.isArray(v.lignes) ? v.lignes : []).map((x) => ({ ...x, photoAncienne: photoSuivi(x.photoAncienne), photoNouvelle: photoSuivi(x.photoNouvelle) }));
      const r = metier(() => poser(avant, { lignes: lignesV }, u, now));
      const n = await montageTx(tx, { ref: dRef, id, u, now, montages: r.montages.map((m) => ({
        index: m.index, qte: m.qte, technicien: u.nom, note: m.note,
        pose: { immat: avant.immat, datePose: aujourdhui(now), deposee: { etat: m.ancienne, note: m.note }, ...(m.compteur != null ? { compteur: m.compteur } : {}) },
        photos: { ancienne: m.photoAncienne, nouvelle: m.photoNouvelle },
      })) });
      s = { ...r.suivi, lignes: lignesDepuisDemande(r.suivi, n) };
      extra = { montages: r.montages };
    }
    apres = s;
    tx.set(sRef, s);
  });
  await apresAction(action, avant, apres, u, ctx, v, extra).catch((e) => console.error("Suivi des pièces, notification :", e.message));
  return { ok: true, statut: apres.statut };
}

/** Notifications après une action */
async function apresAction(action, avant, s, u, ctx, v) {
  const lib = libelleSuivi(s);
  const sup = superviseursSite(ctx, s.site).filter((x) => x !== u.uid);
  const dem = s.demandeur?.uid && s.demandeur.uid !== u.uid ? [s.demandeur.uid] : [];
  const tag = `suivi-${s.pdr}`;
  if (action === "acheter") await prevenir(dem, { titre: `🛒 Pièce achetée : ${lib}`, corps: `${s.pdr} · par ${u.nom}. Elle va être déposée à la gare.`, url: lien(s.pdr), tag: `${tag}-achat` });
  if (action === "sur_place") await prevenir(sup, { titre: `📦 Pièce arrivée ? ${lib}`, corps: `${s.pdr} · achetée sur place ou livrée au site. Confirmez son arrivée et à qui vous l'avez remise.`, url: lien(s.pdr), tag: `${tag}-arrivee` });
  if (action === "deposer") {
    const e = dernierEnvoi(s);
    await prevenir(sup, { titre: `📦 Pièce envoyée vers ${s.site} : ${lib}`, corps: `${e.compagnie} · colis ${e.colis}. Quand elle arrive, confirmez son arrivée et à qui vous l'avez remise.`, url: lien(s.pdr), tag: `${tag}-arrivee` });
    await prevenir(dem, { titre: `🚌 Pièce déposée à la gare : ${lib}`, corps: `${e.compagnie} · colis ${e.colis}`, url: lien(s.pdr), tag: `${tag}-depot` });
  }
  if (action === "arriver") {
    const a = s.arrivees.at(-1);
    if (a.remiseA?.uid && a.remiseA.uid !== u.uid) {
      await prevenir([a.remiseA.uid], { titre: `🔧 Pièce remise : ${lib}`, corps: `${u.nom} vous l'a remise. Confirmez que vous l'avez reçue, puis dites quand elle est posée (avec les photos si elle remplace une pièce).`, url: lien(s.pdr), tag: `${tag}-pose` });
    }
    await prevenir(dem, { titre: `✅ Pièce arrivée sur ${s.site} : ${lib}`, corps: `${ETATS_ARRIVEE[a.etat]}${a.remiseA ? ` · remise à ${a.remiseA.nom}` : ""}`, url: lien(s.pdr), tag: `${tag}-arrivee` });
    if (a.etat !== "bon") {
      const coursier = (s.envois || []).map((e) => e.par?.uid).concat(s.coursier?.uid);
      await prevenir([...maintenanceCentrale(ctx), ...coursier].filter((x) => x && x !== u.uid), { titre: `⚠️ Pièce arrivée avec un problème : ${lib}`,
        corps: `${ETATS_ARRIVEE[a.etat]} · ${a.note}. Signalé par ${u.nom}.`, url: lien(s.pdr), tag: `${tag}-probleme`, urgent: true });
    }
  }
  if (action === "poser") {
    await prevenir([...dem, ...sup], { titre: `✅ Pièce posée : ${lib}`, corps: `Par ${u.nom}${s.statut === "posee" ? " · suivi terminé" : ""}`, url: lien(s.pdr), tag: `${tag}-posee` });
  }
  if (action === "pas_pose" && ["mauvaise", "autre_piece", "outil"].includes(v.raison)) {
    await prevenir([...maintenanceCentrale(ctx), ...dem].filter((x) => x !== u.uid), { titre: `⚠️ Pièce pas posée : ${lib}`, corps: `${RAISONS_NON_POSE[v.raison]}${v.note ? ` · ${texte(v.note, 200)}` : ""} (${u.nom})`, url: lien(s.pdr), tag: `${tag}-nonpose` });
  }
}

export const COMMANDES_SUIVI_PIECES = { listerSuiviPieces, personnesSitePiece, agirSuiviPiece };

// ---------------------------------------------------------------- Questions de chaque jour et alerte de retard
/** Demandes payées pas encore suivies (créées avant la mise en service) : suivi créé sans notification de masse */
async function rattraper(now) {
  const s = await db().collection("mnt_demandes").where("statut", "in", ["commandee", "en_livraison"]).get();
  let n = 0;
  for (const x of s.docs) {
    const d = { id: x.id, ...x.data() };
    if (!d.paiement || estPrestation(d)) continue;
    if ((await db().doc(`mnt_suivi_pieces/${d.id}`).get()).exists) continue;
    if (await creerSuiviPiece(d, now)) n++;
  }
  return n;
}

/**
 * Une fois par jour (à partir de 7 h) : questions regroupées par personne (pièces à acheter, à déposer, arrivées ?,
 * posées ?, problèmes) et alerte au-delà de 3 jours sans arrivée (une fois par envoi).
 */
export async function tournerRelancesSuiviPieces(now = Date.now()) {
  const heure = new Date(now).getUTCHours();
  const jour = aujourdhui(now);
  const creees = await rattraper(now).catch(() => 0);
  if (heure < 7) return { creees, relances: 0, retards: 0 };
  const ctx = await contexte();
  const ouverts = (await db().collection("mnt_suivi_pieces").where("ouvert", "==", true).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => OUVERTS.includes(s.statut));
  const parPersonne = new Map(); // uid → { sorte → [suivi] }
  const ajouter = (uids, sorte, s) => { for (const uid of new Set(uids.filter(Boolean))) { const m = parPersonne.get(uid) || {}; (m[sorte] ||= []).push(s); parPersonne.set(uid, m); } };
  let retards = 0;
  const majs = [];
  for (const s of ouverts) {
    if (s.relances?.jour === jour) continue;
    for (const q of questionsDuJour(s, now)) {
      if (q.a === "coursiers") ajouter(s.coursier?.uid ? [s.coursier.uid] : coursiersUids(ctx), "acheter", s);
      if (q.a === "coursier") ajouter([s.coursier?.uid || s.achat?.par?.uid], "deposer", s);
      if (q.a === "site") ajouter(superviseursSite(ctx, s.site), q.sorte, s);
      if (q.a === "recepteur") ajouter([s.remise.uid], "pose", s);
      if (q.a === "maintenance") ajouter(maintenanceCentrale(ctx), "probleme", s);
      if (q.retard && !s.alertes?.retard) {
        const e = dernierEnvoi(s);
        const uids = [...maintenanceCentrale(ctx), ...directionUids(ctx), ...superviseursSite(ctx, s.site), s.demandeur?.uid, e?.par?.uid, s.coursier?.uid];
        await prevenir(uids, { titre: `⏰ Pièce pas arrivée après ${joursEnRoute(s, now)} jours : ${libelleSuivi(s)}`,
          corps: `${s.pdr} · ${e ? `déposée le ${jjmm(e.at)} chez ${e.compagnie}, colis ${e.colis}` : `achetée le ${jjmm(s.achat?.at)}`}. Vérifiez auprès de la gare et du site.`, url: lien(s.pdr), tag: `suivi-${s.pdr}-retard`, urgent: true });
        retards++;
        majs.push(db().doc(`mnt_suivi_pieces/${s.id}`).set({ alertes: { ...(s.alertes || {}), retard: now } }, { merge: true }));
      }
    }
    majs.push(db().doc(`mnt_suivi_pieces/${s.id}`).set({ relances: { jour, at: now } }, { merge: true }));
  }
  const TITRES = {
    acheter: (n) => [`🛒 ${n} pièce(s) à acheter`, "Achetez-les puis déposez-les à la gare."],
    deposer: (n) => [`📦 ${n} pièce(s) à déposer à la gare`, "Déposez-les, puis indiquez la compagnie, le n° du colis et la photo du reçu."],
    arrivee: (n) => [`📦 Pièce arrivée ? ${n} pièce(s) attendue(s)`, "Dites si elles sont arrivées et à qui vous les avez remises."],
    pose: (n) => [`🔧 Pièce posée ? ${n} pièce(s) à poser`, "Dites si elles sont posées (photos de la pièce abîmée et de la pièce posée si elle en remplace une)."],
    probleme: (n) => [`⚠️ ${n} pièce(s) arrivée(s) avec un problème`, "Décidez de la suite (renvoi, remplacement, avoir)."],
  };
  let relances = 0;
  for (const [uid, sortes] of parPersonne) {
    for (const [sorte, liste] of Object.entries(sortes)) {
      const [titre, conseil] = TITRES[sorte](liste.length);
      await prevenir([uid], { titre, corps: `${liste.slice(0, 4).map(libelleSuivi).join(" ; ")}${liste.length > 4 ? " ; …" : ""}. ${conseil}`, url: liste.length === 1 ? lien(liste[0].pdr) : "/?module=suivi_pieces", tag: `suivi-jour-${sorte}` }).catch(() => {});
      relances++;
    }
  }
  await Promise.all(majs);
  return { creees, relances, retards };
}
export const relancesSuiviPieces = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerRelancesSuiviPieces());

/** Demande d'achat changée ailleurs (Caisse « en livraison », annulation…) : le suivi suit */
export async function suivreDemande(id, d, u = null, now = Date.now()) {
  const ref = db().doc(`mnt_suivi_pieces/${id}`);
  const s = (await ref.get()).data();
  if (!s) return false;
  const sy = syncAvecDemande(s, d, u, now);
  if (sy) await ref.set(sy);
  return !!sy;
}

/** La Caisse indique le transporteur (« en livraison ») : le suivi passe « en route » avec cet envoi */
export async function livraisonVersSuivi(id, livraison, u, now = Date.now()) {
  const ref = db().doc(`mnt_suivi_pieces/${id}`);
  const s = (await ref.get()).data();
  if (!s || !["a_acheter", "achetee"].includes(s.statut)) return false;
  const envoi = { n: (s.envois || []).length + 1, at: now, par: u ? { uid: u.uid, nom: u.nom } : null, compagnie: livraison.transporteur || "", colis: livraison.reference || "", destination: s.site, frais: null, photoRecu: null, note: "Indiqué par la Caisse" };
  await ref.set({ ...s, statut: "en_route", achat: s.achat || { at: now, par: envoi.par, mode: "coursier", note: "", photo: null }, envois: [...(s.envois || []), envoi], majLe: now,
    histo: [...(s.histo || []), { at: now, par: envoi.par || { uid: null, nom: "Caisse" }, action: "En livraison (Caisse)", note: `${envoi.compagnie} ${envoi.colis}`.trim() }] });
  const ctx = await contexte();
  await prevenir(superviseursSite(ctx, s.site), { titre: `📦 Pièce envoyée vers ${s.site} : ${libelleSuivi(s)}`, corps: `${envoi.compagnie} ${envoi.colis}. Quand elle arrive, confirmez son arrivée et à qui vous l'avez remise.`.trim(), url: lien(id), tag: `suivi-${id}-arrivee` }).catch(() => {});
  return true;
}
