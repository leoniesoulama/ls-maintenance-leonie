// Synthèse des notifications (21/10/2026) : journal et « pris connaissance » (base simulée).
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
const { tournerLecturesNotifications } = await import("./lectures-notifications.js");
const H = 3600e3;
const now = Date.UTC(2026, 11, 22, 9, 0);
beforeEach(() => { base.clear(); envoyes.length = 0; });

describe("Lecture des notifications au bout de 24 h", () => {
  it("rappel à la personne, alerte à la Direction, une seule fois par notification", async () => {
    ecrire("utilisateurs/u1", { nom: "KONE ALI", actif: true });
    ecrire("utilisateurs/u2", { nom: "BAMBA ISSA", actif: true });
    ecrire("utilisateurs/dg", { nom: "DIRECTION", actif: true, roleCaisse: "DG" });
    ecrire("push_tokens/t1", { uid: "u1", token: "tok1" });
    ecrire("push_tokens/t2", { uid: "dg", token: "tokdg" });
    ecrire("notifications/n1", { uids: ["u1", "u2", "dg"], titre: "Panne 1791LR01", module: "maintenance", at: now - 26 * H, lus: { u2: now - 25 * H } });
    ecrire("notifications/n2", { uids: ["u1"], titre: "Récent", at: now - 2 * H, lus: {} });
    const r = await tournerLecturesNotifications(now);
    expect(r.controlees).toBe(1);
    expect(base.get("notifications/n1").data.nonLusA24h).toEqual(["u1"]);
    expect(base.get("notifications/n2").data.lectureControle).toBeUndefined();
    const journal = dansCollection("notifications").map((k) => base.get(k).data).filter((d) => d.module === "lecture");
    expect(journal.map((d) => d.uids)).toEqual([["u1"], ["dg"]]);
    expect(journal[1].corps).toContain("KONE ALI (1)");
    expect(envoyes.length).toBe(2);
    // Deuxième passage : rien de nouveau (la notification est déjà contrôlée, les rappels ne sont pas suivis)
    ecrire("notifications/n2", { lus: { u1: now } }, true);
    const r2 = await tournerLecturesNotifications(now + 26 * H);
    expect(r2.envoyes).toBe(0);
    expect(base.get("notifications/n2").data.nonLusA24h).toEqual([]);
  });

  it("la nuit, rien n'est envoyé", async () => {
    expect((await tournerLecturesNotifications(Date.UTC(2026, 11, 22, 23, 0))).controlees).toBe(0);
  });
});
