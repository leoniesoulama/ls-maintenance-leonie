// Notifications du service HSE (21/12/2026), base simulée (même banc que le rapport HSE).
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
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const { traiterEntreeHse, traiterPointageHse, tournerAlertesHse, alerteHse } = await import("./alertes-hse.js");
const notifs = () => dansCollection("notifications").map((k) => base.get(k).data);
const NOW = Date.parse("2026-12-21T07:45:00Z");

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/badji", { nom: "BADJI OMAR", roleCaisse: "HSE" });
  ecrire("utilisateurs/agent2", { nom: "AGENT DEUX", roleCaisse: "HSE" });
  ecrire("utilisateurs/ankra", { nom: "ANKRA KOMET YVES EMMANUEL", roleCaisse: "SUP" });
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("ops_config/config", { hse: [{ uid: "ophse", nom: "RESP HSE SITE" }] });
});

describe("Notifications HSE (serveur)", () => {
  it("accident : tous les comptes HSE, une seule fois ; une panne ne déclenche rien", async () => {
    expect(await traiterEntreeHse("e1", { type: "accident", camion: "AA-1", site: "Tongon", accident_type: "renversement", accident_gravite: "grave", maintenancier: "X" })).toBe(true);
    expect(await traiterEntreeHse("e1", { type: "accident", camion: "AA-1" })).toBe(false);
    expect(await traiterEntreeHse("e2", { type: "panne", camion: "AA-1" })).toBe(false);
    const n = notifs();
    expect(n).toHaveLength(1);
    expect(n[0].uids.sort()).toEqual(["agent2", "ankra", "badji", "ophse"]);
    expect(n[0].titre).toContain("Renversement");
  });

  it("pointage : malade sur site, jour puis nuit, reprise après un test d'alcool positif", async () => {
    ecrire("hse_rapports/2026-12-20_Tongon", { date: "2026-12-20", site: "Tongon", controles: [{ nom: "YAO PAUL", alcool: "positif" }] });
    const base1 = { date: "2026-12-21", cle: "n:YAO PAUL", nom: "PAUL YAO", site: "Tongon", etat: "declaree" };
    expect(await traiterPointageHse(null, { ...base1, situation: "en_fonction_camion" })).toEqual(["alcool"]);
    expect(await traiterPointageHse({ ...base1, situation: "en_fonction_camion" }, { ...base1, situation: "en_fonction_camion", second: { situation: "en_fonction_camion" } })).toEqual(["double"]);
    expect(await traiterPointageHse(null, { ...base1, cle: "n:B", nom: "B", situation: "malade" })).toEqual(["malade"]);
    expect(await traiterPointageHse(null, { ...base1, cle: "n:C", nom: "C", site: "Siège LS", situation: "malade" })).toEqual([]);
    expect(notifs().map((x) => x.titre)).toEqual([expect.stringContaining("alcool"), expect.stringContaining("Jour puis nuit"), expect.stringContaining("Malade")]);
  });

  it("le matin : chauffeurs sans rapport du soir, ÉPI au seuil, une seule fois par jour, liste rappelée au plus une fois par semaine", async () => {
    ecrire("pointage_jours/2026-12-20_n:A", { date: "2026-12-20", cle: "n:A", nom: "KOUASSI JEAN", site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, soir: { etat: "non_renseignee" } });
    ecrire("pointage_jours/2026-12-20_n:B", { date: "2026-12-20", cle: "n:B", nom: "B", site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "AA-2" }, soir: { etat: "declaree" } });
    ecrire("hse_stocks/Tongon__casque", { site: "Tongon", rubrique: "epi", designation: "Casque", quantite: 1, seuil: 2 });
    ecrire("hse_rapports/2026-12-19_Tongon", { date: "2026-12-19", site: "Tongon", activites: [{ type: "causerie" }] });
    const r = await tournerAlertesHse(NOW);
    expect(r.messages).toBe(2);
    expect(notifs().map((x) => x.titre)).toEqual([expect.stringContaining("1 chauffeur(s) sans rapport du soir"), expect.stringContaining("ÉPI au seuil")]);
    expect(notifs()[0].corps).toContain("KOUASSI JEAN (AA-1)");
    expect(notifs()[0].uids).toContain("badji");
    expect(await tournerAlertesHse(NOW + 3600000)).toEqual({ deja: true });
    const r2 = await tournerAlertesHse(NOW + 86400000);
    expect(r2.listes.stocks).toEqual([]); // déjà signalé hier : pas avant une semaine
  });

  it("alerte avec clé : jamais deux fois", async () => {
    expect(await alerteHse({ titre: "T", corps: "C" }, { cle: "blocage_x" })).toBe(true);
    expect(await alerteHse({ titre: "T", corps: "C" }, { cle: "blocage_x" })).toBe(false);
  });
});
