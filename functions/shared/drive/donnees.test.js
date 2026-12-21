import { describe, it, expect } from "vitest";
import {
  siteActiviteDrive, siteCaisseDrive, clesImmatDrive, couvert, joursDrive, avecCaDrive, rapportsAvecDrive,
  factureDuMois, categorieCaisseDrive, chargesDrive, fusionnerCharges, caVehiculeDrive,
} from "./donnees.js";
import { caParPeriodes } from "../rapports/ca-periodes.js";
import { caEngin, caPersonne } from "../flotte/chiffre-affaires.js";

const CA = {
  couverture: { "2026-12": "2026-12-19", "2026-09": "2026-09-30" },
  lignes: [
    { d: "2026-12-18", a: "TONGON FONONDARA-MINE", i: "AA-111-AA01", m: "Tonnage", q: 42, t: 42, ca: 420000, ls: 420000, st: "" },
    { d: "2026-12-18", a: "TONGON FONONDARA-MINE", i: "215LC01", m: "Tonnage", q: 50, t: 50, ca: 500000, ls: 155500, st: "ESB" },
    { d: "2026-12-18", a: "PFO - SOUBRE", i: "22827WWCI01 / 610194WWCI01", m: "Jour", q: 1, t: 0, ca: 180000, ls: 180000, st: "" },
    { d: "2026-12-18", a: "FONONDARA-BULLDOZER", i: "HXA10349", m: "Mensuel", q: 1, t: 0, ca: 795716, ls: 795716, st: "" },
    { d: "2026-12-20", a: "TONGON PORTE CHAR", i: "1103WWCI01", m: "Jour", q: 1, t: 0, ca: 133333, ls: 133333, st: "" },
    { d: "2026-09-02", a: "TENGRELA", i: "AA-111-AA01", m: "Tonnage", q: 38, t: 38, ca: 266000, ls: 266000, st: "" },
  ],
};

describe("Données du Drive : sites et immatriculations", () => {
  it("range chaque activité du Drive sur un site de l'application", () => {
    expect(siteActiviteDrive("TONGON FONONDARA-MINE")).toBe("Tongon");
    expect(siteActiviteDrive("TONGON-PELLE CATERPILLAR")).toBe("Tongon Machine");
    expect(siteActiviteDrive("FONONDARA-NIVELEUSE")).toBe("Fonondara/Boundiali");
    expect(siteActiviteDrive("PFO SOUBRE - PORTECHAR")).toBe("PFO Soubré");
    expect(siteActiviteDrive("PFO BOUNA")).toBe("PFO-Bouna");
    expect(siteActiviteDrive("PFO GRAND BEREBY BENNE GNT")).toBe("PFO Grand-Béréby");
    expect(siteActiviteDrive("PFO GHANA-ODIENNE")).toBe("Hors site");
    expect(siteActiviteDrive("TENGRELA ROCK")).toBe("Tengréla");
    expect(siteCaisseDrive("PFO SOUBRE")).toBe("PFO Soubré");
    expect(siteCaisseDrive("FONONDARA/BOUNDIALI")).toBe("Fonondara/Boundiali");
    expect(siteCaisseDrive("ORYX GAZ")).toBe("Hors site");
    expect(siteCaisseDrive("")).toBe("Siège LS");
  });
  it("lit les deux plaques d'un tracteur et de sa remorque", () => {
    expect(clesImmatDrive("AA-631-BJ01/2026 1106WWCI01")).toEqual(expect.arrayContaining(["AA631BJ01", "1106WWCI01"]));
  });
  it("une journée n'est couverte que jusqu'au dernier jour saisi du mois", () => {
    expect(couvert(CA.couverture, "2026-12-19")).toBe(true);
    expect(couvert(CA.couverture, "2026-12-20")).toBe(false);
    expect(couvert(CA.couverture, "2026-11-10")).toBe(false);
  });
});

describe("Chiffre d'affaires du jour d'après le Drive", () => {
  it("additionne la saisie par jour et par site ; ignore les forfaits après le dernier jour saisi", () => {
    const j = joursDrive(CA);
    expect([...j.keys()].sort()).toEqual(["2026-09-02", "2026-12-18"]);
    const x = j.get("2026-12-18");
    expect(x.totaux).toEqual({ ca: 1895716, caLs: 1551216, vehiculesTravail: 4 });
    expect(x.sites.find((s) => s.site === "Tongon")).toMatchObject({ ca: 920000, caLs: 575500, camionsTravail: 2 });
  });
  it("le Drive remplace le CA d'un rapport et garde le reste ; une journée sans rapport est ajoutée", () => {
    const j = joursDrive(CA);
    const r = { date: "2026-12-18", moment: "matin", totaux: { ca: 300000, caLs: 300000, personnes: 50 }, sites: [{ site: "Tongon", ca: 300000, personnes: 30 }, { site: "Siège LS", ca: 0, personnes: 20 }] };
    const v = avecCaDrive(r, j.get("2026-12-18"));
    expect(v.totaux.ca).toBe(1895716);
    expect(v.totaux.personnes).toBe(50);
    expect(v.totaux.caApplication).toBe(300000);
    expect(v.sites.find((s) => s.site === "Tongon")).toMatchObject({ ca: 920000, personnes: 30 });
    expect(v.sites.find((s) => s.site === "PFO Soubré").ca).toBe(180000);
    const tous = rapportsAvecDrive([r, { date: "2026-12-19", moment: "matin", totaux: { ca: 5 } }], j);
    expect(tous.find((x) => x.date === "2026-09-02").totaux.ca).toBe(266000);
    expect(tous.find((x) => x.date === "2026-12-19").totaux.ca).toBe(5); // pas de saisie du Drive ce jour-là
  });
  it("la carte du CA : jours du Drive, facturé par mois, mois sans saisie", () => {
    const rapports = rapportsAvecDrive([], joursDrive(CA));
    const fact = { mois: { "2026-12": { ht: 168707986, ttc: 196483423, factures: 7, avoirs: 0 }, "2026-02": { ht: 144750742, ttc: 146225842, factures: 7 } } };
    const p = caParPeriodes({ rapports, aujourdhui: "2026-12-21", premier: "2026-01", premierRapport: "2026-10", factures: fact });
    expect(p.mois.map((m) => m.mois)[11]).toBe("2026-01");
    const dec = p.mois.find((m) => m.mois === "2026-12");
    expect(dec).toMatchObject({ ca: 1895716, joursDrive: 1, factureHt: 168707986, factureTtc: 196483423 });
    expect(dec.manquants).toContain("2026-12-17");
    const fev = p.mois.find((m) => m.mois === "2026-02");
    expect(fev).toMatchObject({ ca: 0, factureHt: 144750742, manquants: [] });
    expect(fev.sansDonnees).toBe(28);
    expect(p.jours.find((x) => x.date === "2026-12-18").drive).toBe(true);
    // Avec un site : pas de facturé (la comptabilité ne le donne pas par site)
    const t = caParPeriodes({ rapports, aujourdhui: "2026-12-21", premier: "2026-01", site: "Tongon", factures: fact });
    expect(t.mois.find((m) => m.mois === "2026-12")).toMatchObject({ ca: 920000, factureHt: null });
  });
  it("facturé d'un mois", () => {
    expect(factureDuMois({ mois: { "2026-10": { ht: 10, ttc: 12, factures: 1, avoirs: 1, clients: { A: 7, B: 3 } } } }, "2026-10"))
      .toEqual({ ht: 10, ttc: 12, factures: 1, avoirs: 1, clients: [{ client: "A", ht: 7 }, { client: "B", ht: 3 }] });
    expect(factureDuMois({}, "2026-10")).toBeNull();
  });
});

describe("Chiffre d'affaires d'un camion et d'un chauffeur d'après le Drive", () => {
  it("le camion prend la saisie du Drive les jours couverts, le calcul de l'application ensuite", () => {
    const cles = new Set(["AA111AA01"]);
    const ca = caEngin({ engin: { id: "AA-111-AA01" }, cles, jours: [{ date: "2026-12-18", site: "Tongon" }, { date: "2026-12-17", site: "Tongon" }, { date: "2026-12-21", site: "Tongon" }],
      drive: CA, aujourdhui: "2026-12-21", depuis: "2026-01-01" });
    const d18 = ca.lignes.find((l) => l.date === "2026-12-18");
    expect(d18).toMatchObject({ montant: 420000, source: "drive" });
    expect(ca.lignes.find((l) => l.date === "2026-09-02")).toMatchObject({ montant: 266000, source: "drive" });
    // 17/12 : couvert par le Drive, mais le camion n'y est pas : pas de CA ce jour-là
    expect(ca.lignes.find((l) => l.date === "2026-12-17")).toBeUndefined();
    // 21/12 : pas couvert, calcul de l'application
    expect(ca.lignes.find((l) => l.date === "2026-12-21")?.source).not.toBe("drive");
    expect(ca.viaDrive).toBe(2);
    expect(caVehiculeDrive(CA, new Set(["610194WWCI01"])).get("2026-12-18").montant).toBe(180000);
  });
  it("le chauffeur reçoit le CA du Drive du camion qu'il a conduit, partagé entre les chauffeurs", () => {
    const j = (nom, date) => ({ date, nom, situation: "en_fonction_camion", details: { vehicule: "AA-111-AA01", site: "Tongon" } });
    const ca = caPersonne({ journees: [j("KONE A", "2026-12-18")], tous: [j("BAMBA B", "2026-12-18")], noms: ["KONE A"], drive: CA, aujourdhui: "2026-12-21" });
    expect(ca.lignes[0]).toMatchObject({ montant: 210000, source: "drive", partage: 2 });
  });
});

describe("Dépenses de caisse du Drive (Pilotage)", () => {
  it("classe chaque sortie de caisse dans une charge, ou la met à part", () => {
    expect(categorieCaisseDrive({ p: "Gasoil" }).cat).toBe("carburant");
    expect(categorieCaisseDrive({ p: "Pièces détachées / réparations", c: "Batteries & électricité" }).cat).toBe("maintenance");
    expect(categorieCaisseDrive({ p: "Pneumatiques" }).cat).toBe("pneus");
    expect(categorieCaisseDrive({ p: "Masse salariale", c: "Salaire" }).cat).toBe("salaires");
    expect(categorieCaisseDrive({ p: "Ration / restauration", n: "Ration" }).cat).toBe("rations");
    expect(categorieCaisseDrive({ p: "EPI / équipements de protection" }).cat).toBe("hse");
    expect(categorieCaisseDrive({ p: "Faux frais de route / contrôle" }).cat).toBe("imprevus");
    expect(categorieCaisseDrive({ p: "TONGON", c: "TONGON", t: "Maintenance" }).cat).toBe("maintenance"); // avril à juin
    expect(categorieCaisseDrive({ p: "Avance / Prêt" }).exclu).toMatch(/Avances/);
    expect(categorieCaisseDrive({ p: "Sous-traitance" }).exclu).toMatch(/Sous-traitance/);
    expect(categorieCaisseDrive({ p: "Dépense Mme SOULAMA" }).exclu).toMatch(/Direction/);
  });
  it("charges par site et par camion, seulement sur les jours couverts ; fusion avec la Caisse de l'application", () => {
    const caisse = {
      couverture: { "2026-11": "2026-11-30" },
      lignes: [
        { d: "2026-11-02", s: "TONGON", p: "Gasoil", mt: 54919, v: "19847WWCI01" },
        { d: "2026-11-02", s: "TONGON", p: "TRAVAUX Mécanique", sv: "Maintenance", mt: 20200, v: "1103wwci01/3138LU01" },
        { d: "2026-11-03", s: "Siège LS", p: "Avance / Prêt", mt: 100000 },
        { d: "2026-11-04", s: "PFO SOUBRE", p: "Masse salariale", mt: 300000 },
        { d: "2026-12-01", s: "TONGON", p: "Gasoil", mt: 999 },
      ],
    };
    const c = chargesDrive(caisse, { de: "2026-11-01", a: "2026-11-30" });
    expect(c.sites.find((s) => s.site === "Tongon")).toMatchObject({ carburant: 54919, maintenance: 20200 });
    expect(c.sites.find((s) => s.site === "PFO Soubré").salaires).toBe(300000);
    expect(c.exclus).toBe(100000);
    expect(c.engins.find((e) => e.cle === "3138LU01").maintenance).toBe(10100);
    const avecSaisie = chargesDrive(caisse, { de: "2026-11-01", a: "2026-11-30", salairesSaisis: true });
    expect(avecSaisie.salairesCaisse).toBe(300000);
    const f = fusionnerCharges({ sites: [{ site: "Tongon", maintenance: 5, details: [] }], engins: [], exclus: 1 }, c);
    expect(f.sites.find((s) => s.site === "Tongon").maintenance).toBe(20205);
    expect(f.exclus).toBe(100001);
  });
});
