import { describe, it, expect } from "vitest";
import { estServiceMaintenance, indexSaisies, cleSaisie, regleMaintenance, blocageMaintenance } from "./maintenance.js";
import { calculerRations } from "./index.js";
import { presenceNourriture, explicationPresence } from "./presence.js";

const droit = { sorte: "droit", montant: 5000, raison: "En fonction" };
const jour = (x = {}) => ({ id: "j1", date: "2026-12-28", cle: "n:DIANDA DAOUDA", nom: "DIANDA DAOUDA", fonction: "MECANICIEN", site: "Tongon",
  situation: "sans_camion", etat: "validee", soir: { etat: "declaree" }, ...x });

describe("Service Maintenance : qui est concerné", () => {
  it("mécaniciens, aides, soudeurs, pneumaticiens, graisseurs : oui ; encadrement et coursier : non", () => {
    expect(estServiceMaintenance({ fonction: "MECANICIEN" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "AIDE MAINTENANCIER" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "Soudeur" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "AIDE-PNEUMATICIEN" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "GRAISSEUR" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "ELECTROMECANICIEN" })).toBe(true);
    expect(estServiceMaintenance({ fonction: "RESPONSABLE MAINTENANCE ET PARC", categorie: "MAINTENANCE" })).toBe(false);
    expect(estServiceMaintenance({ fonction: "ASSISTANT MAINTENANCE ET PARC", categorie: "MAINTENANCE" })).toBe(false);
    expect(estServiceMaintenance({ fonction: "SUPERVISEUR MAINTENANCE" })).toBe(false);
    expect(estServiceMaintenance({ fonction: "COURSIER MAINTENANCIER", categorie: "MAINTENANCE" })).toBe(false);
    expect(estServiceMaintenance({ fonction: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" })).toBe(false);
  });
});

describe("Index des saisies de la journée", () => {
  it("compte les saisies, les pneus et les actions de la Maintenance, noms dans le désordre et sans le rôle", () => {
    const m = indexSaisies({
      entries: [{ maintenancier: "DIANDA DAOUDA (Mécanicien)", date: "2026-12-28" }, { maintenancier: "DAOUDA DIANDA", date: "2026-12-28" }, { maintenancier: "DIANDA DAOUDA", date: "2026-12-28", doublon_de: "x" }],
      pneus: [{ saisiPar: "NANAN ADAMA", date: "2026-12-28" }],
      actions: [{ nom: "SANOGO GAOUSSOU", date: "2026-12-28", service: "maintenance" }, { nom: "DEMBELE KALILOU", date: "2026-12-28", service: "caisse" }],
    });
    expect(m.get(cleSaisie("DIANDA DAOUDA", "2026-12-28"))).toBe(2);
    expect(m.get(cleSaisie("NANAN ADAMA", "2026-12-28"))).toBe(1);
    expect(m.get(cleSaisie("SANOGO GAOUSSOU", "2026-12-28"))).toBe(1);
    expect(m.get(cleSaisie("DEMBELE KALILOU", "2026-12-28"))).toBeUndefined();
  });
});

describe("Règle de la ration du service Maintenance", () => {
  const auj = "2026-12-30";
  it("matin, soir et au moins une saisie : ration gardée", () => {
    const r = regleMaintenance(jour(), droit, { saisies: 2, aujourdhui: auj });
    expect(r.sorte).toBe("droit");
    expect(r.montant).toBe(5000);
    expect(r.raison).toMatch(/2 saisies/);
  });
  it("aucune saisie un jour passé : pas de ration", () => {
    const r = regleMaintenance(jour(), droit, { saisies: 0, aujourdhui: auj });
    expect(r.sorte).toBe("sans_droit");
    expect(r.raison).toMatch(/aucune donnée saisie/);
  });
  it("aucune saisie aujourd'hui : à confirmer (la journée n'est pas finie)", () => {
    expect(regleMaintenance(jour({ date: auj }), droit, { saisies: 0, aujourdhui: auj }).sorte).toBe("a_confirmer");
  });
  it("fin de journée pas pointée : à confirmer hier, plus de ration avant", () => {
    expect(regleMaintenance(jour({ date: "2026-12-29", soir: null }), droit, { saisies: 3, aujourdhui: auj }).sorte).toBe("a_confirmer");
    const r = regleMaintenance(jour({ date: "2026-12-28", soir: { etat: "non_renseignee" } }), droit, { saisies: 3, aujourdhui: auj });
    expect(r.sorte).toBe("sans_droit");
    expect(r.raison).toMatch(/fin de journée/);
  });
  it("repos, malade : pas concernés ; journées d'avant le 27/12 : pas concernées", () => {
    expect(regleMaintenance(jour({ situation: "repos" }), droit, { saisies: 0, aujourdhui: auj })).toBe(droit);
    expect(regleMaintenance(jour({ date: "2026-12-26", soir: null }), droit, { saisies: 0, aujourdhui: auj })).toBe(droit);
  });
});

describe("Calcul des rations du Pointage avec la règle", () => {
  it("un maintenancier sans saisie passe en « sans droit », un chauffeur n'est pas touché", () => {
    const jours = [jour(), jour({ id: "j2", cle: "n:KONE", nom: "KONE ADAMA", fonction: "CHAUFFEUR", situation: "en_fonction_camion", details: { vehicule: "AA-1" } })];
    const r = calculerRations(jours, { site: "Tongon", du: "2026-12-28", au: "2026-12-28", aujourdhui: "2026-12-30",
      maintenanceDe: (j) => (/MECANIC/.test(j.fonction) ? { saisies: 0 } : null) });
    expect(r.sansDroit.map((l) => l.nom)).toEqual(["DIANDA DAOUDA"]);
    expect(r.droits.map((l) => l.nom)).toEqual(["KONE ADAMA"]);
  });
});

describe("Caisse : ration refusée à un maintenancier sans saisie ou sans fin de journée", () => {
  it("blocage et explication", () => {
    expect(blocageMaintenance(jour(), { saisies: 0 })).toBe("saisie");
    expect(blocageMaintenance(jour({ soir: null }), { saisies: 4 })).toBe("soir");
    expect(blocageMaintenance(jour(), { saisies: 1 })).toBe("");
    const j = { ...jour(), maintenance: "saisie" };
    expect(presenceNourriture(j, ["Tongon"]).ok).toBe(false);
    expect(explicationPresence(j, j.date, ["Tongon"]).conseil).toMatch(/entrer lui-même ses travaux/);
  });
});
