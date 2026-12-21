import { describe, it, expect } from "vitest";
import { preparerVoirComme } from "./voir-comme.js";

const lire = async (uid) => (uid === "chauffeur" ? { uid, displayName: "CHAUFFEUR A", customClaims: { tr: true, actif: true } } : null);
const dg = { uid: "dg", nom: "DG", token: { c: "DG" } };

describe("vision d'un collaborateur (serveur)", () => {
  it("sans vision : rien ne change", async () => {
    const r = await preparerVoirComme("declarerSituation", { a: 1 }, dg, lire);
    expect(r).toEqual({ data: { a: 1 }, auth: dg });
  });
  it("lecture au nom du collaborateur", async () => {
    const r = await preparerVoirComme("monEspaceTerrain", { __voirComme: "chauffeur", x: 2 }, dg, lire);
    expect(r.data).toEqual({ x: 2 });
    expect(r.auth).toEqual({ uid: "chauffeur", nom: "CHAUFFEUR A", token: { tr: true, actif: true, t: false }, voirCommePar: "dg" });
  });
  it("refuse une action", async () => {
    await expect(preparerVoirComme("declarerSituation", { __voirComme: "chauffeur" }, dg, lire)).rejects.toThrow(/consultation seulement/);
  });
  it("réservée à la Direction", async () => {
    await expect(preparerVoirComme("monEspaceTerrain", { __voirComme: "chauffeur" }, { uid: "x", token: { c: "RAF" } }, lire)).rejects.toThrow(/réservée à la Direction/);
  });
  it("collaborateur introuvable", async () => {
    await expect(preparerVoirComme("monEspaceTerrain", { __voirComme: "personne" }, dg, lire)).rejects.toThrow(/introuvable/);
  });
});
