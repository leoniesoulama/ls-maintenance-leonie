// =============================================================
// Remplacement d'une personne (Mme SOULAMA, 15/12/2026) : « désigner une personne qui va le remplacer. Il devra mettre la
// date à laquelle la personne doit commencer et ça va demander automatiquement une demande de paiement de transport. Un
// superviseur ne peut remplacer qu'un superviseur, un HSE qu'un HSE, un chauffeur qu'un chauffeur, un opérateur qu'un
// opérateur, un mécanicien qu'un mécanicien, ainsi de suite. Mettre toujours en priorité ceux qui ont le moins travaillé. »
// Réponses du 15/12/2026 : bouton « Remplacer » sur toute personne, à la fin de rotation et après une panne qui bloque la
// journée ; désigné par les superviseurs du site, le coordinateur, la RH et la Direction ; demande de transport créée
// « à compléter » (le montant et le n° Wave sont saisis ensuite dans la Caisse).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleMotsTries } from "./caisse/personnel.js";

const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
export const clePersonneR = (nom) => cleMotsTries(nom);

/** Familles de métiers : un remplaçant vient toujours de la même famille (ordre = du plus précis au plus général) */
export const FAMILLES_METIER = [
  { k: "superviseur", libelle: "Superviseur", re: /SUPERVIS/ },
  { k: "coordinateur", libelle: "Coordinateur", re: /COORDINA/ },
  { k: "hse", libelle: "HSE", re: /\bHSE\b|SECURITE/ },
  { k: "dispatcheur", libelle: "Dispatcheur", re: /DISPATCH/ },
  { k: "operateur", libelle: "Opérateur d'engin", re: /OPERATEUR|CONDUCTEUR D.?ENGIN|CONDUITE D.?ENGIN/ },
  { k: "chauffeur", libelle: "Chauffeur", re: /CHAUFF|CONDUITE POIDS|CONDUCTEUR/ },
  { k: "mecanicien", libelle: "Mécanicien", re: /MECANI/ },
  { k: "soudeur", libelle: "Soudeur", re: /SOUD/ },
  { k: "electricien", libelle: "Électricien", re: /ELECTRI/ },
  { k: "pneumaticien", libelle: "Pneumaticien", re: /PNEU/ },
  { k: "graisseur", libelle: "Graisseur", re: /GRAISS/ },
  { k: "debacheur", libelle: "Débâcheur", re: /BACH/ },
  { k: "coursier", libelle: "Coursier", re: /COURSIER/ },
  { k: "magasinier", libelle: "Magasinier", re: /MAGASIN/ },
  { k: "gardien", libelle: "Gardien", re: /GARDIEN|VIGILE/ },
];
/** Famille de métier d'une personne (fonction ou poste, sinon catégorie) ; à défaut, la fonction exacte */
export function familleMetier(p) {
  const f = sansAccents(p?.fonction || p?.poste || "");
  for (const x of FAMILLES_METIER) if (x.re.test(f)) return x.k;
  const c = sansAccents(p?.categorie || "");
  if (/CONDUITE D.?ENGIN/.test(c)) return "operateur";
  if (/CONDUITE POIDS/.test(c)) return "chauffeur";
  return f ? `f:${f}` : "";
}
export const libelleFamille = (k) => FAMILLES_METIER.find((x) => x.k === k)?.libelle || String(k || "").replace(/^f:/, "").toLowerCase().replace(/^./, (c) => c.toUpperCase()) || "?";
export const messageFamille = (k) => `Un ${libelleFamille(k).toLowerCase()} ne peut être remplacé que par un ${libelleFamille(k).toLowerCase()}.`;

export const MOTIFS_REMPLACEMENT = [
  "Fin de rotation (départ en repos)", "Panne qui a bloqué la journée", "Maladie", "Congé / permission", "Absence",
  "Sanction", "Départ de l'entreprise", "Renfort", "Autre (à préciser)",
];
export const AUTRE_MOTIF_R = "Autre (à préciser)";
export const JOURS_FENETRE = 30;
export const JOURS_MAX_AVANCE = 60;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (d, n) => iso(Date.parse(`${d}T12:00:00Z`) + n * 864e5);

/** Jours travaillés sur les 30 derniers jours (demi-journée = 0,5) à partir de l'index des rotations */
export function joursTravailles30(x, aujourdhui) {
  const depuis = plus(aujourdhui, -(JOURS_FENETRE - 1));
  let n = 0;
  for (const [d, part] of x?.travail || []) if (d >= depuis && d <= aujourdhui) n += part;
  return n;
}

/**
 * Remplaçants possibles : personnes de la même famille de métier, sans la personne remplacée ; « toujours en priorité
 * ceux qui ont le moins travaillé » (30 derniers jours), puis les plus longtemps en repos, puis par nom.
 * `personnel` = [{ nom, poste, categorie, site, telephone }], `index` = index des rotations (Map clé → entrée),
 * `exclus` = clés à écarter (sanction en cours…). → [{ nom, poste, site, telephone, joursTravailles, enRepos, joursRepos,
 *   auTravailAujourdhui, siteAujourdhui }]
 */
export function candidatsRemplacement(cible, personnel = [], index = new Map(), aujourdhui, { joursDeRepos, exclus = new Set(), maintenant = Date.now() } = {}) {
  const famille = familleMetier(cible);
  if (!famille) return { famille: "", candidats: [] };
  const cleCible = clePersonneR(cible?.nom);
  const vus = new Set();
  const r = [];
  for (const p of personnel) {
    const cle = clePersonneR(p?.nom);
    if (!cle || cle === cleCible || vus.has(cle) || exclus.has(cle)) continue;
    if (familleMetier(p) !== famille) continue;
    vus.add(cle);
    const x = index.get(cle);
    const repos = joursDeRepos ? joursDeRepos(x, aujourdhui, maintenant) : { enRepos: false, jours: 0 };
    const siteJour = x?.sites?.get?.(aujourdhui) || "";
    r.push({ nom: p.nom, poste: p.poste || p.fonction || "", site: p.site || "", telephone: p.telephone || "",
      joursTravailles: joursTravailles30(x, aujourdhui), enRepos: !!repos.enRepos, joursRepos: repos.jours || 0,
      auTravailAujourdhui: !!x?.travail?.has?.(aujourdhui), siteAujourdhui: siteJour });
  }
  // Ordre de préférence (Mme SOULAMA, 16/12/2026) : les disponibles (pas au travail aujourd'hui) d'abord, et parmi eux
  // ceux qui ont le moins travaillé ; puis les personnes déjà au travail aujourd'hui, dans le même ordre.
  for (const c of r) c.disponible = !c.auTravailAujourdhui;
  r.sort((a, b) => Number(b.disponible) - Number(a.disponible) || a.joursTravailles - b.joursTravailles || b.joursRepos - a.joursRepos || String(a.nom).localeCompare(String(b.nom)));
  r.forEach((c, i) => { c.rang = i + 1; });
  return { famille, candidats: r };
}

/** Contrôle d'un remplacement saisi (liste d'erreurs) */
export function controlerRemplacement(v, { aujourdhui, familleRemplace, familleRemplacant } = {}) {
  const e = [];
  if (!String(v?.remplace || "").trim()) e.push("Choisir la personne à remplacer.");
  if (v?.sansRemplacant) { /* « Pas de remplaçant » : la personne part sans être remplacée */ }
  else if (!String(v?.remplacant || "").trim()) e.push("Choisir le remplaçant, ou « Pas de remplaçant ».");
  else if (clePersonneR(v.remplace) === clePersonneR(v.remplacant)) e.push("Le remplaçant doit être une autre personne.");
  if (!v?.sansRemplacant && familleRemplace && familleRemplacant && familleRemplace !== familleRemplacant) e.push(messageFamille(familleRemplace));
  if (!String(v?.site || "").trim()) e.push(v?.sansRemplacant ? "Choisir le site concerné." : "Choisir le site où le remplaçant doit travailler.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v?.dateDebut || ""))) e.push(v?.sansRemplacant ? "Indiquer la date de départ." : "Indiquer la date à laquelle le remplaçant commence.");
  else if (aujourdhui && v.dateDebut < aujourdhui) e.push("La date de début ne peut pas être dans le passé.");
  else if (aujourdhui && v.dateDebut > plus(aujourdhui, JOURS_MAX_AVANCE)) e.push(`La date de début ne peut pas dépasser ${JOURS_MAX_AVANCE} jours.`);
  if (!MOTIFS_REMPLACEMENT.includes(v?.motif)) e.push("Choisir le motif du remplacement.");
  else if (v.motif === AUTRE_MOTIF_R && String(v.precision || "").trim().length < 4) e.push("Préciser le motif.");
  return e;
}

const dans = (l, uid) => (Array.isArray(l) ? l : []).some((x) => x?.uid === uid);
/** Désigner un remplaçant : superviseurs (tous sites), coordinateurs et responsables des Opérations, RH, Direction, support */
export function peutDesigner(u, { cfgOps = {}, rhUids = [] } = {}) {
  if (!u) return false;
  if (u.support || u.roleCaisse === "DG" || u.c === "DG") return true;
  if (dans(cfgOps.superviseurs, u.uid) || dans(cfgOps.coordinateurs, u.uid) || dans(cfgOps.responsables, u.uid)) return true;
  if ((rhUids || []).includes(u.uid)) return true;
  return false;
}

export const STATUTS_REMPLACEMENT = {
  transport_a_completer: { libelle: "Demande de transport à compléter", couleur: "#ED7D31" },
  transport_demande: { libelle: "Transport demandé", couleur: "#2F75B5" },
  sans_remplacant: { libelle: "Pas de remplaçant", couleur: "#64748B" },
  annule: { libelle: "Annulé", couleur: "#808080" },
};
const fr = (d) => String(d || "").split("-").reverse().join("/");
export const libelleMotifR = (r) => (r?.motif === AUTRE_MOTIF_R ? r.precision || "Autre" : `${r?.motif || ""}${r?.precision ? ` (${r.precision})` : ""}`);
export const messageRemplacement = (r) => ({
  titre: `Remplacement : ${r.remplacant} remplace ${r.remplace}`,
  corps: `${r.remplacant} commence à ${r.site} le ${fr(r.dateDebut)} (${libelleMotifR(r)}). Demande de transport à compléter dans l'application (montant et n° Wave).`,
});
/** « Pas de remplaçant » (Mme SOULAMA, 16/12/2026) : la personne part, personne n'est désigné, pas de transport */
export const messageSansRemplacant = (r) => ({
  titre: `${r.remplace} : pas de remplaçant`,
  corps: `${r.remplace} quitte ${r.site} le ${fr(r.dateDebut)} (${libelleMotifR(r)}) sans être remplacé(e).`,
});
export const messageRemplacant = (r) => ({
  titre: "Vous êtes désigné(e) pour un remplacement",
  corps: `Vous remplacez ${r.remplace} à ${r.site} à partir du ${fr(r.dateDebut)}. Votre superviseur vous contactera pour le transport.`,
});
/** Ligne de transport préremplie pour la demande à compléter (remontée sur site du remplaçant) */
export const ligneTransport = (r) => ({ lib: `Remontée sur ${r.site} : remplacement de ${r.remplace}`, sens: "remontee", nom: r.remplacant, wave: r.wave || r.telephone || "", montant: "" });
