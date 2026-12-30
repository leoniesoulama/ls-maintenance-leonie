import { describe, it, expect } from "vitest";
import { presencesRH, mouvementsRH, dossiersRH, pointagesParSite, reprisesRH, actionsDuMatin, prisePoste, filtrerSite, accesRhAujourdhui, ouvreRhAujourdhui } from "./aujourdhui.js";
import { indicateursRecrutement, controlerCandidature, nettoyerCandidature, controlerEntretien, nettoyerEntretien, deciderCandidature } from "./recrutement.js";

const D = "2026-12-16";
const cases = (m) => new Map(Object.entries(m));
const p = (nom, cle = `n:${nom}`, fonction = "CHAUFFEUR") => ({ cle, nom, fonction });

describe("Présences et pointages", () => {
  const participants = [p("KONE ALI"), p("DIALLO SEYDOU"), p("BAMBA MOUSSA"), p("TRAORE ISSA"), p("SORO PAUL"), p("YAO JEAN")];
  const jours = [
    { date: D, cle: "n:KONE ALI", nom: "KONE ALI", situation: "en_fonction_camion", etat: "validee", site: "Tongon", service: "jour", declaration: { recuLe: Date.parse(`${D}T07:10:00Z`) } },
    { date: D, cle: "n:DIALLO SEYDOU", nom: "DIALLO SEYDOU", situation: "sans_camion", etat: "declaree", site: "Tongon", declaration: { recuLe: Date.parse(`${D}T07:40:00Z`) } },
    { date: D, cle: "n:SORO PAUL", nom: "SORO PAUL", situation: "repos", etat: "validee", site: "Tongon" },
  ];
  const c = cases({
    "BAMBA MOUSSA": { [D]: { c: "N", s: "Tongon", src: "drive" } },
    "TRAORE ISSA": { [D]: { c: "J", s: "Tongon", src: "rh" } },
    "YAO JEAN": { [D]: { c: "C", s: "Tongon" } },
  });
  const r = presencesRH({ date: D, heure: "08:00", aujourdhui: D, participants, jours, cases: c, superviseurs: (s) => (s === "Tongon" ? ["STONE"] : []) });
  it("à 8 h, le poste de nuit (18 h) n'est pas encore attendu : il reste parmi les affectés du site", () => {
    expect(r.attendus.map((l) => l.nom)).not.toContain("BAMBA MOUSSA");
    expect(r.plusTard.map((l) => l.nom)).toEqual(["BAMBA MOUSSA"]);
    expect(r.plusTard[0].prise).toBe("18:00");
  });
  it("à 18 h, il entre dans les attendus, sans pointage", () => {
    const soir = presencesRH({ date: D, heure: "18:00", aujourdhui: D, participants, jours, cases: c });
    expect(soir.attendus.find((l) => l.nom === "BAMBA MOUSSA")?.statut).toBe("sans_pointage");
  });
  it("un seul statut par personne ; attendus = confirmés + à valider + sans pointage", () => {
    const n = (s) => r.attendus.filter((l) => l.statut === s).length;
    expect(n("confirme") + n("a_valider") + n("sans_pointage")).toBe(r.attendus.length);
    expect(n("confirme")).toBe(1); expect(n("a_valider")).toBe(1);
    expect(r.attendus.find((l) => l.nom === "TRAORE ISSA").statut).toBe("sans_pointage");
    expect(r.attendus.find((l) => l.nom === "KONE ALI").superviseur).toBe("STONE");
  });
  it("repos et congé au pointage ou au planning ne sont pas attendus", () => {
    expect(r.repos.map((l) => l.nom)).toEqual(["SORO PAUL"]);
    expect(r.conge.map((l) => l.nom)).toEqual(["YAO JEAN"]);
  });
  it("jour passé : toute la journée compte", () => {
    const hier = presencesRH({ date: D, heure: "08:00", aujourdhui: "2026-12-17", participants, jours, cases: c });
    expect(hier.plusTard).toHaveLength(0);
  });
  it("congé maladie enregistré par la RH = arrêt, avec la reprise", () => {
    const x = presencesRH({ date: D, heure: "09:00", aujourdhui: D, participants: [p("TRAORE ISSA")], cases: c,
      conges: [{ agent: "TRAORE ISSA", nature: "maladie", statut: "justificatif_attente", jours: [D], debut: D, fin: "2026-12-18" }] });
    expect(x.arret[0]).toMatchObject({ nom: "TRAORE ISSA", fin: "2026-12-18", reprise: "2026-12-19" });
    expect(reprisesRH({ date: D, absents: x.arret })).toHaveLength(1);
  });
  it("tableau par site : site non planifié signalé", () => {
    const t = pointagesParSite(r.attendus, r.plusTard, jours);
    const tg = t.find((x) => x.site === "Tongon");
    expect(tg.attendus).toBe(r.attendus.filter((l) => l.site === "Tongon").length);
    expect(tg.a_valider).toBe(1);
    expect(filtrerSite(r.attendus, "Tongon").filter((l) => l.statut === "a_valider").map((l) => l.nom)).toEqual(["DIALLO SEYDOU"]);
  });
  it("prise de poste de Tongon Machine : 6 h le jour", () => {
    expect(prisePoste("Tongon Machine", "jour")).toBe("06:00");
    expect(prisePoste("Tongon", "nuit")).toBe("18:00");
  });
});

describe("Montées, descentes, relèves", () => {
  const demandes = [
    { id: "t1", num: "LS-1", type: "transport", statut: "valide", date: D, paiement: { at: 1 }, groupe: [{ nom: "KONE ALI", sens: "remontee", lib: "Remontée sur Tongon" }, { nom: "DIALLO SEYDOU", sens: "repos", lib: "Départ en repos" }], site: "Tongon" },
    { id: "t2", num: "LS-2", type: "transport", statut: "attente", etape: 1, circuit: [{ niveau: "N1", fait: true }, { niveau: "RH" }], date: D, groupe: [{ nom: "YAO JEAN", sens: "remontee" }], site: "PFO Soubré" },
  ];
  const r = mouvementsRH({ date: D, demandes, jours: [{ date: D, nom: "KONE ALI", etat: "validee", situation: "en_fonction_camion", site: "Tongon" }],
    remplacements: [{ id: "r1", remplace: "SORO PAUL", remplacant: "BAMBA MOUSSA", site: "Tongon", dateDebut: D, statut: "transport_a_completer" }],
    entrees: [{ id: "e1", nom: "TRAORE ISSA", site: "Tongon", statut: "attente_rh", at: Date.parse(`${D}T06:00:00Z`) }] });
  it("montées : transport, remplaçant ; arrivée confirmée par le pointage", () => {
    expect(r.montees.map((l) => l.nom).sort()).toEqual(["BAMBA MOUSSA", "KONE ALI", "YAO JEAN"]);
    expect(r.arrivees.map((l) => l.nom)).toEqual(["KONE ALI"]);
    expect(r.montees.find((l) => l.nom === "BAMBA MOUSSA").remplace).toBe("SORO PAUL");
  });
  it("descentes : transport repos et personne remplacée", () => {
    expect(r.descentes.map((l) => l.nom).sort()).toEqual(["DIALLO SEYDOU", "SORO PAUL"]);
    expect(r.descentes.find((l) => l.nom === "SORO PAUL").remplacant).toBe("BAMBA MOUSSA");
  });
  it("relèves à confirmer : transport à l'étape RH, remplacement sans transport, entrée sur site", () => {
    expect(r.releves.map((l) => l.sorte).sort()).toEqual(["entree", "remplacement", "transport"]);
    const a = actionsDuMatin({ releves: r.releves });
    expect(a).toHaveLength(3);
  });
});

describe("Dossiers à traiter", () => {
  const r = dossiersRH({
    aujourdhui: D,
    salaries: [{ matricule: "LS-1", nom: "KONE ALI", site: "Tongon" }, { matricule: "LS-2", nom: "SORTI", statut: "sorti" }],
    pieces: [{ id: "p1", matricule: "LS-1", type: "habilitation", fin: "2026-12-30", statut: "valide" }, { id: "p2", matricule: "LS-2", type: "permis", fin: "2026-01-01", statut: "valide" }],
    completude: () => ({ manquantes: [{ id: "cni", libelle: "Pièce d'identité" }], aVerifier: [] }),
    demandes: [{ id: "d1", num: "LS-9", type: "ration", statut: "attente", etape: 1, circuit: [{ niveau: "N1", fait: true }, { niveau: "RH" }], lignes: [{}, {}], total: 10000, site: "Tongon", date: D }],
  });
  it("habilitation à échéance ; dossier sorti ignoré ; pièce manquante ; ration à l'étape RH", () => {
    expect(r.habilitations.map((h) => h.nom)).toEqual(["KONE ALI"]);
    expect(r.piecesManquantes.map((h) => h.nom)).toEqual(["KONE ALI"]);
    expect(r.rations[0]).toMatchObject({ demande: "d1", site: "Tongon" });
  });
});

describe("Recrutement", () => {
  const postes = [{ id: "p1", intitule: "Chauffeur", site: "Tongon", etat: "ouvert" }, { id: "p2", intitule: "Comptable", site: "Siège LS", etat: "entretiens" }, { id: "p3", intitule: "X", site: "Tongon", etat: "pourvu" }];
  const candidatures = [{ id: "c1", posteId: "p1", site: "Tongon", nom: "A", statut: "a_examiner", recuLe: D }, { id: "c2", posteId: "p2", site: "Siège LS", nom: "B", statut: "entretien", recuLe: D }];
  const entretiens = [{ id: "e1", date: D, heure: "14:00", candidat: "B", site: "Siège LS", statut: "prevu" }, { id: "e2", date: D, heure: "09:30", candidat: "A", site: "Tongon", statut: "prevu" }, { id: "e3", date: "2026-12-17", heure: "08:00", site: "Tongon", statut: "prevu" }];
  it("postes ouverts, candidatures à examiner, entretiens du jour par heure ; siège sous « Siège LS »", () => {
    const t = indicateursRecrutement({ postes, candidatures, entretiens, date: D });
    expect(t.postesOuverts.map((x) => x.id)).toEqual(["p1", "p2"]);
    expect(t.candidaturesAExaminer.map((x) => x.id)).toEqual(["c1"]);
    expect(t.entretiens.map((x) => x.heure)).toEqual(["09:30", "14:00"]);
    expect(indicateursRecrutement({ postes, candidatures, entretiens, date: D, site: "Siège LS" }).entretiens.map((x) => x.id)).toEqual(["e1"]);
  });
  it("contrôles", () => {
    expect(controlerCandidature(nettoyerCandidature({ posteId: "p1", nom: "Ab", recuLe: D }))).toMatch(/nom/);
    expect(controlerCandidature(nettoyerCandidature({ posteId: "p1", nom: "Kone Ali", cni: "CI0012345", recuLe: D, telephone: "0700000001", cv: { path: "autre/x.pdf" } }))).toMatch(/CV/);
    expect(controlerEntretien(nettoyerEntretien({ candidatureId: "c1", date: D, heure: "10:00", interlocuteur: "Mme YTE" }))).toMatch(/lieu/);
    expect(deciderCandidature({ statut: "a_examiner" }, "refusee").erreur).toMatch(/motif/);
  });
});

describe("Droits", () => {
  it("RH nommée : ouvre directement ; Direction : accès sans ouverture d'office", () => {
    expect(ouvreRhAujourdhui({ uid: "y", nom: "YTE FATIMAH KPILE", roleCaisse: "SUP" }, {})).toBe(true);
    expect(ouvreRhAujourdhui({ uid: "o", nom: "KOUMA OUMOU" }, {})).toBe(true);
    expect(ouvreRhAujourdhui({ uid: "d", nom: "SOULAMA", roleCaisse: "DG" }, {})).toBe(false);
    expect(accesRhAujourdhui({ uid: "d", roleCaisse: "DG" }, {})).toBe(true);
    expect(accesRhAujourdhui({ uid: "x", nom: "KONE", roleCaisse: "SUP" }, {})).toBe(false);
  });
});
