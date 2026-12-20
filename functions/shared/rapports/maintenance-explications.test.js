import { describe, it, expect } from "vitest";
import { EXPLICATIONS_MAINTENANCE, etatMaintenance, phraseMaintenance, voirCamions, serieDuSite, tableauSites } from "./maintenance-explications.js";
import { rapportMaintenance } from "./maintenance.js";

describe("tableau de bord de la Maintenance compréhensible (20/12/2026)", () => {
  it("chaque indicateur du rapport a son explication", () => {
    const r = rapportMaintenance({ date: "2026-12-20", moment: "soir", maintenant: Date.parse("2026-12-20T19:00:00Z") });
    for (const k of Object.keys(r.indicateurs)) {
      expect(EXPLICATIONS_MAINTENANCE[k], k).toBeTruthy();
      expect(EXPLICATIONS_MAINTENANCE[k].sens).toBeTruthy();
      expect(EXPLICATIONS_MAINTENANCE[k].faire).toBeTruthy();
    }
  });
  it("état général", () => {
    expect(etatMaintenance(85, 0)).toBe("vert");
    expect(etatMaintenance(85, 2)).toBe("orange");
    expect(etatMaintenance(75, 0)).toBe("orange");
    expect(etatMaintenance(60, 0)).toBe("rouge");
  });
  it("phrase du haut", () => {
    const p = phraseMaintenance({ dispo: 52, flotte: 61, moment: "soir", urgences: 3, ouvertes: 9 });
    expect(p.phrase).toBe("52 camions et engins sur 61 peuvent travailler ce soir.");
    expect(p.sous).toBe("9 pannes sont encore ouvertes, 3 points demandent d'agir tout de suite.");
    expect(phraseMaintenance({ dispo: 5, flotte: 5, moment: "matin", ouvertes: 0 }).sous).toBe("Aucune panne ouverte, rien d'urgent.");
    expect(voirCamions(1)).toBe("Voir le camion");
    expect(voirCamions(4)).toBe("Voir les 4 camions");
  });
  it("graphique des 7 jours et tableau des sites", () => {
    const panne = (id, jour, site, statut = "en_cours") => ({ id, type: "panne", camion: `AA-${id}`, site, ts: `${jour}T08:00:00Z`, statut });
    const r = rapportMaintenance({
      date: "2026-12-20", moment: "soir", maintenant: Date.parse("2026-12-20T19:00:00Z"),
      entries: [panne("1", "2026-12-20", "Tongon"), panne("2", "2026-12-18", "Tongon", "termine"), panne("3", "2026-12-18", "PFO Soubré"), panne("4", "2026-12-10", "Tongon")],
      flotte: [{ cle: "AA1", site: "Tongon" }, { cle: "AA9", site: "Tongon" }, { cle: "AA3", site: "PFO Soubré" }],
      immo: { liste: [{ immat: "AA-1", site: "Tongon", cause: "Panne", jours: 1 }], aVerifier: [] },
    });
    expect(r.serie).toHaveLength(7);
    expect(r.serie[0].date).toBe("2026-12-14");
    expect(r.serie.map((j) => j.lignes.length)).toEqual([0, 0, 0, 0, 2, 0, 1]);
    expect(serieDuSite(r.serie, "Tongon").map((j) => j.n)).toEqual([0, 0, 0, 0, 1, 0, 1]);
    expect(r.indicateurs.ouvertes.lignes).toHaveLength(3);
    const t = tableauSites(r);
    expect(t[0]).toMatchObject({ site: "Tongon", total: 2, dispo: 1, pct: 50, ouvertes: 2 });
    expect(t[1]).toMatchObject({ site: "PFO Soubré", total: 1, dispo: 1, pct: 100, ouvertes: 1 });
  });
});
