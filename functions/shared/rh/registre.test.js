import { describe, it, expect } from "vitest";
import { registreRecrutement, filtrerRegistre, chiffresRegistre, lignesExportRegistre, texteEtatRegistre } from "./registre.js";
import { controlerEvaluation, nettoyerEvaluation, texteNote } from "./recrutement.js";

const candidatures = [
  { id: "c1", nom: "KOUASSI JEAN", cni: "CI0012345", poste: "Chauffeur", site: "Tongon", evaluations: [
    { id: "e1", type: "test_pratique", date: "2026-12-20", note: 15, sur: 20, par: { nom: "RH" } },
    { id: "e2", type: "entretien", date: "2026-12-22", note: null, sur: 100, entretienId: "ent1" },
    { id: "e3", type: "test_ecrit", date: "2026-12-21", note: 40, sur: 100, annulee: true },
  ] },
  { id: "c2", nom: "TRA BI PAUL", cni: "CI0099999", poste: "Mécanicien", evaluations: [] },
];
const entretiens = [
  { id: "ent1", candidatureId: "c1", statut: "fait", date: "2026-12-22" },
  { id: "ent2", candidatureId: "c2", statut: "fait", date: "2026-12-23", interlocuteur: "Mme X" },
  { id: "ent3", candidatureId: "c2", statut: "prevu", date: "2026-12-31" },
];
const passages = [{ id: "p1", candidatureId: "c2", date: "2026-12-24", titre: "Superviseur" }];

describe("Registre des entretiens et des tests (30/12/2026)", () => {
  const lignes = registreRecrutement({ candidatures, entretiens, passages });
  it("une ligne par entretien ou test effectué, sans note annulée ni entretien prévu, sans doublon", () => {
    expect(lignes.map((l) => l.id)).toEqual(["pas|p1", "ent|ent2", "c1|e2", "c1|e1"]);
    expect(lignes.find((l) => l.id === "c1|e1").note).toBe(75);
    expect(lignes.find((l) => l.id === "c1|e2").etat).toBe("a_noter");
    expect(lignes[0].nom).toBe("TRA BI PAUL");
    expect(lignes[0].cni).toBe("CI0099999");
  });
  it("recherche par nom (mots dans le désordre) ou CNI, filtres et période", () => {
    expect(filtrerRegistre(lignes, { q: "jean kouassi" }).length).toBe(2);
    expect(filtrerRegistre(lignes, { q: "99999" }).length).toBe(2);
    expect(filtrerRegistre(lignes, { filtre: "entretien" }).length).toBe(2);
    expect(filtrerRegistre(lignes, { filtre: "a_noter" }).length).toBe(3);
    expect(filtrerRegistre(lignes, { du: "2026-12-22", au: "2026-12-23" }).length).toBe(2);
    expect(chiffresRegistre(lignes)).toMatchObject({ total: 4, personnes: 2, entretiens: 2, tests: 2, aNoter: 3 });
  });
  it("export et textes", () => {
    const x = lignesExportRegistre(lignes);
    expect(x[3][1]).toBe("Nom et prénoms");
    expect(x[4][2]).toBe("CI0099999");
    expect(texteEtatRegistre(lignes[0])).toBe("À corriger");
    expect(texteNote({ note: null })).toBe("note à venir");
  });
  it("la note peut venir plus tard dans le registre seulement", () => {
    const e = nettoyerEvaluation({ type: "entretien", date: "2026-12-20" });
    expect(controlerEvaluation(e, { aujourdhui: "2026-12-30" })).toMatch(/note/);
    expect(controlerEvaluation(e, { aujourdhui: "2026-12-30", noteFacultative: true })).toBeNull();
  });
});
