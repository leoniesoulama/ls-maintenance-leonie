// Paiement d'un bloc (Mme SOULAMA, 14/12/2026 : « par bloc de paiement et par type de paiement »), base simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const lire = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() });
const docRef = (chemin) => ({ path: chemin, get: async () => lire(chemin), set: async (v, o) => { base.set(chemin, o?.merge ? { ...(base.get(chemin) || {}), ...v } : v); } });
let auto = 0;
const appliquer = (chemin, v, o) => {
  const avant = base.get(chemin) || {};
  const n = o?.merge ? { ...avant } : {};
  for (const [k, x] of Object.entries(v)) n[k] = x && x.__inc !== undefined ? (Number(avant[k]) || 0) + x.__inc : x;
  base.set(chemin, n);
};
const collectionRef = (nom) => ({
  doc: (id) => docRef(`${nom}/${id || `auto${++auto}`}`),
  orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }) }),
});
const runTransaction = async (fn) => fn({ get: async (r) => lire(r.path), set: (r, v, o) => appliquer(r.path, v, o) });
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => ({ doc: docRef, collection: collectionRef, runTransaction }),
  FieldValue: { increment: (n) => ({ __inc: n }), serverTimestamp: () => "maintenant", delete: () => null },
}));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("./code-personnel.js", () => ({
  verifierCodePersonnel: async (uid, code) => { if (code !== "1234") { const e = new Error("Code incorrect."); e.code = "permission-denied"; throw e; } },
  definirCodePersonnel: async () => ({}),
}));

const { COMMANDES_CAISSE } = await import("./caisse.js");
const req = (data) => ({ auth: { uid: "caisse", nom: "ZIGRE", token: { actif: true, c: "CAISSE" } }, data });
const W = "Mobile money (Wave)";
const demande = (id, x = {}) => ({ num: `LS-2612-${id}`, statut: "valide", type: "carburant", typeNom: "Carburant", service: "Administration", mode: W,
  benef: "STATION", wave: "0707000000", montant: 10000, frais: 100, total: 10100, circuit: [], histo: [], ...x });

beforeEach(() => {
  base.clear();
  base.set("utilisateurs/caisse", { payeur: true, roleCaisse: "CAISSE" });
  base.set("caisse_solde/actuel", { montant: 100000 });
  base.set("demandes/a", demande("001"));
  base.set("demandes/b", demande("002"));
  base.set("demandes/c", demande("003", { mode: "Espèces" }));
});

describe("paiement d'un bloc", () => {
  it("paie chaque demande du type du bloc, avec le n° du bloc ; les autres sont refusées sans bloquer", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b", "c"], type: "wave", code: "1234", ref: "Envoi groupé" }));
    expect(r.num).toMatch(/^BP-\d{4}-001$/);
    expect(r.payees.map((p) => p.num)).toEqual(["LS-2612-001", "LS-2612-002"]);
    expect(r.erreurs).toEqual([expect.objectContaining({ num: "LS-2612-003", message: expect.stringMatching(/pas dans ce bloc/) })]);
    expect(base.get("demandes/a").paiement).toMatchObject({ bloc: r.num, ref: "Envoi groupé" });
    expect(base.get("demandes/c").paiement).toBeUndefined();
    expect(base.get("caisse_solde/actuel").montant).toBe(100000 - 20200);
    expect(base.get(`blocs_paiement/${r.num}`)).toMatchObject({ statut: "partiel", total: 20200, type: "wave" });
    expect((await COMMANDES_CAISSE.listerBlocsPaiement(req({}))).blocs).toHaveLength(1);
  });
  it("code faux, solde Wave insuffisant ou compte non habilité : rien n'est payé", async () => {
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a"], type: "wave", code: "0000" }))).rejects.toThrow(/Code/);
    base.set("caisse_solde/actuel", { montant: 15000 });
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b"], type: "wave", code: "1234" }))).rejects.toThrow(/Solde Wave insuffisant/);
    base.set("utilisateurs/caisse", { payeur: false, roleCaisse: "CAISSE" });
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a"], type: "wave", code: "1234" }))).rejects.toMatchObject({ code: "permission-denied" });
    expect(base.get("demandes/a").paiement).toBeUndefined();
  });
});
