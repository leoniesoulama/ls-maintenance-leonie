import { describe, it, expect } from "vitest";
import { aSonner, estUrgente } from "./son-notification.js";

describe("sonnerie des notifications", () => {
  it("sonne pour une notification arrivée après l'ouverture et pas encore lue", () => {
    const r = aSonner([{ id: "a", at: 200, titre: "À valider" }], { uid: "u", depuis: 100 });
    expect(r).toEqual({ sonner: true, urgent: false, ids: ["a"] });
  });
  it("ne sonne pas pour les anciennes, les lues ou celles déjà jouées", () => {
    expect(aSonner([{ id: "a", at: 50 }], { uid: "u", depuis: 100 }).sonner).toBe(false);
    expect(aSonner([{ id: "a", at: 200, lus: { u: 1 } }], { uid: "u", depuis: 100 }).sonner).toBe(false);
    expect(aSonner([{ id: "a", at: 200 }], { uid: "u", depuis: 100, deja: new Set(["a"]) }).sonner).toBe(false);
  });
  it("reconnaît l'avis urgent au payeur", () => {
    expect(estUrgente({ tag: "caisse-payer-x" })).toBe(true);
    expect(estUrgente({ titre: "🚨 URGENT — À payer" })).toBe(true);
    expect(estUrgente({ titre: "Étape validée" })).toBe(false);
    expect(aSonner([{ id: "a", at: 200, tag: "caisse-payer-1" }], { uid: "u", depuis: 100 }).urgent).toBe(true);
  });
});
