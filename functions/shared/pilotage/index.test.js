import { describe, it, expect } from "vitest";
import {
  appreciation, typeEquipement, statutRatio, simulation, categorieLigne, chargesPeriode, coefficients, fusionnerObjectifs,
  nettoyerSaisie, moisDePeriode, titrePeriode, sitesDemande, controlerObjectifs, TYPES_EQUIPEMENT, lignesExportPilotage,
} from "./index.js";

describe("appréciation et objectifs", () => {
  it("six niveaux, du vert au rouge", () => {
    expect(appreciation(40).libelle).toBe("Excellent");
    expect(appreciation(45).libelle).toBe("Très bon");
    expect(appreciation(58).libelle).toBe("Bon");
    expect(appreciation(65).libelle).toBe("À surveiller");
    expect(appreciation(75).libelle).toBe("Insuffisant");
    expect(appreciation(85).libelle).toBe("Critique");
    expect(appreciation(null, { ca: 0, charges: 5 }).k).toBe("sans_ca");
    expect(appreciation(null, { ca: 0, charges: 0 }).k).toBe("sans_activite");
  });
  it("objectifs par défaut : 60 % de charges directes, marge 40 %", () => {
    const o = fusionnerObjectifs();
    expect(o.objectifDirect).toBe(60);
    expect(o.margeDirecte).toBe(40);
    expect(o.objectifs2027).toEqual({ maintenancePneus: 15, direct: 60, global: 80, marge: 20 });
    expect(fusionnerObjectifs({ categories: { maintenance: 12 } }).objectifDirect).toBe(62);
    expect(controlerObjectifs({ objectifs2027: { direct: 85, global: 80 } })).toMatch(/global/);
  });
  it("type d'équipement et statut du ratio maintenance / CA", () => {
    expect(typeEquipement({ famille: "BENNES" })).toBe("benne");
    expect(typeEquipement({ famille: "SEMI-REMORQUES" })).toBe("routier");
    expect(typeEquipement({ famille: "CHANTIER", marque: "CAT PELLE" })).toBe("terrassement");
    expect(typeEquipement({ famille: "CHANTIER", marque: "BELL DUMPER" })).toBe("dumper");
    expect(typeEquipement(null)).toBe("autre");
    const benne = TYPES_EQUIPEMENT.find((t) => t.k === "benne");
    expect(statutRatio(10, benne).k).toBe("bas");
    expect(statutRatio(13, benne).k).toBe("norme");
    expect(statutRatio(20, benne).k).toBe("haut");
    expect(statutRatio(30, benne).k).toBe("tres_haut");
  });
  it("simulation de l'exemple : 100 M, 15 % + 45 % → marge 40 M", () => {
    const s = simulation({ ca: 100000000, maintenancePct: 15, autresPct: 45 });
    expect(s).toMatchObject({ maintenance: 15000000, autres: 45000000, coef: 60, marge: 40000000, margePct: 40 });
    expect(s.appreciation.libelle).toBe("À surveiller");
  });
});

describe("classement des dépenses", () => {
  it("catégories", () => {
    expect(categorieLigne({ type: "carburant" })).toBe("carburant");
    expect(categorieLigne({ type: "pneu", service: "Maintenance" })).toBe("pneus");
    expect(categorieLigne({ type: "pieces", service: "Maintenance" }, { lib: "2 u × Pneu 315/80 — X", piece: { fam: "pneumatique", nom: "Pneu 315/80" } })).toBe("pneus");
    expect(categorieLigne({ type: "pieces", service: "Maintenance" }, { lib: "Filtre à huile" })).toBe("maintenance");
    expect(categorieLigne({ type: "prestation", service: "Maintenance" })).toBe("maintenance");
    expect(categorieLigne({ type: "ration" })).toBe("rations");
    expect(categorieLigne({ type: "loyer" })).toBe("rations");
    expect(categorieLigne({ type: "salaire" })).toBe("salaires");
    expect(categorieLigne({ type: "avance" })).toBeNull();
    expect(categorieLigne({ type: "pret" })).toBeNull();
    expect(categorieLigne({ type: "fourn", service: "HSE" })).toBe("hse");
    expect(categorieLigne({ type: "autre", service: "Opération" })).toBe("imprevus");
  });
  it("sites d'une demande, anciens noms ramenés", () => {
    expect(sitesDemande({ sites: ["Tongon", "PFO Soubré"] })).toEqual(["Tongon", "PFO Soubré"]);
    expect(sitesDemande({ site: "" })).toEqual(["Sans site"]);
  });
  it("paiements répartis par site, par ligne et par engin ; frais compris ; prêts exclus ; salaires saisis non recomptés", () => {
    const demandes = {
      d1: { num: "LS-1", type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Filtre", mt: 60000, engin: "1792LR01" }, { lib: "Pneu 12R22.5", mt: 40000, engin: "1792LR01" }] },
      d2: { num: "LS-2", type: "ration", sites: ["Tongon", "Gabiadji"], lignes: [{ lib: "R1", mt: 10000 }, { lib: "R2", mt: 10000 }] },
      d3: { num: "LS-3", type: "pret", sites: ["Tongon"] },
      d4: { num: "LS-4", type: "salaire", sites: ["Tongon"] },
      d5: { num: "ENT-1", type: "carburant", sites: ["Tongon"], entrainement: true },
    };
    const mouvements = [
      { type: "paiement", montant: -101000, demande: { id: "d1" } }, // frais de transfert compris
      { type: "paiement", montant: -20000, demande: { id: "d2" } },
      { type: "paiement", montant: -50000, demande: { id: "d3" } },
      { type: "paiement", montant: -300000, demande: { id: "d4" } },
      { type: "paiement", montant: -9000, demande: { id: "d5" } },
      { type: "appro", montant: 900000 },
      { type: "paiement", montant: -7000, demande: { id: "inconnue", num: "LS-9", site: "Tongon" } },
    ];
    const c = chargesPeriode({ mouvements, demandes, salairesSaisis: true });
    const tongon = c.sites.find((s) => s.site === "Tongon");
    expect(tongon.maintenance).toBe(60600);
    expect(tongon.pneus).toBe(40400);
    expect(tongon.rations).toBe(10000);
    expect(tongon.salaires).toBe(0);
    expect(tongon.carburant).toBe(0);
    expect(c.sites.find((s) => s.site === "Gabiadji").rations).toBe(10000);
    expect(c.exclus).toBe(50000);
    expect(c.salairesCaisse).toBe(300000);
    expect(c.sansDemande).toHaveLength(1);
    expect(c.engins[0]).toMatchObject({ nom: "1792LR01", maintenance: 60600, pneus: 40400 });
  });
});

describe("coefficients d'une période", () => {
  const registre = [{ id: "1792LR01", famille: "BENNES", marque: "HOWO" }, { id: "AA-1", famille: "CHANTIER", marque: "PELLE" }];
  const charges = chargesPeriode({
    mouvements: [
      { type: "paiement", montant: -1000000, demande: { id: "a" } },
      { type: "paiement", montant: -3000000, demande: { id: "b" } },
      { type: "paiement", montant: -500000, demande: { id: "c" } },
      { type: "paiement", montant: -200000, demande: { id: "s" } },
    ],
    demandes: {
      a: { type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Moteur", mt: 1000000, engin: "1792LR01" }] },
      b: { type: "ration", sites: ["Gabiadji"] },
      c: { type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Vérin", mt: 500000, engin: "AA-1" }] },
      s: { type: "admin", service: "Administration", sites: ["Siège LS"] },
    },
    salairesSaisis: true,
  });
  const r = coefficients({
    ca: { sites: [{ site: "Tongon", caLs: 10000000 }, { site: "Gabiadji", caLs: 2000000 }], vehicules: [{ nom: "1792LR01", site: "Tongon", caLs: 5000000, jours: 20 }, { nom: "AA-1", site: "Tongon", caLs: 10000000, jours: 10 }, { nom: "ST-9", site: "Tongon", caLs: 100, sousTraitant: "X" }] },
    charges, registre,
    saisies: [nettoyerSaisie({ salaires: { Tongon: 2500000, Gabiadji: "500000" }, amortissements: 1000000, fraisStructure: 300000 })],
  });
  it("coefficient et appréciation par site", () => {
    const t = r.sites.find((s) => s.site === "Tongon");
    expect(t).toMatchObject({ ca: 10000000, maintenance: 1500000, salaires: 2500000, direct: 4000000, coef: 40, marge: 6000000 });
    expect(t.appreciation.libelle).toBe("Excellent");
    expect(t.ratioMaintenance).toBe(15);
    const g = r.sites.find((s) => s.site === "Gabiadji");
    expect(g.coef).toBe(175);
    expect(g.appreciation.libelle).toBe("Critique");
    expect(g.ecarts.map((e) => e.k)).toEqual(["rations"]); // salaires : 25 %, juste à l'objectif
    expect(r.sites.find((s) => s.site === "Siège LS")).toBeUndefined();
  });
  it("ensemble et global (siège, amortissements, frais de structure)", () => {
    expect(r.ensemble).toMatchObject({ ca: 12000000, direct: 7500000, coef: 62.5 });
    expect(r.global).toMatchObject({ structureCaisse: 200000, amortissements: 1000000, fraisStructure: 300000, charges: 9000000, coef: 75, atteint: true });
  });
  it("engins : ratio maintenance / CA par type, sous-traitants exclus", () => {
    expect(r.engins.map((e) => e.nom).sort()).toEqual(["1792LR01", "AA-1"]);
    const b = r.engins.find((e) => e.nom === "1792LR01");
    expect(b).toMatchObject({ ratio: 20, typeEquipement: "benne" });
    expect(b.statut.k).toBe("haut");
    expect(r.engins.find((e) => e.nom === "AA-1").statut.k).toBe("bas");
    expect(r.parType.find((t) => t.k === "benne")).toMatchObject({ engins: 1, ratio: 20 });
  });
  it("points à retenir et export", () => {
    expect(r.points.some((p) => /Gabiadji/.test(p.texte))).toBe(true);
    expect(r.points.some((p) => /vérifier que l'entretien/.test(p.texte))).toBe(true);
    expect(lignesExportPilotage(r, "2026-12").at(-1)[1]).toBe("Ensemble des sites");
  });
  it("masse salariale non saisie signalée", () => {
    const sans = coefficients({ ca: { sites: [{ site: "Tongon", caLs: 1000 }] }, charges: { sites: [] } });
    expect(sans.salairesSaisis).toBe(false);
    expect(sans.points.some((p) => /Masse salariale/.test(p.texte))).toBe(true);
  });
});

describe("périodes et saisie", () => {
  it("mois, trimestres", () => {
    expect(moisDePeriode("2026-T4")).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(moisDePeriode("2026-12")).toEqual(["2026-12"]);
    expect(moisDePeriode("n'importe")).toEqual([]);
    expect(titrePeriode("2026-T4")).toBe("4e trimestre 2026");
    expect(titrePeriode("2026-12")).toBe("décembre 2026");
  });
  it("saisie nettoyée", () => {
    const s = nettoyerSaisie({ salaires: { Tongon: "1 000", "": 5, Gabiadji: -3, "Kasséré-Tongon": 2000 }, amortissements: "12", note: "x".repeat(900) });
    expect(s.salaires.Gabiadji).toBeUndefined();
    expect(s.amortissements).toBe(12);
    expect(s.note).toHaveLength(500);
  });
});
