// Rations à rétablir (20/12/2026)
import { describe, it, expect } from "vitest";
import { journeeARegulariser, montantChoix, droitRegul, repondre, decider, estLaPersonne, CHOIX_REGUL, messageChauffeur } from "./regularisation.js";
import { droitJour, BAREMES, baremeDu } from "./index.js";

const j = (x = {}) => ({ id: "2026-12-05_n:KONE ALI", date: "2026-12-05", cle: "n:KONE ALI", nom: "KONE ALI", site: "Tongon", situation: "sans_camion", etat: "validee", details: { motif: "Attente" }, ...x });
const b = { plein: 5000, reduit: 2500 };

describe("Journées à reprendre", () => {
  it("chauffeur sans camion à 0 F depuis le 1er décembre", () => {
    expect(journeeARegulariser(j(), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(true);
    expect(journeeARegulariser(j(), { chauffeur: false, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ date: "2026-11-30" }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ site: "Siège LS" }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ etat: "retournee" }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ details: { motif: "Agent de bennage" } }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ exception: { etat: "validee" } }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    expect(journeeARegulariser(j({ regulRation: { etat: "a_remplir" } }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(false);
    // Journée pas encore confirmée : reprise (le superviseur la confirmera avec la ration)
    expect(journeeARegulariser(j({ etat: "declaree" }), { chauffeur: true, aujourdHui: "2026-12-20" })).toBe(true);
  });
});

describe("Montants des sept cases", () => {
  it("plein, réduit, rien", () => {
    expect(CHOIX_REGUL).toHaveLength(7);
    expect(montantChoix("bennage", b)).toBe(5000);
    expect(montantChoix("commission", b)).toBe(5000);
    expect(["travail", "villa", "panne", "partage"].map((k) => montantChoix(k, b))).toEqual([2500, 2500, 2500, 2500]);
    expect(montantChoix("absent", b)).toBe(0);
  });
});

describe("Calcul des rations", () => {
  it("en attente : à confirmer, jamais envoyée", () => {
    expect(droitJour(j({ regulRation: { etat: "a_remplir" } }), { chauffeur: true }).sorte).toBe("a_confirmer");
    expect(droitJour(j({ regulRation: { etat: "proposee", choix: "bennage" } }), { chauffeur: true }).sorte).toBe("a_confirmer");
  });
  it("confirmée : le montant de la case", () => {
    const plein = baremeDu("2026-12-05", BAREMES).plein;
    expect(droitJour(j({ regulRation: { etat: "validee", choix: "bennage" } }), { chauffeur: true })).toMatchObject({ sorte: "droit", montant: plein });
    expect(droitJour(j({ regulRation: { etat: "validee", choix: "villa" } }), { chauffeur: true }).montant).toBe(baremeDu("2026-12-05", BAREMES).reduit);
    expect(droitJour(j({ regulRation: { etat: "validee", choix: "absent" } }), { chauffeur: true }).sorte).toBe("sans_droit");
  });
  it("sans reprise : règle habituelle", () => {
    expect(droitRegul(j(), b)).toBe(null);
  });
});

describe("Circuit chauffeur → superviseur", () => {
  const chauffeur = { uid: "c1", nom: "ALI KONE" };
  const sup = { uid: "s1", nom: "STONE" };
  const r0 = { ...j(), id: "x", uid: "c1", etat: "a_remplir", histo: [] };
  it("le chauffeur coche, le superviseur confirme", () => {
    expect(estLaPersonne(r0, { uid: "zz", nom: "ALI KONE" })).toBe(true);
    const r1 = repondre(r0, { choix: "bennage" }, chauffeur);
    expect(r1.etat).toBe("proposee");
    expect(() => decider(r1, { decision: "valider" }, chauffeur)).toThrow(/propre journée/);
    const r2 = decider(r1, { decision: "valider" }, sup);
    expect(r2).toMatchObject({ etat: "validee", choix: "bennage" });
    expect(() => repondre(r2, { choix: "villa" }, chauffeur)).toThrow(/déjà confirmée/);
  });
  it("le superviseur corrige la case ou refuse avec un motif", () => {
    const r1 = repondre(r0, { choix: "commission" }, chauffeur);
    expect(decider(r1, { decision: "valider", choix: "travail" }, sup).decision.corrige).toBe(true);
    expect(() => decider(r1, { decision: "refuser", motif: "" }, sup)).toThrow(/motif/);
    expect(decider(r1, { decision: "refuser", motif: "Pas vu sur le site" }, sup)).toMatchObject({ etat: "a_remplir", choix: null });
  });
  it("pas de confirmation avant la réponse, sauf personne sans compte", () => {
    expect(() => decider(r0, { decision: "valider", choix: "villa" }, sup)).toThrow(/d'abord/);
    expect(decider({ ...r0, sansCompte: true, uid: null }, { decision: "valider", choix: "villa" }, sup).etat).toBe("validee");
    expect(() => repondre(r0, { choix: "rien" }, chauffeur)).toThrow(/sept/);
  });
  it("message du chauffeur", () => {
    expect(messageChauffeur(3, "2026-12-01", "2026-12-05").corps).toMatch(/3 journées.*du 01\/12 au 05\/12/);
  });
});
