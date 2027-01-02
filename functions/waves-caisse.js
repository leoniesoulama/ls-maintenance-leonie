// =============================================================
// Numéros Wave des personnes payées (v580, 25/12/2026). Logique : shared/caisse/waves.js.
//  - corrigerWaveDemande : corriger le numéro d'une personne dans une demande pas encore payée (le demandeur, la RAF, la
//    caisse, la Direction, le support) ; le bon numéro est retenu pour les prochaines fois ;
//  - numerosWaveAVerifier : personnes payées sur un autre numéro depuis le 13/12/2026 (RAF, caisse, Direction, support) ;
//  - retenirNumeroWave : retenir le bon numéro d'une personne dans la liste du personnel (mêmes personnes).
// Écrit par commandes seulement : aucune règle à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getMessaging } from "firebase-admin/messaging";
import { corrigerWave, retenirWave, numerosAVerifier, chiffresWave, ficheDuPersonnel, wavesConfirmes, confirmerWavePersonnel, debloquerWavePersonnel, confirmerWaveALaPlace, CONFIRMATIONS_WAVE } from "./shared/caisse/waves.js";
import { waveValide } from "./shared/caisse/groupe.js";
import { derniersWaves } from "./shared/caisse/lignes.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { journaliser } from "./journal-notifications.js";
import { peutConfirmerWaveALaPlace } from "./noms-acces.js";

const db = () => getFirestore();
class ErreurWave extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurWave(code, m); };

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", c: t.c || "", support: t.t === true };
}
const finance = (u) => u.support || ["RAF", "DG", "CAISSE"].includes(u.c);
const signature = (u) => ({ uid: u.uid, nom: u.nom || (u.support ? "SUPPORT TECHNIQUE" : "") });

/** Retient des numéros dans la liste du personnel (une transaction) ; jamais bloquant pour l'appelant */
export async function retenirWaves(u, entrees = [], source = "") {
  const propres = (entrees || []).filter((e) => e?.nom && waveValide(e.wave));
  if (!propres.length) return 0;
  const ref = db().doc("caisse_config/personnel");
  try {
    return await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      let liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
      let n = 0;
      const trace = { at: Date.now(), par: signature(u), source };
      for (const e of propres) {
        const r = retenirWave(liste, e.nom, e.wave, trace);
        if (r.retenu) { liste = r.personnel; n += 1; }
      }
      if (n) tx.set(ref, { personnel: liste, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
      return n;
    });
  } catch { return 0; }
}

async function corrigerWaveDemande(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const id = String(v.id || "").slice(0, 120);
  if (!id) refus("Demande introuvable.", "not-found");
  const ref = db().doc(`demandes/${id}`);
  const confirmes = await lireConfirmes();
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    if (!finance(u) && d.demandeur?.uid !== u.uid) refus("Réservé à la personne qui a fait la demande, à la RAF, à la caisse et à la Direction.", "permission-denied");
    let champs;
    try { champs = corrigerWave(d, { sorte: v.sorte, index: v.index, wave: v.wave, motif: v.motif, par: signature(u), now: Date.now(), confirmes }); }
    catch (e) { refus(e.message, "invalid-argument"); }
    const c = champs.correctionsWave[champs.correctionsWave.length - 1];
    // Lot de rations du Pointage : la ligne du lot suit
    if (d.origine?.type === "lot_rations" && d.origine?.id && c.sorte === "ligne") {
      const refLot = db().doc(`rations_lots/${d.origine.id}`);
      const sl = await tx.get(refLot);
      const ligne = d.lignes[c.index];
      if (sl.exists && Array.isArray(sl.data().lignes)) {
        const lignes = sl.data().lignes.map((l) => (l.nom === ligne.benef && l.date === ligne.date ? { ...l, wave: c.apres } : l));
        tx.update(refLot, { lignes });
      }
    }
    tx.update(ref, champs);
    return { nom: c.nom, wave: c.apres };
  });
  const retenus = await retenirWaves(u, [{ nom: res.nom, wave: res.wave }], `Correction dans la demande ${id}`);
  return { ok: true, retenu: retenus > 0 };
}

async function numerosWaveAVerifier(request) {
  const u = utilisateur(request);
  if (!finance(u)) refus("Réservé à la RAF, à la caisse et à la Direction.", "permission-denied");
  const depuis = Date.now() - 120 * 864e5;
  const [snap, pers] = await Promise.all([
    db().collection("demandes").where("createdAt", ">=", depuis).select("lignes", "groupe", "createdAt", "statut", "etat", "num", "paiement", "acomptes", "entrainement", "type").get(),
    db().doc("caisse_config/personnel").get(),
  ]);
  const demandes = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .map((d) => ({ ...d, lignes: (d.lignes || []).map((l) => ({ benef: l?.benef, wave: l?.wave, montant: l?.montant, date: l?.date })), groupe: (d.groupe || []).map((p) => ({ nom: p?.nom, wave: p?.wave, montant: p?.montant })) }));
  const personnel = (pers.exists && pers.data()?.personnel) || [];
  return { personnes: numerosAVerifier(demandes, personnel).slice(0, 300) };
}

async function retenirNumeroWave(request) {
  const u = utilisateur(request);
  if (!finance(u)) refus("Réservé à la RAF, à la caisse et à la Direction.", "permission-denied");
  const nom = String(request.data?.nom || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const wave = chiffresWave(request.data?.wave);
  if (!nom) refus("Personne introuvable.", "invalid-argument");
  if (!waveValide(wave)) refus("Numéro Wave : 10 chiffres.", "invalid-argument");
  const pers = await db().doc("caisse_config/personnel").get();
  if (ficheDuPersonnel((pers.exists && pers.data()?.personnel) || [], nom) < 0) refus(`${nom} n'est pas dans la liste du personnel (Paramètres > Personnel) : ajoutez la personne d'abord.`, "not-found");
  const fiche = ((pers.exists && pers.data()?.personnel) || [])[ficheDuPersonnel((pers.exists && pers.data()?.personnel) || [], nom)];
  if (fiche?.waveConfirme && chiffresWave(fiche.wave) !== wave) refus(`${fiche.nom} a confirmé lui-même / elle-même son numéro Wave : il ne peut pas être remplacé ici. La RAF ou la Direction peut le débloquer (Numéros Wave à vérifier > Débloquer) en cas de changement de numéro.`);
  const n = await retenirWaves(u, [{ nom, wave }], "Numéros Wave à vérifier (Caisse)");
  return { ok: true, retenu: n > 0 };
}


// =============================================================
// Confirmation du numéro Wave par la personne elle-même (v582, Mme SOULAMA, 25/12/2026). Logique : shared/caisse/waves.js.
// =============================================================
/** Numéros confirmés de la liste du personnel (Map clé sans ordre → { nom, wave }) */
/** v647 : liste du personnel (numéros confirmés), pour le contrôle au paiement */
export async function lirePersonnelCaisse() {
  const s = await db().doc("caisse_config/personnel").get();
  return (s.exists && s.data()?.personnel) || [];
}
export async function lireConfirmes() {
  const s = await db().doc("caisse_config/personnel").get();
  return wavesConfirmes((s.exists && s.data()?.personnel) || []);
}

// Derniers numéros payés (pour proposer un numéro) : relus au plus toutes les 10 minutes
let cacheDerniers = { at: 0, map: null };
async function derniersNumeros(personnel) {
  if (cacheDerniers.map && Date.now() - cacheDerniers.at < 10 * 60e3) return cacheDerniers.map;
  const snap = await db().collection("demandes").where("createdAt", ">=", Date.now() - 400 * 864e5).select("lignes", "groupe", "createdAt", "statut", "entrainement").get();
  const exact = derniersWaves(snap.docs.map((d) => d.data()), personnel);
  const map = new Map();
  for (const [k, w] of exact) { const c = cleSansOrdre(k); if (!map.has(c)) map.set(c, w); }
  cacheDerniers = { at: Date.now(), map };
  return map;
}

/** Mon numéro Wave : confirmé, sinon celui proposé (numéro retenu, dernier numéro payé, téléphone) */
async function monNumeroWave(request) {
  const u = utilisateur(request);
  const s = await db().doc("caisse_config/personnel").get();
  const personnel = (s.exists && s.data()?.personnel) || [];
  const i = ficheDuPersonnel(personnel, u.nom);
  if (i < 0) return { nom: u.nom, enListe: false, confirme: false, wave: "", source: "" };
  const p = personnel[i];
  if (p.waveConfirme) return { nom: p.nom, enListe: true, confirme: true, confirmeLe: p.waveConfirme.at || null, wave: chiffresWave(p.wave), source: "confirme" };
  const retenu = chiffresWave(p.wave);
  if (waveValide(retenu)) return { nom: p.nom, enListe: true, confirme: false, wave: retenu, source: "retenu" };
  const dernier = (await derniersNumeros(personnel)).get(cleSansOrdre(p.nom)) || "";
  if (waveValide(dernier)) return { nom: p.nom, enListe: true, confirme: false, wave: dernier, source: "paye" };
  const tel = chiffresWave(p.telephone);
  return { nom: p.nom, enListe: true, confirme: false, wave: waveValide(tel) ? tel : "", source: waveValide(tel) ? "telephone" : "" };
}

/** La personne confirme son numéro (trois confirmations à l'écran) ; ensuite elle ne peut plus le changer */
async function confirmerMonNumeroWave(request) {
  const u = utilisateur(request);
  if (u.support) refus("Le compte support n'a pas de numéro Wave.", "permission-denied");
  if (Number(request.data?.confirmations) !== CONFIRMATIONS_WAVE) refus("Confirmez trois fois votre numéro Wave avant de l'enregistrer.", "invalid-argument");
  const ref = db().doc("caisse_config/personnel");
  const now = Date.now();
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const personnel = (s.exists && s.data()?.personnel) || [];
    let res;
    try { res = confirmerWavePersonnel(personnel, u.nom, request.data?.wave, { confirmations: request.data?.confirmations, par: signature(u), now }); }
    catch (e) { refus(e.message, "failed-precondition"); }
    tx.set(ref, { personnel: res.personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    tx.set(db().doc(`utilisateurs/${u.uid}`), { waveConfirme: { at: now } }, { merge: true });
    return res;
  });
  return { ok: true, nom: r.nom, wave: r.wave };
}

/** v648 : qui peut confirmer un numéro à la place de la personne (Mme KONE TILOKENI, le support) */
const confirmeALaPlace = (u) => !!u.support || peutConfirmerWaveALaPlace(u.nom);
async function droitsWaveCaisse(request) {
  const u = utilisateur(request);
  return { confirmerALaPlace: confirmeALaPlace(u) };
}
async function confirmerWaveALaPlaceCmd(request) {
  const u = utilisateur(request);
  if (!confirmeALaPlace(u)) refus("Réservé à la personne désignée par la Direction (Mme KONE TILOKENI).", "permission-denied");
  if (request.data?.verifie !== true) refus("Confirmez que vous avez vérifié le numéro avec la personne.", "invalid-argument");
  const nom = String(request.data?.nom || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const ref = db().doc("caisse_config/personnel");
  const now = Date.now();
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    let res;
    try { res = confirmerWaveALaPlace((s.exists && s.data()?.personnel) || [], nom, request.data?.wave, { par: signature(u), now }); }
    catch (e) { refus(e.message, "failed-precondition"); }
    tx.set(ref, { personnel: res.personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    return res;
  });
  // Son compte (même nom, mots dans n'importe quel ordre) n'a plus à confirmer ; il est prévenu
  const comptes = await db().collection("utilisateurs").select("nom").get();
  const siens = comptes.docs.filter((d) => cleSansOrdre(d.data().nom) === cleSansOrdre(r.nom));
  await Promise.all(siens.map((d) => d.ref.set({ waveConfirme: { at: now, aLaPlace: true } }, { merge: true })));
  if (siens.length) {
    await notifier(siens.map((d) => d.id), { titre: "💳 Votre numéro Wave est confirmé", corps: `La caisse (${u.nom}) a confirmé votre numéro Wave ${r.wave}. Vos rations et paiements seront envoyés sur ce numéro. S'il est faux, prévenez tout de suite la caisse ou la RAF.`, tag: "wave-confirme" }).catch(() => 0);
  }
  return { ok: true, nom: r.nom, wave: r.wave };
}

/** RAF, Direction : débloquer le numéro confirmé d'une personne (changement de numéro), avec un motif */
async function debloquerNumeroWave(request) {
  const u = utilisateur(request);
  if (!(u.support || ["RAF", "DG"].includes(u.c))) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  const nom = String(request.data?.nom || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const ref = db().doc("caisse_config/personnel");
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    let res;
    try { res = debloquerWavePersonnel((s.exists && s.data()?.personnel) || [], nom, { motif: request.data?.motif, par: signature(u), now: Date.now(), wave: request.data?.wave }); }
    catch (e) { refus(e.message, "failed-precondition"); }
    tx.set(ref, { personnel: res.personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    return res;
  });
  // Son compte (même nom, mots dans n'importe quel ordre) devra confirmer de nouveau
  const comptes = await db().collection("utilisateurs").select("nom").get();
  const siens = comptes.docs.filter((d) => cleSansOrdre(d.data().nom) === cleSansOrdre(r.nom));
  await Promise.all(siens.map((d) => d.ref.set({ waveConfirme: null }, { merge: true })));
  if (siens.length) await notifier(siens.map((d) => d.id), { titre: "💳 Confirmez de nouveau votre numéro Wave", corps: "Votre numéro Wave a été débloqué. Ouvrez l'application et confirmez votre numéro : c'est sur lui que vos rations et paiements seront envoyés.", tag: "wave-confirmer" });
  return { ok: true, nom: r.nom };
}

const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function notifier(uids, message) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const url = "/?wave=confirmer";
  await journaliser(liste, { ...message, url }, "caisse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  let ok = 0;
  for (let i = 0; i < jetons.length; i += 400) {
    const lot = jetons.slice(i, i + 400);
    const res = await getMessaging().sendEachForMulticast({
      tokens: lot.map((d) => d.data().token),
      data: { titre: message.titre, corps: message.corps, url, tag: message.tag || "wave", urgent: "1" },
      webpush: { headers: { Urgency: "high", TTL: "43200" } },
    });
    ok += res.successCount;
    await Promise.all(res.responses.map((x, k) => (!x.success && JETON_INVALIDE.has(x.error?.code) ? lot[k].ref.delete() : null)));
  }
  return ok;
}

/** Comptes qui doivent confirmer : actifs, pas la Direction, pas encore confirmés */
export const doitConfirmerWave = (c) => !!c && c.actif !== false && c.roleCaisse !== "DG" && !c.waveConfirme && !c.sortieRH;
export const MESSAGE_RAPPEL_WAVE = {
  titre: "🚨 URGENT — Confirmez votre numéro Wave",
  corps: "Vos rations et paiements sont envoyés sur votre numéro Wave. Ouvrez l'application et confirmez votre numéro (vous pouvez le corriger). Une fois confirmé, il ne pourra plus être changé.",
  tag: "wave-confirmer",
};

/** Rappel à tout le personnel qui n'a pas encore confirmé : une fois par jour, à partir de 7 h (le premier tout de suite) */
export async function tournerRappelsWave(now = Date.now()) {
  const d = new Date(now);
  const jour = d.toISOString().slice(0, 10);
  if (d.getUTCHours() < 7) return { envoye: 0 };
  const refEtat = db().doc("config/confirmationWave");
  const etat = await refEtat.get();
  if (etat.exists && etat.data()?.dernierEnvoi === jour) return { envoye: 0 };
  const snap = await db().collection("utilisateurs").get();
  const uids = snap.docs.filter((x) => doitConfirmerWave(x.data())).map((x) => x.id);
  await refEtat.set({ dernierEnvoi: jour, at: now, destinataires: uids.length }, { merge: true });
  if (uids.length) await notifier(uids, MESSAGE_RAPPEL_WAVE);
  return { envoye: uids.length };
}
export const rappelsNumeroWave = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerRappelsWave();
});

export const COMMANDES_WAVES = { corrigerWaveDemande, numerosWaveAVerifier, retenirNumeroWave, monNumeroWave, confirmerMonNumeroWave, debloquerNumeroWave, droitsWaveCaisse, confirmerWaveALaPlace: confirmerWaveALaPlaceCmd };
