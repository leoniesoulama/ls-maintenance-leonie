// =============================================================
// Intervenants externes (demande de Loïc, accord de Mme SOULAMA du 28/12/2026) : certaines réparations sont faites
// par des prestataires extérieurs (garage, atelier, soudeurs, tôliers hors de la mine). On peut les choisir comme
// intervenant ou comme réparateur d'une panne, à côté des maintenanciers de LS. Ils n'ont pas de compte : personne ne
// touche « Avoir reçu » pour eux, le temps de leur bon commence dès l'attribution.
//
// v601 (Mme SOULAMA, 28/12/2026, liste « Liste des intervenants externes ») : chaque prestataire a sa spécialité ;
// rubrique « Autre » : un nouveau prestataire est enregistré dans l'application au fur et à mesure des prestations
// (base de données dans mnt_config/intervenants_externes, écrite par le serveur). On ne peut pas valider une panne
// avec un prestataire qui n'est pas enregistré : nom, spécialité et au moins la région où il se trouve.
// =============================================================

/** Prestataires de départ (liste transmise par Mme SOULAMA) ; ceux enregistrés ensuite s'y ajoutent */
export const INTERVENANTS_BASE = [
  { nom: "Garage Ely", specialite: "Mécanique générale" },
  { nom: "Atelier Africauto", specialite: "Mécanique générale" },
  { nom: "Soudeur Silo", specialite: "Soudure" },
  { nom: "Soudeur Korhogo", specialite: "Soudure", region: "Poro", localisation: "Korhogo" },
  { nom: "Garage Diarra", specialite: "Tôlerie" },
  { nom: "Garage Koné Korhogo", specialite: "Tôlerie", region: "Poro", localisation: "Korhogo" },
];
/** Noms de départ (compatibilité avec la v600) */
export const INTERVENANTS_EXTERNES = INTERVENANTS_BASE.map((p) => p.nom);
export const GROUPE_EXTERNES = "INTERVENANTS EXTERNES";

export const SPECIALITE_AUTRE = "Autre (à préciser)";
export const SPECIALITES_EXTERNES = ["Mécanique générale", "Soudure", "Tôlerie", "Électricité auto", "Pneumatique", "Hydraulique",
  "Peinture / carrosserie", "Climatisation", "Dépannage / remorquage", "Usinage / tournage", "Vitrage", SPECIALITE_AUTRE];

export const REGION_HORS_CI = "Hors de Côte d'Ivoire";
/** Districts autonomes et régions de Côte d'Ivoire, par ordre alphabétique */
export const REGIONS_CI = ["Abidjan (district)", "Agnéby-Tiassa", "Bafing", "Bagoué", "Bélier", "Béré", "Bounkani", "Cavally", "Folon",
  "Gbêkê", "Gbôklé", "Gôh", "Gontougo", "Grands-Ponts", "Guémon", "Hambol", "Haut-Sassandra", "Iffou", "Indénié-Djuablin",
  "Kabadougou", "La Mé", "Lôh-Djiboua", "Marahoué", "Moronou", "N'Zi", "Nawa", "Poro", "San-Pédro", "Sud-Comoé", "Tchologo",
  "Tonkpi", "Worodougou", "Yamoussoukro (district)", REGION_HORS_CI];
/** Ville principale de chaque région (aide au choix) */
export const VILLES_REGIONS = { "Abidjan (district)": "Abidjan", "Agnéby-Tiassa": "Agboville", Bafing: "Touba", Bagoué: "Boundiali",
  "Bélier": "Toumodi", "Béré": "Mankono", Bounkani: "Bouna", Cavally: "Guiglo", Folon: "Minignan", "Gbêkê": "Bouaké", "Gbôklé": "Sassandra",
  "Gôh": "Gagnoa", Gontougo: "Bondoukou", "Grands-Ponts": "Dabou", "Guémon": "Duékoué", Hambol: "Katiola", "Haut-Sassandra": "Daloa",
  Iffou: "Daoukro", "Indénié-Djuablin": "Abengourou", Kabadougou: "Odienné", "La Mé": "Adzopé", "Lôh-Djiboua": "Divo", "Marahoué": "Bouaflé",
  Moronou: "Bongouanou", "N'Zi": "Dimbokro", Nawa: "Soubré", Poro: "Korhogo", "San-Pédro": "San-Pédro", "Sud-Comoé": "Aboisso",
  Tchologo: "Ferkessédougou", Tonkpi: "Man", Worodougou: "Séguéla", "Yamoussoukro (district)": "Yamoussoukro" };
export const libelleRegion = (r) => (VILLES_REGIONS[r] ? `${r} (${VILLES_REGIONS[r]})` : r || "");

export const cleExterne = (n) => String(n || "").split(" (")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9]+/g, " ").trim();
const motsTries = (n) => cleExterne(n).split(" ").filter(Boolean).sort().join(" ");

const txt = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const chiffres = (v) => String(v ?? "").replace(/\D/g, "").slice(0, 15);

/** Fiche propre d'un nouveau prestataire (saisie de l'application) */
export function nettoyerPrestataire(v = {}) {
  const specialite = SPECIALITES_EXTERNES.includes(v.specialite) ? v.specialite : txt(v.specialite, 60);
  const gps = v.gps && Number.isFinite(Number(v.gps.lat)) && Number.isFinite(Number(v.gps.lng))
    ? { lat: Number(v.gps.lat), lng: Number(v.gps.lng), precision: Number.isFinite(Number(v.gps.precision)) ? Math.round(Number(v.gps.precision)) : null } : null;
  return {
    nom: txt(v.nom, 80),
    specialite,
    precision: specialite === SPECIALITE_AUTRE ? txt(v.precision, 60) : "",
    region: REGIONS_CI.includes(v.region) ? v.region : txt(v.region, 60),
    localisation: txt(v.localisation, 120),
    telephone: chiffres(v.telephone),
    gps,
  };
}

/** Message d'erreur, ou null si la fiche est complète */
export function controlerPrestataire(p, { existants = [], personnel = [] } = {}) {
  if (!p.nom || p.nom.length < 3) return "Écrivez le nom du prestataire (au moins 3 lettres).";
  if (!/[A-Za-zÀ-ÿ]/.test(p.nom)) return "Le nom du prestataire doit contenir des lettres.";
  if (!p.specialite) return "Choisissez la spécialité du prestataire (mécanique, soudure, tôlerie…).";
  if (!SPECIALITES_EXTERNES.includes(p.specialite)) return "Choisissez la spécialité dans la liste.";
  if (p.specialite === SPECIALITE_AUTRE && (p.precision || "").length < 3) return "Précisez la spécialité du prestataire.";
  if (!p.region) return "Indiquez au moins la région où se trouve le prestataire. Sans région, il ne peut pas être enregistré.";
  if (!REGIONS_CI.includes(p.region)) return "Choisissez la région dans la liste.";
  if (p.region === REGION_HORS_CI && (p.localisation || "").length < 3) return "Hors de Côte d'Ivoire : écrivez le pays et la ville.";
  if (p.telephone && p.telephone.length < 8) return "Le numéro de téléphone est trop court (laissez vide si vous ne l'avez pas).";
  const k = motsTries(p.nom);
  const meme = existants.find((x) => motsTries(x.nom) === k);
  if (meme) return `« ${meme.nom} » est déjà dans les intervenants externes : choisissez-le dans la liste.`;
  if (personnel.some((n) => motsTries(n) === k)) return `« ${p.nom} » est un nom du personnel de LS, pas un prestataire extérieur.`;
  return null;
}

/** Liste complète : base + enregistrés (sans doublon de nom), rangée par nom */
export function fusionnerExternes(enregistres = []) {
  const parCle = new Map(INTERVENANTS_BASE.map((b) => [motsTries(b.nom), { ...b, base: true }]));
  for (const p of Array.isArray(enregistres) ? enregistres : []) {
    const k = motsTries(p?.nom);
    if (!k) continue;
    const b = parCle.get(k);
    // Une fiche de départ garde son nom et sa spécialité ; le compteur et les ajouts (téléphone, position) viennent de la base
    parCle.set(k, b?.base ? { ...p, ...b, region: b.region || p.region || "", localisation: b.localisation || p.localisation || "", base: true } : b || p);
  }
  return [...parCle.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Libellé dans les listes : « Garage Diarra (Tôlerie · Poro) » */
export function libellePrestataire(p) {
  const spe = p.specialite === SPECIALITE_AUTRE ? p.precision || "autre" : p.specialite;
  const lieu = p.localisation || (p.region ? VILLES_REGIONS[p.region] || p.region : "");
  return `${p.nom} (${[spe, lieu].filter(Boolean).join(" · ") || "intervenant externe"})`;
}

// Registre courant (application : abonnement à mnt_config/intervenants_externes ; serveur : lu avant usage)
let registre = fusionnerExternes([]);
let cles = new Set(registre.map((p) => motsTries(p.nom)));
export function definirExternesEnregistres(enregistres) {
  registre = fusionnerExternes(enregistres);
  cles = new Set(registre.map((p) => motsTries(p.nom)));
  return registre;
}
export const externesCourants = () => registre;
export const nomsExternesCourants = () => registre.map((p) => p.nom);
export const prestataireDe = (nom) => registre.find((p) => motsTries(p.nom) === motsTries(nom)) || null;

/** Le nom est-il celui d'un prestataire extérieur (de départ ou enregistré) ? */
export const estIntervenantExterne = (nom) => !!motsTries(nom) && cles.has(motsTries(nom));
/** Tous les noms sont des prestataires extérieurs (au moins un) */
export const tousExternes = (noms) => Array.isArray(noms) && noms.length > 0 && noms.every(estIntervenantExterne);

/** Noms qui ne sont ni du personnel ni un prestataire enregistré : à enregistrer avant de valider */
export function nomsInconnus(noms, personnel = []) {
  const connus = new Set(personnel.map(motsTries));
  return (Array.isArray(noms) ? noms : []).map((n) => String(n || "").split(" (")[0].trim())
    .filter((n) => n && !connus.has(motsTries(n)) && !estIntervenantExterne(n));
}
export const MESSAGE_NOM_INCONNU = (noms) => `${noms.map((n) => `« ${n} »`).join(", ")} n'est ni dans le personnel de LS ni dans les intervenants externes enregistrés. `
  + "Choisissez « Autre : nouveau prestataire » et enregistrez-le (nom, spécialité, région) avant de valider.";

/** Fiche enregistrée après une prestation (compteur et dernière panne) */
export function noterPrestation(p, { at, camion, panne, site } = {}) {
  // La même panne ne compte qu'une fois (attribution puis fermeture)
  const memePanne = !!panne && p.dernierePrestation?.panne === panne;
  return { ...p, utilisations: (Number(p.utilisations) || 0) + (memePanne ? 0 : 1),
    dernierePrestation: { at: at || Date.now(), camion: camion || "", panne: panne || "", site: site || "" } };
}
