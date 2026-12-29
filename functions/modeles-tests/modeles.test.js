// Modèles de tests en ligne (v606) : chaque modèle doit être accepté tel quel par controlerTest, et ses images exister.
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { MODELES_TESTS, resumeModeles } from "./index.js";
import { nettoyerTest, controlerTest, totalPoints, noteeParRh, MAX_QUESTIONS, questionsPourCandidat, melangerChoix, corrigerAuto } from "../shared/rh/tests-en-ligne.js";

describe("Modèles de tests en ligne", () => {
  for (const [id, m] of Object.entries(MODELES_TESTS)) {
    it(`${id} : complet, 100 points, images présentes, réponses jamais envoyées au candidat`, () => {
      const t = nettoyerTest({ ...m, questions: m.questions.map(({ image, ...x }) => ({ ...x, image: image ? { path: `rh/tests-en-ligne/modeles/${id}/${image.fichier}` } : null })) });
      expect(controlerTest(t)).toBeNull();
      expect(t.questions.length).toBe(m.questions.length);
      expect(t.questions.length).toBeLessThanOrEqual(MAX_QUESTIONS);
      expect(totalPoints(t.questions)).toBe(100);
      expect(new Set(t.questions.map((q) => q.id)).size).toBe(t.questions.length);
      for (const q of m.questions) if (q.image) expect(existsSync(new URL(`./${m.dossier}/${q.image.fichier}`, import.meta.url))).toBe(true);
      // Chaque réponse écrite ou orale a son corrigé ; aucune question à choix sans bonne réponse
      for (const q of t.questions) {
        if (noteeParRh(q)) expect(q.corrige.length).toBeGreaterThan(20);
        else expect(q.bonne).not.toBeNull();
        expect(q.partie).toMatch(/^Partie [A-E] /);
      }
      const vus = questionsPourCandidat(t.questions);
      expect(vus.every((q) => !("bonne" in q) && !("corrige" in q) && !("eliminatoire" in q))).toBe(true);
      expect(t.melanger).toBe(true);
      expect(t.dureeMin).toBe(m.dureeMin);
      // Après mélange, la bonne réponse reste la même phrase
      const mel = melangerChoix(t.questions, () => 0.31);
      mel.forEach((q, i) => { if (!noteeParRh(q)) expect(q.choix[q.bonne]).toBe(t.questions[i].choix[t.questions[i].bonne]); });
      const toutJuste = Object.fromEntries(mel.filter((q) => !noteeParRh(q)).map((q) => [q.id, { choix: q.bonne }]));
      const auto = corrigerAuto(mel, toutJuste);
      expect(auto.points).toBe(auto.max);
    });
  }
  it("le résumé pour la RH ne contient ni questions ni réponses", () => {
    const r = resumeModeles();
    expect(r[0]).toMatchObject({ id: "superviseur_maintenance", nbQuestions: 61, total: 100, dureeMin: 90 });
    expect(r[1]).toMatchObject({ id: "superviseur_operationnel", nbQuestions: 65, total: 100, dureeMin: 90 });
    expect(JSON.stringify(r)).not.toMatch(/bonne|corrige|choix/);
  });
});
