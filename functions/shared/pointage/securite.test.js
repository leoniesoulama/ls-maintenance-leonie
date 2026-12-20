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

describe("freinage (20/12/2026)", async () => {
  const { estFreinage, freinagesARelancer, questionFreinage, messageFreinage } = await import("./securite.js");
  it("un « non » aux freins, à la direction ou aux pneus ouvre le suivi", () => {
    expect(estFreinage({ freins: "non" })).toBe(true);
    expect(estFreinage({ freins: "oui", direction: "non" })).toBe(true);
    expect(estFreinage({ freins: "oui", feux: "non" })).toBe(false);
  });
  it("question une fois par jour, tant que le ticket est ouvert", () => {
    const e = { id: "p1", type: "panne", camion: "aa-1", site: "Tongon", statut: "en_cours", chauffeur_nom: "KONE ALI", freinage: { depuis: Date.UTC(2026, 11, 21, 7), questions: ["2026-12-21"], suivi: [] } };
    expect(freinagesARelancer([e], "2026-12-21")).toHaveLength(0);
    expect(freinagesARelancer([e], "2026-12-22")).toHaveLength(1);
    expect(freinagesARelancer([{ ...e, statut: "termine" }], "2026-12-22")).toHaveLength(0);
    const q = questionFreinage(e, "2026-12-22");
    expect(q.titre).toMatch(/AA-1.*réparé/);
    expect(q.corps).toMatch(/jour 2/);
    expect(messageFreinage({ nom: "KONE ALI", site: "Tongon", vehicule: "AA-1" }).corps).toMatch(/pas bloqué/);
  });
});

describe("direction et pneus suivis comme le freinage (20/12/2026)", async () => {
  const { pointsSuivis, libellePoints, pointsDuTicket, messageFreinage, questionFreinage } = await import("./securite.js");
  it("points suivis et libellés", () => {
    expect(pointsSuivis({ freins: "oui", direction: "non", pneus: "non", feux: "non" })).toEqual(["direction", "pneus"]);
    expect(libellePoints(["freins"])).toBe("Freinage");
    expect(libellePoints(["freins", "direction", "pneus"])).toBe("Freinage, direction et pneus et écrous");
    expect(pointsDuTicket({})).toEqual(["freins"]);
    expect(pointsDuTicket({ points: ["direction"] })).toEqual(["direction"]);
    const m = messageFreinage({ nom: "KONE ALI", vehicule: "AA-1", points: ["direction", "pneus"] });
    expect(m.titre).toMatch(/Direction et pneus et écrous signalés : AA-1/);
    expect(m.corps).toMatch(/direction ne répond pas/);
    expect(questionFreinage({ camion: "aa-1", freinage: { points: ["pneus"] } }, "2026-12-22").titre).toMatch(/^🛑 Pneus et écrous de AA-1/);
  });
});
