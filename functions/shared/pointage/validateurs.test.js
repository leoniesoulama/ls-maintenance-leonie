import { describe, it, expect } from "vitest";
import { nettoyerValidateurs, validateursDuSite, peutValiderSite, messageValidateur, sitesValidesPar, validateurUids } from "./validateurs.js";

const config = { validateursSites: nettoyerValidateurs({
  "Siège LS": [{ uid: "f", nom: "YTE FATIMAH KPILE" }],
  "Tongon": [{ uid: "s", nom: "STONE" }, { uid: "s", nom: "STONE" }],
  "Soubré": [{ uid: "k", nom: "KAMARA" }],
  "PFO Grand-Béréby": [{ uid: "y", nom: "SEKA" }],
  "Gabiadji": [{ uid: "y", nom: "SEKA" }],
  "Vide": [],
}) };

describe("valideur par site (14/12/2026)", () => {
  it("liste propre : anciens noms ramenés, doublons et sites vides retirés", () => {
    expect(config.validateursSites.Tongon).toHaveLength(1);
    expect(config.validateursSites["PFO Soubré"][0].uid).toBe("k");
    expect(config.validateursSites.Vide).toBeUndefined();
    expect(validateurUids(config.validateursSites).sort()).toEqual(["f", "k", "s", "y"]);
    expect(sitesValidesPar(config, "y").sort()).toEqual(["Gabiadji", "PFO Grand-Béréby"]);
  });
  it("seul le valideur du site ; la Direction supplée ; un site sans valideur garde la règle d'avant", () => {
    expect(peutValiderSite({ uid: "s", general: true }, config, "Tongon")).toBe(true);
    expect(peutValiderSite({ uid: "y", general: true }, config, "Tongon")).toBe(false);
    expect(peutValiderSite({ uid: "x", direction: true }, config, "Tongon")).toBe(true);
    expect(peutValiderSite({ uid: "k" }, config, "Soubré")).toBe(true);
    expect(peutValiderSite({ uid: "y", general: true }, config, "Nassian")).toBe(true);
    expect(peutValiderSite({ uid: "f", general: false }, config, "Nassian")).toBe(false);
    expect(validateursDuSite(config, "siege ls")[0].nom).toBe("YTE FATIMAH KPILE");
    expect(messageValidateur(config, "Tongon")).toMatch(/Tongon.*STONE/);
  });
});
