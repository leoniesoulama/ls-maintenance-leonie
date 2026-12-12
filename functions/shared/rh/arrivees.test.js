import { describe, it, expect } from "vitest";
import { nouvellesArrivees, rappelsArrivee } from "./arrivees.js";

describe("arrivée d'une nouvelle personne (12/12/2026)", () => {
  it("détecte les nouveaux noms, quel que soit l'ordre des mots", () => {
    const avant = [{ nom: "KONATE OUMAR" }];
    const apres = [{ nom: "OUMAR KONATE" }, { nom: "DIALLO AWA", categorie: "ADMINISTRATION", poste: "Comptable" }, { nom: "YAO PAUL", categorie: "CONDUITE POIDS LOURDS" }];
    expect(nouvellesArrivees(avant, apres).map((p) => p.nom)).toEqual(["DIALLO AWA", "YAO PAUL"]);
  });
  it("HSE toujours ; RH seulement pour l'administratif", () => {
    expect(rappelsArrivee({ nom: "DIALLO AWA", categorie: "ADMINISTRATION" }).rh.corps).toMatch(/ordinateur ou téléphone/);
    expect(rappelsArrivee({ nom: "YAO PAUL", categorie: "CONDUITE POIDS LOURDS" }).rh).toBeNull();
    expect(rappelsArrivee({ nom: "YAO PAUL" }).hse.corps).toMatch(/ÉPI/);
  });
});
