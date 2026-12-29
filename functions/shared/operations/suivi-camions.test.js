import { describe, it, expect } from "vitest";
import { controlerSuiviCamion, nettoyerSuiviCamion, peutConfirmerSuiviCamion, indexSuiviCamions, idSuiviCamion, messagePanneSuivi } from "./suivi-camions.js";

describe("v612 confirmation des camions par l'agent de suivi", () => {
  const auj = "2026-12-29";
  it("contrôle la date, le camion et le choix", () => {
    expect(controlerSuiviCamion({ date: auj, immat: "AA-123-BB01", statut: "complet" }, auj)).toBe("");
    expect(controlerSuiviCamion({ date: "2026-12-30", immat: "X", statut: "complet" }, auj)).toMatch(/à venir/);
    expect(controlerSuiviCamion({ date: "2026-12-10", immat: "X", statut: "complet" }, auj)).toMatch(/7 jours/);
    expect(controlerSuiviCamion({ date: auj, immat: "", statut: "complet" }, auj)).toMatch(/Camion/);
    expect(controlerSuiviCamion({ date: auj, immat: "X1", statut: "" }, auj)).toMatch(/100 %/);
  });
  it("une panne demande ce qui est tombé en panne", () => {
    expect(controlerSuiviCamion({ date: auj, immat: "X1", statut: "panne", motif: "" }, auj)).toMatch(/quelques mots/);
    expect(controlerSuiviCamion({ date: auj, immat: "X1", statut: "panne", motif: "Freins" }, auj)).toBe("");
    const n = nettoyerSuiviCamion({ date: auj, immat: "aa-1", statut: "complet", motif: "rien", moment: "Pendant le travail" });
    expect(n).toMatchObject({ immat: "AA-1", statut: "complet", motif: "", moment: "" });
    expect(nettoyerSuiviCamion({ date: auj, immat: "x", statut: "panne", motif: " Pneu ", moment: "Pendant le travail" })).toMatchObject({ motif: "Pneu", moment: "Pendant le travail" });
  });
  it("droits : agents de suivi, Direction, support", () => {
    const cfg = { agentsSuivi: [{ uid: "g" }] };
    expect(peutConfirmerSuiviCamion({ uid: "g" }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "d", roleCaisse: "DG" }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "s", support: true }, cfg)).toBe(true);
    expect(peutConfirmerSuiviCamion({ uid: "x", roleCaisse: "SUP" }, cfg)).toBe(false);
  });
  it("même camion écrit autrement = même confirmation", () => {
    expect(idSuiviCamion(auj, "AA-123-BB01")).toBe(idSuiviCamion(auj, "aa 123 bb01"));
    const m = indexSuiviCamions([{ immat: "AA-123-BB01", statut: "panne" }]);
    expect(m.get([...m.keys()][0]).statut).toBe("panne");
    expect(messagePanneSuivi({ date: auj, immat: "AA-1", site: "Tongon", motif: "Freins", moment: "Pendant le travail" }, "Guide").corps).toMatch(/29\/12\/2026, pendant le travail : Freins/);
  });
});
