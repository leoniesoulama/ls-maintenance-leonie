// =============================================================
// Rotations des chauffeurs (propositions d'amélioration du 15/12/2026) : lecture des trajets payés et des journées de
// pointage, candidats pour une remontée sur site. Logique : functions/shared/pointage/rotation.js.
// Les alertes « fin de rotation dans 3 jours » sont envoyées par le planificateur du Pointage (pointage.js).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  trajetsPayes, indexRotations, candidatsRemontee, enRepos, clePersonne, messageEnRepos, SITUATIONS_PERMISES_EN_REPOS,
  reposMinimum, messageReposMinimum, SITES_REPOS_MIN, DEBUT_ROTATIONS,
  prolongeLe, controlerProlongation, texteProlongation, finsDeRotation, JOURS_MAX_PROLONGATION,
  trajetsApresProlongations,
} from "./shared/pointage/rotation.js";
import { estResponsableNomme } from "./shared/pointage/index.js";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { cleSansOrdre } from "./shared/planning/index.js";

const db = () => getFirestore();
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Trajets payés (départ en repos, remontée) des demandes de transport */
export async function lireTrajets() {
  // Seulement les champs utiles (mémoire du serveur : 18/12/2026)
  const q = db().collection("demandes").where("type", "==", "transport");
  const snap = await (q.select ? q.select("type", "statut", "paiement", "acomptes", "groupe", "num", "site") : q).get();
  return trajetsPayes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

/**
 * Index des rotations : journées de pointage des `joursAvant` jours qui précèdent `au` (une rotation ne commence jamais
 * avant le 16/12/2026 : DEBUT_ROTATIONS, appliqué dans la logique).
 */
export async function lireIndexRotations({ au = jourIso(Date.now()), joursAvant = 75 } = {}) {
  const depuis = jourIso(Date.parse(`${au}T12:00:00Z`) - joursAvant * 864e5);
  const [jours, trajets, prolongations] = await Promise.all([
    champsRotation(db().collection("pointage_jours").where("date", ">=", depuis).where("date", "<=", au)).get(),
    lireTrajets(),
    lireProlongations({ depuis }),
  ]);
  return indexRotations(jours.docs.map((d) => d.data()), trajets, prolongations);
}

const champsRotation = (q) => (q.select ? q.select("nom", "cle", "date", "fonction", "uid", "etat", "situation", "site") : q);

/** Prolongations de rotation en cours ou récentes (`pointage_prolongations`, une par personne) */
export async function lireProlongations({ depuis = "" } = {}) {
  const snap = await db().collection("pointage_prolongations").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.annule && (!depuis || p.jusquau >= depuis));
}

/**
 * Pointage pendant le repos (point 2) : dès le paiement du transport de départ en repos, plus de pointage sur site
 * jusqu'au paiement d'une remontée. Seuls « Congé / permission » et « Malade » restent possibles. La Direction et le
 * support passent outre (pointage assisté).
 */
export async function bloquerSiEnRepos({ nom, situation, u, site = "", date = "" }) {
  if (!nom || SITUATIONS_PERMISES_EN_REPOS.includes(situation) || u?.support || u?.c === "DG") return;
  const cle = clePersonne(nom);
  const jour = date || jourIso(Date.now());
  // Rotation prolongée par la RH (18/12/2026) : la personne reste et pointe jusqu'à la date fixée ; le départ en repos payé
  // juste avant la prolongation ne compte plus (19/12/2026), ni pour le repos ni pour le repos minimum de Tongon
  const prolongations = (await lireProlongations()).filter((p) => p.cle === cle);
  const trajets = trajetsApresProlongations((await lireTrajets()).filter((t) => t.cle === cle), prolongations);
  const r = enRepos({ trajets });
  const prolongee = prolongations.some((p) => p.jusquau >= jour);
  if (r && !prolongee) throw new HttpsError("failed-precondition", messageEnRepos(nom, r));
  // Tongon (17/12/2026) : pas de reprise du travail avant 7 jours de repos, même si la remontée est déjà payée
  if (SITES_REPOS_MIN.includes(site) && date >= DEBUT_ROTATIONS) {
    const m = reposMinimum({ trajets }, date);
    if (m.bloque) throw new HttpsError("failed-precondition", messageReposMinimum(nom, m));
  }
}

/**
 * Rang du jour dans la rotation d'une personne (Tongon : proposition du transport le soir du 12e jour). Lecture limitée à
 * ses journées. → { rang, max, site } ou null
 */
export async function rangDuJour({ cle, nom, date }) {
  const { joursRotationSite, rangRotation } = await import("./shared/pointage/rotation.js");
  const [jours, trajets, prolongations] = await Promise.all([
    db().collection("pointage_jours").where("cle", "==", cle).get(),
    lireTrajets(),
    lireProlongations({ depuis: date }),
  ]);
  const x = indexRotations(jours.docs.map((d) => d.data()).filter((j) => j.date >= DEBUT_ROTATIONS && j.date <= date), trajets.filter((t) => t.cle === clePersonne(nom)), prolongations.filter((p) => p.cle === clePersonne(nom))).get(clePersonne(nom));
  if (!x?.presences?.has(date)) return null;
  // Rotation prolongée par la RH (18/12/2026) : pas de proposition de transport avant la fin de la prolongation
  if (prolongeLe(x, date)) return null;
  const site = x.sites.get(date);
  return { rang: rangRotation(x, date).rang, max: joursRotationSite(site), site };
}

/** Candidats pour une remontée sur site (points 4 et 5) : `noms` = personnes proposées dans le formulaire */
async function candidatsRemonteeCommande(request) {
  if (!request.auth?.uid || request.auth.token?.actif === false) throw new HttpsError("unauthenticated", "Connexion requise.");
  const noms = (Array.isArray(request.data?.noms) ? request.data.noms : []).map((n) => String(n || "").slice(0, 80)).filter(Boolean).slice(0, 600);
  const aujourdhui = jourIso(Date.now());
  const index = await lireIndexRotations({ au: aujourdhui, joursAvant: 75 });
  return { aujourdhui, candidats: candidatsRemontee(noms.map((nom) => ({ nom })), index, aujourdhui) };
}

// =============================================================
// Prolongation de la rotation par la RH (Mme SOULAMA, 18/12/2026) : « permettre à Fatima de prolonger un chauffeur qui
// doit descendre ; quand elle fait la modification, il continue à percevoir les rations ». Droits : Mme YTE (RH nommée),
// habilités RH, Direction, support. Une prolongation par personne (`pointage_prolongations/{clé}`), au plus 21 jours ;
// annulable avec motif. Le chauffeur, les superviseurs de son site, la RH et la Direction sont prévenus.
// =============================================================
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
async function utilisateurRotation(request) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Connexion requise.");
  const t = request.auth.token || {};
  if (t.actif !== true) throw new HttpsError("permission-denied", "Compte inactif.");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || "", c: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}
export async function peutProlonger(u) {
  if (!u) return false;
  if (u.support || u.c === "DG" || estResponsableNomme(u.nom)) return true;
  const cfg = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  return (cfg.habiliteUids || []).includes(u.uid);
}
async function exigerProlongation(request) {
  const u = await utilisateurRotation(request);
  if (!(await peutProlonger(u))) throw new HttpsError("permission-denied", "Réservé à la RH (Mme SORO) et à la Direction.");
  return u;
}
async function prevenirProlongation(p, message) {
  try {
    const { envoyer, lireConfigPointage } = await import("./pointage.js");
    const { validateursDuSite } = await import("./shared/pointage/validateurs.js");
    const { fusionnerConfigOps } = await import("./shared/operations/index.js");
    const config = await lireConfigPointage().catch(() => ({}));
    const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
    const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
    const chauffeur = comptes.find((x) => cleSansOrdre(x.nom) === cleSansOrdre(p.nom))?.uid;
    const site = p.site || "";
    const uids = [chauffeur,
      ...(site ? validateursDuSite(config, site).map((x) => x.uid) : []),
      ...cfgOps.superviseurs.filter((x) => site && (x.sites || []).includes(site)).map((x) => x.uid),
      ...comptes.filter((x) => x.roleCaisse === "DG" || estResponsableNomme(x.nom)).map((x) => x.uid),
    ].filter((x) => x && x !== p.par?.uid);
    await envoyer([...new Set(uids)], { ...message, tag: `prolongation-${p.cle}`, url: "/?module=rh" });
  } catch (e) { console.error("Prolongation : notification", e.message); }
}

/** Chauffeurs en fin de rotation (3 jours avant la fin, ou dépassée) avec leur prolongation éventuelle */
async function rotationsAProlongerCommande(request) {
  const u = await utilisateurRotation(request);
  const aujourdhui = jourIso(Date.now());
  const index = await lireIndexRotations({ au: aujourdhui, joursAvant: 75 });
  const { estChauffeur } = await import("./shared/rations/index.js");
  const liste = finsDeRotation(index, aujourdhui, { estChauffeur: (x) => estChauffeur(x.fonction) });
  const prolongations = (await lireProlongations({ depuis: aujourdhui })).sort((a, b) => a.jusquau.localeCompare(b.jusquau));
  return { aujourdhui, peutProlonger: await peutProlonger(u), max: JOURS_MAX_PROLONGATION, liste, prolongations };
}

async function prolongerRotationCommande(request) {
  const u = await exigerProlongation(request);
  const d = request.data || {};
  const nom = texte(d.nom, 80).toUpperCase();
  const jusquau = texte(d.jusquau, 10);
  const motif = texte(d.motif, 300);
  const aujourdhui = jourIso(Date.now());
  const err = controlerProlongation({ nom, jusquau, motif, aujourdhui });
  if (err) throw new HttpsError("invalid-argument", err);
  const cle = clePersonne(nom);
  const index = await lireIndexRotations({ au: aujourdhui, joursAvant: 75 });
  const x = index.get(cle);
  const { etatRotation } = await import("./shared/pointage/rotation.js");
  const e = x ? etatRotation(x, aujourdhui) : null;
  const ref = db().doc(`pointage_prolongations/${cle.replace(/[^A-Z0-9_]/gi, "_").slice(0, 120) || "personne"}`);
  const avant = (await ref.get()).data() || null;
  const p = { cle, nom: x?.nom || nom, jusquau, motif, site: texte(d.site, 80) || e?.site || "",
    debut: e?.debut || aujourdhui, jours: e?.jours ?? null, max: e?.max ?? null,
    par: { uid: u.uid, nom: u.nom }, at: Date.now(), annule: false,
    historique: [...(avant?.historique || []).slice(-19), { at: Date.now(), par: u.nom, action: avant && !avant.annule ? "modifiee" : "accordee", jusquau, motif }] };
  await ref.set(p);
  await prevenirProlongation(p, texteProlongation(p));
  return { ok: true, prolongation: p };
}

async function annulerProlongationCommande(request) {
  const u = await exigerProlongation(request);
  const cle = clePersonne(texte(request.data?.nom, 80));
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) throw new HttpsError("invalid-argument", "Indiquez le motif de l’annulation.");
  const ref = db().doc(`pointage_prolongations/${cle.replace(/[^A-Z0-9_]/gi, "_").slice(0, 120) || "personne"}`);
  const avant = (await ref.get()).data();
  if (!avant || avant.annule) throw new HttpsError("not-found", "Aucune prolongation en cours pour cette personne.");
  const p = { ...avant, annule: true, annulation: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif },
    historique: [...(avant.historique || []).slice(-19), { at: Date.now(), par: u.nom, action: "annulee", motif }] };
  await ref.set(p);
  await prevenirProlongation(p, { titre: "Prolongation annulée", corps: `La prolongation de la rotation de ${p.nom} est annulée (${u.nom} : ${motif}). La fin de rotation s’applique de nouveau.` });
  return { ok: true };
}

export const COMMANDES_ROTATIONS = {
  candidatsRemontee: candidatsRemonteeCommande,
  rotationsAProlonger: rotationsAProlongerCommande,
  prolongerRotation: prolongerRotationCommande,
  annulerProlongation: annulerProlongationCommande,
};
