/**
 * Questions sur les ÉPI au pointage (Mme SOULAMA, 20/12/2026 : « je t'avais demandé de poser les questions au pointage ») :
 * une fois par mois, chaque personne qui se pointe au travail (hors siège) dit, pour chaque ÉPI, si elle l'a en bon état,
 * si elle l'a mais usé ou abîmé, ou si elle ne l'a pas. Ce qui manque ou est usé part au service HSE comme un signalement
 * « ÉPI manquant » ; les réponses servent au point des ÉPI (comparaison avec les sorties du stock HSE et le registre).
 */
import { SITUATIONS_TRAVAIL_SITE, estSiege } from "./index.js";

export const EPI_QUESTIONS = [
  "Casque de chantier",
  "Chaussures de sécurité",
  "Gilet réfléchissant",
  "Gants",
  "Lunettes de protection",
  "Tenue de travail (haut et pantalon)",
  "Imperméable",
  "Bouchons d'oreilles",
];

export const REPONSES_EPI = {
  ok: { libelle: "Je l'ai, en bon état", court: "Bon état" },
  use: { libelle: "Je l'ai, usé ou abîmé", court: "Usé" },
  non: { libelle: "Je ne l'ai pas", court: "Pas reçu" },
};

export const MESSAGE_EPI = "Répondez d'abord aux questions sur vos ÉPI (une fois par mois) : pour chaque équipement, dites si vous l'avez.";

/** Première journée où la question est posée (lendemain de la mise en ligne) */
export const DEBUT_EPI = "2026-12-21";

export const moisEpi = (date) => String(date || "").slice(0, 7);
export const idReponseEpi = (mois, cle) => `${mois}_${String(cle || "").replace(/[/]/g, "_")}`;

/** La question est posée pour une journée de travail (hors siège), le jour même, pas pour un second service */
export function epiConcerne({ situation, site, passe = false, second = false, date = "" } = {}) {
  if (passe || second) return false;
  if (date && date < DEBUT_EPI) return false;
  if (!SITUATIONS_TRAVAIL_SITE.includes(situation)) return false;
  return !!String(site || "").trim() && !estSiege(site);
}

/** Réponses propres : une réponse connue pour chaque ÉPI ; sinon l'erreur */
export function nettoyerReponsesEpi(d = {}) {
  const src = d && typeof d === "object" ? d.reponses || {} : {};
  const reponses = {};
  const manque = [];
  for (const e of EPI_QUESTIONS) {
    const r = String(src[e] || "");
    if (Object.hasOwn(REPONSES_EPI, r)) reponses[e] = r; else manque.push(e);
  }
  if (manque.length) return { erreur: `${MESSAGE_EPI} Il manque : ${manque.join(", ")}.` };
  return {
    v: {
      reponses,
      taille: String(d.taille || "").trim().slice(0, 40),
      note: String(d.note || "").trim().slice(0, 300),
    },
  };
}

/** ÉPI à fournir : ceux que la personne n'a pas, puis ceux qui sont usés (libellé « (usé) ») */
export function epiAFournir(reponses = {}) {
  const non = EPI_QUESTIONS.filter((e) => reponses[e] === "non");
  const use = EPI_QUESTIONS.filter((e) => reponses[e] === "use");
  return { non, use, articles: [...non, ...use.map((e) => `${e} (usé)`)] };
}

/** Synthèse des réponses (point des ÉPI) : par ÉPI, par site, personnes sans rien */
export function syntheseReponsesEpi(docs = []) {
  const parEpi = Object.fromEntries(EPI_QUESTIONS.map((e) => [e, { ok: 0, use: 0, non: 0 }]));
  const parSite = {};
  const sansRien = [];
  for (const d of docs) {
    const r = d.reponses || {};
    const site = d.site || "Sans site";
    parSite[site] ||= { personnes: 0, completes: 0, aFournir: 0 };
    parSite[site].personnes += 1;
    let manquants = 0;
    for (const e of EPI_QUESTIONS) {
      if (parEpi[e][r[e]] != null) parEpi[e][r[e]] += 1;
      if (r[e] === "non" || r[e] === "use") manquants += 1;
    }
    parSite[site].aFournir += manquants;
    if (!manquants) parSite[site].completes += 1;
    if (EPI_QUESTIONS.every((e) => r[e] === "non")) sansRien.push(d.nom);
  }
  return { personnes: docs.length, parEpi, parSite, sansRien };
}

const sansAccent = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Nom comparé mots dans le désordre, sans accents ni rôle entre parenthèses */
export const cleNomEpi = (nom) => sansAccent(String(nom || "").split(" (")[0]).replace(/[^A-Z0-9 ]+/g, " ").split(" ").filter(Boolean).sort().join(" ");

/** ÉPI de la question correspondant à une désignation du stock HSE (null si autre chose) */
export function epiDeDesignation(designation) {
  const d = sansAccent(designation);
  if (/CASQUE/.test(d)) return "Casque de chantier";
  if (/CHAUSSURE|BOTTE|BRODEQUIN/.test(d)) return "Chaussures de sécurité";
  if (/GILET/.test(d)) return "Gilet réfléchissant";
  if (/GANT/.test(d)) return "Gants";
  if (/LUNETTE/.test(d)) return "Lunettes de protection";
  if (/TENUE|COMBINAISON|CHEMISE|PANTALON|POLO|T-?SHIRT|VESTE|BLOUSON/.test(d)) return "Tenue de travail (haut et pantalon)";
  if (/IMPERMEABLE|PLUIE|K-?WAY/.test(d)) return "Imperméable";
  if (/BOUCHON|AUDITI|CASQUE ANTI-?BRUIT/.test(d)) return "Bouchons d'oreilles";
  return null;
}

/**
 * Point des ÉPI (20/12/2026) : réponses du mois au pointage comparées aux sorties enregistrées dans le stock HSE.
 * - reponses : docs pointage_epi du mois { cle, nom, site, reponses }
 * - sorties : mouvements HSE « sortie » ÉPI non annulés { beneficiaire { nom }, designation, date, site }
 * - stocks : hse_stocks ÉPI { site, designation, taille, quantite }
 * - presents : personnes au travail ce mois (hors siège) { nom, site }
 */
export function pointEpiCalcule({ reponses = [], sorties = [], stocks = [], presents = [], signalements = [] } = {}) {
  const sortiesPar = new Map(); // cleNom -> Map(epi -> [sorties])
  for (const s of sorties) {
    const k = cleNomEpi(s.beneficiaire?.nom);
    const e = epiDeDesignation(s.designation);
    if (!k) continue;
    if (!sortiesPar.has(k)) sortiesPar.set(k, new Map());
    const m = sortiesPar.get(k);
    const cle = e || "Autre";
    if (!m.has(cle)) m.set(cle, []);
    m.get(cle).push(s);
  }
  const repondu = new Set(reponses.map((r) => cleNomEpi(r.nom)));
  const ecarts = [];
  for (const r of reponses) {
    const m = sortiesPar.get(cleNomEpi(r.nom)) || new Map();
    for (const e of EPI_QUESTIONS) {
      const rep = r.reponses?.[e];
      const s = m.get(e) || [];
      if (rep === "non" && s.length) {
        const der = s.map((x) => x.date || "").sort().pop();
        ecarts.push({ nom: r.nom, site: r.site, epi: e, sorte: "non_recu_mais_sorti", texte: `Dit ne pas l'avoir, alors qu'une remise est enregistrée${der ? ` (le ${der.split("-").reverse().join("/")})` : ""}` });
      }
      if ((rep === "ok" || rep === "use") && !s.length) {
        ecarts.push({ nom: r.nom, site: r.site, epi: e, sorte: "possede_sans_sortie", texte: "Dit l'avoir, mais aucune remise n'est enregistrée dans le stock HSE" });
      }
    }
  }
  const vus = new Set();
  const presentsUniques = presents.filter((p) => { const k = cleNomEpi(p.nom); if (!k || vus.has(k)) return false; vus.add(k); return true; });
  const jamaisDotes = presentsUniques.filter((p) => !sortiesPar.has(cleNomEpi(p.nom)));
  const sansReponse = presentsUniques.filter((p) => !repondu.has(cleNomEpi(p.nom)));
  const stockParEpi = {};
  for (const s of stocks) {
    const e = epiDeDesignation(s.designation) || "Autre";
    stockParEpi[e] ||= { quantite: 0, sites: {} };
    stockParEpi[e].quantite += s.quantite || 0;
    stockParEpi[e].sites[s.site] = (stockParEpi[e].sites[s.site] || 0) + (s.quantite || 0);
  }
  const aFournir = reponses.map((r) => ({ nom: r.nom, site: r.site, ...epiAFournir(r.reponses) })).filter((x) => x.articles.length)
    .sort((a, b) => String(a.site).localeCompare(String(b.site)) || String(a.nom).localeCompare(String(b.nom)));
  // Ce qui manque comparé au stock disponible
  const besoins = Object.fromEntries(EPI_QUESTIONS.map((e) => [e, { manque: 0, use: 0, stock: stockParEpi[e]?.quantite || 0 }]));
  for (const r of reponses) for (const e of EPI_QUESTIONS) {
    if (r.reponses?.[e] === "non") besoins[e].manque += 1;
    if (r.reponses?.[e] === "use") besoins[e].use += 1;
  }
  return {
    synthese: syntheseReponsesEpi(reponses),
    presents: presentsUniques.length,
    sansReponse, jamaisDotes, ecarts, aFournir, besoins, stockParEpi,
    remises: sorties.length,
    signalementsOuverts: signalements.filter((s) => s.statut !== "traite").length,
  };
}
