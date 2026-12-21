import { describe, it, expect } from "vitest";
import { estLectureVoirComme, peutVoirComme, sessionDuCompte, comptesVisibles } from "./voir-comme.js";

describe("vision d'un collaborateur", () => {
  it("laisse passer les lectures, refuse les actions", () => {
    expect(estLectureVoirComme("monEspaceTerrain")).toBe(true);
    expect(estLectureVoirComme("listerCourses")).toBe(true);
    expect(estLectureVoirComme("rhAujourdhui")).toBe(true);
    expect(estLectureVoirComme("declarerSituation")).toBe(false);
    expect(estLectureVoirComme("payerDemande")).toBe(false);
    expect(estLectureVoirComme("ouvrirMonDocument")).toBe(false);
    expect(estLectureVoirComme("listerine")).toBe(false);
  });
  it("réservée à la Direction générale et au support", () => {
    expect(peutVoirComme({ roleCaisse: "DG" })).toBe(true);
    expect(peutVoirComme({ support: true })).toBe(true);
    expect(peutVoirComme({ c: "DG" })).toBe(true);
    expect(peutVoirComme({ t: true })).toBe(true);
    expect(peutVoirComme({ roleCaisse: "RAF" })).toBe(false);
    expect(peutVoirComme({ c: "TECH" })).toBe(false);
    expect(peutVoirComme(null)).toBe(false);
  });
  it("fabrique la session du collaborateur, jamais support", () => {
    const s = sessionDuCompte("u1", { nom: "AGENT A", roleCaisse: "SUP", terrain: true, support: true });
    expect(s).toEqual({ uid: "u1", nom: "AGENT A", roleMaintenance: null, roleCaisse: "SUP", support: false, terrain: true, actif: true });
  });
  it("liste les comptes actifs sauf soi, avec recherche", () => {
    const c = [{ uid: "a", nom: "KONE Ali", poste: "Chauffeur" }, { uid: "b", nom: "ÉTIENNE Bé" }, { uid: "moi", nom: "MOI" }, { uid: "d", nom: "OFF", actif: false }];
    expect(comptesVisibles(c, "moi").map((x) => x.uid)).toEqual(["b", "a"]);
    expect(comptesVisibles(c, "moi", "ali kone").map((x) => x.uid)).toEqual(["a"]);
    expect(comptesVisibles(c, "moi", "etienne").map((x) => x.uid)).toEqual(["b"]);
    expect(comptesVisibles(c, "moi", "chauffeur").map((x) => x.uid)).toEqual(["a"]);
  });
});
