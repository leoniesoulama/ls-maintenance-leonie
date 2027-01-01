import { describe, it, expect } from "vitest";
import { rechercherDemandes, correspondDemande } from "./index.js";

const d1 = { id: "1", num: "LS-2701-015", objet: "Porte char 2e tranche", benef: "KONE SOUMAILA", total: 757500, statut: "valide", date: "2026-12-31", createdAt: 2, lignes: [{ lib: "Transport engin", mt: 750000 }] };
const d2 = { id: "2", num: "LS-2612-1031", objet: "Porte char 1re tranche", benef: "KONE SOUMAILA", total: 757500, statut: "valide", date: "2026-12-20", createdAt: 1 };
const d3 = { id: "3", num: "LS-2612-900", type: "ration", objet: "Rations PFO Soubré", total: 20000, statut: "refuse", date: "2026-12-10", createdAt: 0,
  lignes: [{ benef: "DOUMBIA SOULEYMANE", wave: "0700000000", mt: 5000, date: "2026-12-09" }] };

describe("Recherche dans la Caisse (v638)", () => {
  it("tous les mots, sans accents ni majuscules, dans toutes les demandes ; total hors refusées", () => {
    const r = rechercherDemandes([d1, d2, d3], "soumaila porte char");
    expect(r.trouvees.map((d) => d.num)).toEqual(["LS-2701-015", "LS-2612-1031"]);
    expect(r.total).toBe(1515000);
    expect(rechercherDemandes([d1, d2, d3], "soubre doumbia").nombre).toBe(1);
    expect(rechercherDemandes([d1, d2, d3], "doumbia").total).toBe(0);
  });
  it("numéros, montants avec ou sans espaces, dates", () => {
    expect(correspondDemande(d1, "757500")).toBe(true);
    expect(correspondDemande(d1, "757 500")).toBe(true);
    expect(correspondDemande(d3, "0700000000")).toBe(true);
    expect(correspondDemande(d3, "09/12/2026")).toBe(true);
    expect(correspondDemande(d1, "2701-015")).toBe(true);
    expect(correspondDemande(d1, "")).toBe(false);
  });
});
