import { describe, it, expect } from "vitest";
import {
  nouveauBon, appliquerAttribution, appliquerRecu, terminerBon, escaladeDue, appliquerEscalade, rappelRecuDu, depassementDu,
  peutRecevoir, controlerAttribution, etatBon, categorieBon, trierBons, numeroBon, dureeLisible, DELAI_ESCALADE_MS,
} from "./bons-intervention.js";

const T0 = Date.parse("2026-12-23T08:00:00Z");
const H = 3600000;
const panne = { camion: "AA-721-FZ01", site: "Tongon", description: "Fuite d'huile", ticket_numero: "PAN-2026-12-0042" };

describe("bon d'intervention", () => {
  it("chaque panne a son bon à attribuer, numéroté d'après le ticket", () => {
    const b = nouveauBon("e1", panne, T0);
    expect(b.num).toBe("BI-PAN-2026-12-0042");
    expect(b.statut).toBe("a_attribuer");
    expect(numeroBon({ ot_numero: "OT-2026-0007" })).toBe("BI-OT-2026-0007");
  });

  it("le superviseur doit choisir le maintenancier et le temps prévu", () => {
    expect(controlerAttribution({ maintenanciers: [], dureeMin: 60 })).toMatch(/maintenancier/);
    expect(controlerAttribution({ maintenanciers: ["MECANO UN"], dureeMin: "" })).toMatch(/temps/);
    expect(controlerAttribution({ maintenanciers: ["MECANO UN"], dureeMin: 5 })).toMatch(/15 minutes/);
    expect(controlerAttribution({ maintenanciers: ["MECANO UN"], dureeMin: 120 })).toBe("");
  });

  it("« Avoir reçu » démarre le temps : fin prévue = reçu + temps prévu", () => {
    let b = appliquerAttribution(nouveauBon("e1", panne, T0), { par: "CHEF MAINT (Responsable)", maintenanciers: ["MECANO UN (Mécanicien)"], dureeMin: 120, at: T0 + 10 * 60000 });
    expect(b.statut).toBe("attribue");
    expect(b.attribution.maintenanciers).toEqual(["MECANO UN"]);
    expect(peutRecevoir(b, { nom: "UN MECANO" })).toBe(true); // mots dans le désordre
    expect(peutRecevoir(b, { nom: "AUTRE PERSONNE" })).toBe(false);
    b = appliquerRecu(b, { par: "MECANO UN", at: T0 + H });
    expect(b.statut).toBe("en_cours");
    expect(b.finPrevue).toBe(T0 + 3 * H);
    expect(() => appliquerRecu(b, { par: "MECANO UN" })).toThrow(/déjà/);
  });

  it("changer seulement le temps garde « Avoir reçu » ; changer de maintenancier le remet à zéro", () => {
    let b = appliquerRecu(appliquerAttribution(nouveauBon("e1", panne, T0), { par: "CHEF", maintenanciers: ["MECANO UN"], dureeMin: 60, at: T0 }), { par: "MECANO UN", at: T0 + H });
    const plus = appliquerAttribution(b, { par: "CHEF", maintenanciers: ["MECANO UN"], dureeMin: 180, at: T0 + 2 * H });
    expect(plus.statut).toBe("en_cours");
    expect(plus.finPrevue).toBe(T0 + 4 * H);
    const autre = appliquerAttribution(b, { par: "CHEF", maintenanciers: ["MECANO DEUX"], dureeMin: 60, at: T0 + 2 * H });
    expect(autre.statut).toBe("attribue");
    expect(autre.recu).toBeNull();
  });

  it("2 h sans attribution : Loïc ; 4 h : la Maintenance et les superviseurs du site ; une seule fois chacun", () => {
    let b = nouveauBon("e1", panne, T0);
    expect(escaladeDue(b, T0 + DELAI_ESCALADE_MS - 1)).toBeNull();
    expect(escaladeDue(b, T0 + DELAI_ESCALADE_MS)).toBe(1);
    b = appliquerEscalade(b, 1, T0 + 2 * H);
    expect(escaladeDue(b, T0 + 3 * H)).toBeNull();
    expect(escaladeDue(b, T0 + 4 * H)).toBe(2);
    b = appliquerEscalade(b, 2, T0 + 4 * H);
    expect(escaladeDue(b, T0 + 20 * H)).toBeNull();
    // Attribué : plus d'escalade
    const a = appliquerAttribution(nouveauBon("e2", panne, T0), { par: "CHEF", maintenanciers: ["MECANO UN"], dureeMin: 60, at: T0 + H });
    expect(escaladeDue(a, T0 + 5 * H)).toBeNull();
  });

  it("rappel si « Avoir reçu » n'est pas coché après 1 h ; alerte au dépassement du temps", () => {
    const a = appliquerAttribution(nouveauBon("e1", panne, T0), { par: "CHEF", maintenanciers: ["MECANO UN"], dureeMin: 60, at: T0 });
    expect(rappelRecuDu(a, T0 + 30 * 60000)).toBe(false);
    expect(rappelRecuDu(a, T0 + H)).toBe(true);
    const r = appliquerRecu(a, { par: "MECANO UN", at: T0 + H });
    expect(depassementDu(r, T0 + 2 * H)).toBe(false);
    expect(depassementDu(r, T0 + 2 * H + 1)).toBe(true);
    expect(etatBon(r, T0 + 3 * H).nom).toBe("En retard");
    expect(categorieBon(r, T0 + 3 * H)).toBe("retard");
  });

  it("à la fermeture : temps réel et retard", () => {
    const r = appliquerRecu(appliquerAttribution(nouveauBon("e1", panne, T0), { par: "CHEF", maintenanciers: ["MECANO UN"], dureeMin: 60, at: T0 }), { par: "MECANO UN", at: T0 + H });
    const f = terminerBon(r, { at: T0 + 2.5 * H, par: "MECANO UN" });
    expect(f.statut).toBe("termine");
    expect(f.fin.reelMin).toBe(90);
    expect(f.fin.depasseMin).toBe(30);
    expect(terminerBon(f)).toBe(f);
  });

  it("liste : à attribuer et en retard d'abord ; durées lisibles", () => {
    const x = nouveauBon("x", panne, T0);
    const y = appliquerRecu(appliquerAttribution(nouveauBon("y", panne, T0), { par: "C", maintenanciers: ["M"], dureeMin: 30, at: T0 }), { par: "M", at: T0 });
    const z = terminerBon(nouveauBon("z", panne, T0), { at: T0 + H });
    expect(trierBons([z, y, x], T0 + 2 * H).map((b) => b.id)).toEqual(["x", "y", "z"]);
    expect(dureeLisible(90)).toBe("1 h 30 min");
    expect(dureeLisible(2880)).toBe("2 j");
  });
});
