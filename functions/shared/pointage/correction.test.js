import { describe, it, expect } from "vitest";
import { peutCorrigerPointage, correctionPointage, bloqueParRations, resumeCorrection, annulationAuteur } from "./correction.js";

const jour = {
  situation: "en_fonction_camion", site: "Tongon", details: { vehicule: "22824WWCI01", compteur: 1000, unite: "km" },
  soir: { etat: "declaree", compteurFin: 1100 },
};

describe("correction d'un pointage", () => {
  it("réservée à la RAF, à la Direction et au support", () => {
    expect(peutCorrigerPointage({ role: "RAF" })).toBe(true);
    expect(peutCorrigerPointage({ role: "DG" })).toBe(true);
    expect(peutCorrigerPointage({ role: null, support: true })).toBe(true);
    expect(peutCorrigerPointage({ role: "OPS" })).toBe(false);
    expect(peutCorrigerPointage({ role: "CAISSE" })).toBe(false);
    expect(peutCorrigerPointage(null)).toBe(false);
  });

  it("change le site et le camion, et trace les champs", () => {
    const r = correctionPointage(jour, { situation: "en_fonction_camion", site: "Syama", vehicule: "1791lr01", compteur: "1000", compteurFin: "1100" }, ["Tongon", "Syama"]);
    expect(r.erreurs).toEqual([]);
    expect(r.maj.site).toBe("Syama");
    expect(r.maj.details.vehicule).toBe("1791LR01");
    expect(resumeCorrection(r.champs)).toBe("Site : Tongon → Syama ; Camion / engin : 22824WWCI01 → 1791LR01");
  });

  it("passe en malade : plus de camion ni de fin de journée", () => {
    const r = correctionPointage(jour, { situation: "malade", site: "" }, ["Tongon"]);
    expect(r.erreurs).toEqual([]);
    expect(r.maj.details).toEqual({});
    expect(r.sansSoir).toBe(true);
  });

  it("refuse un site manquant, un site inconnu, un soir inférieur au matin, l'absence de changement", () => {
    expect(correctionPointage(jour, { situation: "repos", site: "" }, ["Tongon"]).erreurs).toContain("Indiquez le site.");
    expect(correctionPointage(jour, { situation: "repos", site: "Paris" }, ["Tongon"]).erreurs).toContain("Site inconnu.");
    expect(correctionPointage(jour, { situation: "en_fonction_camion", site: "Tongon", vehicule: "22824WWCI01", compteur: 1000, compteurFin: 900 }, ["Tongon"]).erreurs)
      .toContain("Le compteur du soir ne peut pas être inférieur à celui du matin.");
    expect(correctionPointage(jour, { situation: "en_fonction_camion", site: "Tongon", vehicule: "22824WWCI01", compteur: 1000, compteurFin: 1100 }, ["Tongon"]).erreurs)
      .toEqual(["Aucun changement."]);
  });

  it("une journée dans un lot de rations garde sa situation et son site", () => {
    const droit = { lot: "RAT-1", libere: false };
    expect(bloqueParRations(droit)).toMatch(/lot de rations/);
    expect(bloqueParRations(droit, [{ libelle: "Compteur du matin" }])).toBe("");
    expect(bloqueParRations(droit, [{ libelle: "Site" }])).toMatch(/RAT-1/);
    expect(bloqueParRations({ ...droit, libere: true })).toBe("");
    expect(bloqueParRations(null)).toBe("");
  });
});

import { correctionAuteur, estGestionnairePointage, texteReste, DELAI_CORRECTION_AUTEUR_MS, peutSupprimerPointage } from "./correction.js";
describe("correction par son auteur, gestion des pointages (18/12/2026)", () => {
  const j = { situation: "repos", etat: "declaree", declaration: { par: { uid: "a" }, recuLe: 1000 } };
  it("2 heures, auteur seulement, pas après la fin de journée", () => {
    expect(correctionAuteur(j, "a", 1000 + 3600000)).toMatchObject({ ok: true, reste: 3600000 });
    expect(correctionAuteur(j, "b", 2000).ok).toBe(false);
    expect(correctionAuteur(j, "a", 1000 + DELAI_CORRECTION_AUTEUR_MS + 1).raison).toMatch(/2 heures/);
    expect(correctionAuteur({ ...j, soir: { etat: "declaree" } }, "a", 2000).ok).toBe(false);
    expect(correctionAuteur({ ...j, etat: "validee" }, "a", 2000).ok).toBe(true);
    expect(correctionAuteur({ ...j, etat: "retournee" }, "a", 2000).ok).toBe(false);
    expect(texteReste(85 * 60000)).toBe("1 h 25");
  });
  it("gestionnaires désignés : modifier et supprimer", () => {
    const config = { suppresseurUids: ["g"] };
    expect(estGestionnairePointage({ uid: "g" }, config)).toBe(true);
    expect(peutCorrigerPointage({ uid: "g" }, config)).toBe(true);
    expect(peutCorrigerPointage({ uid: "x", role: "SUP" }, config)).toBe(false);
    expect(peutSupprimerPointage({ uid: "g" }, config)).toBe(true);
  });

  it("sans camion : une situation obligatoire, pas de « autre » (20/12/2026)", () => {
    const j = { situation: "sans_camion", site: "Tongon", details: { motif: "Attente" } };
    expect(correctionPointage(j, { situation: "sans_camion", site: "Tongon", motifSansCamion: "" }, ["Tongon"]).erreurs.join(" ")).toMatch(/situation sans camion/);
    expect(correctionPointage(j, { situation: "sans_camion", site: "Tongon", motifSansCamion: "Attente" }, ["Tongon"]).erreurs).toEqual(["Aucun changement."]);
    expect(correctionPointage(j, { situation: "sans_camion", site: "Tongon", motifSansCamion: "Aide" }, ["Tongon"]).erreurs.join(" ")).toMatch(/situation sans camion/);
    expect(correctionPointage(j, { situation: "sans_camion", site: "Tongon", motifSansCamion: "Agent de bennage" }, ["Tongon"]).maj.details.motif).toBe("Agent de bennage");
  });
});

// Accord de Mme SOULAMA du 25/12/2026 (proposition de Stephane Konan, réseau instable)
describe("annulation d'un pointage par son auteur", () => {
  const T = Date.parse("2026-12-25T08:00:00Z");
  const j = (o = {}) => ({ situation: "en_fonction_camion", etat: "declaree", declaration: { par: { uid: "moi" }, recuLe: T }, ...o });
  it("par son auteur, dans les 2 heures, tant que personne n'a confirmé", () => {
    expect(annulationAuteur(j(), "moi", T + 3600000).ok).toBe(true);
    expect(annulationAuteur(j(), "autre", T).ok).toBe(false);
    expect(annulationAuteur(j(), "moi", T + 2 * 3600000 + 1).ok).toBe(false);
  });
  it("pas après une confirmation du valideur, mais oui après une confirmation d'office", () => {
    expect(annulationAuteur(j({ etat: "validee", decision: { par: { uid: "sup" } } }), "moi", T).ok).toBe(false);
    expect(annulationAuteur(j({ etat: "validee", decision: { auto: true } }), "moi", T).ok).toBe(true);
  });
  it("pas après la fin de journée ni un second service, ni sur une journée retournée", () => {
    expect(annulationAuteur(j({ soir: { etat: "declaree" } }), "moi", T).ok).toBe(false);
    expect(annulationAuteur(j({ second: { situation: "en_fonction_camion" } }), "moi", T).ok).toBe(false);
    expect(annulationAuteur(j({ etat: "retournee" }), "moi", T).ok).toBe(false);
  });
});
