// Bons de travail attendus par le service financier (13/12/2026), base simulée (même banc que hse-inspections).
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
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }), delete: () => null },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const { COMMANDES_BONS: C, appliquerJourneeAuxBons, appliquerSuiviAuxBons, tournerAlertesBons, tournerResumeBonsFinance } = await import("./bons.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const JOUR = 86400000;
const confirme = Date.UTC(2026, 11, 13, 18);
const journee = (o = {}) => ({
  date: "2026-12-13", nom: "KONE ALI", site: "Tongon", etat: "validee", situation: "en_fonction_camion", service: "jour",
  details: { vehicule: "AA-721-FZ01" }, decision: { valide: true, at: confirme, par: { uid: "sup", nom: "SUP" } }, ...o,
});
const PHOTO = { path: "photos/bl/1-bon.jpg", url: "https://x/bon.jpg", at: 1 };

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA", roleCaisse: "DG" });
  ecrire("utilisateurs/raf", { nom: "TANO", roleCaisse: "RAF" });
  ecrire("utilisateurs/caisse", { nom: "KONE", roleCaisse: "CAISSE" });
  ecrire("utilisateurs/sup", { nom: "SUP", roleCaisse: "SUP" });
  ecrire("utilisateurs/sup2", { nom: "SUP2", roleCaisse: "SUP" });
  for (const u of ["dg", "raf", "sup", "sup2"]) ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SUP", sites: ["Tongon"] }, { uid: "sup2", nom: "SUP2", sites: ["PFO Soubré"] }] });
});

describe("Bons de travail (serveur)", () => {
  it("v623 : convoi confirmé par le suivi → bon attendu avec l'immatriculation, la date et l'heure ; un problème retire la confirmation", async () => {
    const at = Date.UTC(2026, 11, 30, 14, 5);
    const r = await appliquerSuiviAuxBons({ date: "2026-12-30", plaque: "AA-609-JV01", site: "Tongon", service: "jour", suivi: { statut: "complet", par: { uid: "g", nom: "MPAYOULOU" }, at } });
    expect(r).toMatchObject({ cle: "AA609JV01_2026-12-30_jour", libelle: "AA-609-JV01 · 30/12/2026 · Jour", statut: "attendu", cree: true, heure: "14:05" });
    const b = base.get("bons/AA609JV01_2026-12-30_jour").data;
    expect(b).toMatchObject({ statut: "attendu", plaque: "AA-609-JV01", site: "Tongon", heure: "14:05", confirmeLe: at, suivi: { statut: "complet", heure: "14:05" } });
    expect(b.histo[0].action).toMatch(/Convoi confirmé par le suivi des convois \(MPAYOULOU\) le 30\/12\/2026 à 14:05 : bon attendu/);
    // Le chauffeur confirme ensuite sa journée : même bon
    await appliquerJourneeAuxBons("j1", null, journee({ date: "2026-12-30", details: { vehicule: "AA-609-JV01" }, soir: { etat: "declaree", journee: { reponse: "oui", complete: true }, declaration: { recuLe: at } } }));
    expect(base.get("bons/AA609JV01_2026-12-30_jour").data.journees).toEqual(["j1"]);
    expect(dansCollection("bons")).toHaveLength(1);
    expect(base.get("bons/AA609JV01_2026-12-30_jour").data.statut).toBe("attendu");
    // Réponse changée en « problème » : la journée du chauffeur garde le bon
    await appliquerSuiviAuxBons({ date: "2026-12-30", plaque: "AA-609-JV01", site: "Tongon", suivi: null });
    expect(base.get("bons/AA609JV01_2026-12-30_jour").data.statut).toBe("attendu");
    // Sans autre raison : bon annulé
    await appliquerSuiviAuxBons({ date: "2026-12-30", plaque: "BB-1", site: "Tongon", suivi: { statut: "complet", par: null, at } });
    await appliquerSuiviAuxBons({ date: "2026-12-30", plaque: "BB-1", site: "Tongon", suivi: null });
    expect(base.get("bons/BB1_2026-12-30_jour").data.statut).toBe("annule");
    // Un problème sans bon existant ne crée rien
    expect(await appliquerSuiviAuxBons({ date: "2026-12-30", plaque: "CC-1", site: "Tongon", suivi: null })).toBeNull();
    expect(base.has("bons/CC1_2026-12-30_jour")).toBe(false);
  });
  it("journée confirmée avec camion → un bon « immatriculation · date · jour » ; deux chauffeurs sur le même camion → un seul bon", async () => {
    await appliquerJourneeAuxBons("2026-12-13_n:KONE ALI", { ...journee(), etat: "declaree", decision: null }, journee());
    const b = base.get("bons/AA721FZ01_2026-12-13_jour").data;
    expect(b).toMatchObject({ statut: "attendu", plaque: "AA-721-FZ01", libelle: "AA-721-FZ01 · 13/12/2026 · Jour", confirmeLe: confirme, superviseurUids: ["sup"] });
    await appliquerJourneeAuxBons("2026-12-13_n:YAO", null, journee({ nom: "YAO" }));
    expect(base.get("bons/AA721FZ01_2026-12-13_jour").data.chauffeurs).toEqual(["KONE ALI", "YAO"]);
    expect(dansCollection("bons")).toHaveLength(1);
    // Même camion la nuit : un autre bon
    await appliquerJourneeAuxBons("2026-12-13_n:BAMBA", null, journee({ nom: "BAMBA", service: "nuit" }));
    expect(base.has("bons/AA721FZ01_2026-12-13_nuit")).toBe(true);
  });
  it("journée non confirmée, sans camion ou plus confirmée : pas de bon, ou bon annulé", async () => {
    await appliquerJourneeAuxBons("a", null, journee({ etat: "declaree" }));
    await appliquerJourneeAuxBons("b", null, journee({ situation: "sans_camion", details: {} }));
    expect(dansCollection("bons")).toHaveLength(0);
    await appliquerJourneeAuxBons("c", null, journee());
    await appliquerJourneeAuxBons("c", journee(), { ...journee(), etat: "retournee" });
    expect(base.get("bons/AA721FZ01_2026-12-13_jour").data.statut).toBe("annule");
  });
  it("accueil des Opérations : bons d'un jour, sans les annulés ; comptes des Opérations : tous les sites (19/12/2026)", async () => {
    await appliquerJourneeAuxBons("c", null, journee());
    await appliquerJourneeAuxBons("d", null, journee({ site: "PFO Soubré", details: { vehicule: "6390WWCI01" }, decision: { valide: true, at: confirme, par: { uid: "sup2" } } }));
    await appliquerJourneeAuxBons("e", null, journee({ nom: "BAMBA", service: "nuit", details: { vehicule: "AB-111-CD01" } }));
    await appliquerJourneeAuxBons("e", journee({ nom: "BAMBA", service: "nuit", details: { vehicule: "AB-111-CD01" } }), null);
    const r = await C.bonsDuJour(req("sup", { date: "2026-12-13" }, "SUP"));
    expect(r.bons.map((b) => [b.plaque, b.statut, b.site]).sort()).toEqual([["6390WWCI01", "attendu", "PFO Soubré"], ["AA-721-FZ01", "attendu", "Tongon"]]);
    expect((await C.bonsDuJour(req("sup", { date: "2026-12-14" }, "SUP"))).bons).toHaveLength(0);
    // Compte sans rôle aux Opérations ni à la finance : rien
    expect((await C.bonsDuJour(req("autre", { date: "2026-12-13" }, "SUP"))).bons).toHaveLength(0);
  });
  it("superviseur : voit les bons de son site ; remet le bon (n° + photo) ; la finance refuse puis reçoit", async () => {
    await appliquerJourneeAuxBons("c", null, journee());
    await appliquerJourneeAuxBons("d", null, journee({ site: "PFO Soubré", details: { vehicule: "6390WWCI01" }, decision: { valide: true, at: confirme, par: { uid: "sup2" } } }));
    expect((await C.listerBons(req("sup", {}, "SUP"))).bons.map((b) => b.cle)).toEqual(["AA721FZ01_2026-12-13_jour"]);
    expect((await C.listerBons(req("raf", {}, "RAF"))).bons).toHaveLength(2);
    await expect(C.remettreBon(req("sup", { cle: "AA721FZ01_2026-12-13_jour", numero: "", photo: PHOTO }, "SUP"))).rejects.toThrow(/numéro/);
    await expect(C.remettreBon(req("sup", { cle: "AA721FZ01_2026-12-13_jour", numero: "B-1203" }, "SUP"))).rejects.toThrow(/photo/);
    await C.remettreBon(req("sup", { cle: "AA721FZ01_2026-12-13_jour", numero: "B-1203", photo: PHOTO }, "SUP"));
    expect(base.get("bons/AA721FZ01_2026-12-13_jour").data.statut).toBe("remis");
    await expect(C.deciderBon(req("sup", { cle: "AA721FZ01_2026-12-13_jour", decision: "recu" }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.deciderBon(req("raf", { cle: "AA721FZ01_2026-12-13_jour", decision: "refuse", motif: "Photo illisible" }, "RAF"));
    expect(base.get("bons/AA721FZ01_2026-12-13_jour").data.statut).toBe("attendu");
    expect(envoyes.at(-1).tokens).toEqual(["jeton-sup"]);
    await C.remettreBon(req("sup", { cle: "AA721FZ01_2026-12-13_jour", numero: "B-1203", photo: PHOTO }, "SUP"));
    await C.deciderBon(req("caisse", { cle: "AA721FZ01_2026-12-13_jour", decision: "recu" }, "CAISSE"));
    expect(base.get("bons/AA721FZ01_2026-12-13_jour").data.statut).toBe("recu");
  });
  it("7 jours : urgent au superviseur ; 8 jours : Direction et superviseur « responsable » ; une seule fois chacune", async () => {
    await appliquerJourneeAuxBons("c", null, journee());
    expect(await tournerAlertesBons(confirme + 6 * JOUR)).toMatchObject({ urgents: 0, direction: 0 });
    expect(await tournerAlertesBons(confirme + 7 * JOUR + 60000)).toMatchObject({ urgents: 1, direction: 0 });
    expect(envoyes.at(-1)).toMatchObject({ tokens: ["jeton-sup"], data: { titre: expect.stringMatching(/URGENT/) } });
    expect(await tournerAlertesBons(confirme + 7 * JOUR + 120000)).toMatchObject({ urgents: 0, direction: 0 });
    envoyes.length = 0;
    expect(await tournerAlertesBons(confirme + 8 * JOUR + 60000)).toMatchObject({ urgents: 0, direction: 1 });
    expect(envoyes.find((e) => e.tokens.includes("jeton-sup")).data.corps).toMatch(/responsable.*pénalise l'entreprise/);
    expect(envoyes.find((e) => e.tokens.includes("jeton-dg")).data.corps).toMatch(/AA-721-FZ01 · 13\/12\/2026 · Jour.*SUP/);
    // Bon remis avant le 7e jour : aucune alerte
    await appliquerJourneeAuxBons("d", null, journee({ details: { vehicule: "6390WWCI01" } }));
    await C.remettreBon(req("sup", { cle: "6390WWCI01_2026-12-13_jour", numero: "B-9", photo: PHOTO }, "SUP"));
    envoyes.length = 0;
    await tournerAlertesBons(confirme + 9 * JOUR);
    expect(envoyes).toHaveLength(0);
  });
  it("Tongon (17/12/2026) : 10 jours sans bon → retenue de 5 000 F (Finance, Direction, chauffeur), une seule fois", async () => {
    ecrire("utilisateurs/ch", { nom: "KONE ALI" });
    ecrire("push_tokens/j-ch", { uid: "ch", token: "jeton-ch" });
    const soir = Date.UTC(2026, 11, 18, 19);
    const j18 = journee({ date: "2026-12-18", uid: "ch", soir: { etat: "declaree", journee: { reponse: "oui", complete: true }, declaration: { recuLe: soir } } });
    ecrire("pointage_jours/2026-12-18_u:ch", j18);
    await appliquerJourneeAuxBons("2026-12-18_u:ch", null, j18);
    expect(await tournerAlertesBons(soir + 9 * JOUR + 60000)).toMatchObject({ retenues: 0 });
    envoyes.length = 0;
    expect(await tournerAlertesBons(soir + 10 * JOUR + 60000)).toMatchObject({ retenues: 1 });
    expect(envoyes.find((e) => e.tokens.includes("jeton-raf") && e.tokens.includes("jeton-dg")).data.corps).toMatch(/Retrancher 5 000 F.*KONE ALI/);
    expect(envoyes.find((e) => e.tokens.includes("jeton-ch")).data.titre).toMatch(/Retenue de 5 000 F/);
    expect(base.get("bons/AA721FZ01_2026-12-18_jour").data.retenue).toMatchObject({ montant: 5000, chauffeurs: ["KONE ALI"] });
    expect(await tournerAlertesBons(soir + 11 * JOUR)).toMatchObject({ retenues: 0 });
  });
  it("chaque matin : nombre de bons en attente au service financier", async () => {
    await appliquerJourneeAuxBons("c", null, journee());
    const c = await tournerResumeBonsFinance(confirme + JOUR);
    expect(c).toMatchObject({ attendus: 1, remis: 0 });
    expect(envoyes.at(-1).tokens).toEqual(["jeton-raf"]);
    expect(envoyes.at(-1).data.titre).toBe("Bons de travail : 1 en attente");
  });
});

describe("Rattrapage des bons (Direction)", () => {
  it("bons des journées déjà confirmées depuis une date ; réservé à la Direction", async () => {
    ecrire("pointage_jours/2026-12-13_n:KONE ALI", journee());
    ecrire("pointage_jours/2026-12-12_n:KONE ALI", journee({ date: "2026-12-12" }));
    await expect(C.rattraperBonsPointage(req("sup", { depuis: "2026-12-13" }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    expect(await C.rattraperBonsPointage(req("dg", { depuis: "2026-12-13" }, "DG"))).toMatchObject({ bons: 1 });
    expect(dansCollection("bons")).toEqual(["bons/AA721FZ01_2026-12-13_jour"]);
  });
  it("règle du soir (16/12/2026) : bon attendu à la confirmation du chauffeur, grisé avec le motif si la journée n'est pas complète", async () => {
    // La liste des bons ne remonte que sur les dernières semaines : horloge fixée près des journées du test
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-20T12:00:00Z"));
    const soir = (journeeSoir, recuLe = confirme + 5 * JOUR) => journee({ date: "2026-12-16", etat: "declaree", decision: null, soir: { etat: "declaree", journee: journeeSoir, declaration: { recuLe } } });
    // Pas encore de fin de journée : pas de bon
    await appliquerJourneeAuxBons("m", null, journee({ date: "2026-12-16", etat: "declaree", decision: null }));
    expect(dansCollection("bons")).toHaveLength(0);
    await appliquerJourneeAuxBons("m", null, soir({ reponse: "panne", motif: "Moteur", empeche: true, complete: false, panne: true }));
    const b = base.get("bons/AA721FZ01_2026-12-16_jour").data;
    expect(b).toMatchObject({ statut: "non_produit", motif: "Panne : Moteur", panne: true });
    expect((await C.listerBons(req("sup", {}, "SUP"))).bons[0]).toMatchObject({ statut: "non_produit" });
    expect(await tournerAlertesBons(confirme + 30 * JOUR)).toMatchObject({ urgents: 0, direction: 0 });
    // Un second chauffeur fait la journée complète sur le même camion : le bon devient attendu, décompte depuis sa confirmation
    await appliquerJourneeAuxBons("n", null, { ...soir({ reponse: "oui", complete: true }, confirme + 6 * JOUR), nom: "YAO" });
    expect(base.get("bons/AA721FZ01_2026-12-16_jour").data).toMatchObject({ statut: "attendu", confirmeLe: confirme + 6 * JOUR });
    // Il est retourné par le superviseur : le bon repasse en grisé
    await appliquerJourneeAuxBons("n", { ...soir({ reponse: "oui", complete: true }), nom: "YAO" }, { ...soir({ reponse: "oui", complete: true }), nom: "YAO", etat: "retournee" });
    expect(base.get("bons/AA721FZ01_2026-12-16_jour").data.statut).toBe("non_produit");
    vi.useRealTimers();
  });
});
