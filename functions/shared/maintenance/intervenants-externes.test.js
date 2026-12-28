import { describe, it, expect } from "vitest";
import { INTERVENANTS_EXTERNES, estIntervenantExterne, tousExternes } from "./intervenants-externes.js";
import { nouveauBon, appliquerAttribution, appliquerRecu } from "./bons-intervention.js";

describe("Intervenants externes (28/12/2026)", () => {
  it("reconnaît les quatre prestataires, quelle que soit l'écriture", () => {
    expect(INTERVENANTS_EXTERNES).toEqual(["Garage Ely", "Atelier Africauto", "Soudeur Silo", "Soudeur Korhogo"]);
    expect(estIntervenantExterne("GARAGE ELY")).toBe(true);
    expect(estIntervenantExterne("soudeur korhogo")).toBe(true);
    expect(estIntervenantExterne("KONE YAYA")).toBe(false);
    expect(tousExternes(["Garage Ely"])).toBe(true);
    expect(tousExternes(["Garage Ely", "KONE YAYA"])).toBe(false);
    expect(tousExternes([])).toBe(false);
  });
  it("un bon confié seulement à un prestataire commence tout de suite, sans « Avoir reçu »", () => {
    const b0 = nouveauBon("e1", { id: "e1", camion: "AA-1", site: "Tongon" }, 1000);
    const b = appliquerAttribution(b0, { par: "LOIC", maintenanciers: ["Atelier Africauto"], dureeMin: 120, at: 5000 });
    expect(b.statut).toBe("en_cours");
    expect(b.recu.externe).toBe(true);
    expect(b.finPrevue).toBe(5000 + 120 * 60000);
    expect(() => appliquerRecu(b, { par: "X" })).toThrow();
  });
  it("avec un maintenancier de LS en plus, il faut toujours « Avoir reçu »", () => {
    const b0 = nouveauBon("e2", { id: "e2", camion: "AA-2" }, 1000);
    const b = appliquerAttribution(b0, { par: "LOIC", maintenanciers: ["Soudeur Silo", "DIANDA DAOUDA"], dureeMin: 60, at: 5000 });
    expect(b.statut).toBe("attribue");
  });
});
