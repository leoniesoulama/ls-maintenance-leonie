import { describe, it, expect } from "vitest";
import {
  dureeLisible, delaisCircuit, retardDemande, cleRetard, palierRetard, messageRetardsDirection, messageRetardsValideur,
  delaisParPersonne, delaisVisasPdr, departCircuit, nommeurEtapes, NOM_DIRECTION,
} from "./delais.js";

const H = 3600e3;
const T0 = Date.parse("2026-12-20T08:00:00Z");
const etape = (label, niveau, extra = {}) => ({ label, niveau, roles: [niveau], fait: null, ...extra });
const fait = (at, nom) => ({ at, by: { uid: nom, nom } });

describe("durées lisibles", () => {
  it("minutes, heures, jours", () => {
    expect(dureeLisible(45 * 60e3)).toBe("45 min");
    expect(dureeLisible(3 * H + 20 * 60e3)).toBe("3 h 20");
    expect(dureeLisible(2 * H)).toBe("2 h");
    expect(dureeLisible(28 * H)).toBe("1 j 4 h");
    expect(dureeLisible(48 * H)).toBe("2 j");
  });
});

describe("délais du circuit", () => {
  const d = {
    id: "x1", num: "LS-2612-001", type: "ration", typeNom: "Ration", total: 50000, site: "Tongon", statut: "attente", etape: 2, createdAt: T0,
    circuit: [
      etape("N1", "N1", { nom: "PERSONNE N1", fait: fait(T0 + 3 * H, "PERSONNE N1") }),
      etape("RAF", "RAF", { fait: fait(T0 + 5 * H, "PERSONNE RAF") }),
      etape("Validation finale", "SOULAMA"),
    ],
  };
  it("temps passé à chaque étape et étape en cours", () => {
    const { etapes } = delaisCircuit(d, T0 + 10 * H);
    expect(etapes.map((e) => e.ms)).toEqual([3 * H, 2 * H, 5 * H]);
    expect(etapes.map((e) => e.etat)).toEqual(["fait", "fait", "encours"]);
    expect(etapes[0].par).toBe("PERSONNE N1");
    expect(etapes[2].qui).toBe("SOULAMA");
  });
  it("retard au-delà de 24 h, puis palier toutes les 24 h", () => {
    expect(retardDemande(d, T0 + 20 * H)).toBeNull();
    const r = retardDemande(d, T0 + 5 * H + 25 * H);
    expect(r).toMatchObject({ sorte: "validation", etape: 2, qui: "SOULAMA", num: "LS-2612-001" });
    expect(palierRetard(r.ms)).toBe(1);
    const r2 = retardDemande(d, T0 + 5 * H + 49 * H);
    expect(palierRetard(r2.ms)).toBe(2);
    expect(cleRetard(r)).not.toBe(cleRetard(r2));
  });
  it("le temps d'attente d'une réponse du demandeur n'est pas compté au valideur", () => {
    const avecInfos = { ...d, infos: { attente: false, echanges: [
      { sorte: "question", at: T0 + 6 * H, etape: "Validation finale" }, { sorte: "reponse", at: T0 + 26 * H },
    ] } };
    const { etapes } = delaisCircuit(avecInfos, T0 + 30 * H);
    expect(etapes[2].ms).toBe(25 * H - 20 * H);
    // Question sans réponse : pas de retard pour le valideur
    expect(retardDemande({ ...d, infos: { attente: true, echanges: [{ sorte: "question", at: T0 + 6 * H }] } }, T0 + 60 * H)).toBeNull();
  });
  it("départ au dernier renvoi après correction", () => {
    const corr = { ...d, histo: [{ at: T0, action: "Demande créée" }, { at: T0 + 2 * H, action: "Paiement refusé — renvoyée au demandeur pour correction" }, { at: T0 + 4 * H, action: "Modifiée et renvoyée en validation" }] };
    expect(departCircuit(corr)).toBe(T0 + 4 * H);
  });
  it("paiement en attente après la dernière validation", () => {
    const v = { ...d, statut: "valide", etape: 2, executantNom: "CAISSIERE", circuit: d.circuit.map((e, i) => (i === 2 ? { ...e, fait: fait(T0 + 6 * H, "DG") } : e)) };
    const { paiement } = delaisCircuit(v, T0 + 8 * H);
    expect(paiement).toMatchObject({ enCours: true, ms: 2 * H, qui: "CAISSIERE" });
    expect(retardDemande(v, T0 + 31 * H)).toMatchObject({ sorte: "paiement", qui: "CAISSIERE" });
    const paye = { ...v, paiement: { at: T0 + 9 * H, by: { nom: "CAISSIERE" } } };
    expect(delaisCircuit(paye, T0 + 50 * H).paiement).toMatchObject({ enCours: false, ms: 3 * H });
    expect(retardDemande(paye, T0 + 50 * H)).toBeNull();
  });
  it("demande d'entraînement ou refusée : pas de retard", () => {
    expect(retardDemande({ ...d, entrainement: true }, T0 + 99 * H)).toBeNull();
    expect(retardDemande({ ...d, statut: "refuse", refus: { at: T0 + 7 * H } }, T0 + 99 * H)).toBeNull();
  });
});

describe("messages et délais par personne", () => {
  const r = (num, qui, h, sorte = "validation") => ({ id: num, num, type: "Ration", total: 10000, site: "Tongon", qui, ms: h * H, sorte, etape: 0, depuis: 0 });
  it("Direction : regroupé par personne, la plus longue attente d'abord", () => {
    const m = messageRetardsDirection([r("A", "RAF", 30), r("B", "N1", 50), r("C", "RAF", 26)]);
    expect(m.titre).toContain("3 validations en retard");
    expect(m.corps.indexOf("N1")).toBeLessThan(m.corps.indexOf("RAF"));
    expect(m.corps).toContain("RAF : 2 demandes");
    expect(messageRetardsDirection([])).toBeNull();
  });
  it("rappel au valideur", () => {
    const m = messageRetardsValideur([r("A", "RAF", 30)]);
    expect(m.titre).toContain("1 demande à valider");
    expect(m.corps).toContain("1 j 6 h");
    expect(m.url).toContain("demande=A");
    expect(messageRetardsValideur([r("A", "X", 30, "paiement")]).titre).toContain("à payer");
  });
  it("délais par personne : validations données et attentes en cours", () => {
    const d1 = { statut: "attente", etape: 1, createdAt: T0, circuit: [etape("N1", "N1", { fait: fait(T0 + 2 * H, "AGENT A") }), etape("RAF", "RAF")] };
    const d2 = { statut: "attente", etape: 1, createdAt: T0, circuit: [etape("N1", "N1", { fait: fait(T0 + 6 * H, "AGENT A") }), etape("RAF", "RAF")] };
    const l = delaisParPersonne([d1, d2], T0 + 30 * H);
    const a = l.find((p) => p.nom === "AGENT A");
    expect(a).toMatchObject({ nb: 2, moyenne: 4 * H, max: 6 * H });
    const raf = l.find((p) => p.nom === "RAF");
    expect(raf).toMatchObject({ attente: 2, attenteMax: 28 * H });
  });
});

describe("demande d'achat de la Maintenance", () => {
  it("temps de chaque visa depuis la soumission ou le visa précédent", () => {
    const d = { statut: "a_valider", etape: 3, version: 1, soumiseLe: T0, visas: [
      { etape: 1, decision: "valider", at: T0 + 2 * H, version: 1 }, { etape: 2, decision: "valider", at: T0 + 30 * H, version: 1 },
    ] };
    const v = delaisVisasPdr(d, [1, 2, 3, 4], T0 + 31 * H);
    expect(v[1].ms).toBe(2 * H);
    expect(v[2]).toMatchObject({ ms: 28 * H, retard: true });
    expect(v[3]).toMatchObject({ ms: H, enCours: true });
    expect(v[4]).toBeNull();
  });
});

describe("nom de la personne qui doit agir", () => {
  const comptes = [
    { nom: "AGENTE RAF", roleCaisse: "RAF", payeur: true }, { nom: "AGENT N1", roleCaisse: "N1" },
    { nom: "DIR A", roleCaisse: "DG" }, { nom: "CAISSIER", roleCaisse: "CAISSE", payeur: true },
    { nom: "ANCIEN", roleCaisse: "RAF", actif: false }, { nom: "SUP 1", roleCaisse: "SUP" },
  ];
  const n = nommeurEtapes(comptes);
  it("rôle → compte(s) actif(s), nom désigné, Direction", () => {
    expect(n.etape(etape("Validation RAF", "RAF"))).toBe("AGENTE RAF");
    expect(n.etape({ label: "N1", niveau: "N1", roles: ["OPS"] })).toBe("AGENT N1");
    expect(n.etape(etape("RH", "RH", { nom: "MME RH" }))).toBe("MME RH");
    expect(n.etape({ label: "Finale", niveau: "SOULAMA", roles: ["DG"], finale: true })).toBe(NOM_DIRECTION);
    expect(n.etape(etape("Inconnu", "TECH"))).toBe("TECH");
    expect(n.paiement({})).toBe("AGENTE RAF ou CAISSIER");
    expect(n.paiement({ executantNom: "CAISSIER" })).toBe("CAISSIER");
  });
  it("attentes et validations rangées sous le même nom", () => {
    const d1 = { statut: "attente", etape: 0, createdAt: T0, circuit: [etape("Validation RAF", "RAF")] };
    const d2 = { statut: "attente", etape: 1, createdAt: T0, circuit: [etape("Validation RAF", "RAF", { fait: fait(T0 + 2 * H, "AGENTE RAF") }), etape("Finale", "SOULAMA", { roles: ["DG"], finale: true })] };
    const l = delaisParPersonne([d1, d2], T0 + 30 * H, { nommer: n });
    expect(l.find((p) => p.nom === "AGENTE RAF")).toMatchObject({ nb: 1, attente: 1 });
    expect(l.find((p) => p.nom === NOM_DIRECTION)).toMatchObject({ attente: 1 });
    expect(retardDemande({ ...d1, id: "X" }, T0 + 30 * H, 24, n).qui).toBe("AGENTE RAF");
  });
  it("temps d'attente de la réponse du demandeur gardé à part", () => {
    const d = { statut: "attente", etape: 0, createdAt: T0, circuit: [etape("RAF", "RAF")],
      infos: { attente: false, echanges: [{ sorte: "question", at: T0 + H, etape: "RAF" }, { sorte: "reponse", at: T0 + 21 * H }] } };
    const e = delaisCircuit(d, T0 + 22 * H).etapes[0];
    expect(e.ms).toBe(2 * H);
    expect(e.pause).toBe(20 * H);
  });
});
