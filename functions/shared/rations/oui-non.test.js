import { describe, it, expect } from "vitest";
import { retirerDuLot } from "./index.js";

describe("rations du jour par oui / non (12/12/2026)", () => {
  it("les journées dites « non » sortent du lot et du total", () => {
    const r = { droits: [{ id: "a", date: "2026-12-12", cle: "n:a", nom: "A", montant: 5000 }, { id: "b", date: "2026-12-12", cle: "n:b", nom: "B", montant: 5000 }] };
    const x = retirerDuLot(r, ["b"]);
    expect([x.droits.length, x.total, x.exclus[0].nom]).toEqual([1, 5000, "B"]);
    expect(retirerDuLot(r).total).toBe(10000);
  });
});

import { indexExclus, exclusDe, marquerExclus } from "./index.js";
describe("« Non » du superviseur gardé (01/01/2027)", () => {
  const lots = [{ num: "LS-2612-1100", at: 1, exclus: [{ id: "2026-12-31_n:BAMBA GUY FABRICE", date: "2026-12-31", cle: "n:BAMBA GUY FABRICE", nom: "BAMBA GUY FABRICE" }] }];
  it("la journée répondue « Non » est retrouvée par son id ou par date + personne", () => {
    const idx = indexExclus(lots);
    expect(exclusDe(idx, { id: "2026-12-31_n:BAMBA GUY FABRICE" })?.num).toBe("LS-2612-1100");
    expect(exclusDe(idx, { id: "autre", date: "2026-12-31", cle: "n:BAMBA GUY FABRICE" })).toBeTruthy();
    expect(exclusDe(idx, { id: "x", date: "2026-12-30", cle: "n:BAMBA GUY FABRICE" })).toBeNull();
  });
  it("marquerExclus ne touche que les journées exclues", () => {
    const d = marquerExclus([{ id: "2026-12-31_n:BAMBA GUY FABRICE", date: "2026-12-31", cle: "n:BAMBA GUY FABRICE" }, { id: "y", date: "2026-12-31", cle: "n:BAKAYOKO ZOUMANA" }], indexExclus(lots));
    expect(d[0].exclu).toBe("LS-2612-1100");
    expect(d[1].exclu).toBeUndefined();
  });
});
