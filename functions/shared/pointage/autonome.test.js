import { describe, it, expect } from "vitest";
import { estAutonome, controlerAutonome, camionDejaPris, messageCamionPris, MOTIF_CAMION_PARTAGE, MESSAGE_SEUL, MESSAGE_PHOTO_DIRECTE, MESSAGE_PHOTO_IMMAT } from "./autonome.js";
import { margeDuMoment } from "./zones.js";
import { droitJour } from "../rations/index.js";
import { controlerDeclaration } from "./index.js";

const ZONES = [{ lat: 9.9, lng: -5.2, rayonKm: 2 }];
const DANS = { lat: 9.905, lng: -5.2, precision: 20 };
const LOIN = { lat: 10.5, lng: -5.2, precision: 20 };
const P = { path: "photos/pointage/x.jpg" };

describe("pointage autonome à Tongon (17/12/2026)", () => {
  it("Tongon à partir du 18/12/2026 seulement", () => {
    expect(estAutonome("Tongon", "2026-12-18")).toBe(true);
    expect(estAutonome("Tongon", "2026-12-17")).toBe(false);
    expect(estAutonome("Fonondara/Boundiali", "2026-12-20")).toBe(false);
  });
  it("seul, photo en direct, immatriculation pour la ration de 5 000 F, position dans la zone → confirmé d'office", () => {
    expect(controlerAutonome({ site: "Tongon", assiste: true, photo: P, gps: DANS, zones: ZONES }).erreur).toBe(MESSAGE_SEUL);
    expect(controlerAutonome({ site: "Tongon", gps: DANS, zones: ZONES }).erreur).toMatch(/photo de vous/);
    expect(controlerAutonome({ site: "Tongon", photo: P, galerie: true, gps: DANS, zones: ZONES }).erreur).toBe(MESSAGE_PHOTO_DIRECTE);
    expect(controlerAutonome({ site: "Tongon", photo: P, avecCamion: true, gps: DANS, zones: ZONES }).erreur).toBe(MESSAGE_PHOTO_IMMAT);
    expect(controlerAutonome({ site: "Tongon", photo: P, avecCamion: true, immat: P, immatGalerie: true, gps: DANS, zones: ZONES }).erreur).toBe(MESSAGE_PHOTO_DIRECTE);
    expect(controlerAutonome({ site: "Tongon", photo: P, gps: null, zones: ZONES }).erreur).toMatch(/localisation/);
    expect(controlerAutonome({ site: "Tongon", photo: P, gps: LOIN, zones: ZONES }).erreur).toMatch(/pas sur le site de Tongon.*impossible/);
    expect(controlerAutonome({ site: "Tongon", photo: P, avecCamion: true, immat: P, gps: DANS, zones: ZONES })).toMatchObject({ auto: true });
    expect(controlerAutonome({ site: "Tongon", photo: P, gps: DANS, zones: [] })).toMatchObject({ auto: false });
    // Le soir : pas de photo d'immatriculation
    expect(controlerAutonome({ site: "Tongon", photo: P, avecCamion: true, gps: DANS, zones: ZONES, soir: true })).toMatchObject({ auto: true });
  });
  it("un seul chauffeur « avec camion » par camion et par service", () => {
    const l = [{ cle: "a", nom: "KONE ALI", etat: "validee", situation: "en_fonction_camion", service: "jour", details: { vehicule: "AA-635-JV01" } }];
    expect(camionDejaPris(l, { vehicule: "aa635jv01", service: "jour", cle: "b", nom: "TRAORE ISSA" })).toEqual({ nom: "KONE ALI", service: "jour" });
    expect(camionDejaPris(l, { vehicule: "AA-635-JV01", service: "nuit", cle: "b", nom: "TRAORE ISSA" })).toBeNull();
    expect(camionDejaPris(l, { vehicule: "AA-635-JV01", service: "jour", cle: "x", nom: "ALI KONE" })).toBeNull();
    expect(camionDejaPris([{ ...l[0], etat: "retournee" }], { vehicule: "AA-635-JV01", service: "jour", cle: "b", nom: "T" })).toBeNull();
    expect(messageCamionPris("AA-635-JV01", { nom: "KONE ALI", service: "jour" })).toMatch(/KONE ALI.*Deuxième chauffeur sur le camion.*2 500 F/);
  });
  it("deuxième chauffeur sur le camion : 2 500 F, camion à indiquer", () => {
    const j = { site: "Tongon", date: "2026-12-18", etat: "validee", situation: "sans_camion", details: { motif: MOTIF_CAMION_PARTAGE, camionPartage: "AA-635-JV01" } };
    expect(droitJour(j, { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 2500 });
    expect(controlerDeclaration({ site: "Tongon", situation: "sans_camion", motif: MOTIF_CAMION_PARTAGE, gps: DANS, photo: P })).toContain("Indiquer le camion sur lequel vous êtes deuxième chauffeur.");
    expect(controlerDeclaration({ site: "Tongon", situation: "sans_camion", motif: MOTIF_CAMION_PARTAGE, camionPartage: "AA-635-JV01", gps: DANS, photo: P })).toEqual([]);
  });
});

describe("Tongon : rayon élargi d'une personne (18/12/2026)", () => {
  it("accepte une position lointaine dans le rayon personnel", () => {
    const zones = [{ lat: 9.9, lng: -5.6, rayonKm: 2 }];
    const gps = { lat: 9.9 + 150 / 111, lng: -5.6, precision: 20 };
    const base = { site: "Tongon", photo: { path: "p" }, gps, zones };
    expect(controlerAutonome(base).erreur).toMatch(/pas sur le site/);
    expect(controlerAutonome({ ...base, marge: 200 }).auto).toBe(true);
  });
});

describe("fin de service jusqu'à 250 km de la zone (20/12/2026)", () => {
  const base = { site: "Tongon", photo: { path: "p" }, zones: ZONES };
  // 1 degré de latitude ≈ 111 km
  const loin = (km) => ({ lat: 9.9 + (km + 2) / 111, lng: -5.2 });
  it("le soir, hors zone mais à moins de 250 km : accepté, confirmé d'office", () => {
    const r = controlerAutonome({ ...base, soir: true, gps: loin(120) });
    expect(r.erreur).toBeUndefined();
    expect(r.auto).toBe(true);
    expect(r.controle.horsZoneTolere).toBe(true);
    expect(r.raison).toMatch(/tolérée jusqu'à 250 km/);
  });
  it("le soir, au-delà de 250 km : refusé", () => {
    const r = controlerAutonome({ ...base, soir: true, gps: loin(300) });
    expect(r.erreur).toMatch(/250 km au plus/);
  });
  it("le matin, la règle des 5 km ne change pas", () => {
    expect(controlerAutonome({ ...base, gps: loin(120) }).erreur).toMatch(/pointage impossible/);
  });
  it("signalement : 250 km le soir, 5 km le matin", () => {
    expect(margeDuMoment({}, {}, "soir")).toBe(250);
    expect(margeDuMoment({}, {}, "second_soir")).toBe(250);
    expect(margeDuMoment({}, {}, "matin")).toBe(5);
    expect(margeDuMoment({ margesZone: [{ uid: "u1", nom: "X", km: 300 }] }, { uid: "u1" }, "soir")).toBe(300);
  });
});
