import { describe, it, expect } from "vitest";
import { caEngin, caPersonne, conduitesPersonne, chauffeursParVehiculeJour, voitCaSalarie } from "./chiffre-affaires.js";

const flotte = [{ nom: "AA-100-AA01", cle: "AA100AA01", alias: [], famille: "BENNES" }, { nom: "TJT30168", cle: "TJT30168", alias: [], famille: "CHANTIER" }];

describe("chiffre d'affaires d'un engin", () => {
  it("chiffre chaque jour travaillé, bon d'abord, sinon moyenne de l'activité", () => {
    const convois = [{ statut: "arrive", departAt: "2026-12-10T08:00:00Z", contexte: "Tongon", vehicules: [{ immat: "AA-100-AA01", facturation: "tonnage", tonnage: 40 }] }];
    const r = caEngin({ engin: { id: "AA-100-AA01" }, cles: new Set(["AA100AA01"]), flotte, convois, aujourdhui: "2026-12-20",
      jours: [{ date: "2026-12-10", site: "Tongon" }, { date: "2026-12-11", site: "Tongon" }, { date: "2026-11-30", site: "PFO Soubré" }, { date: "2026-12-12", site: "Siège LS" }] });
    expect(r.joursChiffres).toBe(3);
    const bon = r.lignes.find((l) => l.date === "2026-12-10");
    expect(bon.source).toBe("bon");
    expect(bon.montant).toBe(Math.round(40 * 10162));
    expect(r.lignes.find((l) => l.date === "2026-12-11").montant).toBe(Math.round(44.1 * 10162));
    expect(r.lignes.find((l) => l.date === "2026-11-30").montant).toBe(180000);
    expect(r.nonChiffres.map((n) => n.date)).toEqual(["2026-12-12"]);
    expect(r.ceMois).toBe(Math.round(40 * 10162) + Math.round(44.1 * 10162));
    expect(r.total).toBe(r.ceMois + 180000);
    expect(r.mois.map((m) => m.mois)).toEqual(["2026-12", "2026-11"]);
  });
  it("un engin de la grille est chiffré au tarif de l'engin", () => {
    const r = caEngin({ engin: { id: "TJT30168" }, cles: new Set(["TJT30168"]), flotte, jours: [{ date: "2026-12-01", site: "Tongon" }], aujourdhui: "2026-12-20" });
    expect(r.total).toBe(689621);
  });
});

describe("chiffre d'affaires d'un salarié", () => {
  const journees = [
    { date: "2026-12-10", nom: "KONE ALI", situation: "en_fonction_camion", etat: "validee", details: { vehicule: "AA-100-AA01", site: "Tongon" } },
    { date: "2026-12-11", nom: "KONE ALI", situation: "en_fonction_camion", etat: "retournee", details: { vehicule: "AA-100-AA01", site: "Tongon" } },
    { date: "2026-12-12", nom: "KONE ALI", situation: "repos", etat: "validee", details: { site: "Tongon" } },
  ];
  it("ne compte que les journées avec camion, non retournées", () => {
    expect(conduitesPersonne({ journees, noms: ["KONE ALI"] }).map((c) => c.date)).toEqual(["2026-12-10"]);
  });
  it("partage le CA du camion entre les chauffeurs du même jour", () => {
    const tous = [{ date: "2026-12-10", nom: "DIARRA MOUSSA", situation: "en_fonction_camion", details: { vehicule: "AA100AA01", site: "Tongon" } }];
    expect(chauffeursParVehiculeJour({ journees: [...journees, ...tous] }).get("2026-12-10|AA100AA01")).toBe(2);
    const r = caPersonne({ journees, tous, noms: ["KONE ALI"], flotte, aujourdhui: "2026-12-20" });
    expect(r.lignes).toHaveLength(1);
    expect(r.lignes[0].partage).toBe(2);
    expect(r.total).toBe(Math.round(Math.round(44.1 * 10162) / 2));
  });
  it("prend aussi les convois où il est conducteur (suppléant compris), noms dans le désordre", () => {
    const convois = [{ statut: "arrive", departAt: "2026-12-15T07:00:00Z", contexte: "PFO Soubré", vehicules: [{ immat: "AA-100-AA01", chauffeurNom: "X", suppleant: true, suppleantNom: "ALI KONE" }] }];
    const r = caPersonne({ journees: [], convois, noms: ["KONE ALI"], flotte, aujourdhui: "2026-12-20" });
    expect(r.total).toBe(180000);
  });
  it("visible seulement par la Direction, jamais le support", () => {
    expect(voitCaSalarie({ roleCaisse: "DG" })).toBe(true);
    expect(voitCaSalarie({ roleCaisse: "DG", support: true })).toBe(false);
    expect(voitCaSalarie({ roleCaisse: "RAF" })).toBe(false);
  });
});
