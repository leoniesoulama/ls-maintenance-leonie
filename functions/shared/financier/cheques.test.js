import { describe, it, expect } from "vitest";
import {
  enAttenteDePassage, compteARebours, appliquerReport, appliquerChangementType, nettoyerLignesCheques, controlerLignesCheques,
  syntheseChequesEnAttente, alertesCheques, messageChequesBientot, messageReport,
} from "./cheques.js";
import { chequesDe, resteAEmettre, suivreCheques, syntheseEngagements, alertesEcheances, historiqueCheques } from "./recouvrement.js";
import { nettoyerOperation, controlerOperation } from "./index.js";

const JOUR = "2026-12-22";
const FOUR = (id, extra = {}) => ({ id, categorie: "fournisseur", statut: "emis", mode: "cheque", fournisseur: "KABALANE", numero: `N${id}`, montant: 1000, dateEmission: "2026-12-20", banque: "sgbci", ...extra });
const CLI = (id, extra = {}) => ({ id, categorie: "client", statut: "depose", client: "CML", numero: `C${id}`, montant: 5000, dateReception: "2026-12-18", dateDepot: "2026-12-19", ...extra });

describe("Chèques remis pas encore passés sur le compte", () => {
  it("attend : fournisseur émis, client reçu ou déposé ; jamais débité, encaissé, rejeté ou annulé", () => {
    expect(enAttenteDePassage(FOUR("a"))).toBe(true);
    expect(enAttenteDePassage(FOUR("a", { statut: "debite" }))).toBe(false);
    expect(enAttenteDePassage(CLI("b", { statut: "recu" }))).toBe(true);
    expect(enAttenteDePassage(CLI("b", { statut: "encaisse" }))).toBe(false);
    expect(enAttenteDePassage(CLI("b", { statut: "rejete" }))).toBe(false);
    expect(enAttenteDePassage({ categorie: "cnps", statut: "paye" })).toBe(false);
  });
  it("compte à rebours : sans date, J-5, J-3, demain, aujourd'hui, retard", () => {
    expect(compteARebours(FOUR("a"), JOUR).etat).toBe("sans_date");
    expect(compteARebours(FOUR("a", { encaissementPrevu: "2026-12-27" }), JOUR)).toMatchObject({ etat: "a_venir", jours: 5 });
    expect(compteARebours(FOUR("a", { encaissementPrevu: "2026-12-25" }), JOUR)).toMatchObject({ etat: "bientot", jours: 3, court: "J-3" });
    expect(compteARebours(FOUR("a", { encaissementPrevu: "2026-12-23" }), JOUR).etat).toBe("demain");
    expect(compteARebours(FOUR("a", { encaissementPrevu: JOUR }), JOUR).etat).toBe("aujourdhui");
    const r = compteARebours(FOUR("a", { encaissementPrevu: "2026-12-20" }), JOUR);
    expect(r).toMatchObject({ etat: "retard", jours: -2 });
    expect(r.texte).toMatch(/2 jours de retard/);
    expect(compteARebours(CLI("b", { encaissementPrevu: "2026-12-24" }), JOUR).texte).toMatch(/^Entre sur le compte/);
  });
  it("date saisie : gardée tant que le chèque n'est pas passé, jamais avant l'émission", () => {
    const op = nettoyerOperation({ ...FOUR("a"), encaissementPrevu: "2026-12-30" });
    expect(op.encaissementPrevu).toBe("2026-12-30");
    expect(controlerOperation(op, { banques: [{ id: "sgbci", nom: "SGBCI" }] })).toBeNull();
    expect(controlerOperation({ ...op, encaissementPrevu: "2026-12-01" }, { banques: [{ id: "sgbci", nom: "SGBCI" }] })).toMatch(/avant l'émission/);
    expect(nettoyerOperation({ ...FOUR("a"), dateDebit: "2026-12-21", encaissementPrevu: "2026-12-30" }).encaissementPrevu).toBe("");
  });
  it("report : première date sans motif ; changement avec motif, historique gardé", () => {
    const r1 = appliquerReport(FOUR("a"), "2026-12-28", "", { par: { nom: "X" }, at: 1 });
    expect(r1.avant).toBe("");
    expect(r1.champs.encaissementPrevu).toBe("2026-12-28");
    const op = { ...FOUR("a"), ...r1.champs };
    expect(() => appliquerReport(op, "2027-01-05", "")).toThrow(/motif/);
    expect(() => appliquerReport(op, "2026-12-28", "ok ok")).toThrow(/déjà la date/);
    expect(() => appliquerReport(op, "2026-12-10", "trop tôt")).toThrow(/émission/);
    const r2 = appliquerReport(op, "2027-01-05", "Le fournisseur encaissera plus tard", { par: { nom: "X" }, at: 2 });
    expect(r2.champs.reports).toHaveLength(2);
    expect(r2.champs.reports[1]).toMatchObject({ avant: "2026-12-28", apres: "2027-01-05" });
    expect(() => appliquerReport({ ...op, statut: "debite" }, "2027-01-05", "motif long")).toThrow(/plus en attente/);
    expect(messageReport(op, "2026-12-28", "2027-01-05", "motif", "TANO").corps).toMatch(/du 28\/12\/2026 au 05\/01\/2027/);
  });
  it("type de paiement : chèque ↔ virement tant que ce n'est pas débité, motif obligatoire", () => {
    expect(appliquerChangementType(FOUR("a"), "virement", "Le fournisseur veut un virement").champs.mode).toBe("virement");
    expect(() => appliquerChangementType(FOUR("a"), "virement", "")).toThrow(/motif/);
    expect(() => appliquerChangementType(FOUR("a"), "cheque", "motif long")).toThrow(/déjà/);
    expect(() => appliquerChangementType(FOUR("a", { mode: "virement" }), "cheque", "motif long")).toThrow(/numéro/);
    expect(() => appliquerChangementType(FOUR("a", { statut: "debite" }), "virement", "motif long")).toThrow(/débité/);
  });
  it("plusieurs chèques : numéros, montants, total exact ou plafond, dates après l'émission", () => {
    const l = nettoyerLignesCheques([{ numero: "1", montant: "600", encaissementPrevu: "2026-12-30" }, { numero: "2", montant: "400 " }, {}]);
    expect(l).toHaveLength(2);
    expect(controlerLignesCheques(l, { total: 1000, min: 2 })).toBeNull();
    expect(controlerLignesCheques(l, { total: 1200, min: 2 })).toMatch(/écart/);
    expect(controlerLignesCheques(l, { plafond: 900 })).toMatch(/dépasse/);
    expect(controlerLignesCheques([l[0], { ...l[1], numero: "1" }], { total: 1000 })).toMatch(/double/);
    expect(controlerLignesCheques([l[0]], { total: 600, min: 2 })).toMatch(/deux/);
    expect(controlerLignesCheques(l, { total: 1000, dateMin: "2027-01-01" })).toMatch(/précéder/);
  });
  it("synthèse : sorties et entrées, 7 jours, sans date", () => {
    const s = syntheseChequesEnAttente([
      FOUR("a", { encaissementPrevu: "2026-12-20" }), FOUR("b", { encaissementPrevu: "2026-12-24" }), FOUR("c", { encaissementPrevu: "2027-02-01" }), FOUR("d"),
      CLI("e", { encaissementPrevu: "2026-12-23" }), FOUR("f", { statut: "debite", encaissementPrevu: "2026-12-23" }),
    ], JOUR);
    expect(s.retard.map((x) => x.id)).toEqual(["a"]);
    expect(s.semaine.map((x) => x.id)).toEqual(["e", "b"]);
    expect(s.plusTard.map((x) => x.id)).toEqual(["c"]);
    expect(s.sansDate.map((x) => x.id)).toEqual(["d"]);
    expect(s.sorties7).toBe(2000);
    expect(s.entrees7).toBe(5000);
    expect(s.net7).toBe(3000);
  });
  it("alertes : J-3, J-1, jour J, retard ; une nouvelle date relance le compte à rebours", () => {
    const a = alertesCheques([FOUR("a", { encaissementPrevu: "2026-12-25" }), FOUR("b", { encaissementPrevu: "2026-12-23" }), FOUR("c", { encaissementPrevu: JOUR }),
      FOUR("d", { encaissementPrevu: "2026-12-10" }), FOUR("e", { encaissementPrevu: "2027-01-10" }), FOUR("f")], JOUR);
    expect(a.map((x) => [x.id, x.palier])).toEqual([["a", "j3"], ["b", "j1"], ["c", "jour"], ["d", "retard"]]);
    expect(alertesCheques([FOUR("a", { encaissementPrevu: "2026-12-26" })], JOUR)[0]?.cle).toBeUndefined();
    expect(a[0].cle).not.toBe(alertesCheques([FOUR("a", { encaissementPrevu: "2026-12-24" })], JOUR)[0].cle);
    const m = messageChequesBientot(a);
    expect(m.titre).toMatch(/4 chèque/);
    expect(m.corps).toMatch(/KABALANE/);
  });
});

describe("Plusieurs chèques pour une même dépense", () => {
  const E = (extra = {}) => ({ id: "x", fournisseur: "KABALANE", designation: "84 pneus", montant: 3000, modePrevu: "cheque", echeance: "2026-12-31", statut: "a_payer", ...extra });
  it("ancienne dépense à un seul chèque : un chèque du montant de la dépense", () => {
    expect(chequesDe(E({ cheque: { num: "9", operationId: "o9" } }))).toEqual([{ num: "9", operationId: "o9", montant: 3000 }]);
    expect(resteAEmettre(E({ cheque: { num: "9", operationId: "o9" } }))).toBe(0);
  });
  it("reste à couvrir, chèques suivis d'après leurs opérations, payée quand tout est débité", () => {
    const e = E({ statut: "cheque_emis", cheques: [{ num: "1", montant: 1000, operationId: "o1" }, { num: "2", montant: 2000, operationId: "o2" }] });
    const ops1 = new Map([["o1", FOUR("o1", { statut: "debite", dateDebit: "2026-12-21" })], ["o2", FOUR("o2", { encaissementPrevu: "2027-01-15" })]]);
    const s1 = suivreCheques(e, ops1);
    expect(s1.statut).toBe("cheque_emis");
    expect(s1.cheques[1].encaissementPrevu).toBe("2027-01-15");
    const syn = syntheseEngagements([s1], JOUR);
    expect(syn.sommes.chequesEmis).toBe(2000);
    expect(syn.lignes[0].dateCle).toBe("2027-01-15");
    const ops2 = new Map([["o1", ops1.get("o1")], ["o2", FOUR("o2", { statut: "debite", dateDebit: "2027-01-16" })]]);
    expect(suivreCheques(e, ops2)).toMatchObject({ statut: "paye", paiement: { date: "2027-01-16" } });
    expect(historiqueCheques([s1]).map((c) => [c.num, c.montant])).toEqual([["1", 1000], ["2", 2000]]);
  });
  it("chèque annulé : son montant redevient à couvrir ; l'alerte d'échéance ne porte que sur le reste", () => {
    const e = E({ cheques: [{ num: "1", montant: 1000, operationId: "o1" }] });
    const s = suivreCheques(e, new Map([["o1", FOUR("o1", { montant: 1000 })]]));
    expect(s.resteAEmettre).toBe(2000);
    expect(suivreCheques(e, new Map([["o1", FOUR("o1", { statut: "annule" })]])).resteAEmettre).toBe(3000);
    const a = alertesEcheances([{ ...s, echeance: "2026-12-24" }], JOUR);
    expect(a[0].engagement.montant).toBe(2000);
    expect(alertesEcheances([{ ...s, statut: "cheque_emis", echeance: "2026-12-24" }], JOUR)).toEqual([]);
  });
});
