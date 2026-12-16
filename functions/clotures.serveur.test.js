// Clôture de la journée d un site par le superviseur (16/12/2026), base simulée (même banc que bons).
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
db.batch = () => { const w = []; return { update: (r, d) => w.push(() => ecrire(r.path, d, true)), set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), commit: async () => w.forEach((f) => f()) }; };
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f, onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f }));
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(Date.UTC(2026, 11, 16, 18));
const { COMMANDES_CLOTURES: C } = await import("./clotures.js");
const { COMMANDES_POINTAGE: P } = await import("./pointage.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const J = (cle, o) => ecrire(`pointage_jours/2026-12-16_${cle}`, { date: "2026-12-16", cle, site: "Tongon", etat: "validee", service: "jour", ...o });

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  ecrire("utilisateurs/raf", { nom: "TANO", roleCaisse: "RAF" });
  ecrire("utilisateurs/rh", { nom: "YTE FATIMAH KPILE", roleCaisse: "SUP" });
  ecrire("utilisateurs/sup", { nom: "SUP", roleCaisse: "SUP" });
  for (const u of ["dg", "raf", "rh"]) ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }] });
  ecrire("pointage_config/config", { actif: true, validateursSites: {}, suppresseurs: [], mobilesInitiaux: true });
  ecrire("mnt_config/parc", { fiches: {} });
  J("n:KONE ALI", { nom: "KONE ALI", fonction: "CHAUFFEUR", situation: "en_fonction_camion", details: { vehicule: "1792LR01", compteur: 100, unite: "km" } });
  J("u:sup", { nom: "SUP", uid: "sup", fonction: "SUPERVISEUR", situation: "sans_camion", details: {} });
});

describe("Clôture de la journée d'un site (serveur)", () => {
  it("aperçu, fin de journée du superviseur bloquée tant que les camions ne sont pas confirmés", async () => {
    const a = await C.apercuCloture(req("sup", { site: "Tongon", date: "2026-12-16" }, "SUP"));
    expect(a.peut).toBe(true);
    expect(a.vehicules.map((v) => v.plaque)).toEqual(["1792LR01"]);
    await expect(P.declarerFinDeJournee(req("sup", { commentaire: "ok", gps: { lat: 9.9, lng: -5.6 } }, "SUP"))).rejects.toThrow(/confirmez les/);
  });
  it("clôture : bon attendu, demi-journée dans le dossier, notifications Direction / finance / RH", async () => {
    await expect(C.cloturerJourneeSite(req("sup", { site: "Tongon", date: "2026-12-16", decisions: {} }, "SUP"))).rejects.toThrow(/1792LR01/);
    const r = await C.cloturerJourneeSite(req("sup", { site: "Tongon", date: "2026-12-16", decisions: { "1792LR01_jour": { travaille: true, duree: "demi" } } }, "SUP"));
    expect(r.resume).toMatchObject({ camions: 1, engins: 0, demi: 1, personnes: 2 });
    expect(base.get("bons/1792LR01_2026-12-16_jour").data).toMatchObject({ statut: "attendu", duree: "demi" });
    expect(base.get("pointage_jours/2026-12-16_n:KONE ALI").data.cloture.duree).toBe("demi");
    expect(base.has("pointage_clotures/2026-12-16_tongon")).toBe(true);
    // Les camions sont confirmés : le superviseur valide sa journée
    expect((await P.declarerFinDeJournee(req("sup", { commentaire: "ok", gps: { lat: 9.9, lng: -5.6 } }, "SUP"))).ok).toBe(true);
    const titres = dansCollection("notifications").map((k) => base.get(k).data.titre);
    expect(titres).toContain("Tongon · 16/12/2026 : 1 camion et 0 engin au travail");
    expect(titres.some((t) => /Journée du 16\/12\/2026 · Tongon/.test(t))).toBe(true);
    expect(titres.some((t) => /2 personnes au travail/.test(t))).toBe(true);
    // Même clôture renvoyée : pas de nouvelle notification
    const n = dansCollection("notifications").length;
    await C.cloturerJourneeSite(req("sup", { site: "Tongon", date: "2026-12-16", decisions: {} }, "SUP"));
    expect(dansCollection("notifications")).toHaveLength(n);
    // Liste pour la finance
    const l = await C.listerClotures(req("raf", { debut: "2026-12-16", fin: "2026-12-16" }, "RAF"));
    expect(l.clotures[0]).toMatchObject({ site: "Tongon", resume: { camions: 1 } });
    await expect(C.listerClotures(req("x", {}, null))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("camion arrêté : pas de bon, avec le motif du superviseur", async () => {
    await C.cloturerJourneeSite(req("dg", { site: "Tongon", date: "2026-12-16", decisions: { "1792LR01_jour": { travaille: false, motif: "Panne" } } }, "DG"));
    expect(base.get("bons/1792LR01_2026-12-16_jour").data).toMatchObject({ statut: "non_produit", motif: "Superviseur : Panne" });
  });
});

describe("annonce du matin des camions (Mme SOULAMA, 16/12/2026)", () => {
  beforeEach(() => {
    base.delete("pointage_jours/2026-12-16_u:sup");
    ecrire("ops_config/config", { responsables: [{ uid: "kam", nom: "KAMARA JAMES IBRAHIM" }], superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }] });
    ecrire("utilisateurs/kam", { nom: "KAMARA JAMES IBRAHIM", roleCaisse: "OPS", poste: "RESPONSABLE DES OPERATIONS" });
    ecrire("ops_affectations/V_AA111BB01", { type: "vehicule", nom: "AA-111-BB01", contexte: "Tongon", statut: "actif" });
    ecrire("mnt_parc/AA111BB01", { etat: "panne", motif: "Boîte de vitesses" });
  });
  it("le pointage du superviseur attend l'annonce des camions du site ; ensuite il passe, et le soir part de l'annonce", async () => {
    const a = await C.apercuAnnonce(req("sup", { site: "Tongon" }, "SUP"));
    expect(a.exige).toBe(true);
    expect(a.vehicules.map((v) => v.plaque).sort()).toEqual(["1792LR01", "AA-111-BB01"]);
    expect(a.vehicules.find((v) => v.plaque === "AA-111-BB01")).toMatchObject({ immobilise: true, motifMaintenance: "Boîte de vitesses" });
    await expect(C.annoncerCamionsSite(req("sup", { site: "Tongon", reponses: { "1792LR01": { travail: true } } }, "SUP"))).rejects.toThrow(/AA-111-BB01/);
    const r = await C.annoncerCamionsSite(req("sup", { site: "Tongon", reponses: { "1792LR01": { travail: true }, AA111BB01: { travail: false, motif: "Panne" } } }, "SUP"));
    expect(r.resume).toEqual({ travail: 1, arret: 1 });
    // Le soir : le camion à l'arrêt annoncé ce matin est à confirmer, avec l'annonce
    const c = await C.apercuCloture(req("sup", { site: "Tongon", date: "2026-12-16" }, "SUP"));
    const arret = c.vehicules.find((v) => v.plaque === "AA-111-BB01");
    expect(arret.annonce).toEqual({ travail: false, motif: "Panne" });
    expect(c.annonce.par.nom).toBe("SUP");
    const e = await C.etatCamionsJour(req("dg", { date: "2026-12-16" }, "DG"));
    expect(e.annonces[0].vehicules).toHaveLength(2);
  });
  it("pointage du matin refusé sans l'annonce, accepté après", async () => {
    ecrire("pointage_config/config", { actif: true, validateursSites: {}, suppresseurs: [], mobilesInitiaux: true, superviseurs: [{ uid: "sup", nom: "SUP" }] });
    const decl = { site: "Tongon", situation: "sans_camion", service: "jour", gps: { lat: 9.5, lng: -5.6, precision: 10 } };
    await expect(P.declarerSituation(req("sup", decl, "SUP"))).rejects.toThrow(/Avant de valider votre pointage/);
    await C.annoncerCamionsSite(req("sup", { site: "Tongon", reponses: { "1792LR01": { travail: true }, AA111BB01: { travail: false, motif: "Panne" } } }, "SUP"));
    expect((await P.declarerSituation(req("sup", decl, "SUP"))).ok).toBe(true);
  });
  it("le responsable des opérations (M. KAMARA) annonce aussi, sur n'importe quel site", async () => {
    const a = await C.apercuAnnonce(req("kam", { site: "Tongon" }, "OPS"));
    expect(a.role.role).toBe("responsable");
    await expect(C.annoncerCamionsSite(req("x", { site: "Tongon", reponses: {} }, null))).rejects.toMatchObject({ code: "permission-denied" });
  });
});
