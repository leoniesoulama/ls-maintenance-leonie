// =============================================================
// Module Opérations — accueil « tableau de bord » (maquette transmise par David le 17/10/2026) : chiffres clés, activité
// par site et dernières transactions. Calculé uniquement à partir des sources existantes (une seule source de vérité) :
// affectations des Opérations (site), état technique de la Maintenance (mnt_parc), convois (production, tonnage, BL),
// synthèse du Pointage (malades par site), alertes et anomalies. Aucune dépendance Firebase.
// =============================================================
import { HORS_SITE, cleVehiculeOps, estChauffeur, conducteurDe, jourLocal, joursLocation, heuresLocation, voyagesDe, moisDe } from "./index.js";
import { estIndisponible, cleMateriel } from "../maintenance/etats.js";
import { siteActuel } from "../sites.js";

// Formation du 19/10/2026 (point 9) : consulter les tableaux de bord des jours précédents (hier, ou un jour choisi)
export const PERIODES_ACCUEIL = { jour: "Aujourd'hui", hier: "Hier", date: "Un jour précis…", semaine: "7 derniers jours", mois: "Ce mois" };
/** Bornes [du, au] (AAAA-MM-JJ, heure d'Abidjan = UTC) d'une période de l'accueil ; `date` pour un jour précis */
export function bornesAccueil(periode, maintenant = Date.now(), date = "") {
  if (periode === "hier") { const h = jourLocal(maintenant - 86400000); return { du: h, au: h }; }
  if (periode === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { du: date, au: date };
  const au = jourLocal(maintenant);
  if (periode === "semaine") return { du: jourLocal(maintenant - 6 * 86400000), au };
  if (periode === "mois") return { du: `${au.slice(0, 8)}01`, au };
  return { du: au, au };
}

/** Tarif de transport d'un site (FCFA par tonne), réglé par la Direction ; null s'il n'est pas défini */
export const tarifSite = (tarifs, site) => (Number(tarifs?.[site]) > 0 ? Number(tarifs[site]) : null);

/**
 * Chiffres de l'accueil pour un site (ou tous) et une période.
 * - Camions affectés = véhicules affectés (Opérations) ; chacun compté une seule fois, dans un seul état :
 *   immobilisé (indisponible dans la Maintenance) > en production (parti en convoi dans la période) > disponible.
 * - Chauffeurs = personnes affectées dont le poste est un poste de conduite ; « en service » = conducteurs réels des
 *   convois partis dans la période.
 * - Convois réalisés = partis ou arrivés ; tonnage, CA estimé (tonnage × tarif du site de départ), BL manquants
 *   (véhicule parti sans n° de BL).
 * - Malades = journées « Malade » du Pointage du jour (synthèse par site, sans nom).
 */
export function syntheseAccueil({ contexte = "", du, au, actives = [], parc = [], convois = [], personnes = [], pointage = null, vehiculesPointes = [], alertes = [], anomalies = [], tarifs = {}, tarifsJour = {}, tarifsHeure = {}, tarifsVoyage = {}, tarifsMois = {} }) {
  const duSite = (c) => !contexte || c === contexte;
  const etatParc = new Map(parc.map((m) => [m.cle || cleMateriel(m.immat), m]));
  const cv = convois.filter((c) => c.date >= du && c.date <= au && ["en_route", "arrive"].includes(c.statut));
  const lignes = cv.flatMap((c) => (c.vehicules || []).map((l) => ({ ...l, contexte: c.contexte, convoi: c.id })));
  const enProduction = new Set(lignes.map((l) => l.cleVehicule || cleVehiculeOps(l.immat)));
  // Tableau de bord du site (13/12/2026) : un camion déclaré au travail au pointage du jour compte aussi « au travail »
  const auPointage = new Set((vehiculesPointes || []).filter(Boolean).map((v) => cleVehiculeOps(v)));
  const posteDe = new Map(personnes.map((p) => [p.cle, p]));

  const ligneSite = (site) => ({ site, camions: 0, sousTraitants: 0, engins: 0, production: 0, disponibles: 0, immobilises: 0, personnel: 0, chauffeurs: 0, malades: 0, pointes: 0, confirmes: 0, enAttente: 0, chauffeursPointes: 0, tonnage: 0, location: 0, heures: 0, ca: 0, caInconnu: false, convois: 0, blManquants: 0, travail: 0, sansCamion: 0, repos: 0, conges: 0, autres: 0 });
  const sites = new Map();
  const de = (site) => { const k = site || HORS_SITE; if (!sites.has(k)) sites.set(k, ligneSite(k)); return sites.get(k); };

  const vehicules = actives.filter((a) => a.statut !== "clos" && a.type === "vehicule" && duSite(a.contexte));
  const listeVehicules = [];
  for (const a of vehicules) {
    const l = de(a.contexte); l.camions++;
    if (a.sousTraitant) l.sousTraitants++;
    if (a.nature === "engin") l.engins++;
    const m = etatParc.get(cleMateriel(a.nom));
    const cle = a.cle || cleVehiculeOps(a.nom);
    let etat = "disponible";
    if (m && estIndisponible(m.etat)) { l.immobilises++; etat = "panne"; }
    else if (enProduction.has(cle) || auPointage.has(cle)) { l.production++; etat = "travail"; }
    else l.disponibles++;
    listeVehicules.push({ nom: a.nom, site: a.contexte, etat, etatMaintenance: m?.etat || "", motif: m?.motif || "", sousTraitant: a.sousTraitant || "", nature: a.nature || "",
      source: etat === "travail" ? (enProduction.has(cle) ? "convoi" : "pointage") : "" });
  }
  const gens = actives.filter((a) => a.statut !== "clos" && a.type === "personne" && !a.transit && duSite(a.contexte));
  for (const a of gens) {
    const l = de(a.contexte); l.personnel++;
    if (estChauffeur(posteDe.get(a.cle) || a)) l.chauffeurs++;
  }
  // Pointage → Opérations (13/12/2026) : toute personne pointée sur le site est comptée, confirmée ou en attente de validation
  for (const [brut, n] of Object.entries(pointage?.parSite || {})) {
    const site = siteActuel(brut) || brut;
    if (!duSite(site) || !(n.declares || n.malades)) continue;
    const l = de(site);
    l.malades += n.malades || 0;
    l.pointes += n.declares || 0;
    l.confirmes += n.confirmes || 0;
    l.enAttente += n.enAttente ?? Math.max(0, (n.declares || 0) - (n.confirmes || 0) - (n.retournes || 0));
    l.chauffeursPointes += n.chauffeurs || 0;
    l.travail += n.travail || 0; l.sansCamion += n.sansCamion || 0; l.repos += n.repos || 0; l.conges += n.conges || 0; l.autres += n.autres || 0;
  }
  for (const c of cv.filter((x) => duSite(x.contexte))) {
    const l = de(c.contexte); l.convois++;
    const t = tarifSite(tarifs, c.contexte);
    const tj = tarifSite(tarifsJour, c.contexte);
    const th = tarifSite(tarifsHeure, c.contexte);
    for (const v of c.vehicules || []) {
      const jours = joursLocation(v);
      if (v.facturation === "voyage" || v.facturation === "mois") {
        // Au voyage, au mois (12/12/2026) : CA = quantité × tarif du site
        const q = v.facturation === "voyage" ? voyagesDe(v) : moisDe(v);
        const tq = tarifSite(v.facturation === "voyage" ? tarifsVoyage : tarifsMois, c.contexte);
        if (v.facturation === "voyage") l.voyages = (l.voyages || 0) + q; else l.mois = (l.mois || 0) + q;
        if (q) { if (tq) l.ca += q * tq; else l.caInconnu = true; }
      } else if (v.facturation === "heure") {
        const h = heuresLocation(v);
        l.heures += h;
        if (h) { if (th) l.ca += h * th; else l.caInconnu = true; }
      } else if (v.facturation === "jour" || v.facturation === "demi_journee") {
        // Location à la journée / demi-journée (demande du 18/10/2026) : CA = jours × tarif de location du site
        l.location += jours;
        if (jours) { if (tj) l.ca += jours * tj; else l.caInconnu = true; }
      } else {
        const tonnes = Number(v.tonnage) || 0;
        l.tonnage += tonnes;
        if (tonnes) { if (t) l.ca += tonnes * t; else l.caInconnu = true; }
      }
      // Convoi repris d'un rapport WhatsApp sans rapport de BL pour la nuit (27/12/2026) : ni reçu, ni manquant
      if (!String(v.bl || "").trim() && !v.blInconnu) l.blManquants++;
    }
  }
  const lignesSites = [...sites.values()].map((l) => ({ ...l, tonnage: Math.round(l.tonnage * 10) / 10, ca: Math.round(l.ca) }))
    .sort((a, b) => (a.site === HORS_SITE) - (b.site === HORS_SITE) || b.camions - a.camions || a.site.localeCompare(b.site));
  const somme = (k) => lignesSites.reduce((s, l) => s + l[k], 0);
  const camions = somme("camions");
  const pct = (n) => (camions ? Math.round((n / camions) * 1000) / 10 : 0);
  const conducteursEnService = new Set(lignes.filter((l) => duSite(l.contexte)).map((l) => conducteurDe(l).cle).filter(Boolean));
  const anomaliesOuvertes = alertes.filter((a) => a.statut === "active" && duSite(a.contexte)).length
    + anomalies.filter((a) => !a.resoluLe && duSite(a.site)).length;
  return {
    camions, sousTraitants: somme("sousTraitants"), engins: somme("engins"), production: somme("production"), disponibles: somme("disponibles"), immobilises: somme("immobilises"),
    pctProduction: pct(somme("production")), pctDisponibles: pct(somme("disponibles")), pctImmobilises: pct(somme("immobilises")),
    chauffeurs: somme("chauffeurs"), chauffeursEnService: Math.max(conducteursEnService.size, somme("chauffeursPointes")),
    pointes: somme("pointes"), pointesConfirmes: somme("confirmes"), pointesEnAttente: somme("enAttente"), personnel: somme("personnel"), malades: somme("malades"),
    convois: somme("convois"), tonnage: Math.round(somme("tonnage") * 10) / 10, location: somme("location"), heures: somme("heures"), ca: somme("ca"), caIncomplet: lignesSites.some((l) => l.caInconnu),
    blManquants: somme("blManquants"), anomalies: anomaliesOuvertes, sites: lignesSites,
    // Personnes du jour par situation (pointage) et personnes affectées pas encore pointées
    travail: somme("travail"), sansCamion: somme("sansCamion"), repos: somme("repos"), conges: somme("conges"), autres: somme("autres"),
    nonPointes: lignesSites.reduce((t, l) => t + Math.max(0, l.personnel - l.pointes), 0),
    vehicules: listeVehicules.sort((a, b) => ["panne", "travail", "disponible"].indexOf(a.etat) - ["panne", "travail", "disponible"].indexOf(b.etat) || String(a.nom).localeCompare(String(b.nom))),
  };
}

/**
 * Synthèse du Pointage d'une journée par site (sans nom) : déclarés, au travail (camion, sans camion, mission), repos,
 * malades, congés, autres. Le site est celui déclaré, sinon l'affectation des Opérations enregistrée dans la journée.
 */
export const SITUATIONS_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];
const estConducteur = (j) => /CHAUFF|CONDUC|OPERAT|OPÉRAT/i.test(String(j.fonction || j.poste || ""));
/** État d'une journée pointée vu des Opérations (13/12/2026) : confirmée, en attente de validation du superviseur, retournée */
export function etatPointe(j) {
  if (j?.etat === "validee") return "confirme";
  if (j?.etat === "retournee") return "retourne";
  return "attente";
}
/** Camions déclarés au travail dans les journées pointées (matin, et camion pris en cours de journée) */
export function vehiculesDuPointage(jours = []) {
  const v = [];
  for (const j of jours || []) {
    if (!SITUATIONS_TRAVAIL.includes(j?.situation) || j.etat === "retournee") continue;
    if (j.details?.vehicule) v.push(j.details.vehicule);
    if (j.soir?.changement?.vehicule) v.push(j.soir.changement.vehicule);
  }
  return v;
}

export function synthesePointageJour(jours = []) {
  const parSite = {};
  for (const j of jours) {
    if (!j.situation) continue;
    const site = siteActuel(j.site || j.affectationOps?.siteAffecte || "") || "Non indiqué";
    const n = (parSite[site] ||= { declares: 0, travail: 0, sansCamion: 0, repos: 0, malades: 0, conges: 0, autres: 0, confirmes: 0, enAttente: 0, retournes: 0, chauffeurs: 0 });
    n.declares++;
    const e = etatPointe(j);
    if (e === "confirme") n.confirmes++; else if (e === "retourne") n.retournes++; else n.enAttente++;
    if (SITUATIONS_TRAVAIL.includes(j.situation)) { n.travail++; if (j.situation === "sans_camion") n.sansCamion++; if (estConducteur(j)) n.chauffeurs++; }
    else if (j.situation === "repos") n.repos++;
    else if (j.situation === "malade") n.malades++;
    else if (j.situation === "conge") n.conges++;
    else n.autres++;
  }
  return parSite;
}
