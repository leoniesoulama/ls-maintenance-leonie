import { describe, it, expect } from "vitest";
import {
  indexRotations, auDelaDeLaRotation, alertesFinRotation, clePersonne, prolongeLe, controlerProlongation, finsDeRotation, texteProlongation,
} from "./rotation.js";

const plus = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const jour = (nom, date, o = {}) => ({ nom, date, cle: `n:${nom}`, etat: "validee", situation: "en_fonction_camion", site: "PFO Soubré", fonction: "CHAUFFEUR", ...o });
const serie = (nom, du, n, o = {}) => Array.from({ length: n }, (_, i) => jour(nom, plus(du, i), o));
const prolong = (nom, jusquau, o = {}) => ({ cle: clePersonne(nom), nom, jusquau, debut: "2026-12-16", motif: "Reste jusqu'au 23", par: { nom: "RH" }, at: 1, ...o });

describe("prolongation de la rotation par la RH (18/12/2026)", () => {
  it("la fin de rotation ne coupe plus la ration jusqu'à la date fixée", () => {
    const jours = serie("OUATTARA OULA", "2026-12-16", 20);
    const sans = indexRotations(jours, []).get(clePersonne("OUATTARA OULA"));
    expect(auDelaDeLaRotation(sans, "2026-12-30")).toBe(true); // 15e jour
    const avec = indexRotations(jours, [], [prolong("OUATTARA OULA", "2027-01-02")]).get(clePersonne("OUATTARA OULA"));
    expect(auDelaDeLaRotation(avec, "2026-12-30")).toBe(false);
    expect(auDelaDeLaRotation(avec, "2027-01-02")).toBe(false);
    expect(auDelaDeLaRotation(avec, "2027-01-03")).toBe(true); // après la prolongation
  });
  it("une prolongation annulée ne compte pas", () => {
    const x = indexRotations(serie("A B", "2026-12-16", 20), [], [prolong("A B", "2027-01-02", { annule: true })]).get("A B");
    expect(prolongeLe(x, "2026-12-30")).toBe(false);
    expect(auDelaDeLaRotation(x, "2026-12-30")).toBe(true);
  });
  it("pas d'alerte de fin de rotation pendant la prolongation", () => {
    const jours = serie("A B", "2026-12-16", 11);
    const opt = { estChauffeur: () => true, maintenant: Date.parse("2026-12-26T10:00:00Z") };
    expect(alertesFinRotation(indexRotations(jours, []), "2026-12-26", opt).length).toBe(1);
    expect(alertesFinRotation(indexRotations(jours, [], [prolong("A B", "2027-01-02")]), "2026-12-26", opt).length).toBe(0);
  });
  it("liste des fins de rotation pour la RH, avec la prolongation", () => {
    const jours = [...serie("A B", "2026-12-16", 12), ...serie("C D", "2026-12-20", 3)];
    const l = finsDeRotation(indexRotations(jours, [], [prolong("A B", "2027-01-02")]), "2026-12-27", { maintenant: Date.parse("2026-12-27T10:00:00Z") });
    expect(l.map((x) => x.nom)).toEqual(["A B"]);
    expect(l[0].prolongation.jusquau).toBe("2027-01-02");
  });
  it("contrôles : date à venir, 21 jours au plus, motif", () => {
    const a = "2026-12-18";
    expect(controlerProlongation({ nom: "A", jusquau: "2026-12-23", motif: "Transport annulé", aujourdhui: a })).toBe("");
    expect(controlerProlongation({ nom: "A", jusquau: "2026-12-17", motif: "Transport annulé", aujourdhui: a })).toMatch(/passée/);
    expect(controlerProlongation({ nom: "A", jusquau: "2027-01-20", motif: "Transport annulé", aujourdhui: a })).toMatch(/21 jours/);
    expect(controlerProlongation({ nom: "A", jusquau: "2026-12-23", motif: "", aujourdhui: a })).toMatch(/motif/);
    expect(texteProlongation(prolong("A B", "2026-12-23")).corps).toMatch(/23\/12\/2026/);
  });
});
