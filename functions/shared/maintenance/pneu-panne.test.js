import { describe, it, expect } from "vitest";
import { nettoyerPneuPanne, textePneuPanne } from "./categories-pannes.js";

describe("pneu touché sur le plan en 3D (v564)", () => {
  it("garde la position et le numéro lu, seulement pour une panne de pneus", () => {
    expect(nettoyerPneuPanne({ diag_systeme: "pneumatiques", pneu_position: "e3ge", pneu_serie_vue: " dot 2526  x1 " })).toEqual({ pneu_position: "E3GE", pneu_serie_vue: "DOT 2526 X1" });
    expect(nettoyerPneuPanne({ diag_systeme: "freinage", pneu_position: "E3GE" })).toEqual({});
    expect(nettoyerPneuPanne({ diag_systeme: "pneumatiques", pneu_position: "Z9" })).toEqual({});
    expect(nettoyerPneuPanne({ diag_systeme: "pneumatiques", pneu_position: "RS", pneu_serie_vue: "ab" })).toEqual({ pneu_position: "RS" });
  });
  it("texte de la panne", () => {
    expect(textePneuPanne({ pneu_position: "E1G", pneu_serie: "A1", pneu_serie_vue: "B2" })).toBe("Pneu E1G (n° enregistré A1) · n° lu sur le pneu : B2");
    expect(textePneuPanne({})).toBe("");
  });
});
