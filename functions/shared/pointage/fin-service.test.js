import { describe, it, expect } from "vitest";
import { etatFinService } from "./fin-service.js";

const travail = { situation: "en_fonction_camion", etat: "declaree" };
describe("Bouton fin de service (accueil général)", () => {
  it("pas encore pointé : pointer l'arrivée", () => {
    expect(etatFinService({ jour: null, veille: null, finVeillePossible: false }).etat).toBe("arrivee");
    expect(etatFinService({ jour: { ...travail, etat: "retournee" }, veille: null }).etat).toBe("arrivee");
  });
  it("arrivée pointée, fin attendue : pointer la fin de service", () => {
    expect(etatFinService({ jour: travail, veille: null }).etat).toBe("fin");
  });
  it("fin pointée : bandeau vert", () => {
    expect(etatFinService({ jour: { ...travail, soir: { etat: "declaree" } }, veille: null }).etat).toBe("fait");
  });
  it("malade : pas de fin de service attendue", () => {
    expect(etatFinService({ jour: { situation: "malade", etat: "declaree" }, veille: null })).toEqual({ etat: "fait", texte: "Pointage du jour fait." });
  });
  it("service de nuit d'hier pas fermé : d'abord la fin d'hier, seulement avant midi", () => {
    expect(etatFinService({ jour: null, veille: travail, finVeillePossible: true }).etat).toBe("veille");
    expect(etatFinService({ jour: null, veille: travail, finVeillePossible: false }).etat).toBe("arrivee");
  });
});
