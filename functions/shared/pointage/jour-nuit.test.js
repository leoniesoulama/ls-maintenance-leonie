import { describe, it, expect } from "vitest";
import { controlerService, controlerDatePassee, jourDejaPointe, messageDejaPointe, nuitPermise, familleVehicule, premierJourPasse, JOURS_MAX_PASSE } from "./jour-nuit.js";

describe("service de nuit (13/12/2026)", () => {
  it("Tongon, Fonondara, Tongon Machine ; PFO Soubré pour le porte-char seulement (14/12/2026)", () => {
    expect(nuitPermise("Tongon")).toBe(true);
    expect(nuitPermise("Fonondara/Boundiali")).toBe(true);
    expect(nuitPermise("Fonondara / Boundiali")).toBe(true); // ancienne écriture
    expect(nuitPermise("Tongon Machine")).toBe(true);
    expect(nuitPermise("PFO Soubré")).toBe(true);
    expect(nuitPermise("Tengréla")).toBe(false);
    expect(controlerService({ nuit: true, site: "Tengréla", situation: "en_fonction_camion" })).toMatch(/ne se pointe qu/);
    expect(controlerService({ nuit: true, site: "Tongon", situation: "en_fonction_camion" })).toBeNull();
    expect(controlerService({ nuit: true, site: "Tongon Machine", situation: "en_fonction_camion" })).toBeNull();
    expect(controlerService({ nuit: false, site: "PFO Soubré" })).toBeNull();
    // PFO Soubré la nuit : porte-char seulement
    expect(controlerService({ service: "nuit", site: "PFO Soubré", situation: "en_fonction_camion", famille: "PORTE-CHAR" })).toBeNull();
    expect(controlerService({ service: "nuit", site: "PFO Soubré", situation: "en_fonction_camion", famille: "BENNES" })).toMatch(/porte-char/);
    expect(controlerService({ service: "nuit", site: "PFO Soubré", situation: "sans_camion", famille: "" })).toMatch(/porte-char/);
    expect(familleVehicule("1106-WWCI-01", [{ id: "1106WWCI01", famille: "PORTE-CHAR" }])).toBe("PORTE-CHAR");
    expect(familleVehicule("20261103WWCI01", [{ id: "1103WWCI01", famille: "PORTE-CHAR", alias: ["20261103WWCI01"] }])).toBe("PORTE-CHAR");
  });
  it("une situation de travail la nuit", () => {
    expect(controlerService({ nuit: true, site: "Tongon", situation: "repos" })).toMatch(/situation de travail/);
  });
});

describe("jour passé", () => {
  const aujourdhui = "2026-12-13";
  it("seulement en pointage assisté, ni aujourd'hui ni le futur, au plus 7 jours", () => {
    expect(controlerDatePassee("2026-12-10", { aujourdhui, assiste: true })).toEqual({ date: "2026-12-10" });
    expect(controlerDatePassee("2026-12-10", { aujourdhui, assiste: false }).erreur).toMatch(/responsable/);
    expect(controlerDatePassee("2026-12-13", { aujourdhui, assiste: true }).erreur).toMatch(/aujourd'hui/);
    expect(controlerDatePassee("2026-12-14", { aujourdhui, assiste: true }).erreur).toBeTruthy();
    expect(premierJourPasse(aujourdhui)).toBe("2026-12-06");
    expect(controlerDatePassee("2026-12-06", { aujourdhui, assiste: true }).date).toBe("2026-12-06");
    expect(controlerDatePassee("2026-12-05", { aujourdhui, assiste: true }).erreur).toMatch(new RegExp(`${JOURS_MAX_PASSE} jours`));
    expect(controlerDatePassee("13/12/2026", { aujourdhui, assiste: true }).erreur).toMatch(/invalide/);
  });
});

describe("jamais deux pointages pour une personne le même jour", () => {
  const jours = [
    { id: "a", date: "2026-12-13", cle: "n:koffi-yao", nom: "KOFFI YAO", situation: "en_fonction_camion", etat: "declaree", service: "nuit", site: "Tongon",
      declaration: { assiste: true, par: { nom: "SUP 1" }, recuLe: Date.parse("2026-12-13T18:05:00Z") } },
    { id: "b", date: "2026-12-13", cle: "n:awa-kone", nom: "AWA KONE", situation: "repos", etat: "retournee" },
    { id: "c", date: "2026-12-13", cle: "u:x", nom: "TRAORE ALI", etat: "attendu" },
  ];
  it("même clé ou même nom dans un autre ordre", () => {
    expect(jourDejaPointe(jours, { cle: "n:koffi-yao", nom: "KOFFI YAO" })?.id).toBe("a");
    expect(jourDejaPointe(jours, { cle: "u:autre", nom: "Yao Koffi" })?.id).toBe("a");
  });
  it("une journée retournée ou sans situation se pointe", () => {
    expect(jourDejaPointe(jours, { cle: "n:awa-kone", nom: "AWA KONE" })).toBeNull();
    expect(jourDejaPointe(jours, { cle: "u:x", nom: "TRAORE ALI" })).toBeNull();
  });
  it("message clair : jour ou nuit, site, par qui, à quelle heure", () => {
    const m = messageDejaPointe(jours[0]);
    expect(m).toMatch(/KOFFI YAO est déjà pointé\(e\) le 13\/12\/2026/);
    expect(m).toMatch(/service de nuit, Tongon par SUP 1 à 18:05/);
    expect(m).toMatch(/une seule fois par jour, de jour ou de nuit/);
  });
});

import { controlerService as cs, MESSAGE_SERVICE, serviceChoisi } from "./jour-nuit.js";
describe("Travail de jour ou de nuit obligatoire (13/12/2026)", () => {
  it("situation de travail : jour ou nuit à choisir ; repos : rien à choisir ; nuit seulement Tongon et Fonondara", () => {
    expect(cs({ service: "", site: "Tongon", situation: "en_fonction_camion" })).toBe(MESSAGE_SERVICE);
    expect(cs({ service: "jour", site: "PFO Soubré", situation: "en_fonction_camion" })).toBeNull();
    expect(cs({ service: "nuit", site: "PFO Soubré", situation: "sans_camion" })).toMatch(/porte-char/);
    expect(cs({ service: "", site: "Tongon", situation: "repos" })).toBeNull();
    expect(serviceChoisi({ nuit: true })).toBe("nuit");
    expect(serviceChoisi({})).toBe("");
  });
});
