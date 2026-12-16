import { describe, it, expect } from "vitest";
import { pannesDuSite, reparerMateriel, peutDeclarerRepare, controlerRepare, chauffeursDeLaPanne, declarantDe, estOuverte } from "./reparation.js";
import { analyseImmobilisations } from "../immobilisations.js";

const T = Date.parse("2026-12-16T10:00:00Z");

describe("Pannes du site et « Réparé » (16/12/2026)", () => {
  const entries = [
    { id: "p1", type: "panne", camion: "AA-1", site: "Tongon", statut: "en_cours", ts: T - 2 * 86400000, origine: "pointage", declarant: { uid: "c1", nom: "KONE ALI" }, chauffeur_nom: "KONE ALI", description: "Moteur", ticket_numero: "PAN-2026-12-0001" },
    { id: "p2", type: "panne", camion: "BB-2", site: "Tongon", statut: "termine", closed_at: "2026-12-15", ts: T },
    { id: "p3", type: "panne", camion: "CC-3", site: "Fonondara/Boundiali", statut: "en_cours", ts: T, maintenancier: "SAMBLE MOHAMED (Maintenance)" },
    { id: "p4", type: "accident", camion: "DD-4", site: "Tongon", statut: "en_cours", ts: T, accident_immobilise: false },
    { id: "p5", type: "panne", camion: "AA-1", site: "Tongon", statut: "en_cours", ts: T, doublon_de: "p1" },
  ];
  it("seules les pannes ouvertes, sans doublon ; un accident seulement s'il immobilise", () => {
    expect(entries.filter(estOuverte).map((e) => e.id)).toEqual(["p1", "p3"]);
  });
  it("filtre par site ; le site du jour du camion (preuve) l'emporte sur celui de la déclaration", () => {
    expect(pannesDuSite({ entries, site: "Tongon", maintenant: T }).map((l) => l.immat)).toEqual(["AA-1"]);
    const presences = new Map([["CC3", { site: "Tongon" }]]);
    expect(pannesDuSite({ entries, site: "Tongon", presences, maintenant: T }).map((l) => l.immat).sort()).toEqual(["AA-1", "CC-3"]);
    expect(pannesDuSite({ entries, maintenant: T })).toHaveLength(2);
  });
  it("qui a déclaré : le chauffeur au Pointage, ou la Maintenance", () => {
    const [l] = pannesDuSite({ entries, site: "Tongon", maintenant: T });
    expect(l).toMatchObject({ origine: "Déclarée par le chauffeur (Pointage)", declarant: "KONE ALI", numero: "PAN-2026-12-0001", jours: 2, chauffeurs: ["KONE ALI"] });
    expect(declarantDe(entries[2])).toEqual({ origine: "Déclarée par la Maintenance", nom: "SAMBLE MOHAMED" });
  });
  it("camions immobilisés vus seulement au pointage : ajoutés une fois, sans ticket", () => {
    const immobilisations = [
      { immat: "EE-5", site: "Tongon", depuis: "2026-12-15", jours: 2, cause: "Panne : Freins", sources: ["pointage"], chauffeur: "OUATTARA BRAHIMA" },
      { immat: "AA-1", site: "Tongon", depuis: "2026-12-14", jours: 3, cause: "x", sources: ["pointage"] },
      { immat: "FF-6", site: "Tongon", depuis: "2026-12-10", jours: 7, cause: "y", sources: ["maintenance"] },
    ];
    const l = pannesDuSite({ entries, immobilisations, site: "Tongon", maintenant: T });
    expect(l.map((x) => `${x.immat}:${x.sorte}`)).toEqual(["AA-1:ticket", "EE-5:pointage"]);
    expect(l[1]).toMatchObject({ chauffeurs: ["OUATTARA BRAHIMA"], description: "Panne : Freins" });
  });
  it("chauffeurs à prévenir : chauffeur présent, déclarant, signalements", () => {
    const c = chauffeursDeLaPanne({ ...entries[0], signalements: [{ origine: "pointage", par: { uid: "c2", nom: "BAMBA ISSA" }, chauffeur: "BAMBA ISSA" }] });
    expect(c.noms).toEqual(["KONE ALI", "BAMBA ISSA"]);
    expect(c.uids).toEqual(["c1", "c2"]);
  });
  it("droits : maintenanciers, responsable, Direction, M. Boris ; pas un chauffeur ni un superviseur", () => {
    expect(peutDeclarerRepare({ uid: "m", roleMaintenance: "saisie" })).toBe(true);
    expect(peutDeclarerRepare({ uid: "b", roleCaisse: "TECH" })).toBe(true);
    expect(peutDeclarerRepare({ uid: "d", roleCaisse: "DG" })).toBe(true);
    expect(peutDeclarerRepare({ uid: "s", roleCaisse: "SUP" })).toBe(false);
    expect(peutDeclarerRepare({ uid: "x", roleMaintenance: "consultation" })).toBe(false);
    expect(peutDeclarerRepare({ uid: "r" }, { maintenance: [{ uid: "r" }] })).toBe(true);
    expect(controlerRepare({ note: "  " })).toMatch(/Indiquez/);
    expect(controlerRepare({ note: "Joint de culasse changé" })).toBeNull();
  });
  it("Réparé : opérationnel tout de suite, épisode clos, sans attestation", () => {
    const m = { immat: "AA-1", etat: "panne", episode: { id: "e", debut: T - 86400000, motifs: [] }, panneActive: "p1" };
    const r = reparerMateriel(m, { par: { uid: "m", nom: "SAMBLE" }, at: T, note: "Démarreur changé" });
    expect(r.materiel).toMatchObject({ etat: "operationnel", panneActive: null, episode: null, repareLe: T, motif: "Réparé : Démarreur changé" });
    expect(r.episodeClos.fin).toBe(T);
    expect(r.notification).toBe("retour");
    expect(reparerMateriel({ immat: "X", etat: "operationnel" }, { par: {}, at: T, note: "ok" }).evenement).toBeNull();
  });
  it("après « Réparé », la panne vue au pointage ne compte plus parmi les immobilisés", () => {
    const jours = [{ cle: "u:a", nom: "KONE ALI", date: "2026-12-15", etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" },
      soir: { journee: { reponse: "panne", complete: false, empeche: true, motif: "Moteur" } } }];
    expect(analyseImmobilisations({ parc: [], jours, aujourdhui: "2026-12-16" }).liste).toHaveLength(1);
    const parc = [{ cle: "AA1", immat: "AA-1", etat: "operationnel", repareLe: T }];
    expect(analyseImmobilisations({ parc, jours, aujourdhui: "2026-12-16" }).liste).toHaveLength(0);
    // Une nouvelle panne déclarée après la réparation compte de nouveau
    const plusTard = [...jours, { ...jours[0], date: "2026-12-17" }];
    expect(analyseImmobilisations({ parc, jours: plusTard, aujourdhui: "2026-12-17" }).liste).toHaveLength(1);
  });
});
