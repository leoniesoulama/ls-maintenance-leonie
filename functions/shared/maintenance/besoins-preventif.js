// =============================================================
// Besoins à acheter pour les interventions prévues (v577, Mme SOULAMA, 24/12/2026 : « avec la possibilité de générer
// en même temps les besoins à acheter pour ces différentes interventions, tout en sachant qu'elle se base sur le stock
// manquant pour faire la demande »).
// Pour chaque échéance de la planification (vidanges et travaux du plan d'entretien) d'un horizon donné, la liste des
// consommables à remplacer (huile, filtres, graisse…), la quantité estimée d'après le plan, regroupée par site et par
// modèle d'engin, comparée au stock du site : seul ce qui manque est proposé pour la demande d'achat.
// Les contrôles (niveau, mesure, serrage…) ne consomment rien et ne donnent pas de besoin.
// =============================================================
import { IDS_VIDANGE, planDeLEngin, actionsDuPlan } from "./plan-preventif.js";

export const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Horizons proposés (jours) ; le retard est toujours compris */
export const HORIZONS_BESOINS = [7, 30, 60];

/**
 * Articles par travail. `re` porte sur « organe / libellé de l'action » sans accents ; `mots` = mots qui doivent tous
 * se trouver dans le nom de l'article du stock pour qu'il compte comme disponible ; `litres` = quantité par défaut
 * (bidon) quand le plan ne donne pas la contenance.
 */
const A = (designation, famille, mots, opts = {}) => ({ designation, famille, mots, unite: "pièce", ...opts });
const HUILE = (designation, mots, litres) => A(designation, "lubrifiants", mots, { unite: "litre", litres });
const KITS = [
  { re: /^huile moteur( \+ filtre.*)?$|^1re vidange/, vidange: true },
  { re: /prefiltre \+ filtres a gasoil/, articles: [A("Préfiltre à gasoil", "carburant", ["prefiltre"]), A("Filtre à gasoil", "carburant", ["filtre", "gasoil"])] },
  { re: /filtres a gasoil.*\/ filtre principal|filtre a gasoil \/ changer/, articles: [A("Filtre à gasoil", "carburant", ["filtre", "gasoil"])] },
  { re: /filtres a gasoil.*\/ prefiltre/, articles: [A("Préfiltre à gasoil", "carburant", ["prefiltre"])] },
  { re: /filtre a air principal|^filtre a air \/ changer/, articles: [A("Filtre à air", "moteur", ["filtre", "air"])] },
  { re: /^filtre de securite/, articles: [A("Filtre à air de sécurité", "moteur", ["filtre", "securite"])] },
  { re: /dessiccateur/, articles: [A("Cartouche de dessiccateur", "freinage", ["dessiccateur"])] },
  { re: /climatisation \/ filtre|filtres de climatisation/, articles: [A("Filtre d'habitacle (climatisation)", "electricite", ["filtre", "habitacle"])] },
  { re: /adblue.*\/ filtre/, articles: [A("Filtre AdBlue", "moteur", ["filtre", "adblue"])] },
  { re: /huile \+ filtre hydraulique \/ filtre|filtre de retour hydraulique/, articles: [A("Filtre hydraulique", "hydraulique", ["filtre", "hydraulique"])] },
  { re: /huile \+ filtre hydraulique \/ huile|^huile hydraulique \/ vidange/, articles: [HUILE("Huile hydraulique", ["huile", "hydraulique"], 20)] },
  { re: /filtre pilote/, articles: [A("Filtre pilote hydraulique", "hydraulique", ["filtre", "pilote"]), A("Filtre de drain de carter", "hydraulique", ["filtre", "drain"])] },
  { re: /^huile de boite|^boite.*\/ vidange/, articles: [HUILE("Huile de boîte de vitesses", ["huile", "boite"], 20)] },
  { re: /^huile des ponts/, articles: [HUILE("Huile de pont", ["huile", "pont"], 20)] },
  { re: /^huile \+ filtre de direction/, articles: [HUILE("Huile de direction", ["huile", "direction"], 5), A("Filtre de direction", "direction", ["filtre", "direction"])] },
  { re: /^liquide de refroidissement( \/ remplacement)?$/, articles: [HUILE("Liquide de refroidissement", ["liquide", "refroidissement"], 20)] },
  { re: /liquide d embrayage \/ remplacement/, articles: [HUILE("Liquide d'embrayage", ["liquide", "embrayage"], 1)] },
  { re: /graissage general|graisse des moyeux|graisse du pignon|moyeux et roulements \/ regraissage/, articles: [A("Graisse (cartouche)", "lubrifiants", ["graisse"])] },
  { re: /^bougie \/ changer/, articles: [A("Bougie", "moteur", ["bougie"])] },
  { re: /chaine, pignon, couronne \/ kit|chaine pignon couronne \/ kit/, articles: [A("Kit chaîne (chaîne, pignon, couronne)", "transmission", ["kit", "chaine"], { unite: "kit" })] },
  { re: /^courroie de distribution/, articles: [A("Kit de distribution", "moteur", ["distribution"], { unite: "kit" })] },
  { re: /^accumulateur.*\/ remplacement/, articles: [A("Accumulateur hydraulique", "hydraulique", ["accumulateur"])] },
  { re: /transmission.*\/ filtres$/, articles: [A("Filtre de transmission", "transmission", ["filtre", "transmission"])] },
  { re: /transmission.*\/ huile$/, articles: [HUILE("Huile de transmission", ["huile", "transmission"], 20)] },
  { re: /^(reducteur|reducteurs|tandems|pont arriere|bille).*\/ vidange$|^reducteurs de roues/, articles: [HUILE("Huile de réducteur", ["huile", "reducteur"], 10)] },
  { re: /^filtre \/ crepine a huile/, articles: [A("Filtre à huile (moto)", "moteur", ["filtre", "huile"])] },
];

/** Litres lus dans un texte du plan (« 23 L », « environ 34-36 L ») : la plus grande valeur ; null sinon */
export function litresDe(texte = "") {
  let max = null;
  const re = /(\d+(?:[,.]\d+)?)(?:\s*(?:-|à)\s*(\d+(?:[,.]\d+)?))?\s*l\b/gi;
  for (const m of String(texte).matchAll(re)) {
    const v = Math.max(...[m[1], m[2]].filter(Boolean).map((x) => Number(x.replace(",", "."))));
    // une cylindrée (« 10,8 L ») ou un volume minuscule n'est pas une contenance d'huile
    if (Number.isFinite(v) && v >= 1 && v <= 400 && !/,/.test(m[1])) max = max == null ? v : Math.max(max, v);
  }
  return max;
}
/** Grade d'huile lu dans un texte (« 15W40 ») */
export const gradeDe = (texte = "") => (String(texte).match(/\b(\d{1,2})\s*w\s*-?\s*(\d{2})\b/i) || []).slice(1, 3).join("W").toUpperCase() || "";

/** Litres d'huile moteur par défaut, quand le plan n'en donne pas */
const LITRES_VIDANGE = { MOTOS: 1, PICKUP: 8, ENGINS: 40, TRACTEURS: 36, BENNES: 25 };

/** Articles d'une vidange moteur pour cet engin */
function articlesVidange(plan, point) {
  const sections = plan.plans || [];
  const k = ["MOTOS", "PICKUP", "ENGINS", "TRACTEURS", "BENNES"].find((x) => sections.includes(x)) || "BENNES";
  // Le repère du plan des bennes parle du HOWO : il ne vaut pas pour un tracteur ou une autre marque de benne
  const marque = String(plan.engin?.marque || "").toUpperCase();
  const repereValable = k === "TRACTEURS" ? false : k === "BENNES" ? /HOWO/.test(marque) || !/HOWO/i.test(point?.repere || "") : true;
  const textes = [plan.marque?.vidange, repereValable ? point?.repere : ""].filter(Boolean).join(" ");
  const lu = litresDe(textes);
  const grade = gradeDe(textes);
  const huile = HUILE(`Huile moteur${grade ? ` ${grade}` : ""}`, ["huile", "moteur"], LITRES_VIDANGE[k]);
  const res = [{ ...huile, qte: lu ?? LITRES_VIDANGE[k], estime: lu == null, grade }];
  if (k !== "MOTOS") res.push({ ...A("Filtre à huile", "moteur", ["filtre", "huile"]), qte: 1 });
  return res;
}

/** Consommables d'une action du plan (ou d'une vidange) ; [] = rien à acheter (contrôle, mesure…) */
export function articlesDeLAction(plan, action) {
  if (!action || action.routine) return [];
  const point = action.point || {};
  if (IDS_VIDANGE.has(action.id) || point.vidange) return articlesVidange(plan, point);
  const texte = norm(`${point.org || ""}${action.lib ? ` / ${action.lib}` : ""}`).replace(/ \/ /g, " / ");
  const brut = `${(point.org || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")}${action.lib ? ` / ${action.lib.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")}` : ""}`.replace(/['’]/g, " ");
  const kit = KITS.find((k) => k.re.test(brut) || k.re.test(texte));
  if (!kit) return [];
  if (kit.vidange) return articlesVidange(plan, point);
  return kit.articles.map((a) => {
    const lu = a.unite === "litre" ? litresDe(point.repere) : null;
    return { ...a, qte: a.unite === "litre" ? (lu ?? a.litres) : 1, estime: a.unite === "litre" && lu == null };
  });
}

/** L'action du plan qui correspond à une échéance de la planification */
function actionDeLaTache(t, plan) {
  const actions = actionsDuPlan(plan);
  if (t.type === "vidange") return actions.find((a) => IDS_VIDANGE.has(a.id)) || { id: "vidange", point: { vidange: true, org: "Huile moteur + filtre", repere: "" } };
  if (t.type === "plan" && t.action) return actions.find((a) => a.id === t.action) || null;
  return null;
}

/** L'échéance est-elle dans l'horizon (retard toujours compris) ? */
export function dansHorizon(t, jours) {
  if (t.periode === "retard") return true;
  if (t.periode === "a_completer") return false;
  return Number.isFinite(t.j) && t.j <= jours;
}

/**
 * Besoins de l'horizon : une ligne par site, article et modèle d'engin, avec ce qui est en stock sur le site et ce qui
 * manque. `getEngin(plaque)` vient du registre du parc ; `stock` = articles du stock { part, ref, quantity, site }.
 */
export function besoinsPreventif({ taches = [], getEngin = () => null, stock = [], jours = 30, site = "" } = {}) {
  const groupes = new Map();
  const sansArticle = [];
  for (const t of taches) {
    if (!["vidange", "plan"].includes(t.type) || !dansHorizon(t, jours)) continue;
    if (site && t.site !== site) continue;
    const engin = getEngin(t.engin) || { id: t.engin, famille: "", marque: "" };
    let plan;
    try { plan = planDeLEngin(engin); } catch { plan = null; }
    if (!plan) continue;
    const action = actionDeLaTache(t, plan);
    const articles = articlesDeLAction(plan, action);
    if (!articles.length) { sansArticle.push(t); continue; }
    const modele = engin.marque || "";
    for (const a of articles) {
      const s = t.site || "Sans site";
      const k = `${s}|${norm(a.designation)}|${norm(modele)}`;
      let g = groupes.get(k);
      if (!g) {
        g = { cle: k, site: s, designation: a.designation, famille: a.famille, unite: a.unite, mots: a.mots, grade: a.grade || "", modele, qte: 0, estime: false, engins: [], taches: [] };
        groupes.set(k, g);
      }
      g.qte += a.qte;
      g.estime ||= !!a.estime;
      if (!g.engins.includes(engin.id)) g.engins.push(engin.id);
      g.taches.push({ cle: t.cle, engin: engin.id, type: t.type, periode: t.periode, j: t.j, date: t.date, detail: t.detail || "" });
    }
  }
  // Stock du site : un article compte s'il contient tous les mots (et le grade d'huile s'il est connu). Le même article
  // du stock n'est compté qu'une fois : il est partagé entre les modèles, dans l'ordre (les plus urgents d'abord).
  const lignes = [...groupes.values()].sort((a, b) => a.site.localeCompare(b.site, "fr") || urgence(a) - urgence(b) || a.designation.localeCompare(b.designation, "fr"));
  const reste = new Map(stock.map((x, i) => [i, Math.max(0, Number(x.quantity) || 0)]));
  for (const g of lignes) {
    g.qte = Math.ceil(g.qte * 10) / 10;
    const trouves = [];
    let dispo = 0;
    stock.forEach((x, i) => {
      if ((x.site || "") !== g.site || !(reste.get(i) > 0)) return;
      const n = norm(`${x.part || ""} ${x.ref || ""}`);
      if (!g.mots.every((m) => n.includes(m))) return;
      if (g.grade && /\d{1,2}w\d{2}/.test(n.replace(/ /g, "")) && !n.replace(/ /g, "").includes(g.grade.toLowerCase())) return;
      const pris = Math.min(reste.get(i), g.qte - dispo);
      if (pris <= 0) return;
      reste.set(i, reste.get(i) - pris);
      dispo += pris;
      trouves.push({ part: x.part, ref: x.ref || "", quantite: pris });
    });
    g.enStock = Math.round(dispo * 10) / 10;
    g.articlesStock = trouves;
    g.aAcheter = Math.max(0, Math.ceil((g.qte - dispo) * 10) / 10);
    delete g.mots;
  }
  const sites = [...new Set(lignes.map((l) => l.site))];
  return {
    lignes, sites, sansArticle,
    totaux: { lignes: lignes.length, aAcheter: lignes.filter((l) => l.aAcheter > 0).length, couverts: lignes.filter((l) => l.aAcheter === 0).length, engins: new Set(lignes.flatMap((l) => l.engins)).size },
  };
}
const urgence = (g) => Math.min(...g.taches.map((t) => (t.periode === "retard" ? -1 : t.j ?? 999)));

/** Demande d'achat préparée pour les lignes choisies d'un site (formulaire de la Maintenance, à compléter et soumettre) */
export function demandeDepuisBesoins(lignes = [], { site = "", jours = 30 } = {}) {
  const choisies = lignes.filter((l) => l.aAcheter > 0);
  const engins = [...new Set(choisies.flatMap((l) => l.engins))];
  return {
    site, immat: engins[0] || "", immats: engins.length > 1 ? engins : [],
    origine: "preventif", motifSansTicket: "preventif", nature: "remplacement", urgence: choisies.some((l) => l.taches.some((t) => t.periode === "retard")) ? "urgente" : "normale",
    motif: `Besoins du plan préventif (${jours} jours) : ${choisies.length} article(s) manquant(s) en stock pour ${engins.length} engin(s) — ${engins.slice(0, 8).join(", ")}${engins.length > 8 ? "…" : ""}.`,
    lignes: choisies.map((l) => ({
      famille: l.famille, sousSysteme: "", composant: "", designation: `${l.designation}${l.modele ? ` — ${l.modele}` : ""}`, ref: "", marque: l.modele || "",
      unite: l.unite, qte: l.aAcheter, pu: "", fournisseur: "", photos: [], motifMalgreStock: "",
    })),
  };
}

/** Lignes du rapport (PDF, Excel) */
export function lignesExportBesoins(res, sous = "") {
  const out = [["Besoins à acheter pour les interventions prévues"], [sous], [],
    ["Site", "Article", "Modèle", "Engins", "Besoin", "Unité", "En stock", "À acheter", "Quantité estimée"]];
  for (const l of res.lignes) out.push([l.site, l.designation, l.modele, l.engins.join(", "), l.qte, l.unite, l.enStock, l.aAcheter, l.estime ? "Oui" : ""]);
  return out;
}

export const cleEngin = cle;
