import { describe, it, expect, vi } from "vitest";

// Petite base simulée : documents par collection, requêtes where (==, in, >=, array-contains-any)
const donnees = {};
const champ = (o, chemin) => chemin.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
const filtre = (op, v, x) => op === "==" ? x === v : op === "in" ? v.includes(x) : op === ">=" ? x >= v
  : op === "array-contains-any" ? Array.isArray(x) && x.some((y) => v.includes(y)) : false;
const requete = (col, conds = []) => ({
  where: (c, op, v) => requete(col, [...conds, [c, op, v]]),
  get: async () => ({ docs: Object.entries(donnees[col] || {}).filter(([, d]) => conds.every(([c, op, v]) => filtre(op, v, champ(d, c))))
    .map(([id, d]) => ({ id, data: () => d })) }),
});
const base = {
  collection: (c) => requete(c),
  doc: (chemin) => { const [c, id] = chemin.split("/"); return { get: async () => ({ exists: !!donnees[c]?.[id], id, data: () => donnees[c]?.[id] }) }; },
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => base, FieldValue: {} }));
const { COMMANDES_FLOTTE } = await import("./dossier-engin.js");

Object.assign(donnees, {
  ops_config: { config: { coordinateurs: [{ uid: "coord", nom: "TRAORE" }] } },
  mnt_config: { parc: { fiches: {} } },
  ops_convois: {
    CV1: { id: "CV1", statut: "arrive", departAt: Date.now() - 86400000, contexte: "Tongon", destination: "Korhogo", vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "KONE ALI", kmDepart: 10, kmArrivee: 60 }] },
    CV2: { id: "CV2", statut: "arrive", departAt: Date.now() - 900 * 86400000, contexte: "Tongon", vehicules: [{ immat: "AA-721-FZ01", chauffeurNom: "TROP VIEUX" }] },
  },
  pointage_jours: { j1: { date: "2026-12-12", nom: "TRAORE MOUSSA", etat: "validee", details: { vehicule: "AA-721-FZ01", compteur: 60, site: "Tongon" } } },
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
  });
});
