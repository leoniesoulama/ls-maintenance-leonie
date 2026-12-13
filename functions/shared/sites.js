// =============================================================
// Liste unique des sites LS (Maintenance et Caisse) — liste du tableau de bord
// transmise par la Direction le 08/10/2026 (22 sites et rubriques).
//
// Les anciennes écritures (saisies de la Maintenance, première configuration de la
// Caisse) sont ramenées vers le nom actuel À LA LECTURE par `siteActuel()` :
// rien n'est réécrit en base. Un nom inconnu est laissé tel quel (historique).
// =============================================================

// Site « CML » retiré définitivement (formation du 19/10/2026, décision de David du 21/10/2026) : les anciennes saisies
// gardent leur site tel quel (historique), il n'est plus proposé.
export const SITES = [
  "Siège LS", "Abidjan", "Tongon", "Tengréla", "PFO Grand-Béréby", "Nassian", "Hiré",
  "Olodio", "Gabiadji", "PFO Soubré", "Tongon Machine", "Keda Ceramic", "CIAPOL", "CIMPOR", "EPC",
  "Kasséré-Tongon", "Toupah", "CIM Ivoire", "Fonondara/Boundiali", "Hors site", "Korhogo",
];

/** Anciennes écritures → site actuel (décisions de la Direction, octobre 2026) */
const ANCIENS_SITES = {
  // Maintenance (jusqu'à la v36)
  "Mine Tengrela": "Tengréla",
  "Kasseré": "Tengréla",
  // Drive SITES : feuille « TONGON 2 » = Kasséré-Tongon, devenu « Tongon 2 Machine » le 13/12/2026 (renommage)
  "Tongon 2": "Kasséré-Tongon",
  "Abidjan (atelier SOCIDA)": "Abidjan",
  "Soubré": "PFO Soubré",
  "Bouaké": "Hors site", // ville de transit (carburant), pas un site
  "PFO Odienné": "Hors site",
  "ORYX Gaz": "Hors site",
  "En transit / Route": "Hors site",
  "Autre": "Hors site",
  "Fonondara / Boundiali": "Fonondara/Boundiali",
  "Olodio / San Pedro": "Olodio",
  // Caisse (première configuration)
  "PFO ODIENNÉ": "Hors site",
  "TENGRELA / KASSÉRÉ": "Tengréla",
  "OLODIO / SAN PEDRO": "Olodio",
  "FONONDARA / BOUNDIALI": "Fonondara/Boundiali",
};

const cle = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s/]+/g, " ").trim();
const PAR_CLE = new Map([
  ...Object.entries(ANCIENS_SITES).map(([ancien, actuel]) => [cle(ancien), actuel]),
  ...SITES.map((s) => [cle(s), s]),
]);

/**
 * Liste complète : sites de base + sites ajoutés par l'administrateur (config/sites).
 * Un ajout identique (accents, majuscules, « / ») à un site existant est ignoré.
 */
export function tousLesSites(ajouts = []) {
  const base = SITES.filter((s) => !MASQUES.has(cle(s)));
  const vus = new Set(SITES.map(cle));
  const plus = [];
  for (const a of Array.isArray(ajouts) ? ajouts : []) {
    const n = String(a || "").replace(/\s+/g, " ").trim();
    if (n && !vus.has(cle(n))) { vus.add(cle(n)); plus.push(n); }
  }
  return [...base, ...plus];
}

/** Nom de site saisi par l'administrateur : nettoyé, ou erreur (texte) */
export function verifierNouveauSite(nom, ajouts = []) {
  const n = String(nom || "").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 40) return { erreur: "Nom de site : 2 à 40 caractères." };
  if (tousLesSites(ajouts).some((s) => cle(s) === cle(n)) || PAR_CLE.has(cle(n))) return { erreur: `Le site « ${n} » existe déjà.` };
  return { nom: n };
}

// ---------------------------------------------------------------- Sites renommés dans les Paramètres (12/12/2026)
// config/sites { ajouts, masques, renommes } : un site de base renommé est masqué de la liste et son nouveau nom ajouté ;
// `renommes` ramène à la lecture les anciennes écritures au nouveau nom. Tenu à jour par definirConfigSites (application :
// à chaque lecture de config/sites ; serveur : lireSitesConfig).
let MASQUES = new Set();
let RENOMMES = new Map();
export function definirConfigSites(d = {}) {
  MASQUES = new Set((Array.isArray(d?.masques) ? d.masques : []).map(cle));
  RENOMMES = new Map(Object.entries(d?.renommes && typeof d.renommes === "object" ? d.renommes : {}).map(([a, n]) => [cle(a), n]));
}

/** Nom actuel d'un site (« Kasseré » → « Tengréla », « TONGON » → « Tongon ») ; inconnu : inchangé */
export const siteActuel = (s) => {
  if (!s || typeof s !== "string") return s;
  const r = PAR_CLE.get(cle(s)) || s;
  return RENOMMES.get(cle(r)) || RENOMMES.get(cle(s)) || r;
};
export const cleSite = cle;

/**
 * Configuration des sites après le renommage « ancien → nouveau » : un site de base est masqué, un site ajouté est retiré
 * de la liste ; le nouveau nom est ajouté s'il n'existe pas (ou démasqué) ; les anciens renommages qui menaient à
 * l'ancien nom mènent désormais au nouveau. { config } ou { erreur }.
 */
export function renommerDansConfigSites(config = {}, ancien, nouveau) {
  const a = String(ancien || "").replace(/\s+/g, " ").trim();
  const n = String(nouveau || "").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 40) return { erreur: "Nouveau nom : 2 à 40 caractères." };
  if (cle(a) === cle(n)) return { erreur: "Le nouveau nom est identique à l'ancien." };
  if (cle(a) === cle("Hors site")) return { erreur: "« Hors site » ne se renomme pas." };
  definirConfigSites(config);
  const ajouts = Array.isArray(config.ajouts) ? [...config.ajouts] : [];
  const liste = tousLesSites(ajouts);
  if (!liste.some((s) => cle(s) === cle(a))) return { erreur: `Le site « ${a} » n'est pas dans la liste.` };
  const masques = new Set((config.masques || []).filter(Boolean));
  const renommes = { ...(config.renommes || {}) };
  const baseA = SITES.find((s) => cle(s) === cle(a));
  if (baseA) masques.add(baseA);
  const autres = ajouts.filter((x) => cle(x) !== cle(a));
  const baseN = SITES.find((s) => cle(s) === cle(n));
  if (baseN) [...masques].forEach((m) => { if (cle(m) === cle(n)) masques.delete(m); });
  else if (!autres.some((x) => cle(x) === cle(n))) autres.push(n);
  for (const k of Object.keys(renommes)) if (cle(renommes[k]) === cle(a)) renommes[k] = baseN || n;
  renommes[a] = baseN || n;
  return { config: { ajouts: autres, masques: [...masques], renommes }, nouveau: baseN || n };
}
