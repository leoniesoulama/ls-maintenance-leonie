// Accueil « tableau de bord » des Opérations (maquette du 17/10/2026)
import { describe, it, expect } from "vitest";
import { syntheseAccueil, synthesePointageJour, bornesAccueil } from "./accueil.js";

const v = (nom, contexte) => ({ type: "vehicule", cle: `V_${nom}`, nom, contexte, statut: "actif" });
const p = (nom, contexte, poste = "") => ({ type: "personne", cle: `P_${nom}`, nom, contexte, poste, statut: "actif" });
const ligne = (immat, o = {}) => ({ immat, cleVehicule: `V_${immat}`, chauffeur: "P_KOUASSI", tonnage: 30, bl: "BL1", ...o });

describe("Accueil Opérations", () => {
  const actives = [v("A1", "Tongon"), v("A2", "Tongon"), v("A3", "Tongon"), v("B1", "Fonondara"), p("KOUASSI", "Tongon", "CHAUFFEUR PL"), p("KONE", "Tongon", "MECANICIEN"),
    p("YAO", "Fonondara", "CONDUCTEUR D'ENGINS")];
  const parc = [{ cle: "A3", immat: "A3", etat: "panne" }, { cle: "A1", immat: "A1", etat: "operationnel" }];
  const convois = [{ id: "CV1", contexte: "Tongon", date: "2026-10-17", statut: "arrive", vehicules: [ligne("A1"), ligne("A3", { bl: "" })] },
    { id: "CV0", contexte: "Tongon", date: "2026-10-16", statut: "arrive", vehicules: [ligne("A2")] }, { id: "CV2", contexte: "Fonondara", date: "2026-10-17", statut: "prevu", vehicules: [ligne("B1")] }];
  it("chaque camion affecté compté une fois : immobilisé (Maintenance) > en production (convoi parti) > disponible ; CA = tonnage × tarif ; BL manquants", () => {
    const s = syntheseAccueil({ du: "2026-10-17", au: "2026-10-17", actives, parc, convois, tarifs: { Tongon: 5500 },
      pointage: { parSite: { Tongon: { malades: 2 }, Fonondara: { malades: 0 } } }, alertes: [{ statut: "active", contexte: "Tongon" }, { statut: "resolue", contexte: "Tongon" }], anomalies: [{ site: "Tongon", resoluLe: null }] });
    expect([s.camions, s.production, s.disponibles, s.immobilises, s.pctProduction]).toEqual([4, 1, 2, 1, 25]);
    expect([s.chauffeurs, s.chauffeursEnService, s.personnel, s.malades]).toEqual([2, 1, 3, 2]);
    expect([s.convois, s.tonnage, s.ca, s.caIncomplet, s.blManquants, s.anomalies]).toEqual([1, 60, 330000, false, 1, 2]);
    expect(s.sites.map((l) => [l.site, l.camions, l.immobilises, l.malades])).toEqual([["Tongon", 3, 1, 2], ["Fonondara", 1, 0, 0]]);
  });
  it("filtre par site et période ; tarif manquant signalé (CA incomplet)", () => {
    const s = syntheseAccueil({ contexte: "Tongon", du: "2026-10-16", au: "2026-10-17", actives, parc, convois });
    expect([s.camions, s.production, s.convois, s.tonnage, s.ca, s.caIncomplet]).toEqual([3, 2, 2, 90, 0, true]);
  });
  it("synthèse du Pointage par site, sans nom : malades, au travail, repos ; site de l'affectation à défaut", () => {
    const r = synthesePointageJour([{ site: "Tongon", situation: "malade" }, { site: "Tongon", situation: "en_fonction_camion" }, { situation: "malade", affectationOps: { siteAffecte: "Fonondara" } }, { site: "Tongon", situation: "repos" }, { site: "Tongon" }]);
    expect(r).toMatchObject({ Tongon: { declares: 3, travail: 1, repos: 1, malades: 1, conges: 0, autres: 0 }, Fonondara: { declares: 1, travail: 0, repos: 0, malades: 1, conges: 0, autres: 0 } });
  });
  it("périodes : aujourd'hui, 7 derniers jours, mois en cours", () => {
    const t = Date.parse("2026-10-17T10:00:00Z");
    expect([bornesAccueil("jour", t), bornesAccueil("semaine", t), bornesAccueil("mois", t)]).toEqual([{ du: "2026-10-17", au: "2026-10-17" }, { du: "2026-10-11", au: "2026-10-17" }, { du: "2026-10-01", au: "2026-10-17" }]);
  });
});

describe("Facturation des convois (18/10/2026)", () => {
  it("tonnage ou location à la journée / demi-journée ; CA = tonnage × tarif par tonne ou jours × tarif par jour", async () => {
    const { nettoyerLigneConvoi, libelleFacturation } = await import("./index.js");
    const l = nettoyerLigneConvoi({ immat: "A1", facturation: "demi_journee", duree: "3", tonnage: "20", blPhoto: { path: "photos/bl/x.jpg", url: "https://firebasestorage.googleapis.com/x" } });
    expect([l.facturation, l.duree, l.tonnage, l.blPhoto.path, libelleFacturation(l)]).toEqual(["demi_journee", 3, null, "photos/bl/x.jpg", "3 demi-j. location"]);
    expect(nettoyerLigneConvoi({ blPhoto: { path: "ailleurs/x.jpg", url: "https://x" } }).blPhoto).toBeNull();
    const convois = [{ id: "C", contexte: "Tongon", date: "2026-10-18", statut: "arrive", vehicules: [
      { immat: "A1", cleVehicule: "V_A1", chauffeur: "P1", facturation: "jour", duree: 2, bl: "B" },
      { immat: "A2", cleVehicule: "V_A2", chauffeur: "P2", facturation: "demi_journee", duree: 1, bl: "B" },
      { immat: "A3", cleVehicule: "V_A3", chauffeur: "P3", tonnage: 10, bl: "B" }] }];
    const s = syntheseAccueil({ du: "2026-10-18", au: "2026-10-18", convois, tarifs: { Tongon: 5000 }, tarifsJour: { Tongon: 200000 } });
    expect([s.tonnage, s.location, s.ca, s.caIncomplet]).toEqual([10, 2.5, 550000, false]);
    expect(syntheseAccueil({ du: "2026-10-18", au: "2026-10-18", convois, tarifs: { Tongon: 5000 } }).caIncomplet).toBe(true);
  });
});

describe("bons au voyage et au mois (12/12/2026, tableau de bord de Mme TANO)", () => {
  it("quantité, libellé et CA estimé selon le tarif du site", async () => {
    const { nettoyerLigneConvoi, libelleFacturation, libelleQuantite } = await import("./index.js");
    const v = nettoyerLigneConvoi({ immat: "AA-1", facturation: "voyage", duree: "3", bl: "B1" });
    const m = nettoyerLigneConvoi({ immat: "AA-2", facturation: "mois", duree: "1", bl: "B2" });
    expect([v.facturation, v.duree, libelleFacturation(v), libelleQuantite("voyage")]).toEqual(["voyage", 3, "3 voyage(s)", "Nombre de voyages"]);
    expect(libelleFacturation(m)).toBe("1 mois location");
    const convois = [{ contexte: "PFO Grand-Béréby", statut: "arrive", depart: { at: Date.UTC(2026, 11, 10, 8) }, date: "2026-12-10", vehicules: [v, m] }];
    const s = syntheseAccueil({ du: "2026-12-10", au: "2026-12-10", convois, tarifsVoyage: { "PFO Grand-Béréby": 400000 }, tarifsMois: { "PFO Grand-Béréby": 9000000 } });
    expect(s.sites.find((x) => x.site === "PFO Grand-Béréby").ca).toBe(3 * 400000 + 9000000);
  });
});

describe("Pointage visible dans les Opérations (13/12/2026)", () => {
  const jours = [
    { site: "Tongon", situation: "sans_camion", etat: "validee", fonction: "CHAUFFEUR PL" },
    { site: "Tongon", situation: "en_fonction_camion", etat: "declaree", fonction: "OPERATEUR NIVELEUSE" },
    { site: "Tongon", situation: "repos", etat: "declaree" },
    { site: "Tongon", situation: "mixte", etat: "retournee", fonction: "CHAUFFEUR" },
    { site: "TONGON", situation: "sans_camion", etat: "validee", fonction: "MECANICIEN" },
    { date: "2026-12-13", etat: "attendu" },
  ];
  it("compte les confirmés, les journées en attente de validation et les chauffeurs au travail", () => {
    const n = synthesePointageJour(jours).Tongon;
    expect(n).toMatchObject({ declares: 5, confirmes: 2, enAttente: 2, retournes: 1, chauffeurs: 3, travail: 4, repos: 1 });
  });
  it("l'accueil des Opérations montre les pointés du site, même sans affectation ni convoi", () => {
    const s = syntheseAccueil({ contexte: "Tongon", du: "2026-12-13", au: "2026-12-13", pointage: { parSite: synthesePointageJour(jours) } });
    expect(s.pointes).toBe(5);
    expect(s.pointesConfirmes).toBe(2);
    expect(s.pointesEnAttente).toBe(2);
    expect(s.chauffeursEnService).toBe(3);
    const autre = syntheseAccueil({ contexte: "PFO Soubré", du: "2026-12-13", au: "2026-12-13", pointage: { parSite: synthesePointageJour(jours) } });
    expect(autre.pointes).toBe(0);
  });
  it("une ancienne synthèse sans le détail compte le reste en attente", () => {
    const s = syntheseAccueil({ du: "2026-12-13", au: "2026-12-13", pointage: { parSite: { Tongon: { declares: 10, malades: 0 } } } });
    expect(s.pointes).toBe(10);
    expect(s.pointesEnAttente).toBe(10);
  });
});

describe("Tableau de bord du site (13/12/2026)", () => {
  it("véhicules au travail (convoi ou pointage), en panne, disponibles ; personnes par situation", async () => {
    const { syntheseAccueil, vehiculesDuPointage } = await import("./accueil.js");
    const actives = [
      { statut: "actif", type: "vehicule", nom: "AA-1", contexte: "Tongon" },
      { statut: "actif", type: "vehicule", nom: "AA-2", contexte: "Tongon" },
      { statut: "actif", type: "vehicule", nom: "AA-3", contexte: "Tongon" },
      { statut: "actif", type: "personne", nom: "A", cle: "P_A", contexte: "Tongon" },
      { statut: "actif", type: "personne", nom: "B", cle: "P_B", contexte: "Tongon" },
      { statut: "actif", type: "personne", nom: "C", cle: "P_C", contexte: "Tongon" },
    ];
    const parc = [{ immat: "AA-3", etat: "panne", motif: "Moteur" }];
    const jours = [{ situation: "en_fonction_camion", details: { vehicule: "AA-1" }, etat: "validee" }, { situation: "repos", etat: "declaree" }];
    const s = syntheseAccueil({ contexte: "Tongon", du: "2026-12-13", au: "2026-12-13", actives, parc,
      vehiculesPointes: vehiculesDuPointage(jours),
      pointage: { parSite: { Tongon: { declares: 2, travail: 1, repos: 1, malades: 0, conges: 0, autres: 0, confirmes: 1 } } } });
    expect(s.production).toBe(1);
    expect(s.immobilises).toBe(1);
    expect(s.disponibles).toBe(1);
    expect(s.vehicules.map((v) => [v.nom, v.etat, v.source])).toEqual([["AA-3", "panne", ""], ["AA-1", "travail", "pointage"], ["AA-2", "disponible", ""]]);
    expect(s).toMatchObject({ travail: 1, repos: 1, nonPointes: 1 });
  });
});
