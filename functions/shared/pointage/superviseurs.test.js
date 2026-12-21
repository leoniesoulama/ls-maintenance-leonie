import { describe, it, expect } from "vitest";
import { estSuperviseurFonction, situationsPour, controlerDeclaration, MESSAGE_SUPERVISEUR_CAMION } from "./index.js";
import { confirmationSuperviseur } from "./zones.js";

const GPS = { lat: 9.53, lng: -5.63, precision: 20 };
describe("superviseurs (16/12/2026)", () => {
  it("reconnaît les fonctions de superviseur", () => {
    for (const f of ["SUPERVISEUR SITE", "Assistant superviseur", "SUPERVISEUR HSE", "superviseur"]) expect(estSuperviseurFonction(f)).toBe(true);
    for (const f of ["CHAUFFEUR", "RESPONSABLE HSE", "", null]) expect(estSuperviseurFonction(f)).toBe(false);
  });
  it("pas de camion proposé, ni motif ni photo exigés", () => {
    expect(situationsPour("Tongon", false).some((x) => x.k === "en_fonction_camion")).toBe(true);
    expect(controlerDeclaration({ site: "Tongon", situation: "sans_camion", gps: GPS }, { superviseur: true })).toEqual([]);
    expect(controlerDeclaration({ site: "Tongon", situation: "en_fonction_camion", vehicule: "AA-034-CK", compteur: 1000, gps: GPS }, { superviseur: true })).toContain(MESSAGE_SUPERVISEUR_CAMION);
    expect(controlerDeclaration({ site: "Tongon", situation: "sans_camion", gps: GPS })).not.toEqual([]);
  });
  it("confirmée d'office dans la zone ou sans zone, pas hors zone", () => {
    const zones = [{ lat: 9.53, lng: -5.63, rayonKm: 2 }];
    expect(confirmationSuperviseur({ site: "Tongon", situation: "sans_camion", gps: GPS, zones }).auto).toBe(true);
    expect(confirmationSuperviseur({ site: "Tongon", situation: "sans_camion", gps: GPS, zones: [] }).auto).toBe(true);
    const hors = confirmationSuperviseur({ site: "Tongon", situation: "sans_camion", gps: { lat: 6.3, lng: -4, precision: 20 }, zones });
    expect(hors.auto).toBe(false);
    expect(confirmationSuperviseur({ site: "Hors site", situation: "mission", gps: GPS, zones }).auto).toBe(true);
  });

  it("véhicules de service des superviseurs (21/12/2026) : MAZDA, MITSUBISHI, JAC", () => {
    expect(situationsPour("Tongon", true).some((x) => x.k === "en_fonction_camion")).toBe(true);
    for (const p of ["19847WWCI01", "19847 WW CI 01", "AA-410-RF01", "LS-073", "LS-074"]) {
      expect(controlerDeclaration({ site: "Tongon", situation: "en_fonction_camion", vehicule: p, compteur: 1000, photo: { url: "x" }, gps: GPS }, { superviseur: true })).toEqual([]);
    }
    // JAC immatriculé depuis : reconnu par son ancien code dans le registre
    const registre = [{ id: "AB-123-CD01", alias: ["LS-073"], cle: "LS073" }];
    expect(controlerDeclaration({ site: "Tongon", situation: "en_fonction_camion", vehicule: "AB-123-CD01", compteur: 1000, photo: { url: "x" }, gps: GPS }, { superviseur: true, registre })).toEqual([]);
    expect(controlerDeclaration({ site: "Tongon", situation: "en_fonction_camion", vehicule: "AB-123-CD01", compteur: 1000, gps: GPS }, { superviseur: true })).toContain(MESSAGE_SUPERVISEUR_CAMION);
  });
});
