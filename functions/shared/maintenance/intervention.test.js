import { describe, it, expect } from "vitest";
import { resumeIntervention, texteIntervention, detailsPanne, maintenanciersPanne } from "./intervention.js";

const T = Date.UTC(2026, 11, 20, 10, 0);
describe("Qui est intervenu sur une panne (21/12/2026)", () => {
  it("panne ouverte sans personne : signalée", () => {
    const r = texteIntervention({ type: "panne", statut: "en_cours" });
    expect(r).toMatchObject({ texte: "Aucun maintenancier affecté", aucun: true });
  });
  it("panne ouverte affectée : nom sans le rôle", () => {
    expect(texteIntervention({ type: "panne", statut: "en_cours", ot_intervenants: ["KONE ALI (Mécanicien)"] }).texte).toBe("Maintenancier : KONE ALI");
  });
  it("panne fermée : ceux qui ont réparé et la date définitive", () => {
    const e = { type: "panne", statut: "termine", closed_at: T, ot_intervenants: ["KONE ALI", "DIARRA SEKOU"],
      repare: { reparateurs: ["DIARRA SEKOU"], date: T, complete: true, note: "Durite changée" } };
    expect(texteIntervention(e).texte).toBe("Réparée par DIARRA SEKOU le 20/12/2026");
    expect(maintenanciersPanne(e)).toEqual(["DIARRA SEKOU", "KONE ALI"]);
    expect(detailsPanne(e).find((l) => l.cle === "travaux")).toMatchObject({ libelle: "Travaux réalisés", valeur: "Durite changée" });
  });
  it("ancienne panne fermée sans fiche de réparation : note et auteur de la fermeture", () => {
    const e = { type: "panne", statut: "termine", closed_at: T, closed_by: "BAMBA YAO (Mécanicien)", resolution_note: "Réglé", ot_intervenants: ["BAMBA YAO"] };
    expect(texteIntervention(e).texte).toBe("Réparée par BAMBA YAO le 20/12/2026");
    expect(resumeIntervention(e).repare.note).toBe("Réglé");
  });
  it("réparation partielle : reste à faire, pas de doublon de noms", () => {
    const e = { type: "panne", statut: "en_cours", ot_intervenants: ["KONE ALI"], description: "Fuite d'huile",
      diag_systeme: "Moteur", diag_composant: "Joint", reparations_partielles: [{ date: T, reparateurs: ["ALI KONE"], note: "Joint provisoire", reste: "Changer le joint" }] };
    expect(texteIntervention(e).texte).toBe("Réparation partielle le 20/12/2026 · ALI KONE");
    const d = detailsPanne(e);
    expect(d.map((l) => l.cle)).toEqual(["constat", "diagnostic", "travaux", "reste"]);
    expect(d[1].valeur).toBe("Moteur › Joint");
  });
});
