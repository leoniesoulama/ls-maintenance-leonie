// Gestion des chauffeurs (29/12/2026), base Firestore simulée en mémoire (même banc que remplacements.serveur.test.js).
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
  orderBy: () => ({ limit: () => collectionRef(nom) }),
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

const demandes = [];
vi.mock("./caisse.js", () => ({ creerDemandeAvec: async (u, data) => { demandes.push({ u, data }); return { id: `d${demandes.length}`, num: `LS-2612-90${demandes.length}` }; } }));
vi.mock("./rations.js", () => ({ lireAnnuaireWaves: async () => ({ confirmes: new Map([["ALI KONE", "0709090909"]]) }) }));
vi.mock("./rotations.js", () => ({ lireTrajets: async () => [], lireProlongations: async () => [] }));
const entrees = [];
vi.mock("./planning-entrees.js", () => ({ sortieDepuisOps: async () => true, realiserEntree: async (u, x) => { entrees.push(x); } }));
vi.mock("./journal-notifications.js", () => ({ journaliser: async () => {} }));
const { COMMANDES_GESTION_CHAUFFEURS: C, tournerAlertesChauffeurs } = await import("./gestion-chauffeurs.js");
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 29, 9, 0)));
  base.clear(); envoyes.length = 0; demandes.length = 0; entrees.length = 0;
  base.set("ops_config/config", { superviseurs: [{ uid: "sup", nom: "SEKA", sites: ["Tongon"] }], coordinateurs: [{ uid: "coord", nom: "TRAORE" }] });
  base.set("pointage_config/config", { rhUids: ["rh"] });
  base.set("caisse_config/personnel", { personnel: [
    { nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD", site: "Tongon" }, { nom: "BAMBA SEKOU", poste: "CHAUFFEUR POIDS LOURD" },
    { nom: "DIOMANDE AWA", poste: "COMPTABLE", categorie: "ADMINISTRATION" },
  ] });
  base.set("utilisateurs/caisse", { nom: "KONE TILOKENI", roleCaisse: "CAISSE", payeur: true, actif: true });
  base.set("utilisateurs/ali", { nom: "ALI KONE", actif: true });
  base.set("utilisateurs/awa", { nom: "DIOMANDE AWA", actif: true });
  for (const uid of ["sup", "coord", "rh", "ali", "awa"]) base.set(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  base.set("ops_affectations/P_KONE_ALI", { type: "personne", statut: "actif", nom: "KONE ALI", cle: "P_KONE_ALI", contexte: "Tongon" });
  base.set("pointage_jours/a", { date: "2026-12-28", nom: "KONE ALI", cle: "n:KONE ALI", site: "Tongon", etat: "validee", situation: "en_fonction_camion", service: "jour", details: { vehicule: "AA-1" } });
  base.set("pointage_jours/b", { date: "2026-12-28", nom: "BAMBA SEKOU", cle: "n:BAMBA SEKOU", site: "Fonondara/Boundiali", etat: "validee", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "AA-2" } });
});

describe("Gestion des chauffeurs (serveur)", () => {
  it("retrait d'urgence : transport « Départ en repos » transmis à la Caisse, numéro Wave confirmé, sortie du site, notifications", async () => {
    const v = { nom: "KONE ALI", site: "Tongon", motif: "Maladie ou accident", trajet: "Tongon → Korhogo", montant: "5000", wave: "0701010101" };
    await expect(C.retirerChauffeurUrgence(req("inconnu", v, null))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.retirerChauffeurUrgence(req("sup", v));
    expect(r).toMatchObject({ ok: true, num: "LS-2612-901", sortieOps: true });
    expect(demandes[0].data.urgence).toBe(true);
    expect(demandes[0].data.v.groupe[0]).toMatchObject({ sens: "repos", wave: "0709090909", montant: 5000 });
    expect(demandes[0].data.v.executant).toBe("caisse");
    expect(base.get("ops_affectations/P_KONE_ALI").statut).toBe("clos");
    expect(envoyes.map((e) => e.tokens).flat()).toEqual(expect.arrayContaining(["jeton-coord", "jeton-rh", "jeton-ali"]));
  });

  it("échange camions et jour / nuit : attributions, proposé au pointage", async () => {
    await expect(C.echangerChauffeurs(req("sup", { a: "KONE ALI", b: "BAMBA SEKOU", champs: [], date: "2026-12-29", motif: "Client" }))).rejects.toThrow(/Choisir ce qu/);
    const r = await C.echangerChauffeurs(req("sup", { a: "KONE ALI", b: "BAMBA SEKOU", champs: ["camion", "service", "site"], date: "2026-12-29", motif: "Besoin du client" }));
    expect(r.resume).toMatch(/AA-1 ⇄ AA-2/);
    expect(base.get("chauffeurs_attributions/ALI_KONE")).toMatchObject({ camion: "AA-2", service: "nuit", avec: "BAMBA SEKOU" });
    expect(entrees.map((e) => `${e.nom}>${e.site}`)).toEqual(["KONE ALI>Fonondara/Boundiali", "BAMBA SEKOU>Tongon"]);
    const p = await C.monPosteChauffeur(req("ali", { nom: "KONE ALI", cle: "n:KONE ALI" }, null));
    expect(p.attribue).toMatchObject({ camion: "AA-2", service: "nuit" });
  });

  it("rappel d'un chauffeur en repos : transport « Départ sur site », départ aujourd'hui ou demain", async () => {
    const v = { nom: "BAMBA SEKOU", site: "Tongon", date: "2026-12-31", trajet: "Abidjan → Tongon", montant: 15000, wave: "0702020202", motif: "Camion sans chauffeur" };
    await expect(C.rappelerChauffeur(req("sup", v))).rejects.toThrow(/24 heures/);
    const r = await C.rappelerChauffeur(req("sup", { ...v, date: "2026-12-30" }));
    expect(r.num).toBe("LS-2612-901");
    expect(demandes[0].data.v.groupe[0].sens).toBe("remontee");
  });

  it("alertes RH une fois par cas, bilan des 22 jours le lundi", async () => {
    base.set("pointage_jours/c1", { date: "2026-12-28", nom: "BAMBA SEKOU", site: "Tongon", etat: "validee", situation: "sans_camion" });
    base.set("pointage_jours/c2", { date: "2026-12-29", nom: "BAMBA SEKOU", site: "Tongon", etat: "declaree", situation: "sans_camion" });
    base.set("pointage_jours/h", { date: "2026-12-15", nom: "KONE ALI", site: "Tongon", etat: "validee", situation: "en_fonction_camion" });
    base.delete("pointage_jours/a");
    const r = await tournerAlertesChauffeurs(Date.now());
    expect(r).toMatchObject({ horsSite: 1, sansCamion: 1, bilan: 0 });
    expect(envoyes.map((e) => e.tokens).flat()).toEqual(["jeton-rh", "jeton-rh"]);
    envoyes.length = 0;
    expect(await tournerAlertesChauffeurs(Date.now() + 3600e3)).toMatchObject({ rien: true });
    // Lundi 04/01/2027 : bilan de décembre ; administratif, superviseurs et Direction
    vi.setSystemTime(new Date(Date.UTC(2027, 0, 4, 9, 0)));
    const b = await tournerAlertesChauffeurs(Date.now());
    expect(b.bilan).toBe(2);
    expect(envoyes.map((e) => e.tokens).flat()).toEqual(expect.arrayContaining(["jeton-sup", "jeton-coord", "jeton-awa"]));
  });
});
