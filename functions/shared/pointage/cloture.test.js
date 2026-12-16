import { describe, it, expect } from "vitest";
import {
  journeeDuSite, appliquerDecisions, nonDecides, personnesApresCloture, resumeCloture, messageDirectionCloture,
  messageFinanceCloture, messageRhCloture, typeVehicule, nettoyerDecision, groupesFinance,
} from "./cloture.js";
import { avecCloture } from "../bons/index.js";
import { joursDus, joursPeriode, joursPersonne } from "../jours-travailles.js";

const registre = [{ id: "1792LR01", famille: "BENNES", compteur: "km" }, { id: "PELLE01", famille: "CHANTIER", compteur: "h" }];
const j = (id, x) => ({ id, date: "2026-12-16", site: "Tongon", etat: "validee", service: "jour", ...x });
const journees = [
  j("a", { nom: "KONE ALI", fonction: "CHAUFFEUR", situation: "en_fonction_camion", details: { vehicule: "1792LR01" }, soir: { journee: { complete: true } } }),
  j("b", { nom: "TRAORE MOUSSA", fonction: "OPERATEUR PELLE", situation: "en_fonction_camion", details: { vehicule: "PELLE01" } }),
  j("c", { nom: "YAO PAUL", fonction: "CHAUFFEUR", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "1791LR01" } }),
  j("d", { nom: "SEKA MAX", fonction: "SUPERVISEUR", situation: "sans_camion" }),
  j("e", { nom: "BAMBA", fonction: "CHAUFFEUR", situation: "repos" }),
  j("f", { nom: "AUTRE SITE", fonction: "CHAUFFEUR", situation: "en_fonction_camion", site: "Gabiadji", details: { vehicule: "X1" } }),
  j("g", { nom: "RETOURNE", fonction: "CHAUFFEUR", situation: "en_fonction_camion", etat: "retournee", details: { vehicule: "X2" } }),
];

describe("Clôture de la journée d'un site", () => {
  const base = journeeDuSite({ journees, site: "Tongon", date: "2026-12-16", registre });
  it("véhicules du site (jour puis nuit), camion ou engin, proposition tirée du pointage", () => {
    expect(base.vehicules.map((v) => `${v.plaque}/${v.service}/${v.type}`)).toEqual(["1792LR01/jour/camion", "PELLE01/jour/engin", "1791LR01/nuit/camion"]);
    expect(base.vehicules[0].proposition.duree).toBe("journee");
    expect(base.personnes.map((p) => p.nom)).toEqual(["KONE ALI", "SEKA MAX", "TRAORE MOUSSA", "YAO PAUL"]);
    expect(typeVehicule("PELLE01", registre)).toBe("engin");
  });
  it("les véhicules de jour doivent être confirmés ; la nuit peut attendre ; motif exigé si arrêté", () => {
    const r = appliquerDecisions(base.vehicules, { "1792LR01_jour": { travaille: true, duree: "journee" } });
    expect(nonDecides(r.vehicules, "jour").map((v) => v.plaque)).toEqual(["PELLE01"]);
    expect(appliquerDecisions(base.vehicules, { "PELLE01_jour": { travaille: false } }).erreur).toMatch(/pourquoi/);
    expect(nettoyerDecision({ travaille: false, motif: "Autre (à préciser)", precision: "Pas d'opérateur" }).motif).toBe("Autre : Pas d'opérateur");
  });
  it("résumé, demi-journée reportée sur les personnes, messages Direction / finance / RH", () => {
    const { vehicules } = appliquerDecisions(base.vehicules, {
      "1792LR01_jour": { travaille: true, duree: "journee" }, "PELLE01_jour": { travaille: true, duree: "demi" }, "1791LR01_nuit": { travaille: false, motif: "Panne" },
    });
    const personnes = personnesApresCloture(base.personnes, vehicules);
    expect(personnes.find((p) => p.nom === "TRAORE MOUSSA").duree).toBe("demi");
    expect(personnes.find((p) => p.nom === "YAO PAUL").nonTravail).toBe("Panne");
    const r = resumeCloture(vehicules, personnes);
    expect(r).toMatchObject({ camions: 1, engins: 1, demi: 1, arretes: 1, personnes: 4 });
    expect(messageDirectionCloture({ site: "Tongon", date: "2026-12-16", resume: r }).titre).toBe("Tongon · 16/12/2026 : 1 camion et 1 engin au travail");
    expect(groupesFinance(vehicules).map((g) => g.libelle)).toEqual(["Jour · camions · journée complète", "Jour · engins · demi-journée"]);
    expect(messageFinanceCloture({ site: "Tongon", date: "2026-12-16", vehicules, resume: r }).corps).toContain("PELLE01 (TRAORE MOUSSA)");
    expect(messageRhCloture({ site: "Tongon", date: "2026-12-16", personnes }).corps).toContain("TRAORE MOUSSA (demi)");
  });
  it("le bon suit la décision du superviseur", () => {
    expect(avecCloture({ produit: false, motif: "panne" }, { travaille: true, duree: "demi" }).produit).toBe(true);
    expect(avecCloture({ produit: true, motif: "" }, { travaille: false, motif: "Panne" })).toMatchObject({ produit: false, panne: true });
    expect(avecCloture({ produit: true, motif: "" }, null).produit).toBe(true);
  });
});

describe("Jours dus et jours travaillés (RH)", () => {
  it("demi-journée de la clôture dans le dossier", () => {
    const { jours } = joursPersonne({ pointages: [{ date: "2026-12-16", etat: "validee", situation: "en_fonction_camion", cloture: { duree: "demi", par: { nom: "SEKA" } } }], aujourdhui: "2026-12-16" });
    expect(jours[0].valeur).toBe(0.5);
  });
  it("repos, congé et maladie ne sont pas dus ; un jour sans rien reste dû", () => {
    const r = joursDus({
      jours: [{ date: "2026-12-01", valeur: 1 }, { date: "2026-12-02", valeur: 0.5, nuit: true }],
      pointages: [{ date: "2026-12-03", situation: "repos" }], cases: [{ date: "2026-12-04", c: "MA" }], conges: ["2026-12-05"],
      debut: "2026-12-01", fin: "2026-12-07", aujourdhui: "2026-12-16",
    });
    expect(r).toMatchObject({ periode: 7, travailles: 1.5, repos: 1, maladie: 1, conges: 1, dus: 4, nuit: 1, demi: 1 });
    expect(r.nonPointes).toEqual(["2026-12-06", "2026-12-07"]);
  });
  it("période pour tout le personnel, arrivée prise en compte", () => {
    const r = joursPeriode({
      personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR", site: "Tongon" }],
      pointages: [{ nom: "ALI KONE", date: "2026-12-02", etat: "validee", situation: "en_fonction_camion", site: "Tongon" }],
      fiches: [{ nom: "KONE ALI", debut: "2026-12-02" }], debut: "2026-12-01", fin: "2026-12-03", aujourdhui: "2026-12-16",
    });
    expect(r.lignes).toHaveLength(1);
    expect(r.lignes[0]).toMatchObject({ nom: "KONE ALI", travailles: 1, dus: 2, taux: 50, site: "Tongon" });
    expect(r.lignes[0].jours[0].slice(0, 4)).toEqual(["2026-12-02", 1, "J", "C"]);
  });
});
