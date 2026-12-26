// =============================================================
// Module Paramètres (Mme SOULAMA, 12/12/2026) — commandes du responsable des paramètres (désigné par la Direction) :
// sites (ajouter, retirer, renommer avec mise à jour des sites en cours partout), personnel (ajouter, modifier un nom avec
// mise à jour du planning et des affectations), désignation du responsable. Les véhicules passent par les commandes du
// registre du parc (parc-registre.js), ouvertes au responsable des paramètres. Logique : shared/parametres.js, shared/sites.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { fusionnerConfigParametres, estGestionnaireParametres, peutDesignerParametres, remplacerValeur, renommerSiteCases } from "./shared/parametres.js";
import { tousLesSites, definirConfigSites, verifierNouveauSite, renommerDansConfigSites, cleSite } from "./shared/sites.js";
import { modifierPersonneListe, ajouterPersonne, cleMotsTries } from "./shared/caisse/personnel.js";
import { clePlanning } from "./shared/planning/index.js";
import { clePersonneOps } from "./shared/operations/index.js";

const db = () => getFirestore();
class ErreurParametres extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurParametres(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const lireConfigParametres = async () => fusionnerConfigParametres((await db().doc("parametres_config/config").get()).data());
/** Lit config/sites, met à jour les sites masqués et renommés (shared/sites.js) et renvoie les sites ajoutés */
export async function lireSitesConfig() {
  const d = (await db().doc("config/sites").get()).data() || {};
  definirConfigSites(d);
  return Array.isArray(d.ajouts) ? d.ajouts : [];
}

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
async function responsable(request) {
  const u = compte(request);
  if (!estGestionnaireParametres(u, await lireConfigParametres())) refus("Réservé au responsable des paramètres et à la Direction.", "permission-denied");
  return u;
}
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const journal = (u, action, details = {}) => db().collection("parametres_journal").add({ at: Date.now(), par: signature(u), action, ...details });

/** Écrit une liste d'opérations [ref, données, fusionner | "supprimer"] par paquets de 400 */
async function ecrire(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = db().batch();
    for (const [ref, data, mode] of ops.slice(i, i + 400)) {
      if (mode === "supprimer") b.delete(ref); else if (mode) b.set(ref, data, { merge: true }); else b.set(ref, data);
    }
    await b.commit();
  }
}

// ---------------------------------------------------------------- Responsable
async function enregistrerGestionnaireParametres(request) {
  const u = compte(request);
  if (!peutDesignerParametres(u)) refus("Seule la Direction désigne le responsable des paramètres.", "permission-denied");
  const g = request.data?.gestionnaire;
  const gestionnaire = g?.uid ? { uid: texte(g.uid, 80), nom: texte(g.nom, 80) } : null;
  await db().doc("parametres_config/config").set({ gestionnaire, majLe: Date.now(), majPar: signature(u) }, { merge: true });
  await journal(u, gestionnaire ? `Responsable des paramètres : ${gestionnaire.nom}` : "Responsable des paramètres retiré");
  return { ok: true };
}

// ---------------------------------------------------------------- Sites
/** Remplace l'ancien nom par le nouveau dans ce qui est en cours (pas l'historique, ramené à la lecture) */
export async function propagerSite(ancien, nouveau, maintenant = Date.now()) {
  const ops = []; const compteurs = {};
  const compter = (k, n = 1) => { compteurs[k] = (compteurs[k] || 0) + n; };
  const parChamp = async (collection, champ, filtre = () => true, extra = () => ({})) => {
    const snap = await db().collection(collection).where(champ, "==", ancien).get();
    for (const d of snap.docs) if (filtre(d.data())) { ops.push([d.ref, { [champ]: nouveau, ...extra(d.data()) }, true]); compter(collection); }
  };
  await parChamp("ops_affectations", "contexte", (a) => a.statut === "actif");
  await parChamp("ops_sejours", "site", (s) => !s.clos);
  await parChamp("mnt_parc", "site");
  await parChamp("planning", "site");
  await parChamp("ops_preenregistrements", "destination", (p) => ["prevu", "parti"].includes(p.etat));
  await parChamp("ops_preenregistrements", "origine", (p) => ["prevu", "parti"].includes(p.etat));
  // Planning : cases des mois en cours (deux mois avant, deux mois après)
  const d0 = new Date(maintenant);
  const mois = [-2, -1, 0, 1, 2].map((k) => { const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + k, 1)); return d.toISOString().slice(0, 7); });
  const lignes = await db().collection("planning_lignes").where("mois", "in", mois).get();
  for (const d of lignes.docs) {
    const { j, changees } = renommerSiteCases(d.data().j, ancien, nouveau);
    if (changees) { ops.push([d.ref, { j }, true]); compter("planning_cases", changees); }
  }
  // Configurations (sites des superviseurs et dispatcheurs, sites à convoi, tarifs, unités…) et liste du personnel
  for (const chemin of ["ops_config/config", "pointage_config/config", "caisse_config/personnel"]) {
    const s = await db().doc(chemin).get();
    if (!s.exists) continue;
    const { resultat, changements } = remplacerValeur(s.data(), ancien, nouveau);
    if (changements) { ops.push([db().doc(chemin), resultat, false]); compter(chemin, changements); }
  }
  await ecrire(ops);
  return compteurs;
}

async function modifierSitesParametres(request) {
  const u = await responsable(request);
  const action = request.data?.action;
  const ref = db().doc("config/sites");
  const config = (await ref.get()).data() || {};
  definirConfigSites(config);
  const ajouts = Array.isArray(config.ajouts) ? config.ajouts : [];
  if (action === "ajouter") {
    const r = verifierNouveauSite(request.data?.nom, ajouts);
    if (r.erreur) refus(r.erreur, "invalid-argument");
    // Un site de base masqué (ancien nom d'un renommage) peut revenir
    const masques = (config.masques || []).filter((m) => cleSite(m) !== cleSite(r.nom));
    await ref.set({ ajouts: [...ajouts, r.nom], masques }, { merge: true });
    await journal(u, `Site ajouté : ${r.nom}`);
    return { ok: true, nom: r.nom };
  }
  if (action === "retirer") {
    const nom = texte(request.data?.nom, 60);
    if (!ajouts.includes(nom)) refus("Seuls les sites ajoutés se retirent ; un site de la liste de base se renomme.", "invalid-argument");
    await ref.set({ ajouts: ajouts.filter((x) => x !== nom) }, { merge: true });
    await journal(u, `Site retiré : ${nom}`);
    return { ok: true };
  }
  if (action === "renommer") {
    const ancien = tousLesSites(ajouts).find((s) => cleSite(s) === cleSite(request.data?.nom));
    if (!ancien) refus("Site inconnu.", "invalid-argument");
    const motif = texte(request.data?.motif);
    const r = renommerDansConfigSites(config, ancien, request.data?.nouveau);
    if (r.erreur) refus(r.erreur, "invalid-argument");
    await ref.set({ ...r.config, majLe: Date.now(), majPar: signature(u) }, { merge: true });
    definirConfigSites(r.config);
    const compteurs = await propagerSite(ancien, r.nouveau);
    await journal(u, `Site renommé : ${ancien} → ${r.nouveau}`, { motif, compteurs });
    return { ok: true, nouveau: r.nouveau, compteurs };
  }
  refus("Action inconnue.", "invalid-argument");
}

// ---------------------------------------------------------------- Personnel
/**
 * Nouveau nom d'une personne : sa fiche du planning et ses cases passent sous le nouveau nom (l'ancienne fiche est
 * retirée, avec un renvoi), son affectation des Opérations aussi. Les comptes et l'historique ne changent pas.
 */
export async function propagerNom(ancien, nouveau, u, maintenant = Date.now()) {
  const a = String(ancien || "").toUpperCase(); const n = String(nouveau || "").toUpperCase();
  if (!a || !n || a === n) return {};
  const ops = []; const r = {};
  const ka = clePlanning(a); const kn = clePlanning(n);
  if (ka !== kn) {
    const [fa, fn] = await Promise.all([db().doc(`planning/${ka}`).get(), db().doc(`planning/${kn}`).get()]);
    if (fa.exists && !fn.exists) {
      const d = fa.data();
      ops.push([db().doc(`planning/${kn}`), { ...d, nom: n, majLe: maintenant, majPar: signature(u), histo: [...(d.histo || []), { at: maintenant, par: signature(u), action: `Nom modifié : ${a} → ${n}` }] }, false]);
      ops.push([fa.ref, { retire: true, renommeEn: n, majLe: maintenant, histo: [...(d.histo || []), { at: maintenant, par: signature(u), action: `Renommé(e) en ${n}` }] }, true]);
      const lignes = await db().collection("planning_lignes").where("cle", "==", ka).get();
      for (const l of lignes.docs) {
        ops.push([db().doc(`planning_lignes/${l.data().mois}_${kn}`), { ...l.data(), cle: kn, nom: n }, false]);
        ops.push([l.ref, null, "supprimer"]);
      }
      r.planning = lignes.size;
    }
  }
  const pa = clePersonneOps(a); const pn = clePersonneOps(n);
  if (pa !== pn) {
    const [aa, an] = await Promise.all([db().doc(`ops_affectations/${pa}`).get(), db().doc(`ops_affectations/${pn}`).get()]);
    if (aa.exists && !an.exists) {
      ops.push([db().doc(`ops_affectations/${pn}`), { ...aa.data(), cle: pn, nom: n, majLe: maintenant }, false]);
      ops.push([aa.ref, null, "supprimer"]);
      r.affectation = 1;
      const sejours = await db().collection("ops_sejours").where("cle", "==", pa).get();
      for (const s of sejours.docs) if (!s.data().clos) ops.push([s.ref, { cle: pn, nom: n }, true]);
    }
  }
  await ecrire(ops);
  return r;
}

/**
 * Téléphone d'un salarié (v420) : recopié dans son dossier RH (une seule fiche au même nom) ; vide = rien n'est effacé.
 */
export async function propagerTelephone(nom, telephone, u, maintenant = Date.now()) {
  const t = String(telephone || "").replace(/\D/g, "");
  const n = String(nom || "").replace(/\s+/g, " ").trim().toUpperCase();
  if (!t || !n) return 0;
  const snap = await db().collection("rh_salaries").where("nom", "==", n).get();
  if (snap.size !== 1) return 0;
  const d = snap.docs[0];
  if (String(d.data().telephone || "").replace(/\D/g, "") === t) return 0;
  await d.ref.set({ telephone: t, telephoneMajLe: maintenant, telephoneMajPar: signature(u) }, { merge: true });
  return 1;
}

/**
 * Poste d'un salarié (v587) : recopié sur son compte de l'application (menu, choix du profil) et dans son dossier RH,
 * seulement quand un seul compte ou une seule fiche porte ce nom (mots dans n'importe quel ordre) ; vide = rien n'est effacé.
 */
export async function propagerPoste(nom, poste, u, maintenant = Date.now()) {
  const p = String(poste || "").replace(/\s+/g, " ").trim().toUpperCase();
  const cle = cleMotsTries(nom);
  if (!p || !cle) return {};
  const r = {};
  const comptes = (await db().collection("utilisateurs").get()).docs.filter((d) => cleMotsTries(d.data().nom) === cle);
  if (comptes.length === 1 && String(comptes[0].data().poste || "").toUpperCase() !== p) {
    await comptes[0].ref.set({ poste: p, posteMajLe: maintenant, posteMajPar: signature(u) }, { merge: true });
    r.compte = 1;
  }
  const fiches = (await db().collection("rh_salaries").get()).docs.filter((d) => cleMotsTries(d.data().nom) === cle && d.data().statut !== "sorti");
  if (fiches.length === 1 && String(fiches[0].data().poste || "").toUpperCase() !== p) {
    const d = fiches[0].data();
    await fiches[0].ref.set({ poste: p, histo: [...(d.histo || []), { at: maintenant, par: signature(u), action: `Poste modifié : ${d.poste || "—"} → ${p}` }] }, { merge: true });
    r.dossierRh = 1;
  }
  return r;
}

async function modifierPersonneParametres(request) {
  const u = await responsable(request);
  const ref = db().doc("caisse_config/personnel");
  const nomAvant = texte(request.data?.nomAvant, 80).toUpperCase();
  const p = request.data?.personne || null;
  const res = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    const { personnel, erreurs } = modifierPersonneListe(liste, nomAvant, p);
    if (erreurs.length) refus(erreurs.slice(0, 3).join(" "), "invalid-argument");
    tx.set(ref, { personnel, source: "Modifiée dans les Paramètres", modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    const fiche = p ? personnel.find((x) => x.nom === texte(p.nom, 80).toUpperCase()) : null;
    return { nombre: personnel.length, telephone: fiche?.telephone || "" };
  });
  const nouveau = p ? texte(p.nom, 80).toUpperCase() : "";
  const suite = p && nouveau !== nomAvant ? await propagerNom(nomAvant, nouveau, u) : {};
  if (p) suite.dossierRh = await propagerTelephone(nouveau, p.telephone, u).catch(() => 0);
  if (p) suite.poste = await propagerPoste(nouveau, p.poste, u).catch(() => ({}));
  await journal(u, p ? (nouveau !== nomAvant ? `Nom modifié : ${nomAvant} → ${nouveau}` : `Fiche modifiée : ${nomAvant}${res.telephone ? ` (téléphone ${res.telephone})` : ""}`) : `Personne retirée : ${nomAvant}`, { suite });
  return { ...res, suite };
}

async function ajouterPersonneParametres(request) {
  const u = await responsable(request);
  const ref = db().doc("caisse_config/personnel");
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    if (!liste.length) refus("La liste du personnel n'est pas encore chargée.");
    const { personnel, nom, erreurs } = ajouterPersonne(liste, request.data?.personne, { confirmeProche: request.data?.confirmeProche === true });
    if (erreurs.length) refus(erreurs[0], "invalid-argument");
    tx.set(ref, { personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: signature(u) }, { merge: true });
    return { nom, nombre: personnel.length, telephone: personnel.find((x) => x.nom === nom)?.telephone || "" };
  });
  if (r.telephone) await propagerTelephone(r.nom, r.telephone, u).catch(() => 0);
  await journal(u, `Personne ajoutée : ${r.nom}`);
  return r;
}

export const COMMANDES_PARAMETRES = { enregistrerGestionnaireParametres, modifierSitesParametres, modifierPersonneParametres, ajouterPersonneParametres };
