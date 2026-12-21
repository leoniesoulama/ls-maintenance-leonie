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
    // Sur le site = pointés sur le site (au travail ou non) ; une affectation seule ne compte pas (16/12/2026)
    expect(r.surplace.lignes.map((l) => l.nom)).toEqual(["HORS LISTE PERSONNE", "KONE ALI"]); // le retourné n'est pas sur le site
    expect(r.autravail.nombre + r.pasautravail.nombre).toBe(r.surplace.nombre);
  });
  it("camions sur le site = preuve du jour (pointage, convoi, superviseur, immobilisation) ; une affectation seule ne compte pas", () => {
    const r = indicateursAccueilOps(base);
    // AA-001 et AA-003 sont affectés mais rien ne prouve leur présence ; AA-009 est parti en convoi sans affectation
    expect(r.vehicules.lignes.map((v) => v.nom).sort()).toEqual(["AA-002-AA01", "AA-009-AA01"]);
    expect(r.vehicules.lignes.find((v) => v.nom === "AA-002-AA01").preuves).toEqual(["Pointé par KONE ALI", "Convoi CV-1"]);
    expect(r.immobilises.nombre).toBe(0);
    expect(r.immobilises.nombre + r.disponibles.nombre).toBe(r.vehicules.nombre);
    // Liste du serveur : un camion pointé au travail n'est plus immobilisé (v463), même si la Maintenance le dit en panne
    const s = indicateursAccueilOps({ ...base, immobilisations: [{ immat: "AA-003-AA01", jours: 4, cause: "Pneu", site: "Tongon" }] });
    expect(s.immobilises.lignes.map((v) => [v.nom, v.jours])).toEqual([["AA-003-AA01", 4]]);
    expect(s.disponibles.nombre).toBe(2);
    expect(s.vehicules.nombre).toBe(3);
  });
  it("convois réalisés du jour et leurs bons, avec la quantité et son unité", () => {
    const r = indicateursAccueilOps(base);
    expect(r.convois.lignes.map((c) => [c.id, c.trajet])).toEqual([["CV-1", "Tongon → Korhogo"]]);
    expect(r.bons.lignes.map((b) => [b.bl, b.convoi, b.quantite])).toEqual([["BL 12", "CV-1", "32 t"]]);
    expect(indicateursAccueilOps({ ...base, date: "2026-12-15" }).convois.nombre).toBe(0);
    expect(quantiteBon({ facturation: "voyage", duree: 2 })).toBe("2 voyage(s)");
  });
  it("bons de travail du pointage comptés avec les BL des convois (19/12/2026)", () => {
    const bonsTravail = [
      { cle: "AA002AA01_2026-12-16_jour", plaque: "AA-002-AA01", date: "2026-12-16", service: "jour", site: "Tongon", statut: "attendu", chauffeurs: ["KONE ALI"] },
      { cle: "AA005AA01_2026-12-16_nuit", plaque: "AA-005-AA01", date: "2026-12-16", service: "nuit", site: "Tongon", statut: "recu", numero: "B-77" },
      { cle: "AA006AA01_2026-12-16_jour", plaque: "AA-006-AA01", date: "2026-12-16", site: "Tongon", statut: "non_produit", motif: "Panne" },
      { cle: "AA007AA01_2026-12-16_jour", plaque: "AA-007-AA01", date: "2026-12-16", site: "Tongon", statut: "annule" },
      { cle: "AA008AA01_2026-12-16_jour", plaque: "AA-008-AA01", date: "2026-12-16", site: "PFO Soubré", statut: "attendu" },
    ];
    const r = indicateursAccueilOps({ ...base, bonsTravail });
    // Le BL du convoi CV-1 complète le bon de travail du même camion : un seul bon pour AA-002
    expect(r.bons.lignes.map((b) => [b.immat, b.statut, b.bl, b.convoi])).toEqual([["AA-002-AA01", "attendu", "BL 12", "CV-1"], ["AA-005-AA01", "recu", "B-77", ""]]);
    expect(r.bons.nombre).toBe(2);
    expect(r.bons.sansBon.map((b) => b.immat)).toEqual(["AA-006-AA01"]);
    expect(r.bons.attendus).toBe(1);
    // Tous les sites : le bon de PFO Soubré compte aussi
    expect(indicateursAccueilOps({ ...base, site: "", bonsTravail }).bons.lignes.map((b) => b.immat)).toContain("AA-008-AA01");
    // Bons illisibles : les BL des convois seuls, avec une note
    const n = indicateursAccueilOps({ ...base, bonsTravail: null });
    expect(n.bons.nombre).toBe(1);
    expect(n.bons.note).toMatch(/illisibles/);
  });
  it("alertes en cours et prioritaires du site ; un jour passé : ouvertes à la fin de ce jour", () => {
    const r = indicateursAccueilOps(base);
    expect(r.alertes.lignes.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(r.alertes.lignes[0].titre).toBe("Affectation refusée");
    expect(r.prioritaires.lignes.map((a) => a.id)).toEqual(["a1"]);
    const p = indicateursAccueilOps({ ...base, date: "2026-12-05", aujourdhui: "2026-12-16" });
    expect(p.alertes.lignes.map((a) => a.id).sort()).toEqual(["a1", "a2", "a3"]);
  });
  it("pointage illisible = donnée indisponible ; en lecture = chargement", () => {
    const n = indicateursAccueilOps({ ...base, jours: null });
    expect(n.surplace.indisponible).toBe(true);
    expect(n.autravail).toMatchObject({ indisponible: true, nombre: 0 });
    expect(indicateursAccueilOps({ ...base, jours: undefined }).surplace.chargement).toBe(true);
  });
  it("sur le site, au travail ou non ; ni congé, ni mission, ni affectation seule ; pareil au siège", () => {
    const jours = [
      { nom: "A TRAVAIL", situation: "sans_camion", site: "Tongon", etat: "validee" },
      { nom: "B REPOS", situation: "repos", site: "Tongon", etat: "declaree" },
      { nom: "C MALADE", situation: "malade", site: "Tongon", etat: "validee" },
      { nom: "D CONGE", situation: "conge", site: "Tongon", etat: "validee" },
      { nom: "E MISSION", situation: "mission", site: "Tongon", etat: "validee" },
      { nom: "F BUREAU", situation: "sans_camion", site: "Siège LS", etat: "validee" },
    ];
    const r = indicateursAccueilOps({ ...base, jours });
    expect(r.surplace.lignes.map((l) => l.nom)).toEqual(["A TRAVAIL", "B REPOS", "C MALADE"]);
    expect(r.autravail.lignes.map((l) => l.nom)).toEqual(["A TRAVAIL"]);
    expect(r.pasautravail.lignes.map((l) => l.nom)).toEqual(["B REPOS", "C MALADE"]);
    const s = indicateursAccueilOps({ ...base, site: "Siège LS", jours });
    expect(s.surplace.lignes.map((l) => l.nom)).toEqual(["F BUREAU"]);
  });
  it("tous les sites : chacun compté une fois", () => {
    const r = indicateursAccueilOps({ ...base, site: "" });
    expect(r.surplace.nombre).toBe(2);
    expect(r.vehicules.nombre).toBe(3);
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

describe("un bon de travail du jour = le camion a travaillé (21/12/2026)", () => {
  it("bon attendu : au travail même si le superviseur a annoncé « pas de travail » le matin ; « Pas de bon » : sans travail", () => {
    const r = indicateursAccueilOps({ ...base, camionsJour: { annonces: [{ site: "Tongon", par: "SUP", vehicules: [
      { plaque: "AA-002-AA01", travail: false, motif: "Arrêt demandé par le client" }] }], clotures: [] },
      bonsTravail: [
        { cle: "AA002AA01_2026-12-16_jour", plaque: "AA-002-AA01", date: "2026-12-16", service: "jour", site: "Tongon", statut: "attendu" },
        { cle: "AA005AA01_2026-12-16_jour", plaque: "AA-005-AA01", date: "2026-12-16", service: "jour", site: "Tongon", statut: "attendu" },
        { cle: "AA006AA01_2026-12-16_jour", plaque: "AA-006-AA01", date: "2026-12-16", service: "jour", site: "Tongon", statut: "non_produit", motif: "Superviseur : Panne" },
      ] });
    const v = Object.fromEntries(r.vehicules.lignes.map((x) => [x.nom, x]));
    expect(v["AA-002-AA01"]).toMatchObject({ etat: "travail", source: "bon" });
    expect(v["AA-005-AA01"]).toMatchObject({ etat: "travail", source: "bon", site: "Tongon" });
    expect(v["AA-006-AA01"]).toMatchObject({ etat: "disponible", source: "bon" });
    expect(r.bons.nombre).toBeGreaterThanOrEqual(2);
  });
});
