import { describe, it, expect } from "vitest";
import { classementCoursiers, messagesCoursiers, classementChauffeurs, messagesChauffeurs, kilometrageJuste, joursRestants } from "./classements.js";

const J = "2026-12-16";
describe("classement des coursiers", () => {
  const coursiers = [{ uid: "a", nom: "AKA PAUL" }, { uid: "b", nom: "BEDI JEAN" }, { uid: "c", nom: "COFFI LUC" }];
  const faite = (uid, date) => ({ statut: "faite", coursier: { uid }, fini: { date } });
  it("compte les courses faites du mois, félicite le premier et prévient les autres", () => {
    const courses = [faite("a", "2026-12-02"), faite("a", "2026-12-15"), faite("b", "2026-12-10"), faite("b", "2026-11-30"), { statut: "echec", coursier: { uid: "b" }, fini: { date: "2026-12-10" } }];
    const cl = classementCoursiers(courses, coursiers, J);
    expect(cl.map((l) => [l.uid, l.courses, l.rang])).toEqual([["a", 2, 1], ["b", 1, 2]]);
    const m = messagesCoursiers(cl, J);
    expect(m[0].corps).toMatch(/prime/);
    expect(m[1].corps).toMatch(/Malheureusement.*le premier en a 2.*15 jours/);
    expect(m.find((x) => x.uid === "c")).toBeUndefined(); // aucune course : pas classé
  });
  it("égalité en tête : tous félicités", () => {
    const cl = classementCoursiers([faite("a", "2026-12-03"), faite("b", "2026-12-04")], coursiers, J);
    expect(messagesCoursiers(cl, J).every((x) => /égalité/.test(x.corps))).toBe(true);
  });
  it("personne : aucun message", () => expect(messagesCoursiers(classementCoursiers([], coursiers, J), J)).toEqual([]));
  it("jours restants", () => expect(joursRestants("2026-12-31")).toBe(0));
});

describe("classement des chauffeurs par site", () => {
  const j = (nom, date, site, extra = {}) => ({ nom, uid: nom[0], date, site, situation: "en_fonction_camion", etat: "validee", fonction: "CHAUFFEUR", details: { compteur: 1000 }, soir: { compteurFin: 1100 }, ...extra });
  it("kilométrage juste : matin et soir cohérents, jamais corrigé", () => {
    expect(kilometrageJuste(j("A", J, "Tongon"))).toBe(true);
    expect(kilometrageJuste(j("A", J, "Tongon", { soir: {} }))).toBe(false);
    expect(kilometrageJuste(j("A", J, "Tongon", { correctionsCompteur: [{}] }))).toBe(false);
    expect(kilometrageJuste(j("A", J, "Tongon", { soir: { compteurFin: 900 } }))).toBe(false);
  });
  it("premier de chaque site, pannes déclarées comptées, siège exclu", () => {
    const journees = [j("ALPHA X", "2026-12-01", "Tongon"), j("ALPHA X", "2026-12-02", "Tongon"), j("BETA Y", "2026-12-01", "Tongon", { soir: {} }),
      j("BETA Y", "2026-12-02", "Tongon", { soir: {} }), j("GAMMA Z", "2026-12-02", "PFO Soubré"), j("DELTA W", "2026-12-02", "Siège LS"),
      j("ALPHA X", "2026-12-03", "Tongon", { etat: "retournee" })];
    const pannes = [{ origine: "pointage", declarant: { nom: "Y BETA" }, ts: Date.parse("2026-12-05T08:00:00Z") },
      { origine: "maintenance", signalements: [{ origine: "pointage", par: { nom: "BETA Y" }, at: Date.parse("2026-12-06T08:00:00Z") }] },
      { origine: "pointage", declarant: { nom: "BETA Y" }, ts: Date.parse("2026-12-06T08:00:00Z"), doublon_de: "x" }];
    const cl = classementChauffeurs({ journees, pannes, estChauffeur: (x) => /CHAUFF/.test(x.fonction), jour: J });
    expect(Object.keys(cl).sort()).toEqual(["PFO Soubré", "Tongon"]);
    expect(cl.Tongon.map((l) => [l.nom, l.score, l.rang])).toEqual([["ALPHA X", 4, 1], ["BETA Y", 4, 1]]);
    expect(cl.Tongon[1].pannes).toBe(2);
    const m = messagesChauffeurs("Tongon", cl.Tongon, J);
    expect(m).toHaveLength(2);
    expect(m.every((x) => /prime/.test(x.corps))).toBe(true);
  });
  it("les autres du site sont prévenus", () => {
    const journees = [j("ALPHA X", "2026-12-01", "Tongon"), j("BETA Y", "2026-12-01", "Tongon", { soir: {} })];
    const cl = classementChauffeurs({ journees, jour: J });
    const m = messagesChauffeurs("Tongon", cl.Tongon, J);
    expect(m.find((x) => x.uid === "B").corps).toMatch(/Malheureusement.*1 points?, le premier en a 2/);
  });
});

describe("comportement au volant dans le classement (19/12/2026)", () => {
  const j = (nom, date) => ({ nom, uid: nom[0], date, site: "Tongon", situation: "en_fonction_camion", etat: "validee", fonction: "CHAUFFEUR", details: { compteur: 1000 }, soir: { compteurFin: 1100 } });
  const obs = (nom, appreciation, at, extra = {}) => ({ type: "comportement", at: Date.parse(at), comportement: { conducteur: nom, appreciation }, ...extra });
  it("à améliorer −1, à risque −2, danger −3, bon 0 ; annulées et autres mois ignorées ; noms dans le désordre", () => {
    const journees = [j("ALPHA X", "2026-12-01"), j("ALPHA X", "2026-12-02"), j("BETA Y", "2026-12-01"), j("BETA Y", "2026-12-02")];
    const observations = [obs("X ALPHA", "risque", "2026-12-03T10:00:00Z"), obs("ALPHA X", "bon", "2026-12-04T10:00:00Z"),
      obs("ALPHA X", "danger", "2026-12-05T10:00:00Z", { annule: { motif: "erreur" } }), obs("ALPHA X", "danger", "2026-11-28T10:00:00Z"),
      obs("BETA Y", "ameliorer", "2026-12-06T10:00:00Z")];
    const cl = classementChauffeurs({ journees, observations, jour: J });
    expect(cl.Tongon.map((l) => [l.nom, l.score, l.comportement, l.rang])).toEqual([["BETA Y", 3, -1, 1], ["ALPHA X", 2, -2, 2]]);
    const m = messagesChauffeurs("Tongon", cl.Tongon, J);
    expect(m.find((x) => x.uid === "A").corps).toMatch(/-2 points pour le comportement au volant.*sans téléphone/);
    expect(m.find((x) => x.uid === "B").corps).toMatch(/-1 point pour le comportement/);
  });
});
