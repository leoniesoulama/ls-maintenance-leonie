import { describe, it, expect } from "vitest";
import { accepteImages, decision } from "./cameraDirecte.js";

const champ = ({ accept = "image/*", capture = false, dataset = {}, type = "file", disabled = false } = {}) => ({
  tagName: "INPUT", type, disabled, dataset,
  getAttribute: (n) => (n === "accept" ? accept : null),
  hasAttribute: (n) => n === "capture" && capture,
});

describe("appareil photo dans l'application (v443)", () => {
  it("reconnaît les champs qui acceptent des images", () => {
    expect(accepteImages("image/*")).toBe(true);
    expect(accepteImages("application/pdf,image/jpeg,image/png")).toBe(true);
    expect(accepteImages("")).toBe(true);
    expect(accepteImages(".json,application/json")).toBe(false);
    expect(accepteImages(".xlsx,.csv")).toBe(false);
  });
  it("capture → appareil photo intégré ; sans capture → choix ; galerie, ordinateur, PDF → natif", () => {
    expect(decision(champ({ capture: true }), true)).toBe("camera");
    expect(decision(champ(), true)).toBe("choix");
    expect(decision(champ({ accept: "image/*,application/pdf" }), true)).toBe("choix");
    expect(decision(champ({ dataset: { galerie: "" } }), true)).toBe("natif");
    expect(decision(champ({ dataset: { lsPasser: "1" }, capture: true }), true)).toBe("natif");
    expect(decision(champ({ capture: true }), false)).toBe("natif");
    expect(decision(champ({ accept: ".json" }), true)).toBe("natif");
    expect(decision(champ({ disabled: true }), true)).toBe("natif");
    expect(decision(champ({ type: "text" }), true)).toBe("natif");
    expect(decision(null, true)).toBe("natif");
    // Carburant (v450) : appareil photo de l'application obligatoire, même sur ordinateur
    expect(decision(champ({ dataset: { cameraSeule: "" }, capture: true }), false)).toBe("seule");
    expect(decision(champ({ dataset: { cameraSeule: "" } }), true)).toBe("seule");
  });
});
