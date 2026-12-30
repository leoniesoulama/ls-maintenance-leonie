import { describe, it, expect } from "vitest";
import {
  nettoyerObservationCamera, controlerObservationCamera, appreciationMinimaleCamera, camionsDuJour, casesObservation,
  chiffresCamera, alerteObservation, urgenteObservation, lignesExportCamera, resumeObservation, MESSAGE_SOMNOLENT,
} from "./rapport-camera.js";

const tousEpi = { ceinture: "oui", gilet: "oui", chaussures: "oui", casque: "oui" };
const obs = (x = {}) => nettoyerObservationCamera({ immat: "AA-721-FZ01", chauffeur: "Ouattara Brahima", site: "Tongon", fatigue: "eveille",
  comportement: { appreciation: "bon", epi: tousEpi, ...x.comportement }, ...x, comportement: { appreciation: "bon", epi: tousEpi, ...(x.comportement || {}) } });

describe("Rapport caméras (v620)", () => {
  it("rapport complet accepté ; fatigue, ÉPI et chauffeur obligatoires", () => {
    expect(controlerObservationCamera(obs())).toEqual([]);
    expect(controlerObservationCamera(obs({ fatigue: "" })).join()).toMatch(/fatigue/);
    expect(controlerObservationCamera(obs({ chauffeur: "" })).join()).toMatch(/chauffeur/i);
    expect(controlerObservationCamera(obs({ comportement: { epi: { ceinture: "oui" } } })).join()).toMatch(/ÉPI/);
  });
  it("la fatigue impose une appréciation minimale", () => {
    expect(appreciationMinimaleCamera({ epi: tousEpi, risques: [] }, "signes")).toBe("ameliorer");
    expect(appreciationMinimaleCamera({ epi: tousEpi, risques: [] }, "fatigue")).toBe("risque");
    expect(appreciationMinimaleCamera({ epi: tousEpi, risques: [] }, "somnolent")).toBe("danger");
    expect(controlerObservationCamera(obs({ fatigue: "fatigue" })).join()).toMatch(/ne peut pas être meilleure/);
  });
  it("chauffeur qui s'endort : arrêt ou appel exigé, alerte urgente ; somnolence notée dans les comportements", () => {
    const o = obs({ fatigue: "somnolent", comportement: { appreciation: "danger", mesures: ["HSE prévenu"] } });
    expect(controlerObservationCamera(o)).toContain(MESSAGE_SOMNOLENT);
    const ok = obs({ fatigue: "somnolent", comportement: { appreciation: "danger", mesures: ["Arrêt demandé"] } });
    expect(controlerObservationCamera(ok)).toEqual([]);
    expect(ok.comportement.risques).toContain("fatigue");
    expect(alerteObservation(ok)).toBe(true);
    expect(urgenteObservation(ok)).toBe(true);
    expect(resumeObservation(ok)).toMatch(/s'endort/);
    expect(alerteObservation(obs())).toBe(false);
  });
  it("quel chauffeur avec quel camion : pointage, changement, convoi ; retournée exclue ; un camion une fois", () => {
    const jours = [
      { nom: "OUATTARA BRAHIMA", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" } },
      { nom: "KONE ALI", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "aa721fz01" } },
      { nom: "DIALLO", site: "Tongon", situation: "en_fonction_camion", etat: "retournee", details: { vehicule: "BB-1" } },
      { nom: "TRAORE", site: "PFO Soubré", situation: "sans_camion", details: {}, soir: { changement: { vehicule: "CC-2" } } },
    ];
    const convois = [{ id: "CV-1", statut: "en_route", contexte: "Tongon", depart: "Tongon", destination: "Korhogo", vehicules: [{ immat: "DD-3", chauffeurNom: "BAMBA", suppleantNom: "" }] },
      { id: "CV-2", statut: "prevu", contexte: "Tongon", vehicules: [{ immat: "EE-4", chauffeurNom: "X" }] }];
    const c = camionsDuJour({ jours, convois, observations: [{ plaque: "AA-721-FZ01", at: 5, ...obs() }] });
    expect(c.map((x) => x.immat).sort()).toEqual(["AA-721-FZ01", "CC-2", "DD-3"]);
    const a = c.find((x) => x.immat === "AA-721-FZ01");
    expect(a.chauffeurs).toEqual(["OUATTARA BRAHIMA", "KONE ALI"]);
    expect(a.nombre).toBe(1);
    expect(casesObservation(a.derniere)).toMatchObject({ comportement: "bon", epi: "oui", fatigue: "eveille" });
    expect(c.find((x) => x.immat === "DD-3").trajet).toBe("Tongon → Korhogo");
    expect(chiffresCamera(c, [a.derniere])).toMatchObject({ camions: 3, observes: 1, aObserver: 2 });
  });
  it("export : titre, chiffres, une ligne par observation non annulée", () => {
    const l = lignesExportCamera([{ ...obs(), plaque: "AA-721-FZ01", at: Date.parse("2026-12-30T08:15:00Z") }, { ...obs(), annule: true }], { date: "2026-12-30" });
    expect(l[0][0]).toMatch(/30\/12\/2026/);
    expect(l.length).toBe(5);
    expect(l[4][0]).toBe("08:15");
  });
});
