// Recouvrement, factures clients et échéancier des dépenses : commandes du serveur avec une base Firestore simulée.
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
  batch: () => { const w = []; return { set: (r, d, o) => w.push(() => ecrire(r.path, d, o?.merge)), commit: async () => w.forEach((f) => f()) }; },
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

const fichiers = new Set();
vi.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [fichiers.has(p)] }) }) }),
}));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {}, verifierCodePersonnel: async () => {}, definirCodePersonnel: async () => {} }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const { COMMANDES_FINANCIER: C } = await import("./financier.js");
const { COMMANDES_RECOUVREMENT: R, tournerEcheancesFinancier } = await import("./financier-recouvrement.js");
const { definirDonneesDrive } = await import("./donnees-drive.js");
const req = (uid, data, c) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const RAF = (d) => req("raf", d, "RAF"); const CPT = (d) => req("compta", d, "CAISSE"); const DG = (d) => req("dg", d, "DG");
const docs = (col) => dansCollection(col).map((k) => ({ id: k.split("/")[1], ...base.get(k).data }));

beforeEach(async () => {
  base.clear(); envoyes.length = 0; fichiers.clear();
  definirDonneesDrive({ recouvrement: { factures: [], encaissements: [], engagements: [] } });
  await C.enregistrerConfigFin(RAF({ banques: [{ nom: "SGBCI", compte: "CI001", entreprise: "LS LOGISTIC & TRANSPORT" }] }));
  ecrire("utilisateurs/raf", { actif: true, roleCaisse: "RAF" });
  ecrire("utilisateurs/dg", { actif: true, roleCaisse: "DG" });
});

describe("Recouvrement — factures, paiements, relances", () => {
  it("facture puis paiement par chèque : le chèque client est créé, le solde du client baisse", async () => {
    await R.enregistrerFactureFin(CPT({ client: "PFO CONSTRUCTION", num: "F-1", date: "2026-11-01", nature: "Location 12 roues", net: 1000000 }));
    await expect(R.enregistrerFactureFin(CPT({ client: "PFO Construction", num: "F-1", date: "2026-11-02", nature: "x", net: 5 }))).rejects.toThrow(/existe déjà/);
    const r = await R.enregistrerEncaissementFin(CPT({ client: "PFO CONSTRUCTION", date: "2026-12-01", montant: 400000, mode: "cheque", ref: "0099", banque: "BNI" }));
    const op = base.get(`fin_operations/${r.operationId}`).data;
    expect(op).toMatchObject({ categorie: "client", statut: "recu", numero: "0099", montant: 400000 });
    const d = await R.recouvrementFin(CPT({}));
    const c = d.synthese.clients.find((x) => x.nom === "PFO CONSTRUCTION");
    expect(c.solde).toBe(600000);
    expect(d.chequesNonRattaches).toHaveLength(0);
    await expect(R.annulerFactureFin(CPT({ id: docs("fin_factures")[0].id, motif: "erreur" }))).rejects.toThrow(/RAF/);
    await R.noterRelanceFin(CPT({ client: "PFO CONSTRUCTION", date: "2026-12-05", type: "appel", note: "Paiement promis", prochaine: "2026-12-15" }));
    expect((await R.recouvrementFin(RAF({}))).synthese.clients[0].derniereRelance.note).toBe("Paiement promis");
  });
  it("un chèque client déjà saisi dans l'onglet Clients se rattache une seule fois", async () => {
    ecrire("fin_operations/o1", { categorie: "client", statut: "recu", client: "CML", montant: 500, numero: "12", dateReception: "2026-12-01" });
    expect((await R.recouvrementFin(RAF({}))).chequesNonRattaches.map((x) => x.id)).toEqual(["o1"]);
    await R.enregistrerEncaissementFin(RAF({ client: "CML", date: "2026-12-01", montant: 500, mode: "cheque", ref: "12", operationId: "o1" }));
    expect(dansCollection("fin_operations")).toHaveLength(1);
    await expect(R.enregistrerEncaissementFin(RAF({ client: "CML", date: "2026-12-01", montant: 500, mode: "cheque", ref: "12", operationId: "o1" }))).rejects.toThrow(/déjà rattaché/);
  });
  it("reprise du Drive : aperçu, import une seule fois, réservé à la Direction", async () => {
    definirDonneesDrive({ recouvrement: {
      recapTotal: 900, factures: [{ id: "F26-1", num: "1963324U26000000001", client: "SIL", clientNom: "SIL", date: "2026-10-01", net: 1000 }, { id: "F26-2", num: "x", client: "SIL", net: 50, exclu: true }],
      encaissements: [{ id: "ENC-1", client: "SIL", facture: "F26-1", montant: 100, nature: "paiement" }],
      engagements: [{ id: "DETTE-6", fournisseur: "KABALANE", designation: "Pneus", montant: 300, modePrevu: "cheque", echeance: "2026-12-31", statut: "a_payer" }],
    } });
    await expect(R.importerRecouvrementDrive(RAF({ mode: "apercu" }))).rejects.toThrow(/Direction/);
    const ap = await R.importerRecouvrementDrive(DG({ mode: "apercu" }));
    expect(ap).toMatchObject({ apercu: true, factures: 2, horsPoint: 1, aEcrire: 4 });
    expect(dansCollection("fin_factures")).toHaveLength(0);
    await R.importerRecouvrementDrive(DG({ mode: "importer" }));
    expect(base.get("fin_encaissements/drive-ENC-1").data.facture).toBe("drive-F26-1");
    expect((await R.importerRecouvrementDrive(DG({ mode: "apercu" }))).aEcrire).toBe(0);
    const d = await R.recouvrementFin(DG({}));
    expect(d.synthese.total).toBe(900);
    expect(d.echeancier.total).toBe(300);
  });
});

describe("Échéancier des dépenses — chèques émis, payés, alertes", () => {
  it("chèque émis → chèque fournisseur « émis » ; débit → payé et chèque « débité »", async () => {
    const { id } = await R.enregistrerEngagementFin(CPT({ fournisseur: "KABALANE & CIE SA", designation: "84 pneus", montant: 3752400, modePrevu: "cheque", echeance: "2027-01-05" }));
    await expect(R.payerEngagementFin(CPT({ id, date: "2026-12-20", mode: "cheque" }))).rejects.toThrow(/chèque émis/);
    await expect(R.emettreChequeEngagementFin(CPT({ id, num: "555", banque: "inconnue", date: "2026-12-20" }))).rejects.toThrow(/banque/);
    await R.emettreChequeEngagementFin(CPT({ id, num: "555", banque: "sgbci", date: "2026-12-20", encaissementPrevu: "2027-01-05" }));
    const e = base.get(`fin_engagements/${id}`).data;
    expect(e.statut).toBe("cheque_emis");
    expect(base.get(`fin_operations/${e.cheque.operationId}`).data).toMatchObject({ categorie: "fournisseur", statut: "emis", numero: "555", montant: 3752400 });
    await R.payerEngagementFin(CPT({ id, date: "2027-01-06" }));
    expect(base.get(`fin_engagements/${id}`).data.statut).toBe("paye");
    expect(base.get(`fin_operations/${e.cheque.operationId}`).data).toMatchObject({ statut: "debite", dateDebit: "2027-01-06" });
  });
  it("alerte d'échéance une seule fois par palier, à la comptabilité et à la Direction", async () => {
    await R.enregistrerEngagementFin(CPT({ fournisseur: "BIA CI SA", designation: "Traite pelle", montant: 6130001, modePrevu: "traite", echeance: "2026-12-24" }));
    ecrire("push_tokens/t1", { uid: "dg", token: "jeton" });
    expect((await tournerEcheancesFinancier("2026-12-22")).alertes).toBe(1);
    expect((await tournerEcheancesFinancier("2026-12-22")).alertes).toBe(0);
    expect(envoyes).toHaveLength(1);
    expect(docs("notifications")[0].titre).toMatch(/1 dépense/);
  });
});

describe("Chèques remis pas encore passés : compte à rebours, date, type, plusieurs chèques (22/12/2026)", () => {
  const dg = () => docs("notifications").filter((n) => (n.uids || []).includes("dg"));
  it("plusieurs chèques pour une même dépense : le reste reste à payer, puis chèque émis", async () => {
    const { id } = await R.enregistrerEngagementFin(CPT({ fournisseur: "KABALANE", designation: "84 pneus", montant: 3000, modePrevu: "cheque", echeance: "2027-01-31" }));
    await expect(R.emettreChequeEngagementFin(CPT({ id, date: "2026-12-20", banque: "sgbci", cheques: [{ numero: "1", montant: 2000 }, { numero: "2", montant: 2000 }] }))).rejects.toThrow(/dépasse/);
    await R.emettreChequeEngagementFin(CPT({ id, date: "2026-12-20", banque: "sgbci", cheques: [{ numero: "1", montant: 1000, encaissementPrevu: "2026-12-30" }, { numero: "2", montant: 1000, encaissementPrevu: "2027-01-15" }] }));
    let e = base.get(`fin_engagements/${id}`).data;
    expect(e.statut).toBe("a_payer");
    expect(e.cheques.map((c) => c.num)).toEqual(["1", "2"]);
    const ops = docs("fin_operations").filter((o) => o.engagement === id);
    expect(ops.map((o) => [o.numero, o.montant, o.encaissementPrevu])).toEqual([["1", 1000, "2026-12-30"], ["2", 1000, "2027-01-15"]]);
    const d = await R.recouvrementFin(CPT({}));
    expect(d.engagements.find((x) => x.id === id).resteAEmettre).toBe(1000);
    await R.emettreChequeEngagementFin(CPT({ id, date: "2026-12-21", banque: "sgbci", cheques: [{ numero: "3", montant: 1000 }] }));
    e = base.get(`fin_engagements/${id}`).data;
    expect(e.statut).toBe("cheque_emis");
    expect((await R.recouvrementFin(CPT({}))).echeancier.sommes.chequesEmis).toBe(3000);
    await R.payerEngagementFin(CPT({ id, date: "2027-01-20" }));
    expect(docs("fin_operations").filter((o) => o.engagement === id).every((o) => o.statut === "debite")).toBe(true);
  });
  it("date de passage : première date sans motif ; changement avec motif, la Direction est prévenue ; le compte à rebours repart", async () => {
    const { id } = await C.creerOperationFin(CPT({ categorie: "fournisseur", dateEmission: "2026-12-20", fournisseur: "SOTRA", numero: "77", banque: "sgbci", montant: 500, mode: "cheque" }));
    await C.changerDatePassageFin(CPT({ id, date: "2026-12-24" }));
    expect(base.get(`fin_operations/${id}`).data.encaissementPrevu).toBe("2026-12-24");
    expect(dg()).toHaveLength(0);
    await expect(C.changerDatePassageFin(CPT({ id, date: "2026-12-30" }))).rejects.toThrow(/motif/);
    expect((await tournerEcheancesFinancier("2026-12-22")).cheques).toBe(1);
    expect(docs("notifications").at(-1).titre).toMatch(/1 chèque/);
    expect((await tournerEcheancesFinancier("2026-12-22")).cheques).toBe(0);
    const r = await C.changerDatePassageFin(CPT({ id, date: "2026-12-30", motif: "Le fournisseur déposera après les fêtes" }));
    expect(r.directionPrevenue).toBe(true);
    expect(dg().at(-1).titre).toMatch(/date de passage changée/);
    expect(base.get(`fin_operations/${id}`).data.reports).toHaveLength(2);
    expect((await tournerEcheancesFinancier("2026-12-27")).cheques).toBe(1);
    // « Modifier » ne change pas la date (seul le changement de date prévient la Direction)
    await C.modifierOperationFin(RAF({ id, objet: "Transport", encaissementPrevu: "2027-02-01", motif: "objet manquant" }));
    expect(base.get(`fin_operations/${id}`).data.encaissementPrevu).toBe("2026-12-30");
  });
  it("type de paiement d'un chèque : virement, la Direction est prévenue ; un chèque se répartit en plusieurs chèques", async () => {
    const { id } = await C.creerOperationFin(CPT({ categorie: "fournisseur", dateEmission: "2026-12-20", fournisseur: "SOTRA", numero: "78", banque: "sgbci", montant: 1000, mode: "cheque" }));
    await expect(C.repartirChequesFin(CPT({ id, cheques: [{ numero: "78", montant: 600 }, { numero: "79", montant: 300 }] }))).rejects.toThrow(/écart/);
    await C.repartirChequesFin(CPT({ id, cheques: [{ numero: "78", montant: 600, encaissementPrevu: "2026-12-28" }, { numero: "79", montant: 400, encaissementPrevu: "2027-01-28" }] }));
    const ops = docs("fin_operations").filter((o) => o.groupe === id);
    expect(ops.map((o) => [o.numero, o.montant])).toEqual([["78", 600], ["79", 400]]);
    await C.changerTypePaiementFin(CPT({ id, mode: "virement", motif: "Le fournisseur préfère un virement" }));
    expect(base.get(`fin_operations/${id}`).data.mode).toBe("virement");
    expect(dg().at(-1).titre).toMatch(/Type de paiement changé/);
  });
  it("dépense : changer le type de paiement annule les chèques pas encore débités et la remet à payer", async () => {
    const { id } = await R.enregistrerEngagementFin(CPT({ fournisseur: "KABALANE", designation: "Pneus", montant: 2000, modePrevu: "cheque", echeance: "2027-01-31" }));
    await R.emettreChequeEngagementFin(CPT({ id, date: "2026-12-20", banque: "sgbci", cheques: [{ numero: "5", montant: 1000 }, { numero: "6", montant: 1000 }] }));
    await expect(R.changerModeEngagementFin(CPT({ id, mode: "virement" }))).rejects.toThrow(/motif/);
    const r = await R.changerModeEngagementFin(CPT({ id, mode: "virement", motif: "Paiement par virement demandé" }));
    expect(r.annules).toBe(2);
    const e = base.get(`fin_engagements/${id}`).data;
    expect(e).toMatchObject({ statut: "a_payer", modePrevu: "virement" });
    expect(docs("fin_operations").filter((o) => o.engagement === id).every((o) => o.statut === "annule")).toBe(true);
    expect((await R.recouvrementFin(CPT({}))).engagements.find((x) => x.id === id).resteAEmettre).toBe(2000);
    expect(dg().at(-1).corps).toMatch(/chèque → virement/);
  });
});

describe("Comptabilité et trésorerie — tableau de bord (syntheseTresorerie)", () => {
  it("réunit caisse, banques, recouvrement, dépenses à payer et bons ; refusé aux autres rôles", async () => {
    const { COMMANDES_TRESORERIE: T } = await import("./tresorerie.js");
    ecrire("caisse_solde/actuel", { montant: 900000 });
    ecrire("caisse_solde/especes", { montant: 100000 });
    ecrire("demandes/d1", { statut: "attente", etat: "attente", total: 40000 });
    ecrire("demandes/d2", { statut: "valide", etat: "a_payer", total: 250000 });
    ecrire("demandes/d3", { statut: "valide", etat: "a_payer", total: 999999, entrainement: true });
    ecrire("demandes/d4", { statut: "paye", etat: "paye_attente", total: 60000 });
    ecrire("caisse_mouvements/m1", { type: "paiement", montant: -70000, at: Date.now() });
    ecrire("bons/b1", { statut: "attendu", confirmeLe: Date.now() });
    await R.enregistrerFactureFin(CPT({ client: "CLIENT A", num: "F-9", date: "2026-11-01", nature: "Location", net: 500000 }));
    await R.enregistrerEngagementFin(RAF({ fournisseur: "FOURNISSEUR X", designation: "Pneus", date: "2026-12-01", montant: 300000, modePrevu: "cheque", echeance: "2026-12-01" }));
    const s = await T.syntheseTresorerie(CPT({}));
    expect(s.caisse.wave).toBe(900000);
    expect(s.caisse.aValider.nb).toBe(1);
    expect(s.caisse.aPayer).toMatchObject({ nb: 1, total: 250000 });
    expect(s.caisse.sansJustificatif.nb).toBe(1);
    expect(s.caisse.payeMois.total).toBe(70000);
    expect(s.recouvrement.total).toBe(500000);
    expect(s.depenses.total).toBe(300000);
    expect(s.bons.attendus).toBe(1);
    expect(s.banques.liste).toHaveLength(1);
    await expect(T.syntheseTresorerie(req("sup", {}, "SUP"))).rejects.toThrow(/RAF/);
  });
});

describe("Dépenses « À payer » envoyées en Caisse (22/12/2026)", () => {
  it("la dépense devient une demande du service financier, puis suit son paiement ; annulée → de nouveau à payer", async () => {
    const { suiviEngagementCaisse } = await import("./financier-recouvrement.js");
    ecrire("utilisateurs/caisse1", { actif: true, roleCaisse: "CAISSE", payeur: true, nom: "CAISSE TEST" });
    const r0 = await R.enregistrerEngagementFin(RAF({ fournisseur: "FOURNISSEUR Y", designation: "Facture pneus", date: "2026-12-01", montant: 450000, modePrevu: "cheque", echeance: "2026-12-30", categorie: "fournisseur" }));
    const r = await R.envoyerEngagementCaisse(RAF({ id: r0.id }));
    const d = base.get(`demandes/${r.id}`).data;
    expect(d).toMatchObject({ type: "fin_fournisseur", service: "Comptabilité", confidentiel: true, total: 450000, mode: "Chèque", origine: { module: "financier", engagement: r0.id } });
    expect(d.circuit.map((e) => e.niveau)).toEqual(["SOULAMA"]);
    expect(base.get(`fin_engagements/${r0.id}`).data).toMatchObject({ statut: "en_caisse", caisse: { id: r.id } });
    await expect(R.envoyerEngagementCaisse(RAF({ id: r0.id }))).rejects.toThrow(/à payer/);
    await expect(R.annulerEngagementFin(RAF({ id: r0.id, motif: "erreur de saisie" }))).rejects.toThrow(/Caisse/);
    const paye = { ...d, paiement: { at: Date.parse("2026-12-23T10:00:00Z"), mode: "Chèque", ref: "0001234" } };
    expect(await suiviEngagementCaisse(r.id, d, paye)).toBe("cheque_emis");
    expect(base.get(`fin_engagements/${r0.id}`).data.cheque).toMatchObject({ num: "0001234", operationId: `caisse-${r.id}` });
    // une autre dépense : demande annulée dans la Caisse → de nouveau à payer
    const r1 = await R.enregistrerEngagementFin(RAF({ fournisseur: "FOURNISSEUR Z", designation: "Assurance flotte", date: "2026-12-01", montant: 100000, modePrevu: "virement", echeance: "2026-12-30", categorie: "assurance" }));
    const r2 = await R.envoyerEngagementCaisse(RAF({ id: r1.id }));
    const d2 = base.get(`demandes/${r2.id}`).data;
    expect(d2.type).toBe("fin_charges");
    expect(await suiviEngagementCaisse(r2.id, d2, { ...d2, statut: "annule" })).toBe("a_payer");
    expect(base.get(`fin_engagements/${r1.id}`).data).toMatchObject({ statut: "a_payer", caisse: null });
  });
});
