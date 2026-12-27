// =============================================================
// Notifications du service HSE (demande de Mme SOULAMA du 21/12/2026 : « toutes, à tous les comptes HSE, et signalez
// les chauffeurs qui ne font pas le rapport »). Logique : functions/shared/hse/alertes.js.
//
//   onEntreeAlerteHse      (entries)        accident / incident, incident pneu → tout de suite
//   onPointageAlerteHse    (pointage_jours) malade sur site, jour puis nuit, reprise après un test d'alcool positif ou refusé
//   alerteHse(…)           appelée par : camion bloqué qu'on essaie d'utiliser, arrivée sur un site, incident en convoi
//   alertesHseQuotidiennes (7 h 40)         chauffeurs sans rapport du soir, défaut répété 3 jours, papiers expirés sur un
//                                           camion au travail, ÉPI sous le seuil, pièces qui expirent, pas de quart d'heure
//                                           sécurité depuis 7 jours (une même ligne rappelée au plus une fois par semaine)
// Fatigue (fin de rotation, 20 et 22 jours sans repos) : les alertes existantes du pointage vont aussi au HSE.
// État : config/alertesHse { jour, envoyes { clé : date } }, hse_alertes/{clé} (une alerte « au moment » une seule fois).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { journaliser } from "./journal-notifications.js";
import { couperAuMot } from "./shared/texte.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { echeancesBrutes } from "./shared/rapports/maintenance.js";
import { siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import {
  uidsHseDe, messageAccident, messageIncidentPneu, messageMalade, messageDoubleService, messageApresAlcool, controleAlcoolRecent,
  defautsRepetes, chauffeursSansRapport, sitesSansCauserie, stocksSousSeuil, piecesHse, aSignaler, messagesDuMatin, decaler,
  SITUATIONS_TRAVAIL_HSE, JOURS_APRES_ALCOOL, JOURS_SANS_CAUSERIE, JOURS_DEFAUT_REPETE,
} from "./shared/hse/alertes.js";

const db = () => getFirestore();
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
const aujourdhui = (now = Date.now()) => new Date(now).toISOString().slice(0, 10); // Abidjan = UTC
const horsSite = (site) => !site || /^(Siège LS|Hors site)$/i.test(String(site).trim());

/** Tous les comptes HSE actifs */
export async function lireUidsHse() {
  const [users, cfg] = await Promise.all([
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ uid: d.id, ...d.data() }))),
    db().doc("ops_config/config").get().then((d) => fusionnerConfigOps(d.data())),
  ]);
  return uidsHseDe(users, cfg);
}

async function envoyer(uids, message) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { url: "/?module=hse", ...message, corps: couperAuMot(message.corps, 400) };
  await journaliser(liste, msg, "hse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url: msg.url, tag: msg.tag || "hse", ...(msg.urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/**
 * Alerte à tous les comptes HSE. Avec `cle`, une seule fois (hse_alertes/{clé}) : renvoie false si déjà envoyée.
 * Jamais bloquant pour l'appelant (les erreurs sont seulement notées).
 */
export async function alerteHse(message, { cle = "" } = {}) {
  try {
    if (cle) {
      const ref = db().doc(`hse_alertes/${String(cle).replace(/[/]/g, "_").slice(0, 400)}`);
      try { await ref.create({ titre: message.titre, at: Date.now() }); } catch { return false; }
    }
    await envoyer(await lireUidsHse(), { tag: cle ? `hse-${cle}` : "hse", ...message });
    return true;
  } catch (e) {
    console.error("Alerte HSE :", e.message);
    return false;
  }
}

// ---------------------------------------------------------------- au moment
const jourDeTs = (ts) => {
  const t = ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : ts?.seconds ? ts.seconds * 1000 : Date.parse(ts || "");
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : aujourdhui();
};

export async function traiterEntreeHse(id, e) {
  if (!e || e.doublon_de || e.reprise) return false;
  if (e.type === "accident") return alerteHse({ ...messageAccident(e), url: "/?module=hse&vue=tableau" }, { cle: `accident_${id}` });
  if (e.type === "incident_pneu") return alerteHse({ ...messageIncidentPneu(e), url: "/?module=hse&vue=tableau" }, { cle: `pneu_${id}` });
  return false;
}
export const onEntreeAlerteHse = onDocumentWritten({ document: "entries/{id}", region: "europe-west1" }, async (event) => {
  if (event.data?.before?.exists) return; // seulement à la création
  await traiterEntreeHse(event.params.id, event.data?.after?.data());
});

const auTravail = (x) => x && x.etat !== "retournee" && SITUATIONS_TRAVAIL_HSE.includes(x.situation);
export async function traiterPointageHse(avant, apres) {
  if (!apres?.date) return [];
  await lireSitesConfig().catch(() => {});
  const site = siteActuel(apres.site || "") || apres.site || "";
  const faits = [];
  const nom = apres.nom || "";
  // Malade sur un site (pas au siège ni hors site)
  if (apres.situation === "malade" && avant?.situation !== "malade" && !horsSite(site)) {
    if (await alerteHse({ ...messageMalade({ nom, site, date: apres.date }) }, { cle: `malade_${apres.date}_${apres.cle}` })) faits.push("malade");
  }
  // Jour puis nuit le même jour (second service des porte-chars)
  if (apres.second && !avant?.second) {
    if (await alerteHse({ ...messageDoubleService({ nom, site, date: apres.date }) }, { cle: `double_${apres.date}_${apres.cle}` })) faits.push("double");
  }
  // Reprise du travail dans les 3 jours qui suivent un contrôle d'alcool positif ou un refus du test
  if (auTravail(apres) && !(auTravail(avant) && avant.situation === apres.situation)) {
    const rapports = (await db().collection("hse_rapports").where("date", ">=", decaler(apres.date, -JOURS_APRES_ALCOOL)).get())
      .docs.map((d) => d.data()).filter((r) => r.date < apres.date);
    const controle = controleAlcoolRecent({ rapports, nom, date: apres.date });
    if (controle && await alerteHse({ ...messageApresAlcool({ nom, site, date: apres.date, controle }) }, { cle: `alcool_${apres.date}_${apres.cle}` })) faits.push("alcool");
  }
  return faits;
}
export const onPointageAlerteHse = onDocumentWritten({ document: "pointage_jours/{id}", region: "europe-west1" }, async (event) => {
  const apres = event.data?.after?.data();
  if (!apres) return;
  await traiterPointageHse(event.data?.before?.data() || null, apres).catch((e) => console.error("Alerte HSE pointage :", e.message));
});

// ---------------------------------------------------------------- le matin
const tous = (q) => q.get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));

export async function tournerAlertesHse(now = Date.now(), { forcer = false } = {}) {
  const date = aujourdhui(now);
  const veille = decaler(date, -1);
  const etatRef = db().doc("config/alertesHse");
  const etat = (await etatRef.get()).data() || {};
  if (etat.jour === date && !forcer) return { deja: true };
  await lireSitesConfig().catch(() => {});
  const site = (s) => siteActuel(s || "") || s || "";
  const [jVeille, securite, rapports, stocks, documents, salaries, entries, deposes, regDoc] = await Promise.all([
    tous(db().collection("pointage_jours").where("date", "==", veille)),
    tous(db().collection("pointage_securite").where("date", ">=", decaler(veille, -JOURS_DEFAUT_REPETE))),
    tous(db().collection("hse_rapports").where("date", ">=", decaler(veille, -(JOURS_SANS_CAUSERIE + 1)))),
    tous(db().collection("hse_stocks")).catch(() => []),
    tous(db().collection("rh_documents").where("type", "in", ["permis", "habilitation", "aptitude"])).catch(() => []),
    tous(db().collection("rh_salaries")).catch(() => []),
    tous(db().collection("entries").where("type", "==", "document_admin")).catch(() => []),
    tous(db().collection("flotte_documents")).catch(() => []),
    db().doc("mnt_config/parc").get().then((d) => d.data() || {}).catch(() => ({})),
  ]);
  const journees = jVeille.map((j) => ({ ...j, site: site(j.site) }));

  // Camions au travail hier (pointage avec camion, changement de camion, second service)
  const vehicules = new Set();
  for (const j of journees) {
    if (j.etat === "retournee") continue;
    if (j.situation === "en_fonction_camion" && j.details?.vehicule) vehicules.add(j.details.vehicule);
    if (j.soir?.changement?.vehicule) vehicules.add(j.soir.changement.vehicule);
    if (j.second?.situation === "en_fonction_camion" && j.second.details?.vehicule) vehicules.add(j.second.details.vehicule);
  }
  const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const auTravailHier = new Set([...vehicules].map(norm));
  const registre = fusionnerRegistre(regDoc.fiches || {}).filter((e) => !e.retire);
  const enginsAuTravail = registre.filter((e) => [e.id, ...(e.alias || [])].some((x) => auTravailHier.has(norm(x))));
  const papiers = echeancesBrutes({ registre: enginsAuTravail, entries, deposes, aujourdhui: date, jours: 0 })
    .filter((p) => p.expire).map((p) => ({ ...p, cle: `papier|${p.engin}|${p.doc}|${p.date}` }));

  const envoyes = { ...(etat.envoyes || {}) };
  const listes = {
    date, veille,
    sansRapport: chauffeursSansRapport(journees),
    defauts: defautsRepetes(securite.map((d) => ({ ...d, site: site(d.site) })), veille),
    papiers: aSignaler(papiers, envoyes, date),
    stocks: aSignaler(stocksSousSeuil(stocks.map((s) => ({ ...s, site: site(s.site) }))), envoyes, date),
    pieces: aSignaler(piecesHse({ documents, salaries: new Map(salaries.map((s) => [s.id, s])), date }), envoyes, date),
    causeries: aSignaler(sitesSansCauserie({
      rapports: rapports.map((r) => ({ ...r, site: site(r.site) })), date: veille,
      sitesActifs: journees.filter((j) => j.etat !== "retournee" && SITUATIONS_TRAVAIL_HSE.includes(j.situation)).map((j) => j.site),
    }).map((c) => ({ ...c, cle: `causerie|${c.site}` })), envoyes, date),
  };
  const messages = messagesDuMatin(listes);
  const uids = messages.length ? await lireUidsHse() : [];
  for (const m of messages) await envoyer(uids, { titre: m.titre, corps: m.corps, tag: m.tag, url: "/?module=hse&vue=tableau" });
  for (const k of ["papiers", "stocks", "pieces", "causeries"]) for (const x of listes[k]) envoyes[x.cle] = date;
  for (const k of Object.keys(envoyes)) if (envoyes[k] < decaler(date, -60)) delete envoyes[k];
  await etatRef.set({ jour: date, envoyes, majLe: now, dernier: Object.fromEntries(messages.map((m) => [m.cle, m.titre])) });
  return { messages: messages.length, destinataires: uids.length, listes };
}
export const alertesHseQuotidiennes = onSchedule(
  { schedule: "40 7 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300, memory: "512MiB" },
  async () => { const r = await tournerAlertesHse(); if (r.messages) console.log("Alertes HSE du matin :", r.messages); }
);
