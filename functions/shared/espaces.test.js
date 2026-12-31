import { describe, it, expect } from "vitest";
import { espaceDe, estEncadrement, cartesAutorisees, rechercherAccueil, prochaineMontee, peutDemanderPaiement, agentSuiviCompte } from "./espaces.js";

const cfgs = { cfgOps: { acteurUids: ["sup1"] }, cfgRH: { habiliteUids: ["rh1"] }, cfgParametres: { gestionnaire: { uid: "par1" } }, cfgPointage: { superviseurUids: ["pt1"] } };

describe("espaceDe", () => {
  it("chauffeur (compte terrain) → terrain", () => {
    expect(espaceDe({ uid: "c1", terrain: true }, { categorie: "CONDUITE POIDS LOURDS" }, cfgs)).toBe("terrain");
  });
  it("débâcheur (manutention) → terrain", () => {
    expect(espaceDe({ uid: "d1", terrain: true }, { categorie: "MANUTENTION", poste: "DEBACHEUR" }, cfgs)).toBe("terrain");
  });
  it("maintenancier (saisie ou catégorie MAINTENANCE) → atelier", () => {
    expect(espaceDe({ uid: "m1", roleMaintenance: "saisie" }, {}, cfgs)).toBe("atelier");
    expect(espaceDe({ uid: "m2", roleMaintenance: "consultation" }, { categorie: "Maintenance" }, cfgs)).toBe("atelier");
  });
  it("encadrement seulement sur habilitation explicite", () => {
    expect(espaceDe({ uid: "m3", roleMaintenance: "responsable" }, { categorie: "MAINTENANCE" }, cfgs)).toBe("general");
    expect(espaceDe({ uid: "sup1", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE" }, cfgs)).toBe("general");
    expect(espaceDe({ uid: "x", roleCaisse: "TECH" }, { categorie: "MAINTENANCE" }, cfgs)).toBe("general");
    expect(estEncadrement({ uid: "y", roleCaisse: "SUP" }, cfgs)).toBe(false);
    expect(estEncadrement({ uid: "rh1" }, cfgs)).toBe(true);
    expect(estEncadrement({ uid: "par1" }, cfgs)).toBe(true);
    expect(estEncadrement({ uid: "pt1" }, cfgs)).toBe(true);
  });
  it("agent administratif sans habilitation → accueil général", () => {
    expect(espaceDe({ uid: "a1", roleCaisse: "SUP" }, { categorie: "ADMINISTRATION" }, cfgs)).toBe("general");
  });
  it("chauffeur avec un rôle Caisse de demandeur reste sur le terrain", () => {
    expect(espaceDe({ uid: "c2", roleCaisse: "SUP" }, { categorie: "CONDUITE D'ENGINS" }, cfgs)).toBe("terrain");
  });
  it("sans session → null", () => { expect(espaceDe(null)).toBe(null); });
  it("superviseurs et assistants classés en Maintenance → accueil général", () => {
    expect(espaceDe({ uid: "s", roleCaisse: "SUP", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE", poste: "ASSISTANT SUPERVISEUR" }, cfgs)).toBe("general");
    expect(espaceDe({ uid: "s2", roleCaisse: "SUP", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE", poste: "Superviseur site " }, cfgs)).toBe("general");
    expect(espaceDe({ uid: "m", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE", poste: "AIDE MAINTENANCIER" }, cfgs)).toBe("atelier");
  });
  it("coursier, même classé en Maintenance (cas de M. Namory) → son espace coursier, jamais l'atelier", () => {
    expect(espaceDe({ uid: "n", roleCaisse: "COURSIER", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE", poste: "COURSIER MAINTENANCIER" }, cfgs)).toBe("coursier");
    expect(espaceDe({ uid: "d", roleCaisse: "SUP" }, { categorie: "ADMINISTRATION", poste: "Coursier" }, cfgs)).toBe("coursier");
    expect(espaceDe({ uid: "s", support: true, roleCaisse: "COURSIER" }, {}, cfgs)).toBe("general");
  });
});

describe("cartes de l'accueil général", () => {
  it("seules les rubriques autorisées ; Facturation pour le Financier ; Commercial avec le Répertoire", () => {
    const cartes = cartesAutorisees({ modules: ["caisse", "coursiers", "planning"], u: { uid: "a", roleCaisse: "SUP" }, encadrement: false });
    const ks = cartes.map((c) => c.k);
    expect(ks).toEqual(["achats", "rh", "administration", "comptabilite", "taches"]);
    expect(cartes.find((c) => c.k === "administration").rubriques.map((r) => r.k)).toEqual(["coursiers"]);
    const fin = cartesAutorisees({ modules: ["financier"], u: { uid: "r", roleCaisse: "RAF" }, encadrement: true });
    expect(fin.find((c) => c.k === "facturation").rubriques.map((r) => r.k)).toEqual(["recouvrement", "echeancier"]);
    const avec = cartesAutorisees({ modules: ["caisse", "repertoire"], u: { uid: "a", roleCaisse: "SUP" }, encadrement: false });
    expect(avec.find((c) => c.k === "commercial").rubriques.map((r) => r.k)).toEqual(["clients", "demarche"]);
  });
  it("Direction : douze cartes", () => {
    const mods = ["operations", "flotte", "maintenance", "hse", "caisse", "rh", "pointage", "planning", "parametres", "coursiers", "financier", "caisseaa", "repertoire"];
    const cartes = cartesAutorisees({ modules: mods, u: { uid: "dg", roleCaisse: "DG" }, encadrement: true });
    expect(cartes).toHaveLength(12);
  });
  it("Demande de paiement : rôle Caisse et module Caisse", () => {
    expect(peutDemanderPaiement({ roleCaisse: "SUP" }, ["caisse"])).toBe(true);
    expect(peutDemanderPaiement({ roleMaintenance: "saisie" }, ["maintenance"])).toBe(false);
  });
});

describe("recherche de l'accueil", () => {
  const donnees = { sites: ["Tongon", "PFO Soubré"], engins: [{ id: "AA-721-FZ01", marque: "SINOTRUCK" }], personnes: [{ nom: "KONE ALI", poste: "Chauffeur" }] };
  it("respecte les droits", () => {
    const cartes = cartesAutorisees({ modules: ["caisse"], u: { uid: "a", roleCaisse: "SUP" }, encadrement: false });
    expect(rechercherAccueil("AA721", { ...donnees, cartes, modules: ["caisse"] })).toEqual([]);
    expect(rechercherAccueil("kone", { ...donnees, cartes, modules: ["caisse"] })).toEqual([]);
  });
  it("trouve sites, engins (sans tirets), personnes", () => {
    const modules = ["operations", "flotte", "rh"];
    const cartes = cartesAutorisees({ modules, u: { uid: "dg", roleCaisse: "DG" }, encadrement: true });
    expect(rechercherAccueil("soubre", { ...donnees, cartes, modules })[0]).toMatchObject({ sorte: "site", titre: "PFO Soubré" });
    expect(rechercherAccueil("aa721", { ...donnees, cartes, modules }).find((r) => r.sorte === "engin")?.titre).toBe("AA-721-FZ01");
    expect(rechercherAccueil("ali kone", { ...donnees, cartes, modules }).find((r) => r.sorte === "personne")?.titre).toBe("KONE ALI");
  });
});

describe("prochaine montée sur site", () => {
  const auj = "2026-12-16";
  const transport = (payee, extra = {}) => ({ type: "transport", num: "LS-2612-001", date: "2026-12-15", sites: ["Tongon"], statut: payee ? "paye" : "attente",
    paiement: payee ? { at: 1 } : null, groupe: [{ nom: "ALI KONE", sens: "remontee", lib: "Remontée sur Tongon" }], ...extra });
  it("transport payé : montée confirmée avec la date et le site", () => {
    expect(prochaineMontee({ nom: "KONE ALI", aujourdhui: auj, demandes: [transport(true)] })).toMatchObject({ statut: "confirmee", date: "2026-12-15", site: "Tongon" });
  });
  it("transport pas encore payé : date à confirmer", () => {
    expect(prochaineMontee({ nom: "KONE ALI", aujourdhui: auj, demandes: [transport(false)] })).toMatchObject({ statut: "a_confirmer", date: null, site: "Tongon" });
  });
  it("transport refusé ignoré ; départ en repos ignoré", () => {
    const d = transport(true, { statut: "refuse" });
    const r = transport(true, { groupe: [{ nom: "ALI KONE", sens: "repos" }] });
    expect(prochaineMontee({ nom: "KONE ALI", aujourdhui: auj, demandes: [d, r] }).statut).toBe("inconnue");
  });
  it("déjà monté (pointé sur site après le transport) : sur site", () => {
    const pointages = [{ date: "2026-12-16", site: "Tongon", situation: "en_fonction_camion", etat: "validee" }];
    expect(prochaineMontee({ nom: "KONE ALI", aujourdhui: auj, demandes: [transport(true)], pointages })).toMatchObject({ statut: "sur_site", site: "Tongon" });
  });
  it("planning de la RH quand la personne est en repos", () => {
    const cases = { "2026-12-20": { c: "R" }, "2026-12-22": { c: "J", s: "PFO Soubré" } };
    expect(prochaineMontee({ nom: "KONE ALI", aujourdhui: auj, cases })).toMatchObject({ statut: "confirmee", date: "2026-12-22", site: "PFO Soubré", source: "planning" });
  });
  it("remplacement : à confirmer", () => {
    const remplacements = [{ remplacant: "KONE ALI", site: "Gabiadji", dateDebut: "2026-12-18", statut: "transport_a_completer" }];
    expect(prochaineMontee({ nom: "ALI KONE", aujourdhui: auj, remplacements })).toMatchObject({ statut: "a_confirmer", site: "Gabiadji" });
  });
});

import { premierePageService } from "./espaces.js";
describe("premierePageService (19/12/2026)", () => {
  const tous = ["maintenance", "caisse", "operations", "hse", "rh", "pointage", "flotte"];
  const cfgOps = { superviseurs: [{ uid: "sup" }], hse: [{ uid: "hseops" }], maintenance: [{ uid: "mnt" }], coordinateurs: [{ uid: "coord" }] };
  it("Direction et support : l'accueil général", () => {
    expect(premierePageService({ uid: "d", roleCaisse: "DG" }, {}, { cfgOps }, tous)).toBeNull();
    expect(premierePageService({ uid: "s", support: true, roleCaisse: "DG" }, {}, { cfgOps }, tous)).toBeNull();
  });
  it("M. SOULAMA ADAMA → toujours le rapport d'activité (v514)", () => {
    const avec = [...tous, "rapport_jour"];
    expect(premierePageService({ uid: "a", roleCaisse: "DG", nom: "SOULAMA ADAMA" }, {}, { cfgOps }, avec)).toEqual({ module: "rapport_jour", toujours: true });
    expect(premierePageService({ uid: "a", roleCaisse: "DG", nom: "Adama Soulama" }, {}, { cfgOps }, avec)).toEqual({ module: "rapport_jour", toujours: true });
    expect(premierePageService({ uid: "a", roleCaisse: "DG", nom: "SOULAMA ADAMA" }, {}, { cfgOps }, tous)).toBeNull();
    expect(premierePageService({ uid: "l", roleCaisse: "DG", nom: "SOULAMA LEONIE" }, {}, { cfgOps }, avec)).toBeNull();
  });
  it("M. Boris et Loïc → toujours le rapport de la Maintenance (v515)", () => {
    const avec = [...tous, "rapport_maintenance"];
    expect(premierePageService({ uid: "b", roleCaisse: "TECH", nom: "ANOMAN ASSEMIEN BORIS DIDIER" }, {}, { cfgOps }, avec)).toEqual({ module: "rapport_maintenance", toujours: true });
    expect(premierePageService({ uid: "lo", roleCaisse: "SUP", nom: "Loic Kevane Isaac Bouandzi" }, { categorie: "MAINTENANCE" }, { cfgOps }, avec)).toEqual({ module: "rapport_maintenance", toujours: true });
    expect(premierePageService({ uid: "b", roleCaisse: "TECH", nom: "ANOMAN ASSEMIEN BORIS DIDIER" }, {}, { cfgOps }, tous)).toEqual({ module: "maintenance" });
    expect(premierePageService({ uid: "d", roleCaisse: "DG", nom: "SOULAMA LEONIE" }, {}, { cfgOps }, avec)).toBeNull();
  });
  it("service financier → Caisse", () => {
    expect(premierePageService({ uid: "r", roleCaisse: "RAF" }, {}, { cfgOps }, tous)).toEqual({ module: "caisse" });
    expect(premierePageService({ uid: "k", roleCaisse: "CAISSE" }, {}, { cfgOps }, tous)).toEqual({ module: "caisse" });
  });
  it("agent de suivi des convois → Suivi des convois (v509)", () => {
    const cfg = { ...cfgOps, agentsSuivi: [{ uid: "agent" }], dispatcheurs: [{ uid: "agent" }] };
    expect(premierePageService({ uid: "agent" }, {}, { cfgOps: cfg }, tous)).toEqual({ module: "operations", vue: "suivi_convois" });
    // v620 : avec son module épuré, il arrive sur « Rapport caméras »
    expect(premierePageService({ uid: "agent" }, {}, { cfgOps: cfg }, [...tous, "suivi_camera"])).toEqual({ module: "suivi_camera" });
  });
  it("Opérations → Opérations", () => {
    expect(premierePageService({ uid: "o", roleCaisse: "OPS" }, {}, { cfgOps }, tous)).toEqual({ module: "operations" });
    expect(premierePageService({ uid: "coord", roleCaisse: "N1" }, {}, { cfgOps }, tous)).toEqual({ module: "operations" });
    expect(premierePageService({ uid: "sup", roleCaisse: "SUP", roleMaintenance: "responsable" }, {}, { cfgOps }, tous)).toEqual({ module: "operations" });
  });
  it("HSE → HSE, Maintenance → Maintenance, RH → RH aujourd'hui", () => {
    expect(premierePageService({ uid: "h", roleCaisse: "HSE" }, {}, { cfgOps }, tous)).toEqual({ module: "hse" });
    expect(premierePageService({ uid: "t", roleCaisse: "TECH", roleMaintenance: "responsable" }, {}, { cfgOps }, tous)).toEqual({ module: "maintenance" });
    expect(premierePageService({ uid: "mnt", roleMaintenance: "responsable" }, {}, { cfgOps }, tous)).toEqual({ module: "maintenance" });
    expect(premierePageService({ uid: "f", roleCaisse: "SUP" }, {}, { cfgOps }, tous, { ouvreRh: true })).toEqual({ module: "rh", vue: "aujourdhui" });
  });
  it("d'après le poste, seulement un module que la personne a", () => {
    expect(premierePageService({ uid: "x", roleCaisse: "SUP" }, { poste: "Assistante comptable" }, { cfgOps }, tous)).toEqual({ module: "caisse" });
    expect(premierePageService({ uid: "x", roleCaisse: "SUP" }, { poste: "Chargé RHSE" }, { cfgOps }, tous)).toEqual({ module: "hse" });
    expect(premierePageService({ uid: "x", roleCaisse: "SUP" }, { poste: "Assistante comptable" }, { cfgOps }, ["pointage"])).toBeNull();
    expect(premierePageService({ uid: "x", roleCaisse: "SUP" }, { poste: "Secrétaire" }, { cfgOps }, tous)).toBeNull();
  });
  it("terrain, atelier, coursier : leur espace", () => {
    expect(premierePageService({ uid: "c", terrain: true }, {}, { cfgOps }, tous)).toBeNull();
    expect(premierePageService({ uid: "a", roleMaintenance: "saisie" }, { categorie: "MAINTENANCE", poste: "Mécanicien" }, { cfgOps }, tous)).toBeNull();
  });
});

describe("cartes de l'accueil général : directement le tableau de bord (v527)", () => {
  const tous = ["operations", "flotte", "maintenance", "hse", "rh", "caisse", "financier", "repertoire", "rapport_jour", "rapport_maintenance", "rapport_hse", "suivi_pieces", "pointage", "planning", "parametres", "coursiers", "controle", "rapports"];
  const cartes = cartesAutorisees({ modules: tous, u: { uid: "dg", roleCaisse: "DG" }, encadrement: true });
  const premiere = (k) => cartes.find((c) => c.k === k);
  it("les cartes avec un tableau de bord s'ouvrent directement dessus", () => {
    for (const k of ["operations", "flotte", "maintenance", "hse", "achats", "rh", "comptabilite", "commercial", "direction"]) expect(premiere(k).direct, k).toBeTruthy();
    expect(premiere("hse").rubriques[0]).toMatchObject({ module: "hse", vue: "tableau" });
    expect(premiere("maintenance").rubriques[0]).toMatchObject({ module: "maintenance", vue: "home" });
    expect(premiere("rh").rubriques[0]).toMatchObject({ module: "rh", vue: "aujourdhui" });
    expect(premiere("direction").rubriques[0]).toMatchObject({ module: "rapport_jour" });
  });
  it("Administration et Tâches gardent leur liste (pas de tableau de bord commun)", () => {
    expect(premiere("administration").direct).toBeFalsy();
    expect(premiere("taches").direct).toBeFalsy();
  });
});

describe("v631 : agent de suivi des convois sur un compte de chauffeur ou d'opérateur", () => {
  const cfgOps = { agentsSuivi: [{ uid: "a1", nom: "AGENT DE SUIVI" }], acteurUids: ["a1"] };
  const u = { uid: "a1", terrain: true };
  const compte = { categorie: "CONDUITE D'ENGINS", poste: "OPERATEUR DE PELLE" };
  it("n'est plus envoyé sur l'espace chauffeur", () => {
    expect(agentSuiviCompte(u, { cfgOps })).toBe(true);
    expect(espaceDe(u, compte, { cfgOps })).toBe("general");
  });
  it("arrive sur son module « Rapport caméras »", () => {
    expect(premierePageService(u, compte, { cfgOps }, ["suivi_camera", "operations", "pointage"])).toEqual({ module: "suivi_camera" });
  });
  it("un chauffeur qui n'est pas agent de suivi reste sur son espace", () => {
    expect(agentSuiviCompte({ uid: "c9", terrain: true }, { cfgOps })).toBe(false);
    expect(espaceDe({ uid: "c9", terrain: true }, compte, { cfgOps })).toBe("terrain");
  });
});
