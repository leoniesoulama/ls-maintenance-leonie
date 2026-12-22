// =============================================================
// Relevés des compteurs (kilomètres et compteurs horaires) de toute la flotte (22/12/2026, Mme SOULAMA : « possibilité
// d'extraire l'ensemble km et horodateur en PDF et Excel »).
// Sources : pointage des chauffeurs (compteur du matin et de fin de journée, changement de camion, second service) et
// saisies de la Maintenance (km ou heures notés). Journée retournée : jamais. Aucune dépendance Firebase.
// =============================================================
import { MAX_PAR_JOUR } from "./planification.js";

/** Le serveur rend au plus 31 jours par appel (taille de la réponse) ; l'écran découpe la période */
export const MAX_JOURS_APPEL = 31;
/** Période la plus longue qu'on peut extraire en une fois */
export const MAX_JOURS_PERIODE = 186;
export const SOURCES_RELEVE = { pointage: "Pointage chauffeur", maintenance: "Saisie Maintenance" };

const nb = (x) => {
  if (x === null || x === undefined || x === "") return null;
  const n = Number(String(x).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const cleVehicule = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const jourMs = (d) => Date.parse(`${d}T12:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Contrôle de la période : dates valides, du ≤ au, au plus MAX_JOURS_PERIODE jours, jamais après aujourd'hui */
export function controlerPeriode(du, au, aujourdhui = iso(Date.now())) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(du || "") || !/^\d{4}-\d{2}-\d{2}$/.test(au || "")) return "Choisissez les deux dates.";
  if (du > au) return "La date de début est après la date de fin.";
  if (du > aujourdhui) return "La période commence dans le futur.";
  const jours = Math.round((jourMs(au) - jourMs(du)) / 86400000) + 1;
  if (jours > MAX_JOURS_PERIODE) return `Au plus ${MAX_JOURS_PERIODE} jours (6 mois) en une fois.`;
  return "";
}

/** Période découpée en tranches de MAX_JOURS_APPEL jours au plus */
export function decouperPeriode(du, au, taille = MAX_JOURS_APPEL) {
  const out = [];
  let d = jourMs(du); const fin = jourMs(au);
  while (d <= fin) {
    const f = Math.min(fin, d + (taille - 1) * 86400000);
    out.push([iso(d), iso(f)]);
    d = f + 86400000;
  }
  return out;
}

/**
 * Relevés d'une journée de pointage : une ligne par véhicule conduit (départ → fin ; changement de camion : départ →
 * remise puis prise → fin ; second service des porte-chars à part). Fin non pointée : départ seul.
 */
export function relevesDeLaJournee(j) {
  if (!j || j.etat === "retournee" || !j.date) return [];
  const out = [];
  const etat = j.etat === "validee" ? "Confirmé" : "À confirmer";
  const ligne = (vehicule, unite, depart, fin, service, changement) => {
    if (!vehicule) return;
    const u = unite === "h" ? "h" : "km";
    const a = nb(depart); const f = nb(fin);
    if (a == null && f == null) return;
    let parcouru = null; let incoherent = "";
    if (a != null && f != null) {
      if (f < a) incoherent = "Fin inférieure au départ";
      else if (f - a > MAX_PAR_JOUR[u]) incoherent = `Plus de ${MAX_PAR_JOUR[u]} ${u} en une journée`;
      else parcouru = f - a;
    }
    out.push({ date: j.date, vehicule: String(vehicule).toUpperCase(), cle: cleVehicule(vehicule), unite: u, depart: a, fin: f, releve: null, parcouru, incoherent,
      nom: j.nom || "", site: j.site || "", service, source: "pointage", etat, changement: !!changement });
  };
  const service = (d, soir, nomService) => {
    if (!d?.vehicule) return;
    const ch = soir?.changement;
    if (ch?.vehicule) {
      ligne(d.vehicule, d.unite, d.compteur, ch.compteurRemise, nomService, false);
      ligne(ch.vehicule, ch.unite || d.unite, ch.compteurPrise, soir.compteurFin, nomService, true);
    } else ligne(d.vehicule, d.unite, d.compteur, soir?.compteurFin, nomService, false);
  };
  service(j.details, j.soir, j.service === "nuit" ? "Nuit" : "Jour");
  if (j.second) service(j.second.details, j.second.soir, j.second.service === "nuit" ? "Nuit" : "Jour");
  return out;
}

/** Relevés d'une saisie de la Maintenance (km et / ou heures notés) */
export function relevesDeLaSaisie(e, ms) {
  if (!e?.camion || !ms) return [];
  const out = [];
  for (const [champ, unite] of [["km", "km"], ["heures", "h"]]) {
    const v = nb(e[champ]);
    if (v == null || v <= 0) continue;
    out.push({ date: iso(ms), vehicule: String(e.camion).toUpperCase(), cle: cleVehicule(e.camion), unite, depart: null, fin: null, releve: v, parcouru: null, incoherent: "",
      nom: e.maintenancier || "", site: e.site || "", service: "", source: "maintenance", type: e.type || "", etat: "" });
  }
  return out;
}

// Format compact pour la réponse du serveur (une réponse doit rester sous 1 Mo)
const CHAMPS = ["date", "vehicule", "unite", "depart", "fin", "releve", "parcouru", "incoherent", "nom", "site", "service", "source", "etat", "changement", "type"];
export const compacter = (r) => CHAMPS.map((k) => (r[k] === undefined || r[k] === false ? null : r[k]));
export function deplier(a = []) {
  const r = Object.fromEntries(CHAMPS.map((k, i) => [k, a[i] ?? null]));
  return { ...r, cle: cleVehicule(r.vehicule), changement: !!r.changement, incoherent: r.incoherent || "", nom: r.nom || "", site: r.site || "", service: r.service || "", etat: r.etat || "", type: r.type || "" };
}

/** Tri : date, engin, puis pointage avant Maintenance */
export const trierReleves = (rows) => rows.slice().sort((a, b) => a.date.localeCompare(b.date) || a.vehicule.localeCompare(b.vehicule)
  || (a.source === b.source ? 0 : a.source === "pointage" ? -1 : 1) || (a.depart ?? a.releve ?? 0) - (b.depart ?? b.releve ?? 0));

/** Registre → index clé (immatriculation et anciennes écritures) → fiche */
export function indexRegistre(registre = []) {
  const m = new Map();
  for (const e of registre) for (const x of [e.id, ...(e.alias || [])]) if (x) m.set(cleVehicule(x), e);
  return m;
}

/** Filtre : site, recherche (immatriculation, marque, chauffeur), source */
export function filtrerReleves(rows, { site = "", recherche = "", source = "", registre = null } = {}) {
  const idx = registre instanceof Map ? registre : indexRegistre(registre || []);
  const mots = String(recherche || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (site && r.site !== site) return false;
    if (source && r.source !== source) return false;
    if (!mots.length) return true;
    const f = idx.get(r.cle);
    const texte = [r.vehicule, r.cle, f?.id, f?.marque, f?.famille, r.nom].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return mots.every((m) => texte.includes(m) || cleVehicule(texte).includes(cleVehicule(m)));
  });
}

/**
 * Synthèse par engin et par unité : premier et dernier relevé de la période, écart, total parcouru d'après les
 * journées pointées, journées, chauffeurs, moyenne par journée, relevés incohérents. L'engin est ramené à son
 * immatriculation du registre (anciennes écritures comprises).
 */
export function syntheseReleves(rows = [], registre = []) {
  const idx = registre instanceof Map ? registre : indexRegistre(registre);
  const groupes = new Map();
  for (const r of rows) {
    const f = idx.get(r.cle);
    const id = f?.id || r.vehicule;
    const k = `${cleVehicule(id)}|${r.unite}`;
    if (!groupes.has(k)) groupes.set(k, { engin: id, marque: f?.marque || "", famille: f?.famille || "", unite: r.unite, rows: [] });
    groupes.get(k).rows.push(r);
  }
  const out = [];
  for (const g of groupes.values()) {
    const valeurs = [];
    for (const r of g.rows) for (const v of [r.depart, r.fin, r.releve]) if (v != null && !(r.incoherent && v === r.fin)) valeurs.push({ date: r.date, v });
    valeurs.sort((a, b) => a.date.localeCompare(b.date) || a.v - b.v);
    const premier = valeurs[0] || null; const dernier = valeurs[valeurs.length - 1] || null;
    const parcourus = g.rows.filter((r) => r.parcouru != null);
    const parcouru = parcourus.reduce((s, r) => s + r.parcouru, 0);
    const jours = new Set(parcourus.map((r) => r.date)).size;
    const sites = [...new Set(g.rows.map((r) => r.site).filter(Boolean))];
    out.push({
      engin: g.engin, marque: g.marque, famille: g.famille, unite: g.unite,
      premier, dernier, ecart: premier && dernier && dernier.v >= premier.v ? dernier.v - premier.v : null,
      parcouru, journees: jours, moyenne: jours ? Math.round((parcouru / jours) * 10) / 10 : null,
      chauffeurs: new Set(g.rows.filter((r) => r.source === "pointage" && r.nom).map((r) => r.nom)).size,
      releves: g.rows.length, incoherents: g.rows.filter((r) => r.incoherent).length, sites,
    });
  }
  return out.sort((a, b) => (a.unite === b.unite ? 0 : a.unite === "km" ? -1 : 1) || b.parcouru - a.parcouru || a.engin.localeCompare(b.engin));
}

/** Totaux : engins, relevés, km et heures parcourus */
export function totauxReleves(synthese = [], rows = []) {
  const km = synthese.filter((s) => s.unite === "km"); const h = synthese.filter((s) => s.unite === "h");
  return {
    engins: new Set(synthese.map((s) => cleVehicule(s.engin))).size, releves: rows.length,
    km: km.reduce((s, x) => s + x.parcouru, 0), heures: h.reduce((s, x) => s + x.parcouru, 0),
    enginsKm: km.length, enginsH: h.length, incoherents: rows.filter((r) => r.incoherent).length,
  };
}

const fr = (d) => (d ? d.split("-").reverse().join("/") : "");
const val = (x) => (x == null ? "" : x);

/** Lignes du tableur (PDF / Excel) : titre, synthèse par engin, puis chaque relevé */
export function lignesExportReleves({ rows = [], synthese = [], du, au, filtres = "" }) {
  const t = totauxReleves(synthese, rows);
  return [
    ["Relevés des compteurs : kilomètres et heures"],
    [`Du ${fr(du)} au ${fr(au)}${filtres ? ` · ${filtres}` : ""}`],
    [],
    ["Engins", "Relevés", "Kilomètres parcourus", "Heures de travail", "Relevés incohérents"],
    [t.engins, t.releves, t.km, t.heures, t.incoherents],
    [],
    ["Engin", "Marque", "Unité", "Premier relevé", "Le", "Dernier relevé", "Le", "Écart", "Parcouru (journées pointées)", "Journées", "Moyenne / journée", "Chauffeurs", "Sites"],
    ...synthese.map((s) => [s.engin, s.marque, s.unite, val(s.premier?.v), fr(s.premier?.date), val(s.dernier?.v), fr(s.dernier?.date), val(s.ecart), s.parcouru, s.journees, val(s.moyenne), s.chauffeurs, s.sites.join(", ")]),
    [],
    ["Date", "Engin", "Unité", "Compteur début", "Compteur fin / relevé", "Parcouru", "Chauffeur ou auteur", "Site", "Service", "Source", "État", "Remarque"],
    ...rows.map((r) => [fr(r.date), r.vehicule, r.unite, val(r.depart), val(r.releve ?? r.fin), val(r.parcouru), r.nom, r.site, r.service,
      r.source === "pointage" ? (r.changement ? "Pointage (changement de camion)" : "Pointage") : `Maintenance${r.type ? ` · ${r.type}` : ""}`, r.etat,
      r.incoherent || (r.source === "pointage" && r.fin == null ? "Fin de journée non pointée" : "")]),
  ];
}
