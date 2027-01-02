// =============================================================
// Mode d'emploi et recherche dans chaque module (demande de Mme SOULAMA du 16/12/2026 : « un module mode d'emploi
// disponible à l'accueil ; dans chaque module, une barre de recherche qui fera les recherches dans le module concerné ;
// un mode d'emploi avec tout type de questions que l'on peut se poser, avec beaucoup d'images ; selon les recherches et
// les modifications de l'appli, améliorer le mode d'emploi chaque jour »).
// Logique pure, sans Firebase : utilisée par l'application et par le serveur (journal des recherches).
// =============================================================

/** Texte sans accents ni majuscules, ponctuation remplacée par des espaces */
export const normaliser = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/['’`]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// Petits mots sans intérêt pour la recherche
const VIDES = new Set(["le", "la", "les", "un", "une", "des", "de", "du", "d", "l", "a", "au", "aux", "et", "ou", "en", "je", "j", "tu",
  "il", "elle", "on", "nous", "vous", "mon", "ma", "mes", "ton", "ta", "tes", "son", "sa", "ses", "est", "sont", "pour", "par", "sur",
  "dans", "que", "qui", "quoi", "comment", "pourquoi", "quand", "ne", "pas", "plus", "faire", "fait", "ce", "cet", "cette", "ces",
  "y", "s", "se", "me", "m", "t", "c", "qu", "n", "avec", "sans", "peut", "peux", "puis", "dois", "doit", "faut", "il", "quel", "quelle"]);

/** Mots utiles d'une recherche */
export const motsRecherche = (q) => normaliser(q).split(" ").filter((m) => m && !VIDES.has(m));

/** Racine grossière d'un mot (pluriels, féminins, infinitifs) pour rapprocher « pointer », « pointage », « pointé » */
export const racine = (m) => {
  let r = normaliser(m);
  if (r.length > 5) r = r.replace(/(ements|ement|ations|ation|ages|age|ees|ee|es|er|ez|e|s)$/, "");
  return r.length >= 3 ? r : normaliser(m);
};

// ---------------------------------------------------------------- Modules
/** Modules de l'application : clé, titre, couleur et icône du mode d'emploi */
export const MODULES_AIDE = [
  { k: "general", titre: "Premiers pas", sous: "Connexion, accueil, mot de passe, mise à jour", couleur: "#2E78D0", icone: "Compass" },
  { k: "pointage", titre: "Pointage", sous: "Pointer le matin et le soir, équipe, rations", couleur: "#0E9F6E", icone: "CalendarCheck" },
  { k: "terrain", titre: "Mon espace chauffeur", sous: "Panne, ÉPI, transport, avance, mes jours", couleur: "#E97A28", icone: "Truck" },
  { k: "caisse", titre: "Caisse", sous: "Demandes de paiement, validations, paiements", couleur: "#1E4D8B", icone: "Wallet" },
  { k: "maintenance", titre: "Maintenance", sous: "Pannes, réparations, achats, stock, pneus", couleur: "#C2410C", icone: "Wrench" },
  { k: "operations", titre: "Opérations", sous: "Sites, camions, convois, rotation", couleur: "#0F766E", icone: "MapPin" },
  { k: "flotte", titre: "Flotte", sous: "Dossier et documents de chaque engin", couleur: "#475569", icone: "Truck" },
  { k: "rh", titre: "Ressources humaines", sous: "Absences, congés, dossiers, entrées sur site", couleur: "#7C3AED", icone: "Users" },
  { k: "planning", titre: "Planning", sous: "Grille du mois, présence et repos", couleur: "#DB2777", icone: "CalendarDays" },
  { k: "hse", titre: "HSE", sous: "Inspections, ÉPI, formations", couleur: "#CA8A04", icone: "HardHat" },
  { k: "coursiers", titre: "Courses", sous: "Demander une course, suivre les coursiers", couleur: "#0891B2", icone: "Send" },
  { k: "financier", titre: "Financier", sous: "Banques, chèques, dépenses, bons", couleur: "#15803D", icone: "Landmark" },
  { k: "parametres", titre: "Paramètres", sous: "Engins, personnel, sites, mots de passe", couleur: "#64748B", icone: "Settings" },
  { k: "dossier", titre: "Mon dossier", sous: "Fiches de paie, jours de travail, pièces", couleur: "#9333EA", icone: "FolderOpen" },
  { k: "repertoire", titre: "Répertoire", sous: "Fournisseurs, clients, prix des pièces, démarches", couleur: "#0369A1", icone: "BookUser" },
  { k: "rapports", titre: "Rapports", sous: "Camions et salariés au travail : jour, semaine, mois", couleur: "#7C3AED", icone: "BarChart3" },
];
export const moduleAide = (k) => MODULES_AIDE.find((m) => m.k === k) || null;

/** Nom affiché dans l'en-tête d'un module (« CAISSE », « RESSOURCES HUMAINES »…) → clé du module */
export function cleModuleDepuisLibelle(libelle) {
  const n = normaliser(libelle);
  if (!n) return "";
  const table = [
    ["maintenance", "maintenance"], ["coursier", "coursiers"], ["flotte", "flotte"], ["planning", "planning"], ["parametre", "parametres"],
    ["caisse aa", "caisseaa"], ["tresorerie", "tresorerie"], ["abidjanaise", "caisseaa"], ["caisse", "caisse"], ["mon dossier", "dossier"], ["ressources humaines", "rh"],
    ["financier", "financier"], ["repertoire", "repertoire"], ["rapport", "rapports"], ["operation", "operations"], ["pointage", "pointage"], ["hse", "hse"], ["terrain", "terrain"],
  ];
  for (const [mot, k] of table) if (n.includes(mot)) return k;
  return "";
}

// ---------------------------------------------------------------- Écrans de chaque module (recherche dans le module)
/**
 * Écrans ouvrables depuis la recherche d'un module : `vue` = écran gardé par le module (sessionStorage) ou de la
 * Maintenance. Un écran que la personne n'a pas le droit de voir retombe sur l'écran d'accueil du module.
 */
export const ECRANS_MODULES = {
  pointage: [
    ["jour", "Ma journée", "pointer le matin, fin de journée, mes derniers jours"],
    ["equipe", "Équipe du jour", "tout le personnel, confirmer, retourner, pointer pour lui"],
    ["monsite", "Mon site", "ont pointé, pas pointé, clôture du soir, annonce des camions"],
    ["rations", "Rations", "calcul, oui non, montants, numéro Wave, envoi en caisse, barème"],
    ["bons", "Bons de travail", "bons attendus, remis, photo du bon"],
    ["remplacements", "Remplacer", "remplaçant, fin de rotation, transport"],
    ["entrees", "Entrées sur site", "entrée, coordinateur, RH, refus"],
    ["activites", "Activités", "rapport du jour, tâches affectées, favoris"],
    ["reglages", "Réglages", "heures, valideurs par site, suppléant, zones de pointage"],
  ],
  caisse: [
    ["liste", "Demandes", "à valider, à payer, payées, rejetées, recherche, filtres"],
    ["nouvelle", "Nouvelle demande", "ration, transport, carburant, frais de route, avance, prêt, pièces"],
    ["superviseur", "En attente (superviseur)", "demandes de mes sites en attente"],
    ["operations", "Opérations journalières", "entrées, sorties, solde, export"],
    ["bloc", "Bloc de paiement", "payer plusieurs demandes Wave, fichier Wave"],
    ["waves", "Numéros Wave à vérifier", "numéro Wave non confirmé, confirmer à sa place, débloquer, numéros changés"],
    ["historique", "Historique des achats", "pièces, fournisseurs"],
    ["delais", "Délais de validation", "qui garde les demandes, depuis combien de temps, retards, temps moyen"],
    ["pneus", "Pneus", "lots reçus, stock de pneus"],
    ["param", "Paramètres de la Caisse", "personnel, listes, sites, code de caisse"],
  ],
  rh: [
    ["aujourdhui", "RH aujourd'hui", "présences, relèves, dossiers, recrutement"],
    ["objectifs", "Objectifs RH", "objectifs du service RH, niveau, vert, rouge, rapport d'activité du jour, du mois"],
    ["tableau", "Tableau", "situation du personnel, alertes"],
    ["rotation", "Rotation", "sur le site, au travail, en repos"],
    ["chauffeurs", "Gestion des chauffeurs", "retrait d'urgence, échange, chauffeurs en repos à rappeler, alertes hors site 7 jours, sans camion, moins de 22 jours"],
    ["jours", "Jours", "jours travaillés sur jours dus, export"],
    ["pointage", "Absences", "saisir une absence"],
    ["conges", "Congés", "congé exceptionnel, maladie, certificat"],
    ["agents", "Agents", "fiche agent, totaux"],
    ["dossiers", "Dossiers", "pièces, contrat, fiches de paie, historique"],
    ["signalements", "Signalés", "signalements, courriers, sanctions"],
    ["arrivees", "Arrivées", "entrées sur site"],
    ["recrutement", "Recrutement", "postes, candidats (nom, CNI), notes des tests, entretiens, tests vierges"],
    ["tests", "Tests en ligne", "générer un code pour un candidat, séances, résultats, tests prêts à l'emploi"],
    ["paiements", "Paiements", "demandes de paiement de la RH"],
  ],
  operations: [
    ["accueil", "Accueil", "tableau de bord du site, indicateurs"],
    ["convois", "Convois", "créer un convoi, camion journalier, départ, arrivée"],
    ["suivi_convois", "Suivi des convois", "vidéosurveillance, mission, position, alerte, relève, déchargement, réception, rapport de mission"],
    ["sites", "Rotation", "personnel et véhicules par site, affecter, sortir"],
    ["gestion_chauffeurs", "Gestion des chauffeurs", "retrait d'urgence, échanger camions sites jour nuit, rappeler un chauffeur en repos, alertes RH 7 jours, sans camion, 22 jours"],
    ["suivi", "Camions", "suivi des camions, états"],
    ["alertes", "Alertes", "alertes à traiter, tickets"],
    ["reglages", "Paramètres", "rôles, superviseurs, tarifs, reprise des convois WhatsApp de Tongon"],
  ],
  hse: [
    ["journee", "Ma journée", "par quoi commencer, où faire mon rapport, 4 étapes, inspecter, contrôler, activités, photos, envoyer"],
    ["tableau", "Tableau de bord", "urgences de sécurité, véhicules inspectés, refus, bloqués, alcool, accidents, situation par site, ÉPI, rapports"],
    ["demandes", "Demandes de paiement", "demandes HSE"],
    ["inspections", "Inspections", "sécurité avant départ, fiche du jour, accepter, refuser un véhicule"],
    ["fiche", "Fiche technique", "remplir à la main la grille d'un véhicule, cocher, listes déroulantes, site, camion, chauffeur"],
    ["stocks", "Stocks et dotations", "ÉPI, point des ÉPI, entrées, sorties, retours"],
    ["formations", "Formations", "sessions, participants"],
    ["rapport", "Rapport du jour", "rapport journalier HSE, alcootest, fatigue, quart d'heure sécurité, réunion du soir, feuille de présence, visa"],
  ],
  suivi_camera: [
    ["liste", "Rapport caméras des convois", "quel chauffeur avec quel camion, fatigue, epi, comportement, suivi 100 % ou panne, rapports du jour"],
  ],
  rapport_hse: [
    ["liste", "Rapport journalier HSE", "rapports des sites, à viser, activités, contrôles alcool et fatigue, inspections refusées"],
  ],
  tresorerie: [
    ["tableau", "Comptabilité et trésorerie", "position de trésorerie, caisse, factures, recouvrement, banques, dépenses à payer, tous les onglets"],
  ],
  financier: [
    ["recouvrement", "Recouvrement clients", "factures clients, paiements reçus, relances, créances"],
    ["echeancier", "Échéancier des dépenses", "chèques, traites, virements à payer, fournisseurs"],
    ["tableau", "Banque", "soldes, relevés"],
    ["cheques", "Chèques en attente de passage", "chèques remis pas encore encaissés, compte à rebours, date de passage"],
    ["client", "Clients", "chèques clients"],
    ["fournisseur", "Fournisseurs", "chèques et virements"],
    ["cnps", "CNPS", "paiements CNPS"],
    ["impot", "Impôts", "paiements des impôts"],
    ["depenses", "Dépenses", "dépenses par service, seuils"],
    ["bons", "Bons", "bons de travail à recevoir"],
    ["journees", "Journées", "journées clôturées par site"],
  ],
  coursiers: [
    ["miennes", "Mes courses", "courses à faire, par zone"],
    ["tableau", "En cours", "toutes les courses du jour, effectuées"],
    ["demander", "Demander une course", "zone, lieu, coursier"],
    ["demandes", "Mes demandes", "mes courses demandées"],
    ["pieces", "Pièces", "pièces à acheter, déposer à la gare, colis, reçu de dépôt"],
  ],
  planning: [
    [{ onglet: "bord" }, "Tableau de bord", "au travail, repos, camions"],
    [{ onglet: "general" }, "Général", "grille du mois de tout le personnel"],
    [{ onglet: "site" }, "Par site", "grille d'un site"],
    [{ onglet: "presence" }, "Présence & repos", "synthèse de paie, chauffeurs en repos"],
    [{ onglet: "moi" }, "Mon planning", "mes jours prévus"],
    [{ onglet: "personnel" }, "Personnel", "inscrire, entrées, sortie du site"],
  ],
  flotte: [
    ["liste", "Liste des engins", "dossier de chaque engin"],
    ["fichiers", "Fichiers de la flotte", "documents de tous les engins"],
  ],
  voir_comme: [
    ["choix", "Voir comme un collaborateur", "ce que voit un collaborateur, en consultation seulement"],
  ],
  demo_chauffeur: [
    ["espace", "Démonstration chauffeur", "chauffeur fictif pour former les chauffeurs, rien n'est enregistré"],
  ],
  controle: [
    ["sites", "Contrôle des sites", "questionnaire personnel et flotte, comparatif avec l'application"],
  ],
  pilotage: [
    ["activite", "Activité de toute l'entreprise", "production du jour, services et responsables sans activité"],
    ["rentabilite", "Coefficients d'exploitation", "charges directes sur le chiffre d'affaires HT par site, appréciation, marge"],
    ["engins", "Maintenance par camion et engin", "ratio maintenance et pneus sur le chiffre d'affaires"],
    ["simulation", "Simulation de rentabilité", "chiffre d'affaires, maintenance, autres charges"],
    ["objectifs", "Objectifs et normes", "coefficients recommandés, seuils, objectifs 2027"],
    ["salaires", "Masse salariale et frais de structure", "saisie mensuelle par site"],
  ],
  rapport_jour: [
    ["direct", "Rapport d'activité en direct", "chiffre d'affaires, camions, personnel, pannes, dépenses d'aujourd'hui"],
    ["mois", "Rapport d'activité du mois", "cumul du mois : chiffre d'affaires, budget, jour par jour, camions qui ont le plus rapporté"],
  ],
  rapport_maintenance: [
    ["direct", "Rapport de la Maintenance en direct", "urgences, disponibilité, pièces et achats, préventif, équipe, coûts"],
    ["mois", "Rapport de la Maintenance du mois", "pannes déclarées et clôturées, disponibilité moyenne, pièces payées, jour par jour"],
    ["preventif", "Planification préventive", "vidanges, visite technique, assurance, carte de transport, pneus à remplacer sur 60 jours, part du préventif"],
  ],
  rapports: [
    ["jour", "Rapport journalier", "camions et salariés au travail ce jour-là, par site"],
    ["semaine", "Rapport hebdomadaire", "semaine du lundi au dimanche, jour par jour"],
    ["mois", "Rapport mensuel", "mois civil, utilisation de la flotte"],
  ],
  repertoire: [
    ["tous", "Répertoire", "tous les fournisseurs et clients, téléphones, localisation"],
    ["fournisseurs", "Fournisseurs", "ce qui a été acheté chez chacun, prix, immatriculations"],
    ["clients", "Clients", "clients, clients potentiels, chèques reçus"],
    ["demarche", "Noter une démarche commerciale", "visite, appel, devis, relance"],
  ],
  parametres: [
    ["vehicules", "Véhicules", "ajouter, modifier, retirer un engin"],
    ["personnel", "Personnel", "noms, téléphones, ajouter une personne"],
    ["sites", "Sites", "ajouter, renommer un site"],
    ["motsdepasse", "Mots de passe", "réinitialiser, mot de passe provisoire"],
  ],
  suivi_pieces: [
    ["liste", "Suivi des pièces", "achat, gare, colis, arrivée sur site, remise, pose, photos, pièce remplacée, retard"],
  ],
  maintenance: [
    ["home", "Accueil Maintenance", "déclarer, suivre, pièces et pneus, parc"],
    ["new", "Nouvelle saisie", "panne, réparation, journalière, vidange, accident"],
    ["plan_entretien", "Plan de maintenance par engin", "plan préventif de chaque camion et engin : quoi contrôler, quoi changer, quand ; noter les travaux faits"],
    ["open", "Tâches ouvertes", "fermer, modifier une tâche"],
    ["tickets", "Tickets de panne", "pannes, incidents, accidents"],
    ["pannes_categories", "Pannes par catégorie", "système, organe, symptôme, cause, pannes qui reviennent, immobilisation"],
    ["reprise_whatsapp", "Reprise du groupe WhatsApp", "historique septembre à décembre : pannes, dépannages, pneus, graissages, vidanges"],
    ["pieces", "Demandes d'achat", "pièces, visas, réception, montage"],
    ["stock_general", "Stock général", "par site, par rayon, entrées et sorties"],
    ["pneus", "Pneus", "schéma, position de chaque pneu, journal"],
    ["dispo", "Disponibilité du parc", "camions sur site, immobilisés, pannes du site, freinage signalé, réparé"],
    ["planification", "Planification", "vidanges prévues, kilométrage journalier moyen, entretien"],
    ["bons_intervention", "Bons d'intervention", "pannes à attribuer, maintenancier, temps prévu, avoir reçu, retards"],
    ["releves_compteurs", "Kilomètres et compteurs horaires", "relevés km et heures (horodateur), toute la flotte, PDF et Excel"],
    ["journal", "Enregistrer la journée", "journal du jour, RAS"],
    ["administratif", "Documents des engins", "visite technique, assurance, carte de transport"],
    ["control", "Contrôle", "saisies à valider, achats"],
    ["history", "Historique", "toutes les saisies"],
  ],
};

/** Écrans d'un module trouvés par la recherche */
export function ecransTrouves(module, q) {
  const mots = motsRecherche(q);
  if (!mots.length) return [];
  return (ECRANS_MODULES[module] || [])
    .map(([vue, titre, mots2]) => ({ vue, titre, score: score(mots, `${titre} ${mots2}`, `${titre}`) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- Recherche dans les questions
/** Score d'un texte pour des mots : mot entier > début de mot > racine ; bonus pour le titre */
export function score(mots, texte, titre = "") {
  const t = ` ${normaliser(texte)} `;
  const tt = ` ${normaliser(titre)} `;
  let s = 0;
  let trouves = 0;
  for (const m of mots) {
    let p = 0;
    if (t.includes(` ${m} `)) p = 3;
    else if (t.includes(` ${m}`)) p = 2;
    else { const r = racine(m); if (r.length >= 3 && t.includes(` ${r}`)) p = 1.5; else if (m.length >= 4 && t.includes(m)) p = 1; }
    if (p && tt.includes(` ${racine(m)}`)) p += 2;
    if (p) trouves += 1;
    s += p;
  }
  if (!trouves) return 0;
  // Toutes les questions qui ont tous les mots d'abord
  return s + (trouves === mots.length ? 5 : 0) - (mots.length - trouves) * 1.5;
}

/** Texte cherché d'une question : question, mots clés, réponse, étapes */
export const texteQuestion = (x) => [x.q, (x.mots || []).join(" "), x.r || "", ...(x.etapes || []).map((e) => e.t || "")].join(" ");

/**
 * Recherche dans le mode d'emploi. `modules` : modules du compte (les questions d'un module qu'il n'a pas viennent
 * après) ; `module` : module en cours (ses questions d'abord). Retour : questions triées, avec `score`.
 */
export function rechercherAide(q, questions = [], { modules = null, module = "", max = 20 } = {}) {
  const mots = motsRecherche(q);
  if (!mots.length) return [];
  return questions
    .map((x) => {
      let s = score(mots, texteQuestion(x), x.q);
      if (!s) return null;
      if (module && x.module === module) s += 4;
      if (modules && x.module && !["general", "dossier"].includes(x.module) && !modules.includes(x.module)) s -= 4;
      return { ...x, score: s };
    })
    .filter((x) => x && x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

/** Questions d'un chapitre (module), dans l'ordre du mode d'emploi */
export const questionsDuModule = (questions, module) => questions.filter((x) => x.module === module);

/** Chapitres à montrer à une personne : ceux de ses modules, puis « Premiers pas » et « Mon dossier » toujours */
export function chapitresVisibles(modules = [], tous = false) {
  return MODULES_AIDE.filter((m) => tous || ["general", "dossier"].includes(m.k) || modules.includes(m.k)
    || (m.k === "terrain" && modules.includes("terrain")));
}

// ---------------------------------------------------------------- Journal et amélioration quotidienne
export const SORTES_JOURNAL = ["recherche", "consultee", "utile", "pas_utile", "question"];

/** Entrée du journal (aucun nom : le module, l'espace, le texte cherché, le nombre de résultats) */
export function nettoyerJournal(d = {}) {
  const sorte = SORTES_JOURNAL.includes(d.sorte) ? d.sorte : null;
  if (!sorte) return null;
  const texte = String(d.texte || "").replace(/\s+/g, " ").trim().slice(0, 160);
  const question = String(d.question || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 60);
  if ((sorte === "recherche" || sorte === "question") && normaliser(texte).length < 3) return null;
  if (["consultee", "utile", "pas_utile"].includes(sorte) && !question) return null;
  return {
    sorte, texte, question,
    module: String(d.module || "").replace(/[^a-z]/g, "").slice(0, 20),
    nb: Number.isFinite(Number(d.nb)) ? Math.max(0, Math.min(999, Math.round(Number(d.nb)))) : null,
    espace: ["terrain", "atelier", "coursier", "general"].includes(d.espace) ? d.espace : "",
  };
}

/**
 * Synthèse des 30 derniers jours (calculée chaque jour par le serveur) :
 *   - populaires : questions les plus consultées ;
 *   - sansReponse : recherches et questions posées restées sans réponse, regroupées par texte (à traiter par la Direction) ;
 *   - pasUtiles : questions jugées « pas utile ».
 * `traitees` : textes normalisés déjà traités (réponse écrite ou ignorée).
 */
export function syntheseJournal(entrees = [], traitees = []) {
  const vu = new Set(traitees.map(normaliser));
  const consult = new Map();
  const sans = new Map();
  const pas = new Map();
  const utiles = new Map();
  for (const e of entrees) {
    if (!e?.sorte) continue;
    if (e.sorte === "consultee" && e.question) consult.set(e.question, (consult.get(e.question) || 0) + 1);
    if (e.sorte === "utile" && e.question) utiles.set(e.question, (utiles.get(e.question) || 0) + 1);
    if (e.sorte === "pas_utile" && e.question) pas.set(e.question, (pas.get(e.question) || 0) + 1);
    if ((e.sorte === "recherche" && e.nb === 0) || e.sorte === "question") {
      const cle = normaliser(e.texte);
      if (!cle || vu.has(cle)) continue;
      const x = sans.get(cle) || { texte: e.texte, nb: 0, modules: [], posee: false, dernier: 0 };
      x.nb += 1;
      if (e.module && !x.modules.includes(e.module)) x.modules.push(e.module);
      if (e.sorte === "question") x.posee = true;
      x.dernier = Math.max(x.dernier, Number(e.at) || 0);
      sans.set(cle, x);
    }
  }
  const tri = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return {
    populaires: tri(consult).slice(0, 12).map(([question, nb]) => ({ question, nb })),
    sansReponse: [...sans.entries()].map(([cle, x]) => ({ cle, ...x }))
      .sort((a, b) => Number(b.posee) - Number(a.posee) || b.nb - a.nb || b.dernier - a.dernier).slice(0, 60),
    pasUtiles: tri(pas).slice(0, 20).map(([question, nb]) => ({ question, nb, utiles: utiles.get(question) || 0 })),
  };
}

// ---------------------------------------------------------------- Questions ajoutées dans l'application
/** Qui écrit des réponses dans l'application : Direction, support, responsable des paramètres */
export const peutGererAide = (u, cfgParametres) => !!u && (u.support === true || u.roleCaisse === "DG" || u.c === "DG"
  || (!!cfgParametres?.gestionnaire?.uid && cfgParametres.gestionnaire.uid === u.uid));

/** Question écrite par la Direction : question, module, étapes (texte), écran à ouvrir */
export function nettoyerQuestionAjoutee(d = {}) {
  const q = String(d.q || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const module = MODULES_AIDE.some((m) => m.k === d.module) ? d.module : "general";
  const etapes = (Array.isArray(d.etapes) ? d.etapes : String(d.etapes || "").split(/\n+/))
    .map((e) => String(typeof e === "string" ? e : e?.t || "").replace(/\s+/g, " ").trim().slice(0, 400)).filter(Boolean).slice(0, 12);
  const mots = String(d.mots || "").split(/[,;\n]+/).map((m) => m.trim().slice(0, 40)).filter(Boolean).slice(0, 15);
  return { q, module, etapes, mots, vue: typeof d.vue === "string" ? d.vue.slice(0, 40) : "", source: String(d.source || "").slice(0, 160) };
}
export function controlerQuestionAjoutee(x) {
  if (!x.q || x.q.length < 8) return "Écrivez la question (au moins 8 caractères).";
  if (!x.etapes.length) return "Écrivez la réponse : une étape par ligne.";
  return "";
}
/** Question ajoutée → même forme que les questions du mode d'emploi (étapes sans image) */
export const versQuestion = (doc) => ({
  id: `ajout-${doc.id}`, module: doc.module, q: doc.q, mots: doc.mots || [], ajoutee: true,
  cible: doc.vue ? { module: doc.module, vue: doc.vue } : null,
  etapes: (doc.etapes || []).map((t) => ({ t })), maj: doc.majLe || doc.creeLe || null,
});
