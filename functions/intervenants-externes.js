// =============================================================
// Intervenants externes — partie serveur (Mme SOULAMA, 28/12/2026).
// - lireExternes : la base (mnt_config/intervenants_externes { liste }) fusionnée avec les prestataires de départ ;
//   elle met aussi à jour le registre du module partagé (estIntervenantExterne, tousExternes).
// - enregistrerIntervenantExterne : rubrique « Autre » ; un nouveau prestataire est enregistré avec son nom, sa
//   spécialité et au moins sa région (ville, téléphone et position facultatifs).
// - nomsNonEnregistres : refus d'une attribution ou d'une fermeture de panne avec un nom qui n'est ni du personnel
//   ni un prestataire enregistré.
// - noterPrestationsExternes : compteur de prestations et dernière panne de chaque prestataire.
// Logique : shared/maintenance/intervenants-externes.js.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { peutAffecterPanne } from "./shared/maintenance/reparation.js";
import {
  definirExternesEnregistres, nettoyerPrestataire, controlerPrestataire, nomsInconnus, MESSAGE_NOM_INCONNU,
  estIntervenantExterne, noterPrestation, cleExterne, externesCourants,
} from "./shared/maintenance/intervenants-externes.js";

const db = () => getFirestore();
const CHEMIN = "mnt_config/intervenants_externes";
class ErreurExt extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurExt(code, m); };

let cacheExt = null;
let cachePerso = null;
const SANS_CACHE = !!process.env.VITEST; // tests : chaque base simulée est relue

export async function lireExternes({ frais = false } = {}) {
  if (!frais && !SANS_CACHE && cacheExt && Date.now() - cacheExt.at < 60 * 1000) return cacheExt.liste;
  const d = (await db().doc(CHEMIN).get().catch(() => null))?.data?.() || {};
  const liste = definirExternesEnregistres(d.liste || []);
  cacheExt = { at: Date.now(), liste };
  return liste;
}
export function oublierExternes() { cacheExt = null; cachePerso = null; }

/** Noms du personnel de LS (liste du personnel + comptes), gardés 5 min */
async function lirePersonnelNoms() {
  if (!SANS_CACHE && cachePerso && Date.now() - cachePerso.at < 5 * 60 * 1000) return cachePerso.noms;
  const [p, comptes] = await Promise.all([
    db().doc("caisse_config/personnel").get().then((s) => s.data()?.personnel || []).catch(() => []),
    db().collection("utilisateurs").get().then((s) => s.docs.map((x) => x.data())).catch(() => []),
  ]);
  const noms = [...p.map((x) => x?.nom), ...comptes.map((x) => x?.nom)].filter(Boolean).map((n) => String(n).split(" (")[0]);
  cachePerso = { at: Date.now(), noms };
  return noms;
}

/**
 * Message de refus si un des noms n'est ni du personnel ni un prestataire enregistré (sinon null).
 * `deja` : noms déjà sur la panne, jamais refusés (une ancienne saisie libre se corrige avec « Corriger qui a réparé »).
 * Sans liste du personnel lisible, rien n'est refusé (on ne bloque pas une panne pour une lecture ratée).
 */
export async function nomsNonEnregistres(noms, { deja = [] } = {}) {
  await lireExternes();
  const personnel = await lirePersonnelNoms();
  if (!personnel.length) return null;
  const dejaCles = new Set(deja.map((n) => cleExterne(n)));
  const inconnus = nomsInconnus(noms, personnel).filter((n) => !dejaCles.has(cleExterne(n)));
  return inconnus.length ? MESSAGE_NOM_INCONNU(inconnus) : null;
}

/** Qui peut enregistrer un prestataire : ceux qui attribuent ou ferment une panne, et les acteurs des Opérations */
export function peutEnregistrerExterne(u, cfg) {
  if (!u) return false;
  if (u.support || ["DG", "TECH", "RAF", "OPS", "N1"].includes(u.roleCaisse)) return true;
  if (u.roleMaintenance === "responsable" || u.roleMaintenance === "saisie") return true;
  return peutAffecterPanne(u, cfg) || (cfg?.acteurUids || []).includes(u.uid);
}

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}

export async function enregistrerIntervenantExterne(request) {
  const u = utilisateur(request);
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutEnregistrerExterne(u, cfg)) refus("Enregistrer un intervenant externe est réservé à la Maintenance, aux superviseurs et à la Direction.", "permission-denied");
  const p = nettoyerPrestataire(request.data || {});
  const personnel = await lirePersonnelNoms();
  const ref = db().doc(CHEMIN);
  const fiche = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = (s.exists ? s.data()?.liste : null) || [];
    const existants = definirExternesEnregistres(liste);
    const erreur = controlerPrestataire(p, { existants, personnel });
    if (erreur) refus(erreur);
    const at = Date.now();
    const f = { ...p, cle: cleExterne(p.nom), creePar: { uid: u.uid, nom: u.nom }, creeLe: at, utilisations: 0 };
    tx.set(ref, { liste: [...liste, f], majLe: at }, { merge: true });
    return f;
  });
  cacheExt = null;
  await lireExternes({ frais: true });
  return { ok: true, prestataire: fiche };
}

/** Compteur de prestations des intervenants externes d'une panne (jamais bloquant) */
export async function noterPrestationsExternes(noms, ctx = {}) {
  try {
    await lireExternes();
    const ext = [...new Set((noms || []).map((n) => String(n || "").split(" (")[0].trim()))].filter(estIntervenantExterne);
    if (!ext.length) return;
    const ref = db().doc(CHEMIN);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const liste = [...((s.exists ? s.data()?.liste : null) || [])];
      for (const nom of ext) {
        const k = cleExterne(nom);
        const i = liste.findIndex((x) => cleExterne(x.nom) === k);
        if (i >= 0) liste[i] = noterPrestation(liste[i], ctx);
        else {
          const base = externesCourants().find((x) => cleExterne(x.nom) === k);
          if (base) liste.push(noterPrestation({ nom: base.nom, specialite: base.specialite, region: base.region || "", localisation: base.localisation || "", cle: k, base: true }, ctx));
        }
      }
      tx.set(ref, { liste, majLe: Date.now() }, { merge: true });
    });
    cacheExt = null;
  } catch (e) { console.error("Prestations des intervenants externes :", e?.message || e); }
}
