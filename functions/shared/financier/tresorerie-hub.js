// =============================================================
// Comptabilité et trésorerie (22/12/2026) : tableau de bord du service financier et de la Direction, et liste des
// onglets (écrans déjà existants de la Caisse, du Financier, du Pilotage…) rangés par rubrique.
// Logique pure : aucune dépendance Firebase.
// =============================================================

import { sansJustificatif } from "../caisse/permissions.js";

const somme = (l, f) => l.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/**
 * Chiffres du tableau de bord.
 * Entrées : soldes { wave, especes }, seuil (alerte du solde Wave), attente / aPayer / sansJustif (demandes de la Caisse),
 * mouvements du mois (caisse_mouvements), banques (tableauBanque de chaque banque active), recouvrement
 * (syntheseRecouvrement), echeancier (syntheseEngagements), bons (compteBons), outils { resteAPayer, totalDemande }.
 */
export function syntheseTresorerieDe({ jour, soldes = {}, seuil = 1500000, attente = [], aPayer = [], sansJustif: sansJustif0 = [], mouvements = [],
  banques = [], recouvrement = null, echeancier = null, bons = null, cheques = null, outils }) {
  // v642 : rations, transport du personnel… n'ont jamais de justificatif à fournir (anciennes demandes encore marquées « en attente » en base)
  const sansJustif = sansJustif0.filter((d) => !sansJustificatif(d));
  const reste = outils?.resteAPayer || ((d) => Number(d.total) || 0);
  const total = outils?.totalDemande || ((d) => Number(d.total) || 0);
  const paiements = mouvements.filter((m) => m.type === "paiement");
  const entrees = mouvements.filter((m) => Number(m.montant) > 0 && m.type !== "recomptage");
  const wave = typeof soldes.wave === "number" ? soldes.wave : null;
  const especes = typeof soldes.especes === "number" ? soldes.especes : null;
  const soldeBanques = somme(banques.filter((b) => b.definie), (b) => b.actuel);
  const rec = recouvrement || {};
  const ech = echeancier || { total: 0, sommes: {}, lignes: [], retard: [] };
  const aPayerTotal = somme(aPayer, reste);
  const tresorerie = (wave || 0) + (especes || 0) + soldeBanques;
  return {
    jour,
    caisse: {
      wave, especes, seuil, waveSousSeuil: wave != null && wave < seuil,
      aValider: { nb: attente.length, total: somme(attente, total) },
      aPayer: { nb: aPayer.length, total: aPayerTotal, partiels: aPayer.filter((d) => d.etat === "paiement_partiel").length },
      sansJustificatif: { nb: sansJustif.length, total: somme(sansJustif, total) },
      payeMois: { nb: paiements.length, total: somme(paiements, (m) => -m.montant) },
      entreesMois: { nb: entrees.length, total: somme(entrees, (m) => m.montant) },
    },
    banques: {
      liste: banques.map((b) => ({ id: b.id, nom: b.nom, definie: !!b.definie, actuel: b.actuel, previsionnel: b.previsionnel, deposes: b.deposes?.total || 0, emis: b.emis?.total || 0 })),
      total: soldeBanques, deposes: somme(banques, (b) => b.deposes?.total), emis: somme(banques, (b) => b.emis?.total),
      sansSolde: banques.filter((b) => !b.definie).length,
    },
    recouvrement: {
      total: rec.total || 0, echu: rec.echu || 0, plus90: rec.plus90 || 0, aReverser: rec.aReverser || 0,
      encaisseMois: rec.encaisseMois || 0, factureMois: rec.factureMois || 0,
      ouvertes: rec.nbFacturesOuvertes || 0, sansRelance: (rec.sansRelance || []).length,
    },
    depenses: {
      total: ech.total || 0, retard: ech.sommes?.retard || 0, nbRetard: (ech.retard || []).length,
      semaine: ech.sommes?.semaine || 0, mois: ech.sommes?.mois || 0, chequesEmis: ech.sommes?.chequesEmis || 0,
      sansDate: somme((ech.lignes || []).filter((e) => e.periode === "sans_date"), (e) => e.montant),
    },
    bons: bons || { attendus: 0, remis: 0, retard: 0, urgents: 0 },
    // Chèques remis pas encore passés sur le compte (22/12/2026) : compte à rebours
    cheques: cheques ? {
      nb: cheques.lignes.length, sorties: cheques.sorties, entrees: cheques.entrees, sorties7: cheques.sorties7, entrees7: cheques.entrees7, net7: cheques.net7,
      bientot: cheques.bientot.length, retard: cheques.retard.length, sansDate: cheques.sansDate.length,
      prochains: cheques.lignes.filter((o) => o.rebours.etat !== "sans_date").slice(0, 5).map((o) => ({ id: o.id, categorie: o.categorie, tiers: o.categorie === "client" ? o.client : o.fournisseur, numero: o.numero || "", montant: o.montant, rebours: o.rebours })),
    } : null,
    // Position nette à 30 jours : trésorerie disponible + créances échues ou à échoir − dépenses de la Caisse à payer
    // − dépenses à payer dans les 30 jours (retard compris)
    position: {
      tresorerie, aRecevoir: rec.total || 0,
      aSortir: aPayerTotal + (ech.sommes?.retard || 0) + (ech.sommes?.semaine || 0) + (ech.sommes?.mois || 0),
    },
    alertes: alertesTresorerie({ wave, seuil, aPayer: aPayerTotal, nbAPayer: aPayer.length, sansJustif, ech, rec, banques, bons, cheques }),
  };
}

/** Points à voir tout de suite, du plus grave au moins grave : { cle, niveau rouge|orange, texte, ecran } */
export function alertesTresorerie({ wave, seuil, aPayer, nbAPayer, sansJustif = [], ech = {}, rec = {}, banques = [], bons = null, cheques = null }) {
  const out = [];
  const f = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} F`;
  if (wave != null && wave < seuil) out.push({ cle: "wave", niveau: "rouge", texte: `Solde Wave sous le seuil (${f(wave)})`, ecran: "caisse_solde" });
  if (wave != null && aPayer > wave) out.push({ cle: "couverture", niveau: "orange", texte: `${nbAPayer} demande(s) validée(s) à payer : ${f(aPayer)}, plus que le solde Wave`, ecran: "caisse_bloc" });
  if ((ech.retard || []).length) out.push({ cle: "retard", niveau: "rouge", texte: `${ech.retard.length} dépense(s) à payer en retard : ${f(ech.sommes?.retard)}`, ecran: "echeancier" });
  if (cheques?.retard?.length) out.push({ cle: "cheques_retard", niveau: "rouge", texte: `${cheques.retard.length} chèque(s) qui devai(en)t déjà passer sur le compte : confirmer ou changer la date`, ecran: "cheques_attente" });
  if (cheques?.bientot?.length) {
    const s = cheques.bientot.filter((o) => o.categorie !== "client").reduce((x, o) => x + o.montant, 0), e = cheques.bientot.filter((o) => o.categorie === "client").reduce((x, o) => x + o.montant, 0);
    out.push({ cle: "cheques_bientot", niveau: "orange", texte: `${cheques.bientot.length} chèque(s) passent sur le compte dans les 3 jours${s ? ` · sorties ${f(s)}` : ""}${e ? ` · entrées ${f(e)}` : ""}`, ecran: "cheques_attente" });
  }
  if (cheques?.sansDate?.length) out.push({ cle: "cheques_sans_date", niveau: "orange", texte: `${cheques.sansDate.length} chèque(s) remis sans date prévue de passage sur le compte`, ecran: "cheques_attente" });
  if (rec.plus90 > 0) out.push({ cle: "plus90", niveau: "rouge", texte: `Créances clients de plus de 90 jours : ${f(rec.plus90)}`, ecran: "recouvrement" });
  const sansRelance = (rec.sansRelance || []).length;
  if (sansRelance) out.push({ cle: "relances", niveau: "orange", texte: `${sansRelance} client(s) en retard sans relance depuis 30 jours`, ecran: "recouvrement" });
  if (sansJustif.length) out.push({ cle: "justif", niveau: "orange", texte: `${sansJustif.length} demande(s) payée(s) sans pièce justificative`, ecran: "caisse_liste" });
  if (bons?.retard) out.push({ cle: "bons", niveau: "orange", texte: `${bons.retard} bon(s) de travail attendu(s) depuis 8 jours ou plus`, ecran: "bons" });
  const sansSolde = banques.filter((b) => !b.definie).length;
  if (sansSolde) out.push({ cle: "banques", niveau: "orange", texte: `${sansSolde} banque(s) sans solde de départ`, ecran: "banque" });
  if (!banques.length) out.push({ cle: "aucune_banque", niveau: "orange", texte: "Aucune banque enregistrée : soldes bancaires inconnus", ecran: "banque" });
  return out;
}

/**
 * Onglets de Comptabilité et trésorerie, rangés par rubrique. Chaque onglet ouvre un écran existant (module + vue).
 * `voir(d)` : droit de le voir ; d = { roleCaisse, support, payeur, modules }.
 */
const roles = (...r) => (d) => d.support || r.includes(d.roleCaisse);
const mod = (m) => (d) => (d.modules || []).includes(m);
const et = (...fs) => (d) => fs.every((f) => f(d));
const FIN = roles("DG", "RAF", "CAISSE");
export const RUBRIQUES_TRESORERIE = [
  { k: "caisse", titre: "Caisse", sous: "Dépenses, validations, paiements, soldes", onglets: [
    { k: "caisse_liste", titre: "Demandes de dépenses", sous: "À valider, à payer, payées, justificatifs", module: "caisse", vue: "liste", voir: mod("caisse") },
    { k: "caisse_bloc", titre: "Bloc de paiement", sous: "Payer en une fois par type (Wave, espèces, chèque…)", module: "caisse", vue: "bloc", voir: et(mod("caisse"), (d) => d.support || d.payeur || ["RAF", "DG"].includes(d.roleCaisse)) },
    { k: "caisse_solde", titre: "Soldes et approvisionnement", sous: "Wave, espèces, recomptage", module: "caisse", vue: "solde", voir: et(mod("caisse"), FIN) },
    { k: "caisse_operations", titre: "Opérations journalières", sous: "Entrées, sorties, export SAISIE CAISSE", module: "caisse", vue: "operations", voir: et(mod("caisse"), FIN) },
    { k: "caisse_delais", titre: "Délais de validation", sous: "Qui traîne, depuis combien de temps", module: "caisse", vue: "delais", voir: et(mod("caisse"), roles("DG", "RAF")) },
    { k: "caisse_historique", titre: "Historique des achats", sous: "Pièces, fournisseurs, prix", module: "caisse", vue: "historique", voir: et(mod("caisse"), FIN) },
    { k: "caisseaa", titre: "Caisse AA", sous: "Caisse de L'Abidjanaise d'Assurances", module: "caisseaa", voir: mod("caisseaa") },
  ] },
  { k: "clients", titre: "Factures et recouvrement", sous: "Ce que les clients nous doivent", onglets: [
    { k: "recouvrement", titre: "Recouvrement clients", sous: "Factures, paiements reçus, relances, âge des créances", module: "financier", vue: "recouvrement", voir: mod("financier") },
    { k: "cheques_clients", titre: "Chèques clients", sous: "Reçus, déposés, encaissés, rejetés", module: "financier", vue: "client", voir: mod("financier") },
    { k: "bons", titre: "Bons de travail", sous: "Bons à recevoir des superviseurs, pour facturer", module: "financier", vue: "bons", voir: mod("financier") },
    { k: "journees", titre: "Journées des sites", sous: "Camions et engins au travail, confirmés le soir", module: "financier", vue: "journees", voir: mod("financier") },
    { k: "clients_rep", titre: "Fiches clients", sous: "Coordonnées, chèques, démarches", module: "repertoire", vue: "clients", voir: mod("repertoire") },
  ] },
  { k: "fournisseurs", titre: "Dépenses et fournisseurs", sous: "Ce que LS doit payer", onglets: [
    { k: "echeancier", titre: "Échéancier des dépenses", sous: "Chèques, traites et virements à payer", module: "financier", vue: "echeancier", voir: mod("financier") },
    { k: "cheques_fournisseurs", titre: "Chèques fournisseurs", sous: "Émis, débités", module: "financier", vue: "fournisseur", voir: mod("financier") },
    { k: "cheques_attente", titre: "Chèques en attente de passage", sous: "Remis mais pas encore sur le compte : compte à rebours", module: "financier", vue: "cheques", voir: mod("financier") },
    { k: "depenses", titre: "Dépenses par service", sous: "Jour, semaine, mois ; seuils d'alerte", module: "financier", vue: "depenses", voir: mod("financier") },
    { k: "repertoire", titre: "Répertoire des fournisseurs", sous: "Achats, prix, engins", module: "repertoire", voir: mod("repertoire") },
  ] },
  { k: "banque", titre: "Banque et obligations", sous: "Banques, CNPS, impôts", onglets: [
    { k: "banque", titre: "Banques et relevés", sous: "Solde de chaque banque, relevés mensuels", module: "financier", vue: "tableau", voir: mod("financier") },
    { k: "cnps", titre: "CNPS", sous: "Cotisations payées", module: "financier", vue: "cnps", voir: mod("financier") },
    { k: "impots", titre: "Impôts", sous: "Impôts et taxes payés", module: "financier", vue: "impot", voir: mod("financier") },
  ] },
  { k: "paie", titre: "Paie et personnel", sous: "Jours de présence, synthèse de paie", onglets: [
    { k: "synthese_paie", titre: "Synthèse de paie", sous: "Jours de présence arrêtés la veille de la paie", module: "planning", vue: { onglet: "presence" }, voir: mod("planning") },
    { k: "masse_salariale", titre: "Masse salariale", sous: "Saisie mensuelle par site", module: "pilotage", vue: "salaires", voir: mod("pilotage") },
  ] },
  { k: "analyse", titre: "Analyse et rentabilité", sous: "Chiffre d'affaires, coefficients", onglets: [
    { k: "rapport_jour", titre: "Chiffre d'affaires et activité", sous: "Rapport du jour et du mois, budget", module: "rapport_jour", voir: mod("rapport_jour") },
    { k: "rentabilite", titre: "Coefficients d'exploitation", sous: "Charges sur le chiffre d'affaires, par site", module: "pilotage", vue: "rentabilite", voir: mod("pilotage") },
  ] },
];

/** Rubriques et onglets visibles pour la personne (une rubrique sans onglet disparaît) */
export function ongletsTresorerie(d) {
  return RUBRIQUES_TRESORERIE.map((r) => ({ ...r, onglets: r.onglets.filter((o) => o.voir(d)) })).filter((r) => r.onglets.length);
}
/** Onglet par sa clé, s'il est visible */
export const ongletTresorerie = (d, k) => ongletsTresorerie(d).flatMap((r) => r.onglets).find((o) => o.k === k) || null;
/** Accès à l'écran Comptabilité et trésorerie : RAF, Direction, comptabilité, support */
export const accesTresorerie = (d) => !!d && (d.support === true || ["DG", "RAF", "CAISSE"].includes(d.roleCaisse));
