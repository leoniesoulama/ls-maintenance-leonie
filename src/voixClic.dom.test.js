// @vitest-environment happy-dom
import { it, expect, vi } from "vitest";
it("dit le bouton touché pour le personnel de terrain", async () => {
  const dits = [];
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  window.speechSynthesis = { getVoices: () => [{ lang: "fr-FR", localService: true }], speak: (u) => dits.push(u.text), cancel: () => {}, addEventListener: () => {} };
  const m = await import("/home/claude/ls-maintenance/src/voixClic.js");
  m.installerVoixClics();
  document.body.innerHTML = '<button id="b">Pointage <span>›</span></button><button id="c" disabled>Non</button>';
  document.getElementById("b").click();
  expect(dits).toEqual([]); // profil pas encore défini
  m.definirProfilVoix(true);
  document.getElementById("b").click();
  expect(dits.at(-1)).toBe("Vous avez touché : Pointage");
  m.direReussite("✅ Panne déclarée");
  expect(dits.at(-1)).toBe("C'est fait. Panne déclarée");
  localStorage.setItem("ls-voix-clics", "0");
  const n = dits.length; document.getElementById("b").click(); expect(dits.length).toBe(n);
});
