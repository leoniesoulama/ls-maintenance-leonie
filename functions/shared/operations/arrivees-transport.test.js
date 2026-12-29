import { describe, it, expect } from "vitest";
import { arriveesATourner, cleArrivee, debutAvecTransport } from "./arrivees-transport.js";

const at = (d) => Date.parse(`${d}T10:00:00Z`);
const T = (nom, sens, d, site = "Tongon", id = `d-${nom}-${d}`) => ({ cle: nom.split(" ").sort().join(" "), nom, sens, at: at(d), date: d, num: "LS-1", site, id });

describe("Arrivées par transport", () => {
  const trajets = [T("KONE ALI", "repos", "2026-12-10"), T("KONE ALI", "remontee", "2026-12-27"), T("BAMBA SEKOU", "remontee", "2026-12-20", "Fonondara/Boundiali, Tongon"),
    T("DIALLO ISSA", "remontee", "2026-12-15"), T("DIALLO ISSA", "repos", "2026-12-26"), T("COULIBALY AWA", "remontee", "2026-10-01")];
  it("chauffeurs remontés, rotation pas encore faite", () => {
    const r = arriveesATourner({ trajets, aujourdhui: "2026-12-29" });
    expect(r.map((x) => `${x.nom}@${x.site}:${x.jours}`)).toEqual(["BAMBA SEKOU@Fonondara/Boundiali:10", "KONE ALI@Tongon:3"]);
  });
  it("rotation faite : affectation ou entrée après le paiement, ou enregistrée", () => {
    expect(arriveesATourner({ trajets, aujourdhui: "2026-12-29", affectations: [{ nom: "ALI KONE", contexte: "Tongon", depuis: at("2026-12-28") }] }).map((x) => x.nom)).toEqual(["BAMBA SEKOU"]);
    // Affectation ancienne (avant le transport) : la rotation reste à faire
    expect(arriveesATourner({ trajets, aujourdhui: "2026-12-29", affectations: [{ nom: "KONE ALI", contexte: "Tongon", depuis: at("2026-11-01") }] }).map((x) => x.nom)).toContain("KONE ALI");
    expect(arriveesATourner({ trajets, aujourdhui: "2026-12-29", entrees: [{ nom: "BAMBA SEKOU", site: "Fonondara/Boundiali", at: at("2026-12-21") }] }).map((x) => x.nom)).toEqual(["KONE ALI"]);
    const t = trajets[1];
    expect(arriveesATourner({ trajets, aujourdhui: "2026-12-29", faites: new Set([cleArrivee(t.id, t.cle)]) }).map((x) => x.nom)).toEqual(["BAMBA SEKOU"]);
  });
  it("début du séjour", () => {
    expect(debutAvecTransport("2026-11-01", "2026-12-27")).toBe("2026-12-27");
    expect(debutAvecTransport("2026-12-28", "2026-12-27")).toBe("2026-12-28");
    expect(debutAvecTransport("", "2026-12-27")).toBe("2026-12-27");
  });
});
