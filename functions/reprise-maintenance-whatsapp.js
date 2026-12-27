// =============================================================
// Reprise de l'historique du groupe WhatsApp de la Maintenance (demande de Mme SOULAMA du 27/12/2026).
// Commande `importerMaintenanceWhatsApp` (Direction et support) : `apercu` calcule sans rien écrire, `importer` écrit
// les saisies reprises (entries, identifiant fixe wa-mnt-…, jamais réécrites). Logique :
// shared/maintenance/reprise-whatsapp.js. Fichier functions/donnees-drive/maintenance-whatsapp.json préparé par
// outils/whatsapp/extraire_maintenance.py.
// =============================================================
import { readFileSync } from "node:fs";
import { getFirestore } from "firebase-admin/firestore";
import { nettoyerRapports, saisiesDepuisReprise, SORTES, AUTEUR_REPRISE } from "./shared/maintenance/reprise-whatsapp.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";

const db = () => getFirestore();
class ErreurReprise extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurReprise(code, m); };

let fichier = null;
/** Données du fichier (lues une fois) ; `definirRepriseMaintenance` pour les tests */
export function donneesRepriseMaintenance() {
  if (!fichier) {
    try { fichier = JSON.parse(readFileSync(new URL("./donnees-drive/maintenance-whatsapp.json", import.meta.url), "utf8")); }
    catch (e) { console.error("Reprise WhatsApp de la Maintenance illisible :", e.message); fichier = { rapports: [] }; }
  }
  return fichier;
}
export const definirRepriseMaintenance = (d) => { fichier = d; };

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || "", support: t.t === true };
  if (!(u.c === "DG" || u.support)) refus("Réservé à la Direction.", "permission-denied");
  return u;
}

const leger = (x) => ({
  id: x.id, date: x.ts.slice(0, 10), sorte: x.reprise_sorte, libelle: SORTES[x.reprise_sorte]?.libelle || x.reprise_sorte,
  camion: x.camion, site: x.site || "", description: String(x.description || "").slice(0, 120),
  travaux: String(x.resolution_note || "").slice(0, 120), intervenants: x.reparateurs || [], chauffeur: x.chauffeur_nom || "",
  horsRegistre: !!x.hors_registre, sansSuite: !!x.cloture_inconnue,
});

/** Calcule (et écrit si `ecrire`) la reprise ; renvoie le compte rendu */
export async function repriseMaintenanceWhatsApp(u, { ecrire = false, maintenant = Date.now() } = {}) {
  const donnees = donneesRepriseMaintenance();
  const rapports = nettoyerRapports(donnees);
  if (!rapports.length) refus("Aucun rapport à reprendre dans le fichier.", "not-found");
  const dates = rapports.map((r) => r.date).sort();
  const q = db().collection("entries").where("ts", ">=", dates[0]);
  const [parc, personnelSnap, comptesSnap, entriesSnap] = await Promise.all([
    db().doc("mnt_config/parc").get(), db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get(),
    (typeof q.select === "function" ? q.select("type", "camion", "ts", "reprise") : q).get(),
  ]);
  const existants = entriesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => typeof e.ts === "string" && e.ts.slice(0, 10) <= dates[dates.length - 1]);
  const par = { uid: u.uid, nom: u.nom || "Direction" };
  const r = saisiesDepuisReprise(donnees, {
    registre: fusionnerRegistre(parc.data()?.fiches || {}),
    personnel: personnelSnap.data()?.personnel || [],
    comptes: comptesSnap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((c) => c.nom && c.actif !== false && !c.terrain),
    existants, maintenant, par,
  });
  let ecrits = 0;
  if (ecrire && r.saisies.length) {
    // Jamais réécrit : une saisie déjà importée (même identifiant) est laissée telle quelle
    for (let i = 0; i < r.saisies.length; i += 200) {
      const lot = r.saisies.slice(i, i + 200);
      const refs = lot.map((x) => db().doc(`entries/${x.id}`));
      const deja = await db().getAll(...refs);
      const batch = db().batch();
      lot.forEach((x, k) => { if (!deja[k].exists) { const { id, ...doc } = x; batch.set(refs[k], doc); ecrits++; } });
      await batch.commit();
    }
    await db().collection("mnt_reprises").add({ at: maintenant, par, action: "Historique repris du groupe WhatsApp de la Maintenance",
      saisies: ecrits, du: dates[0], au: dates[dates.length - 1], auteur: AUTEUR_REPRISE });
  }
  return {
    ok: true, ecrit: ecrire, ecrits, du: dates[0], au: dates[dates.length - 1],
    rapports: r.total, aEcrire: r.saisies.length, ignorees: r.ignorees, parSorte: r.parSorte, parMois: r.parMois,
    pannesSansSuite: r.pannesSansSuite, intervenants: r.intervenants, horsRegistre: r.horsRegistre,
    lignes: r.saisies.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 600).map(leger),
  };
}

async function importerMaintenanceWhatsApp(request) {
  const u = compte(request);
  return repriseMaintenanceWhatsApp(u, { ecrire: request.data?.mode === "importer" });
}

export const COMMANDES_REPRISE_MAINTENANCE = { importerMaintenanceWhatsApp };
