// Rapport de la Maintenance (v515), base simulée.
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
vi.mock("./immobilisations.js", () => ({ lireAnalyseImmobilisations: async () => ({
  liste: [{ immat: "AB-100-CD01", site: "Tongon", jours: 9, cause: "Boîte de vitesses" }], aVerifier: [] }) }));
const notifs = [];
vi.mock("./arrivees.js", () => ({ prevenir: async (uids, m, mod) => { notifs.push({ uids, m, mod }); return uids.length; } }));
const { COMMANDES_RAPPORTS_MAINTENANCE: C, tournerRapportsMaintenance } = await import("./rapports-maintenance.js");
const { COMMANDES_PLAN_PREVENTIF: P } = await import("./plan-preventif.js");
const { planDeLEngin, actionsDuPlan, IDS_VIDANGE } = await import("./shared/maintenance/plan-preventif.js");
const { ENGINS_BASE } = await import("./shared/maintenance/parc-base.js");
const req = (uid, token = {}, data = {}) => ({ auth: { uid, token: { actif: true, ...token } }, data });
const h = (s) => Date.parse(s);

beforeEach(() => {
  base.clear(); notifs.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/boris", { nom: "ANOMAN ASSEMIEN BORIS DIDIER", roleCaisse: "TECH" });
  ecrire("utilisateurs/loic", { nom: "BOUANDZI ISAAC LOIC KEVANE", roleCaisse: "SUP" });
  ecrire("utilisateurs/sup", { nom: "AUTRE SUPERVISEUR", roleCaisse: "SUP" });
  ecrire("mnt_config/parc", { fiches: {} });
  ecrire("mnt_parc/AB100CD01", { immat: "AB-100-CD01", site: "Tongon", etat: "panne" });
  ecrire("entries/e1", { type: "panne", camion: "AB-100-CD01", site: "Tongon", ts: h("2026-12-18T09:00:00Z"), statut: "en_cours", description: "Boîte", ticket_numero: "PAN-1" });
  ecrire("entries/e2", { type: "piece_changee", camion: "AB-100-CD01", site: "Tongon", ts: h("2026-12-18T10:00:00Z"), quantite: 2, prix_unitaire: 15000, validation: "validee" });
  ecrire("mnt_demandes/PDR-1", { statut: "a_valider", etape: 2, immat: "AB-100-CD01", site: "Tongon", soumiseLe: h("2026-12-17T08:00:00Z"), lignes: [{ designation: "Filtre", qte: 1, pu: 5000 }] });
});

describe("Rapport de la Maintenance (serveur)", () => {
  it("réservé : M. Boris, Loïc, la Direction", async () => {
    vi.setSystemTime(new Date("2026-12-19T09:00:00Z"));
    await expect(C.listerRapportsMaintenance(req("sup", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    expect((await C.listerRapportsMaintenance(req("loic", { c: "SUP" }))).liste).toEqual([]);
    const d = await C.rapportMaintenance(req("boris", { c: "TECH" }, { direct: true }));
    expect(d.rapport.direct).toBe(true);
    expect(d.rapport.indicateurs.visa_technique.lignes).toHaveLength(1);
    vi.useRealTimers();
  });

  it("7 h : urgences et bilan d'hier, notification à M. Boris et Loïc une seule fois", async () => {
    const sept = h("2026-12-19T07:00:00Z");
    vi.setSystemTime(sept);
    expect((await tournerRapportsMaintenance(sept)).id).toBe("2026-12-18_matin");
    const r = base.get("rapports_maintenance/2026-12-18_matin").data;
    expect(r.totaux).toMatchObject({ declarees: 1, ouverts: 1, coutJour: 30000, visaTechnique: 1 });
    expect(r.indicateurs.sans_affectation.lignes).toHaveLength(1);
    expect(notifs).toHaveLength(1);
    expect(notifs[0].uids.sort()).toEqual(["boris", "loic"]);
    expect(notifs[0].mod).toBe("rapport_maintenance");
    await tournerRapportsMaintenance(sept);
    expect(notifs).toHaveLength(1);
    expect((await tournerRapportsMaintenance(h("2026-12-19T12:00:00Z"))).rien).toBe(true);
    vi.useRealTimers();
  });

  it("mois : rapports du jour, journées rattrapées", async () => {
    vi.setSystemTime(new Date("2026-12-19T09:00:00Z"));
    await tournerRapportsMaintenance(h("2026-12-19T07:00:00Z"));
    const m = await C.rapportMensuelMaintenance(req("dg", { c: "DG" }, { mois: "2026-12" }));
    expect(m.rapport.totaux.jours).toBe(1);
    expect(m.rapport.manquants).toHaveLength(18);
    expect((await C.preparerJourMaintenance(req("dg", { c: "DG" }, { date: "2026-12-17" }))).ok).toBe(true);
    expect((await C.preparerJourMaintenance(req("dg", { c: "DG" }, { date: "2026-12-17" }))).deja).toBe(true);
    expect(base.get("rapports_maintenance/2026-12-17_matin").data.rattrape).toBe(true);
    expect(notifs).toHaveLength(1);
    vi.useRealTimers();
  });

  it("planification préventive : vidanges, papiers, pneus et part du préventif", async () => {
    vi.setSystemTime(new Date("2026-12-20T09:00:00Z"));
    ecrire("mnt_config/parc", { fiches: { X: { fiche: { id: "AB-200-CD01", famille: "BENNE", compteur: "km", marque: "HOWO" } } } });
    ecrire("mnt_parc/AB200CD01", { immat: "AB-200-CD01", site: "Tongon", etat: "operationnel" });
    ecrire("entries/v1", { type: "vidange", camion: "AB-200-CD01", site: "Tongon", ts: h("2026-12-02T09:00:00Z"), km: 40000 });
    ecrire("entries/r1", { type: "releve_compteur", camion: "AB-200-CD01", site: "Tongon", ts: h("2026-12-19T09:00:00Z"), km: 51000 });
    ecrire("entries/d1", { type: "document_admin", camion: "AB-200-CD01", doc_type: "vt", date_expiration: "2026-12-28", ts: h("2026-06-28T09:00:00Z") });
    ecrire("pneus/S9", { serial: "S9", location: "CAMION", immat: "AB-200-CD01", position: "E1G", sculpture: 1 });
    await expect(C.planPreventifMaintenance(req("sup", { c: "SUP" }))).rejects.toMatchObject({ code: "permission-denied" });
    // v576 : l'onglet Planification est ouvert à tout compte de la Maintenance
    expect((await C.planPreventifMaintenance(req("meca", { m: "saisie" }))).taches.length).toBeGreaterThan(0);
    const r = await C.planPreventifMaintenance(req("boris", { c: "TECH" }));
    const cles = r.taches.map((t) => t.cle);
    expect(cles).toEqual(expect.arrayContaining(["vidange-AB-200-CD01", "vt-AB-200-CD01", "pneu-S9"]));
    expect(r.taches.find((t) => t.cle === "vidange-AB-200-CD01")).toMatchObject({ periode: "retard", site: "Tongon" });
    expect(r.taches.find((t) => t.cle === "vt-AB-200-CD01")).toMatchObject({ periode: "suivante", date: "2026-12-28" });
    expect(r.part).toMatchObject({ pct: 50 });
    expect(r.resume.periodes.retard).toBeGreaterThanOrEqual(2);
    vi.useRealTimers();
  });

  it("plan par engin (v575) : la Maintenance note les travaux faits, la vidange et le calendrier les reprennent", async () => {
    vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));
    ecrire("utilisateurs/meca", { nom: "MECANICIEN TEST", roleMaintenance: "saisie" });
    ecrire("ops_config/config", {});
    const howo = ENGINS_BASE.find((e) => e.id === "1792LR01");
    const acts = actionsDuPlan(planDeLEngin(howo));
    const vid = acts.find((a) => IDS_VIDANGE.has(a.id));
    const courroie = acts.find((a) => !a.routine && a.km === 5000 && a.jours === 30);
    ecrire("entries/r9", { type: "releve_compteur", camion: "1792LR01", site: "Tongon", ts: h("2026-12-23T09:00:00Z"), km: 61000 });
    ecrire("entries/r8", { type: "releve_compteur", camion: "1792LR01", site: "Tongon", ts: h("2026-12-03T09:00:00Z"), km: 57000 });
    await expect(P.noterPreventif(req("sup", { c: "SUP" }, { engin: "1792LR01", actions: [vid.id], date: "2026-12-20" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(P.noterPreventif(req("meca", { m: "saisie" }, { engin: "1792LR01", actions: ["inconnu"], date: "2026-12-20" }))).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(P.noterPreventif(req("meca", { m: "saisie" }, { engin: "1792LR01", actions: [vid.id], date: "2026-12-30" }))).rejects.toMatchObject({ code: "invalid-argument" });
    expect(await P.noterPreventif(req("meca", { m: "saisie" }, { engin: "1792LR01", actions: [vid.id], date: "2026-12-20", compteur: "60 000" }))).toMatchObject({ ok: true, notes: 1 });
    expect(await P.noterPreventif(req("meca", { m: "saisie" }, { engin: "1792LR01", actions: [courroie.id], date: "2026-11-30", compteur: 56000, note: "Courroie neuve" }))).toMatchObject({ ok: true });
    const d = base.get("mnt_preventif/1792LR01").data;
    expect(d.faits[vid.id]).toMatchObject({ compteur: 60000, par: "MECANICIEN TEST", date: "2026-12-20" });
    expect(d.histo).toHaveLength(2);
    const r = await P.planEnginsPreventif(req("meca", { m: "saisie" }));
    const e = r.engins.find((x) => x.id === "1792LR01");
    expect(e).toMatchObject({ site: "", compteur: { valeur: 61000 } });
    expect(e.faits[courroie.id].note).toBe("Courroie neuve");
    expect(e.vidanges[0].valeur).toBe(60000);
    expect(r.peutNoter).toBe(true);
    const plan = await C.planPreventifMaintenance(req("boris", { c: "TECH" }));
    expect(plan.taches.find((t) => t.cle === "vidange-1792LR01")?.periode).not.toBe("retard");
    expect(plan.taches.find((t) => t.type === "plan" && t.engin === "1792LR01")).toMatchObject({ periode: "retard" }); // courroie : 1 mois dépassé
    vi.useRealTimers();
  });
});
