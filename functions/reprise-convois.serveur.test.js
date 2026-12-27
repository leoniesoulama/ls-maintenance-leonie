// Reprise des convois de Tongon d'après le groupe WhatsApp (27/12/2026), base simulée en mémoire. Noms fictifs.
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

const { COMMANDES_REPRISE_CONVOIS, definirRepriseWhatsApp } = await import("./reprise-convois.js");
const appel = (token, data) => COMMANDES_REPRISE_CONVOIS.importerConvoisWhatsApp({ auth: { uid: "dg", nom: "DIRECTION", token: { actif: true, ...token } }, data });

beforeEach(() => {
  base.clear();
  base.set("caisse_config/personnel", { personnel: [{ nom: "KOFFI ALAIN" }, { nom: "TRAORE BEMA" }] });
  base.set("ops_convois/CV-20261008-TONGON-01", { id: "CV-20261008-TONGON-01", contexte: "Tongon", date: "2026-10-08", statut: "arrive", vehicules: [{ immat: "441WWCI01" }] });
  definirRepriseWhatsApp({ site: "Tongon", nuits: [
    { date: "2026-10-07", rapports: [], bl: {}, vehicules: [{ plaque: "AA-078-JV-01", chauffeur: "KOFFI ALAIN", etat: "parti" }] },
    { date: "2026-10-08", rapports: [], bl: {}, vehicules: [{ plaque: "441-WW-CI-01", chauffeur: "TRAORE BEMA", etat: "parti" }, { plaque: "AA-078-JV-01", chauffeur: "KOFFI ALAIN", etat: "parti" }] },
  ] });
});

describe("importerConvoisWhatsApp", () => {
  it("réservé à la Direction", async () => {
    await expect(appel({ c: "RAF" }, {})).rejects.toThrow(/Direction/);
  });
  it("l'aperçu n'écrit rien ; l'import écrit une fois, sans doublon", async () => {
    const avant = base.size;
    const a = await appel({ c: "DG" }, {});
    expect(a).toMatchObject({ ecrit: false, convois: 2, lignes: 2 });
    expect(a.nuits[1].dejaDansAppli).toBe(1);
    expect(base.size).toBe(avant);
    const r = await appel({ c: "DG" }, { mode: "importer" });
    expect(r.ecrits).toBe(2);
    expect(base.get("ops_convois/WA-20261007-TONGON-01")).toMatchObject({ reprise: "whatsapp", statut: "arrive", vehicules: [{ immat: "AA-078-JV01", chauffeurNom: "KOFFI ALAIN" }] });
    expect(base.get("ops_convois/WA-20261008-TONGON-01").vehicules.map((l) => l.immat)).toEqual(["AA-078-JV01"]);
    expect([...base.values()].some((d) => d.action === "Convois de Tongon repris du groupe WhatsApp")).toBe(true);
    const encore = await appel({ t: true }, { mode: "importer" });
    expect(encore.ecrits).toBe(0);
    expect(encore.nuits.every((x) => x.dejaImporte)).toBe(true);
  });
});
