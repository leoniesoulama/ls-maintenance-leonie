// Entrées et sorties de site par la RH (12/12/2026) : alignement initial, demandes, entrée, sortie (base simulée).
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
  orderBy: () => requete(nom, []),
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
  batch() {
    const w = [];
    return { set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), update: (r, d) => w.push(() => ecrire(r.path, d, true)), commit: async () => w.forEach((f) => f()) };
  },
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


const E = await import("./planning-entrees.js");
const P = await import("./planning.js");
const req = (uid, data, { nom = "", c = "", t = false } = {}) => ({ auth: { uid, nom, token: { actif: true, c, t } }, data });
const DG = ["dg", { nom: "SOULAMA LEONIE", c: "DG" }];
const YTE = ["yte", { nom: "YTE FATIMAH KPILE", c: "SUP" }];
const SUP = { uid: "sup", nom: "N'GUESSAN KOFFI JULES" };
const lancer = (cmd, [uid, o], data) => E.COMMANDES_ENTREES[cmd](req(uid, data, o));

const preparer = () => {
  base.clear(); envoyes.length = 0;
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "KONATE OUMAR", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR", site: "TONGON" },
    { nom: "YAO AFFOUE", categorie: "ADMINISTRATION", poste: "ASSISTANTE", site: "SIEGE" },
    { nom: "KOUASSI JEAN", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR", site: "" },
  ] });
  ecrire("planning/KONATE OUMAR", { nom: "KONATE OUMAR", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-11-01", retire: false, histo: [] });
  ecrire("planning_lignes/2026-12_KONATE OUMAR", { cle: "KONATE OUMAR", nom: "KONATE OUMAR", mois: "2026-12", j: { "10": { c: "J", s: "Nassian", src: "drive" } } });
  ecrire("ops_affectations/P_KONATE_OUMAR", { cle: "P_KONATE_OUMAR", type: "personne", nom: "KONATE OUMAR", contexte: "Nassian", statut: "actif", transit: false, depuis: Date.parse("2026-12-10T08:00:00Z") });
  ecrire("utilisateurs/yte", { nom: "YTE FATIMAH KPILE", actif: true });
  ecrire("ops_config/config", { coordinateurs: [{ uid: "coord", nom: "TRAORE IBRAHIMA" }], superviseurs: [{ uid: "sup", nom: "N'GUESSAN KOFFI JULES", sites: ["Tongon", "Nassian"] }] });
  ecrire("push_tokens/t1", { uid: "yte", token: "jeton-yte" });
};

describe("Entrées de site par la RH (serveur)", () => {
  beforeEach(() => { vi.setSystemTime(new Date("2026-12-12T21:00:00Z")); preparer(); });

  it("rien n'est bloqué avant l'alignement initial", async () => {
    expect(await E.verifierEntree({ nom: "KOUASSI JEAN", site: "Tongon", u: SUP, origine: "pointage" })).toBe("");
  });

  it("alignement initial : réservé à la Direction, aperçu sans écriture, puis entrées et règle activée", async () => {
    await expect(lancer("initialiserEntreesRH", YTE, { mode: "apercu" })).rejects.toThrow(/Direction/);
    const a = await lancer("initialiserEntreesRH", DG, { mode: "apercu" });
    expect(a.resume).toMatchObject({ personnes: 2, inscrire: 1, changer: 1, sansSite: 1 });
    expect(base.get("planning_config/config")).toBeUndefined();
    const r = await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    expect(r.sansSite).toEqual(["KOUASSI JEAN"]);
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "Nassian", entree: { site: "Nassian", origine: "alignement" } });
    expect(base.get("planning/YAO AFFOUE").data).toMatchObject({ site: "Siège LS", poste: "administratif", situation: "activite" });
    expect(base.get("planning_config/config").data.entreesRH.depuis).toBeGreaterThan(0);
    // Fichier RH aligné : site de la liste du personnel
    expect(base.get("caisse_config/personnel").data.personnel.find((p) => p.nom === "KONATE OUMAR").site).toBe("Nassian");
  });

  it("sans entrée : refus, demande aux superviseurs du site et au coordinateur (une seule fois)", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    expect(await E.verifierEntree({ nom: "OUMAR KONATE", site: "Nassian", u: SUP, origine: "pointage" })).toBe("");
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Hors site", u: SUP })).toBe("");
    const m = await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP, origine: "pointage" });
    expect(m).toMatch(/pas d'entrée sur Tongon \(il ou elle est entré\(e\) sur Nassian\)/);
    expect(m).toMatch(/envoyée aux superviseurs du site et au coordinateur/);
    const ids = dansCollection("rh_demandes_entree");
    expect(ids).toHaveLength(1);
    expect(base.get(ids[0]).data).toMatchObject({ statut: "demandee", site: "Tongon", actuel: "Nassian", par: { uid: "sup" } });
    const notes = dansCollection("notifications").map((k) => base.get(k).data);
    expect(notes.some((n) => n.uids.includes("sup") && n.uids.includes("coord"))).toBe(true);
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP })).toMatch(/déjà envoyée/);
    expect(dansCollection("rh_demandes_entree")).toHaveLength(1);
  });

  it("la RH traite la demande : entrée faite, demandeur et coordinateur prévenus ; ou refus motivé", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP });
    await expect(E.COMMANDES_ENTREES.listerDemandesEntreeRH(req(SUP.uid, {}, { nom: SUP.nom, c: "SUP" }))).rejects.toThrow(/Seule la RH/);
    const { attente } = await lancer("listerDemandesEntreeRH", YTE, {});
    expect(attente).toHaveLength(1);
    await lancer("traiterDemandeEntreeRH", YTE, { id: attente[0].id, decision: "faire" });
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "Tongon", entree: { site: "Tongon", par: { uid: "yte" } } });
    expect(base.get(`rh_demandes_entree/${attente[0].id}`).data.statut).toBe("validee");
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP })).toBe("");
    // Refus motivé
    await E.verifierEntree({ nom: "KONATE OUMAR", site: "Nassian", u: SUP });
    const l2 = await lancer("listerDemandesEntreeRH", YTE, {});
    await expect(lancer("traiterDemandeEntreeRH", YTE, { id: l2.attente[0].id, decision: "refuser" })).rejects.toThrow(/motif/);
    await lancer("traiterDemandeEntreeRH", YTE, { id: l2.attente[0].id, decision: "refuser", motif: "Pas prévu sur Nassian" });
    expect(base.get(`rh_demandes_entree/${l2.attente[0].id}`).data.statut).toBe("refusee");
  });

  it("une personne jamais entrée : la demande traitée l'inscrit au planning", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    expect(await E.verifierEntree({ nom: "KOUASSI JEAN", site: "Tongon", u: SUP })).toMatch(/pas d'entrée sur Tongon\./);
    const { attente } = await lancer("listerDemandesEntreeRH", YTE, {});
    await lancer("traiterDemandeEntreeRH", YTE, { id: attente[0].id, decision: "faire" });
    expect(base.get("planning/KOUASSI JEAN").data).toMatchObject({ site: "Tongon", poste: "chauffeur", situation: "activite", retire: false });
  });

  it("le changement de site au planning vaut entrée et clôt la demande", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP });
    await P.COMMANDES_PLANNING.modifierPlanning(req(YTE[0], { id: "KONATE OUMAR", site: "Tongon" }, YTE[1]));
    expect(base.get("planning/KONATE OUMAR").data.entree.site).toBe("Tongon");
    expect(base.get(dansCollection("rh_demandes_entree")[0]).data.statut).toBe("validee");
  });

  it("circuit : le superviseur fait l'entrée, le coordinateur puis la RH valident ; un refus remet le site d'avant", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    const SUPc = ["sup", { nom: SUP.nom, c: "SUP" }];
    const COORD = ["coord", { nom: "TRAORE IBRAHIMA", c: "N1" }];
    const CHAUF = ["chauf", { nom: "COULIBALY ZIE" }];
    await expect(lancer("faireEntreeSite", CHAUF, { nom: "KONATE OUMAR", site: "Tongon" })).rejects.toThrow(/superviseurs/);
    const r = await lancer("faireEntreeSite", SUPc, { nom: "KONATE OUMAR", site: "Tongon", note: "Arrivé ce matin" });
    expect(r.statut).toBe("attente_coordinateur");
    // L'entrée compte tout de suite : le pointage sur Tongon passe
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "Tongon", entree: { site: "Tongon", demande: r.id, statut: "attente_coordinateur" } });
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: SUP })).toBe("");
    await expect(lancer("faireEntreeSite", SUPc, { nom: "KONATE OUMAR", site: "Tongon" })).rejects.toThrow(/déjà entré/);
    // Ni le superviseur ni la RH à cette étape
    await expect(lancer("deciderEntreeSite", SUPc, { id: r.id, decision: "valider" })).rejects.toThrow(/que vous avez faite/);
    await expect(lancer("deciderEntreeSite", YTE, { id: r.id, decision: "valider" })).rejects.toThrow(/coordinateur/);
    const l = await lancer("listerEntreesSite", COORD, {});
    expect(l.liste.find((d) => d.id === r.id)).toMatchObject({ aMoi: true, statut: "attente_coordinateur" });
    expect((await lancer("deciderEntreeSite", COORD, { id: r.id, decision: "valider" })).statut).toBe("attente_rh");
    expect((await lancer("deciderEntreeSite", YTE, { id: r.id, decision: "valider" })).statut).toBe("validee");
    expect(base.get("planning/KONATE OUMAR").data.entree.statut).toBe("validee");
    // Nouvelle entrée sur Nassian refusée par le coordinateur : retour sur Tongon
    const r2 = await lancer("faireEntreeSite", SUPc, { nom: "KONATE OUMAR", site: "Nassian" });
    expect(base.get("planning/KONATE OUMAR").data.site).toBe("Nassian");
    await expect(lancer("deciderEntreeSite", COORD, { id: r2.id, decision: "refuser" })).rejects.toThrow(/motif/);
    const ref = await lancer("deciderEntreeSite", COORD, { id: r2.id, decision: "refuser", motif: "Pas prévu sur Nassian" });
    expect(ref.retour).toBe("Tongon");
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "Tongon", entree: { site: "Tongon", statut: "validee" } });
    expect(base.get(`rh_demandes_entree/${r2.id}`).data).toMatchObject({ statut: "refusee", refus: { etape: "coordinateur", motif: "Pas prévu sur Nassian" } });
  });

  it("une demande venue du pointage est reprise par le superviseur ; la RH qui fait l'entrée la valide d'office", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    await E.verifierEntree({ nom: "KOUASSI JEAN", site: "Tongon", u: SUP });
    const id = dansCollection("rh_demandes_entree")[0].split("/")[1];
    const r = await lancer("faireEntreeSite", ["sup", { nom: SUP.nom, c: "SUP" }], { nom: "KOUASSI JEAN", site: "Tongon", id });
    expect(r.id).toBe(id);
    expect(dansCollection("rh_demandes_entree")).toHaveLength(1);
    expect(base.get("planning/KOUASSI JEAN").data).toMatchObject({ site: "Tongon", poste: "chauffeur" });
    const r2 = await lancer("faireEntreeSite", YTE, { nom: "KONATE OUMAR", site: "Tongon" });
    expect(r2.statut).toBe("validee");
  });

  it("synchronisation : l'entrée met à jour les Opérations, un refus les remet ; écarts corrigés par la Direction", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    const SUPc = ["sup", { nom: SUP.nom, c: "SUP" }];
    const COORD = ["coord", { nom: "TRAORE IBRAHIMA", c: "N1" }];
    expect(base.get("ops_affectations/P_KONATE_OUMAR").data).toMatchObject({ statut: "actif", contexte: "Nassian" });
    const r = await lancer("faireEntreeSite", SUPc, { nom: "KONATE OUMAR", site: "Tongon" });
    expect(base.get("ops_affectations/P_KONATE_OUMAR").data).toMatchObject({ statut: "actif", contexte: "Tongon", origine: "entree" });
    expect(dansCollection("ops_mouvements").some((k) => base.get(k).data.contexte === "Nassian")).toBe(true);
    await lancer("deciderEntreeSite", COORD, { id: r.id, decision: "refuser", motif: "Pas prévu sur Tongon" });
    expect(base.get("ops_affectations/P_KONATE_OUMAR").data).toMatchObject({ statut: "actif", contexte: "Nassian" });
    // Écart créé à la main : la Direction resynchronise
    ecrire("ops_affectations/P_KONATE_OUMAR", { ...base.get("ops_affectations/P_KONATE_OUMAR").data, contexte: "Olodio" });
    const a = await lancer("synchroniserEntreesOps", DG, { mode: "apercu" });
    expect(a.plan.affecter).toContainEqual({ nom: "KONATE OUMAR", site: "Nassian", avant: "Olodio" });
    await lancer("synchroniserEntreesOps", DG, { mode: "appliquer" });
    expect(base.get("ops_affectations/P_KONATE_OUMAR").data.contexte).toBe("Nassian");
  });

  it("sortie faite dans les Opérations : le planning la suit", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    expect(await E.sortieDepuisOps({ uid: "sup", nom: SUP.nom }, { nom: "KONATE OUMAR", site: "Nassian", motif: "Repos" })).toBe(true);
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "", sortie: { site: "Nassian", origine: "operations" } });
    expect(await E.sortieDepuisOps({ uid: "sup", nom: SUP.nom }, { nom: "KONATE OUMAR", site: "Nassian" })).toBe(false);
  });

  it("affectation des Opérations par un superviseur : l'entrée est faite d'office", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Tongon", u: { uid: "sup", nom: SUP.nom, roleCaisse: "SUP" }, origine: "affectation (Opérations)", auto: true })).toBe("");
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "Tongon", entree: { statut: "attente_coordinateur" } });
    // Un chauffeur n'a pas ce droit : refus et demande
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Nassian", u: { uid: "x", nom: "COULIBALY ZIE" }, origine: "pointage", auto: true })).toMatch(/pas d'entrée/);
  });

  it("sortie de site par la RH : plus de site, affectation des Opérations close", async () => {
    await lancer("initialiserEntreesRH", DG, { mode: "appliquer" });
    await expect(lancer("sortieSiteRH", YTE, { id: "KONATE OUMAR" })).rejects.toThrow(/motif/);
    await lancer("sortieSiteRH", YTE, { id: "KONATE OUMAR", motif: "Repos" });
    expect(base.get("planning/KONATE OUMAR").data).toMatchObject({ site: "", sortie: { site: "Nassian", motif: "Repos" } });
    expect(base.get("ops_affectations/P_KONATE_OUMAR").data.statut).toBe("clos");
    expect(await E.verifierEntree({ nom: "KONATE OUMAR", site: "Nassian", u: SUP })).toMatch(/pas d'entrée sur Nassian\./);
  });
});
