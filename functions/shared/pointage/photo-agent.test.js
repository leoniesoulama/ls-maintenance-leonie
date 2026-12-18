import { describe, it, expect } from "vitest";
import { photoAgentExigee, photoDeLaPersonne, DEBUT_PHOTO_AGENT } from "./index.js";

describe("photo de l'agent au pointage (18/12/2026)", () => {
  it("exigée à partir du 19/12/2026 pour toute situation avec photo, siège et superviseurs compris", () => {
    expect(DEBUT_PHOTO_AGENT).toBe("2026-12-19");
    for (const situation of ["en_fonction_camion", "sans_camion", "repos", "demi_journee", "mixte", "mission", "autre"]) {
      expect(photoAgentExigee({ situation, date: "2026-12-19" })).toBe(true);
    }
    expect(photoAgentExigee({ situation: "sans_camion", date: "2026-12-18" })).toBe(false);
  });
  it("pas pour malade ni congé, ni pour un jour passé, ni pour le second service", () => {
    expect(photoAgentExigee({ situation: "malade", date: "2026-12-20" })).toBe(false);
    expect(photoAgentExigee({ situation: "conge", date: "2026-12-20" })).toBe(false);
    expect(photoAgentExigee({ situation: "repos", date: "2026-12-20", passe: true })).toBe(false);
    expect(photoAgentExigee({ situation: "en_fonction_camion", date: "2026-12-20", second: true })).toBe(false);
    expect(photoAgentExigee({ situation: "", date: "2026-12-20" })).toBe(false);
  });
  it("photo de la personne : celle de l'agent, ou à Tongon celle du pointage autonome", () => {
    expect(photoDeLaPersonne({ photoAgent: { url: "a" }, photo: { url: "c" } }).url).toBe("a");
    expect(photoDeLaPersonne({ autonome: { auto: true }, photo: { url: "t" } }).url).toBe("t");
    expect(photoDeLaPersonne({ photo: { url: "compteur" } })).toBe(null);
  });
});
