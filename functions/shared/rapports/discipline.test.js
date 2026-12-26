import { describe, it, expect } from "vitest";
import { inactifsDuJour, pannesDuRapport, hseDuRapport, lignesRapportDiscipline } from "./discipline.js";
import { sectionsDesLignes } from "../export-lignes.js";

const comptes = [
  { uid: "a", nom: "KONE ALI", poste: "MECANICIEN", categorie: "MAINTENANCE", roleMaintenance: "saisie" },
  { uid: "b", nom: "TRAORE SIDI", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", terrain: true },
  { uid: "c", nom: "BAMBA ISSA", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", terrain: true },
  { uid: "d", nom: "YAO PAUL", poste: "ASSISTANT COMPTABLE", roleCaisse: "CAISSE" },
  { uid: "e", nom: "OUATTARA MOUSSA", poste: "CHAUFFEUR POIDS LOURD", terrain: true },
  { uid: "f", nom: "SOULAMA X", roleCaisse: "DG" },
  { uid: "g", nom: "ANCIEN", terrain: true, actif: false },
];
describe("Rapport du soir : collaborateurs qui n'ont rien saisi (26/12/2026)", () => {
  const r = inactifsDuJour({
    comptes,
    actions: [{ uid: "d" }],
    entries: [{ maintenancier: "KONE ALI (Service maintenance)" }],
    journees: [
      { uid: "b", nom: "TRAORE SIDI", situation: "en_fonction_camion", etat: "declaree", declaration: { assiste: false } },
      { cle: "n:bamba issa", nom: "ISSA BAMBA", situation: "sans_camion", etat: "validee", site: "Tongon", declaration: { assiste: true, par: { nom: "SUPERVISEUR" } } },
      { uid: "e", nom: "OUATTARA MOUSSA", situation: "repos", etat: "declaree" },
    ],
  });
  it("une action, une saisie ou son propre pointage suffit ; repos, malade, congé excusés ; Direction et comptes inactifs exclus", () => {
    expect(r.attendus).toBe(4);
    expect(r.ontSaisi).toBe(3);
    expect(r.rien).toBe(1);
    const terrain = r.groupes.find((g) => g.cle === "terrain").personnes;
    expect(terrain.map((p) => p.nom)).toEqual(["BAMBA ISSA"]);
    expect(terrain[0].note).toMatch(/Pointé\(e\) par SUPERVISEUR/);
    expect(terrain[0].site).toBe("Tongon");
    expect(r.excuses.map((p) => [p.nom, p.motif])).toEqual([["OUATTARA MOUSSA", "En repos"]]);
  });
  it("PDF : camions en panne du plus ancien, HSE non effectué, lignes lisibles", () => {
    const p = pannesDuRapport([{ immat: "AA-1", site: "Tongon", depuis: "2026-12-20", jours: 7, cause: "Moteur", aucunMaintenancier: true }, { immat: "AA-2", depuis: "2026-12-01", jours: 26 }]);
    expect(p.pannes.map((x) => x.immat)).toEqual(["AA-2", "AA-1"]);
    expect(p.pannes[1].maintenancier).toBe("Aucun maintenancier affecté");
    const h = hseDuRapport({ a_inspecter: { lignes: [{ titre: "AA-3", site: "Tongon" }] }, rapports_attendus: { lignes: [{ titre: "Tongon" }, { titre: "PFO Soubré" }] }, rapports_envoyes: { lignes: [{ titre: "Tongon" }] } });
    expect(h.rapports.map((x) => x.site)).toEqual(["PFO Soubré"]);
    const L = lignesRapportDiscipline({ date: "2026-12-26", inactifs: r, pannes: p, hse: h });
    const s = sectionsDesLignes(L);
    expect(s.titre).toBe("Rapport du soir : 26/12/2026");
    expect(s.sections.some((x) => x.head?.[0]?.startsWith("Camions en panne (2)"))).toBe(true);
  });
});
