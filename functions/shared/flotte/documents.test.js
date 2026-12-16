import { describe, it, expect } from "vitest";
import { nettoyerDocument, controlerDocument, cartesGrisesDrive, dossiersEngin, peutAjouterDocument, peutRetirerDocument, fichiersFlotte } from "./documents.js";

const cles = (...l) => new Set(l);

describe("documents d'un engin (module Flotte)", () => {
  it("rattache les cartes grises et récépissés du Drive par la plaque", () => {
    expect(cartesGrisesDrive(cles("AA618JV01")).map((d) => d.titre)).toEqual(["CARTE GRISE AA-618-JV-01 (LT02)"]);
    expect(cartesGrisesDrive(cles("AA820AM01")).map((d) => d.titre)).toEqual(["CARTE GRISE AA-820-AM"]); // « 01 » absent du nom du fichier
    expect(cartesGrisesDrive(cles("442WWCI01"))[0]).toMatchObject({ sorte: "recepisse" }); // « RECEPISSE 2025442WWCI01 »
    expect(cartesGrisesDrive(cles("444WWCI01"))).toHaveLength(1); // faute de frappe WWW dans le nom du fichier
    expect(cartesGrisesDrive(cles("4393KV01"))).toHaveLength(1); // une carte pour deux plaques
    expect(cartesGrisesDrive(cles("ZZ999ZZ01"))).toEqual([]);
  });
  it("nettoie et contrôle un document ajouté", () => {
    const d = nettoyerDocument({ dossier: "facture_achat", montant: "1 250 000", path: "flotte/documents/AB/1.pdf", url: "u", echeance: "2027-01-01" });
    expect(d).toMatchObject({ titre: "Facture d'achat", montant: 1250000, echeance: null });
    expect(controlerDocument(d, "AB")).toEqual([]);
    expect(controlerDocument(nettoyerDocument({ dossier: "autre", path: "flotte/documents/AB/1.pdf", url: "u" }), "AB")[0]).toMatch(/nom au document/);
    expect(controlerDocument(nettoyerDocument({ dossier: "vt", dateDocument: "2026-12-01", echeance: "2026-01-01", path: "flotte/documents/AB/1.pdf", url: "u" }), "AB")[0]).toMatch(/avant la date/);
    expect(nettoyerDocument({ dossier: "inconnu" }).dossier).toBe("autre");
  });
  it("range chaque source dans son dossier, sans doublon de la saisie recopiée, et garde l'échéance la plus récente", () => {
    const deposes = [{ id: "f1", dossier: "vt", echeance: "2027-05-01", url: "a", at: 2 }, { id: "f2", dossier: "vt", retire: { at: 3 }, at: 3 }];
    const saisies = [
      { id: "s1", type: "document_admin", doc_type: "vt", date_expiration: "2026-03-01", ts: 1 },
      { id: "s2", type: "document_admin", doc_type: "vt", date_expiration: "2027-05-01", flotte_doc: "f1", ts: 2 },
    ];
    const d = dossiersEngin({ deposes, saisies, drive: [{ titre: "CARTE GRISE X", lien: "l", sorte: "carte_grise" }],
      docsFiche: [{ type: "ASSURANCE — attestation", lien: "a" }, { type: "CONTROLE GENERAL janvier 2026 (PDF)", lien: "c" }], fiche: { assurance_echeance: "2027-01-06" } });
    const par = Object.fromEntries(d.map((x) => [x.id, x]));
    expect(par.vt.elements.map((e) => e.id)).toEqual(["f1", "s1"]);
    expect(par.vt.echeanceActuelle).toBe("2027-05-01");
    expect(par.carte_grise.elements).toHaveLength(1);
    expect(par.assurance.elements.map((e) => e.url)).toEqual(["a"]);
    expect(par.assurance.echeanceActuelle).toBe("2027-01-06");
    expect(par.autre.elements.map((e) => e.url)).toEqual(["c"]);
    expect(par.facture_achat.elements).toEqual([]);
  });
  it("droits d'ajout et de retrait", () => {
    expect(peutAjouterDocument({ uid: "a", roleMaintenance: "saisie" }, {})).toBe(true);
    expect(peutAjouterDocument({ uid: "a", roleCaisse: "SUP" }, {})).toBe(false);
    expect(peutAjouterDocument({ uid: "s" }, { superviseurs: [{ uid: "s" }] })).toBe(true);
    expect(peutRetirerDocument({ uid: "a" }, { par: { uid: "a" } })).toBe(true);
    expect(peutRetirerDocument({ uid: "b", roleCaisse: "TECH" }, { par: { uid: "a" } })).toBe(false);
    expect(peutRetirerDocument({ uid: "b", roleCaisse: "DG" }, { par: { uid: "a" } })).toBe(true);
  });
});

describe("Fichiers de la flotte (16/12/2026)", () => {
  it("tous les documents de tous les engins, sans les retirés ni les copies d'un dépôt, plus récents d'abord", () => {
    const l = fichiersFlotte({
      deposes: [{ id: "a", engin: "AA-1", dossier: "facture_achat", titre: "Facture", at: 20 }, { id: "b", engin: "AA-2", dossier: "vt", at: 30, retire: { motif: "x" } }],
      saisies: [{ id: "s1", type: "document_admin", doc_type: "assurance", camion: "AA-3", ts: 40, maintenancier: "KONE (Saisie)" },
        { id: "s2", type: "document_admin", doc_type: "vt", camion: "AA-1", ts: 50, flotte_doc: "a" }],
      drive: [{ titre: "CARTE GRISE 1746KE01", lien: "https://d/1", sorte: "carte_grise", plaques: ["1746KE01"] }],
    });
    expect(l.map((x) => x.id)).toEqual(["s-s1", "f-a", "d-https://d/1"]);
    expect(l[0]).toMatchObject({ engin: "AA-3", dossierLabel: "Assurance", par: "KONE", source: "saisie" });
    expect(l[2]).toMatchObject({ engin: "1746KE01", dossier: "carte_grise", source: "drive" });
  });
});
