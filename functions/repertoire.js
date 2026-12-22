// =============================================================
// Répertoire des fournisseurs et des clients (Mme SOULAMA, 16/12/2026) — serveur. Logique : shared/repertoire.
// Construit à chaque lecture à partir de la Caisse, des demandes d'achat de la Maintenance, du Financier, des courses
// des coursiers et des fiches `repertoire/{cle}` (téléphones, adresse, activité, démarches commerciales).
// Commandes (lecture et écriture par le serveur : aucune règle Firestore à publier) :
// - repertoire : la liste des tiers ; rechercherRepertoire : tiers et pièces trouvés ; ficheRepertoire : un tiers
//   avec tout ce qui a été acheté chez lui (prix, date, immatriculation), visites et démarches ;
// - enregistrerTiers : compléter une fiche (téléphone, localisation…) ; noterDemarche : démarche commerciale.
// Montants et achats : comptes qui voient la Caisse (Direction, RAF, caisse, responsables technique et opérations,
// N1, responsable Maintenance, responsable des paramètres, support) ; les autres voient les coordonnées.
// =============================================================
import { estServiceFinancier } from "./shared/caisse/finance.js";
import { getFirestore } from "firebase-admin/firestore";
import {
  achatsDepuisCaisse, achatsDepuisMaintenance, operationsFinancier, visitesDepuisCourses, construireRepertoire, sansMontants,
  chercherTiers, chercherPieces, achatsDuTiers, cleTiers, nettoyerFiche, controlerFiche, nettoyerDemarche, controlerDemarche, tiersValable, RESULTATS_DEMARCHE, TYPES_HORS_ACHAT,
} from "./shared/repertoire/index.js";
import { estGestionnaireParametres } from "./shared/parametres.js";
import { lireConfigParametres } from "./parametres.js";

const db = () => getFirestore();
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };

function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  if (t.tr === true && !t.c && !t.m) refus("Le répertoire n'est pas ouvert aux comptes des chauffeurs.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const ROLES_ACHATS = ["DG", "RAF", "CAISSE", "TECH", "OPS", "N1"];
async function voitAchats(u) {
  if (u.support || ROLES_ACHATS.includes(u.roleCaisse) || u.roleMaintenance === "responsable") return true;
  return estGestionnaireParametres(u, await lireConfigParametres());
}
const signature = (u) => ({ uid: u.uid, nom: u.nom });

// Seuls les champs utiles sont lus (les rations et la paie, nombreuses et lourdes, ne sont pas des achats)
const CHAMPS_DEMANDES = ["statut", "type", "typeNom", "service", "confidentiel", "fournisseur", "lignes", "camions", "date", "createdAt", "num", "site", "paiement", "acomptes", "origine", "entrainement", "recuPaiement", "recusPaiement", "justificatif"];
const CHAMPS_PDR = ["statut", "lignes", "immat", "immats", "soumiseLe", "creeLe", "num", "site", "typeDemande", "paiement"];
const lire = (q, champs) => (typeof q.select === "function" ? q.select(...champs) : q).get();

// Lecture de toutes les sources, gardée 60 s (plusieurs écrans s'ouvrent souvent à la suite)
let cache = null;
export const viderCacheRepertoire = () => { cache = null; };
async function sources() {
  if (cache && Date.now() - cache.at < 60000) return cache;
  const [dem, mnt, ops, cfg, courses, fiches] = await Promise.all([
    lire(db().collection("demandes").where("type", "not-in", [...TYPES_HORS_ACHAT]), CHAMPS_DEMANDES),
    lire(db().collection("mnt_demandes"), CHAMPS_PDR), db().collection("fin_operations").get(),
    db().doc("fin_config/config").get(), db().collection("courses").get(), db().collection("repertoire").get(),
  ]);
  const achats = [...achatsDepuisCaisse(dem.docs.map((d) => ({ id: d.id, ...d.data() }))), ...achatsDepuisMaintenance(mnt.docs.map((d) => ({ id: d.id, ...d.data() })))];
  const operations = operationsFinancier(ops.docs.map((d) => ({ id: d.id, ...d.data() })));
  const visites = visitesDepuisCourses(courses.docs.map((d) => ({ id: d.id, ...d.data() })));
  const c = cfg.data() || {};
  const noms = [...(c.clients || []).map((nom) => ({ nom, type: "client" })), ...(c.fournisseurs || []).map((nom) => ({ nom, type: "fournisseur" }))].filter((n) => tiersValable(n.nom));
  const ficheListe = fiches.docs.map((d) => ({ cle: d.id, ...d.data() })).filter((f) => !f.masque);
  const liste = construireRepertoire({ fiches: ficheListe, achats, operations, visites, noms });
  // Paiements du service financier (22/12/2026) : cachés au reste de l'entreprise → seconde liste sans eux
  const achatsPublics = achats.filter((a) => !a.confidentiel);
  const listePublique = achatsPublics.length === achats.length ? liste : construireRepertoire({ fiches: ficheListe, achats: achatsPublics, operations, visites, noms });
  cache = { at: Date.now(), achats, achatsPublics, operations, visites, fiches: ficheListe, liste, listePublique };
  return cache;
}
/** Sources vues par la personne : sans les paiements du service financier hors de ce service */
async function sourcesPour(u) {
  const s = await sources();
  return estServiceFinancier(u) ? s : { ...s, achats: s.achatsPublics, liste: s.listePublique };
}

const MAX_LISTE = 2000;
async function repertoire(request) {
  const u = connecte(request);
  const { liste } = await sourcesPour(u);
  const achats = await voitAchats(u);
  return { tiers: liste.slice(0, MAX_LISTE).map((t) => (achats ? t : sansMontants(t))), total: liste.length, droits: { achats } };
}

async function rechercherRepertoire(request) {
  const u = connecte(request);
  const q = String(request.data?.q || "").slice(0, 80);
  const s = await sourcesPour(u);
  const achats = await voitAchats(u);
  const tiers = chercherTiers(s.liste, q).slice(0, 200);
  return { tiers: tiers.map((t) => (achats ? t : sansMontants(t))), pieces: achats ? chercherPieces(s.achats, q) : [], droits: { achats } };
}

async function ficheRepertoire(request) {
  const u = connecte(request);
  const cle = String(request.data?.cle || "");
  const s = await sourcesPour(u);
  const t = s.liste.find((x) => x.cle === cle);
  if (!t) refus("Fournisseur ou client introuvable.", "not-found");
  const achats = await voitAchats(u);
  const fiche = s.fiches.find((f) => f.cle === cle) || null;
  const { achats: lignes, parEngin } = achatsDuTiers(s.achats, cle);
  return {
    tiers: achats ? t : sansMontants(t), fiche, droits: { achats },
    achats: achats ? lignes.slice(0, 600) : [], parEngin: achats ? parEngin : [], nbAchats: lignes.length,
    operations: achats ? s.operations.filter((o) => o.cle === cle).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 200) : [],
    visites: s.visites.filter((v) => v.cle === cle).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 200),
  };
}

/** Compléter ou créer une fiche ; l'historique garde qui a changé quoi */
async function enregistrerTiers(request) {
  const u = connecte(request);
  const v = request.data || {};
  const f = nettoyerFiche(v);
  const e = controlerFiche(f);
  if (e.length) refus(e.join(" "), "invalid-argument");
  const cle = String(v.cle || "") || cleTiers(f.nom);
  const ref = db().doc(`repertoire/${cle}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const avant = (await tx.get(ref)).data();
    const changes = avant ? Object.keys(f).filter((k) => JSON.stringify(f[k] ?? null) !== JSON.stringify(avant[k] ?? null)) : ["création"];
    tx.set(ref, { ...f, cle, majLe: now, majPar: signature(u), ...(avant ? {} : { creeLe: now, creePar: signature(u), demarches: [] }),
      histo: [...(avant?.histo || []), { at: now, par: signature(u), action: avant ? `Fiche complétée (${changes.join(", ") || "aucun changement"})` : "Fiche créée" }].slice(-80) }, { merge: true });
  });
  viderCacheRepertoire();
  return { ok: true, cle };
}

/** Démarche commerciale (visite, appel, devis…) : la fiche du client est créée si elle n'existe pas */
async function noterDemarche(request) {
  const u = connecte(request);
  const v = request.data || {};
  const d = nettoyerDemarche(v);
  const e = controlerDemarche(d);
  if (e.length) refus(e.join(" "), "invalid-argument");
  let cle = String(v.cle || "");
  const now = Date.now();
  if (!cle) {
    const f = nettoyerFiche({ ...v, types: v.types?.length ? v.types : ["prospect"] });
    const err = controlerFiche(f);
    if (err.length) refus(err.join(" "), "invalid-argument");
    cle = cleTiers(f.nom);
    const ref = db().doc(`repertoire/${cle}`);
    if (!(await ref.get()).exists) await ref.set({ ...f, cle, creeLe: now, creePar: signature(u), majLe: now, majPar: signature(u), demarches: [], histo: [{ at: now, par: signature(u), action: "Fiche créée (démarche commerciale)" }] });
  }
  const ref = db().doc(`repertoire/${cle}`);
  const s = await sourcesPour(u);
  const t = s.liste.find((x) => x.cle === cle);
  await db().runTransaction(async (tx) => {
    const avant = (await tx.get(ref)).data();
    const base = avant || { nom: t?.nom || v.nom || cle, cle, types: t?.types?.length ? t.types : ["prospect"], telephones: [], creeLe: now, creePar: signature(u), histo: [] };
    const demarche = { ...d, date: d.date || new Date(now).toISOString().slice(0, 10), at: now, par: signature(u) };
    tx.set(ref, { ...base, demarches: [...(avant?.demarches || []), demarche].slice(-200), majLe: now, majPar: signature(u),
      histo: [...(base.histo || []), { at: now, par: signature(u), action: `Démarche commerciale : ${RESULTATS_DEMARCHE[d.resultat]}` }].slice(-80) }, { merge: true });
  });
  viderCacheRepertoire();
  return { ok: true, cle };
}

export const COMMANDES_REPERTOIRE = { repertoire, rechercherRepertoire, ficheRepertoire, enregistrerTiers, noterDemarche };
