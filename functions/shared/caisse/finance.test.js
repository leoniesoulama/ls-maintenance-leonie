import { describe, it, expect } from "vitest";
import {
  estDemandeFinance, estConfidentielle, estServiceFinancier, voitDemandeFinance, sansConfidentielles, nettoyerLigneFinance,
  typeDepuisEngagement, modeDepuisEngagement, demandeDepuisEngagement, CLES_FINANCE, SERVICE_FINANCE,
} from "./finance.js";
import { fusionnerConfig } from "./config.js";
import { circuitPour } from "./circuit.js";
import { creerDemande, controlerDemande, peutVoirDemande, sorteLignes, camionsDesLignes, nettoyerLigne } from "./index.js";

const config = fusionnerConfig(null);
const RAF = { uid: "raf", nom: "RAF TEST", roles: ["RAF"] };
const TECH = { uid: "tech", nom: "TECH TEST", roles: ["TECH"] };
const SUP = { uid: "sup", nom: "SUP TEST", roles: ["SUP"] };

const valeurs = (x = {}) => ({
  type: "fin_fournisseur", service: SERVICE_FINANCE, sites: ["Siège LS"], date: "2026-12-22", objet: "Factures pneus de novembre",
  lignes: [
    { lib: "Facture 101", ref: "F-101", mt: 300000, cat: "pneus", detail: "Pneu neuf", engins: ["AA-111-AA01", "AA-222-AA01"] },
    { lib: "Facture 102", ref: "F-102", mt: 200000, cat: "pieces", detail: "Freinage", engins: ["AA-222-AA01", "AA-333-AA01"] },
  ],
  mode: "Chèque", benef: "FOURNISSEUR TEST", fournisseur: "FOURNISSEUR TEST", executant: "caisse", executantNom: "CAISSE TEST",
  demandeurNom: "RAF TEST", ...x,
});

describe("Paiements du service financier dans la Caisse", () => {
  it("les cinq types sont ajoutés à la configuration, au service Comptabilité", () => {
    for (const k of CLES_FINANCE) expect(config.types.find((t) => t.k === k)?.service, k).toBe(SERVICE_FINANCE);
    expect(config.types.at(-1).k).toBe("autre");
  });
  it("demande financière = type financier ou service Comptabilité", () => {
    expect(estDemandeFinance({ type: "fin_cnps" })).toBe(true);
    expect(estDemandeFinance({ type: "admin", service: "Comptabilité" })).toBe(true);
    expect(estDemandeFinance({ type: "carburant", service: "Opération" })).toBe(false);
  });
  it("circuit : validation finale de M. ou Mme SOULAMA seulement", () => {
    const e = circuitPour(SERVICE_FINANCE, 50000000, config, "fin_fournisseur").etapes;
    expect(e).toHaveLength(1);
    expect(e[0].finale).toBe(true);
  });
  it("plusieurs objets et plusieurs véhicules : camions de la demande = tous les véhicules, sans doublon", () => {
    expect(sorteLignes(valeurs())).toBe("finance");
    const lignes = valeurs().lignes.map((l) => nettoyerLigne(l, "finance"));
    expect(lignes[0]).toMatchObject({ lib: "Facture 101", ref: "F-101", mt: 300000, engins: ["AA-111-AA01", "AA-222-AA01"], engin: "AA-111-AA01" });
    expect(camionsDesLignes(lignes)).toEqual(["AA-111-AA01", "AA-222-AA01", "AA-333-AA01"]);
    expect(nettoyerLigneFinance({ lib: "x", mt: 5, engins: ["ab-1", "AB-1"] }).engins).toEqual(["AB-1"]);
  });
  it("création par la RAF : confidentielle, véhicules repris, pas de photo exigée même au gros palier", () => {
    const d = creerDemande(valeurs(), RAF, config, { now: Date.parse("2026-12-22T10:00:00Z"), num: "LS-2612-001" });
    expect(d.confidentiel).toBe(true);
    expect(d.total).toBe(500000);
    expect(d.camions).toEqual(["AA-111-AA01", "AA-222-AA01", "AA-333-AA01"]);
    expect(d.circuit.map((e) => e.niveau)).toEqual(["SOULAMA"]);
    const gros = controlerDemande({ ...valeurs(), montant: 90000000, total: 90000000, lignes: [{ lib: "Traite", mt: 90000000, cat: "pneus", detail: "Pneu neuf", engins: [] }] }, { config, photos: [] });
    expect(gros.checks.filter((c) => c.s === "ko").map((c) => c.m).join(" ")).not.toMatch(/Photo du devis/);
  });
  it("chaque ligne : objet et montant obligatoires (véhicules facultatifs)", () => {
    const c = controlerDemande({ ...valeurs(), lignes: [{ lib: "", mt: 0, engins: [] }, { lib: "Facture 103", mt: 1000, cat: "pneus", detail: "Pneu neuf", engins: [] }], montant: 1000, total: 1000 }, { config, photos: [] });
    expect(c.checks.some((x) => x.s === "ko" && /ligne 1/.test(x.m))).toBe(true);
  });
  it("réservée au service financier : refus pour les autres rôles, et un type financier force le service", () => {
    expect(() => creerDemande(valeurs(), TECH, config, { now: Date.now(), num: "X" })).toThrow(/réservés/);
    const d = creerDemande(valeurs({ service: "Opération" }), RAF, config, { now: Date.now(), num: "LS-2612-002" });
    expect(d.service).toBe(SERVICE_FINANCE);
  });
  it("visibilité : service financier, Direction, support et demandeur seulement", () => {
    const d = { type: "fin_impot", service: SERVICE_FINANCE, confidentiel: true, demandeur: { uid: "raf" } };
    expect(estServiceFinancier(RAF)).toBe(true);
    expect(estServiceFinancier({ roleCaisse: "CAISSE" })).toBe(true);
    expect(estServiceFinancier({ support: true })).toBe(true);
    expect(peutVoirDemande(d, TECH)).toBe(false);
    expect(peutVoirDemande(d, { roles: ["DG"] })).toBe(true);
    expect(voitDemandeFinance(d, { uid: "raf", roles: ["SUP"] })).toBe(true);
    expect(estConfidentielle({ type: "fin_cnps" })).toBe(true);
    const liste = [d, { type: "carburant", service: "Opération" }];
    expect(sansConfidentielles(liste, SUP)).toHaveLength(1);
    expect(sansConfidentielles(liste, RAF)).toHaveLength(2);
  });
  it("dépense de l'échéancier → demande de la Caisse", () => {
    expect(typeDepuisEngagement({ categorie: "impots" })).toBe("fin_impot");
    expect(typeDepuisEngagement({ categorie: "assurance" })).toBe("fin_charges");
    expect(typeDepuisEngagement({ categorie: "sous_traitant" })).toBe("fin_fournisseur");
    expect(modeDepuisEngagement({ modePrevu: "traite" }, config.modes)).toBe("Virement bancaire");
    expect(modeDepuisEngagement({ modePrevu: "cheque" }, config.modes)).toBe("Chèque");
    const v = demandeDepuisEngagement({ fournisseur: "BIA", designation: "Pelle", montant: 6130001, modePrevu: "traite", echeance: "2026-12-18", facture: "T-3" }, { modes: config.modes, date: "2026-12-22" });
    expect(v).toMatchObject({ type: "fin_fournisseur", service: SERVICE_FINANCE, site: "Siège LS", mode: "Virement bancaire", benef: "BIA", fournisseur: "BIA" });
    expect(v.objet.length).toBeGreaterThanOrEqual(8);
    expect(v.lignes[0]).toMatchObject({ lib: "Pelle", mt: 6130001, ref: "T-3" });
    expect(v.obs).toMatch(/Traite/);
  });
});
