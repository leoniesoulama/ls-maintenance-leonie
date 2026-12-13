import { describe, it, expect } from "vitest";
import {
  ITEMS_INSPECTION, nettoyerInspection, controlerInspection, scoreInspection, statutInitialInspection, deciderInspection,
  vehiculesAInspecter, resteAInspecter, vehiculesBloques, peutInspecter, peutDeciderInspection, cleVehiculeHse,
} from "./inspections.js";

const tout = (n = "G") => Object.fromEntries(ITEMS_INSPECTION.map((x) => [x.k, n]));
const base = (p = {}) => nettoyerInspection({ date: "2026-12-13", site: "Tongon", immat: "aa-721-fz01", notes: tout(), resultat: "A", travail: true, ...p });

describe("inspection HSE quotidienne", () => {
  it("fiche complète acceptée", () => {
    const i = base();
    expect(i.immat).toBe("AA-721-FZ01");
    expect(controlerInspection(i, { aujourdhui: "2026-12-13", sites: ["Tongon"] })).toBeNull();
    expect(statutInitialInspection(i)).toBe("acceptee");
  });
  it("tous les points doivent avoir une réponse", () => {
    const notes = tout(); delete notes.frein;
    expect(controlerInspection(base({ notes }), { aujourdhui: "2026-12-13" })).toMatch(/1 point\(s\) sans réponse \(Frein\)/);
  });
  it("pas de date future ni trop ancienne", () => {
    expect(controlerInspection(base({ date: "2026-12-14" }), { aujourdhui: "2026-12-13" })).toMatch(/demain/);
    expect(controlerInspection(base({ date: "2026-12-10" }), { aujourdhui: "2026-12-13" })).toMatch(/trop ancienne/);
    expect(controlerInspection(base({ date: "2026-12-11" }), { aujourdhui: "2026-12-13" })).toBeNull();
  });
  it("score : non concerné exclu, corrigé conforme", () => {
    const notes = { ...tout("NA"), pneus: "G", frein: "B", feux: "CO" };
    expect(scoreInspection(notes)).toEqual({ points: 3, conformes: 2, nc: 1, pourcent: 67 });
    expect(controlerInspection(base({ notes: tout("NA") }), { aujourdhui: "2026-12-13" })).toMatch(/Au moins un point/);
  });
  it("non-conformité ou refus : commentaire obligatoire ; cohérence résultat / décision", () => {
    const notes = { ...tout(), frein: "B" };
    expect(controlerInspection(base({ notes, resultat: "B" }), { aujourdhui: "2026-12-13" })).toMatch(/à réparer/);
    expect(controlerInspection(base({ notes, resultat: "B", observations: "Frein à reprendre" }), { aujourdhui: "2026-12-13" })).toBeNull();
    expect(controlerInspection(base({ resultat: "D" }), { aujourdhui: "2026-12-13" })).toMatch(/répondre Non/);
    expect(controlerInspection(base({ travail: false }), { aujourdhui: "2026-12-13" })).toMatch(/répondre Oui/);
    expect(controlerInspection(base({ travail: false, resultat: "D" }), { aujourdhui: "2026-12-13" })).toMatch(/pourquoi/);
    expect(controlerInspection(base({ travail: null }), { aujourdhui: "2026-12-13" })).toMatch(/acceptez-vous/);
  });
  it("un Non attend la Direction ; la Direction confirme (blocage) ou lève avec motif", () => {
    const i = base({ travail: false, resultat: "D", observations: "Pneus lisses" });
    expect(statutInitialInspection(i)).toBe("refus_attente");
    expect(deciderInspection({ statut: "refus_attente" }, "confirmer")).toEqual({ statut: "refus_confirme" });
    expect(deciderInspection({ statut: "refus_attente" }, "lever", "")).toHaveProperty("erreur");
    expect(deciderInspection({ statut: "refus_attente" }, "lever", "Réparé sur place")).toEqual({ statut: "refus_leve" });
    expect(deciderInspection({ statut: "refus_confirme" }, "confirmer")).toHaveProperty("erreur");
  });
  it("véhicules à inspecter : enregistrés dans les Opérations ou pointés ce jour-là, hors site exclu", () => {
    const l = vehiculesAInspecter({
      date: "2026-12-13",
      affectations: [
        { type: "vehicule", statut: "actif", nom: "AA-721-FZ01", contexte: "Tongon" },
        { type: "vehicule", statut: "actif", nom: "442WWCI01", contexte: "Hors site" },
        { type: "vehicule", statut: "clos", nom: "999XX01", contexte: "Tongon" },
        { type: "personne", statut: "actif", nom: "KONE", contexte: "Tongon" },
      ],
      pointages: [
        { date: "2026-12-13", etat: "declaree", site: "Fonondara/Boundiali", nom: "OUATTARA BRAHIMA", details: { vehicule: "AA721FZ01" } },
        { date: "2026-12-13", etat: "validee", site: "Tongon", nom: "BAMBA", details: { vehicule: "6390WWCI01" }, soir: { changement: { vehicule: "6391WWCI01" } } },
        { date: "2026-12-13", etat: "retournee", site: "Tongon", nom: "X", details: { vehicule: "777AA01" } },
        { date: "2026-12-12", etat: "validee", site: "Tongon", nom: "Y", details: { vehicule: "888AA01" } },
      ],
      inspections: [{ cle: "6390WWCI01", date: "2026-12-13", at: 1, statut: "acceptee" }, { cle: "6390WWCI01", date: "2026-12-13", at: 2, statut: "refus_attente" }],
      blocages: [{ cle: "6391WWCI01", immat: "6391WWCI01", actif: true }],
    });
    expect(l.map((x) => [x.cle, x.site, x.sources.join("+")])).toEqual([
      ["AA721FZ01", "Fonondara/Boundiali", "operations+pointage"],
      ["6390WWCI01", "Tongon", "pointage"],
      ["6391WWCI01", "Tongon", "pointage"],
    ]);
    expect(l[1].inspection.statut).toBe("refus_attente");
    expect(l[2].bloque).toBeTruthy();
    expect(resteAInspecter(l)).toEqual({ total: 2, parSite: [{ site: "Fonondara/Boundiali", n: 1 }, { site: "Tongon", n: 1 }] });
  });
  it("blocage : seulement les refus validés actifs", () => {
    const b = [{ cle: "AA721FZ01", immat: "AA-721-FZ01", actif: true }, { cle: "6390WWCI01", actif: false }];
    expect(vehiculesBloques(b, ["aa 721 fz01", "6390WWCI01", ""]).map((x) => x.cle)).toEqual(["AA721FZ01"]);
    expect(cleVehiculeHse("AA-721-FZ01")).toBe("AA721FZ01");
  });
  it("droits : HSE, responsables HSE des Opérations, M. ANKRA, support ; décision : Direction", () => {
    expect(peutInspecter({ uid: "1", roleCaisse: "HSE" })).toBe(true);
    expect(peutInspecter({ uid: "2", roleCaisse: "SUP" }, { hse: [{ uid: "2" }] })).toBe(true);
    expect(peutInspecter({ uid: "3", roleCaisse: "SUP", nom: "Ankra Komet Yves Emmanuel" })).toBe(true);
    expect(peutInspecter({ uid: "4", roleCaisse: "RAF" })).toBe(false);
    expect(peutDeciderInspection({ roleCaisse: "DG" })).toBe(true);
    expect(peutDeciderInspection({ roleCaisse: "HSE" })).toBe(false);
  });
});
