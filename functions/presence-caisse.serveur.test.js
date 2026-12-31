// Caisse : pointages confirmés pour les rations et plats (processus de Mme SOULAMA, 08/11/2026), base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const docRef = (chemin) => ({ path: chemin, get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }) });
const collectionRef = (nom) => ({
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }),
  where: (champ, op, v) => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && (op === "in" ? v.includes(base.get(k)[champ]) : base.get(k)[champ] === v))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }),
});
const requeteVide = { get: async () => ({ docs: [] }) };
requeteVide.where = () => requeteVide;
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({ doc: docRef, collection: (nom) => ({ ...collectionRef(nom), where: (c, o, v) => (o === "==" || o === "in" ? { ...collectionRef(nom).where(c, o, v), where: () => requeteVide } : requeteVide) }),
  getAll: async (...refs) => Promise.all(refs.map((r) => r.get())) }), FieldValue: {} }));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));

const { COMMANDES_CAISSE } = await import("./caisse.js");
const req = (data, c = "SUP") => ({ auth: { uid: "sup", nom: "SUP", token: { actif: true, c } }, data });

beforeEach(() => {
  base.clear();
  base.set("pointage_jours/2026-11-08_u:a", { date: "2026-11-08", cle: "u:a", nom: "A", site: "Tongon", situation: "en_fonction_camion", etat: "validee", photo: { url: "x" } });
  base.set("pointage_jours/2026-11-08_n:b", { date: "2026-11-08", cle: "n:b", nom: "B", site: "Tongon", situation: "repos", etat: "declaree" });
  base.set("pointage_jours/2026-11-07_u:a", { date: "2026-11-07", cle: "u:a", nom: "A", site: "Tongon", situation: "repos", etat: "validee" });
  base.set("rations_droits/2026-11-07_u:a", { date: "2026-11-07", cle: "u:a", demande: "rat-1", libere: false });
  base.set("demandes/rat-1", { statut: "attente" });
});

describe("Caisse : pointages pour les rations et plats", () => {
  it("renvoie les journées des dates demandées sans photo ni clé, et les journées déjà dans un lot actif", async () => {
    const r = await COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-08", "2026-11-07"] }));
    expect(r.jours).toHaveLength(3);
    expect(r.jours[0]).not.toHaveProperty("photo");
    expect(r.jours[0]).not.toHaveProperty("cle");
    expect(r.engages).toEqual(["2026-11-07|A"]);
  });
  it("un lot rejeté libère la journée ; réservé aux membres de la Caisse", async () => {
    base.set("demandes/rat-1", { statut: "refuse" });
    expect((await COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-07"] }))).engages).toEqual([]);
    await expect(COMMANDES_CAISSE.presencesNourriture(req({ dates: ["2026-11-07"] }, "INCONNU"))).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("Carburant : « Le compteur ne fonctionne pas » réservé (16/12/2026)", () => {
  const reqNom = (nom, data) => ({ auth: { uid: "x", nom, token: { actif: true, c: "SUP" } }, data });
  it("le formulaire sait si la personne y a droit", async () => {
    expect((await COMMANDES_CAISSE.relevesCarburant(reqNom("TRAORE NAMORY", { camions: [] }))).horsServicePermis).toBe(true);
    expect((await COMMANDES_CAISSE.relevesCarburant(reqNom("NAMORY TRAORE", { camions: [] }))).horsServicePermis).toBe(true);
    expect((await COMMANDES_CAISSE.relevesCarburant(reqNom("KONE IBRAHIMA", { camions: [] }))).horsServicePermis).toBe(false);
  });
  it("une demande d'un chauffeur avec le compteur hors service est refusée", async () => {
    const v = { type: "carburant", camions: ["H42179"], releves: [{ engin: "H42179", horsService: true }] };
    await expect(COMMANDES_CAISSE.creerDemande(reqNom("KONE IBRAHIMA", { v }))).rejects.toThrow(/réservé/);
  });
  it("motos dont le compteur est signalé hors service : permis à tous, case cochée d'office", async () => {
    const { compteurHsPermis } = await import("./caisse.js");
    expect(compteurHsPermis({ nom: "KONE IBRAHIMA" }, "G01AB202601131")).toBe(true);
    expect(compteurHsPermis({ nom: "KONE IBRAHIMA" }, "g01ab 202601130")).toBe(true);
    expect(compteurHsPermis({ nom: "KONE IBRAHIMA" }, "H42179")).toBe(false);
    const r = await COMMANDES_CAISSE.relevesCarburant(reqNom("KONE IBRAHIMA", { camions: ["G01AB202601131", "H42179"] }));
    expect(r.vehiculesHs).toEqual(["G01AB202601131"]);
    const v = { type: "carburant", camions: ["G01AB202601130"], releves: [{ engin: "G01AB202601130", horsService: true }] };
    const err = await COMMANDES_CAISSE.creerDemande(reqNom("KONE IBRAHIMA", { v })).then(() => null, (e) => e);
    expect(String(err?.message || "")).not.toMatch(/réservé/);
  });
});

describe("Pas de demande de paiement sans pointage du jour (26/12/2026)", () => {
  const reqU = (uid, nom, c, data) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
  const v = { type: "autre", site: "Tongon", date: "2026-11-08", lignes: [{ lib: "Test", montant: 1000 }] };
  it("refusée si la personne n'a pas pointé ; acceptée au contrôle une fois pointée ; la Direction passe", async () => {
    vi.setSystemTime(new Date("2026-11-08T10:00:00Z"));
    base.set("pointage_config/config", { actif: true });
    await expect(COMMANDES_CAISSE.creerDemande(reqU("z", "OUATTARA MOUSSA", "SUP", { v }))).rejects.toThrow(/pas pointé aujourd'hui/);
    const err = await COMMANDES_CAISSE.creerDemande(reqU("a", "A", "SUP", { v })).then(() => null, (e) => e);
    expect(String(err?.message || "")).not.toMatch(/pas pointé/);
    const errDg = await COMMANDES_CAISSE.creerDemande(reqU("z", "OUATTARA MOUSSA", "DG", { v })).then(() => null, (e) => e);
    expect(String(errDg?.message || "")).not.toMatch(/pas pointé/);
    // Mme TANO (31/12/2026) : ses demandes passent même sans pointage (arrêt maladie, hors du bureau)
    const errTano = await COMMANDES_CAISSE.creerDemande(reqU("t", "TANO AXELLE MARIE-ANDREE", "RAF", { v })).then(() => null, (e) => e);
    expect(String(errTano?.message || "")).not.toMatch(/pas pointé/);
    base.delete("pointage_config/config");
    vi.useRealTimers();
  });
});
