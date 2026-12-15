import { describe, it, expect } from "vitest";
import { calculerZones, controlerPosition, positionsJournee, zonesParSite, zonesDefinitives, distanceKm, messageHorsZone } from "./zones.js";

const TONGON = { lat: 9.926, lng: -5.722 };
const pos = (cle, lat, lng, extra = {}) => ({ cle, nom: cle, lat, lng, precision: 20, assiste: false, date: "2026-12-15", site: "Tongon", ...extra });

describe("zones de pointage", () => {
  it("une zone exige au moins 3 personnes ; un isolé n'en fait pas une", () => {
    const pts = [pos("A", 9.926, -5.722), pos("B", 9.927, -5.721), pos("C", 9.925, -5.723), pos("D", 5.386, -3.969)];
    const z = calculerZones(pts);
    expect(z).toHaveLength(1);
    expect(distanceKm(z[0], TONGON)).toBeLessThan(1);
    expect(z[0].personnes).toBe(3);
  });

  it("deux lieux réguliers donnent deux zones (Soubré : chantier et point de chargement)", () => {
    const pts = ["A", "B", "C"].map((c) => pos(c, 5.784, -6.597)).concat(["D", "E", "F"].map((c) => pos(c, 5.893, -6.593)));
    expect(calculerZones(pts)).toHaveLength(2);
  });

  it("les pointages assistés et imprécis ne servent pas à apprendre", () => {
    const pts = [pos("A", 9.926, -5.722, { assiste: true }), pos("B", 9.926, -5.722, { precision: 2000 }), pos("C", 9.926, -5.722)];
    expect(calculerZones(pts)).toHaveLength(0);
  });

  it("une seule personne ne fait jamais une zone ; un garage à 50 km n'est pas une zone du site", () => {
    const seul = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => pos("K", 9.41, -5.595, { date: d }));
    expect(calculerZones(seul)).toHaveLength(0);
    const tongon = ["A", "B", "C", "D"].map((c) => pos(c, 9.926, -5.722));
    const korhogo = ["E", "F", "G"].map((c) => pos(c, 9.457, -5.631));
    const z = calculerZones([...tongon, ...korhogo]);
    expect(z).toHaveLength(1);
    expect(distanceKm(z[0], TONGON)).toBeLessThan(1);
  });

  it("contrôle : dans la zone, ou hors zone au-delà de 5 km de marge", () => {
    const zones = [{ lat: 9.926, lng: -5.722, rayonKm: 1 }];
    expect(controlerPosition(zones, { lat: 9.93, lng: -5.70, precision: 50 }).statut).toBe("dans_zone");
    const loin = controlerPosition(zones, { lat: 5.386, lng: -3.969, precision: 20 });
    expect(loin.statut).toBe("hors_zone");
    expect(loin.km).toBeGreaterThan(500);
    expect(controlerPosition([], { lat: 1, lng: 1 }).statut).toBe("sans_zone");
    // Imprécision du GPS déduite : 7 km du centre, rayon 1 km, précision 2 km → 4 km au-delà : dans la marge
    expect(controlerPosition(zones, { lat: 9.926 + 7 / 111, lng: -5.722, precision: 2000 }).statut).toBe("dans_zone");
  });

  it("positions d'une journée : matin, soir ; ni mission ni Hors site", () => {
    const j = { cle: "A", nom: "A", date: "2026-12-15", site: "Tongon", situation: "sans_camion", gps: { lat: 9.9, lng: -5.7, precision: 10 }, soir: { gps: { lat: 9.91, lng: -5.71, precision: 10 }, declaration: { assiste: true } } };
    const p = positionsJournee(j);
    expect(p.map((x) => x.moment)).toEqual(["matin", "soir"]);
    expect(p[1].assiste).toBe(true);
    expect(positionsJournee({ ...j, situation: "mission" })).toEqual([]);
    expect(positionsJournee({ ...j, site: "Hors site" })).toEqual([]);
    expect(Object.keys(zonesParSite([j]))).toEqual(["Tongon"]);
  });

  it("zones figées à partir du 22/12/2026 ; message regroupé", () => {
    expect(zonesDefinitives("2026-12-21")).toBe(false);
    expect(zonesDefinitives("2026-12-22")).toBe(true);
    const m = messageHorsZone("Tongon", [{ nom: "X", moment: "matin", km: 538.2 }, { nom: "Y", moment: "soir", km: 50, assiste: true }], false);
    expect(m.titre).toContain("Tongon");
    expect(m.corps).toContain("2 pointages");
    expect(m.corps).toContain("538 km");
    expect(m.corps).toContain("téléphone du superviseur");
  });
});
