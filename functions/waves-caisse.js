// =============================================================
// Numéros Wave des personnes payées (v580, 25/12/2026). Logique : shared/caisse/waves.js.
//  - corrigerWaveDemande : corriger le numéro d'une personne dans une demande pas encore payée (le demandeur, la RAF, la
//    caisse, la Direction, le support) ; le bon numéro est retenu pour les prochaines fois ;
//  - numerosWaveAVerifier : personnes payées sur un autre numéro depuis le 13/12/2026 (RAF, caisse, Direction, support) ;
//  - retenirNumeroWave : retenir le bon numéro d'une personne dans la liste du personnel (mêmes personnes).
// Écrit par commandes seulement : aucune règle à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { corrigerWave, retenirWave, numerosAVerifier, chiffresWave, ficheDuPersonnel } from "./shared/caisse/waves.js";
import { waveValide } from "./shared/caisse/groupe.js";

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
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Demande introuvable.", "not-found");
    const d = { id, ...s.data() };
    if (!finance(u) && d.demandeur?.uid !== u.uid) refus("Réservé à la personne qui a fait la demande, à la RAF, à la caisse et à la Direction.", "permission-denied");
    let champs;
    try { champs = corrigerWave(d, { sorte: v.sorte, index: v.index, wave: v.wave, motif: v.motif, par: signature(u), now: Date.now() }); }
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
  const n = await retenirWaves(u, [{ nom, wave }], "Numéros Wave à vérifier (Caisse)");
  return { ok: true, retenu: n > 0 };
}

export const COMMANDES_WAVES = { corrigerWaveDemande, numerosWaveAVerifier, retenirNumeroWave };
