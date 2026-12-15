import { describe, it, expect } from "vitest";
import { dateDuService, libelleHoraire, horairesSite } from "./jour-nuit.js";
import { peutSupprimerPointage } from "./correction.js";
import { fusionnerConfigPointage } from "./index.js";

describe("Heures de service de Tongon Machine (15/12/2026)", () => {
  it("jour 6 h – 18 h, nuit 18 h – 6 h", () => {
    expect(libelleHoraire("Tongon Machine", "jour")).toBe("6 h – 18 h");
    expect(libelleHoraire("Tongon Machine", "nuit")).toBe("18 h – 6 h");
    expect(libelleHoraire("Tongon", "nuit")).toBe("");
    expect(horairesSite("Tongon 2 Machine")).toBeTruthy();
  });
  it("une nuit pointée entre minuit et 6 h compte pour la veille", () => {
    expect(dateDuService({ date: "2026-12-15", minutes: 2 * 60, service: "nuit", site: "Tongon Machine" })).toBe("2026-12-14");
    expect(dateDuService({ date: "2026-12-15", minutes: 5 * 60 + 59, service: "nuit", site: "Tongon Machine" })).toBe("2026-12-14");
    expect(dateDuService({ date: "2026-12-15", minutes: 6 * 60, service: "nuit", site: "Tongon Machine" })).toBe("2026-12-15");
    expect(dateDuService({ date: "2026-12-15", minutes: 18 * 60 + 5, service: "nuit", site: "Tongon Machine" })).toBe("2026-12-15");
    expect(dateDuService({ date: "2026-12-15", minutes: 2 * 60, service: "jour", site: "Tongon Machine" })).toBe("2026-12-15");
    expect(dateDuService({ date: "2026-12-15", minutes: 2 * 60, service: "nuit", site: "Tongon" })).toBe("2026-12-15");
    expect(dateDuService({ date: "2026-01-01", minutes: 60, service: "nuit", site: "Tongon Machine" })).toBe("2025-12-31");
  });
});

describe("Suppression des pointages erronés (15/12/2026)", () => {
  const config = fusionnerConfigPointage({ suppresseurs: [{ uid: "seka", nom: "SEKA ASSOH YANNICK MAX" }, { uid: "seka" }] });
  it("liste propre", () => {
    expect(config.suppresseurs).toEqual([{ uid: "seka", nom: "SEKA ASSOH YANNICK MAX" }]);
    expect(config.suppresseurUids).toEqual(["seka"]);
    expect(fusionnerConfigPointage({}).suppresseurs).toEqual([]);
  });
  it("RAF, Direction, support et personnes désignées", () => {
    expect(peutSupprimerPointage({ uid: "seka", role: "SUP" }, config)).toBe(true);
    expect(peutSupprimerPointage({ uid: "autre", role: "SUP" }, config)).toBe(false);
    expect(peutSupprimerPointage({ uid: "raf", role: "RAF" }, config)).toBe(true);
    expect(peutSupprimerPointage({ uid: "x", support: true }, config)).toBe(true);
    expect(peutSupprimerPointage({ uid: "seka", role: "SUP" }, {})).toBe(false);
  });
});
