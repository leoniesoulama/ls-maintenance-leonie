// =============================================================
// Camions immobilisés (Mme SOULAMA, 15/12/2026) — serveur. Logique : shared/immobilisations.js.
// Destinataires : Direction générale, responsables des Opérations, responsable(s) de la Maintenance (M. Boris, rôle
// Maintenance « responsable », responsables Maintenance des Opérations), Loïc, et les membres de la Maintenance du site.
// - listerImmobilisations : la liste (Maintenance + pointage des chauffeurs), lue par commande ;
// - envoyerImmobilisations : la notification tout de suite (Direction, responsables) ;
// - immobilisationsQuotidiennes : chaque jour à partir de 7 h, et une première fois dès la mise en service ;
// - onPointageCamionEnPanne : un chauffeur pointe le matin « sans camion : Camion en panne » → prévenus tout de suite.
// =============================================================
import { texteIntervention, detailsPanne } from "./shared/maintenance/intervention.js";
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { analyseImmobilisations, texteImmobilisations, texteAVerifier, preuvesTravail, JOURS_POINTAGE_IMMOBILISATION, JOURS_PREUVES_TRAVAIL } from "./shared/immobilisations.js";
import { estIndisponible } from "./shared/maintenance/etats.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { MOTIF_PANNE, horloge } from "./shared/pointage/index.js";
import { SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { envoyer } from "./pointage.js";

const db = () => getFirestore();
const LOIC = SUPPLEANTS_VALIDATION; // « ainsi que Loïc »
const ROLES_MAINTENANCE_SITE = ["responsable", "saisie"];

class ErreurImmo extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurImmo(code, m); };
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, c: t.c || null, m: t.m || null, support: t.t === true };
}

/** Liste du jour : Maintenance (mnt_parc) + pointage des 21 derniers jours + preuves de travail sur 120 jours → { liste, aVerifier } */
const plage = (aujourdhui, n) => new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - (n - 1) * 86400000).toISOString().slice(0, 10);
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
let cache = null; // { cle, at, valeur } : 5 minutes, l'écran des Opérations relit souvent
export async function lireAnalyseImmobilisations(aujourdhui = horloge().date, { enCache = false } = {}) {
  if (enCache && cache && cache.cle === aujourdhui && Date.now() - cache.at < 5 * 60000) return cache.valeur;
  await lireSitesConfig().catch(() => {});
  const debut = plage(aujourdhui, JOURS_POINTAGE_IMMOBILISATION);
  const debutLong = plage(aujourdhui, JOURS_PREUVES_TRAVAIL);
  const vide = () => [];
  const [parc, jours, registre] = await Promise.all([
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))),
    db().collection("pointage_jours").where("date", ">=", debut).where("date", "<=", aujourdhui).get().then((s) => s.docs.map((d) => d.data())),
    db().doc("mnt_config/parc").get().then((s) => fusionnerRegistre(s.data()?.fiches || {})).catch(() => []),
  ]);
  // 18/12/2026 : preuves de travail des camions « indisponibles » sur une fenêtre longue (pannes de longue durée)
  const enPanne = parc.filter((m) => !m.retire && estIndisponible(m.etat));
  const plaques = new Set();
  for (const m of enPanne) {
    const e = registre.find((x) => x.cle === m.cle || x.id === m.immat);
    for (const v of [m.immat, m.cle, e?.id, ...(e?.alias || [])]) if (v) plaques.add(String(v));
  }
  const paquets = [];
  const liste = [...plaques];
  for (let i = 0; i < liste.length; i += 30) paquets.push(liste.slice(i, i + 30));
  const moisListe = [];
  for (let d = debutLong.slice(0, 7); d <= aujourdhui.slice(0, 7);) { moisListe.push(d); const [a, m] = d.split("-").map(Number); d = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`; }
  const [joursVehicules, convois, clotures, bennages, lignesPlanning] = await Promise.all([
    Promise.all(paquets.map((p) => db().collection("pointage_jours").where("details.vehicule", "in", p).get().then((s) => s.docs.map((d) => d.data())).catch(vide)))
      .then((l) => l.flat().filter((j) => j.date >= debutLong && j.date <= aujourdhui)),
    db().collection("ops_convois").where("date", ">=", debutLong).get().then(docs).catch(vide),
    db().collection("pointage_clotures").where("date", ">=", debutLong).get().then(docs).catch(vide),
    db().collection("bennages").where("date", ">=", debutLong).get().then(docs).catch(vide),
    db().collection("planning_lignes").where("mois", "in", moisListe.slice(-10)).get().then(docs).catch(vide),
  ]);
  const preuves = preuvesTravail({ convois, clotures, bennages, lignesPlanning, aujourdhui });
  const retires = new Set(registre.filter((e) => e.retire).map((e) => e.cle));
  const { liste: immo, aVerifier } = analyseImmobilisations({ parc, jours, aujourdhui, retires, preuves, joursVehicules });
  // Qui intervient sur la panne et son détail (Mme SOULAMA, 21/12/2026)
  const ids = [...new Set([...immo, ...aVerifier].map((x) => x.panne).filter(Boolean))];
  const pannes = new Map((await Promise.all(ids.map((id) => db().doc(`entries/${id}`).get().then((d) => (d.exists ? [id, d.data()] : null)).catch(() => null)))).filter(Boolean));
  const avecPanne = (x) => {
    const e = x.panne ? pannes.get(x.panne) : null;
    if (!e) return x;
    const t = texteIntervention(e);
    const detail = detailsPanne(e).filter((l) => l.cle !== "constat").slice(0, 3).map((l) => `${l.libelle} : ${l.valeur}`).join(" · ");
    return { ...x, maintenancier: t.texte, aucunMaintenancier: t.aucun, detailPanne: detail, description: String(e.description || "").slice(0, 300), numero: e.ticket_numero || e.ot_numero || "" };
  };
  const site = (x) => ({ ...avecPanne(x), site: siteActuel(x.site) || x.site });
  const valeur = { liste: immo.map(site), aVerifier: aVerifier.map(site) };
  cache = { cle: aujourdhui, at: Date.now(), valeur };
  return valeur;
}
/** Après une remise en service, la liste doit être relue */
export const oublierImmobilisations = () => { cache = null; };
export const lireImmobilisations = async (aujourdhui) => (await lireAnalyseImmobilisations(aujourdhui)).liste;

/** Destinataires : { centraux: uids qui reçoivent tout, parSite: Map site → uids de la Maintenance du site } */
export async function destinatairesImmobilisation() {
  const [utilisateurs, cfgOps, affectations, planning] = await Promise.all([
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => u.actif !== false)),
    db().doc("ops_config/config").get().then((s) => fusionnerConfigOps(s.data())),
    db().collection("ops_affectations").where("type", "==", "personne").get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
    db().collection("planning").get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
  ]);
  const loic = new Set(LOIC.map(cleSansOrdre));
  const centraux = [
    ...utilisateurs.filter((u) => u.roleCaisse === "DG" || u.roleCaisse === "TECH" || u.roleMaintenance === "responsable" || loic.has(cleSansOrdre(u.nom))).map((u) => u.uid),
    ...(cfgOps.responsables || []).map((x) => x.uid), ...(cfgOps.maintenance || []).map((x) => x.uid),
  ];
  // Membres de la Maintenance du site : comptes Maintenance (saisie, responsable) affectés au site (Opérations), sinon entrée sur site (planning)
  const parSite = new Map();
  const ajouter = (site, uid) => { const s = siteActuel(site) || site; if (!s || !uid) return; if (!parSite.has(s)) parSite.set(s, new Set()); parSite.get(s).add(uid); };
  const membres = utilisateurs.filter((u) => ROLES_MAINTENANCE_SITE.includes(u.roleMaintenance));
  const parNom = new Map(membres.map((u) => [cleSansOrdre(u.nom), u.uid]));
  const vus = new Set();
  for (const a of affectations) {
    if (a.statut === "clos" || a.transit) continue;
    const uid = (a.uid && membres.some((m) => m.uid === a.uid)) ? a.uid : parNom.get(cleSansOrdre(a.nom));
    if (uid) { ajouter(a.contexte, uid); vus.add(uid); }
  }
  for (const f of planning) {
    if (f.retire || !f.site) continue;
    const uid = parNom.get(cleSansOrdre(f.nom));
    if (uid && !vus.has(uid)) ajouter(f.site, uid);
  }
  return { centraux: [...new Set(centraux.filter(Boolean))], parSite };
}

/** Envoie la synthèse : tout aux destinataires centraux, le site à la Maintenance du site */
export async function envoyerSynthese({ liste, aVerifier, aujourdhui = horloge().date, sauf = null } = {}) {
  if (!liste) ({ liste, aVerifier } = await lireAnalyseImmobilisations(aujourdhui));
  const l = liste;
  const av = aVerifier || [];
  const { centraux, parSite } = await destinatairesImmobilisation();
  const date = aujourdhui.split("-").reverse().join("/");
  const titre = (n) => (n ? `🛑 ${n} camion${n > 1 ? "s" : ""} immobilisé${n > 1 ? "s" : ""}` : "✅ Aucun camion immobilisé");
  let envoyes = 0;
  envoyes += await envoyer(centraux.filter((x) => x !== sauf), { titre: titre(l.length), corps: couperAuMot(`${date} — ${texteImmobilisations(l)}`, 1500), tag: `immobilisations-${aujourdhui}` });
  const deja = new Set(centraux);
  for (const [site, uids] of parSite) {
    const ici = l.filter((x) => (siteActuel(x.site) || x.site) === site);
    if (!ici.length) continue;
    const cible = [...uids].filter((x) => !deja.has(x) && x !== sauf);
    if (cible.length) envoyes += await envoyer(cible, { titre: `${titre(ici.length)} à ${site}`, corps: couperAuMot(`${date} — ${texteImmobilisations(ici)}`, 1500), tag: `immobilisations-${site}-${aujourdhui}` });
  }
  // États de la Maintenance à mettre à jour : en panne pour la Maintenance, mais pointés au travail depuis
  const titreAv = (n) => `🔧 ${n} état${n > 1 ? "s" : ""} de la Maintenance à mettre à jour`;
  const corpsAv = (x) => couperAuMot(`${date} — En panne à la Maintenance mais vus au travail depuis (pointage, convoi, clôture du superviseur, bennage ou planning du Drive) : ${texteAVerifier(x)}. Mettez l'état à jour dans Maintenance > Tableau.`, 1500);
  if (av.length) envoyes += await envoyer(centraux.filter((x) => x !== sauf), { titre: titreAv(av.length), corps: corpsAv(av), tag: `immo-verifier-${aujourdhui}` });
  for (const [site, uids] of parSite) {
    const ici = av.filter((x) => (siteActuel(x.site) || x.site) === site);
    const cible = [...uids].filter((x) => !deja.has(x) && x !== sauf);
    if (ici.length && cible.length) envoyes += await envoyer(cible, { titre: `${titreAv(ici.length)} à ${site}`, corps: corpsAv(ici), tag: `immo-verifier-${site}-${aujourdhui}` });
  }
  await db().doc("config/immobilisations").set({ dernierEnvoi: aujourdhui, at: Date.now(), nombre: l.length, aVerifier: av.length }, { merge: true });
  return { camions: l.length, aVerifier: av.length, envoyes };
}

// ---------------------------------------------------------------- Commandes
async function listerImmobilisations(request) {
  utilisateur(request);
  return { aujourdhui: horloge().date, ...(await lireAnalyseImmobilisations(undefined, { enCache: true })) };
}
async function envoyerImmobilisations(request) {
  const u = utilisateur(request);
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const ok = u.support || ["DG", "TECH", "RAF"].includes(u.c) || u.m === "responsable"
    || [...(cfgOps.responsables || []), ...(cfgOps.coordinateurs || []), ...(cfgOps.maintenance || [])].some((x) => x.uid === u.uid);
  if (!ok) refus("Réservé à la Direction, aux responsables des Opérations et de la Maintenance.", "permission-denied");
  return envoyerSynthese({});
}
export const COMMANDES_IMMOBILISATIONS = { listerImmobilisations, envoyerImmobilisations };

/** Chaque jour à partir de 7 h ; la première fois, dès la mise en service */
export async function tournerImmobilisations(maintenant = Date.now()) {
  const { date, minutes } = horloge(maintenant);
  const etat = (await db().doc("config/immobilisations").get()).data() || {};
  if (etat.dernierEnvoi === date) return { deja: true };
  if (etat.dernierEnvoi && minutes < 7 * 60) return { tot: true };
  return envoyerSynthese({ aujourdhui: date });
}
export const immobilisationsQuotidiennes = onSchedule({ schedule: "every 60 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerImmobilisations();
});

/** Matin « sans camion : Camion en panne » : la liste est recalculée et le camion du chauffeur signalé tout de suite */
export const onPointageCamionEnPanne = onDocumentWritten({ document: "pointage_jours/{id}", region: "europe-west1" }, async (event) => {
  const avant = event.data?.before?.data();
  const apres = event.data?.after?.data();
  const enPanne = (j) => j && j.situation === "sans_camion" && j.details?.motif === MOTIF_PANNE && ["declaree", "validee"].includes(j.etat);
  if (!enPanne(apres) || enPanne(avant)) return;
  const l = await lireImmobilisations(apres.date);
  const x = l.find((i) => i.chauffeur === apres.nom && i.sources.includes("pointage"));
  const { centraux, parSite } = await destinatairesImmobilisation();
  const site = siteActuel(apres.site) || apres.site || "";
  const corps = x ? `${x.immat} (${x.site || site}) : ${x.jours} j · ${x.cause} · chauffeur ${apres.nom}` : `${apres.nom} (${site}) déclare son camion en panne ce matin.`;
  await envoyer([...centraux, ...(parSite.get(site) || [])], { titre: `🛑 Camion en panne signalé au pointage${x ? ` : ${x.immat}` : ""}`, corps: couperAuMot(corps, 600), tag: `immo-pointage-${event.params.id}` });
});
