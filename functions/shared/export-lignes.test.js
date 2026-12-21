import { describe, it, expect } from "vitest";
import { sectionsDesLignes, texteCellule, enPaysage } from "./export-lignes.js";

describe("lignes d'un rapport → PDF", () => {
  it("premier bloc = titre et période ; les autres = tableaux", () => {
    const s = sectionsDesLignes([["Rapport du mois — décembre 2026"], ["18 journée(s) comptée(s) sur 31"], [],
      ["Site", "CA estimé (F)"], ["Tongon", 300000], ["PFO Soubré", 0], [], ["En panne", "Site", "Cause"], []]);
    expect(s.titre).toBe("Rapport du mois — décembre 2026");
    expect(s.sousTitre).toBe("18 journée(s) comptée(s) sur 31");
    expect(s.sections).toHaveLength(2);
    expect(s.sections[0]).toEqual({ head: ["Site", "CA estimé (F)"], body: [["Tongon", 300000], ["PFO Soubré", 0]] });
    expect(s.sections[1].head).toEqual(["En panne", "Site", "Cause"]);
    expect(s.sections[1].body).toEqual([]);
  });
  it("titre sur une ligne de plusieurs cellules", () => {
    const s = sectionsDesLignes([["Rapport d'activité", "Journalier", "21/12/2026"], [], ["A", "B"], [1, 2]]);
    expect(s.titre).toBe("Rapport d'activité — Journalier — 21/12/2026");
    expect(s.sections).toHaveLength(1);
  });
  it("rubriques sans en-tête (rapport de la Maintenance)", () => {
    const s = sectionsDesLignes([["Rapport Maintenance — 21/12"], [], ["URGENCES"], ["Pannes sans maintenancier", 2], ["", "AA-1", "Tongon", "", ""], ["DISPONIBILITÉ"], ["Disponibles", 40]]);
    expect(s.sections.map((x) => x.titre)).toEqual(["URGENCES", "DISPONIBILITÉ"]);
    expect(s.sections[0].head).toBeNull();
    expect(s.sections[0].body).toHaveLength(2);
  });
  it("nombres lisibles et orientation", () => {
    expect(texteCellule(1234567)).toBe("1 234 567");
    expect(texteCellule(12.34)).toBe("12,3");
    expect(texteCellule(null)).toBe("");
    expect(enPaysage([{ head: Array(8).fill("x") }])).toBe(true);
  });
});
