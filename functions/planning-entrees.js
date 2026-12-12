// =============================================================
// Entrées et sorties de site par la RH (décision de Mme SOULAMA du 12/12/2026). Logique : shared/planning/entrees.js.
//
// L'entrée RH d'une personne = le site de sa fiche du planning (planning/{clé}.site), posé par la RH : inscription,
// changement de site, demande traitée. La sortie remet le site à vide (la fiche et son historique restent).
// Tant que la RH n'a pas fait entrer une personne sur un site, ni le pointage ni les Opérations ne l'y mettent :
// `verifierEntree` crée alors (une seule fois) la demande d'entrée et prévient la RH et le coordinateur.
//
// Collection : rh_demandes_entree/{nom__site} { nom, cle, site, actuel, statut: attente | faite | refusee | autre_site,
//   origine, par, at, traitee: { at, par, motif, site } } — lue par commande seulement (aucune règle à publier).
// Commandes : demanderEntreeRH, listerDemandesEntreeRH, traiterDemandeEntreeRH, sortieSiteRH, initialiserEntreesRH.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { journaliser } from "./journal-notifications.js";
import {
  clePlanning, cleSansOrdre, ficheIndex, indexPlanning, fusionnerConfigPlanning, estGestionnairePlanning, peutReglerPlanning,
  nettoyerInscription, rubriqueDe, POSTES_PLANNING, GESTIONNAIRES_PLANNING_DEFAUT,
} from "./shared/planning/index.js";
import { controleEntree, entreesInitiales, resumeEntrees, idDemandeEntree, memeSite, siteEntree, SUITE_DEMANDE, HORS_SITE } from "./shared/planning/entrees.js";
import { posteDepuisFonction } from "./shared/planning/depuis-pointage.js";
import { casesParCle } from "./shared/rh/alignement.js";
import { tousLesSites } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { fusionnerConfigOps, clePersonneOps } from "./shared/operations/index.js";
import { alignerFichierRh } from "./rh-dossiers.js";

const db = () => getFirestore();
class ErreurEntree extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurEntree(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10);

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || "", support: t.t === true };
}
const lireConfig = async () => fusionnerConfigPlanning((await db().doc("planning_config/config").get()).data());
async function gestionnaire(request) {
  const u = compte(request);
  if (!estGestionnairePlanning(u, await lireConfig())) refus("Seule la RH fait entrer ou sortir une personne d'un site.", "permission-denied");
  return u;
}
const lireFiches = async () => (await db().collection("planning").get()).docs.map((d) => ({ id: d.id, ...d.data() }));

// ---------------------------------------------------------------- Notifications
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=planning" }, "planning");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=planning", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** La RH : Mme YTE (par son nom), la gestionnaire désignée, les habilités RH et les RH du pointage */
async function destinatairesRH() {
  const [cfg, rh, pointage, comptes] = await Promise.all([
    lireConfig(), db().doc("rh_config/config").get(), db().doc("pointage_config/config").get(), db().collection("utilisateurs").get(),
  ]);
  const yte = new Set([cleSansOrdre(GESTIONNAIRES_PLANNING_DEFAUT[0])]);
  return [
    ...comptes.docs.filter((d) => d.data().actif !== false && yte.has(cleSansOrdre(d.data().nom))).map((d) => d.id),
    ...cfg.gestionnaires.map((g) => g.uid), ...(rh.data()?.habiliteUids || []), ...(pointage.data()?.rhUids || []),
  ];
}
const coordinateurs = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data()).coordinateurs.map((x) => x.uid);

// ---------------------------------------------------------------- Demandes
/** Crée la demande (une seule ouverte par personne et par site) et prévient la RH et le coordinateur */
export async function demanderEntree({ nom, site, actuel = "", u, origine = "pointage" }) {
  const ref = db().doc(`rh_demandes_entree/${idDemandeEntree(nom, site)}`);
  const now = Date.now();
  const deja = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists && s.data().statut === "attente") return true;
    tx.set(ref, {
      nom: String(nom).toUpperCase(), cle: cleSansOrdre(nom), site, actuel: actuel || "", statut: "attente", origine, at: now,
      par: u ? signature(u) : null, traitee: null,
      histo: FieldValue.arrayUnion({ at: now, par: u ? signature(u) : null, action: `Demande d'entrée sur ${site} (${origine})` }),
    }, { merge: true });
    return false;
  });
  if (!deja) {
    const corps = `${String(nom).toUpperCase()} sur ${site}${actuel ? ` (entrée actuelle : ${actuel})` : " (aucune entrée)"} · demandé par ${u?.nom || "?"} (${origine})`;
    await prevenir([...(await destinatairesRH()), ...(await coordinateurs())], { titre: "Entrée sur site à faire", corps, tag: `entree-${ref.id}` })
      .catch((e) => console.error("Notification d'entrée :", e));
  }
  return { id: ref.id, deja };
}

/**
 * Contrôle commun (pointage, arrivée, affectation) : "" si la personne peut être mise sur ce site ; sinon la demande
 * d'entrée est faite et le message de refus est renvoyé (chaque module lève sa propre erreur).
 */
export async function verifierEntree({ nom, site, situation = "", u, origine }) {
  if (!nom || !site || memeSite(site, HORS_SITE)) return "";
  const cfg = await lireConfig();
  if (!cfg.entreesRH) return "";
  const r = controleEntree({ cfg, index: indexPlanning(await lireFiches()), nom, site, situation });
  if (!r) return "";
  const { deja } = await demanderEntree({ nom, site: r.site, actuel: r.actuel, u, origine });
  return `${r.message} ${deja ? "La demande d'entrée est déjà chez la RH, le coordinateur est prévenu : ce sera possible dès qu'elle aura fait l'entrée." : SUITE_DEMANDE}`;
}

/** Après une entrée faite par la RH (inscription, changement de site, demande traitée) : demandes ouvertes de la personne closes */
export async function fermerDemandesEntree(nom, site, u) {
  const k = cleSansOrdre(nom);
  const ouvertes = (await db().collection("rh_demandes_entree").where("cle", "==", k).get()).docs.filter((d) => d.data().statut === "attente");
  if (!ouvertes.length) return 0;
  const now = Date.now();
  const lot = db().batch();
  const avertir = [];
  for (const d of ouvertes) {
    const ici = memeSite(d.data().site, site);
    lot.update(d.ref, { statut: ici ? "faite" : "autre_site", traitee: { at: now, par: signature(u), site },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: ici ? `Entrée faite sur ${site}` : `La RH l'a fait entrer sur ${site}` }) });
    avertir.push({ uid: d.data().par?.uid, corps: `${d.data().nom} : ${ici ? `entrée faite sur ${site}` : `la RH l'a fait entrer sur ${site} (demandé : ${d.data().site})`} par ${u.nom}` });
  }
  await lot.commit();
  const coord = await coordinateurs();
  for (const a of avertir) await prevenir([a.uid, ...coord], { titre: "Entrée sur site faite par la RH", corps: a.corps, tag: `entree-faite-${k}` }).catch(() => {});
  return ouvertes.length;
}

/** Entrée sur un site (fiche créée au besoin) : site, situation en activité, trace ; transaction */
async function faireEntree(u, { nom, site, poste = "", note = "" }) {
  const fiches = await lireFiches();
  const existante = ficheIndex(indexPlanning(fiches), nom);
  const ref = db().doc(`planning/${existante?.id || clePlanning(nom)}`);
  const now = Date.now();
  const entree = { site, at: now, par: signature(u) };
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const avant = s.exists ? s.data() : null;
    if (avant && !avant.retire) {
      const precedent = siteEntree(avant);
      tx.update(ref, { site, situation: "activite", entree, majLe: now, majPar: signature(u),
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Entrée sur ${site}${precedent && !memeSite(precedent, site) ? ` (sortie de ${precedent})` : ""}`, note }) });
      return;
    }
    const p = nettoyerInscription({ nom, poste: POSTES_PLANNING[poste] ? poste : "chauffeur", site, debut: aujourdhui(), situation: "activite", note });
    tx.set(ref, { ...p, rubrique: rubriqueDe(p.poste), retire: false, inscritLe: now, inscritPar: signature(u), majLe: now, majPar: signature(u), entree,
      histo: [...(avant?.histo || []), { at: now, par: signature(u), action: `Entrée sur ${site} (inscription au planning)`, note }] });
  });
  return ref.id;
}

async function personneConnue(nom) {
  const k = cleSansOrdre(nom);
  if (!k) return null;
  const perso = ((await db().doc("caisse_config/personnel").get()).data()?.personnel || []).find((p) => cleSansOrdre(p.nom) === k);
  const fiche = ficheIndex(indexPlanning(await lireFiches()), nom);
  return perso || fiche ? { nom: fiche?.nom || perso.nom, perso, fiche } : null;
}
async function siteValide(site) {
  const s = (tousLesSites(await lireSitesConfig())).find((x) => memeSite(x, site));
  if (!s || memeSite(s, HORS_SITE)) refus("Choisir un site de la liste (pas « Hors site »).", "invalid-argument");
  return s;
}

/** Demande faite depuis l'écran (pointage, Opérations) : tout compte actif */
async function demanderEntreeRH(request) {
  const u = compte(request);
  const p = await personneConnue(texte(request.data?.nom, 100));
  if (!p) refus("Choisir la personne dans la liste du personnel.", "invalid-argument");
  const site = await siteValide(texte(request.data?.site, 60));
  const actuel = siteEntree(p.fiche);
  if (actuel && memeSite(actuel, site)) return { ok: true, deja: true, dejaEntre: true };
  return { ok: true, ...(await demanderEntree({ nom: p.nom, site, actuel, u, origine: texte(request.data?.origine, 40) || "pointage" })) };
}

/** Demandes ouvertes et 40 dernières traitées (RH) */
async function listerDemandesEntreeRH(request) {
  await gestionnaire(request);
  const toutes = (await db().collection("rh_demandes_entree").orderBy("at", "desc").limit(300).get()).docs.map((d) => ({ id: d.id, ...d.data(), histo: undefined }));
  return { ok: true, attente: toutes.filter((d) => d.statut === "attente"), traitees: toutes.filter((d) => d.statut !== "attente").slice(0, 40) };
}

/** La RH fait l'entrée demandée (éventuellement sur un autre site), ou refuse avec un motif */
async function traiterDemandeEntreeRH(request) {
  const u = await gestionnaire(request);
  const ref = db().doc(`rh_demandes_entree/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists || s.data().statut !== "attente") refus("Demande déjà traitée ou introuvable.", "not-found");
  const d = s.data();
  const motif = texte(request.data?.motif);
  if (request.data?.decision === "refuser") {
    if (motif.length < 4) refus("Indiquer le motif du refus.");
    const now = Date.now();
    await ref.update({ statut: "refusee", traitee: { at: now, par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Entrée refusée", note: motif }) });
    await prevenir([d.par?.uid, ...(await coordinateurs())], { titre: "Entrée sur site refusée par la RH", corps: `${d.nom} sur ${d.site} : ${motif}`, tag: `entree-refus-${ref.id}` }).catch(() => {});
    return { ok: true };
  }
  const site = await siteValide(texte(request.data?.site, 60) || d.site);
  const p = await personneConnue(d.nom);
  await faireEntree(u, { nom: p?.nom || d.nom, site, poste: posteDepuisFonction(`${p?.perso?.categorie || ""} ${p?.perso?.poste || ""}`), note: motif || "Demande d'entrée" });
  await fermerDemandesEntree(p?.nom || d.nom, site, u);
  return { ok: true };
}

/** Sortie du site : la fiche reste, sans site ; l'affectation active des Opérations sur ce site est close */
async function sortieSiteRH(request) {
  const u = await gestionnaire(request);
  const id = texte(request.data?.id, 120);
  const motif = texte(request.data?.motif);
  if (motif.length < 3) refus("Indiquer le motif de la sortie (repos, mutation, fin de contrat…).");
  const ref = db().doc(`planning/${id}`);
  const now = Date.now();
  const sortie = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().retire) refus("Personne non inscrite au planning.", "not-found");
    const site = siteEntree(s.data());
    if (!site) refus(`${s.data().nom} n'est entré(e) sur aucun site.`);
    tx.update(ref, { site: "", sortie: { site, at: now, par: signature(u), motif }, majLe: now, majPar: signature(u),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Sortie de ${site}`, note: motif }) });
    return { nom: s.data().nom, site };
  });
  // Opérations : l'affectation active sur ce site est close (séjour terminé)
  const refAff = db().doc(`ops_affectations/${clePersonneOps(sortie.nom)}`);
  await db().runTransaction(async (tx) => {
    const a = await tx.get(refAff);
    if (!a.exists || a.data().statut !== "actif" || !memeSite(a.data().contexte, sortie.site)) return;
    tx.set(db().collection("ops_mouvements").doc(), { ...a.data(), statut: "clos", jusqu: now, closPar: signature(u), motifCloture: `Sortie RH : ${motif}` });
    if (a.data().sejourId) tx.update(db().doc(`ops_sejours/${a.data().sejourId}`), { departAt: now, clos: true, closPar: signature(u) });
    tx.update(refAff, { statut: "clos", jusqu: now, majLe: now, par: signature(u) });
    tx.set(db().collection("ops_journal").doc(), { at: now, par: signature(u), action: "Sortie du site par la RH", cle: a.data().cle, nom: a.data().nom, contexte: sortie.site, motif });
  }).catch((e) => console.error("Sortie RH (Opérations) :", e));
  await prevenir(await coordinateurs(), { titre: "Sortie de site par la RH", corps: `${sortie.nom} sorti(e) de ${sortie.site} : ${motif}`, tag: `sortie-${id}` }).catch(() => {});
  return { ok: true };
}

/**
 * Alignement initial (Direction ou support) : entrée RH sur son site actuel pour chaque personne active, puis fichier RH
 * aligné et règle activée. « apercu » n'écrit rien.
 */
async function initialiserEntreesRH(request) {
  const u = compte(request);
  if (!peutReglerPlanning(u)) refus("Réservé à la Direction.", "permission-denied");
  const mode = request.data?.mode === "appliquer" ? "appliquer" : "apercu";
  const jour = aujourdhui();
  const [a, m] = jour.slice(0, 7).split("-").map(Number);
  const precedent = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const depuis = new Date(Date.parse(`${jour}T12:00:00Z`) - 14 * 86400000).toISOString().slice(0, 10);
  const [fiches, lignes, perso, affectations, ajouts, pointages] = await Promise.all([
    lireFiches(), db().collection("planning_lignes").where("mois", "in", [precedent, jour.slice(0, 7)]).get().then((q) => q.docs.map((d) => d.data())),
    db().doc("caisse_config/personnel").get(), db().collection("ops_affectations").where("type", "==", "personne").get().then((q) => q.docs.map((d) => d.data())),
    lireSitesConfig(),
    db().collection("pointage_jours").where("date", ">=", depuis).get().then((q) => q.docs.map((d) => d.data())),
  ]);
  const personnel = perso.data()?.personnel || [];
  if (!personnel.length) refus("La liste du personnel n'est pas encore chargée.");
  const plan = entreesInitiales({ fiches, cases: casesParCle(lignes), personnel, affectations, pointages, sites: tousLesSites(ajouts), aujourdhui: jour });
  const resume = resumeEntrees(plan);
  if (mode === "apercu") return { ok: true, mode, plan, resume };

  const now = Date.now();
  const par = signature(u);
  for (let i = 0; i < plan.entrees.length; i += 400) {
    const lot = db().batch();
    for (const e of plan.entrees.slice(i, i + 400)) {
      const ref = db().doc(`planning/${e.cle}`);
      const entree = { site: e.site, at: now, par, origine: "alignement" };
      const action = `Entrée sur ${e.site} (alignement initial, d'après : ${e.source}${e.date ? ` du ${e.date.split("-").reverse().join("/")}` : ""})`;
      if (e.action === "inscrire") {
        const p = nettoyerInscription({ nom: e.nom, poste: e.poste, site: e.site, debut: jour, situation: "activite" });
        lot.set(ref, { ...p, rubrique: rubriqueDe(p.poste), retire: false, inscritLe: now, inscritPar: par, majLe: now, majPar: par, entree, histo: [{ at: now, par, action }] });
      } else {
        lot.update(ref, { ...(e.action === "changer" ? { site: e.site } : {}), entree, majLe: now, majPar: par, histo: FieldValue.arrayUnion({ at: now, par, action }) });
      }
    }
    await lot.commit();
  }
  await db().doc("planning_config/config").set({ entreesRH: { depuis: now, par }, journal: FieldValue.arrayUnion({ at: now, par, action: `Entrées RH activées : ${resume.personnes} personne(s) entrée(s) sur leur site actuel` }) }, { merge: true });
  // Fichier RH (liste du personnel, dossiers) aligné sur les entrées
  const rh = await alignerFichierRh(u, "appliquer").catch((e) => ({ erreur: e.message }));
  return { ok: true, mode, resume, sansSite: plan.sansSite, rh: rh?.resume || rh };
}

export const COMMANDES_ENTREES = { demanderEntreeRH, listerDemandesEntreeRH, traiterDemandeEntreeRH, sortieSiteRH, initialiserEntreesRH };
