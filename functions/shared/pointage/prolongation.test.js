import { describe, it, expect } from "vitest";
import {
  indexRotations, auDelaDeLaRotation, enRepos, reposMinimum, trajetsApresProlongations, alertesFinRotation, clePersonne, prolongeLe, controlerProlongation, finsDeRotation, texteProlongation,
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

describe("départ en repos annulé par la prolongation (19/12/2026, cas de OUATTARA Oula)", () => {
  const N = "OUATTARA OULA IDRISSA";
  const at = (d, h = 10) => Date.parse(`${d}T${String(h).padStart(2, "0")}:00:00Z`);
  const repos = { cle: clePersonne(N), nom: N, sens: "repos", at: at("2026-12-16"), date: "2026-12-16", num: "LS-2612-100" };
  const jours = serie(N, "2026-12-05", 14, { site: "Tongon" });
  it("sans prolongation : en repos, nouvelle rotation le 17", () => {
    const x = indexRotations(jours, [repos]).get(clePersonne(N));
    expect(enRepos(x, at("2026-12-18"))).toBeTruthy();
    expect(reposMinimum(x, "2026-12-18", at("2026-12-18")).bloque).toBe(true);
  });
  it("avec la prolongation : le départ ne compte plus, le 17 et le 18 sont couverts", () => {
    const p = prolong(N, "2026-12-23", { debut: "2026-12-17", at: at("2026-12-18", 19) });
    const x = indexRotations(jours, [repos], [p]).get(clePersonne(N));
    expect(enRepos(x, at("2026-12-19"))).toBe(null);
    expect(reposMinimum(x, "2026-12-19", at("2026-12-19")).bloque).toBe(false);
    expect(x.prolongations[0].debutEffectif).toBe("2026-12-16");
    expect(prolongeLe(x, "2026-12-17")).toBe(true);
    expect(prolongeLe(x, "2026-12-18")).toBe(true);
    expect(auDelaDeLaRotation({ ...x, presences: new Set([...x.presences, "2026-12-17", "2026-12-18"]) }, "2026-12-18")).toBe(false);
  });
  it("une remontée payée après coup n'est pas touchée, un ancien repos d'avant la dernière remontée non plus", () => {
    const ancien = { ...repos, at: at("2026-11-20"), date: "2026-11-20" };
    const remontee = { ...repos, sens: "remontee", at: at("2026-11-30"), date: "2026-11-30" };
    const p = prolong(N, "2026-12-23", { at: at("2026-12-18", 19) });
    const l = trajetsApresProlongations([ancien, remontee, repos], [p]);
    expect(l.map((t) => t.date)).toEqual(["2026-11-20", "2026-11-30"]);
  });
});
