import { describe, it, expect } from "vitest";
import {
  uidsHseDe, messageAccident, messageIncidentPneu, controleAlcoolRecent, defautsRepetes, chauffeursSansRapport,
  sitesSansCauserie, stocksSousSeuil, piecesHse, aSignaler, messagesDuMatin,
} from "./alertes.js";

describe("Notifications HSE (21/12/2026)", () => {
  it("destinataires : tous les comptes HSE actifs, M. ANKRA et les responsables HSE des Opérations", () => {
    const users = [
      { uid: "h1", roleCaisse: "HSE", nom: "AGENT A" }, { uid: "h2", roleCaisse: "HSE", nom: "AGENT B", actif: false },
      { uid: "a", roleCaisse: "SUP", nom: "ANKRA KOMET YVES EMMANUEL (Responsable HSE)" }, { uid: "x", roleCaisse: "RAF", nom: "AUTRE" },
    ];
    expect(uidsHseDe(users, { hse: [{ uid: "o1" }] }).sort()).toEqual(["a", "h1", "o1"]);
  });

  it("accident et incident pneu : textes lisibles, urgents", () => {
    const m = messageAccident({ camion: "AA-123-BC01", site: "Tongon", accident_type: "collision", accident_gravite: "grave", accident_immobilise: true, description: "Choc arrière", maintenancier: "KOUASSI Jean (Maintenancier)" });
    expect(m.titre).toContain("Collision");
    expect(m.corps).toContain("gravité grave");
    expect(m.corps).toContain("immobilisé");
    expect(m.corps).toContain("KOUASSI Jean.");
    expect(m.urgent).toBe(true);
    expect(messageIncidentPneu({ camion: "X", incident_type: "eclatement", position_pneu: "R1GE" })).toMatchObject({ urgent: true });
    expect(messageIncidentPneu({ camion: "X", incident_type: "crevaison" }).urgent).toBe(false);
  });

  it("reprise après alcool : contrôle positif ou refus des 3 jours précédents, noms dans le désordre", () => {
    const rapports = [
      { date: "2026-12-19", site: "Tongon", controles: [{ nom: "Jean Kouassi", alcool: "positif" }] },
      { date: "2026-12-15", site: "Tongon", controles: [{ nom: "YAO PAUL", alcool: "refus" }] },
      { date: "2026-12-20", site: "Tongon", controles: [{ nom: "KONE ALI", alcool: "positif", annule: { motif: "erreur" } }] },
    ];
    expect(controleAlcoolRecent({ rapports, nom: "KOUASSI JEAN", date: "2026-12-21" })).toMatchObject({ date: "2026-12-19", alcool: "positif" });
    expect(controleAlcoolRecent({ rapports, nom: "YAO PAUL", date: "2026-12-21" })).toBeNull();
    expect(controleAlcoolRecent({ rapports, nom: "KONE ALI", date: "2026-12-21" })).toBeNull();
  });

  it("défaut répété : 3 jours de suite, une seule alerte par série, jamais les points graves", () => {
    const d = (date, rep, v = "AA-123-BC01") => ({ date, vehicule: v, site: "Tongon", reponses: rep });
    const docs = [d("2026-12-18", { extincteur: "non", freins: "non" }), d("2026-12-19", { extincteur: "non" }), d("2026-12-20", { extincteur: "non", feux: "non" })];
    expect(defautsRepetes(docs, "2026-12-20")).toEqual([{ vehicule: "AA-123-BC01", site: "Tongon", points: [expect.stringContaining("extincteur")] }]);
    expect(defautsRepetes([...docs, d("2026-12-17", { extincteur: "non" })], "2026-12-20")).toEqual([]); // 4e jour : déjà signalé
    expect(defautsRepetes(docs.slice(1), "2026-12-20")).toEqual([]);
  });

  it("chauffeurs sans rapport du soir : avec camion, fin de journée non pointée, ni siège ni retournée", () => {
    const j = [
      { nom: "A", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, soir: { etat: "non_renseignee" } },
      { nom: "B", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-2" }, soir: { etat: "declaree" } },
      { nom: "C", site: "Tongon", situation: "sans_camion", soir: { etat: "non_renseignee" } },
      { nom: "D", site: "Siège LS", situation: "en_fonction_camion", details: { vehicule: "AA-3" } },
      { nom: "E", site: "Gabiadji", situation: "en_fonction_camion", details: { vehicule: "AA-4" }, etat: "retournee" },
      { nom: "F", site: "Gabiadji", situation: "en_fonction_camion", details: { vehicule: "AA-5" }, soir: { etat: "declaree" },
        second: { situation: "en_fonction_camion", details: { vehicule: "AA-5" }, soir: { etat: "attendu" } } },
    ];
    expect(chauffeursSansRapport(j)).toEqual([
      { site: "Gabiadji", chauffeurs: [{ nom: "F", vehicule: "AA-5 (nuit)" }] },
      { site: "Tongon", chauffeurs: [{ nom: "A", vehicule: "AA-1" }] },
    ]);
  });

  it("quart d'heure sécurité : site actif sans causerie depuis 7 jours", () => {
    const rapports = [
      { date: "2026-12-18", site: "Tongon", activites: [{ type: "causerie" }] },
      { date: "2026-12-10", site: "Gabiadji", activites: [{ type: "causerie" }] },
      { date: "2026-12-19", site: "Gabiadji", activites: [{ type: "supervision" }, { type: "causerie", annule: true }] },
    ];
    expect(sitesSansCauserie({ rapports, sitesActifs: ["Tongon", "Gabiadji", "PFO-Bouna", "Siège LS"], date: "2026-12-20" }))
      .toEqual([{ site: "Gabiadji", dernier: "2026-12-10" }, { site: "PFO-Bouna", dernier: null }]);
  });

  it("ÉPI au seuil, pièces de sécurité qui expirent, rappel au plus une fois par semaine", () => {
    const s = stocksSousSeuil([
      { site: "Tongon", rubrique: "epi", designation: "Casque", quantite: 0, seuil: 2 },
      { site: "Tongon", rubrique: "epi", designation: "Gants", quantite: 10, seuil: 2 },
      { site: "Tongon", rubrique: "vie", designation: "Matelas", quantite: 0, seuil: 2 },
    ]);
    expect(s).toEqual([expect.objectContaining({ article: "Casque", rupture: true })]);
    const p = piecesHse({ date: "2026-12-21", salaries: new Map([["LS-2", { statut: "sorti" }]]), documents: [
      { matricule: "LS-1", nom: "A", type: "permis", fin: "2027-01-10", statut: "valide" },
      { matricule: "LS-1", nom: "A", type: "habilitation", fin: "2026-12-01", statut: "a_verifier" },
      { matricule: "LS-1", nom: "A", type: "permis", fin: "2026-12-30", statut: "remplace" },
      { matricule: "LS-2", nom: "B", type: "permis", fin: "2026-12-25", statut: "valide" },
      { matricule: "LS-3", nom: "C", type: "identite", fin: "2026-12-25", statut: "valide" },
      { matricule: "LS-4", nom: "D", type: "aptitude", fin: "2027-06-01", statut: "valide" },
    ] });
    expect(p.map((x) => [x.nom, x.type, x.expire])).toEqual([["A", "Habilitation / certification", true], ["A", "Permis de conduire", false]]);
    expect(aSignaler(p, { [p[0].cle]: "2026-12-18" }, "2026-12-21")).toEqual([p[1]]);
    expect(aSignaler(p, { [p[0].cle]: "2026-12-14" }, "2026-12-21")).toEqual(p);
  });

  it("messages du matin : un par liste non vide", () => {
    const m = messagesDuMatin({ date: "2026-12-21", veille: "2026-12-20",
      sansRapport: [{ site: "Tongon", chauffeurs: [{ nom: "A", vehicule: "AA-1" }] }],
      causeries: [{ site: "Gabiadji", dernier: null }] });
    expect(m.map((x) => x.cle)).toEqual(["sans-rapport", "causeries"]);
    expect(m[0].titre).toContain("1 chauffeur(s) sans rapport du soir — 20/12/2026");
    expect(m[0].corps).toContain("Tongon : A (AA-1)");
  });
});
