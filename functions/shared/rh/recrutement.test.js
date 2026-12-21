// Recrutement v538 : n° de CNI, recherche, notes des tests, tests vierges (noms fictifs)
import { describe, it, expect } from "vitest";
import {
  normaliserCni, cniValide, cniMasquee, nettoyerCandidature, controlerCandidature, candidatCorrespond, autresCandidatures,
  nettoyerEvaluation, controlerEvaluation, noteSur20, moyenneCandidat, texteNote, nettoyerTestVierge, controlerTestVierge,
} from "./recrutement.js";

describe("n° de CNI", () => {
  it("normalisé (majuscules, sans espaces ni tirets), masqué dans les listes", () => {
    expect(normaliserCni(" ci-0012 3456.78 ")).toBe("CI0012345678");
    expect(cniValide("12")).toBe(false);
    expect(cniValide("CI00123")).toBe(true);
    expect(cniMasquee("CI0012345678")).toBe("…5678");
    expect(cniMasquee("")).toBe("");
  });
  it("obligatoire pour une nouvelle candidature", () => {
    const c = nettoyerCandidature({ posteId: "p", nom: "Kone Paul", recuLe: "2026-12-20" });
    expect(controlerCandidature(c, { aujourdhui: "2026-12-21" })).toMatch(/CNI/);
    expect(controlerCandidature({ ...c, cni: normaliserCni("CI 0012 3456 78") }, { aujourdhui: "2026-12-21" })).toBeNull();
  });
});

describe("recherche d'un candidat", () => {
  const c = { id: "a", nom: "KONE PAUL", cni: "CI0012345678", telephone: "0700000001", poste: "Chauffeur", site: "Tongon" };
  it("par nom (mots dans n'importe quel ordre, sans accents), par CNI entière ou en partie, par téléphone", () => {
    expect(candidatCorrespond(c, "paul koné")).toBe(true);
    expect(candidatCorrespond(c, "CI 0012 3456 78")).toBe(true);
    expect(candidatCorrespond(c, "5678")).toBe(true);
    expect(candidatCorrespond(c, "0000001")).toBe(true);
    expect(candidatCorrespond(c, "tongon chauffeur")).toBe(true);
    expect(candidatCorrespond(c, "yao")).toBe(false);
    expect(candidatCorrespond(c, "")).toBe(true);
  });
  it("même CNI = même personne (autres candidatures)", () => {
    const toutes = [c, { id: "b", nom: "PAUL KONE", cni: "CI0012345678" }, { id: "x", nom: "YAO MARC", cni: "CI0099887766" }];
    expect(autresCandidatures(c, toutes).map((x) => x.id)).toEqual(["b"]);
    expect(autresCandidatures({ id: "z", cni: "" }, toutes)).toEqual([]);
  });
});

describe("notes", () => {
  it("contrôles : type, date, note entre 0 et le barème", () => {
    expect(controlerEvaluation(nettoyerEvaluation({ date: "2026-12-20", note: "12" }))).toMatch(/type/);
    expect(controlerEvaluation(nettoyerEvaluation({ type: "test_ecrit", note: "12" }))).toMatch(/date/);
    expect(controlerEvaluation(nettoyerEvaluation({ type: "test_ecrit", date: "2026-12-20" }))).toMatch(/note/);
    expect(controlerEvaluation(nettoyerEvaluation({ type: "test_ecrit", date: "2026-12-20", note: "11", sur: "10" }))).toMatch(/entre 0 et 10/);
    expect(controlerEvaluation(nettoyerEvaluation({ type: "entretien", date: "2026-12-22", note: "11" }), { aujourdhui: "2026-12-21" })).toMatch(/futur/);
    const e = nettoyerEvaluation({ type: "test_ecrit", date: "2026-12-20", note: "13,5" });
    expect(e).toMatchObject({ note: 13.5, sur: 20 });
    expect(controlerEvaluation(e)).toBeNull();
    expect(texteNote(e)).toBe("13,5/20");
  });
  it("moyenne sur 20, notes annulées non comptées", () => {
    expect(noteSur20({ note: 8, sur: 10 })).toBe(16);
    expect(moyenneCandidat({ evaluations: [{ note: 12, sur: 20 }, { note: 8, sur: 10 }, { note: 0, sur: 20, annulee: true }] })).toBe(14);
    expect(moyenneCandidat({})).toBeNull();
  });
});

describe("tests vierges", () => {
  it("nom, fichier rangé dans rh/tests/, format accepté", () => {
    const ok = nettoyerTestVierge({ titre: "Test écrit", fichier: { path: "rh/tests/1.pdf", nom: "t.pdf", type: "application/pdf" } });
    expect(controlerTestVierge(ok)).toBeNull();
    expect(controlerTestVierge(nettoyerTestVierge({ titre: "Te", fichier: ok.fichier }))).toMatch(/nom/);
    expect(controlerTestVierge(nettoyerTestVierge({ titre: "Test écrit" }))).toMatch(/fichier/);
    expect(controlerTestVierge(nettoyerTestVierge({ titre: "Test écrit", fichier: { path: "rh/tests/1.exe", type: "application/x-msdownload" } }))).toMatch(/Formats/);
    expect(controlerTestVierge(nettoyerTestVierge({ titre: "Test écrit", fichier: { path: "rh/dossiers/X/1.pdf", type: "application/pdf" } }))).toMatch(/refusé/);
    expect(nettoyerTestVierge({ titre: "Test", categorie: "inconnue" }).categorie).toBe("autre");
  });
});
