import { describe, it, expect } from "vitest";
import { finPreavis, controlerDemission, etatDemission, palierDu, avancementSortie, preavisParDefaut } from "./demissions.js";

describe("démission et préavis", () => {
  it("fin du préavis : 16/11 + 3 mois = 15/02", () => {
    expect(finPreavis("2026-11-16", 3)).toBe("2027-02-15");
    expect(finPreavis("2026-11-30", 3)).toBe("2027-02-27");
    expect(preavisParDefaut("", "RESPONSABLE MAINTENANCE")).toBe(3);
  });
  it("contrôles : préavis complet = fin du préavis, dispense = avant", () => {
    const base = { recueLe: "2026-11-16", preavisMois: 3, option: "complet", dateFin: "2027-02-15" };
    expect(controlerDemission(base, { aujourdhui: "2026-11-20" })).toBeNull();
    expect(controlerDemission({ ...base, dateFin: "2026-12-30" }, { aujourdhui: "2026-11-20" })).toMatch(/15\/02\/2027/);
    expect(controlerDemission({ ...base, option: "dispense", dateFin: "2026-12-30" }, { aujourdhui: "2026-11-20" })).toBeNull();
    expect(controlerDemission({ ...base, option: "dispense", dateFin: "2027-03-01" }, { aujourdhui: "2026-11-20" })).toMatch(/avant la fin/);
  });
  it("compte à rebours et sortie", () => {
    const d = { dateFin: "2026-12-30" };
    expect(etatDemission(d, "2026-12-29").droitsRetires).toBe(true);
    expect(etatDemission(d, "2026-12-28").droitsRetires).toBe(false);
    expect(etatDemission(d, "2026-12-31").sortieDue).toBe(true);
    expect(palierDu(d, "2026-12-10")).toBe(null);
    expect(palierDu(d, "2026-12-20")).toBe(15);
    expect(palierDu(d, "2026-12-25")).toBe(7);
    expect(palierDu(d, "2026-12-25", { 7: "x" })).toBe(null);
    expect(palierDu(d, "2026-12-30")).toBe(0);
    expect(avancementSortie({ lettre: { fait: true } }).faits).toBe(1);
  });
});
