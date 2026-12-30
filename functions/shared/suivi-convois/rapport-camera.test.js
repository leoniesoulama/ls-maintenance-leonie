import { describe, it, expect } from "vitest";
import {
  nettoyerObservationCamera, controlerObservationCamera, appreciationMinimaleCamera, camionsDuJour, casesObservation,
  chiffresCamera, alerteObservation, urgenteObservation, lignesExportCamera, resumeObservation, MESSAGE_SOMNOLENT,
  chauffeursDuJour, modificationConstatee, texteModification, photoDeJournee,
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
    expect(l.length).toBe(6);
    expect(l[4]).toContain("Changement constaté");
    expect(l[5][0]).toBe("08:15");
  });
  it("v623 : le rapport commence par les convois du jour (fait, problème, à confirmer, bon attendu)", () => {
    const camions = [{ immat: "AA-1", chauffeurs: ["KONE A"], site: "Tongon" }, { immat: "BB-2", chauffeurs: ["TRA B"], site: "Tongon" }, { immat: "CC-3", chauffeurs: [], site: "Tongon" }];
    const confirmations = new Map([["AA1", { statut: "complet", at: Date.parse("2026-12-30T14:05:00Z"), bon: { heure: "14:05" }, par: { nom: "AGENT X" } }],
      ["BB2", { statut: "probleme", probleme: "panne", moment: "Au retour", motif: "Freins" }]]);
    const l = lignesExportCamera([], { date: "2026-12-30", camions, confirmations });
    expect(l[1][0]).toBe("3 camion(s) · 1 convoi(s) fait(s) du début à la fin · 1 avec un problème · 1 à confirmer");
    const t = l.map((x) => x.join(" | "));
    expect(t).toContain("AA-1 | KONE A | Tongon | Fait du début à la fin, sans problème | Oui, à 14:05 | AGENT X");
    expect(t).toContain("BB-2 | TRA B | Tongon | Problème : Panne, au retour : Freins |  | ");
    expect(t).toContain("CC-3 |  | Tongon | À confirmer |  | ");
  });

  it("v624 : photos du pointage, chauffeurs du jour, changement constaté de chauffeur ou de camion", () => {
    const P = "https://firebasestorage.googleapis.com/x";
    const jours = [
      { nom: "KONE ALI", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, photoAgent: { url: `${P}/kone` } },
      { nom: "DIALLO SEKOU", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "BB-2" }, autonome: { auto: true }, photo: { url: `${P}/diallo` } },
      { nom: "BAMBA ISSA", site: "Tongon", situation: "sans_camion", details: {}, photoAgent: { url: "http://pas-sur" } },
      { nom: "REPOS X", site: "Tongon", situation: "repos" },
    ];
    expect(photoDeJournee(jours[0])).toBe(`${P}/kone`);
    expect(photoDeJournee(jours[2])).toBe("");
    const camions = camionsDuJour({ jours });
    expect(camions.find((c) => c.immat === "AA-1").photos).toEqual({ "KONE ALI": `${P}/kone` });
    const ch = chauffeursDuJour(jours);
    expect(ch.map((x) => x.nom)).toEqual(["BAMBA ISSA", "DIALLO SEKOU", "KONE ALI"]);
    expect(ch.find((x) => x.nom === "DIALLO SEKOU")).toMatchObject({ vehicule: "BB-2", photo: `${P}/diallo` });
    // Rien de changé : le chauffeur pointé sur ce camion (mots dans un autre ordre)
    expect(modificationConstatee({ prevuImmat: "AA-1", immat: "AA-1", chauffeur: "Ali Kone", camions })).toBeNull();
    // Autre chauffeur sur le camion : il était pointé sur BB-2
    const m = modificationConstatee({ prevuImmat: "AA-1", immat: "aa 1", chauffeur: "DIALLO SEKOU", camions });
    expect(m).toEqual({ camion: null, chauffeur: { prevus: ["KONE ALI"], vers: "DIALLO SEKOU", ailleurs: "BB-2" } });
    expect(texteModification(m)).toBe("au volant : DIALLO SEKOU (pointé sur ce camion : KONE ALI) ; DIALLO SEKOU était pointé sur BB-2");
    // Le camion avec son chauffeur : KONE ALI vu sur BB-2
    const m2 = modificationConstatee({ prevuImmat: "AA-1", immat: "BB-2", chauffeur: "KONE ALI", camions });
    expect(m2.camion).toEqual({ de: "AA-1", vers: "BB-2" });
    expect(m2.chauffeur).toMatchObject({ prevus: ["DIALLO SEKOU"], ailleurs: "AA-1" });
    // Un camion hors liste avec un chauffeur pointé nulle part : rien à signaler
    expect(modificationConstatee({ prevuImmat: "", immat: "ZZ-9", chauffeur: "INCONNU", camions })).toBeNull();
    expect(nettoyerObservationCamera({ prevuImmat: "aa-1" }).prevuImmat).toBe("AA-1");
  });
});
