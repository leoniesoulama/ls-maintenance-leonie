// Rations à rétablir (20/12/2026), base simulée.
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
  select: () => collectionRef(nom),
});
const requete = (nom, filtres) => {
  const docs = () => dansCollection(nom).filter((k) => filtres.every(([champ, op, val]) => {
    const x = base.get(k).data[champ];
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : op === "<=" ? x != null && x <= val : x === val;
  })).map(snap);
  const q = { estRequete: true, docs, get: async () => { const d = docs(); return { docs: d, empty: !d.length, size: d.length }; },
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q, select: () => q };
  return q;
};
const db = {
  doc: docRef,
  batch: () => { const w = []; return { set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), update: (r, d) => w.push(() => ecrire(r.path, d, true)), commit: async () => w.forEach((f) => f()) }; },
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
vi.mock("./pointage-mobiles.js", () => ({ avecSitesMobiles: async (c) => c }));
vi.mock("./rations.js", () => ({ ajouterRationApresConfirmation: async () => null }));
const { COMMANDES_REGUL_RATIONS: C } = await import("./regularisation-rations.js");
const req = (uid, token = {}, data = {}, nom = "") => ({ auth: { uid, nom, token: { actif: true, ...token } }, data });
const DG = ["dg", { c: "DG" }];

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("pointage_config/config", { actif: true, validateursSites: { Tongon: [{ uid: "stone", nom: "STONE" }] } });
  ecrire("utilisateurs/c1", { nom: "KONE ALI", actif: true });
  ecrire("utilisateurs/stone", { nom: "STONE", actif: true });
  ecrire("push_tokens/t1", { uid: "c1", token: "jeton-c1" });
  ecrire("push_tokens/t2", { uid: "stone", token: "jeton-stone" });
  const jour = (date, nom, x = {}) => ecrire(`pointage_jours/${date}_n:${nom}`, { date, cle: `n:${nom}`, nom, site: "Tongon", situation: "sans_camion", etat: "validee", fonction: "CHAUFFEUR PL", details: { motif: "Attente" }, ...x });
  jour("2026-12-03", "KONE ALI");
  jour("2026-12-04", "KONE ALI");
  jour("2026-12-04", "TRAORE SEUL", { etat: "declaree" });
  jour("2026-12-05", "KONE ALI", { details: { motif: "Agent de bennage" } }); // déjà payé : pas repris
  jour("2026-12-06", "KONE ALI");
  // Ration du 06/12 déjà payée à la main dans la Caisse : pas reprise
  ecrire("demandes/d1", { type: "ration", statut: "valide", createdAt: Date.parse("2026-12-07T08:00:00Z"), lignes: [{ benef: "ALI KONE", date: "2026-12-06", montant: 5000 }] });
});

describe("Rations à rétablir", () => {
  it("aperçu, envoi, réponse du chauffeur, confirmation du superviseur", async () => {
    await expect(C.lancerRegularisationRations(req("c1", {}, {}))).rejects.toThrow(/Direction/);
    const ap = await C.lancerRegularisationRations(req(...DG, { au: "2026-12-20" }, "DIRECTION"));
    expect(ap).toMatchObject({ journees: 3, personnes: 2, sansCompte: 1, dejaPayees: 1 });
    expect(base.has("rations_regul/2026-12-03_n:KONE ALI")).toBe(false);
    const r = await C.lancerRegularisationRations(req(...DG, { au: "2026-12-20", mode: "envoyer" }, "DIRECTION"));
    expect(r.ecrits).toBe(3);
    expect(base.get("pointage_jours/2026-12-03_n:KONE ALI").data.regulRation.etat).toBe("a_remplir");
    expect(envoyes.some((m) => m.tokens.includes("jeton-c1") && /2 journées/.test(m.data.corps))).toBe(true);
    expect(envoyes.some((m) => m.tokens.includes("jeton-stone") && /sans compte/.test(m.data.corps))).toBe(true);
    // Relancer n'envoie rien de plus
    expect((await C.lancerRegularisationRations(req(...DG, { au: "2026-12-20" }, "DIRECTION"))).journees).toBe(0);

    // Le chauffeur voit ses journées et coche
    const l = await C.listerRegularisations(req("c1", {}, {}, "KONE ALI"));
    expect(l.mes).toHaveLength(2);
    expect(l.mes[0].montants).toMatchObject({ bennage: 5000, villa: 2500, absent: 0 });
    await expect(C.repondreRegularisation(req("stone", {}, { reponses: [{ id: l.mes[0].id, choix: "bennage" }] }, "STONE"))).rejects.toThrow(/Seul le chauffeur/);
    // Une situation obligatoire pour chaque jour (20/12/2026)
    await expect(C.repondreRegularisation(req("c1", {}, { reponses: [{ id: "2026-12-03_n:KONE ALI", choix: "bennage" }] }, "KONE ALI"))).rejects.toThrow(/pour chaque jour/);
    await C.repondreRegularisation(req("c1", {}, { reponses: [{ id: "2026-12-03_n:KONE ALI", choix: "bennage" }, { id: "2026-12-04_n:KONE ALI", choix: "villa", note: "Repos" }] }, "KONE ALI"));
    expect(envoyes.some((m) => m.tokens.includes("jeton-stone") && /a coché 2 journée/.test(m.data.corps))).toBe(true);

    // Un autre superviseur ne confirme pas Tongon ; Stone confirme, corrige, et coche pour la personne sans compte
    await expect(C.deciderRegularisation(req("autre", {}, { decisions: [{ id: "2026-12-03_n:KONE ALI", decision: "valider" }] }, "AUTRE"))).rejects.toThrow(/valideur du site/);
    const ls = await C.listerRegularisations(req("stone", {}, {}, "STONE"));
    expect(ls.aConfirmer).toHaveLength(3);
    const d = await C.deciderRegularisation(req("stone", {}, { decisions: [
      { id: "2026-12-03_n:KONE ALI", decision: "valider" },
      { id: "2026-12-04_n:KONE ALI", decision: "refuser", motif: "Il travaillait au garage" },
      { id: "2026-12-04_n:TRAORE SEUL", decision: "valider", choix: "travail" },
    ] }, "STONE"));
    expect(d).toMatchObject({ valides: 2, refuses: 1 });
    expect(base.get("pointage_jours/2026-12-03_n:KONE ALI").data.regulRation).toMatchObject({ etat: "validee", choix: "bennage" });
    expect(base.get("pointage_jours/2026-12-04_n:KONE ALI").data.regulRation.etat).toBe("a_remplir");
    // Journée pas encore confirmée : confirmée avec la ration
    expect(base.get("pointage_jours/2026-12-04_n:TRAORE SEUL").data.etat).toBe("validee");
    expect(envoyes.some((m) => m.tokens.includes("jeton-c1") && /5\s000 F/.test(m.data.corps) && /refusée/.test(m.data.corps))).toBe(true);
  });
});
