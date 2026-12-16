// =============================================================
// Rapports d'activité (Mme SOULAMA, 16/12/2026 : « un module rapport avec les rapports journalier, hebdomadaire et
// mensuel ; le nombre de camions qui ont travaillé par rapport à la flotte intégrale, sur l'ensemble de la flotte et par
// site ; pareil pour les salariés sur site »).
// Chaque jour est lu comme l'accueil des Opérations (même calcul : indicateursAccueilOps) :
//   - un camion ou engin « a travaillé » ce jour-là d'après le superviseur (annonce du matin, clôture du soir), sinon un
//     convoi parti ou le pointage de son chauffeur ;
//   - un salarié « sur le site » a pointé sur le site (au travail ou non, ni congé ni mission) ; « au travail » d'après la
//     situation pointée.
// Flotte intégrale = registre du parc en service, hors attelages ; flotte d'un site = engins rattachés à ce site
// (Maintenance / affectation des Opérations), chacun une seule fois ; les engins sans site sont rangés à part.
// Aucune dépendance Firebase.
// =============================================================
import { siteActuel } from "../sites.js";

export const PERIODES_RAPPORT = {
  jour: { libelle: "Journalier", court: "Jour" },
  semaine: { libelle: "Hebdomadaire", court: "Semaine" },
  mois: { libelle: "Mensuel", court: "Mois" },
};
export const SANS_SITE = "Sans site";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const cle = (p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const fr = (d) => d.split("-").reverse().join("/");

/**
 * Jours couverts par le rapport : la journée, la semaine du lundi au dimanche, ou le mois civil ; jamais après
 * aujourd'hui (un rapport de la semaine ou du mois en cours s'arrête à aujourd'hui).
 */
export function bornesRapport(periode, date, aujourdhui) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) && date <= aujourdhui ? date : aujourdhui;
  let debut = d; let fin = d;
  if (periode === "semaine") {
    const jour = new Date(`${d}T12:00:00Z`).getUTCDay() || 7; // lundi = 1
    debut = ajouterJours(d, 1 - jour); fin = ajouterJours(debut, 6);
  } else if (periode === "mois") {
    debut = `${d.slice(0, 7)}-01`;
    const [a, m] = d.split("-").map(Number);
    fin = `${d.slice(0, 7)}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  }
  const finLue = fin > aujourdhui ? aujourdhui : fin;
  const jours = [];
  for (let x = debut; x <= finLue; x = ajouterJours(x, 1)) jours.push(x);
  const [a, m] = d.split("-").map(Number);
  const libelle = periode === "mois" ? `${MOIS[m - 1]} ${a}` : periode === "semaine" ? `semaine du ${fr(debut)} au ${fr(fin)}` : fr(d);
  return { periode: PERIODES_RAPPORT[periode] ? periode : "jour", date: d, debut, fin, finLue, jours, libelle, enCours: fin >= aujourdhui };
}
/** Date de la période précédente / suivante (pour les flèches) */
export function datePeriodeVoisine(periode, date, sens) {
  if (periode === "semaine") return ajouterJours(date, 7 * sens);
  if (periode === "mois") {
    const [a, m] = date.split("-").map(Number);
    const n = new Date(Date.UTC(a, m - 1 + sens, 1));
    return n.toISOString().slice(0, 10);
  }
  return ajouterJours(date, sens);
}

const typeEngin = (e) => (/CHANTIER|ENGIN/i.test(String(e?.famille || "")) || e?.compteur === "h" ? "Engin" : "Camion");
/**
 * Flotte intégrale : registre du parc en service, hors attelages (sans compteur) ; site = celui de la Maintenance
 * (`mnt_parc`, rattaché à l'affectation des Opérations), sinon « Sans site ».
 */
export function flotteIntegrale(registre = [], parc = []) {
  const siteParc = new Map(parc.map((m) => [cle(m.immat || m.cle), m]));
  return registre.filter((e) => !e.retire && e.compteur && e.famille !== "ATTELAGES").map((e) => {
    const k = cle(e.id);
    const m = siteParc.get(k) || (e.alias || []).map((a) => siteParc.get(cle(a))).find(Boolean);
    const site = m?.site && !m.retire ? siteActuel(m.site) || m.site : "";
    return { cle: k, nom: String(e.id).toUpperCase(), type: typeEngin(e), famille: e.famille || "", site: site || SANS_SITE, alias: (e.alias || []).map(cle) };
  });
}

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/**
 * @param jours    dates du rapport
 * @param parJour  { [date]: { vehicules: lignes « vehicules » de indicateursAccueilOps, personnes: lignes « surplace » } }
 * @param flotte   flotteIntegrale(...)
 * @param effectif nombre de salariés de la liste du personnel
 */
export function syntheseRapport({ jours = [], parJour = {}, flotte = [], effectif = 0 }) {
  const parCle = new Map();
  for (const e of flotte) { parCle.set(e.cle, e); for (const a of e.alias || []) if (!parCle.has(a)) parCle.set(a, e); }
  const sites = new Map();
  const site = (nom) => {
    if (!sites.has(nom)) sites.set(nom, { site: nom, flotte: new Set(), camions: new Map(), salaries: new Map() });
    return sites.get(nom);
  };
  for (const e of flotte) site(e.site).flotte.add(e.cle);

  const camions = new Map(); // clé canonique → { nom, type, dansFlotte, jours:Set, sites:Set }
  const salaries = new Map(); // clé → { nom, fonction, travail:Set, surSite:Set, sites:Set }
  const serie = [];
  for (const date of jours) {
    const j = parJour[date] || {};
    let nC = 0; const vusC = new Set();
    for (const v of j.vehicules || []) {
      if (v.etat !== "travail") continue;
      const f = parCle.get(cle(v.nom)) || parCle.get(cle(v.cle));
      const k = f?.cle || cle(v.nom);
      if (!k || vusC.has(k)) continue;
      vusC.add(k); nC += 1;
      const s = siteActuel(v.site) || v.site || SANS_SITE;
      const c = camions.get(k) || { cle: k, nom: f?.nom || String(v.nom).toUpperCase(), type: f?.type || v.type || "Camion", dansFlotte: !!f, siteFlotte: f?.site || "", sousTraitant: v.sousTraitant || "", jours: new Set(), sites: new Set() };
      c.jours.add(date); c.sites.add(s); camions.set(k, c);
      const ps = site(s).camions; ps.set(k, (ps.get(k) || 0) + 1);
    }
    let nT = 0; let nS = 0; const vusP = new Set();
    for (const p of j.personnes || []) {
      const k = p.cle || p.nom;
      if (!k || vusP.has(k)) continue;
      vusP.add(k); nS += 1; if (p.travail) nT += 1;
      const s = siteActuel(p.site) || p.site || SANS_SITE;
      const x = salaries.get(k) || { cle: k, nom: p.nom, fonction: p.fonction || "", travail: new Set(), surSite: new Set(), sites: new Set() };
      x.surSite.add(date); if (p.travail) x.travail.add(date); x.sites.add(s); if (!x.fonction && p.fonction) x.fonction = p.fonction;
      salaries.set(k, x);
      const ps = site(s).salaries; const y = ps.get(k) || { surSite: 0, travail: 0 };
      y.surSite += 1; if (p.travail) y.travail += 1; ps.set(k, y);
    }
    serie.push({ date, camions: nC, salariesTravail: nT, salariesSurSite: nS });
  }

  const nbJours = jours.length || 1;
  const joursCamion = [...camions.values()].reduce((s, c) => s + c.jours.size, 0);
  const joursPersonne = [...salaries.values()].reduce((s, x) => s + x.travail.size, 0);
  const travailFlotte = [...camions.values()].filter((c) => c.dansFlotte).length;
  const ensemble = {
    flotte: flotte.length, flotteCamions: flotte.filter((e) => e.type === "Camion").length, flotteEngins: flotte.filter((e) => e.type === "Engin").length,
    camionsTravail: travailFlotte, horsFlotte: camions.size - travailFlotte, tauxCamions: pct(travailFlotte, flotte.length),
    camionsTravailCamions: [...camions.values()].filter((c) => c.dansFlotte && c.type === "Camion").length,
    camionsTravailEngins: [...camions.values()].filter((c) => c.dansFlotte && c.type === "Engin").length,
    joursCamion, joursPossibles: flotte.length * nbJours, tauxUtilisation: pct(joursCamion, flotte.length * nbJours),
    moyenneCamionsJour: Math.round((joursCamion / nbJours) * 10) / 10,
    effectif, salariesSurSite: salaries.size, salariesTravail: [...salaries.values()].filter((x) => x.travail.size).length,
    joursPersonne, moyenneSalariesJour: Math.round((joursPersonne / nbJours) * 10) / 10,
  };
  ensemble.tauxSalaries = pct(ensemble.salariesTravail, ensemble.salariesSurSite);
  ensemble.tauxEffectif = pct(ensemble.salariesTravail, effectif);

  const lignesSites = [...sites.values()].map((s) => {
    const travailles = [...s.camions.keys()];
    const deLaFlotte = travailles.filter((k) => s.flotte.has(k)).length;
    const persos = [...s.salaries.values()];
    const salTravail = persos.filter((y) => y.travail > 0).length;
    const jc = [...s.camions.values()].reduce((a, b) => a + b, 0);
    const jp = persos.reduce((a, y) => a + y.travail, 0);
    return {
      site: s.site, flotte: s.flotte.size, camionsTravail: travailles.length, deLaFlotte, venusAilleurs: travailles.length - deLaFlotte,
      tauxCamions: pct(deLaFlotte, s.flotte.size), joursCamion: jc, tauxUtilisation: pct(jc, s.flotte.size * nbJours),
      salariesSurSite: persos.length, salariesTravail: salTravail, tauxSalaries: pct(salTravail, persos.length), joursPersonne: jp,
    };
  }).filter((l) => l.flotte || l.camionsTravail || l.salariesSurSite)
    .sort((a, b) => (a.site === SANS_SITE) - (b.site === SANS_SITE) || b.camionsTravail + b.salariesSurSite - (a.camionsTravail + a.salariesSurSite) || a.site.localeCompare(b.site));

  // Détail de chaque site : camions qui ont travaillé, ceux de sa flotte qui n'ont pas travaillé, salariés
  const details = {};
  for (const s of sites.values()) {
    const travailles = [...s.camions.entries()].map(([k, n]) => {
      const c = camions.get(k);
      return { cle: k, nom: c.nom, type: c.type, jours: n, deLaFlotte: s.flotte.has(k), siteFlotte: c.siteFlotte, sousTraitant: c.sousTraitant };
    }).sort((a, b) => b.jours - a.jours || a.nom.localeCompare(b.nom));
    const inactifs = [...s.flotte].filter((k) => !s.camions.has(k)).map((k) => parCle.get(k)).filter(Boolean)
      .map((e) => ({ cle: e.cle, nom: e.nom, type: e.type, travailleAilleurs: camions.has(e.cle) ? [...camions.get(e.cle).sites].join(", ") : "" }))
      .sort((a, b) => a.nom.localeCompare(b.nom));
    const sal = [...s.salaries.entries()].map(([k, y]) => ({ cle: k, nom: salaries.get(k).nom, fonction: salaries.get(k).fonction, joursTravail: y.travail, joursSurSite: y.surSite }))
      .sort((a, b) => b.joursTravail - a.joursTravail || a.nom.localeCompare(b.nom));
    details[s.site] = { camions: travailles, inactifs, salaries: sal };
  }
  return { ensemble, sites: lignesSites, serie, details, nbJours: jours.length };
}

/** Lignes pour l'export Excel */
export function lignesExportRapport(r, bornes) {
  const e = r.ensemble;
  const L = [["Rapport d'activité", PERIODES_RAPPORT[bornes.periode].libelle, bornes.libelle], [],
    ["Ensemble", "Flotte intégrale", "Camions / engins ayant travaillé", "Taux", "Jours-camion", "Utilisation", "Effectif", "Salariés sur site", "Salariés au travail", "Taux", "Jours-personne"],
    ["Toute la flotte", e.flotte, e.camionsTravail, e.tauxCamions ?? "", e.joursCamion, e.tauxUtilisation ?? "", e.effectif, e.salariesSurSite, e.salariesTravail, e.tauxSalaries ?? "", e.joursPersonne], [],
    ["Site", "Flotte du site", "Ont travaillé", "dont de la flotte du site", "Taux", "Jours-camion", "Utilisation", "Salariés sur site", "Salariés au travail", "Taux", "Jours-personne"],
    ...r.sites.map((s) => [s.site, s.flotte, s.camionsTravail, s.deLaFlotte, s.tauxCamions ?? "", s.joursCamion, s.tauxUtilisation ?? "", s.salariesSurSite, s.salariesTravail, s.tauxSalaries ?? "", s.joursPersonne])];
  if (r.serie.length > 1) L.push([], ["Jour", "Camions / engins ayant travaillé", "Salariés sur site", "Salariés au travail"], ...r.serie.map((x) => [fr(x.date), x.camions, x.salariesSurSite, x.salariesTravail]));
  return L;
}
