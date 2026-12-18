import { describe, expect, it } from "vitest";
import { PENSEES, penseeDuJour } from "./pensees.js";

describe("pensée du jour", () => {
  it("365 pensées, une par jour", () => {
    expect(PENSEES).toHaveLength(365);
    expect(new Set(PENSEES.map((p) => p[0])).size).toBe(365);
  });
  it("suit le jour et le mois", () => {
    expect(penseeDuJour("2026-12-18")).toEqual({ numero: 352, texte: "Réfléchis à ce que tu veux transmettre, pas seulement à ce que tu veux obtenir." });
    expect(penseeDuJour("2027-01-01").numero).toBe(1);
    expect(penseeDuJour("2028-02-29").numero).toBe(59);
    expect(penseeDuJour(new Date("2027-12-31T23:00:00Z")).numero).toBe(365);
  });
});
