import { describe, it, expect } from "vitest";
import {
  photoDeGalerie, retardBureau, texteRetard, missionExigee, peutDonnerMission, controlerMission, ordreValable,
  controlerCertificat, maladesSansCertificat, jourCouvert, estCommandeValidation, droitsRetires, veilleFin,
} from "./discipline.js";

describe("règles du 31/12/2026", () => {
  it("refuse toute photo de la galerie", () => {
    expect(photoDeGalerie({ photoGalerie: true })).toBe(true);
    expect(photoDeGalerie({ photoAgentGalerie: true })).toBe(true);
    expect(photoDeGalerie({ photoImmatGalerie: true })).toBe(true);
    expect(photoDeGalerie({ photoGalerie: false })).toBe(false);
  });
  it("retard au siège après 8 h, jamais pour le terrain ni l'assisté", () => {
    expect(retardBureau({ site: "Siège LS", situation: "sans_camion", minutes: 8 * 60 + 55 })).toBe(55);
    expect(retardBureau({ site: "Siège LS", situation: "sans_camion", minutes: 7 * 60 + 50 })).toBe(0);
    expect(retardBureau({ site: "Abidjan", situation: "mixte", minutes: 9 * 60 })).toBe(60);
    expect(retardBureau({ site: "Siège LS", situation: "sans_camion", minutes: 9 * 60, assiste: true })).toBe(0);
    expect(retardBureau({ site: "Tongon", situation: "sans_camion", minutes: 9 * 60 })).toBe(0);
    expect(retardBureau({ site: "Siège LS", situation: "malade", minutes: 9 * 60 })).toBe(0);
    expect(retardBureau({ site: "Abidjan", situation: "sans_camion", minutes: 9 * 60, membre: { categorie: "CONDUITE POIDS LOURDS" } })).toBe(0);
    expect(texteRetard(55)).toBe("Arrivée à 8 h 55 : 55 min de retard");
  });
  it("ordre de mission exigé au siège pour Mission et Mixte, pas pour un chauffeur", () => {
    expect(missionExigee({ site: "Abidjan", situation: "mixte", membre: { categorie: "MAINTENANCE" } })).toBe(true);
    expect(missionExigee({ site: "Hors site", situation: "mission", membre: { administratif: true } })).toBe(true);
    expect(missionExigee({ site: "Hors site", situation: "mission", membre: { categorie: "MAINTENANCE" } })).toBe(false);
    expect(missionExigee({ site: "Siège LS", situation: "mixte", membre: { categorie: "CONDUITE POIDS LOURDS" } })).toBe(false);
    expect(missionExigee({ site: "Siège LS", situation: "sans_camion", membre: {} })).toBe(false);
  });
  it("qui donne un ordre de mission", () => {
    expect(peutDonnerMission({ c: "RAF" })).toBe(true);
    expect(peutDonnerMission({ c: "SUP", uid: "a" }, { responsables: [{ uid: "a" }] })).toBe(true);
    expect(peutDonnerMission({ c: "SUP", uid: "b" }, { responsables: [{ uid: "a" }] })).toBe(false);
  });
  it("un ordre ne se donne pas pour un jour passé", () => {
    const m = { du: "2026-12-30", au: "2026-12-30", lieu: "Yopougon", objet: "Visite garage" };
    expect(controlerMission(m, { aujourdhui: "2026-12-31" })).toMatch(/jour passé/);
    expect(controlerMission({ ...m, du: "2026-12-31", au: "2027-01-02" }, { aujourdhui: "2026-12-31" })).toBeNull();
    expect(ordreValable({ du: "2026-12-31", au: "2027-01-02" }, "2027-01-01")).toBe(true);
    expect(ordreValable({ du: "2026-12-31", au: "2027-01-02", annule: true }, "2027-01-01")).toBe(false);
  });
  it("certificat : rappel à J+1, alerte à J+2, sauf si couvert", () => {
    expect(controlerCertificat({ du: "2026-12-28", au: "2026-12-29" }, { aujourdhui: "2026-12-31" })).toBeNull();
    const j = (date) => ({ date, situation: "malade", etat: "declaree", nom: "X" });
    const r = maladesSansCertificat([j("2026-12-29"), j("2026-12-30"), j("2026-12-28")], {
      aujourdhui: "2026-12-31", certificatsDe: () => [{ du: "2026-12-28", au: "2026-12-28" }],
    });
    expect(r.alertes.map((x) => x.date)).toEqual(["2026-12-29"]);
    expect(r.rappels.map((x) => x.date)).toEqual(["2026-12-30"]);
    expect(jourCouvert("2026-12-30", { congesRH: [{ nature: "maladie", statut: "justifie", jours: ["2026-12-30"] }] })).toBe(true);
  });
  it("validations bloquées la veille de la fin du contrat", () => {
    expect(estCommandeValidation("validerDemande")).toBe(true);
    expect(estCommandeValidation("declarerSituation")).toBe(false);
    expect(veilleFin("2026-12-30")).toBe("2026-12-29");
    expect(droitsRetires("2026-12-30", "2026-12-28")).toBe(false);
    expect(droitsRetires("2026-12-30", "2026-12-29")).toBe(true);
  });
});
