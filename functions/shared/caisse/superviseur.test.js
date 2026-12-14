import { describe, it, expect } from "vitest";
import { sitesSuperviseur, voitOngletSuperviseur, pourSuperviseur, compteSuperviseur } from "./superviseur.js";

const J = 86400000;
const cfg = { superviseurs: [{ uid: "s", sites: ["Tongon"], horsSite: true }], dispatcheurs: [{ uid: "d", sites: ["Tongon 2 Machine"] }], coordinateurs: [{ uid: "c" }] };
const dem = (o = {}) => ({ id: "x", statut: "attente", site: "Tongon", sites: ["Tongon"], demandeur: { uid: "autre" }, total: 1000, ...o });

describe("Onglet « En attente » du superviseur", () => {
  it("sites suivis : superviseur (et Hors site), dispatcheur ; coordinateur = tous ; les autres ne voient pas l'onglet", () => {
    expect(sitesSuperviseur({ uid: "s" }, cfg)).toEqual(["Tongon", "Hors site"]);
    expect(sitesSuperviseur({ uid: "d" }, cfg)).toEqual(["Tongon 2 Machine"]);
    expect(sitesSuperviseur({ uid: "c" }, cfg)).toBeNull();
    expect(voitOngletSuperviseur({ uid: "z" }, cfg)).toBe(false);
  });
  it("demandes de ses sites ou les siennes, en attente, à payer, rejetées depuis moins de 14 jours ; jamais l'entraînement", () => {
    const o = { uid: "s", sites: ["Tongon"], maintenant: 100 * J };
    expect(pourSuperviseur(dem(), o)).toBe(true);
    expect(pourSuperviseur(dem({ sites: ["PFO Soubré"], site: "PFO Soubré" }), o)).toBe(false);
    expect(pourSuperviseur(dem({ sites: ["PFO Soubré"], site: "PFO Soubré", demandeur: { uid: "s" } }), o)).toBe(true);
    expect(pourSuperviseur(dem({ statut: "valide" }), o)).toBe(true);
    expect(pourSuperviseur(dem({ statut: "valide", paiement: { at: 1 } }), o)).toBe(false);
    expect(pourSuperviseur(dem({ statut: "refuse", refus: { at: 95 * J } }), o)).toBe(true);
    expect(pourSuperviseur(dem({ statut: "refuse", refus: { at: 80 * J } }), o)).toBe(false);
    expect(pourSuperviseur(dem({ entrainement: true }), o)).toBe(false);
    expect(pourSuperviseur(dem({ sites: ["Kasséré-Tongon"] }), { ...o, actuel: (x) => (x === "Kasséré-Tongon" ? "Tongon" : x) })).toBe(true);
  });
  it("compteurs", () => {
    expect(compteSuperviseur([dem(), dem({ statut: "valide", total: 500 }), dem({ statut: "refuse" })]))
      .toMatchObject({ attente: 1, a_payer: 1, refuse: 1, montantAttente: 1000, montantAPayer: 500 });
  });
});
