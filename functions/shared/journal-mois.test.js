import { describe, it, expect } from "vitest";
import { journalDuMois, casesDesLignes } from "./jours-travailles.js";

describe("journalDuMois", () => {
  const lignes = [{ mois: "2026-12", cle: "a", nom: "KONE YAYA", j: {
    "01": { c: "J", s: "Tongon", e: "AA-1", src: "drive", r: 5000, n: "Planning superviseur : Tongon · RAS" },
    "02": { c: "R", s: "Tongon", src: "drive", n: "Planning superviseur : repos" },
    "03": { c: "J", s: "Tongon", src: "rh" },
    "04": { c: "MA", s: "Tongon", src: "drive" },
    "05": { c: "J", s: "Tongon", src: "pointage", drive: { c: "N", s: "Tongon", e: "AA-2", r: 2500 }, prevu: { c: "R" } },
  } }];
  const pointages = [
    { date: "2026-12-05", situation: "en_fonction_camion", etat: "validee", site: "Tongon", details: { vehicule: "AA-2" } },
    { date: "2026-12-06", situation: "repos", etat: "validee", site: "Tongon" },
    { date: "2026-12-07", situation: "en_fonction_camion", etat: "retournee", site: "Tongon" },
  ];
  const conges = [{ nature: "exceptionnel", motif: "Mariage", jours: ["2026-12-08"] }];
  const r = journalDuMois({ cases: casesDesLignes(lignes), pointages, conges, mois: "2026-12", aujourdhui: "2026-12-09" });
  const du = (d) => r.jours.find((j) => j.date === d);
  it("un jour par ligne jusqu'à aujourd'hui, du plus récent au plus ancien", () => {
    expect(r.jours.length).toBe(9);
    expect(r.jours[0].date).toBe("2026-12-09");
  });
  it("travail du Drive avec ration, camion et observation", () => {
    expect(du("2026-12-01")).toMatchObject({ type: "travail", engin: "AA-1", ration: 5000, source: "drive" });
    expect(du("2026-12-01").note).toContain("RAS");
  });
  it("repos, maladie, prévu, pointage, congé RH, retourné, vide", () => {
    expect(du("2026-12-02").type).toBe("repos");
    expect(du("2026-12-03").type).toBe("prevu");
    expect(du("2026-12-04").type).toBe("maladie");
    expect(du("2026-12-05")).toMatchObject({ type: "travail", source: "pointage", statut: "confirme", ration: 2500 });
    expect(du("2026-12-06").type).toBe("repos");
    expect(du("2026-12-07").type).toBe("vide");
    expect(du("2026-12-08")).toMatchObject({ type: "conge" });
    expect(du("2026-12-09").type).toBe("vide");
  });
  it("compteurs", () => {
    expect(r.compteurs).toMatchObject({ travail: 2, repos: 2, maladie: 1, conge: 1, prevu: 1, vide: 2, rations: 7500, jours: 9 });
  });
});

describe("journée sans situation (rappels seulement, v621)", () => {
  const lignes = [{ mois: "2026-12", cle: "a", nom: "KONE YAYA", j: { "05": { c: "J", s: "Tongon", src: "drive", r: 2500 } } }];
  const pointages = [
    { date: "2026-12-05", rappels: [{ at: 1 }, { at: 2 }] },
    { date: "2026-12-07", rappels: [{ at: 1 }, { at: 2 }, { at: 3 }] },
    { date: "2026-12-06", situation: "en_fonction_camion", etat: "validee", site: "Tongon", details: { vehicule: "AA-1" } },
  ];
  const r = journalDuMois({ cases: casesDesLignes(lignes), pointages, mois: "2026-12", aujourdhui: "2026-12-07" });
  const du = (d) => r.jours.find((j) => j.date === d);
  it("ne cache plus le jour du Drive", () => {
    expect(du("2026-12-05")).toMatchObject({ type: "travail", source: "drive", ration: 2500 });
    expect(r.compteurs.travail).toBe(2);
  });
  it("est affichée « Pas pointé » avec les rappels", () => {
    expect(du("2026-12-07")).toMatchObject({ type: "vide", libelle: "Pas pointé (3 rappels envoyés)" });
    expect(r.compteurs.autre).toBe(0);
  });
});
