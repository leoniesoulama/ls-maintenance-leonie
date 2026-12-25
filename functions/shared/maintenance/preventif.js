// =============================================================
// Planification préventive (v516, Mme SOULAMA, 20/12/2026 : « ajouter dans ce module maintenance un onglet
// planification préventive »). Rassemble ce qui doit être fait AVANT la panne, sur 60 jours :
// - vidanges (kilométrage ou heures moyens des 30 derniers jours, planification.js) ;
// - papiers : visite technique, assurance, carte de transport (échéances, rapports/maintenance.js) ;
// - pneus de moins de 3 mm (à remplacer).
// Rangé par période (en retard, cette semaine, semaine prochaine, dans le mois, dans 1 à 2 mois, à compléter),
// par site et par type. Part du préventif du mois = entretiens faits / (entretiens + pannes déclarées).
// Aucune dépendance Firebase.
// =============================================================
export const HORIZON_PREVENTIF = 60;
/** v583 : les papiers se renouvellent avec un délai (palier 90 jours des dossiers) : on les voit sur 90 jours */
export const HORIZON_ADMINISTRATIF = 90;
export const SEUIL_PNEU_MM = 3;

/**
 * v583 (25/12/2026, Mme SOULAMA : « tu as mélangé la planification administrative et la planification maintenance
 * préventive ; il faut séparer ; au niveau de la maintenance, il faut toujours séparer l'administratif et maintenance ») :
 * chaque type appartient à un domaine, maintenance ou administratif, jamais mélangés à l'écran ni dans les exports.
 */
export const DOMAINES_PREVENTIF = {
  maintenance: { nom: "Maintenance préventive", court: "Maintenance", sous: "Vidanges, travaux du plan d'entretien, pneus", horizon: HORIZON_PREVENTIF },
  administratif: { nom: "Planification administrative", court: "Administratif", sous: "Papiers des engins : visite technique, assurance, carte de transport", horizon: HORIZON_ADMINISTRATIF },
};
export const TYPES_PREVENTIF = {
  vidange: { nom: "Vidange", groupe: "entretien", domaine: "maintenance" },
  plan: { nom: "Plan d'entretien", groupe: "plan", domaine: "maintenance" },
  pneu: { nom: "Pneu à remplacer", groupe: "pneus", domaine: "maintenance" },
  vt: { nom: "Visite technique", groupe: "papiers", domaine: "administratif" },
  assurance: { nom: "Assurance", groupe: "papiers", domaine: "administratif" },
  carte_transport: { nom: "Carte de transport", groupe: "papiers", domaine: "administratif" },
};
export const GROUPES_PREVENTIF = [
  { k: "entretien", nom: "Vidanges", domaine: "maintenance" },
  { k: "plan", nom: "Plan", domaine: "maintenance" },
  { k: "pneus", nom: "Pneus", domaine: "maintenance" },
  { k: "papiers", nom: "Papiers", domaine: "administratif" },
];
export const PERIODES_PREVENTIF = [
  { k: "retard", nom: "En retard", sous: "À faire tout de suite" },
  { k: "semaine", nom: "Cette semaine", sous: "Dans les 7 jours" },
  { k: "suivante", nom: "Semaine prochaine", sous: "Dans 8 à 14 jours" },
  { k: "mois", nom: "Dans le mois", sous: "Dans 15 à 30 jours" },
  { k: "plus_tard", nom: "Plus tard", sous: "Dans plus de 30 jours" },
  { k: "a_completer", nom: "À compléter", sous: "Données manquantes pour calculer la date" },
];

/** Domaine d'un type de tâche (maintenance par défaut) */
export const domaineDe = (type) => TYPES_PREVENTIF[type]?.domaine || "maintenance";
/** Tâches d'un seul domaine */
export const duDomaine = (taches = [], domaine) => (domaine ? taches.filter((t) => domaineDe(t.type) === domaine) : taches);
/** Types d'un domaine, dans l'ordre */
export const typesDuDomaine = (domaine) => Object.entries(TYPES_PREVENTIF).filter(([, t]) => !domaine || t.domaine === domaine).map(([k, t]) => ({ k, ...t }));
/** Entretiens comptés comme préventifs dans la part du mois */
export const TYPES_SAISIE_PREVENTIVE = ["vidange", "maintenance_journaliere"];

const JOUR = 86400000;
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fr = (d) => String(d || "").split("-").reverse().join("/");
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * JOUR).toISOString().slice(0, 10);
const nombre = (n) => Math.round(Math.abs(Number(n) || 0)).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ");

/** Période d'une tâche d'après le nombre de jours avant l'échéance (négatif ou 0 avec retard = en retard) */
export function periodeDe(j, enRetard = false) {
  if (j == null || !Number.isFinite(j)) return "a_completer";
  if (enRetard || j < 0) return "retard";
  if (j <= 7) return "semaine";
  if (j <= 14) return "suivante";
  if (j <= 30) return "mois";
  return "plus_tard";
}

/**
 * Tâches préventives.
 * @param plan     planification() avec `site` ajouté
 * @param papiers  echeancesBrutes() sur l'horizon
 * @param pneus    pneus montés { serial, immat, position, sculpture }
 * @param sitesParc Map(cle immat → site)
 */
export function tachesPreventives({ plan = [], papiers = [], pneus = [], aujourdhui, horizon = HORIZON_PREVENTIF, horizonPapiers = horizon, sitesParc = new Map() }) {
  const t = [];
  for (const p of plan) {
    const e = p.prochaine; if (!e || !p.engin?.id) continue;
    const retard = e.statut === "retard";
    const j = retard ? 0 : e.joursRestants;
    if (!retard && j != null && j > horizon) continue;
    const unite = p.unite || "km";
    const periode = e.statut === "inconnu" ? "a_completer" : periodeDe(j, retard);
    // Avancement de l'intervalle (0 = vidange qui vient d'être faite, 1 = échéance) : barre de progression à l'écran
    const base = e.derniere?.valeur, fin = e.prochain, cpt = p.dernier?.valeur;
    const avancement = Number.isFinite(base) && Number.isFinite(fin) && Number.isFinite(cpt) && fin > base ? Math.max(0, (cpt - base) / (fin - base)) : (retard ? 1 : null);
    t.push({
      avancement: avancement == null ? null : Math.round(avancement * 100) / 100,
      cle: `vidange-${p.engin.id}`, type: "vidange", engin: p.engin.id, marque: p.engin.marque || "", site: p.site || "", periode,
      date: periode === "a_completer" ? null : (retard ? aujourdhui : e.datePrevue), j: periode === "a_completer" ? null : j,
      detail: periode === "a_completer" ? (e.manque || "Données manquantes")
        : retard ? `Dépassée de ${nombre(e.reste)} ${unite} (prévue à ${nombre(e.prochain)} ${unite})`
          : `À ${nombre(e.prochain)} ${unite} · reste ${nombre(e.reste)} ${unite}${p.moyenne?.moyenne ? ` · ${nombre(p.moyenne.moyenne)} ${unite}/jour` : ""}`,
      dernier: p.dernier ? `${nombre(p.dernier.valeur)} ${unite} le ${fr(p.dernier.date)}` : "",
      derniere: e.derniere ? `${nombre(e.derniere.valeur)} ${unite} le ${fr(e.derniere.date)}` : "",
    });
  }
  for (const x of papiers) {
    if (x.manque || !x.date) {
      t.push({ cle: `${x.doc}-${x.engin}`, type: x.doc, engin: x.engin, site: x.site || "", periode: "a_completer", date: null, j: null, avancement: null, manque: true,
        detail: `${x.nom} : aucune date d'échéance enregistrée` });
      continue;
    }
    if (x.j > horizonPapiers) continue;
    const periode = periodeDe(x.j, x.expire);
    t.push({
      cle: `${x.doc}-${x.engin}`, type: x.doc, engin: x.engin, site: x.site || "", periode, date: x.date, j: x.j,
      // Papier valable un an : avancement = part de l'année écoulée
      avancement: Math.round(Math.max(0, 1 - x.j / 365) * 100) / 100,
      detail: x.expire ? `${x.nom} expirée le ${fr(x.date)}` : `${x.nom} : échéance le ${fr(x.date)}`,
    });
  }
  for (const n of pneus) {
    const mm = Number(n.sculpture);
    if (n.sculpture == null || n.sculpture === "" || !Number.isFinite(mm) || mm >= SEUIL_PNEU_MM) continue;
    const immat = String(n.immat || "").toUpperCase();
    const periode = mm < 2 ? "retard" : "semaine";
    t.push({
      cle: `pneu-${n.serial || n.id}`, type: "pneu", engin: immat, site: sitesParc.get(cle(immat)) || "", periode, date: aujourdhui, j: 0,
      // Usure vers la limite de 3 mm (on compte un pneu neuf à 15 mm)
      avancement: Math.round(Math.min(1.2, (15 - mm) / 12) * 100) / 100,
      detail: `${n.position || "Position ?"} · n° ${n.serial || "?"} · ${String(mm).replace(".", ",")} mm`,
    });
  }
  const ordre = Object.fromEntries(PERIODES_PREVENTIF.map((p, i) => [p.k, i]));
  return t.sort((a, b) => ordre[a.periode] - ordre[b.periode] || (a.j ?? 1e9) - (b.j ?? 1e9) || String(a.engin).localeCompare(String(b.engin)));
}

/** Compteurs par période, par groupe et par site */
export function resumePreventif(taches = []) {
  const periodes = Object.fromEntries(PERIODES_PREVENTIF.map((p) => [p.k, 0]));
  const groupes = Object.fromEntries(GROUPES_PREVENTIF.map((g) => [g.k, 0]));
  const sites = new Map();
  for (const t of taches) {
    periodes[t.periode] += 1;
    groupes[TYPES_PREVENTIF[t.type]?.groupe || "entretien"] += 1;
    const s = t.site || "Sans site";
    if (!sites.has(s)) sites.set(s, { site: s, total: 0, retard: 0, semaine: 0, mois: 0, a_completer: 0 });
    const x = sites.get(s);
    x.total += 1;
    if (t.periode === "retard") x.retard += 1;
    else if (t.periode === "semaine") x.semaine += 1;
    else if (t.periode === "suivante" || t.periode === "mois") x.mois += 1;
    else if (t.periode === "a_completer") x.a_completer += 1;
  }
  const enRetard = new Set(taches.filter((t) => t.periode === "retard").map((t) => cle(t.engin)));
  const aCompleter = new Set(taches.filter((t) => t.periode === "a_completer").map((t) => cle(t.engin)));
  return {
    total: taches.length, periodes, groupes, enginsEnRetard: enRetard.size, enginsACompleter: aCompleter.size,
    sites: [...sites.values()].sort((a, b) => b.retard - a.retard || b.semaine - a.semaine || a.site.localeCompare(b.site, "fr")),
  };
}

/**
 * Part du préventif du mois : entretiens faits (vidanges, maintenances journalières) / (entretiens + pannes déclarées).
 * Doublons de pannes exclus.
 */
export function partPreventif({ entries = [], mois, msDe = (t) => Date.parse(t) || 0 }) {
  const duMois = (e) => { const t = msDe(e.ts); return t && new Date(t).toISOString().slice(0, 7) === mois; };
  const ligne = (e) => ({ cle: e.id, titre: `${String(e.camion || "Sans engin").toUpperCase()}`, site: e.site || "", date: new Date(msDe(e.ts)).toISOString().slice(0, 10),
    type: e.type, detail: String(e.description || "").slice(0, 120), ticket: e.ticket_numero || e.ot_numero || "" });
  const preventifs = entries.filter((e) => TYPES_SAISIE_PREVENTIVE.includes(e.type) && duMois(e)).map(ligne);
  const pannes = entries.filter((e) => (e.type === "panne" || (e.type === "accident" && e.accident_immobilise)) && !e.doublon_de && duMois(e)).map(ligne);
  const total = preventifs.length + pannes.length;
  return { mois, preventifs, pannes, pct: total ? Math.round((preventifs.length / total) * 100) : null };
}

/**
 * Taux de conformité d'un domaine : part de la flotte sans aucune échéance en retard
 * (et, pour l'administratif, sans papier dont la date manque).
 */
export function conformite(taches = [], flotte = 0, domaine = "maintenance") {
  const nok = new Set(taches.filter((t) => t.periode === "retard" || (domaine === "administratif" && t.periode === "a_completer")).map((t) => cle(t.engin)));
  const total = Math.max(flotte, nok.size);
  return { total, nonConformes: nok.size, aJour: total - nok.size, pct: total ? Math.round(((total - nok.size) / total) * 100) : null };
}

/** Lignes pour l'export Excel et PDF (un seul domaine à la fois) */
export function lignesExportPreventif(taches = [], titre = "", domaine = "") {
  const nomP = Object.fromEntries(PERIODES_PREVENTIF.map((p) => [p.k, p.nom]));
  const liste = duDomaine(taches, domaine);
  const nomD = DOMAINES_PREVENTIF[domaine]?.nom || "Planification préventive";
  const r = resumePreventif(liste);
  return [
    [`${nomD}${titre ? ` — ${titre}` : ""}`], [],
    ["Résumé"],
    ...PERIODES_PREVENTIF.map((p) => [p.nom, r.periodes[p.k]]),
    [],
    [domaine === "administratif" ? "Échéances des papiers" : "Échéances de maintenance"],
    ["Période", "Type", "Engin", "Site", "Date prévue", "Jours", "Avancement", "Détail"],
    ...liste.map((t) => [nomP[t.periode], TYPES_PREVENTIF[t.type]?.nom || t.type, t.engin, t.site, t.date ? fr(t.date) : "", t.j ?? "",
      t.avancement == null ? "" : `${Math.round(t.avancement * 100)} %`, t.detail]),
  ];
}

export { ajouterJours as ajouterJoursPreventif };
