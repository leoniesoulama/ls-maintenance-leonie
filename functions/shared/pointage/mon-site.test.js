import { describe, it, expect } from "vitest";
import { vueMonSite, sitePrevu, aPointeLe } from "./mon-site.js";
import { indexPlanning, clePlanning } from "../planning/index.js";

const D = "2026-12-13";
const index = indexPlanning([
  { nom: "KONE ALI", site: "Tongon" },
  { nom: "BAMBA SEYDOU", site: "Fonondara/Boundiali" },
  { nom: "TRAORE OUMAR", site: "Tongon" },
  { nom: "SORO PAUL", site: "Tongon" },
  { nom: "YAO JEAN", site: "" },
]);
const cases = new Map([[clePlanning("BAMBA SEYDOU"), { [D]: { c: "J", s: "Tongon", src: "drive" } }]]);
const participants = ["KONE ALI", "BAMBA SEYDOU", "TRAORE OUMAR", "SORO PAUL", "YAO JEAN", "DIARRA MOUSSA"].map((nom) => ({ cle: `n:${nom}`, nom }));
const affectations = [{ type: "personne", nom: "MOUSSA DIARRA", contexte: "Tongon", statut: "actif" }];

describe("Mon site du Pointage (13/12/2026)", () => {
  it("site prévu : case du planning, sinon entrée RH, sinon Opérations ; une case du pointage ne compte pas", () => {
    expect(sitePrevu({ nom: "BAMBA SEYDOU", date: D, index, cases })).toEqual({ site: "Tongon", source: "Planning du Drive" });
    expect(sitePrevu({ nom: "KONE ALI", date: D, index, cases })).toEqual({ site: "Tongon", source: "Entrée RH" });
    expect(sitePrevu({ nom: "DIARRA MOUSSA", date: D, index, cases, affectations })).toEqual({ site: "Tongon", source: "Opérations" });
    const c2 = new Map([[clePlanning("KONE ALI"), { [D]: { c: "J", s: "Olodio", src: "pointage" } }]]);
    expect(sitePrevu({ nom: "KONE ALI", date: D, index, cases: c2 }).site).toBe("Tongon");
    expect(sitePrevu({ nom: "YAO JEAN", date: D, index, cases })).toBe(null);
  });
  it("pointés ici, à pointer, pointés ailleurs, congés", () => {
    const jours = [
      { cle: "n:KONE ALI", nom: "KONE ALI", site: "Tongon", situation: "en_fonction_camion", etat: "validee" },
      { cle: "n:TRAORE OUMAR", nom: "TRAORE OUMAR", site: "Olodio", situation: "repos", etat: "declaree" },
      { cle: "n:YAO JEAN", nom: "YAO JEAN", site: "Tongon", situation: "sans_camion", etat: "declaree" },
      { cle: "n:INCONNU X", nom: "INCONNU X", site: "Tongon", situation: "repos", etat: "declaree" },
      { cle: "n:SORO PAUL", nom: "SORO PAUL", etat: "non_renseignee" },
    ];
    const v = vueMonSite({ site: "Tongon", date: D, participants, jours, index, cases, affectations, enConge: ["n:DIARRA MOUSSA"] });
    expect(v.pointes.map((m) => m.nom)).toEqual(["INCONNU X", "YAO JEAN", "KONE ALI"]);
    expect(v.aPointer.map((m) => m.nom)).toEqual(["BAMBA SEYDOU", "SORO PAUL"]);
    expect(v.ailleurs.map((m) => m.nom)).toEqual(["TRAORE OUMAR"]);
    expect(v.conges.map((m) => m.nom)).toEqual(["DIARRA MOUSSA"]);
    expect(v.chiffres).toEqual({ attendus: 6, pointes: 3, confirmes: 1, aConfirmer: 2, manquants: 2, ailleurs: 1 });
    expect(aPointeLe({ situation: "repos", etat: "retournee" })).toBe(true);
  });
});
