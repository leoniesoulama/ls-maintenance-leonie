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
