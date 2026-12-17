// =============================================================
// Contrôle des sites (Mme SOULAMA, 17/12/2026) — serveur. Logique : shared/controles.
// « Envoyez une notification urgente ce jour avec questionnaire à Fatima, Ibrahim et James et aux superviseurs afin de
// confirmer et faire un comparatif de chaque donnée des sites : personnel et flotte. »
//   lancerControleSites      Direction / support : photographie de chaque site (personnel, camions et engins), invités
//                            (RH, coordinateur, responsable des opérations, superviseurs), notification urgente
//   controleSites            le questionnaire (sites, lignes d'un site, ma réponse)
//   repondreControleSite     réponse d'un invité pour un site (toutes les lignes ; versions gardées)
//   comparatifControleSites  application et réponses côte à côte, écarts (Direction, support, les trois responsables)
//   relancerControleSites    Direction / support : rappel urgent à ceux qui n'ont pas répondu
// Collections lues et écrites par les commandes seulement (aucune règle à publier) : controles_sites,
// controles_instantanes, controles_reponses. Noms des responsables côté serveur seulement.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { indicateursAccueilOps } from "./shared/operations/indicateurs-accueil.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { horloge } from "./shared/pointage/index.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import {
  instantaneSites, nettoyerReponse, sansReponse, MESSAGE_INCOMPLET, comparerSite, fusionnerInstantanes, sitesDeLInvite,
  messageControle, cleSiteControle, ECHEANCE_CONTROLE,
} from "./shared/controles/index.js";
import { lireSitesConfig } from "./parametres.js";
import { lireCamionsJour } from "./clotures.js";
import { lireImmobilisations } from "./immobilisations.js";
import { journaliser } from "./journal-notifications.js";
import { siteActuel } from "./shared/sites.js";

const db = () => getFirestore();
class ErreurControle extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurControle(code, m); };
const lire = (ref) => ref.get().then((d) => d.data() || {}).catch(() => ({}));

// Responsables nommés par Mme SOULAMA (17/12/2026)
const NOMMES = [
  { nom: "YTE FATIMAH KPILE", qui: "rh" },
  { nom: "TRAORE IBRAHIMA", qui: "coordinateur" },
  { nom: "KAMARA JAMES IBRAHIM", qui: "responsable" },
];
export const MESSAGE_CONTROLE_RESERVE = "Ce questionnaire est réservé aux personnes invitées (RH, coordinateur, responsable des opérations, superviseurs) et à la Direction.";

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, support: t.t === true };
}
const estDirection = (u) => u.support || u.roleCaisse === "DG";

/** Ce que l'application sait de chaque site ce jour-là */
export async function donneesSites(date) {
  await lireSitesConfig().catch(() => {});
  const aujourdhui = horloge().date;
  const [jours, convois, actives, parc, planning, camionsJour, immobilisations] = await Promise.all([
    db().collection("pointage_jours").where("date", "==", date).get().then((s) => s.docs.map((d) => d.data())),
    db().collection("ops_convois").where("date", "==", date).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    db().collection("ops_affectations").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    db().collection("mnt_parc").get().then((s) => s.docs.map((d) => ({ cle: d.id, ...d.data() }))).catch(() => []),
    db().collection("planning").get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
    lireCamionsJour(date).catch(() => null),
    date === aujourdhui ? lireImmobilisations(aujourdhui).catch(() => null) : Promise.resolve([]),
  ]);
  const r = indicateursAccueilOps({ site: "", date, aujourdhui, actives: actives.filter((a) => a.type === "vehicule"), personnes: [], jours, parc, convois, alertes: [], immobilisations, camionsJour });
  return instantaneSites({
    personnes: r.surplace.lignes, vehicules: r.vehicules.lignes,
    affectations: actives.filter((a) => a.statut !== "clos"),
    planning, parc: parc.map((m) => ({ ...m, immat: m.immat || m.cle })),
  });
}

/** Personnes invitées : les trois responsables nommés et les superviseurs, avec leurs sites proposés */
export async function invitesControle(date) {
  const [users, cfgOpsBrut, cfgPointage, jours] = await Promise.all([
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => ({ uid: d.id, ...d.data() }))),
    lire(db().doc("ops_config/config")), lire(db().doc("pointage_config/config")),
    db().collection("pointage_jours").where("date", "==", date).get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
  ]);
  const cfgOps = fusionnerConfigOps(cfgOpsBrut);
  const actifs = users.filter((x) => x.actif !== false);
  const parNom = new Map(actifs.map((x) => [cleSansOrdre(x.nom), x]));
  const invites = new Map();
  for (const n of NOMMES) {
    const x = parNom.get(cleSansOrdre(n.nom));
    if (x) invites.set(x.uid, { uid: x.uid, nom: x.nom, qui: n.qui, sites: [] });
  }
  const supUids = new Set([
    ...(cfgOps.superviseurs || []).map((x) => x.uid),
    ...Object.values(cfgPointage.validateursSites || {}).flat().map((x) => x?.uid),
    ...Object.values(cfgPointage.suppleantsSites || {}).flat().map((x) => x?.uid),
  ].filter(Boolean));
  const siteDuJour = new Map(jours.filter((j) => j.uid && j.etat !== "retournee").map((j) => [j.uid, siteActuel(j.site || "") || j.site || ""]));
  for (const uid of supUids) {
    if (invites.has(uid)) continue;
    const x = actifs.find((y) => y.uid === uid);
    if (!x) continue;
    invites.set(uid, { uid, nom: x.nom, qui: "superviseur", sites: sitesDeLInvite({ uid, cfgPointage, cfgOps, siteDuJour: siteDuJour.get(uid) || "" }) });
  }
  return [...invites.values()].sort((a, b) => a.qui.localeCompare(b.qui) || String(a.nom).localeCompare(String(b.nom)));
}

const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message, url) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url }, "controle");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url, tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "43200" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

async function campagneDe(id) {
  if (id) {
    const s = await db().doc(`controles_sites/${String(id).slice(0, 40)}`).get();
    if (!s.exists) refus("Contrôle introuvable.", "not-found");
    return { id: s.id, ...s.data() };
  }
  const s = await db().collection("controles_sites").get();
  const toutes = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0));
  return toutes[0] || null;
}
const reponsesDe = (id) => db().collection("controles_reponses").where("campagne", "==", id).get().then((s) => s.docs.map((d) => d.data()));
const peutComparer = (u, c) => estDirection(u) || (c?.invites || []).some((x) => x.uid === u.uid && x.qui !== "superviseur");
const monInvitation = (u, c) => (c?.invites || []).find((x) => x.uid === u.uid) || null;

async function lancerControleSites(request) {
  const u = utilisateur(request);
  if (!estDirection(u)) refus("Seule la Direction lance le contrôle des sites.", "permission-denied");
  const { date } = horloge();
  const v = request.data || {};
  const existant = await db().doc(`controles_sites/CS-${date}`).get();
  if (existant.exists && !v.nouveau) return { id: existant.id, deja: true, invites: (existant.data().invites || []).length };
  let id = `CS-${date}`;
  for (let n = 2; (await db().doc(`controles_sites/${id}`).get()).exists; n++) id = `CS-${date}-${n}`;
  const echeance = /^\d{2}:\d{2}$/.test(String(v.echeance || "")) ? v.echeance : ECHEANCE_CONTROLE;
  const [instantanes, invites] = await Promise.all([donneesSites(date), invitesControle(date)]);
  const sites = Object.keys(instantanes);
  await Promise.all(sites.map((s) => db().doc(`controles_instantanes/${id}__${cleSiteControle(s)}`).set({ campagne: id, ...instantanes[s] })));
  await db().doc(`controles_sites/${id}`).set({
    id, date, echeance, at: Date.now(), lancePar: { uid: u.uid, nom: u.nom || "Direction" }, invites, sites,
    compte: Object.fromEntries(sites.map((s) => [s, { personnes: instantanes[s].personnes.length, vehicules: instantanes[s].vehicules.length }])),
  });
  let envoyes = 0;
  for (const i of invites) envoyes += await prevenir([i.uid], messageControle({ sites: i.sites, echeance }), `/?module=controle&id=${id}`);
  return { id, invites: invites.length, envoyes, sites: sites.length };
}

async function controleSites(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const c = await campagneDe(v.id);
  if (!c) return { campagne: null, peutLancer: estDirection(u) };
  const moi = monInvitation(u, c);
  if (!moi && !peutComparer(u, c)) refus(MESSAGE_CONTROLE_RESERVE, "permission-denied");
  const reponses = await reponsesDe(c.id);
  const sites = (c.sites || []).map((s) => ({ site: s, ...(c.compte?.[s] || {}), reponses: reponses.filter((r) => r.site === s).length,
    moi: reponses.some((r) => r.site === s && r.uid === u.uid), propose: !!moi && (!moi.sites?.length || moi.sites.includes(s)) }));
  const res = {
    campagne: { id: c.id, date: c.date, echeance: c.echeance, at: c.at, lancePar: c.lancePar?.nom || "", invites: (c.invites || []).length,
      repondu: new Set(reponses.map((r) => r.uid)).size },
    moi: moi ? { qui: moi.qui, sites: moi.sites || [] } : null, sites, peutComparer: peutComparer(u, c), peutLancer: estDirection(u),
  };
  if (v.site) {
    const s = (c.sites || []).find((x) => x === v.site);
    if (!s) refus("Site introuvable dans ce contrôle.", "not-found");
    const inst = (await db().doc(`controles_instantanes/${c.id}__${cleSiteControle(s)}`).get()).data() || { site: s, personnes: [], vehicules: [] };
    const r = reponses.find((x) => x.site === s && x.uid === u.uid) || null;
    res.site = { site: s, personnes: inst.personnes || [], vehicules: inst.vehicules || [], reponse: r ? { personnes: r.personnes, vehicules: r.vehicules, ajoutsPersonnes: r.ajoutsPersonnes, ajoutsVehicules: r.ajoutsVehicules, obs: r.obs, at: r.at } : null };
  }
  return res;
}

async function repondreControleSite(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const c = await campagneDe(v.id);
  if (!c) refus("Aucun contrôle en cours.", "not-found");
  const moi = monInvitation(u, c);
  if (!moi && !estDirection(u)) refus(MESSAGE_CONTROLE_RESERVE, "permission-denied");
  const s = (c.sites || []).find((x) => x === v.site);
  if (!s) refus("Site introuvable dans ce contrôle.", "not-found");
  const inst = (await db().doc(`controles_instantanes/${c.id}__${cleSiteControle(s)}`).get()).data() || {};
  const r = nettoyerReponse(inst, v.reponse || {});
  const manque = sansReponse(inst, r);
  if (manque.length) refus(MESSAGE_INCOMPLET(manque.length));
  const ref = db().doc(`controles_reponses/${c.id}__${cleSiteControle(s)}__${u.uid}`);
  const avant = (await ref.get()).data();
  const at = Date.now();
  await ref.set({ campagne: c.id, site: s, uid: u.uid, nom: u.nom || "", qui: moi?.qui || "direction", ...r, at,
    versions: [...(avant?.versions || []), ...(avant ? [{ at: avant.at, personnes: avant.personnes, vehicules: avant.vehicules, ajoutsPersonnes: avant.ajoutsPersonnes, ajoutsVehicules: avant.ajoutsVehicules, obs: avant.obs }] : [])].slice(-10) });
  return { ok: true, site: s, at };
}

async function comparatifControleSites(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const c = await campagneDe(v.id);
  if (!c) refus("Aucun contrôle en cours.", "not-found");
  if (!peutComparer(u, c)) refus("Le comparatif est réservé à la Direction, à la RH, au coordinateur et au responsable des opérations.", "permission-denied");
  const [reponses, frais, instants] = await Promise.all([
    reponsesDe(c.id),
    c.date === horloge().date ? donneesSites(c.date) : Promise.resolve({}),
    db().collection("controles_instantanes").where("campagne", "==", c.id).get().then((s) => new Map(s.docs.map((d) => [d.data().site, d.data()]))),
  ]);
  const sites = [...new Set([...(c.sites || []), ...Object.keys(frais)])].sort((a, b) => a.localeCompare(b));
  const resumes = [];
  let detail = null;
  for (const s of sites) {
    const inst = frais[s] ? fusionnerInstantanes(instants.get(s), frais[s]) : instants.get(s) || { site: s, personnes: [], vehicules: [] };
    const reps = reponses.filter((r) => r.site === s);
    const cmp = comparerSite(inst, reps);
    resumes.push({ site: s, repondants: reps.map((r) => ({ nom: r.nom, qui: r.qui, at: r.at })),
      personnes: { total: cmp.personnes.total, accord: cmp.personnes.accord, ecarts: cmp.personnes.ecarts, sansReponse: cmp.personnes.sansReponse },
      vehicules: { total: cmp.vehicules.total, accord: cmp.vehicules.accord, ecarts: cmp.vehicules.ecarts, sansReponse: cmp.vehicules.sansReponse } });
    if (v.site === s || v.tout) {
      detail = detail || {};
      detail[s] = { ...cmp, obs: reps.filter((r) => r.obs).map((r) => ({ nom: r.nom, obs: r.obs })) };
    }
  }
  const repondus = new Set(reponses.map((r) => r.uid));
  return {
    campagne: { id: c.id, date: c.date, echeance: c.echeance },
    sites: resumes, detail,
    sansReponse: (c.invites || []).filter((i) => !repondus.has(i.uid)).map((i) => ({ nom: i.nom, qui: i.qui, sites: i.sites || [] })),
    frais: c.date === horloge().date,
  };
}

async function relancerControleSites(request) {
  const u = utilisateur(request);
  if (!estDirection(u)) refus("Seule la Direction relance le contrôle des sites.", "permission-denied");
  const c = await campagneDe((request.data || {}).id);
  if (!c) refus("Aucun contrôle en cours.", "not-found");
  const repondus = new Set((await reponsesDe(c.id)).map((r) => r.uid));
  const cibles = (c.invites || []).filter((i) => !repondus.has(i.uid));
  let envoyes = 0;
  for (const i of cibles) envoyes += await prevenir([i.uid], messageControle({ sites: i.sites, echeance: c.echeance, relance: true }), `/?module=controle&id=${c.id}`);
  await db().doc(`controles_sites/${c.id}`).set({ relances: [...(c.relances || []), { at: Date.now(), par: u.nom || "", nombre: cibles.length }] }, { merge: true });
  return { relances: cibles.length, envoyes, noms: cibles.map((i) => i.nom) };
}

export const COMMANDES_CONTROLES = { lancerControleSites, controleSites, repondreControleSite, comparatifControleSites, relancerControleSites };
