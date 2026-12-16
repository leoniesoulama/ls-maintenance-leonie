import { describe, it, expect } from "vitest";
import { rapprocherFichier, controlerDepotFiches } from "./fiches-paie.js";

const salaries = [
  { matricule: "LS-0012", nom: "KONE ALI", statut: "actif" },
  { matricule: "LS-0045", nom: "TRAORE MOUSSA", statut: "actif" },
  { matricule: "LS-0099", nom: "OUATTARA SALIF", statut: "sorti" },
];

describe("fiches de paie : rattachement des fichiers", () => {
  it("par le matricule du nom de fichier", () => {
    expect(rapprocherFichier("Bulletin_LS-0045_novembre.pdf", salaries)).toEqual({ matricule: "LS-0045", nom: "TRAORE MOUSSA", sur: true });
  });
  it("par le nom, mots dans n'importe quel ordre", () => {
    expect(rapprocherFichier("Fiche de paie ALI KONE 2026-11.pdf", salaries)).toMatchObject({ matricule: "LS-0012", sur: true });
  });
  it("orthographe proche : proposée, à vérifier", () => {
    expect(rapprocherFichier("TRAORE MOUSA.pdf", salaries)).toMatchObject({ matricule: "LS-0045", sur: false });
  });
  it("inconnu ou salarié sorti : rien", () => {
    expect(rapprocherFichier("scan001.pdf", salaries)).toBe(null);
    expect(rapprocherFichier("OUATTARA SALIF.pdf", salaries)).toBe(null);
  });
  it("contrôle avant envoi", () => {
    expect(controlerDepotFiches([{ matricule: "LS-0012" }], "")).toMatch(/mois/);
    expect(controlerDepotFiches([{ matricule: "" }], "2026-11")).toMatch(/salarié/);
    expect(controlerDepotFiches([{ matricule: "LS-0012" }, { matricule: "LS-0012" }], "2026-11")).toMatch(/même salarié/);
    expect(controlerDepotFiches([{ matricule: "LS-0012" }, { matricule: "", ignorer: true }], "2026-11")).toBe(null);
  });
});
