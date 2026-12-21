// =============================================================
// Rapports d'activité (Mme SOULAMA, 16/12/2026) — serveur. Logique : shared/rapports.
// Commande `rapportActivite` { periode: jour | semaine | mois, date } : camions et engins ayant travaillé par rapport à
// la flotte intégrale (ensemble et par site), salariés au travail par rapport aux salariés sur site, jour par jour.
// Chaque jour est lu comme l'accueil des Opérations (indicateursAccueilOps). Réservé à l'encadrement (estEncadrement).
// Lecture seule ; aucune règle Firestore à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { indicateursAccueilOps } from "./shared/operations/indicateurs-accueil.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { horloge } from "./shared/pointage/index.js";
import { estEncadrement } from "./shared/espaces.js";
import { bornesRapport, flotteIntegrale, syntheseRapport, PERIODES_RAPPORT } from "./shared/rapports/index.js";
import { lireSitesConfig } from "./parametres.js";

const db = () => getFirestore();
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };
export const MESSAGE_RAPPORTS_RESERVES = "Les rapports d'activité sont réservés à l'encadrement (Direction, comptabilité, responsables, superviseurs, RH).";

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lire = (ref) => ref.get().then((d) => d.data() || {}).catch(() => ({}));
const entre = (col, debut, fin) => db().collection(col).where("date", ">=", debut).where("date", "<=", fin).get()
  .then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);

let cache = new Map();
export const viderCacheRapports = () => { cache = new Map(); };

/** Calcul du rapport (aussi utilisé par les tests) */
export async function calculerRapport(periode, date, maintenant = Date.now()) {
  await lireSitesConfig().catch(() => {});
  const aujourdhui = horloge(maintenant).date;
  const bornes = bornesRapport(periode, date, aujourdhui);
  const k = `${bornes.periode}|${bornes.debut}|${bornes.finLue}`;
  const vu = cache.get(k);
  if (vu && maintenant - vu.at < 120000) return vu.r;
  const [jours, convois, annonces, clotures, actives, parc, regDoc, personnelDoc, bons] = await Promise.all([
    entre("pointage_jours", bornes.debut, bornes.finLue),
    entre("ops_convois", bornes.debut, bornes.finLue),
    entre("pointage_annonces", bornes.debut, bornes.finLue),
    entre("pointage_clotures", bornes.debut, bornes.finLue),
    db().collection("ops_affectations").where("type", "==", "vehicule").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    lire(db().doc("mnt_config/parc")),
    lire(db().doc("caisse_config/personnel")),
    // Bons de travail (21/12/2026) : un bon attendu, remis ou reçu = le camion a travaillé ce jour-là
    entre("bons", bornes.debut, bornes.finLue),
  ]);
  const flotte = flotteIntegrale(fusionnerRegistre(regDoc.fiches || {}), parc);
  const parJour = {};
  for (const d of bornes.jours) {
    const camionsJour = {
      annonces: annonces.filter((a) => a.date === d).map((a) => ({ site: a.site, par: a.par?.nom || "", vehicules: (a.vehicules || []).map((v) => ({ plaque: v.plaque, type: v.type || "", travail: !!v.travail })) })),
      clotures: clotures.filter((c) => c.date === d).map((c) => ({ site: c.site, par: c.par?.nom || "", vehicules: (c.vehicules || []).map((v) => ({ plaque: v.plaque, type: v.type || "", service: v.service, decision: v.decision || null })) })),
    };
    // Immobilisations : liste vide (seul le travail compte ici ; l'état d'un jour passé n'est pas gardé)
    const r = indicateursAccueilOps({ site: "", date: d, aujourdhui, actives, personnes: [], jours: jours.filter((j) => j.date === d), parc,
      convois: convois.filter((c) => c.date === d), alertes: [], immobilisations: [], camionsJour, bonsTravail: bons.filter((b) => b.date === d) });
    parJour[d] = {
      vehicules: r.vehicules.lignes.map((v) => ({ cle: v.cle, nom: v.nom, site: v.site, etat: v.etat, type: v.type, sousTraitant: v.sousTraitant || "" })),
      personnes: r.surplace.lignes.map((p) => ({ cle: p.cle, nom: p.nom, fonction: p.fonction, site: p.site, travail: p.travail })),
    };
  }
  const effectif = (personnelDoc.personnel || []).length;
  const res = { bornes, aujourdhui, ...syntheseRapport({ jours: bornes.jours, parJour, flotte, effectif }) };
  cache.set(k, { at: maintenant, r: res });
  if (cache.size > 40) cache = new Map([...cache].slice(-20));
  return res;
}

async function rapportActivite(request) {
  const u = utilisateur(request);
  const [cfgOps, cfgRH, cfgParametres, cfgPointage] = await Promise.all([
    lire(db().doc("ops_config/config")), lire(db().doc("rh_config/config")), lire(db().doc("parametres_config/config")), lire(db().doc("pointage_config/config")),
  ]);
  if (!estEncadrement(u, { cfgOps: fusionnerConfigOps(cfgOps), cfgRH, cfgParametres, cfgPointage })) refus(MESSAGE_RAPPORTS_RESERVES, "permission-denied");
  const v = request.data || {};
  const periode = PERIODES_RAPPORT[v.periode] ? v.periode : "jour";
  return calculerRapport(periode, String(v.date || ""));
}

export const COMMANDES_RAPPORTS = { rapportActivite };
