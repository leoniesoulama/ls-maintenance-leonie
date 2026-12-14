// Onglet « En attente » du superviseur (14/12/2026), base simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v && typeof v === "object" && "__inc" in v ? (Number(r[k]) || 0) + v.__inc : v;
  return r;
};
const ecrire = (chemin, d, fusion) => {
  const ancien = base.get(chemin);
  base.set(chemin, { data: fusion ? union(ancien?.data, d) : union({}, d), v: (ancien?.v || 0) + 1 });
};
const snap = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin)?.data, id: chemin.split("/").pop(), ref: docRef(chemin) });
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => snap(chemin),
  set: async (d, o) => ecrire(chemin, d, o?.merge),
  update: async (d) => { if (!base.has(chemin)) throw new Error("absent"); ecrire(chemin, d, true); },
  delete: async () => { base.delete(chemin); },
  create: async (d) => { if (base.has(chemin)) throw Object.assign(new Error("already exists"), { code: 6 }); ecrire(chemin, d); },
});
const dansCollection = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && k.split("/").length === 2);
const collectionRef = (nom) => ({
  nom,
  doc: (id) => docRef(`${nom}/${id || `auto${++compteur}`}`),
  add: async (d) => { const r = docRef(`${nom}/auto${++compteur}`); await r.set(d); return r; },
  get: async () => ({ docs: dansCollection(nom).map(snap) }),
  where: (champ, op, val) => requete(nom, [[champ, op, val]]),
});
const requete = (nom, filtres) => {
  const docs = () => dansCollection(nom).filter((k) => filtres.every(([champ, op, val]) => {
    const x = base.get(k).data[champ];
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : op === "<=" ? x != null && x <= val : x === val;
  })).map(snap);
  const q = { estRequete: true, docs, get: async () => { const d = docs(); return { docs: d, empty: !d.length, size: d.length }; },
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q };
  return q;
};
const db = {
  doc: docRef,
  collection: collectionRef,
  async runTransaction(fn) {
    for (let essai = 0; essai < 5; essai++) {
      const lus = new Map(); const ecritures = [];
      const tx = {
        get: async (r) => {
          if (r.estRequete) { const d = r.docs(); return { docs: d, empty: !d.length }; }
          if (r.nom && !r.path) { const d = dansCollection(r.nom).map(snap); return { docs: d, empty: !d.length }; }
          lus.set(r.path, base.get(r.path)?.v || 0); return snap(r.path);
        },
        create: (r, d) => { if (base.has(r.path)) throw new Error("existe déjà"); ecritures.push(() => ecrire(r.path, d)); },
        set: (r, d, o) => ecritures.push(() => ecrire(r.path, d, o?.merge)),
        update: (r, d) => ecritures.push(() => ecrire(r.path, d, true)),
        delete: (r) => ecritures.push(() => base.delete(r.path)),
      };
      const res = await fn(tx);
      await Promise.resolve();
      if ([...lus].every(([p, v]) => (base.get(p)?.v || 0) === v)) { ecritures.forEach((w) => w()); return res; }
    }
    throw new Error("Transaction abandonnée");
  },
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const { COMMANDES_SUPERVISEUR: C } = await import("./demandes-superviseur.js");
const req = (uid, data = {}) => ({ auth: { uid, token: { actif: true } }, data });
const d = (id, o) => ecrire(`demandes/${id}`, { num: id, statut: "attente", etat: "attente", site: "Tongon", sites: ["Tongon"], demandeur: { uid: "x" }, total: 1000, createdAt: 1, histo: [{ a: 1 }], lignes: [{ benef: "KONE", poste: "Chauffeur", montant: 5000, wave: "0700000000" }], ...o });

beforeEach(() => {
  base.clear();
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }] });
  d("a", {});
  d("b", { sites: ["PFO Soubré"], site: "PFO Soubré" });
  d("c", { sites: ["PFO Soubré"], site: "PFO Soubré", demandeur: { uid: "sup" } });
  d("e", { statut: "valide", etat: "a_payer" });
});

describe("Demandes en attente du superviseur (serveur)", () => {
  it("ses sites et ses demandes, liste allégée ; fiche complète de ses sites seulement ; réservé aux acteurs des Opérations", async () => {
    const r = await C.demandesSuperviseur(req("sup"));
    expect(r.demandes.map((x) => x.id).sort()).toEqual(["a", "c", "e"]);
    expect(r.compte).toMatchObject({ attente: 2, a_payer: 1 });
    const a = r.demandes.find((x) => x.id === "a");
    expect(a.histo).toBeUndefined();
    expect(a.lignes[0]).toEqual({ benef: "KONE", poste: "Chauffeur", chauffeur: "" });
    expect((await C.demandeSuperviseur(req("sup", { id: "a" }))).demande.lignes[0].wave).toBe("0700000000");
    await expect(C.demandeSuperviseur(req("sup", { id: "b" }))).rejects.toMatchObject({ code: "not-found" });
    await expect(C.demandesSuperviseur(req("inconnu"))).rejects.toMatchObject({ code: "permission-denied" });
  });
});
