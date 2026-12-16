import { describe, it, expect } from "vitest";
import { estRoulante, jourRoulante, delaiDepasse, libelleRoulante, pannesRoulantes, texteAlerteRoulantes, DELAI_ROULANTE_JOURS } from "./panne-roulante.js";

const J = 86400000;
const t0 = Date.UTC(2026, 11, 10, 9);
const p = (x) => ({ type: "panne", statut: "en_cours", roule: true, roule_depuis: t0, camion: "AA-1", site: "Tongon", description: "Fuite", ...x });

describe("pannes roulantes", () => {
  it("reconnaît une panne roulante ouverte", () => {
    expect(estRoulante(p())).toBe(true);
    expect(estRoulante(p({ statut: "termine" }))).toBe(false);
    expect(estRoulante(p({ roule: false }))).toBe(false);
    expect(estRoulante({ type: "reparation", roule: true })).toBe(false);
  });
  it("compte les jours et le délai de 7 jours", () => {
    expect(jourRoulante(p(), t0 + 3600000)).toBe(1);
    expect(jourRoulante(p(), t0 + 6 * J)).toBe(7);
    expect(delaiDepasse(p(), t0 + 6 * J)).toBe(false);
    expect(delaiDepasse(p(), t0 + 7 * J)).toBe(true);
    expect(libelleRoulante(p(), t0 + 2 * J)).toBe(`Roule encore · J3/${DELAI_ROULANTE_JOURS}`);
    expect(libelleRoulante(p(), t0 + 8 * J)).toMatch(/dépassé · J9/);
  });
  it("range par site, un camion une fois, sans les camions immobilisés", () => {
    const g = pannesRoulantes([p({ id: "a" }), p({ id: "b", roule_depuis: t0 + J }), p({ id: "c", camion: "BB-2", site: "Fonondara/Boundiali" }), p({ id: "d", camion: "CC-3" })],
      { maintenant: t0 + 8 * J, bloques: new Set(["CC3"]) });
    expect(g.map((x) => x.site)).toEqual(["Fonondara/Boundiali", "Tongon"]);
    expect(g[1].lignes).toHaveLength(1);
    expect(g[1].lignes[0].id).toBe("a");
    expect(g[1].depassees).toBe(1);
    const t = texteAlerteRoulantes(g[1]);
    expect(t.titre).toMatch(/Tongon : 1 camion en panne qui travaille encore/);
    expect(t.corps).toMatch(/AA-1 J9\/7 \(délai dépassé\)/);
  });
});
