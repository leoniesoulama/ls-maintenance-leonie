import { describe, it, expect } from "vitest";
import { serviceDuBennage, controlerBennage, bonsAvecBennages, recapBennages, peutAnnulerBennage, estBenneur } from "./index.js";

const at = (iso) => Date.parse(iso);
describe("bennages", () => {
  it("rattache au bon de jour, de nuit, ou de nuit de la veille", () => {
    expect(serviceDuBennage(at("2026-12-16T10:00:00Z"))).toEqual({ date: "2026-12-16", service: "jour" });
    expect(serviceDuBennage(at("2026-12-16T20:00:00Z"))).toEqual({ date: "2026-12-16", service: "nuit" });
    expect(serviceDuBennage(at("2026-12-17T02:00:00Z"))).toEqual({ date: "2026-12-16", service: "nuit" });
  });
  it("contrôle camion, heure, photo et double saisie", () => {
    const m = at("2026-12-16T10:00:00Z");
    const ok = { immat: "AA-721-FZ01", at: m, photo: { path: "photos/bennages/x.jpg" }, maintenant: m };
    expect(controlerBennage(ok)).toBeNull();
    expect(controlerBennage({ ...ok, photo: null })).toMatch(/photo/);
    expect(controlerBennage({ ...ok, at: m + 3600000 })).toMatch(/futur/);
    expect(controlerBennage({ ...ok, at: m - 13 * 3600000 })).toMatch(/12 heures/);
    expect(controlerBennage({ ...ok, derniers: [{ immat: "AA721FZ01", at: m - 5 * 60000 }] })).toMatch(/moins de 10 minutes/);
    expect(controlerBennage({ ...ok, derniers: [{ immat: "AA721FZ01", at: m - 5 * 60000, annule: {} }] })).toBeNull();
  });
  it("estime les voyages sur les bons, report sur l'autre service, sans bon à part", () => {
    const bons = [{ plaque: "AA-1", date: "2026-12-16", service: "jour" }, { plaque: "BB-2", date: "2026-12-16", service: "nuit" }];
    const ben = [
      { immat: "AA-1", at: at("2026-12-16T09:00:00Z") }, { immat: "AA-1", at: at("2026-12-16T11:00:00Z") },
      { immat: "AA-1", at: at("2026-12-16T13:00:00Z"), annule: { motif: "x" } },
      { immat: "BB-2", at: at("2026-12-16T10:00:00Z") },
      { immat: "CC-3", at: at("2026-12-16T10:00:00Z") },
    ];
    const r = bonsAvecBennages(bons, ben);
    expect(r.bons.map((b) => b.voyagesEstimes)).toEqual([2, 1]);
    expect(r.sansBon).toEqual([{ plaque: "CC3", date: "2026-12-16", service: "jour", voyages: 1 }]);
    expect(recapBennages(ben).total).toBe(4);
    expect(recapBennages(ben).camions[0]).toMatchObject({ immat: "AA-1", voyages: 2 });
  });
  it("annulation et poste", () => {
    const b = { par: { uid: "a" }, recuLe: 1000 };
    expect(peutAnnulerBennage({ uid: "a" }, b, { maintenant: 1000 + 60000 })).toBe(true);
    expect(peutAnnulerBennage({ uid: "a" }, b, { maintenant: 1000 + 31 * 60000 })).toBe(false);
    expect(peutAnnulerBennage({ uid: "z" }, b, { encadrement: true })).toBe(true);
    expect(estBenneur("Benneur")).toBe(true);
    expect(estBenneur("Chauffeur")).toBe(false);
  });
});
