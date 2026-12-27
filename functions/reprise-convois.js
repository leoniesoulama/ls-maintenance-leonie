// =============================================================
// Reprise des convois de Tongon d'après le groupe WhatsApp « Site de tongon » (demande de Mme SOULAMA du 27/12/2026).
// Commande `importerConvoisWhatsApp` (Direction et support) : `apercu` calcule sans rien écrire, `importer` écrit les
// convois repris (ops_convois, identifiant fixe WA-…, jamais réécrits). Logique : shared/operations/reprise-whatsapp.js.
// Le fichier functions/donnees-drive/tongon-whatsapp.json est préparé par outils/whatsapp/extraire_convois.py.
// =============================================================
import { readFileSync } from "node:fs";
import { getFirestore } from "firebase-admin/firestore";
import { convoisDepuisReprise, nettoyerDonnees } from "./shared/operations/reprise-whatsapp.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";

const db = () => getFirestore();
class ErreurReprise extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurReprise(code, m); };

let fichier = null;
/** Données du fichier (lues une fois) ; `definirRepriseWhatsApp` pour les tests */
export function donneesRepriseWhatsApp() {
  if (!fichier) {
    try { fichier = JSON.parse(readFileSync(new URL("./donnees-drive/tongon-whatsapp.json", import.meta.url), "utf8")); }
    catch (e) { console.error("Reprise WhatsApp illisible :", e.message); fichier = { nuits: [] }; }
  }
  return fichier;
}
export const definirRepriseWhatsApp = (d) => { fichier = d; };

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || "", support: t.t === true };
  if (!(u.c === "DG" || u.support)) refus("Réservé à la Direction.", "permission-denied");
  return u;
}

/** Calcule (et écrit si `ecrire`) la reprise ; renvoie le compte rendu */
export async function repriseConvoisWhatsApp(u, { ecrire = false, maintenant = Date.now() } = {}) {
  const donnees = nettoyerDonnees(donneesRepriseWhatsApp());
  if (!donnees.nuits.length) refus("Aucune nuit à reprendre dans le fichier.", "not-found");
  const dates = donnees.nuits.map((n) => n.date).sort();
  const [parc, personnelSnap, comptesSnap, fichesSnap, convoisSnap] = await Promise.all([
    db().doc("mnt_config/parc").get(), db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get(),
    db().collection("planning").get(), db().collection("ops_convois").where("date", ">=", dates[0]).get(),
  ]);
  const existants = convoisSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.date <= dates[dates.length - 1]);
  const par = { uid: u.uid, nom: u.nom || "Direction" };
  const r = convoisDepuisReprise(donnees, {
    registre: fusionnerRegistre(parc.data()?.fiches || {}),
    personnel: personnelSnap.data()?.personnel || [],
    comptes: comptesSnap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((c) => c.nom && c.actif !== false),
    fiches: fichesSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((f) => !f.retire),
    existants, maintenant, par,
  });
  let ecrits = 0;
  if (ecrire && r.convois.length) {
    // Jamais réécrit : un convoi déjà importé (même identifiant) est laissé tel quel
    for (let i = 0; i < r.convois.length; i += 200) {
      const lot = r.convois.slice(i, i + 200);
      const refs = lot.map((c) => db().doc(`ops_convois/${c.id}`));
      const deja = await db().getAll(...refs);
      const batch = db().batch();
      lot.forEach((c, k) => { if (!deja[k].exists) { batch.set(refs[k], c); ecrits++; } });
      await batch.commit();
    }
    await db().collection("ops_journal").add({ at: maintenant, par, action: "Convois de Tongon repris du groupe WhatsApp", convois: ecrits,
      du: dates[0], au: dates[dates.length - 1] });
  }
  const lignes = r.convois.reduce((s, c) => s + c.vehicules.length, 0);
  return {
    ok: true, ecrit: ecrire, ecrits, site: donnees.site, du: dates[0], au: dates[dates.length - 1],
    convois: r.convois.length, lignes, nuits: r.nuits, chauffeurs: r.chauffeurs, horsRegistre: r.horsRegistre, blSansListe: r.blSansListe,
  };
}

async function importerConvoisWhatsApp(request) {
  const u = compte(request);
  return repriseConvoisWhatsApp(u, { ecrire: request.data?.mode === "importer" });
}

export const COMMANDES_REPRISE_CONVOIS = { importerConvoisWhatsApp };
