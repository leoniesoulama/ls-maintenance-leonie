// Module Pilotage (20/12/2026), base simulée.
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
  select: () => requete(nom, []),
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
const { COMMANDES_PILOTAGE_GENERAL: C } = await import("./pilotage-direction.js");
const { journaliserAction } = await import("./journal-actions.js");
const { definirDonneesDrive } = await import("./donnees-drive.js");
// Données du Drive vides par défaut : les tests qui les utilisent les posent eux-mêmes
definirDonneesDrive({});
const req = (uid, token = {}, data = {}) => ({ auth: { uid, token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear();
  vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "RAF" });
  ecrire("utilisateurs/zig", { nom: "ZIGRE SAHIE", roleCaisse: "CAISSE" });
  ecrire("utilisateurs/kone", { nom: "KONE TILOKENI", roleCaisse: "CAISSE" });
  ecrire("utilisateurs/tech", { nom: "BORIS ANOMA", roleCaisse: "TECH" });
  ecrire("utilisateurs/hse", { nom: "ANKRA KOMET YVES EMMANUEL", roleCaisse: "HSE" });
  ecrire("mnt_config/parc", { fiches: {} });
});

describe("Module Pilotage (serveur)", () => {
  it("accès : Direction, Mme Tano, M. Zigre ; pas les autres comptes de la caisse", async () => {
    expect((await C.accesPilotage(req("zig", { c: "CAISSE" }))).ok).toBe(true);
    expect((await C.accesPilotage(req("kone", { c: "CAISSE" })))).toMatchObject({ ok: false, saisie: false });
    expect((await C.accesPilotage(req("raf", { c: "RAF" })))).toMatchObject({ ok: true, saisie: true, objectifs: false });
    await expect(C.pilotageRentabilite(req("kone", { c: "CAISSE" }))).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("saisie de la masse salariale : Direction et Mme Tano seulement", async () => {
    await expect(C.enregistrerSaisiePilotage(req("zig", { c: "CAISSE" }, { mois: "2026-12", salaires: { Tongon: 1 } }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.enregistrerSaisiePilotage(req("raf", { c: "RAF" }, { mois: "2027-01", salaires: { Tongon: 1 } }))).rejects.toThrow(/Mois invalide/);
    const r = await C.enregistrerSaisiePilotage(req("raf", { c: "RAF" }, { mois: "2026-12", salaires: { Tongon: 3000000 }, amortissements: 500000 }));
    expect(r).toMatchObject({ masse: 3000000, sites: 1 });
    const s = await C.saisiePilotage(req("zig", { c: "CAISSE" }, { mois: "2026-12" }));
    expect(s.saisie.salaires.Tongon).toBe(3000000);
    expect(s.peutSaisir).toBe(false);
  });

  it("coefficients du mois : CA des rapports, charges payées en Caisse, salaires saisis", async () => {
    ecrire("rapports_activite/2026-12-10_matin", { date: "2026-12-10", moment: "matin", genereLe: Date.parse("2026-12-11T08:00:00Z"),
      totaux: { ca: 10000000, caLs: 10000000 }, sites: [{ site: "Tongon", ca: 10000000, caLs: 10000000, camionsTravail: 1 }],
      ca: { lignes: [{ nom: "1792LR01", site: "Tongon", montant: 10000000, partLs: 10000000, type: "Camion" }] } });
    ecrire("demandes/p1", { num: "LS-1", type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Filtre", mt: 1000000, engin: "1792LR01" }] });
    ecrire("caisse_mouvements/m1", { type: "paiement", montant: -1000000, at: Date.parse("2026-12-12T10:00:00Z"), demande: { id: "p1", num: "LS-1", site: "Tongon" } });
    ecrire("pilotage_saisies/2026-12", { salaires: { Tongon: 2500000 } });
    const r = await C.pilotageRentabilite(req("dg", { c: "DG" }, { periode: "2026-12" }));
    const t = r.sites.find((s) => s.site === "Tongon");
    expect(t).toMatchObject({ ca: 10000000, maintenance: 1000000, salaires: 2500000, coef: 35 });
    expect(t.appreciation.libelle).toBe("Excellent");
    expect(r.engins[0]).toMatchObject({ nom: "1792LR01", ratio: 10, typeEquipement: "benne" });
    expect(r.manquants.length).toBeGreaterThan(10);
    expect(r.trimestresProposes).toContain("2026-T4");
    expect(r.droits).toEqual({ saisie: true, objectifs: true });
  });

  it("le Drive partout : CA de la saisie des superviseurs et sorties de caisse du Drive ; Caisse de l'application après (21/12/2026)", async () => {
    const { definirDonneesDrive } = await import("./donnees-drive.js");
    (await import("./pilotage-direction.js")).oublierPilotage();
    definirDonneesDrive({
      ca: { couverture: { "2026-12": "2026-12-15" }, lignes: [
        { d: "2026-12-10", a: "TONGON FONONDARA-MINE", i: "1792LR01", m: "Tonnage", q: 40, t: 40, ca: 8000000, ls: 8000000, st: "" },
      ] },
      caisse: { couverture: { "2026-12": "2026-12-15" }, lignes: [
        { d: "2026-12-11", s: "TONGON", p: "Pièces détachées / réparations", mt: 400000, v: "1792LR01" },
        { d: "2026-12-11", s: "TONGON", p: "Sous-traitance", mt: 900000 },
      ] },
      factures: { mois: { "2026-12": { ht: 168707986, ttc: 196483423, factures: 7 } } },
    });
    try {
      // Rapport de l'application le même jour (remplacé par le Drive) ; paiement de la Caisse couvert par le Drive (ignoré)
      ecrire("rapports_activite/2026-12-10_matin", { date: "2026-12-10", moment: "matin", totaux: { ca: 10000000, caLs: 10000000 }, sites: [{ site: "Tongon", ca: 10000000, caLs: 10000000 }] });
      ecrire("demandes/p1", { num: "LS-1", type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Filtre", mt: 1000000, engin: "1792LR01" }] });
      ecrire("caisse_mouvements/m1", { type: "paiement", montant: -1000000, at: Date.parse("2026-12-12T10:00:00Z"), demande: { id: "p1", num: "LS-1", site: "Tongon" } });
      // Paiement après la dernière journée du Drive : compté
      ecrire("demandes/p2", { num: "LS-2", type: "pieces", service: "Maintenance", sites: ["Tongon"], lignes: [{ lib: "Pneu", mt: 50000, engin: "1792LR01" }] });
      ecrire("caisse_mouvements/m2", { type: "paiement", montant: -50000, at: Date.parse("2026-12-18T10:00:00Z"), demande: { id: "p2", num: "LS-2", site: "Tongon" } });
      const r = await C.pilotageRentabilite(req("dg", { c: "DG" }, { periode: "2026-12" }));
      const t = r.sites.find((s) => s.site === "Tongon");
      expect(t.ca).toBe(8000000);
      expect(t.maintenance + t.pneus).toBe(400000 + 50000);
      expect(r.drive).toMatchObject({ joursCa: 1, chargesDrive: 1300000 });
      expect(r.drive.exclusDetail[0]).toMatchObject({ montant: 900000 });
      expect(r.facture.ht).toBe(168707986);
      expect(r.moisProposes).toContain("2026-04");
    } finally { definirDonneesDrive({}); (await import("./pilotage-direction.js")).oublierPilotage(); }
  });

  it("objectifs : Direction seulement, contrôlés", async () => {
    await expect(C.enregistrerObjectifsPilotage(req("raf", { c: "RAF" }, {}))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.enregistrerObjectifsPilotage(req("dg", { c: "DG" }, { categories: { maintenance: 12 } }));
    expect(r.objectifs.objectifDirect).toBe(62);
    expect(base.get("pilotage_config/objectifs").data.categories.maintenance).toBe(12);
  });

  it("journal des actions : les actions, pas les lectures ni le support", async () => {
    await journaliserAction({ type: "validerDemande", data: {} }, { uid: "raf", nom: "TANO AXELLE", token: { c: "RAF" } }, "caisse");
    await journaliserAction({ type: "listerBons", data: {} }, { uid: "raf", nom: "TANO AXELLE", token: {} }, "operations");
    await journaliserAction({ type: "creerDemande", data: {} }, { uid: "sup", nom: "SUPPORT", token: { t: true } }, "caisse");
    await journaliserAction({ type: "declarerSituation", data: { cle: "n:ALI" } }, { uid: "tech", nom: "BORIS ANOMA", token: {} }, "pointage");
    const j = dansCollection("journal_actions").map((k) => base.get(k).data);
    expect(j.map((x) => x.type)).toEqual(["validerDemande", "declarerSituation"]);
    expect(j[1]).toMatchObject({ pour: "n:ALI", date: "2026-12-20" });
  });

  it("activité du jour : services et responsables sans activité", async () => {
    ecrire("rapports_activite/2026-12-20_soir", { date: "2026-12-20", moment: "soir", totaux: { ca: 5, vehiculesTravail: 2 }, sites: [] });
    await journaliserAction({ type: "validerDemande", data: {} }, { uid: "raf", nom: "TANO AXELLE", token: { c: "RAF" } }, "caisse");
    ecrire("entries/e1", { ts: "2026-12-20T08:00:00.000Z", maintenancier: "BORIS ANOMA (Resp. Maintenance)", type: "panne", camion: "1792LR01" });
    ecrire("ops_convois/c1", { date: "2026-12-20", statut: "arrive" });
    const r = await C.pilotageActivite(req("zig", { c: "CAISSE" }, { date: "2026-12-20" }));
    expect(r.rapport.totaux.vehiculesTravail).toBe(2);
    const s = Object.fromEntries(r.activite.services.map((x) => [x.k, x]));
    expect(s.caisse.actions).toBe(1);
    expect(s.maintenance.actions).toBe(1);
    expect(s.operations.inactif).toBe(false);
    expect(s.hse.inactif).toBe(true);
    expect(r.activite.journalComplet).toBe(true);
    expect(r.activite.inactifs.map((x) => x.nom)).toEqual(["ANKRA KOMET YVES EMMANUEL", "KONE TILOKENI", "ZIGRE SAHIE"]);
  });
});
