import { describe, it, expect } from "vitest";
import { caParPeriodes, moisDuCa, lignesExportCa } from "./ca-periodes.js";

const rap = (date, moment, ca, sites = []) => ({ date, moment, totaux: { ca, caLs: ca - 10, vehiculesTravail: 3 }, sites });

describe("chiffre d'affaires par jour, par mois, mois en cours", () => {
  it("mois proposés, jamais avant octobre 2026", () => {
    expect(moisDuCa("2026-12-21")).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(moisDuCa("2027-02-03")[0]).toBe("2027-02");
  });

  it("une journée une seule fois (bilan de 8 h avant le point de 20 h), aujourd'hui en direct", () => {
    const p = caParPeriodes({
      aujourdhui: "2026-12-03",
      rapports: [rap("2026-12-01", "soir", 100), rap("2026-12-01", "matin", 120), rap("2026-11-30", "matin", 50)],
      direct: rap("2026-12-03", "soir", 40),
    });
    expect(p.jours.map((j) => [j.date, j.ca, j.direct])).toEqual([["2026-12-03", 40, true], ["2026-12-01", 120, false], ["2026-11-30", 50, false]]);
    const dec = p.mois.find((m) => m.mois === "2026-12");
    expect(dec.ca).toBe(160);
    expect(dec.jours).toBe(2);
    expect(dec.manquants).toEqual(["2026-12-02"]);
    expect(p.mois.find((m) => m.mois === "2026-11").ca).toBe(50);
    expect(p.moisEnCours.ca).toBe(160);
    expect(p.moisEnCours.joursEcoules).toBe(3);
    expect(p.moisEnCours.projection).toBe(Math.round((160 / 2) * 31));
    expect(p.moisEnCours.budgetADate).toBeGreaterThan(0);
    expect(p.moisEnCours.aujourdhui.ca).toBe(40);
  });

  it("filtre par site (anciens noms compris), pas de budget pour un site", () => {
    const p = caParPeriodes({
      aujourdhui: "2026-12-05",
      rapports: [rap("2026-12-04", "matin", 300, [{ site: "Tongon", ca: 200, caLs: 200, camionsTravail: 2, enginsTravail: 1 }, { site: "PFO Soubré", ca: 100 }])],
      site: "Tongon",
    });
    expect(p.jours[0].ca).toBe(200);
    expect(p.jours[0].vehicules).toBe(3);
    expect(p.moisEnCours.budget100).toBe(0);
    expect(p.moisEnCours.tauxADate).toBeNull();
  });

  it("lignes du tableur", () => {
    const p = caParPeriodes({ aujourdhui: "2026-12-02", rapports: [rap("2026-12-01", "matin", 10)] });
    const l = lignesExportCa(p);
    expect(l[0][0]).toMatch(/tous les sites/);
    expect(l.some((r) => r[0] === "01/12/2026" && r[1] === 10)).toBe(true);
  });
});
