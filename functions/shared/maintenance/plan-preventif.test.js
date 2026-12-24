import { describe, it, expect } from "vitest";
import {
  DONNEES_PLAN, planDeLEngin, planAvecEtats, actionsDuPlan, etatAction, intervalleAction, resumeEngin, echeancesPlan, controlerFait,
  texteIntervalle, texteEtat, IDS_VIDANGE, lignesExportPlan, ficheDuPlan,
} from "./plan-preventif.js";
import { intervalleVidange } from "./vidanges-plan.js";
import { planEngin } from "./planification.js";
import { ENGINS_BASE } from "./parc-base.js";

const J = 86400000;
const NOW = Date.parse("2026-12-24T12:00:00Z");
const engin = (id) => ENGINS_BASE.find((e) => e.id === id);

describe("plan de maintenance préventive par engin (v575)", () => {
  it("chaque ligne du fichier se rattache au registre, toutes les actions ont un identifiant unique", () => {
    const absents = DONNEES_PLAN.engins.filter((f) => !ENGINS_BASE.find((x) => [x.id, ...(x.alias || [])].some((k) => f.cles.includes(String(k).toUpperCase().replace(/[^A-Z0-9]/g, "")))));
    // Les deux citernes Comet ne sont pas dans le registre de départ (ajoutées dans l'application ou à ajouter)
    expect(absents.map((f) => f.cles[0]).sort()).toEqual(["2160LZ01", "2162LZ01"]);
    const ids = Object.values(DONNEES_PLAN.plans).flatMap((p) => p.points.flatMap((x) => x.actions.map((a) => a.id)));
    expect(new Set(ids).size).toBe(ids.length);
    expect(IDS_VIDANGE.size).toBe(4);
  });

  it("intervalle de vidange : celui du fichier, sinon la famille", () => {
    expect(intervalleVidange(engin("1745KE01"))).toMatchObject({ intervalle: 15000, jours: 365, source: "plan" }); // Renault
    expect(intervalleVidange(engin("5494KV01"))).toMatchObject({ intervalle: 20000, jours: 365 }); // Mercedes
    expect(intervalleVidange(engin("AA-034-CK"))).toMatchObject({ intervalle: 10000 }); // HOWO, par l'alias
    expect(intervalleVidange(engin("4833HB01"))).toMatchObject({ intervalle: 5000 }); // Kia
    expect(intervalleVidange(engin("E7A53311"))).toMatchObject({ unite: "h", intervalle: 250 }); // engin : règle PM1 gardée
    expect(intervalleVidange({ id: "LS-073", famille: "VL", compteur: "km" })).toMatchObject({ intervalle: 5000, jours: 180, source: "famille" });
    expect(intervalleVidange({ id: "X", famille: "BENNES", compteur: "km" })).toMatchObject({ intervalle: 10000, source: "defaut" });
  });

  it("la planification des vidanges suit l'intervalle de l'engin et la limite d'un an", () => {
    const releves = [{ cle: "5494KV01", unite: "km", valeur: 120000, ms: NOW - J }, { cle: "5494KV01", unite: "km", valeur: 110000, ms: NOW - 21 * J }];
    const p = planEngin({ engin: engin("5494KV01"), releves, vidanges: [{ ms: NOW - 30 * J, valeur: 105000 }], maintenant: NOW });
    expect(p.entretiens[0].intervalle).toBe(20000);
    expect(p.entretiens[0].prochain).toBe(125000);
    const vieux = planEngin({ engin: engin("5494KV01"), releves, vidanges: [{ ms: NOW - 400 * J, valeur: 115000 }], maintenant: NOW });
    expect(vieux.entretiens[0].statut).toBe("retard"); // plus d'un an, même si le kilométrage n'est pas atteint
  });

  it("un tracteur prend le plan des bennes sans la benne, ses points propres et ceux de sa remorque", () => {
    const p = planDeLEngin(engin("1745KE01"));
    expect(p.sections.map((s) => s.k)).toEqual(["BENNES", "TRACTEURS", "REMORQUES"]);
    expect(p.sections[0].systemes.some((y) => y.sys === "BENNE ET HYDRAULIQUE")).toBe(false);
    const rem = p.sections[2].systemes.flatMap((y) => y.points);
    expect(rem.some((x) => x.type === "semi_benne")).toBe(true);
    expect(rem.some((x) => x.type === "citerne_huile")).toBe(false);
    expect(p.marque?.modele).toMatch(/Renault/);
    const benne = planDeLEngin(engin("AA-052JV01".replace("JV01", "JV01")) || { id: "AA052JV01", famille: "BENNES", compteur: "km" });
    expect(benne.sections.map((s) => s.k)).toEqual(["BENNES"]);
    expect(benne.sections[0].systemes.some((y) => y.sys === "BENNE ET HYDRAULIQUE")).toBe(true);
  });

  it("un engin ne reçoit que les points de sa machine ; une citerne carburant ceux de la citerne", () => {
    const d7 = planDeLEngin({ id: "HXA10349", famille: "CHANTIER", compteur: "h", marque: "CAT D7" });
    const pts = d7.sections[0].systemes.flatMap((y) => y.points);
    expect(pts.every((x) => !x.machines || /tous|d7|bull/i.test(x.machines))).toBe(true);
    const cit = planDeLEngin(engin("AB901KT01"));
    expect(cit.remorque).toBe("citerne_carburant");
    expect(cit.sections[0].systemes.some((y) => y.sys === "BENNE ET HYDRAULIQUE")).toBe(false);
  });

  it("état d'une action : jamais notée, à jour, bientôt, en retard ; kilomètres et durée", () => {
    const p = planDeLEngin({ id: "X1", famille: "PICKUP", compteur: "km" });
    const pk = planDeLEngin({ id: "LS-073", famille: "VL", compteur: "km" });
    const freins = actionsDuPlan(pk).find((a) => a.point.sys === "FREINS");
    expect(intervalleAction(freins, pk)).toEqual({ km: 10000 });
    expect(etatAction(freins, pk, { maintenant: NOW }).statut).toBe("a_noter");
    const fait = { date: "2026-12-01", compteur: 50000 };
    expect(etatAction(freins, pk, { fait, compteur: { valeur: 52000 }, moyenne: 100, maintenant: NOW })).toMatchObject({ statut: "a_jour", j: 80, prochain: 60000 });
    expect(etatAction(freins, pk, { fait, compteur: { valeur: 59500 }, moyenne: 100, maintenant: NOW })).toMatchObject({ statut: "semaine", j: 5 });
    expect(etatAction(freins, pk, { fait, compteur: { valeur: 60500 }, moyenne: 100, maintenant: NOW }).statut).toBe("retard");
    expect(etatAction(freins, pk, { fait, compteur: null, moyenne: null, maintenant: NOW }).statut).toBe("a_completer");
    const papiers = actionsDuPlan(pk).find((a) => a.point.sys === "PAPIERS"); // chaque mois
    expect(etatAction(papiers, pk, { fait: { date: "2026-11-10" }, maintenant: NOW }).statut).toBe("retard");
    expect(p.sections.length).toBe(1);
  });

  it("la vidange suit aussi les saisies « vidange » ; les contrôles de tous les jours ne sont pas suivis", () => {
    const pl = planDeLEngin(engin("1792LR01"));
    const vid = actionsDuPlan(pl).find((a) => IDS_VIDANGE.has(a.id));
    const e = etatAction(vid, pl, { vidanges: [{ ms: NOW - 10 * J, valeur: 80000 }], compteur: { valeur: 84000 }, moyenne: 200, maintenant: NOW });
    expect(e).toMatchObject({ statut: "mois", prochain: 90000, j: 30 });
    const jour = actionsDuPlan(pl).find((a) => a.routine);
    expect(etatAction(jour, pl, {}).statut).toBe("routine");
  });

  it("plan avec états, résumé, échéances du calendrier, export", () => {
    const e = engin("1792LR01");
    const vid = actionsDuPlan(planDeLEngin(e)).find((a) => IDS_VIDANGE.has(a.id));
    const autre = actionsDuPlan(planDeLEngin(e)).find((a) => !a.routine && a.km === 20000);
    const p = planAvecEtats(e, { faits: { [autre.id]: { date: "2026-12-01", compteur: 70000 } }, vidanges: [{ ms: NOW - 5 * J, valeur: 83000 }],
      compteur: { valeur: 89500 }, moyenne: 200, site: "Tongon" }, NOW);
    expect(p.compte.retard + p.compte.semaine).toBeGreaterThan(0);
    expect(resumeEngin(p).pire).toBe("semaine");
    const ech = echeancesPlan(p, 60);
    expect(ech.some((x) => x.action === autre.id)).toBe(true);
    expect(ech.some((x) => x.action === vid.id)).toBe(false);
    // le fichier n'est pas modifié par le calcul
    expect(planDeLEngin(e).sections[0].systemes[0].points[0].etats).toBeUndefined();
    const l = lignesExportPlan(p);
    expect(l[0][0]).toMatch(/1792LR01/);
    expect(texteIntervalle({ km: 10000, jours: 365 })).toBe("10 000 km ou 1 an");
    expect(texteEtat({ statut: "a_noter" })).toMatch(/Jamais/);
  });

  it("noter un travail : date, compteur, travaux du plan", () => {
    const ids = new Set(["a", "b"]);
    expect(controlerFait({ date: "2026-12-24", compteur: 1000, actions: ["a"] }, { aujourdhui: "2026-12-24", idsPermis: ids })).toBe("");
    expect(controlerFait({ date: "2026-12-25", actions: ["a"] }, { aujourdhui: "2026-12-24", idsPermis: ids })).toMatch(/futur/);
    expect(controlerFait({ date: "2026-12-24", actions: ["z"] }, { aujourdhui: "2026-12-24", idsPermis: ids })).toMatch(/plan/);
    expect(controlerFait({ date: "2026-12-24", actions: [] }, { aujourdhui: "2026-12-24", idsPermis: ids })).toMatch(/au moins/);
    expect(controlerFait({ date: "2026-12-24", compteur: -3, actions: ["a"] }, { aujourdhui: "2026-12-24", idsPermis: ids })).toMatch(/Compteur/);
  });

  it("le fichier ne contient aucun nom de personnel", () => {
    const t = JSON.stringify(DONNEES_PLAN);
    for (const n of ["SOULAMA", "TRAORE", "KAMARA", "YTE", "SEKA", "TANO", "OUATTARA", "ANKRA"]) expect(t.includes(n)).toBe(false);
    expect(ficheDuPlan(engin("20LB01"))?.n).toBe(53);
  });
});
