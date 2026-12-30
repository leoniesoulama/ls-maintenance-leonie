import { describe, it, expect } from "vitest";
import { groupeDePoste, listeSiteOps, controlerDemandeRation, debutSejour, programmeSejour } from "./liste-site.js";
import { indicateursAccueilOps } from "./indicateurs-accueil.js";

const jour = (nom, extra = {}) => ({ id: `2026-12-28_n:${nom}`, cle: `n:${nom}`, nom, date: "2026-12-28", site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: {}, ...extra });

describe("groupeDePoste", () => {
  it("range chaque poste dans son groupe", () => {
    expect(groupeDePoste("CHAUFFEUR")).toBe("chauffeurs");
    expect(groupeDePoste("CHAUFFEUR PORTE-CHAR")).toBe("chauffeurs");
    expect(groupeDePoste("Opérateur de pelle")).toBe("operateurs");
    expect(groupeDePoste("", "CONDUITE D'ENGINS")).toBe("operateurs");
    expect(groupeDePoste("MECANICIEN")).toBe("maintenance");
    expect(groupeDePoste("Superviseur")).toBe("encadrement");
    expect(groupeDePoste("Responsable HSE")).toBe("encadrement");
    expect(groupeDePoste("Agent HSE")).toBe("hse");
    expect(groupeDePoste("DEBACHEUR")).toBe("manutention");
    expect(groupeDePoste("Coursier")).toBe("coursiers");
    expect(groupeDePoste("Gardien")).toBe("autres");
  });
});

describe("listeSiteOps", () => {
  const jours = [
    jour("KONE BANGALI", { fonction: "CHAUFFEUR", details: { vehicule: "1745KE01" }, photoAgent: { url: "https://x/p.jpg" } }),
    jour("SAVANE ALPHA", { fonction: "CHAUFFEUR", etat: "declaree", details: { vehicule: "AA-075-JV01" }, demandeRation: { statut: "attente", at: 1 } }),
    jour("SAMBLE MOHAMED", { fonction: "MECANICIEN", situation: "sans_camion" }),
  ];
  const ind = indicateursAccueilOps({ site: "Tongon", date: "2026-12-28", aujourdhui: "2026-12-28", jours,
    immobilisations: [{ immat: "AA-075-JV01", site: "Tongon", jours: 2, cause: "Embrayage" }, { immat: "5494KV01", site: "Tongon", jours: 6, cause: "Pneus" }] });
  const actives = [{ type: "vehicule", nom: "AA-635-JV01", contexte: "Tongon", statut: "actif" }, { type: "vehicule", nom: "1745KE01", contexte: "Tongon" }];
  const r = listeSiteOps({ ind, jours, actives, site: "Tongon" });

  it("classe par poste et montre photo, camion, pointage", () => {
    const ch = r.groupes.find((g) => g.k === "chauffeurs");
    expect(ch.lignes.map((l) => l.nom)).toEqual(["KONE BANGALI", "SAVANE ALPHA"]);
    const kb = ch.lignes[0];
    expect(kb).toMatchObject({ camion: "1745KE01", etatCamion: "travail", pointage: "confirme", photo: "https://x/p.jpg", id: "2026-12-28_n:KONE BANGALI" });
    expect(ch.lignes[1]).toMatchObject({ etatCamion: "panne", pointage: "attente", demande: { statut: "attente" } });
    expect(r.groupes.find((g) => g.k === "maintenance").lignes[0]).toMatchObject({ nom: "SAMBLE MOHAMED", camion: "", etatCamion: null });
  });
  it("affiche tous les camions, même sans chauffeur", () => {
    const seuls = r.groupes.find((g) => g.k === "sansChauffeur").lignes;
    expect(seuls.map((l) => [l.camion, l.etatCamion])).toEqual([["5494KV01", "panne"], ["AA-635-JV01", "arret"]]);
    expect(r.totaux).toMatchObject({ personnes: 3, confirmes: 2, camions: 4, travail: 1, panne: 2, demandes: 1 });
  });
});

describe("controlerDemandeRation", () => {
  it("exige une journée pointée sur un site, une seule demande", () => {
    expect(controlerDemandeRation(null)).toMatch(/Pointez/);
    expect(controlerDemandeRation(jour("A", { etat: "retournee" }))).toMatch(/Pointez/);
    expect(controlerDemandeRation(jour("A", { situation: "conge" }))).toMatch(/congé/);
    expect(controlerDemandeRation(jour("A", { site: "Siège LS" }))).toMatch(/siège/);
    expect(controlerDemandeRation(jour("A", { demandeRation: { statut: "attente" } }))).toMatch(/déjà demandé/);
    expect(controlerDemandeRation(jour("A"))).toBe("");
  });
});

describe("programme depuis l'arrivée", () => {
  const js = [
    { date: "2026-12-10", site: "Soubré", etat: "validee" },
    { date: "2026-12-20", site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "X", compteur: 100 }, soir: { compteurFin: 380 } },
    { date: "2026-12-22", site: "Tongon", etat: "validee", situation: "repos" },
    { date: "2026-12-23", site: "Tongon", etat: "declaree", situation: "sans_camion" },
  ];
  it("trouve le début de la suite sur le site", () => {
    expect(debutSejour(js, "Tongon", "2026-12-24")).toBe("2026-12-20");
    expect(debutSejour(js, "Tongon", "2026-12-24", "2026-12-18")).toBe("2026-12-18");
    expect(debutSejour([], "Tongon", "2026-12-24")).toBe("2026-12-24");
  });
  it("liste chaque jour, du plus récent au plus ancien", () => {
    const p = programmeSejour(js, "2026-12-20", "2026-12-24", new Map([["2026-12-20", { montant: 5000 }]]));
    expect(p.map((x) => x.date)).toEqual(["2026-12-24", "2026-12-23", "2026-12-22", "2026-12-21", "2026-12-20"]);
    expect(p[3].aucun).toBe(true);
    expect(p[4]).toMatchObject({ rang: 1, distance: 280, ration: { montant: 5000 } });
  });
});

import { auDechargement } from "./liste-site.js";
import { MOTIF_BENNAGE } from "../pointage/index.js";
describe("v611 chauffeurs au déchargement", () => {
  it("un chauffeur pointé sans camion au bennage va dans « Chauffeurs au déchargement »", () => {
    const ind = { surplace: { lignes: [
      { cle: "ALI KONE", nom: "KONE ALI", fonction: "CHAUFFEUR", site: "Tongon", etat: "confirme" },
      { cle: "BAMBA ISSA", nom: "BAMBA ISSA", fonction: "CHAUFFEUR", site: "Tongon", etat: "confirme", vehicule: "AA-111-AA01", travail: true },
      { cle: "MOUSSA TRAORE", nom: "TRAORE MOUSSA", fonction: "CHAUFFEUR", site: "Tongon", etat: "attente" },
    ] }, vehicules: { lignes: [] } };
    const jours = [
      { nom: "KONE ALI", situation: "sans_camion", etat: "validee", details: { motif: MOTIF_BENNAGE } },
      { nom: "TRAORE MOUSSA", situation: "sans_camion", etat: "declaree", details: { motif: "Repos à la villa" } },
    ];
    const r = listeSiteOps({ ind, jours, site: "Tongon" });
    const g = Object.fromEntries(r.groupes.map((x) => [x.k, x.lignes.map((l) => l.nom)]));
    expect(g.dechargement).toEqual(["KONE ALI"]);
    expect(g.chauffeurs).toEqual(["BAMBA ISSA", "TRAORE MOUSSA"]);
    expect(r.groupes.map((x) => x.k).indexOf("dechargement")).toBe(1);
  });
  it("jamais avec un camion ni une journée retournée", () => {
    expect(auDechargement({ situation: "sans_camion", etat: "validee", details: { motif: MOTIF_BENNAGE } }, "AA-1")).toBe(false);
    expect(auDechargement({ situation: "sans_camion", etat: "retournee", details: { motif: MOTIF_BENNAGE } })).toBe(false);
  });
});

describe("Superviseurs, maintenanciers et agent de suivi : pas de camion (30/12/2026)", () => {
  it("l'agent de suivi des convois est rangé à part, même noté opérateur dans la paie", async () => {
    const { listeSiteOps, groupeDePoste } = await import("./liste-site.js");
    expect(groupeDePoste("Agent de suivi des convois")).toBe("suivi");
    const ind = { surplace: { lignes: [
      { cle: "AGENT TEST", nom: "AGENT TEST", fonction: "OPERATEUR DE PELLE", site: "Tongon", etat: "confirme" },
      { cle: "SUPER TEST", nom: "SUPER TEST", fonction: "SUPERVISEUR", site: "Tongon", etat: "confirme" },
    ] }, vehicules: { lignes: [] } };
    const r = listeSiteOps({ ind, agentsSuivi: [{ uid: "a1", nom: "TEST AGENT" }] });
    const g = Object.fromEntries(r.groupes.map((x) => [x.k, x.lignes.map((l) => l.nom)]));
    expect(g.suivi).toEqual(["AGENT TEST"]);
    expect(g.operateurs).toBeUndefined();
    expect(g.encadrement).toEqual(["SUPER TEST"]);
  });
});
