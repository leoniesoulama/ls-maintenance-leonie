// Mode d'emploi (16/12/2026) : journal, questions de la Direction, synthèse du jour (base simulée).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let compteur = 0;
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...new Set([...(r[k] || []), ...v.__union])] : v;
  return r;
};
const ecrire = (chemin, d, fusion) => base.set(chemin, fusion ? union(base.get(chemin), d) : union({}, d));
const snap = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop(), ref: docRef(chemin) });
const docRef = (chemin) => ({ path: chemin, id: chemin.split("/").pop(), get: async () => snap(chemin),
  set: async (d, o) => ecrire(chemin, d, o?.merge), delete: async () => { base.delete(chemin); } });
const dans = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && k.split("/").length === 2);
const requete = (nom, f, lim = 1e9) => ({
  where: (c, o, v) => requete(nom, [...f, [c, o, v]], lim), limit: (n) => requete(nom, f, n),
  get: async () => ({ docs: dans(nom).filter((k) => f.every(([c, o, v]) => { const x = base.get(k)[c]; return o === ">=" ? x >= v : o === "<" ? x < v : x === v; })).slice(0, lim).map(snap) }),
});
const db = {
  doc: docRef,
  collection: (nom) => ({ ...requete(nom, []), doc: (id) => docRef(`${nom}/${id || `auto${++compteur}`}`),
    add: async (d) => { const r = docRef(`${nom}/auto${++compteur}`); await r.set(d); return r; } }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }) } }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const { COMMANDES_AIDE: A, tournerSyntheseAide } = await import("./aide.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => { base.clear(); compteur = 0; });

describe("mode d'emploi côté serveur", () => {
  it("journal sans nom ; la gestion voit les recherches sans réponse, les autres seulement les populaires", async () => {
    await A.noterAide(req("u1", { sorte: "recherche", texte: "prime de noel", nb: 0, module: "rh" }));
    await A.noterAide(req("u2", { sorte: "consultee", question: "pointer-matin" }));
    await A.noterAide(req("u2", { sorte: "recherche", texte: "x" })); // trop court : ignoré
    expect(dans("aide_journal")).toHaveLength(2);
    expect(JSON.stringify([...base.values()])).not.toContain("U1");
    const dg = await A.lireAide(req("dg", {}, "DG"));
    expect(dg.gestion).toBe(true);
    expect(dg.sansReponse[0].texte).toBe("prime de noel");
    const autre = await A.lireAide(req("u1", {}));
    expect(autre.gestion).toBe(false);
    expect(autre.sansReponse).toBeUndefined();
  });
  it("la Direction écrit une réponse : la recherche d'origine sort de la liste ; un agent ne peut pas écrire", async () => {
    await A.noterAide(req("u1", { sorte: "question", texte: "Comment avoir une attestation ?", module: "rh" }));
    await expect(A.enregistrerQuestionAide(req("u1", { q: "Comment avoir une attestation ?", etapes: "Demandez à la RH" }))).rejects.toThrow(/Direction/);
    const r = await A.enregistrerQuestionAide(req("dg", { q: "Comment avoir une attestation de travail ?", module: "rh", etapes: "Ouvrez RH\nDemandez à la RH", source: "Comment avoir une attestation ?" }, "DG"));
    const lu = await A.lireAide(req("u1", {}));
    expect(lu.questions.map((x) => x.id)).toEqual([r.id]);
    expect(lu.questions[0].etapes).toEqual(["Ouvrez RH", "Demandez à la RH"]);
    const dg = await A.lireAide(req("dg", {}, "DG"));
    expect(dg.sansReponse).toEqual([]);
    await A.retirerQuestionAide(req("dg", { id: r.id }, "DG"));
    expect((await A.lireAide(req("u1", {}))).questions).toEqual([]);
  });
  it("le responsable des paramètres gère aussi ; synthèse du jour et nettoyage des vieilles entrées", async () => {
    base.set("parametres_config/config", { gestionnaire: { uid: "resp", nom: "RESP" } });
    await A.ignorerRechercheAide(req("resp", { texte: "azerty" }));
    expect(base.get("aide_config/traitees").textes).toEqual(["azerty"]);
    const now = Date.UTC(2026, 11, 16);
    base.set("aide_journal/vieux", { sorte: "consultee", question: "q1", at: now - 200 * 86400000 });
    base.set("aide_journal/neuf", { sorte: "consultee", question: "q2", at: now - 86400000 });
    const s = await tournerSyntheseAide(now);
    expect(s.populaires).toEqual([{ question: "q2", nb: 1 }]);
    expect(s.supprimes).toBe(1);
    expect(base.get("aide_stats/synthese").calculeLe).toBe(now);
  });
});
