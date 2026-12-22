import { describe, it, expect } from "vitest";
import {
  situationClient, syntheseRecouvrement, syntheseEngagements, alertesEcheances, historiqueCheques, nettoyerFacture, controlerFacture,
  nettoyerEncaissement, controlerEncaissement, controlerRelance, nettoyerRelance, controlerChequeEmis, cleClient, echeanceFacture, trancheDe,
  lignesExportRecouvrement,
} from "./recouvrement.js";

const F = (id, date, net, extra = {}) => ({ id, num: id, client: "PFO", date, net, ...extra });
const JOUR = "2026-12-22";

describe("Recouvrement : situation d'un client", () => {
  it("affecte les encaissements aux factures les plus anciennes et calcule le retard", () => {
    const d = {
      factures: [F("f1", "2026-09-01", 100), F("f2", "2026-10-01", 200), F("f3", "2026-12-10", 300)],
      encaissements: [{ id: "e1", client: "PFO", montant: 150, date: "2026-11-01" }],
    };
    const s = situationClient("PFO", d, JOUR);
    expect(s.solde).toBe(450);
    expect(s.factures.map((f) => [f.id, f.reste, f.statut])).toEqual([["f1", 0, "reglee"], ["f2", 150, "partielle"], ["f3", 300, "a_echoir"]]);
    expect(s.factures[1].retard).toBe(52); // échéance 31/10
    expect(s.echu).toBe(150);
    expect(s.tranches.j60).toBe(150);
    expect(s.tranches.a_echoir).toBe(300);
  });
  it("respecte un rattachement explicite à une facture", () => {
    const d = { factures: [F("f1", "2026-09-01", 100), F("f2", "2026-10-01", 200)], encaissements: [{ client: "PFO", montant: 200, factures: ["f2"] }] };
    const s = situationClient("PFO", d, JOUR);
    expect(s.factures.find((f) => f.id === "f2").reste).toBe(0);
    expect(s.factures.find((f) => f.id === "f1").reste).toBe(100);
  });
  it("ne compte ni les factures annulées ou hors point, ni les encaissements annulés ; l'avoir réduit le solde", () => {
    const d = {
      factures: [F("f1", "2026-09-01", 100), F("f2", "2026-10-01", 200, { annule: { motif: "x" } }), F("f3", "2026-10-02", 50, { exclu: true }), F("a1", "2026-11-01", -30, { avoir: true })],
      encaissements: [{ client: "PFO", montant: 10, annule: { motif: "y" } }],
    };
    const s = situationClient("PFO", d, JOUR);
    expect(s.solde).toBe(70);
    expect(s.factures.find((f) => f.id === "f1").reste).toBe(70);
  });
  it("l'écart de reprise ramène le solde au point des arriérés", () => {
    const d = { factures: [F("f1", "2026-09-01", 1000)], encaissements: [{ client: "PFO", montant: 400, mode: "ecart_reprise" }] };
    const s = situationClient("PFO", d, JOUR);
    expect(s.solde).toBe(600);
    expect(s.ecartReprise).toBe(400);
  });
  it("échéance : la sienne, sinon date + délai du client ou 30 jours", () => {
    expect(echeanceFacture({ date: "2026-10-01", echeance: "2026-10-10" })).toBe("2026-10-10");
    expect(echeanceFacture({ date: "2026-10-01", client: "X" })).toBe("2026-10-31");
    expect(echeanceFacture({ date: "2026-10-01", client: "X" }, { X: 60 })).toBe("2026-11-30");
    expect(trancheDe(-5).cle).toBe("a_echoir");
    expect(trancheDe(95).cle).toBe("plus90");
  });
});

describe("Recouvrement : synthèse", () => {
  it("totalise les clients débiteurs, met à part ce qu'on doit reverser, repère les relances dues", () => {
    const d = {
      factures: [F("f1", "2026-08-01", 500), { id: "l1", num: "l1", client: "LAF", date: "2026-01-01", net: -80 }, { id: "c1", num: "c1", client: "CML", date: "2026-12-01", net: 90 }],
      encaissements: [],
      relances: [{ client: "PFO", date: "2026-12-01", type: "appel", note: "ok", prochaine: "2026-12-20" }],
    };
    const s = syntheseRecouvrement(d, JOUR, { clients: [{ cle: "PFO", nom: "PFO CONSTRUCTION" }] });
    expect(s.total).toBe(590);
    expect(s.aReverser).toBe(80);
    expect(s.clients[0].nom).toBe("PFO CONSTRUCTION");
    expect(s.relancesDues.map((c) => c.cle)).toEqual(["PFO"]);
    expect(s.plus90).toBe(500);
    const l = lignesExportRecouvrement(s);
    expect(l[0][0]).toBe("Point du recouvrement");
  });
});

describe("Recouvrement : saisie", () => {
  it("contrôle une facture", () => {
    const f = nettoyerFacture({ client: "PFO", num: "F1", date: "2026-12-01", nature: "Location", caht: "1 000", tva: "180" });
    expect(f.ttc).toBe(1180);
    expect(f.net).toBe(1180);
    expect(controlerFacture(f)).toBeNull();
    expect(controlerFacture({ ...f, echeance: "2026-11-01" })).toMatch(/précéder/);
    expect(controlerFacture({ ...f, net: -5 })).toMatch(/avoir/);
  });
  it("contrôle un encaissement par chèque et une relance", () => {
    const e = nettoyerEncaissement({ client: "PFO", date: "2026-12-01", montant: 5, mode: "cheque" });
    expect(controlerEncaissement(e)).toMatch(/numéro/);
    expect(nettoyerEncaissement({ mode: "ecart_reprise" }).mode).toBe("");
    expect(controlerRelance(nettoyerRelance({ client: "PFO", date: "2026-12-10", type: "appel", note: "x", prochaine: "2026-12-01" }))).toMatch(/après/);
    expect(controlerChequeEmis({ num: "12", date: "2026-12-01", banque: "x" }, { banques: [{ id: "sib" }] })).toMatch(/banque/);
    expect(cleClient("Société PFO Construction SARL")).toBe(cleClient("PFO CONSTRUCTION"));
  });
});

describe("Échéancier des dépenses", () => {
  const E = (id, echeance, statut = "a_payer", extra = {}) => ({ id, fournisseur: "KABALANE", designation: "Pneus", montant: 100, modePrevu: "cheque", echeance, statut, ...extra });
  it("range par période et suit les chèques émis", () => {
    const s = syntheseEngagements([E("a", "2026-12-10"), E("b", "2026-12-25"), E("c", "2027-01-10"), E("d", null), E("e", "2026-12-01", "paye"),
      E("f", "2026-12-24", "cheque_emis", { cheque: { num: "9", date: "2026-12-20", encaissementPrevu: "2027-03-01" } })], JOUR);
    expect(s.retard.map((x) => x.id)).toEqual(["a"]);
    expect(s.semaine.map((x) => x.id)).toEqual(["b"]);
    expect(s.mois.map((x) => x.id)).toEqual(["c"]);
    expect(s.sansDate.map((x) => x.id)).toEqual(["d"]);
    expect(s.plusTard.map((x) => x.id)).toEqual(["f"]);
    expect(s.total).toBe(500);
    expect(historiqueCheques([E("f", null, "cheque_emis", { cheque: { num: "9", date: "2026-12-20" } })])[0].num).toBe("9");
  });
  it("alerte 3 jours avant, le jour même et en retard", () => {
    const a = alertesEcheances([E("a", "2026-12-24"), E("b", "2026-12-22"), E("c", "2026-12-01"), E("d", "2027-01-30"), E("e", "2026-12-22", "paye")], JOUR);
    expect(a.map((x) => [x.id, x.palier])).toEqual([["a", "j3"], ["b", "jour"], ["c", "retard"]]);
  });
});
