import { describe, it, expect } from "vitest";
import { accesRapportQuotidien, voitRapportQuotidien, depensesDuJour, rapportQuotidien, dernierAttendu, dateDuMoment, momentDeLHeure, messageRapportPret, lignesExportQuotidien } from "./quotidien.js";

describe("Rapport d'activité quotidien", () => {
  it("accès : Direction, finance, noms autorisés (mots dans le désordre)", () => {
    expect(accesRapportQuotidien({ uid: "a", roleCaisse: "DG" })).toBe(true);
    expect(accesRapportQuotidien({ uid: "a", roleCaisse: "CAISSE" })).toBe(true);
    expect(accesRapportQuotidien({ uid: "a", roleCaisse: "SUP", nom: "Ibrahim Traoré" }, ["TRAORE IBRAHIM"])).toBe(true);
    expect(accesRapportQuotidien({ uid: "a", roleCaisse: "SUP", nom: "Autre" }, ["TRAORE IBRAHIM"])).toBe(false);
    expect(voitRapportQuotidien({ uid: "c" }, { coordinateurs: [{ uid: "c" }] })).toBe(true);
    expect(voitRapportQuotidien({ uid: "x", roleCaisse: "HSE" }, {})).toBe(false);
  });
  it("moments : 8 h = hier, 20 h = aujourd'hui", () => {
    expect(dateDuMoment("matin", "2026-12-19")).toBe("2026-12-18");
    expect(dateDuMoment("soir", "2026-12-19")).toBe("2026-12-19");
    expect(momentDeLHeure(8)).toBe("matin"); expect(momentDeLHeure(20)).toBe("soir"); expect(momentDeLHeure(9)).toBe(null);
    expect(dernierAttendu("2026-12-19", 7)).toEqual({ date: "2026-12-18", moment: "soir" });
    expect(dernierAttendu("2026-12-19", 12)).toEqual({ date: "2026-12-18", moment: "matin" });
    expect(dernierAttendu("2026-12-19", 21)).toEqual({ date: "2026-12-19", moment: "soir" });
  });
  it("dépenses : sorties payées et demandes du jour (refusées exclues)", () => {
    const d = depensesDuJour({
      mouvements: [{ type: "paiement", montant: -1000, demande: { site: "Tongon" } }, { type: "approvisionnement", montant: 5000 }, { type: "financier", montant: -300 }],
      demandes: [{ total: 2000, statut: "attente", site: "Tongon, Gabiadji" }, { total: 9, statut: "refuse" }, { total: 5, statut: "valide", entrainement: true }],
    });
    expect(d.totalPayees).toBe(1300);
    expect(d.totalEngagees).toBe(2000);
    expect(d.engagees[0].site).toBe("Tongon");
  });
  it("rapport : totaux et par site, chauffeurs d'après la fonction", () => {
    const synth = {
      ensemble: { flotte: 10, flotteCamions: 8, flotteEngins: 2, effectif: 50 },
      sites: [{ site: "Tongon", flotte: 6 }, { site: "Gabiadji", flotte: 4 }],
      details: {
        Tongon: { camions: [{ nom: "A1", type: "Camion" }, { nom: "E1", type: "Engin" }], salaries: [{ nom: "X", fonction: "CHAUFFEUR PL", joursTravail: 1 }, { nom: "Y", fonction: "OPERATEUR", joursTravail: 1 }, { nom: "Z", fonction: "MECANICIEN", joursTravail: 0 }] },
        Gabiadji: { camions: [], salaries: [] },
      },
    };
    const r = rapportQuotidien({
      date: "2026-12-18", moment: "matin", synth,
      accueil: { sites: [{ site: "Tongon", ca: 500000, convois: 2, tonnage: 50 }, { site: "Gabiadji", ca: 0, convois: 1, caInconnu: true }] },
      immobilisations: [{ immat: "G1", site: "Gabiadji", jours: 12, cause: "Moteur" }],
      depenses: { payees: [{ site: "Tongon", montant: 1000 }], engagees: [], totalPayees: 1000, totalEngagees: 0 },
    });
    expect(r.totaux).toMatchObject({ ca: 500000, caIncomplet: true, camionsTravail: 1, enginsTravail: 1, vehiculesTravail: 2, chauffeurs: 2, personnes: 2, surSite: 3, enPanne: 1, depensesPayees: 1000, tauxFlotte: 20 });
    expect(r.sites[0]).toMatchObject({ site: "Tongon", ca: 500000, camionsTravail: 1, enginsTravail: 1, chauffeurs: 2, depensesPayees: 1000 });
    expect(r.sites.find((s) => s.site === "Gabiadji")).toMatchObject({ enPanne: 1, flotte: 4 });
    expect(r.points.join(" ")).toMatch(/Gabiadji/);
    expect(r.points.some((p) => /plus de 7 jours/.test(p))).toBe(true);
    expect(messageRapportPret(r).titre).toContain("Bilan d'hier — 18/12/2026");
    expect(lignesExportQuotidien(r)[3][1]).toBe(500000);
  });
});
