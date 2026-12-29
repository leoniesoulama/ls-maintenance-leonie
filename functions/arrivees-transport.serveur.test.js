// Arrivées par transport (29/12/2026), base Firestore simulée en mémoire (même banc que remplacements.serveur.test.js).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → données
const envoyes = [];
const fusion = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    // Chemin pointé (« soir.compteurFin ») : comme Firestore, met à jour le champ imbriqué
    if (k.includes(".")) { const [a, c] = k.split("."); r[a] = { ...(r[a] || {}), [c]: v }; continue; }
    if (v === "__suppr") { delete r[k]; continue; }
    r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
  }
  return r;
};
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }),
  set: async (d, o) => { base.set(chemin, o?.merge ? fusion(base.get(chemin), d) : fusion({}, d)); },
  update: async (d) => { base.set(chemin, fusion(base.get(chemin), d)); },
  delete: async () => { base.delete(chemin); },
});
let auto = 0;
const passe = (d, [champ, op, v]) => (op === "array-contains" ? (d[champ] || []).includes(v) : op === ">=" ? d[champ] >= v : op === "<=" ? d[champ] <= v : op === "==" ? d[champ] === v : v.includes(d[champ]));
// Requête simulée, filtres enchaînables (where().where().get())
const requete = (nom, filtres) => ({
  where: (champ, op, v) => requete(nom, [...filtres, [champ, op, v]]),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && filtres.every((f) => passe(base.get(k), f)))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
});
const collectionRef = (nom) => ({
  doc: (x) => docRef(`${nom}/${x || `auto${++auto}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  where: (champ, op, valeurs) => requete(nom, [[champ, op, valeurs]]),
  orderBy: () => ({ limit: () => collectionRef(nom) }),
});
const db = { doc: docRef, collection: collectionRef, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => r.set(d, o), update: (r, d) => r.update(d) }) };
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), delete: () => "__suppr" },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));


const at = (d) => Date.parse(`${d}T10:00:00Z`);
vi.mock("./rotations.js", () => ({ lireTrajets: async () => [
  { cle: "ALI KONE", nom: "KONE ALI", sens: "remontee", at: Date.parse("2026-12-27T10:00:00Z"), date: "2026-12-27", num: "LS-2612-500", site: "Tongon", id: "d1" },
] }));
const entrees = [];
vi.mock("./planning-entrees.js", () => ({ realiserEntree: async (u, x) => { entrees.push(x); }, alignerOps: async () => "affecte" }));
const { COMMANDES_ARRIVEES_TRANSPORT: C } = await import("./arrivees-transport.js");
const req = (uid, data, c = "SUP", nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 29, 9, 0)));
  base.clear(); entrees.length = 0;
  base.set("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SEKA", sites: ["Tongon"] }], acteurUids: ["sup"] });
  base.set("pointage_config/config", {});
  base.set("ops_affectations/P_KONE_ALI", { type: "personne", statut: "actif", nom: "KONE ALI", contexte: "Tongon", depuis: at("2026-11-01") });
});

describe("Arrivées par transport (serveur)", () => {
  it("le chauffeur reste dans la liste jusqu'à la rotation de Mme Soro", async () => {
    const r = await C.arriveesParTransport(req("sup", { site: "Tongon" }));
    expect(r.peut).toBe(false);
    expect(r.arrivees.map((a) => `${a.nom}:${a.jours}`)).toEqual(["KONE ALI:3"]);
    await expect(C.faireRotationArrivee(req("sup", { nom: "KONE ALI", site: "Tongon", id: "d1" }))).rejects.toMatchObject({ code: "permission-denied" });
    const f = await C.faireRotationArrivee(req("soro", { nom: "KONE ALI", site: "Tongon", id: "d1" }, "SUP", "YTE FATIMAH KPILE"));
    expect(f.ok).toBe(true);
    expect(entrees[0]).toMatchObject({ nom: "KONE ALI", site: "Tongon", origine: "rotation" });
    expect((await C.arriveesParTransport(req("sup", { site: "Tongon" }))).arrivees).toEqual([]);
  });
});
