// =============================================================
// Tableau de bord du HSE (Mme SOULAMA, 20/12/2026 : « fais pareil pour HSE »). Logique pure : shared/hse/tableau.js.
//   tableauHse { date }  tout ce que l'application sait du HSE ce jour-là (7 jours pour le graphique) ; lecture seule
// Lu par commande : aucune règle Firestore à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { tableauHse as calculer } from "./shared/hse/tableau.js";
import { voitRapportHse, sitesAttendus } from "./shared/hse/rapport-jour.js";
import { pointsNon } from "./shared/pointage/securite.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { etatDuJour } from "./hse-inspections.js";
import { utilisateursActifs, lirePointages, uidsHse } from "./hse-rapport-jour.js";

const db = () => getFirestore();
class ErreurTableau extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurTableau(code, m); };
const aujourdhui = (now = Date.now()) => new Date(now).toISOString().slice(0, 10); // Abidjan = UTC
const recul = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

/** Accès : comme le rapport HSE, plus la comptabilité et les RH habilitées (ceux qui ouvrent le module HSE) */
export async function accesTableauHse(u, cfgOps) {
  if (voitRapportHse(u, cfgOps) || u.roleCaisse === "CAISSE") return true;
  const rh = (await db().doc("rh_config/config").get()).data() || {};
  return !!u.roleCaisse && (rh.habiliteUids || []).includes(u.uid);
}

const cache = new Map();
export async function lireTableauHse(date, maintenant = Date.now()) {
  const c = cache.get(date);
  if (c && maintenant - c.at < 60e3) return c.t;
  await lireSitesConfig();
  const d0 = recul(date, 6);
  const lire = async (q) => (await q.get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const [etat, securite, rapports, users, pointages, accidents, signalements, stocks, formations, comportements] = await Promise.all([
    etatDuJour(date),
    lire(db().collection("pointage_securite").where("date", ">=", d0).where("date", "<=", date)),
    lire(db().collection("hse_rapports").where("date", ">=", d0)),
    utilisateursActifs(), lirePointages(date),
    lire(db().collection("entries").where("type", "in", ["accident", "incident_pneu"])),
    lire(db().collection("hse_signalements").where("type", "==", "epi")),
    lire(db().collection("hse_stocks").where("rubrique", "==", "epi")),
    lire(db().collection("hse_formations").where("date", ">=", `${date.slice(0, 7)}-01`)),
    lire(db().collection("suivi_evenements").where("type", "==", "comportement")),
  ]);
  const site = (x) => ({ ...x, site: siteActuel(x.site || "") });
  const debut = Date.parse(`${d0}T00:00:00Z`);
  const t = calculer({
    date, maintenant, points: pointsNon,
    vehicules: etat.vehicules, fiches: etat.fiches.map(site), attente: etat.attente.map(site), blocages: etat.blocages,
    securite: securite.map(site), rapports: rapports.filter((r) => r.date <= date).map(site),
    attendus: sitesAttendus({ pointages, uidsHse: uidsHse(users, cfg) }),
    accidents: accidents.filter((e) => !e.doublon_de).map(site),
    signalements: signalements.map(site), stocks: stocks.map(site),
    formations: formations.filter((f) => f.date <= date).map(site),
    comportements: comportements.filter((e) => !e.annule && Number(e.at) >= debut),
  });
  cache.set(date, { at: maintenant, t });
  return t;
}

async function tableauHse(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const tk = request.auth.token || {};
  if (tk.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || tk.nom || "", roleCaisse: tk.c || null, support: tk.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!(await accesTableauHse(u, cfg))) refus("Tableau de bord HSE réservé au HSE, à la Direction, à la comptabilité, aux RH et aux Opérations.", "permission-denied");
  const auj = aujourdhui();
  const d = String(request.data?.date || "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= auj ? d : auj;
  return { tableau: await lireTableauHse(date) };
}

export const COMMANDES_HSE_TABLEAU = { tableauHse };
