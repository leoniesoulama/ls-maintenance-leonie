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

describe("Rapport du soir v599 : groupes justes et Maintenance jugée sur le travail saisi", () => {
  // Comme en production : le profil porte son identifiant dans `id` (pas de champ uid)
  const prod = [
    { id: "m1", nom: "KONE ALI", poste: "MECANICIEN", categorie: "MAINTENANCE", roleMaintenance: "saisie" },
    { id: "m2", nom: "SANOGO BAKARY", poste: "Soudeur", categorie: "MAINTENANCE", roleMaintenance: "saisie" },
    { id: "m3", nom: "DIARRA YAO", poste: "AIDE MAINTENANCIER", categorie: "MAINTENANCE", roleMaintenance: "saisie" },
    { id: "t1", nom: "TRAORE SIDI", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", terrain: true },
    { id: "s1", nom: "COULIBALY OUMAR", poste: "SUPERVISEUR SITE", roleCaisse: "SUP" },
  ];
  const r = inactifsDuJour({
    comptes: prod,
    actions: [{ uid: "m3", nom: "DIARRA YAO", service: "maintenance" }],
    entries: [{ maintenancier: "KONE ALI" }],
    pneus: [],
    personnel: [
      { nom: "KONE ALI", poste: "MECANICIEN", categorie: "MAINTENANCE" },
      { nom: "BAMBA LASSINA", poste: "MECANICIEN", categorie: "MAINTENANCE", site: "Tongon" },
      { nom: "KOFFI JEAN", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" },
    ],
    journees: [
      { uid: "m1", nom: "KONE ALI", situation: "sans_camion", etat: "validee", declaration: { assiste: false } },
      { uid: "m2", nom: "SANOGO BAKARY", situation: "autre", etat: "validee", site: "Tongon", declaration: { assiste: false } },
      { uid: "t1", nom: "TRAORE SIDI", situation: "en_fonction_camion", etat: "validee", declaration: { assiste: false } },
    ],
  });
  const g = (k) => r.groupes.find((x) => x.cle === k).personnes;
  it("chacun dans son groupe (plus tout le monde en « Bureau et encadrement »)", () => {
    expect(g("general").map((p) => p.nom)).toEqual(["COULIBALY OUMAR"]);
    expect(g("terrain")).toEqual([]);
  });
  it("un maintenancier qui a pointé sans saisir de travail est signalé ; une action de la Maintenance suffit", () => {
    const at = g("atelier");
    expect(at.map((p) => p.nom)).toEqual(["BAMBA LASSINA", "SANOGO BAKARY"]);
    expect(at.find((p) => p.nom === "SANOGO BAKARY").note).toBe("A pointé, aucun travail saisi");
    expect(at.find((p) => p.nom === "BAMBA LASSINA").note).toMatch(/^Sans compte dans l'application · N'a ni pointé/);
  });
  it("les chauffeurs sans compte ne sont pas ajoutés (seule la Maintenance l'est)", () => {
    expect(r.attendus).toBe(6);
    expect(r.ontSaisi).toBe(3);
  });
});
