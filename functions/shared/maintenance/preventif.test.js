import { describe, it, expect } from "vitest";
import { periodeDe, tachesPreventives, resumePreventif, partPreventif, lignesExportPreventif } from "./preventif.js";

const AUJ = "2026-12-20";
const plan = [
  { engin: { id: "AA-1" }, site: "Tongon", unite: "km", prochaine: { statut: "retard", reste: -1200, prochain: 50000, joursRestants: 0 }, dernier: { valeur: 51200, date: "2026-12-19" } },
  { engin: { id: "AA-2" }, site: "Tongon", unite: "km", prochaine: { statut: "semaine", reste: 900, prochain: 60000, joursRestants: 5, datePrevue: "2026-12-25" }, moyenne: { moyenne: 180 } },
  { engin: { id: "AA-3" }, site: "PFO Soubré", unite: "h", prochaine: { statut: "plus_tard", reste: 200, prochain: 3000, joursRestants: 90, datePrevue: "2027-03-20" } },
  { engin: { id: "AA-4" }, site: "", unite: "km", prochaine: { statut: "inconnu", manque: "Aucune vidange enregistrée" } },
];
const papiers = [
  { engin: "AA-2", site: "Tongon", doc: "vt", nom: "Visite technique", date: "2026-12-10", j: -10, expire: true },
  { engin: "AA-3", site: "PFO Soubré", doc: "assurance", nom: "Assurance", date: "2027-01-02", j: 13, expire: false },
];
const pneus = [
  { serial: "S1", immat: "aa-1", position: "E1G", sculpture: 1.5 },
  { serial: "S2", immat: "AA-2", position: "R1GE", sculpture: 2.6 },
  { serial: "S3", immat: "AA-2", position: "R1GI", sculpture: 6 },
];

describe("planification préventive", () => {
  it("range chaque échéance dans sa période", () => {
    expect(periodeDe(-1)).toBe("retard");
    expect(periodeDe(0, true)).toBe("retard");
    expect(periodeDe(3)).toBe("semaine");
    expect(periodeDe(10)).toBe("suivante");
    expect(periodeDe(20)).toBe("mois");
    expect(periodeDe(45)).toBe("plus_tard");
    expect(periodeDe(null)).toBe("a_completer");
  });

  it("rassemble vidanges, papiers et pneus sur 60 jours, les retards d'abord", () => {
    const t = tachesPreventives({ plan, papiers, pneus, aujourdhui: AUJ, sitesParc: new Map([["AA1", "Tongon"], ["AA2", "Tongon"]]) });
    expect(t.map((x) => x.cle)).toEqual(["vt-AA-2", "vidange-AA-1", "pneu-S1", "pneu-S2", "vidange-AA-2", "assurance-AA-3", "vidange-AA-4"]);
    expect(t.find((x) => x.cle === "vidange-AA-3")).toBeUndefined(); // au-delà de 60 jours
    expect(t[1].detail).toContain("Dépassée de 1 200 km");
    expect(t.find((x) => x.cle === "pneu-S1")).toMatchObject({ engin: "AA-1", site: "Tongon", periode: "retard" });
    expect(t.at(-1)).toMatchObject({ periode: "a_completer", detail: "Aucune vidange enregistrée", date: null });
    const r = resumePreventif(t);
    expect(r.periodes).toMatchObject({ retard: 3, semaine: 2, suivante: 1, a_completer: 1 });
    expect(r.groupes).toEqual({ entretien: 3, papiers: 2, pneus: 2, plan: 0 });
    expect(r.sites[0]).toMatchObject({ site: "Tongon", retard: 3, semaine: 2 });
    expect(lignesExportPreventif(t)[2]).toEqual(["Période", "Type", "Engin", "Site", "Date prévue", "Jours", "Détail"]);
  });

  it("calcule la part du préventif du mois sans les doublons", () => {
    const ts = (d) => `${d}T08:00:00Z`;
    const entries = [
      { id: "1", type: "vidange", camion: "AA-1", ts: ts("2026-12-03") },
      { id: "2", type: "maintenance_journaliere", camion: "AA-2", ts: ts("2026-12-05") },
      { id: "3", type: "panne", camion: "AA-3", ts: ts("2026-12-06") },
      { id: "4", type: "panne", camion: "AA-3", ts: ts("2026-12-06"), doublon_de: "3" },
      { id: "5", type: "vidange", camion: "AA-4", ts: ts("2026-11-28") },
      { id: "6", type: "accident", camion: "AA-5", ts: ts("2026-12-07"), accident_immobilise: true },
    ];
    const p = partPreventif({ entries, mois: "2026-12" });
    expect(p.preventifs.length).toBe(2);
    expect(p.pannes.length).toBe(2);
    expect(p.pct).toBe(50);
  });
});
