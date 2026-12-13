import { describe, it, expect } from "vitest";
import { nettoyerReprise, fusionnerNomsDrive, resoudreNom, appliquerDrive, inscriptionDepuisDrive, decisionAffectation, derniers, nomIncomplet } from "./drive.js";
import { appliquerPointage } from "./depuis-pointage.js";

describe("reprise des plannings du Drive", () => {
  it("nettoie le fichier et écarte les lignes incomplètes", () => {
    const r = nettoyerReprise({ cases: [{ nom: "Koné Lassina (Bacheur)", date: "2026-12-03", c: "J", s: "Tongon", e: "aa-033-ck" }, { nom: "X Y", date: "03/12", c: "J", s: "Tongon" }, { nom: "A B", date: "2026-12-03", c: "Z", s: "Tongon" }],
      vehicules: [{ immat: "AA-033-CK", site: "Tongon", date: "2026-12-11", nature: "engin" }, { immat: "", site: "Tongon", date: "2026-12-11" }] });
    expect(r.cases).toEqual([{ nom: "KONÉ LASSINA", date: "2026-12-03", c: "J", s: "Tongon", e: "AA-033-CK", n: "", fonction: "", r: 0 }]);
    expect(r.vehicules).toHaveLength(1);
    expect(r.vehicules[0].nature).toBe("engin");
  });
  it("regroupe les orthographes d'une même personne, pas deux personnes proches", () => {
    const m = fusionnerNomsDrive(["N'CHO NERESSE", "N'CHO NERESSE YAVO", "COULIBALY TEHINAN", "COULIBALY TEHINA", "COULIBALY TEHINAN", "KONE LASSINA", "KONE CHIGATA LASINA", "FANGNIGUE", "DIABATE ADAMA", "DIAKITE ADAMA", "DOUMBIA SOULEYMANE", "DOUMBIA SOULEYMANE 2"]);
    expect(m.get("DIABATE ADAMA")).toBe("DIABATE ADAMA");
    expect(m.get("DOUMBIA SOULEYMANE")).toBe("DOUMBIA SOULEYMANE");
    expect(m.get("N'CHO NERESSE")).toBe("N'CHO NERESSE YAVO");
    expect(m.get("COULIBALY TEHINA")).toBe("COULIBALY TEHINAN");
    expect(m.get("KONE LASSINA")).toBe("KONE LASSINA");
    expect(m.has("FANGNIGUE")).toBe(false);
    expect(nomIncomplet("FANGNIGUE")).toBe(true);
  });
  it("rattache un nom à la fiche du planning, au personnel, ou l'inscrit d'office", () => {
    const fiches = [{ id: "OUMAR KONATE", nom: "OUMAR KONATE" }];
    expect(resoudreNom("KONATE OUMAR", { fiches })).toMatchObject({ nom: "OUMAR KONATE", via: "planning" });
    expect(resoudreNom("SORO DOKATCHENAN", { fiches, connus: ["SORO DOKATCHENA"] })).toMatchObject({ nom: "SORO DOKATCHENA", via: "proche" });
    expect(resoudreNom("TANO KEVIN", { fiches, connus: ["KEVIN TANO"] })).toMatchObject({ nom: "KEVIN TANO", via: "personnel" });
    expect(resoudreNom("ZONGO RICHARD", { fiches })).toEqual({ nom: "ZONGO RICHARD", via: "drive" });
    expect(resoudreNom("COULIBALY FOUNDANAHN", { fiches, connus: ["COULIBALY FOUDANHAN"] })).toMatchObject({ via: "a_verifier", proches: ["COULIBALY FOUDANHAN"] });
    expect(resoudreNom("FOUGNIGUE", { fiches })).toBeNull();
    expect(resoudreNom("DOUMBIA SOULEYMANE 2", { fiches, connus: ["DOUMBIA SOULEYMANE"] })).toEqual({ nom: "DOUMBIA SOULEYMANE 2", via: "drive" });
  });
  it("le Drive remplace la RH (gardée en prévu), jamais une journée confirmée du pointage ; le jour l'emporte sur la nuit", () => {
    const jours = { "2026-12-01": { c: "R", s: "Tongon", par: "RH" }, "2026-12-02": { c: "J", s: "Tongon", src: "pointage", prevu: { c: "R", s: "" } } };
    const { jours: r, ecrits } = appliquerDrive(jours, [
      { date: "2026-12-01", c: "N", s: "Tongon", e: "AA-033-CK" }, { date: "2026-12-01", c: "J", s: "Tongon" }, { date: "2026-12-02", c: "J", s: "Kasséré-Tongon" },
    ]);
    expect(ecrits).toEqual(["2026-12-01", "2026-12-02"]);
    expect(r["2026-12-01"]).toMatchObject({ c: "J", e: "AA-033-CK", src: "drive", prevu: { c: "R", par: "RH" } });
    // Correctif du 12/12/2026 : la journée confirmée reste, le relevé du Drive est gardé à côté
    expect(r["2026-12-02"]).toMatchObject({ c: "J", s: "Tongon", src: "pointage", drive: { c: "J", s: "Kasséré-Tongon" } });
    // Relancer ne change rien
    expect(appliquerDrive(r, [{ date: "2026-12-02", c: "J", s: "Kasséré-Tongon" }]).ecrits).toEqual([]);
    // Une journée confirmée ensuite remplace la case du Drive, qui revient si la journée n'est plus confirmée
    const p = appliquerPointage(r, [{ nom: "A B", date: "2026-12-01", etat: "validee", situation: "repos", site: "Tongon" }]);
    expect(p.jours["2026-12-01"]).toMatchObject({ c: "R", src: "pointage", drive: { c: "J", s: "Tongon" }, prevu: { c: "R" } });
    const q = appliquerPointage(p.jours, [{ nom: "A B", date: "2026-12-01", etat: "retournee", situation: "repos", site: "Tongon" }]);
    expect(q.jours["2026-12-01"]).toMatchObject({ c: "J", s: "Tongon", src: "drive", prevu: { c: "R" } });
  });
  it("affectation : une sortie ou une affectation faite dans l'application le jour relevé ou après l'emporte", () => {
    const jour = (d, h = 8) => Date.parse(`${d}T${String(h).padStart(2, "0")}:00:00Z`);
    expect(decisionAffectation({ statut: "clos", contexte: "PFO-Bouna", jusqu: jour("2026-12-12", 4) }, { contexte: "PFO-Bouna", depuis: jour("2026-12-12") }).action).toBe("ignorer");
    expect(decisionAffectation({ statut: "clos", contexte: "PFO-Bouna", jusqu: jour("2026-12-09") }, { contexte: "PFO-Bouna", depuis: jour("2026-12-12") }).action).toBe("poser");
    expect(decisionAffectation({ statut: "actif", contexte: "Tongon", depuis: jour("2026-12-12", 5) }, { contexte: "Bouna", depuis: jour("2026-12-12") }).action).toBe("ignorer");
  });
  it("inscription d'office au dernier site", () => {
    const p = inscriptionDepuisDrive("ZONGO RICHARD", [{ date: "2026-12-05", s: "Tongon", fonction: "CHAUFFEUR" }, { date: "2026-12-02", s: "Gabiadji", fonction: "CHAUFFEUR" }]);
    expect(p).toMatchObject({ site: "Tongon", debut: "2026-12-02", poste: "chauffeur", origine: "drive" });
    expect(inscriptionDepuisDrive("A B", [{ date: "2026-12-05", s: "Tongon", fonction: "BACHEUR" }]).poste).toBe("bacheur");
  });
  it("affectation : garder, ignorer si plus récent ou en route, sinon poser", () => {
    const cible = { contexte: "Tongon", depuis: Date.parse("2026-12-11T08:00:00Z") };
    expect(decisionAffectation(null, cible).action).toBe("poser");
    expect(decisionAffectation({ statut: "actif", contexte: "Tongon", depuis: 1 }, cible).action).toBe("garder");
    expect(decisionAffectation({ statut: "actif", contexte: "Hors site", transit: true, depuis: 1 }, cible).action).toBe("ignorer");
    expect(decisionAffectation({ statut: "actif", contexte: "Gabiadji", depuis: Date.parse("2026-12-12T09:00:00Z") }, cible).action).toBe("ignorer");
    expect(decisionAffectation({ statut: "actif", contexte: "Gabiadji", depuis: Date.parse("2026-12-01T09:00:00Z") }, cible).action).toBe("poser");
    expect(derniers([{ k: 1, date: "2026-12-01", s: "A" }, { k: 1, date: "2026-12-03", s: "B" }, { k: 1, date: "2026-12-02", s: "C" }], (x) => x.k)[0].s).toBe("B");
  });
});

describe("rations du planning du Drive (13/12/2026)", () => {
  it("garde la ration notée par le superviseur, aussi quand le pointage confirmé l'emporte", () => {
    expect(nettoyerReprise({ cases: [{ nom: "KONE ALI", date: "2026-11-03", c: "J", s: "Tongon", r: "5000" }], historique: true })).toMatchObject({ historique: true, cases: [{ r: 5000 }] });
    expect(nettoyerReprise({ cases: [{ nom: "KONE ALI", date: "2026-11-03", c: "J", s: "Tongon", r: 900000 }] }).cases[0].r).toBe(0);
    const { jours } = appliquerDrive({ "2026-11-04": { c: "J", s: "Tongon", src: "pointage" } }, [
      { nom: "KONE ALI", date: "2026-11-03", c: "N", s: "Tongon", r: 2500 }, { nom: "KONE ALI", date: "2026-11-03", c: "J", s: "Tongon", r: 5000 },
      { nom: "KONE ALI", date: "2026-11-04", c: "J", s: "Tongon", r: 5000 },
    ]);
    expect(jours["2026-11-03"]).toMatchObject({ c: "J", r: 5000, src: "drive" });
    expect(jours["2026-11-04"]).toMatchObject({ src: "pointage", drive: { r: 5000 } });
  });
});
