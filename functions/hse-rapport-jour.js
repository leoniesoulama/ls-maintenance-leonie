// =============================================================
// Rapport journalier HSE dans l'application (Mme SOULAMA, 20/12/2026). Logique pure : shared/hse/rapport-jour.js.
//   rapportHseJour         rapport d'un site et d'une date + faits tirés de l'application + personnes pointées du site
//   rapportsHseJour        tous les rapports d'une date (attendus, envoyés, visés, à viser)
//   enregistrerRapportHse  activités, observations, explication ; envoyer = à viser par M. ANKRA
//   controleChauffeurHse   contrôle d'alcool et de fatigue d'un chauffeur, à l'heure du serveur (heure réelle)
//   annulerControleHse     contrôle saisi par erreur (motif ; jamais effacé)
//   viserRapportHse        M. ANKRA (Direction en son absence) : viser = diffusion ; retourner = à corriger (motif)
//   rapportsHseEnRetard    planificateur : 20 h rappel au HSE du site, 21 h alerte Direction + M. ANKRA (une fois)
// Collection hse_rapports/{date}_{site}, lue et écrite par commandes : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  peutRedigerRapport, peutViserRapport, voitRapportHse, estViseurHse, nettoyerRapport, nettoyerControle, controlerControle,
  controlerEnvoi, faitsDuJour, ecartsRapport, resumeControles, alerteControle, sitesAttendus, rapportEnRetard, idRapportHse,
  messageDiffusion, cleNomRapport, appliquerPhotos, galeriePhotos, MAX_PHOTOS_RAPPORT, RESULTATS_ALCOOL, NIVEAUX_FATIGUE, HEURE_RAPPEL_RAPPORT, HEURE_LIMITE_RAPPORT, MAX_CONTROLES,
} from "./shared/hse/rapport-jour.js";
import { VALIDEUR_HSE } from "./shared/caisse/circuit.js";
import { SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { validateursDuSite } from "./shared/pointage/validateurs.js";
import { siteActuel } from "./shared/sites.js";
import { couperAuMot } from "./shared/texte.js";
import { lireSitesConfig } from "./parametres.js";
import { journaliser } from "./journal-notifications.js";
import { etatDuJour } from "./hse-inspections.js";

const db = () => getFirestore();
class ErreurRapport extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurRapport(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = (now = Date.now()) => new Date(now).toISOString().slice(0, 10); // Abidjan = UTC
const veille = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const jourLisible = (d) => String(d || "").split("-").reverse().join("/");
const lireConfigOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const lien = (date, site) => `/?module=rapport_hse&date=${date}&site=${encodeURIComponent(site)}`;

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}

// ---------------------------------------------------------------- Notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { ...message, corps: couperAuMot(message.corps, 300) };
  await journaliser(liste, msg, "hse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url: msg.url || "/?module=rapport_hse", tag: msg.tag || "rapport-hse", ...(msg.urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: "high", TTL: "21600" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
export async function utilisateursActifs() {
  return (await db().collection("utilisateurs").get()).docs.filter((d) => d.data().actif !== false).map((d) => ({ uid: d.id, ...d.data() }));
}
const parNom = (users, noms) => users.filter((x) => noms.some((n) => cleNomRapport(n) === cleNomRapport(x.nom))).map((x) => x.uid);
const uidViseur = (users) => users.filter((x) => x.roleCaisse !== "DG" && cleNomRapport(x.nom) === cleNomRapport(VALIDEUR_HSE)).map((x) => x.uid);
const uidsDirection = (users) => users.filter((x) => x.roleCaisse === "DG").map((x) => x.uid);
export const uidsHse = (users, cfg) => [...new Set([
  ...users.filter((x) => x.roleCaisse === "HSE" || cleNomRapport(x.nom) === cleNomRapport(VALIDEUR_HSE)).map((x) => x.uid),
  ...(cfg.hse || []).map((x) => x.uid),
])];
/** Destinataires une fois visé (réponse du 20/12/2026) : Direction, M. KAMARA et M. TRAORE, Maintenance, superviseur du site */
async function destinatairesDiffusion(site, users, cfg) {
  const pc = (await db().doc("pointage_config/config").get()).data() || {};
  return [...new Set([
    ...uidsDirection(users),
    ...(cfg.responsables || []).map((x) => x.uid), ...(cfg.coordinateurs || []).map((x) => x.uid),
    ...users.filter((x) => x.roleCaisse === "TECH").map((x) => x.uid), ...parNom(users, SUPPLEANTS_VALIDATION),
    ...(cfg.superviseurs || []).filter((x) => (x.sites || []).some((s) => siteActuel(s) === site)).map((x) => x.uid),
    ...validateursDuSite(pc, site).map((x) => x.uid),
  ])];
}

// ---------------------------------------------------------------- Lecture des faits
export async function lirePointages(date) {
  await lireSitesConfig();
  const s = await db().collection("pointage_jours").where("date", "==", date).get();
  return s.docs.map((d) => {
    const j = d.data();
    return { cle: j.cle || d.id.slice(11), uid: j.uid || null, nom: j.nom || "", fonction: j.fonction || "", site: siteActuel(j.site || j.details?.site || ""),
      etat: j.etat, situation: j.situation, service: j.service || "jour", details: { vehicule: j.details?.vehicule || "" } };
  });
}
async function lireFaits(date, site) {
  const [pointages, inspections, securite, entrees] = await Promise.all([
    lirePointages(date),
    etatDuJour(date),
    db().collection("pointage_securite").where("date", "==", date).get(),
    db().collection("entries").where("type", "in", ["accident", "incident_pneu"]).get(),
  ]);
  const accidents = entrees.docs.map((d) => d.data()).filter((e) => {
    const t = e.ts?.toMillis ? e.ts.toMillis() : typeof e.ts === "number" ? e.ts : Date.parse(e.ts?.seconds ? e.ts.seconds * 1000 : e.ts || "");
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === date;
  }).map((e) => ({ ...e, site: siteActuel(e.site || "") }));
  const faits = faitsDuJour({
    site, pointages, fiches: inspections.fiches, vehicules: inspections.vehicules,
    securite: securite.docs.map((d) => ({ ...d.data(), site: siteActuel(d.data().site || "") })), accidents,
  });
  return { faits, pointages };
}
const lireRapport = async (date, site) => {
  const s = await db().doc(`hse_rapports/${idRapportHse(date, site)}`).get();
  return s.exists ? { id: s.id, ...s.data() } : null;
};
const vide = (date, site) => ({ id: idRapportHse(date, site), date, site, statut: "brouillon", activites: [], controles: [], observations: "", explicationSansFiche: "" });
const dateValide = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && d <= aujourdhui() ? d : aujourdhui());

// ---------------------------------------------------------------- Commandes
async function rapportHseJour(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!voitRapportHse(u, cfg)) refus("Rapport HSE réservé au HSE, à la Direction, aux Opérations et à la Maintenance.", "permission-denied");
  const date = dateValide(request.data?.date);
  const site = siteActuel(texte(request.data?.site, 80));
  if (!site) refus("Choisissez le site.", "invalid-argument");
  const [r, { faits, pointages }] = await Promise.all([lireRapport(date, site), lireFaits(date, site)]);
  const rapport = r || vide(date, site);
  const pointesSite = pointages.filter((p) => p.site === site && ["declaree", "validee"].includes(p.etat))
    .map((p) => ({ cle: p.cle, nom: p.nom, fonction: p.fonction, vehicule: p.details.vehicule, nuit: p.service === "nuit" }))
    .sort((a, b) => a.nom.localeCompare(b.nom));
  return {
    rapport, faits: rapport.statut === "vise" && rapport.faits ? rapport.faits : faits, faitsActuels: faits,
    ecarts: ecartsRapport(rapport, rapport.statut === "vise" && rapport.faits ? rapport.faits : faits), resume: resumeControles(rapport.controles),
    pointes: pointesSite,
    droits: {
      rediger: peutRedigerRapport(u, cfg) && ["brouillon", "retourne"].includes(rapport.statut),
      controler: peutRedigerRapport(u, cfg) && rapport.statut !== "vise" && [aujourdhui(), veille(aujourdhui())].includes(date),
      viser: peutViserRapport(u, rapport),
      // Photos (réseaux sociaux) : ajoutées par le HSE à tout moment, même après l'envoi ou le visa
      photos: peutRedigerRapport(u, cfg),
    },
  };
}

async function rapportsHseJour(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!voitRapportHse(u, cfg)) refus("Rapport HSE réservé au HSE, à la Direction, aux Opérations et à la Maintenance.", "permission-denied");
  const date = dateValide(request.data?.date);
  const [users, pointages, docs, aViser] = await Promise.all([
    utilisateursActifs(), lirePointages(date),
    db().collection("hse_rapports").where("date", "==", date).get(),
    db().collection("hse_rapports").where("statut", "==", "envoye").get(),
  ]);
  const attendus = sitesAttendus({ pointages, uidsHse: uidsHse(users, cfg) });
  const rapports = docs.docs.map((d) => ({ id: d.id, ...d.data() }));
  const sites = [...new Set([...attendus.map((x) => x.site), ...rapports.map((r) => r.site)])].sort();
  return {
    date,
    sites: sites.map((site) => {
      const r = rapports.find((x) => x.site === site);
      return { site, statut: r?.statut || "non_commence", auteurs: attendus.find((x) => x.site === site)?.auteurs || [], par: r?.par?.nom || "",
        envoyeLe: r?.envoyeLe || null, controles: resumeControles(r?.controles).total, activites: (r?.activites || []).length };
    }),
    aViser: aViser.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => peutViserRapport(u, r))
      .map((r) => ({ id: r.id, date: r.date, site: r.site, par: r.par?.nom || "", envoyeLe: r.envoyeLe || null }))
      .sort((a, b) => b.date.localeCompare(a.date)),
    sitesPointes: [...new Set(pointages.filter((p) => p.site && ["declaree", "validee"].includes(p.etat)).map((p) => p.site))].sort(),
    // Lien rapide : le site où la personne est pointée ce jour-là (siège et Hors site exclus)
    monSite: peutRedigerRapport(u, cfg)
      ? pointages.find((p) => p.uid === u.uid && ["declaree", "validee"].includes(p.etat) && p.site && !/^(HORS SITE|SIEGE)/.test(cleNomRapport(p.site)))?.site || ""
      : "",
    rediger: peutRedigerRapport(u, cfg),
  };
}

/** Photos du rapport : ajouter, modifier (catégorie, légende, réseaux) ou retirer, à tout moment (rien ne change dans les faits) */
async function photosRapportHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!peutRedigerRapport(u, cfg)) refus("Seuls les comptes HSE ajoutent les photos du rapport.", "permission-denied");
  const date = dateValide(request.data?.date);
  const site = siteActuel(texte(request.data?.site, 80));
  if (!site) refus("Choisissez le site.", "invalid-argument");
  const d = request.data || {};
  const ajouter = Array.isArray(d.ajouter) ? d.ajouter.slice(0, MAX_PHOTOS_RAPPORT) : [];
  const ref = db().doc(`hse_rapports/${idRapportHse(date, site)}`);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const r = s.exists ? s.data() : vide(date, site);
    const avant = r.photos || [];
    if (ajouter.length && avant.length >= MAX_PHOTOS_RAPPORT) refus(`${MAX_PHOTOS_RAPPORT} photos au plus par rapport.`);
    const photos = appliquerPhotos(avant, { ajouter: ajouter.map((p) => ({ ...p, at: now })), modifier: d.modifier || null, retirer: texte(d.retirer, 300) });
    const action = ajouter.length ? `${ajouter.length} photo(s) ajoutée(s)` : d.retirer ? "Photo retirée" : "Photo modifiée";
    tx.set(ref, {
      date, site, photos, majLe: now,
      ...(s.exists ? {} : { statut: "brouillon", creeLe: now, controles: [], activites: [], observations: "", explicationSansFiche: "", par: signature(u) }),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action }),
    }, { merge: true });
    return { photos };
  });
}

/** Galerie des photos des rapports HSE sur une période (62 jours au plus) */
async function galeriePhotosHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!voitRapportHse(u, cfg)) refus("Photos HSE réservées au HSE, à la Direction, aux Opérations et à la Maintenance.", "permission-denied");
  const fin = dateValide(request.data?.jusqua);
  let debut = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.depuis || "")) ? request.data.depuis : fin;
  const limite = new Date(`${fin}T12:00:00Z`); limite.setUTCDate(limite.getUTCDate() - 61);
  if (debut < limite.toISOString().slice(0, 10)) debut = limite.toISOString().slice(0, 10);
  if (debut > fin) debut = fin;
  const s = await db().collection("hse_rapports").where("date", ">=", debut).where("date", "<=", fin).get();
  const rapports = s.docs.map((x) => ({ id: x.id, ...x.data() }));
  const photos = galeriePhotos(rapports, { site: siteActuel(texte(request.data?.site, 80)), reseaux: request.data?.reseaux === true, categorie: texte(request.data?.categorie, 30) });
  return { depuis: debut, jusqua: fin, photos: photos.slice(0, 400), total: photos.length, sites: [...new Set(rapports.map((r) => r.site))].sort() };
}

async function enregistrerRapportHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!peutRedigerRapport(u, cfg)) refus("Seuls les comptes HSE rédigent le rapport journalier.", "permission-denied");
  const date = dateValide(request.data?.date);
  const site = siteActuel(texte(request.data?.site, 80));
  if (!site) refus("Choisissez le site.", "invalid-argument");
  const v = nettoyerRapport(request.data || {});
  const envoyer = request.data?.envoyer === true;
  // Enregistrement automatique (20/12/2026) : chaque activité ajoutée est gardée tout de suite, sans ligne d'historique
  const auto = !envoyer && request.data?.auto === true;
  const ref = db().doc(`hse_rapports/${idRapportHse(date, site)}`);
  const { faits } = envoyer ? await lireFaits(date, site) : { faits: null };
  const now = Date.now();
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const r = s.exists ? s.data() : vide(date, site);
    if (r.statut === "envoye") refus("Rapport déjà envoyé : M. ANKRA doit le viser ou vous le retourner.");
    if (r.statut === "vise") refus("Rapport déjà visé et diffusé.");
    const suivant = { ...r, ...v, date, site };
    if (envoyer) { const e = controlerEnvoi(suivant, faits); if (e) refus(e); }
    const histo = { at: now, par: signature(u), action: envoyer ? "Envoyé à viser" : "Enregistré" };
    tx.set(ref, {
      ...v, date, site, statut: envoyer ? "envoye" : "brouillon",
      ...(s.exists ? {} : { creeLe: now, controles: [] }),
      par: r.par || signature(u), majLe: now,
      ...(envoyer ? { envoyeLe: now, envoyePar: signature(u), faits } : {}),
      ...(auto ? {} : { histo: FieldValue.arrayUnion(histo) }),
    }, { merge: true });
    return { statut: envoyer ? "envoye" : "brouillon", auteur: r.par || signature(u) };
  });
  if (envoyer) {
    const users = await utilisateursActifs();
    let viseurs = uidViseur(users).filter((x) => x !== res.auteur.uid);
    if (!viseurs.length) viseurs = uidsDirection(users);
    await prevenir(viseurs, { titre: `Rapport HSE à viser — ${site}`, corps: `Rapport HSE du ${jourLisible(date)} envoyé par ${u.nom}. Ouvrez-le pour le viser ou le retourner.`,
      url: lien(date, site), tag: `rapport-hse-${date}-${site}` });
  }
  return { statut: res.statut };
}

async function controleChauffeurHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!peutRedigerRapport(u, cfg)) refus("Seuls les comptes HSE saisissent les contrôles.", "permission-denied");
  const now = Date.now();
  const date = String(request.data?.date || "");
  // Heure réelle : contrôle du jour, ou de la veille avant 6 h (équipe de nuit)
  if (!(date === aujourdhui(now) || (date === veille(aujourdhui(now)) && new Date(now).getUTCHours() < 6))) {
    refus("Le contrôle se saisit au moment où il est fait (jour même, ou veille avant 6 h pour la nuit).");
  }
  const site = siteActuel(texte(request.data?.site, 80));
  if (!site) refus("Choisissez le site.", "invalid-argument");
  const c = nettoyerControle(request.data || {});
  const pointages = (await lirePointages(date)).filter((p) => p.site === site && ["declaree", "validee"].includes(p.etat));
  const motsNom = (s) => cleNomRapport(s).split(" ").sort().join(" ");
  const p = pointages.find((x) => (c.cle && x.cle === c.cle) || motsNom(x.nom) === motsNom(c.nom));
  const ref = db().doc(`hse_rapports/${idRapportHse(date, site)}`);
  const controle = { ...c, id: `c${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, at: now, par: signature(u),
    pointe: !!p, ...(p ? { cle: p.cle, fonction: c.fonction || p.fonction, vehicule: c.vehicule || p.details.vehicule } : {}) };
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const r = s.exists ? s.data() : vide(date, site);
    if (r.statut === "vise") refus("Rapport déjà visé : plus de contrôle à ajouter.");
    const e = controlerControle(c, r.controles || []);
    if (e) refus(e);
    if ((r.controles || []).length >= MAX_CONTROLES) refus("Trop de contrôles sur ce rapport.");
    tx.set(ref, { date, site, ...(s.exists ? {} : { statut: "brouillon", creeLe: now, par: signature(u), activites: [], observations: "", explicationSansFiche: "" }),
      controles: [...(r.controles || []), controle], majLe: now }, { merge: true });
  });
  const niveau = alerteControle(controle);
  if (niveau) {
    const users = await utilisateursActifs();
    const dest = niveau === "urgent"
      ? [...uidsDirection(users), ...uidViseur(users), ...(cfg.responsables || []).map((x) => x.uid), ...(cfg.coordinateurs || []).map((x) => x.uid),
        ...(cfg.superviseurs || []).filter((x) => (x.sites || []).some((s) => siteActuel(s) === site)).map((x) => x.uid)]
      : [...uidViseur(users), ...(cfg.superviseurs || []).filter((x) => (x.sites || []).some((s) => siteActuel(s) === site)).map((x) => x.uid)];
    const quoi = niveau === "urgent" ? `alcool : ${RESULTATS_ALCOOL[controle.alcool]}` : `${NIVEAUX_FATIGUE[controle.fatigue]}${controle.sommeil === "non" ? ", moins de 7 h de sommeil" : ""}`;
    await prevenir(dest.filter((x) => x !== u.uid), {
      titre: niveau === "urgent" ? `🚨 URGENT — Test d'alcool ${RESULTATS_ALCOOL[controle.alcool].toLowerCase()} — ${site}` : `Chauffeur fatigué — ${site}`,
      corps: `${controle.nom}${controle.vehicule ? ` (${controle.vehicule})` : ""} : ${quoi}. Mesure : ${controle.note || "non précisée"}. Contrôle de ${u.nom}.`,
      url: lien(date, site), tag: `controle-hse-${controle.id}`, urgent: niveau === "urgent",
    });
  }
  return { controle, alerte: niveau };
}

async function annulerControleHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  if (!peutRedigerRapport(u, cfg)) refus("Seuls les comptes HSE annulent un contrôle.", "permission-denied");
  const date = dateValide(request.data?.date);
  const site = siteActuel(texte(request.data?.site, 80));
  const motif = texte(request.data?.motif, 200);
  if (motif.length < 4) refus("Indiquez pourquoi ce contrôle est annulé.", "invalid-argument");
  const ref = db().doc(`hse_rapports/${idRapportHse(date, site)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Rapport introuvable.", "not-found");
    const r = s.data();
    if (r.statut === "vise") refus("Rapport déjà visé.");
    const l = r.controles || [];
    const i = l.findIndex((c) => c.id === request.data?.id);
    if (i < 0 || l[i].annule) refus("Contrôle introuvable ou déjà annulé.");
    const copie = [...l];
    copie[i] = { ...l[i], annule: { at: Date.now(), par: signature(u), motif } };
    tx.update(ref, { controles: copie, majLe: Date.now() });
  });
  return { ok: true };
}

async function viserRapportHse(request) {
  const u = await utilisateur(request);
  const cfg = await lireConfigOps();
  const date = dateValide(request.data?.date);
  const site = siteActuel(texte(request.data?.site, 80));
  const decision = request.data?.decision === "retourner" ? "retourner" : "viser";
  const motif = texte(request.data?.motif, 500);
  if (decision === "retourner" && motif.length < 5) refus("Expliquez ce qu'il faut corriger.", "invalid-argument");
  const ref = db().doc(`hse_rapports/${idRapportHse(date, site)}`);
  const now = Date.now();
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Rapport introuvable.", "not-found");
    const x = s.data();
    if (!peutViserRapport(u, x)) refus(x.statut !== "envoye" ? "Ce rapport n'est pas en attente de visa." : "Vous ne pouvez pas viser ce rapport (jamais le sien).", "permission-denied");
    const visa = { at: now, par: signature(u), decision, motif, suppleant: !estViseurHse(u) };
    tx.update(ref, {
      statut: decision === "viser" ? "vise" : "retourne", visa, majLe: now,
      ...(decision === "viser" ? { viseLe: now } : {}),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: decision === "viser" ? "Visé" : `Retourné : ${motif}` }),
    });
    return x;
  });
  if (decision === "viser") {
    const users = await utilisateursActifs();
    const dest = (await destinatairesDiffusion(site, users, cfg)).filter((x) => x !== u.uid);
    await prevenir(dest, { titre: `Rapport HSE du ${jourLisible(date)} — ${site}`, corps: `${messageDiffusion(r)} Visé par ${u.nom}.`, url: lien(date, site), tag: `rapport-hse-${date}-${site}` });
  } else {
    await prevenir([r.envoyePar?.uid || r.par?.uid], { titre: `Rapport HSE retourné — ${site}`, corps: `${u.nom} : ${motif}`, url: lien(date, site), tag: `rapport-hse-${date}-${site}` });
  }
  return { statut: decision === "viser" ? "vise" : "retourne" };
}

// ---------------------------------------------------------------- Heure limite (21 h)
export async function tournerRapportsHse(now = Date.now()) {
  const h = new Date(now).getUTCHours();
  if (h < HEURE_RAPPEL_RAPPORT) return { rappels: 0, alertes: 0 };
  const date = aujourdhui(now);
  const [users, cfg, pointages, docs] = await Promise.all([
    utilisateursActifs(), lireConfigOps(), lirePointages(date), db().collection("hse_rapports").where("date", "==", date).get(),
  ]);
  const rapports = new Map(docs.docs.map((d) => [d.data().site, d.data()]));
  const attendus = sitesAttendus({ pointages, uidsHse: uidsHse(users, cfg) }).filter((x) => rapportEnRetard(rapports.get(x.site)));
  const etatRef = db().doc("config/rapportsHse");
  const etat = (await etatRef.get()).data() || {};
  let rappels = 0; let alertes = 0;
  const fait = { ...(etat.fait || {}) };
  for (const x of attendus) {
    const k = `${date}_${x.site}`;
    if (h < HEURE_LIMITE_RAPPORT) {
      if (fait[`${k}_rappel`]) continue;
      await prevenir(x.auteurs.map((a) => a.uid), { titre: `Rapport HSE du jour — ${x.site}`, corps: `Votre rapport HSE de ${x.site} n'est pas encore envoyé. Heure limite : ${HEURE_LIMITE_RAPPORT} h.`, url: lien(date, x.site), tag: `rapport-hse-${k}` });
      fait[`${k}_rappel`] = now; rappels++;
    } else {
      if (fait[`${k}_alerte`]) continue;
      await prevenir([...uidsDirection(users), ...uidViseur(users)], {
        titre: `Rapport HSE non envoyé — ${x.site}`,
        corps: `Le rapport HSE du ${jourLisible(date)} de ${x.site} n'est pas envoyé à ${HEURE_LIMITE_RAPPORT} h (${x.auteurs.map((a) => a.nom).join(", ")}).`,
        url: lien(date, x.site), tag: `rapport-hse-${k}`,
      });
      fait[`${k}_alerte`] = now; alertes++;
    }
  }
  // Garder seulement les 7 derniers jours
  const limite = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
  for (const k of Object.keys(fait)) if (k.slice(0, 10) < limite) delete fait[k];
  await etatRef.set({ fait, majLe: now });
  return { rappels, alertes };
}
export const rapportsHseEnRetard = onSchedule({ schedule: "5 20,21,22 * * *", timeZone: "Africa/Abidjan", region: "europe-west1" }, async () => {
  await tournerRapportsHse();
});

export const COMMANDES_HSE_RAPPORT = { photosRapportHse, galeriePhotosHse, rapportHseJour, rapportsHseJour, enregistrerRapportHse, controleChauffeurHse, annulerControleHse, viserRapportHse };
