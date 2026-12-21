// =============================================================
// Données reprises du Drive (Mme SOULAMA, 21/12/2026 : « prends en compte les données manquantes sur Drive ») ;
// réponses : chiffre d'affaires du jour (tableaux de bord), CA facturé (comptabilité) et dépenses de caisse ;
// « le Drive partout » : pour une journée saisie dans le Drive, le chiffre du Drive remplace celui de l'application.
// Les fichiers (functions/donnees-drive/*.json) sont préparés par outils/drive/extraire_drive.py à partir de copies
// des classeurs, sans rien changer au Drive. Ce module les range ; aucune dépendance Firebase.
//   - CA du jour   : TABLEAU_DE_BORD_<MOIS>_2026, onglet SAISIE_JOUR (une ligne par camion et par jour) ;
//   - CA facturé   : CHIFFRE D_AFFAIRE 2026.xlsx (factures et avoirs, HT et TTC) ;
//   - Caisse       : LS_TABLEAU_DE_BORD_CAISSE_<MOIS> (sorties de caisse, rations comprises).
// =============================================================
import { siteActuel } from "../sites.js";

export const SOURCE_CA_DRIVE = "Drive : tableaux de bord mensuels (saisie des superviseurs)";
export const SOURCE_CAISSE_DRIVE = "Drive : tableaux de bord de la caisse";
export const SOURCE_FACTURES_DRIVE = "Drive : comptabilité, chiffre d'affaires facturé 2026";

const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
export const cleVehiculeDrive = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Écritures d'une immatriculation du Drive (« AA-631-BJ01/2026 1106WWCI01 » = tracteur / remorque) */
export function clesImmatDrive(immat) {
  const out = new Set();
  for (const p of String(immat || "").split(/[\/,;]|\bET\b/i)) {
    const k = cleVehiculeDrive(p);
    if (k.length >= 4) out.add(k);
    // « 2026 1106WWCI01 » : le numéro provisoire sans l'année devant
    const sans = cleVehiculeDrive(String(p).replace(/^\s*20\d\d\s+/, ""));
    if (sans.length >= 4) out.add(sans);
  }
  return [...out];
}

/** Site de l'application pour une activité de la saisie journalière (colonne « Site » du Drive) */
export function siteActiviteDrive(activite) {
  const a = norm(activite);
  if (/TONGON.*(KOMATSU|PELLE)/.test(a)) return "Tongon Machine";
  if (/TONGON/.test(a)) return "Tongon";
  if (/^FONONDARA/.test(a)) return "Fonondara/Boundiali";
  if (/BOUNA/.test(a)) return "PFO-Bouna";
  if (/GABIADJI/.test(a)) return "Gabiadji";
  if (/GRAND BEREBY/.test(a)) return "PFO Grand-Béréby";
  if (/^PFO ODIENNE|GHANA|ABIDJAN-ODIENNE|KORHOGO-NASSIAN|^CIA$|^SCCI|^SHILOH|^THV/.test(a)) return "Hors site";
  if (/SOUBRE/.test(a)) return "PFO Soubré";
  if (/TENGRELA/.test(a)) return "Tengréla";
  if (/OLODIO/.test(a)) return "Olodio";
  if (/NASSIAN/.test(a)) return "Nassian";
  if (/TOUPAH/.test(a)) return "Toupah";
  if (/^CML/.test(a)) return "CML";
  return "Hors site";
}

/** Site de l'application pour le site d'une sortie de caisse du Drive */
const SITES_CAISSE = {
  "SIEGE LS": "Siège LS", ABIDJAN: "Abidjan", TONGON: "Tongon", "TONGON MACHINE": "Tongon Machine", TENGRELA: "Tengréla",
  "PFO SOUBRE": "PFO Soubré", "HORS SITE": "Hors site", "PFO ODIENNE": "Hors site", "FONONDARA/BOUNDIALI": "Fonondara/Boundiali",
  OLODIO: "Olodio", CML: "CML", GABIADJI: "Gabiadji", KORHOGO: "Korhogo", EPC: "EPC", "PFO GRAND BEREBY": "PFO Grand-Béréby",
  NASSIAN: "Nassian", "PFO BOUNA": "PFO-Bouna", "KEDA CERAMIC": "Keda Ceramic", TOUPAH: "Toupah", "CIM IVOIRE": "CIM Ivoire",
  CIMPOR: "CIMPOR", CIAPOL: "CIAPOL", "KASSERE-TONGON": "Kasséré-Tongon",
};
export function siteCaisseDrive(site) {
  const s = norm(site);
  if (!s || s === "NONE") return "Siège LS";
  return SITES_CAISSE[s] || SITES_CAISSE[s.replace(/\s*\/\s*/g, "/")] || "Hors site";
}

/** Une journée est-elle couverte par le Drive ? (mois présent et jour au plus tard le dernier jour saisi) */
export const couvert = (couverture = {}, date = "") => {
  const fin = couverture?.[String(date).slice(0, 7)];
  return !!fin && String(date) <= fin;
};

// ---------------------------------------------------------------- Chiffre d'affaires du jour
/**
 * Journées du Drive, rangées comme un rapport d'activité (pour remplacer le CA des rapports de l'application).
 * @returns Map date -> { date, totaux { ca, caLs, vehiculesTravail }, sites [{ site, ca, caLs, camionsTravail }], ca { lignes } }
 */
export function joursDrive(ca = {}, { depuis = "", jusqua = "9999" } = {}) {
  const couverture = ca.couverture || {};
  const jours = new Map();
  for (const l of ca.lignes || []) {
    if (!l?.d || !couvert(couverture, l.d) || l.d < depuis || l.d > jusqua) continue;
    let j = jours.get(l.d);
    if (!j) { j = { date: l.d, ca: 0, caLs: 0, vehicules: new Set(), sites: new Map(), lignes: new Map() }; jours.set(l.d, j); }
    const site = siteActiviteDrive(l.a);
    const k = clesImmatDrive(l.i)[0] || `${l.a}|${l.i}`;
    j.ca += l.ca || 0; j.caLs += l.ls ?? l.ca ?? 0; j.vehicules.add(k);
    const s = j.sites.get(site) || { site, ca: 0, caLs: 0, vehicules: new Set() };
    s.ca += l.ca || 0; s.caLs += l.ls ?? l.ca ?? 0; s.vehicules.add(k); j.sites.set(site, s);
    const v = j.lignes.get(k) || { nom: String(l.i || "").split("/")[0].trim() || l.i, immat: l.i, site, type: /MENSUEL/i.test(l.m) ? "Engin" : "Camion",
      montant: 0, partLs: 0, sousTraitant: l.st || "", libelle: l.a, source: "drive", quantite: 0, tonnage: 0 };
    v.montant += l.ca || 0; v.partLs += l.ls ?? l.ca ?? 0; v.quantite += l.q || 0; v.tonnage += l.t || 0; j.lignes.set(k, v);
  }
  const out = new Map();
  for (const [date, j] of jours) {
    out.set(date, {
      date, moment: "drive", drive: true,
      totaux: { ca: Math.round(j.ca), caLs: Math.round(j.caLs), vehiculesTravail: j.vehicules.size },
      sites: [...j.sites.values()].map((s) => ({ site: s.site, ca: Math.round(s.ca), caLs: Math.round(s.caLs), camionsTravail: s.vehicules.size, enginsTravail: 0 })),
      ca: { lignes: [...j.lignes.values()].map((v) => ({ ...v, montant: Math.round(v.montant), partLs: Math.round(v.partLs), tonnage: Math.round(v.tonnage * 100) / 100 })) },
    });
  }
  return out;
}

/**
 * Remplace le chiffre d'affaires d'un rapport d'activité par celui du Drive (« le Drive partout ») ; le reste du rapport
 * (personnes, pannes, dépenses…) est gardé. Sans rapport, la journée du Drive seule.
 */
export function avecCaDrive(rapport, jour) {
  if (!jour) return rapport;
  if (!rapport) return { ...jour };
  const t = rapport.totaux || {};
  const parSite = new Map(jour.sites.map((s) => [siteActuel(s.site) || s.site, s]));
  const sites = (rapport.sites || []).map((s) => {
    const d = parSite.get(siteActuel(s.site) || s.site);
    if (d) parSite.delete(siteActuel(s.site) || s.site);
    return { ...s, ca: d?.ca || 0, caLs: d?.caLs || 0, caApplication: s.ca || 0 };
  });
  for (const d of parSite.values()) sites.push({ ...d });
  return {
    ...rapport, drive: true,
    totaux: { ...t, ca: jour.totaux.ca, caLs: jour.totaux.caLs, caApplication: t.ca || 0 },
    sites,
    ca: { ...(rapport.ca || {}), lignes: jour.ca.lignes, nonChiffres: [], viaDrive: jour.ca.lignes.length, viaBons: 0, viaMoyennes: 0, source: SOURCE_CA_DRIVE },
  };
}

/**
 * Rapports d'une période avec le CA du Drive : chaque journée couverte prend le CA du Drive (rapport gardé ou non).
 * @param rapports rapports d'activité (plusieurs par jour possibles : matin / soir)
 */
export function rapportsAvecDrive(rapports = [], jours = new Map()) {
  const dates = new Set();
  const out = (rapports || []).map((r) => {
    const j = jours.get(r?.date);
    if (!j) return r;
    dates.add(r.date);
    return avecCaDrive(r, j);
  });
  for (const [date, j] of jours) if (!dates.has(date)) out.push({ ...j });
  return out;
}

// ---------------------------------------------------------------- CA facturé
/** Facturé d'un mois : { ht, ttc, factures, avoirs, clients [{ client, ht }] } ou null */
export function factureDuMois(fact = {}, mois = "") {
  const x = fact?.mois?.[mois];
  if (!x) return null;
  return { ht: x.ht || 0, ttc: x.ttc || 0, factures: x.factures || 0, avoirs: x.avoirs || 0,
    clients: Object.entries(x.clients || {}).map(([client, ht]) => ({ client, ht })).filter((c) => c.ht).sort((a, b) => b.ht - a.ht) };
}

// ---------------------------------------------------------------- Caisse
/** Postes qui ne sont pas une charge d'exploitation (rendus au Pilotage comme « non comptés », avec leur raison) */
const PAS_UNE_CHARGE = [
  [/AVANCE|PRET|PR[EÊ]T SALARI|REMBOURSEMENT|A REMBOURSER/, "Avances, prêts et remboursements"],
  [/MME SOULAMA/, "Dépenses de la Direction (à part)"],
  [/^LS (INTER|INTERNATIONAL|MINING|MEDISERV)|ABIDJANNAISE|ABIDJANAISE/, "Flux entre sociétés du groupe"],
  [/SOUS-TRAITANCE|SOUS TRAITANCE/, "Sous-traitance (déjà déduite du chiffre d'affaires, part LS)"],
  [/NOUVELLE ACQUISITION/, "Investissement (nouvelle acquisition)"],
];
/**
 * Catégorie du Pilotage d'une sortie de caisse du Drive.
 * @returns { cat } (maintenance | pneus | salaires | rations | hse | imprevus | carburant) ou { exclu: raison }
 */
export function categorieCaisseDrive(l = {}) {
  const p = norm(l.p); const c = norm(l.c); const t = norm(l.t); const sv = norm(l.sv); const n = norm(l.n);
  for (const [re, raison] of PAS_UNE_CHARGE) if (re.test(p) || re.test(c)) return { exclu: raison };
  if (n === "RATION") return { cat: "rations" };
  // Le poste du tableau de bord d'abord, puis la catégorie détaillée, puis le type (avril à juin : la catégorie
  // est parfois un nom de site, le type dit alors de quoi il s'agit)
  for (const x of [p, c, t]) {
    if (!x || x === "NONE" || SITE_COMME_POSTE.test(x)) continue;
    const r = categorieDuTexte(x, sv);
    if (r) return { cat: r };
  }
  if (sv === "MAINTENANCE") return { cat: "maintenance" };
  if (!p || p === "NONE") return { cat: "imprevus" };
  return { cat: "hse" };
}
const SITE_COMME_POSTE = /^(SIEGE LS|ABIDJAN|TONGON|TONGON MACHINE|TENGRELA|PFO SOUBRE|PFO ODIENNE|CML|GABIADJI|OLODIO|NASSIAN|KORHOGO|PFO BOUNA|PFO GRAND BEREBY|HORS SITE|FONONDARA.*|ADMINISTRATIF|SITE)$/;
function categorieDuTexte(x, sv) {
  if (/GASOIL|CARBURANT/.test(x)) return "carburant";
  if (/PNEU|JANTE|GOUJON/.test(x)) return "pneus";
  if (/DOCUMENT|ASSURANCE|VISITE TECHNIQUE|CARTE DE TRANSPORT|EPI|HSE|SECURITE|MEDICA|SOINS|COMMISSION/.test(x)) return "hse";
  if (/MASSE SALARIALE|SALAIRE|PERSONNEL ROULANT|OUVRIER JOURNALIER|HEURES SUP|REMUNERATION|^PERSONNEL$|^CHAUFFEUR$/.test(x)) return "salaires";
  if (/MAINTENANCE|PIECE|REPARATION|HUILE|LUBRIFIANT|FILTR|OUTILLAGE|GARAGE|MECANIQUE|MECANICIEN|BATTERIE|ELECTRIQUE|CLIMATISATION|CABINE|REMORQUAGE|TAMPON|ROTULE|EMBRAYAGE|DECANTEUR|RETRO|LAVAGE|AMORTISSEUR|SILENT|BACHE|ENTRETIEN|VIDANGE|SUSPENSION|REGARNISSAGE|SOUDURE/.test(x)) return "maintenance";
  if (/FAUX FRAIS|CONTRAVENTION|POLICE|ARRET MOTARD|ACCIDENT|^AUTRE$|DIVERS OPERATION/.test(x)) return "imprevus";
  if (/RATION|RESTAURATION|NOURRITURE|LOGEMENT|HEBERGEMENT|HOTEL|MISSION|PER DIEM|LOYER|PEAGE|FRAIS DE ROUTE|^TRANSPORT$|DEPLACEMENT|FACTURE CIE|SODECI|^CIE|FUT D'EAU|PARKING|FRAIS D'AGENCE/.test(x)) return "rations";
  return null;
}

/**
 * Charges du Pilotage à partir des sorties de caisse du Drive, sur [de, a] (dates AAAA-MM-JJ), même forme que
 * chargesPeriode (shared/pilotage) : { sites, engins, exclus, exclusDetail, salairesCaisse }.
 */
export function chargesDrive(caisse = {}, { de = "", a = "9999", salairesSaisis = false, cles = ["maintenance", "pneus", "salaires", "rations", "hse", "imprevus", "carburant"] } = {}) {
  const couverture = caisse.couverture || {};
  const parSite = new Map(); const parEngin = new Map(); const exclusDetail = new Map();
  let exclus = 0; let salairesCaisse = 0; let total = 0;
  const site = (nom) => {
    if (!parSite.has(nom)) parSite.set(nom, Object.fromEntries([["site", nom], ["details", []], ...cles.map((k) => [k, 0])]));
    return parSite.get(nom);
  };
  for (const l of caisse.lignes || []) {
    if (!l?.d || l.d < de || l.d > a || !couvert(couverture, l.d)) continue;
    const mt = Number(l.mt) || 0; if (!mt) continue;
    total += mt;
    const r = categorieCaisseDrive(l);
    if (r.exclu) { exclus += mt; exclusDetail.set(r.exclu, (exclusDetail.get(r.exclu) || 0) + mt); continue; }
    if (r.cat === "salaires" && salairesSaisis) { salairesCaisse += mt; continue; }
    const s = siteCaisseDrive(l.s);
    const x = site(s);
    x[r.cat] += mt;
    x.details.push({ num: "Drive", libelle: [l.p, l.c && l.c !== l.p ? l.c : "", l.t].filter(Boolean).join(" · ").slice(0, 120) || "Sortie de caisse",
      type: l.n || "Dépense", at: Date.parse(`${l.d}T12:00:00Z`), categorie: r.cat, montant: Math.round(mt), source: "drive", nb: l.nb || 1 });
    if (l.v) {
      const parts = clesImmatDrive(l.v);
      for (const k of parts) {
        const e = parEngin.get(k) || { cle: k, nom: String(l.v).split("/")[0].trim(), site: s, maintenance: 0, pneus: 0, autres: 0, details: [] };
        const v = mt / parts.length;
        if (r.cat === "maintenance" || r.cat === "pneus") e[r.cat] += v; else e.autres += v;
        e.details.push({ num: "Drive", libelle: l.p || "Sortie de caisse", categorie: r.cat, montant: Math.round(v), at: Date.parse(`${l.d}T12:00:00Z`), source: "drive" });
        parEngin.set(k, e);
      }
    }
  }
  const arrondir = (x) => { for (const k of cles) x[k] = Math.round(x[k] || 0); x.details = x.details.sort((p, q) => q.montant - p.montant).slice(0, 300); return x; };
  return {
    sites: [...parSite.values()].map(arrondir),
    engins: [...parEngin.values()].map((e) => ({ ...e, maintenance: Math.round(e.maintenance), pneus: Math.round(e.pneus), autres: Math.round(e.autres), details: e.details.slice(0, 100) })),
    exclus: Math.round(exclus), exclusDetail: [...exclusDetail.entries()].map(([raison, montant]) => ({ raison, montant: Math.round(montant) })).sort((p, q) => q.montant - p.montant),
    salairesCaisse: Math.round(salairesCaisse), total: Math.round(total), sansDemande: [],
  };
}

/** Additionne deux résultats de charges (application + Drive) */
export function fusionnerCharges(a = {}, b = {}, cles = ["maintenance", "pneus", "salaires", "rations", "hse", "imprevus", "carburant"]) {
  const sites = new Map();
  for (const s of [...(a.sites || []), ...(b.sites || [])]) {
    const x = sites.get(s.site) || Object.fromEntries([["site", s.site], ["details", []], ...cles.map((k) => [k, 0])]);
    for (const k of cles) x[k] += s[k] || 0;
    x.details = [...x.details, ...(s.details || [])];
    sites.set(s.site, x);
  }
  const engins = new Map();
  for (const e of [...(a.engins || []), ...(b.engins || [])]) {
    const k = cleVehiculeDrive(e.cle || e.nom);
    const x = engins.get(k) || { cle: k, nom: e.nom, site: e.site, maintenance: 0, pneus: 0, autres: 0, details: [] };
    x.maintenance += e.maintenance || 0; x.pneus += e.pneus || 0; x.autres += e.autres || 0; x.details = [...x.details, ...(e.details || [])];
    engins.set(k, x);
  }
  return {
    sites: [...sites.values()], engins: [...engins.values()],
    exclus: (a.exclus || 0) + (b.exclus || 0), exclusDetail: [...(a.exclusDetail || []), ...(b.exclusDetail || [])],
    salairesCaisse: (a.salairesCaisse || 0) + (b.salairesCaisse || 0), sansDemande: [...(a.sansDemande || []), ...(b.sansDemande || [])],
  };
}

// ---------------------------------------------------------------- Chiffre d'affaires d'un véhicule
/**
 * Lignes du Drive d'un véhicule, par jour (journées couvertes seulement).
 * @param cles écritures normalisées du véhicule (immat + alias)
 * @returns Map date -> { date, site, montant, partLs, libelle, source: "drive", quantite, tonnage }
 */
export function caVehiculeDrive(ca = {}, cles = new Set()) {
  const out = new Map();
  for (const l of ca.lignes || []) {
    if (!l?.d || !couvert(ca.couverture, l.d)) continue;
    if (!clesImmatDrive(l.i).some((k) => cles.has(k))) continue;
    const x = out.get(l.d) || { date: l.d, site: siteActiviteDrive(l.a), montant: 0, partLs: 0, libelle: l.a, source: "drive", quantite: 0, tonnage: 0, calcul: "" };
    x.montant += l.ca || 0; x.partLs += l.ls ?? l.ca ?? 0; x.quantite += l.q || 0; x.tonnage += l.t || 0;
    x.calcul = x.tonnage ? `${Math.round(x.tonnage * 100) / 100} t (saisie du Drive)` : `${x.quantite} ${/MENSUEL/i.test(l.m) ? "jour(s) de location mensuelle" : "jour(s) ou voyage(s)"} (saisie du Drive)`;
    out.set(l.d, x);
  }
  for (const x of out.values()) { x.montant = Math.round(x.montant); x.partLs = Math.round(x.partLs); }
  return out;
}
