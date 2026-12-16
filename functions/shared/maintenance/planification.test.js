import { describe, it, expect } from "vitest";
import { kmDeLaJournee, relevesDuPointage, moyenneJournaliere, planEngin, planification, kilometresEngin, relevesDesSaisies } from "./planification.js";

const J = 86400000;
const maintenant = Date.parse("2026-12-16T12:00:00Z");
const jour = (date, depart, fin, x = {}) => ({ date, nom: "CHAUFFEUR A", situation: "en_fonction_camion", etat: "validee",
  details: { vehicule: "AA-1", compteur: depart, unite: "km" }, soir: { compteurFin: fin }, ...x });

describe("kilomètres du pointage", () => {
  it("compte départ → fin, et le changement de camion en deux parties", () => {
    expect(kmDeLaJournee(jour("2026-12-10", 1000, 1150))).toEqual([expect.objectContaining({ cle: "AA1", km: 150 })]);
    const ch = kmDeLaJournee(jour("2026-12-10", 1000, 5300, { soir: { compteurFin: 5300, changement: { vehicule: "BB-2", compteurRemise: 1080, compteurPrise: 5200 } } }));
    expect(ch.map((x) => [x.cle, x.km])).toEqual([["AA1", 80], ["BB2", 100]]);
    expect(kmDeLaJournee(jour("2026-12-10", 1000, 1150, { etat: "retournee" }))).toEqual([]);
    expect(kmDeLaJournee(jour("2026-12-10", 1000, 9000))).toEqual([]); // saut impossible
  });
  it("moyenne journalière sur 30 jours, sans les relevés faux", () => {
    const jours = [jour("2026-12-01", 1000, 1200), jour("2026-12-05", 1800, 2000), jour("2026-12-10", 99999, 100000), jour("2026-12-11", 3000, 3200)];
    const rel = relevesDuPointage(jours);
    const m = moyenneJournaliere(rel, { maintenant });
    expect(m.moyenne).toBe(220); // 1000 → 3200 en 10 jours
    expect(moyenneJournaliere(rel.slice(0, 1), { maintenant })).toBeNull();
  });
  it("planifie la vidange d'après la moyenne", () => {
    const rel = relevesDuPointage([jour("2026-12-06", 18000, 18100), jour("2026-12-16", 19900, 20000)]);
    const p = planEngin({ engin: { id: "AA-1", compteur: "km" }, releves: rel, vidanges: [{ ms: maintenant - 60 * J, valeur: 12000 }], maintenant });
    // moyenne (20000-18000)/10 = 200 ; prochaine à 22000 ; reste 2000 → 10 jours
    expect(p.moyenne.moyenne).toBe(200);
    expect(p.entretiens[0]).toMatchObject({ prochain: 22000, reste: 2000, joursRestants: 10, datePrevue: "2026-12-26", statut: "mois" });
    const retard = planEngin({ engin: { id: "AA-1", compteur: "km" }, releves: rel, vidanges: [{ ms: maintenant - 90 * J, valeur: 9000 }], maintenant });
    expect(retard.statut).toBe("retard");
    const sans = planEngin({ engin: { id: "AA-1", compteur: "km" }, releves: rel, vidanges: [], maintenant });
    expect(sans.entretiens[0].manque).toMatch(/Aucune vidange/);
  });
  it("planification du parc triée par urgence, alias compris ; saisies de la Maintenance", () => {
    const rel = [...relevesDuPointage([jour("2026-12-06", 18000, 18100), jour("2026-12-16", 19900, 20000)]),
      ...relevesDesSaisies([{ camion: "WW 9", ts: "2026-12-14T10:00:00Z", heures: 5000 }, { camion: "WW 9", ts: "2026-12-04T10:00:00Z", heures: 4900 }])];
    const plan = planification({ engins: [{ id: "PE-1", alias: ["WW-9"], compteur: "h" }, { id: "AA-1", compteur: "km" }, { id: "ATT", compteur: null }],
      releves: rel, vidanges: [{ cle: "AA1", ms: maintenant - 90 * J, valeur: 9000 }, { cle: "WW9", ms: maintenant - 30 * J, valeur: 4800 }], maintenant });
    expect(plan.map((p) => p.engin.id)).toEqual(["AA-1", "PE-1"]);
    expect(plan[1].moyenne.moyenne).toBe(10);
    expect(plan[1].entretiens[0]).toMatchObject({ prochain: 5050, reste: 50, joursRestants: 5, statut: "semaine" });
  });
  it("totalise les kilomètres par mois et par chauffeur", () => {
    const lignes = [jour("2026-11-30", 900, 1000), jour("2026-12-01", 1000, 1200), jour("2026-12-02", 1200, 1250, { nom: "CHAUFFEUR B" })].flatMap(kmDeLaJournee);
    const k = kilometresEngin(lignes);
    expect(k.total).toBe(350);
    expect(k.parMois).toEqual([{ mois: "2026-12", km: 250 }, { mois: "2026-11", km: 100 }]);
    expect(k.parChauffeur[0]).toEqual({ nom: "CHAUFFEUR A", km: 300, jours: 2 });
  });
});
