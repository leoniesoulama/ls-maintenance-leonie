import { describe, it, expect } from "vitest";
import { dispenserJustificatif, peutDispenserJustificatif, sansJustificatif, aJustificatif, justificatifsManquants, etatDe, controlerDemande, fusionnerConfig, MESSAGE_NATURE_RATION } from "./index.js";

const caisse = { uid: "c1", nom: "ZIGRE", roles: ["CAISSE"] };
const payee = (x = {}) => ({ id: "d1", num: "LS-2612-1050", type: "admin", typeNom: "Administratif", statut: "valide", objet: "Ration du jour",
  lignes: [{ lib: "Ration du jour", mt: 10000 }], paiement: { at: 1, photo: null }, histo: [], circuit: [], ...x });

describe("v642 : ration ou transport saisi sous une autre nature", () => {
  it("la caisse dispense de justificatif : la demande passe « justifiée »", () => {
    const d = payee();
    expect(justificatifsManquants(d)).toContain("pièce justificative");
    expect(peutDispenserJustificatif(d, caisse)).toBe(true);
    const c = dispenserJustificatif(d, caisse, {}, { now: 5, motif: "Ration" });
    expect(sansJustificatif(c)).toBe(true);
    expect(aJustificatif(c)).toBe(true);
    expect(etatDe(c)).toBe("justifiee");
    expect(c.histo.at(-1).action).toMatch(/ration/);
  });
  it("jamais pour une demande qui ne parle ni de ration ni de transport, ni pour un demandeur", () => {
    expect(peutDispenserJustificatif(payee({ objet: "Demande de la vidange", lignes: [{ lib: "Vidange", mt: 5000 }] }), caisse)).toBe(false);
    expect(peutDispenserJustificatif(payee(), { uid: "x", roles: ["SUP"] })).toBe(false);
    expect(() => dispenserJustificatif(payee(), caisse, {}, { now: 5, motif: "Autre" })).toThrow(/ration ou d'un transport/);
  });
  it("à la saisie : avertissement si la nature « Administratif » parle de ration", () => {
    const config = fusionnerConfig({});
    const out = controlerDemande({ type: "admin", service: "Administration", objet: "Ration du jour", lignes: [{ lib: "Ration", mt: 5000 }], montant: 5000, total: 5000, site: "Korhogo", sites: ["Korhogo"] }, { config, aujourdhui: "2027-01-01" });
    expect(out.checks).toContainEqual({ s: "warn", m: MESSAGE_NATURE_RATION });
  });
});
