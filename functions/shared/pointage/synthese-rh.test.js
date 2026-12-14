import { describe, it, expect } from "vitest";
import { syntheseJourRH, categorieJournee, comptesJour } from "./synthese-rh.js";

const date = "2026-12-14";
const participants = [
  { cle: "n:A", nom: "AKA PAUL" }, { cle: "n:B", nom: "BAMBA ALI" }, { cle: "n:C", nom: "COULIBALY SEKOU" },
  { cle: "n:D", nom: "DIARRA ZIE" }, { cle: "n:E", nom: "KONE YAYA" },
];
const jours = [
  { cle: "n:A", nom: "AKA PAUL", date, situation: "en_fonction_camion", site: "Tongon", etat: "validee", details: { vehicule: "1791LR01" } },
  { cle: "n:B", nom: "BAMBA ALI", date, situation: "repos", site: "PFO Soubré", etat: "declaree" },
  { cle: "n:C", nom: "COULIBALY SEKOU", date, situation: "sans_camion", site: "Tongon", etat: "retournee" },
  { cle: "n:Z", nom: "YAO HORS LISTE", date, situation: "demi_journee", site: "Gabiadji", etat: "validee" },
];

describe("Situation du jour pour la RH", () => {
  it("au travail, repos, congé RH, pas encore pointé ; site du pointage ou site prévu", () => {
    const r = syntheseJourRH({ date, participants, jours, enConge: ["n:D"], affectations: [{ type: "personne", nom: "KONE YAYA", contexte: "Fonondara/Boundiali" }] });
    const par = Object.fromEntries(r.lignes.map((l) => [l.cle, l]));
    expect(par["n:A"]).toMatchObject({ categorie: "travail", site: "Tongon", vehicule: "1791LR01" });
    expect(par["n:B"]).toMatchObject({ categorie: "repos", etat: "declaree" });
    expect(par["n:C"]).toMatchObject({ categorie: "travail" });
    expect(par["n:D"]).toMatchObject({ categorie: "conge", site: "Site non connu" });
    expect(par["n:E"]).toMatchObject({ categorie: "nonPointe", site: "Fonondara/Boundiali", prevu: "Opérations" });
    expect(par["n:Z"]).toMatchObject({ categorie: "travail", site: "Gabiadji" });
    expect(r.compte).toMatchObject({ travail: 3, repos: 1, conge: 1, nonPointe: 1, total: 6 });
    expect(r.parSite.Tongon).toMatchObject({ travail: 2, total: 2 });
    expect(r.sites.at(-1)).toBe("Site non connu");
  });
  it("catégories et comptes par site", () => {
    expect(categorieJournee({ situation: "malade" })).toBe("malade");
    expect(categorieJournee({ situation: "mission" })).toBe("autre");
    expect(comptesJour([{ site: "X", categorie: "repos" }]).compte.repos).toBe(1);
  });
});
