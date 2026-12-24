import { describe, it, expect } from "vitest";
import { litresDe, gradeDe, articlesDeLAction, besoinsPreventif, demandeDepuisBesoins, dansHorizon } from "./besoins-preventif.js";
import { planDeLEngin, actionsDuPlan, IDS_VIDANGE } from "./plan-preventif.js";

const HOWO = { id: "AA-100-ZZ01", famille: "BENNE", marque: "SINOTRUCK HOWO 8X4 371", compteur: "km" };
const getEngin = (id) => (id === HOWO.id ? HOWO : null);

describe("besoins à acheter du préventif (v577)", () => {
  it("lit litres et grade du plan", () => {
    expect(litresDe("HOWO 371 : 23 L, 15W40 API CH-4")).toBe(23);
    expect(litresDe("Huile aux normes Renault RLD-2, environ 34-36 L.")).toBe(36);
    expect(litresDe("DTI 11, 10,8 L")).toBe(null);
    expect(gradeDe("HOWO 371 : 23 L, 15W40 API")).toBe("15W40");
  });

  it("vidange = huile moteur + filtre ; contrôle = rien", () => {
    const plan = planDeLEngin(HOWO);
    const actions = actionsDuPlan(plan);
    const vid = actions.find((a) => IDS_VIDANGE.has(a.id));
    const art = articlesDeLAction(plan, vid);
    expect(art.map((a) => a.designation)).toEqual(["Huile moteur 15W40", "Filtre à huile"]);
    expect(art[0]).toMatchObject({ unite: "litre", qte: 23 });
    const controle = actions.find((a) => a.routine);
    expect(articlesDeLAction(plan, controle)).toEqual([]);
  });

  it("horizon : le retard toujours, « à compléter » jamais", () => {
    expect(dansHorizon({ periode: "retard", j: 0 }, 7)).toBe(true);
    expect(dansHorizon({ periode: "mois", j: 20 }, 7)).toBe(false);
    expect(dansHorizon({ periode: "mois", j: 20 }, 30)).toBe(true);
    expect(dansHorizon({ periode: "a_completer" }, 60)).toBe(false);
  });

  it("compare au stock du site : seul ce qui manque est à acheter", () => {
    const taches = [
      { cle: "vidange-AA-100-ZZ01", type: "vidange", engin: HOWO.id, site: "Tongon", periode: "retard", j: 0 },
      { cle: "vt-AA-100-ZZ01", type: "vt", engin: HOWO.id, site: "Tongon", periode: "semaine", j: 3 },
    ];
    const stock = [
      { part: "Huile moteur 15W40", quantity: 10, site: "Tongon" },
      { part: "Filtre à huile HOWO", quantity: 4, site: "Tongon" },
      { part: "Huile moteur 15W40", quantity: 200, site: "PFO Soubré" },
    ];
    const r = besoinsPreventif({ taches, getEngin, stock, jours: 30 });
    const huile = r.lignes.find((l) => l.designation.startsWith("Huile moteur"));
    expect(huile).toMatchObject({ site: "Tongon", qte: 23, enStock: 10, aAcheter: 13 });
    const filtre = r.lignes.find((l) => l.designation === "Filtre à huile");
    expect(filtre).toMatchObject({ enStock: 1, aAcheter: 0 });
    // la visite technique ne s'achète pas
    expect(r.lignes.some((l) => /visite/i.test(l.designation))).toBe(false);
    const d = demandeDepuisBesoins(r.lignes, { site: "Tongon", jours: 30 });
    expect(d).toMatchObject({ site: "Tongon", immat: HOWO.id, origine: "preventif", motifSansTicket: "preventif", urgence: "urgente" });
    expect(d.lignes).toHaveLength(1);
    expect(d.lignes[0]).toMatchObject({ famille: "lubrifiants", unite: "litre", qte: 13 });
  });
});
