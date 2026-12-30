import { describe, it, expect } from "vitest";
import { aPointeLe, exempteDePointage, journeeValable } from "./demande-pointage.js";

describe("Pas de demande de paiement sans pointage du jour (26/12/2026)", () => {
  const j = [{ uid: "a", cle: "u:a", nom: "KONE ALI", situation: "en_fonction_camion", etat: "declaree" },
    { cle: "n:traore sidi", nom: "TRAORE SIDI", situation: "repos", etat: "validee" },
    { uid: "c", cle: "u:c", nom: "BAMBA ISSA", situation: "sans_camion", etat: "retournee" }];
  it("pointé par son compte ou par son nom, dans n'importe quel ordre ; une journée retournée ne compte pas", () => {
    expect(aPointeLe(j, { uid: "a" })).toBe(true);
    expect(aPointeLe(j, { uid: "z", nom: "SIDI TRAORE" })).toBe(true);
    expect(aPointeLe(j, { uid: "c", nom: "BAMBA ISSA" })).toBe(false);
    expect(aPointeLe(j, { uid: "y", nom: "OUATTARA MOUSSA" })).toBe(false);
    expect(journeeValable({ etat: "declaree" })).toBe(false);
  });
  it("exceptions : Direction, support, départ sur site, demandes automatiques", () => {
    expect(exempteDePointage({ roles: ["DG"] }, {})).toBe(true);
    expect(exempteDePointage({ roles: ["SUP"], support: true }, {})).toBe(true);
    expect(exempteDePointage({ roles: ["SUP"] }, { type: "transport", groupe: [{ sens: "remontee" }] })).toBe(true);
    expect(exempteDePointage({ roles: ["SUP"] }, { type: "transport", groupe: [{ sens: "repos" }] })).toBe(false);
    expect(exempteDePointage({ roles: ["RAF"] }, { type: "carburant" })).toBe(false);
    // v629 : avance sur salaire et prêt sans pointage du jour, même hors site
    expect(exempteDePointage({ roles: ["SUP"] }, { type: "avance", site: "Hors site" })).toBe(true);
    expect(exempteDePointage({ roles: [] }, { type: "pret" })).toBe(true);
    expect(exempteDePointage({ roles: ["SUP"] }, { type: "ration" })).toBe(false);
    expect(exempteDePointage({ roles: ["SUP"] }, { type: "avance" }, { automatique: true })).toBe(true);
  });
});
