import { describe, it, expect } from "vitest";
import { controlerFusion, planFusion, dossierAGarder, estFusionne, texteFusion } from "./fusion.js";
import { libelleSortie } from "./sortie.js";
import { indexSalaries, resoudre } from "./tracabilite.js";

const A = { matricule: "LS-0100", nom: "KOUASSI KOUAME ANGE-PASCAL", poste: "VIDEOSURVEILLANCE", telephone: "0700000000", statut: "actif" };
const B = { matricule: "LS-0180", nom: "KOUASSI ANGE PASCAL", uid: "u1", contrat: { debut: "2026-09-09", type: "cdd" }, statut: "actif" };

describe("fusion de deux dossiers de la même personne (v622)", () => {
  it("refus : même dossier, dossier fermé, deux comptes différents", () => {
    expect(controlerFusion(A, A)).toMatch(/différents/);
    expect(controlerFusion(A, { ...B, statut: "sorti" })).toMatch(/fermé/);
    expect(controlerFusion({ ...A, uid: "u2" }, B)).toMatch(/deux comptes/);
    expect(controlerFusion(B, A)).toBeNull();
  });
  it("le dossier gardé garde ce qu'il a, reprend ce qui manque, l'autre nom devient un autre nom", () => {
    const p = planFusion(B, A, { nom: A.nom });
    expect(p.nom).toBe(A.nom);
    expect(p.maj).toMatchObject({ nom: A.nom, poste: "VIDEOSURVEILLANCE", telephone: "0700000000", autresNoms: ["KOUASSI ANGE PASCAL"] });
    expect(p.maj.uid).toBeUndefined(); // B a déjà un compte
    expect(p.maj.contrat).toBeUndefined();
    expect(p.repris).toEqual(["poste", "telephone"]);
    expect(planFusion(B, A).nom).toBe(B.nom); // par défaut : le nom du dossier gardé
  });
  it("dossier proposé : celui qui a un compte", () => {
    expect(dossierAGarder(A, B).matricule).toBe("LS-0180");
    expect(dossierAGarder({ matricule: "LS-1" }, { matricule: "LS-2" }).matricule).toBe("LS-1");
  });
  it("le dossier fusionné : libellé, jamais rapproché par le nom ou le compte", () => {
    const f = { ...A, statut: "sorti", sortie: { fusionneDans: "LS-0180" } };
    expect(estFusionne(f)).toBe(true);
    expect(texteFusion(f)).toMatch(/LS-0180/);
    expect(libelleSortie(f.sortie)).toMatch(/fusionné dans LS-0180/);
    const index = indexSalaries([f, { ...B, nom: A.nom }]);
    expect(resoudre(index, { nom: A.nom })).toEqual({ matricule: "LS-0180" });
  });
});
