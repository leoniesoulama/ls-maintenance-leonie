import { describe, it, expect } from "vitest";
import { nomPalier } from "./circuit.js";

describe("nomPalier", () => {
  it("lit un texte ou un objet palier (anciens lots de rations)", () => {
    expect(nomPalier("Palier 1")).toBe("Palier 1");
    expect(nomPalier({ nom: "Palier 2", max: 500000, roles: ["RAF"] })).toBe("Palier 2");
    expect(nomPalier(null)).toBe("");
  });
});
