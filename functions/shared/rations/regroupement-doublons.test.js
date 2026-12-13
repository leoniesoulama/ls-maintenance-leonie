import { describe, it, expect } from "vitest";
import { doublonsAvecLot, texteDoublonsLot, demandePourJournee } from "./index.js";

// Mme SOULAMA, 13/12/2026 : regroupement permis « à condition que ce ne soit pas les mêmes personnes le même jour » ;
// une journée confirmée après l'envoi s'ajoute directement à la demande du jour du site
const lot = [{ date: "2026-12-13", nom: "KONATE OUMAR", montant: 5000 }, { date: "2026-12-12", nom: "SORO BEN", montant: 5000 }];

describe("regroupement sans doublon", () => {
  it("refuse la même personne le même jour, même avec les mots dans un autre ordre", () => {
    const n = [{ date: "2026-12-13", nom: "OUMAR KONATE" }, { date: "2026-12-13", nom: "SORO BEN" }, { date: "2026-12-12", nom: "KONATE OUMAR" }];
    expect(doublonsAvecLot(lot, n).map((l) => l.nom)).toEqual(["OUMAR KONATE"]);
    expect(texteDoublonsLot(doublonsAvecLot(lot, n))).toMatch(/OUMAR KONATE \(13\/12\/2026\)/);
  });
  it("trouve la demande regroupable du site qui contient déjà ce jour", () => {
    const d = (id, site, createdAt, extra = {}) => ({ id, type: "ration", statut: "attente", etape: 0, site, createdAt, origine: { type: "lot_rations", id: `L${id}` }, circuit: [{}], ...extra });
    const demandes = [d("a", "Tongon", 1), d("b", "Tongon", 2), d("c", "Olodio", 3), d("e", "Tongon", 4, { circuit: [{ fait: true }] })];
    const lots = { La: { lignes: [{ date: "2026-12-13" }] }, Lb: { lignes: [{ date: "2026-12-12" }] }, Lc: { lignes: [{ date: "2026-12-13" }] }, Le: { lignes: [{ date: "2026-12-13" }] } };
    expect(demandePourJournee(demandes, lots, { site: "Tongon", date: "2026-12-13" })?.id).toBe("a");
    expect(demandePourJournee(demandes, lots, { site: "Tongon", date: "2026-12-11" })).toBeNull();
  });
});
