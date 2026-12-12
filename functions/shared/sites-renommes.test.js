import { describe, it, expect, afterEach } from "vitest";
import { tousLesSites, siteActuel, definirConfigSites, renommerDansConfigSites } from "./sites.js";

afterEach(() => definirConfigSites({}));
describe("sites renommés dans les Paramètres", () => {
  it("un site de base renommé est masqué, le nouveau nom ajouté, l'ancien ramené au nouveau", () => {
    const r = renommerDansConfigSites({ ajouts: ["PFO-Bouna"] }, "Kasséré-Tongon", "Tongon 2");
    expect(r.config).toEqual({ ajouts: ["PFO-Bouna", "Tongon 2"], masques: ["Kasséré-Tongon"], renommes: { "Kasséré-Tongon": "Tongon 2" } });
    definirConfigSites(r.config);
    const l = tousLesSites(r.config.ajouts);
    expect(l).toContain("Tongon 2");
    expect(l).not.toContain("Kasséré-Tongon");
    expect(siteActuel("Kasséré-Tongon")).toBe("Tongon 2");
    expect(siteActuel("Tongon")).toBe("Tongon");
  });
  it("un site ajouté renommé disparaît de la liste ; renommages en chaîne", () => {
    const r1 = renommerDansConfigSites({ ajouts: ["PFO-Bouna"] }, "PFO-Bouna", "Bouna");
    expect(r1.config.ajouts).toEqual(["Bouna"]);
    const r2 = renommerDansConfigSites(r1.config, "Bouna", "PFO Bouna");
    expect(r2.config.renommes).toEqual({ "PFO-Bouna": "PFO Bouna", Bouna: "PFO Bouna" });
  });
  it("refus : site inconnu, même nom, Hors site", () => {
    expect(renommerDansConfigSites({}, "Inconnu", "X Y").erreur).toMatch(/pas dans la liste/);
    expect(renommerDansConfigSites({}, "Tongon", "tongon").erreur).toMatch(/identique/);
    expect(renommerDansConfigSites({}, "Hors site", "Ailleurs").erreur).toMatch(/Hors site/);
  });
});
