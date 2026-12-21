// Délais de validation et alertes à la Direction (21/12/2026), base simulée.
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

const { COMMANDES_DELAIS: C, tournerRetardsValidation } = await import("./delais-validation.js");
const H = 3600e3;
const T0 = Date.parse("2026-12-20T08:00:00Z");
const req = (uid, c) => ({ auth: { uid, token: { actif: true, c } }, data: {} });
const destinataires = () => dansCollection("notifications").map((k) => base.get(k).data);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/dg", { nom: "DIRECTRICE", roleCaisse: "DG" });
  ecrire("utilisateurs/raf", { nom: "PERSONNE RAF", roleCaisse: "RAF" });
  ecrire("utilisateurs/n1", { nom: "PERSONNE N1", roleCaisse: "N1" });
  ecrire("utilisateurs/caisse", { nom: "CAISSIERE", roleCaisse: "CAISSE", payeur: true });
  // Chez le N1 depuis 30 h
  ecrire("demandes/A", { num: "LS-A", type: "ration", typeNom: "Ration", total: 5000, site: "Tongon", statut: "attente", etat: "attente", etape: 0, createdAt: T0,
    circuit: [{ label: "N1", niveau: "N1", roles: ["N1"], nom: "PERSONNE N1", fait: null }, { label: "RAF", niveau: "RAF", roles: ["RAF"], fait: null }] });
  // Chez la RAF depuis 5 h seulement
  ecrire("demandes/B", { num: "LS-B", type: "carburant", total: 9000, statut: "attente", etat: "attente", etape: 1, createdAt: T0,
    circuit: [{ label: "N1", niveau: "N1", roles: ["N1"], fait: { at: T0 + 25 * H, by: { nom: "PERSONNE N1" } } }, { label: "RAF", niveau: "RAF", roles: ["RAF"], fait: null }] });
  // Validée, pas payée depuis 26 h
  ecrire("demandes/C", { num: "LS-C", type: "autre", total: 1000, statut: "valide", etat: "a_payer", etape: 0, createdAt: T0, executant: "caisse", executantNom: "CAISSIERE",
    circuit: [{ label: "RAF", niveau: "RAF", roles: ["RAF"], fait: { at: T0 + 4 * H, by: { nom: "PERSONNE RAF" } } }] });
  // Entraînement : ignorée
  ecrire("demandes/E", { num: "ENT-1", entrainement: true, statut: "attente", etat: "attente", etape: 0, createdAt: T0, circuit: [{ label: "N1", roles: ["N1"], fait: null }] });
});

describe("Retards de validation", () => {
  it("rappel à chaque personne en retard et alerte regroupée à la Direction, une seule fois par palier", async () => {
    const now = T0 + 30 * H; // 14 h à Abidjan
    const r = await tournerRetardsValidation(now);
    expect(r).toMatchObject({ retards: 2, nouveaux: 2 });
    const n = destinataires();
    const n1 = n.find((x) => x.uids?.includes("n1"));
    expect(n1.titre).toContain("à valider");
    const caisse = n.find((x) => x.uids?.includes("caisse"));
    expect(caisse.titre).toContain("à payer");
    const dg = n.find((x) => x.uids?.includes("dg"));
    expect(dg.titre).toContain("2 validations en retard");
    expect(n.some((x) => x.uids?.includes("raf"))).toBe(false);
    // Passage suivant : rien de nouveau
    const avant = destinataires().length;
    expect((await tournerRetardsValidation(now + H)).nouveaux || 0).toBe(0);
    expect(destinataires().length).toBe(avant);
    // 24 h plus tard : nouveau palier pour A et C, et B (chez la RAF depuis 29 h) entre en retard
    const r3 = await tournerRetardsValidation(now + 24 * H);
    expect(r3.nouveaux).toBe(3);
    expect(destinataires().some((x) => x.uids?.includes("raf"))).toBe(true);
  });
  it("pas d'envoi la nuit", async () => {
    expect((await tournerRetardsValidation(Date.parse("2026-12-21T23:00:00Z"))).envoyes).toBe(0);
    expect(destinataires().length).toBe(0);
  });
  it("écran des délais : réservé à la Direction et à la RAF", async () => {
    await expect(C.delaisValidation(req("n1", "N1"))).rejects.toThrow(/Réservé/);
    const res = await C.delaisValidation(req("dg", "DG"));
    expect(res.attentes.map((x) => x.num)).not.toContain("ENT-1");
    expect(res.attentes.length).toBe(3);
    expect(res.personnes.find((p) => p.nom === "PERSONNE N1")).toBeTruthy();
  });
});
