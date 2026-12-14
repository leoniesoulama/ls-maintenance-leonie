import { describe, it, expect } from "vitest";
import { controleEntree, entreesActives, entreesInitiales, resumeEntrees, idDemandeEntree, siteEntree, memeSite } from "./entrees.js";
import { indexPlanning } from "./index.js";

const cfg = { entreesRH: { depuis: 1 } };
const index = indexPlanning([
  { nom: "KONATE OUMAR", site: "Tongon", situation: "activite" },
  { nom: "BAMBA SEYDOU", site: "", situation: "activite" },
  { nom: "SORO ALI", site: "Fonondara", retire: true },
]);

describe("Entrée RH exigée pour mettre une personne sur un site", () => {
  it("ne s'applique qu'après l'alignement initial", () => {
    expect(entreesActives({})).toBe(false);
    expect(entreesActives(cfg)).toBe(true);
    expect(controleEntree({ cfg: {}, index, nom: "INCONNU", site: "Tongon" })).toBeNull();
  });
  it("permet le site de l'entrée, même nom dans un autre ordre", () => {
    expect(controleEntree({ cfg, index, nom: "OUMAR KONATE", site: "Tongon" })).toBeNull();
    expect(controleEntree({ cfg, index, nom: "KONATE OUMAR", site: "TONGON" })).toBeNull();
  });
  it("refuse un autre site, en nommant le site de l'entrée", () => {
    const r = controleEntree({ cfg, index, nom: "KONATE OUMAR", site: "Fonondara/Boundiali" });
    expect(r.actuel).toBe("Tongon");
    expect(r.message).toMatch(/pas d'entrée sur Fonondara/);
    expect(r.message).toMatch(/entré\(e\) sur Tongon/);
  });
  it("jamais exigée au siège (administratif)", () => {
    expect(controleEntree({ cfg, index, nom: "KONATE OUMAR", site: "Siège LS" })).toBeNull();
    expect(controleEntree({ cfg, index, nom: "SORO ALI", site: "Siège LS" })).toBeNull();
  });
  it("refuse sans entrée (sortie faite, fiche retirée, personne inconnue)", () => {
    expect(controleEntree({ cfg, index, nom: "BAMBA SEYDOU", site: "Tongon" })).not.toBeNull();
    expect(controleEntree({ cfg, index, nom: "SORO ALI", site: "Fonondara/Boundiali" })).not.toBeNull();
    expect(controleEntree({ cfg, index, nom: "INCONNU", site: "Tongon" }).actuel).toBe("");
  });
  it("Hors site, congé et site vide ne demandent pas d'entrée", () => {
    expect(controleEntree({ cfg, index, nom: "BAMBA SEYDOU", site: "Hors site" })).toBeNull();
    expect(controleEntree({ cfg, index, nom: "BAMBA SEYDOU", site: "Tongon", situation: "conge" })).toBeNull();
    expect(controleEntree({ cfg, index, nom: "BAMBA SEYDOU", site: "" })).toBeNull();
  });
  it("une demande par personne et par site", () => {
    expect(idDemandeEntree("KONATE OUMAR", "Tongon")).toBe(idDemandeEntree("OUMAR KONATE", "TONGON"));
    expect(idDemandeEntree("KONATE OUMAR", "Tongon")).not.toBe(idDemandeEntree("KONATE OUMAR", "Nassian"));
  });
  it("noms de sites : anciens noms et majuscules", () => {
    expect(memeSite("TONGON", "Tongon")).toBe(true);
    expect(siteEntree({ site: "Tongon" })).toBe("Tongon");
    expect(siteEntree({ site: "Tongon", retire: true })).toBe("");
  });
});

describe("Alignement initial des entrées", () => {
  const sites = ["Siège LS", "Tongon", "Nassian", "Fonondara/Boundiali", "Hors site"];
  const cases = new Map([
    ["KONATE OUMAR", [{ date: "2026-12-10", s: "Nassian", src: "drive" }, { date: "2026-12-11", s: "Hors site", src: "pointage" }]],
    ["COULIBALY ADAMA", [{ date: "2026-12-01", s: "Tongon", src: "drive" }]],
    ["DIABATE ISSA", [{ date: "2026-12-20", s: "Nassian", src: "rh" }]],
  ]);
  const fiches = [
    { id: "KONATE OUMAR", nom: "KONATE OUMAR", site: "Tongon", poste: "chauffeur" },
    { id: "COULIBALY ADAMA", nom: "COULIBALY ADAMA", site: "Tongon", poste: "chauffeur" },
    { id: "DIABATE ISSA", nom: "DIABATE ISSA", site: "", poste: "chauffeur", situation: "repos" },
    { id: "SORO ALI", nom: "SORO ALI", site: "Tongon", retire: true },
  ];
  const personnel = [
    { nom: "OUMAR KONATE", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR", site: "TONGON" },
    { nom: "YAO AFFOUE", categorie: "ADMINISTRATION", poste: "ASSISTANTE", site: "SIEGE" },
    { nom: "KOUASSI JEAN", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR", site: "" },
    { nom: "TRAORE MOUSSA", categorie: "MANUTENTION", poste: "DEBACHEUR", site: "" },
    { nom: "ALI SORO", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR", site: "TONGON" },
  ];
  const affectations = [
    { nom: "COULIBALY ADAMA", contexte: "Fonondara/Boundiali", statut: "actif", transit: false, depuis: Date.parse("2026-12-09T10:00:00Z") },
    { nom: "TRAORE MOUSSA", contexte: "Nassian", statut: "actif", transit: false, depuis: Date.parse("2026-12-05T10:00:00Z") },
    { nom: "KOUASSI JEAN", contexte: "Hors site", statut: "actif", transit: true, depuis: 1 },
  ];
  const plan = entreesInitiales({ fiches, cases, personnel, affectations, sites, aujourdhui: "2026-12-12" });
  const de = (nom) => plan.entrees.find((e) => e.nom === nom);

  it("prend la source datée la plus récente, sans Hors site", () => {
    expect(de("KONATE OUMAR")).toMatchObject({ site: "Nassian", action: "changer", avant: "Tongon", source: "Planning du Drive" });
    expect(de("COULIBALY ADAMA")).toMatchObject({ site: "Fonondara/Boundiali", source: "Opérations", action: "changer" });
  });
  it("ignore les jours à venir, puis la fiche, puis la liste du personnel", () => {
    expect(de("DIABATE ISSA")).toBeUndefined();
    expect(plan.sansSite).toContain("DIABATE ISSA");
    expect(de("YAO AFFOUE")).toMatchObject({ site: "Siège LS", action: "inscrire", poste: "administratif", source: "Liste du personnel" });
    expect(de("TRAORE MOUSSA")).toMatchObject({ site: "Nassian", action: "inscrire", poste: "bacheur" });
  });
  it("une personne de la liste sans fiche n'est inscrite qu'une fois ; une fiche retirée n'est jamais réinscrite", () => {
    expect(plan.entrees.filter((e) => e.nom.includes("KONATE"))).toHaveLength(1);
    expect(de("ALI SORO")).toBeUndefined();
    expect(plan.retires).toContain("SORO ALI");
    expect(plan.sansSite).toContain("KOUASSI JEAN");
  });
  it("résume par site", () => {
    const r = resumeEntrees(plan);
    expect(r.inscrire).toBe(2);
    expect(r.changer).toBe(2);
    expect(r.parSite.find((x) => x.site === "Nassian").n).toBe(2);
  });
  it("journées pointées récentes (même à confirmer) et affectation mise à jour aujourd'hui", () => {
    const pl = entreesInitiales({
      fiches: [{ id: "CAMARA MAMADOU", nom: "CAMARA MAMADOU", site: "Tongon" }],
      cases: new Map([["CAMARA MAMADOU", [{ date: "2026-12-07", s: "Siège LS", src: "pointage" }]]]),
      affectations: [{ nom: "CAMARA MAMADOU", contexte: "Nassian", statut: "actif", depuis: Date.parse("2026-12-01T08:00:00Z"), majLe: Date.parse("2026-12-12T20:00:00Z") }],
      pointages: [{ nom: "KOUASSI JEAN", date: "2026-12-12", site: "Tongon", etat: "declaree" }, { nom: "KOUASSI JEAN", date: "2026-12-11", site: "Nassian", etat: "validee" }],
      personnel, sites, aujourdhui: "2026-12-12",
    });
    expect(pl.entrees.find((e) => e.nom === "CAMARA MAMADOU")).toMatchObject({ site: "Nassian", source: "Opérations" });
    expect(pl.entrees.find((e) => e.nom === "KOUASSI JEAN")).toMatchObject({ site: "Tongon", source: "Pointage (à confirmer)" });
  });
});

import { ecartsEntreesOps } from "./entrees.js";
describe("écarts entre entrées et Opérations", () => {
  it("affecte selon l'entrée, laisse les personnes en route, signale les affectations sans entrée", () => {
    const fiches = [
      { nom: "KONATE OUMAR", site: "Tongon" },
      { nom: "YAO AFFOUE", site: "Siège LS" },
      { nom: "KOUASSI JEAN", site: "Nassian" },
      { nom: "TRAORE ALI", site: "" },
    ];
    const affectations = [
      { type: "personne", statut: "actif", nom: "OUMAR KONATE", contexte: "Nassian" },
      { type: "personne", statut: "actif", nom: "YAO AFFOUE", contexte: "Siège LS" },
      { type: "personne", statut: "actif", nom: "KOUASSI JEAN", contexte: "Hors site", transit: true },
      { type: "personne", statut: "actif", nom: "TRAORE ALI", contexte: "Tongon" },
      { type: "vehicule", statut: "actif", nom: "AA-1", contexte: "Tongon" },
    ];
    const r = ecartsEntreesOps({ fiches, affectations });
    expect(r.affecter).toEqual([{ nom: "KONATE OUMAR", site: "Tongon", avant: "Nassian" }]);
    expect(r.sansEntree).toEqual([{ nom: "TRAORE ALI", site: "Tongon" }]);
  });
});
