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

import { reparationsPourPointage, controlerReponsesChauffeur, appliquerReponseReparation } from "./reparation.js";
describe("Confirmation de la réparation (16/12/2026)", () => {
  const rep = { id: "r1", cle: "AA1", immat: "AA-1", statut: "a_confirmer", chauffeursCles: ["ALI KONE"], par: { uid: "meca", nom: "SAMBLE" }, superviseur: null, chauffeur: null };
  const cleNom = (s) => String(s).split(" ").sort().join(" ");
  it("chauffeur sur le camion : obligatoire ; dernier chauffeur ailleurs : facultatif", () => {
    expect(reparationsPourPointage({ reparations: [rep], vehicule: "aa-1", nom: "BAMBA", cleNom }).obligatoires).toHaveLength(1);
    const f = reparationsPourPointage({ reparations: [rep], vehicule: "BB-2", nom: "KONE ALI", cleNom });
    expect([f.obligatoires.length, f.facultatives.length]).toEqual([0, 1]);
    expect(reparationsPourPointage({ reparations: [{ ...rep, chauffeur: { reponse: "oui" } }], vehicule: "AA-1", cleNom }).obligatoires).toHaveLength(0);
  });
  it("réponse obligatoire ; « non » avec motif, et pas « avec camion »", () => {
    const o = [rep];
    expect(controlerReponsesChauffeur({ obligatoires: o, reponses: {}, situation: "en_fonction_camion" })).toMatch(/confirmez/);
    expect(controlerReponsesChauffeur({ obligatoires: o, reponses: { r1: { reponse: "non", motif: "fume encore" } }, situation: "en_fonction_camion" })).toMatch(/sans camion/);
    expect(controlerReponsesChauffeur({ obligatoires: o, reponses: { r1: { reponse: "non" } }, situation: "sans_camion" })).toMatch(/ne va pas/);
    expect(controlerReponsesChauffeur({ obligatoires: o, reponses: { r1: { reponse: "oui" } }, situation: "en_fonction_camion" })).toBeNull();
    expect(controlerReponsesChauffeur({ facultatives: o, reponses: {}, situation: "repos" })).toBeNull();
  });
  it("deux « oui » : confirmée ; un « non » : contestée ; jamais le maintenancier lui-même", () => {
    const a = appliquerReponseReparation(rep, { role: "superviseur", reponse: "oui", par: { uid: "sup", nom: "S" }, at: 1 });
    expect(a.statut).toBe("a_confirmer");
    expect(appliquerReponseReparation(a, { role: "chauffeur", reponse: "oui", par: { uid: "c", nom: "C" }, at: 2 }).statut).toBe("confirmee");
    expect(appliquerReponseReparation(rep, { role: "chauffeur", reponse: "non", motif: "Fume encore", par: { uid: "c" }, at: 2 }).statut).toBe("contestee");
    expect(() => appliquerReponseReparation(rep, { role: "superviseur", reponse: "oui", par: { uid: "meca" }, at: 1 })).toThrow(/propre/);
    expect(() => appliquerReponseReparation(a, { role: "superviseur", reponse: "oui", par: { uid: "x" }, at: 1 })).toThrow(/déjà/);
  });
});

describe("Fermeture d'une panne (21/12/2026)", async () => {
  const R = await import("./reparation.js");
  const now = Date.parse("2026-12-21T15:00:00Z");
  it("Loïc peut affecter et fermer", () => {
    expect(R.peutAffecterPanne({ nom: "Bouandzi Isaac Loïc Kevane (Assistant)" })).toBe(true);
    expect(R.peutAffecterPanne({ nom: "KONE ALI", roleCaisse: "SUP" })).toBe(false);
  });
  it("qui, quand, complète ou non", () => {
    const ok = { note: "Démarreur changé", reparateurs: ["A"], date: "2026-12-21T14:00", complete: true };
    expect(R.controlerFermeture(ok, { maintenant: now })).toBeNull();
    expect(R.controlerFermeture({ ...ok, date: "2026-12-22T14:00" }, { maintenant: now })).toMatch(/futur/);
    expect(R.controlerFermeture({ ...ok, date: "2026-12-20T14:00" }, { maintenant: now, debut: Date.parse("2026-12-21T08:00:00Z") })).toMatch(/avant la déclaration/);
    expect(R.controlerFermeture({ ...ok, complete: undefined }, { maintenant: now })).toMatch(/toute la panne/);
    expect(R.controlerFermeture({ ...ok, complete: false, reste: "Alternateur" }, { maintenant: now })).toMatch(/en attendant/);
    expect(R.controlerFermeture({ ...ok, complete: false, reste: "Alternateur", roule: false }, { maintenant: now })).toBeNull();
    expect(R.nettoyerReparateurs(["A (Mécanicien)", "A", " "])).toEqual(["A"]);
  });
});

// ---------------------------------------------------------------- Ration bloquée et HSE (30/12/2026)
import { blocageReparation, texteBlocageReparation, rolesPourReparation, hseDemandePour, heuresRestantesSuperviseur, DEBUT_BLOCAGE_REPARATION } from "./reparation.js";
describe("réparation à confirmer : ration bloquée (30/12/2026)", () => {
  const at = DEBUT_BLOCAGE_REPARATION + 3600000;
  const r = { id: "R1", immat: "AA-1", statut: "a_confirmer", at, par: { uid: "m1" }, chauffeursCles: ["BARRO KARAMOKO"], superviseursCles: ["STONE PANA"], superviseursAttendus: [{ uid: "s1", nom: "STONE PANA" }], hseDemande: true };
  const cle = (s) => String(s).trim().toUpperCase().split(/\s+/).sort().join(" ");
  const r2 = { ...r, chauffeursCles: [cle("BARRO KARAMOKO")], superviseursCles: [cle("STONE PANA")] };
  it("le chauffeur sans réponse est bloqué tout de suite", () => {
    const b = blocageReparation([r2], "KARAMOKO BARRO", at + 1000, cle);
    expect(b.role).toBe("chauffeur");
    expect(texteBlocageReparation(b)).toMatch(/chauffeur/);
  });
  it("le superviseur seulement après 72 h, puis plus après sa réponse", () => {
    expect(blocageReparation([r2], "STONE PANA", at + 71 * 3600000, cle)).toBeNull();
    expect(blocageReparation([r2], "STONE PANA", at + 73 * 3600000, cle).role).toBe("superviseur");
    expect(blocageReparation([{ ...r2, superviseur: { reponse: "oui" } }], "STONE PANA", at + 80 * 3600000, cle)).toBeNull();
    expect(heuresRestantesSuperviseur(r2, at + 70 * 3600000)).toBe(2);
  });
  it("une réparation d'avant le 31/12/2026 ou déjà confirmée ne bloque personne", () => {
    expect(blocageReparation([{ ...r2, at: DEBUT_BLOCAGE_REPARATION - 1 }], "BARRO KARAMOKO", at, cle)).toBeNull();
    expect(blocageReparation([{ ...r2, statut: "confirmee" }], "BARRO KARAMOKO", at, cle)).toBeNull();
    expect(blocageReparation([{ ...r2, chauffeur: { reponse: "non" } }], "BARRO KARAMOKO", at, cle)).toBeNull();
  });
  it("rôles : chauffeur, superviseur, HSE à Tongon et Fonondara ; jamais le maintenancier", () => {
    expect(rolesPourReparation(r2, { uid: "x", cle: cle("BARRO KARAMOKO") })).toEqual(["chauffeur"]);
    expect(rolesPourReparation(r2, { uid: "s1" })).toEqual(["superviseur"]);
    expect(rolesPourReparation(r2, { uid: "a", hse: true })).toEqual(["hse"]);
    expect(rolesPourReparation({ ...r2, hseDemande: false }, { uid: "a", hse: true })).toEqual([]);
    expect(rolesPourReparation(r2, { uid: "m1", superviseur: true })).toEqual([]);
    expect(hseDemandePour("Tongon")).toBe(true);
    expect(hseDemandePour("Fonondara/Boundiali")).toBe(true);
    expect(hseDemandePour("PFO Soubré")).toBe(false);
  });
  it("le HSE répond : un « non » conteste, un « oui » ne suffit pas sans le superviseur et le chauffeur", () => {
    const oui = appliquerReponseReparation(r2, { role: "hse", reponse: "oui", par: { uid: "a" }, at });
    expect(oui.statut).toBe("a_confirmer");
    expect(appliquerReponseReparation(r2, { role: "hse", reponse: "non", motif: "feu HS", par: { uid: "a" }, at }).statut).toBe("contestee");
    expect(() => appliquerReponseReparation({ ...r2, hseDemande: false }, { role: "hse", reponse: "oui", par: { uid: "a" }, at })).toThrow();
  });
});
