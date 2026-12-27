import { describe, it, expect } from "vitest";
import { calculerZones, controlerPosition, positionsJournee, zonesParSite, zonesDefinitives, distanceKm, messageHorsZone, margeDe, nettoyerMarges, confirmationSuperviseur } from "./zones.js";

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

describe("Rayon de pointage élargi (M. Badji, 18/12/2026)", () => {
  const zones = [{ lat: 9.9, lng: -5.6, rayonKm: 2 }];
  const loin = { lat: 9.9 + 150 / 111, lng: -5.6 }; // environ 150 km au nord
  const config = { margesZone: [{ uid: "badji", nom: "BADJI OMAR", km: 200 }] };
  it("150 km : hors zone pour les autres, dans la zone pour lui", () => {
    expect(controlerPosition(zones, loin).statut).toBe("hors_zone");
    expect(controlerPosition(zones, loin, margeDe(config, { uid: "badji" })).statut).toBe("dans_zone");
    expect(margeDe(config, { uid: "x", nom: "OMAR BADJI" })).toBe(200);
    expect(margeDe(config, { uid: "x", nom: "AUTRE" })).toBe(5);
  });
  it("au-delà de 200 km : toujours hors zone", () => {
    const tresLoin = { lat: 9.9 + 260 / 111, lng: -5.6 };
    expect(controlerPosition(zones, tresLoin, 200).statut).toBe("hors_zone");
  });
  it("marges nettoyées : 300 km au plus, sans doublon", () => {
    expect(nettoyerMarges([{ uid: "a", nom: "A", km: 900 }, { uid: "a", km: 10 }, { uid: "b", km: 0 }])).toEqual([{ uid: "a", nom: "A", km: 300 }]);
  });
  it("superviseur : confirmé d'office dans son rayon", () => {
    const gps = { ...loin, precision: 20 };
    expect(confirmationSuperviseur({ site: "Tongon", situation: "sans_camion", gps, zones }).auto).toBe(false);
    expect(confirmationSuperviseur({ site: "Tongon", situation: "sans_camion", gps, zones, marge: 200 }).auto).toBe(true);
  });
});

describe("service Maintenance : pointage jusqu'à 100 km autour du site (27/12/2026)", () => {
  it("donne 100 km aux maintenanciers, 5 km aux autres, garde un rayon personnel plus grand", async () => {
    const { margeDe, MARGE_MAINTENANCE_KM, MARGE_KM, controlerPosition } = await import("./zones.js");
    expect(MARGE_MAINTENANCE_KM).toBe(100);
    expect(margeDe({}, { nom: "A", fonction: "MECANICIEN" })).toBe(100);
    expect(margeDe({}, { nom: "A", fonction: "AIDE MAINTENANCIER" })).toBe(100);
    expect(margeDe({}, { nom: "A", categorie: "MAINTENANCE", fonction: "SOUDEUR" })).toBe(100);
    expect(margeDe({}, { nom: "A", fonction: "CHAUFFEUR PL" })).toBe(MARGE_KM);
    expect(margeDe({}, { nom: "A", fonction: "SUPERVISEUR MAINTENANCE", categorie: "MAINTENANCE" })).toBe(MARGE_KM);
    expect(margeDe({}, { nom: "A" })).toBe(MARGE_KM);
    expect(margeDe({ margesZone: [{ uid: "u1", nom: "A", km: 200 }] }, { uid: "u1", fonction: "MECANICIEN" })).toBe(200);
    const zones = [{ lat: 9.0, lng: -5.0, rayonKm: 1 }];
    const loin = { lat: 9.0 + 60 / 111, lng: -5.0 };
    expect(controlerPosition(zones, loin, margeDe({}, { fonction: "MECANICIEN" })).statut).toBe("dans_zone");
    expect(controlerPosition(zones, loin, margeDe({}, { fonction: "CHAUFFEUR" })).statut).toBe("hors_zone");
    expect(controlerPosition(zones, { lat: 9.0 + 120 / 111, lng: -5.0 }, 100).statut).toBe("hors_zone");
  });
});
