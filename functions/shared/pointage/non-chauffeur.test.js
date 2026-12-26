import { describe, it, expect } from "vitest";
import { estNonChauffeur, controlerDeclaration } from "./index.js";

const base = { site: "Tongon", situation: "sans_camion", gps: { lat: 9.5, lng: -5.6 }, photo: { url: "x" } };

describe("personnel non chauffeur au pointage (26/12/2026)", () => {
  it("reconnaît maintenanciers, soudeurs, débâcheurs ; pas les chauffeurs, opérateurs ni superviseurs", () => {
    expect(estNonChauffeur({ fonction: "MECANICIEN", categorie: "MAINTENANCE" })).toBe(true);
    expect(estNonChauffeur({ fonction: "Soudeur" })).toBe(true);
    expect(estNonChauffeur({ fonction: "DEBACHEUR", categorie: "MANUTENTION" })).toBe(true);
    expect(estNonChauffeur({ fonction: "CHAUFFEUR PL" })).toBe(false);
    expect(estNonChauffeur({ fonction: "Opérateur pelle" })).toBe(false);
    expect(estNonChauffeur({ categorie: "CONDUITE POIDS LOURDS" })).toBe(false);
    expect(estNonChauffeur({ categorie: "CONDUITE D'ENGINS" })).toBe(false);
    expect(estNonChauffeur({ fonction: "SUPERVISEUR DE MAINTENANCE", categorie: "MAINTENANCE" })).toBe(false);
    expect(estNonChauffeur({})).toBe(false);
    expect(estNonChauffeur({ poste: "Coursier maintenancier" })).toBe(true);
  });
  it("sans camion : pas de motif à choisir pour un non-chauffeur, motif exigé pour un chauffeur", () => {
    expect(controlerDeclaration(base, { nonChauffeur: true })).toEqual([]);
    expect(controlerDeclaration(base, {}).some((m) => /Choisissez ce que vous faites sans camion/.test(m))).toBe(true);
  });
});
