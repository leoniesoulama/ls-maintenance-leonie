import { describe, it, expect } from "vitest";
import { tableauHse, EXPLICATIONS_HSE, etatHse, septJours, lignesExportHse } from "./tableau.js";
import { pointsNon } from "../pointage/securite.js";

const M = Date.parse("2026-12-20T21:30:00Z");
const base = () => ({
  date: "2026-12-20", maintenant: M, points: pointsNon,
  vehicules: [
    { cle: "A1", immat: "AA-001", site: "Tongon", sources: ["pointage"], chauffeurs: ["KONE A"], inspection: { statut: "acceptee" } },
    { cle: "A2", immat: "AA-002", site: "Tongon", sources: ["operations"], chauffeurs: [], inspection: null },
    { cle: "B1", immat: "BB-001", site: "PFO Soubré", sources: ["pointage"], chauffeurs: [], inspection: null },
  ],
  fiches: [{ id: "f1", date: "2026-12-20", immat: "AA-001", site: "Tongon", statut: "acceptee", par: { nom: "HSE X" } }],
  attente: [{ id: "f0", date: "2026-12-19", immat: "CC-001", site: "Tongon", statut: "refus_attente" }],
  blocages: [{ cle: "DD001", immat: "DD-001", site: "Tongon", actif: true }],
  securite: [
    { date: "2026-12-20", nom: "KONE A", site: "Tongon", vehicule: "AA-001", reponses: { freins: "non" }, at: M - 3600e3 },
    { date: "2026-12-18", nom: "TRA B", site: "Tongon", reponses: { freins: "non" } },
  ],
  rapports: [{ date: "2026-12-20", site: "Tongon", statut: "brouillon", controles: [{ nom: "KONE A", alcool: "positif", fatigue: "alerte", sommeil: "oui" }, { nom: "TRA B", alcool: "negatif", fatigue: "fatigue", sommeil: "non" }] }],
  attendus: [{ site: "Tongon", auteurs: [{ nom: "HSE X" }] }, { site: "PFO Soubré", auteurs: [] }],
  accidents: [{ id: "e1", type: "accident", camion: "AA-002", site: "Tongon", ts: "2026-12-20T10:00:00Z", description: "Choc" }],
  signalements: [{ statut: "ouvert", articles: ["Casque"], site: "Tongon", par: { nom: "X" }, at: M }, { statut: "traite", articles: ["Gants"] }],
  stocks: [{ rubrique: "epi", designation: "Gants", site: "Tongon", quantite: 1, seuil: 2 }, { rubrique: "epi", designation: "Casque", site: "Tongon", quantite: 10, seuil: 2 }],
  formations: [{ id: "x", theme: "Incendie", date: "2026-12-05", site: "Tongon", participants: [{}, {}] }, { id: "y", theme: "Annulée", annulee: { at: 1 } }],
  comportements: [{ at: M - 1000, mission: "SC-1", vehicule: "AA-001", comportement: { conducteur: "KONE A", appreciation: "danger" } }],
});

describe("tableau de bord HSE", () => {
  it("compte les véhicules inspectés et les urgences", () => {
    const t = tableauHse(base());
    expect(t.totaux.vehicules).toBe(3);
    expect(t.totaux.inspectes).toBe(1);
    expect(t.indicateurs.a_inspecter.valeur).toBe(2);
    expect(t.indicateurs.refus_attente.valeur).toBe(1);
    expect(t.indicateurs.bloques.valeur).toBe(1);
    expect(t.indicateurs.points_graves.valeur).toBe(1);
    expect(t.indicateurs.alcool.valeur).toBe(1);
    expect(t.indicateurs.fatigue.valeur).toBe(1);
    expect(t.indicateurs.accidents.valeur).toBe(1);
    expect(t.indicateurs.danger.valeur).toBe(1);
    expect(t.indicateurs.rapports_retard.valeur).toBe(2); // après 21 h : brouillon + pas commencé
    expect(t.indicateurs.epi_signales.valeur).toBe(1);
    expect(t.indicateurs.ruptures.valeur).toBe(1);
    expect(t.indicateurs.formations.valeur).toBe(1);
    expect(t.etat).toBe("rouge");
    expect(t.phrase).toContain("1 véhicules sur 3");
  });
  it("pas de retard des rapports avant 21 h le jour même", () => {
    const t = tableauHse({ ...base(), maintenant: Date.parse("2026-12-20T15:00:00Z") });
    expect(t.indicateurs.rapports_retard.valeur).toBe(0);
  });
  it("série de 7 jours et sites classés du plus en difficulté", () => {
    const t = tableauHse(base());
    expect(t.serie.map((j) => j.date)).toEqual(septJours("2026-12-20"));
    expect(t.serie.find((j) => j.date === "2026-12-18").lignes.length).toBe(1);
    expect(t.serie.at(-1).lignes.length).toBe(4); // accident, point grave, alcool, danger
    expect(t.sites[0].site).toBe("Tongon");
  });
  it("chaque indicateur a son explication, export", () => {
    const t = tableauHse(base());
    for (const k of Object.keys(t.indicateurs)) expect(EXPLICATIONS_HSE[k]?.faire, k).toBeTruthy();
    expect(lignesExportHse(t).length).toBeGreaterThan(10);
  });
  it("état général", () => {
    expect(etatHse(100, 0, 0)).toBe("vert");
    expect(etatHse(90, 1, 0)).toBe("orange");
    expect(etatHse(40, 0, 0)).toBe("rouge");
    expect(etatHse(null, 0, 0)).toBe("vert");
  });
});
