// Annonce du matin des camions par le superviseur (Mme SOULAMA, 16/12/2026)
import { describe, it, expect } from "vitest";
import {
  roleCamions, messageRoleCamions, vehiculesDuMatin, appliquerAnnonce, decisionsDepuisAnnonce, journeeDuSite, messageAnnonceManquante,
} from "./cloture.js";

const cfgOps = {
  responsables: [{ uid: "kam", nom: "KAMARA JAMES IBRAHIM" }],
  superviseurs: [{ uid: "sup1", nom: "SUP UN", sites: ["Tongon", "Gabiadji"] }],
};

describe("roleCamions", () => {
  it("responsable des opérations, superviseur de la liste, superviseur par la fonction", () => {
    expect(roleCamions({ uid: "kam" }, cfgOps).role).toBe("responsable");
    const s = roleCamions({ uid: "sup1" }, cfgOps);
    expect(s.role).toBe("superviseur");
    expect(s.sites).toEqual(["Tongon", "Gabiadji"]);
    expect(roleCamions({ uid: "x", fonction: "SUPERVISEUR DE SITE" }, cfgOps).role).toBe("superviseur");
    expect(roleCamions({ uid: "x", fonction: "CHAUFFEUR" }, cfgOps)).toBeNull();
  });
  it("message du rôle matin et soir", () => {
    const m = messageRoleCamions(roleCamions({ uid: "kam" }, cfgOps));
    expect(m).toMatch(/responsable des opérations/);
    expect(m).toMatch(/chaque camion/);
    expect(messageRoleCamions(roleCamions({ uid: "sup1" }, cfgOps), "soir")).toMatch(/ce que vous avez annoncé ce matin/);
    expect(messageRoleCamions(null)).toBe("");
  });
});

describe("vehiculesDuMatin", () => {
  const affectations = [
    { type: "vehicule", nom: "AA-111-BB01", contexte: "Tongon" },
    { type: "vehicule", nom: "AA-222-BB01", contexte: "Gabiadji" },
    { type: "personne", nom: "X", contexte: "Tongon" },
  ];
  const journees = [{ date: "2026-12-16", etat: "declaree", nom: "CHAUFFEUR A", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-333-BB01" } }];
  const parc = [{ cle: "AA111BB01", etat: "panne", motif: "Moteur" }];
  it("affectés au site + pointés, état de la Maintenance", () => {
    const v = vehiculesDuMatin({ affectations, journees, parc, site: "Tongon", date: "2026-12-16" });
    expect(v.map((x) => x.plaque)).toEqual(["AA-333-BB01", "AA-111-BB01"]);
    expect(v[0].chauffeurs).toEqual(["CHAUFFEUR A"]);
    expect(v[1].immobilise).toBe(true);
    expect(v[1].motifMaintenance).toBe("Moteur");
  });
});

describe("appliquerAnnonce", () => {
  const vehicules = [{ cle: "A", plaque: "A" }, { cle: "B", plaque: "B" }];
  it("chaque camion doit avoir une réponse, motif exigé pour l'arrêt", () => {
    expect(appliquerAnnonce(vehicules, { A: { travail: true } }).erreur).toMatch(/B/);
    expect(appliquerAnnonce(vehicules, { A: { travail: true }, B: { travail: false } }).erreur).toMatch(/pourquoi/);
    const ok = appliquerAnnonce(vehicules, { A: { travail: true }, B: { travail: false, motif: "Panne" } });
    expect(ok.erreur).toBeNull();
    expect(ok.vehicules[1].reponse).toEqual({ travail: false, motif: "Panne" });
  });
  it("message de refus", () => {
    expect(messageAnnonceManquante("Tongon", 3)).toMatch(/3 camions/);
  });
});

describe("le soir part de l'annonce du matin", () => {
  const annonce = { vehicules: [{ cle: "AA111BB01", plaque: "AA-111-BB01", travail: false, motif: "Panne" }, { cle: "AA333BB01", plaque: "AA-333-BB01", travail: true }] };
  const journees = [{ id: "j1", date: "2026-12-16", etat: "declaree", nom: "CHAUFFEUR A", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-333-BB01" } }];
  it("véhicules annoncés ajoutés, annonce jointe, proposition tirée de l'annonce", () => {
    const { vehicules } = journeeDuSite({ journees, site: "Tongon", date: "2026-12-16", annonce });
    const arret = vehicules.find((v) => v.plaque === "AA-111-BB01");
    expect(arret.annonce).toEqual({ travail: false, motif: "Panne" });
    expect(arret.proposition.travaille).toBe(false);
    const ok = vehicules.find((v) => v.plaque === "AA-333-BB01");
    expect(ok.annonce.travail).toBe(true);
    const d = decisionsDepuisAnnonce(vehicules);
    expect(d[arret.cle]).toEqual({ travaille: false, duree: null, motif: "Panne" });
    expect(d[ok.cle].travaille).toBe(true);
  });
});
