// Comptes terrain et espace chauffeur (v400) : base Firestore simulée.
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
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q, orderBy: () => q };
  return q;
};
const db = {
  batch: () => { const w = []; return { set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), update: (r, d) => w.push(() => ecrire(r.path, d, true)), delete: (r) => w.push(() => base.delete(r.path)), commit: async () => w.forEach((f) => f()) }; },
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
  FieldValue: { delete: () => undefined, serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));
const claims = new Map();
const crees = [];
vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({
    setCustomUserClaims: async (uid, c) => { claims.set(uid, c); },
    createUser: async (u) => { const uid = `u${++compteur}`; crees.push({ uid, ...u }); return { uid }; },
    updateUser: async () => ({}), revokeRefreshTokens: async () => {}, getUser: async (uid) => ({ uid, displayName: uid }),
    getUserByEmail: async () => { throw Object.assign(new Error("absent"), { code: "auth/user-not-found" }); },
  }),
}));
const { synchroniserComptesTerrain, COMMANDES_TERRAIN } = await import("./terrain.js");
const R = await import("./rotations-preparees.js");
const req = (uid, data, token = { actif: true, tr: true }) => ({ auth: { uid, nom: uid.toUpperCase(), token }, data });

beforeEach(() => {
  base.clear(); claims.clear(); crees.length = 0;
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "KOUAME YAO", categorie: "CONDUITE POIDS LOURDS", poste: "Chauffeur", site: "Tongon" },
    { nom: "TRAORE ALI", categorie: "CONDUITE D'ENGINS", poste: "Opérateur" },
    { nom: "BAMBA ISSA", categorie: "MAINTENANCE" },
    { nom: "ALI KONE", categorie: "CONDUITE POIDS LOURDS" },
  ] });
  ecrire("utilisateurs/ali", { nom: "KONE ALI", roleMaintenance: "saisie", actif: true });
  ecrire("utilisateurs/zig", { nom: "ZIGRE SAHIE", roleCaisse: "CAISSE", payeur: true, actif: true });
});

describe("comptes terrain", () => {
  it("un compte par chauffeur ou opérateur sans compte, connexion en touchant son nom, jamais deux fois", async () => {
    const r = await synchroniserComptesTerrain();
    expect(r.crees).toEqual(["KOUAME YAO", "TRAORE ALI"]);
    const uid = crees[0].uid;
    expect(claims.get(uid)).toEqual({ tr: true, actif: true });
    expect(base.get(`annuaire/${uid}`).data).toMatchObject({ nom: "KOUAME YAO", motDePasse: null, terrain: true, categorie: "CONDUITE POIDS LOURDS" });
    expect(base.get(`comptes_prives/${uid}`).data.mdp).toBeTruthy();
    expect(base.get(`utilisateurs/${uid}`).data).toMatchObject({ terrain: true, roleMaintenance: null, roleCaisse: null, site: "Tongon" });
    expect((await synchroniserComptesTerrain()).crees).toEqual([]);
  });
});

describe("espace chauffeur", () => {
  it("transport : demande de la Caisse au nom du chauffeur, exécutant = caisse habilitée", async () => {
    ecrire("utilisateurs/c1", { nom: "KOUAME YAO", terrain: true, actif: true, site: "Tongon" });
    const r = await COMMANDES_TERRAIN.demanderTransportTerrain(req("c1", { trajet: "Tongon → Abidjan (repos)", sens: "repos", site: "Tongon", montant: "15000", wave: "0700000001" }));
    const d = base.get(`demandes/${r.id}`).data;
    expect(d).toMatchObject({ type: "transport", demandeur: expect.objectContaining({ uid: "c1", nom: "KOUAME YAO" }), executant: "zig" });
    expect(d.groupe[0]).toMatchObject({ nom: "KOUAME YAO", montant: 15000 });
    await expect(COMMANDES_TERRAIN.demanderTransportTerrain(req("c1", { trajet: "Tongon", site: "", montant: 1, wave: "1" }))).rejects.toThrow(/trajet|site/);
    // Une personne, une demande (25/12/2026) : la même demande le même jour est refusée et dit où en est la première
    await expect(COMMANDES_TERRAIN.demanderTransportTerrain(req("c1", { trajet: "Tongon → Abidjan (repos)", sens: "repos", site: "Tongon", montant: "15000", wave: "0700000001" })))
      .rejects.toThrow(/déjà une demande de transport \(Départ en repos\).*en attente de validation.*très bientôt/);
    // Autre sens le même jour : possible
    await expect(COMMANDES_TERRAIN.demanderTransportTerrain(req("c1", { trajet: "Abidjan → Tongon", sens: "remontee", site: "Tongon", montant: "15000", wave: "0700000001" }))).resolves.toHaveProperty("num");
  });
  it("ÉPI manquant : enregistré, traité par le HSE ; refusé à un chauffeur", async () => {
    ecrire("utilisateurs/c1", { nom: "KOUAME YAO", terrain: true, actif: true });
    ecrire("utilisateurs/h", { nom: "ANKRA", roleCaisse: "HSE", actif: true });
    const { id } = await COMMANDES_TERRAIN.signalerEpiManquant(req("c1", { articles: ["Gants"], site: "Tongon" }));
    expect(base.get(`hse_signalements/${id}`).data).toMatchObject({ articles: ["Gants"], statut: "ouvert", par: { uid: "c1", nom: "KOUAME YAO" } });
    await expect(COMMANDES_TERRAIN.listerSignalementsHse(req("c1", {}))).rejects.toThrow(/HSE/);
    await COMMANDES_TERRAIN.traiterSignalementHse(req("h", { id, note: "Remis ce matin" }, { actif: true, c: "HSE" }));
    expect(base.get(`hse_signalements/${id}`).data).toMatchObject({ statut: "traite", traite: expect.objectContaining({ nom: "ANKRA", note: "Remis ce matin" }) });
  });
  it("mes jours et rations : mes pointages et mes demandes", async () => {
    ecrire("utilisateurs/c1", { nom: "KOUAME YAO", terrain: true, actif: true });
    const auj = new Date().toISOString().slice(0, 10);
    ecrire(`pointage_jours/${auj}_u:c1`, { uid: "c1", nom: "KOUAME YAO", date: auj, situation: "en_fonction_camion", etat: "validee", site: "Tongon" });
    const r = await COMMANDES_TERRAIN.monEspaceTerrain(req("c1", {}));
    expect(r.resume).toMatchObject({ jours: 1, confirmes: 1, travail: 1 });
  });
});


describe("rotations préparées à l'avance (25/12/2026)", () => {
  const sup = (data) => req("superv", data, { actif: true, c: "SUP" });
  const jour = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const rotation = (dateDepart) => ({ sens: "remontee", site: "Tongon", dateDepart, lignes: [
    { nom: "KOUAME YAO", trajet: "Abidjan → Tongon", wave: "0700000001", montant: 15000 },
    { nom: "TRAORE ALI", trajet: "Abidjan → Tongon", wave: "0700000002", montant: 15000 },
  ] });

  it("préparée jusqu'à 14 jours avant, deux validations, n'entre en Caisse que la veille du départ", async () => {
    ecrire("utilisateurs/superv", { nom: "SUPERV", roleCaisse: "SUP", actif: true });
    await expect(R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ r: rotation(jour(15)) }))).rejects.toThrow(/14 jours/);
    const { id } = await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ r: rotation(jour(5)) }));
    await expect(R.COMMANDES_ROTATIONS_PREPAREES.validerRotationGlobale(sup({ id }))).rejects.toThrow(/chaque ligne/);
    await R.COMMANDES_ROTATIONS_PREPAREES.validerLigneRotation(sup({ id, index: 0 }));
    await R.COMMANDES_ROTATIONS_PREPAREES.validerLigneRotation(sup({ id, index: 1 }));
    const g = await R.COMMANDES_ROTATIONS_PREPAREES.validerRotationGlobale(sup({ id }));
    expect(g).toMatchObject({ statut: "validee", entree: jour(4) });
    // Pas encore la veille : rien dans la Caisse
    await R.tournerRotationsPreparees();
    expect(docs("demandes")).toHaveLength(0);
    // La même personne ne peut pas être prévue deux fois le même jour, même dans une autre rotation
    await expect(R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ r: rotation(jour(5)) }))).rejects.toThrow(/KOUAME YAO a déjà une demande de transport.*rotation préparée.*entrera dans la Caisse/);
    // La veille du départ : la demande de transport entre dans la Caisse
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 4 * 864e5);
    const r = await R.tournerRotationsPreparees();
    vi.useRealTimers();
    expect(base.get(`rotations_preparees/${id}`).data.erreur).toBeNull();
    expect(r.entrees).toBe(1);
    const d = docs("demandes").find((x) => x.rotationPreparee?.id === id);
    expect(d).toMatchObject({ type: "transport", date: jour(5), statut: "attente", executant: "zig", demandeur: expect.objectContaining({ uid: "superv" }) });
    expect(d.groupe.map((p) => p.nom)).toEqual(["KOUAME YAO", "TRAORE ALI"]);
    expect(base.get(`rotations_preparees/${id}`).data).toMatchObject({ statut: "en_caisse", demande: { num: d.num } });
  });

  it("une modification remet les deux validations à zéro ; annulation avec motif", async () => {
    const { id } = await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ r: rotation(jour(3)) }));
    await R.COMMANDES_ROTATIONS_PREPAREES.validerLigneRotation(sup({ id, index: 0 }));
    await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ id, r: { ...rotation(jour(3)), obs: "Changement" } }));
    expect(base.get(`rotations_preparees/${id}`).data.lignes.every((l) => !l.validee)).toBe(true);
    await expect(R.COMMANDES_ROTATIONS_PREPAREES.validerLigneRotation(req("autre", { id, index: 0 }, { actif: true, c: "SUP" }))).rejects.toThrow(/réservée/);
    await expect(R.COMMANDES_ROTATIONS_PREPAREES.annulerRotationPreparee(sup({ id, motif: "" }))).rejects.toThrow(/motif/);
    await R.COMMANDES_ROTATIONS_PREPAREES.annulerRotationPreparee(sup({ id, motif: "Plus besoin" }));
    expect(base.get(`rotations_preparees/${id}`).data.statut).toBe("annulee");
  });
});

describe("rotation : les personnes sont prévenues (v641)", () => {
  const sup = (data) => req("superv", data, { actif: true, c: "SUP" });
  const jour = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const rotation = (lignes) => ({ sens: "remontee", site: "Tongon", dateDepart: jour(5), lignes });
  const l = (nom, n) => ({ nom, trajet: "Abidjan → Tongon", wave: `070000000${n}`, montant: 15000 });
  const valider = async (id, n) => {
    for (let i = 0; i < n; i++) await R.COMMANDES_ROTATIONS_PREPAREES.validerLigneRotation(sup({ id, index: i }));
    return R.COMMANDES_ROTATIONS_PREPAREES.validerRotationGlobale(sup({ id }));
  };
  const notes = (uid) => docs("notifications").filter((n) => (n.uids || []).includes(uid));

  it("validation globale : une notification par personne avec compte ; retirée et annulée prévenues", async () => {
    ecrire("utilisateurs/superv", { nom: "SUPERV", roleCaisse: "SUP", actif: true });
    ecrire("utilisateurs/c1", { nom: "YAO KOUAME", terrain: true, actif: true });
    const { id } = await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ r: rotation([l("KOUAME YAO", 1), l("TRAORE ALI", 2)]) }));
    const g = await valider(id, 2);
    expect(g).toMatchObject({ statut: "validee", prevenus: 1, sansCompte: ["TRAORE ALI"] });
    expect(notes("c1").map((n) => n.corps).join(" ")).toMatch(/Ne faites pas de demande de transport/);
    expect(base.get(`rotations_preparees/${id}`).data.prevenus.map((p) => [p.nom, p.ok])).toEqual([["KOUAME YAO", true], ["TRAORE ALI", false]]);
    // Revalidée sans changement pour lui : pas de seconde notification
    await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ id, r: rotation([l("KOUAME YAO", 1), l("TRAORE ALI", 2)]) }));
    await valider(id, 2);
    expect(notes("c1")).toHaveLength(1);
    // Retiré de la rotation : prévenu tout de suite
    await R.COMMANDES_ROTATIONS_PREPAREES.enregistrerRotationPreparee(sup({ id, r: rotation([l("TRAORE ALI", 2)]) }));
    expect(notes("c1").at(-1).titre).toMatch(/vous n'y êtes plus/);
    // Annulation : les personnes encore prévenues l'apprennent
    ecrire("utilisateurs/c2", { nom: "TRAORE ALI", terrain: true, actif: true });
    await valider(id, 1);
    const a = await R.COMMANDES_ROTATIONS_PREPAREES.annulerRotationPreparee(sup({ id, motif: "Client arrêté" }));
    expect(a.prevenus).toBe(1);
    expect(notes("c2").at(-1).corps).toMatch(/annulée : Client arrêté/);
  });
});
