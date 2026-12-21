// Rapport d'activité quotidien (19/12/2026), base simulée.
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
vi.mock("./immobilisations.js", () => ({ lireAnalyseImmobilisations: async () => ({
  liste: [{ immat: "AB-100-CD01", site: "Tongon", jours: 9, cause: "Boîte de vitesses" }], aVerifier: [] }) }));
const notifs = [];
vi.mock("./arrivees.js", () => ({ prevenir: async (uids, m, mod) => { notifs.push({ uids, m, mod }); return uids.length; } }));
const { COMMANDES_RAPPORTS_QUOTIDIENS: C, tournerRapportsQuotidiens } = await import("./rapports-quotidiens.js");
const { viderCacheRapports } = await import("./rapports.js");
const { definirDonneesDrive } = await import("./donnees-drive.js");
// Données du Drive vides par défaut : les tests qui les utilisent les posent eux-mêmes
definirDonneesDrive({});
const req = (uid, token = {}, data = {}) => ({ auth: { uid, token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear(); viderCacheRapports(); notifs.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "RAF" });
  ecrire("utilisateurs/james", { nom: "KAMARA JAMES IBRAHIM", roleCaisse: "SUP" });
  ecrire("utilisateurs/sup", { nom: "AUTRE SUPERVISEUR", roleCaisse: "SUP" });
  ecrire("ops_config/config", { tarifs: { Tongon: 10000 } });
  ecrire("mnt_parc/AA721FZ01", { immat: "AA-721-FZ01", site: "Tongon", etat: "operationnel" });
  ecrire("caisse_config/personnel", { personnel: [{ nom: "ALPHA" }, { nom: "BETA" }] });
  const j = (nom, date, extra = {}) => ({ nom, date, site: "Tongon", etat: "validee", fonction: "CHAUFFEUR", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" }, ...extra });
  ecrire("pointage_jours/1", j("ALPHA", "2026-12-18"));
  ecrire("pointage_jours/2", j("BETA", "2026-12-18", { situation: "sans_camion", fonction: "MECANICIEN", details: {} }));
  ecrire("ops_convois/CV1", { id: "CV1", date: "2026-12-18", contexte: "Tongon", statut: "arrive", vehicules: [{ immat: "AA-721-FZ01", tonnage: 30 }] });
  const t = Date.parse("2026-12-18T10:00:00Z");
  ecrire("caisse_mouvements/m1", { type: "paiement", compte: "wave", montant: -50000, at: t, demande: { num: "LS-1", typeNom: "Carburant", site: "Tongon" } });
  ecrire("caisse_mouvements/m2", { type: "approvisionnement", compte: "wave", montant: 900000, at: t });
  ecrire("demandes/d1", { num: "LS-2", type: "pieces", typeNom: "Pièces", total: 80000, statut: "attente", site: "Tongon", createdAt: t });
  ecrire("demandes/d2", { num: "LS-3", type: "pieces", total: 70000, statut: "refuse", site: "Tongon", createdAt: t });
});

describe("Rapport d'activité quotidien (serveur)", () => {
  it("réservé : Direction, service financier et personnes nommées", async () => {
    vi.setSystemTime(new Date("2026-12-19T09:00:00Z"));
    await expect(C.listerRapportsQuotidiens(req("sup", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.listerRapportsQuotidiens(req("james", { c: "SUP" }));
    // Le bilan d'hier est déjà consultable
    expect(r.liste.map((x) => x.id)).toContain("2026-12-18_matin");
    expect(notifs).toHaveLength(0);
    vi.useRealTimers();
  });

  it("8 h : bilan d'hier, chiffres par site et notification une seule fois", async () => {
    const huit = Date.parse("2026-12-19T08:00:00Z");
    vi.setSystemTime(huit);
    const res = await tournerRapportsQuotidiens(huit);
    expect(res.id).toBe("2026-12-18_matin");
    const r = base.get("rapports_activite/2026-12-18_matin").data;
    expect(r.totaux).toMatchObject({ ca: 300000, vehiculesTravail: 1, chauffeurs: 1, personnes: 2, enPanne: 1, depensesPayees: 50000, depensesEngagees: 80000 });
    expect(r.sites.find((s) => s.site === "Tongon")).toMatchObject({ ca: 300000, camionsTravail: 1, enPanne: 1 });
    expect(notifs).toHaveLength(1);
    expect(notifs[0].uids.sort()).toEqual(["dg", "james", "raf"]);
    expect(notifs[0].m.titre).toContain("Bilan d'hier");
    await tournerRapportsQuotidiens(huit);
    expect(notifs).toHaveLength(1);
    vi.useRealTimers();
  });

  it("20 h : point du jour ; en journée, le rapport d'aujourd'hui est en direct", async () => {
    vi.setSystemTime(new Date("2026-12-18T15:00:00Z"));
    const direct = await C.rapportQuotidien(req("dg", { c: "DG" }, { date: "2026-12-18", moment: "soir" }));
    expect(direct.rapport.direct).toBe(true);
    expect(base.has("rapports_activite/2026-12-18_soir")).toBe(false);
    const vingt = Date.parse("2026-12-18T20:00:00Z");
    vi.setSystemTime(vingt);
    expect((await tournerRapportsQuotidiens(vingt)).id).toBe("2026-12-18_soir");
    expect((await tournerRapportsQuotidiens(Date.parse("2026-12-18T14:00:00Z"))).rien).toBe(true);
    const lu = await C.rapportQuotidien(req("raf", { c: "RAF" }, { date: "2026-12-18", moment: "soir" }));
    expect(lu.rapport.totaux.ca).toBe(300000);
    vi.useRealTimers();
  });

  it("rapport du mois : les journées manquantes se calculent une par une, puis s'additionnent (v514)", async () => {
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    await expect(C.rapportMensuelActivite(req("sup", { c: "SUP" }, { mois: "2026-12" }))).rejects.toMatchObject({ code: "permission-denied" });
    let m = await C.rapportMensuelActivite(req("dg", { c: "DG" }, { mois: "2026-12" }));
    expect(m.rapport.manquants).toHaveLength(18);
    expect(m.moisProposes).toEqual(["2026-12", "2026-11", "2026-10"]);
    await expect(C.preparerJourRapport(req("dg", { c: "DG" }, { date: "2026-12-19" }))).rejects.toThrow(/passée/);
    expect((await C.preparerJourRapport(req("raf", { c: "RAF" }, { date: "2026-12-18" }))).ca).toBe(300000);
    expect((await C.preparerJourRapport(req("raf", { c: "RAF" }, { date: "2026-12-18" }))).deja).toBe(true);
    expect(notifs).toHaveLength(0);
    m = await C.rapportMensuelActivite(req("james", { c: "SUP" }, { mois: "2026-12" }));
    expect(m.rapport.manquants).toHaveLength(17);
    expect(m.rapport.totaux).toMatchObject({ jours: 1, ca: 300000 });
    vi.useRealTimers();
  });

  it("chiffre d'affaires par jour, par mois et mois en cours (21/12/2026)", async () => {
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    await expect(C.caPeriodes(req("sup", { c: "SUP" }, {}))).rejects.toMatchObject({ code: "permission-denied" });
    await C.preparerJourRapport(req("raf", { c: "RAF" }, { date: "2026-12-18" }));
    const p = await C.caPeriodes(req("james", { c: "SUP" }, {}));
    // Depuis janvier 2026 (facturé de la comptabilité, CA du jour du Drive)
    expect(p.mois.map((m) => m.mois)).toEqual(["2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2026-04", "2026-03", "2026-02", "2026-01"]);
    expect(p.mois.find((m) => m.mois === "2026-09").manquants).toEqual([]); // avant les rapports : rien à calculer
    expect(p.jours.find((j) => j.date === "2026-12-18")).toMatchObject({ ca: 300000, direct: false });
    // Aujourd'hui : en direct (pas encore de rapport gardé)
    expect(p.jours[0]).toMatchObject({ date: "2026-12-19", direct: true });
    expect(p.moisEnCours.ca).toBe(300000 + p.jours[0].ca);
    const t = await C.caPeriodes(req("dg", { c: "DG" }, { site: "Tongon" }));
    expect(t.jours.find((j) => j.date === "2026-12-18").ca).toBe(300000);
    const autre = await C.caPeriodes(req("dg", { c: "DG" }, { site: "PFO Soubré" }));
    expect(autre.jours.find((j) => j.date === "2026-12-18").ca).toBe(0);
    vi.useRealTimers();
  });

  it("le Drive partout : une journée saisie dans le Drive prend son CA ; facturé par mois ; rapport du jour et du mois (21/12/2026)", async () => {
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    definirDonneesDrive({
      ca: { couverture: { "2026-12": "2026-12-18", "2026-09": "2026-09-30" }, lignes: [
        { d: "2026-12-18", a: "TONGON FONONDARA-MINE", i: "AA-721-FZ01", m: "Tonnage", q: 44, t: 44, ca: 447128, ls: 447128, st: "" },
        { d: "2026-12-18", a: "PFO - SOUBRE", i: "22827WWCI01", m: "Jour", q: 1, t: 0, ca: 180000, ls: 180000, st: "" },
        { d: "2026-12-17", a: "PFO - SOUBRE", i: "22827WWCI01", m: "Jour", q: 1, t: 0, ca: 180000, ls: 180000, st: "" },
        { d: "2026-09-10", a: "TENGRELA", i: "AA-721-FZ01", m: "Tonnage", q: 38, t: 38, ca: 266000, ls: 266000, st: "" },
      ] },
      factures: { mois: { "2026-12": { ht: 168707986, ttc: 196483423, factures: 7, avoirs: 0, clients: { SILO: 119022986 } } } },
    });
    try {
      await C.preparerJourRapport(req("raf", { c: "RAF" }, { date: "2026-12-18" }));
      const p = await C.caPeriodes(req("james", { c: "SUP" }, {}));
      // 18/12 : rapport de l'application (300 000) remplacé par le Drive (627 128) ; 17/12 : seulement dans le Drive
      expect(p.jours.find((j) => j.date === "2026-12-18")).toMatchObject({ ca: 627128, drive: true });
      expect(p.jours.find((j) => j.date === "2026-12-17")).toMatchObject({ ca: 180000, drive: true });
      expect(p.mois.find((m) => m.mois === "2026-09")).toMatchObject({ ca: 266000, joursDrive: 1 });
      expect(p.mois.find((m) => m.mois === "2026-12")).toMatchObject({ factureHt: 168707986, factureTtc: 196483423 });
      expect(p.drive.couverture["2026-12"]).toBe("2026-12-18");
      const s = await C.caPeriodes(req("dg", { c: "DG" }, { site: "PFO Soubré" }));
      expect(s.jours.find((j) => j.date === "2026-12-18").ca).toBe(180000);
      // Rapport du jour : CA du Drive, le reste du rapport gardé
      const j = await C.rapportQuotidien(req("dg", { c: "DG" }, { date: "2026-12-18", moment: "matin" }));
      expect(j.rapport).toMatchObject({ drive: true, totaux: { ca: 627128, caApplication: 300000 } });
      expect(j.rapport.ca.lignes.map((l) => l.source)).toEqual(["drive", "drive"]);
      // Rapport du mois
      const m = await C.rapportMensuelActivite(req("dg", { c: "DG" }, { mois: "2026-12" }));
      expect(m.rapport.totaux.ca).toBe(627128 + 180000);
      expect(m.rapport.joursDrive).toBe(2);
      expect(m.rapport.facture.ht).toBe(168707986);
    } finally { definirDonneesDrive({}); vi.useRealTimers(); }
  });
});
