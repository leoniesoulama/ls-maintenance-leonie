import { describe, it, expect } from "vitest";
import {
  nettoyerTest, controlerTest, questionsPourCandidat, corrigerAuto, nettoyerReponses, noteSur100Passage, nettoyerNotesEcrits,
  nettoyerCandidat, controlerCandidat, nettoyerGps, finSeance, seanceOuverte, enRetard, normaliserCode, nouveauCode,
} from "./tests-en-ligne.js";

const Q = [
  { id: "a", type: "qcm", texte: "Vitesse maximale en ville ?", choix: ["30", "50", "90"], bonne: 1, points: 2 },
  { id: "b", type: "image", texte: "Ce panneau ?", choix: ["Stop", "Céder"], bonne: 0, image: { path: "rh/tests-en-ligne/p.jpg" }, points: 1 },
  { id: "c", type: "ecrit", texte: "Que faire en cas de crevaison ?", points: 5 },
];

describe("tests en ligne", () => {
  it("contrôle du test : image obligatoire pour un test visuel, bonne réponse exigée", () => {
    expect(controlerTest(nettoyerTest({ titre: "Test", questions: Q }))).toBeNull();
    expect(controlerTest(nettoyerTest({ titre: "Test", questions: [{ ...Q[1], image: null }] }))).toMatch(/image/);
    expect(controlerTest(nettoyerTest({ titre: "Test", questions: [{ ...Q[0], bonne: null }] }))).toMatch(/bonne réponse/);
    expect(controlerTest(nettoyerTest({ titre: "Test", questions: [{ ...Q[1], image: { path: "photos/x.jpg" } }] }))).toMatch(/refusée/);
    expect(nettoyerTest({ dureeMin: 999 }).dureeMin).toBe(180);
  });
  it("le candidat ne reçoit jamais la bonne réponse", () => {
    const v = questionsPourCandidat(Q, { b: "https://lien" });
    expect(v.every((q) => !("bonne" in q))).toBe(true);
    expect(v[1].image).toBe("https://lien");
  });
  it("correction automatique, puis note sur 100 quand l'écrit est noté", () => {
    const r = nettoyerReponses(Q, { a: { choix: 1 }, b: { choix: 1 }, c: { texte: "  Je m'arrête  " }, z: { choix: 0 } });
    expect(r).toEqual({ a: { choix: 1 }, b: { choix: 1 }, c: { texte: "Je m'arrête" } });
    const auto = corrigerAuto(Q, r);
    expect(auto).toMatchObject({ points: 2, max: 3, detail: { a: true, b: false } });
    expect(noteSur100Passage(Q, auto, {})).toBeNull();
    const ec = nettoyerNotesEcrits(Q, { c: "4,5", a: 9 });
    expect(ec).toEqual({ c: 4.5 });
    expect(noteSur100Passage(Q, auto, ec)).toBe(81.25);
    expect(nettoyerNotesEcrits(Q, { c: 12 })).toEqual({ c: 5 });
  });
  it("identité, position, code et séance", () => {
    expect(controlerCandidat(nettoyerCandidat({ nom: "kone", cni: "CI123456", telephone: "0701020304" }))).toMatch(/prénoms/);
    expect(controlerCandidat(nettoyerCandidat({ nom: "kone paul", cni: "C1", telephone: "0701020304" }))).toMatch(/pièce d'identité/);
    expect(controlerCandidat(nettoyerCandidat({ nom: "kone paul", cni: "CI 1234 56", telephone: "07 01 02 03 04" }))).toBeNull();
    expect(nettoyerGps({ lat: 0, lng: 0 })).toBeNull();
    expect(nettoyerGps({ lat: 5.36, lng: -3.99, precision: 12.4 })).toEqual({ lat: 5.36, lng: -3.99, precision: 12 });
    expect(normaliserCode("12 34-56")).toBe("123456");
    expect(nouveauCode(() => 0)).toBe("100000");
    const t = Date.UTC(2026, 11, 27, 10, 0);
    expect(finSeance(t)).toBe(Date.UTC(2026, 11, 27, 23, 59, 59));
    expect(finSeance(t, 2)).toBe(t + 7200000);
    expect(seanceOuverte({ ouverte: true, expire: t + 1 }, t)).toBe(true);
    expect(seanceOuverte({ ouverte: false, expire: t + 1 }, t)).toBe(false);
    expect(enRetard({ finPrevue: t }, t + 60000)).toBe(false);
    expect(enRetard({ finPrevue: t }, t + 180000)).toBe(true);
  });
});
