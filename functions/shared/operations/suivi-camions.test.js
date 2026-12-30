import { describe, it, expect } from "vitest";
import {
  controlerSuiviCamion, nettoyerSuiviCamion, peutConfirmerSuiviCamion, indexSuiviCamions, idSuiviCamion, messagePanneSuivi,
  libelleSuivi, estProblemeSuivi, problemeDe, urgentSuivi,
} from "./suivi-camions.js";

describe("v612 / v623 confirmation du convoi par l'agent de suivi", () => {
  const auj = "2026-12-29";
  it("contrôle la date, le camion et la réponse", () => {
    expect(controlerSuiviCamion({ date: auj, immat: "AA-123-BB01", statut: "complet" }, auj)).toBe("");
    expect(controlerSuiviCamion({ date: "2026-12-30", immat: "X", statut: "complet" }, auj)).toMatch(/à venir/);
    expect(controlerSuiviCamion({ date: "2026-12-10", immat: "X", statut: "complet" }, auj)).toMatch(/7 jours/);
    expect(controlerSuiviCamion({ date: auj, immat: "", statut: "complet" }, auj)).toMatch(/Camion/);
    expect(controlerSuiviCamion({ date: auj, immat: "X1", statut: "" }, auj)).toMatch(/début à la fin/);
  });
  it("un problème demande ce qui s'est passé, le moment, et des précisions pour une panne", () => {
    const base = { date: auj, immat: "X1", statut: "probleme" };
    expect(controlerSuiviCamion(base, auj)).toMatch(/ce qui s'est passé/);
    expect(controlerSuiviCamion({ ...base, probleme: "retard" }, auj)).toMatch(/moment/);
    expect(controlerSuiviCamion({ ...base, probleme: "retard", moment: "Au chargement" }, auj)).toBe("");
    expect(controlerSuiviCamion({ ...base, probleme: "panne", moment: "Au retour" }, auj)).toMatch(/quelques mots/);
    expect(controlerSuiviCamion({ ...base, probleme: "panne", moment: "Au retour", motif: "Freins" }, auj)).toBe("");
    // ancien statut « panne » (v612) toujours accepté
    expect(controlerSuiviCamion({ date: auj, immat: "X1", statut: "panne", motif: "Freins" }, auj)).toBe("");
    const n = nettoyerSuiviCamion({ date: auj, immat: "aa-1", statut: "complet", motif: "rien", moment: "Au retour", probleme: "panne" });
    expect(n).toMatchObject({ immat: "AA-1", statut: "complet", motif: "", moment: "", probleme: "", service: "jour" });
    expect(nettoyerSuiviCamion({ date: auj, immat: "x", statut: "panne", motif: " Pneu ", moment: "Au retour" })).toMatchObject({ statut: "probleme", probleme: "panne", motif: "Pneu", moment: "Au retour" });
    expect(nettoyerSuiviCamion({ date: auj, immat: "x", statut: "probleme", probleme: "detour", moment: "Au chargement", lieu: " Korhogo ", service: "nuit" })).toMatchObject({ lieu: "Korhogo", service: "nuit" });
  });
  it("droits : agents de suivi, Direction, support", () => {
    const cfg = { agentsSuivi: [{ uid: "g" }] };
    expect(peutConfirmerSuiviCamion({ uid: "g" }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "d", roleCaisse: "DG" }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "s", support: true }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "x", roleCaisse: "SUP" }, cfg)).toBe(false);
  });
  it("même camion écrit autrement = même confirmation ; libellés et messages", () => {
    expect(idSuiviCamion(auj, "AA-123-BB01")).toBe(idSuiviCamion(auj, "aa 123 bb01"));
    const m = indexSuiviCamions([{ immat: "AA-123-BB01", statut: "panne" }]);
    expect(estProblemeSuivi(m.get([...m.keys()][0]))).toBe(true);
    expect(problemeDe({ statut: "panne" })).toBe("panne");
    expect(libelleSuivi({ statut: "complet" })).toMatch(/début à la fin/);
    expect(libelleSuivi({ statut: "probleme", probleme: "accident", moment: "Au retour", motif: "Choc", lieu: "Km 12" })).toBe("Accident, au retour : Choc (Km 12)");
    const msg = messagePanneSuivi({ date: auj, immat: "AA-1", site: "Tongon", statut: "probleme", probleme: "panne", motif: "Freins", moment: "Au chargement" }, "Guide");
    expect(msg.titre).toMatch(/🚨 Panne pendant le convoi : AA-1/);
    expect(msg.corps).toMatch(/29\/12\/2026 : Panne, au chargement : Freins/);
    expect(urgentSuivi({ statut: "probleme", probleme: "retard" })).toBe(false);
    expect(urgentSuivi({ statut: "probleme", probleme: "accident" })).toBe(true);
  });
});
