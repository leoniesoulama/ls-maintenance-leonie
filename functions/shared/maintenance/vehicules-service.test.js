import { describe, it, expect } from "vitest";
import { estVehiculeSuperviseur, estEncadrementVehicule, conducteursPossibles } from "./vehicules-service.js";

describe("véhicules de service des superviseurs (21/12/2026)", () => {
  it("reconnaît le MAZDA, le MITSUBISHI et les JAC, avec ou sans tirets", () => {
    for (const p of ["19847WWCI01", "19847-WW-CI-01", "aa-410-rf01", "LS-073", "LS074"]) expect(estVehiculeSuperviseur(p)).toBe(true);
    for (const p of ["AA-034-CK", "4833HB01", "", null]) expect(estVehiculeSuperviseur(p)).toBe(false);
  });
  it("retrouve un JAC immatriculé depuis (ancien code en alias, ou fiche marquée)", () => {
    expect(estVehiculeSuperviseur("AB-123-CD01", [{ id: "AB-123-CD01", alias: ["LS-074"] }])).toBe(true);
    expect(estVehiculeSuperviseur("AB-999-CD01", [{ id: "AB-999-CD01", service: "superviseur" }])).toBe(true);
    expect(estVehiculeSuperviseur("AB-123-CD01", [{ id: "AB-123-CD01", alias: [] }])).toBe(false);
  });
  it("superviseurs, responsables et coordinateurs ; pas les chauffeurs", () => {
    for (const p of [{ poste: "SUPERVISEUR SITE" }, { poste: "Responsable des opérations" }, { poste: "COORDINATEUR" }, { categorie: "DIRECTION DE SITE" }, "Responsable maintenance"]) expect(estEncadrementVehicule(p)).toBe(true);
    for (const p of [{ poste: "CHAUFFEUR" }, { poste: "MECANICIEN" }, ""]) expect(estEncadrementVehicule(p)).toBe(false);
  });
  it("liste des conducteurs : encadrement ajouté seulement pour un véhicule de service", () => {
    const personnes = [{ nom: "B CHAUFFEUR", poste: "CHAUFFEUR" }, { nom: "A SUP", poste: "SUPERVISEUR" }, { nom: "C RESP", poste: "RESPONSABLE" }];
    const estChauffeur = (p) => /CHAUFF/.test(p.poste);
    expect(conducteursPossibles(personnes, { vehicule: "AA-034-CK", estChauffeur })).toEqual({ encadrement: [], chauffeurs: ["B CHAUFFEUR"] });
    expect(conducteursPossibles(personnes, { vehicule: "19847WWCI01", estChauffeur })).toEqual({ encadrement: ["A SUP", "C RESP"], chauffeurs: ["B CHAUFFEUR"] });
  });
});
