// =============================================================
// Module Coursier (Mme SOULAMA, 14/12/2026) — logique : shared/coursiers/index.js.
//  - Tout collaborateur demande une course et voit les courses à faire de chaque coursier, avec leur charge.
//  - L'agent est toujours prévenu quand le coursier choisi est trop chargé (5 courses ou plus), avec le moins chargé.
//  - Le coursier commence, termine (remis à…) ou signale une course non faite ; le demandeur est prévenu.
//  - Collection `courses` lue et écrite par les commandes seulement : aucune règle à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  estCoursier, estDirectionCourses, nettoyerCourse, controlerCourse, chargesCoursiers, coursierConseille, alerteTropCharge,
  agirSurCourse, numeroCourse, libelleCourse, OUVERTS, ROLE_COURSIER, posteCoursier, cleZone, libelleZone, coursierDeZone,
  aRegrouper, prochaineDansZone, suivanteApresAttente, texteAttente, peutConfirmerPresenceCoursier, presencesCoursiers, estJourneeCoursier,
} from "./shared/coursiers/index.js";
import { horloge } from "./shared/pointage/index.js";
import { prevenir } from "./arrivees.js";
import { lireCoursesAbidjanaise, lireCourseAbidjanaise, majCourseAbidjanaise, lireCoursesLsGereesAbidjanaise, enregistrerCopieAbidjanaise } from "./abidjanaise.js";
import {
  apresHeureFin, courseHorsService, lendemain, idService, questionDue, reponseService, etatsService, conseilleSoir, enFinDeService,
  MESSAGE_CONFIRMER_SOIR, heureLisible, jourDe,
} from "./shared/coursiers/service.js";
import {
  coursesAbidjanaise, debutFinisAbj, MESSAGE_COURSE_ABIDJANAISE, coursierLsPour, courseDepuisAbidjanaise, OUVERTS_ABJ, champsVersAbidjanaise,
  PREFIXE_EXTERNE, estCoursierExterne, retoursAAppliquer, appliquerRetour,
} from "./shared/coursiers/abidjanaise.js";

const db = () => getFirestore();
const PREFIXE_PHOTO = "photos/courses/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
/** Photo prise sur place à la fin d'une course */
function photoCourse(p) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_PHOTO) || !String(p.url || "").startsWith(PREFIXE_URL)) return null;
  return { path: p.path, url: String(p.url), at: Number(p.at) || Date.now(), ...(p.galerie ? { galerie: true } : {}) };
}
function gpsCourse(g) {
  const lat = Number(g?.lat); const lng = Number(g?.lng); const precision = Number(g?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, precision: Number.isFinite(precision) ? Math.round(precision) : null };
}
const JOURS_HISTORIQUE = 14;

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };

function connecte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, support: t.t === true };
}

/** Comptes actifs au rôle Coursier ou au poste « Coursier » */
export async function lireCoursiers() {
  const s = await db().collection("utilisateurs").get();
  return s.docs.filter((d) => d.data().actif !== false && (d.data().roleCaisse === ROLE_COURSIER || posteCoursier(d.data().poste)))
    .map((d) => ({ uid: d.id, nom: d.data().nom }));
}

/**
 * Coursiers de l'Abidjanaise sans compte LS (Mme SOULAMA, 15/12/2026 : « ajouter Aziz avec les paramètres de Koffi,
 * Ouattara seul pourra le sélectionner s'il le désire ») : visibles avec leur charge par tout le monde, choisis seulement
 * par la personne nommée ; ils gèrent leurs courses de LS dans l'appli de l'Abidjanaise. Noms côté serveur seulement.
 */
const COURSIERS_EXTERNES = [
  { uid: `${PREFIXE_EXTERNE}m_aziz`, nom: "OUATTARA Aziz", choisiPar: ["OUATTARA", "PATRICK"] },
];
const motsNom = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z]+/).filter(Boolean);
/** La personne peut-elle confier une course à ce coursier ? (toujours oui pour un coursier de LS) */
export function peutChoisirCoursier(u, x) {
  if (!estCoursierExterne(x)) return true;
  const ext = COURSIERS_EXTERNES.find((e) => e.uid === x.uid);
  const mots = motsNom(u?.nom);
  return !!ext && ext.choisiPar.every((m) => mots.includes(m));
}
export const MESSAGE_COURSIER_RESERVE = "Ce coursier de L'Abidjanaise ne peut recevoir une course que de M. OUATTARA (caisse LS).";
/** Coursiers de LS + coursiers de l'Abidjanaise sans compte LS */
export async function lireTousCoursiers() {
  return [...(await lireCoursiers()), ...COURSIERS_EXTERNES.map(({ uid, nom }) => ({ uid, nom, externe: true }))];
}
/** Notifications : jamais vers un coursier sans compte LS */
const prevenirLs = (uids, msg, module) => prevenir((uids || []).filter((x) => x && !String(x).startsWith(PREFIXE_EXTERNE)), msg, module);

async function lireCourses(maintenant = Date.now()) {
  const ouvertes = (await db().collection("courses").where("statut", "in", OUVERTS).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const recentes = (await db().collection("courses").where("majLe", ">=", maintenant - JOURS_HISTORIQUE * 86400000).get()).docs
    .map((d) => ({ id: d.id, ...d.data() })).filter((c) => !OUVERTS.includes(c.statut));
  return [...ouvertes, ...recentes];
}

/** Fins de service déclarées du jour : coursiers_service/{date}_{uid} */
async function lireServices(date) {
  const s = await db().collection("coursiers_service").where("date", "==", date).get();
  return s.docs.map((d) => d.data());
}

/** Courses de LS + courses « à faire » de l'appli de l'Abidjanaise pour les mêmes coursiers (lecture seule) */
async function toutesLesCourses(coursiers, maintenant) {
  const [ls, abj] = await Promise.all([lireCourses(maintenant), lireCoursesAbidjanaise()]);
  return { courses: [...ls, ...coursesAbidjanaise(abj.docs, coursiers, debutFinisAbj(maintenant))], abidjanaise: abj.ok };
}

/** Courses ouvertes de tous + les courses closes des 14 derniers jours ; charges des coursiers */
async function listerCourses(request) {
  const u = connecte(request);
  const maintenant = Date.now();
  const coursiers = await lireTousCoursiers();
  const { courses, abidjanaise } = await toutesLesCourses(coursiers, maintenant);
  const aujourdhui = horloge(maintenant).date;
  const docs = await lireServices(aujourdhui);
  const services = etatsService(docs);
  const charges = chargesCoursiers(coursiers, courses, aujourdhui).map((x) => ({
    ...x, finService: services[x.uid]?.fin || false, heureFin: services[x.uid]?.heure || "",
    ...(estCoursierExterne(x) ? { externe: true, choisissable: peutChoisirCoursier(u, x) } : {}),
  }));
  const estCoursierMoi = estCoursier(u) || coursiers.some((c) => c.uid === u.uid);
  const monService = docs.find((d) => d.uid === u.uid) || null;
  return {
    courses, charges, aujourdhui, abidjanaise,
    soir: { apres18: apresHeureFin(maintenant), demain: lendemain(aujourdhui) },
    moi: {
      uid: u.uid, coursier: estCoursierMoi, direction: estDirectionCourses(u), presence: peutConfirmerPresenceCoursier(u),
      ...(estCoursierMoi ? { finService: enFinDeService(monService), heureFin: heureLisible(monService?.fin?.at), question: questionDue(monService, maintenant) } : {}),
    },
  };
}

/** Demande de course ; le coursier choisi, sinon le moins chargé */
async function demanderCourse(request) {
  const u = connecte(request);
  const maintenant = Date.now();
  const aujourdhui = horloge(maintenant).date;
  const c = nettoyerCourse(request.data || {}, aujourdhui);
  const erreurs = controlerCourse(c, aujourdhui);
  if (erreurs.length) refus(erreurs[0], "invalid-argument");
  const coursiers = await lireTousCoursiers();
  if (!coursiers.some((x) => !x.externe)) refus("Aucun coursier n'a de compte actif : prévenez la Direction.");
  const { courses } = await toutesLesCourses(coursiers, maintenant);
  // Un coursier de l'Abidjanaise n'est jamais choisi d'office : seulement par la personne autorisée (v451)
  const toutes = chargesCoursiers(coursiers, courses, aujourdhui);
  const charges = toutes.filter((x) => !estCoursierExterne(x));
  if (c.coursier && estCoursierExterne({ uid: c.coursier }) && !peutChoisirCoursier(u, { uid: c.coursier })) refus(MESSAGE_COURSIER_RESERVE, "permission-denied");
  // Après 18 h pour le jour même : le demandeur a confirmé que la course ne peut pas attendre demain
  const soir = courseHorsService(c.date, maintenant);
  if (soir && request.data?.ceSoir !== true) refus(MESSAGE_CONFIRMER_SOIR);
  const etats = soir ? etatsService(await lireServices(aujourdhui)) : {};
  // Sans choix du demandeur : le coursier qui va déjà dans cette zone aujourd'hui, sinon le moins chargé (14/12/2026) ;
  // le soir, d'abord un coursier qui n'a pas déclaré sa fin de service
  const deZone = c.coursier ? "" : coursierDeZone(courses, cleZone(c), aujourdhui, coursiers.filter((x) => !x.externe && !etats[x.uid]?.fin).map((x) => x.uid));
  const choisi = c.coursier ? toutes.find((x) => x.uid === c.coursier) : charges.find((x) => x.uid === deZone) || (soir ? conseilleSoir(charges, etats) : coursierConseille(charges));
  if (!choisi) refus("Ce coursier n'est pas (ou plus) coursier.", "invalid-argument");
  const alerte = alerteTropCharge(choisi, charges);
  const compteur = db().doc(`compteurs/CO-${aujourdhui.slice(0, 7)}`);
  const ref = db().collection("courses").doc();
  let num = "";
  await db().runTransaction(async (tx) => {
    const s = await tx.get(compteur);
    const n = (s.exists ? Number(s.data().n) || 0 : 0) + 1;
    num = numeroCourse(aujourdhui, n);
    tx.set(compteur, { n }, { merge: true });
    const { coursier: _ignore, ...champs } = c;
    tx.set(ref, {
      ...champs, num, statut: "a_faire",
      demandeur: { uid: u.uid, nom: u.nom },
      coursier: { uid: choisi.uid, nom: choisi.nom },
      choixAuto: !c.coursier,
      creeLe: maintenant, majLe: maintenant,
      ...(soir ? { horsService: { demande: maintenant, reponse: null, finService: !!etats[choisi.uid]?.fin } } : {}),
      ...(alerte ? { alerteCharge: alerte } : {}),
      histo: [{ at: maintenant, par: { uid: u.uid, nom: u.nom }, action: `Course demandée, confiée à ${choisi.nom}${c.coursier ? "" : deZone ? ` (va déjà à ${libelleZone(c)})` : " (le moins chargé)"}` }],
    });
  });
  const course = { ...c, num };
  if (soir) {
    await prevenirLs([choisi.uid], {
      titre: "Course demandée ce soir (hors service)",
      corps: `${num} · ${libelleCourse(course)} · ${u.nom} dit qu'elle ne peut pas attendre demain. Acceptez ou refusez dans le module Coursiers.`, tag: `course-${ref.id}`,
    }, "coursiers").catch(() => {});
    return { id: ref.id, num, coursier: choisi.nom, alerte, memeZone: !!deZone, soir: true };
  }
  await prevenirLs([choisi.uid], {
    titre: c.urgence === "urgente" ? "Course URGENTE à faire" : "Nouvelle course à faire",
    corps: `${num} · ${libelleCourse(course)} · demandée par ${u.nom}${c.heureLimite ? ` · avant ${c.heureLimite}` : ""}`, tag: `course-${ref.id}`,
  }, "coursiers").catch(() => {});
  // L'agent est toujours prévenu quand le coursier est trop chargé
  if (alerte) await prevenirLs([u.uid], { titre: "Coursier trop chargé", corps: `${num} : ${alerte}`, tag: `charge-${ref.id}` }, "coursiers").catch(() => {});
  return { id: ref.id, num, coursier: choisi.nom, alerte, memeZone: !!deZone };
}

/** Commencer, mettre en attente, reprendre, terminer, non faite, annuler, confier à un autre coursier */
async function agirCourse(request) {
  const u = connecte(request);
  const v = request.data || {};
  if (String(v.id || "").startsWith("abj-")) return agirCourseAbidjanaise(u, v);
  const ref = db().doc(`courses/${String(v.id || "")}`);
  const maintenant = Date.now();
  const aujourdhui = horloge(maintenant).date;
  let nouveau = null;
  if (v.action === "reaffecter" || v.action === "transferer") {
    nouveau = (await lireTousCoursiers()).find((x) => x.uid === v.coursier);
    if (!nouveau) refus("Choisir un coursier.", "invalid-argument");
    // Coursier de l'Abidjanaise : confié seulement par la personne autorisée, jamais par transfert (il n'a pas de compte LS)
    if (nouveau.externe && (v.action !== "reaffecter" || !peutChoisirCoursier(u, nouveau))) refus(MESSAGE_COURSIER_RESERVE, "permission-denied");
  }
  const photo = photoCourse(v.photo);
  const gps = gpsCourse(v.gps);
  let course = null;
  let res = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Course introuvable.", "not-found");
    course = s.data();
    try { res = agirSurCourse(course, v.action, u, { ...v, coursier: nouveau, photo, gps, demain: lendemain(aujourdhui) }, maintenant, aujourdhui); }
    catch (e) { refus(e.message, "failed-precondition"); }
    tx.update(ref, { ...res.maj, majLe: maintenant, histo: [...(course.histo || []), res.histo] });
  });
  const lib = `${course.num} · ${libelleCourse(course)}`;
  const messages = {
    arriver: [[course.demandeur?.uid], { titre: "Coursier arrivé sur place", corps: `${lib} : ${course.coursier?.nom} est arrivé${res.maj.arrivee?.sansGps ? " (position non disponible)" : ""}.` }],
    demarrer: [[course.demandeur?.uid], { titre: "Votre course est en route", corps: `${lib} : ${course.coursier?.nom} est parti.` }],
    terminer: [[course.demandeur?.uid], { titre: "Votre course est faite", corps: `${lib}${res.maj.fini?.remisA ? ` · remis à ${res.maj.fini.remisA}` : ""}` }],
    echec: [[course.demandeur?.uid], { titre: "Course non faite", corps: `${lib} : ${res.maj.fini?.motif}` }],
    attendre: [[course.demandeur?.uid], { titre: "Course en attente sur place", corps: `${lib} : ${texteAttente(res.maj.attente)}. ${course.coursier?.nom} fait une autre course et reviendra.` }],
    annuler: [[course.coursier?.uid, course.demandeur?.uid].filter((x) => x !== u.uid), { titre: "Course annulée", corps: `${lib} : ${res.maj.annulation?.motif}` }],
    reaffecter: [[nouveau?.uid], { titre: "Nouvelle course à faire", corps: `${lib} · demandée par ${course.demandeur?.nom}` }],
    transferer: [[nouveau?.uid], { titre: "Course à accepter ou refuser", corps: `${course.coursier?.nom} vous propose ${lib}. Répondez oui ou non dans le module Coursiers.` }],
    accepter: [[course.transfert?.de?.uid, course.demandeur?.uid], { titre: "Transfert accepté", corps: `${lib} : ${course.transfert?.vers?.nom} fera la course.` }],
    refuser: [[course.transfert?.de?.uid], { titre: "Transfert refusé", corps: `${lib} : ${course.transfert?.vers?.nom} ne peut pas la prendre${res.histo?.motif ? ` (${res.histo.motif})` : ""}. Elle reste à vous.` }],
    retirer_transfert: [[course.transfert?.vers?.uid], { titre: "Transfert retiré", corps: `${lib} : la course reste à ${course.coursier?.nom}.` }],
    chercher_ailleurs: [[course.demandeur?.uid], { titre: "Recherche en cours ailleurs", corps: `${lib} : pas trouvé à l'endroit prévu, ${course.coursier?.nom} cherche à ${res.maj.precisionLieu} (${res.maj.zone === "Autre zone" ? res.maj.precisionZone : res.maj.zone}).` }],
    accepter_soir: [[course.demandeur?.uid], { titre: "Course du soir acceptée", corps: `${lib} : ${course.coursier?.nom} fera la course ce soir.` }],
    refuser_soir: [[course.demandeur?.uid], { titre: "Course reportée à demain", corps: `${lib} : ${course.coursier?.nom} ne peut pas la faire ce soir${res.histo?.motif ? ` (${res.histo.motif})` : ""}. Elle est reportée à demain.` }],
  };
  const [uids, msg] = messages[v.action] || [[], null];
  if (msg) await prevenirLs(uids.filter(Boolean), { ...msg, tag: `course-${ref.id}` }, "coursiers").catch(() => {});
  if (v.action === "reaffecter" && course.horsService && !course.horsService.reponse) {
    await prevenirLs([nouveau.uid], { titre: "Course demandée ce soir (hors service)", corps: `${lib} : acceptez ou refusez dans le module Coursiers.`, tag: `course-${ref.id}` }, "coursiers").catch(() => {});
  }
  if (v.action === "reaffecter" && course.coursier?.uid && course.coursier.uid !== u.uid) {
    await prevenirLs([course.coursier.uid], { titre: "Course retirée", corps: `${lib} : confiée à ${nouveau.nom}.`, tag: `course-${ref.id}` }, "coursiers").catch(() => {});
  }
  // Départ : les courses de la même zone confiées d'office à un autre coursier pas encore parti suivent ce coursier
  let regroupees = [];
  if (v.action === "demarrer" && !estCoursierExterne(course.coursier)) regroupees = await regrouperZone({ id: ref.id, ...course }, u, maintenant, aujourdhui);
  // Fin de course : la prochaine course du coursier dans la même zone est proposée tout de suite
  let suivante = null;
  if (v.action === "terminer" || v.action === "echec" || v.action === "attendre") {
    const liste = await lireCourses(maintenant);
    const p = v.action === "attendre" ? suivanteApresAttente(liste, { id: ref.id, ...course }, course.coursier?.uid) : prochaineDansZone(liste, { id: ref.id, ...course }, course.coursier?.uid);
    if (p) suivante = { id: p.id, num: p.num, libelle: libelleCourse(p) };
  }
  return { ok: true, statut: res.maj.statut || course.statut, regroupees, suivante, demanderFin: await finADemander(u, course, v.action, maintenant) };
}

/** Après une course faite le soir par le coursier lui-même : lui demander s'il peut clôturer sa journée */
async function finADemander(u, course, action, maintenant) {
  if (!["terminer", "echec"].includes(action) || course.coursier?.uid !== u.uid || !apresHeureFin(maintenant)) return false;
  const s = await db().doc(`coursiers_service/${idService(jourDe(maintenant), u.uid)}`).get();
  return !enFinDeService(s.exists ? s.data() : null);
}

/**
 * « Avez-vous fini de travailler ? » : oui = fin de service (tout le monde la voit) ; non = la question revient dans
 * une heure. Seul le coursier répond pour lui-même (la Direction peut le faire pour lui en donnant `uid`).
 */
async function repondreFinService(request) {
  const u = connecte(request);
  const maintenant = Date.now();
  const coursiers = await lireCoursiers();
  const cible = request.data?.uid && estDirectionCourses(u) ? coursiers.find((c) => c.uid === request.data.uid) : coursiers.find((c) => c.uid === u.uid);
  if (!cible) refus("Réservé aux coursiers.", "permission-denied");
  const date = jourDe(maintenant);
  const ref = db().doc(`coursiers_service/${idService(date, cible.uid)}`);
  const oui = request.data?.oui === true;
  const origine = ["question", "bouton", "course"].includes(request.data?.origine) ? request.data.origine : "question";
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const doc = s.exists ? s.data() : null;
    let champs;
    try { champs = reponseService(doc, oui, u, maintenant, origine); } catch (e) { refus(e.message); }
    tx.set(ref, { uid: cible.uid, nom: cible.nom, date, ...champs }, { merge: true });
  });
  if (oui) {
    // Tout le monde voit sa fin de service ; ses courses encore ouvertes restent à faire (demain)
    const ouvertes = (await db().collection("courses").where("statut", "in", OUVERTS).get()).docs.filter((d) => d.data().coursier?.uid === cible.uid).length;
    return { ok: true, fin: true, heure: heureLisible(maintenant), ouvertes };
  }
  return { ok: true, fin: false };
}

/**
 * Planificateur (toutes les 15 min, à partir de 18 h) : demande à chaque coursier qui n'a pas déclaré sa fin de service
 * s'il a fini de travailler ; s'il a répondu non, la question revient une heure après.
 */
export async function questionsFinService(maintenant = Date.now()) {
  if (!apresHeureFin(maintenant)) return { envoyees: 0 };
  const date = jourDe(maintenant);
  const coursiers = await lireCoursiers();
  const docs = new Map((await lireServices(date)).map((d) => [d.uid, d]));
  let envoyees = 0;
  for (const c of coursiers) {
    if (!questionDue(docs.get(c.uid), maintenant, { notification: true })) continue;
    await db().doc(`coursiers_service/${idService(date, c.uid)}`).set({ uid: c.uid, nom: c.nom, date, derniereQuestion: maintenant }, { merge: true });
    await prevenirLs([c.uid], { titre: "Avez-vous fini de travailler ?", corps: "Il est plus de 18 h. Ouvrez le module Coursiers et répondez : si oui, votre fin de service sera enregistrée.", tag: `fin-service-${date}` }, "coursiers").catch(() => {});
    envoyees++;
  }
  return { envoyees };
}

/**
 * Course de l'appli de l'Abidjanaise confirmée dans LS par le coursier commun (v439, Mme SOULAMA, 14/12/2026) :
 * faite (moyen, photo et position comme pour LS), mise en attente avec sa cause, ou de retour sur place.
 * Le résultat est écrit dans la course de l'Abidjanaise ; rien n'est gardé dans la base de LS.
 */
async function agirCourseAbidjanaise(u, v) {
  const idAbj = String(v.id).slice(4);
  if (!idAbj) refus("Course introuvable.", "not-found");
  const maintenant = Date.now();
  const aujourdhui = horloge(maintenant).date;
  let doc;
  try { doc = await lireCourseAbidjanaise(idAbj); }
  catch { refus("L'appli de L'Abidjanaise ne répond pas : réessayez dans un instant.", "unavailable"); }
  if (!doc) refus("Cette course n'existe plus dans l'appli de L'Abidjanaise.", "not-found");
  if (!OUVERTS_ABJ.includes(doc.statut)) refus("Cette course a déjà été traitée dans l'appli de L'Abidjanaise.");
  if (doc.type === "recup") refus(MESSAGE_COURSE_ABIDJANAISE);
  const coursiers = await lireCoursiers();
  const coursier = coursierLsPour(doc.coursierNom, coursiers);
  if (!coursier) refus("Le coursier de cette course n'est pas reconnu dans LS.");
  const course = courseDepuisAbidjanaise(idAbj, doc, coursier);
  let res;
  try { res = agirSurCourse(course, v.action, u, { ...v, photo: photoCourse(v.photo), gps: gpsCourse(v.gps) }, maintenant, aujourdhui); }
  catch (e) { refus(e.message, "failed-precondition"); }
  const champs = champsVersAbidjanaise(v.action, res, u, doc, maintenant);
  try { await majCourseAbidjanaise(idAbj, champs); }
  catch { refus("L'appli de L'Abidjanaise n'a pas pu enregistrer : réessayez dans un instant.", "unavailable"); }
  let suivante = null;
  if (v.action === "terminer" || v.action === "attendre") {
    const liste = (await toutesLesCourses(coursiers, maintenant)).courses;
    const ici = { ...course, statut: v.action === "attendre" ? "en_attente" : "faite" };
    const p = v.action === "attendre" ? suivanteApresAttente(liste, ici, coursier.uid) : prochaineDansZone(liste, ici, coursier.uid);
    if (p && p.id !== course.id) suivante = { id: p.id, num: p.num, libelle: libelleCourse(p) };
  }
  return { ok: true, statut: champs.statut === "a_faire" ? "a_faire" : champs.statut, regroupees: [], suivante, abidjanaise: true, demanderFin: await finADemander(u, course, v.action, maintenant) };
}

/** Au départ d'un coursier : ses collègues pas encore partis lui laissent les courses de la même zone confiées d'office */
async function regrouperZone(course, u, maintenant, aujourdhui) {
  const uid = course.coursier?.uid;
  const liste = aRegrouper(await lireCourses(maintenant), course, uid, aujourdhui);
  const faites = [];
  for (const c of liste) {
    const ref = db().doc(`courses/${c.id}`);
    let ok = false;
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const d = s.data();
      if (!s.exists || d.statut !== "a_faire" || d.coursier?.uid !== c.coursier.uid || d.transfert?.vers) return;
      tx.update(ref, {
        coursier: { uid, nom: course.coursier.nom }, majLe: maintenant, regroupeeAvec: course.num || "",
        histo: [...(d.histo || []), { at: maintenant, par: { uid: u.uid, nom: u.nom }, action: `Regroupée avec ${course.num} (même zone : ${libelleZone(d) || "—"}) : confiée à ${course.coursier.nom} (avant : ${c.coursier.nom})` }],
      });
      ok = true;
    });
    if (!ok) continue;
    faites.push({ id: c.id, num: c.num, libelle: libelleCourse(c) });
    const lib = `${c.num} · ${libelleCourse(c)}`;
    await prevenirLs([uid], { titre: "Course ajoutée à votre trajet", corps: `${lib} (même zone)`, tag: `course-${c.id}` }, "coursiers").catch(() => {});
    await prevenirLs([c.coursier.uid], { titre: "Course reprise par un collègue", corps: `${lib} : ${course.coursier.nom} y va déjà.`, tag: `course-${c.id}` }, "coursiers").catch(() => {});
    if (c.demandeur?.uid) await prevenirLs([c.demandeur.uid], { titre: "Votre course part plus tôt", corps: `${lib} : ${course.coursier.nom} est déjà en route dans la zone.`, tag: `course-${c.id}` }, "coursiers").catch(() => {});
  }
  return faites;
}

/** Mme YTE (RH) : les coursiers et leur pointage du jour au siège */
async function presenceCoursiers(request) {
  const u = connecte(request);
  if (!peutConfirmerPresenceCoursier(u)) refus("Réservé à Mme YTE FATIMAH KPILE (RH).", "permission-denied");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(request.data?.date || "") ? request.data.date : horloge().date;
  const [coursiers, jours] = await Promise.all([lireCoursiers(), db().collection("pointage_jours").where("date", "==", date).get()]);
  const liste = jours.docs.map((d) => ({ id: d.id, ...d.data() })).filter((j) => estJourneeCoursier(j, coursiers));
  return { date, presences: presencesCoursiers(coursiers, liste) };
}

/** Mme YTE (RH) : confirme ou retourne la présence d'un coursier au siège (seule à pouvoir le faire) */
async function confirmerPresenceCoursier(request) {
  const u = connecte(request);
  if (!peutConfirmerPresenceCoursier(u)) refus("Réservé à Mme YTE FATIMAH KPILE (RH).", "permission-denied");
  const valider = request.data?.decision !== "retourner";
  const motif = String(request.data?.motif || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!valider && motif.length < 4) refus("Indiquez le motif du retour.", "invalid-argument");
  const ref = db().doc(`pointage_jours/${String(request.data?.id || "")}`);
  const coursiers = await lireCoursiers();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Journée introuvable.", "not-found");
    const j = s.data();
    if (!estJourneeCoursier(j, coursiers)) refus("Cette journée n'est pas celle d'un coursier.");
    if (!["declaree", "retournee", "validee"].includes(j.etat)) refus("Aucune situation déclarée à confirmer.");
    if (j.uid && j.uid === u.uid) refus("Vous ne pouvez pas confirmer votre propre journée.", "permission-denied");
    const decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: valider, motif };
    tx.update(ref, {
      etat: valider ? "validee" : "retournee", decision,
      histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? "Présence au siège confirmée (RH)" : "Retournée (RH)", motif }),
      majLe: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
}

/**
 * v451 : actions faites dans l'appli de l'Abidjanaise par un coursier sans compte LS sur ses courses de LS
 * (`courses_ls/{id}.retours`). Appliquées dans l'ordre, une seule fois (`retoursAbj`) ; un refus est gardé
 * (`retourRefus`) et renvoyé à l'appli de l'Abidjanaise. Le demandeur est prévenu comme pour une course de LS.
 */
export async function appliquerRetoursAbidjanaise(maintenant = Date.now()) {
  const docs = await lireCoursesLsGereesAbidjanaise();
  const aujourdhui = horloge(maintenant).date;
  let appliques = 0; let refuses = 0;
  for (const { id, data } of docs) {
    if (!Array.isArray(data.retours) || !data.retours.length) continue;
    const ref = db().doc(`courses/${id}`);
    const faits = [];
    await db().runTransaction(async (tx) => {
      faits.length = 0;
      const s = await tx.get(ref);
      if (!s.exists) return;
      let course = s.data();
      const liste = retoursAAppliquer(data, course);
      if (!liste.length || !estCoursierExterne(course.coursier)) return;
      const histo = [...(course.histo || [])];
      const pris = [...(course.retoursAbj || [])];
      let maj = {};
      for (const r of liste) {
        pris.push(String(r.id));
        try {
          const res = appliquerRetour({ ...course, ...maj }, r, aujourdhui);
          maj = { ...maj, ...res.maj, retourRefus: null };
          histo.push(...res.histos);
          faits.push(r.action);
        } catch (e) {
          maj = { ...maj, retourRefus: { id: String(r.id), message: e.message, at: maintenant } };
          histo.push({ at: Number(r.at) || maintenant, par: { uid: course.coursier?.uid, nom: course.coursier?.nom }, action: `Action de l'appli de L'Abidjanaise refusée : ${e.message}` });
          refuses += 1;
        }
      }
      tx.update(ref, { ...maj, retoursAbj: pris, histo, majLe: maintenant });
      course = { ...course, ...maj };
    });
    if (!faits.length) continue;
    appliques += faits.length;
    const c = (await ref.get()).data();
    const lib = `${c.num} · ${libelleCourse(c)}`;
    const msg = {
      demarrer: { titre: "Votre course est en route", corps: `${lib} : ${c.coursier?.nom} est parti.` },
      terminer: { titre: "Votre course est faite", corps: `${lib}${c.fini?.remisA ? ` · remis à ${c.fini.remisA}` : ""}` },
      echec: { titre: "Course non faite", corps: `${lib} : ${c.fini?.motif || ""}` },
      attendre: { titre: "Course en attente sur place", corps: `${lib} : ${texteAttente(c.attente)}. ${c.coursier?.nom} fait une autre course et reviendra.` },
    }[faits[faits.length - 1]];
    if (msg && c.demandeur?.uid) await prevenirLs([c.demandeur.uid], { ...msg, tag: `course-${id}` }, "coursiers").catch(() => {});
  }
  return { appliques, refuses };
}

/**
 * v453 : quand la base de l'Abidjanaise refuse le serveur (quota), le téléphone d'un coursier ou de la Direction la lit
 * directement et envoie ici les courses ouvertes, pour que tout LS (charges, choix du coursier) les voie.
 */
async function copieCoursesAbidjanaise(request) {
  const u = connecte(request);
  const coursiers = await lireCoursiers();
  if (!estDirectionCourses(u) && !estCoursier(u) && !coursiers.some((c) => c.uid === u.uid)) refus("Réservé aux coursiers et à la Direction.", "permission-denied");
  return { ok: true, n: await enregistrerCopieAbidjanaise(request.data?.docs) };
}

export const COMMANDES_COURSIERS = { listerCourses, demanderCourse, agirCourse, presenceCoursiers, confirmerPresenceCoursier, repondreFinService, copieCoursesAbidjanaise };
