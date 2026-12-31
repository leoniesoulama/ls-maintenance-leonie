// =============================================================
// Affiliation d'un article du stock (v634, demande de Mme SOULAMA du 31/12/2026) :
// un article reste dans son magasin mais il est réservé à un camion ou engin (un ou plusieurs,
// ex. un filtre qui va sur trois HOWO), à un logement (site + précision) ou à une personne.
// Tout se choisit dans des listes déroulantes pour éviter les fautes de frappe.
// L'ancienne « Destination : Camion » d'une réception (pièce posée tout de suite) reste à part.
// =============================================================

export const TYPES_AFFECTATION = {
  engin: { libelle: "Camion ou engin", court: "Engin" },
  logement: { libelle: "Logement", court: "Logement" },
  personne: { libelle: "Personne", court: "Personne" },
};
export const MAX_ENGINS_AFFECTATION = 30;
export const MAX_PRECISION_LOGEMENT = 60;

/** Clé d'un engin (sans tirets, espaces ni casse) : même règle que enginId() de l'application */
export const cleEngin = (v) => String(v || "").toUpperCase().replace(/[\s\-_.]/g, "");
const cleNom = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");

/** Remet une affiliation en forme ; null si elle est vide */
export function nettoyerAffectation(a) {
  if (!a || !TYPES_AFFECTATION[a.type]) return null;
  if (a.type === "engin") {
    const vus = new Set();
    const engins = (Array.isArray(a.engins) ? a.engins : [a.engins]).map((x) => String(x || "").trim()).filter((x) => {
      const k = cleEngin(x); if (!k || vus.has(k)) return false; vus.add(k); return true;
    });
    return engins.length ? { type: "engin", engins } : null;
  }
  if (a.type === "logement") {
    const site = String(a.site || "").trim();
    if (!site) return null;
    const precision = String(a.precision || "").replace(/\s+/g, " ").trim().slice(0, MAX_PRECISION_LOGEMENT);
    return { type: "logement", site, ...(precision ? { precision } : {}) };
  }
  const personne = String(a.personne || "").replace(/\s+/g, " ").trim();
  return personne ? { type: "personne", personne } : null;
}

/**
 * Contrôle avant enregistrement. `engins`, `sites`, `personnes` : listes des valeurs autorisées
 * (celles des listes déroulantes) ; une liste absente n'est pas contrôlée.
 */
export function controlerAffectation(a, { engins, sites, personnes } = {}) {
  if (!a || !TYPES_AFFECTATION[a.type]) return "Choisissez à quoi l'article est affilié : camion ou engin, logement ou personne.";
  const n = nettoyerAffectation(a);
  if (a.type === "engin") {
    if (!n) return "Choisissez au moins un camion ou engin dans la liste.";
    if (n.engins.length > MAX_ENGINS_AFFECTATION) return `${MAX_ENGINS_AFFECTATION} camions ou engins au plus pour un article.`;
    if (engins) {
      const ok = new Set(engins.map(cleEngin));
      const faux = n.engins.filter((x) => !ok.has(cleEngin(x)));
      if (faux.length) return `Camion ou engin inconnu : ${faux.join(", ")}. Choisissez-le dans la liste.`;
    }
  } else if (a.type === "logement") {
    if (!n) return "Choisissez le site du logement dans la liste.";
    if (sites && !sites.includes(n.site)) return `Site inconnu : ${n.site}. Choisissez-le dans la liste.`;
  } else {
    if (!n) return "Choisissez la personne dans la liste.";
    if (personnes) {
      const ok = new Set(personnes.map(cleNom));
      if (!ok.has(cleNom(n.personne))) return `Personne inconnue : ${n.personne}. Choisissez-la dans la liste.`;
    }
  }
  return null;
}

/** Affiliation d'un article (null si aucune) */
export const affectationDe = (it) => nettoyerAffectation(it?.affectation);
export const estAffilie = (it) => !!affectationDe(it);

/** Texte lisible : « AA-123-BC01, AA-456-CD01 », « Logement Tongon · Villa 2 », « KONE ADAMA » */
export function libelleAffectation(a) {
  const n = nettoyerAffectation(a);
  if (!n) return "";
  if (n.type === "engin") return n.engins.join(", ");
  if (n.type === "logement") return `Logement ${n.site}${n.precision ? ` · ${n.precision}` : ""}`;
  return n.personne;
}

/** L'article est-il affilié à ce camion ou engin ? (plaque ou alias, même normalisation) */
export function affilieAEngin(it, ...plaques) {
  const n = affectationDe(it);
  if (!n || n.type !== "engin") return false;
  const cles = new Set(plaques.flat().map(cleEngin).filter(Boolean));
  return n.engins.some((x) => cles.has(cleEngin(x)));
}

/** Filtre « Affiliation » de l'écran Stock : tous | aucune | engin | logement | personne | engin:<plaque> */
export function filtreAffectation(it, filtre) {
  if (!filtre || filtre === "tous") return true;
  const n = affectationDe(it);
  if (filtre === "aucune") return !n;
  if (filtre.startsWith("engin:")) return affilieAEngin(it, filtre.slice(6));
  return !!n && n.type === filtre;
}

/** Camions et engins qui ont au moins un article affilié, avec le nombre d'articles */
export function enginsAffilies(stock = []) {
  const m = new Map();
  stock.forEach((it) => {
    const n = affectationDe(it);
    if (n?.type !== "engin") return;
    n.engins.forEach((x) => { const k = cleEngin(x); const e = m.get(k) || { plaque: x, articles: 0, unites: 0 }; e.articles++; e.unites += Number(it.quantity) || 0; m.set(k, e); });
  });
  return [...m.values()].sort((a, b) => a.plaque.localeCompare(b.plaque, "fr"));
}

/** Ligne d'historique d'un changement d'affiliation */
export function ligneHistorique(avant, apres, par, at = new Date().toISOString()) {
  const a = nettoyerAffectation(avant);
  const b = nettoyerAffectation(apres);
  const txt = (x) => (x ? `${TYPES_AFFECTATION[x.type].court} : ${libelleAffectation(x)}` : "aucune");
  return { at, par: par || "", avant: txt(a), apres: txt(b) };
}

/** Rang d'un article pour un camion ou engin donné : 0 = affilié à lui, 1 = libre, 2 = affilié à autre chose */
export function rangPourEngin(it, plaque) {
  const n = affectationDe(it);
  if (!n) return 1;
  return plaque && affilieAEngin(it, plaque) ? 0 : 2;
}
