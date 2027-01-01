// =============================================================
// Trois accueils selon le profil (maquette « Accueils LS » de Mme SOULAMA, 16/12/2026) :
//   - « Mon espace terrain » : chauffeurs, opérateurs d'engins, débâcheurs, manutention ;
//   - « Mon espace atelier » : maintenanciers ;
//   - « Accueil général » : administratif, superviseurs, responsables, Direction (douze modules selon les droits).
// Le profil est lu dans le compte (rôles du jeton, catégorie et poste du profil) : rien n'est demandé à la personne.
// L'encadrement suppose toujours une habilitation explicite (rôle ou désignation nominative).
// Logique pure, sans Firebase.
// =============================================================
import { cleMotsTries } from "./caisse/personnel.js";
import { estCategorieTerrain } from "./terrain.js";
import { estCoursier } from "./coursiers/index.js";
import { SUPPLEANTS_VALIDATION } from "./maintenance/pieces.js";

const majuscules = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

export const ESPACES = {
  terrain: { titre: "Mon espace terrain" },
  atelier: { titre: "Mon espace atelier" },
  coursier: { titre: "Mon espace coursier" },
  benneur: { titre: "Mon espace benneur" },
  general: { titre: "Accueil général" },
};

/** Rôles Caisse qui sont en eux-mêmes une habilitation d'encadrement */
export const ROLES_ENCADREMENT = ["DG", "RAF", "TECH", "OPS", "N1", "CAISSE", "HSE"];

/**
 * Encadrement : habilitation explicite seulement (rôle Caisse d'encadrement, responsable Maintenance, désignation
 * dans les Opérations, habilité RH, responsable des paramètres, responsable du Pointage, support).
 */
export function estEncadrement(u, { cfgOps, cfgRH, cfgParametres, cfgPointage } = {}) {
  if (!u?.uid) return false;
  if (u.support === true) return true;
  if (ROLES_ENCADREMENT.includes(u.roleCaisse)) return true;
  if (u.roleMaintenance === "responsable") return true;
  if ((cfgOps?.acteurUids || []).includes(u.uid)) return true;
  if ((cfgRH?.habiliteUids || []).includes(u.uid)) return true;
  if (cfgParametres?.gestionnaire?.uid && cfgParametres.gestionnaire.uid === u.uid) return true;
  if ((cfgPointage?.superviseurUids || []).includes(u.uid)) return true;
  return false;
}

/**
 * Accueil d'une personne connectée : « terrain », « coursier », « atelier » ou « general » ; null sans session.
 * `compte` = profil `utilisateurs/{uid}` (catégorie, poste).
 */
/** Agent de suivi des convois désigné dans Opérations › Paramètres (v631) */
export const agentSuiviCompte = (u, cfgs = {}) => !!u?.uid && (Array.isArray(cfgs?.cfgOps?.agentsSuivi) ? cfgs.cfgOps.agentsSuivi : []).some((x) => x?.uid === u.uid);

export function espaceDe(u, compte = {}, cfgs = {}) {
  if (!u?.uid) return null;
  // Benneur (poste « Benneur », 16/12/2026) : son pointage, ses bennages, son dossier administratif
  if (!u.support && /BENN/.test(majuscules(compte?.poste)) && !estEncadrement(u, cfgs)) return "benneur";
  // Agent de suivi des convois sur un compte de chauffeur ou d'opérateur (v631) : son module « Rapport caméras » et l'accueil général
  if (u.terrain === true && !u.roleMaintenance && !u.roleCaisse && !agentSuiviCompte(u, cfgs)) return "terrain";
  // Coursier (rôle COURSIER ou poste « Coursier », même classé en Maintenance) : comme les chauffeurs, son menu seulement :
  // ses courses, la Caisse, son dossier administratif (Mme SOULAMA, 16/12/2026)
  if (!u.support && estCoursier({ ...u, poste: compte?.poste })) return "coursier";
  if (estEncadrement(u, cfgs)) return "general";
  // Encadrement de site par sa fonction (superviseur, assistant superviseur, coordinateur, responsable, assistant logistique) :
  // l'accueil général ne donne aucun droit en plus, ses cartes restent celles des modules du compte
  if (/SUPERVISEUR|COORDINAT|RESPONSABLE|ASSISTANT LOGISTIQUE|DISPATCH/.test(majuscules(compte?.poste))) return "general";
  const cat = majuscules(compte?.categorie);
  if (u.roleMaintenance === "saisie" || cat === "MAINTENANCE") return "atelier";
  if (estCategorieTerrain(cat) || u.terrain === true) return "terrain";
  return "general";
}

// ---------------------------------------------------------------- Accueil général : douze modules
/**
 * Sous-rubriques : `module` à ouvrir, `vue` facultative (écran du module), `acces(ctx)` = droit de la voir.
 * ctx = { modules (modules du compte), u, encadrement, demandeCaisse }.
 * `bientot` : module pas encore construit (carte grisée).
 * `direct` (v527, demande de Mme SOULAMA du 20/12/2026) : la carte ouvre tout de suite son tableau de bord (première
 * rubrique autorisée), sans page intermédiaire ; les autres rubriques restent trouvables par la recherche de l'accueil.
 */
const a = (m) => (ctx) => ctx.modules.includes(m);
const direction = (ctx) => !!ctx.u && (ctx.u.support === true || ["DG", "RAF", "TECH"].includes(ctx.u.roleCaisse) || ctx.u.roleMaintenance === "responsable");

export const CARTES_GENERAL = [
  // Pilotage (20/12/2026) : activité de toute l'entreprise, coefficients d'exploitation (Direction, Mme Tano, deux personnes nommées)
  { k: "pilotage", titre: "Pilotage", sous: "Activité de l'entreprise, rentabilité par site et par camion", direct: true, rubriques: [
    { k: "pilotage", titre: "Activité de toute l'entreprise", sous: "Production du jour, services et responsables sans activité", module: "pilotage", vue: "activite", acces: a("pilotage") },
    { k: "pilotage_rentabilite", titre: "Coefficients d'exploitation", sous: "Charges directes sur le CA HT par site, appréciation, marge", module: "pilotage", vue: "rentabilite", acces: a("pilotage") },
    { k: "pilotage_engins", titre: "Maintenance par camion et engin", sous: "Ratio maintenance et pneus sur le chiffre d'affaires", module: "pilotage", vue: "engins", acces: a("pilotage") },
    { k: "pilotage_simulation", titre: "Simulation de rentabilité", sous: "Chiffre d'affaires, maintenance, autres charges", module: "pilotage", vue: "simulation", acces: a("pilotage") },
    { k: "pilotage_salaires", titre: "Masse salariale et frais de structure", sous: "Saisie mensuelle par site", module: "pilotage", vue: "salaires", acces: a("pilotage") },
  ] },
  { k: "operations", titre: "Opérations", sous: "Tableau de bord des sites", direct: "operations", rubriques: [
    { k: "ops", titre: "Tableau de bord des sites", module: "operations", acces: a("operations") },
    { k: "suivi_camera", titre: "Rapport caméras des convois", sous: "Quel chauffeur avec quel camion : fatigue, ÉPI, comportement", module: "suivi_camera", acces: a("suivi_camera") },
    { k: "suivi_convois", titre: "Suivi des convois", sous: "Où est chaque véhicule, alertes, relève, rapports de mission", module: "operations", vue: "suivi_convois", acces: a("operations") },
    { k: "gestion_chauffeurs", titre: "Gestion des chauffeurs", sous: "Retrait d'urgence, échange de postes, chauffeurs en repos à rappeler, suivi RH", module: "operations", vue: "gestion_chauffeurs", acces: a("operations") },
  ] },
  { k: "flotte", titre: "Flotte et engins", sous: "Tableau de la flotte, dossier de chaque engin", direct: true, rubriques: [
    { k: "flotte", titre: "Dossier de chaque engin", sous: "Papiers, conducteurs, pannes, entretien", module: "flotte", vue: "liste", acces: a("flotte") },
    { k: "fichiers_flotte", titre: "Fichiers de la flotte", sous: "Tous les documents de tous les engins", module: "flotte", vue: "fichiers", acces: a("flotte") },
    { k: "documents", titre: "Documents des engins", sous: "Visite technique, assurance, carte de transport", module: "maintenance", vue: "administratif", acces: a("maintenance") },
    { k: "parc", titre: "Disponibilité du parc", sous: "Camions sur site, immobilisés", module: "maintenance", vue: "dispo", acces: a("maintenance") },
  ] },
  { k: "maintenance", titre: "Maintenance et atelier", sous: "Tableau de bord : urgences, pannes, pièces", direct: true, rubriques: [
    { k: "maintenance", titre: "Tableau de bord de la Maintenance", sous: "Urgences, pannes, pièces, préventif ; déclarer, suivre, parc", module: "maintenance", vue: "home", acces: a("maintenance") },
    { k: "rapport_maintenance", titre: "Rapport de la Maintenance", sous: "7 h et 19 h : urgences, pannes, pièces, préventif, coûts", module: "rapport_maintenance", acces: a("rapport_maintenance") },
    { k: "tickets", titre: "Tickets de panne", sous: "Pannes, incidents, accidents", module: "maintenance", vue: "tickets", acces: a("maintenance") },
    { k: "pneus", titre: "Pneus", sous: "Position de chaque pneu, journal", module: "maintenance", vue: "pneus", acces: a("maintenance") },
    { k: "suivi_pieces", titre: "Suivi des pièces", sous: "Achat, gare, arrivée sur site, pose", module: "suivi_pieces", acces: a("suivi_pieces") },
  ] },
  { k: "hse", titre: "HSE et sécurité", sous: "Tableau de bord : inspections, chauffeurs, ÉPI", direct: true, rubriques: [
    { k: "tableau_hse", titre: "Tableau de bord HSE", sous: "Urgences de sécurité, inspections, chauffeurs, ÉPI, rapports", module: "hse", vue: "tableau", acces: a("hse") },
    { k: "hse", titre: "Demandes HSE", sous: "Demandes de paiement du service HSE", module: "hse", vue: "demandes", acces: a("hse") },
    { k: "stocks", titre: "Stocks et dotations ÉPI", sous: "Entrées, sorties, dotations", module: "hse", vue: "stocks", acces: a("hse") },
    { k: "inspections", titre: "Inspections des véhicules", sous: "Fiche du jour par camion", module: "hse", vue: "inspections", acces: a("hse") },
    { k: "rapport_hse", titre: "Rapport journalier HSE", sous: "Activités, alcool et fatigue des chauffeurs, inspections ; visé par M. ANKRA", module: "rapport_hse", acces: a("rapport_hse") },
    { k: "formations", titre: "Formations", sous: "Sessions et participants", module: "hse", vue: "formations", acces: a("hse") },
  ] },
  { k: "achats", titre: "Achats, stocks et carburant", sous: "Demandes d'achat : où elles en sont", direct: true, rubriques: [
    { k: "pieces", titre: "Demandes d'achat", sous: "Pièces et fournitures de la Maintenance", module: "maintenance", vue: "pieces", acces: a("maintenance") },
    { k: "suivi_pieces", titre: "Suivi des pièces", sous: "Achetée, déposée à la gare, arrivée, posée", module: "suivi_pieces", acces: a("suivi_pieces") },
    { k: "stock", titre: "Stock général", sous: "Par site, par rayon, entrées et sorties", module: "maintenance", vue: "stock_general", acces: a("maintenance") },
    { k: "carburant", titre: "Carburant", sous: "Demandes de carburant de la Caisse", module: "caisse", vue: "liste", acces: a("caisse") },
    { k: "repertoire", titre: "Répertoire des fournisseurs", sous: "Ce qui a été acheté chez chacun, à quel prix, pour quel engin", module: "repertoire", acces: a("repertoire") },
  ] },
  { k: "rh", titre: "Ressources humaines", sous: "RH aujourd'hui : présences, relèves, dossiers", direct: true, rubriques: [
    { k: "aujourdhui", titre: "RH aujourd'hui", sous: "Présences, relèves, dossiers, recrutement", module: "rh", vue: "aujourdhui", acces: a("rh") },
    { k: "objectifs_rh", titre: "Objectifs RH", sous: "Niveau de chaque objectif, rapport du jour ou du mois", module: "rh", vue: "objectifs", acces: a("rh") },
    { k: "rh", titre: "Module RH", sous: "Dossiers, absences, congés", module: "rh", vue: "tableau", acces: a("rh") },
    { k: "chauffeurs_rh", titre: "Gestion des chauffeurs", sous: "Alertes RH, chauffeurs en repos, retrait d'urgence, échanges", module: "rh", vue: "chauffeurs", acces: a("rh") },
    { k: "pointage", titre: "Pointage", sous: "Ma journée, équipe du jour", module: "pointage", acces: a("pointage") },
    { k: "planning", titre: "Planning", sous: "Planning par site, Mon planning", module: "planning", acces: a("planning") },
    { k: "dossier", titre: "Mon dossier RH", sous: "Mes pièces et leurs échéances", module: "dossier", acces: a("dossier") },
  ] },
  { k: "administration", titre: "Administration et documents", sous: "Fichiers, paramètres, coursiers, comptes", rubriques: [
    { k: "fichiers_personnel", titre: "Fichiers du personnel", sous: "Dossier et pièces de chaque salarié", module: "rh", vue: "dossiers", acces: a("rh") },
    { k: "fichiers_flotte", titre: "Fichiers de la flotte", sous: "Tous les documents de tous les engins", module: "flotte", vue: "fichiers", acces: a("flotte") },
    { k: "parametres", titre: "Paramètres", sous: "Engins, personnel, sites, mots de passe", module: "parametres", acces: a("parametres") },
    { k: "coursiers", titre: "Coursiers", sous: "Demander une course, courses en cours", module: "coursiers", acces: a("coursiers") },
    { k: "repertoire", titre: "Répertoire fournisseurs et clients", sous: "Téléphones, localisation, achats", module: "repertoire", acces: a("repertoire") },
    { k: "demo_chauffeur", titre: "Démonstration chauffeur", sous: "Chauffeur fictif pour former les chauffeurs : rien n'est enregistré", module: "demo_chauffeur", acces: a("demo_chauffeur") },
    { k: "voir_comme", titre: "Voir comme un collaborateur", sous: "Ce que voit un collaborateur quand il ouvre l'application ou un module", module: "voir_comme", acces: a("voir_comme") },
    { k: "comptes", titre: "Comptes et droits", sous: "Accès de chaque collaborateur", module: "maintenance", vue: "comptes",
      acces: (ctx) => a("maintenance")(ctx) && !!ctx.u && (ctx.u.support === true || ["DG", "RAF"].includes(ctx.u.roleCaisse)) },
  ] },
  // Comptabilité et trésorerie (22/12/2026) : tableau de bord et onglets du service financier (Caisse, factures et
  // recouvrement, dépenses, banques, paie, analyse) ; sans accès au Financier, la carte ouvre la Caisse comme avant
  { k: "comptabilite", titre: "Comptabilité et trésorerie", sous: "Trésorerie, caisse, factures, recouvrement, banques", direct: true, rubriques: [
    { k: "tresorerie", titre: "Comptabilité et trésorerie", sous: "Tableau de bord et tous les onglets du service financier", module: "tresorerie", acces: a("tresorerie") },
    { k: "caisse", titre: "Caisse", sous: "Demandes de dépenses, validations, paiements", module: "caisse", vue: "liste", acces: a("caisse") },
    { k: "bloc_paiement", titre: "Paiements Wave groupés (bloc)", sous: "Fichier Wave à importer et paiement de toutes les demandes validées d'un coup", module: "caisse", vue: "bloc",
      acces: (ctx) => a("caisse")(ctx) && !!ctx.u && (ctx.u.support === true || ["DG", "RAF", "CAISSE"].includes(ctx.u.roleCaisse)) },
    { k: "rotations", titre: "Rotations à l'avance", sous: "Transport préparé jusqu'à 2 semaines avant ; entre dans la Caisse la veille", module: "caisse", vue: "rotations", acces: a("caisse") },
    { k: "financier", titre: "Financier", sous: "Banques, chèques, CNPS, impôts", module: "financier", acces: a("financier") },
    { k: "caisseaa", titre: "Caisse AA", sous: "Caisse de L'Abidjanaise d'Assurances", module: "caisseaa", acces: a("caisseaa") },
  ] },
  // Démarches commerciales (16/12/2026) : clients et clients potentiels du Répertoire
  { k: "commercial", titre: "Commercial et contrats", sous: "Clients et démarches commerciales", direct: true, rubriques: [
    { k: "clients", titre: "Clients", sous: "Coordonnées, chèques, démarches", module: "repertoire", vue: "clients", acces: a("repertoire") },
    { k: "demarche", titre: "Noter une démarche commerciale", sous: "Visite, appel, devis, relance", module: "repertoire", vue: "demarche", acces: a("repertoire") },
  ] },
  // Facturation et recouvrement (22/12/2026) : factures clients, paiements reçus, relances ; dépenses à payer par chèque
  { k: "facturation", titre: "Facturation et recouvrement", sous: "Factures clients, créances, chèques à payer", direct: true, rubriques: [
    { k: "recouvrement", titre: "Recouvrement clients", sous: "Factures, paiements reçus, relances, retards", module: "financier", vue: "recouvrement", acces: a("financier") },
    { k: "echeancier", titre: "Échéancier des dépenses", sous: "Chèques, traites et virements à payer", module: "financier", vue: "echeancier", acces: a("financier") },
  ] },
  { k: "taches", titre: "Tâches et validations", sous: "Ce qui attend votre accord", rubriques: [
    { k: "caisse", titre: "Demandes à valider ou payer", sous: "Caisse : à faire par moi", module: "caisse", vue: "liste", acces: a("caisse") },
    { k: "bloc_paiement", titre: "Paiements Wave groupés (bloc)", sous: "Fichier Wave à importer et paiement de toutes les demandes validées d'un coup", module: "caisse", vue: "bloc",
      acces: (ctx) => a("caisse")(ctx) && !!ctx.u && (ctx.u.support === true || ["DG", "RAF", "CAISSE"].includes(ctx.u.roleCaisse)) },
    { k: "pieces", titre: "Demandes d'achat à viser", sous: "Maintenance : à approuver par moi", module: "maintenance", vue: "pieces", acces: a("maintenance") },
    { k: "suivi_pieces", titre: "Pièces à confirmer", sous: "Arrivée sur le site, pose", module: "suivi_pieces", acces: a("suivi_pieces") },
    { k: "controle", titre: "Saisies à valider", sous: "Sorties de stock, achats", module: "maintenance", vue: "controle", acces: (ctx) => a("maintenance")(ctx) && direction(ctx) },
    { k: "entrees", titre: "Entrées sur site", sous: "Superviseur, coordinateur, RH", module: "pointage", vue: "entrees", acces: (ctx) => a("pointage")(ctx) && ctx.encadrement },
    { k: "activites", titre: "Rapports et tâches affectées", sous: "Mes activités du jour", module: "pointage", vue: "activites", acces: a("pointage") },
    { k: "reparateurs", titre: "Pannes sans réparateur", sous: "Indiquer quel maintenancier a réparé les pannes que vous avez fermées", module: "reparateurs", acces: (ctx) => a("reparateurs")(ctx) && ctx.encadrement },
    { k: "regularisation", titre: "Rations à rétablir", sous: "Journées sans camion : le chauffeur coche, le superviseur confirme", module: "regularisation", acces: (ctx) => a("regularisation")(ctx) && ctx.encadrement },
  ] },
  { k: "direction", titre: "Direction et indicateurs", sous: "Rapport d'activité du jour : CA, camions, pannes", direct: true, rubriques: [
    { k: "rapport_jour", titre: "Rapport d'activité du jour", sous: "8 h et 20 h : chiffre d'affaires, camions, personnel, pannes, dépenses", module: "rapport_jour", acces: a("rapport_jour") },
    { k: "rapport_soir", titre: "Rapport du soir (PDF)", sous: "21 h 30 : qui n'a rien saisi, camions en panne, contrôles HSE non faits", module: "rapport_soir", acces: a("rapport_soir") },
    { k: "rapport_hse", titre: "Rapport journalier HSE", sous: "Activités, contrôles des chauffeurs, inspections et refus de chaque site", module: "rapport_hse", acces: a("rapport_hse") },
    { k: "rapport_maintenance", titre: "Rapport de la Maintenance", sous: "7 h et 19 h : urgences, pannes, pièces, préventif, coûts", module: "rapport_maintenance", acces: a("rapport_maintenance") },
    { k: "controle_sites", titre: "Contrôle personnel et flotte", sous: "Questionnaire urgent par site, comparatif avec l'application", module: "controle", acces: a("controle") },
    { k: "activite", titre: "Rapports d'activité", sous: "Camions vs flotte, salariés sur site : jour, semaine, mois", module: "rapports", acces: a("rapports") },
    { k: "rapports", titre: "Rapports et coûts", sous: "Indicateurs de la Maintenance", module: "maintenance", vue: "rapports", acces: (ctx) => a("maintenance")(ctx) && direction(ctx) },
    { k: "pieces_dir", titre: "Pièces : vue Direction", sous: "3e achat, coûts par matériel", module: "maintenance", vue: "direction_pieces", acces: (ctx) => a("maintenance")(ctx) && direction(ctx) },
    { k: "sites", titre: "Contrôle des sites", sous: "Journée, RAS, sites silencieux", module: "maintenance", vue: "sites", acces: (ctx) => a("maintenance")(ctx) && direction(ctx) },
    { k: "depenses", titre: "Dépenses et journées", sous: "Module Financier", module: "financier", vue: "depenses", acces: a("financier") },
  ] },
];

/** Cartes visibles pour la personne : rubriques autorisées ; une carte sans rubrique autorisée disparaît (sauf « bientôt ») */
export function cartesAutorisees(ctx) {
  return CARTES_GENERAL.map((c) => ({ ...c, rubriques: c.rubriques.filter((r) => r.acces(ctx)) }))
    .filter((c) => c.bientot || c.rubriques.length > 0);
}

/** Raccourci « Demande de paiement » : toute personne qui a un rôle Caisse (elle peut créer une demande) */
export const peutDemanderPaiement = (u, modules = []) => !!u?.roleCaisse && modules.includes("caisse");

// ---------------------------------------------------------------- Recherche de l'accueil général
const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const compact = (s) => sansAccents(s).replace(/[^a-z0-9]/g, "");
const correspond = (texte, q) => {
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const t = sansAccents(texte);
  const tc = compact(texte);
  return mots.length > 0 && mots.every((m) => t.includes(m) || (m.length >= 3 && tc.includes(compact(m))));
};

/**
 * Résultats de la recherche, limités aux droits : sites (Opérations, sinon Pointage), engins (Flotte), dossiers du personnel
 * (RH), rubriques autorisées. `cartes` = résultat de cartesAutorisees.
 */
export function rechercherAccueil(q, { cartes = [], sites = [], engins = [], personnes = [], modules = [] } = {}, max = 12) {
  const texte = String(q || "").trim();
  if (texte.length < 2) return [];
  const out = [];
  for (const c of cartes) {
    if (c.bientot) continue;
    for (const r of c.rubriques) if (correspond(`${c.titre} ${r.titre} ${r.sous || ""}`, texte)) out.push({ sorte: "rubrique", titre: r.titre, sous: c.titre, cible: { module: r.module, vue: r.vue } });
  }
  const moduleSite = modules.includes("operations") ? "operations" : modules.includes("pointage") ? "pointage" : null;
  if (moduleSite) for (const s of sites) if (correspond(s, texte)) out.push({ sorte: "site", titre: s, sous: moduleSite === "operations" ? "Opérations du site" : "Pointage du site", cible: { module: moduleSite, site: s } });
  if (modules.includes("flotte")) {
    for (const e of engins) {
      const lib = [e.id, ...(e.alias || []), e.marque || "", e.modele || ""].join(" ");
      if (correspond(lib, texte)) out.push({ sorte: "engin", titre: e.id, sous: [e.marque, e.modele].filter(Boolean).join(" ") || "Dossier de l'engin", cible: { module: "flotte", engin: e.id } });
    }
  }
  if (modules.includes("rh")) {
    for (const p of personnes) if (correspond(`${p.nom} ${p.poste || ""}`, texte)) out.push({ sorte: "personne", titre: p.nom, sous: p.poste || "Dossier du personnel", cible: { module: "rh", vue: "dossiers", nom: p.nom } });
  }
  return out.slice(0, max);
}

// ---------------------------------------------------------------- Prochaine montée sur site
const payee = (d) => !!d?.paiement || (Array.isArray(d?.acomptes) && d.acomptes.length > 0);
const ecartee = (d) => ["refuse", "annule"].includes(d?.statut) || ["refuse", "annule"].includes(d?.etat);
const siteDuLibelle = (lib) => { const m = /remont[ée]e sur ([^:—\-,]+)/i.exec(String(lib || "")); return m ? m[1].trim() : ""; };
const premierSite = (d) => (Array.isArray(d?.sites) && d.sites[0]) || String(d?.site || "").split(",")[0].trim();

/**
 * Prochaine montée sur site d'une personne.
 *   - transports « remontée sur site » à son nom (demande de la Caisse) : confirmée si payée, sinon « Date à confirmer » ;
 *   - remplacement où elle est le remplaçant : à confirmer tant que son transport n'est pas payé ;
 *   - planning : premier jour de travail à venir après un repos (prévu par la RH) ;
 *   - sinon, si elle est au travail sur un site : « sur site ».
 * Retour : { statut: "confirmee" | "a_confirmer" | "sur_site" | "inconnue", date, site, source, detail }.
 */
export function prochaineMontee({ nom, aujourdhui, demandes = [], remplacements = [], cases = {}, pointages = [], rotations = [] }) {
  const cle = cleMotsTries(nom);
  if (!cle) return { statut: "inconnue", date: null, site: "", source: "" };
  const lim = (j, n) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const derniere = [...pointages].filter((j) => j?.date && j.etat !== "retournee").sort((x, y) => (x.date < y.date ? 1 : -1))[0] || null;
  // 1. Transport de remontée (le plus récent, pas plus vieux que 10 jours), et pas déjà consommé par un pointage sur site
  const transports = [];
  for (const d of demandes) {
    if (d?.type !== "transport" || ecartee(d) || d?.entrainement) continue;
    for (const g of Array.isArray(d.groupe) ? d.groupe : []) {
      if (g?.sens !== "remontee" || cleMotsTries(g.nom) !== cle) continue;
      const date = String(d.date || "").slice(0, 10) || (d.createdAt ? new Date(d.createdAt).toISOString().slice(0, 10) : "");
      if (!date || date < lim(aujourdhui, -10)) continue;
      transports.push({ date, site: siteDuLibelle(g.lib) || premierSite(d), payee: payee(d), num: d.num || d.id });
    }
  }
  // Rotation préparée et validée par le superviseur (v641) : transport prévu, pas encore dans la Caisse
  for (const r of rotations) {
    if (r?.statut !== "validee" || r?.sens !== "remontee" || !r?.dateDepart || r.dateDepart < aujourdhui) continue;
    if (!(r.lignes || []).some((l) => cleMotsTries(l?.nom) === cle)) continue;
    transports.push({ date: r.dateDepart, site: r.site || "", prevue: true, num: `rotation préparée par ${r.par?.nom || "le superviseur"}` });
  }
  transports.sort((x, y) => (x.date < y.date ? 1 : -1));
  const t = transports[0];
  if (t?.prevue) {
    return { statut: "confirmee", date: t.date, site: t.site, source: "rotation", detail: `Transport prévu (${t.num}) : ne faites pas de demande de transport` };
  }
  const surSiteDepuis = (date) => derniere && derniere.date >= date && derniere.site && !["Siège LS", "Hors site"].includes(derniere.site)
    && !["conge", "malade", "mission"].includes(derniere.situation);
  if (t && !surSiteDepuis(t.date)) {
    return { statut: t.payee ? "confirmee" : "a_confirmer", date: t.payee ? t.date : null, site: t.site, source: "transport",
      detail: t.payee ? `Transport payé (${t.num})` : `Transport demandé (${t.num}), en attente de paiement` };
  }
  // 2. Remplacement : la personne est désignée pour remplacer quelqu'un sur un site
  const r = remplacements.filter((x) => cleMotsTries(x?.remplacant) === cle && !["annule", "sans_remplacant"].includes(x?.statut)
    && String(x?.dateDebut || "") >= aujourdhui).sort((x, y) => (x.dateDebut > y.dateDebut ? 1 : -1))[0];
  if (r) return { statut: "a_confirmer", date: null, site: r.site || "", source: "remplacement", detail: `Remplacement prévu à partir du ${r.dateDebut}` };
  // 3. Planning de la RH : premier jour de travail à venir
  const futurs = Object.keys(cases || {}).filter((j) => j > aujourdhui).sort();
  // Absent du site : pas de pointage depuis plus de 2 jours (repos à la maison après un départ en repos), congé ou maladie
  const enRepos = !derniere || ["conge", "malade"].includes(derniere.situation) || derniere.date < lim(aujourdhui, -2);
  if (enRepos) {
    for (const j of futurs) {
      const c = cases[j];
      if (c && ["J", "N", "V", "M", "B", "F"].includes(c.c) && c.s) return { statut: "confirmee", date: j, site: c.s, source: "planning", detail: "Prévue au planning par la RH" };
    }
  }
  // 4. Déjà au travail sur un site
  if (derniere && !enRepos && derniere.site) return { statut: "sur_site", date: null, site: derniere.site, source: "pointage", detail: `Pointé(e) sur ${derniere.site} le ${derniere.date}` };
  return { statut: "inconnue", date: null, site: "", source: "" };
}

// ---------------------------------------------------------------- Première page selon le service (19/12/2026)
/**
 * Mme SOULAMA (19/12/2026) : plus de choix du site à l'entrée ; après la connexion, chacun arrive sur la première page de
 * son service (Opérations → Opérations, service financier → Caisse, HSE → HSE, RH → RH aujourd'hui, Maintenance →
 * Maintenance). Le site se change ensuite dans les filtres de chaque module.
 * La Direction et le support gardent l'accueil général (leur tableau de bord) ; terrain, atelier, coursier et benneur gardent
 * leur espace. Retour : { module, vue? } ou null (accueil). Seul un module que la personne a est proposé.
 */
const dans = (liste, uid) => (Array.isArray(liste) ? liste : []).some((x) => x?.uid === uid);
// M. SOULAMA ADAMA (Mme SOULAMA, 19/12/2026 : « l'appli d'Adama s'ouvrira toujours sur ce rapport ») : à chaque ouverture
// de l'application, le rapport d'activité quotidien (avec le rapport du mois), même si un autre module était resté ouvert.
export const ARRIVEE_RAPPORT_JOUR = ["SOULAMA ADAMA"];
const motsTries = (s) => majuscules(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");
export const arriveSurRapportJour = (u) => !!u?.nom && u.support !== true && ARRIVEE_RAPPORT_JOUR.some((n) => motsTries(n) === motsTries(u.nom));
// M. Boris (chef du service Maintenance, rôle TECH) et Loïc (Mme SOULAMA, 19/12/2026 : « pareil pour Boris et Loïc ») :
// à chaque ouverture, le rapport d'activité de la Maintenance (v515).
export const arriveSurRapportMaintenance = (u) => !!u?.nom && u.support !== true && u.roleCaisse !== "DG"
  && (u.roleCaisse === "TECH" || SUPPLEANTS_VALIDATION.some((n) => motsTries(n) === motsTries(u.nom)));
export function premierePageService(u, compte = {}, cfgs = {}, modules = [], { ouvreRh = false } = {}) {
  if (arriveSurRapportJour(u) && modules.includes("rapport_jour")) return { module: "rapport_jour", toujours: true };
  if (arriveSurRapportMaintenance(u) && modules.includes("rapport_maintenance")) return { module: "rapport_maintenance", toujours: true };
  if (!u?.uid || u.support === true || u.roleCaisse === "DG") return null;
  const espace = espaceDe(u, compte, cfgs);
  if (espace && espace !== "general") return null;
  const ops = cfgs.cfgOps || {};
  const poste = majuscules(compte?.poste);
  const candidats = [];
  // 1. RH (habilités RH, Mme YTE, Mme KOUMA) : « RH aujourd'hui »
  if (ouvreRh) candidats.push({ module: "rh", vue: "aujourdhui" });
  // 2. Service financier (RAF, caisse) : la Caisse
  if (["RAF", "CAISSE"].includes(u.roleCaisse)) candidats.push({ module: "caisse" });
  // 3. HSE
  if (u.roleCaisse === "HSE" || dans(ops.hse, u.uid)) candidats.push({ module: "hse" });
  // 4. Maintenance (responsable technique, responsables Maintenance désignés dans les Opérations)
  if (u.roleCaisse === "TECH" || dans(ops.maintenance, u.uid)) candidats.push({ module: "maintenance" });
  // 4 bis. Agent de suivi des convois (v509) : arrive sur « Suivi des convois »
  // v620 : leur propre module épuré « Rapport caméras » (fatigue, ÉPI, comportement ; quel chauffeur avec quel camion)
  if (dans(ops.agentsSuivi, u.uid)) candidats.push({ module: "suivi_camera" }, { module: "operations", vue: "suivi_convois" });
  // 5. Opérations (responsable des opérations, N1, coordinateurs, superviseurs, dispatcheurs, pré-enregistrement)
  if (["OPS", "N1"].includes(u.roleCaisse) || ["responsables", "coordinateurs", "superviseurs", "dispatcheurs", "preenregistreurs"].some((k) => dans(ops[k], u.uid))) {
    candidats.push({ module: "operations" });
  }
  // 6. Responsable Maintenance par son rôle
  if (u.roleMaintenance === "responsable") candidats.push({ module: "maintenance" });
  // 7. D'après le poste du profil
  if (/COMPTA|CAISS|FINANC|TRESOR/.test(poste)) candidats.push({ module: "caisse" });
  if (/HSE|SECURITE/.test(poste)) candidats.push({ module: "hse" });
  if (/RESSOURCES HUMAINES|(^|[^A-Z])RH([^A-Z]|$)/.test(poste)) candidats.push({ module: "rh", vue: "aujourdhui" });
  if (/MAINTENANCE|MECANI|ATELIER/.test(poste)) candidats.push({ module: "maintenance" });
  if (/OPERATION|EXPLOITATION|LOGISTI|SUPERVISEUR|DISPATCH|COORDINAT/.test(poste)) candidats.push({ module: "operations" });
  return candidats.find((c) => modules.includes(c.module)) || null;
}
