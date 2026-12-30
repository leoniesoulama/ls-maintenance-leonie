import { describe, it, expect } from "vitest";
import {
  controlerRetrait, demandeRetrait, controlerRappel, demandeRappel, controlerEchange, apresEchange, echangerCases,
  situationChauffeur, journeesParPersonne, horsSiteTropLongtemps, sansCamionConsecutif, periodeBilan, bilan22,
  peutGererChauffeurs, messageBilan22, clePersonneC, estChauffeurPersonnel,
} from "./gestion.js";

const J = (nom, date, situation, extra = {}) => ({ nom, date, situation, etat: "validee", site: "Tongon", ...extra });

describe("Retrait d'urgence", () => {
  const ok = { nom: "KONE ALI", site: "Tongon", motif: "Maladie ou accident", trajet: "Tongon → Korhogo", montant: "5 000", wave: "0701020304" };
  it("contrôle les champs", () => {
    expect(controlerRetrait(ok)).toEqual([]);
    expect(controlerRetrait({ ...ok, motif: "Autre (à préciser)" })).toContain("Préciser le motif.");
    expect(controlerRetrait({ ...ok, wave: "12" }).join(" ")).toMatch(/Wave/);
    expect(controlerRetrait({ ...ok, montant: "" }).join(" ")).toMatch(/montant/);
  });
  it("fabrique une demande « Départ en repos »", () => {
    const v = demandeRetrait(ok, { date: "2026-12-29", par: "SUPERVISEUR X", executant: { uid: "c1", nom: "CAISSE" } });
    expect(v.type).toBe("transport");
    expect(v.groupe).toEqual([{ lib: "Tongon → Korhogo", sens: "repos", nom: "KONE ALI", wave: "0701020304", montant: 5000 }]);
    expect(v.executant).toBe("c1");
    expect(v.objet).toMatch(/Départ d'urgence/);
  });
});

describe("Rappel d'un chauffeur en repos", () => {
  const ok = { nom: "KONE ALI", site: "Tongon", date: "2026-12-30", trajet: "Korhogo → Tongon", montant: 5000, wave: "0701020304", motif: "Camion sans chauffeur" };
  it("départ aujourd'hui ou demain seulement", () => {
    expect(controlerRappel(ok, "2026-12-29")).toEqual([]);
    expect(controlerRappel({ ...ok, date: "2026-12-31" }, "2026-12-29").join(" ")).toMatch(/24 heures/);
    expect(controlerRappel({ ...ok, date: "2026-12-28" }, "2026-12-29").join(" ")).toMatch(/passée/);
  });
  it("demande « Départ sur site »", () => {
    expect(demandeRappel(ok).groupe[0].sens).toBe("remontee");
    expect(demandeRappel(ok).date).toBe("2026-12-30");
  });
});

describe("Échange de postes", () => {
  const a = { nom: "KONE ALI", camion: "AA-1", site: "Tongon", service: "jour" };
  const b = { nom: "BAMBA SEKOU", camion: "AA-2", site: "Fonondara/Boundiali", service: "nuit" };
  const base = { a, b, date: "2026-12-29", motif: "Besoin du client", aujourdhui: "2026-12-29" };
  it("contrôle", () => {
    expect(controlerEchange({ ...base, champs: ["camion", "site", "service"] })).toEqual([]);
    expect(controlerEchange({ ...base, champs: [] }).join(" ")).toMatch(/Choisir ce qu'ils échangent/);
    expect(controlerEchange({ ...base, b: { ...b, service: "jour" }, champs: ["service"] }).join(" ")).toMatch(/tous les deux de jour/);
    expect(controlerEchange({ ...base, b: { ...b, camion: "" }, champs: ["camion"] }).join(" ")).toMatch(/Camion inconnu/);
    expect(controlerEchange({ ...base, b: { ...a, nom: "ALI KONE" }, champs: ["site"] }).join(" ")).toMatch(/deux chauffeurs différents/);
  });
  it("échange seulement ce qui est choisi", () => {
    const r = apresEchange(a, b, ["camion"]);
    expect(r.a.camion).toBe("AA-2"); expect(r.b.camion).toBe("AA-1"); expect(r.a.site).toBe("Tongon");
  });
  it("échange dans les cases prévues du planning (pas celles du pointage)", () => {
    const ja = { "2026-12-29": { c: "J", s: "Tongon", e: "AA-1" }, "2026-12-30": { c: "J", s: "Tongon", src: "pointage" }, "2026-12-31": { c: "J", s: "Tongon" } };
    const jb = { "2026-12-29": { c: "N", s: "Fono", e: "AA-2" }, "2026-12-30": { c: "N", s: "Fono" }, "2026-12-31": { c: "R" } };
    const r = echangerCases(ja, jb, { champs: ["camion", "service"], du: "2026-12-29", au: "2027-01-10" });
    expect(r.dates).toEqual(["2026-12-29"]);
    expect(r.joursA["2026-12-29"]).toMatchObject({ c: "N", e: "AA-2", s: "Tongon" });
    expect(r.joursB["2026-12-29"]).toMatchObject({ c: "J", e: "AA-1" });
    expect(r.joursA["2026-12-30"].c).toBe("J");
  });
});

describe("Situation d'un chauffeur", () => {
  it("camion du dernier pointage, attribution prioritaire", () => {
    const l = [J("KONE ALI", "2026-12-27", "en_fonction_camion", { details: { vehicule: "AA-1" }, service: "nuit" })];
    expect(situationChauffeur(l, { aujourdhui: "2026-12-29" })).toMatchObject({ camion: "AA-1", service: "nuit", site: "Tongon", dernierePresence: "2026-12-27" });
    expect(situationChauffeur(l, { aujourdhui: "2026-12-29", attribution: { camion: "AA-9", depuis: "2026-12-29" } }).camion).toBe("AA-9");
    expect(situationChauffeur(l, { aujourdhui: "2026-12-29", attribution: { camion: "AA-9", depuis: "2026-12-30" } }).camion).toBe("AA-1");
    // Un pointage avec camion après le jour de l'échange : le camion pointé l'emporte
    expect(situationChauffeur(l, { aujourdhui: "2026-12-29", attribution: { camion: "AA-9", depuis: "2026-12-26" } }).camion).toBe("AA-1");
  });
});

describe("Alertes RH", () => {
  const ch = [{ nom: "KONE ALI" }, { nom: "BAMBA SEKOU" }, { nom: "TRAORE ISSA" }];
  const jours = [
    J("KONE ALI", "2026-12-20", "en_fonction_camion"), J("KONE ALI", "2026-12-25", "conge", { site: "" }),
    J("ALI KONE", "2026-12-21", "repos", { site: "Siège LS" }),
    J("BAMBA SEKOU", "2026-12-28", "sans_camion", { details: { motif: "Repos à la villa" } }), J("BAMBA SEKOU", "2026-12-29", "sans_camion"),
    J("TRAORE ISSA", "2026-12-29", "sans_camion"), J("TRAORE ISSA", "2026-12-27", "sans_camion"),
  ];
  const pp = journeesParPersonne(jours);
  it("pas sur un site depuis plus de 7 jours", () => {
    const r = horsSiteTropLongtemps(pp, ch, "2026-12-29");
    expect(r.map((x) => x.nom)).toEqual(["KONE ALI"]);
    expect(r[0]).toMatchObject({ jours: 9, dernier: "2026-12-20" });
    expect(horsSiteTropLongtemps(pp, ch, "2026-12-27")).toEqual([]);
  });
  it("sans camion 2 jours de suite (une alerte par série)", () => {
    const r = sansCamionConsecutif(pp, ch, "2026-12-29");
    expect(r.map((x) => x.nom)).toEqual(["BAMBA SEKOU"]);
    expect(r[0]).toMatchObject({ debut: "2026-12-28", jours: 2, motifs: ["Repos à la villa"], cleAlerte: `sanscam_${clePersonneC("BAMBA SEKOU")}_2026-12-28` });
  });
  it("période du lundi : mois précédent les 7 premiers jours", () => {
    expect(periodeBilan("2027-01-04")).toEqual({ mois: "2026-12", debut: "2026-12-01", fin: "2026-12-31", complet: true });
    expect(periodeBilan("2026-12-14")).toEqual({ mois: "2026-12", debut: "2026-12-01", fin: "2026-12-13", complet: false });
  });
  it("22 jours au prorata du mois et de l'arrivée", () => {
    const l = [];
    for (let d = 1; d <= 10; d++) l.push(J("KONE ALI", `2026-12-${String(d).padStart(2, "0")}`, "en_fonction_camion"));
    for (let d = 1; d <= 4; d++) l.push(J("BAMBA SEKOU", `2026-12-${String(d + 9).padStart(2, "0")}`, "en_fonction_camion"));
    const periode = { mois: "2026-12", debut: "2026-12-01", fin: "2026-12-13", complet: false };
    const b = bilan22(journeesParPersonne(l), ch.slice(0, 2), periode, { embauches: new Map([[clePersonneC("BAMBA SEKOU"), "2026-12-10"]]) });
    // KONE : 22 × 13 / 31 = 9,2 attendus, 10 faits → pas listé ; BAMBA : arrivé le 10, 22 × 4 / 31 = 2,8, 4 faits → pas listé
    expect(b.lignes).toEqual([]);
    const b2 = bilan22(journeesParPersonne(l.slice(0, 5)), ch.slice(0, 1), periode);
    expect(b2.lignes[0]).toMatchObject({ nom: "KONE ALI", jours: 5, attendu: 9.2, manque: 4.2 });
    expect(messageBilan22(b2).titre).toMatch(/prorata/);
  });
});

describe("Droits et personnes", () => {
  it("gèrent les chauffeurs", () => {
    const cfgOps = { superviseurs: [{ uid: "s" }], coordinateurs: [{ uid: "c" }], responsables: [] };
    expect(peutGererChauffeurs({ uid: "s" }, { cfgOps })).toBe(true);
    expect(peutGererChauffeurs({ uid: "x" }, { cfgOps })).toBe(false);
    expect(peutGererChauffeurs({ uid: "x", c: "DG" }, { cfgOps })).toBe(true);
    expect(peutGererChauffeurs({ uid: "r" }, { cfgOps, rhUids: ["r"] })).toBe(true);
  });
  it("chauffeur de la liste du personnel", () => {
    expect(estChauffeurPersonnel({ categorie: "CONDUITE POIDS LOURDS" })).toBe(true);
    expect(estChauffeurPersonnel({ poste: "MECANICIEN" })).toBe(false);
  });
});

import { chauffeursEnRepos, joursSansCamion, journeesParPersonne as jpp } from "./gestion.js";
describe("Chauffeurs en repos et jours sans camion (29/12/2026)", () => {
  const J = (nom, date, situation, site = "Tongon", extra = {}) => ({ nom, date, situation, site, etat: "validee", ...extra });
  const chauffeurs = [{ nom: "KONE ALI", poste: "CHAUFFEUR" }, { nom: "TRAORE MOUSSA", poste: "CHAUFFEUR" }, { nom: "BAMBA YAO", poste: "CHAUFFEUR" }, { nom: "DIALLO SEKOU", poste: "CHAUFFEUR" }];
  const journees = [
    J("KONE ALI", "2026-12-20", "en_fonction_camion", "PFO Soubré"),
    J("TRAORE MOUSSA", "2026-12-27", "repos"), J("TRAORE MOUSSA", "2026-12-28", "repos"), J("TRAORE MOUSSA", "2026-12-29", "repos"),
    J("BAMBA YAO", "2026-12-29", "en_fonction_camion"),
    J("DIALLO SEKOU", "2026-12-25", "sans_camion", "Tongon", { details: { motif: "Travail sur le site sans camion" } }),
  ];
  const parPersonne = jpp(journees);
  it("transport de repos, pointage repos et planning R ; le dernier site est indiqué ; au travail = pas en repos", () => {
    const repos = (k) => (k === "ALI KONE" ? { enRepos: true, depuis: "2026-12-22", jours: 8, num: "LS-2612-900" } : k === "BAMBA YAO" ? { enRepos: true, depuis: "2026-12-28", jours: 2 } : null);
    const cases = new Map([["DIALLO SEKOU", { "2026-12-28": { c: "R", s: "" }, "2026-12-29": { c: "R", s: "" } }]]);
    const l = chauffeursEnRepos({ chauffeurs, parPersonne, repos, cases, aujourdhui: "2026-12-29" });
    expect(l.map((x) => x.nom)).toEqual(["KONE ALI", "TRAORE MOUSSA", "DIALLO SEKOU"]);
    expect(l[0]).toMatchObject({ source: "transport", jours: 8, dernierSite: "PFO Soubré", derniereDate: "2026-12-20", num: "LS-2612-900" });
    expect(l[1]).toMatchObject({ source: "pointage", depuis: "2026-12-27", jours: 3, dernierSite: "Tongon" });
    expect(l[2]).toMatchObject({ source: "planning", depuis: "2026-12-28", jours: 2, dernierSite: "Tongon" });
  });
  it("jours sans camion de suite jusqu'au jour choisi", () => {
    const p = jpp([J("A B", "2026-12-26", "en_fonction_camion"), J("A B", "2026-12-27", "sans_camion"), J("A B", "2026-12-28", "sans_camion", "Tongon", { details: { motif: "Bennage" } }), J("A B", "2026-12-29", "sans_camion"),
      J("C D", "2026-12-28", "sans_camion"), J("C D", "2026-12-29", "en_fonction_camion")]);
    const m = joursSansCamion(p, "2026-12-29");
    expect(m.get("A B")).toEqual({ jours: 3, depuis: "2026-12-27", motifs: ["Bennage"] });
    expect(m.has("C D")).toBe(false);
  });
});

describe("Postes qui ne sont jamais chauffeurs (30/12/2026)", () => {
  it("superviseur, maintenancier et agent de suivi exclus, même en catégorie conduite", async () => {
    const { estChauffeurPersonnel } = await import("./gestion.js");
    expect(estChauffeurPersonnel({ nom: "A", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" })).toBe(true);
    expect(estChauffeurPersonnel({ nom: "B", poste: "OPERATEUR DE PELLE", categorie: "CONDUITE D'ENGINS" })).toBe(true);
    expect(estChauffeurPersonnel({ nom: "C", poste: "SUPERVISEUR", categorie: "CONDUITE POIDS LOURDS" })).toBe(false);
    expect(estChauffeurPersonnel({ nom: "D", poste: "MECANICIEN", categorie: "MAINTENANCE" })).toBe(false);
    expect(estChauffeurPersonnel({ nom: "E F", poste: "OPERATEUR DE PELLE", categorie: "CONDUITE D'ENGINS" }, { agentsSuivi: [{ nom: "F E" }] })).toBe(false);
    expect(["CHAUFFEUR"].map((p) => ({ nom: "X", poste: p })).filter(estChauffeurPersonnel).length).toBe(1);
  });
});
