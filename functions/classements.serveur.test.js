// Classements du soir (16/12/2026), base simulée.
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
const { tournerClassements } = await import("./classements.js");
const notifs = () => envoyes.map((m) => ({ a: m.tokens[0].replace("jeton-", ""), titre: m.data.titre, corps: m.data.corps }));

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  for (const [u, d] of Object.entries({ c1: { nom: "COURSIER UN", roleCaisse: "COURSIER" }, c2: { nom: "COURSIER DEUX", poste: "Coursier" }, ch1: { nom: "ALPHA X" }, ch2: { nom: "BETA Y" } })) {
    ecrire(`utilisateurs/${u}`, d); ecrire(`annuaire/${u}`, { nom: d.nom }); ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
  }
  ecrire("courses/1", { statut: "faite", coursier: { uid: "c1" }, fini: { date: "2026-12-10" } });
  ecrire("courses/2", { statut: "faite", coursier: { uid: "c1" }, fini: { date: "2026-12-11" } });
  ecrire("courses/3", { statut: "faite", coursier: { uid: "c2" }, fini: { date: "2026-12-11" } });
  const j = (nom, date, extra = {}) => ({ nom, date, site: "Tongon", etat: "validee", fonction: "CHAUFFEUR", situation: "en_fonction_camion", details: { compteur: 10 }, soir: { compteurFin: 20 }, ...extra });
  ecrire("pointage_jours/a1", j("ALPHA X", "2026-12-10"));
  ecrire("pointage_jours/a2", j("ALPHA X", "2026-12-11"));
  ecrire("pointage_jours/b1", j("BETA Y", "2026-12-11", { soir: {} }));
});

describe("Classements du soir (serveur)", () => {
  it("coursier en tête félicité, l'autre prévenu ; premier chauffeur du site félicité ; une fois par soir", async () => {
    const soir = Date.parse("2026-12-16T19:30:00Z");
    const r = await tournerClassements(soir);
    expect(r).toEqual({ coursiers: 2, chauffeurs: 2 });
    const n = notifs();
    expect(n.find((x) => x.a === "c1").corps).toMatch(/prime/);
    expect(n.find((x) => x.a === "c2").corps).toMatch(/Malheureusement/);
    expect(n.find((x) => x.a === "ch1").titre).toMatch(/premier chauffeur/);
    expect(n.find((x) => x.a === "ch2").corps).toMatch(/Malheureusement.*Tongon/);
    expect(base.get("classements/2026-12-16").data.chauffeurs.Tongon[0].nom).toBe("ALPHA X");
    expect(await tournerClassements(soir + 60000)).toEqual({ deja: true });
  });
});
