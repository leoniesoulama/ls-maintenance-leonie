import { describe, it, expect } from "vitest";
import { camion3D, pelle3D, cadre, projeter, teinte } from "./geometrie3d.js";
import { SYSTEMES } from "../../functions/shared/maintenance/etats.js";

describe("images 3D de la déclaration de panne (v564)", () => {
  for (const [nom, d] of [["camion", camion3D()], ["pelle", pelle3D()]]) {
    it(`${nom} : chaque repère montre un vrai système, dessiné sur le véhicule`, () => {
      for (const sys of Object.keys(d.reperes)) {
        expect(SYSTEMES[sys], sys).toBeTruthy();
        expect(d.faces.some((f) => f.sys === sys), sys).toBe(true);
      }
    });
    it(`${nom} : toutes les pièces touchables portent un système connu, les chemins sont valables`, () => {
      for (const f of d.faces) {
        expect(f.d).toMatch(/^M-?\d/);
        expect(f.d).not.toMatch(/NaN/);
        if (f.sys) expect(SYSTEMES[f.sys], f.sys).toBeTruthy();
      }
    });
    it(`${nom} : le cadre contient les repères`, () => {
      const c = cadre(d);
      for (const r of Object.values(d.reperes)) {
        const [x, y] = projeter(r.p);
        expect(x + r.dx).toBeGreaterThan(c.x0); expect(x + r.dx).toBeLessThan(c.x0 + c.l);
        expect(y + r.dy).toBeGreaterThan(c.y0); expect(y + r.dy).toBeLessThan(c.y0 + c.h);
      }
    });
  }
  it("le camion montre les parties d'un camion, la pelle celles d'un engin", () => {
    expect(Object.keys(camion3D().reperes)).toEqual(expect.arrayContaining(["moteur", "freinage", "pneumatiques", "direction", "hydraulique"]));
    expect(Object.keys(pelle3D().reperes)).toContain("equipement");
    expect(Object.keys(pelle3D().reperes)).not.toContain("pneumatiques");
  });
  it("ombrage : plus clair au-dessus, jamais hors des couleurs", () => {
    expect(teinte("#808080", 1)).toBe("rgb(128,128,128)");
    expect(teinte("#FFFFFF", 1.2)).toBe("rgb(255,255,255)");
  });
});
