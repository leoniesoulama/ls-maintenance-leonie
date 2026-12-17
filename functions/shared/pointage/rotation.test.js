import { describe, it, expect } from "vitest";
import {
  trajetsPayes, indexRotations, debutRotation, rangRotation, auDelaDeLaRotation, etatRotation, enRepos, joursDeRepos,
  candidatsRemontee, alertesFinRotation, texteAlerteRotation, presenceSurSite, messageEnRepos,
} from "./rotation.js";

const at = (d) => Date.parse(`${d}T10:00:00Z`);
const plus = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const jour = (nom, date, o = {}) => ({ nom, date, cle: `n:${nom}`, etat: "validee", situation: "en_fonction_camion", site: "PFO Soubré", fonction: "CHAUFFEUR", ...o });
const transport = (nom, sens, date, o = {}) => ({ type: "transport", statut: "paye", num: `LS-${date}`, site: "PFO Soubré", paiement: { at: at(date) }, groupe: [{ nom, sens, montant: 15000 }], ...o });
const serie = (nom, du, n, o = {}) => Array.from({ length: n }, (_, i) => jour(nom, plus(du, i), o));

describe("trajets payés et présence sur site", () => {
  it("seuls les transports payés avec un sens repos / remontée comptent", () => {
    const t = trajetsPayes([
      transport("KOUAME YAO", "repos", "2026-12-20"),
      transport("KOUAME YAO", "autre", "2026-12-21"),
      transport("KOUAME YAO", "remontee", "2026-12-22", { statut: "attente", paiement: null }),
      transport("KOUAME YAO", "remontee", "2026-12-23", { statut: "annule" }),
      { ...transport("KOUAME YAO", "remontee", "2026-12-24"), paiement: null, acomptes: [{ at: at("2026-12-25") }] },
    ]);
    expect(t.map((x) => [x.sens, x.date])).toEqual([["repos", "2026-12-20"], ["remontee", "2026-12-25"]]);
  });
  it("présence : sur un site, pas au siège ni hors site, pas en congé ni retournée", () => {
    expect(presenceSurSite(jour("A", "2026-12-20"))).toBe(true);
    expect(presenceSurSite(jour("A", "2026-12-20", { situation: "repos", etat: "declaree" }))).toBe(true);
    expect(presenceSurSite(jour("A", "2026-12-20", { site: "Siège LS" }))).toBe(false);
    expect(presenceSurSite(jour("A", "2026-12-20", { site: "Hors site" }))).toBe(false);
    expect(presenceSurSite(jour("A", "2026-12-20", { situation: "conge" }))).toBe(false);
    expect(presenceSurSite(jour("A", "2026-12-20", { etat: "retournee" }))).toBe(false);
  });
});

describe("rotation de 14 jours", () => {
  it("depuis la dernière remontée payée ; jamais avant le 16/12/2026", () => {
    const idx = indexRotations(serie("KOUAME YAO", "2026-12-01", 40), trajetsPayes([transport("YAO KOUAME", "remontee", "2026-12-20")]));
    const x = idx.get("KOUAME YAO");
    expect(debutRotation(x, "2026-12-19")).toBe("2026-12-16");
    expect(debutRotation(x, "2026-12-25")).toBe("2026-12-20");
    expect(rangRotation(x, "2026-12-25").rang).toBe(6);
    expect(auDelaDeLaRotation(x, plus("2026-12-20", 13))).toBe(false); // 14e jour
    expect(auDelaDeLaRotation(x, plus("2026-12-20", 14))).toBe(true); // 15e jour
  });
  it("un départ en repos ou un congé ouvre une nouvelle rotation", () => {
    const jours = [...serie("A B", "2026-12-16", 10), jour("A B", "2026-12-26", { situation: "conge" }), ...serie("A B", "2026-12-27", 15)];
    const x = indexRotations(jours, []).get("A B");
    expect(debutRotation(x, "2027-01-05")).toBe("2026-12-27");
    expect(auDelaDeLaRotation(x, "2027-01-09")).toBe(false);
    expect(auDelaDeLaRotation(x, "2027-01-10")).toBe(true);
  });
  it("état : jours, reste, départ prévu", () => {
    const x = indexRotations(serie("A B", "2026-12-16", 11), []).get("A B");
    const e = etatRotation(x, "2026-12-26");
    expect(e).toMatchObject({ jours: 11, reste: 3, dernier: "2026-12-26", site: "PFO Soubré", departPrevu: "2026-12-30" });
  });
});

describe("repos et remontée", () => {
  it("en repos après un départ payé, jusqu'à une remontée payée ; message clair", () => {
    const x = indexRotations([], trajetsPayes([transport("A B", "repos", "2026-12-20")])).get("A B");
    const r = enRepos(x, at("2026-12-22"));
    expect(r).toMatchObject({ depuis: "2026-12-20" });
    expect(messageEnRepos("a b", r)).toMatch(/A B est en repos depuis le 20\/12\/2026.*remontée/);
    const y = indexRotations([], trajetsPayes([transport("A B", "repos", "2026-12-20"), transport("A B", "remontee", "2026-12-28")])).get("A B");
    expect(enRepos(y, at("2026-12-29"))).toBeNull();
  });
  it("jours de repos : à partir du premier jour sans présence après le paiement", () => {
    const x = indexRotations([jour("A B", "2026-12-20")], trajetsPayes([transport("A B", "repos", "2026-12-20")])).get("A B");
    expect(joursDeRepos(x, "2026-12-27", at("2026-12-27"))).toMatchObject({ enRepos: true, depuis: "2026-12-21", jours: 7 });
  });
  it("candidats : 7 jours de repos ou plus d'abord, puis les autres en repos, puis le reste ; moins sollicités d'abord", () => {
    const jours = [...serie("C", "2026-12-01", 3), ...serie("D", "2026-12-01", 8), ...serie("E", "2026-12-01", 1), ...serie("F", "2026-12-01", 2)];
    const trajets = trajetsPayes([transport("C", "repos", "2026-12-05"), transport("D", "repos", "2026-12-05"), transport("E", "repos", "2026-12-14")]);
    const idx = indexRotations(jours, trajets);
    const c = candidatsRemontee([{ nom: "F" }, { nom: "E" }, { nom: "D" }, { nom: "C" }, { nom: "C" }], idx, "2026-12-15", at("2026-12-15"));
    expect(c.map((x) => [x.nom, x.prioritaire, x.joursTravailles])).toEqual([["C", true, 3], ["D", true, 8], ["E", false, 1], ["F", false, 2]]);
  });
});

describe("alerte 3 jours avant la fin de la rotation", () => {
  it("au 11e jour (ou rattrapage jusqu'au 14e), chauffeurs seulement, pas en repos", () => {
    const jours = [...serie("A B", "2026-12-16", 11), ...serie("C D", "2026-12-16", 10), ...serie("E F", "2026-12-16", 11, { fonction: "MECANICIEN" })];
    const idx = indexRotations(jours, []);
    const l = alertesFinRotation(idx, "2026-12-26", { estChauffeur: (x) => /CHAUFF/.test(x.fonction) });
    expect(l.map((a) => a.nom)).toEqual(["A B"]);
    expect(texteAlerteRotation(l[0]).corps).toMatch(/11 jours de présence sur PFO Soubré.*plus que 3 jour.*30\/12\/2026/);
  });
});

describe("rations : le chauffeur sort de la liste au 15e jour", async () => {
  const { calculerRations } = await import("../rations/index.js");
  const { presenceNourriture } = await import("../rations/presence.js");
  it("calcul du Pointage : 14 premiers jours gardés, 15e sans droit (chauffeurs seulement)", () => {
    const jours = [...serie("A B", "2026-12-16", 15, { soir: { etat: "declaree" } }), ...serie("M N", "2026-12-16", 15, { fonction: "MECANICIEN", situation: "sans_camion" })];
    const idx = indexRotations(jours, []);
    const r = calculerRations(jours, { site: "PFO Soubré", du: "2026-12-16", au: "2026-12-30", finRotation: (j) => auDelaDeLaRotation(idx.get(j.nom), j.date) });
    expect(r.droits.filter((l) => l.nom === "A B")).toHaveLength(14);
    expect(r.sansDroit.find((l) => l.nom === "A B")).toMatchObject({ date: "2026-12-30", rotation: true });
    expect(r.droits.filter((l) => l.nom === "M N")).toHaveLength(15);
  });
  it("ration de la Caisse refusée au-delà de la rotation", () => {
    expect(presenceNourriture({ ...jour("A B", "2026-12-30"), soirEtat: "declaree", finRotation: true }).libelle).toMatch(/14 jours ailleurs/);
  });
});

describe("Tongon : 12 jours de travail, repos de 7 jours (17/12/2026)", async () => {
  const { joursRotationSite, reposMinimum, alertesFinRepos, texteAlerteFinRepos, texteAlerteRotationChauffeur } = await import("./rotation.js");
  const jT = (nom, date, o = {}) => jour(nom, date, { site: "Tongon", ...o });
  it("12 jours à Tongon, 14 ailleurs ; le 13e jour à Tongon est au-delà de la rotation", () => {
    expect(joursRotationSite("Tongon")).toBe(12);
    expect(joursRotationSite("PFO Soubré")).toBe(14);
    const jours = Array.from({ length: 13 }, (_, i) => jT("T U", plus("2026-12-18", i)));
    const x = indexRotations(jours, []).get("T U");
    expect(auDelaDeLaRotation(x, plus("2026-12-18", 11))).toBe(false);
    expect(auDelaDeLaRotation(x, plus("2026-12-18", 12))).toBe(true);
    expect(etatRotation(x, plus("2026-12-18", 8))).toMatchObject({ jours: 9, reste: 3, max: 12, departPrevu: "2026-12-30" });
  });
  it("alerte au 9e jour à Tongon, message au chauffeur : prévenir le superviseur, plus de ration au 13e jour", () => {
    const jours = Array.from({ length: 9 }, (_, i) => jT("T U", plus("2026-12-18", i)));
    const l = alertesFinRotation(indexRotations(jours, []), "2026-12-26");
    expect(l).toHaveLength(1);
    expect(texteAlerteRotationChauffeur(l[0]).corps).toMatch(/plus que 3 jour.*superviseur.*13e jour \(30\/12\/2026\).*demande de ration.*12e jour.*transport/);
  });
  it("repos de 7 jours au moins : départ le lendemain du paiement, reprise 7 jours après", () => {
    const x = indexRotations([], trajetsPayes([transport("T U", "repos", "2026-12-20")])).get("T U");
    expect(reposMinimum(x, "2026-12-27", at("2026-12-28"))).toMatchObject({ bloque: true, depuis: "2026-12-21", reprise: "2026-12-28" });
    expect(reposMinimum(x, "2026-12-28", at("2026-12-28"))).toMatchObject({ bloque: false });
  });
  it("3 jours avant la fin des 7 jours : demande de transport pour le jour du départ", () => {
    const idx = indexRotations([jT("T U", "2026-12-19")], trajetsPayes([transport("T U", "repos", "2026-12-20")]));
    expect(alertesFinRepos(idx, "2026-12-24", { maintenant: at("2026-12-24") })).toHaveLength(0);
    const l = alertesFinRepos(idx, "2026-12-25", { maintenant: at("2026-12-25") });
    expect(l).toMatchObject([{ site: "Tongon", depart: "2026-12-28" }]);
    expect(texteAlerteFinRepos(l[0]).corps).toMatch(/Tongon le 28\/12\/2026.*confirmez le site.*arrivée/);
    expect(alertesFinRepos(idx, "2026-12-28", { maintenant: at("2026-12-28") })).toHaveLength(0);
  });
});
