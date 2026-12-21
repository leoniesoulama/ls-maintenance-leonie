import { describe, it, expect, beforeEach, vi } from "vitest";

const memoire = new Map();
globalThis.sessionStorage = { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, String(v)), removeItem: (k) => memoire.delete(k) };

const { demoActive, demarrerDemo, arreterDemo, simulerCommande, suivreJoursDemo, confirmerJourneeDemo, recommencerDemo } = await import("./demo.js");

describe("démonstration chauffeur", () => {
  beforeEach(() => { memoire.clear(); arreterDemo(); });

  it("simule les commandes sans jamais appeler le serveur, sauf les lectures permises", async () => {
    const serveur = vi.fn(async () => ({ releve: { valeur: 10 } }));
    expect(demoActive()).toBe(false);
    const s = demarrerDemo({ uid: "u1", nom: "N'DRI KONAN ERIC-LANDRY" });
    expect(demoActive()).toBe(true);
    expect(s.uid).toBe("demo-u1");
    expect(s.nom).toBe("CHAUFFEUR DÉMO ERIC-LANDRY");
    await simulerCommande("declarerSituation", { situation: "en_fonction_camion", site: "Tongon", vehicule: "aa-1", compteur: 100, unite: "km" }, serveur);
    await simulerCommande("demanderTransportTerrain", { montant: 5000, trajet: "Tongon → Abidjan" }, serveur);
    await simulerCommande("supprimerPointage", { id: "vrai" }, serveur);
    expect(serveur).not.toHaveBeenCalled();
    await simulerCommande("dernierCompteurPointage", { vehicule: "AA-1" }, serveur);
    expect(serveur).toHaveBeenCalledTimes(1);
    let jours = [];
    suivreJoursDemo((l) => { jours = l; });
    const auj = new Date().toISOString().slice(0, 10);
    expect(jours[0]).toMatchObject({ date: auj, etat: "declaree", details: { vehicule: "AA-1" } });
    await expect(simulerCommande("declarerSituation", { situation: "repos", site: "Tongon" }, serveur)).rejects.toThrow(/déjà pointé/);
    expect(confirmerJourneeDemo()).toBe(true);
    expect(jours[0].etat).toBe("validee");
    await simulerCommande("declarerFinDeJournee", { compteurFin: 180, journee: { reponse: "oui", complete: true } }, serveur);
    expect(jours[0].soir).toMatchObject({ etat: "declaree", compteurFin: 180 });
    const espace = await simulerCommande("monEspaceTerrain", {}, serveur);
    expect(espace.demandes[0]).toMatchObject({ num: "DEMO-001", total: 5000 });
    const j = await simulerCommande("joursTravaillesPersonne", {}, serveur);
    expect(j.total).toBeGreaterThan(0);
    recommencerDemo();
    expect(jours.find((x) => x.date === auj)).toBeUndefined();
    arreterDemo();
    expect(demoActive()).toBe(false);
  });
});
