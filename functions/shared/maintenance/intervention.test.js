import { describe, it, expect } from "vitest";
import { resumeIntervention, texteIntervention, detailsPanne, maintenanciersPanne, textePieces } from "./intervention.js";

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
  it("ancienne panne fermée par le superviseur : jamais présenté comme réparateur", () => {
    const e = { type: "panne", statut: "termine", closed_at: T, closed_by: "OUATTARA EXEMPLE", resolution_note: "Feux de stop changé", ot_intervenants: ["OUATTARA EXEMPLE"] };
    expect(texteIntervention(e)).toMatchObject({ texte: "Fermée le 20/12/2026 par OUATTARA EXEMPLE · réparateur non indiqué", aCompleter: true });
    expect(maintenanciersPanne(e)).toEqual([]);
    const e2 = { ...e, ot_intervenants: ["KONE ALI"] };
    expect(texteIntervention(e2).texte).toBe("Maintenancier : KONE ALI · Fermée le 20/12/2026 par OUATTARA EXEMPLE");
    const e3 = { ...e, reparateurs: ["KONE ALI"], repare: { reparateurs: ["KONE ALI"], date: T } };
    expect(texteIntervention(e3).texte).toBe("Réparée par KONE ALI le 20/12/2026");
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

describe("Pièces notées à la fermeture (21/12/2026)", () => {
  const details = detailsPanne;
  it("résumé des pièces dans le détail de la panne", () => {
    const e = { type: "panne", statut: "termine", description: "Fuite", pieces_fermeture: { achat: true, pieces: [{ designation: "Joint", qte: 1, nouvelle: "posee", ancienne: "rebut" }] } };
    expect(textePieces(e)).toBe("1 × Joint : posée sur le camion (ancienne pièce : mise au rebut)");
    expect(details(e).find((l) => l.cle === "pieces").valeur).toMatch(/Joint/);
    expect(textePieces({ pieces_fermeture: { achat: false } })).toBe("Aucune pièce achetée ni changée");
    expect(textePieces({})).toBe("");
  });
});
