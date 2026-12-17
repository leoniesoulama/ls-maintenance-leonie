// Contrôle des sites (17/12/2026), base simulée.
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
vi.mock("./clotures.js", () => ({ lireCamionsJour: async () => null }));
vi.mock("./immobilisations.js", () => ({ lireImmobilisations: async () => [] }));
const { COMMANDES_CONTROLES: C } = await import("./controles-sites.js");
const req = (uid, token = {}, data = {}, nom = "") => ({ auth: { uid, nom, token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  vi.setSystemTime(new Date("2026-12-17T09:00:00Z"));
  ecrire("utilisateurs/fatima", { nom: "YTE FATIMAH KPILE", actif: true });
  ecrire("utilisateurs/ibra", { nom: "TRAORE IBRAHIMA", actif: true });
  ecrire("utilisateurs/james", { nom: "KAMARA JAMES IBRAHIM", actif: true });
  ecrire("utilisateurs/stone", { nom: "STONE SUPERVISEUR", actif: true });
  ecrire("utilisateurs/autre", { nom: "AUTRE PERSONNE", actif: true });
  ecrire("ops_config/config", { superviseurs: [{ uid: "stone", nom: "STONE SUPERVISEUR", sites: ["Tongon"] }] });
  ecrire("pointage_config/config", {});
  ecrire("push_tokens/t1", { uid: "fatima", token: "T1" });
  ecrire("push_tokens/t2", { uid: "stone", token: "T2" });
  ecrire("mnt_parc/AA721FZ01", { immat: "AA-721-FZ01", site: "Tongon", etat: "operationnel" });
  ecrire("pointage_jours/1", { nom: "ALPHA KONE", date: "2026-12-17", site: "Tongon", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" } });
  ecrire("ops_affectations/P_BETA", { type: "personne", nom: "BETA YAO", contexte: "Tongon", statut: "actif" });
});

describe("Contrôle des sites (serveur)", () => {
  it("la Direction lance : invités, photographie des sites, notification urgente", async () => {
    await expect(C.lancerControleSites(req("stone", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.lancerControleSites(req("dg", { c: "DG" }, {}, "SOULAMA LEONIE"));
    expect(r).toMatchObject({ id: "CS-2026-12-17", invites: 4, sites: 1 });
    expect(envoyes.map((m) => m.tokens[0]).sort()).toEqual(["T1", "T2"]);
    expect(envoyes[0].data.titre).toMatch(/URGENT/);
    const camp = base.get("controles_sites/CS-2026-12-17").data;
    expect(camp.invites.find((i) => i.uid === "stone").sites).toEqual(["Tongon"]);
    expect(camp.compte.Tongon).toEqual({ personnes: 2, vehicules: 1 });
    // Deuxième lancement le même jour : le même contrôle
    expect(await C.lancerControleSites(req("dg", { c: "DG" }))).toMatchObject({ deja: true });
  });
  it("un superviseur répond pour son site ; le comparatif signale les écarts", async () => {
    await C.lancerControleSites(req("dg", { c: "DG" }));
    await expect(C.controleSites(req("autre", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    const q = await C.controleSites(req("stone", { c: "SUP" }, { site: "Tongon" }, "STONE SUPERVISEUR"));
    expect(q.moi).toMatchObject({ qui: "superviseur" });
    const [alpha, beta] = q.site.personnes;
    const [camion] = q.site.vehicules;
    await expect(C.repondreControleSite(req("stone", { c: "SUP" }, { site: "Tongon", reponse: {} }, "STONE SUPERVISEUR"))).rejects.toThrow(/sans réponse/);
    await C.repondreControleSite(req("stone", { c: "SUP" }, { site: "Tongon", reponse: {
      personnes: { [alpha.cle]: { p: "oui", e: "travail" }, [beta.cle]: { p: "non" } }, vehicules: { [camion.cle]: { p: "oui", e: "panne" } } } }, "STONE SUPERVISEUR"));
    await expect(C.comparatifControleSites(req("stone", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    const c = await C.comparatifControleSites(req("james", { c: "OPS" }, { site: "Tongon" }, "KAMARA JAMES IBRAHIM"));
    expect(c.sites[0]).toMatchObject({ site: "Tongon", personnes: { accord: 1, ecarts: 1 }, vehicules: { ecarts: 1 } });
    expect(c.detail.Tongon.vehicules.lignes[0].ecarts[0]).toMatch(/État/);
    expect(c.sansReponse.map((x) => x.nom).sort()).toEqual(["KAMARA JAMES IBRAHIM", "TRAORE IBRAHIMA", "YTE FATIMAH KPILE"]);
    const rel = await C.relancerControleSites(req("dg", { c: "DG" }));
    expect(rel.relances).toBe(3);
    vi.useRealTimers();
  });
});
