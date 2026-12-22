// =============================================================
// Catégories détaillées des paiements du service financier (Mme SOULAMA, 22/12/2026 : « affiner au maximum pour bien
// catégoriser les dépenses »). Chaque objet d'un paiement (ligne) reçoit une catégorie précise, choisie dans la liste
// de sa nature (facture fournisseur, CNPS, impôts, banque, charges fixes), et un site d'imputation. La catégorie dit :
//   - le service qui porte la dépense (Opération, Maintenance, HSE, Administration), même payée par la comptabilité ;
//   - le poste, la catégorie et le type du tableau de bord de la caisse (onglet SAISIE CAISSE), valeurs de l'onglet
//     LISTES lettre pour lettre ;
//   - la charge du Pilotage (maintenance, pneus, salaires, rations, HSE et autres, imprévus, carburant) ou « pas une
//     charge du mois » (investissement, remboursement de capital, TVA, caution, flux entre sociétés du groupe…) ;
//   - un compte comptable indicatif (plan SYSCOHADA), à confirmer par la comptabilité.
// Logique pure : aucune dépendance Firebase.
// =============================================================

const SIEGE = "Siège LS";
const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** [k, libellé, service imputé, [poste, catégorie, type] du tableau de bord, charge du Pilotage (null = pas une charge), compte, véhicules utiles] */
const L = (k, nom, service, tdb, pilotage, compte, vehicules = false, extra = {}) => ({ k, nom, service, tdb, pilotage, compte, vehicules, ...extra });

const ADMIN_DIVERS = ["Divers administratifs", "Divers administratifs", "autre"];
const IMPOTS = ["Impôts & taxes (hors IS)", "Impôts, taxes & patentes", "taxe / impôt"];
const BANQUE = ["Frais bancaires", "Frais bancaires / opérations bancaires", "Opération Bancaire"];
const CNPS = ["Charges sociales (CNPS)", "Salaire", "salaire"];

/** Catalogue : nature de paiement → groupes → catégories */
export const CATALOGUE_FINANCE = {
  fin_fournisseur: [
    { groupe: "Transport et exploitation", items: [
      L("st_transport", "Sous-traitance transport (camions loués)", "Opération", ["Sous-traitance", "Sous-traitance transport", "transport"], null, "621", true,
        { note: "Déjà déduite du chiffre d'affaires part LS : pas recomptée en charge." }),
      L("location_engins", "Location d'engins ou de matériel", "Opération", ["Sous-traitance", "Sous-traitance transport", "équipement"], "hse", "6223", true),
      L("carburant", "Carburant (facture de station)", "Opération", ["Gasoil", "Carburant", "carburant"], "carburant", "6053", true),
      L("peages", "Péages, pesées, pont-bascule", "Opération", ["Péages + pesées + route", "Péages / pesées / pont-bascule", "Frais de route"], "rations", "618", true),
      L("hebergement", "Hôtel, hébergement en mission", "Opération", ["Hôtel / hébergement", "Hébergement / hôtel", "hôtel"], "rations", "6181"),
      L("ouvriers", "Ouvriers journaliers, main-d'œuvre extérieure", "Opération", ["Ouvrier journalier", "Ouvrier journalier", "Personnel exterieur"], "salaires", "637"),
      L("transitaire", "Transitaire, dédouanement, expédition", "Administration", ["Transitaire Ls KALIBA", "Divers administratifs", "Transitaire Ls KALIBA"], "hse", "6324"),
    ] },
    { groupe: "Maintenance et atelier", items: [
      L("pieces", "Pièces détachées", "Maintenance", ["Pièces détachées / réparations", "Maintenance Corrective", "pièces détachées"], "maintenance", "6042", true),
      L("pneus", "Pneumatiques, jantes, chambres à air", "Maintenance", ["Pneumatiques", "Maintenance Pneumatique", "pneu"], "pneus", "6042", true),
      L("lubrifiants", "Huiles, filtres, graisse, liquides", "Maintenance", ["Lubrifiants / filtres / consommables", "Lubrifiant (huiles, liquides, graisse)", "huile moteur"], "maintenance", "6042", true),
      L("batteries", "Batteries et électricité des véhicules", "Maintenance", ["BATTERIE", "Batteries & électricité", "batterie"], "maintenance", "6042", true),
      L("garage", "Garage externe, main-d'œuvre de réparation", "Maintenance", ["Prestations garage externe", "Prestations garage externe", "main d'œuvre"], "maintenance", "6242", true),
      L("carrosserie", "Carrosserie, soudure, bâche", "Maintenance", ["Réparation Cabine", "Carrosserie / soudure / bâche", "soudure"], "maintenance", "6242", true),
      L("remorquage", "Remorquage, dépannage", "Maintenance", ["Remorquage", "Remorquage", "Remorquage"], "maintenance", "6242", true),
      L("lavage", "Lavage, graissage", "Maintenance", ["Lavage Camion ", "Lavage / graissage", "Lavage Graissage"], "maintenance", "6242", true),
      L("outillage", "Outillage et équipement d'atelier", "Maintenance", ["Outillage & équipement atelier", "Matériel Maintenance", "Outillage Mecanicien LS"], "maintenance", "6056"),
      L("transport_pieces", "Transport et expédition de pièces", "Maintenance", ["transport pièce détachée", "Transport pièces détachées", "Transport pièce détaché"], "maintenance", "6015", true),
    ] },
    { groupe: "HSE et santé", items: [
      L("epi", "ÉPI et tenues de travail", "HSE", ["EPI / équipements de protection", "EPI / équipements de protection", "EPI"], "hse", "6056"),
      L("securite", "Matériel de sécurité (extincteurs, trousses, signalisation)", "HSE", ["Matériel sécurité (extincteurs, trousses, signalisation)", "Matériel sécurité (extincteurs, trousses, signalisation)", "équipement"], "hse", "6056"),
      L("medical", "Visites médicales, aptitude, soins", "HSE", ["Visites médicales / aptitude", "Visites médicales / aptitude", "visite médicale"], "hse", "638"),
      L("formation", "Formation et sensibilisation", "HSE", ["Formation & sensibilisation sécurité", "Formation & sensibilisation sécurité", "formation"], "hse", "633"),
    ] },
    { groupe: "Bureau, services et conseil", items: [
      L("fournitures", "Fournitures de bureau, impression, photocopies", "Administration", ["Fournitures de bureau", "Fournitures de bureau", "Fourniture bureau"], "hse", "6055"),
      L("informatique", "Informatique, logiciels, abonnements", "Administration", ["Informatique / logiciels / abonnements", "Abonnements (CANAL, CHAT GPT, logiciels)", "abonnement"], "hse", "634"),
      L("honoraires", "Honoraires : comptable, avocat, conseil, notaire", "Administration", ["Honoraires (comptable, conseil, juridique)", "Honoraires (comptable, conseil, juridique)", "honoraires"], "hse", "6324"),
      L("commissions", "Commissions, apporteurs d'affaires", "Administration", ["commission", "Apporteur d'affaires / commissions", "Commision"], "hse", "6322"),
      L("reception", "Restauration, réception, cadeaux", "Administration", ["Reception", "Frais de restauration bureau", "Frais de Restauration"], "hse", "638"),
      L("alimentaire", "Alimentation du bureau (eau, café…)", "Administration", ["ALIMENTAIRE BUREAU", "ALIMENTAIRE BUREAU", "ALIMENTAIRE BUREAU"], "hse", "6058"),
      L("groupe", "Facture d'une société du groupe (LS Mining…)", "Administration", ["LS MINING", "Divers administratifs", "LS MINING"], null, "46",
        false, { note: "Flux entre sociétés du groupe : pas une charge d'exploitation." }),
      L("autre_fourn", "Autre achat ou service (à préciser dans l'objet)", "Administration", ADMIN_DIVERS, "imprevus", "658"),
    ] },
    { groupe: "Investissements (pas une charge du mois)", items: [
      L("inv_vehicule", "Achat de camion, engin ou véhicule", "Maintenance", ["Nouvelle acquisition", "Nouvelle acquisition", "autre"], null, "245", true),
      L("inv_materiel", "Achat de matériel, outillage lourd, mobilier, informatique", "Maintenance", ["Nouvelle acquisition", "Nouvelle acquisition", "équipement"], null, "244"),
      L("inv_travaux", "Travaux, construction, aménagement", "Administration", ["Divers administratifs", "Divers administratifs", "Travaux de refection /"], null, "23"),
    ] },
  ],
  fin_cnps: [
    { groupe: "CNPS", items: [
      L("cnps_mois", "Cotisations du mois", "Administration", CNPS, "salaires", "431"),
      L("cnps_arrieres", "Arriérés, régularisation", "Administration", CNPS, "salaires", "431"),
      L("cnps_penalites", "Majorations et pénalités de retard", "Administration", ["Charges sociales (CNPS)", "Divers administratifs", "amende"], "imprevus", "658"),
      L("cnps_autre", "Autre versement CNPS (déclaration, immatriculation…)", "Administration", CNPS, "hse", "431"),
    ] },
  ],
  fin_impot: [
    { groupe: "Impôts", items: [
      L("imp_salaires", "Impôts sur salaires (ITS, retenues des salariés)", "Administration", IMPOTS, "salaires", "447"),
      L("imp_tva", "TVA à reverser", "Administration", IMPOTS, null, "4441", false, { note: "TVA collectée pour l'État : pas une charge." }),
      L("imp_is", "Impôt sur les bénéfices (IS, IMF, acomptes)", "Administration", ["Divers administratifs", "Impôts, taxes & patentes", "taxe / impôt"], null, "891",
        false, { note: "Impôt sur le résultat : hors coefficient d'exploitation." }),
      L("imp_retenues", "Retenues à la source reversées (prestataires, loyers)", "Administration", IMPOTS, null, "447",
        false, { note: "Somme retenue sur un tiers et reversée à l'État : pas une charge." }),
      L("imp_patente", "Patente, licences", "Administration", ["Impôts & taxes (hors IS)", "Impôts, taxes & patentes", "Renouvellement Patentes"], "hse", "6412"),
      L("imp_foncier", "Impôt foncier", "Administration", IMPOTS, "hse", "6411"),
      L("imp_autre", "Autre impôt ou taxe", "Administration", IMPOTS, "hse", "648"),
    ] },
    { groupe: "Véhicules et route", items: [
      L("imp_vehicules", "Taxes des véhicules : vignette, carte de transport, taxe à l'essieu, plaques", "Administration",
        ["Renouvellement carte de transport", "Visite technique / cartes / immatriculation", "Renouvellement carte de transport"], "hse", "646", true),
      L("imp_amendes", "Amendes et contraventions (police, route)", "Opération", ["Faux frais de route / contrôle", "Police / contraventions / arrêt motard", "Levée de Gage et contravention"], "imprevus", "658", true),
    ] },
    { groupe: "Pénalités", items: [
      L("imp_penalites", "Pénalités, amendes fiscales, redressement", "Administration", ["Impôts & taxes (hors IS)", "Impôts, taxes & patentes", "amende"], "imprevus", "647"),
    ] },
  ],
  fin_banque: [
    { groupe: "Banque", items: [
      L("bq_frais", "Frais bancaires, commissions, tenue de compte", "Administration", BANQUE, "hse", "631"),
      L("bq_interets", "Intérêts, agios", "Administration", BANQUE, "hse", "674"),
      L("bq_credit", "Remboursement de crédit (capital)", "Administration", BANQUE, null, "162", false, { note: "Remboursement d'emprunt : pas une charge." }),
      L("bq_leasing", "Crédit-bail, leasing de camions ou d'engins", "Administration", BANQUE, "hse", "622", true),
      L("bq_traite", "Traite d'une facture fournisseur", "Administration", BANQUE, null, "401",
        false, { note: "Règle une dette fournisseur : si possible, choisissez plutôt la nature de l'achat dans « Facture fournisseur »." }),
      L("bq_caution", "Caution, garantie bancaire, dépôt", "Administration", BANQUE, null, "275", false, { note: "Somme récupérable : pas une charge." }),
      L("bq_interne", "Virement entre comptes ou vers une société du groupe", "Administration", BANQUE, null, "585", false, { note: "Mouvement interne : pas une charge." }),
    ] },
  ],
  fin_charges: [
    { groupe: "Locaux et logements", items: [
      L("loyer_siege", "Loyer des bureaux (siège)", "Administration", ["Loyers & charges locatives", "Loyer", "loyer"], "hse", "6222", false, { site: SIEGE }),
      L("loyer_site", "Loyer de logement ou de base sur un site", "Opération", ["Logement / hébergement", "Loyer", "loyer"], "rations", "6222", false, { parSite: "loyer" }),
      L("loyer_caution", "Caution et avance de loyer", "Opération", ["Loyer -Caution et Avance", "Loyer", "Loyer -Caution et Avance"], null, "275",
        false, { note: "Somme récupérable : pas une charge." }),
      L("fournitures_logement", "Fournitures des logements (literie, ustensiles…)", "Opération", ["Logement / hébergement", "divers opération", "Fournitures logement"], "rations", "6058"),
      L("entretien_locaux", "Entretien, nettoyage, gardiennage des locaux", "Administration", ["Divers administratifs", "Produits d'entretien", "Produits d'entretien"], "hse", "6241"),
    ] },
    { groupe: "Eau, électricité, communication", items: [
      L("electricite", "Électricité (CIE)", "Administration", ["CIE /SIEGE LS", "Facture CIE (électricité)", "CIE SIEGES LS"], "rations", "6052", false, { parSite: "cie" }),
      L("eau", "Eau (SODECI), bonbonnes", "Administration", ["bonbonne d'eau bureau", "Facture SODECI (eau)", "SODECI siège LS"], "rations", "6051", false, { parSite: "sodeci" }),
      L("telephone", "Téléphone, internet, crédit de communication", "Administration", ["Téléphone / internet / communication", "Communication / internet / WEB", "WEB"], "hse", "628"),
      L("abonnements", "Abonnements (télévision, logiciels, presse)", "Administration", ["Informatique / logiciels / abonnements", "Abonnements (CANAL, CHAT GPT, logiciels)", "Abonnement"], "hse", "634"),
    ] },
    { groupe: "Assurances et véhicules", items: [
      L("ass_flotte", "Assurance des camions et engins", "Administration", ["Assurances", "Divers administratifs", "autre"], "hse", "6253", true),
      L("ass_autre", "Assurance des bureaux, responsabilité civile, santé", "Administration", ["Assurances", "Divers administratifs", "autre"], "hse", "6251"),
      L("visite_technique", "Visite technique des véhicules", "Maintenance", ["Document administratif", "Visite technique / cartes / immatriculation", "VISITE TECHNIQUE"], "hse", "6242", true),
      L("parking", "Parking, stationnement", "Opération", ["Parking", "divers opération", "Parking"], "rations", "618", true),
    ] },
    { groupe: "Autres", items: [
      L("autre_charge", "Autre charge fixe (à préciser dans l'objet)", "Administration", ADMIN_DIVERS, "imprevus", "658"),
    ] },
  ],
};

// ---------------------------------------------------------------- Affinage (v562, « affiné encore »)
/** 3e niveau : détail d'une catégorie (obligatoire quand la catégorie en a ; « Autre » toujours proposé) */
export const DETAILS_CATEGORIE = {
  st_transport: ["Camions benne", "Porte-char", "Citerne", "Plateau, semi-remorque", "Véhicule léger, pick-up"],
  location_engins: ["Pelle", "Chargeuse", "Niveleuse", "Bulldozer", "Compacteur", "Dumper, tombereau", "Grue", "Groupe électrogène", "Véhicule léger"],
  carburant: ["Gasoil", "Essence"],
  peages: ["Péage", "Pesée, pont-bascule", "Frais de passage, laissez-passer"],
  hebergement: ["Hôtel", "Location de chambre ou de maison", "Repas en mission"],
  ouvriers: ["Chargement, déchargement", "Manœuvres de chantier", "Gardiennage", "Nettoyage"],
  transitaire: ["Dédouanement", "Frais de port, magasinage", "Expédition, fret"],
  pieces: ["Moteur", "Embrayage, boîte de vitesses", "Pont, essieux, cardan", "Freinage", "Suspension, ressorts", "Direction",
    "Électricité, démarreur, éclairage", "Hydraulique, benne, vérins", "Refroidissement, radiateur", "Injection, alimentation carburant",
    "Échappement, AdBlue", "Cabine, vitrage, rétroviseurs", "Châssis, attelage, sellette", "Roulements, joints, visserie"],
  pneus: ["Pneu neuf", "Pneu rechapé ou d'occasion", "Jante", "Chambre à air, valve, flap", "Réparation, vulcanisation"],
  lubrifiants: ["Huile moteur", "Huile hydraulique", "Huile de boîte ou de pont", "Graisse", "Filtres", "Liquide de refroidissement", "Liquide de frein", "AdBlue"],
  batteries: ["Batterie", "Alternateur, démarreur", "Câblage, faisceau", "Ampoules, feux"],
  garage: ["Mécanique moteur", "Électricité", "Hydraulique", "Révision, entretien", "Diagnostic"],
  carrosserie: ["Soudure", "Tôlerie, peinture", "Bâche", "Benne"],
  outillage: ["Outillage à main", "Outillage électrique", "Équipement de levage", "Compresseur, poste à souder"],
  epi: ["Chaussures de sécurité", "Casques", "Gilets", "Gants", "Lunettes", "Tenues, combinaisons", "Imperméables", "Bouchons d'oreille"],
  securite: ["Extincteurs", "Trousses de secours", "Signalisation, cônes", "Cales de roues"],
  medical: ["Visite d'embauche", "Visite périodique", "Soins, pharmacie", "Analyses, alcootests"],
  formation: ["Conduite, permis", "Sécurité, HSE", "Secourisme", "Mécanique", "Informatique, bureautique"],
  fournitures: ["Papier, cartouches", "Impression, photocopies", "Petit matériel de bureau", "Registres, carnets de bons"],
  informatique: ["Ordinateur, téléphone", "Imprimante, matériel", "Logiciel", "Abonnement en ligne", "Réparation informatique"],
  honoraires: ["Expert-comptable", "Commissaire aux comptes", "Avocat", "Notaire", "Huissier", "Conseil, consultant"],
  reception: ["Restauration", "Réception de clients", "Cadeaux", "Événement"],
  groupe: ["LS Engineering & Mining", "L'Abidjanaise d'Assurances", "Autre société du groupe"],
  inv_vehicule: ["Camion", "Engin", "Remorque", "Véhicule léger", "Moto"],
  inv_materiel: ["Outillage lourd", "Mobilier", "Informatique", "Groupe électrogène", "Climatisation"],
  inv_travaux: ["Construction", "Aménagement, rénovation", "Clôture, terrain"],
  imp_salaires: ["ITS retenu sur les salaires", "Impôt patronal sur salaires", "Taxe d'apprentissage", "Formation continue (FDFP)"],
  imp_retenues: ["Retenue sur prestataires", "Retenue sur loyers", "Retenue sur non-résidents"],
  imp_vehicules: ["Vignette", "Carte de transport", "Taxe à l'essieu", "Plaques, immatriculation", "Mutation de carte grise", "Patente de transport"],
  imp_amendes: ["Contravention police ou gendarmerie", "Surcharge à la pesée", "Fourrière", "Levée de gage"],
  bq_frais: ["Tenue de compte", "Commissions sur virements", "Chéquier", "Commissions de mouvement", "Frais de dossier", "Carte bancaire"],
  fournitures_logement: ["Literie", "Ustensiles de cuisine", "Mobilier", "Gaz"],
  entretien_locaux: ["Nettoyage", "Gardiennage", "Réparations (plomberie, électricité)", "Produits d'entretien"],
  eau: ["Facture SODECI", "Bonbonnes d'eau", "Citerne d'eau"],
  telephone: ["Mobile, crédit", "Internet", "Téléphone fixe", "Flotte téléphonique"],
  abonnements: ["Télévision", "Logiciels", "Presse", "Géolocalisation, suivi GPS"],
  ass_flotte: ["Responsabilité civile", "Tous risques", "Marchandises transportées", "Vol, incendie, bris de glace"],
  ass_autre: ["Bureaux, multirisque", "Responsabilité civile de l'entreprise", "Santé du personnel", "Individuelle accident"],
};
export const DETAIL_AUTRE = "Autre (à préciser dans l'objet)";
/** Détails proposés pour une catégorie ([] si elle n'en a pas) */
export const detailsCategorie = (k) => (DETAILS_CATEGORIE[k] ? [...DETAILS_CATEGORIE[k], DETAIL_AUTRE] : []);

/** Comportement de la charge : fixe (revient chaque mois au même niveau), variable (suit l'activité), exceptionnelle */
export const COMPORTEMENTS = { fixe: "Charge fixe", variable: "Charge variable (suit l'activité)", exceptionnel: "Charge exceptionnelle", hors: "Pas une charge du mois" };
const FIXES = ["cnps_mois", "imp_salaires", "imp_patente", "imp_foncier", "loyer_siege", "loyer_site", "electricite", "eau", "telephone", "abonnements",
  "ass_flotte", "ass_autre", "bq_frais", "bq_interets", "bq_leasing", "entretien_locaux", "honoraires", "informatique"];
const EXCEPTIONNELS = ["cnps_penalites", "cnps_arrieres", "imp_penalites", "imp_amendes", "remorquage", "autre_fourn", "autre_charge", "reception"];
/** Mois concerné obligatoire : charges qui portent sur une période (cotisations, loyers, factures mensuelles…) */
const PERIODIQUES = ["cnps_mois", "cnps_arrieres", "imp_salaires", "imp_tva", "imp_retenues", "loyer_siege", "loyer_site", "electricite", "eau",
  "telephone", "abonnements", "bq_frais", "bq_interets", "bq_credit", "bq_leasing", "st_transport", "location_engins", "honoraires",
  "entretien_locaux", "ass_flotte", "ass_autre"];
/** Natures où la TVA peut être indiquée (achats et charges fixes) */
export const TAUX_TVA = 18;
const NATURES_TVA = ["fin_fournisseur", "fin_charges"];
const comportementDe = (c) => (c.pilotage === null ? "hors" : FIXES.includes(c.k) ? "fixe" : EXCEPTIONNELS.includes(c.k) ? "exceptionnel" : "variable");

/** Toutes les catégories : clé → { …catégorie, type (nature de paiement), groupe } */
export const CATEGORIES_FINANCE = Object.fromEntries(Object.entries(CATALOGUE_FINANCE).flatMap(([type, groupes]) =>
  groupes.flatMap((g) => g.items.map((c) => [c.k, { ...c, type, groupe: g.groupe, comportement: comportementDe(c),
    periodique: PERIODIQUES.includes(c.k), tva: NATURES_TVA.includes(type) }]))));

/** Mois « AAAA-MM » valable */
export const moisValable = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ""));
/** Détail valable pour la catégorie */
export const detailValable = (k, detail) => detailsCategorie(k).includes(String(detail || ""));
/** Montant hors taxe et TVA d'une ligne (TVA indiquée seulement si « 18 » : montant TTC) */
export function montantsTva(l) {
  const mt = Math.round(Number(l?.mt) || 0);
  if (String(l?.tva || "") !== String(TAUX_TVA)) return { ttc: mt, ht: mt, tva: 0, avecTva: false };
  const ht = Math.round(mt / (1 + TAUX_TVA / 100));
  return { ttc: mt, ht, tva: mt - ht, avecTva: true };
}

// ---------------------------------------------------------------- Catégories des autres dépenses de la Caisse (automatiques)
/** Dépenses courantes de la Caisse (rations, carburant, pièces…) : catégorie déduite de la nature de la demande */
const C = (k, nom, groupe, service, pilotage, compte, comportement = "variable") => ({ k: `c_${k}`, nom, groupe, service, pilotage, compte, comportement, auto: true, type: k });
export const CATEGORIES_COURANTES = Object.fromEntries([
  C("ration", "Rations des sites", "Personnel sur les sites", "Opération", "rations", "638"),
  C("repas", "Repas d'entreprise", "Personnel sur les sites", "Administration", "rations", "638"),
  C("transport", "Transport du personnel", "Personnel sur les sites", "Opération", "rations", "6181"),
  C("transport_admin", "Transport et ration du personnel administratif", "Personnel sur les sites", "Administration", "rations", "6181"),
  C("route", "Frais de route des chauffeurs", "Personnel sur les sites", "Opération", "rations", "618"),
  C("mission", "Mission, hôtel", "Personnel sur les sites", "Opération", "rations", "6181"),
  C("loyer", "Loyer, logement", "Personnel sur les sites", "Administration", "rations", "6222", "fixe"),
  C("salaire", "Salaires", "Paie", "Administration", "salaires", "661", "fixe"),
  C("heures_sup", "Heures supplémentaires", "Paie", "Administration", "salaires", "661"),
  C("sante", "Santé du personnel", "Paie", "Administration", "hse", "638"),
  C("avance", "Avances sur salaire", "Paie", "Administration", null, "421", "hors"),
  C("pret", "Prêts au personnel", "Paie", "Administration", null, "421", "hors"),
  C("carburant", "Carburant", "Exploitation", "Opération", "carburant", "6053"),
  C("pieces", "Pièces et réparations", "Maintenance", "Maintenance", "maintenance", "6042"),
  C("pneu", "Pneus et dépannage", "Maintenance", "Maintenance", "pneus", "6042"),
  C("mo", "Main-d'œuvre", "Maintenance", "Maintenance", "maintenance", "6242"),
  C("prestation", "Prestations de service", "Maintenance", "Maintenance", "maintenance", "6242"),
  C("fourn", "Fournitures", "Exploitation", "Opération", "hse", "6056"),
  C("admin", "Dépenses administratives", "Administration", "Administration", "hse", "658"),
  C("autre", "Autres dépenses", "Administration", "Opération", "imprevus", "658", "exceptionnel"),
].map((c) => [c.k, c]));
/** Catégorie automatique d'une ligne d'une demande courante de la Caisse (null pour un paiement du service financier) */
export function categorieCourante(d = {}) {
  const t = String(d?.type || "");
  if (/^fin_/.test(t) || String(d?.service || "") === "Comptabilité") return null;
  const c = CATEGORIES_COURANTES[`c_${t}`] || CATEGORIES_COURANTES.c_autre;
  // Service réel de la demande ; une prestation hors Maintenance n'est pas une charge de maintenance
  const service = String(d.service || "").trim() || c.service;
  const pilotage = c.k === "c_prestation" && service !== "Maintenance" ? "hse" : c.pilotage;
  return { ...c, service, pilotage };
}
export const categorieFinance = (k) => CATEGORIES_FINANCE[k] || null;
/** Groupes de catégories d'une nature (toutes les natures si la nature n'est pas financière) */
export const groupesCategories = (type) => CATALOGUE_FINANCE[type] || Object.values(CATALOGUE_FINANCE).flat();
export const MESSAGE_CATEGORIE = "Choisissez la catégorie de chaque objet (liste « Catégorie ») : elle sert au tableau de bord de la caisse et au Pilotage.";
export const libelleCategorie = (k) => categorieFinance(k)?.nom || "";

/** Libellés des charges du Pilotage (pour l'affichage) */
export const LIBELLES_CHARGE = {
  maintenance: "Maintenance", pneus: "Pneus", salaires: "Salaires", rations: "Rations, logistique", hse: "HSE et autres charges",
  imprevus: "Imprévus", carburant: "Carburant",
};
export const libelleCharge = (k) => (k ? LIBELLES_CHARGE[k] || k : "Pas une charge du mois");

// ---------------------------------------------------------------- Imputation d'une ligne
const est = (site) => sansAccent(site) === sansAccent(SIEGE) || /^SIEGE/.test(sansAccent(site));
/** Mot distinctif d'un site (ex. « PFO Soubré » → SOUBRE ; « Fonondara/Boundiali » → FONONDARA) */
const motSite = (site) => sansAccent(site).replace(/^PFO[ -]/, "").split(/[ /-]/).filter((m) => m.length >= 3)[0] || "";

/** Valeur d'une liste qui contient le préfixe et le mot du site (sans accent ni casse) */
function cherche(liste, prefixe, site) {
  const m = motSite(site);
  if (!m) return null;
  return (liste || []).find((x) => { const s = sansAccent(x); return s.includes(prefixe) && s.includes(m); }) || null;
}

/** Service, site et classement du tableau de bord d'une ligne (selon sa catégorie et son site) */
export function imputationLigne(l, { siteDemande = "", ref = null, demande = null } = {}) {
  const c = categorieFinance(l?.cat) || (demande ? categorieCourante(demande) : null);
  const site = String(l?.site || "").trim() || c?.site || String(siteDemande || "").split(",")[0].trim();
  if (!c) return { categorie: null, site, service: null, tdb: null, pilotage: undefined };
  let service = c.service; let tdb = c.tdb || null;
  if (c.parSite && site && !est(site)) {
    if (c.parSite !== "loyer") service = "Opération"; // électricité ou eau d'un site : charge de l'exploitation
    const postesOps = ref?.postes?.["Opération"] || [];
    const prefixe = c.parSite === "loyer" ? "LOYER" : c.parSite === "cie" ? "CIE" : "SODECI";
    const p = cherche(postesOps, prefixe, site);
    const t = cherche(ref?.types, prefixe, site);
    if (c.parSite === "loyer") { if (p) tdb = [p, "Loyer", t || "loyer"]; }
    else tdb = [p || "Logement / hébergement", c.tdb[1], t || "facture"];
  }
  return { categorie: c, site, service, tdb, pilotage: c.pilotage };
}

/** Catégorie proposée pour une dépense de l'échéancier (Financier > À payer), d'après sa catégorie et son mode */
export function categorieDepuisEngagement(e) {
  const c = String(e?.categorie || ""); const mode = String(e?.modePrevu || "");
  if (CATEGORIES_FINANCE[e?.cat]) return e.cat;
  if (c === "sous_traitant") return "st_transport";
  if (c === "impots" || c === "impot") return "imp_autre";
  if (c === "cnps") return "cnps_mois";
  if (c === "assurance") return "ass_autre";
  if (c === "investissement") return "inv_materiel";
  if (c === "loyer") return "loyer_siege";
  if (c === "banque" || c === "traite" || c === "pret") return c === "pret" ? "bq_credit" : mode === "traite" || c === "traite" ? "bq_traite" : "bq_frais";
  if (c === "electricite") return "electricite";
  if (c === "eau") return "eau";
  if (c === "telephone" || c === "internet") return "telephone";
  if (c === "charges") return "autre_charge";
  return "autre_fourn";
}

// ---------------------------------------------------------------- Dépenses par catégorie
const arrondi = (n) => Math.round(Number(n) || 0);
const moisDe = (ms) => (ms ? new Date(ms).toISOString().slice(0, 7) : "");
const MOIS_NOMS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nomMoisCategorie = (m) => (moisValable(m) ? `${MOIS_NOMS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : "");
/**
 * Répartition de paiements de la Caisse : chaque mouvement « paiement » (montant sorti, acomptes compris) est réparti
 * sur les lignes de sa demande au prorata de leur montant. Paiement du service financier : catégorie choisie ;
 * autre demande (rations, carburant, pièces…) : catégorie automatique d'après sa nature (`categorieCourante`).
 * @param mouvements  [{ montant (négatif), at, demande: { id } }]
 * @param demandes    Map ou objet id → demande
 */
export function depensesParCategorie({ mouvements = [], demandes = {}, ref = null } = {}) {
  const lire = (id) => (demandes instanceof Map ? demandes.get(id) : demandes[id]);
  const cumul = (map, cle, libelle, montant, extra = {}) => {
    if (!map.has(cle)) map.set(cle, { cle, libelle, montant: 0, nombre: 0, ...extra });
    const x = map.get(cle); x.montant += montant; x.nombre += 1; return x;
  };
  const parGroupe = new Map(); const parCategorie = new Map(); const parService = new Map(); const parSite = new Map(); const parCharge = new Map();
  const parComportement = new Map(); const parPeriode = new Map(); const parSource = new Map();
  const lignes = []; let total = 0; let nonCategorise = 0; let ht = 0; let tva = 0; let autreMois = 0; let sansDetail = 0;
  for (const m of mouvements) {
    if (!(Number(m?.montant) < 0)) continue;
    const d = m.demande?.id ? lire(m.demande.id) : null;
    if (!d) continue;
    const montant = Math.abs(Number(m.montant));
    const ls = (Array.isArray(d.lignes) ? d.lignes : []).filter((l) => Number(l?.mt) > 0);
    const somme = ls.reduce((s, l) => s + Number(l.mt), 0);
    const parts = ls.length ? ls.map((l) => ({ l, part: montant * Number(l.mt) / somme })) : [{ l: {}, part: montant }];
    const finance = /^fin_/.test(String(d.type || "")) || String(d.service || "") === "Comptabilité";
    const moisPaye = moisDe(m.at);
    for (const { l, part } of parts) {
      const imp = imputationLigne(l, { siteDemande: d.site || (d.sites || []).join(", "), ref, demande: finance ? null : d });
      const c = imp.categorie;
      total += part;
      if (!c) nonCategorise += part;
      const nomCat = c ? c.nom : "Catégorie non indiquée";
      const detail = c && !c.auto && detailValable(c.k, l.detail) ? l.detail : "";
      if (c && !c.auto && detailsCategorie(c.k).length && !detail) sansDetail += part;
      const periode = moisValable(l.periode) ? l.periode : moisPaye;
      if (periode && moisPaye && periode !== moisPaye) autreMois += part;
      const tx = montantsTva({ ...l, mt: part }); ht += tx.ht; tva += tx.tva;
      const comp = c ? c.comportement || "variable" : "?";
      cumul(parGroupe, c ? `${c.type}|${c.groupe}` : "?", c ? c.groupe : "Catégorie non indiquée", part, { type: c?.type || d.type || "" });
      const cat = cumul(parCategorie, c ? c.k : "?", nomCat, part, { groupe: c?.groupe || "", compte: c?.compte || "", pilotage: c ? c.pilotage : undefined,
        auto: !!c?.auto, details: {} });
      if (detail) cat.details[detail] = (cat.details[detail] || 0) + part;
      cumul(parService, imp.service || "?", imp.service || "Service non indiqué", part);
      cumul(parSite, imp.site || "?", imp.site || "Site non indiqué", part);
      cumul(parCharge, c ? (c.pilotage || "aucune") : "?", c ? libelleCharge(c.pilotage) : "Catégorie non indiquée", part);
      cumul(parComportement, comp, COMPORTEMENTS[comp] || "Catégorie non indiquée", part);
      cumul(parPeriode, periode || "?", periode ? nomMoisCategorie(periode) : "Mois non indiqué", part, { autre: periode !== moisPaye });
      cumul(parSource, finance ? "finance" : "caisse", finance ? "Paiements du service financier" : "Autres dépenses de la Caisse", part);
      lignes.push({
        demande: m.demande.id, num: d.num || "", at: m.at || null, objet: l.lib || d.objet || d.typeNom || "", ref: l.ref || "", fournisseur: d.fournisseur || "",
        categorie: nomCat, cle: c?.k || "?", groupe: c?.groupe || "", detail, compte: c?.compte || "", service: imp.service || "", site: imp.site || "",
        charge: c ? libelleCharge(c.pilotage) : "", comportement: COMPORTEMENTS[comp] || "", periode, autreMois: !!(periode && moisPaye && periode !== moisPaye),
        ht: tx.ht, tva: tx.tva, auto: !!c?.auto, source: finance ? "finance" : "caisse",
        engins: Array.isArray(l.engins) && l.engins.length ? l.engins : l.engin ? [l.engin] : [], montant: arrondi(part),
      });
    }
  }
  const liste = (map) => [...map.values()].map((x) => ({
    ...x, montant: arrondi(x.montant),
    ...(x.details ? { details: Object.entries(x.details).map(([libelle, mt]) => ({ libelle, montant: arrondi(mt) })).sort((a, b) => b.montant - a.montant) } : {}),
  })).sort((a, b) => b.montant - a.montant);
  return {
    total: arrondi(total), nonCategorise: arrondi(nonCategorise), sansDetail: arrondi(sansDetail), ht: arrondi(ht), tva: arrondi(tva), autreMois: arrondi(autreMois),
    parGroupe: liste(parGroupe), parCategorie: liste(parCategorie), parService: liste(parService), parSite: liste(parSite), parCharge: liste(parCharge),
    parComportement: liste(parComportement), parPeriode: liste(parPeriode).sort((a, b) => String(b.cle).localeCompare(String(a.cle))), parSource: liste(parSource),
    lignes: lignes.sort((a, b) => (b.at || 0) - (a.at || 0)),
  };
}

/** Lignes de tableur (export PDF / Excel) de la répartition */
export function lignesExportCategories(r, titre = "Dépenses par catégorie") {
  const l = [[titre], [], ["Total payé", r.total]];
  if (r.tva) l.push(["dont TVA indiquée (18 %)", r.tva], ["Total hors TVA", r.ht]);
  if (r.autreMois) l.push(["dont payé pour un autre mois", r.autreMois]);
  if (r.nonCategorise) l.push(["dont sans catégorie", r.nonCategorise]);
  if (r.sansDetail) l.push(["dont sans détail", r.sansDetail]);
  l.push([]);
  l.push(["Par catégorie"], ["Catégorie", "Groupe", "Compte (indicatif)", "Charge du Pilotage", "Nombre", "Montant (F)"]);
  for (const c of r.parCategorie) {
    l.push([c.libelle, c.groupe || "", c.compte || "", c.pilotage === undefined ? "" : libelleCharge(c.pilotage), c.nombre, c.montant]);
    for (const x of c.details || []) l.push([`   · ${x.libelle}`, "", "", "", "", x.montant]);
  }
  l.push([], ["Fixe ou variable"], ["Comportement", "Montant (F)"], ...(r.parComportement || []).map((x) => [x.libelle, x.montant]));
  l.push([], ["Par mois concerné"], ["Mois", "Montant (F)"], ...(r.parPeriode || []).map((x) => [x.libelle, x.montant]));
  l.push([], ["Par service"], ["Service", "Montant (F)"], ...r.parService.map((x) => [x.libelle, x.montant]));
  l.push([], ["Par site"], ["Site", "Montant (F)"], ...r.parSite.map((x) => [x.libelle, x.montant]));
  l.push([], ["Détail"], ["Date", "N°", "Objet", "Référence", "Fournisseur", "Catégorie", "Détail", "Mois concerné", "Fixe / variable", "Compte", "Service", "Site", "Véhicules", "Hors TVA (F)", "TVA (F)", "Montant (F)"]);
  const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
  for (const x of r.lignes) l.push([jour(x.at), x.num, x.objet, x.ref, x.fournisseur, x.categorie, x.detail || "", nomMoisCategorie(x.periode), x.comportement || "",
    x.compte, x.service, x.site, (x.engins || []).join(", "), x.ht ?? x.montant, x.tva || 0, x.montant]);
  return l;
}
