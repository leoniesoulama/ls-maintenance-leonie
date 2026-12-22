import { describe, it, expect } from "vitest";
import { camion3D, pelle3D, planPneus3D, cadre, projeter, teinte } from "./geometrie3d.js";
import { schemaPneus, PNEU_CONFIGS } from "../../functions/shared/maintenance/schema-pneus.js";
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

  it("plan des pneus : chaque position du schéma a son pneu en 3D et son étiquette, sans chemin invalide", () => {
    for (const configs of [["8x4"], ["6x4", "R3"], ["4x2"]]) {
      const schema = schemaPneus(configs);
      const plan = planPneus3D(schema);
      const codes = schema.tires.map((t) => t.code);
      expect(plan.etiquettes.map((e) => e.code).sort()).toEqual([...codes].sort());
      for (const c of codes) expect(plan.faces.some((f) => f.pneu === c), c).toBe(true);
      for (const f of plan.faces) expect(f.d).not.toMatch(/NaN/);
      if (configs.includes("R3")) expect(plan.remorques.length).toBe(1);
    }
    expect(Object.keys(PNEU_CONFIGS)).toContain("8x4");
  });
  it("plan des pneus : l'avant est en haut, la gauche du camion à gauche", () => {
    const plan = planPneus3D(schemaPneus(["4x2"]));
    const e = Object.fromEntries(plan.etiquettes.map((x) => [x.code, x.centre]));
    expect(e.E1G[1]).toBeLessThan(e.E2G[1]);
    expect(e.E1G[0]).toBeLessThan(e.E1D[0]);
  });
});
