import { describe, it, expect } from "vitest";
import { controlerTravail, entreeTravail, mesTravauxDuJour, TRAVAUX } from "./mon-travail.js";

describe("Mon travail du jour (v649)", () => {
  it("demande l'engin, le travail, le site et la photo", () => {
    expect(controlerTravail({})).toHaveLength(4);
    expect(controlerTravail({ travail: "soudure", engin: "AA-1", site: "Tongon", photo: true })).toEqual([]);
  });
  it("exige le texte pour « Autre » et le compteur pour une vidange d'un engin à compteur", () => {
    const base = { engin: "AA-1", site: "Tongon", photo: true };
    expect(controlerTravail({ ...base, travail: "autre", note: "x" })[0]).toMatch(/Autre/);
    expect(controlerTravail({ ...base, travail: "vidange", unite: "km" })[0]).toMatch(/km/);
    expect(controlerTravail({ ...base, travail: "vidange", unite: "km", compteur: "152 300" })).toEqual([]);
    expect(controlerTravail({ ...base, travail: "vidange", unite: null })).toEqual([]);
  });
  it("fabrique une saisie terminée à son nom, qui compte pour la ration", () => {
    const e = entreeTravail({ travail: "soudure", engin: "AA-1", site: "Tongon", note: "châssis", nom: "YAO PAUL (Soudeur)", at: "2027-01-02T10:00:00.000Z",
      panne: { id: "p1", numero: "PAN-2027-01-0001" } });
    expect(e).toMatchObject({ type: "reparation", maintenancier: "YAO PAUL (Soudeur)", statut: "termine", types_depannage: ["Soudure"],
      ot_intervenants: ["YAO PAUL"], panne_liee: "p1", origine: "mon_travail" });
    expect(e.description).toBe("Panne PAN-2027-01-0001 — Soudure — châssis");
    const v = entreeTravail({ travail: "vidange", engin: "AA-1", site: "Tongon", compteur: "1 250,5", unite: "h", nom: "YAO PAUL" });
    expect(v).toMatchObject({ type: "vidange", heures: 1250.5, km: null });
    expect(entreeTravail({ travail: "graissage", engin: "AA-1", site: "Tongon", nom: "YAO PAUL" }).type).toBe("maintenance_journaliere");
    expect(TRAVAUX.length).toBe(10);
  });
  it("compte les travaux du jour de la personne, mots du nom dans le désordre", () => {
    const l = [
      { maintenancier: "PAUL YAO", ts: "2027-01-02T09:00:00Z" },
      { maintenancier: "YAO PAUL (Soudeur)", ts: "2027-01-01T09:00:00Z" },
      { maintenancier: "YAO PAUL", ts: "2027-01-02T11:00:00Z", reprise: "whatsapp" },
      { maintenancier: "KONE ALI", ts: "2027-01-02T11:00:00Z" },
    ];
    expect(mesTravauxDuJour(l, "YAO PAUL (Soudeur)", "2027-01-02")).toHaveLength(1);
  });
});
