// =============================================================
// Gestion des chauffeurs (Mme SOULAMA, 29/12/2026) : retrait d'urgence (transport « Départ en repos » transmis à la
// Caisse), échange de postes (camions, sites, jour et nuit), rotation (rappel d'un chauffeur en repos, transport
// « Départ sur site » transmis à la Caisse) et alertes RH (planificateur `alertesChauffeursRH`).
// Logique : functions/shared/chauffeurs/gestion.js. Collections : chauffeurs_mouvements (historique),
// chauffeurs_attributions/{clé} (camion et service attribués par un échange), config/alertesChauffeurs (envois).
// Tout passe par ces commandes : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  peutGererChauffeurs, estChauffeurPersonnel, clePersonneC, controlerRetrait, demandeRetrait, messageRetrait,
  controlerRappel, demandeRappel, messageRappel, controlerEchange, apresEchange, echangerCases, messageEchange, texteEchange,
  situationChauffeur, journeesParPersonne, horsSiteTropLongtemps, sansCamionConsecutif, periodeBilan, bilan22,
  messageHorsSite, messageSansCamion, messageBilan22, libelleMotifRetrait, CHAMPS_ECHANGE, chauffeursEnRepos, joursSansCamion,
} from "./shared/chauffeurs/gestion.js";
import { fusionnerConfigOps, accesOps } from "./shared/operations/index.js";
import { estResponsableNomme } from "./shared/pointage/index.js";
import { indexRotations, joursDeRepos, joursTravaillesMois, JOURS_REPOS_PRIORITE } from "./shared/pointage/rotation.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { joursDesLignes, lignesParMois } from "./shared/planning/grille.js";
import { waveConnu } from "./shared/rations/index.js";
import { executantParDefaut } from "./shared/terrain.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { journaliser } from "./journal-notifications.js";

const db = () => getFirestore();
const refus = (m, code = "failed-precondition") => { throw new HttpsError(code, m); };
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (date, n) => jourIso(Date.parse(`${date}T12:00:00Z`) + n * 864e5);
const idDe = (nom) => clePersonneC(nom).replace(/[^A-Z0-9_]/gi, "_").slice(0, 120) || "personne";
const signature = (u) => ({ uid: u.uid, nom: u.nom });

async function utilisateur(request) {
  if (!request.auth?.uid) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || "", c: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}
async function contexte() {
  const [ops, pt, rh] = await Promise.all([db().doc("ops_config/config").get(), db().doc("pointage_config/config").get(), db().doc("rh_config/config").get()]);
  return { cfgOps: fusionnerConfigOps(ops.data()), rhUids: [...new Set([...(pt.data()?.rhUids || []), ...(rh.data()?.habiliteUids || [])])] };
}
async function droits(u) {
  const ctx = await contexte();
  return { ...ctx, gere: peutGererChauffeurs(u, { ...ctx, rhNomme: estResponsableNomme(u.nom) }) };
}
async function exigerGestion(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  if (!d.gere) refus("Réservé aux superviseurs, au coordinateur, aux responsables des opérations, à la RH et à la Direction.", "permission-denied");
  return { u, ...d };
}

/** Chauffeurs de la liste du personnel, sans les agents de suivi des convois (Opérations > Paramètres) */
const chauffeursDe = (personnel, cfgOps) => personnel.filter((p) => estChauffeurPersonnel(p, { agentsSuivi: cfgOps?.agentsSuivi }));

async function lirePersonnel() {
  return ((await db().doc("caisse_config/personnel").get()).data()?.personnel || []).filter((p) => p?.nom);
}
async function lireComptes() {
  return (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
}
/** Journées de pointage d'une période (champs utiles seulement : mémoire du serveur) */
async function lireJournees(depuis, au) {
  const q = db().collection("pointage_jours").where("date", ">=", depuis).where("date", "<=", au);
  const s = await (q.select ? q.select("nom", "cle", "date", "etat", "situation", "site", "service", "fonction", "uid", "details.vehicule", "details.motif", "soir.changement.vehicule") : q).get();
  return s.docs.map((d) => d.data());
}
async function lireAttributions() {
  const m = new Map();
  for (const d of (await db().collection("chauffeurs_attributions").get()).docs) m.set(clePersonneC(d.data().nom), d.data());
  return m;
}
async function lireAffectations() {
  const m = new Map();
  const s = await db().collection("ops_affectations").where("statut", "==", "actif").get();
  for (const d of s.docs) { const a = d.data(); if (a.type === "personne" && !a.transit && a.contexte !== "Hors site") m.set(clePersonneC(a.nom), a.contexte); }
  return m;
}

/** Notification (urgente au besoin) avec trace dans « Mes notifications » */
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function notifier(uids, message, { urgent = false, module = "operations" } = {}) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const m = { ...message, corps: couperAuMot(message.corps, 900), url: message.url || "/?module=operations&gestion=1" };
  await journaliser(liste, m, module);
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: m.titre, corps: couperAuMot(m.corps, 300), url: m.url, tag: m.tag || "chauffeurs", ...(urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
const uidDuNom = (comptes, nom) => comptes.find((x) => cleSansOrdre(x.nom) === cleSansOrdre(nom))?.uid || null;
const superviseursDe = (cfgOps, sites) => cfgOps.superviseurs.filter((x) => sites.some((s) => s && (x.sites || []).includes(s))).map((x) => x.uid);
const rhDe = (ctx, comptes) => [...ctx.rhUids, ...comptes.filter((x) => estResponsableNomme(x.nom)).map((x) => x.uid)];

/** Wave : le numéro confirmé par la personne passe avant tout (règle de la Caisse) */
async function waveDe(nom, saisi) {
  try {
    const { lireAnnuaireWaves } = await import("./rations.js");
    const annuaire = await lireAnnuaireWaves();
    const confirme = annuaire.confirmes?.get(cleSansOrdre(nom));
    return { wave: confirme || String(saisi || "").replace(/\D/g, "") || waveConnu(annuaire, nom), confirme: !!confirme, annuaire };
  } catch { return { wave: String(saisi || "").replace(/\D/g, ""), confirme: false, annuaire: null }; }
}
async function creerTransport(u, v) {
  const { creerDemandeAvec } = await import("./caisse.js");
  const executant = executantParDefaut(await lireComptes());
  if (!executant) refus("Aucune personne de la caisse n'est habilitée à payer pour l'instant : le transport ne peut pas être transmis.");
  const caisse = { uid: u.uid, nom: u.nom, roles: [u.c || "SUP"], support: u.support };
  return creerDemandeAvec(caisse, { v: { ...v, executant: executant.uid, executantNom: executant.nom }, photos: [], urgence: true });
}

// ---------------------------------------------------------------- Écran : chauffeurs et leur situation
async function gestionChauffeurs(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  const lecture = d.gere || u.c === "RAF";
  if (!lecture) refus("Réservé aux superviseurs, au coordinateur, aux responsables des opérations, à la RH et à la Direction.", "permission-denied");
  const aujourdhui = jourIso(Date.now());
  const { lireTrajets, lireProlongations } = await import("./rotations.js");
  const [personnel, journees, attributions, affectations, trajets, prolongations, annuaire, mouvements] = await Promise.all([
    lirePersonnel(), lireJournees(plus(aujourdhui, -75), aujourdhui), lireAttributions(), lireAffectations(), lireTrajets(), lireProlongations({ depuis: plus(aujourdhui, -75) }),
    import("./rations.js").then((m) => m.lireAnnuaireWaves()).catch(() => null),
    db().collection("chauffeurs_mouvements").orderBy("at", "desc").limit(40).get(),
  ]);
  const index = indexRotations(journees, trajets, prolongations);
  const parPersonne = journeesParPersonne(journees);
  const chauffeurs = chauffeursDe(personnel, d.cfgOps).map((p) => {
    const k = clePersonneC(p.nom);
    const sit = situationChauffeur(parPersonne.get(k) || [], { aujourdhui, attribution: attributions.get(k), affectation: affectations.get(k) || "" });
    const x = index.get(k);
    const repos = joursDeRepos(x, aujourdhui);
    return {
      nom: p.nom, cle: k, poste: p.poste || "", categorie: p.categorie || "", telephone: p.telephone || "",
      ...sit, site: siteActuel(sit.site || p.site || ""),
      enRepos: repos.enRepos, joursRepos: repos.jours, reposDepuis: repos.depuis, prioritaire: repos.enRepos && repos.jours >= JOURS_REPOS_PRIORITE,
      joursTravailles: joursTravaillesMois(x, aujourdhui), wave: annuaire ? waveConnu(annuaire, p.nom) : (p.wave || ""),
      waveConfirme: !!annuaire?.confirmes?.get(cleSansOrdre(p.nom)),
    };
  }).sort((a, b) => a.nom.localeCompare(b.nom));
  return { aujourdhui, peut: d.gere, chauffeurs, mouvements: mouvements.docs.map((x) => ({ id: x.id, ...x.data() })) };
}

// ---------------------------------------------------------------- Chauffeurs en repos (tous sites) et jours sans camion
// Accueil des Opérations (Mme SOULAMA, 29/12/2026) : onglet replié « Chauffeurs en repos » avec le dernier site de chacun ;
// dans la liste du site, « sans camion depuis N jours ».
async function lireCasesPlanning(mois) {
  const s = await db().collection("planning_lignes").where("mois", "in", mois).get();
  const m = new Map();
  for (const d of s.docs) {
    const l = d.data();
    if (!l?.nom) continue;
    const k = clePersonneC(l.nom);
    m.set(k, { ...(m.get(k) || {}), ...joursDesLignes([l]) });
  }
  return m;
}
async function chauffeursRepos(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  if (!d.gere && !accesOps(u, d.cfgOps) && !d.rhUids.includes(u.uid)) refus("Réservé aux Opérations, à la RH et à la Direction.", "permission-denied");
  const auj = jourIso(Date.now());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(request.data?.date || "") && request.data.date <= auj ? request.data.date : auj;
  const moisPrec = plus(`${date.slice(0, 7)}-01`, -1).slice(0, 7);
  const { lireTrajets, lireProlongations } = await import("./rotations.js");
  const [personnel, journees, affectations, trajets, prolongations, cases] = await Promise.all([
    lirePersonnel(), lireJournees(plus(date, -75), date), lireAffectations(), lireTrajets(), lireProlongations({ depuis: plus(date, -75) }),
    lireCasesPlanning([moisPrec, date.slice(0, 7)]).catch(() => new Map()),
  ]);
  const index = indexRotations(journees, trajets, prolongations);
  const parPersonne = journeesParPersonne(journees);
  const chauffeurs = chauffeursDe(personnel, d.cfgOps);
  // Le transport de repos ne vaut que pour aujourd'hui (paiements datés) : pour un jour passé, seuls pointage et planning
  const repos = (k) => (date === auj ? joursDeRepos(index.get(k), date) : null);
  const liste = chauffeursEnRepos({ chauffeurs, parPersonne, repos, cases, affectations, aujourdhui: date })
    .map((x) => ({ ...x, dernierSite: siteActuel(x.dernierSite || "") || x.dernierSite }));
  // Seulement les chauffeurs : un superviseur, un maintenancier ou l'agent de suivi n'a pas de camion à lui
  const cles = new Set(chauffeurs.map((p) => clePersonneC(p.nom)));
  const sansCamion = Object.fromEntries([...joursSansCamion(parPersonne, date)].filter(([k]) => cles.has(k)));
  return { date, repos: liste, sansCamion };
}

// ---------------------------------------------------------------- 1. Retrait d'urgence
async function retirerChauffeurUrgence(request) {
  const { u, cfgOps, rhUids } = await exigerGestion(request);
  const v0 = request.data || {};
  const nom = texte(v0.nom, 80).toUpperCase();
  const { wave } = await waveDe(nom, v0.wave);
  const v = { ...v0, nom, site: siteActuel(texte(v0.site, 80)), wave };
  const err = controlerRetrait(v);
  if (err.length) refus(err.join(" "), "invalid-argument");
  const personnel = await lirePersonnel();
  if (!personnel.some((p) => clePersonneC(p.nom) === clePersonneC(nom))) refus("Choisir le chauffeur dans la liste du personnel.", "invalid-argument");
  const aujourdhui = jourIso(Date.now());
  // 1) Transport « Départ en repos » : transmis à la Caisse d'office
  const dem = await creerTransport(u, demandeRetrait(v, { date: aujourdhui, par: u.nom }));
  // 2) Sortie du site dans les Opérations et dans le planning (fichier RH aligné ensuite)
  let sortie = false;
  try { sortie = await cloreAffectation(u, nom, `Retrait d'urgence : ${libelleMotifRetrait(v)}`); } catch (e) { console.error("Retrait → Opérations :", e.message); }
  try {
    const { sortieDepuisOps } = await import("./planning-entrees.js");
    await sortieDepuisOps(u, { nom, site: v.site, motif: `Retrait d'urgence : ${libelleMotifRetrait(v)}` });
  } catch (e) { console.error("Retrait → planning :", e.message); }
  const ref = db().collection("chauffeurs_mouvements").doc();
  const mvt = { type: "retrait", nom, site: v.site, motif: v.motif, precision: texte(v.precision), trajet: texte(v.trajet, 120), montant: Number(String(v.montant).replace(/\s/g, "")) || 0,
    demande: { id: dem.id, num: dem.num }, sortieOps: sortie, par: signature(u), at: Date.now() };
  await ref.set(mvt);
  // 3) Prévenir : le chauffeur, superviseurs du site, coordinateurs, responsables, RH, Direction
  const comptes = await lireComptes();
  const msg = messageRetrait(v, u.nom, dem.num);
  await notifier([...superviseursDe(cfgOps, [v.site]), ...cfgOps.coordinateurs.map((x) => x.uid), ...cfgOps.responsables.map((x) => x.uid),
    ...comptes.filter((x) => x.roleCaisse === "DG").map((x) => x.uid)].filter((x) => x !== u.uid), { ...msg, tag: `retrait-${ref.id}` }, { urgent: true }).catch((e) => console.error("Retrait : notification", e.message));
  await notifier(rhDe({ rhUids }, comptes).filter((x) => x !== u.uid), { ...msg, tag: `retrait-${ref.id}`, url: "/?module=rh&gestion=1" }, { module: "rh" }).catch(() => 0);
  await notifier([uidDuNom(comptes, nom)], { titre: "Départ d'urgence", corps: `Vous êtes retiré(e) du site ${v.site} (${libelleMotifRetrait(v)}). Votre transport (${v.trajet}) est demandé à la Caisse : ${dem.num}. Il vous sera envoyé sur Wave.`, tag: `retrait-${ref.id}`, url: "/" }).catch(() => 0);
  return { ok: true, num: dem.num, sortieOps: sortie };
}

/** Clôt l'affectation active d'une personne dans les Opérations (même trace que « Sortie ») */
async function cloreAffectation(u, nom, motif) {
  const s = await db().collection("ops_affectations").where("statut", "==", "actif").where("type", "==", "personne").get();
  const doc = s.docs.find((d) => clePersonneC(d.data().nom) === clePersonneC(nom));
  if (!doc) return false;
  const at = Date.now();
  return db().runTransaction(async (tx) => {
    const x = await tx.get(doc.ref);
    if (!x.exists || x.data().statut !== "actif") return false;
    const a = x.data();
    tx.set(db().collection("ops_mouvements").doc(), { ...a, statut: "clos", jusqu: at, closPar: signature(u), motifCloture: motif });
    if (a.sejourId) tx.update(db().doc(`ops_sejours/${a.sejourId}`), { departAt: at, clos: true, closPar: signature(u) });
    tx.update(doc.ref, { statut: "clos", jusqu: at, majLe: at, par: signature(u) });
    tx.set(db().collection("ops_journal").doc(), { at, par: signature(u), action: "Sortie (retrait d'urgence)", cle: a.cle, nom: a.nom, contexte: a.contexte, motif });
    return true;
  });
}

// ---------------------------------------------------------------- 3. Rotation : rappel d'un chauffeur en repos
async function rappelerChauffeur(request) {
  const { u, cfgOps } = await exigerGestion(request);
  const v0 = request.data || {};
  const nom = texte(v0.nom, 80).toUpperCase();
  const { wave } = await waveDe(nom, v0.wave);
  const v = { ...v0, nom, site: siteActuel(texte(v0.site, 80)), wave, date: texte(v0.date, 10) };
  const aujourdhui = jourIso(Date.now());
  const err = controlerRappel(v, aujourdhui);
  if (err.length) refus(err.join(" "), "invalid-argument");
  const personnel = await lirePersonnel();
  if (!personnel.some((p) => clePersonneC(p.nom) === clePersonneC(nom))) refus("Choisir le chauffeur dans la liste du personnel.", "invalid-argument");
  const dem = await creerTransport(u, demandeRappel(v, { par: u.nom }));
  const ref = db().collection("chauffeurs_mouvements").doc();
  await ref.set({ type: "rappel", nom, site: v.site, date: v.date, motif: texte(v.motif), trajet: texte(v.trajet, 120), montant: Number(String(v.montant).replace(/\s/g, "")) || 0,
    demande: { id: dem.id, num: dem.num }, par: signature(u), at: Date.now() });
  const comptes = await lireComptes();
  const chauffeur = uidDuNom(comptes, nom);
  await notifier([chauffeur], { ...messageRappel(v, u.nom), tag: `rappel-${ref.id}`, url: "/" }, { urgent: true }).catch(() => 0);
  await notifier([...superviseursDe(cfgOps, [v.site]), ...cfgOps.coordinateurs.map((x) => x.uid)].filter((x) => x !== u.uid),
    { titre: `Rappel sur ${v.site} : ${nom}`, corps: `${u.nom} rappelle ${nom} de son repos (départ le ${v.date.split("-").reverse().join("/")}, ${v.trajet}). Transport demandé à la Caisse : ${dem.num}.`, tag: `rappel-${ref.id}` }).catch(() => 0);
  return { ok: true, num: dem.num, prevenu: !!chauffeur };
}

// ---------------------------------------------------------------- 2. Échange de postes
async function echangerChauffeurs(request) {
  const { u, cfgOps, rhUids } = await exigerGestion(request);
  const v = request.data || {};
  const aujourdhui = jourIso(Date.now());
  const champs = (Array.isArray(v.champs) ? v.champs : []).filter((k) => CHAMPS_ECHANGE.some((x) => x.k === k));
  const date = texte(v.date, 10);
  const motif = texte(v.motif, 300);
  const [personnel, journees, attributions, affectations] = await Promise.all([lirePersonnel(), lireJournees(plus(aujourdhui, -30), aujourdhui), lireAttributions(), lireAffectations()]);
  const parPersonne = journeesParPersonne(journees);
  const situation = (nom) => {
    const p = personnel.find((x) => clePersonneC(x.nom) === clePersonneC(nom));
    if (!p) return null;
    const k = clePersonneC(p.nom);
    const s = situationChauffeur(parPersonne.get(k) || [], { aujourdhui, attribution: attributions.get(k), affectation: affectations.get(k) || "" });
    return { nom: p.nom, ...s, site: siteActuel(s.site || p.site || "") };
  };
  const a = situation(texte(v.a, 80)); const b = situation(texte(v.b, 80));
  if (!a || !b) refus("Choisir les deux chauffeurs dans la liste du personnel.", "invalid-argument");
  const err = controlerEchange({ a, b, champs, date, motif, aujourdhui });
  if (err.length) refus(err.join(" "), "invalid-argument");
  const apres = apresEchange(a, b, champs);
  const ref = db().collection("chauffeurs_mouvements").doc();
  const now = Date.now();
  // Sites : entrée sur le nouveau site (Opérations et planning suivent, circuit coordinateur puis RH)
  const notes = [];
  if (champs.includes("site")) {
    const { realiserEntree } = await import("./planning-entrees.js");
    for (const [qui, site] of [[a.nom, apres.a.site], [b.nom, apres.b.site]]) {
      try { await realiserEntree({ uid: u.uid, nom: u.nom, c: u.c || "", support: u.support }, { nom: qui, site, note: `Échange de site (${motif})`, origine: "echange" }); }
      catch (e) { notes.push(`${qui} → ${site} : ${e.message}`); }
    }
  }
  // Camions et service : attribués à partir de la date (proposés au pointage), et cases prévues du planning échangées
  if (champs.includes("camion") || champs.includes("service")) {
    for (const [x, y] of [[apres.a, b], [apres.b, a]]) {
      await db().doc(`chauffeurs_attributions/${idDe(x.nom)}`).set({
        nom: x.nom, depuis: date, avec: y.nom, echange: ref.id, par: signature(u), at: now,
        ...(champs.includes("camion") ? { camion: x.camion } : {}), ...(champs.includes("service") ? { service: x.service } : {}),
      }, { merge: true });
    }
  }
  let joursPlanning = 0;
  try { joursPlanning = await echangerDansPlanning(u, a.nom, b.nom, champs, date); } catch (e) { notes.push(`Planning : ${e.message}`); }
  await ref.set({ type: "echange", a: { nom: a.nom, camion: a.camion, site: a.site, service: a.service }, b: { nom: b.nom, camion: b.camion, site: b.site, service: b.service },
    champs, date, motif, resume: texteEchange(a, b, champs), joursPlanning, notes, par: signature(u), at: now });
  const comptes = await lireComptes();
  const msg = messageEchange(a, b, champs, date, u.nom);
  await notifier([uidDuNom(comptes, a.nom), uidDuNom(comptes, b.nom)], { ...msg, tag: `echange-${ref.id}`, url: "/" }, { urgent: date === aujourdhui }).catch(() => 0);
  const corpsResp = `${u.nom} : ${msg.corps.replace(/^À partir/, "à partir")} Motif : ${motif}.`;
  await notifier([...superviseursDe(cfgOps, [a.site, b.site]), ...cfgOps.coordinateurs.map((x) => x.uid)].filter((x) => x !== u.uid), { ...msg, corps: corpsResp, tag: `echange-${ref.id}` }).catch(() => 0);
  await notifier(rhDe({ rhUids }, comptes).filter((x) => x !== u.uid), { ...msg, corps: corpsResp, tag: `echange-${ref.id}`, url: "/?module=rh&gestion=1" }, { module: "rh" }).catch(() => 0);
  return { ok: true, resume: texteEchange(a, b, champs), joursPlanning, notes };
}

/** Échange dans les cases prévues du planning des deux chauffeurs, de la date aux 31 jours suivants */
async function echangerDansPlanning(u, nomA, nomB, champs, date) {
  const fiches = (await db().collection("planning").get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((f) => !f.retire);
  const fa = fiches.find((f) => cleSansOrdre(f.nom) === cleSansOrdre(nomA));
  const fb = fiches.find((f) => cleSansOrdre(f.nom) === cleSansOrdre(nomB));
  if (!fa || !fb) return 0;
  const au = plus(date, 31);
  const mois = [...new Set([date.slice(0, 7), plus(date, 15).slice(0, 7), au.slice(0, 7)])];
  const refs = (cle) => mois.map((m) => db().doc(`planning_lignes/${m}_${cle}`));
  return db().runTransaction(async (tx) => {
    const la = await Promise.all(refs(fa.id).map((r) => tx.get(r)));
    const lb = await Promise.all(refs(fb.id).map((r) => tx.get(r)));
    const ja = joursDesLignes(la.filter((x) => x.exists).map((x) => x.data()));
    const jb = joursDesLignes(lb.filter((x) => x.exists).map((x) => x.data()));
    const r = echangerCases(ja, jb, { champs, du: date, au });
    if (!r.dates.length) return 0;
    const now = Date.now();
    for (const [f, jours, lus, rs] of [[fa, r.joursA, la, refs(fa.id)], [fb, r.joursB, lb, refs(fb.id)]]) {
      const parMois = lignesParMois(jours, mois);
      mois.forEach((m, k) => {
        if (JSON.stringify(parMois[m]) === JSON.stringify(lus[k].data()?.j || {})) return;
        tx.set(rs[k], { cle: f.id, nom: f.nom, mois: m, j: parMois[m], majLe: now, majPar: signature(u) });
      });
    }
    tx.set(db().collection("planning_journal").doc(), { at: now, par: signature(u), personnes: 2, noms: [fa.id, fb.id], action: `Échange de postes (${champs.join(", ")})`, du: date, au, jours: r.dates.length });
    return r.dates.length;
  });
}

/** Poste attribué par un échange : proposé au pointage (camion, service) */
async function monPosteChauffeur(request) {
  await utilisateur(request);
  const nom = texte(request.data?.nom, 80);
  if (!nom) return { attribue: null };
  const a = (await db().doc(`chauffeurs_attributions/${idDe(nom)}`).get()).data();
  const aujourdhui = jourIso(Date.now());
  if (!a || a.depuis > aujourdhui || cleSansOrdre(a.nom) !== cleSansOrdre(nom)) return { attribue: null };
  const journees = (await db().collection("pointage_jours").where("cle", "==", texte(request.data?.cle, 120) || `n:${nom}`).get()).docs.map((d) => d.data());
  const s = situationChauffeur(journees.filter((j) => clePersonneC(j.nom) === clePersonneC(nom)), { aujourdhui, attribution: a });
  return { attribue: s.attribue };
}

// ---------------------------------------------------------------- 4. Alertes RH
async function calculerAlertes(aujourdhui) {
  const [personnel, journees, salaries, ctx] = await Promise.all([lirePersonnel(), lireJournees(plus(aujourdhui, -62), aujourdhui), db().collection("rh_salaries").get(), contexte()]);
  const chauffeurs = chauffeursDe(personnel, ctx.cfgOps);
  const parPersonne = journeesParPersonne(journees);
  const embauches = new Map();
  for (const d of salaries.docs) { const s = d.data(); const e = s.dateEntree || s.contrat?.debut; if (s.nom && e) embauches.set(clePersonneC(s.nom), String(e).slice(0, 10)); }
  return {
    horsSite: horsSiteTropLongtemps(parPersonne, chauffeurs, aujourdhui),
    sansCamion: sansCamionConsecutif(parPersonne, chauffeurs, aujourdhui),
    bilan: bilan22(parPersonne, chauffeurs, periodeBilan(aujourdhui), { embauches }),
  };
}

async function suiviChauffeursRH(request) {
  const u = await utilisateur(request);
  const d = await droits(u);
  if (!d.gere && u.c !== "RAF") refus("Réservé à la RH, aux superviseurs, au coordinateur et à la Direction.", "permission-denied");
  const aujourdhui = jourIso(Date.now());
  return { aujourdhui, ...(await calculerAlertes(aujourdhui)) };
}

/** Destinataires du bilan des 22 jours : Direction, tous les superviseurs, personnel administratif */
async function destinatairesBilan(cfgOps, comptes, personnel) {
  const admin = new Set(personnel.filter((p) => /ADMINISTRATION/i.test(p.categorie || "")).map((p) => cleSansOrdre(p.nom)));
  let valideurs = [];
  try { const pt = (await db().doc("pointage_config/config").get()).data() || {}; valideurs = Object.values(pt.validateursSites || {}).flat().map((x) => x?.uid); } catch { /* rien */ }
  return [
    ...comptes.filter((x) => x.roleCaisse === "DG" || /ADMINISTRATION/i.test(x.categorie || "") || admin.has(cleSansOrdre(x.nom)) || /SUPERVISEUR/i.test(x.poste || "")).map((x) => x.uid),
    ...cfgOps.superviseurs.map((x) => x.uid), ...cfgOps.responsables.map((x) => x.uid), ...cfgOps.coordinateurs.map((x) => x.uid), ...valideurs,
  ];
}

/**
 * Passage du planificateur : chaque jour à partir de 7 h, alertes RH (hors site, sans camion) une fois par cas ;
 * chaque lundi à partir de 8 h, bilan des 22 jours au prorata (une fois par semaine).
 */
export async function tournerAlertesChauffeurs(maintenant = Date.now()) {
  const d = new Date(maintenant);
  const aujourdhui = jourIso(maintenant);
  if (d.getUTCHours() < 7) return { rien: true };
  const ref = db().doc("config/alertesChauffeurs");
  const etat = (await ref.get()).data() || {};
  const envoyes = etat.envoyes || {};
  const lundi = d.getUTCDay() === 1 && d.getUTCHours() >= 8 && etat.bilanLe !== aujourdhui;
  if (etat.jour === aujourdhui && !lundi) return { rien: true };
  const al = await calculerAlertes(aujourdhui);
  const [ctx, comptes, personnel] = await Promise.all([contexte(), lireComptes(), lirePersonnel()]);
  const rh = rhDe(ctx, comptes);
  const faits = { horsSite: 0, sansCamion: 0, bilan: 0 };
  const nouveauxHors = al.horsSite.filter((x) => !envoyes[x.cleAlerte]);
  const nouveauxSans = al.sansCamion.filter((x) => !envoyes[x.cleAlerte]);
  if (etat.jour !== aujourdhui) {
    if (nouveauxHors.length) { await notifier(rh, { ...messageHorsSite(nouveauxHors), tag: `rh-hors-site-${aujourdhui}`, url: "/?module=rh&gestion=suivi" }, { module: "rh" }); faits.horsSite = nouveauxHors.length; }
    if (nouveauxSans.length) { await notifier(rh, { ...messageSansCamion(nouveauxSans), tag: `rh-sans-camion-${aujourdhui}`, url: "/?module=rh&gestion=suivi" }, { module: "rh" }); faits.sansCamion = nouveauxSans.length; }
  }
  if (lundi && al.bilan.lignes.length) {
    await notifier(await destinatairesBilan(ctx.cfgOps, comptes, personnel), { ...messageBilan22(al.bilan), tag: `bilan-22-${aujourdhui}`, url: "/?module=operations&gestion=suivi" }, { module: "rh" });
    faits.bilan = al.bilan.lignes.length;
  }
  // On garde les cas des 90 derniers jours (la clé porte la date de début du cas)
  const limite = plus(aujourdhui, -90);
  const garder = Object.fromEntries(Object.entries(envoyes).filter(([k]) => (k.match(/\d{4}-\d{2}-\d{2}$/)?.[0] || "9") >= limite));
  for (const x of [...nouveauxHors, ...nouveauxSans]) garder[x.cleAlerte] = aujourdhui;
  await ref.set({ jour: aujourdhui, envoyes: garder, ...(lundi ? { bilanLe: aujourdhui, bilanNombre: al.bilan.lignes.length } : {}), majLe: FieldValue.serverTimestamp() }, { merge: true });
  return faits;
}

export const alertesChauffeursRH = onSchedule({ schedule: "every 60 minutes", region: "europe-west1", timeZone: "Africa/Abidjan", timeoutSeconds: 300, memory: "512MiB" }, async () => {
  const r = await tournerAlertesChauffeurs();
  console.log("Alertes chauffeurs RH :", JSON.stringify(r));
});

export const COMMANDES_GESTION_CHAUFFEURS = { gestionChauffeurs, chauffeursRepos, retirerChauffeurUrgence, rappelerChauffeur, echangerChauffeurs, monPosteChauffeur, suiviChauffeursRH };
