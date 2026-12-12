import { describe, it, expect } from "vitest";
import { avancesTropRecentes, texteAvancesRecentes, ajouterMois } from "./avances.js";

const NOW = Date.parse("2026-12-12T10:00:00Z");
const av = (o) => ({ type: "avance", statut: "attente", groupe: [{ nom: "KOUAME YAO", montant: 50000 }], ...o });

describe("avances et prêts : 2 mois entre deux demandes", () => {
  it("bloque si la dernière demande a moins de 2 mois, mots du nom dans n'importe quel ordre", () => {
    const autres = [av({ id: "a", num: "LS-2611-010", createdAt: Date.parse("2026-11-20T09:00:00Z"), groupe: [{ nom: "YAO KOUAME" }] })];
    const r = avancesTropRecentes(av({}), autres, NOW);
    expect(r).toEqual([expect.objectContaining({ nom: "KOUAME YAO", num: "LS-2611-010" })]);
    expect(texteAvancesRecentes(r)).toMatch(/20\/11\/2026.*à partir du 20\/01\/2027/);
  });
  it("accepte après 2 mois, et ne compte ni les refusées ni les annulées ni les autres personnes", () => {
    expect(avancesTropRecentes(av({}), [av({ id: "a", createdAt: Date.parse("2026-10-11T09:00:00Z") })], NOW)).toEqual([]);
    expect(avancesTropRecentes(av({}), [av({ id: "b", statut: "refuse", createdAt: NOW - 86400000 })], NOW)).toEqual([]);
    expect(avancesTropRecentes(av({}), [av({ id: "c", statut: "annule", createdAt: NOW - 86400000 })], NOW)).toEqual([]);
    expect(avancesTropRecentes(av({}), [av({ id: "d", groupe: [{ nom: "TRAORE ALI" }], createdAt: NOW - 86400000 })], NOW)).toEqual([]);
    expect(avancesTropRecentes({ type: "transport", groupe: [{ nom: "KOUAME YAO" }] }, [av({ id: "e", createdAt: NOW })], NOW)).toEqual([]);
  });
  it("fin de mois : 31/12 + 2 mois = 28/02", () => {
    expect(new Date(ajouterMois(Date.parse("2026-12-31T08:00:00Z"))).toISOString().slice(0, 10)).toBe("2027-02-28");
  });
});
