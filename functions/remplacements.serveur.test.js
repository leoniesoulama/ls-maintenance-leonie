// Remplacements (15/12/2026), base Firestore simulée en mémoire (même banc que pointage.serveur.test.js).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → données
const envoyes = [];
const fusion = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    // Chemin pointé (« soir.compteurFin ») : comme Firestore, met à jour le champ imbriqué
    if (k.includes(".")) { const [a, c] = k.split("."); r[a] = { ...(r[a] || {}), [c]: v }; continue; }
    if (v === "__suppr") { delete r[k]; continue; }
    r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
  }
  return r;
};
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }),
  set: async (d, o) => { base.set(chemin, o?.merge ? fusion(base.get(chemin), d) : fusion({}, d)); },
  update: async (d) => { base.set(chemin, fusion(base.get(chemin), d)); },
  delete: async () => { base.delete(chemin); },
});
let auto = 0;
const passe = (d, [champ, op, v]) => (op === "array-contains" ? (d[champ] || []).includes(v) : op === ">=" ? d[champ] >= v : op === "<=" ? d[champ] <= v : op === "==" ? d[champ] === v : v.includes(d[champ]));
// Requête simulée, filtres enchaînables (where().where().get())
const requete = (nom, filtres) => ({
  where: (champ, op, v) => requete(nom, [...filtres, [champ, op, v]]),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && filtres.every((f) => passe(base.get(k), f)))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
});
const collectionRef = (nom) => ({
  doc: (x) => docRef(`${nom}/${x || `auto${++auto}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  where: (champ, op, valeurs) => requete(nom, [[champ, op, valeurs]]),
});
const db = { doc: docRef, collection: collectionRef, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => r.set(d, o), update: (r, d) => r.update(d) }) };
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), delete: () => "__suppr" },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
const { COMMANDES_REMPLACEMENTS: C } = await import("./remplacements.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 15, 12, 0)));
  base.clear(); envoyes.length = 0;
  base.set("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SEKA", sites: ["Tongon"] }], coordinateurs: [{ uid: "coord", nom: "TRAORE" }] });
  base.set("caisse_config/personnel", { personnel: [
    { nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD", site: "Tongon" }, { nom: "DIALLO SEYDOU", poste: "CHAUFFEUR POIDS LOURD", telephone: "0701020304" },
    { nom: "TRAORE BAKARY", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "SANGARE MOUSSA", poste: "OPERATEUR DE PELLE" },
  ] });
  base.set("utilisateurs/diallo", { nom: "SEYDOU DIALLO", actif: true });
  for (const uid of ["sup", "coord", "diallo"]) base.set(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  base.set("pointage_jours/2026-12-14_n:traore", { date: "2026-12-14", nom: "TRAORE BAKARY", site: "Tongon", etat: "validee", situation: "en_fonction_camion" });
  base.set("demandes/d1", { type: "transport", num: "LS-2612-001" });
});

describe("Remplacements (serveur)", () => {
  it("candidats de la même famille, les moins sollicités d'abord ; désignation, notification, transport à compléter puis lié", async () => {
    await expect(C.candidatsRemplacement(req("chauf", { nom: "KONE ALI" }, null))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.candidatsRemplacement(req("sup", { nom: "KONE ALI" }));
    expect(r.famille).toBe("chauffeur");
    expect(r.candidats.map((c) => c.nom)).toEqual(["DIALLO SEYDOU", "TRAORE BAKARY"]);
    await expect(C.designerRemplacant(req("sup", { remplace: "KONE ALI", remplacant: "SANGARE MOUSSA", site: "Tongon", dateDebut: "2026-12-16", motif: "Maladie" }))).rejects.toThrow(/chauffeur ne peut/);
    const d = await C.designerRemplacant(req("sup", { remplace: "KONE ALI", remplacant: "DIALLO SEYDOU", site: "Tongon", dateDebut: "2026-12-16", motif: "Maladie" }));
    expect(d.ligne).toMatchObject({ nom: "DIALLO SEYDOU", wave: "0701020304", sens: "remontee" });
    expect(base.get(`remplacements/${d.id}`)).toMatchObject({ statut: "transport_a_completer", site: "Tongon" });
    expect(envoyes.map((e) => e.tokens).flat()).toEqual(expect.arrayContaining(["jeton-coord", "jeton-diallo"]));
    await expect(C.designerRemplacant(req("sup", { remplace: "TRAORE BAKARY", remplacant: "DIALLO SEYDOU", site: "Tongon", dateDebut: "2026-12-16", motif: "Maladie" }))).rejects.toThrow(/remplace déjà/);
    const l = await C.listerRemplacements(req("coord", {}));
    expect(l.remplacements).toHaveLength(1);
    await C.lierTransportRemplacement(req("sup", { id: d.id, demandeId: "d1" }));
    expect(base.get(`remplacements/${d.id}`)).toMatchObject({ statut: "transport_demande", transport: { num: "LS-2612-001" } });
    await C.annulerRemplacement(req("sup", { id: d.id, motif: "Il est revenu" }));
    expect(base.get(`remplacements/${d.id}`).statut).toBe("annule");
  });
  it("« Pas de remplaçant » : enregistré sans transport, l'équipe prévenue", async () => {
    const d = await C.designerRemplacant(req("sup", { remplace: "KONE ALI", sansRemplacant: true, site: "Tongon", dateDebut: "2026-12-16", motif: "Fin de rotation (départ en repos)" }));
    expect(d).toMatchObject({ sansRemplacant: true, ligne: null });
    expect(base.get(`remplacements/${d.id}`)).toMatchObject({ statut: "sans_remplacant", remplacant: "", remplace: "KONE ALI", transport: null });
    expect(envoyes.map((e) => e.tokens).flat()).toEqual(expect.arrayContaining(["jeton-coord"]));
    await expect(C.lierTransportRemplacement(req("sup", { id: d.id, demandeId: "d1" }))).rejects.toThrow(/Pas de remplaçant/);
  });
});
