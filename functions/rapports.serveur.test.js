// Rapports d'activité (16/12/2026), base simulée.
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
vi.mock("./parametres.js", () => ({ lireSitesConfig: async () => {} }));
const { COMMANDES_RAPPORTS: C, viderCacheRapports } = await import("./rapports.js");
const req = (uid, token = {}, data = {}) => ({ auth: { uid, token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear(); viderCacheRapports();
  ecrire("mnt_parc/AA721FZ01", { immat: "AA-721-FZ01", site: "Tongon", etat: "operationnel" });
  ecrire("caisse_config/personnel", { personnel: [{ nom: "A" }, { nom: "B" }, { nom: "C" }] });
  const j = (nom, date, extra = {}) => ({ nom, date, site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" }, ...extra });
  ecrire("pointage_jours/1", j("ALPHA", "2026-12-14"));
  ecrire("pointage_jours/2", j("ALPHA", "2026-12-15"));
  ecrire("pointage_jours/3", j("BETA", "2026-12-15", { situation: "repos", details: {} }));
});

describe("Rapports d'activité (serveur)", () => {
  it("réservé à l'encadrement ; semaine : camions vs flotte, salariés sur site", async () => {
    await expect(C.rapportActivite(req("x", { c: "SUP" }, { periode: "semaine", date: "2026-12-15" }))).rejects.toMatchObject({ code: "permission-denied" });
    vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
    const r = await C.rapportActivite(req("dg", { c: "DG" }, { periode: "semaine", date: "2026-12-15" }));
    expect(r.bornes.jours).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(r.ensemble.camionsTravail).toBe(1);
    expect(r.ensemble.flotte).toBeGreaterThan(10);
    expect(r.ensemble).toMatchObject({ joursCamion: 2, salariesSurSite: 2, salariesTravail: 1, effectif: 3 });
    expect(r.sites.find((s) => s.site === "Tongon")).toMatchObject({ camionsTravail: 1, deLaFlotte: 1, salariesSurSite: 2 });
    vi.useRealTimers();
  });
});
