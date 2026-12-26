// =============================================================
// Voix à chaque toucher (v589, demande de Mme SOULAMA du 26/12/2026) : « à chaque fois qu'ils cliquent, une voix dit
// qu'ils ont cliqué, comme ça au moins ils sont sûrs ». Logique pure : quel texte dire pour un bouton touché.
// =============================================================

/** Espaces où la voix est proposée (personnel de terrain), et allumée par défaut */
export const ESPACES_VOIX = ["terrain", "benneur", "atelier", "coursier"];
export const voixPourEspace = (espace) => ESPACES_VOIX.includes(espace);

export const PREFIXE_CLIC = "Vous avez touché :";
export const MAX_TEXTE_VOIX = 90;

// Petits signes qui ne se lisent pas (flèches, chevrons, puces, emojis) et remplacements pour la prononciation
const SIGNES = /[‹›«»→←↑↓•·✓✔✗✘✕×★☆▶◀▲▼⌄…|]/g;
const EMOJIS = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu;
const PRONONCER = [
  [/(^|[^\p{L}])[ÉE]PI(?![\p{L}])/gu, "$1É P I"], [/\bLS\b/g, "L S"], [/\bRH\b/g, "R H"], [/\bHSE\b/g, "H S E"],
  [/\bkm\b/g, "kilomètres"], [/(\d)\s?F\b/g, "$1 francs"], [/\bN°\s?/g, "numéro "],
];

/** Texte lisible d'un libellé de bouton ; "" s'il n'y a rien à dire (icône seule, chiffre seul) */
export function texteLisible(brut) {
  let t = String(brut ?? "").replace(EMOJIS, " ").replace(SIGNES, " ");
  t = t.split(/\n+/).map((l) => l.trim()).filter(Boolean).join(". ");
  t = t.replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").replace(/(\.\s*){2,}/g, ". ").trim();
  if (!/\p{L}{2,}/u.test(t)) return "";
  for (const [re, par] of PRONONCER) t = t.replace(re, par);
  if (t.length > MAX_TEXTE_VOIX) {
    const coupe = t.slice(0, MAX_TEXTE_VOIX);
    t = coupe.slice(0, Math.max(coupe.lastIndexOf(" "), 20)).trim();
  }
  return t.replace(/[.:;,]+$/, "").trim();
}

/** Phrase dite pour un toucher : « Vous avez touché : Pointage » ; retour : « Retour : Mon espace » */
export function phraseClic(brut, { retour = false } = {}) {
  const t = texteLisible(brut);
  if (!t) return "";
  return retour ? `Retour : ${t}` : `${PREFIXE_CLIC} ${t}`;
}

/** Phrase dite pour un message de réussite (bandeau vert) */
export function phraseReussite(msg) {
  const t = texteLisible(msg);
  return t ? `C'est fait. ${t}` : "";
}

/** Phrase dite pour un refus (fenêtre « Cela n'a pas été fait ») */
export function phraseRefus(titre, raison = "") {
  const a = texteLisible(titre);
  const b = texteLisible(raison);
  return `Attention, cela n'a pas été fait. ${a}${b && b !== a ? `. ${b}` : ""}`.trim();
}
