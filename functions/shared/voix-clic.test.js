import { describe, it, expect } from "vitest";
import { texteLisible, phraseClic, phraseReussite, phraseRefus, voixPourEspace } from "./voix-clic.js";

describe("voix à chaque toucher", () => {
  it("lit le libellé d'un bouton, sans flèches ni emojis", () => {
    expect(phraseClic("Pointage ›")).toBe("Vous avez touché : Pointage");
    expect(phraseClic("✅ Enregistrer")).toBe("Vous avez touché : Enregistrer");
    expect(phraseClic("Mon dossier\nadministratif")).toBe("Vous avez touché : Mon dossier. administratif");
  });
  it("ne dit rien pour une icône seule ou un chiffre", () => {
    expect(phraseClic("")).toBe("");
    expect(phraseClic("›")).toBe("");
    expect(phraseClic("12")).toBe("");
  });
  it("prononce les sigles et les francs", () => {
    expect(texteLisible("ÉPI manquant")).toBe("É P I manquant");
    expect(texteLisible("Ration de 5 000 F")).toBe("Ration de 5 000 francs");
  });
  it("coupe un texte trop long à un mot entier", () => {
    const t = texteLisible("mot ".repeat(60));
    expect(t.length).toBeLessThanOrEqual(90);
    expect(t.endsWith("mot")).toBe(true);
  });
  it("retour, réussite et refus", () => {
    expect(phraseClic("‹ Mon espace", { retour: true })).toBe("Retour : Mon espace");
    expect(phraseReussite("✅ Panne déclarée : la Maintenance est prévenue")).toBe("C'est fait. Panne déclarée : la Maintenance est prévenue");
    expect(phraseRefus("Pointage refusé", "Le kilométrage est inférieur")).toBe("Attention, cela n'a pas été fait. Pointage refusé. Le kilométrage est inférieur");
  });
  it("seulement pour le personnel de terrain", () => {
    expect(voixPourEspace("terrain")).toBe(true);
    expect(voixPourEspace("atelier")).toBe(true);
    expect(voixPourEspace("general")).toBe(false);
  });
});
