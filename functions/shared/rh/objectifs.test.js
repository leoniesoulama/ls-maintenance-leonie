import { describe, it, expect } from "vitest";
import { objectifsRH, scoreObjectifs, activiteEquipe, messageObjectifs, lignesRapportJour, lignesRapportMois, releveAllege, etatPourcent, etatNombre } from "./objectifs.js";

const D = "2027-01-20";
const T = (j, h = "18:00") => Date.parse(`${j}T${h}:00Z`);
const NOW = T(D);
const ref = { types: [
  { id: "identite", libelle: "CNI", obligatoirePour: ["chauffeurs", "administratifs"] },
  { id: "permis", libelle: "Permis", obligatoirePour: ["chauffeurs"] },
] };
const sal = (matricule, nom, groupe = "chauffeurs", extra = {}) => ({ matricule, nom, groupe, statut: "actif", ...extra });
const piece = (matricule, type, statut = "valide", extra = {}) => ({ matricule, type, statut, ...extra });
const o = (r, cle) => r.objectifs.find((x) => x.cle === cle);
const calc = (x = {}) => objectifsRH({ date: D, aujourdhui: D, heure: "18:00", maintenant: NOW, referentiel: ref, ...x });

describe("Niveaux", () => {
  it("pourcentage et nombre", () => {
    expect(etatPourcent(100, 100, 90)).toBe("ok");
    expect(etatPourcent(92, 100, 90)).toBe("moyen");
    expect(etatPourcent(50, 100, 90)).toBe("ko");
    expect(etatNombre(0)).toBe("ok");
    expect(etatNombre(2)).toBe("moyen");
    expect(etatNombre(3)).toBe("ko");
    expect(etatNombre(1, 0)).toBe("ko");
  });
});

describe("Dossiers", () => {
  it("dossiers complets : un dossier sans permis, un sorti ignoré", () => {
    const r = calc({
      salaries: [sal("LS-1", "KONE ALI"), sal("LS-2", "YAO JEAN"), sal("LS-3", "BAMBA ISSA", "chauffeurs", { statut: "sorti" }), sal("LS-4", "SORO PAUL", "administratifs")],
      pieces: [piece("LS-1", "identite"), piece("LS-1", "permis"), piece("LS-2", "identite"), piece("LS-4", "identite")],
    });
    const d = o(r, "dossiers_complets");
    expect(d.valeur).toBe(67);
    expect(d.etat).toBe("ko");
    expect(d.lignes.map((l) => l.titre)).toEqual(["YAO JEAN"]);
    expect(d.lignes[0].sous).toContain("Manque : Permis");
    expect(d.priorite).toBe(true);
  });
  it("pièce à vérifier depuis plus de 48 h", () => {
    const r = calc({ salaries: [sal("LS-1", "KONE ALI")], pieces: [piece("LS-1", "identite", "a_verifier", { depot: { at: T("2027-01-17") } }), piece("LS-1", "permis", "a_verifier", { depot: { at: T(D, "10:00") } })] });
    const p = o(r, "pieces_verifiees");
    expect(p.valeur).toBe(1);
    expect(p.lignes).toHaveLength(2);
    expect(p.lignes[0].alerte).toBe(true);
  });
  it("contrats échus et fin proche ; communautaires ignorés", () => {
    const r = calc({ salaries: [
      sal("LS-1", "KONE ALI", "chauffeurs", { contrat: { type: "cdd", fin: "2027-01-10" } }),
      sal("LS-2", "YAO JEAN", "chauffeurs", { contrat: { type: "cdd", fin: "2027-01-23" } }),
      sal("LS-3", "BAMBA ISSA", "chauffeurs", { communautaire: true, contrat: { type: "cdd", fin: "2027-01-01" } }),
    ] });
    const c = o(r, "contrats");
    expect(c.valeur).toBe(1);
    expect(c.etat).toBe("ko");
    expect(c.lignes.map((l) => l.titre)).toEqual(["KONE ALI", "YAO JEAN"]);
  });
  it("fiches de paie : pas mesurées avant le 10, mesurées après", () => {
    const salaries = [sal("LS-1", "KONE ALI"), sal("LS-2", "YAO JEAN")];
    const pieces = [piece("LS-1", "fiche_paie", "valide", { mois: "2026-12" })];
    expect(o(objectifsRH({ date: "2027-01-05", maintenant: T("2027-01-05"), referentiel: ref, salaries, pieces }), "fiches_paie").etat).toBe("neutre");
    const f = o(calc({ salaries, pieces }), "fiches_paie");
    expect(f.valeur).toBe(50);
    expect(f.etat).toBe("ko");
  });
});

describe("Pointage", () => {
  it("taux de pointage des attendus", () => {
    const attendus = Array.from({ length: 20 }, (_, i) => ({ nom: `P${i}`, statut: i < 19 ? "confirme" : "sans_pointage", site: "Tongon" }));
    const t = o(calc({ attendus }), "taux_pointage");
    expect(t.valeur).toBe(95);
    expect(t.etat).toBe("ok");
    expect(t.lignes).toHaveLength(1);
  });
  it("siège et coursiers : en attente après midi, neutre avant midi", () => {
    const jours = [
      { date: D, nom: "KONE ALI", situation: "sans_camion", etat: "declaree", site: "Siège LS" },
      { date: D, nom: "YAO JEAN", situation: "sans_camion", etat: "declaree", site: "Siège LS", fonction: "COURSIER" },
      { date: D, nom: "SORO PAUL", situation: "sans_camion", etat: "declaree", site: "Tongon" },
      { date: D, nom: "BAMBA ISSA", situation: "sans_camion", etat: "validee", site: "Siège LS" },
    ];
    expect(o(calc({ jours }), "siege_coursiers").valeur).toBe(2);
    expect(o(objectifsRH({ date: D, aujourdhui: D, heure: "09:00", maintenant: T(D, "09:00"), referentiel: ref, jours }), "siege_coursiers").etat).toBe("neutre");
  });
  it("absences saisies en retard et certificats attendus", () => {
    const absences = [{ date: "2027-01-18", at: T("2027-01-18"), agent: "A" }, { date: "2027-01-15", at: T("2027-01-19"), agent: "B" }];
    const a = o(calc({ absences }), "absences_jour");
    expect(a.valeur).toBe(50);
    expect(a.lignes[0].titre).toBe("B");
    const conges = [{ nature: "maladie", statut: "justificatif_attente", at: T("2027-01-16"), agent: "C", debut: "2027-01-16", fin: "2027-01-18" },
      { nature: "maladie", statut: "justificatif_attente", at: T(D, "08:00"), agent: "D" }];
    expect(o(calc({ conges }), "certificats").valeur).toBe(1);
  });
});

describe("Rations, entrées, rotations", () => {
  const circuit = (faitN1, faitRh) => [
    { niveau: "N1", fait: faitN1 ? { at: faitN1, by: { nom: "X" } } : null },
    { niveau: "RH", fait: faitRh ? { at: faitRh, by: { nom: "Y" } } : null },
    { niveau: "RAF", fait: null },
  ];
  it("rations à l'étape RH depuis plus de 24 h", () => {
    const demandes = [
      { id: "a", num: "LS-1", type: "ration", statut: "attente", etape: 1, createdAt: T("2027-01-17"), circuit: circuit(T("2027-01-18"), null), site: "Tongon", total: 50000 },
      { id: "b", num: "LS-2", type: "transport", statut: "attente", etape: 1, createdAt: T(D, "08:00"), circuit: circuit(T(D, "10:00"), null) },
      { id: "c", num: "LS-3", type: "ration", statut: "attente", etape: 2, createdAt: T("2027-01-18", "08:00"), circuit: circuit(T("2027-01-18", "09:00"), T("2027-01-18", "13:00")) },
      { id: "d", num: "LS-4", type: "carburant", statut: "attente", etape: 1, createdAt: T("2027-01-10"), circuit: circuit(T("2027-01-11"), null) },
    ];
    const x = o(calc({ demandes }), "rations_rh");
    expect(x.valeur).toBe(1);
    expect(x.etat).toBe("ko");
    expect(x.lignes.map((l) => l.titre)).toEqual(["LS-1", "LS-2"]);
    expect(x.sous).toContain("temps moyen sur 7 jours : 4 h 00");
  });
  it("entrées chez la RH et rotations", () => {
    const entrees = [
      { nom: "KONE ALI", site: "Tongon", statut: "attente_rh", at: T("2027-01-17"), validations: [{ etape: "coordinateur", at: T("2027-01-18") }] },
      { nom: "YAO JEAN", site: "Tongon", statut: "attente_rh", at: T(D, "12:00") },
      { nom: "SORO PAUL", site: "Tongon", statut: "attente_coordinateur", at: T("2027-01-10") },
    ];
    expect(o(calc({ entrees }), "entrees_rh").valeur).toBe(1);
    const r = calc({ arrivees: [{ nom: "A", site: "Tongon", date: "2027-01-18", at: T("2027-01-18"), jours: 3 }, { nom: "B", site: "Tongon", date: D, at: T(D, "09:00") }],
      fins: [{ nom: "C", site: "Tongon", jours: 16, max: 14, depasse: true, prolongation: null }, { nom: "D", jours: 16, max: 14, depasse: true, prolongation: { jusquau: "2027-01-25" } }] });
    expect(o(r, "rotations").lignes.map((l) => l.titre)).toEqual(["A", "C"]);
  });
});

describe("Paie et recrutement", () => {
  it("synthèse de paie : à venir, en retard, arrêtée", () => {
    expect(o(objectifsRH({ date: "2027-01-15", maintenant: T("2027-01-15"), referentiel: ref }), "synthese_paie").etat).toBe("neutre");
    expect(o(calc(), "synthese_paie").etat).toBe("ko");
    expect(o(calc({ synthese: { arreteLe: "2027-01-19" } }), "synthese_paie").etat).toBe("ok");
    expect(o(calc({ synthese: { arreteLe: "2027-01-20" } }), "synthese_paie").etat).toBe("moyen");
  });
  it("entretiens sans suite et tests à noter", () => {
    const r = calc({ entretiens: [{ statut: "prevu", date: "2027-01-18", candidat: "KOUADIO" }, { statut: "prevu", date: D, candidat: "X" }],
      passages: [{ statut: "envoye", fin: T("2027-01-17"), candidat: { nom: "AKA" }, titre: "Test" }, { statut: "envoye", fin: T(D, "08:00"), candidat: { nom: "B" } }] });
    expect(o(r, "entretiens").lignes.map((l) => l.titre)).toEqual(["KOUADIO"]);
    expect(o(r, "tests_corriges").valeur).toBe(1);
  });
});

describe("Score, message, rapports", () => {
  it("score sur les objectifs mesurés seulement", () => {
    expect(scoreObjectifs([{ etat: "ok" }, { etat: "ko" }, { etat: "neutre" }, { etat: "moyen" }])).toEqual({ atteints: 1, mesures: 3, pourcent: 33, aCorriger: 1 });
  });
  it("message du soir et activité de l'équipe", () => {
    const r = calc({ salaries: [sal("LS-2", "YAO JEAN")], pieces: [piece("LS-2", "identite")] });
    const m = messageObjectifs(r);
    expect(m.titre).toMatch(/^🎯 Objectifs RH du 20\/01\/2027 : \d+ sur \d+ atteints/);
    expect(m.corps).toContain("Dossiers complets");
    const act = activiteEquipe([{ uid: "u1", nom: "SORO AMI", type: "decisionPointage" }, { uid: "u1", type: "decisionPointage" }, { uid: "u9", nom: "AUTRE", type: "creerDemande" }],
      [{ uid: "u1", nom: "SORO AMI" }, { uid: "u2", nom: "KOFFI AWA" }]);
    expect(act[0]).toMatchObject({ nom: "SORO AMI", total: 2 });
    expect(act[1]).toMatchObject({ nom: "KOFFI AWA", total: 0 });
    const lignes = lignesRapportJour(r, { activite: act });
    expect(lignes[0][0]).toContain("20/01/2027");
    expect(lignes.some((l) => l[0] === "SORO AMI")).toBe(true);
    const rel = releveAllege(r, act);
    expect(rel.objectifs[0].sens).toBeTruthy();
    const mois = lignesRapportMois([rel, { ...rel, date: "2027-01-21" }], "2027-01");
    expect(mois[0][0]).toContain("janvier 2027");
    expect(mois.find((l) => l[0] === "Dossiers complets (CNI, permis…)")[3]).toBe(2);
  });
});
