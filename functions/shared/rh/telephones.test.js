import { describe, it, expect } from "vitest";
import { telephonesConnus } from "./telephones.js";

describe("numéros connus recopiés dans les dossiers RH (v421)", () => {
  const demandes = [
    { createdAt: 1, lignes: [{ benef: "KONE YAYA", wave: "0101010101" }] },
    { createdAt: 5, lignes: [{ benef: "KONE YAYA", wave: "0707070707" }, { benef: "SORO ALI", wave: "0505050505" }, { benef: "BAMBA ISSA", wave: "0505050505" }] },
    { createdAt: 9, statut: "refuse", lignes: [{ benef: "KONE YAYA", wave: "0909090909" }] },
    { createdAt: 3, groupe: [{ nom: "TRAORE ADAMA", wave: "0102030405" }] },
  ];
  const salaries = [
    { matricule: "LS-0001", nom: "YAYA KONE" },
    { matricule: "LS-0002", nom: "SORO ALI" },
    { matricule: "LS-0003", nom: "TRAORE ADAMA", telephone: "07 00 00 00 99" },
    { matricule: "LS-0004", nom: "OUATTARA ZIE" },
    { matricule: "LS-0005", nom: "DIARRA MOUSSA", autresNoms: ["DIARRA MOUSA"] },
  ];
  const personnel = [{ nom: "DIARRA MOUSA", telephone: "0123456789" }, { nom: "TRAORE ADAMA" }, { nom: "OUATTARA ZIE" }];
  const r = telephonesConnus({ salaries, personnel, demandes });
  it("dernier numéro Wave payé, nom dans le désordre, demandes refusées ignorées", () => {
    expect(r.salaries.find((x) => x.matricule === "LS-0001")).toMatchObject({ telephone: "0707070707", source: /Caisse/ });
  });
  it("numéro payé à deux personnes jamais recopié ; dossier qui a déjà un numéro non touché", () => {
    expect(r.salaries.find((x) => x.matricule === "LS-0002")).toBeUndefined();
    expect(r.salaries.find((x) => x.matricule === "LS-0003")).toBeUndefined();
    expect(r.partages).toContain("0505050505");
  });
  it("téléphone des Paramètres (autre orthographe du dossier) ; liste du personnel complétée depuis le dossier RH", () => {
    expect(r.salaries.find((x) => x.matricule === "LS-0005")).toMatchObject({ telephone: "0123456789" });
    expect(r.personnel.find((x) => x.nom === "TRAORE ADAMA")).toMatchObject({ telephone: "0700000099", source: "Dossier RH" });
    expect(r.personnel.find((x) => x.nom === "OUATTARA ZIE")).toBeUndefined();
  });
});
