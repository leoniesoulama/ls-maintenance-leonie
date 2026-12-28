import { describe, it, expect } from "vitest";
import { INTERVENANTS_EXTERNES, estIntervenantExterne, tousExternes, nettoyerPrestataire, controlerPrestataire, definirExternesEnregistres,
  fusionnerExternes, nomsInconnus, libellePrestataire, noterPrestation, SPECIALITE_AUTRE, REGION_HORS_CI } from "./intervenants-externes.js";
import { nouveauBon, appliquerAttribution, appliquerRecu } from "./bons-intervention.js";

describe("Intervenants externes (28/12/2026)", () => {
  it("reconnaît les six prestataires de départ, quelle que soit l'écriture", () => {
    definirExternesEnregistres([]);
    expect(INTERVENANTS_EXTERNES).toEqual(["Garage Ely", "Atelier Africauto", "Soudeur Silo", "Soudeur Korhogo", "Garage Diarra", "Garage Koné Korhogo"]);
    expect(estIntervenantExterne("garage kone korhogo")).toBe(true);
    expect(estIntervenantExterne("GARAGE ELY")).toBe(true);
    expect(estIntervenantExterne("soudeur korhogo")).toBe(true);
    expect(estIntervenantExterne("KONE YAYA")).toBe(false);
    expect(tousExternes(["Garage Ely"])).toBe(true);
    expect(tousExternes(["Garage Ely", "KONE YAYA"])).toBe(false);
    expect(tousExternes([])).toBe(false);
  });
  it("un bon confié seulement à un prestataire commence tout de suite, sans « Avoir reçu »", () => {
    const b0 = nouveauBon("e1", { id: "e1", camion: "AA-1", site: "Tongon" }, 1000);
    const b = appliquerAttribution(b0, { par: "LOIC", maintenanciers: ["Atelier Africauto"], dureeMin: 120, at: 5000 });
    expect(b.statut).toBe("en_cours");
    expect(b.recu.externe).toBe(true);
    expect(b.finPrevue).toBe(5000 + 120 * 60000);
    expect(() => appliquerRecu(b, { par: "X" })).toThrow();
  });
  it("avec un maintenancier de LS en plus, il faut toujours « Avoir reçu »", () => {
    const b0 = nouveauBon("e2", { id: "e2", camion: "AA-2" }, 1000);
    const b = appliquerAttribution(b0, { par: "LOIC", maintenanciers: ["Soudeur Silo", "DIANDA DAOUDA"], dureeMin: 60, at: 5000 });
    expect(b.statut).toBe("attribue");
  });

  it("un nouveau prestataire exige le nom, la spécialité et la région", () => {
    const vide = nettoyerPrestataire({});
    expect(controlerPrestataire(vide)).toMatch(/nom/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail" }))).toMatch(/spécialité/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail", specialite: "Tôlerie" }))).toMatch(/région/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail", specialite: "Tôlerie", region: "Quelque part" }))).toMatch(/liste/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail", specialite: SPECIALITE_AUTRE, region: "Poro" }))).toMatch(/Précisez/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail", specialite: "Tôlerie", region: REGION_HORS_CI }))).toMatch(/pays/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Garage du Rail", specialite: "Tôlerie", region: "Gbêkê" }))).toBeNull();
  });
  it("pas de doublon avec la liste ni avec le personnel", () => {
    const existants = fusionnerExternes([]);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "diarra garage", specialite: "Tôlerie", region: "Poro" }), { existants })).toMatch(/déjà/);
    expect(controlerPrestataire(nettoyerPrestataire({ nom: "Kouassi Yao", specialite: "Soudure", region: "Poro" }), { personnel: ["YAO KOUASSI"] })).toMatch(/personnel/);
  });
  it("un prestataire enregistré est reconnu partout ; un nom inconnu doit être enregistré avant de valider", () => {
    definirExternesEnregistres([{ nom: "Garage du Rail", specialite: "Tôlerie", region: "Gbêkê" }]);
    expect(estIntervenantExterne("GARAGE DU RAIL")).toBe(true);
    expect(nomsInconnus(["Garage du Rail", "SAMBLE MOHAMED (Mécanicien)", "Garage Inconnu"], ["SAMBLE MOHAMED"])).toEqual(["Garage Inconnu"]);
    expect(libellePrestataire({ nom: "Garage du Rail", specialite: "Tôlerie", region: "Gbêkê" })).toBe("Garage du Rail (Tôlerie · Bouaké)");
    definirExternesEnregistres([]);
    expect(estIntervenantExterne("Garage du Rail")).toBe(false);
  });
  it("une fiche de départ garde son nom ; les prestations s'additionnent, une fois par panne", () => {
    const l = fusionnerExternes([{ nom: "GARAGE ELY", specialite: "Soudure", utilisations: 3, telephone: "0700000000" }]);
    const ely = l.find((x) => x.nom === "Garage Ely");
    expect(ely).toMatchObject({ specialite: "Mécanique générale", utilisations: 3, telephone: "0700000000", base: true });
    const a = noterPrestation(ely, { panne: "p1", at: 1 });
    expect(a.utilisations).toBe(4);
    expect(noterPrestation(a, { panne: "p1", at: 2 }).utilisations).toBe(4);
    expect(noterPrestation(a, { panne: "p2", at: 3 }).utilisations).toBe(5);
  });
});
