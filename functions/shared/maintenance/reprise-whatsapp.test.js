// Reprise de l'historique du groupe WhatsApp de la Maintenance (27/12/2026). Noms fictifs.
import { describe, it, expect } from "vitest";
import { saisiesDepuisReprise, idSaisieReprise, nettoyerRapports, AUTEUR_REPRISE } from "./reprise-whatsapp.js";
import { texteIntervention } from "./intervention.js";
import { indexSaisies } from "../rations/maintenance.js";
import { incidentsMaintenance } from "../rh/tracabilite.js";

const registre = [{ id: "AA-078-JV01", alias: [] }, { id: "441-WWCI-01", alias: ["441WWCI01"] }, { id: "57N00168", alias: [] }];
const personnel = [
  { nom: "KOFFI ALAIN", categorie: "MAINTENANCE", poste: "MECANICIEN" },
  { nom: "YAO KOUAME SERGE", categorie: "MAINTENANCE", poste: "ELECTRICIEN" },
  { nom: "TRAORE BEMA", categorie: "MAINTENANCE", poste: "SUPERVISEUR DE MAINTENANCE" },
  { nom: "DIALLO MOUSSA", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR" },
];
const r = (x) => ({ id: x.id, sorte: "reparation", date: "2026-10-10", message: "2026-10-10T18:30", plaque: "AA078JV", site: "Tongon",
  chauffeur: "", panne: "", cause: "", travaux: "", intervenants: [], intervenantsTexte: "", km: null, heures: null, debut: "", fin: "", etat: "", statut: "", ...x });
const donnees = { rapports: [
  r({ id: "p1", sorte: "panne", date: "2026-10-08", message: "2026-10-08T07:00", panne: "Courroie d'alternateur coupée", chauffeur: "Diallo Moussa", declaration: true }),
  r({ id: "r1", travaux: "Remplacement de la courroie", panne: "Courroie coupée", intervenants: ["KOFFI ALAIN", "SERGE", "TRAORE BEMA"], debut: "09:00", fin: "10:30", km: 70110 }),
  r({ id: "p2", sorte: "panne", date: "2026-10-01", plaque: "441", panne: "Phare droit hors service" }),
  r({ id: "g1", sorte: "graissage", plaque: "57N00168", engin: true, travaux: "Graissage complet", intervenants: ["KOFFI ALAIN"] }),
  r({ id: "v1", sorte: "vidange", plaque: "999XX01", travaux: "Vidange moteur", intervenants: ["PRESTATAIRE INCONNU"] }),
] };

describe("reprise du groupe WhatsApp de la Maintenance", () => {
  it("transforme chaque rapport en saisie terminée, sans auteur réel", () => {
    const res = saisiesDepuisReprise(donnees, { registre, personnel, maintenant: 1 });
    expect(res.saisies).toHaveLength(5);
    const rep = res.saisies.find((s) => s.id === idSaisieReprise("r1"));
    expect(rep).toMatchObject({ type: "reparation", camion: "AA-078-JV01", statut: "termine", maintenancier: AUTEUR_REPRISE, reprise: "whatsapp",
      km: 70110, duration_ms: 90 * 60000, ts: "2026-10-10T18:30:00.000Z" });
    // « SERGE » : un seul maintenancier porte ce prénom ; le superviseur n'est jamais intervenant
    expect(rep.reparateurs).toEqual(["KOFFI ALAIN", "YAO KOUAME SERGE"]);
    expect(res.intervenants.encadrement.map((x) => x.nom)).toEqual(["TRAORE BEMA"]);
    expect(res.saisies.find((s) => s.reprise_sorte === "graissage")).toMatchObject({ type: "maintenance_journaliere", camion: "57N00168" });
    const v = res.saisies.find((s) => s.reprise_sorte === "vidange");
    expect(v).toMatchObject({ type: "vidange", hors_registre: true });
    expect(v.reparateurs).toBeUndefined();
    expect(res.horsRegistre).toEqual(["999XX01"]);
  });
  it("close une panne par la réparation qui suit, sinon « suite non indiquée »", () => {
    const res = saisiesDepuisReprise(donnees, { registre, personnel });
    const p1 = res.saisies.find((s) => s.id === idSaisieReprise("p1"));
    expect(p1).toMatchObject({ type: "panne", statut: "termine", closed_at: "2026-10-10T18:30:00.000Z", chauffeur_nom: "DIALLO MOUSSA", suite_reprise: idSaisieReprise("r1") });
    expect(p1.reparateurs).toEqual(["KOFFI ALAIN", "YAO KOUAME SERGE"]);
    const p2 = res.saisies.find((s) => s.id === idSaisieReprise("p2"));
    expect(p2).toMatchObject({ camion: "441-WWCI-01", cloture_inconnue: true, duration_ms: null });
    expect(res.pannesSansSuite).toBe(1);
    expect(texteIntervention(p2)).toMatchObject({ ferme: true });
    expect(texteIntervention(p2).aCompleter).toBeFalsy();
    expect(texteIntervention(p1).texte).toMatch(/Réparée par KOFFI ALAIN/);
  });
  it("ne reprend ni ce qui est déjà saisi dans l'application, ni ce qui est déjà repris", () => {
    const existants = [
      { id: "x", type: "reparation", camion: "AA-078-JV01", ts: "2026-10-10T08:00:00.000Z" },
      { id: idSaisieReprise("p2"), type: "panne", camion: "441-WWCI-01", ts: "2026-10-01T12:00:00.000Z", reprise: "whatsapp" },
    ];
    const res = saisiesDepuisReprise(donnees, { registre, personnel, existants });
    expect(res.saisies.map((s) => s.id)).not.toContain(idSaisieReprise("r1"));
    expect(res.saisies.map((s) => s.id)).not.toContain(idSaisieReprise("p2"));
    expect(res.ignorees).toEqual({ dejaDansAppli: 1, dejaImportees: 1 });
  });
  it("ne compte pas comme du travail saisi, ni dans les signaux RH", () => {
    const res = saisiesDepuisReprise(donnees, { registre, personnel });
    const idx = indexSaisies({ entries: res.saisies.map((s) => ({ ...s, date: s.ts.slice(0, 10) })) });
    expect([...idx.keys()].some((k) => /KOFFI/.test(k))).toBe(false);
    expect(incidentsMaintenance(res.saisies)).toEqual([]);
  });
  it("écarte les rapports incomplets", () => {
    expect(nettoyerRapports({ rapports: [{ id: "a", sorte: "inconnue", date: "2026-10-01", plaque: "X" }, { id: "b", sorte: "panne", date: "hier", plaque: "X" }] })).toEqual([]);
  });
});
