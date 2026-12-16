import { describe, it, expect } from "vitest";
import { parcDuJour, PAS_VU } from "./parc-jour.js";
import { tableauDisponibilite, etatAffiche } from "./etats.js";

const T = Date.parse("2026-12-16T10:00:00Z");
describe("Parc du jour (16/12/2026)", () => {
  const parc = [
    { cle: "AA1", immat: "AA-1", site: "Tongon", etat: "a_confirmer", categorie: "camion" },
    { cle: "BB2", immat: "BB-2", site: "Tongon", etat: "panne", categorie: "camion", panneActive: "p" },
    { cle: "CC3", immat: "CC-3", site: "Tongon", etat: "operationnel", confirmeLe: T, categorie: "camion" },
  ];
  const vehicules = [
    { cle: "AA1", nom: "AA-1", site: "Fonondara/Boundiali", etat: "travail", preuves: ["Pointé par KONE ALI"] },
    { cle: "BB2", nom: "BB-2", site: "Tongon", etat: "immobilise", preuves: ["Immobilisé sur le site"] },
    { cle: "ZZ9", nom: "ZZ-9", site: "Tongon", etat: "travail", type: "Engin", sousTraitant: "SOTRA", preuves: ["Convoi CV-1"] },
  ];
  it("site du jour = preuve du jour ; sans preuve : dans le parc, sur aucun site", () => {
    const l = parcDuJour({ parc, vehicules, maintenant: T });
    const s = Object.fromEntries(l.map((m) => [m.immat, m.site]));
    expect(s).toEqual({ "AA-1": "Fonondara/Boundiali", "BB-2": "Tongon", "CC-3": PAS_VU, "ZZ-9": "Tongon" });
    expect(l.find((m) => m.immat === "ZZ-9")).toMatchObject({ horsParc: true, categorie: "engin", sousTraitant: "SOTRA" });
  });
  it("au travail ce jour-là = opérationnel ; une panne reste une panne", () => {
    const l = parcDuJour({ parc, vehicules, maintenant: T });
    expect(etatAffiche(l.find((m) => m.immat === "AA-1"), T)).toBe("operationnel");
    expect(etatAffiche(l.find((m) => m.immat === "BB-2"), T)).toBe("panne");
    const t = Object.fromEntries(tableauDisponibilite(l, { maintenant: T }).map((c) => [c.site, c]));
    expect(t.Tongon).toMatchObject({ total: 2, pannesActives: 1 });
    expect(t[PAS_VU].total).toBe(1);
  });
});
