import { describe, it, expect } from "vitest";
import REF from "./listes-tableau-de-bord.json";
import {
  CATALOGUE_FINANCE, CATEGORIES_FINANCE, imputationLigne, categorieDepuisEngagement, depensesParCategorie, lignesExportCategories,
} from "./categories-finance.js";
import { TYPES_FINANCE, typeDepuisEngagement, nettoyerLigneFinance, controlerLignesFinance, demandeDepuisEngagement } from "./finance.js";
import { lignesSaisie } from "./export-saisie.js";
import { CLES_CHARGES, categorieLigne } from "../pilotage/index.js";

describe("catalogue des catégories du service financier", () => {
  it("chaque nature de paiement a ses catégories, clés uniques", () => {
    for (const t of TYPES_FINANCE) expect(CATALOGUE_FINANCE[t.k]?.length, t.k).toBeGreaterThan(0);
    const cles = Object.values(CATALOGUE_FINANCE).flat().flatMap((g) => g.items.map((c) => c.k));
    expect(new Set(cles).size).toBe(cles.length);
    expect(cles.length).toBeGreaterThan(60);
  });
  it("poste, catégorie et type existent lettre pour lettre dans l'onglet LISTES ; charge du Pilotage connue", () => {
    for (const c of Object.values(CATEGORIES_FINANCE)) {
      expect(REF.postes[c.service], `${c.k} poste`).toContain(c.tdb[0]);
      expect(REF.categories, `${c.k} catégorie`).toContain(c.tdb[1]);
      expect(REF.types, `${c.k} type`).toContain(c.tdb[2]);
      expect(c.pilotage === null || CLES_CHARGES.includes(c.pilotage), c.k).toBe(true);
      expect(c.compte, c.k).toMatch(/^\d+$/);
    }
  });
  it("électricité et loyer d'un site : service Opération et poste du site", () => {
    const e = imputationLigne({ cat: "electricite", site: "Tongon" }, { ref: REF });
    expect(e.service).toBe("Opération");
    expect(e.tdb[0]).toBe("Facture CIE /TONGON ");
    expect(e.tdb[2]).toBe("CIE TONGON");
    const s = imputationLigne({ cat: "electricite" }, { siteDemande: "Siège LS", ref: REF });
    expect(s.service).toBe("Administration");
    const l = imputationLigne({ cat: "loyer_site", site: "PFO Soubré" }, { ref: REF });
    expect(l.tdb[0]).toBe("Loyer soubré");
    expect(imputationLigne({ cat: "loyer_siege" }, { siteDemande: "Tongon" }).site).toBe("Siège LS");
  });
  it("une dépense de l'échéancier reçoit une catégorie de sa nature", () => {
    for (const categorie of ["fournisseur", "sous_traitant", "impots", "assurance", "investissement", "loyer", "autre", "cnps", "banque", "traite", "pret", "electricite", "eau", "telephone", "charges"]) {
      const e = { categorie, montant: 1000, fournisseur: "X" };
      expect(CATEGORIES_FINANCE[categorieDepuisEngagement(e)].type, categorie).toBe(typeDepuisEngagement(e));
    }
    const d = demandeDepuisEngagement({ categorie: "fournisseur", cat: "pneus", montant: 500, fournisseur: "Pneus SA", designation: "84 pneus" });
    expect(d.lignes[0].cat).toBe("pneus");
    expect(d.lignes[0].catAuto).toBeUndefined();
    expect(demandeDepuisEngagement({ categorie: "assurance", montant: 500, fournisseur: "Assur" }).lignes[0]).toMatchObject({ cat: "ass_autre", catAuto: true });
  });
  it("la catégorie est obligatoire et doit être de la nature", () => {
    const msgs = { ok: [], ko: [], warn: [] };
    const f = { ok: (m) => msgs.ok.push(m), ko: (m) => msgs.ko.push(m), warn: (m) => msgs.warn.push(m) };
    controlerLignesFinance([nettoyerLigneFinance({ lib: "Pneus", mt: 100 })], f, "fin_fournisseur");
    expect(msgs.ko.join()).toMatch(/catégorie/i);
    msgs.ko = [];
    controlerLignesFinance([nettoyerLigneFinance({ lib: "Pneus", mt: 100, cat: "cnps_mois" })], f, "fin_fournisseur");
    expect(msgs.ko.length).toBe(1);
    msgs.ko = [];
    controlerLignesFinance([nettoyerLigneFinance({ lib: "Pneus", mt: 100, cat: "pneus", site: "Tongon" })], f, "fin_fournisseur");
    expect(msgs.ko).toEqual([]);
    expect(nettoyerLigneFinance({ lib: "a", mt: 1, cat: "inconnue" }).cat).toBeUndefined();
  });
});

const demande = {
  id: "d1", num: "LS-2612-001", type: "fin_fournisseur", service: "Comptabilité", site: "Siège LS", total: 1000, montant: 1000, frais: 0, fournisseur: "Garage Z",
  objet: "Factures novembre", circuit: [], lignes: [
    { lib: "Pneus", mt: 600, cat: "pneus", site: "Tongon", engins: ["AA-1"], ref: "F1" },
    { lib: "Loyer", mt: 400, cat: "loyer_siege", engins: [] },
  ],
};

describe("répartition et exports", () => {
  it("répartit un paiement au prorata des objets", () => {
    const r = depensesParCategorie({ mouvements: [{ montant: -1000, at: 1, demande: { id: "d1" } }], demandes: { d1: demande } });
    expect(r.total).toBe(1000);
    expect(r.parCategorie.find((c) => c.cle === "pneus").montant).toBe(600);
    expect(r.parService.map((x) => x.libelle).sort()).toEqual(["Administration", "Maintenance"]);
    expect(r.parSite.find((x) => x.libelle === "Tongon").montant).toBe(600);
    expect(lignesExportCategories(r).length).toBeGreaterThan(10);
  });
  it("SAISIE CAISSE : une ligne par objet, avec le service et le poste de sa catégorie", () => {
    const rows = lignesSaisie({ montant: -1000, at: Date.UTC(2026, 11, 22), type: "paiement" }, demande);
    expect(rows).toHaveLength(2);
    expect(rows[0][2]).toBe("Maintenance");
    expect(rows[0][4]).toBe("Pneumatiques");
    expect(rows[0][11]).toBe(600);
    expect(rows[1][2]).toBe("Administration");
    expect(rows[1][11]).toBe(400);
    for (const r of rows) { expect(REF.categories).toContain(r[5]); expect(REF.types).toContain(r[6]); }
  });
  it("Pilotage : la charge vient de la catégorie (investissement = pas une charge)", () => {
    expect(categorieLigne(demande, demande.lignes[0])).toBe("pneus");
    expect(categorieLigne(demande, { cat: "inv_vehicule" })).toBe(null);
  });
});
