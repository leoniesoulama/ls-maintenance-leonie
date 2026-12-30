import { describe, it, expect } from "vitest";
import { aConfirme, doitVoirSensibilisation, etatSensibilisation } from "./sensibilisation.js";

describe("Sensibilisation à la cloche (v627)", () => {
  it("s'affiche tant que le membre n'a pas confirmé, jamais pour le support", () => {
    expect(doitVoirSensibilisation({ uid: "a", actif: true }, { nom: "A" })).toBe(true);
    expect(doitVoirSensibilisation({ uid: "a", actif: true }, { nom: "A", sensibilisations: { cloche: { at: 1 } } })).toBe(false);
    expect(doitVoirSensibilisation({ uid: "s", support: true }, { nom: "S" })).toBe(false);
    expect(doitVoirSensibilisation({ uid: "a" }, null)).toBe(false);
    expect(aConfirme({ sensibilisations: { cloche: { at: 5 } } })).toBe(true);
  });
  it("compte qui a confirmé, sans les comptes désactivés ni sortis", () => {
    const r = etatSensibilisation([
      { uid: "1", nom: "BEDI JEAN", sensibilisations: { cloche: { at: 10 } } },
      { uid: "2", nom: "AKA PAUL" },
      { uid: "3", nom: "ZOU MARC", actif: false },
      { uid: "4", nom: "YAO LUC", sortieRH: { at: 1 } },
    ]);
    expect(r.total).toBe(2);
    expect(r.confirmes.map((c) => c.nom)).toEqual(["BEDI JEAN"]);
    expect(r.restants.map((c) => c.nom)).toEqual(["AKA PAUL"]);
    expect(r.pourcent).toBe(50);
  });
});
