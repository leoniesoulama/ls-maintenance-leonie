// =============================================================
// Rotations préparées à l'avance (Mme SOULAMA, 25/12/2026). Logique : shared/caisse/rotations-preparees.js.
//  - le superviseur prépare le transport d'une rotation jusqu'à 14 jours avant le départ ;
//  - validation détaillée (chaque ligne), puis validation globale ;
//  - la veille du départ (24 heures avant), la rotation devient une demande de transport de la Caisse (circuit habituel) ;
//    avant, aucun paiement n'est possible.
// Collection `rotations_preparees`, lue et écrite par commandes : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  nettoyerRotation, controlerRotation, validerLigne, validerGlobal, doitEntrerEnCaisse, estExpiree, demandeDepuisRotation,
  dateEntreeCaisse, total, JOURS_AVANCE_MAX, decaler, aPrevenir, messagePrevu, messageRetire, messageAnnule, cleNomRotation,
} from "./shared/caisse/rotations-preparees.js";
import { formatDate } from "./shared/caisse/outils.js";
import { executantParDefaut } from "./shared/terrain.js";
import { creerDemandeAvec, controlerDoublons } from "./caisse.js";
import { getMessaging } from "firebase-admin/messaging";
import { journaliser } from "./journal-notifications.js";

const db = () => getFirestore();
class ErreurRotation extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRotation(code, m); };
const aujourdhui = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const COLL = "rotations_preparees";
const URL_ROTATIONS = "/?module=caisse&vue=rotations";

/** Notification (journal « Mes notifications » + téléphone) ; jamais bloquante */
async function envoyer(uids, message, url = URL_ROTATIONS) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url }, "caisse");
  const jetons = (await db().collection("push_tokens").where("uid", "in", liste.slice(0, 30)).get()).docs;
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url, tag: message.tag || "rotation" },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  return res.successCount;
}

// ---------------------------------------------------------------- Prévenir les personnes de la rotation (v641)
const URL_DOSSIER = "/?espace=dossier";
/** Comptes actifs par nom (mots dans n'importe quel ordre) ; un homonyme n'est jamais deviné */
async function comptesParNom() {
  const m = new Map();
  for (const d of (await db().collection("utilisateurs").get()).docs) {
    const x = d.data() || {};
    if (x.actif === false || x.sortieRH) continue;
    const cle = cleNomRotation(x.nom);
    if (!cle) continue;
    m.set(cle, m.has(cle) ? null : d.id);
  }
  return m;
}
/** Une notification par personne (jamais bloquante) */
async function prevenirUn(uid, message) {
  if (!uid) return false;
  try { await envoyer([uid], message, URL_DOSSIER); return true; } catch { return false; }
}
/**
 * À la validation globale : chaque nouvelle personne est prévenue (« ne faites pas de demande »), chaque personne retirée
 * aussi. Retour : { prevenus, sansCompte: [noms], liste } ; `liste` est gardée sur la rotation.
 */
export async function prevenirPersonnes(r) {
  const { nouveaux, retires, gardes } = aPrevenir(r, r.prevenus || []);
  if (!nouveaux.length && !retires.length) return { prevenus: 0, sansCompte: [], liste: r.prevenus || [] };
  const comptes = await comptesParNom();
  const now = Date.now();
  const liste = [...gardes];
  const sansCompte = [];
  let n = 0;
  for (const x of nouveaux) {
    const uid = comptes.get(x.cle) || null;
    const ok = await prevenirUn(uid, messagePrevu(r, x));
    if (ok) n++; else sansCompte.push(x.nom);
    liste.push({ cle: x.cle, nom: x.nom, uid, date: r.dateDepart, sens: r.sens, site: r.site, at: now, ok });
  }
  for (const x of retires) await prevenirUn(x.uid, messageRetire(r));
  return { prevenus: n, sansCompte, liste };
}

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || (t.t === true ? "SUPPORT TECHNIQUE" : ""), c: t.c || "", support: t.t === true };
  if (!u.c && !u.support) refus("Réservé aux comptes de la Caisse (superviseurs, Opérations, Finance, Direction).", "permission-denied");
  return u;
}
const voitTout = (u) => u.support || ["DG", "RAF", "CAISSE", "N1", "OPS"].includes(u.c);
const peutAgir = (u, r) => u.support || u.c === "DG" || r.par?.uid === u.uid;
const signature = (u) => ({ uid: u.uid, nom: u.nom });

async function lireRotation(id) {
  const ref = db().doc(`${COLL}/${String(id || "x").slice(0, 120)}`);
  const s = await ref.get();
  if (!s.exists) refus("Rotation introuvable.", "not-found");
  return { ref, r: { id: s.id, ...s.data() } };
}

/** Même personne déjà prévue ce jour-là (Caisse ou autre rotation) : refus avec l'état de la première demande */
async function controlerPersonnes(r, id = "") {
  const v = { type: "transport", date: r.dateDepart, groupe: r.lignes.map((l) => ({ nom: l.nom, sens: r.sens })) };
  try { await controlerDoublons(v, "", { depuisRotation: true, rotationId: id }); }
  catch (e) { refus(e.message); }
}

async function listerRotationsPreparees(request) {
  const u = utilisateur(request);
  const depuis = decaler(aujourdhui(), -30);
  let q = db().collection(COLL).where("dateDepart", ">=", depuis);
  const liste = (await q.get()).docs.map((d) => ({ ...d.data(), id: d.id }))
    .filter((r) => voitTout(u) || r.par?.uid === u.uid)
    .sort((a, b) => String(a.dateDepart).localeCompare(String(b.dateDepart)) || (b.at || 0) - (a.at || 0));
  return { rotations: liste.slice(0, 200), aujourdhui: aujourdhui(), max: decaler(aujourdhui(), JOURS_AVANCE_MAX), voitTout: voitTout(u) };
}

async function enregistrerRotationPreparee(request) {
  const u = utilisateur(request);
  const r = nettoyerRotation(request.data?.r || {});
  const pb = controlerRotation(r, aujourdhui());
  if (pb.length) refus(pb.join(" "), "invalid-argument");
  const id = String(request.data?.id || "");
  let ref; let avant = null;
  if (id) {
    ({ ref, r: avant } = await lireRotation(id));
    if (!peutAgir(u, avant)) refus("Seul le superviseur qui l'a préparée (ou la Direction) peut la modifier.", "permission-denied");
    if (!["a_valider", "validee", "erreur"].includes(avant.statut)) refus("Cette rotation ne se modifie plus (déjà dans la Caisse ou annulée).");
  } else ref = db().collection(COLL).doc();
  await controlerPersonnes(r, ref.id);
  const now = Date.now();
  // Personnes déjà prévenues puis retirées de la rotation : prévenues tout de suite
  let prevenus = avant?.prevenus || [];
  if (prevenus.length) {
    const { retires } = aPrevenir({ ...r, id: ref.id, par: avant.par }, prevenus);
    for (const x of retires) await prevenirUn(x.uid, messageRetire({ ...avant, id: ref.id }));
    prevenus = prevenus.filter((p) => !retires.some((x) => x.cle === p.cle));
  }
  // Toute modification remet les deux validations à zéro
  const doc = {
    ...r, lignes: r.lignes.map((l) => ({ ...l, validee: null })), statut: "a_valider", validationGlobale: null, entree: dateEntreeCaisse(r.dateDepart),
    erreur: null, total: total(r), par: avant?.par || { ...signature(u), roles: [u.c || "SUP"] }, at: avant?.at || now, majLe: now, prevenus,
    histo: [...(avant?.histo || []), { at: now, par: signature(u), action: avant ? "Rotation modifiée (validations à refaire)" : "Rotation préparée" }],
  };
  await ref.set(doc);
  return { id: ref.id, statut: doc.statut };
}

async function validerLigneRotation(request) {
  const u = utilisateur(request);
  const { ref, r } = await lireRotation(request.data?.id);
  if (!peutAgir(u, r)) refus("Validation réservée au superviseur qui l'a préparée (ou à la Direction).", "permission-denied");
  let n;
  try { n = validerLigne(r, Number(request.data?.index), request.data?.ok !== false, { par: signature(u), at: Date.now() }); }
  catch (e) { refus(e.message); }
  const { id, ...reste } = n;
  await ref.set(reste);
  return { ok: true, validees: n.lignes.filter((l) => l.validee).length, total: n.lignes.length };
}

async function validerRotationGlobale(request) {
  const u = utilisateur(request);
  const { ref, r } = await lireRotation(request.data?.id);
  if (!peutAgir(u, r)) refus("Validation réservée au superviseur qui l'a préparée (ou à la Direction).", "permission-denied");
  await controlerPersonnes(r, r.id);
  let n;
  try { n = validerGlobal(r, { par: signature(u), at: Date.now(), aujourdhui: aujourdhui() }); }
  catch (e) { refus(e.message); }
  const { id, ...reste } = n;
  await ref.set(reste);
  // Chaque personne de la rotation est prévenue (« votre transport est prévu, ne faites pas de demande »)
  const p = await prevenirPersonnes({ ...n, id: r.id }).catch(() => ({ prevenus: 0, sansCompte: [], liste: r.prevenus || [] }));
  await ref.update({ prevenus: p.liste }).catch(() => {});
  const info = { prevenus: p.prevenus, sansCompte: p.sansCompte };
  // Déjà la veille du départ : elle entre dans la Caisse tout de suite
  if (doitEntrerEnCaisse(n, aujourdhui())) {
    const res = await entrerEnCaisse(r.id);
    return { statut: res.statut, num: res.num || "", erreur: res.erreur || "", ...info };
  }
  return { statut: "validee", entree: n.entree, ...info };
}

async function annulerRotationPreparee(request) {
  const u = utilisateur(request);
  const { ref, r } = await lireRotation(request.data?.id);
  if (!peutAgir(u, r)) refus("Annulation réservée au superviseur qui l'a préparée (ou à la Direction).", "permission-denied");
  if (!["a_valider", "validee", "erreur"].includes(r.statut)) refus("Cette rotation ne s'annule plus ici (déjà dans la Caisse ou annulée).");
  const motif = String(request.data?.motif || "").trim().slice(0, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const now = Date.now();
  await ref.update({ statut: "annulee", annulation: { at: now, par: signature(u), motif }, histo: [...(r.histo || []), { at: now, par: signature(u), action: `Annulée : ${motif}` }] });
  // Les personnes déjà prévenues apprennent l'annulation
  let prevenus = 0;
  for (const x of r.prevenus || []) if (await prevenirUn(x.uid, messageAnnule(r, motif))) prevenus++;
  return { ok: true, prevenus };
}

/** La rotation devient une demande de transport de la Caisse (la veille du départ) */
export async function entrerEnCaisse(id, now = Date.now()) {
  const ref = db().doc(`${COLL}/${id}`);
  // Réservation : un seul passage à la fois
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return null;
    const x = { id: s.id, ...s.data() };
    if (x.statut !== "validee" || (x.entreeEnCours && now - x.entreeEnCours < 10 * 60000)) return null;
    tx.update(ref, { entreeEnCours: now });
    return x;
  });
  if (!r) return { statut: "ignore" };
  const utilisateurs = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
  const executant = executantParDefaut(utilisateurs);
  const u = { uid: r.par?.uid || null, nom: r.par?.nom || "", roles: [r.par?.roles?.[0] || "SUP"], support: false };
  const histo = (action) => [...(r.histo || []), { at: Date.now(), par: { uid: null, nom: "Application" }, action }];
  try {
    if (!executant) throw new Error("Aucune personne de la caisse n'est habilitée à payer pour l'instant.");
    const res = await creerDemandeAvec(u, { v: demandeDepuisRotation(r, { executant }), photos: [], rotationId: r.id });
    await db().doc(`demandes/${res.id}`).update({ rotationPreparee: { id: r.id, preparee: r.at || null, validee: r.validationGlobale?.at || null } });
    await ref.update({ statut: "en_caisse", entreeEnCours: null, demande: { id: res.id, num: res.num, at: Date.now() }, histo: histo(`Entrée dans la Caisse : ${res.num}`) });
    await envoyer([r.par?.uid], { titre: `Rotation du ${formatDate(r.dateDepart)} dans la Caisse`, corps: `${res.num} — ${r.lignes.length} personne(s), ${total(r)} F. Elle suit maintenant le circuit de validation, puis le paiement.`, tag: `rotation-${r.id}` }).catch(() => 0);
    return { statut: "en_caisse", num: res.num };
  } catch (e) {
    const message = String(e?.message || "Erreur").slice(0, 500);
    await ref.update({ statut: "erreur", entreeEnCours: null, erreur: { at: Date.now(), message }, histo: histo(`Refusée à l'entrée en Caisse : ${message}`) });
    await envoyer([r.par?.uid], { titre: `Rotation du ${formatDate(r.dateDepart)} : à corriger`, corps: `Elle n'a pas pu entrer dans la Caisse : ${message}`.slice(0, 300), tag: `rotation-${r.id}` }).catch(() => 0);
    return { statut: "erreur", erreur: message };
  }
}

/** Passage du planificateur : entrées en Caisse de la veille, rotations dont la date est passée */
export async function tournerRotationsPreparees(now = Date.now()) {
  const jour = aujourdhui(now);
  const docs = (await db().collection(COLL).where("statut", "in", ["a_valider", "validee"]).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
  const faits = { entrees: 0, erreurs: 0, expirees: 0 };
  for (const r of docs) {
    if (doitEntrerEnCaisse(r, jour)) {
      const res = await entrerEnCaisse(r.id, now);
      if (res.statut === "en_caisse") faits.entrees++; else if (res.statut === "erreur") faits.erreurs++;
    } else if (estExpiree(r, jour)) {
      await db().doc(`${COLL}/${r.id}`).update({ statut: "expiree", histo: [...(r.histo || []), { at: now, par: { uid: null, nom: "Application" }, action: r.statut === "a_valider" ? "Date de départ passée sans les deux validations" : "Date de départ passée" }] });
      faits.expirees++;
    } else if (r.statut === "a_valider" && dateEntreeCaisse(r.dateDepart) === jour && !r.rappelValidation) {
      // La veille du départ, rotation pas encore validée : rappel au superviseur
      await db().doc(`${COLL}/${r.id}`).update({ rappelValidation: now });
      await envoyer([r.par?.uid], { titre: `Rotation du ${formatDate(r.dateDepart)} pas encore validée`, corps: "Validez chaque ligne puis l'ensemble pour qu'elle entre dans la Caisse.", tag: `rotation-${r.id}` }).catch(() => 0);
    }
  }
  return faits;
}

export const rotationsVersCaisse = onSchedule({ schedule: "every 60 minutes", region: "europe-west1", timeZone: "Africa/Abidjan", timeoutSeconds: 300 }, async () => {
  const r = await tournerRotationsPreparees();
  if (r.entrees || r.erreurs || r.expirees) console.log("Rotations préparées :", JSON.stringify(r));
});

export const COMMANDES_ROTATIONS_PREPAREES = {
  listerRotationsPreparees, enregistrerRotationPreparee, validerLigneRotation, validerRotationGlobale, annulerRotationPreparee,
};
