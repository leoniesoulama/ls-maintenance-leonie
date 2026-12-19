import { describe, it, expect } from "vitest";
import { estimerCA, activiteVehicule, activiteDuSite, caPrevuJour, PART_LS_SOUS_TRAITANT, sousTraitantDe } from "./grille-ca.js";
import { rapportQuotidien } from "../rapports/quotidien.js";

const flotte = [
  { cle: "AA721FZ01", nom: "AA-721-FZ01", alias: ["5248WWCI01"], famille: "BENNES", type: "Camion" },
  { cle: "AA631BJ01", nom: "AA-631-BJ01", alias: ["20261106WWCI01"], famille: "PORTE-CHAR", type: "Camion" },
  { cle: "HXA10349", nom: "HXA10349", alias: [], famille: "CHANTIER", type: "Engin" },
];

describe("grille du CA (Drive, décembre 2026)", () => {
  it("activité par site et par véhicule", () => {
    expect(activiteDuSite("PFO Soubré")).toBe("soubre_benne");
    expect(activiteDuSite("Tongon")).toBe("tongon_minerai");
    expect(activiteDuSite("Hors site")).toBe(null);
    expect(activiteVehicule({ nom: "HXA10349" }, "Fonondara/Boundiali")).toBe("fonondara_bulldozer");
    expect(activiteVehicule({ nom: "AA-631-BJ01" }, "PFO Soubré")).toBe("soubre_porte_char");
    expect(activiteVehicule({ nom: "3138LU01" }, "Tongon")).toBe("tongon_porte_char");
    expect(sousTraitantDe({ nom: "215LC01" })).toBe("ESB");
  });

  it("camion au travail sans bon : moyenne de l'activité ; sous-traitant : part LS", () => {
    const e = estimerCA({ flotte, vehicules: [
      { nom: "AA-721-FZ01", site: "Tongon" },
      { nom: "215LC01", site: "Tongon" },
      { nom: "22824WWCI01", site: "PFO Soubré" },
      { nom: "AA-631-BJ01", site: "PFO Soubré" },
      { nom: "HXA10349", site: "Fonondara/Boundiali" },
      { nom: "AB-123-XX01", site: "Hors site" },
    ] });
    const par = Object.fromEntries(e.lignes.map((l) => [l.nom, l]));
    expect(par["AA-721-FZ01"].montant).toBe(Math.round(44.1 * 10162));
    expect(par["215LC01"].partLs).toBe(Math.round(Math.round(44.1 * 10162) * PART_LS_SOUS_TRAITANT));
    expect(par["22824WWCI01"].montant).toBe(180000);
    expect(par["AA-631-BJ01"].montant).toBe(280000);
    expect(par.HXA10349.montant).toBe(795716);
    expect(e.nonChiffres.map((n) => n.nom)).toEqual(["AB-123-XX01"]);
    expect(e.total).toBe(e.lignes.reduce((s, l) => s + l.montant, 0));
  });

  it("quantité réelle d'un convoi : remplace la moyenne, compté une seule fois", () => {
    const e = estimerCA({ flotte, vehicules: [{ nom: "AA-721-FZ01", site: "Tongon" }, { nom: "5248WWCI01", site: "Tongon" }],
      convois: [{ statut: "arrive", contexte: "Tongon", vehicules: [{ immat: "AA-721-FZ01", tonnage: 40 }, { immat: "AA-721-FZ01", tonnage: 10 }] }] });
    expect(e.lignes).toHaveLength(1);
    expect(e.lignes[0].montant).toBe(50 * 10162);
    expect(e.lignes[0].source).toBe("bon");
  });

  it("tarif réglé par la Direction pour le site passe avant la grille (activité de site seulement)", () => {
    const e = estimerCA({ flotte, cfg: { tarifsJour: { "PFO Soubré": 200000 } }, vehicules: [{ nom: "22824WWCI01", site: "PFO Soubré" }, { nom: "AA-631-BJ01", site: "PFO Soubré" }] });
    const par = Object.fromEntries(e.lignes.map((l) => [l.nom, l.montant]));
    expect(par["22824WWCI01"]).toBe(200000);
    expect(par["AA-631-BJ01"]).toBe(280000);
  });

  it("budget du jour : budget du mois ÷ jours du mois ; pas de budget en janvier", () => {
    const p = caPrevuJour("2026-12-18", { TONGON: { ca: 1000 } });
    expect(p.jours).toBe(31);
    expect(p.centres.find((c) => c.centre === "TONGON").prevu100).toBe(Math.round(402412200 / 31));
    expect(caPrevuJour("2027-01-05")).toBe(null);
  });

  it("rapport du jour : CA par site d'après les camions au travail", () => {
    const synth = { sites: [{ site: "PFO Soubré", flotte: 12 }], details: { "PFO Soubré": { camions: [{ nom: "22824WWCI01", cle: "22824WWCI01", type: "Camion" }, { nom: "22825WWCI01", cle: "22825WWCI01", type: "Camion" }], salaries: [] } }, ensemble: { flotte: 12 } };
    const r = rapportQuotidien({ date: "2026-12-18", moment: "soir", synth, convois: [], flotte: [] });
    expect(r.totaux.ca).toBe(360000);
    expect(r.totaux.caLs).toBe(360000);
    expect(r.totaux.caPrevu100).toBeGreaterThan(0);
    expect(r.ca.lignes).toHaveLength(2);
  });
});
