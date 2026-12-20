import { describe, it, expect } from "vitest";
import { securiteConcernee, nettoyerReponsesSecurite, pointsNon, resumeSecurite, syntheseSecurite, messageAlerteGrave, TOUTES_QUESTIONS } from "./securite.js";

const tout = (r = "oui", o = {}) => ({ ...Object.fromEntries(TOUTES_QUESTIONS.map((q) => [q.cle, r])), ...o });

describe("sécurité avant départ", () => {
  it("posée chaque jour avec camion, sur site, à partir du 21/12", () => {
    expect(securiteConcernee({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-21" })).toBe(true);
    expect(securiteConcernee({ situation: "sans_camion", site: "Tongon", date: "2026-12-21" })).toBe(false);
    expect(securiteConcernee({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-20" })).toBe(false);
    expect(securiteConcernee({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-21", second: true })).toBe(false);
    expect(securiteConcernee({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-21", passe: true })).toBe(false);
  });
  it("toutes les réponses exigées ; « pas concerné » seulement pour le chargement", () => {
    expect(nettoyerReponsesSecurite({ reponses: { repos: "oui" } }).erreur).toMatch(/Il manque 14/);
    expect(nettoyerReponsesSecurite({ reponses: tout("nc") }).erreur).toMatch(/Il manque 14/);
    expect(nettoyerReponsesSecurite({ reponses: tout("oui", { chargement: "nc" }), note: " ok " }).v).toMatchObject({ note: "ok" });
  });
  it("points graves séparés des autres", () => {
    const r = tout("oui", { alcool: "non", freins: "non", extincteur: "non" });
    const p = pointsNon(r);
    expect(p.graves.map((x) => x.cle)).toEqual(["alcool", "freins"]);
    expect(p.autres.map((x) => x.cle)).toEqual(["extincteur"]);
    expect(resumeSecurite(r)).toEqual({ ok: false, graves: ["alcool", "freins"], autres: ["extincteur"], camion: true });
    expect(resumeSecurite(tout("oui", { repos: "non" })).camion).toBe(false);
    expect(messageAlerteGrave({ nom: "YAO", site: "Tongon", vehicule: "AA-1", graves: p.graves }).corps).toMatch(/pas bloqué/);
  });
  it("synthèse du jour", () => {
    const s = syntheseSecurite([{ site: "Tongon", reponses: tout("oui", { freins: "non" }) }, { site: "Tongon", reponses: tout("oui", { feux: "non" }) }, { site: "Gabiadji", reponses: tout("oui") }]);
    expect(s).toMatchObject({ reponses: 3, graves: 1, avecNon: 2 });
    expect(s.parSite.Tongon).toEqual({ reponses: 2, graves: 1, autres: 1 });
    expect(s.parQuestion.freins).toBe(1);
  });
});
