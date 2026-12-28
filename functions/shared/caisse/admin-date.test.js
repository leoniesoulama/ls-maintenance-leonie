import { describe, it, expect } from "vitest";
import { dateMaxAdmin, controlerLignes } from "./lignes.js";

// Transport / ration du personnel administratif : plus de date à venir pour une ration (28/12/2026)
describe("date des lignes du personnel administratif", () => {
  const le = new Date(2026, 11, 1, 9, 0);
  it("une ration au plus aujourd'hui, un transport au plus demain", () => {
    expect(dateMaxAdmin("Ration", le)).toBe("2026-12-01");
    expect(dateMaxAdmin("Transport", le)).toBe("2026-12-02");
  });
  it("une ration datée dans le futur est refusée", () => {
    const ko = [];
    const futur = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    controlerLignes({ type: "transport_admin", lignes: [{ date: futur, benef: "X Y", nature: "Ration", mt: 10000 }] }, [],
      { ok: () => {}, ko: (m) => ko.push(m), warn: () => {} });
    expect(ko.join(" ")).toMatch(/jour à venir/);
  });
  it("une ration d'aujourd'hui passe", () => {
    const ko = [];
    controlerLignes({ type: "transport_admin", lignes: [{ date: dateMaxAdmin("Ration"), benef: "X Y", nature: "Ration", mt: 10000 }] }, [],
      { ok: () => {}, ko: (m) => ko.push(m), warn: () => {} });
    expect(ko).toEqual([]);
  });
});
