// Module Paramètres (12/12/2026) : renommer un site, un nom ; base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({ path: chemin, id: chemin.split("/").pop(), get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop(), ref: docRef(chemin) }),
  set: async (d, o) => base.set(chemin, o?.merge ? { ...(base.get(chemin) || {}), ...d } : d) });
const docsDe = (nom, f) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && !k.slice(nom.length + 1).includes("/") && f(base.get(k))).map((k) => ({ id: k.split("/").pop(), data: () => base.get(k), ref: docRef(k) }));
const collectionRef = (nom) => ({
  doc: (id) => docRef(`${nom}/${id || `auto${++n}`}`),
  add: async (d) => base.set(`${nom}/auto${++n}`, d),
  get: async () => ({ docs: docsDe(nom, () => true) }),
  where: (champ, op, v) => ({ get: async () => { const docs = docsDe(nom, (d) => (op === "in" ? v.includes(d[champ]) : d[champ] === v)); return { docs, size: docs.length }; } }),
});
const batch = () => { const w = []; return { set: (r, d, o) => w.push(["set", r.path, d, o]), delete: (r) => w.push(["del", r.path]), commit: async () => w.forEach(([t, p, d, o]) => (t === "del" ? base.delete(p) : base.set(p, o?.merge ? { ...(base.get(p) || {}), ...d } : d))) }; };
const runTransaction = async (f) => f({ get: (r) => r.get(), set: (r, d, o) => base.set(r.path, o?.merge ? { ...(base.get(r.path) || {}), ...d } : d) });
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({ doc: docRef, collection: collectionRef, batch, runTransaction }), FieldValue: { serverTimestamp: () => 0 } }));

const { COMMANDES_PARAMETRES } = await import("./parametres.js");
const { tousLesSites, siteActuel, definirConfigSites } = await import("./shared/sites.js");
const req = (data, token = { actif: true, c: "SUP" }, uid = "resp") => ({ auth: { uid, nom: "RESPONSABLE", token }, data });

beforeEach(() => {
  base.clear(); definirConfigSites({});
  base.set("parametres_config/config", { gestionnaire: { uid: "resp", nom: "RESPONSABLE" } });
  base.set("config/sites", { ajouts: ["PFO-Bouna"] });
  base.set("ops_affectations/V_441WWCI01", { statut: "actif", contexte: "Kasséré-Tongon", nom: "441WWCI01" });
  base.set("ops_affectations/V_AA1", { statut: "actif", contexte: "Tongon", nom: "AA1" });
  base.set("mnt_parc/441WWCI01", { site: "Kasséré-Tongon" });
  base.set("planning/KONE YAYA", { nom: "KONE YAYA", site: "Kasséré-Tongon" });
  base.set("planning_lignes/2026-12_KONE YAYA", { cle: "KONE YAYA", nom: "KONE YAYA", mois: "2026-12", j: { "01": { c: "J", s: "Kasséré-Tongon", src: "drive" }, "02": { c: "J", s: "Tongon" } } });
  base.set("ops_config/config", { superviseurs: [{ uid: "s1", sites: ["Kasséré-Tongon", "Tongon"] }], tarifs: { "Kasséré-Tongon": 1000 } });
  base.set("caisse_config/personnel", { personnel: [{ nom: "KONE YAYA", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS", site: "Kasséré-Tongon" }] });
  base.set("ops_affectations/P_KONE_YAYA", { statut: "actif", contexte: "Tongon", nom: "KONE YAYA", cle: "P_KONE_YAYA" });
});

describe("Paramètres", () => {
  it("seul le responsable désigné (ou la Direction) agit", async () => {
    await expect(COMMANDES_PARAMETRES.modifierSitesParametres(req({ action: "ajouter", nom: "Doropo" }, { actif: true, c: "SUP" }, "autre"))).rejects.toThrow(/responsable des paramètres/);
    await expect(COMMANDES_PARAMETRES.enregistrerGestionnaireParametres(req({ gestionnaire: null }))).rejects.toThrow(/Direction/);
  });
  it("renommer Kasséré-Tongon en Tongon 2 : liste, affectations, parc, planning, superviseurs, tarifs, personnel", async () => {
    const r = await COMMANDES_PARAMETRES.modifierSitesParametres(req({ action: "renommer", nom: "Kasséré-Tongon", nouveau: "Tongon 2" }));
    expect(r.nouveau).toBe("Tongon 2");
    definirConfigSites(base.get("config/sites"));
    expect(tousLesSites(base.get("config/sites").ajouts)).toContain("Tongon 2");
    expect(tousLesSites(base.get("config/sites").ajouts)).not.toContain("Kasséré-Tongon");
    expect(siteActuel("Kasséré-Tongon")).toBe("Tongon 2");
    expect(base.get("ops_affectations/V_441WWCI01").contexte).toBe("Tongon 2");
    expect(base.get("ops_affectations/V_AA1").contexte).toBe("Tongon");
    expect(base.get("mnt_parc/441WWCI01").site).toBe("Tongon 2");
    expect(base.get("planning/KONE YAYA").site).toBe("Tongon 2");
    expect(base.get("planning_lignes/2026-12_KONE YAYA").j["01"].s).toBe("Tongon 2");
    expect(base.get("ops_config/config")).toMatchObject({ superviseurs: [{ sites: ["Tongon 2", "Tongon"] }], tarifs: { "Tongon 2": 1000 } });
    expect(base.get("caisse_config/personnel").personnel[0].site).toBe("Tongon 2");
  });
  it("corriger un poste : le compte et le dossier RH suivent (v587)", async () => {
    base.set("caisse_config/personnel", { personnel: [{ nom: "TOURE ALI", poste: "ASSISTANT SUPERVISEUR", categorie: "DIRECTION DE SITE", site: "Tongon" }] });
    base.set("utilisateurs/u9", { nom: "ALI TOURE", poste: "ASSISTANT SUPERVISEUR" });
    base.set("rh_salaries/LS-0009", { nom: "TOURE ALI", poste: "ASSISTANT SUPERVISEUR", histo: [] });
    const r = await COMMANDES_PARAMETRES.modifierPersonneParametres(req({ nomAvant: "TOURE ALI", personne: { nom: "TOURE ALI", poste: "SUPERVISEUR", categorie: "DIRECTION DE SITE", site: "Tongon" } }));
    expect(base.get("caisse_config/personnel").personnel[0].poste).toBe("SUPERVISEUR");
    expect(base.get("utilisateurs/u9").poste).toBe("SUPERVISEUR");
    expect(base.get("rh_salaries/LS-0009").poste).toBe("SUPERVISEUR");
    expect(base.get("rh_salaries/LS-0009").histo[0].action).toMatch(/ASSISTANT SUPERVISEUR → SUPERVISEUR/);
    expect(r.suite.poste).toEqual({ compte: 1, dossierRh: 1 });
  });
  it("corriger un nom : liste du personnel, fiche du planning et affectation passent au nouveau nom", async () => {
    await COMMANDES_PARAMETRES.modifierPersonneParametres(req({ nomAvant: "KONE YAYA", personne: { nom: "KONE YAYA ISSA", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS", site: "Tongon" } }));
    expect(base.get("caisse_config/personnel").personnel[0].nom).toBe("KONE YAYA ISSA");
    expect(base.get("planning/KONE YAYA ISSA")).toMatchObject({ nom: "KONE YAYA ISSA" });
    expect(base.get("planning/KONE YAYA").retire).toBe(true);
    expect(base.get("planning_lignes/2026-12_KONE YAYA ISSA").nom).toBe("KONE YAYA ISSA");
    expect(base.has("planning_lignes/2026-12_KONE YAYA")).toBe(false);
    expect(base.get("ops_affectations/P_KONE_YAYA_ISSA")).toMatchObject({ nom: "KONE YAYA ISSA", contexte: "Tongon" });
    expect(base.has("ops_affectations/P_KONE_YAYA")).toBe(false);
  });
});
