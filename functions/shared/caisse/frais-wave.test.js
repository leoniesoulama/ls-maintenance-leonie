import { describe, it, expect } from "vitest";
import {
  calculerTotaux, optionsFrais, ajusterFrais, peutAjusterFrais, payer, payerAcompte, resteAPayer, montantPaye, sortieDuPaiement, fraisEnvoi,
  validerDirection, peutValiderDirection, valider, accordDirectionPossible,
} from "./index.js";

// v638 (Mme SOULAMA, 01/01/2027) : frais Wave plafonnés par envoi, corrigés avant le paiement, acomptes avec leurs frais
const NOW = 1_798_800_000_000;
const WAVE = "Mobile money (Wave)";
const CONFIG = { fraisPct: 1, fraisPlafond: 5000 };
const CAISSE = { uid: "c", nom: "KONE", roles: ["CAISSE"], payeur: true };
const DG = { uid: "dg", nom: "SOULAMA LEONIE", roles: ["DG"] };
const SUPPORT = { uid: "s", nom: "SUPPORT TECHNIQUE", roles: ["DG"], support: true };
const SUP = { uid: "sup", nom: "CAMARA", roles: ["SUP"] };
const demande = (x = {}) => ({ id: "x", num: "LS-2701-015", statut: "valide", montant: 750000, frais: 7500, total: 757500, mode: WAVE, histo: [], demandeur: { uid: "sup" }, ...x });

describe("Frais Wave plafonnés par envoi", () => {
  it("1 % sans dépasser 5 000 F ; un envoi par ligne quand chaque ligne a son numéro Wave", () => {
    expect(calculerTotaux([{ mt: 750000 }], WAVE, 1, optionsFrais(CONFIG))).toEqual({ montant: 750000, frais: 5000, total: 755000 });
    expect(calculerTotaux([{ mt: 200000 }], WAVE, 1, optionsFrais(CONFIG)).frais).toBe(2000);
    const rations = [{ mt: 5000, wave: "0700000001" }, { mt: 5000, wave: "0700000002" }];
    expect(calculerTotaux(rations, WAVE, 1, optionsFrais(CONFIG, { lignes: rations })).frais).toBe(100);
    expect(calculerTotaux([{ mt: 750000 }], "Espèces", 1, optionsFrais(CONFIG)).frais).toBe(0);
    // Sans plafond (0) : ancien calcul
    expect(calculerTotaux([{ mt: 750000 }], WAVE, 1, { plafond: 0 }).frais).toBe(7500);
    expect(fraisEnvoi(1000000, CONFIG)).toBe(5000);
  });
});

describe("Frais corrigés avant le paiement", () => {
  it("la caisse, la RAF ou la Direction corrige ; total recalculé ; trace dans l'historique", () => {
    expect(peutAjusterFrais(demande(), CAISSE)).toBe(true);
    expect(peutAjusterFrais(demande(), SUP)).toBe(false);
    expect(peutAjusterFrais(demande({ mode: "Espèces" }), CAISSE)).toBe(false);
    const d = ajusterFrais(demande(), CAISSE, { now: NOW, frais: 5000 });
    expect([d.frais, d.total, d.fraisAjustes[0].avant, d.fraisAjustes[0].apres]).toEqual([5000, 755000, 7500, 5000]);
    expect(d.histo.at(-1).action).toMatch(/7\s500 F → 5\s000 F/);
    expect(() => ajusterFrais(demande(), CAISSE, { now: NOW, frais: -1 })).toThrow();
  });
  it("au paiement : les frais réels sortent du compte Wave, pas ceux de l'application", () => {
    const avant = demande();
    const apres = payer(avant, CAISSE, CONFIG, { now: NOW, mode: WAVE, fraisReels: 5000 });
    expect([apres.frais, apres.total, sortieDuPaiement(avant, apres)]).toEqual([5000, 755000, 755000]);
    const sans = payer(avant, CAISSE, CONFIG, { now: NOW, mode: WAVE });
    expect(sortieDuPaiement(avant, sans)).toBe(757500);
  });
  it("acomptes : chaque envoi garde ses frais, le bénéficiaire reçoit le montant des lignes", () => {
    const d0 = demande({ montant: 1500000, frais: 15000, total: 1515000 });
    const d1 = payerAcompte(d0, CAISSE, CONFIG, { now: NOW, montant: 750000, mode: WAVE, frais: 5000 });
    expect([d1.fraisParEnvoi, montantPaye(d1), resteAPayer(d1), sortieDuPaiement(d0, d1)]).toEqual([true, 750000, 750000, 755000]);
    const d2 = payer(d1, CAISSE, CONFIG, { now: NOW + 1, mode: WAVE, fraisReels: 5000 });
    expect([resteAPayer(d2), d2.frais, d2.total, sortieDuPaiement(d1, d2)]).toEqual([0, 10000, 1510000, 755000]);
    // Anciennes demandes payées par acomptes avant la v638 : ancien calcul (les frais dans le reste)
    const ancien = { ...d0, acomptes: [{ id: "a1", montant: 750000 }] };
    expect(resteAPayer(ancien)).toBe(765000);
  });
});

describe("La Direction valide avant les autres (elle choisit)", () => {
  const circuit = () => [
    { label: "Responsable opérations", roles: ["N1"], niveau: "N1", strict: true, fait: null },
    { label: "RH", roles: ["SUP"], niveau: "RH", nom: "YTE FATIMAH KPILE", strict: true, fait: null },
    { label: "RAF", roles: ["RAF"], niveau: "RAF", strict: true, fait: null },
    { label: "Validation finale", roles: ["DG"], niveau: "SOULAMA", finale: true, strict: true, fait: null },
  ];
  const ration = () => ({ id: "r", num: "LS-2701-020", type: "ration", statut: "attente", etape: 0, circuit: circuit(), total: 50000, mode: WAVE, histo: [], fournisseur: "Wave", demandeur: { uid: "sup" } });
  it("possible pour la Direction seulement, jamais le compte support, pas à son propre tour", () => {
    expect(peutValiderDirection(ration(), DG, {})).toBe(true);
    expect(peutValiderDirection(ration(), SUPPORT, {})).toBe(false);
    expect(peutValiderDirection(ration(), CAISSE, {})).toBe(false);
    expect(peutValiderDirection({ ...ration(), etape: 3 }, DG, {})).toBe(false);
    expect(peutValiderDirection({ ...ration(), origine: { pdr: "PDR-2026-000011" } }, DG, {})).toBe(false);
  });
  it("« paiement » : validée tout de suite, étapes restantes tracées à sa place", () => {
    const d = validerDirection(ration(), DG, {}, { now: NOW, mode: "paiement" });
    expect(d.statut).toBe("valide");
    expect(d.circuit.every((s) => s.fait)).toBe(true);
    expect(d.circuit[0].fait).toMatchObject({ parDirection: true, aLaPlaceDe: "Responsable opérations" });
    expect(d.histo.some((h) => /à la place de : Responsable opérations, RH, RAF/.test(h.action))).toBe(true);
  });
  it("« accord » : son accord est donné d'avance, les autres valident quand même, puis à payer", () => {
    let d = validerDirection(ration(), DG, {}, { now: NOW, mode: "accord" });
    expect([d.statut, d.etape, !!d.circuit[3].fait, accordDirectionPossible(d)]).toEqual(["attente", 0, true, false]);
    expect(() => validerDirection(d, DG, {}, { now: NOW, mode: "accord" })).toThrow(/déjà donné/);
    d = valider(d, { uid: "n1", nom: "TRAORE IBRAHIMA", roles: ["N1"] }, {}, { now: NOW + 1 });
    d = valider(d, { uid: "f", nom: "YTE FATIMAH KPILE", roles: ["SUP"] }, {}, { now: NOW + 2 });
    expect(d.etape).toBe(2);
    d = valider(d, { uid: "raf", nom: "TANO", roles: ["RAF"] }, {}, { now: NOW + 3 });
    expect(d.statut).toBe("valide");
  });
});
