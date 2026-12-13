// Module HSE : inspection quotidienne des véhicules (13/12/2026), base simulée (même banc que hse-formations).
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
const { COMMANDES_HSE_INSPECTIONS: C, bloquerSiVehiculeHse, tournerRappelInspections, inspectionsDuVehicule } = await import("./hse-inspections.js");
const { ITEMS_INSPECTION } = await import("./shared/hse/inspections.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const auj = new Date().toISOString().slice(0, 10);
const tout = (n = "G") => Object.fromEntries(ITEMS_INSPECTION.map((x) => [x.k, n]));
const FICHE = { date: auj, site: "Tongon", immat: "AA-721-FZ01", chauffeur: "KONE ALI", notes: tout(), resultat: "A", travail: true };
const REFUS = { ...FICHE, notes: { ...tout(), pneus: "B" }, resultat: "D", travail: false, observations: "Pneus lisses, à remplacer" };

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/ankra", { nom: "ANKRA", roleCaisse: "HSE" });
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  ecrire("utilisateurs/sup", { nom: "SUP", roleCaisse: "SUP" });
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }], maintenance: [{ uid: "boris", nom: "BORIS" }] });
  ecrire("ops_affectations/V_AA721FZ01", { type: "vehicule", statut: "actif", nom: "AA-721-FZ01", contexte: "Tongon" });
  ecrire(`pointage_jours/${auj}_n:KONE ALI`, { date: auj, etat: "declaree", site: "Tongon", nom: "KONE ALI", details: { vehicule: "6390WWCI01" } });
});

describe("Inspection HSE des véhicules (serveur)", () => {
  it("liste du jour : véhicules des Opérations et du pointage, encore à inspecter ; droits renvoyés", async () => {
    const r = await C.listerInspectionsHse(req("ankra", {}, "HSE"));
    expect(r.vehicules.map((x) => x.cle)).toEqual(["6390WWCI01", "AA721FZ01"]);
    expect(r.reste).toEqual({ total: 2, parSite: [{ site: "Tongon", n: 2 }] });
    expect(r.droits).toEqual({ inspecter: true, decider: false });
    expect((await C.listerInspectionsHse(req("dg", {}, "DG"))).droits).toEqual({ inspecter: false, decider: true });
  });
  it("seul le HSE remplit la fiche ; acceptée = rien de bloqué", async () => {
    await expect(C.enregistrerInspectionHse(req("sup", FICHE, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    const { statut } = await C.enregistrerInspectionHse(req("ankra", FICHE, "HSE"));
    expect(statut).toBe("acceptee");
    const r = await C.listerInspectionsHse(req("ankra", {}, "HSE"));
    expect(r.reste.total).toBe(1);
    await expect(bloquerSiVehiculeHse(["AA721FZ01"])).resolves.toBeUndefined();
  });
  it("Non du HSE : en attente de la Direction, pas encore bloquant ; Direction et superviseur prévenus", async () => {
    const { id, statut } = await C.enregistrerInspectionHse(req("ankra", REFUS, "HSE"));
    expect(statut).toBe("refus_attente");
    await expect(bloquerSiVehiculeHse(["AA-721-FZ01"])).resolves.toBeUndefined();
    const notifs = dansCollection("notifications").map((k) => base.get(k).data);
    expect(notifs.some((n) => n.uids.includes("dg") && /à valider/.test(n.titre))).toBe(true);
    expect(notifs.some((n) => n.uids.includes("sup"))).toBe(true);
    expect((await C.listerInspectionsHse(req("dg", {}, "DG"))).attente.map((x) => x.id)).toEqual([id]);
  });
  it("Direction confirme : véhicule bloqué (convoi, pointage) jusqu'à une nouvelle inspection acceptée", async () => {
    const { id } = await C.enregistrerInspectionHse(req("ankra", REFUS, "HSE"));
    await expect(C.deciderInspectionHse(req("ankra", { id, decision: "confirmer" }, "HSE"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.deciderInspectionHse(req("dg", { id, decision: "confirmer" }, "DG"));
    expect(base.get(`hse_inspections/${id}`).data.statut).toBe("refus_confirme");
    await expect(bloquerSiVehiculeHse(["aa 721 fz01"])).rejects.toThrow(/bloqué par le HSE/);
    await expect(C.deciderInspectionHse(req("dg", { id, decision: "lever", motif: "Encore" }, "DG"))).rejects.toThrow(/déjà été traité/);
    expect((await inspectionsDuVehicule("AA-721-FZ01")).blocage).toMatchObject({ actif: true });
    const r = await C.enregistrerInspectionHse(req("ankra", FICHE, "HSE"));
    expect(r.debloque).toBe(true);
    await expect(bloquerSiVehiculeHse(["AA721FZ01"])).resolves.toBeUndefined();
    expect(base.get("hse_blocages/AA721FZ01").data.leve).toMatchObject({ inspection: r.id });
  });
  it("Direction lève le refus avec motif : le véhicule n'est pas bloqué ; déblocage manuel motivé", async () => {
    const { id } = await C.enregistrerInspectionHse(req("ankra", REFUS, "HSE"));
    await expect(C.deciderInspectionHse(req("dg", { id, decision: "lever" }, "DG"))).rejects.toThrow(/pourquoi/);
    await C.deciderInspectionHse(req("dg", { id, decision: "lever", motif: "Pneus changés ce matin" }, "DG"));
    expect(base.get(`hse_inspections/${id}`).data.statut).toBe("refus_leve");
    await expect(bloquerSiVehiculeHse(["AA721FZ01"])).resolves.toBeUndefined();
    const b = await C.enregistrerInspectionHse(req("ankra", REFUS, "HSE"));
    await C.deciderInspectionHse(req("dg", { id: b.id, decision: "confirmer" }, "DG"));
    await expect(C.leverBlocageHse(req("dg", { cle: "AA721FZ01", motif: "" }, "DG"))).rejects.toThrow(/motif/);
    await C.leverBlocageHse(req("dg", { cle: "AA721FZ01", motif: "Réparé à l'atelier" }, "DG"));
    await expect(bloquerSiVehiculeHse(["AA721FZ01"])).resolves.toBeUndefined();
  });
  it("rappel : les véhicules sans fiche, aux comptes HSE", async () => {
    await C.enregistrerInspectionHse(req("ankra", FICHE, "HSE"));
    const r = await tournerRappelInspections(auj);
    expect(r.total).toBe(1);
    const n = dansCollection("notifications").map((k) => base.get(k).data).find((x) => x.titre === "Inspections HSE à faire");
    expect(n.uids).toEqual(["ankra"]);
    expect(n.corps).toMatch(/Tongon \(1\)/);
  });
});
