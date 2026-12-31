import { describe, it, expect } from "vitest";
import {
  nettoyerAffectation, controlerAffectation, libelleAffectation, affilieAEngin, filtreAffectation,
  enginsAffilies, ligneHistorique, rangPourEngin, MAX_ENGINS_AFFECTATION,
} from "./affectation-stock.js";

const filtre = (engins) => ({ part: "Filtre à huile", quantity: 4, affectation: { type: "engin", engins } });

describe("affiliation d'un article du stock", () => {
  it("garde plusieurs engins sans doublon (tirets et casse ignorés)", () => {
    expect(nettoyerAffectation({ type: "engin", engins: ["AA-123-BC01", "aa123bc01", "AB-456-CD01", ""] }))
      .toEqual({ type: "engin", engins: ["AA-123-BC01", "AB-456-CD01"] });
  });
  it("vide = pas d'affiliation", () => {
    expect(nettoyerAffectation({ type: "engin", engins: [] })).toBeNull();
    expect(nettoyerAffectation({ type: "logement", site: "" })).toBeNull();
    expect(nettoyerAffectation({ type: "inconnu" })).toBeNull();
    expect(nettoyerAffectation(null)).toBeNull();
  });
  it("logement : site et précision facultative", () => {
    expect(nettoyerAffectation({ type: "logement", site: "Tongon", precision: "  Villa   2 " })).toEqual({ type: "logement", site: "Tongon", precision: "Villa 2" });
    expect(libelleAffectation({ type: "logement", site: "Tongon" })).toBe("Logement Tongon");
  });
  it("refuse une valeur qui n'est pas dans la liste", () => {
    expect(controlerAffectation({ type: "engin", engins: ["ZZ-999"] }, { engins: ["AA-123-BC01"] })).toMatch(/inconnu/);
    expect(controlerAffectation({ type: "engin", engins: ["AA123BC01"] }, { engins: ["AA-123-BC01"] })).toBeNull();
    expect(controlerAffectation({ type: "logement", site: "Lune" }, { sites: ["Tongon"] })).toMatch(/inconnu/);
    expect(controlerAffectation({ type: "personne", personne: "ADAMA KONE" }, { personnes: ["KONE ADAMA"] })).toBeNull();
    expect(controlerAffectation({ type: "personne", personne: "X" }, { personnes: ["KONE ADAMA"] })).toMatch(/inconnue/);
    expect(controlerAffectation({})).toMatch(/Choisissez/);
    expect(controlerAffectation({ type: "engin", engins: Array.from({ length: MAX_ENGINS_AFFECTATION + 1 }, (_, i) => `E${i}`) })).toMatch(/au plus/);
  });
  it("retrouve les articles d'un engin et filtre la liste", () => {
    const a = filtre(["AA-123-BC01", "AB-456-CD01"]);
    const b = { part: "Matelas", quantity: 2, affectation: { type: "logement", site: "Tongon" } };
    const c = { part: "Courroie", quantity: 1 };
    expect(affilieAEngin(a, "AB456CD01")).toBe(true);
    expect(affilieAEngin(b, "AB456CD01")).toBe(false);
    expect([a, b, c].filter((x) => filtreAffectation(x, "aucune"))).toEqual([c]);
    expect([a, b, c].filter((x) => filtreAffectation(x, "logement"))).toEqual([b]);
    expect([a, b, c].filter((x) => filtreAffectation(x, "engin:aa-123-bc01"))).toEqual([a]);
    expect([a, b, c].filter((x) => filtreAffectation(x, "tous"))).toHaveLength(3);
    expect(enginsAffilies([a, b, c, filtre(["AA-123-BC01"])])).toEqual([
      { plaque: "AA-123-BC01", articles: 2, unites: 8 }, { plaque: "AB-456-CD01", articles: 1, unites: 4 },
    ]);
  });
  it("rang pour le camion de la pièce changée : les siens d'abord, puis les libres", () => {
    expect(rangPourEngin(filtre(["AA-123-BC01"]), "AA123BC01")).toBe(0);
    expect(rangPourEngin({ part: "x" }, "AA123BC01")).toBe(1);
    expect(rangPourEngin(filtre(["AB-456-CD01"]), "AA123BC01")).toBe(2);
  });
  it("historique lisible", () => {
    expect(ligneHistorique(null, { type: "engin", engins: ["AA-1"] }, "KONE", "2026-12-31T10:00:00Z"))
      .toEqual({ at: "2026-12-31T10:00:00Z", par: "KONE", avant: "aucune", apres: "Engin : AA-1" });
  });
});
