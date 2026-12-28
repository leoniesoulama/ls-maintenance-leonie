import { describe, it, expect } from "vitest";
import {
  nettoyerTest, controlerTest, questionsPourCandidat, corrigerAuto, nettoyerReponses, noteSur100Passage, nettoyerNotesEcrits,
  nettoyerCandidat, controlerCandidat, nettoyerGps, finSeance, seanceOuverte, enRetard, normaliserCode, nouveauCode,
  analyserFluidite, texteFluidite, typeAudio, ecritsANoter,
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
  it("v596 : question orale, notée par la RH, durée de réponse bornée", () => {
    const t = nettoyerTest({ titre: "Test oral", questions: [{ type: "oral", texte: "Présentez-vous", points: 4, dureeOral: 999, choix: ["x"], bonne: 0 }, { type: "qcm", texte: "Q ?", choix: ["a", "b"], bonne: 0 }] });
    expect(t.questions[0]).toMatchObject({ type: "oral", choix: [], bonne: null, dureeOral: 180 });
    expect(controlerTest(t)).toBeNull();
    expect(questionsPourCandidat(t.questions)[0]).toMatchObject({ type: "oral", dureeOral: 180 });
    const id = t.questions[0].id;
    expect(nettoyerReponses(t.questions, { [id]: { texte: "triche" } })).toEqual({});
    const auto = corrigerAuto(t.questions, { [t.questions[1].id]: { choix: 0 } });
    expect(auto).toMatchObject({ points: 1, max: 1 });
    expect(noteSur100Passage(t.questions, auto, {})).toBeNull();
    expect(noteSur100Passage(t.questions, auto, nettoyerNotesEcrits(t.questions, { [id]: "3" }))).toBe(80);
    expect(ecritsANoter({ questions: t.questions, ecrits: {} })).toBe(1);
  });
  it("v596 : mesure des hésitations d'après le volume du micro", () => {
    const parole = (n) => Array(n).fill(40), silence = (n) => Array(n).fill(2);
    // Commence tout de suite, parle 10 s sans longue pause
    const f = analyserFluidite([...silence(5), ...parole(60), ...silence(5), ...parole(40)], { reflexion: 3200 });
    expect(f).toMatchObject({ niveau: "fluide", delaiDebut: 500, pauses: 0, reflexion: 3200 });
    expect(f.dureeParole).toBe(10000);
    // Met 5 s avant de parler, deux pauses de 2 s
    const h = analyserFluidite([...silence(50), ...parole(30), ...silence(20), ...parole(30), ...silence(20), ...parole(30)]);
    expect(h).toMatchObject({ niveau: "hesitations", delaiDebut: 5000, pauses: 2, plusLonguePause: 2000 });
    // Beaucoup de silences
    const b = analyserFluidite([...parole(20), ...silence(60), ...parole(20), ...silence(40), ...parole(20)]);
    expect(b.niveau).toBe("beaucoup");
    expect(analyserFluidite(silence(100)).niveau).toBe("rien");
    expect(analyserFluidite([]).niveau).toBe("rien");
    // Bruit de fond fort : le seuil suit le bruit
    const bruit = analyserFluidite([...Array(30).fill(20), ...Array(50).fill(70), ...Array(30).fill(20)]);
    expect(bruit).toMatchObject({ niveau: "fluide", delaiDebut: 3000 });
    expect(texteFluidite(h)).toMatch(/après 5 s.*2 pauses de plus de 1,5 s/);
    expect(typeAudio("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(typeAudio("video/mp4")).toBeNull();
  });
});

describe("v606 : mélange, parties, éliminatoires", async () => {
  const { melangerChoix, resultatsParPartie, eliminatoiresFausses, nettoyerTest } = await import("./tests-en-ligne.js");
  const qs = nettoyerTest({ titre: "Test", melanger: true, guideRh: "Seuil 70", questions: [
    { id: "a", type: "qcm", texte: "Q1", choix: ["x", "y", "z"], bonne: 2, partie: "Partie A", eliminatoire: true, points: 2 },
    { id: "b", type: "qcm", texte: "Q2", choix: ["x", "y"], bonne: 0, partie: "Partie A" },
    { id: "c", type: "ecrit", texte: "Q3", points: 4, partie: "Partie B", corrige: "Attendu", eliminatoire: true },
  ] });
  it("nettoyerTest garde partie, corrigé, mélange et guide ; pas d'éliminatoire sur un écrit", () => {
    expect(qs).toMatchObject({ melanger: true, guideRh: "Seuil 70" });
    expect(qs.questions[0]).toMatchObject({ partie: "Partie A", eliminatoire: true });
    expect(qs.questions[2]).toMatchObject({ corrige: "Attendu", eliminatoire: false });
  });
  it("melangerChoix change l'ordre mais garde la bonne réponse", () => {
    const m = melangerChoix(qs.questions, () => 0);
    expect(m[0].choix).not.toEqual(qs.questions[0].choix);
    expect(m[0].choix[m[0].bonne]).toBe("z");
    expect(m[2]).toBe(qs.questions[2]);
  });
  it("résultat par partie et éliminatoires fausses", () => {
    const auto = { points: 1, max: 3, detail: { a: false, b: true } };
    expect(resultatsParPartie(qs.questions, auto, {})).toEqual([
      { partie: "Partie A", points: 1, max: 3, aNoter: 0, pourcent: 33 },
      { partie: "Partie B", points: 0, max: 4, aNoter: 1, pourcent: 0 },
    ]);
    expect(resultatsParPartie(qs.questions, auto, { c: 3 })[1]).toMatchObject({ points: 3, aNoter: 0, pourcent: 75 });
    expect(eliminatoiresFausses(qs.questions, auto).map((q) => q.id)).toEqual(["a"]);
    expect(eliminatoiresFausses(qs.questions, null)).toEqual([]);
  });
});
