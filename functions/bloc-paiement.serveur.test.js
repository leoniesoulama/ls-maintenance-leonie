// Paiement d'un bloc (Mme SOULAMA, 14/12/2026 : « par bloc de paiement et par type de paiement »), base simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const lire = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() });
const docRef = (chemin) => ({ path: chemin, get: async () => lire(chemin), set: async (v, o) => { base.set(chemin, o?.merge ? { ...(base.get(chemin) || {}), ...v } : v); } });
let auto = 0;
const appliquer = (chemin, v, o) => {
  const avant = base.get(chemin) || {};
  const n = o?.merge ? { ...avant } : {};
  for (const [k, x] of Object.entries(v)) n[k] = x && x.__inc !== undefined ? (Number(avant[k]) || 0) + x.__inc : x;
  base.set(chemin, n);
};
const collectionRef = (nom) => ({
  doc: (id) => docRef(`${nom}/${id || `auto${++auto}`}`),
  orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }) }),
});
const runTransaction = async (fn) => fn({ get: async (r) => lire(r.path), set: (r, v, o) => appliquer(r.path, v, o) });
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => ({ doc: docRef, collection: collectionRef, runTransaction }),
  FieldValue: { increment: (n) => ({ __inc: n }), serverTimestamp: () => "maintenant", delete: () => null },
}));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("./code-personnel.js", () => ({
  verifierCodePersonnel: async (uid, code) => { if (code !== "1234") { const e = new Error("Code incorrect."); e.code = "permission-denied"; throw e; } },
  definirCodePersonnel: async () => ({}),
}));

const avis = [];
vi.mock("./financier.js", () => ({ prevenirRoles: async (roles, m) => { avis.push({ roles, m }); return 1; } }));

const { COMMANDES_CAISSE } = await import("./caisse.js");
const req = (data) => ({ auth: { uid: "caisse", nom: "ZIGRE", token: { actif: true, c: "CAISSE" } }, data });
const W = "Mobile money (Wave)";
const demande = (id, x = {}) => ({ num: `LS-2612-${id}`, statut: "valide", type: "carburant", typeNom: "Carburant", service: "Administration", mode: W,
  benef: "STATION", wave: "0707000000", montant: 10000, frais: 100, total: 10100, circuit: [], histo: [], ...x });

beforeEach(() => {
  base.clear();
  base.set("utilisateurs/caisse", { payeur: true, roleCaisse: "CAISSE" });
  base.set("caisse_solde/actuel", { montant: 100000 });
  base.set("demandes/a", demande("001"));
  base.set("demandes/b", demande("002"));
  base.set("demandes/c", demande("003", { mode: "Espèces" }));
});

describe("paiement d'un bloc", () => {
  it("paie chaque demande du type du bloc, avec le n° du bloc ; les autres sont refusées sans bloquer", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b", "c"], type: "wave", code: "1234", ref: "Envoi groupé" }));
    expect(r.num).toMatch(/^BP-\d{4}-001$/);
    expect(r.payees.map((p) => p.num)).toEqual(["LS-2612-001", "LS-2612-002"]);
    expect(r.erreurs).toEqual([expect.objectContaining({ num: "LS-2612-003", message: expect.stringMatching(/pas dans ce bloc/) })]);
    expect(base.get("demandes/a").paiement).toMatchObject({ bloc: r.num, ref: "Envoi groupé" });
    expect(base.get("demandes/c").paiement).toBeUndefined();
    expect(base.get("caisse_solde/actuel").montant).toBe(100000 - 20200);
    expect(base.get(`blocs_paiement/${r.num}`)).toMatchObject({ statut: "partiel", total: 20200, type: "wave", sansJustificatif: false });
    expect((await COMMANDES_CAISSE.listerBlocsPaiement(req({}))).blocs).toHaveLength(1);
  });
  it("code faux, solde Wave insuffisant ou compte non habilité : rien n'est payé", async () => {
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a"], type: "wave", code: "0000" }))).rejects.toThrow(/Code/);
    base.set("caisse_solde/actuel", { montant: 15000 });
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b"], type: "wave", code: "1234" }))).rejects.toThrow(/Solde Wave insuffisant/);
    base.set("utilisateurs/caisse", { payeur: false, roleCaisse: "CAISSE" });
    await expect(COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a"], type: "wave", code: "1234" }))).rejects.toMatchObject({ code: "permission-denied" });
    expect(base.get("demandes/a").paiement).toBeUndefined();
  });
});

// v603 (Mme KONE, 28/12/2026) : argent déjà parti sur le numéro de la demande, autre que le numéro confirmé
describe("paiement déjà envoyé sur le numéro de la demande", () => {
  const ration = () => demande("009", { type: "ration", typeNom: "Ration", service: "Opération", benef: "Chaque personne", wave: "",
    lignes: [{ date: "2026-12-26", benef: "KONE AMADOU", wave: "0505050505", montant: 5000 }], montant: 5000, frais: 50, total: 5050 });
  beforeEach(() => {
    avis.length = 0;
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE AMADOU", categorie: "CONDUITE POIDS LOURDS", wave: "0707070707", waveConfirme: { at: 1, par: {} } }] });
    base.set("demandes/r", ration());
  });
  it("sans la case : refusé ; avec la case et un motif : payé une fois, trace gardée, Direction prévenue", async () => {
    await expect(COMMANDES_CAISSE.payerDemande(req({ id: "r", code: "1234", envoye: true }))).rejects.toThrow(/déjà parti sur le numéro de la demande/);
    await expect(COMMANDES_CAISSE.payerDemande(req({ id: "r", code: "1234", envoye: true, dejaEnvoye: true, motifDejaEnvoye: "x" }))).rejects.toThrow(/4 caractères/);
    expect(base.get("demandes/r").paiement).toBeUndefined();
    const r = await COMMANDES_CAISSE.payerDemande(req({ id: "r", code: "1234", envoye: true, dejaEnvoye: true, motifDejaEnvoye: "envoyé avant la confirmation" }));
    expect(r).not.toHaveProperty("horsConfirme");
    const d = base.get("demandes/r");
    expect(d.paiement.horsConfirme).toMatchObject({ motif: "envoyé avant la confirmation", lignes: [{ nom: "KONE AMADOU", wave: "0505050505", confirme: "0707070707" }] });
    expect(d.lignes[0].wave).toBe("0505050505");
    expect(base.get("caisse_solde/actuel").montant).toBe(100000 - 5050);
    expect(avis).toEqual([expect.objectContaining({ roles: ["DG"] })]);
    await expect(COMMANDES_CAISSE.payerDemande(req({ id: "r", code: "1234", envoye: true, dejaEnvoye: true, motifDejaEnvoye: "deuxième fois" }))).rejects.toThrow();
    expect(base.get("caisse_solde/actuel").montant).toBe(100000 - 5050);
  });
  it("jamais dans un bloc", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["r"], type: "wave", code: "1234", dejaEnvoye: true, motifDejaEnvoye: "envoyé avant" }));
    expect(r.payees).toEqual([]);
    expect(base.get("demandes/r").paiement).toBeUndefined();
  });
});

// v637 (Mme SOULAMA, 01/01/2027) : la Direction paie elle-même quand la caisse n'est pas disponible
describe("paiement par la Direction", () => {
  const dg = (data, t = {}) => ({ auth: { uid: "dg", nom: "SOULAMA LEONIE", token: { actif: true, c: "DG", ...t } }, data });
  it("un bloc et une demande, avec son code, sans habilitation à cocher ; jamais le compte support", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(dg({ ids: ["a"], type: "wave", code: "1234" }));
    expect(r.payees.map((p) => p.num)).toEqual(["LS-2612-001"]);
    expect(base.get("demandes/a").paiement).toMatchObject({ bloc: r.num });
    await COMMANDES_CAISSE.payerDemande(dg({ id: "c", mode: "Espèces", code: "1234" }));
    expect(base.get("demandes/c").paiement).toBeTruthy();
    await expect(COMMANDES_CAISSE.payerBlocDemandes(dg({ ids: ["b"], type: "wave", code: "0000" }))).rejects.toThrow(/Code/);
    await expect(COMMANDES_CAISSE.payerBlocDemandes(dg({ ids: ["b"], type: "wave", code: "1234" }, { t: true }))).rejects.toMatchObject({ code: "permission-denied" });
    expect(base.get("demandes/b").paiement).toBeUndefined();
  });
});

// v638 (Mme SOULAMA, 01/01/2027) : frais Wave corrigés, acomptes avec leurs frais, validation de la Direction avant les autres
describe("v638 : frais Wave réels et validation de la Direction", () => {
  beforeEach(() => {
    base.set("caisse_solde/actuel", { montant: 2000000 });
    base.set("demandes/p", demande("1031", { type: "autre", typeNom: "Autre", montant: 750000, frais: 7500, total: 757500 }));
  });
  it("paiement avec les frais du reçu Wave : 755 000 F sortent, pas 757 500 F", async () => {
    await COMMANDES_CAISSE.payerDemande(req({ id: "p", code: "1234", fraisReels: 5000 }));
    expect(base.get("demandes/p")).toMatchObject({ frais: 5000, total: 755000 });
    expect(base.get("caisse_solde/actuel").montant).toBe(2000000 - 755000);
  });
  it("correction des frais avant le paiement, puis acompte avec ses frais", async () => {
    await COMMANDES_CAISSE.ajusterFraisDemande(req({ id: "p", frais: 5000 }));
    expect(base.get("demandes/p")).toMatchObject({ frais: 5000, total: 755000 });
    base.set("demandes/q", demande("1500", { type: "autre", montant: 1500000, frais: 15000, total: 1515000 }));
    await COMMANDES_CAISSE.payerAcompteDemande(req({ id: "q", code: "1234", montant: 750000, frais: 5000 }));
    expect(base.get("caisse_solde/actuel").montant).toBe(2000000 - 755000);
    expect(base.get("demandes/q").acomptes[0]).toMatchObject({ montant: 750000, frais: 5000 });
  });
  it("la Direction envoie au paiement une demande qui attend d'autres valideurs", async () => {
    base.set("demandes/v", demande("020", { statut: "attente", etape: 0, fournisseur: "Wave",
      circuit: [{ label: "RAF", roles: ["RAF"], strict: true, fait: null }, { label: "Validation finale", roles: ["DG"], finale: true, strict: true, fait: null }] }));
    const dg = { auth: { uid: "dg", nom: "SOULAMA LEONIE", token: { actif: true, c: "DG" } }, data: { id: "v", mode: "paiement" } };
    await COMMANDES_CAISSE.validerDirectionDemande(dg);
    expect(base.get("demandes/v").statut).toBe("valide");
    expect(base.get("demandes/v").circuit[0].fait).toMatchObject({ parDirection: true, aLaPlaceDe: "RAF" });
    await expect(COMMANDES_CAISSE.validerDirectionDemande(req({ id: "v", mode: "paiement" }))).rejects.toThrow();
  });
});

// v639 (Mme SOULAMA, 01/01/2027) : payer le bloc et joindre le justificatif du paiement de masse sur la même page
describe("v639 : justificatif du paiement de masse", () => {
  const f = (n, pdf) => ({ id: n, path: `photos/caisse/${n}.${pdf ? "pdf" : "jpg"}`, url: `https://firebasestorage.googleapis.com/${n}`, ...(pdf ? { pdf: true, nom: "rapport-wave.pdf" } : {}) });
  it("au paiement : le premier fichier = reçu de chaque demande, les autres ajoutés ; gardés sur le bloc", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b"], type: "wave", code: "1234", photos: [f("rapport", true), f("capture")] }));
    expect(base.get("demandes/a").paiement.photo).toMatchObject({ path: "photos/caisse/rapport.pdf", pdf: true });
    expect(base.get("demandes/a").recusPaiement).toEqual([expect.objectContaining({ note: `Justificatif du bloc ${r.num}` })]);
    expect(base.get(`blocs_paiement/${r.num}`).photos).toHaveLength(2);
  });
  it("après coup : joint à chaque demande payée du bloc", async () => {
    const r = await COMMANDES_CAISSE.payerBlocDemandes(req({ ids: ["a", "b"], type: "wave", code: "1234" }));
    await expect(COMMANDES_CAISSE.joindreJustificatifBloc(req({ num: r.num, photos: [] }))).rejects.toThrow(/au moins un fichier/);
    const j = await COMMANDES_CAISSE.joindreJustificatifBloc(req({ num: r.num, photos: [f("tard", true)] }));
    expect([j.fichiers, j.erreurs.length]).toEqual([1, 0]);
    expect(base.get("demandes/b").recusPaiement.at(-1)).toMatchObject({ note: `Justificatif du bloc ${r.num}` });
    expect(base.get(`blocs_paiement/${r.num}`).photo).toMatchObject({ path: "photos/caisse/tard.pdf" });
  });
});

// Mme SOULAMA, 01/01/2027 : anciennes rations / transports saisis sous une autre nature, réglés d'un coup
describe("dispense de justificatif en groupe", () => {
  it("chaque demande qui parle de ration ou de transport est réglée avec son motif ; une vidange est refusée sans bloquer", async () => {
    const payee = { statut: "valide", paiement: { at: 1, mode: W }, type: "admin", typeNom: "Administratif" };
    base.set("demandes/r1", demande("101", { ...payee, objet: "Ration du jour" }));
    base.set("demandes/r2", demande("102", { ...payee, objet: "Remboursement de transport et ration du jour" }));
    base.set("demandes/v", demande("103", { ...payee, type: "autre", objet: "Demande de la vidange" }));
    const r = await COMMANDES_CAISSE.dispenserJustificatifsGroupe(req({ ids: ["r1", "r2", "v"] }));
    expect(r.faites).toEqual(["LS-2612-101", "LS-2612-102"]);
    expect(r.erreurs).toEqual([expect.objectContaining({ id: "v" })]);
    expect(base.get("demandes/r1")).toMatchObject({ etat: "justifiee", dispenseJustificatif: { motif: "Ration" } });
    expect(base.get("demandes/r2").dispenseJustificatif.motif).toBe("Ration et transport");
    expect(base.get("demandes/v").dispenseJustificatif).toBeUndefined();
  });
});
