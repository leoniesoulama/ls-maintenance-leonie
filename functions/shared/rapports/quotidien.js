// =============================================================
// Rapport d'activité quotidien (Mme SOULAMA, 19/12/2026 : « chaque jour à 20 h et le matin à 8 h, le rapport d'activité
// fera un point sur l'activité : combien de camions ont travaillé, combien de chauffeurs, combien de personnes ; le chiffre
// d'affaires estimé ; le nombre de camions en panne par site et sur l'ensemble des sites ; le montant des dépenses ; une
// notification à chaque fois que le rapport sera prêt ; seulement pour M. et Mme SOULAMA, le service financier, James et
// Ibrahim »).
//   - 20 h : « Point du jour » (la journée en cours, jusqu'à 20 h) ;
//   - 8 h  : « Bilan d'hier » (la journée de la veille, nuit et saisies tardives comprises).
// Les chiffres reprennent les calculs existants (une seule source de vérité) : camions et personnes au travail = rapport
// d'activité (accueil des Opérations), chiffre d'affaires = production des convois et journées de production × tarifs du
// site, camions en panne = liste des immobilisations (état au moment du rapport), dépenses = sorties de la caisse du jour
// (paiements et acomptes, CNPS / impôts payés en espèces) et demandes de paiement créées ce jour-là.
// Aucune dépendance Firebase.
// =============================================================
import { siteActuel } from "../sites.js";
import { SANS_SITE } from "./index.js";
import { estimerCA, caPrevuJour } from "../operations/grille-ca.js";

export const MOMENTS_RAPPORT = {
  matin: { heure: 8, libelle: "Rapport de 8 h", titre: "Bilan d'hier", court: "8 h" },
  soir: { heure: 20, libelle: "Rapport de 20 h", titre: "Point du jour", court: "20 h" },
};
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const fr = (d) => String(d || "").split("-").reverse().join("/");
const cleNom = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");

/** Journée couverte : 8 h = la veille, 20 h = aujourd'hui */
export const dateDuMoment = (moment, aujourdhui) => (moment === "matin" ? ajouterJours(aujourdhui, -1) : aujourdhui);
export const idRapportQuotidien = (date, moment) => `${date}_${moment === "matin" ? "matin" : "soir"}`;
/** Moment d'une heure (planificateur) : 8 h → matin, 20 h → soir */
export const momentDeLHeure = (h) => (Number(h) === 8 ? "matin" : Number(h) === 20 ? "soir" : null);
/** Dernier rapport attendu à cette heure-ci : avant 8 h, celui de la veille à 20 h ; de 8 h à 20 h, le bilan d'hier ; après, le point du jour */
export function dernierAttendu(aujourdhui, heure) {
  if (heure >= 20) return { date: aujourdhui, moment: "soir" };
  if (heure >= 8) return { date: ajouterJours(aujourdhui, -1), moment: "matin" };
  return { date: ajouterJours(aujourdhui, -1), moment: "soir" };
}
export const titreRapport = (r) => `${MOMENTS_RAPPORT[r.moment]?.titre || "Rapport"} — ${fr(r.date)}`;

// ---------------------------------------------------------------- Accès (réservé)
// Direction (M. et Mme SOULAMA), service financier (RAF, caisse) et deux personnes nommées (responsable des opérations,
// coordinateur), dont les noms restent côté serveur (`nomsAutorises`).
const ROLES_RAPPORT = ["DG", "RAF", "CAISSE"];
export function accesRapportQuotidien(u, nomsAutorises = []) {
  if (!u?.uid) return false;
  if (u.support === true) return true;
  if (ROLES_RAPPORT.includes(u.roleCaisse || u.c)) return true;
  const k = cleNom(u.nom);
  return !!k && nomsAutorises.some((n) => cleNom(n) === k);
}
/** Affichage de la tuile (sans les noms) : rôles, ou responsable des opérations / coordinateur des Opérations ; le serveur tranche */
export function voitRapportQuotidien(u, cfgOps = {}) {
  if (!u?.uid) return false;
  if (u.support === true || ROLES_RAPPORT.includes(u.roleCaisse)) return true;
  return [...(cfgOps.responsables || []), ...(cfgOps.coordinateurs || [])].some((x) => x?.uid === u.uid);
}
export const MESSAGE_RAPPORT_RESERVE = "Le rapport d'activité quotidien est réservé à la Direction, au service financier, au responsable des opérations et au coordinateur.";

// ---------------------------------------------------------------- Calcul
const estConducteurFonction = (f) => /CHAUFF|CONDUC|OPERAT|OPÉRAT/i.test(String(f || ""));
const siteDe = (s) => {
  const premier = String(s || "").split(",")[0].trim();
  return (premier && (siteActuel(premier) || premier)) || SANS_SITE;
};
const montant = (n) => Math.round(Math.abs(Number(n) || 0));

/**
 * Dépenses d'une journée.
 * @param mouvements  caisse_mouvements de la journée (montant négatif = sortie) : paiements, acomptes, blocs, CNPS / impôts
 * @param demandes    demandes de paiement créées ce jour-là (refusées, annulées et entraînement exclues)
 */
export function depensesDuJour({ mouvements = [], demandes = [] }) {
  const sorties = mouvements.filter((m) => ["paiement", "financier"].includes(m.type) && Number(m.montant) < 0);
  const payees = sorties.map((m) => ({
    num: m.demande?.num || "", libelle: m.demande?.typeNom || m.libelle || m.demande?.type || "Dépense",
    objet: m.demande?.objet || m.note || "", benef: m.demande?.benef || "", site: siteDe(m.demande?.site), service: m.demande?.service || "",
    montant: montant(m.montant), compte: m.compte || "", at: m.at || null, demande: m.demande?.id || "",
  })).sort((a, b) => b.montant - a.montant);
  const engagees = demandes.filter((d) => d && !["refuse", "annule"].includes(d.statut) && Number(d.total) > 0 && !d.entrainement).map((d) => ({
    num: d.num || "", libelle: d.typeNom || d.type || "Dépense", objet: d.objet || "", benef: d.benef || "", site: siteDe(d.site), service: d.service || "",
    montant: montant(d.total), statut: d.statut || "", demande: d.id || "",
  })).sort((a, b) => b.montant - a.montant);
  return { payees, engagees, totalPayees: payees.reduce((s, x) => s + x.montant, 0), totalEngagees: engagees.reduce((s, x) => s + x.montant, 0) };
}

/**
 * Rapport d'une journée.
 * @param synth           syntheseRapport d'une journée (camions et salariés au travail, par site, avec le détail)
 * @param accueil         syntheseAccueil des convois de la journée (chiffre d'affaires estimé par site)
 * @param immobilisations liste des camions immobilisés au moment du rapport { immat, site, jours, cause, source }
 * @param aVerifier       camions en panne à la Maintenance mais vus au travail (états à mettre à jour)
 * @param depenses        depensesDuJour(...)
 */
export function rapportQuotidien({ date, moment, synth, accueil = {}, convois = null, cfgOps = {}, immobilisations = [], aVerifier = [], depenses = { payees: [], engagees: [] }, flotte = [], genereLe = null }) {
  const sites = new Map();
  const ligne = (nom) => {
    const s = siteActuel(nom) || nom || SANS_SITE;
    if (!sites.has(s)) sites.set(s, { site: s, flotte: 0, camionsTravail: 0, enginsTravail: 0, chauffeurs: 0, personnes: 0, surSite: 0, ca: 0, caLs: 0, caIncomplet: false, convois: 0, tonnage: 0, enPanne: 0, depensesPayees: 0, depensesEngagees: 0 });
    return sites.get(s);
  };
  const vehiculesTravail = []; const chauffeurs = []; const personnes = [];
  for (const l of synth?.sites || []) { const x = ligne(l.site); x.flotte = l.flotte || 0; }
  for (const [site, d] of Object.entries(synth?.details || {})) {
    const x = ligne(site);
    for (const c of d.camions || []) {
      if (c.type === "Engin") x.enginsTravail++; else x.camionsTravail++;
      vehiculesTravail.push({ nom: c.nom, cle: c.cle, type: c.type, site: x.site, sousTraitant: c.sousTraitant || "", horsFlotte: c.deLaFlotte === false });
    }
    for (const p of d.salaries || []) {
      x.surSite++;
      if (!(p.joursTravail > 0)) continue;
      x.personnes++;
      personnes.push({ nom: p.nom, fonction: p.fonction || "", site: x.site });
      if (estConducteurFonction(p.fonction)) { x.chauffeurs++; chauffeurs.push({ nom: p.nom, fonction: p.fonction || "", site: x.site }); }
    }
  }
  // Chiffre d'affaires (19/12/2026) : chaque camion ou engin au travail × tarif de son activité (grille du Drive) ;
  // quantité réelle des convois quand elle est saisie, sinon moyenne d'un camion par jour. Sans convois : ancien calcul.
  let estimation = null;
  for (const s of accueil?.sites || []) {
    if (!(s.ca || s.convois || s.caInconnu)) continue;
    const x = ligne(s.site);
    if (!Array.isArray(convois)) { x.ca += Math.round(Number(s.ca) || 0); x.caLs += Math.round(Number(s.ca) || 0); if (s.caInconnu) x.caIncomplet = true; }
    x.convois += s.convois || 0; x.tonnage += Number(s.tonnage) || 0;
  }
  if (Array.isArray(convois)) {
    estimation = estimerCA({ vehicules: vehiculesTravail, convois, flotte, cfg: cfgOps || {} });
    for (const l of estimation.lignes) { const x = ligne(l.site); x.ca += l.montant; x.caLs += l.partLs; if (l.manque) x.caIncomplet = true; }
    for (const n of estimation.nonChiffres) ligne(n.site).caIncomplet = true;
  }
  const typeDe = new Map(flotte.map((e) => [String(e.cle || "").toUpperCase(), e.type]));
  const pannes = immobilisations.map((m) => {
    const k = String(m.immat || m.cle || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return { immat: m.immat || m.cle || "", site: siteActuel(m.site) || m.site || SANS_SITE, jours: m.jours || null, cause: m.cause || m.motif || "", source: m.source || "", type: typeDe.get(k) || "Camion", depuis: m.debut || m.depuis || "" };
  }).sort((a, b) => (b.jours || 0) - (a.jours || 0));
  for (const p of pannes) ligne(p.site).enPanne++;
  for (const d of depenses.payees || []) ligne(d.site).depensesPayees += d.montant;
  for (const d of depenses.engagees || []) ligne(d.site).depensesEngagees += d.montant;

  const lignesSites = [...sites.values()]
    .filter((l) => l.flotte || l.camionsTravail || l.enginsTravail || l.personnes || l.surSite || l.ca || l.enPanne || l.depensesPayees || l.depensesEngagees)
    .map((l) => ({ ...l, tonnage: Math.round(l.tonnage * 10) / 10 }))
    .sort((a, b) => (a.site === SANS_SITE) - (b.site === SANS_SITE) || b.ca - a.ca || (b.camionsTravail + b.enginsTravail) - (a.camionsTravail + a.enginsTravail) || a.site.localeCompare(b.site));
  const somme = (k) => lignesSites.reduce((s, l) => s + (l[k] || 0), 0);
  const e = synth?.ensemble || {};
  const totaux = {
    ca: somme("ca"), caLs: somme("caLs"), caIncomplet: lignesSites.some((l) => l.caIncomplet), convois: somme("convois"), tonnage: Math.round(somme("tonnage") * 10) / 10,
    camionsTravail: somme("camionsTravail"), enginsTravail: somme("enginsTravail"), vehiculesTravail: somme("camionsTravail") + somme("enginsTravail"),
    flotte: e.flotte || 0, flotteCamions: e.flotteCamions || 0, flotteEngins: e.flotteEngins || 0,
    chauffeurs: somme("chauffeurs"), personnes: somme("personnes"), surSite: somme("surSite"), effectif: e.effectif || 0,
    enPanne: pannes.length, camionsEnPanne: pannes.filter((p) => p.type !== "Engin").length, enginsEnPanne: pannes.filter((p) => p.type === "Engin").length,
    depensesPayees: depenses.totalPayees ?? somme("depensesPayees"), depensesEngagees: depenses.totalEngagees ?? somme("depensesEngagees"),
    aVerifier: aVerifier.length,
  };
  totaux.tauxFlotte = totaux.flotte ? Math.round((totaux.vehiculesTravail / totaux.flotte) * 1000) / 10 : null;
  const prevu = estimation ? caPrevuJour(date, estimation.parCentre) : null;
  if (prevu) {
    totaux.caPrevu100 = prevu.total100; totaux.caPrevu70 = prevu.total70;
    const horsAutres = totaux.ca - (estimation.parCentre.AUTRES?.ca || 0);
    totaux.tauxRealisation = prevu.total100 ? Math.round((horsAutres / prevu.total100) * 1000) / 10 : null;
  }
  return {
    date, moment, titre: titreRapport({ date, moment }), genereLe, enCours: moment === "soir",
    totaux, sites: lignesSites, points: pointsDuRapport({ totaux, sites: lignesSites, pannes, aVerifier, estimation }),
    ca: estimation ? { lignes: estimation.lignes.slice(0, 400), nonChiffres: estimation.nonChiffres.slice(0, 200), viaBons: estimation.viaBons, viaMoyennes: estimation.viaMoyennes, prevu } : null,
    pannes, aVerifier: aVerifier.map((m) => ({ immat: m.immat || m.cle || "", site: siteActuel(m.site) || m.site || SANS_SITE, preuve: m.preuve || "" })),
    vehicules: vehiculesTravail.sort((a, b) => a.site.localeCompare(b.site) || a.nom.localeCompare(b.nom)),
    chauffeursListe: chauffeurs.sort((a, b) => a.site.localeCompare(b.site) || a.nom.localeCompare(b.nom)),
    personnesListe: personnes.sort((a, b) => a.site.localeCompare(b.site) || a.nom.localeCompare(b.nom)),
    depenses: { payees: (depenses.payees || []).slice(0, 200), engagees: (depenses.engagees || []).slice(0, 200) },
  };
}

const formatF = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
/** Les points à retenir, en phrases courtes */
export function pointsDuRapport({ totaux, sites, pannes = [], aVerifier = [], estimation = null }) {
  const p = [];
  const avecCa = sites.filter((s) => s.ca > 0).sort((a, b) => b.ca - a.ca);
  if (avecCa.length) p.push(`Chiffre d'affaires estimé : ${formatF(totaux.ca)}, surtout ${avecCa.slice(0, 2).map((s) => `${s.site} (${formatF(s.ca)})`).join(" et ")}.`);
  else p.push(estimation ? "Aucun chiffre d'affaires estimé : aucun camion ni engin au travail." : "Aucun chiffre d'affaires estimé : aucune production saisie dans les convois et journées de production.");
  if (estimation && totaux.caLs != null && totaux.caLs < totaux.ca) p.push(`Part revenant à LS : ${formatF(totaux.caLs)} (les sous-traitants gardent environ 69 % de leurs camions).`);
  if (totaux.caPrevu100) p.push(`CA prévu au budget pour un jour : ${formatF(totaux.caPrevu100)} (100 %), ${formatF(totaux.caPrevu70)} (70 %) ; réalisé ${String(totaux.tauxRealisation ?? 0).replace(".", ",")} % du budget à 100 %.`);
  if (estimation?.viaMoyennes) p.push(`${estimation.viaMoyennes} camion(s) ou engin(s) chiffrés à la moyenne de leur activité (pas de quantité saisie dans un convoi)${estimation.viaBons ? ` ; ${estimation.viaBons} d'après les quantités des convois` : ""}.`);
  if (estimation?.nonChiffres?.length) p.push(`${estimation.nonChiffres.length} camion(s) au travail non chiffré(s) : activité ou quantité à saisir (${estimation.nonChiffres.slice(0, 4).map((n) => n.nom).join(", ")}${estimation.nonChiffres.length > 4 ? "…" : ""}).`);
  const incomplets = sites.filter((s) => s.caIncomplet).map((s) => s.site);
  if (incomplets.length && !estimation) p.push(`Chiffre d'affaires incomplet (tarif manquant) : ${incomplets.join(", ")}.`);
  if (totaux.flotte) p.push(`${totaux.vehiculesTravail} camion(s) et engin(s) au travail sur ${totaux.flotte} (${String(totaux.tauxFlotte ?? 0).replace(".", ",")} % de la flotte).`);
  const longues = pannes.filter((x) => (x.jours || 0) > 7);
  if (pannes.length) p.push(`${pannes.length} camion(s) ou engin(s) en panne${longues.length ? `, dont ${longues.length} depuis plus de 7 jours` : ""}.`);
  if (aVerifier.length) p.push(`${aVerifier.length} camion(s) en panne à la Maintenance mais vu(s) au travail : états à mettre à jour.`);
  const sansActivite = sites.filter((s) => s.flotte > 0 && !s.camionsTravail && !s.enginsTravail && s.site !== SANS_SITE).map((s) => s.site);
  if (sansActivite.length) p.push(`Aucun camion au travail à : ${sansActivite.join(", ")}.`);
  if (totaux.depensesPayees || totaux.depensesEngagees) p.push(`Dépenses : ${formatF(totaux.depensesPayees)} payées par la caisse, ${formatF(totaux.depensesEngagees)} demandées ce jour-là.`);
  return p;
}

/** Notification « rapport prêt » */
export function messageRapportPret(r) {
  const t = r.totaux || {};
  return {
    titre: `📊 ${titreRapport(r)} : rapport prêt`,
    corps: `CA estimé ${formatF(t.ca)}${t.caIncomplet ? " (incomplet)" : ""}${t.caPrevu100 ? ` (${String(t.tauxRealisation ?? 0).replace(".", ",")} % du budget du jour)` : ""} · ${t.vehiculesTravail || 0} camion(s) et engin(s) au travail · ${t.chauffeurs || 0} chauffeur(s) · ${t.personnes || 0} personne(s) au travail · ${t.enPanne || 0} en panne · dépenses payées ${formatF(t.depensesPayees)}.`,
  };
}

/** Résumé léger pour la liste des rapports */
export const resumeRapport = (r) => ({ id: idRapportQuotidien(r.date, r.moment), date: r.date, moment: r.moment, titre: r.titre, genereLe: r.genereLe, totaux: r.totaux });

/** Lignes pour l'export Excel */
export function lignesExportQuotidien(r) {
  const t = r.totaux;
  return [
    [r.titre], [],
    ["Ensemble", "CA estimé (F)", "Camions au travail", "Engins au travail", "Flotte", "Chauffeurs / opérateurs", "Personnes au travail", "Personnes sur site", "En panne", "Dépenses payées (F)", "Dépenses demandées (F)"],
    ["Tous les sites", t.ca, t.camionsTravail, t.enginsTravail, t.flotte, t.chauffeurs, t.personnes, t.surSite, t.enPanne, t.depensesPayees, t.depensesEngagees], [],
    ["Site", "CA estimé (F)", "Camions au travail", "Engins au travail", "Flotte du site", "Chauffeurs / opérateurs", "Personnes au travail", "En panne", "Dépenses payées (F)", "Dépenses demandées (F)"],
    ...r.sites.map((s) => [s.site, s.ca, s.camionsTravail, s.enginsTravail, s.flotte, s.chauffeurs, s.personnes, s.enPanne, s.depensesPayees, s.depensesEngagees]), [],
    ["En panne", "Site", "Depuis (jours)", "Cause"], ...r.pannes.map((p) => [p.immat, p.site, p.jours ?? "", p.cause]), [],
    ["Dépenses payées", "N°", "Site", "Bénéficiaire", "Montant (F)"], ...r.depenses.payees.map((d) => [d.libelle, d.num, d.site, d.benef, d.montant]),
    ...(r.ca ? [[], ["Chiffre d'affaires par camion / engin", "Site", "Activité", "Calcul", "Source", "Sous-traitant", "CA (F)", "Part LS (F)"],
      ...r.ca.lignes.map((l) => [l.nom, l.site, l.libelle, l.calcul, l.source === "bon" ? "Quantité du convoi" : "Moyenne de l'activité", l.sousTraitant, l.montant, l.partLs]),
      ...(r.ca.nonChiffres.length ? [[], ["Non chiffrés", "Site", "Raison"], ...r.ca.nonChiffres.map((n) => [n.nom, n.site, n.raison])] : []),
      ...(r.ca.prevu ? [[], ["Budget du jour (centre de profit)", "Prévu 100 % (F)", "Prévu 70 % (F)", "Estimé (F)"], ...r.ca.prevu.centres.map((c) => [c.libelle, c.prevu100, c.prevu70, c.estime])] : [])] : []),
  ];
}
