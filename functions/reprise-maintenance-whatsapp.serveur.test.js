// Reprise de l'historique du groupe WhatsApp de la Maintenance (27/12/2026), base simulée en mémoire. Noms fictifs.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({ path: chemin, id: chemin.split("/").pop(), get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }) });
const ops = { ">=": (a, b) => a >= b, "==": (a, b) => a === b };
const docsDe = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && !k.slice(nom.length + 1).includes("/"));
const collectionRef = (nom) => ({
  doc: (id) => docRef(`${nom}/${id || `auto${++n}`}`),
  add: async (d) => base.set(`${nom}/auto${++n}`, d),
  get: async () => ({ docs: docsDe(nom).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }),
  where: (champ, op, v) => ({ get: async () => ({ docs: docsDe(nom).filter((k) => ops[op](base.get(k)[champ], v)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }),
});
const batch = () => { const w = []; return { set: (r, d) => w.push([r.path, d]), commit: async () => w.forEach(([p, d]) => base.set(p, d)) }; };
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => ({ doc: docRef, collection: collectionRef, batch, getAll: async (...refs) => Promise.all(refs.map((r) => r.get())) }),
  FieldValue: { arrayUnion: (...v) => ({ __union: v }) },
}));

const { COMMANDES_REPRISE_MAINTENANCE, definirRepriseMaintenance } = await import("./reprise-maintenance-whatsapp.js");
const appel = (token, data) => COMMANDES_REPRISE_MAINTENANCE.importerMaintenanceWhatsApp({ auth: { uid: "dg", nom: "DIRECTION", token: { actif: true, ...token } }, data });
const rap = (x) => ({ sorte: "reparation", date: "2026-10-10", message: "2026-10-10T18:00", plaque: "AA078JV01", site: "Tongon", travaux: "Remplacement", intervenants: ["KOFFI ALAIN"], ...x });

beforeEach(() => {
  base.clear();
  base.set("caisse_config/personnel", { personnel: [{ nom: "KOFFI ALAIN", categorie: "MAINTENANCE", poste: "MECANICIEN" }] });
  base.set("entries/deja", { type: "reparation", camion: "441WWCI01", ts: "2026-10-11T08:00:00.000Z", maintenancier: "KOFFI ALAIN" });
  definirRepriseMaintenance({ rapports: [rap({ id: "a1" }), rap({ id: "a2", date: "2026-10-11", message: "2026-10-11T18:00", plaque: "441WWCI01" })] });
});

describe("importerMaintenanceWhatsApp", () => {
  it("réservé à la Direction", async () => {
    await expect(appel({ c: "TECH" }, {})).rejects.toThrow(/Direction/);
  });
  it("l'aperçu n'écrit rien ; l'import écrit une fois, sans doublon", async () => {
    const avant = base.size;
    const a = await appel({ c: "DG" }, {});
    expect(a).toMatchObject({ ecrit: false, aEcrire: 1, ignorees: { dejaDansAppli: 1, dejaImportees: 0 } });
    expect(base.size).toBe(avant);
    const r = await appel({ c: "DG" }, { mode: "importer" });
    expect(r.ecrits).toBe(1);
    const doc = [...base.entries()].find(([k]) => k.startsWith("entries/wa-mnt-"))?.[1];
    expect(doc).toMatchObject({ reprise: "whatsapp", statut: "termine", type: "reparation", reparateurs: ["KOFFI ALAIN"], maintenancier: "Reprise WhatsApp" });
    expect(doc.id).toBeUndefined();
    expect([...base.values()].some((d) => d.action === "Historique repris du groupe WhatsApp de la Maintenance")).toBe(true);
    const encore = await appel({ t: true }, { mode: "importer" });
    expect(encore.ecrits).toBe(0);
    expect(encore.ignorees.dejaImportees).toBe(1);
  });
});
