import { describe, it, expect } from "vitest";
import { ratiosTresorerie, etatCharge } from "./ratios.js";
import { fusionnerObjectifs } from "../pilotage/index.js";

describe("ratios de la trésorerie", () => {
  it("état d'une charge face à son objectif", () => {
    expect(etatCharge(9, 10)).toBe("bon");
    expect(etatCharge(11.5, 10)).toBe("surveiller");
    expect(etatCharge(13, 10)).toBe("alerte");
    expect(etatCharge(null, 10)).toBe("info");
  });
  it("donne les ratios du mois, maintenance très basse jamais félicitée", () => {
    const r = { objectifs: fusionnerObjectifs(), salairesSaisis: true, facture: { ttc: 600, mois: 1 },
      ensemble: { ca: 1000, coef: 55, margePct: 45, marge: 450, parts: { maintenance: 2, pneus: 4, salaires: 20, rations: 12, hse: 3, imprevus: 1, carburant: 2 } },
      global: { coef: 70, objectif: 80, marge: 300, margePct: 30, completee: true } };
    const x = ratiosTresorerie(r, { recouvrement: { total: 1400 } });
    const par = Object.fromEntries(x.lignes.map((l) => [l.k, l]));
    expect(par.coef.etat).toBe("bon");
    expect(par.maintenance.etat).toBe("surveiller");
    expect(par.rations.etat).toBe("surveiller");
    expect(par.global.etat).toBe("bon");
    expect(par.dso.valeur).toBe("≈ 70 jours");
    expect(par.dso.etat).toBe("alerte");
  });
  it("sans chiffre d'affaires : rien à calculer", () => {
    expect(ratiosTresorerie({ ensemble: { ca: 0 } }).lignes).toEqual([]);
  });
});
