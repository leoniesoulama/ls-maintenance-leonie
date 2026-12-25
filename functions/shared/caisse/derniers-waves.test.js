import { describe, it, expect } from "vitest";
import { derniersWaves } from "./lignes.js";
import { annuaireWaves, waveConnu } from "../rations/index.js";

const d = (at, benef, wave, statut = "valide") => ({ createdAt: at, statut, lignes: [{ benef, wave, montant: 5000 }] });

describe("derniersWaves (v581)", () => {
  it("ignore les demandes refusées ou annulées", () => {
    const m = derniersWaves([d(1, "KONE ALI", "0700000001"), d(2, "KONE ALI", "0700000002", "refuse")]);
    expect(m.get("KONE ALI")).toBe("0700000001");
  });
  it("le téléphone mis d'office ne remplace pas le numéro Wave déjà utilisé", () => {
    const dem = [d(1, "KONE ALI", "0700000001"), d(2, "KONE ALI", "0500000009"), d(3, "KONE ALI", "0500000009")];
    const pers = [{ nom: "ALI KONE", telephone: "0500000009" }];
    expect(derniersWaves(dem, pers).get("KONE ALI")).toBe("0700000001");
    expect(waveConnu(annuaireWaves(dem, pers), "KONE ALI")).toBe("0700000001");
  });
  it("garde le téléphone s'il est le seul numéro qui a servi", () => {
    const dem = [d(1, "KONE ALI", "0500000009")];
    expect(derniersWaves(dem, [{ nom: "KONE ALI", telephone: "0500000009" }]).get("KONE ALI")).toBe("0500000009");
  });
  it("le numéro retenu passe toujours avant", () => {
    const dem = [d(1, "KONE ALI", "0700000001")];
    expect(waveConnu(annuaireWaves(dem, [{ nom: "KONE ALI", telephone: "0500000009", wave: "0100000003" }]), "KONE ALI")).toBe("0100000003");
  });
});
