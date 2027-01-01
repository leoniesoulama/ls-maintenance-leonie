import { describe, it, expect } from "vitest";
import { dernierReleveConnu, controleCompteur, texteReleve } from "./compteurs-proposes.js";

describe("compteur proposé d'après les chauffeurs (01/01/2027)", () => {
  const saisie = { value: 150000, ts: "2026-12-20T08:00:00.000Z" };
  const pointage = { valeur: 152300, unite: "km", date: "2026-12-30", nom: "KOUASSI JEAN", fin: true };
  it("le relevé le plus récent l'emporte ; celui du chauffeur est proposé", () => {
    const r = dernierReleveConnu(saisie, pointage, "km");
    expect(r).toMatchObject({ valeur: 152300, source: "pointage", propose: true });
    expect(texteReleve(r).replace(/\s/gu, " ")).toBe("152 300 km relevé par KOUASSI JEAN le 30/12 · fin de journée");
    expect(dernierReleveConnu({ value: 153000, ts: "2026-12-31T09:00:00Z" }, pointage, "km")).toMatchObject({ source: "saisie", propose: false });
    expect(dernierReleveConnu(null, pointage, "heures")).toBeNull();
  });
  it("signale un compteur plus bas ou un saut impossible, jamais une valeur normale", () => {
    const r = dernierReleveConnu(saisie, pointage, "km");
    expect(controleCompteur("152800", r, "km", "2027-01-01")).toBeNull();
    expect(controleCompteur("151000", r, "km", "2027-01-01").niveau).toBe("bas");
    expect(controleCompteur("160000", r, "km", "2027-01-01").niveau).toBe("saut");
    expect(controleCompteur("", r, "km")).toBeNull();
  });
});
