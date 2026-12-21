import { describe, it, expect } from "vitest";
import { fusionnerConfigPointage } from "./index.js";

describe("Pointage assisté permis même à Tongon (21/12/2026)", () => {
  it("les personnes désignées deviennent responsables du Pointage, une seule fois", () => {
    const c = fusionnerConfigPointage({ superviseurs: [{ uid: "a", nom: "SUP" }], assistesAutonome: [{ uid: "l", nom: "LANDRY EXEMPLE" }, { uid: "l", nom: "LANDRY EXEMPLE" }] });
    expect(c.assistesAutonomeUids).toEqual(["l"]);
    expect(c.superviseurUids).toEqual(["a", "l"]);
    expect(fusionnerConfigPointage({}).assistesAutonomeUids).toEqual([]);
  });
});
