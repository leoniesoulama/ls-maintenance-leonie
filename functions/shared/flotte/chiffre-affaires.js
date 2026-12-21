// =============================================================
// Chiffre d'affaires d'un camion / engin et d'un salarié (Mme SOULAMA, 20/12/2026 : « ajouter à ce tableau de bord le
// chiffre d'affaires du camion ou engin ; le faire aussi pour les salariés dans leur dossier, mais visible que par
// Adama et moi »). Logique pure, sans Firebase : serveur (dossier-engin.js, rh-dossiers.js) et tests.
//
// Même calcul que le rapport d'activité du jour (shared/operations/grille-ca.js, estimerCA) : chaque journée où le
// véhicule a travaillé est chiffrée une fois, avec la quantité réelle de ses convois si elle est saisie, sinon la
// moyenne de l'activité du site (location à la journée, tonnage moyen d'un camion, engins au mois…). C'est une
// estimation, jamais une facture.
//
// Salarié : chaque journée où il a conduit un véhicule (pointage avec camion, convoi comme conducteur) reçoit le CA
// du véhicule ce jour-là, partagé à parts égales quand plusieurs chauffeurs ont pointé le même véhicule le même jour
// (jour et nuit, changement de camion).
// =============================================================
// Depuis le 21/12/2026 (« le Drive partout ») : une journée saisie dans les tableaux de bord du Drive prend le CA de la
// saisie du Drive pour ce véhicule (paramètre `drive`, données ca-jours du serveur) ; un véhicule absent de la saisie
// du Drive ce jour-là n'a pas de CA ce jour-là.
// =============================================================
import { estimerCA } from "../operations/grille-ca.js";
import { caVehiculeDrive, couvert } from "../drive/donnees.js";

const plate = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const mots = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
const arrondi = (n) => Math.round(Number(n) || 0);
const jour = (v) => {
  if (v == null || v === "") return "";
  if (typeof v === "number") return new Date(v).toISOString().slice(0, 10);
  if (typeof v === "object" && (v.seconds ?? v._seconds) != null) return new Date((v.seconds ?? v._seconds) * 1000).toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};
const PARTIS = ["en_route", "arrive"];

/** Seuls Adama SOULAMA et Léonie SOULAMA (rôle Direction) voient le CA d'un salarié ; ni le support, ni la RH */
export const voitCaSalarie = (u) => !!u && u.support !== true && (u.roleCaisse || u.c) === "DG";
export const MESSAGE_CA_SALARIE = "Le chiffre d'affaires d'un salarié est réservé à M. et Mme SOULAMA.";

/** Convois de la journée réduits aux lignes du véhicule (pour que estimerCA ne chiffre que lui) */
function convoisDuVehicule(convois, date, cles) {
  const out = [];
  for (const c of convois || []) {
    if (!PARTIS.includes(c.statut) || jour(c.departAt) !== date) continue;
    const lignes = (c.vehicules || []).filter((l) => cles.has(plate(l.immat)));
    if (lignes.length) out.push({ ...c, vehicules: lignes });
  }
  return out;
}

/**
 * CA d'un véhicule une journée donnée.
 * @param vehicule immatriculation telle qu'écrite ; cles = écritures normalisées (immat + alias)
 * @returns { montant, partLs, libelle, source, calcul, manque } ou { nonChiffre: raison }
 */
export function caVehiculeJour({ vehicule, cles, site, date, convois = [], flotte = [], cfg = {}, sousTraitant = "" }) {
  const k = cles || new Set([plate(vehicule)]);
  const est = estimerCA({ vehicules: [{ nom: vehicule, site, sousTraitant }], convois: convoisDuVehicule(convois, date, k), flotte, cfg });
  const l = est.lignes[0];
  if (l) return { montant: l.montant, partLs: l.partLs, libelle: l.libelle, source: l.source, calcul: l.calcul, manque: l.manque, sousTraitant: l.sousTraitant };
  return { nonChiffre: est.nonChiffres[0]?.raison || "Activité inconnue pour ce site" };
}

/** Totaux communs : total, part LS, ce mois-ci, par mois, par site */
function totaux(lignes, nonChiffres, aujourdhui) {
  const mois = new Map(); const sites = new Map();
  let total = 0; let partLs = 0;
  for (const l of lignes) {
    total += l.montant; partLs += l.partLs;
    const m = mois.get(l.date.slice(0, 7)) || { mois: l.date.slice(0, 7), montant: 0, partLs: 0, jours: 0 };
    m.montant += l.montant; m.partLs += l.partLs; m.jours += l.part ?? 1; mois.set(m.mois, m);
    const s = l.site || "Site non précisé";
    sites.set(s, (sites.get(s) || 0) + l.montant);
  }
  const ceMois = mois.get(String(aujourdhui || "").slice(0, 7))?.montant || 0;
  const joursChiffres = lignes.length;
  return {
    total: arrondi(total), partLs: arrondi(partLs), ceMois: arrondi(ceMois), joursChiffres,
    moyenneJour: joursChiffres ? arrondi(total / joursChiffres) : 0,
    viaBons: lignes.filter((l) => l.source === "bon").length, viaDrive: lignes.filter((l) => l.source === "drive").length,
    viaMoyennes: lignes.filter((l) => l.source !== "bon" && l.source !== "drive").length,
    mois: [...mois.values()].map((m) => ({ ...m, montant: arrondi(m.montant), partLs: arrondi(m.partLs) })).sort((a, b) => b.mois.localeCompare(a.mois)),
    sites: [...sites.entries()].map(([site, montant]) => ({ site, montant: arrondi(montant) })).sort((a, b) => b.montant - a.montant),
    lignes: [...lignes].sort((a, b) => b.date.localeCompare(a.date)),
    nonChiffres: [...nonChiffres].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/**
 * CA d'un camion / engin sur ses jours travaillés (joursEngin du dossier : { date, site, conducteurs }).
 * @param engin { id } ; cles = clesEngin(engin)
 */
export function caEngin({ engin, cles, jours = [], convois = [], flotte = [], cfg = {}, sousTraitant = "", aujourdhui = "", drive = null, depuis = "" }) {
  const lignes = []; const nonChiffres = [];
  const k = cles || new Set([plate(engin.id)]);
  const duDrive = drive ? caVehiculeDrive(drive, k) : new Map();
  for (const x of duDrive.values()) {
    if (x.date < depuis || (aujourdhui && x.date > aujourdhui)) continue;
    const j = jours.find((y) => y?.date === x.date);
    lignes.push({ date: x.date, site: x.site, montant: x.montant, partLs: x.partLs, libelle: x.libelle, source: "drive", calcul: x.calcul, manque: false, conducteurs: j?.conducteurs || [] });
  }
  for (const j of jours) {
    if (!j?.date) continue;
    if (drive && couvert(drive.couverture, j.date)) continue; // journée saisie dans le Drive : le Drive décide
    const r = caVehiculeJour({ vehicule: engin.id, cles, site: j.site, date: j.date, convois, flotte, cfg, sousTraitant });
    if (r.nonChiffre) { nonChiffres.push({ date: j.date, site: j.site || "", raison: r.nonChiffre }); continue; }
    lignes.push({ date: j.date, site: j.site || "", montant: r.montant, partLs: r.partLs, libelle: r.libelle, source: r.source, calcul: r.calcul,
      manque: r.manque, conducteurs: j.conducteurs || [] });
  }
  return totaux(lignes, nonChiffres, aujourdhui);
}

// ---------------------------------------------------------------- Salarié
const SITUATIONS_CAMION = ["en_fonction_camion"];

/** Véhicules conduits par une personne, jour par jour : pointage avec camion (matin, changement, second service) et convois */
export function conduitesPersonne({ journees = [], convois = [], noms = [] }) {
  const cleNoms = new Set(noms.map(mots).filter(Boolean));
  const par = new Map(); // date|vehicule -> { date, vehicule, site, sources }
  const ajouter = (date, vehicule, site, source) => {
    if (!date || !vehicule) return;
    const k = `${date}|${plate(vehicule)}`;
    const x = par.get(k) || { date, vehicule: String(vehicule).toUpperCase(), site: site || "", sources: [] };
    if (!x.site && site) x.site = site;
    if (!x.sources.includes(source)) x.sources.push(source);
    par.set(k, x);
  };
  for (const j of journees) {
    if (!j?.date || j.etat === "retournee") continue;
    const d = j.details || {};
    if (SITUATIONS_CAMION.includes(j.situation) && d.vehicule) ajouter(j.date, d.vehicule, d.site || j.site, "pointage");
    if (j.soir?.changement?.vehicule) ajouter(j.date, j.soir.changement.vehicule, d.site || j.site, "pointage");
    const s = j.second;
    if (s && s.etat !== "retournee" && SITUATIONS_CAMION.includes(s.situation) && s.details?.vehicule) ajouter(j.date, s.details.vehicule, s.site || s.details.site || d.site, "pointage");
  }
  for (const c of convois) {
    if (!PARTIS.includes(c.statut)) continue;
    for (const l of c.vehicules || []) {
      const nom = l.suppleant ? l.suppleantNom : l.chauffeurNom;
      if (cleNoms.has(mots(nom))) ajouter(jour(c.departAt), l.immat, c.contexte, c.mode === "journee" ? "journee" : "convoi");
    }
  }
  return [...par.values()];
}

/** Nombre de chauffeurs différents sur un véhicule un jour donné (pointage avec camion et conducteurs des convois) */
export function chauffeursParVehiculeJour({ journees = [], convois = [] }) {
  const m = new Map();
  const ajouter = (date, vehicule, nom) => {
    if (!date || !vehicule || !nom) return;
    const k = `${date}|${plate(vehicule)}`;
    const s = m.get(k) || new Set(); s.add(mots(nom)); m.set(k, s);
  };
  for (const j of journees) {
    if (!j?.date || j.etat === "retournee") continue;
    const nom = j.nom || j.uid;
    if (SITUATIONS_CAMION.includes(j.situation) && j.details?.vehicule) ajouter(j.date, j.details.vehicule, nom);
    if (j.soir?.changement?.vehicule) ajouter(j.date, j.soir.changement.vehicule, nom);
    const s = j.second;
    if (s && s.etat !== "retournee" && SITUATIONS_CAMION.includes(s.situation) && s.details?.vehicule) ajouter(j.date, s.details.vehicule, nom);
  }
  for (const c of convois) {
    if (!PARTIS.includes(c.statut)) continue;
    for (const l of c.vehicules || []) ajouter(jour(c.departAt), l.immat, l.suppleant ? l.suppleantNom : l.chauffeurNom);
  }
  return new Map([...m.entries()].map(([k, s]) => [k, s.size]));
}

/** Clés (immat + alias) d'un véhicule d'après la flotte, sinon sa seule écriture */
function clesVehicule(vehicule, flotte) {
  const p = plate(vehicule);
  const f = flotte.find((e) => plate(e.nom) === p || plate(e.cle) === p || (e.alias || []).some((a) => plate(a) === p));
  return { nom: f?.nom || String(vehicule).toUpperCase(), cles: new Set([p, ...(f ? [plate(f.nom), plate(f.cle), ...(f.alias || []).map(plate)] : [])].filter(Boolean)) };
}

/**
 * CA d'un salarié (chauffeur, opérateur) sur une période : CA de chaque véhicule qu'il a conduit, le jour où il l'a
 * conduit, partagé entre les chauffeurs du même véhicule ce jour-là.
 * @param journees   journées de pointage de la personne
 * @param tous       journées de pointage de tous sur les mêmes véhicules (pour le partage)
 */
export function caPersonne({ journees = [], tous = [], convois = [], noms = [], flotte = [], cfg = {}, depuis = "", aujourdhui = "", drive = null }) {
  const conduites = conduitesPersonne({ journees, convois, noms }).filter((c) => (!depuis || c.date >= depuis) && (!aujourdhui || c.date <= aujourdhui));
  const partage = chauffeursParVehiculeJour({ journees: [...journees, ...tous], convois });
  const lignes = []; const nonChiffres = [];
  const parVehicule = new Map();
  const duDrive = (v) => { const kv = [...v.cles].sort().join("|"); if (!parVehicule.has(kv)) parVehicule.set(kv, caVehiculeDrive(drive, v.cles)); return parVehicule.get(kv); };
  for (const c of conduites) {
    const v = clesVehicule(c.vehicule, flotte);
    let r;
    if (drive && couvert(drive.couverture, c.date)) {
      const x = duDrive(v).get(c.date);
      r = x ? { montant: x.montant, partLs: x.partLs, libelle: x.libelle, source: "drive", calcul: x.calcul } : { nonChiffre: "Ce véhicule n'est pas dans la saisie du Drive ce jour-là" };
    } else r = caVehiculeJour({ vehicule: v.nom, cles: v.cles, site: c.site, date: c.date, convois, flotte, cfg });
    if (r.nonChiffre) { nonChiffres.push({ date: c.date, site: c.site, vehicule: v.nom, raison: r.nonChiffre }); continue; }
    const n = Math.max(1, partage.get(`${c.date}|${plate(c.vehicule)}`) || 1);
    lignes.push({ date: c.date, site: c.site, vehicule: v.nom, part: Math.round((1 / n) * 100) / 100, partage: n,
      montant: arrondi(r.montant / n), partLs: arrondi(r.partLs / n), montantVehicule: r.montant, libelle: r.libelle, source: r.source, calcul: r.calcul });
  }
  return { ...totaux(lignes, nonChiffres, aujourdhui), vehicules: [...new Set(lignes.map((l) => l.vehicule))] };
}
