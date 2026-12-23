import { describe, it, expect } from "vitest";
import { droitJour, calculerRations } from "./index.js";
import { MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_VILLA, MOTIF_BACHAGE, joursCommission, controlerDeclaration, messageCommissionDepassee } from "../pointage/index.js";

const j = (date, motif, x = {}) => ({ id: `${date}_n:a`, cle: "n:a", nom: "CHAUFFEUR A", fonction: "CHAUFFEUR", site: "Tongon", date, etat: "validee",
  situation: "sans_camion", details: { motif, ...(motif === MOTIF_COMMISSION ? { superviseurCommission: "SUPERVISEUR X" } : {}) }, ...x });

describe("chauffeur sur site sans son camion (16/12/2026)", () => {
  it("bennage et commission = ration pleine, villa = ration de repos", () => {
    expect(droitJour(j("2026-12-16", MOTIF_BENNAGE), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 5000 });
    expect(droitJour(j("2026-12-16", MOTIF_COMMISSION), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 5000 });
    expect(droitJour(j("2026-12-16", MOTIF_VILLA), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 2500 });
    expect(droitJour(j("2026-12-16", "Attente"), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 2500 });
  });
  it("courses pour un superviseur : 2 jours au plus sur 14 jours", () => {
    const jours = [j("2026-12-10", MOTIF_COMMISSION), j("2026-12-12", MOTIF_COMMISSION), j("2026-12-14", MOTIF_COMMISSION), j("2026-12-11", MOTIF_COMMISSION, { etat: "retournee" })];
    expect(joursCommission(jours, "2026-12-14")).toEqual(["2026-12-10", "2026-12-12"]);
    expect(joursCommission(jours, "2026-12-28")).toEqual([]);
    expect(messageCommissionDepassee(["2026-12-10", "2026-12-12"])).toMatch(/2 jours au plus/);
    const r = calculerRations(jours, { site: "Tongon", du: "2026-12-01", au: "2026-12-31", posteDe: () => "chauffeur" });
    expect(r.droits.map((l) => l.date)).toEqual(["2026-12-10", "2026-12-12"]);
    expect(r.sansDroit.map((l) => l.date)).toContain("2026-12-14");
  });
  it("bâcheur / débâcheur (23/12/2026) : 1 000 F, choix accepté au pointage", () => {
    expect(droitJour(j("2026-12-23", MOTIF_BACHAGE), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: 1000 });
    const base = { situation: "sans_camion", site: "Tongon", gps: { lat: 9.5, lng: -5.5, precision: 10 }, photo: { url: "x" } };
    expect(controlerDeclaration({ ...base, motif: MOTIF_BACHAGE })).toEqual([]);
  });
  it("le superviseur qui a commissionné est exigé", () => {
    const base = { situation: "sans_camion", site: "Tongon", gps: { lat: 9.5, lng: -5.5, precision: 10 }, photo: { url: "x" } };
    expect(controlerDeclaration({ ...base, motif: MOTIF_COMMISSION }).join(" ")).toMatch(/superviseur qui vous a commissionné/);
    expect(controlerDeclaration({ ...base, motif: MOTIF_COMMISSION, superviseurCommission: "SUPERVISEUR X" })).toEqual([]);
  });
});
