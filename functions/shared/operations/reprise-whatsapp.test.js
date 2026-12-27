// Reprise des convois de Tongon d'après le groupe WhatsApp (27/12/2026). Noms fictifs.
import { describe, it, expect } from "vitest";
import { numeroImmat, indexRegistre, resoudreImmat, regrouperHorsRegistre, blManquants, convoisDepuisReprise, idConvoiReprise, BL_RECU } from "./reprise-whatsapp.js";
import { lignesARelancer } from "./index.js";
import { syntheseAccueil } from "./accueil.js";

const registre = [
  { id: "AA-078-JV01" }, { id: "AA-619-FZ01", alias: ["5247WWCI01"] }, { id: "441WWCI01" }, { id: "1745KE01" }, { id: "AA-410-JT01" }, { id: "AA-410-RF01" },
];
const donnees = {
  site: "Tongon",
  nuits: [
    { date: "2026-10-07", rapports: [{ le: "2026-10-07 8:45 PM", par: "Superviseur", type: "depart" }], bl: { minerai: { camions: 3, recus: 2, manquants: ["441"] } },
      vehicules: [
        { plaque: "AA-078-JV-01", chauffeur: "KOFFI ALAIN", etat: "parti", convoi: "4" },
        { plaque: "441-WW-CI-01", chauffeur: "TRAORE BEMA", etat: "parti", convoi: "4" },
        { plaque: "AA-61901", chauffeur: "KOFI ALAIN", etat: "vide" },
        { plaque: "1745KE01", chauffeur: "DOSSO ISSA", etat: "absent", motif: "En panne" },
        { plaque: "215LC101", chauffeur: "INCONNU DU PERSONNEL", etat: "parti" },
      ] },
    { date: "2026-10-08", rapports: [{ le: "2026-10-08 8:23 PM", par: "Superviseur", type: "depart" }], bl: {},
      vehicules: [{ plaque: "AA-078-JV-01", chauffeur: "KOFFI ALAIN", etat: "parti" }, { plaque: "215LC01", chauffeur: "", etat: "parti" }, { plaque: "215-LC-01", chauffeur: "", etat: "parti" }] },
  ],
};
const personnel = [{ nom: "KOFFI ALAIN" }, { nom: "TRAORE BEMA" }, { nom: "DOSSO ISSA" }];

describe("plaques des rapports", () => {
  it("numéro et registre (alias, 3 chiffres collés, numéro ambigu)", () => {
    const idx = indexRegistre(registre);
    expect(numeroImmat("AA-078-JV-01")).toBe("078");
    expect(numeroImmat("52460WC101")).toBe("52460");
    expect(resoudreImmat("AA 078 JV 01", idx)).toEqual({ immat: "AA-078-JV01", registre: true });
    expect(resoudreImmat("5247-WW-CI-01", idx).immat).toBe("AA-619-FZ01");
    expect(resoudreImmat("AA61901", idx).immat).toBe("AA-619-FZ01");
    expect(resoudreImmat("AA-410", idx).registre).toBe(false); // deux engins portent le 410
    expect(resoudreImmat("215-LC-01", idx)).toEqual({ immat: "215LC01", registre: false });
  });
  it("hors registre : l'écriture la plus fréquente d'un même camion", () => {
    const f = regrouperHorsRegistre(["215LC01", "215LC01", "215LC101"]);
    expect(f("215LC101")).toBe("215LC01");
  });
  it("BL manquants d'une nuit", () => {
    expect(blManquants({})).toBe(null);
    expect([...blManquants({ minerai: { manquants: ["412"] }, agregat: { manquants: ["052"] } })]).toEqual(["412", "052"]);
  });
});

describe("convois repris", () => {
  const r = convoisDepuisReprise(donnees, { registre, personnel, maintenant: 1 });
  it("une nuit = un convoi arrivé, marqué repris, identifiant fixe", () => {
    expect(r.convois.map((c) => c.id)).toEqual([idConvoiReprise("Tongon", "2026-10-07"), "WA-20261008-TONGON-01"]);
    const c = r.convois[0];
    expect(c).toMatchObject({ statut: "arrive", reprise: "whatsapp", contexte: "Tongon", date: "2026-10-07", heuresEstimees: true });
    expect(c.departAt).toBe(Date.UTC(2026, 9, 7, 20));
    expect(c.vehicules.map((l) => l.immat)).toEqual(["AA-078-JV01", "441WWCI01", "AA-619-FZ01", "215LC01"]);
    expect(c.absents).toEqual([{ immat: "1745KE01", chauffeurNom: "DOSSO ISSA", motif: "En panne" }]);
  });
  it("chauffeurs : liste du personnel, orthographe proche, hors liste gardé en texte", () => {
    const [a, b, d, e] = r.convois[0].vehicules;
    expect(a).toMatchObject({ chauffeur: "P_KOFFI_ALAIN", chauffeurNom: "KOFFI ALAIN" });
    expect(d.chauffeurNom).toBe("KOFFI ALAIN"); // « KOFI ALAIN » rapproché
    expect(d.etatDepart).toBe("À vide");
    expect(e).toMatchObject({ chauffeur: "", chauffeurNom: "INCONNU DU PERSONNEL", chauffeurHorsListe: true });
    expect(r.chauffeurs.inconnus).toContain("INCONNU DU PERSONNEL");
    expect(r.horsRegistre).toEqual(["215LC01"]);
    expect(b.observations).toMatch(/BL manquant/);
  });
  it("BL : reçu, manquant, ou inconnu sans rapport de BL", () => {
    const [a, b] = r.convois[0].vehicules;
    expect(a.bl).toBe(BL_RECU);
    expect(b.bl).toBe("");
    expect(r.convois[1].vehicules[0]).toMatchObject({ bl: "", blInconnu: true });
    expect(r.convois[1].vehicules.length).toBe(2); // même camion écrit deux fois : une seule ligne
  });
  it("camion déjà saisi dans l'application la même nuit, convoi déjà importé : pas de doublon", () => {
    const existants = [
      { id: "CV-20261007-TONGON-01", contexte: "Tongon", date: "2026-10-07", statut: "arrive", vehicules: [{ immat: "AA-078-JV01" }] },
      { id: "WA-20261008-TONGON-01", reprise: "whatsapp", contexte: "Tongon", date: "2026-10-08", statut: "arrive", vehicules: [] },
    ];
    const r2 = convoisDepuisReprise(donnees, { registre, personnel, existants });
    expect(r2.convois.length).toBe(1);
    expect(r2.convois[0].vehicules.map((l) => l.immat)).not.toContain("AA-078-JV01");
    expect(r2.nuits[0].dejaDansAppli).toBe(1);
    expect(r2.nuits[1].dejaImporte).toBe(true);
  });
  it("ni alerte de tonnage ni alerte de BL pour un convoi repris ; BL inconnu non compté manquant", () => {
    expect(lignesARelancer(r.convois, "2026-12-27", { sorte: "tonnage", jours: 3 })).toEqual([]);
    expect(lignesARelancer(r.convois, "2026-12-27", { sorte: "bl", jours: 7 })).toEqual([]);
    const s = syntheseAccueil({ affectations: [], convois: [r.convois[1]], parc: [], cfg: {}, pointage: null, debut: Date.UTC(2026, 9, 8), fin: Date.UTC(2026, 9, 9) });
    expect(s.blManquants).toBe(0);
  });
});
