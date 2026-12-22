// =============================================================
// Module Flotte (12/12/2026) : dossier complet d'un engin, lu par le serveur pour ne pas ouvrir au téléphone les
// journées de pointage ni les demandes des autres (règles inchangées). Commande `dossierEngin` { immat } :
//   conduite (convois / journées de production des 400 derniers jours + journées de pointage sur l'engin),
//   sites (affectations des Opérations, en cours et passées), états de la Maintenance et immobilisations,
//   dépenses (demandes de la Caisse et demandes d'achat de la Maintenance).
// Les saisies de la Maintenance, le stock et les pneus sont déjà chargés par l'application et lus sur le téléphone.
// Logique : shared/flotte/dossier.js.
// =============================================================
import { inspectionsDuVehicule } from "./hse-inspections.js";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { fusionnerConfigOps, cleVehiculeOps } from "./shared/operations/index.js";
import { cleMateriel } from "./shared/maintenance/etats.js";
import { plateKey } from "./shared/maintenance/parc-base.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { kmDeLaJournee, kilometresEngin, relevesDuPointage, relevesDesSaisies, planification, JOURS_MOYENNE } from "./shared/maintenance/planification.js";
import { joursEngin, casesDesLignes, casesEngin, totauxJours, debutFenetre, joursDuMois } from "./shared/jours-travailles.js";
import { accesFlotte, ecrituresEngin, clesEngin, conduiteEngin, sitesEngin, depensesEngin } from "./shared/flotte/dossier.js";
import { caEngin } from "./shared/flotte/chiffre-affaires.js";
import { donneesDrive } from "./donnees-drive.js";
import { accesRapportQuotidien } from "./shared/rapports/quotidien.js";
import { NOMS_RAPPORT_QUOTIDIEN } from "./noms-acces.js";
import { relevesDeLaJournee, relevesDeLaSaisie, compacter, trierReleves, controlerPeriode, MAX_JOURS_APPEL } from "./shared/maintenance/releves-compteurs.js";
import { nettoyerDocument, controlerDocument, peutAjouterDocument, peutRetirerDocument, dossierDocument, DOSSIERS_SAISIE, fichiersFlotte } from "./shared/flotte/documents.js";

const db = () => getFirestore();
class ErreurFlotte extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurFlotte(code, m); };
const JOURS_CONDUITE = 400;
const morceaux = (liste, n) => { const r = []; for (let i = 0; i < liste.length; i += n) r.push(liste.slice(i, i + n)); return r; };

/** Lecture tolérante : une requête qui échoue (index absent…) n'empêche pas le reste du dossier */
async function lire(etiquette, fn, manques) {
  try { return await fn(); } catch (e) { console.error(`dossierEngin ${etiquette} :`, e.message); manques.push(etiquette); return []; }
}
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));

async function requetesIn(collection, champ, valeurs, op = "in", taille = 30) {
  const res = new Map();
  for (const lot of morceaux(valeurs, taille)) {
    const s = await db().collection(collection).where(champ, op, lot).get();
    s.docs.forEach((d) => res.set(d.id, { id: d.id, ...d.data() }));
  }
  return [...res.values()];
}

/** Compte, accès au module Flotte et configuration des Opérations */
async function contexte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!accesFlotte(u, cfgOps)) refus("Module Flotte réservé à la Direction, aux finances, à la Maintenance et aux Opérations.", "permission-denied");
  return { u, cfgOps };
}

/** Engin du registre (avec ses anciennes écritures) à partir d'une immatriculation */
async function enginDuRegistre(immat) {
  const demande = plateKey(immat);
  if (!demande) refus("Engin non précisé.");
  const registre = fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {});
  return registre.find((e) => [e.id, ...(e.alias || [])].some((x) => plateKey(x) === demande)) || { id: String(immat).toUpperCase(), alias: [] };
}

async function dossierEngin(request) {
  const { u, cfgOps } = await contexte(request);
  const engin = await enginDuRegistre(request.data?.immat);
  const ecritures = ecrituresEngin(engin);
  const cles = clesEngin(engin);
  const variantes = [...new Set([...ecritures, ...[...cles]])].slice(0, 30);
  const manques = [];
  const depuis = Date.now() - JOURS_CONDUITE * 86400000;

  const [convois, joursMatin, joursChangement, mouvements, affectations, etat, historique, episodes, demandesCaisse, demandesCamion, achats, achatsMulti, documents] = await Promise.all([
    lire("convois", async () => docs(await db().collection("ops_convois").where("departAt", ">=", depuis).get()), manques),
    lire("pointage", () => requetesIn("pointage_jours", "details.vehicule", variantes), manques),
    lire("pointage (changement de camion)", () => requetesIn("pointage_jours", "soir.changement.vehicule", variantes), manques),
    lire("affectations passées", () => requetesIn("ops_mouvements", "cle", [...new Set(ecritures.map(cleVehiculeOps))]), manques),
    lire("affectation en cours", async () => (await Promise.all([...new Set(ecritures.map(cleVehiculeOps))].map((k) => db().doc(`ops_affectations/${k}`).get())))
      .filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() })), manques),
    lire("état Maintenance", async () => { const s = await db().doc(`mnt_parc/${cleMateriel(engin.id)}`).get(); return s.exists ? [s.data()] : []; }, manques),
    lire("historique des états", () => requetesIn("mnt_historique", "cle", [...cles]), manques),
    lire("immobilisations", () => requetesIn("mnt_episodes", "cle", [...cles]), manques),
    lire("demandes de la Caisse", () => requetesIn("demandes", "camions", ecritures.slice(0, 10), "array-contains-any", 10), manques),
    lire("demandes de la Caisse (anciennes)", () => requetesIn("demandes", "camion", variantes), manques),
    lire("demandes d'achat", () => requetesIn("mnt_demandes", "immat", variantes), manques),
    lire("demandes d'achat (plusieurs matériels)", () => requetesIn("mnt_demandes", "immats", ecritures.slice(0, 10), "array-contains-any", 10), manques),
    lire("documents", () => requetesIn("flotte_documents", "cle", [...cles]), manques),
  ]);
  // Jours travaillés (13/12/2026) : convois, pointages et planning du Drive, sur les 12 derniers mois
  const jourJ = new Date().toISOString().slice(0, 10);
  const debutJours = debutFenetre(jourJ);
  // Inspections quotidiennes du HSE (13/12/2026) et blocage éventuel
  const insp = (await lire("inspections HSE", async () => [await inspectionsDuVehicule(engin.id)], manques))[0] || { inspections: [], blocage: null };
  const lignesPlanning = await lire("planning", async () => docs(await db().collection("planning_lignes").where("mois", ">=", debutJours.slice(0, 7)).get()), manques);

  const jours = [...new Map([...joursMatin, ...joursChangement].map((j) => [j.id, j])).values()];
  const conduiteComplete = conduiteEngin({ convois, jours, cles });
  const conduite = conduiteComplete.slice(0, 600);
  const travailles = joursEngin({ conduite: conduiteComplete, cases: casesEngin(casesDesLignes(lignesPlanning), cles), depuis: debutJours, aujourdhui: jourJ }).jours;
  const affectation = affectations.find((a) => a.statut === "actif") || null;
  const sites = sitesEngin({ mouvements, affectation }).slice(0, 200);
  const unique = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
  const depenses = depensesEngin({ demandes: unique([...demandesCaisse, ...demandesCamion]), achats: unique([...achats, ...achatsMulti]) });
  const e0 = etat[0] || null;
  // Kilomètres enregistrés par les chauffeurs (16/12/2026) : chaque journée pointée avec ce camion (départ → fin)
  const clesKm = new Set(ecritures.map((x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "")));
  const km = kilometresEngin(jours.flatMap(kmDeLaJournee).filter((l) => clesKm.has(l.cle)));
  // Chiffre d'affaires estimé (20/12/2026) : jours travaillés × grille du rapport d'activité ; mêmes personnes que ce rapport
  let chiffreAffaires = null;
  if (accesRapportQuotidien(u, NOMS_RAPPORT_QUOTIDIEN)) {
    try {
      const ficheCa = { nom: String(engin.id).toUpperCase(), cle: plateKey(engin.id), alias: (engin.alias || []).map(plateKey), famille: engin.famille || "" };
      const ca = caEngin({ engin: { id: engin.id }, cles, jours: travailles, convois, flotte: [ficheCa], cfg: cfgOps, sousTraitant: affectation?.sousTraitant || "", aujourdhui: jourJ, drive: donneesDrive().ca, depuis: debutJours });
      chiffreAffaires = { ...ca, lignes: ca.lignes.slice(0, 400), nonChiffres: ca.nonChiffres.slice(0, 200), depuis: debutJours };
    } catch (e) { console.error("dossierEngin chiffre d'affaires :", e.message); manques.push("chiffre d'affaires"); }
  }
  return {
    chiffreAffaires,
    kilometres: { ...km, lignes: km.lignes.slice(0, 400) },
    engin: { id: engin.id, alias: engin.alias || [], famille: engin.famille || "", marque: engin.marque || "", compteur: engin.compteur || null, attelage: engin.attelage || "",
      retire: engin.retire || null, sousTraitant: affectation?.sousTraitant || null },
    etat: e0 ? { etat: e0.etat || null, site: e0.site || null, depuis: e0.depuis || e0.majLe || null, motif: e0.motif || "", episode: e0.episode || null } : null,
    conduite,
    joursTravailles: { depuis: debutJours, aujourdhui: jourJ, jours: travailles.slice(0, 400), total: totauxJours(travailles).total, ceMois: joursDuMois(travailles, jourJ.slice(0, 7)) },
    sites,
    historiqueEtats: historique.map((h) => ({ de: h.de || null, vers: h.vers || null, at: h.effectifLe || h.enregistreLe || null, motif: h.motif || "", par: h.par?.nom || h.par || "", site: h.site || "" }))
      .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 200),
    immobilisations: episodes.map((x) => ({ debut: x.debut || null, fin: x.fin || null, motifs: (x.motifs || []).map((m) => m.motif).filter(Boolean), site: x.site || "" }))
      .sort((a, b) => (b.debut || 0) - (a.debut || 0)).slice(0, 100),
    depenses: { ...depenses, lignes: depenses.lignes.slice(0, 300) },
    inspections: insp.inspections, blocageHse: insp.blocage,
    documents: documents.filter((d) => !d.retire).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 300),
    manques,
    depuis,
  };
}

/**
 * Ajout d'un document dans un dossier de l'engin (onglet Documents). Le fichier est déjà déposé par le téléphone dans
 * Storage flotte/documents/{clé de l'engin}/… Carte grise, visite technique, assurance, carte de transport : aussi
 * recopiés en saisie « document » de la Maintenance, pour que les échéances et alertes restent au même endroit.
 */
async function ajouterDocumentFlotte(request) {
  const { u, cfgOps } = await contexte(request);
  if (!peutAjouterDocument(u, cfgOps)) refus("Ajout de documents réservé à la Direction, aux finances, à la Maintenance et aux responsables des sites.", "permission-denied");
  const engin = await enginDuRegistre(request.data?.immat);
  const cle = plateKey(engin.id);
  const d = nettoyerDocument(request.data || {});
  const ko = controlerDocument(d, cle);
  if (ko.length) refus(ko.join(" "));
  const now = Date.now();
  const ref = db().collection("flotte_documents").doc();
  const fiche = { ...d, engin: engin.id, cle, par: { uid: u.uid, nom: u.nom }, at: now, retire: null };
  const batch = db().batch();
  if (DOSSIERS_SAISIE.includes(d.dossier)) {
    const parc = await db().doc(`mnt_parc/${cleMateriel(engin.id)}`).get();
    const saisie = db().collection("entries").doc();
    batch.set(saisie, { ts: Timestamp.fromMillis(now), type: "document_admin", doc_type: d.dossier, camion: engin.id, site: parc.data()?.site || "",
      maintenancier: u.nom, statut: "termine", photoURL: d.url, description: d.note || (d.titre !== dossierDocument(d.dossier)?.label ? d.titre : ""),
      ...(d.echeance ? { date_expiration: d.echeance } : {}), ...(d.dateDocument ? { date_effet: d.dateDocument } : {}), origine: "flotte", flotte_doc: ref.id });
    fiche.saisie = saisie.id;
  }
  batch.set(ref, fiche);
  await batch.commit();
  return { id: ref.id };
}

/** Retrait d'un document (motif obligatoire) : la fiche reste, marquée retirée ; la saisie recopiée n'est pas touchée */
async function retirerDocumentFlotte(request) {
  const { u } = await contexte(request);
  const id = String(request.data?.id || "");
  const motif = String(request.data?.motif || "").trim().slice(0, 300);
  if (!id) refus("Document non précisé.");
  if (motif.length < 3) refus("Indiquez le motif du retrait.");
  const ref = db().doc(`flotte_documents/${id}`);
  const s = await ref.get();
  if (!s.exists) refus("Document introuvable.", "not-found");
  if (!peutRetirerDocument(u, s.data())) refus("Seuls la personne qui l'a déposé, la Direction, la RAF et le support retirent un document.", "permission-denied");
  if (s.data().retire) return { ok: true };
  await ref.update({ retire: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif } });
  return { ok: true };
}

/** « Fichiers de la flotte » (16/12/2026) : tous les documents de tous les engins (dépôts, saisies « document », Drive) */
async function fichiersDeLaFlotte(request) {
  await contexte(request);
  const [deposes, saisies] = await Promise.all([
    db().collection("flotte_documents").get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    db().collection("entries").where("type", "==", "document_admin").get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
  ]);
  return { fichiers: fichiersFlotte({ deposes, saisies }) };
}

/**
 * Planification de la maintenance (16/12/2026) : prochaine vidange de chaque engin d'après le kilométrage journalier
 * moyen (pointage des chauffeurs + compteurs de la Maintenance, 30 derniers jours).
 */
const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || 0;
async function planificationMaintenance(request) {
  await contexte(request);
  const maintenant = Date.now();
  const depuis = new Date(maintenant - (JOURS_MOYENNE + 5) * 86400000).toISOString().slice(0, 10);
  const manques = [];
  const [registreDoc, parc, jours, saisies] = await Promise.all([
    db().doc("mnt_config/parc").get(),
    lire("état Maintenance", async () => docs(await db().collection("mnt_parc").get()), manques),
    lire("pointage", async () => docs(await db().collection("pointage_jours").where("date", ">=", depuis).get()), manques),
    lire("saisies", async () => docs(await db().collection("entries").where("type", "in", ["vidange", "releve_compteur", "maintenance_journaliere", "reparation", "panne", "lavage", "piece_changee"]).get()), manques),
  ]);
  const engins = fusionnerRegistre(registreDoc.data()?.fiches || {}).filter((e) => !e.retire && e.compteur);
  const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const releves = [...relevesDuPointage(jours), ...relevesDesSaisies(saisies, msDe)];
  const vidanges = saisies.filter((e) => e.type === "vidange" && e.camion).map((e) => ({ cle: cle(e.camion), ms: msDe(e.ts), valeur: Number(e.km ?? e.heures) }))
    .filter((v) => v.ms);
  const sites = new Map(parc.map((m) => [m.cle, m]));
  const plan = planification({ engins, releves, vidanges, maintenant }).map((p) => {
    const m = sites.get(cleMateriel(p.engin.id));
    return { ...p, engin: { id: p.engin.id, famille: p.engin.famille || "", marque: p.engin.marque || "", compteur: p.engin.compteur }, site: m?.site || "", etat: m?.etat || "" };
  });
  return { plan, maintenant, manques, joursMoyenne: JOURS_MOYENNE };
}

/**
 * Relevés des compteurs (22/12/2026, Mme SOULAMA : « extraire l'ensemble km et horodateur en PDF et Excel ») :
 * chaque compteur pointé par les chauffeurs (matin, fin de journée, changement de camion, second service) et chaque
 * km ou heure noté dans une saisie de la Maintenance, du `du` au `au` (31 jours au plus par appel : l'écran découpe).
 * Réponse compacte (une ligne = un tableau) pour rester sous la taille d'une réponse.
 */
const TYPES_AVEC_COMPTEUR = ["vidange", "releve_compteur", "maintenance_journaliere", "reparation", "panne", "lavage", "piece_changee", "accident",
  "attente_piece", "incident_pneu", "rebut", "piece_recue", "document_admin"];
let memoSaisies = null;
async function saisiesAvecCompteur() {
  if (memoSaisies && Date.now() - memoSaisies.at < 120000) return memoSaisies.liste;
  const s = await db().collection("entries").where("type", "in", TYPES_AVEC_COMPTEUR).select("type", "camion", "km", "heures", "ts", "site", "maintenancier").get();
  const liste = docs(s).filter((e) => e.camion && (e.km != null || e.heures != null));
  memoSaisies = { at: Date.now(), liste };
  return liste;
}
async function relevesCompteurs(request) {
  await contexte(request);
  const du = String(request.data?.du || ""); const au = String(request.data?.au || "");
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const ko = controlerPeriode(du, au, aujourdhui);
  if (ko) refus(ko);
  if ((Date.parse(au) - Date.parse(du)) / 86400000 + 1 > MAX_JOURS_APPEL) refus(`Au plus ${MAX_JOURS_APPEL} jours par demande.`);
  const manques = [];
  const [jours, saisies] = await Promise.all([
    lire("pointage", async () => docs(await db().collection("pointage_jours").where("date", ">=", du).where("date", "<=", au)
      .select("date", "nom", "site", "etat", "service", "details", "soir", "second").get()), manques),
    lire("saisies", saisiesAvecCompteur, manques),
  ]);
  const debut = Date.parse(`${du}T00:00:00Z`); const fin = Date.parse(`${au}T23:59:59Z`);
  const rows = trierReleves([
    ...jours.flatMap(relevesDeLaJournee),
    ...saisies.flatMap((e) => { const ms = msDe(e.ts); return ms >= debut && ms <= fin ? relevesDeLaSaisie(e, ms) : []; }),
  ]);
  return { du, au, releves: rows.map(compacter), manques };
}

export const COMMANDES_FLOTTE = { relevesCompteurs, planificationMaintenance, dossierEngin, ajouterDocumentFlotte, retirerDocumentFlotte, fichiersDeLaFlotte };
