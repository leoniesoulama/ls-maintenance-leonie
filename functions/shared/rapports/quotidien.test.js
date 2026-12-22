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
  it("dépenses : sorties payées et demandes du jour (refusées et paiements du service financier exclus)", () => {
    const d = depensesDuJour({
      mouvements: [{ type: "paiement", montant: -1000, demande: { site: "Tongon" } }, { type: "approvisionnement", montant: 5000 }, { type: "financier", montant: -300 },
        { type: "paiement", montant: -700, demande: { type: "fin_impot", service: "Comptabilité" } }],
      demandes: [{ total: 2000, statut: "attente", site: "Tongon, Gabiadji" }, { total: 9, statut: "refuse" }, { total: 5, statut: "valide", entrainement: true },
        { total: 800, statut: "attente", type: "fin_cnps", service: "Comptabilité", confidentiel: true }],
    });
    expect(d.totalPayees).toBe(1000);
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

import { rapportMensuel, rapportsParJour, datesAttendues, lignesExportMensuel, titreMois } from "./quotidien.js";
describe("Rapport du mois (v514)", () => {
  const rap = (date, moment, ca, veh, extra = {}) => ({
    date, moment, genereLe: Date.parse(`${date}T20:00:00Z`) + (moment === "matin" ? 12 * 3600000 : 0),
    totaux: { ca, caLs: ca, vehiculesTravail: veh, camionsTravail: veh, enginsTravail: 0, chauffeurs: veh, personnes: veh + 1, flotte: 10, enPanne: 2, depensesPayees: 1000, depensesEngagees: 500, convois: 1, tonnage: 10 },
    sites: [{ site: "Tongon", ca, caLs: ca, camionsTravail: veh, enginsTravail: 0, chauffeurs: veh, personnes: veh + 1, flotte: 10, depensesPayees: 1000, depensesEngagees: 500, convois: 1, tonnage: 10 }],
    ca: { lignes: [{ nom: "AA-1", site: "Tongon", type: "Camion", montant: ca, partLs: ca, libelle: "Tongon minerai" }], prevu: { total100: 1000, total70: 700, centres: [{ centre: "TONGON", libelle: "Tongon", prevu100: 1000, prevu70: 700, estime: ca }] } },
    pannes: [{ immat: "P-1", site: "Tongon" }, { immat: "P-2", site: "Tongon" }], depenses: { payees: [{ libelle: "Carburant", montant: 1000, site: "Tongon" }] },
    ...extra,
  });
  it("un rapport par jour : le bilan de 8 h l'emporte sur le point de 20 h", () => {
    const j = rapportsParJour([rap("2026-12-01", "soir", 100, 1), rap("2026-12-01", "matin", 200, 1)]);
    expect(j).toHaveLength(1); expect(j[0].moment).toBe("matin");
    expect(datesAttendues("2026-12", "2026-12-04")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(titreMois("2026-12")).toBe("décembre 2026");
  });
  it("additionne les journées, moyenne la flotte, compte les jours manquants et le budget", () => {
    const r = rapportMensuel({ mois: "2026-12", aujourdhui: "2026-12-04", rapports: [rap("2026-12-01", "matin", 800, 2), rap("2026-12-02", "matin", 600, 4), rap("2026-12-04", "soir", 100, 1)] });
    expect(r.totaux).toMatchObject({ jours: 3, ca: 1500, joursVehicules: 7, depensesPayees: 3000, caPrevu100: 3000, tauxRealisation: 50, caMoyenJour: 500, projection: 15500 });
    expect(r.manquants).toEqual(["2026-12-03"]);
    expect(r.vehicules[0]).toMatchObject({ nom: "AA-1", jours: 3, ca: 1500, caJour: 500 });
    expect(r.sites[0]).toMatchObject({ site: "Tongon", ca: 1500, joursVehicules: 7, enPanne: 2 });
    expect(r.centres[0]).toMatchObject({ centre: "TONGON", prevu100: 3000, estime: 1500 });
    expect(r.totaux.budgetMois100).toBeGreaterThan(0);
    expect(r.jours.map((j) => j.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-04"]);
    expect(r.points.some((p) => /1 journée\(s\) pas encore calculée/.test(p))).toBe(true);
    expect(lignesExportMensuel(r)[4][1]).toBe(1500);
  });
  it("pannes d'un jour rattrapé plus tard : non comptées", () => {
    const tard = rap("2026-12-01", "matin", 100, 1, { genereLe: Date.parse("2026-12-10T10:00:00Z") });
    const r = rapportMensuel({ mois: "2026-12", aujourdhui: "2026-12-10", rapports: [tard] });
    expect(r.jours[0].enPanne).toBe(null);
  });
});
