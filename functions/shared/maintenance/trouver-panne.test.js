import { describe, it, expect } from "vitest";
import { trouverPanne } from "./trouver-panne.js";

const E = [
  { id: "a", type: "panne", camion: "AA-123-BB", statut: "termine", ts: "2026-12-01T08:00:00Z" },
  { id: "b", type: "panne", camion: "AA123BB", statut: "en_cours", ts: "2026-12-10T08:00:00Z", ticket_numero: "PAN-2026-12-0007" },
  { id: "c", type: "attente_piece", camion: "AA-123-BB", statut: "en_cours", ts: "2026-12-15T08:00:00Z" },
  { id: "d", type: "panne", camion: "AA-123-BB", statut: "en_cours", ts: "2026-12-12T08:00:00Z", doublon_de: "b" },
  { id: "e", type: "vidange", camion: "AA-123-BB", statut: "termine", ts: "2026-12-16T08:00:00Z" },
  { id: "f", type: "panne", camion: "ZZ-1", statut: "termine", ts: "2026-12-02T08:00:00Z" },
];

describe("trouverPanne", () => {
  it("par identifiant", () => {
    expect(trouverPanne(E, { id: "a", immat: "ZZ-1" }).entree.id).toBe("a");
  });
  it("par numéro de ticket", () => {
    expect(trouverPanne(E, { numero: "PAN-2026-12-0007" }).entree.id).toBe("b");
  });
  it("la panne ouverte du camion passe avant l'attente de pièce, plaque écrite autrement, doublon ignoré", () => {
    const r = trouverPanne(E, { immat: "aa 123 bb" });
    expect(r.entree.id).toBe("b");
    expect(r.recentes.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
  it("aucune panne ouverte : pas de fiche, mais les dernières pannes", () => {
    const r = trouverPanne(E, { immat: "ZZ-1" });
    expect(r.entree).toBe(null);
    expect(r.recentes.map((x) => x.id)).toEqual(["f"]);
  });
  it("identifiant inconnu : retombe sur le camion", () => {
    expect(trouverPanne(E, { id: "inconnu", immat: "AA-123-BB" }).entree.id).toBe("b");
  });
});
