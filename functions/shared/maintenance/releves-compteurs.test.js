import { describe, it, expect } from "vitest";
import { relevesDeLaJournee, relevesDeLaSaisie, compacter, deplier, syntheseReleves, decouperPeriode, controlerPeriode,
  filtrerReleves, lignesExportReleves, totauxReleves, trierReleves } from "./releves-compteurs.js";

const j = (x) => ({ date: "2026-12-20", nom: "CHAUFFEUR A", site: "Tongon", etat: "validee", situation: "en_fonction_camion", ...x });

describe("relevés des compteurs (km et heures)", () => {
  it("une journée pointée donne départ, fin et parcouru", () => {
    const r = relevesDeLaJournee(j({ details: { vehicule: "aa-1-bb", compteur: "1000", unite: "km" }, soir: { compteurFin: 1180 } }));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ vehicule: "AA-1-BB", depart: 1000, fin: 1180, parcouru: 180, etat: "Confirmé", service: "Jour", source: "pointage" });
  });
  it("fin non pointée : départ seul ; retournée : rien ; incohérent signalé", () => {
    expect(relevesDeLaJournee(j({ details: { vehicule: "X", compteur: 50 } }))[0]).toMatchObject({ depart: 50, fin: null, parcouru: null });
    expect(relevesDeLaJournee(j({ etat: "retournee", details: { vehicule: "X", compteur: 50 } }))).toHaveLength(0);
    expect(relevesDeLaJournee(j({ details: { vehicule: "X", compteur: 500 }, soir: { compteurFin: 100 } }))[0].incoherent).toMatch(/inférieure/);
    expect(relevesDeLaJournee(j({ details: { vehicule: "X", compteur: 100, unite: "h" }, soir: { compteurFin: 160 } }))[0].incoherent).toMatch(/24 h/);
  });
  it("changement de camion et second service", () => {
    const r = relevesDeLaJournee(j({ service: "nuit", details: { vehicule: "A", compteur: 10 }, soir: { compteurFin: 300, changement: { vehicule: "B", compteurRemise: 60, compteurPrise: 200 } },
      second: { service: "jour", details: { vehicule: "C", compteur: 5, unite: "h" }, soir: { compteurFin: 9 } } }));
    expect(r.map((x) => [x.vehicule, x.parcouru, x.service, x.changement])).toEqual([["A", 50, "Nuit", false], ["B", 100, "Nuit", true], ["C", 4, "Jour", false]]);
  });
  it("saisie de la Maintenance : km et heures", () => {
    const r = relevesDeLaSaisie({ camion: "e1", km: "1 200", heures: 300, type: "vidange", maintenancier: "M", site: "S" }, Date.parse("2026-12-19T09:00:00Z"));
    expect(r.map((x) => [x.unite, x.releve, x.date])).toEqual([["km", 1200, "2026-12-19"], ["h", 300, "2026-12-19"]]);
  });
  it("compacter / déplier", () => {
    const a = relevesDeLaJournee(j({ details: { vehicule: "A", compteur: 1 }, soir: { compteurFin: 2 } }))[0];
    expect(deplier(compacter(a))).toMatchObject({ vehicule: "A", depart: 1, fin: 2, parcouru: 1, cle: "A", changement: false });
  });
  it("synthèse par engin, alias ramené au registre", () => {
    const rows = [
      ...relevesDeLaJournee(j({ date: "2026-12-01", details: { vehicule: "LS-001", compteur: 100 }, soir: { compteurFin: 200 } })),
      ...relevesDeLaJournee(j({ date: "2026-12-02", nom: "B", details: { vehicule: "AA-9", compteur: 200 }, soir: { compteurFin: 260 } })),
      ...relevesDeLaSaisie({ camion: "AA9", km: 300 }, Date.parse("2026-12-03T10:00:00Z")),
    ];
    const s = syntheseReleves(rows, [{ id: "AA-9", alias: ["LS-001"], marque: "HOWO" }]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ engin: "AA-9", marque: "HOWO", parcouru: 160, journees: 2, chauffeurs: 2, ecart: 200, moyenne: 80 });
    expect(s[0].premier).toEqual({ date: "2026-12-01", v: 100 });
    expect(s[0].dernier).toEqual({ date: "2026-12-03", v: 300 });
    expect(totauxReleves(s, rows)).toMatchObject({ engins: 1, releves: 3, km: 160, heures: 0 });
  });
  it("période : découpage et contrôle", () => {
    expect(decouperPeriode("2026-10-01", "2026-12-15")).toEqual([["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-12-01"], ["2026-12-02", "2026-12-15"]]);
    expect(controlerPeriode("2026-12-10", "2026-12-01", "2026-12-22")).toMatch(/après/);
    expect(controlerPeriode("2026-01-01", "2026-12-22", "2026-12-22")).toMatch(/186/);
    expect(controlerPeriode("2026-12-01", "2026-12-22", "2026-12-22")).toBe("");
  });
  it("filtre et export", () => {
    const rows = trierReleves([
      ...relevesDeLaJournee(j({ details: { vehicule: "AA-1", compteur: 1 }, soir: { compteurFin: 5 } })),
      ...relevesDeLaJournee(j({ site: "Bouna", nom: "KOUAME", details: { vehicule: "BB-2", compteur: 1 } })),
    ]);
    expect(filtrerReleves(rows, { site: "Bouna" })).toHaveLength(1);
    expect(filtrerReleves(rows, { recherche: "kouame" })).toHaveLength(1);
    expect(filtrerReleves(rows, { recherche: "aa1" })).toHaveLength(1);
    const l = lignesExportReleves({ rows, synthese: syntheseReleves(rows), du: "2026-12-20", au: "2026-12-20" });
    expect(l[0][0]).toMatch(/Relevés/);
    expect(l.at(-1)).toContain("Fin de journée non pointée");
  });
});
