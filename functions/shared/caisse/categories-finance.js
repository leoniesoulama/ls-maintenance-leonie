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

/** Toutes les catégories : clé → { …catégorie, type (nature de paiement), groupe } */
export const CATEGORIES_FINANCE = Object.fromEntries(Object.entries(CATALOGUE_FINANCE).flatMap(([type, groupes]) =>
  groupes.flatMap((g) => g.items.map((c) => [c.k, { ...c, type, groupe: g.groupe }]))));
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
export function imputationLigne(l, { siteDemande = "", ref = null } = {}) {
  const c = categorieFinance(l?.cat);
  const site = String(l?.site || "").trim() || c?.site || String(siteDemande || "").split(",")[0].trim();
  if (!c) return { categorie: null, site, service: null, tdb: null, pilotage: undefined };
  let service = c.service; let tdb = c.tdb;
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

// ---------------------------------------------------------------- Dépenses du service financier par catégorie
const arrondi = (n) => Math.round(Number(n) || 0);
/**
 * Répartition de paiements du service financier : chaque mouvement « paiement » (montant sorti, acomptes compris) est
 * réparti sur les lignes de sa demande au prorata de leur montant.
 * @param mouvements  [{ montant (négatif), at, demande: { id } }]
 * @param demandes    Map ou objet id → demande
 * @returns { total, nonCategorise, parGroupe, parCategorie, parService, parSite, parCharge, lignes }
 */
export function depensesParCategorie({ mouvements = [], demandes = {}, ref = null } = {}) {
  const lire = (id) => (demandes instanceof Map ? demandes.get(id) : demandes[id]);
  const cumul = (map, cle, libelle, montant, extra = {}) => {
    if (!map.has(cle)) map.set(cle, { cle, libelle, montant: 0, nombre: 0, ...extra });
    const x = map.get(cle); x.montant += montant; x.nombre += 1;
  };
  const parGroupe = new Map(); const parCategorie = new Map(); const parService = new Map(); const parSite = new Map(); const parCharge = new Map();
  const lignes = []; let total = 0; let nonCategorise = 0;
  for (const m of mouvements) {
    if (!(Number(m?.montant) < 0)) continue;
    const d = m.demande?.id ? lire(m.demande.id) : null;
    if (!d) continue;
    const montant = Math.abs(Number(m.montant));
    const ls = (Array.isArray(d.lignes) ? d.lignes : []).filter((l) => Number(l?.mt) > 0);
    const somme = ls.reduce((s, l) => s + Number(l.mt), 0);
    const parts = ls.length ? ls.map((l) => ({ l, part: montant * Number(l.mt) / somme })) : [{ l: {}, part: montant }];
    for (const { l, part } of parts) {
      const imp = imputationLigne(l, { siteDemande: d.site || (d.sites || []).join(", "), ref });
      const c = imp.categorie;
      total += part;
      if (!c) nonCategorise += part;
      const nomCat = c ? c.nom : "Catégorie non indiquée";
      cumul(parGroupe, c ? `${c.type}|${c.groupe}` : "?", c ? c.groupe : "Catégorie non indiquée", part, { type: c?.type || d.type || "" });
      cumul(parCategorie, c ? c.k : "?", nomCat, part, { groupe: c?.groupe || "", compte: c?.compte || "", pilotage: c ? c.pilotage : undefined });
      cumul(parService, imp.service || "?", imp.service || "Service non indiqué", part);
      cumul(parSite, imp.site || "?", imp.site || "Site non indiqué", part);
      cumul(parCharge, c ? (c.pilotage || "aucune") : "?", c ? libelleCharge(c.pilotage) : "Catégorie non indiquée", part);
      lignes.push({
        demande: m.demande.id, num: d.num || "", at: m.at || null, objet: l.lib || d.objet || "", ref: l.ref || "", fournisseur: d.fournisseur || "",
        categorie: nomCat, groupe: c?.groupe || "", compte: c?.compte || "", service: imp.service || "", site: imp.site || "",
        charge: c ? libelleCharge(c.pilotage) : "", engins: Array.isArray(l.engins) ? l.engins : [], montant: arrondi(part),
      });
    }
  }
  const liste = (map) => [...map.values()].map((x) => ({ ...x, montant: arrondi(x.montant) })).sort((a, b) => b.montant - a.montant);
  return {
    total: arrondi(total), nonCategorise: arrondi(nonCategorise), parGroupe: liste(parGroupe), parCategorie: liste(parCategorie),
    parService: liste(parService), parSite: liste(parSite), parCharge: liste(parCharge), lignes: lignes.sort((a, b) => (b.at || 0) - (a.at || 0)),
  };
}

/** Lignes de tableur (export PDF / Excel) de la répartition */
export function lignesExportCategories(r, titre = "Dépenses du service financier par catégorie") {
  const l = [[titre], [], ["Total", r.total], ...(r.nonCategorise ? [["dont sans catégorie", r.nonCategorise]] : []), []];
  l.push(["Par catégorie"], ["Catégorie", "Groupe", "Compte (indicatif)", "Charge du Pilotage", "Nombre", "Montant (F)"]);
  for (const c of r.parCategorie) l.push([c.libelle, c.groupe || "", c.compte || "", c.pilotage === undefined ? "" : libelleCharge(c.pilotage), c.nombre, c.montant]);
  l.push([], ["Par service"], ["Service", "Montant (F)"], ...r.parService.map((x) => [x.libelle, x.montant]));
  l.push([], ["Par site"], ["Site", "Montant (F)"], ...r.parSite.map((x) => [x.libelle, x.montant]));
  l.push([], ["Détail"], ["Date", "N°", "Objet", "Référence", "Fournisseur", "Catégorie", "Compte", "Service", "Site", "Véhicules", "Montant (F)"]);
  const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
  for (const x of r.lignes) l.push([jour(x.at), x.num, x.objet, x.ref, x.fournisseur, x.categorie, x.compte, x.service, x.site, x.engins.join(", "), x.montant]);
  return l;
}
