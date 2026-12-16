import { describe, it, expect } from "vitest";
import { indicateursAccueilOps, quantiteBon, INDICATEURS_OPS } from "./indicateurs-accueil.js";

const actives = [
  { type: "personne", nom: "KONE ALI", cle: "P_KONE ALI", contexte: "Tongon", statut: "actif", depuis: "2026-12-01T08:00:00Z" },
  { type: "personne", nom: "ALI KONE", cle: "P_ALI KONE", contexte: "Tongon", statut: "actif", depuis: "2026-12-01T08:00:00Z" }, // même personne
  { type: "personne", nom: "TRAORE BAKARY", cle: "P_TB", contexte: "Tongon", statut: "actif", depuis: "2026-12-02T08:00:00Z" },
  { type: "personne", nom: "DIALLO SEYDOU", cle: "P_DS", contexte: "Tongon", statut: "actif", depuis: "2026-12-02T08:00:00Z" },
  { type: "personne", nom: "SOW ABDOU", cle: "P_SA", contexte: "PFO Soubré", statut: "actif", depuis: "2026-12-02T08:00:00Z" },
  { type: "personne", nom: "YAO KOFFI", cle: "P_YK", contexte: "Tongon", statut: "actif", depuis: "2026-12-16T09:00:00Z" },
  { type: "vehicule", nom: "AA-001-AA01", contexte: "Tongon", statut: "actif", depuis: "2026-12-01T08:00:00Z" },
  { type: "vehicule", nom: "AA-002-AA01", contexte: "Tongon", statut: "actif", depuis: "2026-12-01T08:00:00Z" },
  { type: "vehicule", nom: "AA-003-AA01", contexte: "Tongon", statut: "actif", nature: "engin", depuis: "2026-12-01T08:00:00Z" },
  { type: "vehicule", nom: "AA-004-AA01", contexte: "PFO Soubré", statut: "actif", depuis: "2026-12-01T08:00:00Z" },
];
const jours = [
  { nom: "KONE ALI", situation: "en_fonction_camion", site: "Tongon", etat: "validee", details: { vehicule: "AA-002-AA01" }, declaration: { recuLe: 2 } },
  { nom: "TRAORE BAKARY", situation: "sans_camion", site: "Tongon", etat: "retournee", declaration: { recuLe: 1 } },
  { nom: "HORS LISTE PERSONNE", situation: "en_fonction_camion", site: "Tongon", etat: "declaree", declaration: { recuLe: 3 } },
];
const base = {
  site: "Tongon", date: "2026-12-16", aujourdhui: "2026-12-16", actives, jours,
  parc: [{ immat: "AA-001-AA01", etat: "panne", motif: "Moteur" }, { immat: "AA-003-AA01", etat: "panne", motif: "Pneu" }],
  convois: [
    { id: "CV-1", contexte: "Tongon", date: "2026-12-16", statut: "arrive", depart: "Tongon", destination: "Korhogo", departAt: 5,
      vehicules: [{ immat: "AA-002-AA01", bl: "BL 12", tonnage: 32 }, { immat: "AA-009-AA01", bl: "" }] },
    { id: "CV-2", contexte: "Tongon", date: "2026-12-16", statut: "prevu", vehicules: [{ immat: "AA-001-AA01", bl: "X" }] },
    { id: "CV-3", contexte: "PFO Soubré", date: "2026-12-16", statut: "en_route", vehicules: [{ immat: "AA-004-AA01", bl: "Y" }] },
  ],
  alertes: [
    { id: "a1", titre: "⛔ Affectation refusée", niveau: "rouge", statut: "active", contexte: "Tongon", at: 1 },
    { id: "a2", titre: "Séjour long", niveau: "orange", statut: "active", contexte: "Tongon", at: 2 },
    { id: "a3", titre: "Ancienne", niveau: "rouge", statut: "resolue", contexte: "Tongon", at: 1, resolution: { at: Date.parse("2026-12-10T10:00:00Z") } },
    { id: "a4", titre: "Autre site", niveau: "rouge", statut: "active", contexte: "PFO Soubré", at: 1 },
  ],
};

describe("Accueil des Opérations : 10 indicateurs (16/12/2026)", () => {
  it("chaque chiffre est le nombre de lignes de sa liste, une personne ou un véhicule une seule fois", () => {
    const r = indicateursAccueilOps(base);
    for (const k of Object.keys(INDICATEURS_OPS)) expect(r[k].nombre).toBe(r[k].lignes.length);
    expect(r.affectes.nombre).toBe(4); // KONE ALI / ALI KONE comptés une fois
    expect(r.pointes.lignes.map((l) => l.nom)).toEqual(["KONE ALI", "HORS LISTE PERSONNE"]); // le retourné n'est pas pointé
    expect(r.apointer.lignes.map((l) => [l.nom, l.etat])).toEqual([["DIALLO SEYDOU", "aucun"], ["TRAORE BAKARY", "retourne"], ["YAO KOFFI", "aucun"]]);
  });
  it("camions : affectés = immobilisés + disponibles ; au travail d'après les convois et le pointage", () => {
    const r = indicateursAccueilOps(base);
    expect(r.vehicules.nombre).toBe(3);
    expect(r.immobilises.lignes.map((v) => v.nom)).toEqual(["AA-001-AA01", "AA-003-AA01"]);
    expect(r.disponibles.lignes.map((v) => [v.nom, v.etat])).toEqual([["AA-002-AA01", "travail"]]);
    expect(r.immobilises.nombre + r.disponibles.nombre).toBe(r.vehicules.nombre);
    // Liste du serveur : un camion pointé au travail n'est plus immobilisé (v463), même si la Maintenance le dit en panne
    const s = indicateursAccueilOps({ ...base, immobilisations: [{ immat: "AA-003-AA01", jours: 4, cause: "Pneu", site: "Tongon" }] });
    expect(s.immobilises.lignes.map((v) => [v.nom, v.jours])).toEqual([["AA-003-AA01", 4]]);
    expect(s.disponibles.nombre).toBe(2);
  });
  it("convois réalisés du jour et leurs bons, avec la quantité et son unité", () => {
    const r = indicateursAccueilOps(base);
    expect(r.convois.lignes.map((c) => [c.id, c.trajet])).toEqual([["CV-1", "Tongon → Korhogo"]]);
    expect(r.bons.lignes.map((b) => [b.bl, b.convoi, b.quantite])).toEqual([["BL 12", "CV-1", "32 t"]]);
    expect(indicateursAccueilOps({ ...base, date: "2026-12-15" }).convois.nombre).toBe(0);
    expect(quantiteBon({ facturation: "voyage", duree: 2 })).toBe("2 voyage(s)");
  });
  it("alertes en cours et prioritaires du site ; un jour passé : ouvertes à la fin de ce jour", () => {
    const r = indicateursAccueilOps(base);
    expect(r.alertes.lignes.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(r.alertes.lignes[0].titre).toBe("Affectation refusée");
    expect(r.prioritaires.lignes.map((a) => a.id)).toEqual(["a1"]);
    const p = indicateursAccueilOps({ ...base, date: "2026-12-05", aujourdhui: "2026-12-16" });
    expect(p.alertes.lignes.map((a) => a.id).sort()).toEqual(["a1", "a2", "a3"]);
  });
  it("jour passé : une affectation prise après ce jour ne compte pas ; pointage illisible = donnée indisponible", () => {
    const r = indicateursAccueilOps({ ...base, date: "2026-12-15" });
    expect(r.affectes.lignes.map((a) => a.nom)).not.toContain("YAO KOFFI");
    expect(r.affectes.note).toMatch(/état actuel/);
    const n = indicateursAccueilOps({ ...base, jours: null });
    expect(n.pointes.indisponible).toBe(true);
    expect(n.apointer).toMatchObject({ indisponible: true, nombre: 0 });
    expect(indicateursAccueilOps({ ...base, jours: undefined }).pointes.chargement).toBe(true);
  });
  it("tous les sites : chacun compté une fois", () => {
    const r = indicateursAccueilOps({ ...base, site: "" });
    expect(r.affectes.nombre).toBe(5);
    expect(r.vehicules.nombre).toBe(4);
    expect(r.alertes.nombre).toBe(3);
  });
});

describe("ce que le superviseur a dit des camions (16/12/2026)", () => {
  it("la clôture du soir l'emporte sur l'annonce du matin, et sur le pointage", async () => {
    const { superviseurDit, texteSuperviseur } = await import("./indicateurs-accueil.js");
    const d = superviseurDit({
      annonces: [{ site: "Tongon", par: "SUP", vehicules: [{ plaque: "AA-1", travail: true }, { plaque: "AA-2", travail: false, motif: "Panne" }] }],
      clotures: [{ site: "Tongon", par: "SUP", vehicules: [{ plaque: "AA-1", service: "jour", decision: { travaille: false, motif: "Pas de chauffeur" } }] }],
    });
    expect(d.get("AA1")).toMatchObject({ moment: "soir", travail: false, motif: "Pas de chauffeur" });
    expect(d.get("AA2")).toMatchObject({ moment: "matin", travail: false });
    expect(texteSuperviseur(d.get("AA2"))).toBe("Annoncé ce matin : pas de travail, Panne (SUP)");
  });
});

describe("l'accueil montre ce que le superviseur a dit", () => {
  it("camion annoncé au travail : au travail (source superviseur), même en panne pour la Maintenance ; arrêt annoncé : sans travail", () => {
    const r = indicateursAccueilOps({ ...base, camionsJour: { annonces: [{ site: "Tongon", par: "SUP", vehicules: [
      { plaque: "AA-001-AA01", travail: true }, { plaque: "AA-002-AA01", travail: false, motif: "Pas de chauffeur" }] }], clotures: [] } });
    const v = Object.fromEntries(r.vehicules.lignes.map((x) => [x.nom, x]));
    expect(v["AA-001-AA01"]).toMatchObject({ etat: "travail", source: "superviseur", ecartMaintenance: true });
    expect(v["AA-002-AA01"]).toMatchObject({ etat: "disponible", source: "superviseur" });
    expect(r.immobilises.nombre + r.disponibles.nombre).toBe(r.vehicules.nombre);
  });
});
