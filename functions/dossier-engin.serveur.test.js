import { describe, it, expect, vi } from "vitest";

// Petite base simulée : documents par collection, requêtes where (==, in, >=, array-contains-any)
const donnees = {};
const champ = (o, chemin) => chemin.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
const filtre = (op, v, x) => op === "==" ? x === v : op === "in" ? v.includes(x) : op === ">=" ? x >= v : op === "<=" ? x <= v
  : op === "array-contains-any" ? Array.isArray(x) && x.some((y) => v.includes(y)) : false;
const requete = (col, conds = []) => ({
  where: (c, op, v) => requete(col, [...conds, [c, op, v]]),
  select: () => requete(col, conds),
  get: async () => ({ docs: Object.entries(donnees[col] || {}).filter(([, d]) => conds.every(([c, op, v]) => filtre(op, v, champ(d, c))))
    .map(([id, d]) => ({ id, data: () => d })) }),
});
let n = 0;
const refDoc = (c, id) => ({ id, _c: c,
  get: async () => ({ exists: !!donnees[c]?.[id], id, data: () => donnees[c]?.[id] }),
  update: async (v) => { donnees[c][id] = { ...donnees[c][id], ...v }; } });
const base = {
  collection: (c) => ({ ...requete(c), doc: (id) => refDoc(c, id || `auto${++n}`) }),
  doc: (chemin) => { const [c, id] = chemin.split("/"); return refDoc(c, id); },
  batch: () => { const ops = []; return { set: (r, v) => ops.push([r, v]), commit: async () => ops.forEach(([r, v]) => { donnees[r._c] = { ...(donnees[r._c] || {}), [r.id]: v }; }) }; },
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => base, FieldValue: {}, Timestamp: { fromMillis: (ms) => ({ ms }) } }));
const { COMMANDES_FLOTTE } = await import("./dossier-engin.js");
const { definirDonneesDrive } = await import("./donnees-drive.js");
// Données du Drive vides par défaut : les tests qui les utilisent les posent eux-mêmes
definirDonneesDrive({});

Object.assign(donnees, {
  ops_config: { config: { coordinateurs: [{ uid: "coord", nom: "TRAORE" }] } },
  mnt_config: { parc: { fiches: {} } },
  ops_convois: {
    CV1: { id: "CV1", statut: "arrive", departAt: Date.now() - 86400000, contexte: "Tongon", destination: "Korhogo", vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "KONE ALI", kmDepart: 10, kmArrivee: 60 }] },
    CV2: { id: "CV2", statut: "arrive", departAt: Date.now() - 900 * 86400000, contexte: "Tongon", vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "TROP VIEUX" }] },
  },
  pointage_jours: { j1: { date: new Date().toISOString().slice(0, 10), nom: "TRAORE MOUSSA", etat: "validee", details: { vehicule: "AA-721-FZ01", compteur: 60, site: "Tongon" } } },
  ops_mouvements: { m1: { cle: "V_AA721FZ01", contexte: "Fonondara", depuis: 1, jusqu: 2 } },
  ops_affectations: { V_AA721FZ01: { cle: "V_AA721FZ01", statut: "actif", contexte: "Tongon", depuis: 3 } },
  mnt_parc: { AA721FZ01: { etat: "operationnel", site: "Tongon", depuis: 5 } },
  demandes: { d1: { id: "d1", camions: ["AA-721-FZ01"], total: 5000, paiement: { at: 1 } }, d2: { id: "d2", camions: ["ZZ"], total: 9 } },
  mnt_demandes: {},
});

const appel = (auth, data) => COMMANDES_FLOTTE.dossierEngin({ auth, data });

describe("dossierEngin", () => {
  it("refuse un compte sans accès au module", async () => {
    await expect(appel({ uid: "u", token: { actif: true, c: "SUP" } }, { immat: "AA-721-FZ01" })).rejects.toThrow(/réservé/);
  });
  it("rassemble conduite, sites, état et dépenses de l'engin", async () => {
    const r = await appel({ uid: "coord", token: { actif: true } }, { immat: "AA721FZ01" });
    expect(r.conduite.map((l) => l.nom)).toEqual(["TRAORE MOUSSA", "KONE ALI"]);
    expect(r.sites.map((s) => [s.site, s.enCours])).toEqual([["Tongon", true], ["Fonondara", false]]);
    expect(r.etat.etat).toBe("operationnel");
    expect(r.depenses.paye).toBe(5000);
    expect(r.depenses.lignes).toHaveLength(1);
    expect(r.manques).toEqual([]);
    expect(r.chiffreAffaires).toBeNull(); // coordinateur sans le nom autorisé : pas de chiffre d'affaires
  });
  it("chiffre d'affaires estimé pour la Direction : jours travaillés × grille du rapport d'activité", async () => {
    const r = await appel({ uid: "dg", token: { actif: true, c: "DG" } }, { immat: "AA-721-FZ01" });
    expect(r.chiffreAffaires.joursChiffres).toBe(2); // hier (convoi) et aujourd'hui (pointage), à Tongon
    expect(r.chiffreAffaires.total).toBe(2 * Math.round(44.1 * 10162));
    const tech = await appel({ uid: "t", token: { actif: true, c: "TECH" } }, { immat: "AA-721-FZ01" });
    expect(tech.chiffreAffaires).toBeNull();
  });
});

describe("documents de l'engin", () => {
  const ajout = (auth, data) => COMMANDES_FLOTTE.ajouterDocumentFlotte({ auth, data });
  const fichier = { path: "flotte/documents/AA721FZ01/1.pdf", url: "https://x/1.pdf", pdf: true };
  it("refuse sans fichier, ou un fichier déposé ailleurs", async () => {
    await expect(ajout({ uid: "coord", token: { actif: true } }, { immat: "AA-721-FZ01", dossier: "facture_achat" })).rejects.toThrow(/Joignez/);
    await expect(ajout({ uid: "coord", token: { actif: true } }, { immat: "AA-721-FZ01", dossier: "facture_achat", ...fichier, path: "flotte/documents/ZZ/1.pdf" })).rejects.toThrow(/mauvais endroit/);
  });
  it("range une facture d'achat dans son dossier, sans saisie de la Maintenance", async () => {
    const { id } = await ajout({ uid: "coord", nom: "TRAORE", token: { actif: true } }, { immat: "AA721FZ01", dossier: "facture_achat", montant: "45 000 000", ...fichier });
    expect(donnees.flotte_documents[id]).toMatchObject({ dossier: "facture_achat", cle: "AA721FZ01", montant: 45000000, par: { uid: "coord", nom: "TRAORE" } });
    expect(donnees.flotte_documents[id].saisie).toBeUndefined();
    const r = await appel({ uid: "coord", token: { actif: true } }, { immat: "AA-721-FZ01" });
    expect(r.documents.map((d) => d.id)).toContain(id);
  });
  it("une visite technique est aussi recopiée en saisie « document » avec son échéance", async () => {
    const { id } = await ajout({ uid: "coord", nom: "TRAORE", token: { actif: true } }, { immat: "AA-721-FZ01", dossier: "vt", echeance: "2027-06-30", ...fichier });
    const saisie = donnees.entries[donnees.flotte_documents[id].saisie];
    expect(saisie).toMatchObject({ type: "document_admin", doc_type: "vt", camion: "AA-721-FZ01", date_expiration: "2027-06-30", site: "Tongon", flotte_doc: id });
  });
  it("seul l'auteur, la Direction, la RAF ou le support retire un document, avec un motif", async () => {
    const { id } = await ajout({ uid: "coord", nom: "TRAORE", token: { actif: true } }, { immat: "AA-721-FZ01", dossier: "autre", titre: "Contrat", ...fichier });
    const retrait = (auth, data) => COMMANDES_FLOTTE.retirerDocumentFlotte({ auth, data });
    await expect(retrait({ uid: "autre", token: { actif: true, m: "saisie" } }, { id, motif: "doublon" })).rejects.toThrow(/Seuls/);
    await expect(retrait({ uid: "coord", token: { actif: true } }, { id, motif: "" })).rejects.toThrow(/motif/);
    await retrait({ uid: "x", token: { actif: true, c: "RAF" } }, { id, motif: "doublon" });
    expect(donnees.flotte_documents[id].retire.motif).toBe("doublon");
    const r = await appel({ uid: "coord", token: { actif: true } }, { immat: "AA-721-FZ01" });
    expect(r.documents.map((d) => d.id)).not.toContain(id);
  });
});

describe("relevés des compteurs (km et heures)", () => {
  const releves = (data) => COMMANDES_FLOTTE.relevesCompteurs({ auth: { uid: "coord", token: { actif: true } }, data });
  it("rend le pointage et les saisies de la Maintenance de la période, sans les journées retournées", async () => {
    donnees.pointage_jours.k1 = { date: "2026-12-10", nom: "A", site: "Tongon", etat: "validee", details: { vehicule: "AA-721-FZ01", compteur: 1000 }, soir: { compteurFin: 1150 } };
    donnees.pointage_jours.k2 = { date: "2026-12-11", nom: "B", etat: "retournee", details: { vehicule: "AA-721-FZ01", compteur: 1150 } };
    donnees.pointage_jours.k3 = { date: "2026-11-01", nom: "C", etat: "validee", details: { vehicule: "AA-721-FZ01", compteur: 5 } };
    donnees.entries = { e1: { type: "vidange", camion: "AA-721-FZ01", km: 1160, ts: Date.parse("2026-12-12T08:00:00Z"), site: "Tongon" } };
    const r = await releves({ du: "2026-12-01", au: "2026-12-15" });
    expect(r.releves).toHaveLength(2);
    expect(r.releves[0].slice(0, 7)).toEqual(["2026-12-10", "AA-721-FZ01", "km", 1000, 1150, null, 150]);
    expect(r.releves[1][5]).toBe(1160);
  });
  it("refuse plus de 31 jours par demande", async () => {
    await expect(releves({ du: "2026-10-01", au: "2026-12-01" })).rejects.toThrow(/31 jours/);
  });
});
