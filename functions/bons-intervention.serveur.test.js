// Bons d'intervention (22/12/2026), base simulée (même banc que reparations.serveur.test.js).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) if (k.includes(".")) { const [x, y] = k.split("."); r[x] = union(r[x], { [y]: v }); } else r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v && typeof v === "object" && "__inc" in v ? (Number(r[k]) || 0) + v.__inc : v;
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
const { COMMANDES_REPARATIONS } = await import("./reparations.js");
const { COMMANDES_BONS_INTERVENTION: B, creerBonPanne, tournerBonsIntervention, terminerBonPanne } = await import("./bons-intervention.js");
const req = (uid, token = {}, data = {}) => ({ auth: { uid, nom: token.nom || uid, token: { actif: true, ...token } }, data });
const destinataires = () => [...new Set(envoyes.flatMap((m) => m.tokens.map((t) => t.replace("jeton-", ""))))].sort();
const urgents = () => envoyes.filter((m) => m.data.urgent === "1");
const H = 3600000;

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  const comptes = {
    dg: { nom: "SOULAMA LEONIE", roleCaisse: "DG" }, dg2: { nom: "SOULAMA ADAMA", roleCaisse: "DG" },
    boris: { nom: "ANOMA BORIS", roleCaisse: "TECH" }, loic: { nom: "BOUANDZI ISAAC LOIC KEVANE", roleMaintenance: "responsable" },
    chef: { nom: "CHEF ATELIER TONGON", roleMaintenance: "responsable" }, meca: { nom: "SAMBLE MOHAMED", roleMaintenance: "saisie" },
    meca2: { nom: "SANOGO GAOUSSOU", roleMaintenance: "saisie" }, sup: { nom: "SUPERVISEUR TONGON", roleCaisse: "SUP" },
    supAutre: { nom: "SUPERVISEUR SOUBRE", roleCaisse: "SUP" },
  };
  for (const [uid, c] of Object.entries(comptes)) { ecrire(`utilisateurs/${uid}`, c); ecrire(`push_tokens/j-${uid}`, { uid, token: `jeton-${uid}` }); }
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SUPERVISEUR TONGON", sites: ["Tongon"] }, { uid: "supAutre", nom: "SUPERVISEUR SOUBRE", sites: ["PFO Soubré"] }] });
  for (const [uid, nom] of [["chef", "CHEF ATELIER TONGON"], ["meca", "SAMBLE MOHAMED"], ["meca2", "SANOGO GAOUSSOU"]]) ecrire(`ops_affectations/P_${uid}`, { type: "personne", uid, nom, contexte: "Tongon" });
  ecrire("entries/p1", { type: "panne", camion: "AA-721-FZ01", site: "Tongon", description: "Fuite d'huile", ticket_numero: "PAN-2026-12-0042", statut: "en_cours", ts: new Date().toISOString() });
});

describe("bons d'intervention", () => {
  it("la panne crée un bon à attribuer, envoyé aux superviseurs de maintenance (site) et à M. Boris", async () => {
    const b = await creerBonPanne("p1", base.get("entries/p1").data);
    expect(b.num).toBe("BI-PAN-2026-12-0042");
    expect(base.get("entries/p1").data.bon_intervention.statut).toBe("a_attribuer");
    expect(destinataires()).toEqual(["boris", "chef"]);
    envoyes.length = 0;
    expect(await creerBonPanne("p1", base.get("entries/p1").data)).toBeNull(); // une seule fois
  });

  it("attribution avec le temps prévu : alerte urgente au maintenancier ; « Avoir reçu » démarre le temps et valide", async () => {
    await creerBonPanne("p1", base.get("entries/p1").data); envoyes.length = 0;
    await expect(COMMANDES_REPARATIONS.affecterPanne(req("chef", { m: "responsable", nom: "CHEF ATELIER TONGON" }, { entreeId: "p1", intervenants: ["SAMBLE MOHAMED"], dureeMin: "" }))).rejects.toThrow(/temps/);
    const r = await COMMANDES_REPARATIONS.affecterPanne(req("chef", { m: "responsable", nom: "CHEF ATELIER TONGON" }, { entreeId: "p1", intervenants: ["SAMBLE MOHAMED"], dureeMin: 120 }));
    expect(r.dureeMin).toBe(120);
    expect(urgents().flatMap((m) => m.tokens)).toEqual(["jeton-meca"]);
    expect(base.get("entries/p1").data.ot_intervenants).toEqual(["SAMBLE MOHAMED"]);
    envoyes.length = 0;
    // Un autre maintenancier ne peut pas cocher pour lui
    await expect(B.recevoirBonIntervention(req("meca2", { m: "saisie", nom: "SANOGO GAOUSSOU" }, { entreeId: "p1" }))).rejects.toThrow(/Seul le maintenancier/);
    const t = Date.now();
    const ok = await B.recevoirBonIntervention(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1" }));
    expect(ok.finPrevue).toBeGreaterThanOrEqual(t + 120 * 60000);
    expect(base.get("mnt_bons/p1").data.statut).toBe("en_cours");
    // Validation : maintenancier, Loïc, Mme SOULAMA (pas M. SOULAMA), responsable du site (pas l'autre site)
    expect(destinataires()).toEqual(["dg", "loic", "meca", "sup"]);
    await expect(B.recevoirBonIntervention(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1" }))).rejects.toThrow(/déjà/);
  });

  it("2 h sans attribution : Loïc ; 4 h : Maintenance et superviseurs du site ; jamais deux fois", async () => {
    const b = await creerBonPanne("p1", base.get("entries/p1").data); envoyes.length = 0;
    await tournerBonsIntervention(b.creeLe + H);
    expect(envoyes.length).toBe(0);
    await tournerBonsIntervention(b.creeLe + 2 * H);
    expect(destinataires()).toEqual(["loic"]);
    envoyes.length = 0;
    await tournerBonsIntervention(b.creeLe + 3 * H);
    expect(envoyes.length).toBe(0);
    await tournerBonsIntervention(b.creeLe + 4 * H);
    expect(destinataires()).toEqual(["chef", "loic", "meca", "meca2", "sup"]);
    expect(urgents().length).toBeGreaterThan(0);
    envoyes.length = 0;
    await tournerBonsIntervention(b.creeLe + 9 * H);
    expect(envoyes.length).toBe(0);
    expect(base.get("mnt_bons/p1").data.niveau).toBe(2);
  });

  it("rappel si « Avoir reçu » n'est pas coché, alerte au dépassement, fin à la fermeture de la panne", async () => {
    await creerBonPanne("p1", base.get("entries/p1").data);
    await COMMANDES_REPARATIONS.affecterPanne(req("loic", { m: "responsable", nom: "BOUANDZI ISAAC LOIC KEVANE" }, { entreeId: "p1", intervenants: ["SAMBLE MOHAMED"], dureeMin: 60 }));
    const at = base.get("mnt_bons/p1").data.attribution.at;
    envoyes.length = 0;
    await tournerBonsIntervention(at + H);
    expect(destinataires()).toEqual(["loic", "meca"]);
    await B.recevoirBonIntervention(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1" }));
    const fin = base.get("mnt_bons/p1").data.finPrevue;
    envoyes.length = 0;
    await tournerBonsIntervention(fin + 60000);
    expect(destinataires()).toEqual(["dg", "loic", "meca"]);
    envoyes.length = 0;
    await tournerBonsIntervention(fin + 2 * H);
    expect(envoyes.length).toBe(0);
    ecrire("entries/p1", { statut: "termine", closed_at: new Date(fin + 30 * 60000).toISOString(), closed_by: "SAMBLE MOHAMED" }, true);
    await terminerBonPanne("p1", base.get("entries/p1").data);
    const b = base.get("mnt_bons/p1").data;
    expect(b.statut).toBe("termine");
    expect(b.fin.depasseMin).toBe(30);
  });

  it("liste des bons et droit d'attribuer", async () => {
    await creerBonPanne("p1", base.get("entries/p1").data);
    const r = await B.listerBonsIntervention(req("chef", { m: "responsable", nom: "CHEF ATELIER TONGON" }));
    expect(r.bons.map((b) => b.num)).toEqual(["BI-PAN-2026-12-0042"]);
    expect(r.droits.attribuer).toBe(true);
    const s = await B.listerBonsIntervention(req("sup", { c: "SUP", nom: "SUPERVISEUR TONGON" }));
    expect(s.droits.attribuer).toBe(false);
  });
});
