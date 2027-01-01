// Articles courants d'une vidange ou d'une panne (Mme SOULAMA, 01/01/2027 : « pour vidange ou panne possibilité de
// sélectionner plusieurs objets »). Une seule liste pour la demande de paiement de la Caisse et la demande d'achat de la
// Maintenance : on coche plusieurs articles, une ligne est ajoutée par article. `famille` = famille des pièces
// (FAMILLES_PIECES) ; `mo` = main-d'œuvre ou prestation (pas de référence de pièce).

const A = (nom, famille, x = {}) => ({ nom, famille, ...x });

export const ARTICLES_COURANTS = [
  { groupe: "Vidange", articles: [
    A("Huile moteur", "lubrifiants"), A("Filtre à huile", "moteur"), A("Filtre à gasoil", "carburant"),
    A("Préfiltre à gasoil (décanteur)", "carburant"), A("Filtre à air", "moteur"), A("Filtre à air de sécurité", "moteur"),
    A("Filtre d'habitacle (climatisation)", "electricite"), A("Huile de boîte de vitesses", "lubrifiants"), A("Huile de pont", "lubrifiants"),
    A("Huile hydraulique", "lubrifiants"), A("Filtre hydraulique", "hydraulique"), A("Liquide de refroidissement", "refroidissement"),
    A("Graisse", "lubrifiants"), A("Joint de bouchon de vidange", "moteur"), A("Main-d'œuvre vidange", "prestation", { mo: true }),
  ] },
  { groupe: "Freinage", articles: [
    A("Plaquettes de frein", "freinage"), A("Garnitures (mâchoires) de frein", "freinage"), A("Disques de frein", "freinage"),
    A("Tambours de frein", "freinage"), A("Liquide de frein", "freinage"), A("Cartouche de dessiccateur", "freinage"),
  ] },
  { groupe: "Électricité", articles: [
    A("Batterie", "electricite"), A("Alternateur", "electricite"), A("Démarreur", "electricite"),
    A("Ampoules et feux", "electricite"), A("Fusibles et relais", "electricite"), A("Câblage électrique", "electricite"),
  ] },
  { groupe: "Moteur et transmission", articles: [
    A("Courroie", "moteur"), A("Kit de distribution", "moteur"), A("Kit d'embrayage", "embrayage"), A("Pompe à eau", "refroidissement"),
    A("Radiateur", "refroidissement"), A("Durite", "refroidissement"), A("Injecteur", "carburant"), A("Pompe à gasoil", "carburant"),
    A("Cardan / croisillon", "transmission"),
  ] },
  { groupe: "Suspension, direction et roues", articles: [
    A("Amortisseur", "suspension"), A("Lame de ressort", "suspension"), A("Roulement de roue", "suspension"),
    A("Rotule / biellette", "direction"), A("Chambre à air", "pneumatiques"), A("Valve", "pneumatiques"),
  ] },
  { groupe: "Hydraulique", articles: [
    A("Flexible hydraulique", "hydraulique"), A("Joints de vérin", "hydraulique"), A("Raccord hydraulique", "hydraulique"),
  ] },
  { groupe: "Main-d'œuvre et services", articles: [
    A("Main-d'œuvre mécanique", "prestation", { mo: true }), A("Main-d'œuvre électricité", "prestation", { mo: true }),
    A("Soudure", "prestation", { mo: true }), A("Dépannage / remorquage", "prestation", { mo: true }),
    A("Diagnostic", "prestation", { mo: true }), A("Lavage", "prestation", { mo: true }),
  ] },
];

/** Tous les articles, à plat (nom unique) */
export const TOUS_ARTICLES_COURANTS = ARTICLES_COURANTS.flatMap((g) => g.articles.map((a) => ({ ...a, groupe: g.groupe })));
export const articleCourant = (nom) => TOUS_ARTICLES_COURANTS.find((a) => a.nom === nom) || null;

/**
 * Lignes à ajouter pour les articles cochés : remplace les lignes encore vides (sans libellé ni montant), garde les
 * autres, n'ajoute jamais deux fois un article déjà présent. `fabrique(article)` crée la ligne propre à l'écran.
 */
export function ajouterArticles(lignes = [], noms = [], fabrique, { libelle = (l) => l?.lib, vide = (l) => !libelle(l) && !l?.mt && !l?.pu } = {}) {
  const gardees = lignes.filter((l) => !vide(l));
  const deja = new Set(gardees.map((l) => String(libelle(l) || "").trim().toLowerCase()));
  const nouvelles = [];
  for (const x of noms) {
    // un nom (liste des articles courants ou article libre) ou un objet { nom, … } déjà préparé
    const a = typeof x === "string" ? articleCourant(x) || { nom: x, famille: "autre" } : x;
    if (!a?.nom) continue;
    const k = a.nom.trim().toLowerCase();
    if (deja.has(k)) continue;
    deja.add(k);
    nouvelles.push(fabrique(a));
  }
  return { lignes: [...gardees, ...nouvelles], ajoutees: nouvelles.length };
}
