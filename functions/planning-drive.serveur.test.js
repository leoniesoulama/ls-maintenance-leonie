// Reprise des plannings du Drive (12/12/2026), base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({ path: chemin, id: chemin.split("/").pop(), get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }) });
const match = (k, champ, op, v) => (op === "in" ? v.includes(base.get(k)[champ]) : base.get(k)[champ] === v);
const collectionRef = (nom) => ({
  doc: (id) => docRef(`${nom}/${id || `auto${++n}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && !k.slice(nom.length + 1).includes("/")).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }),
  where: (champ, op, v) => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && match(k, champ, op, v)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }),
});
const batch = () => {
  const w = [];
  return { set: (r, d, o) => w.push([r.path, d, o]), commit: async () => w.forEach(([p, d, o]) => {
    if (o?.merge && d.ajouts?.__union) base.set(p, { ...(base.get(p) || {}), ajouts: [...(base.get(p)?.ajouts || []), ...d.ajouts.__union] });
    else base.set(p, o?.merge ? { ...(base.get(p) || {}), ...d } : d);
  }) };
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => ({ doc: docRef, collection: collectionRef, batch, getAll: async (...refs) => Promise.all(refs.map((r) => r.get())) }),
  FieldValue: { arrayUnion: (...v) => ({ __union: v }) },
}));

const { repriseDrive } = await import("./planning-drive.js");
const u = { uid: "dg", nom: "SOULAMA LEONIE", c: "DG" };
const NOW = Date.UTC(2026, 11, 12, 12);
const reprise = {
  source: "test",
  cases: [
    { nom: "KONATE OUMAR", date: "2026-12-10", c: "J", s: "PFO Soubré", e: "AA-034-CK", fonction: "CHAUFFEUR" },
    { nom: "KONATE OUMAR", date: "2026-12-11", c: "J", s: "PFO Soubré", e: "AA-034-CK", fonction: "CHAUFFEUR" },
    { nom: "ZONGO RICHARD", date: "2026-12-11", c: "N", s: "Bouna", fonction: "CHAUFFEUR" },
    { nom: "FOUGNIGUE", date: "2026-12-11", c: "J", s: "Tongon" },
    { nom: "RETIRE X", date: "2026-12-11", c: "J", s: "Tongon" },
  ],
  personnes: [],
  vehicules: [
    { immat: "AA-034-CK", site: "PFO Soubré", date: "2026-12-11" },
    { immat: "AA-033-CK", site: "Tongon", date: "2026-12-11" },
    { immat: "215LC01", site: "Tongon", date: "2026-12-11", sousTraitant: true },
  ],
};

beforeEach(() => {
  base.clear();
  base.set("planning/OUMAR KONATE", { nom: "OUMAR KONATE", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-11-01" });
  base.set("planning_lignes/2026-12_OUMAR KONATE", { cle: "OUMAR KONATE", nom: "OUMAR KONATE", mois: "2026-12", j: { 10: { c: "R", s: "Tongon", par: "RH" }, 11: { c: "J", s: "Tongon", src: "pointage", prevu: { c: "J", s: "Tongon" } } } });
  base.set("planning/RETIRE X", { nom: "RETIRE X", retire: true });
  base.set("caisse_config/personnel", { personnel: [{ nom: "OUMAR KONATE", poste: "CHAUFFEUR" }] });
  base.set("ops_affectations/V_AA034CK", { cle: "V_AA034CK", statut: "actif", contexte: "Tongon", depuis: Date.UTC(2026, 10, 1), type: "vehicule", nom: "AA-034-CK" });
  base.set("ops_affectations/V_AA033CK", { cle: "V_AA033CK", statut: "actif", contexte: "Gabiadji", depuis: Date.UTC(2026, 11, 12, 9), type: "vehicule", nom: "AA-033-CK" });
});

describe("reprise des plannings du Drive", () => {
  it("l'aperçu n'écrit rien", async () => {
    const avant = new Map(base);
    const r = await repriseDrive(reprise, u, { maintenant: NOW });
    expect(r.apercu).toBe(true);
    expect(r.cases).toBe(3);
    expect(r.sitesAjoutes).toEqual(["Bouna"]);
    expect(r.ignores).toEqual(["FOUGNIGUE"]);
    expect(r.retires).toEqual(["RETIRE X"]);
    expect(base).toEqual(avant);
  });
  it("écrit les cases (RH en prévu), inscrit d'office, pose les affectations, garde la plus récente", async () => {
    const r = await repriseDrive(reprise, u, { ecrire: true, maintenant: NOW });
    const k = base.get("planning_lignes/2026-12_OUMAR KONATE").j;
    expect(k["10"]).toMatchObject({ c: "J", s: "PFO Soubré", e: "AA-034-CK", src: "drive", prevu: { c: "R", par: "RH" } });
    expect(k["11"]).toMatchObject({ c: "J", s: "PFO Soubré", src: "drive", prevu: { c: "J", s: "Tongon" } });
    expect(base.get("planning/ZONGO RICHARD")).toMatchObject({ site: "Bouna", origine: "drive", poste: "chauffeur" });
    expect(base.get("planning_lignes/2026-12_ZONGO RICHARD").j["11"]).toMatchObject({ c: "N", src: "drive" });
    expect(base.get("config/sites").ajouts).toEqual(["Bouna"]);
    expect(base.get("ops_affectations/V_AA034CK")).toMatchObject({ contexte: "PFO Soubré", origine: "drive" });
    expect(base.get("ops_affectations/V_AA033CK").contexte).toBe("Gabiadji");
    expect(base.get("ops_affectations/V_ST215LC01")).toMatchObject({ contexte: "Tongon", sousTraitant: "Sous-traitant" });
    expect(base.get("ops_affectations/P_OUMAR_KONATE")).toMatchObject({ contexte: "PFO Soubré", depuis: Date.parse("2026-12-10T08:00:00Z") });
    expect(r.affectations.ignorees.map((x) => x.nom)).toEqual(["AA-033-CK"]);
    expect([...base.keys()].some((x) => x.startsWith("ops_mouvements/"))).toBe(true);
    // Relancer : plus rien à écrire dans le planning
    const r2 = await repriseDrive(reprise, u, { maintenant: NOW });
    expect(r2.cases).toBe(0);
    expect(r2.affectations.posees).toEqual([]);
  });
});
