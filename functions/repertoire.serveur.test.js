// Répertoire (16/12/2026), base simulée.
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
    return op === "not-in" ? !val.includes(x) : op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : op === "<=" ? x != null && x <= val : x === val;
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
vi.mock("./parametres.js", () => ({ lireConfigParametres: async () => ({ gestionnaire: { uid: "param" } }) }));
const { COMMANDES_REPERTOIRE: C, viderCacheRepertoire } = await import("./repertoire.js");
const req = (uid, token = {}, data = {}) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear(); viderCacheRepertoire();
  ecrire("demandes/1", { statut: "valide", paiement: { at: 1 }, type: "pieces", fournisseur: "Ets Koné", date: "2026-12-02", camions: ["AA-1"], lignes: [{ lib: "Filtre", mt: 30000, piece: { nom: "Filtre à huile", qte: 2, pu: 15000 } }] });
  ecrire("demandes/2", { statut: "valide", type: "ration", fournisseur: "Wave", lignes: [{ lib: "r", mt: 5000 }] });
  ecrire("courses/c", { statut: "faite", motif: "Achat de pièces", zone: "Adjamé", fini: { date: "2026-12-03", tiers: { nom: "ETS KONE", type: "fournisseur", telephone: "0707070707" } } });
});

describe("Répertoire (serveur)", () => {
  it("liste : montants pour la Caisse, coordonnées seules pour les autres ; chauffeurs refusés", async () => {
    const raf = await C.repertoire(req("raf", { c: "RAF" }));
    expect(raf.tiers).toHaveLength(1);
    expect(raf.tiers[0]).toMatchObject({ achats: 1, montant: 30000, visites: 1, telephones: ["0707070707"] });
    const coursier = await C.repertoire(req("cou", { c: "COURSIER" }));
    expect(coursier.tiers[0].montant).toBeNull();
    expect((await C.repertoire(req("param"))).droits.achats).toBe(true);
    await expect(C.repertoire(req("ch", { tr: true }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("fiche : achats avec prix et immatriculation ; recherche d'une pièce", async () => {
    const cle = (await C.repertoire(req("dg", { c: "DG" }))).tiers[0].cle;
    const f = await C.ficheRepertoire(req("dg", { c: "DG" }, { cle }));
    expect(f.achats[0]).toMatchObject({ designation: "Filtre à huile", pu: 15000, engin: "AA-1" });
    const r = await C.rechercherRepertoire(req("dg", { c: "DG" }, { q: "filtre" }));
    expect(r.pieces[0]).toMatchObject({ fournisseur: "Ets Koné", dernierPrix: 15000 });
  });
  it("compléter une fiche et noter une démarche commerciale", async () => {
    await expect(C.enregistrerTiers(req("cou", { c: "COURSIER" }, { nom: "", types: [] }))).rejects.toMatchObject({ code: "invalid-argument" });
    const { cle } = await C.enregistrerTiers(req("cou", { c: "COURSIER" }, { nom: "ETS KONE", types: ["fournisseur"], telephones: ["0101010101"], adresse: "Adjamé, rue 12" }));
    await C.noterDemarche(req("dg", { c: "DG" }, { nom: "Mine d'Or SA", objet: "Présentation de nos camions bennes", resultat: "a_relancer" }));
    const l = (await C.repertoire(req("dg", { c: "DG" }))).tiers;
    expect(l.find((t) => t.cle === cle)).toMatchObject({ adresse: "Adjamé, rue 12", fiche: true });
    expect(l.find((t) => t.nom === "Mine d'Or SA")).toMatchObject({ demarches: 1, types: ["prospect"] });
    expect(base.get(`repertoire/${cle}`).data.histo[0].par.nom).toBe("COU");
  });
});
