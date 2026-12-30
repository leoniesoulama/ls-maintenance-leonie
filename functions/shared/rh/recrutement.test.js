// Recrutement v538 : n° de CNI, recherche, notes des tests, tests vierges (noms fictifs)
import { describe, it, expect } from "vitest";
import {
  normaliserCni, cniValide, cniMasquee, nettoyerCandidature, controlerCandidature, candidatCorrespond, autresCandidatures,
  nettoyerEvaluation, controlerEvaluation, noteSur100, moyenneCandidat, deciderCandidature, dateRecrutementManquante, STATUTS_CANDIDATURE, texteNote, nettoyerTestVierge, controlerTestVierge,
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
    expect(controlerCandidature({ ...c, cni: normaliserCni("CI 0012 3456 78") }, { aujourdhui: "2026-12-21" })).toMatch(/téléphone/);
    expect(controlerCandidature({ ...c, cni: normaliserCni("CI 0012 3456 78"), telephone: "07123" }, { aujourdhui: "2026-12-21" })).toMatch(/téléphone/);
    expect(controlerCandidature({ ...c, cni: normaliserCni("CI 0012 3456 78"), telephone: "0700000001" }, { aujourdhui: "2026-12-21" })).toBeNull();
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
    expect(e).toMatchObject({ note: 13.5, sur: 100 });
    expect(controlerEvaluation(e)).toBeNull();
    expect(texteNote(e)).toBe("13,5/100");
    expect(controlerEvaluation(nettoyerEvaluation({ type: "test_ecrit", date: "2026-12-20", note: "101" }))).toMatch(/entre 0 et 100/);
  });
  it("moyenne sur 100 (v539), anciennes notes sur 20 converties, notes annulées non comptées", () => {
    expect(noteSur100({ note: 8, sur: 10 })).toBe(80);
    expect(noteSur100({ note: 14, sur: 20 })).toBe(70);
    expect(moyenneCandidat({ evaluations: [{ note: 60, sur: 100 }, { note: 8, sur: 10 }, { note: 0, sur: 100, annulee: true }] })).toBe(70);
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

describe("recrutée, retenue pour plus tard (v539)", () => {
  const c = { statut: "entretien", recuLe: "2026-12-01" };
  it("recrutée avec ou sans date ; date contrôlée", () => {
    expect(STATUTS_CANDIDATURE.embauchee).toBe("Recrutée");
    expect(deciderCandidature(c, "embauchee")).toEqual({ statut: "embauchee" });
    expect(deciderCandidature(c, "embauchee", "", { dateRecrutement: "2026-12-28", aujourdhui: "2026-12-21" })).toEqual({ statut: "embauchee" });
    expect(deciderCandidature(c, "embauchee", "", { dateRecrutement: "2026-11-20" }).erreur).toMatch(/avant la réception/);
    expect(deciderCandidature(c, "embauchee", "", { dateRecrutement: "2027-06-01", aujourdhui: "2026-12-21" }).erreur).toMatch(/90 jours/);
    expect(dateRecrutementManquante({ statut: "embauchee" })).toBe(true);
    expect(dateRecrutementManquante({ statut: "embauchee", recrutement: { date: "2026-12-28" } })).toBe(false);
  });
  it("retenue pour plus tard, puis recrutée ; recrutement annulé avec motif", () => {
    expect(deciderCandidature(c, "reserve")).toEqual({ statut: "reserve" });
    expect(deciderCandidature({ statut: "reserve" }, "embauchee")).toEqual({ statut: "embauchee" });
    expect(deciderCandidature({ statut: "embauchee" }, "entretien").erreur).toMatch(/déjà recrutée/);
    expect(deciderCandidature({ statut: "embauchee" }, "reserve").erreur).toMatch(/pourquoi/);
    expect(deciderCandidature({ statut: "embauchee" }, "reserve", "Ne s'est pas présenté")).toEqual({ statut: "reserve" });
    expect(deciderCandidature({ statut: "refusee" }, "reserve").erreur).toMatch(/close/);
  });
});
