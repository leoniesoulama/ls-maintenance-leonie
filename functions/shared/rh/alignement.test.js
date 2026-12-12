import { describe, it, expect } from "vitest";
import { casesParCle, dernierSite, planAlignement, personnelAligne, parcoursSites, categorieDepuisPoste } from "./alignement.js";

const lignes = [
  { cle: "KONE ALI", mois: "2026-12", j: { "01": { c: "J", s: "Tongon", src: "drive" }, "02": { c: "J", s: "Tongon", src: "drive" }, "05": { c: "J", s: "Bouna", src: "pointage" }, "20": { c: "J", s: "Olodio" } } },
  { cle: "TRAORE AWA", mois: "2026-12", j: { "03": { c: "R", s: "", src: "drive" } } },
];

describe("alignement du fichier RH sur le planning", () => {
  it("dernier site connu jusqu'à aujourd'hui (pas une case à venir)", () => {
    const c = casesParCle(lignes);
    expect(dernierSite(c.get("KONE ALI"), "2026-12-12")).toEqual({ site: "Bouna", date: "2026-12-05", source: "pointage" });
    expect(dernierSite(c.get("TRAORE AWA"), "2026-12-12")).toBeNull();
  });

  it("site changé dans la liste et le dossier, personne absente ajoutée, nom proche laissé à vérifier", () => {
    const plan = planAlignement({
      fiches: [{ nom: "KONE ALI", site: "Tongon", poste: "chauffeur" }, { nom: "TRAORE AWA", site: "Gabiadji", poste: "maintenancier" },
        { nom: "YAO SERGE", site: "Olodio", poste: "chauffeur" }, { nom: "COULIBALY FOUNDANAHN", site: "Tongon", poste: "chauffeur" },
        { nom: "RETIRE X", site: "Tongon", poste: "chauffeur", retire: true }],
      cases: casesParCle(lignes),
      personnel: [{ nom: "ALI KONE", site: "Tongon", categorie: "CONDUITE POIDS LOURDS" }, { nom: "TRAORE AWA", site: "Gabiadji" }, { nom: "COULIBALY FOUNDANAN", site: "" }],
      salaries: [{ matricule: "LS-0001", nom: "KONE ALI", site: "", statut: "actif" }],
      aujourdhui: "2026-12-12",
    });
    expect(plan.personnel).toEqual([{ nom: "ALI KONE", avant: "Tongon", apres: "Bouna", date: "2026-12-05", source: "pointage" }]);
    expect(plan.salaries).toEqual([{ matricule: "LS-0001", nom: "KONE ALI", avant: "", apres: "Bouna", date: "2026-12-05", source: "pointage" }]);
    expect(plan.aAjouter).toEqual([{ nom: "YAO SERGE", poste: "chauffeur", categorie: "CONDUITE POIDS LOURDS", site: "Olodio" }]);
    expect(plan.aVerifier.map((x) => x.nom)).toEqual(["COULIBALY FOUNDANAHN"]);
  });

  it("la liste alignée ne retire personne et n'ajoute pas deux fois", () => {
    const liste = personnelAligne([{ nom: "ALI KONE", site: "Tongon" }, { nom: "B C", site: "" }],
      { personnel: [{ nom: "ALI KONE", apres: "Bouna" }], aAjouter: [{ nom: "YAO SERGE", site: "Olodio" }, { nom: "SERGE YAO", site: "Olodio" }] });
    expect(liste).toHaveLength(3);
    expect(liste[0].site).toBe("Bouna");
  });

  it("catégorie déduite du poste ou de la fonction", () => {
    expect(categorieDepuisPoste("chauffeur", "operateur niveleuse")).toBe("CONDUITE D'ENGINS");
    expect(categorieDepuisPoste("bacheur")).toBe("MANUTENTION");
    expect(categorieDepuisPoste("", "")).toBe("AUTRES");
  });

  it("parcours par site : jours consécutifs regroupés, pointage prioritaire, plus récent d'abord", () => {
    const c = casesParCle(lignes).get("KONE ALI");
    const r = parcoursSites({ cases: c, pointages: [{ date: "2026-12-03", site: "Tongon" }, { date: "2026-12-04", site: "Bouna" }], aujourdhui: "2026-12-12" });
    expect(r.periodes.map((p) => [p.site, p.du, p.au, p.jours])).toEqual([["Bouna", "2026-12-04", "2026-12-05", 2], ["Tongon", "2026-12-01", "2026-12-03", 3]]);
    expect(r.totaux).toEqual([{ site: "Tongon", jours: 3 }, { site: "Bouna", jours: 2 }]);
  });
});
