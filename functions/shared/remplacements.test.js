import { describe, it, expect } from "vitest";
import { familleMetier, candidatsRemplacement, controlerRemplacement, peutDesigner, ligneTransport, messageFamille } from "./remplacements.js";

const P = [
  { nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "TRAORE BAKARY", poste: "CHAUFFEUR PORTE-CHAR" },
  { nom: "DIALLO SEYDOU", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "SANGARE MOUSSA", poste: "OPERATEUR DE PELLE" },
  { nom: "YAO KOFFI", poste: "SUPERVISEUR" }, { nom: "ANKRA YVES", poste: "RESPONSABLE HSE" }, { nom: "SOW ABDOU", poste: "MECANICIEN" },
];
const idx = new Map([
  ["ALI KONE", { travail: new Map([["2026-12-10", 1], ["2026-12-11", 1]]) }],
  ["BAKARY TRAORE", { travail: new Map([["2026-12-10", 1], ["2026-12-11", 1], ["2026-12-12", 1]]) }],
  ["DIALLO SEYDOU", { travail: new Map([["2026-10-01", 1]]) }],
]);

describe("Remplacements (15/12/2026)", () => {
  it("même famille de métier", () => {
    expect(familleMetier({ poste: "CHAUFFEUR POIDS LOURD" })).toBe("chauffeur");
    expect(familleMetier({ poste: "OPERATEUR DE COMPACTEUR" })).toBe("operateur");
    expect(familleMetier({ poste: "SUPERVISEUR HSE" })).toBe("superviseur");
    expect(familleMetier({ poste: "RESPONSABLE HSE" })).toBe("hse");
    expect(familleMetier({ poste: "MECANICIEN" })).toBe("mecanicien");
    expect(familleMetier({ categorie: "CONDUITE D'ENGINS" })).toBe("operateur");
  });
  it("les moins sollicités d'abord, jamais une autre famille ni la personne elle-même", () => {
    const r = candidatsRemplacement({ nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" }, P, idx, "2026-12-15");
    expect(r.famille).toBe("chauffeur");
    expect(r.candidats.map((c) => c.nom)).toEqual(["DIALLO SEYDOU", "TRAORE BAKARY"]);
    expect(r.candidats[0].joursTravailles).toBe(0);
    expect(candidatsRemplacement({ nom: "X", poste: "CHAUFFEUR" }, P, idx, "2026-12-15", { exclus: new Set(["DIALLO SEYDOU"]) }).candidats.map((c) => c.nom)).not.toContain("DIALLO SEYDOU");
  });
  it("contrôles : famille, date, motif", () => {
    const ok = { remplace: "KONE ALI", remplacant: "DIALLO SEYDOU", site: "Tongon", dateDebut: "2026-12-16", motif: "Maladie" };
    expect(controlerRemplacement(ok, { aujourdhui: "2026-12-15", familleRemplace: "chauffeur", familleRemplacant: "chauffeur" })).toEqual([]);
    expect(controlerRemplacement(ok, { aujourdhui: "2026-12-15", familleRemplace: "chauffeur", familleRemplacant: "operateur" })[0]).toBe(messageFamille("chauffeur"));
    expect(controlerRemplacement({ ...ok, dateDebut: "2026-12-14" }, { aujourdhui: "2026-12-15" })[0]).toMatch(/passé/);
    expect(controlerRemplacement({ ...ok, motif: "Autre (à préciser)" }, { aujourdhui: "2026-12-15" })[0]).toMatch(/Préciser/);
    expect(ligneTransport({ ...ok, telephone: "0700000000" })).toMatchObject({ sens: "remontee", nom: "DIALLO SEYDOU", wave: "0700000000", montant: "" });
  });
  it("qui désigne", () => {
    expect(peutDesigner({ uid: "a", roleCaisse: "DG" })).toBe(true);
    expect(peutDesigner({ uid: "s" }, { cfgOps: { superviseurs: [{ uid: "s" }] } })).toBe(true);
    expect(peutDesigner({ uid: "r" }, { rhUids: ["r"] })).toBe(true);
    expect(peutDesigner({ uid: "c" }, { cfgOps: {} })).toBe(false);
  });
});
