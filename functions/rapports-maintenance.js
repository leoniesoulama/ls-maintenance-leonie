// =============================================================
// Rapport d'activité de la Maintenance (Mme SOULAMA, 19/12/2026 : « pareil pour Boris et Loïc ») — serveur.
// Logique : shared/rapports/maintenance.js.
// - rapportsMaintenanceQuotidiens : chaque jour à 7 h (urgences et bilan d'hier) et 19 h (point du jour), rapport gardé
//   dans rapports_maintenance/{date}_{matin|soir} et notification « rapport prêt » à M. Boris et à Loïc ;
// - listerRapportsMaintenance, rapportMaintenance (en direct possible), rapportMensuelMaintenance,
//   preparerJourMaintenance (journée passée sans rapport : rattrapage, sans notification), genererRapportMaintenance.
// Réservé à M. Boris (TECH), au responsable de la Maintenance, à Loïc (nom ci-dessous, jamais dans le code de
// l'application), à la Direction et au support. Lu et écrit par commandes : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { horloge } from "./shared/pointage/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { flotteIntegrale } from "./shared/rapports/index.js";
import { msDe } from "./shared/maintenance/tickets.js";
import { cleMateriel } from "./shared/maintenance/etats.js";
import { relevesDuPointage, relevesDesSaisies, planification, JOURS_MOYENNE } from "./shared/maintenance/planification.js";
import {
  accesRapportMaintenance, MESSAGE_RAPPORT_MAINTENANCE_RESERVE, rapportMaintenance as calculer, dateMaintenance, idRapportMaintenance,
  momentMaintenance, messageRapportMaintenance, resumeRapportMaintenance, rapportMensuelMaintenance as mensuel, joursAttendusMaintenance, echeancesBrutes,
} from "./shared/rapports/maintenance.js";
import { tachesPreventives, resumePreventif, partPreventif, HORIZON_PREVENTIF, HORIZON_ADMINISTRATIF, periodeDe, PERIODES_PREVENTIF } from "./shared/maintenance/preventif.js";
import { IDS_VIDANGE, planAvecEtats, echeancesPlan, texteEtat } from "./shared/maintenance/plan-preventif.js";
import { siteActuel } from "./shared/sites.js";
import { lireAnalyseImmobilisations } from "./immobilisations.js";
import { prevenir } from "./arrivees.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { peutDeclarerRepare } from "./shared/maintenance/reparation.js";

const db = () => getFirestore();
/** Personnes nommées par Mme SOULAMA en plus du chef du service (rôle TECH) */
export const NOMS_RAPPORT_MAINTENANCE = ["BOUANDZI ISAAC LOIC KEVANE"];
/** Destinataires de la notification : M. Boris (rôle TECH) et ces noms */
export const NOMS_NOTIFIES_MAINTENANCE = ["ANOMAN ASSEMIEN BORIS DIDIER", "BOUANDZI ISAAC LOIC KEVANE"];
export const PREMIER_MOIS_MAINTENANCE = "2026-12";
const COLLECTION = "rapports_maintenance";

class Erreur extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new Erreur(code, m); };
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const vide = () => [];
const cleNom = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const profil = t.t === true ? {} : ((await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {});
  const u = { uid: request.auth.uid, roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true, nom: profil.nom || t.name || "" };
  if (!accesRapportMaintenance(u, NOMS_RAPPORT_MAINTENANCE)) refus(MESSAGE_RAPPORT_MAINTENANCE_RESERVE, "permission-denied");
  return u;
}

/** M. Boris (rôle TECH) et Loïc, comptes actifs */
export async function destinatairesMaintenance() {
  const s = await db().collection("utilisateurs").get();
  const noms = new Set(NOMS_NOTIFIES_MAINTENANCE.map(cleNom));
  return s.docs.filter((d) => {
    const p = d.data() || {};
    return p.actif !== false && (p.roleCaisse === "TECH" || noms.has(cleNom(p.nom)));
  }).map((d) => d.id);
}

const CHAMPS_SAISIES = ["type", "camion", "site", "ts", "statut", "closed_at", "description", "ticket_numero", "ot_numero", "chauffeur_nom", "ot_intervenants",
  "doublon_de", "roule", "roule_depuis", "t0", "resolution_note", "diag_systeme", "diag_sous_systeme", "diag_symptome", "photoURL", "photos", "photoRouge",
  "accident_immobilise", "doc_type", "date_expiration", "quantite", "prix_unitaire", "provenance", "validation", "ticket_lie", "km", "heures"];
const TYPES_SAISIES = ["panne", "accident", "document_admin", "piece_changee", "vidange", "releve_compteur", "maintenance_journaliere", "reparation", "lavage"];

/** Calcule le rapport d'une journée (sans l'écrire) */
export async function calculerRapportMaintenance(date, moment, maintenant = Date.now()) {
  const aujourdhui = horloge(maintenant).date;
  const depuisPointage = ajouterJours(aujourdhui, -(JOURS_MOYENNE + 5));
  const [entries, parc, regDoc, immo, reparations, blocages, demandes, stock, pneus, lots, alertesAchat, activites, deposes, jours] = await Promise.all([
    db().collection("entries").where("type", "in", TYPES_SAISIES).select(...CHAMPS_SAISIES).get().then(docs).catch(vide),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(vide),
    db().doc("mnt_config/parc").get().then((d) => d.data() || {}).catch(() => ({})),
    lireAnalyseImmobilisations(aujourdhui, { enCache: true }).catch(() => ({ liste: [], aVerifier: [] })),
    db().collection("mnt_reparations").where("at", ">=", maintenant - 30 * 86400000).get().then(docs).catch(vide),
    db().collection("hse_blocages").where("actif", "==", true).get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(vide),
    db().collection("mnt_demandes").select("statut", "etape", "etapes", "immat", "immats", "site", "soumiseLe", "creeLe", "visas", "version", "lignes", "paiement",
      "recueLe", "receptions", "urgence", "demandeur", "typeDemande", "origine", "ticket", "lien", "motifSansTicket").get().then(docs).catch(vide),
    db().collection("stock").get().then(docs).catch(vide),
    db().collection("pneus").where("location", "==", "CAMION").select("serial", "location", "immat", "position", "sculpture").get().then(docs).catch(vide),
    db().collection("lots_pneus").where("statut", "==", "series_a_completer").get().then(docs).catch(vide),
    db().collection("mnt_alertes_reachat").where("traitee", "==", false).get().then(docs).catch(vide),
    db().collection("mnt_activite").where("at", ">", maintenant - 3 * 86400000).get().then((s) => s.docs.map((d) => d.data())).catch(vide),
    db().collection("flotte_documents").select("dossier", "echeance", "engin", "at", "retire").get().then(docs).catch(vide),
    db().collection("pointage_jours").where("date", ">=", depuisPointage).select("date", "details", "etat", "situation", "soir", "second").get().then(docs).catch(vide),
  ]);
  const registre = fusionnerRegistre(regDoc.fiches || {});
  const flotte = flotteIntegrale(registre, parc);
  // Vidanges à venir (même calcul que l'écran « Planification »)
  const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const engins = registre.filter((e) => !e.retire && e.compteur);
  const releves = [...relevesDuPointage(jours), ...relevesDesSaisies(entries, msDe)];
  const vidanges = entries.filter((e) => e.type === "vidange" && e.camion).map((e) => ({ cle: cle(e.camion), ms: msDe(e.ts), valeur: Number(e.km ?? e.heures) })).filter((v) => v.ms);
  const sites = new Map(parc.map((m) => [m.cle, m]));
  const plan = planification({ engins, releves, vidanges, maintenant }).map((p) => ({ ...p, site: sites.get(cleMateriel(p.engin.id))?.site || "" }));
  const r = calculer({
    date, moment, maintenant, aujourdhui, entries, parc, flotte, registre: registre.filter((e) => !e.retire), immo, reparations, blocages, demandes,
    stock, pneus, lots, alertesAchat, plan, activites, deposes,
  });
  r.etatAuMoment = date < aujourdhui && moment === "soir";
  return r;
}

/** Calcule, écrit et, si demandé, notifie (une seule fois par rapport) */
export async function produireRapportMaintenance(date, moment, { maintenant = Date.now(), notifier = false, rattrape = false } = {}) {
  const r = await calculerRapportMaintenance(date, moment, maintenant);
  if (rattrape) r.rattrape = true;
  const ref = db().doc(`${COLLECTION}/${idRapportMaintenance(date, moment)}`);
  const avant = (await ref.get()).data() || {};
  await ref.set({ ...r, notifieLe: avant.notifieLe || null });
  if (notifier && !avant.notifieLe) {
    const uids = await destinatairesMaintenance();
    const m = messageRapportMaintenance(r);
    await prevenir(uids, { ...m, tag: `rapport-maintenance-${idRapportMaintenance(date, moment)}` }, "rapport_maintenance");
    await ref.set({ notifieLe: maintenant, destinataires: uids.length }, { merge: true });
  }
  return r;
}

/** Planificateur (7 h et 19 h) */
export async function tournerRapportsMaintenance(maintenant = Date.now()) {
  const { date: aujourdhui, minutes } = horloge(maintenant);
  const moment = momentMaintenance(Math.floor(minutes / 60));
  if (!moment) return { rien: true };
  const date = dateMaintenance(moment, aujourdhui);
  const r = await produireRapportMaintenance(date, moment, { maintenant, notifier: true });
  return { id: idRapportMaintenance(date, moment), urgences: r.totaux.urgences };
}

export const rapportsMaintenanceQuotidiens = onSchedule({ schedule: "0 7,19 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "1GiB", timeoutSeconds: 300 }, async () => {
  await tournerRapportsMaintenance(Date.now());
});

// ---------------------------------------------------------------- Commandes
async function listerRapportsMaintenance(request) {
  await utilisateur(request);
  const maintenant = Date.now();
  const { date: aujourdhui, minutes } = horloge(maintenant);
  const s = await db().collection(COLLECTION).where("date", ">=", ajouterJours(aujourdhui, -62)).select("date", "moment", "titre", "genereLe", "totaux", "rattrape").get();
  const liste = s.docs.map((d) => resumeRapportMaintenance({ ...d.data() }))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.moment === "soir") - (b.moment === "soir"));
  return { liste, aujourdhui, heure: Math.floor(minutes / 60) };
}

async function rapportMaintenanceCmd(request) {
  await utilisateur(request);
  const maintenant = Date.now();
  const { date: aujourdhui } = horloge(maintenant);
  const v = request.data || {};
  if (v.direct === true) {
    return { rapport: { ...(await calculerRapportMaintenance(aujourdhui, "soir", maintenant)), direct: true, titre: "En direct — maintenant" } };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date <= aujourdhui ? v.date : aujourdhui;
  const moment = v.moment === "matin" ? "matin" : "soir";
  const d = await db().doc(`${COLLECTION}/${idRapportMaintenance(date, moment)}`).get();
  if (d.exists) return { rapport: d.data() };
  if (date === aujourdhui) return { rapport: { ...(await calculerRapportMaintenance(aujourdhui, "soir", maintenant)), direct: true, titre: "En direct — maintenant" } };
  return { rapport: await produireRapportMaintenance(date, moment, { maintenant, rattrape: true }) };
}

export const moisProposesMaintenance = (aujourdhui) => {
  const res = []; let m = aujourdhui.slice(0, 7);
  while (m >= PREMIER_MOIS_MAINTENANCE && res.length < 24) {
    res.push(m);
    const [a, mm] = m.split("-").map(Number);
    m = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`;
  }
  return res;
};

async function rapportMensuelMaintenanceCmd(request) {
  await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const v = request.data || {};
  const mois = /^\d{4}-\d{2}$/.test(String(v.mois || "")) && v.mois <= aujourdhui.slice(0, 7) ? v.mois : aujourdhui.slice(0, 7);
  const s = await db().collection(COLLECTION).where("date", ">=", `${mois}-01`).where("date", "<=", `${mois}-31`).get();
  return { rapport: mensuel({ mois, rapports: s.docs.map((d) => d.data()), aujourdhui }), mois, moisProposes: moisProposesMaintenance(aujourdhui) };
}

/** Journée passée sans rapport (ni 7 h du lendemain, ni 19 h) : calculée après coup, sans notification */
async function preparerJourMaintenance(request) {
  await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const date = String(request.data?.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= aujourdhui || !joursAttendusMaintenance(date.slice(0, 7), aujourdhui).includes(date)) refus("Journée non valable.", "invalid-argument");
  const [m, s] = await Promise.all([db().doc(`${COLLECTION}/${idRapportMaintenance(date, "matin")}`).get(), db().doc(`${COLLECTION}/${idRapportMaintenance(date, "soir")}`).get()]);
  if (m.exists || s.exists) return { deja: true };
  const r = await produireRapportMaintenance(date, "matin", { rattrape: true });
  return { ok: true, urgences: r.totaux.urgences };
}

async function genererRapportMaintenance(request) {
  const u = await utilisateur(request);
  if (!(u.support || u.roleCaisse === "DG")) refus("Seule la Direction peut recalculer un rapport gardé.", "permission-denied");
  const v = request.data || {};
  const { date: aujourdhui } = horloge(Date.now());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date <= aujourdhui ? v.date : aujourdhui;
  const moment = v.moment === "matin" ? "matin" : "soir";
  const r = await produireRapportMaintenance(date, moment, { notifier: v.notifier === true });
  return { ok: true, id: idRapportMaintenance(date, moment), urgences: r.totaux.urgences };
}

/**
 * Base commune du préventif : registre, relevés, planification des vidanges (saisies « vidange » + vidanges notées dans le
 * plan de chaque engin, v575), « faits » du plan (mnt_preventif), sites.
 */
export async function chargerBasePreventif(maintenant = Date.now()) {
  const aujourdhui = horloge(maintenant).date;
  const depuisPointage = ajouterJours(aujourdhui, -(JOURS_MOYENNE + 5));
  const [entries, parc, regDoc, deposes, pneus, jours, faitsDocs] = await Promise.all([
    db().collection("entries").where("type", "in", ["vidange", "releve_compteur", "maintenance_journaliere", "reparation", "panne", "lavage", "piece_changee", "document_admin", "accident"])
      .select("type", "camion", "site", "ts", "km", "heures", "doc_type", "date_expiration", "doublon_de", "accident_immobilise", "description", "ticket_numero", "ot_numero", "maintenancier").get().then(docs).catch(vide),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(vide),
    db().doc("mnt_config/parc").get().then((d) => d.data() || {}).catch(() => ({})),
    db().collection("flotte_documents").select("dossier", "echeance", "engin", "at", "retire").get().then(docs).catch(vide),
    db().collection("pneus").where("location", "==", "CAMION").select("serial", "location", "immat", "position", "sculpture").get().then(docs).catch(vide),
    db().collection("pointage_jours").where("date", ">=", depuisPointage).select("date", "details", "etat", "situation", "soir", "second").get().then(docs).catch(vide),
    db().collection("mnt_preventif").select("engin", "faits").get().then(docs).catch(vide),
  ]);
  const registre = fusionnerRegistre(regDoc.fiches || {}).filter((e) => !e.retire);
  const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const site = (s) => siteActuel(s) || s || "";
  const parcParCle = new Map(parc.map((m) => [m.cle, m]));
  const siteDe = (id) => site(parcParCle.get(cleMateriel(id))?.site);
  const faits = new Map(faitsDocs.map((d) => [d.id, d.faits || {}]));
  const releves = [...relevesDuPointage(jours), ...relevesDesSaisies(entries, msDe)];
  const vidanges = entries.filter((e) => e.type === "vidange" && e.camion).map((e) => ({ cle: cle(e.camion), ms: msDe(e.ts), valeur: Number(e.km ?? e.heures), par: e.maintenancier || "" })).filter((v) => v.ms);
  // Vidange notée « faite » dans le plan de l'engin : comptée comme une saisie « vidange »
  for (const [k, f] of faits) for (const [aid, x] of Object.entries(f)) {
    if (IDS_VIDANGE.has(aid) && x?.ms) vidanges.push({ cle: k, ms: x.ms, valeur: x.compteur == null ? NaN : Number(x.compteur), par: x.par || "" });
  }
  const plan = planification({ engins: registre.filter((e) => e.compteur), releves, vidanges, maintenant })
    .map((p) => ({ ...p, engin: { id: p.engin.id, marque: p.engin.marque || "", famille: p.engin.famille || "" }, site: siteDe(p.engin.id) }));
  return { aujourdhui, entries, parc, registre, deposes, pneus, releves, vidanges, plan, faits, siteDe, cle, site };
}

/** Planification préventive (v516) : vidanges, papiers et pneus sur 60 jours, part du préventif du mois ; v575 : travaux du plan de chaque engin */
export async function calculerPlanPreventif(maintenant = Date.now()) {
  const { aujourdhui, entries, registre, deposes, pneus, vidanges, plan, faits, siteDe, cle, site } = await chargerBasePreventif(maintenant);
  const sitesCle = new Map(registre.flatMap((e) => [e.id, ...(e.alias || [])].map((k) => [cle(k), siteDe(e.id)])));
  // v583 : papiers sur 90 jours, avec ceux dont la date manque (planification administrative, séparée de la maintenance)
  const papiers = echeancesBrutes({ registre, entries, deposes, aujourdhui, jours: HORIZON_ADMINISTRATIF, manquants: true, sites: new Map(registre.map((e) => [cle(e.id), { site: siteDe(e.id) }])) });
  const taches = tachesPreventives({ plan, papiers, pneus, aujourdhui, horizonPapiers: HORIZON_ADMINISTRATIF, sitesParc: sitesCle });
  // Travaux du plan déjà notés une fois, qui reviennent dans les 60 jours (les autres sont dans le plan de l'engin)
  const planParCle = new Map(plan.map((p) => [cle(p.engin.id), p]));
  for (const e of registre) {
    const f = faits.get(cle(e.id));
    if (!f || !Object.keys(f).length) continue;
    const pl = planParCle.get(cle(e.id));
    const pe = planAvecEtats(e, { faits: f, vidanges: vidanges.filter((v) => [e.id, ...(e.alias || [])].map(cle).includes(v.cle)), compteur: pl?.dernier || null, moyenne: pl?.moyenne?.moyenne ?? null, site: siteDe(e.id) }, maintenant);
    for (const x of echeancesPlan(pe, HORIZON_PREVENTIF)) {
      const periode = periodeDe(x.e.statut === "retard" ? 0 : x.e.j, x.e.statut === "retard");
      taches.push({ cle: `plan-${e.id}-${x.action}`, type: "plan", engin: e.id, site: siteDe(e.id), periode, date: x.e.statut === "retard" ? aujourdhui : x.e.datePrevue, j: x.e.statut === "retard" ? 0 : x.e.j,
        detail: `${x.lib} · ${texteEtat(x.e, pe.unite)}`, action: x.action });
    }
  }
  const ordre = Object.fromEntries(PERIODES_PREVENTIF.map((p, i) => [p.k, i]));
  taches.sort((a, b) => ordre[a.periode] - ordre[b.periode] || (a.j ?? 1e9) - (b.j ?? 1e9) || String(a.engin).localeCompare(String(b.engin)));
  const part = partPreventif({ entries: entries.map((e) => ({ ...e, site: site(e.site) })), mois: aujourdhui.slice(0, 7), msDe });
  const enService = registre.filter((e) => !e.retire);
  const flotte = { total: enService.length, parSite: enService.reduce((m, e) => { const s = siteDe(e.id); if (s) m[s] = (m[s] || 0) + 1; return m; /* jamais de clé vide : Firestore la refuse dans la réponse */ }, {}) };
  return { aujourdhui, horizon: HORIZON_PREVENTIF, horizonAdministratif: HORIZON_ADMINISTRATIF, taches, resume: resumePreventif(taches), part, flotte, genereLe: maintenant };
}

/** Échéances préventives (v576) : aussi pour tout compte de la Maintenance (onglet « Planification » du module) */
const ROLES_PLANIFICATION = ["DG", "RAF", "TECH", "OPS", "N1"];
async function planPreventifMaintenance(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const profil = t.t === true ? {} : ((await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {});
  const u = { uid: request.auth.uid, roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true, nom: profil.nom || t.name || "" };
  let ok = u.support || !!u.roleMaintenance || ROLES_PLANIFICATION.includes(u.roleCaisse) || accesRapportMaintenance(u, NOMS_RAPPORT_MAINTENANCE);
  if (!ok) ok = peutDeclarerRepare(u, fusionnerConfigOps((await db().doc("ops_config/config").get()).data() || {}));
  if (!ok) refus(MESSAGE_RAPPORT_MAINTENANCE_RESERVE, "permission-denied");
  return calculerPlanPreventif(Date.now());
}

export const COMMANDES_RAPPORTS_MAINTENANCE = {
  planPreventifMaintenance,
  listerRapportsMaintenance, rapportMaintenance: rapportMaintenanceCmd, rapportMensuelMaintenance: rapportMensuelMaintenanceCmd,
  preparerJourMaintenance, genererRapportMaintenance,
};
