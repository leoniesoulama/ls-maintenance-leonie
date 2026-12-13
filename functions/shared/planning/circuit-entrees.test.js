import { describe, it, expect } from "vitest";
import {
  peutFaireEntree, peutAgirEntree, statutApresEntree, statutApresValidation, friseEntree, groupeEntree, compteursEntrees,
  statutEntree, retourApresRefus,
} from "./circuit-entrees.js";

const cfgOps = {
  superviseurs: [{ uid: "s1", nom: "CAMARA MAMADOU", sites: ["PFO-Bouna"] }],
  coordinateurs: [{ uid: "c1", nom: "TRAORE IBRAHIMA" }],
  responsables: [{ uid: "r1", nom: "KAMARA JAMES IBRAHIM" }],
  dispatcheurs: [{ uid: "d1", nom: "MPAYOULOU", sites: ["Tongon"] }],
};
const cfgPlanning = { gestionnaires: [] };
const ctx = { cfgOps, cfgPlanning };
const sup = { uid: "s1", nom: "CAMARA MAMADOU" };
const coord = { uid: "c1", nom: "TRAORE IBRAHIMA" };
const rh = { uid: "y1", nom: "YTE FATIMAH KPILE" };
const dg = { uid: "dg", nom: "SOULAMA LEONIE", c: "DG" };
const chauffeur = { uid: "x", nom: "COULIBALY ZIE" };

describe("circuit des entrées sur site", () => {
  it("droits de faire l'entrée", () => {
    expect(peutFaireEntree(sup, ctx)).toBe(true);
    expect(peutFaireEntree(coord, ctx)).toBe(true);
    expect(peutFaireEntree(rh, ctx)).toBe(true);
    expect(peutFaireEntree(dg, ctx)).toBe(true);
    expect(peutFaireEntree(chauffeur, ctx)).toBe(false);
    expect(peutFaireEntree({ uid: "d1", nom: "MPAYOULOU" }, { ...ctx, site: "Tongon" })).toBe(true);
    expect(peutFaireEntree({ uid: "d1", nom: "MPAYOULOU" }, { ...ctx, site: "Nassian" })).toBe(false);
  });
  it("superviseur → coordinateur → RH", () => {
    const a = statutApresEntree(sup, ctx);
    expect(a.statut).toBe("attente_coordinateur");
    const d = { id: "e1", site: "PFO-Bouna", statut: a.statut, entreePar: sup, validations: a.validations };
    expect(peutAgirEntree(sup, d, ctx)).toBe(false); // jamais sa propre entrée
    expect(peutAgirEntree(rh, d, ctx)).toBe(false); // pas encore son tour
    expect(peutAgirEntree(coord, d, ctx)).toBe(true);
    expect(peutAgirEntree(dg, d, ctx)).toBe(true); // la Direction supplée
    expect(groupeEntree(d, coord, ctx)).toBe(1);
    expect(groupeEntree(d, sup, ctx)).toBe(2);
    const d2 = { ...d, statut: statutApresValidation(d), validations: [{ etape: "coordinateur", par: coord }] };
    expect(d2.statut).toBe("attente_rh");
    expect(peutAgirEntree(coord, d2, ctx)).toBe(false);
    expect(peutAgirEntree(rh, d2, ctx)).toBe(true);
    expect(statutApresValidation(d2)).toBe("validee");
    const f = friseEntree(d2, { cfgOps, gestionnairesRh: ["YTE FATIMAH KPILE"] });
    expect(f.map((e) => e.etat)).toEqual(["fait", "fait", "encours"]);
    expect(f[2].titre).toBe("RH – YTE FATIMAH KPILE");
  });
  it("entrée faite par le coordinateur ou la RH", () => {
    expect(statutApresEntree(coord, ctx).statut).toBe("attente_rh");
    expect(statutApresEntree(rh, ctx).statut).toBe("validee");
  });
  it("demande venue du pointage : un superviseur fait l'entrée", () => {
    const d = { id: "e2", site: "Tongon", statut: "attente" };
    expect(statutEntree(d)).toBe("demandee");
    expect(peutAgirEntree(sup, d, ctx)).toBe(true);
    expect(peutAgirEntree(chauffeur, d, ctx)).toBe(false);
  });
  it("refus : la fiche revient au site d'avant seulement si elle n'a pas changé", () => {
    const d = { id: "e3", avant: { site: "Tongon", entree: { site: "Tongon" } } };
    expect(retourApresRefus({ entree: { demande: "e3" } }, d)).toEqual({ site: "Tongon", entree: { site: "Tongon" } });
    expect(retourApresRefus({ entree: { demande: "autre" } }, d)).toBeNull();
  });
  it("compteurs disjoints", () => {
    const liste = [
      { id: 1, statut: "attente_coordinateur", entreePar: sup }, { id: 2, statut: "attente_rh", entreePar: sup },
      { id: 3, statut: "validee" }, { id: 4, statut: "refusee" }, { id: 5, statut: "demandee", site: "Tongon" },
    ];
    expect(compteursEntrees(liste, coord, ctx)).toEqual({ moi: 2, demandee: 1, encours: 2, validee: 1, refusee: 1 });
  });
});
