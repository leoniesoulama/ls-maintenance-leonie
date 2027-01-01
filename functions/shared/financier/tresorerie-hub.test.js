import { describe, it, expect } from "vitest";
import { syntheseTresorerieDe, alertesTresorerie, ongletsTresorerie, ongletTresorerie, accesTresorerie, RUBRIQUES_TRESORERIE } from "./tresorerie-hub.js";
import { syntheseRecouvrement, syntheseEngagements } from "./recouvrement.js";
import { resteAPayer, totalDemande, montantPaye } from "../caisse/acomptes.js";
import { cartesAutorisees } from "../espaces.js";

const outils = { resteAPayer, totalDemande, montantPaye };
const jour = "2026-12-22";

describe("Comptabilité et trésorerie : tableau de bord", () => {
  const base = () => syntheseTresorerieDe({
    jour, outils, soldes: { wave: 1000000, especes: 200000 }, seuil: 1500000,
    attente: [{ total: 50000 }, { total: 25000 }],
    aPayer: [{ total: 400000, etat: "a_payer" }, { total: 1000000, etat: "paiement_partiel", acomptes: [{ montant: 300000 }] }],
    sansJustif: [{ total: 80000 }],
    mouvements: [{ type: "paiement", montant: -120000 }, { type: "paiement", montant: -30000 }, { type: "approvisionnement", montant: 500000 }, { type: "recomptage", montant: 1000 }],
    banques: [{ id: "b1", nom: "Banque A", definie: true, actuel: 5000000, previsionnel: 4500000, deposes: { total: 100000 }, emis: { total: 600000 } },
      { id: "b2", nom: "Banque B", definie: false, actuel: 0, deposes: { total: 0 }, emis: { total: 0 } }],
    recouvrement: syntheseRecouvrement({ factures: [{ id: "f1", client: "c1", clientNom: "Client 1", num: "F1", date: "2026-08-01", net: 1000000 }], encaissements: [], relances: [] }, jour),
    echeancier: syntheseEngagements([{ id: "e1", fournisseur: "Fourn", montant: 300000, statut: "a_payer", echeance: "2026-12-10" }, { id: "e2", fournisseur: "Fourn", montant: 200000, statut: "a_payer", echeance: "2026-12-25" }], jour),
    bons: { attendus: 4, remis: 1, retard: 2, urgents: 1 },
  });
  it("caisse : soldes, à valider, à payer (reste après acompte), payé ce mois, entrées", () => {
    const s = base();
    expect(s.caisse.waveSousSeuil).toBe(true);
    expect(s.caisse.aValider).toEqual({ nb: 2, total: 75000 });
    expect(s.caisse.aPayer).toEqual({ nb: 2, total: 1100000, partiels: 1 });
    expect(s.caisse.payeMois).toEqual({ nb: 2, total: 150000 });
    expect(s.caisse.entreesMois.total).toBe(500000);
    expect(s.caisse.sansJustificatif.nb).toBe(1);
  });
  it("banques : seules celles avec un solde de départ sont comptées", () => {
    const s = base();
    expect(s.banques.total).toBe(5000000);
    expect(s.banques.sansSolde).toBe(1);
    expect(s.banques.emis).toBe(600000);
  });
  it("recouvrement, dépenses à payer et position", () => {
    const s = base();
    expect(s.recouvrement.total).toBe(1000000);
    expect(s.recouvrement.plus90).toBe(1000000);
    expect(s.recouvrement.sansRelance).toBe(1);
    expect(s.depenses.total).toBe(500000);
    expect(s.depenses.retard).toBe(300000);
    expect(s.depenses.semaine).toBe(200000);
    expect(s.position.tresorerie).toBe(6200000);
    expect(s.position.aSortir).toBe(1100000 + 300000 + 200000);
  });
  it("alertes : seuil Wave, couverture, retards, créances, justificatifs, bons, banque sans solde", () => {
    const cles = base().alertes.map((a) => a.cle);
    expect(cles).toEqual(["wave", "couverture", "retard", "plus90", "relances", "justif", "bons", "banques"]);
  });
  it("aucune alerte quand tout va bien", () => {
    expect(alertesTresorerie({ wave: 3000000, seuil: 1500000, aPayer: 0, nbAPayer: 0, banques: [{ definie: true }] })).toEqual([]);
  });
  it("données vides : rien ne plante", () => {
    const s = syntheseTresorerieDe({ jour, outils });
    expect(s.caisse.wave).toBeNull();
    expect(s.position.tresorerie).toBe(0);
    expect(s.alertes.map((a) => a.cle)).toEqual(["aucune_banque"]);
  });
});

describe("Comptabilité et trésorerie : onglets", () => {
  const tous = ["caisse", "financier", "caisseaa", "repertoire", "planning", "pilotage", "rapport_jour"];
  it("Direction : toutes les rubriques, Caisse et Factures et recouvrement d'abord", () => {
    const r = ongletsTresorerie({ roleCaisse: "DG", modules: tous });
    expect(r.map((x) => x.k)).toEqual(["caisse", "clients", "fournisseurs", "banque", "paie", "analyse"]);
    expect(r[0].onglets.map((o) => o.k)).toContain("caisse_delais");
    expect(r[1].onglets.map((o) => o.k)).toContain("recouvrement");
  });
  it("comptabilité non habilitée à payer : pas de bloc de paiement ni de délais", () => {
    const ks = ongletsTresorerie({ roleCaisse: "CAISSE", modules: ["caisse", "financier"] }).flatMap((r) => r.onglets.map((o) => o.k));
    expect(ks).not.toContain("caisse_bloc");
    expect(ks).not.toContain("caisse_delais");
    expect(ks).toContain("caisse_solde");
    expect(ongletTresorerie({ roleCaisse: "CAISSE", payeur: true, modules: ["caisse"] }, "caisse_bloc")?.vue).toBe("bloc");
  });
  it("un onglet dont le module n'est pas ouvert disparaît", () => {
    expect(ongletTresorerie({ roleCaisse: "RAF", modules: ["caisse", "financier"] }, "rentabilite")).toBeNull();
    expect(ongletTresorerie({ roleCaisse: "RAF", modules: ["caisse", "financier", "planning"] }, "synthese_paie").vue).toEqual({ onglet: "presence" });
  });
  it("chaque onglet a un titre, une explication et un module", () => {
    for (const r of RUBRIQUES_TRESORERIE) for (const o of r.onglets) expect(o.titre && o.sous && o.module, o.k).toBeTruthy();
  });
  it("accès : RAF, Direction, comptabilité, support", () => {
    expect(accesTresorerie({ roleCaisse: "RAF" })).toBe(true);
    expect(accesTresorerie({ roleCaisse: "SUP" })).toBe(false);
    expect(accesTresorerie({ support: true })).toBe(true);
  });
  it("accueil : la carte Comptabilité et trésorerie ouvre cet écran ; sans lui, la Caisse", () => {
    const avec = cartesAutorisees({ modules: ["tresorerie", "caisse", "financier"], u: { roleCaisse: "RAF" } }).find((c) => c.k === "comptabilite");
    expect(avec.rubriques[0].module).toBe("tresorerie");
    const sans = cartesAutorisees({ modules: ["caisse"], u: { roleCaisse: "SUP" } }).find((c) => c.k === "comptabilite");
    expect(sans.rubriques[0].module).toBe("caisse");
  });
});

describe("v642 : rations et transport jamais comptés « sans justificatif »", () => {
  it("retire les anciennes rations et le transport du compteur", () => {
    const s = syntheseTresorerieDe({ jour: "2027-01-01", sansJustif: [{ type: "ration", total: 5000 }, { type: "transport", total: 20000 }, { type: "transport_admin", total: 3000 }, { type: "pieces", total: 80000 }] });
    expect(s.caisse.sansJustificatif).toEqual({ nb: 1, total: 80000 });
  });
});
