import { describe, it, expect } from "vitest";
import { ARTICLES_COURANTS, TOUS_ARTICLES_COURANTS, articleCourant, ajouterArticles } from "./articles-courants.js";
import { FAMILLES_PIECES } from "./pieces.js";

describe("articles courants d'une vidange ou d'une panne (01/01/2027)", () => {
  it("chaque article a une famille de pièces connue, et un nom unique", () => {
    for (const a of TOUS_ARTICLES_COURANTS) expect(FAMILLES_PIECES[a.famille], a.nom).toBeTruthy();
    expect(new Set(TOUS_ARTICLES_COURANTS.map((a) => a.nom)).size).toBe(TOUS_ARTICLES_COURANTS.length);
    expect(ARTICLES_COURANTS[0].groupe).toBe("Vidange");
    expect(articleCourant("Filtre à huile").famille).toBe("moteur");
  });
  it("remplace la ligne vide, garde les lignes remplies, jamais deux fois le même article", () => {
    const lignes = [{ lib: "Huile moteur", mt: "20000" }, { lib: "", mt: "" }];
    const r = ajouterArticles(lignes, ["Huile moteur", "Filtre à huile", "Filtre à gasoil", "Joint spécial"], (a) => ({ lib: a.nom, mt: "", fam: a.famille }));
    expect(r.ajoutees).toBe(3);
    expect(r.lignes.map((l) => l.lib)).toEqual(["Huile moteur", "Filtre à huile", "Filtre à gasoil", "Joint spécial"]);
    expect(r.lignes[3].fam).toBe("autre");
  });
  it("accepte des objets déjà préparés (pièces du référentiel)", () => {
    const r = ajouterArticles([], [{ nom: "Filtre X", id: 1 }], (a) => ({ designation: a.nom, id: a.id }), { libelle: (l) => l.designation });
    expect(r.lignes).toEqual([{ designation: "Filtre X", id: 1 }]);
  });
});
