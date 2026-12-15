import { describe, it, expect } from "vitest";
import { listeImmobilisations, immobilisationsPointage, texteImmobilisations, joursDepuis } from "./immobilisations.js";

const soirPanne = { journee: { reponse: "panne", motif: "Moteur", empeche: true, complete: false, panne: true } };
describe("Camions immobilisés (15/12/2026)", () => {
  it("compte les jours, début compris", () => {
    expect(joursDepuis("2026-12-15", "2026-12-15")).toBe(1);
    expect(joursDepuis("2026-12-11", "2026-12-15")).toBe(5);
  });
  it("pointage : panne du soir, puis matin « Camion en panne » sur le dernier camion conduit", () => {
    const jours = [
      { cle: "u:a", nom: "KONE", date: "2026-12-12", etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, soir: soirPanne },
      { cle: "u:a", nom: "KONE", date: "2026-12-13", etat: "declaree", site: "Tongon", situation: "sans_camion", details: { motif: "Camion en panne" } },
      { cle: "u:b", nom: "BAMBA", date: "2026-12-12", etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "BB-2" }, soir: soirPanne },
      { cle: "u:b", nom: "BAMBA", date: "2026-12-14", etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "BB-2" } },
      { cle: "u:c", nom: "COULIBALY", date: "2026-12-14", etat: "retournee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "CC-3" }, soir: soirPanne },
    ];
    const m = immobilisationsPointage(jours);
    expect([...m.keys()]).toEqual(["AA1"]);
    expect(m.get("AA1")).toMatchObject({ depuis: "2026-12-12", cause: "Camion en panne (déclaré au pointage du matin)", chauffeur: "KONE" });
  });
  it("réunit Maintenance et pointage, un camion une fois, plus ancien d'abord", () => {
    const parc = [
      { cle: "AA1", immat: "AA-1", site: "Tongon", etat: "panne", motif: "Boîte de vitesses", episode: { debut: Date.parse("2026-12-13T08:00:00Z") } },
      { cle: "DD4", immat: "DD-4", site: "Fonondara/Boundiali", etat: "attente_piece", motif: "Pompe", depuis: Date.parse("2026-12-01T08:00:00Z") },
      { cle: "EE5", immat: "EE-5", site: "Tongon", etat: "operationnel" },
      { cle: "FF6", immat: "FF-6", site: "Tongon", etat: "panne", retire: true },
    ];
    const jours = [{ cle: "u:a", nom: "KONE", date: "2026-12-12", etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, soir: soirPanne }];
    const l = listeImmobilisations({ parc, jours, aujourdhui: "2026-12-15" });
    expect(l.map((x) => [x.immat, x.jours, x.sources.join("+")])).toEqual([["DD-4", 15, "maintenance"], ["AA-1", 4, "maintenance+pointage"]]);
    expect(l[1].cause).toBe("Boîte de vitesses");
    expect(texteImmobilisations(l)).toContain("AA-1 (Tongon) : 4 j · Boîte de vitesses");
    expect(texteImmobilisations([])).toBe("Aucun camion immobilisé.");
  });
});

describe("états de la Maintenance à vérifier (15/12/2026)", () => {
  it("un camion en panne à la Maintenance mais pointé au travail ensuite n'est plus compté", async () => {
    const { analyseImmobilisations } = await import("./immobilisations.js");
    const parc = [
      { cle: "AA609JV01", immat: "AA-609-JV01", site: "Tongon", etat: "panne", motif: "Pneu usé", episode: { debut: Date.parse("2026-10-18T08:00:00Z") } },
      { cle: "AA410JT01", immat: "AA-410-JT01", site: "Tongon", etat: "arret", motif: "Accidenté", episode: { debut: Date.parse("2026-10-19T08:00:00Z") } },
    ];
    const jours = [
      { date: "2026-12-14", etat: "validee", situation: "en_fonction_camion", nom: "KONE A", cle: "n:KONE A", site: "Tongon", details: { vehicule: "AA-609-JV01" } },
    ];
    const r = analyseImmobilisations({ parc, jours, aujourdhui: "2026-12-15" });
    expect(r.liste.map((x) => x.immat)).toEqual(["AA-410-JT01"]);
    expect(r.aVerifier).toHaveLength(1);
    expect(r.aVerifier[0]).toMatchObject({ immat: "AA-609-JV01", dernierTravail: "2026-12-14", chauffeur: "KONE A" });
  });
  it("une panne déclarée au pointage après le travail garde le camion immobilisé", async () => {
    const { analyseImmobilisations } = await import("./immobilisations.js");
    const parc = [{ cle: "AA1", immat: "AA-1", site: "Tongon", etat: "panne", motif: "Moteur", episode: { debut: Date.parse("2026-12-01T08:00:00Z") } }];
    const jours = [
      { date: "2026-12-10", etat: "validee", situation: "en_fonction_camion", nom: "X", cle: "n:X", details: { vehicule: "AA-1" } },
      { date: "2026-12-12", etat: "validee", situation: "en_fonction_camion", nom: "X", cle: "n:X", details: { vehicule: "AA-1" }, soir: { journee: { reponse: "panne", complete: false, empeche: true, motif: "Moteur" } } },
    ];
    const r = analyseImmobilisations({ parc, jours, aujourdhui: "2026-12-15" });
    expect(r.liste.map((x) => x.immat)).toEqual(["AA-1"]);
    expect(r.aVerifier).toHaveLength(0);
  });
});
