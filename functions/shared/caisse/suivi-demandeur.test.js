import { describe, it, expect } from "vitest";
import { notificationDemandeur, notificationPayeur } from "./notifications.js";

const base = () => ({
  num: "LS-2612-010", type: "carburant", typeNom: "Carburant", total: 50000, site: "Tongon", statut: "attente", etape: 0,
  demandeur: { uid: "dem", nom: "KOFFI A" }, histo: [{ at: 1, by: { uid: "dem", nom: "KOFFI A" }, action: "Créée" }],
  circuit: [{ label: "N1", niveau: "N1", fait: null }, { label: "RAF", niveau: "RAF", fait: null }, { label: "Validation finale", niveau: "SOULAMA", fait: null }],
  mode: "Mobile money (Wave)", benef: "KOFFI A",
});
const valide = (d, i, uid = "val", nom = "TRAORE I") => {
  const c = structuredClone(d);
  c.circuit[i].fait = { at: 10 + i, by: { uid, nom } };
  if (i >= c.circuit.length - 1) c.statut = "valide"; else c.etape = i + 1;
  return c;
};

describe("suivi du demandeur", () => {
  it("rien aux étapes intermédiaires (23/12/2026) : seulement à la fin", () => {
    const a = base(); const b = valide(a, 0); const c = valide(b, 1);
    expect(notificationDemandeur(a, b, "x")).toBeNull();
    expect(notificationDemandeur(b, c, "x")).toBeNull();
    const n = notificationDemandeur(c, valide(c, 2, "dg", "SOULAMA L"), "x");
    expect(n.uids).toEqual(["dem"]);
    expect(n.corps).toContain("il ne reste que le paiement");
  });
  it("entièrement validée puis payée", () => {
    const a = valide(valide(base(), 0), 1); const b = valide(a, 2, "dg", "SOULAMA L");
    expect(notificationDemandeur(a, b, "x").titre).toContain("entièrement validée");
    const p = { ...b, paiement: { at: 20, by: { uid: "cai", nom: "KONE" }, mode: "Wave" } };
    expect(notificationDemandeur(b, p, "x").titre).toContain("payée");
  });
  it("refus par un valideur, pas le refus de paiement (déjà notifié)", () => {
    const a = base();
    expect(notificationDemandeur(a, { ...a, statut: "refuse", refus: { by: { uid: "v" }, motif: "trop cher" } }, "x").corps).toContain("trop cher");
    expect(notificationDemandeur(a, { ...a, statut: "refuse", refus: { by: { uid: "v" }, motif: "x", paiement: true } }, "x")).toBeNull();
  });
  it("pas de notification à celui qui valide sa propre demande, ni à la création", () => {
    const fin = valide(valide(base(), 0), 1);
    expect(notificationDemandeur(fin, valide(fin, 2, "dem"), "x")).toBeNull();
    expect(notificationDemandeur(undefined, base(), "x")).toBeNull();
  });
  it("demande d'achat de la Maintenance : ni étapes, ni décision finale (la Maintenance prévient)", () => {
    const a = { ...base(), origine: { pdr: "PDR-1" } };
    expect(notificationDemandeur(a, valide(a, 0), "pdr-1")).toBeNull();
    const av = valide(valide(a, 0), 1);
    expect(notificationDemandeur(av, valide(av, 2), "pdr-1")).toBeNull();
  });
});

describe("avis urgent au payeur", () => {
  it("quand toutes les validations sont faites", () => {
    const a = valide(valide(base(), 0), 1); const b = valide(a, 2);
    const n = notificationPayeur(a, b, "x");
    expect(n.urgent).toBe(true);
    expect(n.titre).toContain("URGENT");
    expect(notificationPayeur(b, { ...b, paiement: { at: 1 } }, "x")).toBeNull();
    expect(notificationPayeur(a, valide(base(), 0), "x")).toBeNull();
  });
  it("vise l'exécutant désigné", () => {
    const a = { ...valide(valide(base(), 0), 1), executant: "cai1" };
    expect(notificationPayeur(a, valide(a, 2), "x").executant).toBe("cai1");
  });
});
