import { describe, it, expect } from "vitest";
import { bornesRapport, datePeriodeVoisine, flotteIntegrale, syntheseRapport, lignesExportRapport, SANS_SITE } from "./index.js";

describe("bornes des rapports", () => {
  it("jour, semaine du lundi au dimanche, mois civil ; jamais après aujourd'hui", () => {
    expect(bornesRapport("jour", "2026-12-15", "2026-12-16").jours).toEqual(["2026-12-15"]);
    const s = bornesRapport("semaine", "2026-12-16", "2026-12-16");
    expect([s.debut, s.fin, s.jours.length, s.enCours]).toEqual(["2026-12-14", "2026-12-20", 3, true]);
    const m = bornesRapport("mois", "2026-11-10", "2026-12-16");
    expect([m.debut, m.fin, m.jours.length, m.libelle]).toEqual(["2026-11-01", "2026-11-30", 30, "novembre 2026"]);
    expect(bornesRapport("jour", "2027-01-01", "2026-12-16").date).toBe("2026-12-16");
    expect(datePeriodeVoisine("mois", "2026-12-16", -1)).toBe("2026-11-01");
  });
});

describe("synthèse : camions vs flotte intégrale, salariés sur site", () => {
  const registre = [
    { id: "AA-1", compteur: "km", famille: "BENNES" }, { id: "BB-2", compteur: "km", famille: "BENNES", alias: ["WW-2"] },
    { id: "CC-3", compteur: "h", famille: "CHANTIER" }, { id: "DD-4", compteur: "km", famille: "BENNES" },
    { id: "RE-5", compteur: "km", retire: { at: 1 } }, { id: "AT-6", compteur: null, famille: "ATTELAGES" },
  ];
  const parc = [{ immat: "AA-1", site: "Tongon" }, { immat: "BB-2", site: "Tongon" }, { immat: "CC-3", site: "PFO Soubré" }];
  const flotte = flotteIntegrale(registre, parc);
  it("flotte intégrale : en service, hors attelages, site de la Maintenance ou « Sans site »", () => {
    expect(flotte.map((e) => [e.nom, e.site, e.type])).toEqual([["AA-1", "Tongon", "Camion"], ["BB-2", "Tongon", "Camion"], ["CC-3", "PFO Soubré", "Engin"], ["DD-4", SANS_SITE, "Camion"]]);
  });
  it("chaque engin et chaque salarié une fois par jour ; jours cumulés ; flotte du site", () => {
    const v = (nom, site, etat = "travail") => ({ nom, site, etat });
    const p = (cle, site, travail = true) => ({ cle, nom: cle, site, travail, fonction: "CHAUFFEUR" });
    const parJour = {
      "2026-12-14": { vehicules: [v("AA-1", "Tongon"), v("WW-2", "Tongon"), v("AA-1", "Tongon"), v("CC-3", "PFO Soubré", "immobilise")], personnes: [p("A", "Tongon"), p("B", "Tongon", false)] },
      "2026-12-15": { vehicules: [v("AA-1", "Tongon"), v("CC-3", "Tongon"), v("ST-9", "Tongon")], personnes: [p("A", "Tongon"), p("C", "PFO Soubré")] },
    };
    const r = syntheseRapport({ jours: ["2026-12-14", "2026-12-15"], parJour, flotte, effectif: 10 });
    expect(r.ensemble).toMatchObject({ flotte: 4, camionsTravail: 3, horsFlotte: 1, tauxCamions: 75, joursCamion: 5, joursPossibles: 8, salariesSurSite: 3, salariesTravail: 2, joursPersonne: 3, effectif: 10 });
    const t = r.sites.find((s) => s.site === "Tongon");
    expect(t).toMatchObject({ flotte: 2, camionsTravail: 4, deLaFlotte: 2, venusAilleurs: 2, tauxCamions: 100, salariesSurSite: 2, salariesTravail: 1 });
    expect(r.sites.find((s) => s.site === "PFO Soubré")).toMatchObject({ flotte: 1, camionsTravail: 0, tauxCamions: 0, salariesTravail: 1 });
    expect(r.sites.at(-1).site).toBe(SANS_SITE);
    expect(r.details["PFO Soubré"].inactifs[0]).toMatchObject({ nom: "CC-3", travailleAilleurs: "Tongon" });
    expect(r.serie).toEqual([{ date: "2026-12-14", camions: 2, salariesTravail: 1, salariesSurSite: 2 }, { date: "2026-12-15", camions: 3, salariesTravail: 2, salariesSurSite: 2 }]);
    expect(lignesExportRapport(r, { periode: "semaine", libelle: "x" }).length).toBeGreaterThan(8);
  });
});
