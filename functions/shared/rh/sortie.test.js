import { describe, it, expect } from "vitest";
import { nettoyerSortie, controlerSortie, libelleSortie, lignesDuPersonnel, apercuSortie, memeNom } from "./sortie.js";

describe("sortie de l'entreprise (v539)", () => {
  it("contrôles : date (pas dans le futur, pas avant l'entrée), motif, précision pour « autre »", () => {
    const j = "2026-12-21";
    expect(controlerSortie(nettoyerSortie({ motif: "demission" }), { aujourdhui: j })).toMatch(/date/);
    expect(controlerSortie(nettoyerSortie({ date: "2026-12-22", motif: "demission" }), { aujourdhui: j })).toMatch(/futur/);
    expect(controlerSortie(nettoyerSortie({ date: "2026-12-01", motif: "demission" }), { aujourdhui: j, dateEntree: "2026-12-10" })).toMatch(/avant la date d'entrée/);
    expect(controlerSortie(nettoyerSortie({ date: "2026-12-20" }), { aujourdhui: j })).toMatch(/motif/);
    expect(controlerSortie(nettoyerSortie({ date: "2026-12-20", motif: "autre" }), { aujourdhui: j })).toMatch(/Précisez/);
    const s = nettoyerSortie({ date: "2026-12-20", motif: "fin_contrat", observation: "  Fin du CDD  " });
    expect(controlerSortie(s, { aujourdhui: j })).toBeNull();
    expect(libelleSortie(s)).toBe("Fin de contrat");
    expect(libelleSortie(nettoyerSortie({ motif: "autre", precision: "Mutation chez un client" }))).toBe("Autre (à préciser) : Mutation chez un client");
  });
  it("retrouve la personne dans la liste du personnel, mots du nom dans le désordre", () => {
    const personnel = [{ nom: "KONE ALI" }, { nom: "TRAORE MOUSSA" }];
    expect(lignesDuPersonnel(personnel, ["ALI KONE"]).map((p) => p.nom)).toEqual(["KONE ALI"]);
    expect(memeNom("Koné Ali", "ALI KONE")).toBe(true);
    const a = apercuSortie({ salarie: { nom: "ALI KONE" }, personnel, planning: { site: "Tongon" }, affectation: { statut: "actif", contexte: "Tongon" },
      compte: { nom: "KONE ALI", roleCaisse: null } });
    expect(a).toMatchObject({ personnel: ["KONE ALI"], planning: { site: "Tongon" }, affectation: { site: "Tongon" }, compte: { protege: false } });
    expect(apercuSortie({ salarie: { nom: "X Y Z" }, planning: { retire: true } })).toMatchObject({ personnel: [], planning: null, affectation: null, compte: null });
  });
});
