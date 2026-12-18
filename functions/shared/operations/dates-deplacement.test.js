import { describe, it, expect } from "vitest";
import { peutDateAncienne, ecartsDeplacement, controlerConfirmation, questionDate, messageEcartDirection } from "./dates-deplacement.js";

const cfg = { responsables: [{ uid: "james" }], coordinateurs: [{ uid: "ibrahim" }] };

describe("déplacement d'un véhicule : droits", () => {
  it("responsable des opérations, coordinateur, Direction et support ; pas un superviseur", () => {
    expect(peutDateAncienne({ uid: "james" }, cfg)).toBe(true);
    expect(peutDateAncienne({ uid: "ibrahim" }, cfg)).toBe(true);
    expect(peutDateAncienne({ uid: "dg", roleCaisse: "DG" }, cfg)).toBe(true);
    expect(peutDateAncienne({ uid: "s", support: true }, cfg)).toBe(true);
    expect(peutDateAncienne({ uid: "stone" }, cfg)).toBe(false);
  });
});

describe("déplacement d'un véhicule : écarts de dates", () => {
  const journees = [
    { date: "2026-12-10", site: "Tongon", nom: "A", details: { vehicule: "AA-721-FZ01" }, etat: "validee" },
    { date: "2026-12-12", site: "PFO Soubré", nom: "B", details: { vehicule: "AA721FZ01" }, etat: "declaree" },
    { date: "2026-12-13", site: "PFO Soubré", nom: "C", details: { vehicule: "AA721FZ01" }, etat: "retournee" },
    { date: "2026-12-14", site: "Fonondara/Boundiali", nom: "D", details: { vehicule: "AA721FZ01" } },
    { date: "2026-12-15", site: "PFO Soubré", nom: "E", soir: { changement: { vehicule: "AA 721 FZ 01" } } },
  ];
  const convois = [
    { id: "CV-1", date: "2026-12-16", contexte: "Tongon", statut: "arrive", vehicules: [{ immat: "AA-721-FZ01" }] },
    { id: "CV-2", date: "2026-12-16", contexte: "Tongon", statut: "annule", vehicules: [{ immat: "AA-721-FZ01" }] },
    { id: "JR-3", mode: "journee", date: "2026-12-17", contexte: "PFO Soubré", statut: "arrive", vehicules: [{ immat: "AA-721-FZ01" }] },
  ];
  it("pointage et convois sur un autre site, à partir de la date choisie ; ni avant, ni retourné, ni annulé, ni même site", () => {
    const e = ecartsDeplacement({ immat: "AA-721-FZ01", contexte: "PFO Soubré", depuis: "2026-12-11T08:00", aujourdhui: "2026-12-18", journees, convois });
    expect(e.map((x) => [x.date, x.source, x.site])).toEqual([
      ["2026-12-14", "pointage", "Fonondara/Boundiali"],
      ["2026-12-16", "convoi", "Tongon"],
    ]);
  });
  it("aucun écart quand tout correspond", () => {
    expect(ecartsDeplacement({ immat: "AA-721-FZ01", contexte: "Tongon", depuis: "2026-12-15T00:00", aujourdhui: "2026-12-18", journees: [], convois: [convois[0]] })).toEqual([]);
  });
});

describe("déplacement d'un véhicule : confirmation", () => {
  it("date récente sans écart : rien à confirmer", () => {
    expect(controlerConfirmation({ retro: false, ecarts: [] })).toBeNull();
  });
  it("date ancienne ou écart : confirmation et motif exigés, jamais bloquant ensuite", () => {
    expect(controlerConfirmation({ retro: true, ecarts: [] })).toMatch(/Confirmez/);
    expect(controlerConfirmation({ retro: false, ecarts: [{}], confirme: true, motif: "ok" })).toMatch(/Confirmez/);
    expect(controlerConfirmation({ retro: true, ecarts: [{}], confirme: true, motif: "Arrivé le 12, saisi en retard" })).toBeNull();
  });
  it("question et message à la Direction", () => {
    expect(questionDate({ nom: "AA-721-FZ01", contexte: "Tongon", at: "2026-12-12T09:05:00Z" })).toBe("AA-721-FZ01 est-il bien arrivé à Tongon le 12/12/2026 à 09 h 05 ?");
    const m = messageEcartDirection({ nom: "AA-721-FZ01", contexte: "Tongon", at: "2026-12-12T09:05", par: "KAMARA JAMES IBRAHIM", motif: "Retour du garage", ecarts: [{ date: "2026-12-14", detail: "Pointé sur PFO Soubré par B" }] });
    expect(m.corps).toContain("14/12/2026 : Pointé sur PFO Soubré par B");
    expect(m.corps).toContain("Motif : Retour du garage");
  });
});
