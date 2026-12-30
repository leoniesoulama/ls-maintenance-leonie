// =============================================================
// Suivi des convois (v509, demande de Mme SOULAMA du 19/12/2026). Logique pure : shared/suivi-convois/index.js.
//   listerSuiviConvois       missions actives (et closes depuis 30 jours), événements, alertes, relèves, droits
//   referentielsSuivi        clients, personnel (nom, poste, téléphone), agents de suivi
//   enregistrerMissionSuivi  création (référence SC-AAMM-NNN) ou mise à jour ; une fois lancée, un changement de plaque,
//                            de remorque, de chauffeur ou de destination exige un motif et reste tracé
//   lancerMissionSuivi       brouillon complet → en cours
//   ajouterEvenementSuivi    départ, passage, arrêt, reprise, entrée sur site, attente, stationnement, panne, perte de signal,
//                            incident, fin de déchargement, réception, observation du chauffeur (caméras intérieures, v510 :
//                            « à améliorer » prévient le HSE, « à risque » et « danger immédiat » aussi les Opérations) ;
//                            une seule fois par identifiant (réseau instable)
//   corrigerEvenementSuivi   correction ou annulation motivée (ancienne valeur, auteur, date, motif conservés)
//   signalerAlerteSuivi, suivreAlerteSuivi  alerte rattachée à la mission et à la plaque, suivie jusqu'à sa résolution
//   annulerEtapeSuivi, annulerMissionSuivi  profils habilités, motif obligatoire
//   enregistrerRapportSuivi, cloturerMissionSuivi, passerReleveSuivi, ouvrirPieceSuivi (lien signé de 5 minutes)
//   pointsSuiviEchus         planificateur (15 min) : un point de suivi arrivé à échéance → une notification, une seule fois
// Tout passe par les fonctions : aucune règle Firestore à publier (règle Storage « suivi/pieces » : dépôt seulement).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  nettoyerMission, controlerMission, differencesMission, nettoyerEvenement, controlerEvenement, nettoyerAlerte, controlerAlerte,
  tableauSuivi, contenuReleve, etapesOuvertes, peutSaisirSuivi, peutValiderSuivi, peutConsulterSuivi, TYPES_EVENEMENT, alerteOuverte,
  dateHeure, heureCourte, APPRECIATIONS, resumeComportement,
} from "./shared/suivi-convois/index.js";
import { VALIDEUR_HSE } from "./shared/caisse/circuit.js";
import { fusionnerConfigOps, estChauffeur } from "./shared/operations/index.js";
import {
  nettoyerObservationCamera, controlerObservationCamera, camionsDuJour, alerteObservation, urgenteObservation, resumeObservation,
  titreAlerteObservation, chauffeursDuJour, modificationConstatee, texteModification, declarantsConduite, chauffeursRation,
} from "./shared/suivi-convois/rapport-camera.js";
import { couperAuMot } from "./shared/texte.js";
import { journaliser } from "./journal-notifications.js";

const db = () => getFirestore();
class ErreurSuivi extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurSuivi(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const idPropre = (s) => { const id = texte(s, 80); if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) refus("Identifiant de saisie invalide.", "invalid-argument"); return id; };
const lireConfig = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const JOUR = 86400000;
const DUREE_LIEN_MS = 5 * 60 * 1000;

async function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  if (u.support && !u.nom) u.nom = "SUPPORT TECHNIQUE";
  return u;
}
async function contexte(request, niveau = "consulter") {
  const u = await utilisateur(request);
  const cfg = await lireConfig();
  const ok = niveau === "valider" ? peutValiderSuivi(u, cfg) : niveau === "saisir" ? peutSaisirSuivi(u, cfg) : peutConsulterSuivi(u, cfg);
  if (!ok) {
    refus(niveau === "valider" ? "Réservé au responsable des opérations, au coordinateur et à la Direction."
      : niveau === "saisir" ? "Réservé aux agents de suivi des convois, aux dispatcheurs, au coordinateur et à la Direction."
        : "Le suivi des convois est réservé aux comptes du module Opérations.", "permission-denied");
  }
  return { u, cfg };
}

// ---------------------------------------------------------------- Notifications (cloche et téléphone)
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message, { mission = "", urgent = false, url = "" } = {}) {
  const liste = [...new Set((uids || []).filter(Boolean))];
  if (!liste.length) return 0;
  const msg = { ...message, corps: couperAuMot(message.corps, 400), url: url || `/?module=operations&suivi=${encodeURIComponent(mission)}` };
  await journaliser(liste, msg, "operations");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: msg.titre, corps: msg.corps, url: msg.url, tag: msg.tag || "suivi-convois", ...(urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: urgent ? "high" : "normal", TTL: "43200" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Agent en poste : l'agent entrant de la dernière relève (7 jours) */
async function agentEnPoste() {
  const s = await db().collection("suivi_releves").where("at", ">=", Date.now() - 7 * JOUR).get();
  const r = s.docs.map((d) => d.data()).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  return r?.entrant?.uid || null;
}
/** Personnes concernées : agent de la mission, agent en poste, agents de suivi ; pour une alerte, aussi le coordinateur et
 *  le responsable des opérations */
async function concernes(mission, cfg, { alerte = false } = {}) {
  const uids = [mission?.agent?.uid, await agentEnPoste(), ...(cfg.agentsSuivi || []).map((x) => x.uid)];
  if (alerte) uids.push(...(cfg.coordinateurs || []).map((x) => x.uid), ...(cfg.responsables || []).map((x) => x.uid));
  return [...new Set(uids.filter(Boolean))];
}

/** Comptes HSE : profil HSE, responsables HSE des Opérations, responsable HSE nommé */
async function uidsHse(cfg) {
  const [profil, nomme] = await Promise.all([
    db().collection("utilisateurs").where("roleCaisse", "==", "HSE").get(),
    db().collection("utilisateurs").where("nom", "==", VALIDEUR_HSE).get(),
  ]);
  return [...new Set([...profil.docs, ...nomme.docs].filter((d) => d.data().actif !== false).map((d) => d.id).concat((cfg.hse || []).map((x) => x.uid)))];
}
/** Observation du chauffeur : « à améliorer » → HSE ; « à risque » ou « danger immédiat » → HSE, coordinateur, responsable
 *  des opérations, agents de suivi (urgent pour un danger) ; « bon comportement » → personne n'est dérangé */
async function prevenirComportement(e, mission, plaque, cfg) {
  const c = e.comportement || {};
  if (!c.appreciation || c.appreciation === "bon") return 0;
  const uids = await uidsHse(cfg);
  if (["risque", "danger"].includes(c.appreciation)) uids.push(...await concernes(mission, cfg, { alerte: true }));
  const danger = c.appreciation === "danger";
  return prevenir(uids, {
    titre: `${danger ? "🚨 Danger immédiat" : APPRECIATIONS[c.appreciation].libelle} — chauffeur ${c.conducteur} (${plaque})`,
    corps: `${mission.ref} · ${heureCourte(e.at)} : ${resumeComportement(c)}.${e.faits ? ` ${e.faits}` : ""} Mesure : ${(c.mesures || []).join(", ") || "—"}${c.consigne ? ` (${c.consigne})` : ""}.`,
    tag: `suivi-comportement-${e.id || ""}`,
  }, { mission: mission.id, urgent: danger });
}

// ---------------------------------------------------------------- Lectures
async function parMissions(collection, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 30) {
    const s = await db().collection(collection).where("mission", "in", ids.slice(i, i + 30)).get();
    out.push(...s.docs.map((d) => ({ id: d.id, ...d.data() })));
  }
  return out;
}
async function lireMission(id) {
  const s = await db().doc(`suivi_missions/${texte(id, 80)}`).get();
  if (!s.exists) refus("Mission introuvable.", "not-found");
  return { id: s.id, ...s.data() };
}
async function lireDonnees({ joursFermes = 30 } = {}) {
  const [actives, recentes, ouvertes] = await Promise.all([
    db().collection("suivi_missions").where("statut", "in", ["brouillon", "en_cours"]).get(),
    db().collection("suivi_missions").where("majLe", ">=", Date.now() - joursFermes * JOUR).get(),
    db().collection("suivi_alertes").where("statut", "==", "ouverte").get(),
  ]);
  const missions = new Map();
  for (const d of [...actives.docs, ...recentes.docs]) missions.set(d.id, { id: d.id, ...d.data() });
  const ids = [...missions.keys()];
  const evenements = await parMissions("suivi_evenements", ids);
  const alertes = new Map((await parMissions("suivi_alertes", ids)).map((a) => [a.id, a]));
  for (const d of ouvertes.docs) alertes.set(d.id, { id: d.id, ...d.data() });
  return { missions: [...missions.values()], evenements, alertes: [...alertes.values()] };
}

async function listerSuiviConvois(request) {
  const { u, cfg } = await contexte(request);
  const d = await lireDonnees({ joursFermes: Math.min(90, Math.max(1, Number(request.data?.jours) || 30)) });
  const releves = (await db().collection("suivi_releves").where("at", ">=", Date.now() - 14 * JOUR).get()).docs
    .map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20);
  const agents = [...new Map([...(cfg.agentsSuivi || []), ...(cfg.dispatcheurs || []), ...(cfg.coordinateurs || []), ...(cfg.responsables || [])]
    .map((x) => [x.uid, { uid: x.uid, nom: x.nom }])).values()];
  return { ...d, releves, agents, droits: { saisie: peutSaisirSuivi(u, cfg), validation: peutValiderSuivi(u, cfg) }, maintenant: Date.now() };
}

async function referentielsSuivi(request) {
  await contexte(request);
  const [fin, perso, missions] = await Promise.all([
    db().doc("fin_config/config").get(), db().doc("caisse_config/personnel").get(), db().collection("suivi_missions").where("majLe", ">=", Date.now() - 365 * JOUR).get(),
  ]);
  const clients = new Set();
  for (const c of fin.data()?.clients || []) { const n = texte(typeof c === "string" ? c : c?.nom, 120); if (n) clients.add(n); }
  for (const m of missions.docs) { const n = texte(m.data().client, 120); if (n) clients.add(n); }
  const personnel = (perso.data()?.personnel || []).filter((p) => p?.nom).map((p) => ({ nom: texte(p.nom, 80), poste: texte(p.poste, 80), telephone: texte(p.telephone, 20), categorie: texte(p.categorie, 60) }));
  return { clients: [...clients].sort((a, b) => a.localeCompare(b, "fr")), personnel };
}

// ---------------------------------------------------------------- Missions
async function prochaineReference(tx, maintenant) {
  const d = new Date(maintenant).toISOString();
  const cle = `compteurs/SC-${d.slice(0, 4)}-${d.slice(5, 7)}`;
  const s = await tx.get(db().doc(cle));
  const n = (s.exists ? Number(s.data().n) || 0 : 0) + 1;
  tx.set(db().doc(cle), { n }, { merge: true });
  return `SC-${d.slice(2, 4)}${d.slice(5, 7)}-${String(n).padStart(3, "0")}`;
}

async function enregistrerMissionSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const id = idPropre(request.data?.id);
  const m = nettoyerMission(request.data?.mission || {});
  const motif = texte(request.data?.motif, 300);
  const ref = db().doc(`suivi_missions/${id}`);
  const evts = (await db().collection("suivi_evenements").where("mission", "==", id).get()).docs.map((d) => d.data()).filter((e) => !e.annule);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const maintenant = Date.now();
    if (!s.exists) {
      const refMission = await prochaineReference(tx, maintenant);
      tx.set(ref, { ...m, ref: refMission, statut: "brouillon", creePar: signature(u), creeLe: maintenant, majLe: maintenant, histo: [{ at: maintenant, par: signature(u), action: "Mission créée (brouillon)" }] });
      return { id, ref: refMission, statut: "brouillon" };
    }
    const avant = s.data();
    if (!["brouillon", "en_cours"].includes(avant.statut)) refus("Cette mission est close : elle ne se modifie plus.");
    // L'annulation d'une étape et les corrections passées restent celles du serveur
    for (const v of m.vehicules) {
      const va = (avant.vehicules || []).find((x) => x.id === v.id);
      if (!va) continue;
      if (va.corrections) v.corrections = va.corrections;
      for (const e of v.etapes) { const ea = va.etapes.find((x) => x.id === e.id); if (ea?.annulee) e.annulee = ea.annulee; else delete e.annulee; }
    }
    const histo = [...(avant.histo || [])];
    if (avant.statut === "en_cours") {
      // Jamais retirer un véhicule ou une étape qui a déjà des événements (annuler l'étape avec un motif)
      for (const va of avant.vehicules || []) {
        const v = m.vehicules.find((x) => x.id === va.id);
        if (!v && evts.some((e) => e.vehicule === va.id)) refus(`${va.plaque} a déjà des événements : il ne peut pas être retiré de la mission.`);
        for (const ea of va.etapes || []) if (v && !v.etapes.some((x) => x.id === ea.id) && evts.some((e) => e.etape === ea.id)) refus(`L'étape ${ea.destination} de ${va.plaque} a déjà des événements : annulez-la avec un motif.`);
      }
      const ko = controlerMission(m);
      if (ko.length) refus(`Mission incomplète : ${ko.slice(0, 4).join(" ; ")}.`, "invalid-argument");
      const diff = differencesMission({ ...avant, vehicules: avant.vehicules || [] }, m);
      if (!diff.length) return { id, ref: avant.ref, statut: avant.statut, inchange: true };
      if (diff.some((x) => x.sensible) && motif.length < 4) refus("Mission en cours : indiquez le motif du changement (plaque, remorque, chauffeur, destination ou client).", "invalid-argument");
      for (const x of diff.filter((d) => d.vehicule && d.sensible)) {
        const v = m.vehicules.find((y) => y.id === x.vehicule);
        if (v) v.corrections = [...(v.corrections || []), { at: maintenant, par: signature(u), motif, champ: x.champ, avant: x.avant, apres: x.apres }];
      }
      histo.push({ at: maintenant, par: signature(u), action: `Mission modifiée : ${diff.map((x) => `${x.champ}${x.avant || x.apres ? ` (${x.avant || "—"} → ${x.apres || "—"})` : ""}`).join(" ; ")}`, ...(motif ? { motif } : {}) });
    } else histo.push({ at: maintenant, par: signature(u), action: "Brouillon enregistré" });
    tx.set(ref, { ...m, majLe: maintenant, majPar: signature(u), histo: histo.slice(-200) }, { merge: true });
    return { id, ref: avant.ref, statut: avant.statut };
  });
}

async function lancerMissionSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const m = await lireMission(request.data?.id);
  if (m.statut !== "brouillon") refus("La mission est déjà lancée.");
  const ko = controlerMission(nettoyerMission(m));
  if (ko.length) refus(`À compléter avant de lancer : ${ko.slice(0, 5).join(" ; ")}.`, "invalid-argument");
  const at = Date.now();
  await db().doc(`suivi_missions/${m.id}`).update({ statut: "en_cours", lanceLe: at, majLe: at, histo: [...(m.histo || []), { at, par: signature(u), action: "Mission lancée" }] });
  return { ok: true };
}

// ---------------------------------------------------------------- Événements
async function ecrireAlerte(id, a, mission, u, cfg, { depuis = "" } = {}) {
  const v = mission.vehicules.find((x) => x.id === a.vehicule);
  if (!v) refus("Véhicule introuvable dans la mission.", "invalid-argument");
  const ko = controlerAlerte(a);
  if (ko.length) refus(`Alerte à compléter : ${ko.join(" ; ")}.`, "invalid-argument");
  const at = Date.now();
  const doc = { ...a, id, mission: mission.id, ref: mission.ref, plaque: v.plaque, statut: "ouverte", par: signature(u), saisiLe: at, majLe: at, suites: [] };
  await db().doc(`suivi_alertes/${id}`).create(doc);
  await prevenir(await concernes(mission, cfg, { alerte: true }), {
    titre: `Alerte convoi ${mission.ref} — ${v.plaque}`,
    corps: `${a.motif}${a.detail ? ` : ${a.detail}` : ""}. Prévenu : ${a.prevenu}. Responsable : ${a.responsable}. Prochain point à ${heureCourte(a.echeance)}.${depuis}`,
    tag: `suivi-alerte-${id}`,
  }, { mission: mission.id, urgent: true });
  return doc;
}

async function ajouterEvenementSuivi(request) {
  const { u, cfg } = await contexte(request, "saisir");
  const id = idPropre(request.data?.id);
  const ref = db().doc(`suivi_evenements/${id}`);
  if ((await ref.get()).exists) return { id, deja: true };
  const e = nettoyerEvenement(request.data?.evenement || {});
  const mission = await lireMission(e.mission);
  if (mission.statut !== "en_cours") refus(mission.statut === "brouillon" ? "Lancez d'abord la mission." : "Cette mission est close.");
  const evenements = (await db().collection("suivi_evenements").where("mission", "==", mission.id).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const ko = controlerEvenement(e, { mission, evenements });
  if (ko.length) refus(`À compléter : ${ko.join(" ; ")}.`, "invalid-argument");
  const v = mission.vehicules.find((x) => x.id === e.vehicule);
  const at = Date.now();
  try {
    await ref.create({ ...e, id, plaque: v.plaque, saisiLe: at, par: signature(u) });
  } catch {
    return { id, deja: true };
  }
  await db().doc(`suivi_missions/${mission.id}`).update({ majLe: at });
  if (e.type === "comportement") await prevenirComportement({ ...e, id }, mission, v.plaque, cfg).catch(() => 0);
  if (e.type === "incident") { // le HSE est prévenu de tout incident en convoi (21/12/2026)
    const { alerteHse } = await import("./alertes-hse.js");
    const { messageIncidentConvoi } = await import("./shared/hse/alertes.js");
    await alerteHse({ ...messageIncidentConvoi({ mission, plaque: v.plaque, faits: e.faits || "", lieu: e.lieu || "" }), url: "/?module=hse&vue=tableau" }, { cle: `convoi_${id}` });
  }
  let alerte = null;
  if (TYPES_EVENEMENT[e.type]?.alerte && request.data?.alerte) {
    const a = nettoyerAlerte({ ...request.data.alerte, mission: mission.id, vehicule: e.vehicule, evenement: id });
    if (!a.detail) a.detail = e.faits;
    alerte = await ecrireAlerte(`${id}-a`, a, mission, u, cfg).catch((err) => ({ erreur: err.message }));
  }
  return { id, ok: true, alerte };
}

const CHAMPS_CORRIGEABLES = ["at", "lieu", "faits", "source", "contact", "prochainPoint", "motif", "consignePar", "consigne", "aDestination", "livres", "receptionnaire", "bonNumero", "etape", "comportement"];
async function corrigerEvenementSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de la correction.", "invalid-argument");
  const ref = db().doc(`suivi_evenements/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists) refus("Événement introuvable.", "not-found");
  const avant = s.data();
  if (avant.annule) refus("Cet événement est déjà annulé.");
  const mission = await lireMission(avant.mission);
  if (mission.statut !== "en_cours") refus("Mission close : les corrections ne sont plus possibles.");
  const at = Date.now();
  if (request.data?.annuler === true) {
    await ref.update({ annule: { at, par: signature(u), motif }, corrections: [...(avant.corrections || []), { at, par: signature(u), motif, annulation: true }] });
    return { ok: true };
  }
  const n = nettoyerEvenement({ ...avant, ...(request.data?.champs || {}), type: avant.type, mission: avant.mission, vehicule: avant.vehicule });
  const anciennes = {};
  for (const k of CHAMPS_CORRIGEABLES) if (JSON.stringify(n[k] ?? null) !== JSON.stringify(avant[k] ?? null)) anciennes[k] = avant[k] ?? null;
  if (!Object.keys(anciennes).length) refus("Rien n'a changé.");
  const autres = (await db().collection("suivi_evenements").where("mission", "==", mission.id).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.id !== s.id);
  const ko = controlerEvenement(n, { mission, evenements: autres });
  if (ko.length) refus(`À compléter : ${ko.join(" ; ")}.`, "invalid-argument");
  const maj = Object.fromEntries(Object.keys(anciennes).map((k) => [k, n[k] ?? null]));
  await ref.update({ ...maj, corrections: [...(avant.corrections || []), { at, par: signature(u), motif, avant: anciennes }] });
  await db().doc(`suivi_missions/${mission.id}`).update({ majLe: at });
  return { ok: true };
}

// ---------------------------------------------------------------- Alertes
async function signalerAlerteSuivi(request) {
  const { u, cfg } = await contexte(request, "saisir");
  const id = idPropre(request.data?.id);
  if ((await db().doc(`suivi_alertes/${id}`).get()).exists) return { id, deja: true };
  const a = nettoyerAlerte(request.data?.alerte || {});
  const mission = await lireMission(a.mission);
  if (mission.statut !== "en_cours") refus("Les alertes se signalent sur une mission en cours.");
  await ecrireAlerte(id, a, mission, u, cfg);
  return { id, ok: true };
}
async function suivreAlerteSuivi(request) {
  const { u, cfg } = await contexte(request, "saisir");
  const ref = db().doc(`suivi_alertes/${texte(request.data?.id, 90)}`);
  const s = await ref.get();
  if (!s.exists) refus("Alerte introuvable.", "not-found");
  const a = s.data();
  if (!alerteOuverte(a)) refus("Cette alerte est déjà résolue.");
  const at = Date.now();
  const txt = texte(request.data?.texte, 600);
  if (request.data?.resoudre === true) {
    if (txt.length < 4) refus("Indiquez comment l'alerte a été résolue.", "invalid-argument");
    await ref.update({ statut: "resolue", resolution: { at, par: signature(u), texte: txt }, majLe: at });
    const mission = await lireMission(a.mission).catch(() => null);
    if (mission) await prevenir(await concernes(mission, cfg, { alerte: true }), { titre: `Alerte résolue — ${a.plaque}`, corps: `${a.motif} : ${txt}`, tag: `suivi-alerte-${s.id}` }, { mission: a.mission });
    return { ok: true };
  }
  if (txt.length < 2) refus("Indiquez la suite donnée (personne prévenue, consigne, décision).", "invalid-argument");
  const echeance = Number.isFinite(Number(request.data?.echeance)) ? Number(request.data.echeance) : null;
  const responsable = texte(request.data?.responsable, 120);
  await ref.update({
    suites: [...(a.suites || []), { at, par: signature(u), texte: txt, ...(echeance ? { echeance } : {}), ...(responsable ? { responsable } : {}) }],
    ...(echeance ? { echeance } : {}), ...(responsable ? { responsable } : {}), majLe: at,
  });
  return { ok: true };
}

// ---------------------------------------------------------------- Étapes, rapport, clôture
async function annulerEtapeSuivi(request) {
  const { u } = await contexte(request, "valider");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const m = await lireMission(request.data?.mission);
  if (m.statut !== "en_cours") refus("Seule une mission en cours se modifie.");
  const at = Date.now();
  let trouve = null;
  const vehicules = m.vehicules.map((v) => (v.id !== request.data?.vehicule ? v : {
    ...v, etapes: v.etapes.map((e) => (e.id !== request.data?.etape ? e : (trouve = { ...e, annulee: { at, par: signature(u), motif } }))),
  }));
  if (!trouve) refus("Étape introuvable.", "not-found");
  const plaque = vehicules.find((v) => v.id === request.data.vehicule).plaque;
  await db().doc(`suivi_missions/${m.id}`).update({ vehicules, majLe: at, histo: [...(m.histo || []), { at, par: signature(u), action: `Étape ${trouve.destination} de ${plaque} annulée`, motif }] });
  return { ok: true };
}
async function annulerMissionSuivi(request) {
  const { u } = await contexte(request, "valider");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const m = await lireMission(request.data?.id);
  if (!["brouillon", "en_cours"].includes(m.statut)) refus("Mission déjà close.");
  const at = Date.now();
  await db().doc(`suivi_missions/${m.id}`).update({ statut: "annulee", annulation: { at, par: signature(u), motif }, majLe: at, histo: [...(m.histo || []), { at, par: signature(u), action: "Mission annulée", motif }] });
  return { ok: true };
}
async function enregistrerRapportSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const m = await lireMission(request.data?.id);
  if (m.statut === "annulee") refus("Mission annulée.");
  if (m.statut === "cloturee") refus("Mission clôturée : le rapport final est figé.");
  const at = Date.now();
  const rapport = {
    conclusion: String(request.data?.conclusion ?? "").trim().slice(0, 3000), observations: String(request.data?.observations ?? "").trim().slice(0, 3000),
    consignes: String(request.data?.consignes ?? "").trim().slice(0, 3000), par: signature(u), at,
  };
  await db().doc(`suivi_missions/${m.id}`).update({ rapport, majLe: at });
  return { ok: true };
}
async function cloturerMissionSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const m = await lireMission(request.data?.id);
  if (m.statut !== "en_cours") refus("Seule une mission en cours se clôture.");
  const evts = (await db().collection("suivi_evenements").where("mission", "==", m.id).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const ouvertes = etapesOuvertes(m, evts);
  if (ouvertes.length) refus(`Clôture impossible : ${ouvertes.map((o) => `${o.plaque} à ${o.destination}`).join(", ")} pas encore réceptionné(e). Saisissez la réception ou faites annuler l'étape (motif).`);
  const at = Date.now();
  await db().doc(`suivi_missions/${m.id}`).update({ statut: "cloturee", cloture: { at, par: signature(u) }, majLe: at, histo: [...(m.histo || []), { at, par: signature(u), action: "Mission clôturée" }] });
  return { ok: true };
}

// ---------------------------------------------------------------- Relève
async function passerReleveSuivi(request) {
  const { u } = await contexte(request, "saisir");
  const id = idPropre(request.data?.id);
  const ref = db().doc(`suivi_releves/${id}`);
  if ((await ref.get()).exists) return { id, deja: true };
  const uidEntrant = texte(request.data?.entrant, 128);
  if (!uidEntrant || uidEntrant === u.uid) refus("Choisissez l'agent qui prend la relève.", "invalid-argument");
  const compte = (await db().doc(`utilisateurs/${uidEntrant}`).get()).data();
  if (!compte || compte.actif === false) refus("Agent entrant introuvable.", "not-found");
  const donnees = await lireDonnees({ joursFermes: 0 });
  const at = Date.now();
  const contenu = contenuReleve(donnees, at);
  const doc = { id, at, sortant: signature(u), entrant: { uid: uidEntrant, nom: texte(compte.nom, 80) }, note: String(request.data?.note ?? "").trim().slice(0, 2000), contenu,
    missions: [...new Set(contenu.vehicules.map((v) => v.mission))] };
  await ref.create(doc);
  await prevenir([uidEntrant], {
    titre: "Relève du suivi des convois",
    corps: `${u.nom} vous passe la relève : ${contenu.vehicules.length} véhicule(s) suivi(s), ${contenu.alertes.length} alerte(s) ouverte(s), ${contenu.actions.length} action(s) à reprendre.`,
    tag: `suivi-releve-${id}`,
  }, { mission: "", urgent: true });
  return { id, ok: true, contenu };
}

// ---------------------------------------------------------------- Pièces jointes (lien signé de 5 minutes)
async function ouvrirPieceSuivi(request) {
  await contexte(request);
  const path = texte(request.data?.path, 300);
  if (!/^suivi\/pieces\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(path)) refus("Pièce jointe inconnue.", "invalid-argument");
  const f = getStorage().bucket().file(path);
  const [existe] = await f.exists();
  if (!existe) refus("Pièce jointe introuvable.", "not-found");
  const [url] = await f.getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4" });
  return { url };
}

// ---------------------------------------------------------------- Points de suivi échus (planificateur)
export async function tournerPointsSuivi(maintenant = Date.now()) {
  const cfg = await lireConfig();
  const d = await lireDonnees({ joursFermes: 0 });
  const t = tableauSuivi(d, maintenant);
  let envoyes = 0;
  for (const p of t.points) {
    const cle = p.cle.replace(/[/]/g, "_").slice(0, 300);
    const ref = db().doc(`suivi_notifs/${cle}`);
    try { await ref.create({ at: maintenant, mission: p.mission?.id || "" }); } catch { continue; }
    const mission = p.mission || d.missions.find((m) => m.id === p.alerte?.mission);
    if (!mission) continue;
    await prevenir(await concernes(mission, cfg, { alerte: p.sorte === "alerte" }), {
      titre: `Point de suivi échu — ${mission.ref}`,
      corps: `${p.libelle}. Dernière information : ${p.vehicule?.dernier ? `${dateHeure(p.vehicule.dernier.at)}${p.vehicule.position ? `, ${p.vehicule.position.lieu}` : ""}` : "voir la mission"}.`,
      tag: `suivi-point-${cle}`,
    }, { mission: mission.id, urgent: true });
    envoyes++;
  }
  return { points: t.points.length, envoyes };
}
export const pointsSuiviEchus = onSchedule({ schedule: "every 15 minutes", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerPointsSuivi());


// ---------------------------------------------------------------- Rapport caméras (v620, 30/12/2026)
// Module épuré des agents de suivi : chaque camion du jour avec son chauffeur ; rapport = comportement, ÉPI, fatigue.
const jourAbidjan = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const dateDemandee = (d) => {
  const auj = jourAbidjan();
  const v = /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d : auj;
  if (v > auj) refus("Pas de rapport pour un jour à venir.", "invalid-argument");
  return v;
};
const duJour = (col, d, champs) => {
  const q = db().collection(col).where("date", "==", d);
  return (q.select && champs ? q.select(...champs) : q).get().then((s) => s.docs.map((x) => ({ id: x.id, ...x.data() }))).catch(() => []);
};
async function lireObservationsCamera(d) {
  const s = await db().collection("suivi_evenements").where("date", "==", d).get().catch(() => ({ docs: [] }));
  return s.docs.map((x) => ({ id: x.id, ...x.data() })).filter((e) => e.camera === true);
}
const CHAMPS_JOURS_CAMERA = ["nom", "uid", "site", "situation", "etat", "service", "details", "soir", "second", "photoAgent", "photo", "autonome", "fonction", "declaration", "decision"];
const CHAMPS_CONVOIS_CAMERA = ["statut", "contexte", "depart", "destination", "vehicules", "reprise"];
async function camionsSuiviCamera(request) {
  const { u, cfg } = await contexte(request, "consulter");
  const d = dateDemandee(request.data?.date);
  const [jours, convois, observations, perso] = await Promise.all([
    duJour("pointage_jours", d, CHAMPS_JOURS_CAMERA),
    duJour("ops_convois", d, CHAMPS_CONVOIS_CAMERA),
    lireObservationsCamera(d),
    db().doc("caisse_config/personnel").get().then((x) => x.data()?.personnel || []).catch(() => []),
  ]);
  return {
    date: d,
    camions: camionsDuJour({ jours, convois, observations }),
    // v624 : pour changer le chauffeur constaté, avec la photo de son pointage du jour
    chauffeurs: chauffeursDuJour(jours),
    personnel: perso.filter((p) => p?.nom && estChauffeur(p)).map((p) => ({ nom: String(p.nom).toUpperCase(), poste: String(p.poste || "").slice(0, 60) })),
    observations: observations.sort((a, b) => (b.at || 0) - (a.at || 0)),
    peutSaisir: peutSaisirSuivi(u, cfg),
    peutAnnulerTout: peutValiderSuivi(u, cfg),
    moi: u.uid,
  };
}
/** Fatigue marquée, « à risque » ou danger : HSE, agents de suivi, coordinateurs, responsables des opérations, superviseurs
 *  du site (et la Direction si le chauffeur s'endort ou en danger immédiat) ; « à améliorer » : HSE seulement */
async function prevenirObservationCamera(o, id, cfg) {
  const a = o.comportement?.appreciation;
  if (a === "bon" && !(o.fatigue && o.fatigue !== "eveille")) return 0;
  const uids = await uidsHse(cfg);
  if (alerteObservation(o)) {
    uids.push(...await concernes(null, cfg, { alerte: true }));
    uids.push(...(cfg.superviseurs || []).filter((x) => o.site && (x.sites || []).includes(o.site)).map((x) => x.uid));
    if (urgenteObservation(o)) {
      const dg = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get().catch(() => ({ docs: [] }));
      uids.push(...dg.docs.filter((x) => x.data().actif !== false).map((x) => x.id));
    }
  }
  return prevenir(uids, {
    titre: titreAlerteObservation(o),
    corps: `${heureCourte(o.at)}${o.site ? ` · ${o.site}` : ""} : ${resumeObservation(o)}.${o.note ? ` ${o.note}` : ""} Mesure : ${(o.comportement?.mesures || []).join(", ") || "—"}.`,
    tag: `suivi-camera-${id}`,
  }, { urgent: urgenteObservation(o), url: "/?module=suivi_camera" });
}
/** Changement constaté (v624) : service des opérations (responsables, coordinateurs, superviseurs du site) et Direction */
async function prevenirModificationCamera(o, m, u, id, cfg) {
  const uids = [...(cfg.responsables || []), ...(cfg.coordinateurs || [])].map((x) => x.uid);
  uids.push(...(cfg.superviseurs || []).filter((x) => o.site && (x.sites || []).includes(o.site)).map((x) => x.uid));
  const dg = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get().catch(() => ({ docs: [] }));
  uids.push(...dg.docs.filter((x) => x.data().actif !== false).map((x) => x.id));
  return prevenir([...new Set(uids.filter((x) => x && x !== u.uid))], {
    titre: `🔁 Changement constaté aux caméras : ${o.immat}`,
    corps: couperAuMot(`${heureCourte(o.at)}${o.site ? ` · ${o.site}` : ""} — ${u.nom} a constaté : ${texteModification(m)}.${o.note ? ` ${o.note}` : ""}`, 400),
    tag: `suivi-camera-modif-${id}`,
  }, { url: "/?module=suivi_camera" });
}
/** Changement constaté (v624, suite) : notification URGENTE au service financier (la ration du jour est à vérifier), aux
 *  superviseurs qui ont déclaré ces chauffeurs en conduite (pointage assisté ou confirmation) et à la RH */
async function prevenirRationCamera(o, m, u, id, jours) {
  const [compta, pt, rh, comptes] = await Promise.all([
    db().collection("utilisateurs").where("roleCaisse", "in", ["RAF", "CAISSE"]).get().catch(() => ({ docs: [] })),
    db().doc("pointage_config/config").get().catch(() => null),
    db().doc("rh_config/config").get().catch(() => null),
    db().collection("utilisateurs").where("nom", "==", "YTE FATIMAH KPILE").get().catch(() => ({ docs: [] })),
  ]);
  const actifs = (s) => s.docs.filter((x) => x.data().actif !== false).map((x) => x.id);
  const finance = actifs(compta);
  const rhUids = [...(pt?.data()?.rhUids || []), ...(rh?.data()?.habiliteUids || []), ...actifs(comptes)];
  const noms = chauffeursRation(m).join(", ");
  const quoi = texteModification(m);
  const lieu = `${heureCourte(o.at)}${o.site ? ` · ${o.site}` : ""}`;
  const tag = `suivi-camera-ration-${id}`;
  const declarants = declarantsConduite(jours, m).filter((x) => x.uid !== u.uid);
  const exclus = new Set([u.uid, ...declarants.map((x) => x.uid)]);
  const n1 = await prevenir([...new Set([...finance, ...rhUids])].filter((x) => !exclus.has(x)), {
    titre: `🚨 URGENT — Ration à vérifier : ${o.immat}`,
    corps: `${lieu} — ${u.nom} (suivi des convois) a constaté aux caméras : ${quoi}. Vérifiez la ration du jour de ${noms} avant tout paiement.`,
    tag,
  }, { urgent: true, url: "/?module=suivi_camera" }).catch(() => 0);
  let n2 = 0;
  for (const d of declarants) {
    n2 += await prevenir([d.uid], {
      titre: `🚨 URGENT — Conduite contestée aux caméras : ${o.immat}`,
      corps: `${lieu} — vous avez ${d.roles.join(" et ")} ${d.chauffeurs.join(", ")} en conduite. ${u.nom} (suivi des convois) a constaté : ${quoi}. Vérifiez le pointage : la ration du jour en dépend.`,
      tag: `${tag}-${d.uid}`,
    }, { urgent: true, url: "/?module=pointage" }).catch(() => 0);
  }
  return n1 + n2;
}
async function enregistrerObservationCamera(request) {
  const { u, cfg } = await contexte(request, "saisir");
  const id = idPropre(request.data?.id);
  const ref = db().doc(`suivi_evenements/${id}`);
  if ((await ref.get()).exists) return { id, deja: true };
  const o = nettoyerObservationCamera(request.data?.observation || {});
  const ko = controlerObservationCamera(o);
  if (ko.length) refus(`À compléter : ${ko.join(" ; ")}.`, "invalid-argument");
  const at = Date.now();
  const date = jourAbidjan(at);
  // v624 : ce que l'agent constate est comparé aux données du jour (pointage, convois), relues ici
  const [jours, convois] = await Promise.all([duJour("pointage_jours", date, CHAMPS_JOURS_CAMERA), duJour("ops_convois", date, CHAMPS_CONVOIS_CAMERA)]);
  const modification = modificationConstatee({ prevuImmat: o.prevuImmat, immat: o.immat, chauffeur: o.chauffeur, camions: camionsDuJour({ jours, convois }) });
  const doc = {
    id, type: "comportement", camera: true, mission: null, vehicule: null, source: "camera_int", sansPosition: true,
    date, at, saisiLe: at, plaque: o.immat, site: o.site, service: o.service, convoi: o.convoi,
    fatigue: o.fatigue, comportement: o.comportement, faits: o.note, note: o.note, par: signature(u),
    ...(o.prevuImmat ? { prevuImmat: o.prevuImmat } : {}), ...(modification ? { modification } : {}),
  };
  try { await ref.create(doc); } catch { return { id, deja: true }; }
  const prevenus = await prevenirObservationCamera({ ...o, at }, id, cfg).catch(() => 0);
  const modifPrevenus = modification ? (await prevenirModificationCamera({ ...o, at }, modification, u, id, cfg).catch(() => 0))
    + (await prevenirRationCamera({ ...o, at }, modification, u, id, jours).catch(() => 0)) : 0;
  return { id, ok: true, prevenus, modification: modification ? texteModification(modification) : "", modifPrevenus };
}
async function annulerObservationCamera(request) {
  const { u, cfg } = await contexte(request, "saisir");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation.", "invalid-argument");
  const ref = db().doc(`suivi_evenements/${texte(request.data?.id, 80)}`);
  const s = await ref.get();
  if (!s.exists || s.data().camera !== true) refus("Observation introuvable.", "not-found");
  const e = s.data();
  if (e.annule) return { ok: true, deja: true };
  if (e.par?.uid !== u.uid && !peutValiderSuivi(u, cfg)) refus("Seul l'agent qui l'a faite, le coordinateur ou la Direction peut annuler cette observation.", "permission-denied");
  await ref.update({ annule: true, annulation: { motif, par: signature(u), at: Date.now() } });
  return { ok: true };
}

export const COMMANDES_SUIVI_CONVOIS = {
  camionsSuiviCamera, enregistrerObservationCamera, annulerObservationCamera,
  listerSuiviConvois, referentielsSuivi, enregistrerMissionSuivi, lancerMissionSuivi, ajouterEvenementSuivi, corrigerEvenementSuivi,
  signalerAlerteSuivi, suivreAlerteSuivi, annulerEtapeSuivi, annulerMissionSuivi, enregistrerRapportSuivi, cloturerMissionSuivi,
  passerReleveSuivi, ouvrirPieceSuivi,
};
