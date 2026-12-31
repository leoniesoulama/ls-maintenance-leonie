import { describe, it, expect } from "vitest";
import { appliquerMontants, ligneDuLot, noteMontants, demandeDuLot } from "./index.js";
import { fusionnerConfig } from "../caisse/index.js";

// Mme SOULAMA, 13/12/2026 : avant l'envoi vers la Caisse, le superviseur confirme les montants ou les modifie
const r = { droits: [
  { id: "1", date: "2026-12-13", cle: "n:A", nom: "KONE ALI", montant: 5000, raison: "En fonction" },
  { id: "2", date: "2026-12-13", cle: "n:B", nom: "SORO BEN", montant: 2500, raison: "Repos" },
], total: 7500 };

describe("montants confirmés ou modifiés par le superviseur", () => {
  it("sans modification, le calcul reste tel quel", () => {
    expect(appliquerMontants(r, {})).toMatchObject({ total: 7500 });
    expect(appliquerMontants(r, { 1: { montant: "5 000" } }).droits[0].montantCalcule).toBeUndefined();
  });
  it("un montant modifié exige un motif et reste tracé", () => {
    expect(() => appliquerMontants(r, { 2: { montant: 4000 } })).toThrow(/motif/);
    const x = appliquerMontants(r, { 2: { montant: "4 000", motif: "Travail de nuit au chargement" } });
    expect(x.total).toBe(9000);
    expect(x.droits[1]).toMatchObject({ montant: 4000, montantCalcule: 2500, motifMontant: "Travail de nuit au chargement" });
    expect(ligneDuLot(x.droits[1])).toMatchObject({ montant: 4000, montantCalcule: 2500 });
    expect(ligneDuLot(x.droits[0]).montantCalcule).toBeUndefined();
  });
  it("montant nul ou trop élevé refusé", () => {
    expect(() => appliquerMontants(r, { 1: { montant: 0, motif: "rien" } })).toThrow(/Non/);
    expect(() => appliquerMontants(r, { 1: { montant: 150000, motif: "erreur" } })).toThrow(/plafond/);
  });
  it("la demande de Caisse indique les montants confirmés et ceux qui ont été modifiés", () => {
    const x = appliquerMontants(r, { 2: { montant: 4000, motif: "Travail de nuit" } });
    expect(noteMontants(r.droits)).toBe("Montants confirmés par le superviseur.");
    expect(noteMontants(x.droits.map(ligneDuLot))).toMatch(/1 modifié\(s\) : SORO BEN \(13\/12\/2026\) 2.500 F → 4.000 F : Travail de nuit/);
    const config = fusionnerConfig(null);
    const d = demandeDuLot({ id: "L", num: "LS-1", site: "Tongon", du: "2026-12-13", au: "2026-12-13", lignes: x.droits.map(ligneDuLot) },
      { config, now: Date.UTC(2026, 11, 13), demandeur: { uid: "s", nom: "SUP" }, mode: "Mobile money (Wave)" });
    expect(d.obs).toMatch(/modifié/);
    expect(d.montant).toBe(9000);
  });
});

// v633 (31/12/2026) : un débâcheur envoyé à 1 000 F apparaissait à 2 500 F dans « Déjà dans un lot » ; le superviseur annulait et renvoyait
import { calculerRations } from "./index.js";
describe("journée déjà envoyée : montant réellement envoyé", () => {
  const jours = [{ id: "j1", date: "2026-12-30", cle: "n:X", nom: "SORO OUONVIGUE", fonction: "DEBACHEUR", site: "Tongon", etat: "validee", situation: "repos" }];
  it("affiche le montant envoyé et le numéro de la demande, plus le barème", () => {
    const r = calculerRations(jours, { site: "Tongon", du: "2026-12-30", au: "2026-12-30", engages: new Set(["2026-12-30_n:X"]), envoyes: new Map([["2026-12-30_n:X", { montant: 1000, num: "LS-2612-1064" }]]) });
    expect(r.droits).toHaveLength(0);
    expect(r.dejaEngages[0]).toMatchObject({ montant: 1000, montantCalcule: 2500, demandeNum: "LS-2612-1064" });
  });
  it("sans information d'envoi, rien ne change", () => {
    const r = calculerRations(jours, { site: "Tongon", du: "2026-12-30", au: "2026-12-30", engages: new Set(["2026-12-30_n:X"]) });
    expect(r.dejaEngages[0].montant).toBe(2500);
  });
});
