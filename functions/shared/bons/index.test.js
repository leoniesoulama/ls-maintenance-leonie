import { describe, it, expect } from "vitest";
import { bonsDeJournee, libelleBon, niveauBon, texteDecompte, alertesDues, sitesBons, peutRemettreBon, compteBons, diffBons } from "./index.js";

const J = 86400000;
const j = (o = {}) => ({ date: "2026-12-13", site: "Tongon", etat: "validee", situation: "en_fonction_camion", service: "jour", details: { vehicule: "AA-721-FZ01" }, ...o });

describe("Bons de travail (logique)", () => {
  it("un bon par véhicule, date et service ; changement de camion = deux bons", () => {
    expect(bonsDeJournee(j())).toMatchObject([{ cle: "AA721FZ01_2026-12-13_jour", plaque: "AA-721-FZ01", date: "2026-12-13", service: "jour", site: "Tongon" }]);
    expect(libelleBon(bonsDeJournee(j({ service: "nuit" }))[0])).toBe("AA-721-FZ01 · 13/12/2026 · Nuit");
    expect(bonsDeJournee(j({ soir: { changement: { vehicule: "6390WWCI01" } } }))).toHaveLength(2);
    expect(bonsDeJournee(j({ etat: "declaree" }))).toEqual([]);
    expect(bonsDeJournee(j({ situation: "repos" }))).toEqual([]);
    expect(diffBons(j(), { ...j(), etat: "retournee" })).toMatchObject({ ajouter: [], retirer: ["AA721FZ01_2026-12-13_jour"] });
  });
  it("décompte depuis la confirmation : 7 jours urgent, 8 jours Direction ; alertes une seule fois", () => {
    const T = 100 * J;
    const b = { statut: "attendu", confirmeLe: T };
    expect(niveauBon(b, T + 6 * J)).toBe("normal");
    expect(texteDecompte(b, T + 2 * J)).toBe("Jour 2 sur 7 : encore 5 jours avant l'alerte urgente");
    expect(niveauBon(b, T + 7 * J)).toBe("urgent");
    expect(niveauBon(b, T + 8 * J)).toBe("direction");
    expect(alertesDues(b, T + 8 * J)).toEqual(["J7", "J8"]);
    expect(alertesDues({ ...b, alertes: { J7: 1 } }, T + 8 * J)).toEqual(["J8"]);
    expect(alertesDues({ ...b, statut: "remis" }, T + 9 * J)).toEqual([]);
    expect(compteBons([b, { ...b, statut: "remis" }], T + 8 * J)).toMatchObject({ attendus: 1, remis: 1, retard: 1 });
  });
  it("droits : finance tout ; superviseur ses sites ; remise par un superviseur, jamais par la finance seule", () => {
    const cfg = { superviseurs: [{ uid: "s", sites: ["Tongon"] }] };
    expect(sitesBons({ uid: "r", roleCaisse: "RAF" }, cfg)).toBeNull();
    expect(sitesBons({ uid: "s", roleCaisse: "SUP" }, cfg)).toEqual(["Tongon"]);
    expect(peutRemettreBon({ uid: "s" }, { site: "Tongon" }, cfg)).toBe(true);
    expect(peutRemettreBon({ uid: "r", roleCaisse: "RAF" }, { site: "Tongon" }, cfg)).toBe(false);
  });
});

describe("Bons : règle du soir (journées du 16/12/2026)", () => {
  const s = (journee, o = {}) => j({ date: "2026-12-16", etat: "declaree", soir: { etat: "declaree", journee, declaration: { recuLe: 5 } }, ...o });
  it("le bon naît de la confirmation du chauffeur, grisé si la journée n'est pas complète", async () => {
    const { syntheseEtats } = await import("./index.js");
    expect(bonsDeJournee(j({ date: "2026-12-16", soir: { etat: "declaree" } }))).toEqual([]);
    expect(bonsDeJournee(s({ complete: true }))[0]).toMatchObject({ produit: true, depuis: 5 });
    expect(bonsDeJournee(s({ complete: false, panne: true, reponse: "panne", motif: "Moteur" }))[0]).toMatchObject({ produit: false, motif: "Panne : Moteur", panne: true });
    expect(bonsDeJournee(s({ complete: true }, { etat: "retournee" }))).toEqual([]);
    expect(syntheseEtats(["a", "b"], { a: { produit: false, motif: "Panne : Moteur" }, b: { produit: true } }).produit).toBe(true);
    expect(syntheseEtats(["a"], { a: { produit: false, motif: "Panne : Moteur", panne: true } })).toEqual({ produit: false, motif: "Panne : Moteur", panne: true });
    expect(syntheseEtats(["ancien"], {}).produit).toBe(true);
  });
});

describe("Tongon : retenue de 5 000 F après 10 jours sans bon (17/12/2026)", async () => {
  const { messageRetenueFinance, messageRetenueChauffeur } = await import("./index.js");
  const J = 864e5;
  const T = Date.UTC(2026, 11, 18, 20);
  it("J10 seulement à Tongon, à partir du 18/12/2026, une seule fois", () => {
    const b = { statut: "attendu", confirmeLe: T, site: "Tongon", date: "2026-12-18", plaque: "AA-635-JV01", service: "jour", chauffeurs: ["KONE ALI"], alertes: { J7: 1, J8: 1 } };
    expect(alertesDues(b, T + 9 * J)).toEqual([]);
    expect(alertesDues(b, T + 10 * J)).toEqual(["J10"]);
    expect(alertesDues({ ...b, alertes: { J7: 1, J8: 1, J10: 1 } }, T + 11 * J)).toEqual([]);
    expect(alertesDues({ ...b, site: "PFO Soubré" }, T + 10 * J)).toEqual([]);
    expect(alertesDues({ ...b, date: "2026-12-17" }, T + 10 * J)).toEqual([]);
    expect(texteDecompte(b, T + 10 * J)).toMatch(/retenue de 5 000 F/);
    expect(messageRetenueFinance([b]).corps).toMatch(/Retrancher 5 000 F.*KONE ALI \(AA-635-JV01 · 18\/12\/2026 · Jour\)/);
    expect(messageRetenueChauffeur(b).corps).toMatch(/AA-635-JV01 le 18\/12\/2026.*5 000 F vont vous être retranchés/);
  });
});
