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

describe("Valideur « là où il se trouve » (15/12/2026)", () => {
  it("valide en plus sur le site de son entrée du jour, nulle part ailleurs", async () => {
    const { SITE_MOBILE, mobilesDuSite } = await import("./validateurs.js");
    const config = { validateursSites: nettoyerValidateurs({ Tongon: [{ uid: "stone", nom: "STONE" }], [SITE_MOBILE]: [{ uid: "landry", nom: "LANDRY" }] }), sitesMobiles: { landry: "Fonondara/Boundiali" } };
    expect(peutValiderSite({ uid: "landry" }, config, "Fonondara/Boundiali")).toBe(true);
    expect(peutValiderSite({ uid: "landry" }, config, "Tongon")).toBe(false);
    expect(peutValiderSite({ uid: "sup", general: true }, config, "Fonondara/Boundiali")).toBe(true);
    expect(peutValiderSite({ uid: "stone" }, config, "Tongon")).toBe(true);
    // Sur un site avec valideur, il s'ajoute au valideur
    const c2 = { ...config, sitesMobiles: { landry: "Tongon" } };
    expect(peutValiderSite({ uid: "landry" }, c2, "Tongon")).toBe(true);
    expect(peutValiderSite({ uid: "stone" }, c2, "Tongon")).toBe(true);
    expect(mobilesDuSite(c2, "Tongon").map((x) => x.uid)).toEqual(["landry"]);
    expect(validateursDuSite(c2, "Tongon").map((x) => x.uid)).toEqual(["stone"]);
    expect(sitesValidesPar(c2, "landry")).toEqual(["Tongon"]);
    expect(messageValidateur(c2, "Tongon")).toMatch(/STONE ou LANDRY/);
    // Sans site du jour : nulle part
    expect(peutValiderSite({ uid: "landry" }, { ...config, sitesMobiles: {} }, "Fonondara/Boundiali")).toBe(false);
  });
});

describe("Valideur mobile et responsables", () => {
  it("n'est pas ajouté aux responsables, mais à validateurUids", async () => {
    const { fusionnerConfigPointage } = await import("./index.js");
    const c = fusionnerConfigPointage({ validateursSites: { "*": [{ uid: "landry", nom: "LANDRY" }] } });
    expect(c.superviseurUids).not.toContain("landry");
    expect(c.validateurUids).toContain("landry");
    expect(c.validateursSites["*"]).toHaveLength(1);
  });
});
