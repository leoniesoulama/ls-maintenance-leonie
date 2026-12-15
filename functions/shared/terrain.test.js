import { describe, it, expect } from "vitest";
import { terrainsACreer, profilDe, doitConfirmerPointage, aPointe, demandeTransport, demandeAvance, executantParDefaut, signalementEpi, resumeMois } from "./terrain.js";
import { creerDemande } from "./caisse/transitions.js";
import { fusionnerConfig } from "./caisse/config.js";

describe("comptes terrain", () => {
  const personnel = [
    { nom: "KOUAME YAO", categorie: "CONDUITE POIDS LOURDS", poste: "Chauffeur" },
    { nom: "YAO KOUAME", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "TRAORE ALI", categorie: "Conduite d'engins", poste: "Opérateur" },
    { nom: "SORO DEKATINAN", categorie: "MANUTENTION", poste: "DEBACHEUR" },
    { nom: "BAMBA ISSA", categorie: "MAINTENANCE" },
    { nom: "KONE AWA", categorie: "ADMINISTRATION" },
    { nom: "OUATTARA IBRAHIM", categorie: "CONDUITE POIDS LOURDS" },
  ];
  it("crée un compte pour chaque chauffeur, opérateur, débâcheur sans compte, une seule fois par nom", () => {
    const r = terrainsACreer(personnel, [{ nom: "IBRAHIM OUATTARA", actif: false }]);
    expect(r.map((x) => x.nom)).toEqual(["KOUAME YAO", "TRAORE ALI", "SORO DEKATINAN"]);
    expect(r[1].categorie).toBe("CONDUITE D'ENGINS");
  });
  it("profil d'après la catégorie", () => {
    expect(profilDe({ categorie: "CONDUITE POIDS LOURDS" })).toBe("chauffeur");
    expect(profilDe({ categorie: "Maintenance" })).toBe("maintenancier");
    expect(profilDe({ categorie: "DIRECTION DE SITE" })).toBe("agent");
    expect(profilDe({ terrain: true })).toBe("chauffeur");
  });
});

describe("Ai-je pointé aujourd'hui ?", () => {
  const cfg = { actif: true };
  it("tout le personnel, sauf la Direction et le support ; rien si le pointage est arrêté", () => {
    expect(doitConfirmerPointage({ uid: "a", roleMaintenance: "saisie" }, cfg)).toBe(true);
    expect(doitConfirmerPointage({ uid: "a", terrain: true }, cfg)).toBe(true);
    expect(doitConfirmerPointage({ uid: "a", roleCaisse: "RAF" }, cfg)).toBe(true);
    expect(doitConfirmerPointage({ uid: "a", roleCaisse: "DG" }, cfg)).toBe(false);
    expect(doitConfirmerPointage({ uid: "a", support: true }, cfg)).toBe(false);
    expect(doitConfirmerPointage({ uid: "a" }, { actif: false })).toBe(false);
  });
  it("une journée retournée est à refaire", () => {
    expect(aPointe({ etat: "declaree" })).toBe(true);
    expect(aPointe({ etat: "validee" })).toBe(true);
    expect(aPointe({ etat: "retournee" })).toBe(false);
    expect(aPointe(null)).toBe(false);
  });
});

describe("demandes de l'espace chauffeur", () => {
  const config = fusionnerConfig(null);
  const u = { uid: "c1", nom: "KOUAME YAO", roles: ["SUP"] };
  const exec = executantParDefaut([{ uid: "r", nom: "TANO", roleCaisse: "RAF", payeur: true }, { uid: "z", nom: "ZIGRE", roleCaisse: "CAISSE", payeur: true }, { uid: "o", nom: "OUATTARA", roleCaisse: "CAISSE", payeur: false }]);
  it("exécutant : caisse habilitée d'abord", () => expect(exec).toEqual({ uid: "z", nom: "ZIGRE" }));
  it("transport : une ligne de trajet, circuit N1 → RH → RAF → SOULAMA", () => {
    const { v } = demandeTransport({ trajet: "Tongon → Abidjan (repos)", sens: "repos", site: "Tongon", montant: "15000", wave: "07 00 00 00 01" }, { nom: u.nom, date: "2026-12-12", executant: exec });
    const d = creerDemande(v, u, config, { now: Date.now(), num: "LS-2612-001", photos: [] });
    expect(d.groupe).toEqual([{ lib: "Tongon → Abidjan (repos)", sens: "repos", nom: "KOUAME YAO", wave: "0700000001", montant: 15000 }]);
    expect(d.circuit.map((e) => e.label)).toEqual(["Validation N1", "Validation RH (YTE FATIMAH KPILE)", "Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
  });
  it("avance ou prêt : demande de la Caisse au nom du chauffeur", () => {
    const { v } = demandeAvance({ sorte: "pret", motif: "Frais de scolarité", montant: 50000, wave: "0700000001" }, { nom: u.nom, date: "2026-12-12", site: "Tongon", executant: exec });
    const d = creerDemande(v, u, config, { now: Date.now(), num: "LS-2612-002", photos: [] });
    expect(d.type).toBe("pret");
    expect(d.objet).toBe("Prêt : Frais de scolarité");
  });
  it("refus clairs", () => {
    expect(demandeTransport({ trajet: "x", site: "Tongon", montant: 1, wave: "0700000001" }, { nom: "A" }).erreur).toMatch(/trajet/);
    expect(demandeTransport({ trajet: "Tongon → Abidjan", sens: "repos", site: "Tongon", montant: 1, wave: "12" }, { nom: "A" }).erreur).toMatch(/Wave/);
    expect(demandeAvance({ sorte: "avance", motif: "Besoin urgent", montant: 0, wave: "0700000001" }, { nom: "A" }).erreur).toMatch(/montant/);
  });
});

describe("ÉPI et résumé du mois", () => {
  it("ÉPI cochés et autre équipement", () => {
    expect(signalementEpi({ articles: ["Gants", "Inconnu"], autre: "Torche", site: "Tongon" }).s.articles).toEqual(["Gants", "Torche"]);
    expect(signalementEpi({ site: "Tongon" }).erreur).toMatch(/Cochez/);
  });
  it("jours et rations du mois", () => {
    const r = resumeMois([{ date: "2026-12-01", travail: true, etat: "validee" }, { date: "2026-12-02", travail: false, etat: "declaree" }, { date: "2026-11-30", travail: true }],
      [{ date: "2026-12-01", nature: "Ration", montant: 5000 }, { date: "2026-12-03", nature: "Transport", montant: 15000 }], "2026-12");
    expect(r).toEqual({ jours: 2, travail: 1, confirmes: 1, rations: 5000, nbRations: 1 });
  });
});
