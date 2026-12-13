import { describe, it, expect } from "vitest";
import { sitesVisiblesPointage, lecteurPointage } from "./index.js";

const cfg = {
  responsables: [{ uid: "kamara" }], coordinateurs: [{ uid: "traore" }],
  superviseurs: [{ uid: "s1", sites: ["Tongon", "Fonondara"], horsSite: true }, { uid: "s2", sites: [] }],
  dispatcheurs: [{ uid: "d1", sites: ["Tongon"] }],
};

describe("pointage visible par site (12/12/2026)", () => {
  it("Direction, support, RH : tous les sites", () => {
    expect(sitesVisiblesPointage({ uid: "x", roleCaisse: "DG" }, cfg)).toBeNull();
    expect(sitesVisiblesPointage({ uid: "x", support: true }, cfg)).toBeNull();
    expect(sitesVisiblesPointage({ uid: "rh" }, cfg, { habiliteUids: ["rh"] })).toBeNull();
    expect(sitesVisiblesPointage({ uid: "y", nom: "YTE FATIMAH KPILE" }, cfg)).toBeNull();
  });
  it("responsable et coordinateur des Opérations : tous les sites", () => {
    expect(sitesVisiblesPointage({ uid: "kamara" }, cfg)).toBeNull();
    expect(sitesVisiblesPointage({ uid: "traore" }, cfg)).toBeNull();
  });
  it("superviseur et dispatcheur : leurs sites seulement", () => {
    expect(sitesVisiblesPointage({ uid: "s1" }, cfg)).toEqual(["Fonondara", "Hors site", "Tongon"]);
    expect(sitesVisiblesPointage({ uid: "d1" }, cfg)).toEqual(["Tongon"]);
    expect(sitesVisiblesPointage({ uid: "s2" }, cfg)).toEqual([]);
  });
  it("Mme TANO et la caisse ne lisent plus le pointage", () => {
    expect(lecteurPointage({ uid: "t", roleCaisse: "RAF" })).toBe(false);
    expect(lecteurPointage({ uid: "c", roleCaisse: "CAISSE" })).toBe(false);
    expect(sitesVisiblesPointage({ uid: "t", nom: "TANO AXELLE MARIE-ANDREE", roleCaisse: "RAF" }, cfg)).toEqual([]);
  });
  it("Mme KONE TILOKENI pointe sur tous les sites (13/12/2026)", () => {
    expect(sitesVisiblesPointage({ uid: "k", nom: "KONE TILOKENI", roleCaisse: "CAISSE" }, {})).toBeNull();
  });
});
