import { describe, it, expect } from "vitest";
import { instantaneSites, nettoyerReponse, sansReponse, comparerSite, fusionnerInstantanes, sitesDeLInvite, messageControle, lignesExportComparatif } from "./index.js";

// Contrôle des sites (Mme SOULAMA, 17/12/2026)
const inst = instantaneSites({
  personnes: [
    { nom: "KONE MOUSSA", fonction: "Chauffeur", site: "Tongon", travail: true, situation: "en_fonction_camion", libelleSituation: "Avec camion", vehicule: "AA-1", etat: "confirme" },
    { nom: "YAO PAUL", fonction: "Chauffeur", site: "Tongon", travail: false, situation: "repos", libelleSituation: "Repos" },
  ],
  vehicules: [
    { nom: "AA-100-XX01", site: "Tongon", etat: "travail", type: "Camion", preuves: ["Pointé par KONE MOUSSA"] },
    { nom: "AA-200-XX01", site: "Tongon", etat: "immobilise", type: "Camion", preuves: ["Immobilisé sur le site"], cause: "Moteur" },
  ],
  affectations: [
    { type: "personne", nom: "MOUSSA KONE", contexte: "Tongon", poste: "Chauffeur" },
    { type: "personne", nom: "DIABY ALI", contexte: "Tongon", poste: "Chauffeur" },
    { type: "vehicule", nom: "AA-300-XX01", contexte: "Tongon" },
    { type: "personne", nom: "SANS SITE", contexte: "Hors site" },
  ],
  planning: [{ nom: "TOURE AWA", site: "Siège LS", poste: "Assistante" }, { nom: "RETIRE X", site: "Tongon", retire: true }],
  parc: [{ immat: "AA-400-XX01", site: "Tongon", etat: "operationnel" }],
});

describe("contrôle des sites", () => {
  it("photographie chaque site : personnel et camions, sans doublon (noms dans le désordre), sans Hors site", () => {
    expect(Object.keys(inst)).toEqual(["Siège LS", "Tongon"]);
    const t = inst.Tongon;
    expect(t.personnes.map((p) => p.nom)).toEqual(["KONE MOUSSA", "YAO PAUL", "DIABY ALI"]);
    expect(t.personnes[0].app).toMatchObject({ pointe: true, etat: "travail", affecte: true });
    expect(t.personnes[1].app.etat).toBe("repos");
    expect(t.personnes[2].app).toMatchObject({ pointe: false, affecte: true });
    expect(t.vehicules.map((v) => [v.nom, v.app.present, v.app.etat])).toEqual([
      ["AA-100-XX01", true, "travail"], ["AA-200-XX01", true, "panne"], ["AA-300-XX01", false, ""], ["AA-400-XX01", false, ""]]);
  });
  it("une réponse couvre toutes les lignes ; présent exige un état", () => {
    const r = nettoyerReponse(inst.Tongon, { personnes: { [inst.Tongon.personnes[0].cle]: { p: "oui", e: "travail" }, inconnu: { p: "oui" } } });
    expect(Object.keys(r.personnes)).toHaveLength(1);
    expect(sansReponse(inst.Tongon, r)).toHaveLength(6);
    const r2 = nettoyerReponse(inst.Tongon, { personnes: { [inst.Tongon.personnes[0].cle]: { p: "oui" } } });
    expect(sansReponse(inst.Tongon, r2).map((x) => x.nom)).toContain("KONE MOUSSA");
  });
  it("comparatif : accords, écarts, désaccords entre répondants, ajouts", () => {
    const [p1, p2, p3] = inst.Tongon.personnes;
    const [v1, v2, v3, v4] = inst.Tongon.vehicules;
    const rep = (uid, nom, x) => ({ uid, nom, qui: "superviseur", ...nettoyerReponse(inst.Tongon, x) });
    const A = rep("a", "STONE", {
      personnes: { [p1.cle]: { p: "oui", e: "travail" }, [p2.cle]: { p: "oui", e: "travail" }, [p3.cle]: { p: "non" } },
      vehicules: { [v1.cle]: { p: "oui", e: "travail" }, [v2.cle]: { p: "oui", e: "panne" }, [v3.cle]: { p: "oui", e: "travail" }, [v4.cle]: { p: "nsp" } },
      ajoutsPersonnes: [{ nom: "NOUVEAU CHAUFFEUR", e: "travail" }], ajoutsVehicules: [{ nom: "AB-999-ZZ01", e: "panne" }],
    });
    const B = rep("b", "JAMES", { personnes: { [p1.cle]: { p: "non" } } });
    const c = comparerSite(inst.Tongon, [A, B]);
    const par = (s, nom) => c[s].lignes.find((l) => l.nom === nom);
    expect(par("personnes", "KONE MOUSSA").statut).toBe("ecart");
    expect(par("personnes", "KONE MOUSSA").ecarts.join(" ")).toMatch(/absent\(e\) selon JAMES.*Réponses différentes/);
    expect(par("personnes", "YAO PAUL").ecarts[0]).toMatch(/État : application « en repos », STONE « au travail »/);
    expect(par("personnes", "DIABY ALI").ecarts[0]).toMatch(/affecté\(e\) au site/);
    expect(par("personnes", "NOUVEAU CHAUFFEUR")).toMatchObject({ ajout: true, statut: "ecart" });
    expect(par("vehicules", "AA-100-XX01").statut).toBe("accord");
    expect(par("vehicules", "AA-200-XX01").statut).toBe("accord");
    expect(par("vehicules", "AA-300-XX01").ecarts[0]).toMatch(/aucune preuve/);
    expect(par("vehicules", "AA-400-XX01").statut).toBe("accord");
    expect(par("vehicules", "AB-999-ZZ01").ajout).toBe(true);
    expect(c.personnes.ecarts).toBe(4);
    expect(lignesExportComparatif({ Tongon: c }).length).toBe(1 + c.personnes.total + c.vehicules.total);
  });
  it("comparatif avec les données fraîches : l'état actuel de l'application l'emporte", () => {
    const frais = instantaneSites({ personnes: [{ nom: "DIABY ALI", site: "Tongon", travail: true, situation: "en_fonction_camion" }] }).Tongon;
    const f = fusionnerInstantanes(inst.Tongon, frais);
    expect(f.personnes.find((p) => p.nom === "DIABY ALI").app.pointe).toBe(true);
    expect(f.personnes.find((p) => p.nom === "KONE MOUSSA").app.pointe).toBe(false);
  });
  it("sites proposés et message", () => {
    expect(sitesDeLInvite({ uid: "s", cfgPointage: { validateursSites: { Tongon: [{ uid: "s" }], "*": [{ uid: "s" }] } }, siteDuJour: "PFO Soubré" }).sort()).toEqual(["PFO Soubré", "Tongon"]);
    expect(sitesDeLInvite({ uid: "s", cfgOps: { superviseurs: [{ uid: "s", sites: ["Tongon", "Gabiadji"] }] } })).toEqual(["Tongon", "Gabiadji"]);
    expect(messageControle({ sites: [] }).corps).toMatch(/tous les sites/);
    expect(messageControle({ sites: ["Tongon"], relance: true }).titre).toMatch(/RAPPEL URGENT/);
  });
});
