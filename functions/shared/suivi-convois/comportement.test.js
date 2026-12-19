import { describe, it, expect } from "vitest";
import {
  nettoyerMission, nettoyerEvenement, controlerEvenement, versMs, etatVehicule, contenuReleve, rapportMission, syntheseComportement,
  appreciationMinimale, controlerComportement, nettoyerComportement, resumeComportement,
} from "./index.js";

const mission = {
  id: "m1", ref: "SC-2612-002", statut: "en_cours", agent: { uid: "a1", nom: "AGENT SUIVI" },
  ...nettoyerMission({
    client: "Client minier", objet: "Transfert", depart: "Korhogo", departPrevu: "2026-12-19T06:00", chefConvoi: "CHEF", agent: { uid: "a1", nom: "AGENT SUIVI" },
    vehicules: [{ id: "v1", plaque: "AA-111-PC01", chauffeur: "CHAUFFEUR UN", equipage: ["AIDE UN"], etapes: [{ id: "e1", destination: "Tongon", items: [{ id: "i1", designation: "Pelle", quantite: 1 }] }] }],
  }),
};
const tousOui = { ceinture: "oui", gilet: "oui", chaussures: "oui", casque: "oui" };
const evt = (id, x) => ({ id, mission: "m1", plaque: "AA-111-PC01", ...nettoyerEvenement({ mission: "m1", vehicule: "v1", ...x }), saisiLe: versMs(x.at) });

describe("Observation du chauffeur (caméras intérieures)", () => {
  it("l'appréciation ne peut pas être meilleure que ce qui est coché", () => {
    expect(appreciationMinimale({ epi: tousOui, risques: [] })).toBe("bon");
    expect(appreciationMinimale({ epi: { ...tousOui, gilet: "non" }, risques: [] })).toBe("ameliorer");
    expect(appreciationMinimale({ epi: { ...tousOui, ceinture: "non" }, risques: [] })).toBe("risque");
    expect(appreciationMinimale({ epi: tousOui, risques: ["cigarette"] })).toBe("ameliorer");
    expect(appreciationMinimale({ epi: tousOui, risques: ["telephone"] })).toBe("risque");
    expect(appreciationMinimale({ epi: tousOui, risques: ["manipulation"] })).toBe("risque");
    const c = nettoyerComportement({ conducteur: "CHAUFFEUR UN", epi: tousOui, risques: ["telephone"], appreciation: "bon" });
    expect(controlerComportement(c).join(" ")).toMatch(/ne peut pas être meilleure que « Comportement à risque »/);
  });

  it("contrôles : chauffeur, chaque ÉPI, mesure prise, précision de « autre »", () => {
    const ko = controlerComportement(nettoyerComportement({ epi: { ceinture: "oui" }, risques: ["autre"], appreciation: "ameliorer" }));
    expect(ko).toContain("Le chauffeur observé");
    expect(ko.join(" ")).toMatch(/gilet haute visibilité, chaussures de sécurité, casque à bord/);
    expect(ko).toContain("Préciser l'autre comportement");
    expect(ko.join(" ")).toMatch(/La mesure prise/);
    const danger = nettoyerComportement({ conducteur: "X", epi: tousOui, risques: ["fatigue"], appreciation: "danger", mesures: ["Rappel au prochain arrêt"] });
    expect(controlerComportement(danger).join(" ")).toMatch(/Danger immédiat : une mesure tout de suite/);
    expect(controlerComportement({ ...danger, mesures: ["Arrêt demandé"] })).toEqual([]);
    const bon = nettoyerComportement({ conducteur: "X", epi: { ...tousOui, casque: "nv" }, appreciation: "bon" });
    expect(controlerComportement(bon)).toEqual([]);
  });

  it("une observation ne change ni la position, ni le statut, ni le prochain point du véhicule", () => {
    const evts = [
      evt("d1", { etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi", prochainPoint: "2026-12-19T09:00" }),
      evt("o1", { type: "comportement", at: "2026-12-19T07:00", source: "camera_int", comportement: { conducteur: "CHAUFFEUR UN", epi: { ...tousOui, gilet: "non" }, risques: ["telephone"], appreciation: "risque", mesures: ["Chauffeur appelé"] }, faits: "Téléphone à l'oreille en roulant" }),
    ];
    const e = controlerEvenement(evts[1], { mission, evenements: evts, maintenant: versMs("2026-12-19T08:00") });
    expect(e).toEqual([]);
    const ev = etatVehicule(mission.vehicules[0], evts, versMs("2026-12-19T08:00"));
    expect(ev.statut).toBe("en_route");
    expect(ev.position.lieu).toBe("Korhogo");
    expect(ev.prochainPoint).toBe(versMs("2026-12-19T09:00"));
    expect(ev.derniereObservation.id).toBe("o1");
    expect(resumeComportement(ev.derniereObservation.comportement)).toBe("Comportement à risque — Téléphone en main en roulant, gilet haute visibilité : non");
    // Relève : chauffeur à surveiller ; rapport : bilan du comportement
    const r = contenuReleve({ missions: [mission], evenements: evts, alertes: [] }, versMs("2026-12-19T10:00"));
    expect(r.actions.some((a) => a.includes("chauffeur CHAUFFEUR UN à surveiller"))).toBe(true);
    const rap = rapportMission(mission, { evenements: evts }, versMs("2026-12-19T10:00"));
    expect(rap.comportement[0]).toMatchObject({ conducteur: "CHAUFFEUR UN", total: 1, risque: 1, pire: "risque" });
  });

  it("bilan par chauffeur : le plus à risque d'abord, ÉPI et comportements comptés, observations annulées ignorées", () => {
    const obs = (id, at, conducteur, c, annule) => ({ ...evt(id, { type: "comportement", at, source: "camera_int", comportement: { conducteur, epi: tousOui, mesures: ["Chauffeur appelé"], ...c } }), ...(annule ? { annule: { motif: "erreur" } } : {}) });
    const s = syntheseComportement([
      obs("a", "2026-12-19T07:00", "CHAUFFEUR UN", { appreciation: "bon" }),
      obs("b", "2026-12-19T08:00", "Chauffeur Un", { appreciation: "ameliorer", risques: ["cigarette"], epi: { ...tousOui, gilet: "non" } }),
      obs("c", "2026-12-19T09:00", "AIDE UN", { appreciation: "danger", risques: ["fatigue"], mesures: ["Arrêt demandé"] }),
      obs("d", "2026-12-19T09:30", "AIDE UN", { appreciation: "danger", risques: ["fatigue"] }, true),
    ], [mission]);
    expect(s.map((x) => x.conducteur)).toEqual(["AIDE UN", "CHAUFFEUR UN"]);
    expect(s[0]).toMatchObject({ total: 1, danger: 1, pire: "danger" });
    expect(s[1]).toMatchObject({ total: 2, bon: 1, ameliorer: 1, pire: "ameliorer" });
    expect(s[1].epi).toEqual({ "Gilet haute visibilité": 1 });
    expect(s[1].risques).toEqual({ "Cigarette dans la cabine": 1 });
  });
});

describe("bilan d'une personne pour son dossier RH", () => {
  it("rassemble les observations sous ses différents noms, sans les annulées", async () => {
    const { comportementPersonne } = await import("./index.js");
    const e = (id, nom, appreciation, at, extra = {}) => ({ id, type: "comportement", mission: "m1", plaque: "AA-1", at, comportement: { conducteur: nom, appreciation, epi: { ceinture: "non" }, risques: [] }, ...extra });
    const b = comportementPersonne([e("1", "KONATE OUMAR", "risque", 2), e("2", "Oumar Konaté", "bon", 3), e("3", "KONATE OUMAR", "danger", 4, { annule: {} }), e("4", "AUTRE", "danger", 5)],
      [{ id: "m1", ref: "SC-2612-001" }], ["OUMAR KONATE"]);
    expect(b).toMatchObject({ total: 2, risque: 1, bon: 1, danger: 0, pire: "risque" });
    expect(b.observations.map((o) => o.id)).toEqual(["2", "1"]);
    expect(b.observations[0].ref).toBe("SC-2612-001");
    expect(comportementPersonne([], [], ["X"])).toBeNull();
  });
});
