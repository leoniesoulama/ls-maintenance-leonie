// Camions immobilisés (15/12/2026), base simulée (même banc que bons.serveur.test.js).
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
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const { COMMANDES_IMMOBILISATIONS: C, tournerImmobilisations, onPointageCamionEnPanne } = await import("./immobilisations.js");
const req = (uid, c = null) => ({ auth: { uid, token: { actif: true, c } }, data: {} });
const soirPanne = { journee: { reponse: "panne", motif: "Moteur", empeche: true, complete: false, panne: true } };
const destinataires = () => envoyes.flatMap((m) => m.tokens.map((t) => t.replace("jeton-", "")));

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/boris", { nom: "ANOMAN BORIS", roleCaisse: "TECH" });
  ecrire("utilisateurs/loic", { nom: "BOUANDZI ISAAC LOIC KEVANE", roleMaintenance: "responsable" });
  ecrire("utilisateurs/mecaT", { nom: "SAMBLE MOHAMED", roleMaintenance: "saisie" });
  ecrire("utilisateurs/mecaF", { nom: "DOUMBIA MOHAMED", roleMaintenance: "saisie" });
  ecrire("utilisateurs/kamara", { nom: "KAMARA JAMES IBRAHIM", roleCaisse: "SUP" });
  ecrire("utilisateurs/chauffeur", { nom: "KONE ALI", roleCaisse: "SUP" });
  for (const u of ["dg", "boris", "loic", "mecaT", "mecaF", "kamara", "chauffeur"]) ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA JAMES IBRAHIM" }] });
  ecrire("ops_affectations/P_SAMBLE", { type: "personne", nom: "SAMBLE MOHAMED", contexte: "Tongon", statut: "actif" });
  ecrire("planning/DOUMBIA MOHAMED", { nom: "DOUMBIA MOHAMED", site: "Fonondara/Boundiali" });
  ecrire("mnt_parc/DD4", { immat: "DD-4", site: "Fonondara/Boundiali", etat: "attente_piece", motif: "Pompe", depuis: Date.parse("2026-12-10T08:00:00Z") });
  const aujourd = new Date().toISOString().slice(0, 10);
  ecrire(`pointage_jours/${aujourd}_u:a`, { cle: "u:a", nom: "KONE ALI", date: aujourd, etat: "declaree", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" }, soir: soirPanne });
});

describe("Camions immobilisés (serveur)", () => {
  it("liste : Maintenance + pointage des chauffeurs, jours et cause", async () => {
    const r = await C.listerImmobilisations(req("chauffeur"));
    expect(r.liste.map((x) => x.immat).sort()).toEqual(["AA-1", "DD-4"]);
    expect(r.liste.find((x) => x.immat === "AA-1")).toMatchObject({ jours: 1, cause: "Panne : Moteur", sources: ["pointage"] });
  });
  it("envoi : Direction, responsable des Opérations, Maintenance (Boris, Loïc) et les maintenanciers du site concerné ; une fois par jour", async () => {
    await expect(C.envoyerImmobilisations(req("chauffeur", "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.envoyerImmobilisations(req("dg", "DG"));
    expect(r.camions).toBe(2);
    expect(new Set(destinataires())).toEqual(new Set(["dg", "boris", "loic", "kamara", "mecaT", "mecaF"]));
    const site = envoyes.find((m) => m.data.titre.includes("Tongon"));
    expect(site.tokens).toEqual(["jeton-mecaT"]);
    expect(site.data.corps).toContain("AA-1 (Tongon) : 1 j · Panne : Moteur");
    envoyes.length = 0;
    expect(await tournerImmobilisations()).toMatchObject({ deja: true });
    expect(envoyes).toHaveLength(0);
  });
  it("première mise en service : envoi tout de suite, quelle que soit l'heure", async () => {
    const r = await tournerImmobilisations(Date.parse("2026-12-15T03:00:00Z"));
    expect(r.camions).toBeGreaterThan(0);
  });
  it("matin « Camion en panne » : prévenus tout de suite avec le camion conduit la veille", async () => {
    const hier = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const aujourd = new Date().toISOString().slice(0, 10);
    base.delete(`pointage_jours/${aujourd}_u:a`);
    ecrire(`pointage_jours/${hier}_u:a`, { cle: "u:a", nom: "KONE ALI", date: hier, etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" } });
    const apres = { cle: "u:a", nom: "KONE ALI", date: aujourd, etat: "declaree", site: "Tongon", situation: "sans_camion", details: { motif: "Camion en panne" } };
    ecrire(`pointage_jours/${aujourd}_u:a`, apres);
    await onPointageCamionEnPanne({ params: { id: `${aujourd}_u:a` }, data: { before: { data: () => undefined }, after: { data: () => apres } } });
    expect(envoyes[0].data.titre).toContain("AA-1");
    expect(new Set(destinataires())).toEqual(new Set(["dg", "boris", "loic", "kamara", "mecaT"]));
  });
});
