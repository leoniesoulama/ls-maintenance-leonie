// v647 (Mme SOULAMA, 02/01/2027) : aucun paiement Wave sans numéro confirmé par la personne
import { describe, it, expect } from "vitest";
import { wavesNonConfirmesAuPaiement, texteWavesNonConfirmes } from "./waves.js";

const conf = (nom, wave) => ({ nom, wave, waveConfirme: { at: 1 } });
const personnel = [conf("YAO PAUL", "0707070707"), { nom: "KOFFI ANNE", wave: "0505050505" }, conf("DIBY MARC", "0101010101")];

describe("numéro Wave confirmé exigé au paiement", () => {
  it("ration : ligne confirmée passe, ligne non confirmée ou différente bloque", () => {
    const d = { lignes: [{ benef: "YAO PAUL", wave: "0707070707" }, { benef: "ANNE KOFFI", wave: "0505050505" }, { benef: "DIBY MARC", wave: "0909090909" }] };
    const r = wavesNonConfirmesAuPaiement(d, personnel);
    expect(r.map((e) => [e.nom, e.raison])).toEqual([["KOFFI ANNE", "non_confirme"], ["DIBY MARC", "different"]]);
    expect(texteWavesNonConfirmes(r)).toMatch(/KOFFI ANNE \(n'a pas encore confirmé/);
  });
  it("ligne d'une personne sans numéro, à côté de lignes avec numéro : bloque", () => {
    const d = { lignes: [{ benef: "YAO PAUL", wave: "0707070707" }, { benef: "DIBY MARC" }] };
    expect(wavesNonConfirmesAuPaiement(d, personnel)).toEqual([expect.objectContaining({ nom: "DIBY MARC", raison: "sans_numero" })]);
  });
  it("paiement groupé et bénéficiaire global", () => {
    expect(wavesNonConfirmesAuPaiement({ groupe: [{ nom: "KOFFI ANNE", wave: "0505050505" }] }, personnel)).toHaveLength(1);
    expect(wavesNonConfirmesAuPaiement({ benef: "YAO PAUL", wave: "0707070707", lignes: [{ lib: "x" }] }, personnel)).toEqual([]);
    expect(wavesNonConfirmesAuPaiement({ benef: "YAO PAUL", wave: "0808080808" }, personnel)[0].raison).toBe("different");
    // transport administratif : lignes à des noms sans numéro, argent au bénéficiaire global
    expect(wavesNonConfirmesAuPaiement({ benef: "YAO PAUL", wave: "0707070707", lignes: [{ benef: "KOFFI ANNE", montant: 1000 }] }, personnel)).toEqual([]);
  });
  it("fournisseur hors liste du personnel, autre mode, liste illisible : pas concernés", () => {
    expect(wavesNonConfirmesAuPaiement({ benef: "STATION TOTAL", wave: "0202020202" }, personnel)).toEqual([]);
    expect(wavesNonConfirmesAuPaiement({ benef: "KOFFI ANNE", wave: "0505050505" }, personnel, { estWave: false })).toEqual([]);
    expect(wavesNonConfirmesAuPaiement({ benef: "KOFFI ANNE", wave: "0505050505" }, [])).toEqual([]);
  });
});
