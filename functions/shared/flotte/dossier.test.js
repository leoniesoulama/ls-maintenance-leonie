import { describe, it, expect } from "vitest";
import { accesFlotte, clesEngin, ecrituresEngin, conduiteEngin, conducteursEngin, sitesEngin, saisiesEngin, depensesEngin, resumeEngin, dernierCompteur } from "./dossier.js";

const engin = { id: "AA-721-FZ01", alias: ["WW-1234-CI"] };
const cles = clesEngin(engin);

describe("Module Flotte : accès", () => {
  it("Direction, finances, Maintenance, acteurs des Opérations, support", () => {
    expect(accesFlotte({ roleCaisse: "DG" })).toBe(true);
    expect(accesFlotte({ roleCaisse: "RAF" })).toBe(true);
    expect(accesFlotte({ roleMaintenance: "saisie" })).toBe(true);
    expect(accesFlotte({ uid: "x" }, { acteurUids: ["x"] })).toBe(true);
    expect(accesFlotte({ support: true })).toBe(true);
    expect(accesFlotte({ roleCaisse: "SUP", uid: "y" }, { acteurUids: [] })).toBe(false);
    expect(accesFlotte(null)).toBe(false);
  });
  it("reconnaît l'engin quelle que soit l'écriture", () => {
    expect(ecrituresEngin(engin)).toEqual(["AA-721-FZ01", "WW-1234-CI"]);
    expect(cles.has("AA721FZ01")).toBe(true);
    expect(cles.has("WW1234CI")).toBe(true);
  });
});

describe("Qui a conduit l'engin", () => {
  const convois = [
    { id: "CV1", statut: "arrive", departAt: Date.parse("2026-12-10T07:00:00Z"), contexte: "Tongon", destination: "Korhogo", mission: "Minerai",
      vehicules: [{ immat: "AA721FZ01", chauffeurNom: "KONE ALI", kmDepart: 1000, kmArrivee: 1120, tonnage: 30 }, { immat: "BB-1", chauffeurNom: "X" }] },
    { id: "CV2", statut: "arrive", departAt: Date.parse("2026-12-11T07:00:00Z"), contexte: "Tongon", vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "KONE ALI", suppleant: "P_S", suppleantNom: "SORO BEN" }] },
    { id: "CV3", statut: "prevu", departAt: null, vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "Z" }] },
  ];
  const jours = [
    { date: "2026-12-10", nom: "KONE ALI", etat: "validee", details: { vehicule: "AA-721-FZ01", compteur: 1000, site: "Tongon" } }, // déjà prouvé par le convoi
    { date: "2026-12-12", nom: "TRAORE MOUSSA", etat: "declaree", details: { vehicule: "WW-1234-CI", compteur: 1200, site: "Tongon" }, soir: { compteurFin: 1260 } },
    { date: "2026-12-09", nom: "DIARRA", etat: "validee", details: { vehicule: "CC-9", compteur: 50 }, soir: { compteurFin: 80, changement: { vehicule: "AA-721-FZ01", compteurRemise: 60, compteurPrise: 900 } } },
  ];
  const lignes = conduiteEngin({ convois, jours, cles });
  it("convois partis (suppléant = conducteur réel), pointages non prouvés, changement de camion", () => {
    expect(lignes.map((l) => [l.date, l.nom, l.source])).toEqual([
      ["2026-12-12", "TRAORE MOUSSA", "pointage"],
      ["2026-12-11", "SORO BEN", "convoi"],
      ["2026-12-10", "KONE ALI", "convoi"],
      ["2026-12-09", "DIARRA", "pointage"],
    ]);
    expect(lignes[2].km).toBe(120);
    expect(lignes[1].suppleantDe).toBe("KONE ALI");
    expect(lignes[0].statut).toBe("a_confirmer");
    expect(lignes[3]).toMatchObject({ compteurDebut: 900, compteurFin: 80, trajet: "Camion pris en cours de journée" });
  });
  it("conducteurs : jours et dernier jour", () => {
    const c = conducteursEngin(lignes);
    expect(c[0]).toMatchObject({ nom: "TRAORE MOUSSA", jours: 1, dernier: "2026-12-12" });
    expect(c.find((x) => x.nom === "KONE ALI").jours).toBe(1);
  });
  it("dernier relevé : le plus récent", () => {
    expect(dernierCompteur({ entries: [{ camion: "AA-721-FZ01", ts: "2026-12-01T00:00:00Z", km: 5 }], conduite: lignes, cles })).toMatchObject({ valeur: 1260, source: "Pointage" });
  });
});

describe("Sites, saisies, dépenses", () => {
  it("affectation en cours en tête", () => {
    const s = sitesEngin({ mouvements: [{ contexte: "Fonondara", depuis: 1, jusqu: 5, motifCloture: "Transfert" }], affectation: { statut: "actif", contexte: "Tongon", depuis: 6 } });
    expect(s.map((x) => [x.site, x.enCours])).toEqual([["Tongon", true], ["Fonondara", false]]);
  });
  it("saisies rangées par rubrique, autres engins ignorés", () => {
    const r = saisiesEngin([
      { type: "panne", camion: "AA-721-FZ01", ts: "2026-12-01" }, { type: "vidange", camion: "WW-1234-CI", ts: "2026-11-01" },
      { type: "panne", camion: "ZZ-1", ts: "2026-12-02" }, { type: "piece_changee", camion: "AA721FZ01", ts: "2026-10-01" },
      { type: "document_admin", camion: "AA-721-FZ01", doc_type: "carte_grise", ts: "2026-09-01" },
    ], cles);
    expect(r.pannes).toHaveLength(1);
    expect(r.entretien).toHaveLength(1);
    expect(r.pieces).toHaveLength(1);
    expect(r.documents).toHaveLength(1);
    const res = resumeEngin({ saisies: r, conduite: [], maintenant: Date.parse("2026-12-12") });
    expect(res).toMatchObject({ pannes12mois: 1, derniereVidange: "2026-11-01" });
  });
  it("dépenses : achat et son miroir comptés une fois, refusées exclues", () => {
    const d = depensesEngin({
      achats: [{ id: "A1", num: "PDR-1", statut: "cloturee", paiement: { at: 1 }, lignes: [{ designation: "Filtre", qte: 2, pu: 5000 }] }],
      demandes: [{ id: "pdr-A1", total: 10000, paiement: {} }, { id: "D2", total: 3000, statut: "attente" }, { id: "D3", total: 999, statut: "refuse" }, { id: "E", entrainement: true, total: 1 }],
    });
    expect(d.lignes).toHaveLength(3);
    expect(d.paye).toBe(10000);
    expect(d.engage).toBe(3000);
  });
});
