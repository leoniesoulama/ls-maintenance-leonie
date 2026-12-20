// Suivi des pièces (20/12/2026) : coursier, gare, arrivée sur site, remise, pose (base simulée).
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

vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const S = await import("./suivi-pieces.js");
const C = S.COMMANDES_SUIVI_PIECES;
const req = (uid, data, c = null, m = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c, m } }, data });
const photo = (n) => ({ path: `photos/suivi/${n}.jpg`, url: `https://firebasestorage.googleapis.com/${n}.jpg` });
const suivi = () => base.get("mnt_suivi_pieces/PDR-2026-000040").data;
const pdr = () => base.get("mnt_demandes/PDR-2026-000040").data;
const T0 = Date.UTC(2026, 11, 20, 9);
const D = { id: "PDR-2026-000040", statut: "commandee", site: "Tongon", immat: "1791LR01", demandeur: { uid: "sup", nom: "SUP" }, paiement: { at: T0 },
  lignes: [{ designation: "Filtre à huile", famille: "filtration", qte: 2, recue: 0, montee: 0, pu: 5000, fournisseur: "CFAO", unite: "pièce" }] };

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { responsables: [], superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }], maintenance: [] });
  ecrire("utilisateurs/c1", { nom: "DJAKI KOFFI", roleCaisse: "COURSIER" });
  ecrire("utilisateurs/m1", { nom: "SAMBLE MOHAMED", roleMaintenance: "saisie", poste: "MECANICIEN" });
  ecrire("utilisateurs/boris", { nom: "BORIS", roleCaisse: "TECH" });
  ecrire("utilisateurs/dg", { nom: "DG", roleCaisse: "DG" });
  for (const uid of ["c1", "m1", "sup", "boris", "dg"]) ecrire(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  const { id, ...d } = D;
  ecrire(`mnt_demandes/${id}`, d);
});

describe("suivi des pièces (serveur)", () => {
  it("paiement → coursier → gare → arrivée (stock du site) → remise → pose avec photos (pièce changée)", async () => {
    await S.creerSuiviPiece(D, T0);
    expect(suivi()).toMatchObject({ statut: "a_acheter", ouvert: true });
    expect(envoyes.at(-1).tokens).toEqual(["jeton-c1"]);
    await expect(C.agirSuiviPiece(req("m1", { id: D.id, action: "acheter" }, null, "saisie"))).rejects.toThrow(/ne vous revient pas/);
    await C.agirSuiviPiece(req("c1", { id: D.id, action: "acheter" }, "COURSIER"));
    await expect(C.agirSuiviPiece(req("c1", { id: D.id, action: "deposer", compagnie: "UTB", colis: "45" }, "COURSIER"))).rejects.toThrow(/photo du reçu/);
    await C.agirSuiviPiece(req("c1", { id: D.id, action: "deposer", compagnie: "UTB", colis: "45", frais: 2000, photoRecu: photo("recu") }, "COURSIER"));
    expect(suivi().statut).toBe("en_route");
    expect(envoyes.some((m) => m.tokens.includes("jeton-sup") && /envoyée vers Tongon/.test(m.data.titre))).toBe(true);
    const pers = await C.personnesSitePiece(req("sup", { id: D.id }, "SUP"));
    expect(pers.personnes.map((p) => p.nom)).toContain("SUP");
    // Le superviseur a fait la demande : il confirme quand même l'arrivée (la personne qui reçoit confirme ensuite)
    await C.agirSuiviPiece(req("sup", { id: D.id, action: "arriver", etat: "bon", photo: photo("colis"), remiseA: { nom: "SAMBLE MOHAMED", uid: "m1" } }, "SUP"));
    expect(suivi()).toMatchObject({ statut: "remise", remise: { nom: "SAMBLE MOHAMED", uid: "m1" } });
    expect(pdr()).toMatchObject({ statut: "recue" });
    expect(pdr().lignes[0].recue).toBe(2);
    expect(pdr().receptions[0].bl).toBe("Colis 45 (UTB)");
    const stock = dansCollection("stock").map((k) => base.get(k).data);
    expect(stock).toEqual([expect.objectContaining({ part: "Filtre à huile", site: "Tongon", quantity: 2 })]);
    expect(envoyes.find((m) => /Pièce remise/.test(m.data.titre)).tokens).toEqual(["jeton-m1"]);
    await C.agirSuiviPiece(req("m1", { id: D.id, action: "confirmer" }, null, "saisie"));
    await expect(C.agirSuiviPiece(req("m1", { id: D.id, action: "poser", lignes: [{ index: 0, qte: 2, remplace: true, photoNouvelle: photo("n") }] }, null, "saisie"))).rejects.toThrow(/pièce abîmée/);
    await C.agirSuiviPiece(req("m1", { id: D.id, action: "poser", lignes: [{ index: 0, qte: 2, remplace: true, photoAncienne: photo("a"), photoNouvelle: photo("n"), ancienne: "rebut" }] }, null, "saisie"));
    expect(suivi()).toMatchObject({ statut: "posee", ouvert: false });
    expect(pdr().statut).toBe("cloturee");
    const change = dansCollection("entries").map((k) => base.get(k).data).find((e) => e.type === "piece_changee");
    expect(change).toMatchObject({ camion: "1791LR01", quantite: 2, ancienne_piece: "rebut", maintenancier: "M1", photoURL: photo("n").url, photo_ancienne: photo("a").url });
    expect(base.get(stock.length && dansCollection("stock")[0]).data.quantity).toBe(0);
  });

  it("pièce pas arrivée après 3 jours : alerte urgente une seule fois ; questions du jour regroupées", async () => {
    await S.creerSuiviPiece(D, T0);
    await C.agirSuiviPiece(req("c1", { id: D.id, action: "deposer", compagnie: "UTB", colis: "45", photoRecu: photo("recu") }, "COURSIER"));
    base.set("mnt_suivi_pieces/PDR-2026-000040", { data: { ...suivi(), envois: [{ ...suivi().envois[0], at: T0 - 3 * 86400000 }] }, v: 9 });
    envoyes.length = 0;
    const r = await S.tournerRelancesSuiviPieces(T0);
    expect(r.retards).toBe(1);
    const alerte = envoyes.find((m) => /pas arrivée après 3 jours/.test(m.data.titre));
    expect(alerte.data.urgent).toBe("1");
    expect(alerte.tokens).toEqual(expect.arrayContaining(["jeton-boris", "jeton-dg", "jeton-sup", "jeton-c1"]));
    expect(envoyes.some((m) => /Pièce arrivée \?/.test(m.data.titre) && m.tokens.includes("jeton-sup"))).toBe(true);
    envoyes.length = 0;
    const r2 = await S.tournerRelancesSuiviPieces(T0 + 3600000);
    expect([r2.retards, r2.relances]).toEqual([0, 0]);
  });

  it("achat sur place par le superviseur ; mauvaise pièce → problème, Maintenance prévenue", async () => {
    await S.creerSuiviPiece(D, T0);
    await C.agirSuiviPiece(req("sup", { id: D.id, action: "sur_place" }, "SUP"));
    expect(suivi().statut).toBe("en_route");
    envoyes.length = 0;
    await C.agirSuiviPiece(req("sup", { id: D.id, action: "arriver", etat: "mauvaise", note: "Filtre à gasoil", lignes: [{ index: 0, bonne: 0 }], photo: photo("c") }, "SUP"));
    expect(suivi().statut).toBe("probleme");
    expect(pdr().receptions[0].anomalies).toHaveLength(1);
    expect(envoyes.find((m) => /avec un problème/.test(m.data.titre)).tokens).toContain("jeton-boris");
  });

  it("réception faite dans la demande d'achat : le suivi suit", async () => {
    await S.creerSuiviPiece(D, T0);
    const M = await import("./maintenance-pieces.js");
    await M.COMMANDES_PIECES.receptionnerPieces(req("boris", { id: D.id, bl: "BL1", lignes: [{ index: 0, conforme: 2 }] }, "TECH", "responsable"));
    expect(suivi().statut).toBe("remise");
    expect(suivi().lignes[0].recue).toBe(2);
  });
});
