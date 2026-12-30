// =============================================================
// Sortie de l'entreprise (v539, Mme SOULAMA, 21/12/2026 : « dans RH, la possibilité de faire sortir de l'entreprise un
// salarié »). La RH (gestionnaires RH : RAF, Direction, support, habilités RH) indique la date de sortie et le motif.
// La sortie s'applique partout, pour que la personne ne soit plus attendue nulle part :
//   - fiche RH « sortie » (rh_salaries.statut = "sorti", sortie { date, motif, precision, observation, par, at }) ;
//   - retirée de la liste du personnel (plus attendue au pointage, plus proposée dans les listes ni aux rations) ;
//   - retirée du planning ; affectation des Opérations close ;
//   - compte de l'application désactivé (jamais un compte de la Direction).
// Rien ne s'efface : la fiche, les pièces, l'historique et les anciennes saisies restent. « Réintégrer » remet la
// personne dans la liste du personnel et rouvre son compte s'il avait été fermé par la sortie ; l'entrée sur un site
// reste à faire par la RH.
// =============================================================
export const MOTIFS_SORTIE = {
  fin_contrat: "Fin de contrat",
  demission: "Démission",
  licenciement: "Licenciement",
  abandon: "Abandon de poste",
  essai: "Fin de la période d'essai",
  retraite: "Départ à la retraite",
  deces: "Décès",
  autre: "Autre (à préciser)",
};
export const JOURS_MAX_RETRO_SORTIE = 730;

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function nettoyerSortie(v = {}) {
  return {
    date: texte(v.date, 10), motif: MOTIFS_SORTIE[v.motif] ? v.motif : "",
    precision: texte(v.precision, 200), observation: texte(v.observation, 1000),
  };
}

export function controlerSortie(s, { aujourdhui, dateEntree } = {}) {
  if (!estDate(s.date)) return "Indiquez la date de sortie.";
  if (aujourdhui && s.date > aujourdhui) return "La date de sortie ne peut pas être dans le futur : saisissez la sortie le jour où elle a lieu.";
  if (aujourdhui && (Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${s.date}T00:00:00Z`)) / 86400000 > JOURS_MAX_RETRO_SORTIE) return "Date de sortie trop ancienne.";
  if (dateEntree && estDate(dateEntree) && s.date < dateEntree) return "La date de sortie est avant la date d'entrée.";
  if (!s.motif) return "Choisissez le motif de la sortie.";
  if (s.motif === "autre" && s.precision.length < 3) return "Précisez le motif de la sortie.";
  return null;
}

export const libelleSortie = (s) => (s?.fusionneDans ? `Dossier en double, fusionné dans ${s.fusionneDans}` : s ? `${MOTIFS_SORTIE[s.motif] || "Sortie"}${s.motif === "autre" && s.precision ? ` : ${s.precision}` : s.precision ? ` (${s.precision})` : ""}` : "");

const plat = (n) => String(n ?? "").split(" (")[0].toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Mêmes mots du nom, dans n'importe quel ordre */
export const cleMots = (n) => plat(n).split(" ").filter(Boolean).sort().join(" ");
export const memeNom = (a, b) => !!cleMots(a) && cleMots(a) === cleMots(b);

/** Lignes de la liste du personnel de cette personne (nom exact, puis autres noms connus du dossier) */
export function lignesDuPersonnel(personnel = [], noms = []) {
  const cles = new Set(noms.map(cleMots).filter(Boolean));
  return personnel.filter((p) => cles.has(cleMots(p.nom)));
}

/** Ce que la sortie va faire, pour l'écran de confirmation */
export function apercuSortie({ salarie, personnel = [], planning = null, affectation = null, compte = null }) {
  const noms = [salarie?.nom, ...(salarie?.autresNoms || [])].filter(Boolean);
  const lignes = lignesDuPersonnel(personnel, noms);
  return {
    personnel: lignes.map((p) => p.nom),
    planning: planning && !planning.retire ? { site: planning.site || "" } : null,
    affectation: affectation && affectation.statut === "actif" ? { site: affectation.contexte || "" } : null,
    compte: compte ? { nom: compte.nom, actif: compte.actif !== false, protege: compte.roleCaisse === "DG" } : null,
  };
}
