import { describe, it, expect } from "vitest";
import {
  EPI_QUESTIONS, epiConcerne, nettoyerReponsesEpi, epiAFournir, syntheseReponsesEpi, epiDeDesignation, pointEpiCalcule, idReponseEpi, cleNomEpi,
} from "./epi.js";

const toutes = (r) => Object.fromEntries(EPI_QUESTIONS.map((e) => [e, r]));

describe("questions ÉPI au pointage", () => {
  it("posées pour une journée de travail hors siège, le jour même", () => {
    expect(epiConcerne({ situation: "en_fonction_camion", site: "Tongon" })).toBe(true);
    expect(epiConcerne({ situation: "sans_camion", site: "Hors site" })).toBe(true);
    expect(epiConcerne({ situation: "sans_camion", site: "Siège LS" })).toBe(false);
    expect(epiConcerne({ situation: "repos", site: "Tongon" })).toBe(false);
    expect(epiConcerne({ situation: "malade", site: "Tongon" })).toBe(false);
    expect(epiConcerne({ situation: "en_fonction_camion", site: "Tongon", passe: true })).toBe(false);
    expect(epiConcerne({ situation: "en_fonction_camion", site: "Tongon", second: true })).toBe(false);
    expect(epiConcerne({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-20" })).toBe(false);
    expect(epiConcerne({ situation: "en_fonction_camion", site: "Tongon", date: "2026-12-21" })).toBe(true);
  });

  it("chaque ÉPI doit avoir une réponse", () => {
    const r = toutes("ok"); delete r.Gants;
    expect(nettoyerReponsesEpi({ reponses: r }).erreur).toMatch(/Gants/);
    expect(nettoyerReponsesEpi({ reponses: { ...toutes("ok"), Gants: "peut-être" } }).erreur).toMatch(/Gants/);
    const ok = nettoyerReponsesEpi({ reponses: toutes("ok"), taille: " 42 " });
    expect(ok.v.taille).toBe("42");
    expect(Object.keys(ok.v.reponses)).toHaveLength(EPI_QUESTIONS.length);
  });

  it("ce qu'il faut fournir : pas reçus puis usés", () => {
    const r = { ...toutes("ok"), Gants: "non", "Casque de chantier": "use" };
    expect(epiAFournir(r)).toEqual({ non: ["Gants"], use: ["Casque de chantier"], articles: ["Gants", "Casque de chantier (usé)"] });
  });

  it("identifiant mensuel par personne", () => {
    expect(idReponseEpi("2026-12", "n:KONE/ABDOU")).toBe("2026-12_n:KONE_ABDOU");
    expect(cleNomEpi("Koné Abdou (Chauffeur)")).toBe(cleNomEpi("ABDOU KONE"));
  });

  it("synthèse par ÉPI et par site", () => {
    const s = syntheseReponsesEpi([
      { nom: "A", site: "Tongon", reponses: toutes("ok") },
      { nom: "B", site: "Tongon", reponses: { ...toutes("ok"), Gants: "non" } },
      { nom: "C", site: "Gabiadji", reponses: toutes("non") },
    ]);
    expect(s.personnes).toBe(3);
    expect(s.parEpi.Gants).toEqual({ ok: 1, use: 0, non: 2 });
    expect(s.parSite.Tongon).toEqual({ personnes: 2, completes: 1, aFournir: 1 });
    expect(s.sansRien).toEqual(["C"]);
  });
});

describe("point des ÉPI : réponses comparées aux remises du stock HSE", () => {
  it("désignations du stock rattachées aux ÉPI de la question", () => {
    expect(epiDeDesignation("CHAUSSURE DE SECURITE 44")).toBe("Chaussures de sécurité");
    expect(epiDeDesignation("Pantalon de travail")).toBe("Tenue de travail (haut et pantalon)");
    expect(epiDeDesignation("Imperméable")).toBe("Imperméable");
    expect(epiDeDesignation("Matelas")).toBeNull();
  });

  it("écarts, jamais dotés, sans réponse et besoins face au stock", () => {
    const p = pointEpiCalcule({
      reponses: [
        { nom: "KONE ABDOU", site: "Tongon", reponses: { ...toutes("ok"), Gants: "non" } },
        { nom: "TRA LOU", site: "Tongon", reponses: toutes("non") },
      ],
      sorties: [
        { beneficiaire: { nom: "Abdou Koné" }, designation: "Gants", date: "2026-12-02" },
        { beneficiaire: { nom: "Abdou Koné" }, designation: "Casque blanc", date: "2026-11-02" },
      ],
      stocks: [{ site: "Tongon", designation: "Gants", quantite: 11 }],
      presents: [{ nom: "KONE ABDOU", site: "Tongon" }, { nom: "TRA LOU", site: "Tongon" }, { nom: "YAO KOFFI", site: "Tongon" }],
      signalements: [{ statut: "ouvert" }, { statut: "traite" }],
    });
    // Gants : dit « pas reçu » mais remise le 02/12
    expect(p.ecarts.find((e) => e.epi === "Gants" && e.sorte === "non_recu_mais_sorti").texte).toMatch(/02\/12\/2026/);
    // Chaussures : dit les avoir, aucune remise enregistrée
    expect(p.ecarts.some((e) => e.nom === "KONE ABDOU" && e.epi === "Chaussures de sécurité" && e.sorte === "possede_sans_sortie")).toBe(true);
    expect(p.jamaisDotes.map((x) => x.nom)).toEqual(["TRA LOU", "YAO KOFFI"]);
    expect(p.sansReponse.map((x) => x.nom)).toEqual(["YAO KOFFI"]);
    expect(p.besoins.Gants).toEqual({ manque: 2, use: 0, stock: 11 });
    expect(p.aFournir.map((x) => x.nom)).toEqual(["KONE ABDOU", "TRA LOU"]);
    expect(p.signalementsOuverts).toBe(1);
  });
});
