// v603 : argent déjà parti sur le numéro écrit dans la demande, autre que le numéro confirmé ensuite par la personne
import { describe, it, expect } from "vitest";
import { paiementDejaEnvoye, texteEcartsWave, MESSAGE_MOTIF_DEJA_ENVOYE } from "./waves.js";

const ecarts = [{ sorte: "ligne", index: 0, nom: "KONE AMADOU", wave: "0505050505", confirme: "0707070707" }];
const par = { uid: "c1", nom: "CAISSE TEST" };

describe("paiement déjà envoyé sur le numéro de la demande", () => {
  it("rien à déclarer sans écart", () => {
    expect(paiementDejaEnvoye([], {})).toBeNull();
  });
  it("sans la déclaration : refus avec le message habituel, qui explique la case", () => {
    expect(() => paiementDejaEnvoye(ecarts, {})).toThrow(/déjà parti sur le numéro de la demande/);
    expect(texteEcartsWave(ecarts, { paiement: true })).toMatch(/Corriger/);
  });
  it("déclaration sans motif refusée", () => {
    expect(() => paiementDejaEnvoye(ecarts, { dejaEnvoye: true, motif: " ab " })).toThrow(MESSAGE_MOTIF_DEJA_ENVOYE);
  });
  it("déclaration avec motif : trace des lignes, des deux numéros, du motif et de l'auteur", () => {
    const r = paiementDejaEnvoye(ecarts, { dejaEnvoye: true, motif: "  envoyé  avant la confirmation ", par, now: 9 });
    expect(r).toEqual({ lignes: [{ nom: "KONE AMADOU", wave: "0505050505", confirme: "0707070707" }], motif: "envoyé avant la confirmation", par, at: 9 });
  });
});
