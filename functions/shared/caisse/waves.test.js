import { describe, it, expect } from "vitest";
import { corrigerWave, retenirWave, numerosAVerifier, estPayee, MESSAGE_WAVE_PAYE } from "./waves.js";

const par = { uid: "u1", nom: "SUPERVISEUR TEST" };
const lot = (extra = {}) => ({ id: "rat-1", statut: "attente", etat: "attente", lignes: [
  { date: "2026-12-20", benef: "KONE YAYA", wave: "0101010101", montant: 5000 },
  { date: "2026-12-20", benef: "SORO ALI", wave: "0202020202", montant: 5000 },
], ...extra });

describe("numéros Wave (v580)", () => {
  it("corrige le numéro d'une personne d'une demande pas encore payée, avec motif", () => {
    const c = corrigerWave(lot(), { index: 0, wave: "05 05 05 05 05", motif: "numéro donné par la personne", par, now: 10 });
    expect(c.lignes[0].wave).toBe("0505050505");
    expect(c.lignes[1].wave).toBe("0202020202");
    expect(c.correctionsWave[0]).toMatchObject({ nom: "KONE YAYA", avant: "0101010101", apres: "0505050505" });
    expect(c.histo.at(-1).action).toMatch(/KONE YAYA/);
  });
  it("refuse : déjà payée, motif absent, numéro faux, numéro d'une autre personne", () => {
    expect(() => corrigerWave(lot({ paiement: { at: 1 } }), { index: 0, wave: "0505050505", motif: "test test", par })).toThrow(MESSAGE_WAVE_PAYE);
    expect(estPayee({ etat: "justifiee" })).toBe(true);
    expect(() => corrigerWave(lot(), { index: 0, wave: "0505050505", motif: "", par })).toThrow(/pourquoi/);
    expect(() => corrigerWave(lot(), { index: 0, wave: "0505", motif: "test test", par })).toThrow(/10 chiffres/);
    expect(() => corrigerWave(lot(), { index: 0, wave: "0202020202", motif: "test test", par })).toThrow(/SORO ALI/);
  });
  it("retient le numéro dans la liste du personnel (mots dans un autre ordre), une seule fiche", () => {
    const liste = [{ nom: "YAYA KONE", telephone: "0707000001" }, { nom: "SORO ALI" }];
    const r = retenirWave(liste, "KONE YAYA", "0505050505", { source: "test" });
    expect(r.retenu).toBe(true);
    expect(r.personnel[0].wave).toBe("0505050505");
    expect(r.personnel[0].telephone).toBe("0707000001");
    expect(retenirWave(r.personnel, "KONE YAYA", "0505050505").retenu).toBe(false);
    expect(retenirWave(liste, "INCONNU TOTAL", "0505050505").retenu).toBe(false);
  });
  it("signale une personne payée sur un nouveau numéro depuis le 13/12", () => {
    const avant = Date.parse("2026-12-01T10:00:00Z");
    const apres = Date.parse("2026-12-20T10:00:00Z");
    const demandes = [
      { id: "a", num: "LS-1", createdAt: avant, statut: "valide", paiement: { at: 1 }, lignes: [{ benef: "KONE YAYA", wave: "0101010101", montant: 5000 }, { benef: "SORO ALI", wave: "0202020202", montant: 5000 }] },
      { id: "b", num: "LS-2", createdAt: apres, statut: "valide", paiement: { at: 2 }, lignes: [{ benef: "KONE YAYA", wave: "0707000001", montant: 5000 }, { benef: "SORO ALI", wave: "0202020202", montant: 5000 }] },
      { id: "c", num: "LS-3", createdAt: apres, statut: "attente", lignes: [{ benef: "KONE YAYA", wave: "0707000001", montant: 5000 }] },
    ];
    const r = numerosAVerifier(demandes, [{ nom: "KONE YAYA", telephone: "0707000001" }]);
    expect(r.map((p) => p.nom)).toEqual(["KONE YAYA"]);
    expect(r[0].numeros.map((n) => [n.wave, n.avant])).toEqual([["0101010101", true], ["0707000001", false]]);
    expect(r[0].numeros[1].demandes.map((x) => x.paye)).toEqual([true, false]);
    expect(r[0].telephone).toBe("0707000001");
  });
});
