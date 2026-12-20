import { describe, it, expect } from "vitest";
import { estAction, actionComptee, libelleAction, responsablesAttendus, activiteDuJour } from "./activite.js";

describe("actions comptées", () => {
  it("les lectures et commandes automatiques ne sont pas des actions", () => {
    expect(estAction("creerDemande")).toBe(true);
    expect(estAction("validerDemande")).toBe(true);
    expect(estAction("decisionPointage")).toBe(true);
    expect(estAction("listerBons")).toBe(false);
    expect(estAction("rapportQuotidien")).toBe(false);
    expect(estAction("prendreConnaissance")).toBe(false);
    expect(estAction("noterAide")).toBe(false);
    expect(estAction("deverrouillerModule")).toBe(false);
    expect(estAction("creerx")).toBe(false);
  });
  it("le pointage de la personne elle-même ne compte pas, le pointage assisté si", () => {
    expect(actionComptee({ type: "declarerSituation", uid: "a" })).toBe(false);
    expect(actionComptee({ type: "declarerSituation", uid: "a", pour: "u:a" })).toBe(false);
    expect(actionComptee({ type: "declarerSituation", uid: "a", pour: "n:KONE ALI" })).toBe(true);
  });
  it("libellés lisibles", () => {
    expect(libelleAction("creerDemande")).toBe("Création : demande");
    expect(libelleAction("annoncerCamionsSite")).toBe("Annonce : camions site");
    expect(libelleAction("saisie_panne")).toBe("Saisie Maintenance : panne");
  });
});

describe("responsables attendus et activité du jour", () => {
  const utilisateurs = [
    { uid: "dg", nom: "DIRECTRICE", roleCaisse: "DG" },
    { uid: "raf", nom: "TANO AXELLE", roleCaisse: "RAF" },
    { uid: "tech", nom: "BORIS ANOMA", roleCaisse: "TECH" },
    { uid: "sup", nom: "STONE PANA", roleCaisse: "SUP" },
    { uid: "hse", nom: "ANKRA YVES", roleCaisse: "SUP" },
    { uid: "ch", nom: "CHAUFFEUR UN", terrain: true },
    { uid: "rh", nom: "YTE FATIMAH KPILE", roleCaisse: "SUP" },
    { uid: "co", nom: "NAMORY TRAORE", roleCaisse: "COURSIER" },
    { uid: "off", nom: "ANCIEN", roleCaisse: "CAISSE", actif: false },
  ];
  const resp = responsablesAttendus({ utilisateurs, cfgOps: { superviseurs: [{ uid: "sup" }] }, noms: { hse: ["ANKRA YVES"], rh: ["YTE FATIMAH KPILE"] } });
  it("ni la Direction, ni les chauffeurs, ni les comptes désactivés", () => {
    expect(resp.map((r) => r.uid).sort()).toEqual(["co", "hse", "raf", "rh", "sup", "tech"]);
    expect(resp.find((r) => r.uid === "sup").services).toEqual(["operations"]);
  });
  it("services sans activité et responsables inactifs", () => {
    const a = activiteDuJour({
      date: "2026-12-21",
      actions: [
        { at: 1, uid: "raf", nom: "TANO AXELLE", type: "validerDemande", service: "caisse" },
        { at: 2, uid: "sup", nom: "STONE PANA", type: "declarerSituation", service: "pointage" }, // son propre pointage
        { at: 3, uid: "sup", nom: "STONE PANA", type: "listerBons", service: "operations" },
      ],
      saisies: [{ ts: "2026-12-21T09:00:00Z", maintenancier: "BORIS ANOMA (Resp. Maintenance)", type: "panne", camion: "1792LR01" }],
      indicateurs: { operations: [{ k: "convois", libelle: "Convois", valeur: 3 }] },
      responsables: resp,
    });
    expect(a.totaux.actions).toBe(2);
    const s = Object.fromEntries(a.services.map((x) => [x.k, x]));
    expect(s.caisse.inactif).toBe(false);
    expect(s.maintenance.actions).toBe(1);
    expect(s.operations.inactif).toBe(false); // 3 convois
    expect(s.operations.sansActivite.map((x) => x.nom)).toEqual(["STONE PANA"]);
    expect(s.hse.inactif).toBe(true);
    expect(a.inactifs.map((x) => x.uid).sort()).toEqual(["co", "hse", "rh", "sup"]);
    expect(a.actifs.map((x) => x.uid).sort()).toEqual(["raf", "tech"]);
    expect(a.points[0].texte).toMatch(/HSE/);
  });
  it("avant le journal : pas de liste de responsables inactifs", () => {
    const a = activiteDuJour({ date: "2026-12-01", responsables: resp, journalComplet: false });
    expect(a.inactifs).toEqual([]);
    expect(a.totaux.responsablesInactifs).toBeNull();
    expect(a.points.some((p) => /version 530/.test(p.texte))).toBe(true);
  });
});
