// =============================================================
// Module Pilotage (Mme SOULAMA, 20/12/2026) — serveur. Logique : shared/pilotage/index.js et activite.js.
// - accesPilotage        : la personne peut-elle ouvrir le module (sans erreur) ;
// - pilotageActivite     : rapport d'activité de toute l'entreprise pour un jour + services et responsables sans activité ;
// - pilotageRentabilite  : coefficients d'exploitation d'un mois ou d'un trimestre (sites, engins, global) ;
// - saisiePilotage / enregistrerSaisiePilotage : masse salariale par site, amortissements, frais de structure (Direction, Mme Tano) ;
// - enregistrerObjectifsPilotage : normes internes (Direction).
// Accès : M. et Mme SOULAMA (DG), Mme Tano (RAF), deux personnes nommées (noms-acces.js), support. Lu et écrit par
// commandes : aucune règle à publier. Données : pilotage_saisies/{AAAA-MM}, pilotage_config/objectifs, journal_actions.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { horloge } from "./shared/pointage/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { rapportMensuel } from "./shared/rapports/quotidien.js";
import { tousLesSites } from "./shared/sites.js";
import { VALIDEUR_HSE } from "./shared/caisse/circuit.js";
import { RH_NOMMES } from "./shared/rh/aujourdhui.js";
import { SUPPLEANTS_VALIDATION } from "./shared/maintenance/pieces.js";
import {
  accesPilotage as accesPilotageDe, peutSaisirPilotage, peutReglerObjectifs, MESSAGE_PILOTAGE_RESERVE, fusionnerObjectifs, controlerObjectifs,
  nettoyerSaisie, moisValide, moisDePeriode, trimestreDe, titrePeriode, chargesPeriode, coefficients, HORS_SITE,
} from "./shared/pilotage/index.js";
import { responsablesAttendus, activiteDuJour } from "./shared/pilotage/activite.js";
import { NOMS_PILOTAGE } from "./noms-acces.js";
import { lireSitesConfig } from "./parametres.js";
import { joursDrive, rapportsAvecDrive, chargesDrive, fusionnerCharges, couvert, factureDuMois, SOURCE_CA_DRIVE, SOURCE_CAISSE_DRIVE } from "./shared/drive/donnees.js";
import { donneesDrive } from "./donnees-drive.js";

const db = () => getFirestore();
class Erreur extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new Erreur(code, m); };
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const vide = () => [];
// Avril 2026 : premières dépenses de caisse du Drive (tableaux de bord de la caisse) ; CA du jour du Drive depuis juin
const PREMIER_MOIS = "2026-04";
const cache = new Map();
const enCache = async (cle, duree, fn) => {
  const c = cache.get(cle);
  if (c && Date.now() - c.at < duree) return c.valeur;
  const valeur = await fn();
  cache.set(cle, { at: Date.now(), valeur });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return valeur;
};
export const oublierPilotage = () => cache.clear();

async function utilisateur(request, { silencieux = false } = {}) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const profil = t.t === true ? {} : ((await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {});
  const u = { uid: request.auth.uid, roleCaisse: t.c || null, support: t.t === true, nom: profil.nom || request.auth.nom || t.name || "" };
  u.acces = accesPilotageDe(u, NOMS_PILOTAGE);
  if (!u.acces && !silencieux) refus(MESSAGE_PILOTAGE_RESERVE, "permission-denied");
  return u;
}

async function accesPilotage(request) {
  const u = await utilisateur(request, { silencieux: true });
  return { ok: u.acces, saisie: u.acces && peutSaisirPilotage(u), objectifs: u.acces && peutReglerObjectifs(u) };
}

// ---------------------------------------------------------------- Activité du jour
const lire = (q, champs) => (champs && typeof q.select === "function" ? q.select(...champs) : q).get().then(docs).catch(vide);

/** Rapport d'activité d'un jour (gardé, sinon calculé en direct) réduit à l'essentiel */
async function rapportDuJour(date, aujourdhui) {
  const ids = date < aujourdhui ? [`${date}_matin`, `${date}_soir`] : [`${date}_soir`];
  for (const id of ids) {
    const s = await db().doc(`rapports_activite/${id}`).get();
    if (s.exists) return { ...s.data(), garde: true };
  }
  try {
    const { calculerRapportQuotidien } = await import("./rapports-quotidiens.js");
    return { ...(await calculerRapportQuotidien(date, "soir")), garde: false, direct: true };
  } catch (e) {
    console.error("Pilotage, rapport du jour :", e.message);
    return null;
  }
}
const allege = (r) => r && {
  date: r.date, moment: r.moment, titre: r.titre, genereLe: r.genereLe || null, garde: !!r.garde, direct: !!r.direct,
  totaux: r.totaux || {}, sites: (r.sites || []).map((s) => ({ site: s.site, ca: s.ca, caLs: s.caLs, camionsTravail: s.camionsTravail, enginsTravail: s.enginsTravail, flotte: s.flotte, personnes: s.personnes, chauffeurs: s.chauffeurs, enPanne: s.enPanne, depensesPayees: s.depensesPayees, convois: s.convois, tonnage: s.tonnage })),
  points: r.points || [], pannes: (r.pannes || []).slice(0, 100),
};

/** Compteurs du jour par service, tirés des données (même avant le journal des actions) */
async function indicateursDuJour(date) {
  const de = Date.parse(`${date}T00:00:00Z`); const a = de + 86400000 - 1;
  const [convois, annonces, clotures, jours, inspections, rapportsHse, demandes, mouvements, absences, courses] = await Promise.all([
    lire(db().collection("ops_convois").where("date", "==", date), ["statut", "site"]),
    lire(db().collection("pointage_annonces").where("date", "==", date), ["site"]),
    lire(db().collection("pointage_clotures").where("date", "==", date), ["site"]),
    lire(db().collection("pointage_jours").where("date", "==", date), ["etat", "declaration"]),
    lire(db().collection("hse_inspections").where("date", "==", date), ["site"]),
    lire(db().collection("hse_rapports").where("date", "==", date), ["statut"]),
    lire(db().collection("demandes").where("createdAt", ">=", de).where("createdAt", "<=", a), ["entrainement", "statut"]),
    lire(db().collection("caisse_mouvements").where("at", ">=", de).where("at", "<=", a), ["type", "montant"]),
    lire(db().collection("rh_absences").where("date", "==", date), ["type"]),
    lire(db().collection("courses").where("fini.date", "==", date), ["statut"]),
  ]);
  const n = (l) => l.length;
  return {
    operations: [
      { k: "convois", libelle: "Convois et camions journaliers", valeur: n(convois.filter((c) => c.statut !== "annule")) },
      { k: "annonces", libelle: "Annonces du matin (camions)", valeur: n(annonces) },
      { k: "clotures", libelle: "Clôtures du soir", valeur: n(clotures) },
    ],
    pointage: [
      { k: "assistes", libelle: "Journées pointées par un responsable", valeur: n(jours.filter((j) => j.declaration?.assiste)) },
      { k: "confirmees", libelle: "Journées confirmées", valeur: n(jours.filter((j) => j.etat === "validee")) },
    ],
    hse: [
      { k: "inspections", libelle: "Inspections de véhicules", valeur: n(inspections) },
      { k: "rapports", libelle: "Rapports HSE envoyés", valeur: n(rapportsHse.filter((r) => ["envoye", "vise"].includes(r.statut))) },
    ],
    caisse: [
      { k: "demandes", libelle: "Demandes de paiement créées", valeur: n(demandes.filter((d) => !d.entrainement)) },
      { k: "paiements", libelle: "Paiements", valeur: n(mouvements.filter((m) => m.type === "paiement" && Number(m.montant) < 0)) },
    ],
    rh: [{ k: "absences", libelle: "Absences saisies", valeur: n(absences) }],
    coursiers: [{ k: "courses", libelle: "Courses faites", valeur: n(courses.filter((c) => c.statut === "faite")) }],
  };
}

async function pilotageActivite(request) {
  await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const v = request.data || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) && v.date <= aujourdhui ? v.date : aujourdhui;
  return enCache(`activite:${date}`, date === aujourdhui ? 120000 : 600000, async () => {
    const [rapport, actions, saisies, indicateurs, utilisateurs, cfgDoc, rhDoc, avant] = await Promise.all([
      rapportDuJour(date, aujourdhui),
      lire(db().collection("journal_actions").where("date", "==", date), ["at", "uid", "nom", "type", "service", "pour", "roleCaisse"]),
      lire(db().collection("entries").where("ts", ">=", date).where("ts", "<=", `${date}\uf8ff`), ["ts", "maintenancier", "type", "camion", "site"]),
      indicateursDuJour(date),
      lire(db().collection("utilisateurs"), ["nom", "roleCaisse", "roleMaintenance", "poste", "actif", "terrain"]),
      db().doc("ops_config/config").get().then((s) => s.data() || {}).catch(() => ({})),
      db().doc("rh_config/config").get().then((s) => s.data() || {}).catch(() => ({})),
      lire(db().collection("journal_actions").where("date", "<=", date).limit(1)),
    ]);
    const responsables = responsablesAttendus({
      utilisateurs: utilisateurs.map((u) => ({ ...u, uid: u.id })), cfgOps: fusionnerConfigOps(cfgDoc), cfgRH: rhDoc,
      noms: { rh: RH_NOMMES, hse: [VALIDEUR_HSE], maintenance: SUPPLEANTS_VALIDATION },
    });
    const activite = activiteDuJour({ date, actions, saisies, indicateurs, responsables, journalComplet: avant.length > 0 });
    return { date, aujourdhui, rapport: allege(rapport), activite };
  });
}

// ---------------------------------------------------------------- Rentabilité
const moisProposes = (aujourdhui) => {
  const l = []; let m = aujourdhui.slice(0, 7);
  while (m >= PREMIER_MOIS && l.length < 24) {
    l.push(m);
    const [a, mm] = m.split("-").map(Number);
    m = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`;
  }
  return l;
};
const trimestresProposes = (mois) => [...new Set(mois.map(trimestreDe))];

async function lireDemandes(ids) {
  const m = new Map(); const liste = [...ids];
  for (let i = 0; i < liste.length; i += 150) {
    const snaps = await Promise.all(liste.slice(i, i + 150).map((id) => db().doc(`demandes/${id}`).get().catch(() => null)));
    for (const s of snaps) if (s?.exists) {
      const d = s.data();
      m.set(s.id, { num: d.num, type: d.type, typeNom: d.typeNom, service: d.service, site: d.site, sites: d.sites, objet: d.objet, camions: d.camions, camion: d.camion, entrainement: d.entrainement,
        lignes: (d.lignes || []).map((l) => ({ lib: l.lib, mt: l.mt, engin: l.engin, piece: l.piece ? { fam: l.piece.fam, nom: l.piece.nom, engin: l.piece.engin } : undefined })) });
    }
  }
  return m;
}

async function calculerRentabilite(periode, aujourdhui) {
  const mois = moisDePeriode(periode).filter((m) => m >= PREMIER_MOIS && m <= aujourdhui.slice(0, 7));
  if (!mois.length) refus("Période invalide : un mois ou un trimestre depuis avril 2026.");
  const de = Date.parse(`${mois[0]}-01T00:00:00Z`);
  const [an, mm] = mois.at(-1).split("-").map(Number);
  const a = Date.UTC(an, mm, 1) - 1;
  const [rapports, mouvements, saisiesDocs, objDoc, regDoc] = await Promise.all([
    lire(db().collection("rapports_activite").where("date", ">=", `${mois[0]}-01`).where("date", "<=", `${mois.at(-1)}-31`)),
    lire(db().collection("caisse_mouvements").where("at", ">=", de).where("at", "<=", a), ["type", "montant", "demande", "at"]),
    Promise.all(mois.map((m) => db().doc(`pilotage_saisies/${m}`).get().then((s) => (s.exists ? { mois: m, ...s.data() } : null)).catch(() => null))),
    db().doc("pilotage_config/objectifs").get().then((s) => s.data() || {}).catch(() => ({})),
    db().doc("mnt_config/parc").get().then((s) => s.data() || {}).catch(() => ({})),
  ]);
  // Chiffre d'affaires : rapports quotidiens de chaque mois, additionnés (part revenant à LS) ; « le Drive partout » :
  // une journée saisie dans les tableaux de bord du Drive prend le CA du Drive
  const drive = donneesDrive();
  const fin = `${mois.at(-1)}-31` < aujourdhui ? `${mois.at(-1)}-31` : aujourdhui;
  const rapportsDrive = rapportsAvecDrive(rapports, joursDrive(drive.ca, { depuis: `${mois[0]}-01`, jusqua: fin }));
  const sites = new Map(); const vehicules = new Map(); const manquants = []; let jours = 0; let joursAttendus = 0; let joursDuDrive = 0;
  for (const m of mois) {
    const r = rapportMensuel({ mois: m, rapports: rapportsDrive.filter((x) => String(x.date).startsWith(`${m}-`)), aujourdhui });
    joursDuDrive += new Set(rapportsDrive.filter((x) => x.drive && String(x.date).startsWith(`${m}-`)).map((x) => x.date)).size;
    // Avant octobre 2026, l'application n'a pas de rapports : une journée absente du Drive n'est pas « à calculer »
    manquants.push(...r.manquants.filter((d) => d >= "2026-10-01")); jours += r.totaux.jours; joursAttendus += r.totaux.jours + r.manquants.length;
    for (const s of r.sites) { const x = sites.get(s.site) || { site: s.site, caLs: 0 }; x.caLs += s.caLs || 0; sites.set(s.site, x); }
    for (const v of r.vehicules) {
      const k = String(v.nom).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const x = vehicules.get(k) || { nom: v.nom, site: v.site, type: v.type, sousTraitant: v.sousTraitant, caLs: 0, jours: 0 };
      x.caLs += v.caLs || 0; x.jours += v.jours || 0; x.site = v.site || x.site; vehicules.set(k, x);
    }
  }
  const saisies = saisiesDocs.filter(Boolean).map((s) => ({ mois: s.mois, ...nettoyerSaisie(s) }));
  const salairesSaisis = saisies.some((s) => Object.keys(s.salaires).length);
  // Charges : sorties de caisse du Drive pour les journées qu'il couvre ; paiements de la Caisse de l'application ensuite
  const jourDe = (at) => horloge(Number(at) || 0).date;
  const mouvementsApp = mouvements.filter((x) => !couvert(drive.caisse.couverture, jourDe(x.at)));
  const ids = new Set(mouvementsApp.filter((x) => x.type === "paiement" && Number(x.montant) < 0 && x.demande?.id).map((x) => x.demande.id));
  const demandes = await lireDemandes(ids);
  const chargesDuDrive = chargesDrive(drive.caisse, { de: `${mois[0]}-01`, a: fin, salairesSaisis });
  const charges = fusionnerCharges(chargesPeriode({ mouvements: mouvementsApp, demandes, salairesSaisis }), chargesDuDrive);
  const facturesMois = mois.map((m) => factureDuMois(drive.factures, m)).filter(Boolean);
  const objectifs = fusionnerObjectifs(objDoc);
  const r = coefficients({ ca: { sites: [...sites.values()], vehicules: [...vehicules.values()] }, charges, saisies, registre: fusionnerRegistre(regDoc.fiches || {}), objectifs });
  return {
    periode, titre: titrePeriode(periode), mois, jours, joursAttendus, manquants: manquants.slice(0, 120),
    drive: {
      joursCa: joursDuDrive, sourceCa: SOURCE_CA_DRIVE, sourceCaisse: SOURCE_CAISSE_DRIVE, chargesDrive: chargesDuDrive.total || 0,
      couvertureCaisse: Object.fromEntries(mois.filter((m) => drive.caisse.couverture?.[m]).map((m) => [m, drive.caisse.couverture[m]])),
      exclusDetail: chargesDuDrive.exclusDetail || [],
    },
    facture: facturesMois.length ? { ht: facturesMois.reduce((t, f) => t + f.ht, 0), ttc: facturesMois.reduce((t, f) => t + f.ttc, 0), mois: facturesMois.length } : null,
    saisies: saisies.map((s) => ({ mois: s.mois, sites: Object.keys(s.salaires).length, masse: Object.values(s.salaires).reduce((t, x) => t + x, 0), amortissements: s.amortissements, fraisStructure: s.fraisStructure })),
    ...r,
  };
}

async function pilotageRentabilite(request) {
  const u = await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const v = request.data || {};
  const proposes = moisProposes(aujourdhui);
  const periode = moisDePeriode(v.periode).length ? v.periode : aujourdhui.slice(0, 7);
  const res = await enCache(`rentab:${periode}`, 300000, () => calculerRentabilite(periode, aujourdhui));
  return { ...res, moisProposes: proposes, trimestresProposes: trimestresProposes(proposes), droits: { saisie: peutSaisirPilotage(u), objectifs: peutReglerObjectifs(u) } };
}

// ---------------------------------------------------------------- Saisie mensuelle et objectifs
async function sitesDeSaisie() {
  const ajouts = await lireSitesConfig().catch(() => []);
  return tousLesSites(ajouts).filter((x) => x !== HORS_SITE);
}

async function saisiePilotage(request) {
  const u = await utilisateur(request);
  const { date: aujourdhui } = horloge(Date.now());
  const mois = moisValide(request.data?.mois) ? request.data.mois : aujourdhui.slice(0, 7);
  const s = await db().doc(`pilotage_saisies/${mois}`).get();
  const d = s.exists ? s.data() : {};
  return { mois, saisie: { ...nettoyerSaisie(d), par: d.par || null, at: d.at || null, histo: (d.histo || []).slice(-20) }, sites: await sitesDeSaisie(), moisProposes: moisProposes(aujourdhui), peutSaisir: peutSaisirPilotage(u) };
}

async function enregistrerSaisiePilotage(request) {
  const u = await utilisateur(request);
  if (!peutSaisirPilotage(u)) refus("La masse salariale et les frais de structure sont saisis par la Direction ou Mme Tano.", "permission-denied");
  const { date: aujourdhui } = horloge(Date.now());
  const v = request.data || {};
  if (!moisValide(v.mois) || v.mois < PREMIER_MOIS || v.mois > aujourdhui.slice(0, 7)) refus("Mois invalide : depuis avril 2026, jamais un mois à venir.");
  const propre = nettoyerSaisie(v);
  const ref = db().doc(`pilotage_saisies/${v.mois}`);
  const avant = (await ref.get()).data() || {};
  const total = Object.values(propre.salaires).reduce((t, x) => t + x, 0);
  const ligne = { at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: avant.at ? "Modification" : "Saisie", masse: total, amortissements: propre.amortissements, fraisStructure: propre.fraisStructure };
  await ref.set({ ...propre, mois: v.mois, par: { uid: u.uid, nom: u.nom }, at: Date.now(), histo: [...(avant.histo || []), ligne].slice(-60) });
  oublierPilotage();
  return { mois: v.mois, masse: total, sites: Object.keys(propre.salaires).length };
}

async function enregistrerObjectifsPilotage(request) {
  const u = await utilisateur(request);
  if (!peutReglerObjectifs(u)) refus("Les objectifs sont réglés par la Direction.", "permission-denied");
  const v = request.data || {};
  const err = controlerObjectifs(v);
  if (err) refus(err);
  const f = fusionnerObjectifs(v);
  const doc = {
    categories: Object.fromEntries(f.categories.filter((c) => c.objectif != null).map((c) => [c.k, c.objectif])),
    equipements: Object.fromEntries(f.equipements.map((t) => [t.k, { min: t.min, max: t.max }])),
    objectifs2027: f.objectifs2027, par: { uid: u.uid, nom: u.nom }, at: Date.now(),
  };
  await db().doc("pilotage_config/objectifs").set(doc);
  oublierPilotage();
  return { objectifs: f };
}

async function objectifsPilotage(request) {
  const u = await utilisateur(request);
  const d = (await db().doc("pilotage_config/objectifs").get()).data() || {};
  return { objectifs: fusionnerObjectifs(d), peutRegler: peutReglerObjectifs(u), par: d.par || null, at: d.at || null };
}

export const COMMANDES_PILOTAGE_GENERAL = { accesPilotage, objectifsPilotage, pilotageActivite, pilotageRentabilite, saisiePilotage, enregistrerSaisiePilotage, enregistrerObjectifsPilotage };
