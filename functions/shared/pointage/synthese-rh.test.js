import { describe, it, expect } from "vitest";
import { syntheseJourRH, categorieJournee, comptesJour } from "./synthese-rh.js";

const date = "2026-12-14";
const participants = [
  { cle: "n:A", nom: "AKA PAUL" }, { cle: "n:B", nom: "BAMBA ALI" }, { cle: "n:C", nom: "COULIBALY SEKOU" },
  { cle: "n:D", nom: "DIARRA ZIE" }, { cle: "n:E", nom: "KONE YAYA" },
];
const jours = [
  { cle: "n:A", nom: "AKA PAUL", date, situation: "en_fonction_camion", site: "Tongon", etat: "validee", details: { vehicule: "1791LR01" } },
  { cle: "n:B", nom: "BAMBA ALI", date, situation: "repos", site: "PFO Soubré", etat: "declaree" },
  { cle: "n:C", nom: "COULIBALY SEKOU", date, situation: "sans_camion", site: "Tongon", etat: "retournee" },
  { cle: "n:Z", nom: "YAO HORS LISTE", date, situation: "demi_journee", site: "Gabiadji", etat: "validee" },
];

describe("Situation du jour pour la RH", () => {
  it("au travail, repos, congé RH, pas encore pointé ; site du pointage ou site prévu", () => {
    const r = syntheseJourRH({ date, participants, jours, enConge: ["n:D"], affectations: [{ type: "personne", nom: "KONE YAYA", contexte: "Fonondara/Boundiali" }] });
    const par = Object.fromEntries(r.lignes.map((l) => [l.cle, l]));
    expect(par["n:A"]).toMatchObject({ categorie: "travail", site: "Tongon", vehicule: "1791LR01" });
    expect(par["n:B"]).toMatchObject({ categorie: "repos", etat: "declaree" });
    expect(par["n:C"]).toMatchObject({ categorie: "travail" });
    expect(par["n:D"]).toMatchObject({ categorie: "conge", site: "Site non connu" });
    expect(par["n:E"]).toMatchObject({ categorie: "nonPointe", site: "Fonondara/Boundiali", prevu: "Opérations" });
    expect(par["n:Z"]).toMatchObject({ categorie: "travail", site: "Gabiadji" });
    expect(r.compte).toMatchObject({ travail: 3, repos: 1, conge: 1, nonPointe: 1, total: 6 });
    expect(r.parSite.Tongon).toMatchObject({ travail: 2, total: 2 });
    expect(r.sites.at(-1)).toBe("Site non connu");
  });
  it("catégories et comptes par site", () => {
    expect(categorieJournee({ situation: "malade" })).toBe("malade");
    expect(categorieJournee({ situation: "mission" })).toBe("autre");
    expect(comptesJour([{ site: "X", categorie: "repos" }]).compte.repos).toBe(1);
  });
});

describe("Rotation de la RH (15/12/2026)", async () => {
  const { joursTravaillesRH, avecJoursTravailles, classerParJours } = await import("./synthese-rh.js");
  it("compte les jours travaillés sur la période, une fois par jour, mots du nom dans n'importe quel ordre", () => {
    const jours = [
      { cle: "u:a", nom: "KONE ALI", date: "2026-12-10", situation: "en_fonction_camion", etat: "validee" },
      { cle: "n:ALI KONE", nom: "ALI KONE", date: "2026-12-10", situation: "sans_camion", etat: "declaree" },
      { cle: "u:a", nom: "KONE ALI", date: "2026-12-11", situation: "demi_journee", etat: "validee" },
      { cle: "u:a", nom: "KONE ALI", date: "2026-12-12", situation: "repos", etat: "validee" },
      { cle: "u:a", nom: "KONE ALI", date: "2026-12-13", situation: "mission", etat: "retournee" },
      { cle: "u:b", nom: "BAMBA", date: "2026-12-12", situation: "mission", etat: "validee" },
      { cle: "u:b", nom: "BAMBA", date: "2026-11-01", situation: "mission", etat: "validee" },
    ];
    const m = joursTravaillesRH(jours, "2026-11-16", "2026-12-15");
    const l = avecJoursTravailles([{ cle: "u:a", nom: "KONE ALI" }, { cle: "x", nom: "ALI KONE" }, { cle: "u:b", nom: "BAMBA" }, { cle: "z", nom: "SANS" }], m);
    expect(l.map((x) => x.jours30)).toEqual([1.5, 1.5, 1, 0]);
    expect(classerParJours(l, "plus").map((x) => x.nom)).toEqual(["ALI KONE", "KONE ALI", "BAMBA", "SANS"]);
    expect(classerParJours(l, "moins")[0].nom).toBe("SANS");
  });
});

describe("sur le site = pointé sur le site (16/12/2026)", async () => {
  const { syntheseJourRH } = await import("./synthese-rh.js");
  it("au travail, en repos, malade : sur le site ; congé, mission, pas pointé : non", () => {
    const participants = ["A", "B", "C", "D", "E", "F"].map((n) => ({ cle: `n:${n}`, nom: n }));
    const jours = [
      { cle: "n:A", nom: "A", date: "2026-12-16", etat: "validee", site: "Tongon", situation: "sans_camion" },
      { cle: "n:B", nom: "B", date: "2026-12-16", etat: "declaree", site: "Tongon", situation: "repos" },
      { cle: "n:C", nom: "C", date: "2026-12-16", etat: "validee", site: "Tongon", situation: "malade" },
      { cle: "n:D", nom: "D", date: "2026-12-16", etat: "validee", site: "Tongon", situation: "conge" },
      { cle: "n:E", nom: "E", date: "2026-12-16", etat: "validee", site: "Tongon", situation: "mission" },
    ];
    const r = syntheseJourRH({ participants, jours, date: "2026-12-16" });
    expect(r.lignes.filter((l) => l.surPlace).map((l) => l.nom)).toEqual(["A", "B", "C"]);
    expect(r.lignes.find((l) => l.nom === "F").surPlace).toBeFalsy();
  });
});
