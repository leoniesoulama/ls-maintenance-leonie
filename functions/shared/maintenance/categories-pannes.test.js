import { describe, it, expect } from "vitest";
import { SYSTEMES } from "./etats.js";
import {
  ORGANES, organesDe, SYMPTOMES, systemeDuSymptome, CAUSES_PANNE, ORIGINES_CAUSE, manquesCategoriePanne, nettoyerCategoriePanne,
  recidive, pannesParCategorie, lignesExportPannes, ORGANE_AUTRE,
} from "./categories-pannes.js";

describe("catalogue des pannes", () => {
  it("chaque sous-système du diagnostic a ses organes, terminés par « Autre »", () => {
    for (const [sys, sous] of Object.entries(SYSTEMES)) for (const s of sous) {
      expect(ORGANES[sys]?.[s], `${sys} › ${s}`).toBeTruthy();
      expect(organesDe(sys, s).at(-1)).toBe(ORGANE_AUTRE);
    }
    expect(organesDe("freinage", "Circuit d'air")).toContain("Compresseur");
    expect(organesDe("freinage", "Inconnu")).toEqual([]);
  });
  it("chaque symptôme vise un système connu ; chaque cause a son origine", () => {
    for (const s of SYMPTOMES) expect(s.systeme === "" || !!SYSTEMES[s.systeme], s.nom).toBe(true);
    expect(systemeDuSymptome("Fuite d'air")).toBe("freinage");
    for (const c of Object.values(CAUSES_PANNE)) expect(ORIGINES_CAUSE[c.origine]).toBeTruthy();
  });
});

describe("contrôles", () => {
  it("chauffeur : système et symptôme suffisent", () => {
    expect(manquesCategoriePanne({}, "terrain")).toHaveLength(2);
    expect(manquesCategoriePanne({ diag_systeme: "freinage", diag_symptome: "Fuite d'air" }, "terrain")).toEqual([]);
  });
  it("Maintenance : sous-système et organe en plus", () => {
    const e = { diag_systeme: "freinage", diag_symptome: "Fuite d'air" };
    expect(manquesCategoriePanne(e, "maintenance").join()).toMatch(/sous-système/);
    expect(manquesCategoriePanne({ ...e, diag_sous_systeme: "Circuit d'air" }, "maintenance").join()).toMatch(/organe/);
    expect(manquesCategoriePanne({ ...e, diag_sous_systeme: "Circuit d'air", diag_composant: "Compresseur" }, "maintenance")).toEqual([]);
  });
  it("fermeture : la cause doit être connue", () => {
    const e = { diag_systeme: "freinage", diag_sous_systeme: "Circuit d'air", diag_composant: "Compresseur" };
    expect(manquesCategoriePanne(e, "fermeture").join()).toMatch(/cause/);
    expect(manquesCategoriePanne({ ...e, diag_cause_cat: "inconnue" }, "fermeture").join()).toMatch(/cause/);
    expect(manquesCategoriePanne({ ...e, diag_cause_cat: "usure" }, "fermeture")).toEqual([]);
  });
  it("nettoyage : sous-système hors du système retiré", () => {
    expect(nettoyerCategoriePanne({ diag_systeme: "moteur", diag_sous_systeme: "Circuit d'air", diag_composant: "X" })).toEqual({ diag_systeme: "moteur" });
    expect(nettoyerCategoriePanne({ diag_systeme: "nimporte", diag_cause_cat: "usure" })).toEqual({ diag_cause_cat: "usure" });
  });
});

describe("analyse des pannes", () => {
  const J = 86400000; const t0 = Date.parse("2026-12-01T08:00:00Z");
  const pannes = [
    { id: "a", type: "panne", camion: "AA-111-AA01", site: "Tongon", ts: t0, closed_at: t0 + 2 * J, statut: "termine", diag_systeme: "freinage", diag_sous_systeme: "Circuit d'air", diag_composant: "Compresseur", diag_cause_cat: "usure", diag_symptome: "Fuite d'air" },
    { id: "b", type: "panne", camion: "AA111AA01", site: "Tongon", ts: t0 + 10 * J, closed_at: t0 + 11 * J, statut: "termine", diag_systeme: "freinage", diag_sous_systeme: "Freins de service", diag_composant: "Garnitures, plaquettes", diag_cause_cat: "conduite" },
    { id: "c", type: "panne", camion: "BB-222-BB01", site: "PFO Soubré", ts: t0 + 3 * J, roule: true, statut: "en_cours", diag_systeme: "moteur" },
    { id: "d", type: "panne", camion: "CC", site: "Tongon", ts: t0 + 4 * J, doublon_de: "a" },
    { id: "e", type: "vidange", camion: "AA-111-AA01", ts: t0 },
  ];
  it("même engin, même système, moins de 30 jours : la panne revient", () => {
    expect(recidive(pannes[1], pannes)?.id).toBe("a");
    expect(recidive(pannes[0], pannes)).toBeNull();
  });
  it("répartition par système, organe, cause, origine ; doublons et autres saisies exclus", () => {
    const r = pannesParCategorie(pannes, { debut: t0, fin: t0 + 31 * J });
    expect(r.total).toBe(3);
    expect(r.roulantes).toBe(1);
    expect(r.immobilisantes).toBe(2);
    expect(r.recidives).toBe(1);
    expect(r.sansOrgane).toBe(1);
    expect(r.joursImmobilisation).toBe(3);
    expect(r.parSysteme[0]).toMatchObject({ libelle: "Freinage", nombre: 2, jours: 3 });
    expect(r.parOrigine.find((x) => x.cle === "chauffeur").nombre).toBe(1);
    expect(pannesParCategorie(pannes, { debut: t0, fin: t0 + 31 * J, site: "PFO Soubré" }).total).toBe(1);
    expect(lignesExportPannes(r).some((l) => l[0] === "Par organe")).toBe(true);
  });
});
