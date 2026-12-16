import { describe, it, expect } from "vitest";
import { cleTiers, tiersValable, achatsDepuisCaisse, achatsDepuisMaintenance, operationsFinancier, visitesDepuisCourses, construireRepertoire,
  chercherTiers, chercherPieces, achatsDuTiers, nettoyerFiche, controlerFiche, nettoyerDemarche, controlerDemarche, telephoneNet } from "./index.js";

const caisse = [
  { id: "1", num: "LS-2612-001", statut: "valide", paiement: { at: 1 }, type: "pieces", typeNom: "Pièces détachées", fournisseur: "Ets Koné & Frères", date: "2026-12-02", site: "Tongon", camions: ["AA-1"],
    lignes: [{ lib: "2 × Filtre à huile", mt: 30000, piece: { nom: "Filtre à huile", ref: "FH-12", qte: 2, pu: 15000 } }, { lib: "Joint culasse", mt: 50000, engin: "BB-2", piece: { nom: "Joint culasse", qte: 1, pu: 50000 } }] },
  { id: "2", num: "LS-2612-002", statut: "valide", type: "pieces", fournisseur: "KONE ET FRERES", date: "2026-12-10", camions: [], lignes: [{ lib: "Filtre à huile", mt: 16000, piece: { nom: "Filtre à huile", qte: 1, pu: 16000, engin: "CC-3" } }] },
  { id: "3", statut: "valide", type: "ration", fournisseur: "Wave", lignes: [{ lib: "ration", mt: 5000 }] },
  { id: "4", statut: "refuse", type: "pieces", fournisseur: "X SARL", lignes: [{ lib: "a", mt: 1 }] },
  { id: "pdr-9", statut: "valide", type: "pieces", fournisseur: "A, B", origine: { pdr: "PDR-1" }, lignes: [{ lib: "y", mt: 1 }] },
  { id: "5", statut: "valide", type: "carburant", fournisseur: "Néant", lignes: [{ lib: "Gasoil", mt: 1 }] },
];
const mnt = [{ id: "PDR-1", statut: "cloturee", paiement: { at: 1 }, immat: "DD-4", soumiseLe: Date.parse("2026-12-05T08:00:00Z"), lignes: [{ designation: "Filtre à huile", ref: "FH-12", qte: 3, pu: 14000, fournisseur: "Garage Moderne" }] },
  { id: "PDR-2", statut: "brouillon", lignes: [{ designation: "Pneu", qte: 1, pu: 1, fournisseur: "Garage Moderne" }] }];

describe("répertoire des fournisseurs et clients", () => {
  it("clé : sans accents, ponctuation ni forme juridique", () => {
    expect(cleTiers("Ets Koné & Frères")).toBe(cleTiers("KONE ET FRERES"));
    expect(cleTiers("SARL")).toBe("sarl");
    expect(tiersValable("Néant")).toBe(false);
    expect(telephoneNet("+225 07 07 12 34 56")).toBe("0707123456");
  });
  it("achats de la Caisse (hors rations, refusées, miroirs) et de la Maintenance", () => {
    const a = achatsDepuisCaisse(caisse);
    expect(a.map((x) => x.designation)).toEqual(["Filtre à huile", "Joint culasse", "Filtre à huile"]);
    expect(a[0]).toMatchObject({ engin: "AA-1", pu: 15000, qte: 2, paye: true });
    expect(a[1].engin).toBe("BB-2");
    expect(a[2].engin).toBe("CC-3");
    const m = achatsDepuisMaintenance(mnt);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ engin: "DD-4", mt: 42000, date: "2026-12-05", source: "maintenance" });
  });
  it("répertoire : un fournisseur pour deux écritures, coursiers, Financier, fiche", () => {
    const achats = [...achatsDepuisCaisse(caisse), ...achatsDepuisMaintenance(mnt)];
    const visites = visitesDepuisCourses([{ id: "c", statut: "faite", motif: "Achat de pièces", zone: "Yopougon", contact: "M. Yao", telephone: "0101010101", fini: { date: "2026-12-11", gps: { lat: 5.3, lng: -4.0 }, tiers: { nom: "Garage moderne", type: "fournisseur", telephone: "0505050505" } } }]);
    const operations = operationsFinancier([{ id: "o", categorie: "client", client: "Endeavour Mining", montant: 1000000, dateReception: "2026-12-01" }, { id: "caisse-1", categorie: "fournisseur", fournisseur: "Ets Koné", montant: 1 }]);
    const fiches = [{ cle: cleTiers("Endeavour Mining"), nom: "ENDEAVOUR MINING", types: ["client"], telephones: ["0202020202"], adresse: "Cocody", demarches: [{ date: "2026-12-12" }] }];
    const r = construireRepertoire({ achats, visites, operations, fiches, noms: [{ nom: "Endeavour Mining", type: "client" }] });
    const kone = r.find((t) => t.cle === cleTiers("KONE ET FRERES"));
    expect(kone).toMatchObject({ achats: 3, montant: 96000, paye: 80000, engins: 3, types: ["fournisseur"] });
    const garage = r.find((t) => t.cle === "garage moderne");
    expect(garage).toMatchObject({ achats: 1, visites: 1, zones: ["Yopougon"], gps: { lat: 5.3, lng: -4.0 } });
    expect(garage.telephones).toEqual(["0505050505"]);
    const client = r.find((t) => t.cle === cleTiers("Endeavour Mining"));
    expect(client).toMatchObject({ nom: "ENDEAVOUR MINING", cheques: 1, demarches: 1, fiche: true });
    expect(r.filter((t) => /kone/.test(t.cle))).toHaveLength(1); // le chèque repris de la Caisse n'est pas recompté
  });
  it("recherche : tiers par téléphone ou zone, pièce chez un fournisseur avec prix et immatriculations", () => {
    const achats = [...achatsDepuisCaisse(caisse), ...achatsDepuisMaintenance(mnt)];
    const r = construireRepertoire({ achats });
    expect(chercherTiers(r, "frere").map((t) => t.cle)).toEqual([cleTiers("Kone et freres")]);
    const p = chercherPieces(achats, "filtre huile");
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ nombre: 2, dernierPrix: 16000, prixMin: 15000, dernier: "2026-12-10" });
    expect(p[0].engins.sort()).toEqual(["AA-1", "CC-3"]);
    expect(chercherPieces(achats, "FH12").length).toBe(2);
    const t = achatsDuTiers(achats, cleTiers("KONE ET FRERES"));
    expect(t.achats[0].date).toBe("2026-12-10");
    expect(t.parEngin[0]).toMatchObject({ engin: "BB-2", montant: 50000 });
  });
  it("fiche et démarche contrôlées", () => {
    const f = nettoyerFiche({ nom: "Total", types: ["client", "bidon"], telephones: "07 07 07 07 07, 0707070707", email: "x" });
    expect(f.types).toEqual(["client"]);
    expect(f.telephones).toEqual(["0707070707"]);
    expect(controlerFiche(f)).toEqual(["Adresse e-mail incorrecte."]);
    expect(controlerDemarche(nettoyerDemarche({ objet: "Visite", resultat: "inconnu" }))).toHaveLength(1);
  });
});
