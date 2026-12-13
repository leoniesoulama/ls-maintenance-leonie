import { describe, it, expect } from "vitest";
import { positionMenu } from "./MenuFlottant.jsx";

const ecran = { largeur: 1280, hauteur: 720 };
const case_ = (top, left = 400, width = 500, h = 44) => ({ top, bottom: top + h, left, right: left + width, width });

describe("positionMenu (v411)", () => {
  it("s'ouvre sous la case quand il y a la place, à la hauteur disponible", () => {
    const p = positionMenu(case_(100), ecran);
    expect(p.versLeHaut).toBe(false);
    expect(p.top).toBe(150);
    expect(p.maxHeight).toBe(560); // 720 - 144 - 14 = 562, plafonné à 560
  });
  it("se centre sur l'écran quand il n'y a de place ni dessous ni dessus (fenêtre au milieu d'un portable)", () => {
    const p = positionMenu(case_(315), ecran);
    expect(p.centre).toBe(true);
    expect(p.maxHeight).toBe(560);
    expect(p.top).toBe(80);
  });
  it("s'ouvre au-dessus quand la case est en bas de l'écran (cas de la fenêtre Affecter du personnel)", () => {
    const p = positionMenu(case_(600), ecran);
    expect(p.versLeHaut).toBe(true);
    expect(p.maxHeight).toBe(560);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(600);
  });
  it("reste dans l'écran sur un téléphone et prend au moins la largeur minimale", () => {
    const p = positionMenu(case_(200, 250, 100), { largeur: 375, hauteur: 667, largeurMin: 256 });
    expect(p.width).toBe(256);
    expect(p.left + p.width).toBeLessThanOrEqual(375 - 8);
    expect(p.left).toBeGreaterThanOrEqual(8);
  });
  it("garde une hauteur minimale de 150 px même sans place", () => {
    const p = positionMenu(case_(300, 10, 200, 44), { largeur: 375, hauteur: 400 });
    expect(p.maxHeight).toBeGreaterThanOrEqual(150);
  });
});
