// =============================================================
// Rapport des pannes (PDF, Excel, WhatsApp) avec le détail de chaque panne (22/12/2026, Mme SOULAMA : « les pannes doivent
// être bien visibles sans besoin de cliquer ; sur le PDF, il doit y avoir le détail de la panne ; un bouton pour envoyer
// sur le groupe WhatsApp de LS »). Produit les lignes de tableur lues par BoutonsExport : un tableau récapitulatif, puis
// une rubrique par panne (libellé : valeur). Logique pure, sans Firebase.
// =============================================================
import { detailsPanne, texteIntervention } from "./intervention.js";
import { declarantDe } from "./reparation.js";
import { numeroTicket, msDe } from "./tickets.js";
import { estRoulante, jourRoulante } from "./panne-roulante.js";

export const TYPES_RAPPORT_PANNES = { panne: "Panne", accident: "Accident", incident_pneu: "Incident pneu" };
export const estPanneDuRapport = (e) => !!e && !!TYPES_RAPPORT_PANNES[e.type];

const deux = (n) => String(n).padStart(2, "0");
// Heure d'Abidjan = UTC
export const dateHeure = (ms) => {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${deux(d.getUTCDate())}/${deux(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`;
};
const jours = (de, a) => Math.max(0, Math.floor((a - de) / 86400000));
const ferme = (e) => e.statut === "termine" || !!e.closed_at;

/** État lisible : ouverte depuis, roule encore, fermée le */
export function etatPanne(e, maintenant = Date.now()) {
  const debut = msDe(e.ts);
  if (ferme(e)) {
    const fin = msDe(e.closed_at);
    const duree = Number.isFinite(debut) && Number.isFinite(fin) ? jours(debut, fin) : null;
    return { ouverte: false, texte: `Fermée le ${dateHeure(fin) || "?"}${duree != null ? ` (${duree ? `${duree} j` : "même jour"})` : ""}` };
  }
  const n = Number.isFinite(debut) ? jours(debut, maintenant) : null;
  if (estRoulante(e)) return { ouverte: true, roule: true, texte: `Ouverte, le camion roule encore (jour ${jourRoulante(e, maintenant)})` };
  const immobilise = e.type === "panne" || (e.type === "accident" && e.accident_immobilise);
  return { ouverte: true, immobilise, texte: `${immobilise ? "Immobilisé" : "Ouverte"} depuis ${n == null ? "?" : n ? `${n} j` : "aujourd'hui"}` };
}

/** Les informations d'une panne, dans l'ordre où on les lit (aussi pour la carte de l'Historique) */
export function lignesUnePanne(e, maintenant = Date.now()) {
  const d = declarantDe(e);
  const site = [e.site, e.lieu].filter(Boolean).join(" · ");
  const intervention = texteIntervention(e);
  return [
    ["Déclarée le", dateHeure(msDe(e.ts))],
    ["Engin", String(e.camion || "").trim()],
    ["Site", site],
    ["État", etatPanne(e, maintenant).texte],
    ["Déclarée par", [d.origine, d.nom].filter(Boolean).join(" : ")],
    ["Chauffeur présent", String(e.chauffeur_nom || "").trim()],
    ["Maintenancier", intervention.texte],
    ...detailsPanne(e).map((l) => [l.libelle, l.valeur]),
    ...(e.doublon_de ? [["Remarque", "Rattachée à la panne déjà ouverte sur ce camion"]] : []),
  ].filter(([, v]) => String(v || "").trim());
}

/**
 * Lignes du rapport. pannes = saisies (panne, accident, incident pneu) ; plus récentes d'abord.
 * Ouvertes d'abord, puis fermées.
 */
export function lignesRapportPannes(pannes = [], { titre = "Rapport des pannes", sousTitre = "", maintenant = Date.now() } = {}) {
  const liste = pannes.filter(estPanneDuRapport)
    .sort((a, b) => (ferme(a) - ferme(b)) || ((msDe(b.ts) || 0) - (msDe(a.ts) || 0)));
  const ouvertes = liste.filter((e) => !ferme(e));
  const immobilises = ouvertes.filter((e) => etatPanne(e, maintenant).immobilise);
  const lignes = [[titre], [sousTitre || `Arrêté le ${dateHeure(maintenant)}`], [`${liste.length} panne(s) · ${ouvertes.length} ouverte(s) · ${immobilises.length} camion(s) immobilisé(s)`], []];
  lignes.push(["N°", "Engin", "Site", "Type", "Déclarée le", "État", "Constat", "Maintenancier"]);
  for (const e of liste) {
    lignes.push([numeroTicket(e), String(e.camion || ""), e.site || "", TYPES_RAPPORT_PANNES[e.type], dateHeure(msDe(e.ts)),
      etatPanne(e, maintenant).texte, String(e.description || "").trim(), texteIntervention(e).texte]);
  }
  for (const e of liste) {
    lignes.push([]);
    lignes.push([`${[TYPES_RAPPORT_PANNES[e.type], numeroTicket(e)].filter(Boolean).join(" ")} — ${e.camion || "engin ?"}${e.site ? ` — ${e.site}` : ""}`]);
    for (const l of lignesUnePanne(e, maintenant)) lignes.push(l);
  }
  return lignes;
}

/** Pannes du site (tickets et pannes vues seulement au pointage) → saisies pour le rapport */
export const pannesDesLignes = (lignes = []) => lignes.map((l) => (l.entree ? { ...l.entree, site: l.site || l.entree.site }
  : { id: "", type: l.type || "panne", camion: l.immat, site: l.site, ts: l.depuis, description: l.description || "", statut: "en_cours", origine: "pointage",
    chauffeur_nom: (l.chauffeurs || []).join(", "), roule: !!l.roule, roule_depuis: l.depuis }));
