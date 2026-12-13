import { describe, it, expect } from "vitest";
import { joursPersonne, joursEngin, casesDesLignes, casesEngin, totauxJours, debutFenetre, joursDuMois } from "./jours-travailles.js";

const lignes = [
  { cle: "KONE ALI", nom: "KONE ALI", mois: "2026-12", j: {
    "01": { c: "J", s: "Tongon", e: "AA-123-BB01", src: "drive", r: 5000 },
    "02": { c: "J", s: "Tongon", e: "AA123BB01", src: "rh" },
    "03": { c: "R", s: "Tongon", src: "drive" },
    "04": { c: "J", s: "Tongon", e: "AA-123-BB01", src: "pointage", drive: { c: "J", s: "Tongon", r: 2500 } },
    "20": { c: "J", s: "Tongon", src: "drive" },
  } },
];

describe("jours travaillés d'une personne", () => {
  const cases = casesDesLignes(lignes);
  it("compte le Drive et le pointage, pas la simple prévision RH ni les jours à venir", () => {
    const r = joursPersonne({ cases, pointages: [], aujourdhui: "2026-12-13" });
    expect(r.jours.map((j) => j.date)).toEqual(["2026-12-04", "2026-12-01"]);
    expect(r.prevus.map((p) => p.date)).toEqual(["2026-12-02"]);
  });
  it("le pointage l'emporte ; retourné ou repos ne compte pas ; demi-journée = 0,5", () => {
    const pointages = [
      { date: "2026-12-01", situation: "repos", etat: "validee" },
      { date: "2026-12-02", situation: "en_fonction_camion", etat: "declaree", site: "Tongon", details: { vehicule: "AA-123-BB01" } },
      { date: "2026-12-05", situation: "demi_journee", etat: "validee", site: "Tongon" },
      { date: "2026-12-06", situation: "sans_camion", etat: "retournee", site: "Tongon" },
    ];
    const r = joursPersonne({ cases, pointages, aujourdhui: "2026-12-13" });
    expect(r.jours.map((j) => [j.date, j.valeur, j.statut])).toEqual([
      ["2026-12-05", 0.5, "confirme"], ["2026-12-04", 1, "confirme"], ["2026-12-02", 1, "a_confirmer"],
    ]);
    const t = totauxJours(r.jours);
    expect(t.total).toBe(2.5);
    expect(t.confirmes).toBe(1.5);
    expect(t.aConfirmer).toBe(1);
    expect(t.mois[0].mois).toBe("2026-12");
    expect(joursDuMois(r.jours, "2026-12")).toBe(2.5);
  });
});

describe("jours travaillés d'un engin", () => {
  const cles = new Set(["AA123BB01"]);
  it("réunit convois, pointages et Drive, un jour une seule fois", () => {
    const conduite = [
      { date: "2026-12-04", nom: "KONE ALI", source: "convoi", statut: "confirme", site: "Tongon", km: 120 },
      { date: "2026-12-04", nom: "KONE ALI", source: "pointage", statut: "a_confirmer", site: "Tongon", km: null },
      { date: "2026-12-07", nom: "TRAORE BA", source: "pointage", statut: "a_confirmer", site: "Tongon" },
    ];
    const r = joursEngin({ conduite, cases: casesEngin(casesDesLignes(lignes), cles), aujourdhui: "2026-12-13" });
    expect(r.jours.map((j) => [j.date, j.statut])).toEqual([["2026-12-07", "a_confirmer"], ["2026-12-04", "confirme"], ["2026-12-01", "confirme"]]);
    expect(r.jours.find((j) => j.date === "2026-12-04").sources).toEqual(["convoi", "pointage", "planning_pointage"]);
    expect(r.jours.find((j) => j.date === "2026-12-04").km).toBe(120);
    expect(totauxJours(r.jours).total).toBe(3);
  });
});

it("fenêtre de 12 mois au 1er du mois", () => {
  expect(debutFenetre("2026-12-13")).toBe("2026-01-01");
  expect(debutFenetre("2026-03-02", 12)).toBe("2025-04-01");
});

it("rations notées par le superviseur dans le planning du Drive", () => {
  const r = joursPersonne({ cases: casesDesLignes(lignes), pointages: [], aujourdhui: "2026-12-13" });
  expect(r.jours.map((j) => [j.date, j.ration])).toEqual([["2026-12-04", 2500], ["2026-12-01", 5000]]);
  const t = totauxJours(r.jours);
  expect(t.rations).toBe(7500);
  expect(t.mois[0].rations).toBe(7500);
});
