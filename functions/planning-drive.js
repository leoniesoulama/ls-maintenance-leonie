// =============================================================
// Reprise des plannings superviseur du Drive (demande de Mme SOULAMA du 12/12/2026). Commande `importerPlanningsDrive`
// (Direction et support) : `apercu` calcule sans rien écrire, `importer` écrit.
//  1. Planning : une case par personne et par jour relevé (src « drive », ce que la RH avait prévu gardé dans `prevu`) ;
//     personne inconnue du planning inscrite d'office (dernier site) ; fiche retirée par la RH : laissée de côté.
//  2. Site actuel : le dernier jour relevé de chaque camion, engin et personne devient son affectation des Opérations
//     (l'affectation plus récente, ou un convoi en route, est gardée) ; la Maintenance et la Flotte suivent.
//  3. Site absent de la liste (Bouna…) : ajouté aux sites de l'administrateur.
// Logique : shared/planning/drive.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  nettoyerReprise, fusionnerNomsDrive, resoudreNom, appliquerDrive, inscriptionDepuisDrive, decisionAffectation, derniers,
  instantDuJour, SOURCE_DRIVE,
} from "./shared/planning/drive.js";
import { clePlanning, rubriqueDe, POSTES_PLANNING } from "./shared/planning/index.js";
import { joursDesLignes, lignesParMois } from "./shared/planning/grille.js";
import { ficheDe } from "./shared/planning/depuis-pointage.js";
import { clePersonneOps, cleVehiculeOps, immatSousTraitant, HORS_SITE } from "./shared/operations/index.js";
import { tousLesSites, siteActuel, definirConfigSites } from "./shared/sites.js";

const db = () => getFirestore();
class ErreurDrive extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurDrive(code, m); };
const MOTIF = "Reprise des plannings du Drive (dernier jour relevé)";

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || "", support: t.t === true };
  if (!(u.c === "DG" || u.support)) refus("Réservé à la Direction.", "permission-denied");
  return u;
}
const cleSite = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

/** Calcule (et écrit si `ecrire`) la reprise ; renvoie le compte rendu */
export async function repriseDrive(donnees, u, { ecrire = false, maintenant = Date.now() } = {}) {
  const d = nettoyerReprise(donnees);
  // Mode historique (13/12/2026 : jours travaillés et rations des mois passés pour les dossiers RH) : les cases seulement ;
  // ni inscription d'office, ni changement d'affectation (le site actuel passe désormais par les entrées sur site)
  const historique = d.historique;
  if (!d.cases.length && !d.personnes.length && !d.vehicules.length) refus("Fichier vide ou illisible : aucune ligne reprise.", "invalid-argument");
  const [fichesSnap, personnelSnap, comptesSnap, sitesSnap] = await Promise.all([
    db().collection("planning").get(), db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get(), db().doc("config/sites").get(),
  ]);
  const fiches = fichesSnap.docs.map((x) => ({ id: x.id, ...x.data() }));
  const personnel = personnelSnap.data()?.personnel || [];
  const comptes = comptesSnap.docs.map((x) => ({ uid: x.id, ...x.data() })).filter((c) => c.nom && c.actif !== false);
  const connus = [...personnel.map((p) => p.nom), ...comptes.map((c) => c.nom)].filter(Boolean);

  // ---- Sites : ramenés au nom actuel ; ceux qui manquent sont ajoutés
  definirConfigSites(sitesSnap.data() || {});
  const ajouts = sitesSnap.data()?.ajouts || [];
  const liste = tousLesSites(ajouts);
  const parCle = new Map(liste.map((s) => [cleSite(s), s]));
  const sitesAjoutes = [];
  const site = (s) => {
    const a = siteActuel(s); const k = cleSite(a);
    if (parCle.has(k)) return parCle.get(k);
    // Mode historique : un ancien site (CML, PFO Odienné…) reste tel quel dans les cases, sans revenir dans la liste des sites
    if (historique) return a;
    parCle.set(k, a); sitesAjoutes.push(a); return a;
  };
  d.cases.forEach((x) => { x.s = site(x.s); });
  d.personnes.forEach((x) => { x.site = site(x.site); });
  d.vehicules.forEach((x) => { x.site = site(x.site); });

  // ---- Noms du Drive → personnes de l'application
  const fusion = fusionnerNomsDrive([...d.cases.map((x) => x.nom), ...d.personnes.map((x) => x.nom)]);
  const resolus = new Map(); const ignores = new Set(); const rapprochements = []; const aVerifier = [];
  for (const nom of new Set([...d.cases.map((x) => x.nom), ...d.personnes.map((x) => x.nom)])) {
    const canon = fusion.get(nom);
    const r = canon ? resoudreNom(canon, { fiches, connus }) : null;
    if (!r) { ignores.add(nom); continue; }
    if (r.via === "a_verifier") { aVerifier.push({ drive: nom, proches: r.proches }); continue; }
    resolus.set(nom, r);
    if (nom !== r.nom && r.via !== "drive") rapprochements.push({ drive: nom, nom: r.nom, via: r.via });
  }

  // ---- 1. Planning
  const parPersonne = new Map();
  for (const x of d.cases) {
    const r = resolus.get(x.nom); if (!r) continue;
    const k = clePlanning(r.nom);
    const p = parPersonne.get(k) || { r, lignes: [] };
    p.lignes.push(x); parPersonne.set(k, p);
  }
  const mois = [...new Set(d.cases.map((x) => x.date.slice(0, 7)))].sort();
  const lignesExistantes = mois.length ? (await db().collection("planning_lignes").where("mois", "in", mois.slice(-10)).get()).docs.map((x) => x.data()) : [];
  const lignesDe = new Map();
  for (const l of lignesExistantes) lignesDe.set(l.cle, [...(lignesDe.get(l.cle) || []), l]);
  const ecritures = []; const inscrits = []; const retires = []; let cases = 0; const personnesMaj = [];
  for (const { r, lignes } of parPersonne.values()) {
    let fiche = r.fiche || ficheDe(fiches, r.nom);
    if (historique && !fiche) fiche = { id: clePlanning(r.nom), nom: r.nom, sansFiche: true };
    if (fiche?.retire && !historique) { retires.push(fiche.nom); continue; }
    if (!fiche) {
      const p = inscriptionDepuisDrive(clePlanning(r.nom), lignes);
      if (!p) continue;
      fiche = { id: clePlanning(p.nom), ...p, rubrique: rubriqueDe(p.poste), retire: false, inscritLe: maintenant, inscritPar: SOURCE_DRIVE, majLe: maintenant, majPar: SOURCE_DRIVE,
        histo: [{ at: maintenant, par: { uid: u.uid, nom: u.nom }, action: `Inscription d'office (planning du Drive) : ${POSTES_PLANNING[p.poste]} · ${p.site}`, note: p.note }] };
      const { id, ...doc } = fiche;
      ecritures.push([db().doc(`planning/${id}`), doc]);
      fiches.push(fiche); inscrits.push({ nom: fiche.nom, site: p.site, poste: POSTES_PLANNING[p.poste] });
    }
    const cle = fiche.id;
    const { jours, ecrits } = appliquerDrive(joursDesLignes(lignesDe.get(cle) || []), lignes);
    if (!ecrits.length) continue;
    ecrits.forEach((x) => { jours[x] = { ...jours[x], par: SOURCE_DRIVE.nom, at: maintenant }; });
    const parMois = lignesParMois(jours, mois);
    for (const m of mois.filter((x) => ecrits.some((e) => e.startsWith(x)))) {
      ecritures.push([db().doc(`planning_lignes/${m}_${cle}`), { cle, nom: fiche.nom, mois: m, j: parMois[m], majLe: maintenant, majPar: SOURCE_DRIVE }]);
    }
    cases += ecrits.length; personnesMaj.push(fiche.nom);
  }

  // ---- 2. Site actuel (affectations des Opérations) : pas en mode historique
  if (historique) { d.personnes = []; d.vehicules = []; }
  const posteDe = new Map(personnel.map((p) => [clePlanning(p.nom), p.poste || ""]));
  const uidDe = new Map(comptes.map((c) => [clePlanning(c.nom), c.uid]));
  const personnes = derniers([
    ...d.personnes.map((x) => ({ nom: resolus.get(x.nom)?.nom, site: x.site, date: x.date, fonction: x.fonction })),
    ...d.cases.map((x) => ({ nom: resolus.get(x.nom)?.nom, site: x.s, date: x.date, fonction: x.fonction })),
  ].filter((x) => x.nom && !historique), (x) => clePlanning(x.nom));
  // Début du séjour : premier jour de la dernière suite de jours relevés sur ce site
  const debutSejour = (nom, s, fin) => {
    const l = (parPersonne.get(clePlanning(nom))?.lignes || []).map((x) => x).sort((a, b) => b.date.localeCompare(a.date));
    let debut = fin;
    for (const x of l) { if (x.date > fin) continue; if (x.s !== s) break; debut = x.date; }
    return debut;
  };
  const ressources = [
    ...personnes.map((p) => ({
      ressource: { type: "personne", cle: clePersonneOps(p.nom), nom: clePlanning(p.nom), poste: posteDe.get(clePlanning(p.nom)) || p.fonction || "", uid: uidDe.get(clePlanning(p.nom)) || null },
      site: p.site, date: p.date, depuis: instantDuJour(debutSejour(p.nom, p.site, p.date)),
    })),
    ...derniers(d.vehicules, (x) => x.immat).map((v) => {
      const immat = v.sousTraitant ? immatSousTraitant(v.immat) : v.immat;
      return {
        ressource: { type: "vehicule", cle: cleVehiculeOps(immat), nom: immat, nature: v.nature, sousTraitant: v.sousTraitant ? "Sous-traitant" : null, modele: "" },
        site: v.site, date: v.date, depuis: instantDuJour(v.date), etat: v.etat,
      };
    }),
  ];
  const refs = ressources.map((x) => db().doc(`ops_affectations/${x.ressource.cle}`));
  const lus = refs.length ? await db().getAll(...refs) : [];
  const affectations = { posees: [], gardees: 0, ignorees: [] };
  ressources.forEach((x, i) => {
    const active = lus[i].exists ? lus[i].data() : null;
    const dec = decisionAffectation(active, { contexte: x.site, depuis: instantDuJour(x.date) });
    if (dec.action === "garder") { affectations.gardees++; return; }
    if (dec.action === "ignorer") { affectations.ignorees.push({ nom: x.ressource.nom, type: x.ressource.type, site: x.site, raison: dec.raison }); return; }
    affectations.posees.push({ nom: x.ressource.nom, type: x.ressource.type, site: x.site, avant: active?.statut === "actif" ? active.contexte : null, date: x.date });
    const par = { uid: u.uid, nom: u.nom };
    if (active?.statut === "actif") {
      ecritures.push([db().collection("ops_mouvements").doc(), { ...active, cle: x.ressource.cle, statut: "clos", jusqu: x.depuis, closPar: par, motifCloture: MOTIF }]);
      if (active.sejourId) ecritures.push([db().doc(`ops_sejours/${active.sejourId}`), { departAt: x.depuis, clos: true, closPar: par }, true]);
    }
    const sejourRef = x.ressource.type === "personne" && x.site !== HORS_SITE ? db().collection("ops_sejours").doc() : null;
    if (sejourRef) ecritures.push([sejourRef, { cle: x.ressource.cle, nom: x.ressource.nom, site: x.site, arriveeAt: x.depuis, departAt: null, clos: false, par, origine: "drive" }]);
    ecritures.push([refs[i], {
      cle: x.ressource.cle, type: x.ressource.type, nom: x.ressource.nom, poste: x.ressource.poste || "", uid: x.ressource.uid || null, statut: "actif",
      contexte: x.site, lieu: "", mission: "", transit: false, preenregistrementId: null, depuis: x.depuis, sejourId: sejourRef?.id || null,
      ...(x.ressource.type === "vehicule" ? { nature: x.ressource.nature || "camion", sousTraitant: x.ressource.sousTraitant || null, modele: "" } : {}),
      par, majLe: maintenant, origine: "drive",
    }]);
  });

  const compteRendu = {
    source: d.source, fichiers: d.fichiers, historique, cases, personnes: personnesMaj.length, inscrits, retires,
    ignores: [...ignores].sort(), aVerifier: aVerifier.sort((a, b) => a.drive.localeCompare(b.drive)), rapprochements: rapprochements.sort((a, b) => a.nom.localeCompare(b.nom)),
    affectations, sitesAjoutes,
  };
  if (!ecrire) return { apercu: true, ...compteRendu };

  if (sitesAjoutes.length) ecritures.push([db().doc("config/sites"), { ajouts: FieldValue.arrayUnion(...sitesAjoutes) }, true]);
  ecritures.push([db().collection("planning_journal").doc(), { at: maintenant, par: { uid: u.uid, nom: u.nom }, code: historique ? "DRIVE_HISTORIQUE" : "DRIVE", cases, personnes: personnesMaj.length, inscrits: inscrits.length, source: d.source }]);
  ecritures.push([db().collection("ops_journal").doc(), { at: maintenant, par: { uid: u.uid, nom: u.nom }, action: MOTIF, posees: affectations.posees.length, gardees: affectations.gardees, ignorees: affectations.ignorees.length }]);
  for (let i = 0; i < ecritures.length; i += 400) {
    const b = db().batch();
    for (const [ref, data, fusionner] of ecritures.slice(i, i + 400)) (fusionner ? b.set(ref, data, { merge: true }) : b.set(ref, data));
    await b.commit();
  }
  return { ok: true, ...compteRendu };
}

async function importerPlanningsDrive(request) {
  const u = compte(request);
  return repriseDrive(request.data?.reprise || {}, u, { ecrire: request.data?.mode === "importer" });
}

/**
 * Correctif du 12/12/2026 : l'import avait remis en poste des personnes sorties (repos) dans l'application. Pour chaque clé
 * donnée par la Direction : l'affectation posée par l'import est refermée à la date de la dernière sortie faite dans
 * l'application, et le séjour ouvert par l'import est clos. Rien n'est effacé ; l'opération est tracée dans ops_journal.
 */
async function annulerAffectationsDrive(request) {
  const u = compte(request);
  const cles = (Array.isArray(request.data?.cles) ? request.data.cles : []).map((x) => String(x || "").trim()).filter((x) => /^[PV]_/.test(x)).slice(0, 50);
  const motif = String(request.data?.motif || "").trim().slice(0, 200);
  if (!cles.length) refus("Aucune personne ou véhicule indiqué.", "invalid-argument");
  if (motif.length < 4) refus("Indiquez le motif.", "invalid-argument");
  const par = { uid: u.uid, nom: u.nom };
  const faits = []; const laisses = [];
  for (const cle of cles) {
    const ref = db().doc(`ops_affectations/${cle}`);
    const a = (await ref.get()).data();
    if (!a || a.origine !== "drive" || a.statut !== "actif") { laisses.push({ cle, raison: "pas une affectation active posée par l'import" }); continue; }
    const mvts = (await db().collection("ops_mouvements").where("cle", "==", cle).get()).docs.map((x) => x.data())
      .filter((m) => m.motifCloture !== MOTIF).sort((x, y) => (y.jusqu || 0) - (x.jusqu || 0));
    const sortie = mvts[0];
    if (!sortie) { laisses.push({ cle, raison: "aucune sortie enregistrée dans l'application" }); continue; }
    const b = db().batch();
    b.set(ref, { ...sortie, cle, statut: "clos", jusqu: sortie.jusqu, majLe: Date.now(), par, correction: { at: Date.now(), par, motif } });
    if (a.sejourId) b.set(db().doc(`ops_sejours/${a.sejourId}`), { departAt: a.depuis, clos: true, closPar: par, annule: true }, { merge: true });
    b.set(db().collection("ops_journal").doc(), { at: Date.now(), par, action: "Affectation de l'import du Drive annulée", cle, nom: a.nom, contexte: a.contexte, motif });
    await b.commit();
    faits.push({ cle, nom: a.nom, sortieLe: sortie.jusqu, motifSortie: sortie.motifCloture || "" });
  }
  return { ok: true, faits, laisses };
}

export const COMMANDES_PLANNING_DRIVE = { importerPlanningsDrive, annulerAffectationsDrive };
