// Module RH V2, lot RH1 : dossiers salariés, commandes du serveur avec une base Firestore simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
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
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : x === val;
  })).map(snap);
  const q = { estRequete: true, docs, get: async () => { const d = docs(); return { docs: d, empty: !d.length, size: d.length }; },
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q };
  return q;
};
const db = {
  doc: docRef,
  collection: collectionRef,
  batch() { const w = []; return { update: (r, d) => w.push(() => ecrire(r.path, d, true)), set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), commit: async () => w.forEach((f) => f()) }; },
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
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));

const fichiers = new Set();
vi.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [fichiers.has(p)], getSignedUrl: async () => [`https://signe/${p}`] }) }) }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const authAppels = [];
vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({
    setCustomUserClaims: async (uid, c) => authAppels.push(["claims", uid, c]),
    updateUser: async (uid, d) => authAppels.push(["user", uid, d]),
    revokeRefreshTokens: async (uid) => authAppels.push(["revoke", uid]),
  }),
}));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {} }));
const { COMMANDES_RH_DOSSIERS: C, tournerAlertesRH } = await import("./rh-dossiers.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const docs = (col) => dansCollection(col).map((k) => base.get(k).data);
const fichier = (m) => { const p = `rh/dossiers/${m}/f${++compteur}.pdf`; fichiers.add(p); return { path: p, nom: "scan.pdf", pdf: true }; };

beforeEach(() => {
  base.clear(); envoyes.length = 0; fichiers.clear(); authAppels.length = 0;
  ecrire("caisse_config/personnel", { personnel: [
    { nom: "KOUASSI JEAN", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "TANO AXELLE", poste: "RAF", categorie: "ADMINISTRATION" },
  ] });
  ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "RAF" });
  ecrire("utilisateurs/jean", { nom: "KOUASSI JEAN", motDePassePersonnel: true });
  ecrire("utilisateurs/paul", { nom: "YAO PAUL" });
  ecrire("rh_config/config", { habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }], habiliteUids: ["oumou"] });
  ecrire("push_tokens/raf", { uid: "raf", token: "jeton-raf" });
});

describe("RH1 — fiches et matricules", () => {
  it("T01 : fiches créées une fois depuis la liste (matricules uniques, compte rattaché), refusées à un non-gestionnaire", async () => {
    await expect(C.initialiserSalariesRH(req("paul", {}))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.initialiserSalariesRH(req("oumou", {}));
    expect(r.crees).toBe(3); // 2 de la liste + le compte YAO PAUL
    expect(docs("rh_salaries").map((s) => [s.matricule, s.nom, s.uid, s.groupe])).toEqual([
      ["LS-0001", "KOUASSI JEAN", "jean", "chauffeurs"], ["LS-0002", "TANO AXELLE", "raf", "administratifs"], ["LS-0003", "YAO PAUL", "paul", "administratifs"]]);
    expect((await C.initialiserSalariesRH(req("oumou", {}))).crees).toBe(0);
    const n = await C.creerSalarieRH(req("raf", { nom: "Kouassi Jean", groupe: "chauffeurs" }, "RAF")); // homonyme : autre matricule
    expect(n.matricule).toBe("LS-0004");
    expect(docs("rh_audit").length).toBe(2);
  });
});

describe("RH1 — pièces", () => {
  beforeEach(async () => { await C.initialiserSalariesRH(req("oumou", {})); });
  it("T02 / T05 : permis déposé, nouvelle version → l'ancienne est conservée « remplacée » ; numéro masqué, complet sur demande tracée", async () => {
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C", "E"], fin: "2027-03-01", numero: "CI-998877", fichier: fichier("LS-0001") }));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ statut: "a_verifier", numeroMasque: "••••••877", uid: "jean", version: 1 });
    await C.verifierPieceRH(req("oumou", { id: a.id, decision: "valide" }));
    const b = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C", "E"], fin: "2032-03-01", remplace: a.id, fichier: fichier("LS-0001"), valider: true }));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ statut: "remplace", remplacePar: b.id });
    expect(base.get(`rh_documents/${b.id}`).data).toMatchObject({ statut: "valide", version: 2, remplace: a.id });
    expect((await C.voirNumeroRH(req("oumou", { id: a.id }))).numero).toBe("CI-998877");
    expect(docs("rh_audit").map((x) => x.action)).toEqual(expect.arrayContaining(["depot", "verification", "nouvelle_version", "numero"]));
  });
  it("fichier absent ou hors du dossier du salarié → refus ; rejet sans motif → refus", async () => {
    await expect(C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: { path: "rh/dossiers/LS-0001/inexistant.pdf" } }))).rejects.toThrow(/pas été reçu/);
    await expect(C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: fichier("LS-0002") }))).rejects.toThrow(/Fichier manquant/);
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "cv", fichier: fichier("LS-0001") }));
    await expect(C.verifierPieceRH(req("oumou", { id: a.id, decision: "rejete" }))).rejects.toThrow(/motif/);
  });
  it("salarié avec mot de passe : dépose dans son dossier (à vérifier, RH prévenus), pas une pièce confidentielle ; sans mot de passe : refusé", async () => {
    const a = await C.deposerPieceRH(req("jean", { type: "identite", fin: "2030-01-01", fichier: fichier("LS-0001") }, null));
    expect(base.get(`rh_documents/${a.id}`).data).toMatchObject({ matricule: "LS-0001", statut: "a_verifier", depot: { parLeSalarie: true } });
    expect(envoyes.at(-1).tokens).toContain("jeton-raf");
    await expect(C.deposerPieceRH(req("jean", { type: "contrat", fichier: fichier("LS-0001") }, null))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.deposerPieceRH(req("paul", { type: "cv", fichier: fichier("LS-0003") }, null))).rejects.toThrow(/mot de passe personnel/);
    // T21 / R11 : ouverture seulement par lien signé ; un autre salarié ne l'obtient pas
    expect((await C.ouvrirPieceRH(req("jean", { id: a.id }, null))).url).toMatch(/^https:\/\/signe\//);
    ecrire("utilisateurs/paul", { motDePassePersonnel: true }, true);
    await expect(C.ouvrirPieceRH(req("paul", { id: a.id }, null))).rejects.toMatchObject({ code: "not-found" });
    expect(docs("rh_audit").filter((x) => x.action === "ouverture")).toHaveLength(1);
  });
  it("T03 / T04 / T17 : alertes J-30 puis jour J, une seule par palier même relancées ; diplôme sans échéance jamais alerté", async () => {
    const a = await C.deposerPieceRH(req("oumou", { matricule: "LS-0001", type: "permis", categories: ["C"], fin: "2026-11-10", fichier: fichier("LS-0001"), valider: true }));
    await C.deposerPieceRH(req("oumou", { matricule: "LS-0002", type: "diplome", fichier: fichier("LS-0002"), valider: true }));
    for (let i = 0; i < 3; i++) await tournerAlertesRH("2026-10-17");
    expect(docs("rh_alertes").map((x) => [x.document, x.palier])).toEqual([[a.id, 30]]);
    await tournerAlertesRH("2026-11-10");
    expect(docs("rh_alertes").map((x) => x.palier).sort()).toEqual([0, 30]);
    expect(envoyes.at(-1).data.corps).not.toMatch(/KOUASSI|permis/i); // pas de donnée sensible sur l'écran verrouillé
  });
});

describe("Historique complet du salarié (04/11/2026)", () => {
  it("pointages, rations nominatives, dépenses ; réservé aux gestionnaires RH ; consultation tracée", async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    const jour = new Date().toISOString().slice(0, 10);
    ecrire("pointage_jours/j1", { nom: "KOUASSI JEAN", uid: "jean", date: jour, site: "Tongon", situation: "en_fonction_camion" });
    ecrire("demandes/d1", { num: "LS-1", type: "ration", typeNom: "Ration", benef: "YAO PAUL", demandeur: { uid: "paul" }, date: jour, total: 6000, statut: "valide",
      paiement: { at: Date.now(), mode: "Wave" }, lignes: [{ benef: "KOUASSI JEAN", mt: 3000 }, { benef: "AUTRE", mt: 3000 }] });
    ecrire("entries/e1", { type: "panne", chauffeur_nom: "KOUASSI JEAN", camion: "443WWCI01", ts: Date.now(), description: "Fuite" });
    await expect(C.historiqueSalarieRH(req("paul", { matricule: "LS-0001" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.historiqueSalarieRH(req("oumou", { matricule: "LS-0001" }));
    expect(r.totaux).toMatchObject({ journees: 1, travail: 1, verse: 3000 });
    expect(r.depenses.map((d) => d.nature)).toEqual(["Panne"]);
    const p = await C.historiqueSalarieRH(req("oumou", { matricule: "LS-0003" })); // YAO PAUL, superviseur du lot
    expect([p.versements.length, p.depenses.map((d) => d.montant)]).toEqual([0, [6000]]);
    expect(docs("rh_audit").filter((a) => a.action === "historique").length).toBe(2);
  });
});

describe("Fichier RH aligné sur le planning (12/12/2026)", () => {
  beforeEach(async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    const m = new Date().toISOString().slice(0, 7);
    ecrire("planning/KOUASSI JEAN", { nom: "KOUASSI JEAN", site: "Tongon", poste: "chauffeur" });
    ecrire("planning/BAMBA SEYDOU", { nom: "BAMBA SEYDOU", site: "Bouna", poste: "chauffeur" });
    ecrire(`planning_lignes/${m}_KOUASSI JEAN`, { cle: "KOUASSI JEAN", nom: "KOUASSI JEAN", mois: m, j: { "01": { c: "J", s: "Gabiadji", src: "drive" } } });
  });
  it("aperçu sans écriture, puis site recopié dans la liste et le dossier, personne absente ajoutée avec son dossier", async () => {
    const a = await C.alignerRhSurPlanning(req("oumou", { mode: "apercu" }));
    expect(a.resume).toMatchObject({ personnel: 1, salaries: 1, aAjouter: 1 });
    expect(base.get("caisse_config/personnel").data.personnel.find((p) => p.nom === "KOUASSI JEAN").site).toBeFalsy();
    const r = await C.alignerRhSurPlanning(req("oumou", { mode: "appliquer" }));
    expect(r.crees).toBe(1);
    const liste = base.get("caisse_config/personnel").data.personnel;
    expect(liste.find((p) => p.nom === "KOUASSI JEAN").site).toBe("Gabiadji");
    expect(liste.find((p) => p.nom === "BAMBA SEYDOU")).toMatchObject({ categorie: "CONDUITE POIDS LOURDS", site: "Bouna" });
    expect(docs("rh_salaries").find((s) => s.nom === "KOUASSI JEAN").site).toBe("Gabiadji");
    expect(docs("rh_salaries").some((s) => s.nom === "BAMBA SEYDOU")).toBe(true);
    await expect(C.alignerRhSurPlanning(req("paul", { mode: "apercu" }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("historique : sites où le collaborateur a été, d'après le planning", async () => {
    const h = await C.historiqueSalarieRH(req("oumou", { matricule: "LS-0001" }));
    expect(h.sites[0]).toMatchObject({ site: "Gabiadji", jours: 1, sources: ["Planning du Drive"] });
  });
});

describe("comportement au volant dans le dossier (19/12/2026)", () => {
  it("observations du Suivi des convois retrouvées par le nom ; réservé à la personne, la RH et la Direction", async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    ecrire("suivi_missions/m1", { ref: "SC-2612-001" });
    ecrire("suivi_evenements/e1", { id: "e1", type: "comportement", mission: "m1", plaque: "AA-1", at: 5, comportement: { conducteur: "JEAN KOUASSI", appreciation: "risque", epi: { ceinture: "non" }, risques: ["telephone"] } });
    ecrire("suivi_evenements/e2", { id: "e2", type: "comportement", mission: "m1", at: 6, comportement: { conducteur: "YAO PAUL", appreciation: "bon", epi: {}, risques: [] } });
    const r = await C.comportementSalarieRH(req("oumou", { matricule: "LS-0001" }));
    expect(r.bilan).toMatchObject({ total: 1, risque: 1, pire: "risque" });
    expect(r.bilan.observations[0]).toMatchObject({ ref: "SC-2612-001", plaque: "AA-1" });
    await expect(C.comportementSalarieRH(req("paul", { matricule: "LS-0001" }))).rejects.toMatchObject({ code: "permission-denied" });
    const soi = await C.comportementSalarieRH(req("jean", { matricule: "LS-0001" }));
    expect(soi.bilan.total).toBe(1);
  });
});

describe("chiffre d'affaires d'un salarié (20/12/2026)", () => {
  it("CA des journées avec camion ; réservé à la Direction, jamais au support ni à la RH", async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    const hier = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    ecrire("pointage_jours/p1", { date: hier, cle: "u:jean", uid: "jean", nom: "KOUASSI JEAN", situation: "en_fonction_camion", etat: "validee", details: { vehicule: "AA-100-AA01", site: "PFO Soubré" } });
    ecrire("pointage_jours/p2", { date: hier, cle: "n:x", nom: "KOUASSI JEAN", situation: "repos", etat: "validee", details: { site: "PFO Soubré" } });
    await expect(C.chiffreAffairesSalarie(req("oumou", { matricule: "LS-0001" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.chiffreAffairesSalarie({ auth: { uid: "s", token: { actif: true, c: "DG", t: true } }, data: { matricule: "LS-0001" } })).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.chiffreAffairesSalarie(req("dg", { matricule: "LS-0001" }, "DG"));
    expect(r.total).toBe(180000);
    expect(r.lignes[0]).toMatchObject({ vehicule: "AA-100-AA01", site: "PFO Soubré", partage: 1 });
  });
});

describe("Sortie de l'entreprise (v539)", () => {
  beforeEach(async () => { await C.initialiserSalariesRH(req("oumou", {})); });
  it("aperçu, puis sortie partout (personnel, planning, Opérations, compte) ; réintégration", async () => {
    ecrire("planning/KOUASSI JEAN", { nom: "KOUASSI JEAN", site: "Tongon", retire: false });
    ecrire("ops_affectations/P_KOUASSI_JEAN", { cle: "P_KOUASSI_JEAN", nom: "KOUASSI JEAN", contexte: "Tongon", statut: "actif", type: "personne" });
    await expect(C.sortieSalarieRH(req("paul", { matricule: "LS-0001", mode: "apercu" }))).rejects.toMatchObject({ code: "permission-denied" });
    const a = await C.sortieSalarieRH(req("oumou", { matricule: "LS-0001", mode: "apercu" }));
    expect(a.apercu).toMatchObject({ personnel: ["KOUASSI JEAN"], planning: { site: "Tongon" }, affectation: { site: "Tongon" }, compte: { nom: "KOUASSI JEAN" } });
    expect(base.get("rh_salaries/LS-0001").data.statut).toBe("actif");
    await expect(C.sortieSalarieRH(req("oumou", { matricule: "LS-0001", date: "2099-01-01", motif: "demission" }))).rejects.toThrow(/futur/);
    await expect(C.sortieSalarieRH(req("oumou", { matricule: "LS-0001", date: "2026-12-20" }))).rejects.toThrow(/motif/);
    const r = await C.sortieSalarieRH(req("oumou", { matricule: "LS-0001", date: "2026-12-20", motif: "fin_contrat", observation: "Fin du CDD" }));
    expect(r.fait).toEqual({ personnel: 1, planning: true, affectation: true, compte: true });
    expect(base.get("rh_salaries/LS-0001").data).toMatchObject({ statut: "sorti", sortie: { date: "2026-12-20", motif: "fin_contrat", compte: "jean" } });
    expect(base.get("caisse_config/personnel").data.personnel.map((p) => p.nom)).toEqual(["TANO AXELLE"]);
    expect(base.get("planning/KOUASSI JEAN").data.retire).toBe(true);
    expect(base.get("ops_affectations/P_KOUASSI_JEAN").data.statut).toBe("clos");
    expect(base.get("utilisateurs/jean").data.actif).toBe(false);
    expect(authAppels).toContainEqual(["user", "jean", { disabled: true }]);
    await expect(C.sortieSalarieRH(req("oumou", { matricule: "LS-0001", date: "2026-12-20", motif: "demission" }))).rejects.toThrow(/déjà sortie/);
    // La modification de la fiche ne change pas le statut
    await C.modifierSalarieRH(req("oumou", { matricule: "LS-0001", poste: "Chauffeur", statut: "actif" }));
    expect(base.get("rh_salaries/LS-0001").data.statut).toBe("sorti");
    // Réintégration
    await expect(C.reintegrerSalarieRH(req("oumou", { matricule: "LS-0001" }))).rejects.toThrow(/motif/);
    const ri = await C.reintegrerSalarieRH(req("oumou", { matricule: "LS-0001", motif: "Sortie saisie par erreur" }));
    expect(ri).toMatchObject({ personnel: 1, compte: true });
    expect(base.get("rh_salaries/LS-0001").data).toMatchObject({ statut: "actif", sortie: null });
    expect(base.get("caisse_config/personnel").data.personnel.map((p) => p.nom).sort()).toEqual(["KOUASSI JEAN", "TANO AXELLE"]);
    expect(base.get("utilisateurs/jean").data.actif).toBe(true);
  });
  it("jamais le compte de la Direction", async () => {
    ecrire("utilisateurs/raf", { nom: "TANO AXELLE", roleCaisse: "DG" });
    const r = await C.sortieSalarieRH(req("oumou", { matricule: "LS-0002", date: "2026-12-20", motif: "autre", precision: "Essai" }));
    expect(r.fait.compte).toBe(false);
    expect(base.get("utilisateurs/raf").data.actif).toBeUndefined();
  });
});

describe("Dossier en double : fusion (v622)", () => {
  it("pièces et numéros passés au dossier gardé, champs manquants repris, doublon fermé sans les effets d'une sortie", async () => {
    await C.initialiserSalariesRH(req("oumou", {}));
    const n = await C.creerSalarieRH(req("oumou", { nom: "Kouassi Jean Marc", poste: "VIDEOSURVEILLANCE", groupe: "chauffeurs" }));
    const p = await C.deposerPieceRH(req("oumou", { matricule: n.matricule, type: "permis", categories: ["C"], fin: "2030-01-01", numero: "CI-112233", fichier: fichier(n.matricule) }));
    await expect(C.fusionnerDossiersRH(req("paul", { garder: "LS-0001", absorber: n.matricule }))).rejects.toMatchObject({ code: "permission-denied" });
    const a = await C.fusionnerDossiersRH(req("oumou", { garder: "LS-0001", absorber: n.matricule, nom: "KOUASSI JEAN MARC", mode: "apercu" }));
    expect(a.apercu).toMatchObject({ garder: "LS-0001", absorber: n.matricule, nom: "KOUASSI JEAN MARC", pieces: 1 });
    expect(base.get(`rh_salaries/${n.matricule}`).data.statut).toBe("actif"); // aperçu : rien d'écrit
    await expect(C.fusionnerDossiersRH(req("oumou", { garder: "LS-0001", absorber: n.matricule }))).rejects.toThrow(/motif/);
    const r = await C.fusionnerDossiersRH(req("oumou", { garder: "LS-0001", absorber: n.matricule, nom: "KOUASSI JEAN MARC", motif: "Même personne, vérifié sur la CNI" }));
    expect(r).toMatchObject({ ok: true, matricule: "LS-0001", pieces: 1 });
    const g = base.get("rh_salaries/LS-0001").data;
    expect(g).toMatchObject({ nom: "KOUASSI JEAN MARC", uid: "jean", autresNoms: ["KOUASSI JEAN"], statut: "actif" });
    const d = base.get(`rh_salaries/${n.matricule}`).data;
    expect(d).toMatchObject({ statut: "sorti", fusionneDans: "LS-0001", sortie: { motif: "doublon", fusionneDans: "LS-0001" } });
    expect(base.get(`rh_documents/${p.id}`).data).toMatchObject({ matricule: "LS-0001", uid: "jean", fusionDe: n.matricule });
    expect(base.get(`rh_secrets/${p.id}`).data.matricule).toBe("LS-0001");
    // ni liste du personnel, ni compte touchés
    expect(base.get("caisse_config/personnel").data.personnel.map((x) => x.nom)).toContain("KOUASSI JEAN");
    expect(authAppels).toEqual([]);
    await expect(C.reintegrerSalarieRH(req("oumou", { matricule: n.matricule, motif: "erreur" }))).rejects.toThrow(/fusionné/);
    await expect(C.fusionnerDossiersRH(req("oumou", { garder: "LS-0001", absorber: n.matricule, motif: "encore" }))).rejects.toThrow(/fermé/);
  });
});
