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
import { alerteHse } from "./alertes-hse.js";
import { messageArrivee } from "./shared/hse/alertes.js";
import {
  clePlanning, cleSansOrdre, ficheIndex, indexPlanning, fusionnerConfigPlanning, estGestionnairePlanning, peutReglerPlanning,
  nettoyerInscription, rubriqueDe, POSTES_PLANNING, GESTIONNAIRES_PLANNING_DEFAUT,
} from "./shared/planning/index.js";
import { controleEntree, entreesInitiales, resumeEntrees, idDemandeEntree, memeSite, siteEntree, ecartsEntreesOps, SUITE_DEMANDE, HORS_SITE } from "./shared/planning/entrees.js";
import { posteDepuisFonction } from "./shared/planning/depuis-pointage.js";
import { casesParCle } from "./shared/rh/alignement.js";
import { tousLesSites } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { fusionnerConfigOps, clePersonneOps } from "./shared/operations/index.js";
import { alignerFichierRh } from "./rh-dossiers.js";
import {
  statutEntree, enCours, peutFaireEntree, peutAgirEntree, statutApresEntree, statutApresValidation, retourApresRefus, etapeEnCours,
  estRh, estDirection, ETAPES_ENTREE,
} from "./shared/planning/circuit-entrees.js";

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
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
const coordinateurs = async () => (await lireCfgOps()).coordinateurs.map((x) => x.uid);
/** Superviseurs (et dispatcheurs) du site, et les coordinateurs */
async function superviseursDuSite(site) {
  const o = await lireCfgOps();
  return [
    ...o.superviseurs.filter((x) => (x.sites || []).some((s) => memeSite(s, site))).map((x) => x.uid),
    ...(o.dispatcheurs || []).filter((x) => (x.sites || []).some((s) => memeSite(s, site))).map((x) => x.uid),
    ...o.coordinateurs.map((x) => x.uid),
  ];
}
const nouvelId = (nom, site) => `${idDemandeEntree(nom, site)}__${Date.now().toString(36)}`;
/** Entrées en cours d'une personne (tous sites) */
const enCoursDe = async (nom) => (await db().collection("rh_demandes_entree").where("cle", "==", cleSansOrdre(nom)).get()).docs
  .map((d) => ({ id: d.id, ref: d.ref, ...d.data() })).filter((d) => enCours(d));

// ---------------------------------------------------------------- Demandes
/**
 * Pointage ou affectation refusé faute d'entrée : une demande « à faire par un superviseur » (une seule ouverte par personne
 * et par site), les superviseurs du site et le coordinateur sont prévenus (circuit du 13/12/2026).
 */
export async function demanderEntree({ nom, site, actuel = "", u, origine = "pointage" }) {
  const ouvertes = (await enCoursDe(nom)).filter((d) => memeSite(d.site, site));
  if (ouvertes.length) return { id: ouvertes[0].id, deja: true };
  const now = Date.now();
  const ref = db().doc(`rh_demandes_entree/${nouvelId(nom, site)}`);
  await ref.set({
    nom: String(nom).toUpperCase(), cle: cleSansOrdre(nom), site, actuel: actuel || "", statut: "demandee", origine, at: now,
    par: u ? signature(u) : null, entreePar: null, validations: [], refus: null, traitee: null,
    histo: [{ at: now, par: u ? signature(u) : null, action: `Entrée demandée sur ${site} (${origine})` }],
  });
  const corps = `${String(nom).toUpperCase()} sur ${site}${actuel ? ` (entrée actuelle : ${actuel})` : " (aucune entrée)"} · demandé par ${u?.nom || "?"} (${origine})`;
  await prevenir(await superviseursDuSite(site), { titre: "Entrée sur site à faire", corps, tag: `entree-${ref.id}` })
    .catch((e) => console.error("Notification d'entrée :", e));
  return { id: ref.id, deja: false };
}

/**
 * Contrôle commun (pointage, arrivée, affectation) : "" si la personne peut être mise sur ce site ; sinon la demande
 * d'entrée est faite et le message de refus est renvoyé (chaque module lève sa propre erreur).
 */
export async function verifierEntree({ nom, site, situation = "", u, origine, auto = false }) {
  if (!nom || !site || memeSite(site, HORS_SITE)) return "";
  const cfg = await lireConfig();
  if (!cfg.entreesRH) return "";
  const r = controleEntree({ cfg, index: indexPlanning(await lireFiches()), nom, site, situation });
  if (!r) return "";
  // Affectation ou arrivée des Opérations par une personne qui peut faire l'entrée : l'entrée est faite d'office
  // (le coordinateur puis la RH la valident) ; les Opérations font ensuite l'affectation elles-mêmes
  if (auto && u?.uid) {
    const ctx = await contexteCircuit();
    if (peutFaireEntree(u, { ...ctx, site: r.site })) {
      try {
        await realiserEntree(u, { nom, site: r.site, note: `Faite par ${origine}`, origine, ops: false });
        return "";
      } catch (e) { console.error("Entrée automatique :", e.message); }
    }
  }
  const { deja } = await demanderEntree({ nom, site: r.site, actuel: r.actuel, u, origine });
  return `${r.message} ${deja ? "La demande d'entrée est déjà envoyée : un superviseur du site peut faire l'entrée (Pointage > Entrées)." : SUITE_DEMANDE}`;
}

/**
 * Après une entrée faite directement par la RH (inscription, changement de site, demande traitée) : les entrées en cours
 * de la personne sont closes (validée si même site, annulée sinon). `sauf` = l'entrée qui vient d'être faite.
 */
export async function fermerDemandesEntree(nom, site, u, sauf = "") {
  const ouvertes = (await enCoursDe(nom)).filter((d) => d.id !== sauf);
  if (!ouvertes.length) return 0;
  const now = Date.now();
  const lot = db().batch();
  const avertir = [];
  for (const d of ouvertes) {
    const ici = memeSite(d.site, site);
    lot.update(d.ref, { statut: ici ? "validee" : "annulee", traitee: { at: now, par: signature(u), site },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: ici ? `Entrée faite et validée sur ${site} par la RH` : `Annulée : entrée faite sur ${site}` }) });
    avertir.push({ uid: d.entreePar?.uid || d.par?.uid, corps: `${d.nom} : ${ici ? `entrée validée sur ${site}` : `entrée faite sur ${site} (au lieu de ${d.site})`} par ${u.nom}` });
  }
  await lot.commit();
  const coord = await coordinateurs();
  for (const a of avertir) await prevenir([a.uid, ...coord], { titre: "Entrée sur site", corps: a.corps, tag: `entree-faite-${cleSansOrdre(nom)}` }).catch(() => {});
  return ouvertes.length;
}

/** Entrée sur un site (fiche créée au besoin) : site, situation en activité, trace ; transaction */
async function faireEntree(u, { nom, site, poste = "", note = "", demande = "", statut = "validee" }) {
  const fiches = await lireFiches();
  const existante = ficheIndex(indexPlanning(fiches), nom);
  const ref = db().doc(`planning/${existante?.id || clePlanning(nom)}`);
  const now = Date.now();
  const entree = { site, at: now, par: signature(u), ...(demande ? { demande, statut } : {}) };
  let precedente = { site: "", entree: null };
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const avant = s.exists ? s.data() : null;
    precedente = { site: avant && !avant.retire ? siteEntree(avant) : "", entree: avant && !avant.retire ? avant.entree || null : null };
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
  return { id: ref.id, avant: precedente };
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
  return { ok: true, attente: toutes.filter((d) => statutEntree(d) === "demandee"), traitees: toutes.filter((d) => statutEntree(d) !== "demandee").slice(0, 40) };
}

/** La RH fait l'entrée demandée (éventuellement sur un autre site), ou refuse avec un motif */
async function traiterDemandeEntreeRH(request) {
  const u = await gestionnaire(request);
  const ref = db().doc(`rh_demandes_entree/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists || statutEntree(s.data()) !== "demandee") refus("Demande déjà traitée ou introuvable.", "not-found");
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
  // Entrées encore en circuit sur ce site : annulées par la sortie
  const lot = db().batch();
  for (const d of (await enCoursDe(sortie.nom)).filter((x) => memeSite(x.site, sortie.site))) {
    lot.update(d.ref, { statut: "annulee", traitee: { at: now, par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Annulée : sortie de ${sortie.site}`, note: motif }) });
  }
  await lot.commit().catch(() => {});
  await prevenir(await coordinateurs(), { titre: "Sortie de site par la RH", corps: `${sortie.nom} sorti(e) de ${sortie.site} : ${motif}`, tag: `sortie-${id}` }).catch(() => {});
  return { ok: true };
}

// ---------------------------------------------------------------- Circuit superviseur → coordinateur → RH (13/12/2026)
const contexteCircuit = async () => {
  const [cfgOps, cfgPlanning] = await Promise.all([lireCfgOps(), lireConfig()]);
  return { cfgOps, cfgPlanning };
};
/** Prochains à agir sur une entrée */
async function suivants(statut, site, ctx) {
  if (statut === "attente_coordinateur") return ctx.cfgOps.coordinateurs.map((x) => x.uid);
  if (statut === "attente_rh") return destinatairesRH();
  if (statut === "demandee") return superviseursDuSite(site);
  return [];
}

/**
 * Un superviseur (ou le coordinateur, la RH, la Direction) fait entrer une personne sur un site : l'entrée compte tout
 * de suite ; le coordinateur puis la RH la valident. `id` = demande venue du pointage, reprise telle quelle.
 */
async function faireEntreeSite(request) {
  const u = compte(request);
  return realiserEntree(u, { nom: texte(request.data?.nom, 100), site: texte(request.data?.site, 60), note: texte(request.data?.note), id: texte(request.data?.id, 200) });
}

/**
 * Entrée faite (écran, ou automatiquement par une affectation / une arrivée des Opérations) : fiche du planning,
 * circuit (coordinateur puis RH), affectation des Opérations et fichier RH synchronisés (13/12/2026 : « aucune
 * information ne doit être visible que dans un module »). `ops: false` quand l'Opération fait elle-même l'affectation.
 */
export async function realiserEntree(u, { nom, site: siteDemande, note = "", id = "", origine = "entree", ops = true, rh = true }) {
  const ctx = await contexteCircuit();
  const site = await siteValide(siteDemande);
  if (!peutFaireEntree(u, { ...ctx, site })) refus("Réservé aux superviseurs, au coordinateur, à la RH et à la Direction.", "permission-denied");
  const p = await personneConnue(nom);
  if (!p) refus("Choisir la personne dans la liste du personnel.", "invalid-argument");
  const actuel = siteEntree(p.fiche);
  if (actuel && memeSite(actuel, site)) refus(`${p.nom} est déjà entré(e) sur ${site}.`);
  const ouvertes = await enCoursDe(p.nom);
  const meme = ouvertes.find((d) => memeSite(d.site, site) && statutEntree(d) !== "demandee");
  if (meme) refus(`L'entrée de ${p.nom} sur ${site} est déjà faite et attend sa validation.`);
  const now = Date.now();
  const { statut, validations } = statutApresEntree(u, { ...ctx, at: now });
  const reprise = ouvertes.find((d) => (id && d.id === id) || (memeSite(d.site, site) && statutEntree(d) === "demandee"));
  const ref = reprise ? reprise.ref : db().doc(`rh_demandes_entree/${nouvelId(p.nom, site)}`);
  const poste = posteDepuisFonction(`${p.perso?.categorie || ""} ${p.perso?.poste || ""}`);
  const { avant } = await faireEntree(u, { nom: p.nom, site, poste, note: note || "Entrée par le superviseur", demande: ref.id, statut });
  await ref.set({
    nom: String(p.nom).toUpperCase(), cle: cleSansOrdre(p.nom), poste: p.perso?.poste || p.fiche?.poste || "", site, actuel: avant.site || "",
    statut, origine: reprise?.origine || origine, at: reprise?.at || now, par: reprise?.par || signature(u),
    entreePar: signature(u), entreeAt: now, note, avant, validations, refus: null,
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Entrée faite sur ${site}${avant.site ? ` (venant de ${avant.site})` : ""}`, note },
      ...validations.map((v) => ({ at: now, par: signature(u), action: `${ETAPES_ENTREE.find((e) => e.k === v.etape)?.libelle} (d'office)` }))),
  }, { merge: true });
  // Autres entrées en cours de la personne (autre site) : annulées par celle-ci
  const lot = db().batch();
  for (const d of ouvertes.filter((x) => x.id !== ref.id)) {
    lot.update(d.ref, { statut: "annulee", traitee: { at: now, par: signature(u), site }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Annulée : entrée faite sur ${site}` }) });
  }
  await lot.commit().catch(() => {});
  if (ops) await alignerOps(u, { nom: p.nom, site, poste: p.perso?.poste || "", motif: `Entrée sur ${site}` }).catch((e) => console.error("Entrée → Opérations :", e));
  if (rh) synchroniserFichierRh(u);
  const corps = `${String(p.nom).toUpperCase()} entré(e) sur ${site}${avant.site ? ` (venant de ${avant.site})` : ""} par ${u.nom}`;
  await prevenir(await suivants(statut, site, ctx), { titre: statut === "validee" ? "Entrée sur site validée" : "Entrée sur site à valider", corps, tag: `entree-${ref.id}` }).catch(() => {});
  // Le HSE : accueil sécurité et ÉPI à faire (21/12/2026) ; pas au siège ni hors site
  if (!/^(Siège LS|Hors site)$/i.test(site)) await alerteHse({ ...messageArrivee({ nom: String(p.nom).toUpperCase(), site, poste: p.perso?.poste || "" }) }, { cle: `arrivee_${ref.id}` }).catch(() => {});
  return { ok: true, id: ref.id, statut };
}

/** Fichier RH (liste du personnel, dossiers) aligné sur les entrées, sans faire attendre l'écran */
function synchroniserFichierRh(u) {
  alignerFichierRh(u, "appliquer").catch((e) => console.error("Entrée → fichier RH :", e.message));
}

/**
 * Affectation des Opérations alignée sur l'entrée : site actuel = celui de l'entrée ; "" = affectation close.
 * Une personne en route (transit d'un convoi ou d'un pré-enregistrement) n'est pas touchée : l'arrivée s'en charge.
 */
export async function alignerOps(u, { nom, site, poste = "", motif = "" }) {
  if (!nom) return "rien";
  const cle = clePersonneOps(nom);
  const ref = db().doc(`ops_affectations/${cle}`);
  const now = Date.now();
  const par = signature(u);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const a = s.exists ? s.data() : null;
    const actif = a?.statut === "actif";
    if (actif && a.transit) return "transit";
    if (actif && site && memeSite(a.contexte, site)) return "deja";
    if (!site && (!actif || memeSite(a.contexte, HORS_SITE))) return "rien";
    if (actif) {
      tx.set(db().collection("ops_mouvements").doc(), { ...a, cle, statut: "clos", jusqu: now, closPar: par, motifCloture: motif || "Entrée sur site" });
      if (a.sejourId) tx.update(db().doc(`ops_sejours/${a.sejourId}`), { departAt: now, clos: true, closPar: par });
    }
    if (!site) {
      tx.update(ref, { statut: "clos", jusqu: now, majLe: now, par });
      tx.set(db().collection("ops_journal").doc(), { at: now, par, action: "Sortie (entrée sur site annulée)", cle, nom, contexte: a.contexte, motif });
      return "close";
    }
    const sejourRef = db().collection("ops_sejours").doc();
    tx.set(sejourRef, { cle, nom, site, arriveeAt: now, departAt: null, clos: false, par });
    tx.set(ref, {
      cle, type: "personne", nom: a?.nom || String(nom).toUpperCase(), poste: a?.poste || poste || "", uid: a?.uid || null, statut: "actif",
      contexte: site, lieu: "", mission: "", transit: false, preenregistrementId: null, depuis: now, sejourId: sejourRef.id,
      par, majLe: now, origine: "entree",
    });
    tx.set(db().collection("ops_journal").doc(), { at: now, par, action: "Affectation (entrée sur site)", cle, nom, contexte: site, avant: actif ? a.contexte : null, motif });
    return "affecte";
  });
}

/** Sortie d'une personne faite dans les Opérations : la fiche du planning la suit (plus de site), si elle y était entrée */
export async function sortieDepuisOps(u, { nom, site, motif = "" }) {
  const fiche = ficheIndex(indexPlanning(await lireFiches()), nom);
  if (!fiche || !memeSite(siteEntree(fiche), site)) return false;
  const now = Date.now();
  await db().doc(`planning/${fiche.id}`).update({ site: "", sortie: { site, at: now, par: signature(u), motif: motif || "Sortie (Opérations)", origine: "operations" }, majLe: now, majPar: signature(u),
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Sortie de ${site} (Opérations)`, note: motif }) });
  const lot = db().batch();
  for (const d of (await enCoursDe(fiche.nom)).filter((x) => memeSite(x.site, site))) {
    lot.update(d.ref, { statut: "annulee", traitee: { at: now, par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Annulée : sortie de ${site} (Opérations)`, note: motif }) });
  }
  await lot.commit().catch(() => {});
  synchroniserFichierRh(u);
  return true;
}

/** Le coordinateur, puis la RH, valident ou refusent (motif) ; un refus remet la personne sur son site d'avant */
async function deciderEntreeSite(request) {
  const u = compte(request);
  const ctx = await contexteCircuit();
  const ref = db().doc(`rh_demandes_entree/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Entrée introuvable.", "not-found");
  const d = { id: s.id, ...s.data() };
  const etape = etapeEnCours(d);
  if (!etape || etape === "superviseur") refus("Rien à valider sur cette entrée.");
  if (!peutAgirEntree(u, d, ctx)) refus(d.entreePar?.uid === u.uid ? "Vous ne validez pas une entrée que vous avez faite." : etape === "coordinateur" ? "Validation réservée au coordinateur." : "Validation réservée à la RH.", "permission-denied");
  const now = Date.now();
  const note = texte(request.data?.motif || request.data?.note);
  const libelle = ETAPES_ENTREE.find((e) => e.k === etape)?.libelle;
  if (request.data?.decision === "refuser") {
    if (note.length < 4) refus("Indiquer le motif du refus.");
    // La fiche du planning revient au site d'avant, si elle n'a pas changé depuis
    const fiche = ficheIndex(indexPlanning(await lireFiches()), d.nom);
    const retour = retourApresRefus(fiche, d);
    if (retour) {
      await db().doc(`planning/${fiche.id}`).update({ site: retour.site, entree: retour.entree, majLe: now, majPar: signature(u),
        histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Entrée sur ${d.site} refusée (${etape === "rh" ? "RH" : "coordinateur"})${retour.site ? ` : retour sur ${retour.site}` : ""}`, note }) });
    }
    await ref.update({ statut: "refusee", refus: { etape, at: now, par: signature(u), motif: note }, traitee: { at: now, par: signature(u), motif: note },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `${libelle} : refusée`, note }) });
    // Opérations et fichier RH suivent le retour au site d'avant
    if (retour) {
      await alignerOps(u, { nom: fiche.nom, site: retour.site, motif: `Entrée sur ${d.site} refusée` }).catch((e) => console.error("Refus → Opérations :", e));
      synchroniserFichierRh(u);
    }
    await prevenir([d.entreePar?.uid, d.par?.uid, ...ctx.cfgOps.coordinateurs.map((x) => x.uid)], { titre: "Entrée sur site refusée", corps: `${d.nom} sur ${d.site} : ${note} (${u.nom})`, tag: `entree-${ref.id}` }).catch(() => {});
    return { ok: true, statut: "refusee", retour: retour?.site || "" };
  }
  const statut = statutApresValidation(d);
  await ref.update({ statut, validations: FieldValue.arrayUnion({ etape, at: now, par: signature(u), note }),
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `${libelle} : validée`, note }) });
  if (statut === "validee") {
    const fiche = ficheIndex(indexPlanning(await lireFiches()), d.nom);
    if (fiche?.entree?.demande === d.id) await db().doc(`planning/${fiche.id}`).update({ entree: { ...fiche.entree, statut: "validee", valideeLe: now } });
    await prevenir([d.entreePar?.uid, ...ctx.cfgOps.coordinateurs.map((x) => x.uid)], { titre: "Entrée sur site validée par la RH", corps: `${d.nom} sur ${d.site}`, tag: `entree-${ref.id}` }).catch(() => {});
  } else {
    await prevenir(await suivants(statut, d.site, ctx), { titre: "Entrée sur site à valider", corps: `${d.nom} sur ${d.site} · validée par le coordinateur ${u.nom}`, tag: `entree-${ref.id}` }).catch(() => {});
  }
  return { ok: true, statut };
}

/** Liste des entrées (en cours et 200 dernières) avec les droits de la personne connectée */
async function listerEntreesSite(request) {
  const u = compte(request);
  const ctx = await contexteCircuit();
  const coordinateur = ctx.cfgOps.coordinateurs.some((x) => x.uid === u.uid);
  const droits = { faire: peutFaireEntree(u, ctx), coordinateur, rh: estRh(u, ctx.cfgPlanning), direction: estDirection(u) };
  if (!droits.faire && !droits.coordinateur && !droits.rh && !droits.direction && u.c !== "RAF") refus("Réservé aux superviseurs, au coordinateur, à la RH et à la Direction.", "permission-denied");
  const docs = (await db().collection("rh_demandes_entree").orderBy("at", "desc").limit(400).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const liste = [...docs.filter((d) => enCours(d)), ...docs.filter((d) => !enCours(d)).slice(0, 200)]
    .map((d) => ({ ...d, histo: (d.histo || []).slice(-30), aMoi: peutAgirEntree(u, d, ctx), etape: etapeEnCours(d), statut: statutEntree(d) }));
  return {
    ok: true, liste, droits,
    coordinateurs: ctx.cfgOps.coordinateurs.map((x) => x.nom),
    rh: [...new Set([...GESTIONNAIRES_PLANNING_DEFAUT.slice(0, 1), ...ctx.cfgPlanning.gestionnaires.map((g) => g.nom)])].filter(Boolean),
  };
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

/**
 * Synchronisation (Direction, 13/12/2026) : chaque affectation des Opérations prend le site de l'entrée ; une personne
 * affectée dans les Opérations sans entrée reçoit l'entrée sur ce site (circuit coordinateur puis RH). « apercu » n'écrit rien.
 */
async function synchroniserEntreesOps(request) {
  const u = compte(request);
  if (!peutReglerPlanning(u)) refus("Réservé à la Direction.", "permission-denied");
  const [fiches, affectations] = await Promise.all([
    lireFiches(), db().collection("ops_affectations").where("type", "==", "personne").get().then((q) => q.docs.map((d) => d.data())),
  ]);
  const plan = ecartsEntreesOps({ fiches, affectations });
  if (request.data?.mode !== "appliquer") return { ok: true, mode: "apercu", plan };
  const faits = { affectes: 0, entrees: 0, erreurs: [] };
  for (const x of plan.affecter) {
    try { if ((await alignerOps(u, { nom: x.nom, site: x.site, motif: "Synchronisation avec l'entrée sur site" })) === "affecte") faits.affectes++; }
    catch (e) { faits.erreurs.push(`${x.nom} : ${e.message}`); }
  }
  for (const x of plan.sansEntree) {
    try { await realiserEntree(u, { nom: x.nom, site: x.site, note: "Synchronisation : déjà affecté(e) dans les Opérations", origine: "synchronisation", ops: false, rh: false }); faits.entrees++; }
    catch (e) { faits.erreurs.push(`${x.nom} : ${e.message}`); }
  }
  if (faits.entrees) await alignerFichierRh(u, "appliquer").catch((e) => faits.erreurs.push(`Fichier RH : ${e.message}`));
  return { ok: true, mode: "appliquer", plan, faits };
}

export const COMMANDES_ENTREES = { synchroniserEntreesOps, demanderEntreeRH, listerDemandesEntreeRH, traiterDemandeEntreeRH, sortieSiteRH, initialiserEntreesRH, faireEntreeSite, deciderEntreeSite, listerEntreesSite };
