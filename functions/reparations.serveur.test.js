// « Réparé » et camions du jour (16/12/2026), base simulée (même banc que immobilisations.serveur.test.js).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) if (k.includes(".")) { const [x, y] = k.split("."); r[x] = union(r[x], { [y]: v }); } else r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v && typeof v === "object" && "__inc" in v ? (Number(r[k]) || 0) + v.__inc : v;
  return r;
};
const ecrire = (chemin, d, fusion) => {
  const ancien = base.get(chemin);
  base.set(chemin, { data: fusion ? union(ancien?.data, d) : union({}, d), v: (ancien?.v || 0) + 1 });
};
const snap = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin)?.data, id: chemin.split("/").pop(), ref: docRef(chemin) });
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => snap(chemin),
  set: async (d, o) => ecrire(chemin, d, o?.merge),
  update: async (d) => { if (!base.has(chemin)) throw new Error("absent"); ecrire(chemin, d, true); },
  delete: async () => { base.delete(chemin); },
  create: async (d) => { if (base.has(chemin)) throw Object.assign(new Error("already exists"), { code: 6 }); ecrire(chemin, d); },
});
const dansCollection = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && k.split("/").length === 2);
const collectionRef = (nom) => ({
  nom,
  doc: (id) => docRef(`${nom}/${id || `auto${++compteur}`}`),
  add: async (d) => { const r = docRef(`${nom}/auto${++compteur}`); await r.set(d); return r; },
  get: async () => ({ docs: dansCollection(nom).map(snap) }),
  where: (champ, op, val) => requete(nom, [[champ, op, val]]),
});
const requete = (nom, filtres) => {
  const docs = () => dansCollection(nom).filter((k) => filtres.every(([champ, op, val]) => {
    const x = base.get(k).data[champ];
    return op === "in" ? val.includes(x) : op === ">=" ? x != null && x >= val : op === ">" ? x != null && x > val : op === "<=" ? x != null && x <= val : x === val;
  })).map(snap);
  const q = { estRequete: true, docs, get: async () => { const d = docs(); return { docs: d, empty: !d.length, size: d.length }; },
    where: (c, o, v) => requete(nom, [...filtres, [c, o, v]]), limit: () => q };
  return q;
};
const db = {
  doc: docRef,
  collection: collectionRef,
  async runTransaction(fn) {
    for (let essai = 0; essai < 5; essai++) {
      const lus = new Map(); const ecritures = [];
      const tx = {
        get: async (r) => {
          if (r.estRequete) { const d = r.docs(); return { docs: d, empty: !d.length }; }
          if (r.nom && !r.path) { const d = dansCollection(r.nom).map(snap); return { docs: d, empty: !d.length }; }
          lus.set(r.path, base.get(r.path)?.v || 0); return snap(r.path);
        },
        create: (r, d) => { if (base.has(r.path)) throw new Error("existe déjà"); ecritures.push(() => ecrire(r.path, d)); },
        set: (r, d, o) => ecritures.push(() => ecrire(r.path, d, o?.merge)),
        update: (r, d) => ecritures.push(() => ecrire(r.path, d, true)),
        delete: (r) => ecritures.push(() => base.delete(r.path)),
      };
      const res = await fn(tx);
      await Promise.resolve();
      if ([...lus].every(([p, v]) => (base.get(p)?.v || 0) === v)) { ecritures.forEach((w) => w()); return res; }
    }
    throw new Error("Transaction abandonnée");
  },
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), increment: (n) => ({ __inc: n }) },
  Timestamp: { fromMillis: (ms) => ({ ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (o, f) => f }));
const { COMMANDES_REPARATIONS: C, tournerReparateursACompleter } = await import("./reparations.js");
const req = (uid, token = {}, data = {}) => ({ auth: { uid, nom: token.nom || uid, token: { actif: true, ...token } }, data });
const destinataires = () => envoyes.flatMap((m) => m.tokens.map((t) => t.replace("jeton-", "")));
const aujourd = new Date().toISOString().slice(0, 10);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/meca", { nom: "SAMBLE MOHAMED", roleMaintenance: "saisie" });
  ecrire("utilisateurs/chauffeur", { nom: "KONE ALI" });
  ecrire("utilisateurs/chauffeur2", { nom: "BAMBA ISSA" });
  ecrire("utilisateurs/sup", { nom: "OUATTARA IBRAHIMA", roleCaisse: "SUP" });
  for (const u of ["dg", "meca", "chauffeur", "chauffeur2", "sup"]) ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
  ecrire("ops_config/config", { superviseurs: [{ uid: "sup", nom: "OUATTARA IBRAHIMA", sites: ["Tongon"] }] });
  ecrire("mnt_parc/AA1", { cle: "AA1", immat: "AA-1", site: "Tongon", etat: "panne", motif: "Moteur", depuis: Date.now() - 86400000, episode: { id: "AA1_x", debut: Date.now() - 86400000, motifs: [] }, panneActive: "p1" });
  ecrire("entries/p1", { type: "panne", camion: "AA-1", site: "Tongon", statut: "en_cours", ts: new Date(Date.now() - 86400000).toISOString(), origine: "pointage",
    declarant: { uid: "chauffeur", nom: "KONE ALI" }, chauffeur_nom: "KONE ALI", description: "Moteur" });
});

describe("« Réparé » (serveur, 16/12/2026)", () => {
  it("réservé aux maintenanciers ; ce qui a été fait est obligatoire", async () => {
    await expect(C.declarerRepare(req("sup", { c: "SUP" }, { entreeId: "p1", note: "ok ok" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.declarerRepare(req("meca", { m: "saisie" }, { entreeId: "p1", note: "" }))).rejects.toThrow(/Indiquez/);
  });
  it("panne close, camion opérationnel, le chauffeur prévenu qu'il peut reprendre", async () => {
    const r = await C.declarerRepare(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1", note: "Démarreur changé" }));
    expect(r).toMatchObject({ ok: true, etat: "operationnel", chauffeurs: ["KONE ALI"] });
    const e = base.get("entries/p1").data;
    expect(e).toMatchObject({ statut: "termine", closed_by: "SAMBLE MOHAMED", resolution_note: "Démarreur changé" });
    expect(e.cycle.map((c) => c.etape)).toEqual(["reparation", "cloture"]);
    const m = base.get("mnt_parc/AA1").data;
    expect(m).toMatchObject({ etat: "operationnel", panneActive: null });
    expect(m.repareLe).toBeGreaterThan(0);
    const auChauffeur = envoyes.find((x) => x.data.titre.includes("confirmez (oui ou non)"));
    expect(auChauffeur.tokens).toEqual(["jeton-chauffeur"]);
    expect(auChauffeur.data.corps).toMatch(/ration ne peut pas être demandée/);
    expect(destinataires()).toContain("sup"); // Opérations du site : de nouveau opérationnel
    await expect(C.declarerRepare(req("meca", { m: "saisie" }, { entreeId: "p1", note: "encore" }))).rejects.toThrow(/déjà fermée/);
  });
  it("camion vu en panne seulement au pointage : levé, chauffeur prévenu", async () => {
    const r = await C.declarerRepare(req("dg", { c: "DG", nom: "SOULAMA LEONIE" }, { immat: "BB-2", chauffeurs: ["BAMBA ISSA"], note: "Pneu changé" }));
    expect(r.ok).toBe(true);
    expect(base.get("mnt_parc/BB2").data.repareLe).toBeGreaterThan(0);
    expect(envoyes.find((x) => x.data.titre.includes("BB-2")).tokens).toEqual(["jeton-chauffeur2"]);
  });
  it("camions du jour : preuve du jour seulement (pointage, immobilisation)", async () => {
    ecrire(`pointage_jours/${aujourd}_u:b`, { cle: "u:b", nom: "BAMBA ISSA", date: aujourd, etat: "validee", site: "Fonondara/Boundiali", situation: "en_fonction_camion", details: { vehicule: "CC-3" } });
    ecrire("ops_affectations/V_DD4", { type: "vehicule", nom: "DD-4", contexte: "Tongon", statut: "actif" });
    const r = await C.vehiculesSurSites(req("chauffeur"));
    const parPlaque = Object.fromEntries(r.vehicules.map((v) => [v.nom, v]));
    expect(parPlaque["CC-3"]).toMatchObject({ site: "Fonondara/Boundiali", etat: "travail" });
    expect(parPlaque["AA-1"]).toMatchObject({ site: "Tongon", etat: "immobilise" });
    expect(parPlaque["DD-4"]).toBeUndefined(); // affecté, sans preuve ce jour-là
  });
  it("confirmation : superviseur puis chauffeur au pointage → confirmée", async () => {
    const r = await C.declarerRepare(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1", note: "Démarreur changé" }));
    expect(base.get(`mnt_reparations/${r.reparation}`).data.statut).toBe("a_confirmer");
    expect(envoyes.some((x) => x.data.titre.includes("à confirmer") && x.tokens.includes("jeton-sup"))).toBe(true);
    await expect(C.confirmerReparation(req("chauffeur", {}, { id: r.reparation, reponse: "oui" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.confirmerReparation(req("sup", { c: "SUP", nom: "OUATTARA IBRAHIMA" }, { id: r.reparation, reponse: "oui" }));
    const { controlerReparationsPointage, enregistrerReparationsPointage } = await import("./reparations.js");
    await expect(controlerReparationsPointage({ vehicule: "AA-1", nom: "BAMBA ISSA", situation: "en_fonction_camion", reponses: {} })).rejects.toThrow(/déclaré réparé/);
    const reponses = { [r.reparation]: { reponse: "oui" } };
    const l = await controlerReparationsPointage({ vehicule: "AA-1", nom: "BAMBA ISSA", situation: "en_fonction_camion", reponses });
    envoyes.length = 0;
    await enregistrerReparationsPointage(l, reponses, { uid: "chauffeur2", nom: "BAMBA ISSA" });
    expect(base.get(`mnt_reparations/${r.reparation}`).data.statut).toBe("confirmee");
    expect(envoyes[0].tokens).toEqual(["jeton-meca"]);
    expect(base.get("mnt_parc/AA1").data.etat).toBe("operationnel");
  });
  it("le dernier chauffeur dit « non » : camion de nouveau en panne, panne rouverte, Direction, Maintenance, superviseur et maintenancier prévenus", async () => {
    ecrire("utilisateurs/boris", { nom: "ANOMAN BORIS", roleCaisse: "TECH" });
    ecrire("push_tokens/j-boris", { uid: "boris", token: "jeton-boris" });
    const r = await C.declarerRepare(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1", note: "Démarreur changé" }));
    const { controlerReparationsPointage, enregistrerReparationsPointage } = await import("./reparations.js");
    const reponses = { [r.reparation]: { reponse: "non", motif: "Ne démarre toujours pas" } };
    const l = await controlerReparationsPointage({ vehicule: "", nom: "ALI KONE", situation: "sans_camion", reponses });
    expect(l).toHaveLength(1);
    envoyes.length = 0;
    await enregistrerReparationsPointage(l, reponses, { uid: "chauffeur", nom: "KONE ALI" });
    expect(base.get(`mnt_reparations/${r.reparation}`).data.statut).toBe("contestee");
    expect(base.get("mnt_parc/AA1").data).toMatchObject({ etat: "panne", panneActive: "p1" });
    expect(base.get("entries/p1").data.statut).toBe("en_cours");
    expect(new Set(destinataires())).toEqual(new Set(["dg", "boris", "sup", "meca"]));
  });
  it("freinage (20/12/2026) : le chauffeur sur son camion dit « non » → ticket rouvert sans bloquer le camion, tous prévenus", async () => {
    ecrire("mnt_parc/AA1", { cle: "AA1", immat: "AA-1", site: "Tongon", etat: "operationnel", panneActive: "p1", panneRoulante: { id: "p1" } });
    ecrire("entries/p1", { type: "panne", camion: "AA-1", site: "Tongon", statut: "en_cours", ts: new Date(Date.now() - 86400000).toISOString(), origine: "pointage",
      chauffeur_nom: "KONE ALI", description: "Freinage signalé", roule: true, freinage: { depuis: Date.now() - 86400000, questions: [], suivi: [] } });
    const r = await C.declarerRepare(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1", note: "Plaquettes changées" }));
    expect(base.get(`mnt_reparations/${r.reparation}`).data).toMatchObject({ roulante: true, freinage: true });
    const { controlerReparationsPointage, enregistrerReparationsPointage } = await import("./reparations.js");
    const reponses = { [r.reparation]: { reponse: "non", motif: "Freine toujours mal" } };
    const l = await controlerReparationsPointage({ vehicule: "AA-1", nom: "KONE ALI", situation: "en_fonction_camion", reponses });
    envoyes.length = 0;
    await enregistrerReparationsPointage(l, reponses, { uid: "chauffeur", nom: "KONE ALI" });
    expect(base.get("mnt_parc/AA1").data).toMatchObject({ etat: "operationnel", panneActive: "p1" });
    expect(base.get("entries/p1").data).toMatchObject({ statut: "en_cours", roule: true });
    expect(base.get("entries/p1").data.freinage.suivi.at(-1)).toMatchObject({ reponse: "conteste" });
    expect(envoyes.some((x) => /freinage pas réparé/.test(x.data.titre))).toBe(true);
    expect(destinataires()).toEqual(expect.arrayContaining(["dg", "sup", "meca"]));
  });
  it("régularisation : en panne à la Maintenance mais pointé au travail depuis → remis en service, panne fermée", async () => {
    const hier = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    ecrire("mnt_parc/AA1", { cle: "AA1", immat: "AA-1", site: "Tongon", etat: "panne", motif: "Moteur", depuis: Date.now() - 5 * 86400000, episode: { id: "e", debut: Date.now() - 5 * 86400000, motifs: [] }, panneActive: "p1" });
    ecrire(`pointage_jours/${hier}_u:b`, { cle: "u:b", nom: "BAMBA ISSA", date: hier, etat: "validee", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-1" } });
    await expect(C.regulariserCamionsTravail(req("meca", { m: "saisie" }, {}))).rejects.toMatchObject({ code: "permission-denied" });
    const a = await C.regulariserCamionsTravail(req("dg", { c: "DG", nom: "SOULAMA LEONIE" }, {}));
    expect(a.camions.map((x) => x.immat)).toEqual(["AA-1"]);
    expect(base.get("mnt_parc/AA1").data.etat).toBe("panne"); // aperçu : rien n'est changé
    const r = await C.regulariserCamionsTravail(req("dg", { c: "DG", nom: "SOULAMA LEONIE" }, { mode: "appliquer" }));
    expect(r.faits[0]).toMatchObject({ immat: "AA-1", fait: true, pannes: 1 });
    expect(base.get("mnt_parc/AA1").data.etat).toBe("operationnel");
    expect(base.get("entries/p1").data).toMatchObject({ statut: "termine" });
    expect(base.get("entries/p1").data.regularisation.note).toContain("BAMBA ISSA");
  });
  it("pointage : un camion en panne se pointe avec une alerte (28/12/2026) ; l'arrêt complet bloque toujours", async () => {
    const { camionEnPanne, situationPanne, suitesAnnonce } = await import("./reparations.js");
    expect(await camionEnPanne("AA-1")).toBeNull(); // panne : plus bloquant
    expect(await situationPanne("AA-1")).toMatchObject({ bloque: false, immat: "AA-1" });
    expect((await situationPanne("AA-1")).message).toMatch(/AA-1 est déclaré en panne.*normalement, il ne peut pas être conduit/);
    expect(await situationPanne("ZZ-9")).toBeNull();
    ecrire(`pointage_annonces/${aujourd}_tongon`, { date: aujourd, site: "Tongon", par: { nom: "OUATTARA IBRAHIMA" }, vehicules: [{ plaque: "ZZ-9", travail: false, motif: "Panne" }] });
    expect((await situationPanne("ZZ-9", aujourd)).message).toMatch(/superviseur OUATTARA IBRAHIMA/);
    ecrire("mnt_parc/AR1", { immat: "AR-1", etat: "arret", motif: "Moteur cassé" });
    expect(await camionEnPanne("AR-1")).toMatch(/Vous ne pouvez pas pointer/);
    // Annonce : panne annoncée → ticket ; camion en panne annoncé au travail → remis en service
    const r = await suitesAnnonce({ site: "Tongon", par: { uid: "sup", nom: "OUATTARA IBRAHIMA" }, lignes: [
      { plaque: "ZZ-9", travail: false, motif: "Panne", chauffeurs: ["KONE ALI"] }, { plaque: "AA-1", travail: true }] });
    expect(r).toEqual({ pannes: ["ZZ-9"], regularises: ["AA-1"] });
    const ticket = [...base.entries()].find(([k, x]) => k.startsWith("entries/") && x.data.camion === "ZZ-9")[1].data;
    expect(ticket).toMatchObject({ type: "panne", statut: "en_cours", chauffeur_nom: "KONE ALI", annonce: true });
    expect(base.get("mnt_parc/AA1").data.etat).toBe("operationnel");
  });
});

describe("Affecter et fermer une panne : Loïc (21/12/2026)", () => {
  const loic = (data) => req("loic", { nom: "BOUANDZI ISAAC LOIC KEVANE" }, data);
  it("Loïc affecte un maintenancier ; un superviseur ne peut pas", async () => {
    await expect(C.affecterPanne(req("sup", { c: "SUP", nom: "OUATTARA IBRAHIMA" }, { entreeId: "p1", intervenants: ["SAMBLE MOHAMED"] }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.affecterPanne(loic({ entreeId: "p1", intervenants: [] }))).rejects.toThrow(/au moins un/);
    const r = await C.affecterPanne(loic({ entreeId: "p1", intervenants: ["SAMBLE MOHAMED (Mécanicien)"] }));
    expect(r.intervenants).toEqual(["SAMBLE MOHAMED"]);
    expect(base.get("entries/p1").data).toMatchObject({ ot_intervenants: ["SAMBLE MOHAMED (Mécanicien)"], affecte_par: "BOUANDZI ISAAC LOIC KEVANE" });
  });
  it("un superviseur n'est jamais affecté ni déclaré réparateur (26/12/2026)", async () => {
    const { oublierIndexEncadrement } = await import("./reparateurs-encadrement.js");
    oublierIndexEncadrement();
    await expect(C.affecterPanne(loic({ entreeId: "p1", intervenants: ["OUATTARA IBRAHIMA (Superviseur)"] }))).rejects.toThrow(/ne peut pas être déclaré maintenancier/);
    await expect(C.declarerRepare(loic({ entreeId: "p1", note: "Démarreur changé", reparateurs: ["IBRAHIMA OUATTARA"], complete: true }))).rejects.toThrow(/ne peut pas être déclaré maintenancier/);
    // Ancienne version sans « qui a réparé » : le superviseur qui ferme n'est plus pris comme réparateur
    await expect(C.declarerRepare(req("sup", { m: "responsable", nom: "OUATTARA IBRAHIMA" }, { entreeId: "p1", note: "Démarreur changé" }))).rejects.toThrow(/Indiquez qui a réparé/);
    oublierIndexEncadrement();
  });
  it("fermeture complète : qui a réparé, date définitive, panne close", async () => {
    const hier = new Date(Date.now() - 3600000).toISOString().slice(0, 16);
    await expect(C.declarerRepare(loic({ entreeId: "p1", note: "Démarreur changé", reparateurs: [], date: hier, complete: true }))).rejects.toThrow(/qui a réparé/);
    const demain = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
    await expect(C.declarerRepare(loic({ entreeId: "p1", note: "Démarreur changé", reparateurs: ["SAMBLE MOHAMED"], date: demain, complete: true }))).rejects.toThrow(/futur/);
    const r = await C.declarerRepare(loic({ entreeId: "p1", note: "Démarreur changé", reparateurs: ["SAMBLE MOHAMED"], date: hier, complete: true }));
    expect(r).toMatchObject({ ok: true, etat: "operationnel" });
    const e = base.get("entries/p1").data;
    expect(e).toMatchObject({ statut: "termine", reparateurs: ["SAMBLE MOHAMED"], closed_at: `${hier}:00.000Z` });
    expect(e.repare).toMatchObject({ complete: true, reparateurs: ["SAMBLE MOHAMED"] });
    expect(e.ot_intervenants).toEqual(["SAMBLE MOHAMED"]);
    expect(base.get(`mnt_reparations/${r.reparation}`).data).toMatchObject({ reparateurs: ["SAMBLE MOHAMED"], complete: true });
  });
  it("réparation partielle, le camion travaille en attendant : panne ouverte, camion remis en service avec la panne", async () => {
    const f = { entreeId: "p1", note: "Courroie changée", reparateurs: ["SAMBLE MOHAMED"], date: Date.now(), complete: false };
    await expect(C.declarerRepare(loic(f))).rejects.toThrow(/reste à réparer/);
    await expect(C.declarerRepare(loic({ ...f, reste: "Alternateur à changer" }))).rejects.toThrow(/travailler en attendant/);
    const r = await C.declarerRepare(loic({ ...f, reste: "Alternateur à changer", roule: true }));
    expect(r).toMatchObject({ ok: true, partielle: true, etat: "operationnel" });
    const e = base.get("entries/p1").data;
    expect(e.statut).toBe("en_cours");
    expect(e.roule).toBe(true);
    expect(e.reparations_partielles[0]).toMatchObject({ reste: "Alternateur à changer", roule: true, complete: false });
    expect(base.get("mnt_parc/AA1").data).toMatchObject({ etat: "operationnel", panneActive: "p1", panneRoulante: { id: "p1" } });
  });
  it("réparation partielle, camion immobilisé : panne ouverte, camion toujours en panne", async () => {
    const r = await C.declarerRepare(loic({ entreeId: "p1", note: "Diagnostic fait", reparateurs: ["SAMBLE MOHAMED"], date: Date.now(), complete: false, reste: "Pièce à recevoir", roule: false }));
    expect(r).toMatchObject({ partielle: true, etat: "panne" });
    expect(base.get("entries/p1").data.statut).toBe("en_cours");
  });
});

describe("Pièces à la fermeture d'une panne (21/12/2026)", () => {
  const loic = (data) => req("loic", { nom: "BOUANDZI ISAAC LOIC KEVANE" }, data);
  const fiche = { entreeId: "p1", note: "Filtres et joint changés", reparateurs: ["SAMBLE MOHAMED"], date: Date.now(), complete: true };
  beforeEach(() => {
    ecrire("mnt_demandes/PDR-2026-000040", { statut: "recue", lien: "p1", site: "Tongon", immat: "AA-1", demandeur: { uid: "meca", nom: "SAMBLE MOHAMED" }, paiement: { at: 1 }, receptions: [],
      lignes: [{ designation: "Filtre à gasoil", qte: 2, recue: 2, montee: 0 }, { designation: "Courroie", qte: 1, recue: 1, montee: 0 }, { designation: "Alternateur", qte: 1, recue: 0, montee: 0 }] });
    ecrire("mnt_demandes/PDR-2026-000041", { statut: "a_valider", lien: "p1", site: "Tongon", lignes: [{ designation: "Démarreur", qte: 1, recue: 0, montee: 0 }] });
    ecrire("stock/a1", { site: "Tongon", part: "Filtre a gasoil", quantity: 5 });
  });
  it("propose les pièces des demandes d'achat de la panne (achat autorisé seulement)", async () => {
    const r = await C.piecesDeLaPanne(loic({ entreeId: "p1" }));
    expect(r.lignes.map((l) => l.designation)).toEqual(["Filtre à gasoil", "Courroie", "Alternateur"]);
    await expect(C.piecesDeLaPanne(req("sup", { c: "SUP" }, { entreeId: "p1" }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("la question est obligatoire ; une pièce posée exige le devenir de l'ancienne", async () => {
    await expect(C.declarerRepare(loic({ ...fiche, pieces: {} }))).rejects.toThrow(/achetée ou changée/);
    await expect(C.declarerRepare(loic({ ...fiche, pieces: { achat: true, pieces: [{ source: "demande", pdr: "PDR-2026-000040", index: 0, designation: "Filtre à gasoil", qte: 2, nouvelle: "posee" }] } })))
      .rejects.toThrow(/ancienne pièce/);
    await expect(C.declarerRepare(loic({ ...fiche, pieces: { achat: true, pieces: [{ source: "demande", pdr: "PDR-2026-000041", index: 0, designation: "Démarreur", qte: 1, nouvelle: "stock" }] } })))
      .rejects.toThrow(/pas dans une demande d'achat de cette panne/);
    expect(base.get("entries/p1").data.statut).toBe("en_cours");
  });
  it("posée, remise en stock, pas encore reçue, prise du stock : tout est enregistré", async () => {
    const pieces = { achat: true, pieces: [
      { source: "demande", pdr: "PDR-2026-000040", index: 0, designation: "Filtre à gasoil", qte: 2, nouvelle: "posee", ancienne: "rebut" },
      { source: "demande", pdr: "PDR-2026-000040", index: 1, designation: "Courroie", qte: 1, nouvelle: "stock" },
      { source: "demande", pdr: "PDR-2026-000040", index: 2, designation: "Alternateur", qte: 1, nouvelle: "posee", ancienne: "garantie" },
      { source: "stock", designation: "Joint de culasse", qte: 1, ancienne: "conservee" },
    ] };
    const r = await C.declarerRepare(loic({ ...fiche, pieces }));
    expect(r.ok).toBe(true);
    const d = base.get("mnt_demandes/PDR-2026-000040").data;
    expect(d.lignes[0].montee).toBe(2);
    expect(d.lignes[1].remisEnStock).toBe(1);
    expect(d.lignes[2].montee).toBe(0);
    expect(base.get("stock/a1").data.quantity).toBe(3);
    const changees = dansCollection("entries").map((k) => base.get(k).data).filter((x) => x.type === "piece_changee");
    expect(changees.find((x) => x.pdr === "PDR-2026-000040")).toMatchObject({ piece: "Filtre à gasoil", quantite: 2, ancienne_piece: "rebut", ticket_lie: "p1" });
    expect(changees.find((x) => x.provenance === "stock")).toMatchObject({ piece: "Joint de culasse", ancienne_piece: "conservee", origine: "fermeture_panne", camion: "AA-1" });
    expect(changees.find((x) => x.provenance === "stock").validation).toBeUndefined();
    const e = base.get("entries/p1").data;
    expect(e.statut).toBe("termine");
    expect(e.pieces_fermeture.achat).toBe(true);
    expect(e.pieces_fermeture.pieces.map((p) => p.rapprochee)).toEqual([true, true, false, true]);
    expect(e.pieces_fermeture.pieces[2].fait).toMatch(/suivi des pièces/);
  });
  it("« pas encore posée » refusée sur une réparation complète, acceptée sur une partielle", async () => {
    const pieces = { achat: true, pieces: [{ source: "demande", pdr: "PDR-2026-000040", index: 2, designation: "Alternateur", qte: 1, nouvelle: "attente" }] };
    await expect(C.declarerRepare(loic({ ...fiche, pieces }))).rejects.toThrow(/pas complète/);
    await C.declarerRepare(loic({ ...fiche, complete: false, reste: "Alternateur à poser", roule: false, pieces }));
    expect(base.get("entries/p1").data.reparations_partielles[0].pieces.pieces[0]).toMatchObject({ nouvelle: "attente", fait: "À poser plus tard" });
  });
  it("« Non » : aucune pièce, rien ne bouge dans les demandes", async () => {
    await C.declarerRepare(loic({ ...fiche, pieces: { achat: false } }));
    expect(base.get("entries/p1").data.pieces_fermeture).toMatchObject({ achat: false, pieces: [] });
    expect(base.get("mnt_demandes/PDR-2026-000040").data.lignes[0].montee).toBe(0);
  });
});

describe("Corriger qui a réparé une panne fermée (21/12/2026)", () => {
  const loic = (data) => req("loic", { nom: "BOUANDZI ISAAC LOIC KEVANE" }, data);
  beforeEach(() => {
    ecrire("entries/p9", { type: "panne", camion: "AA-1", site: "Tongon", statut: "termine", closed_at: "2026-12-02T10:00:00.000Z", closed_by: "OUATTARA IBRAHIMA", resolution_note: "Feux de stop changé", ot_intervenants: ["OUATTARA IBRAHIMA"] });
  });
  it("réservé à la Maintenance, à Loïc et à la Direction ; motif obligatoire ; panne fermée seulement", async () => {
    await expect(C.corrigerReparateurs(req("chauffeur", { nom: "KONE ALI" }, { entreeId: "p9", reparateurs: ["SAMBLE MOHAMED"], motif: "erreur" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.corrigerReparateurs(loic({ entreeId: "p9", reparateurs: ["SAMBLE MOHAMED"], motif: "" }))).rejects.toThrow(/motif/);
    await expect(C.corrigerReparateurs(loic({ entreeId: "p1", reparateurs: ["SAMBLE MOHAMED"], motif: "erreur de nom" }))).rejects.toThrow(/fermée/);
  });
  it("le réparateur corrigé remplace le nom de la personne qui a fermé, avec la trace", async () => {
    const r = await C.corrigerReparateurs(loic({ entreeId: "p9", reparateurs: ["SAMBLE MOHAMED (Mécanicien)"], motif: "Le superviseur avait fermé" }));
    expect(r.reparateurs).toEqual(["SAMBLE MOHAMED"]);
    const e = base.get("entries/p9").data;
    expect(e.reparateurs).toEqual(["SAMBLE MOHAMED"]);
    expect(e.repare).toMatchObject({ reparateurs: ["SAMBLE MOHAMED"], note: "Feux de stop changé", corrige: true });
    expect(e.corrections_reparateurs[0]).toMatchObject({ avant: [], apres: ["SAMBLE MOHAMED"], motif: "Le superviseur avait fermé" });
    expect(e.ot_intervenants).toEqual(["OUATTARA IBRAHIMA", "SAMBLE MOHAMED"]);
  });
});

describe("Les superviseurs indiquent le réparateur des pannes qu'ils ont fermées (21/12/2026)", () => {
  beforeEach(() => {
    ecrire("entries/p9", { type: "panne", camion: "AA-1", site: "Tongon", statut: "termine", closed_at: new Date(Date.now() - 5 * 86400000).toISOString(), closed_by: "OUATTARA IBRAHIMA", resolution_note: "Feux de stop changé" });
    ecrire("entries/p10", { type: "panne", camion: "AA-1", site: "Tongon", statut: "termine", closed_at: new Date(Date.now() - 4 * 86400000).toISOString(), closed_by: "OUATTARA IBRAHIMA", reparateurs: ["SAMBLE MOHAMED"], repare: { reparateurs: ["SAMBLE MOHAMED"] } });
    ecrire("caisse_config/personnel", { personnel: [{ nom: "SAMBLE MOHAMED", poste: "MECANICIEN", categorie: "MAINTENANCE" }, { nom: "OUATTARA IBRAHIMA", poste: "SUPERVISEUR MAINTENANCE", categorie: "MAINTENANCE" }] });
  });
  it("le superviseur voit ses pannes à compléter et la liste des maintenanciers (sans superviseur)", async () => {
    const r = await C.pannesSansReparateur(req("sup", { c: "SUP", nom: "OUATTARA IBRAHIMA" }));
    expect(r.pannes.map((p) => p.id)).toEqual(["p9"]);
    expect(r.maintenanciers.map((m) => m.nom)).toEqual(["SAMBLE MOHAMED", "Atelier Africauto", "Garage Diarra", "Garage Ely", "Garage Koné Korhogo", "Soudeur Korhogo", "Soudeur Silo"]);
    expect(r.maintenanciers.find((m) => m.nom === "Garage Diarra").poste).toBe("Intervenant externe · Tôlerie");
    expect((await C.pannesSansReparateur(req("chauffeur", {}, {}))).pannes).toEqual([]);
  });
  it("il corrige lui-même, sans motif à écrire ; un autre ne peut pas", async () => {
    await expect(C.corrigerReparateurs(req("chauffeur", {}, { entreeId: "p9", reparateurs: ["SAMBLE MOHAMED"] }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.corrigerReparateurs(req("sup", { c: "SUP", nom: "OUATTARA IBRAHIMA" }, { entreeId: "p9", reparateurs: ["SAMBLE MOHAMED"] }));
    expect(base.get("entries/p9").data.reparateurs).toEqual(["SAMBLE MOHAMED"]);
    expect(base.get("entries/p9").data.corrections_reparateurs[0].motif).toMatch(/personne qui a fermé/);
  });
  it("notification au superviseur, une fois par jour", async () => {
    const huit = new Date(); huit.setUTCHours(8, 0, 0, 0);
    const r = await tournerReparateursACompleter(huit.getTime());
    expect(r.envoyes).toBe(1);
    expect(destinataires()).toEqual(["sup"]);
    expect((await tournerReparateursACompleter(huit.getTime() + 3600000)).envoyes).toBe(0);
  });
});

describe("Intervenants externes : rubrique « Autre » (28/12/2026)", () => {
  const loic = (data) => req("loic", { nom: "BOUANDZI ISAAC LOIC KEVANE" }, data);
  it("un prestataire inconnu est refusé tant qu'il n'est pas enregistré (nom, spécialité, région)", async () => {
    await expect(C.affecterPanne(loic({ entreeId: "p1", intervenants: ["Garage du Rail"], dureeMin: 60 }))).rejects.toThrow(/enregistrez-le/);
    await expect(C.enregistrerIntervenantExterne(loic({ nom: "Garage du Rail", specialite: "Tôlerie" }))).rejects.toThrow(/région/);
    await expect(C.enregistrerIntervenantExterne(req("chauffeur", {}, { nom: "Garage du Rail", specialite: "Tôlerie", region: "Gbêkê" }))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.enregistrerIntervenantExterne(loic({ nom: "Garage du Rail", specialite: "Tôlerie", region: "Gbêkê", localisation: "Bouaké, gare routière" }));
    expect(r.prestataire).toMatchObject({ nom: "Garage du Rail", region: "Gbêkê", creePar: { nom: "BOUANDZI ISAAC LOIC KEVANE" }, utilisations: 0 });
    await expect(C.enregistrerIntervenantExterne(loic({ nom: "rail garage du", specialite: "Soudure", region: "Poro" }))).rejects.toThrow(/déjà/);
    // Une fois enregistré : attribution possible, le temps commence tout de suite, la prestation est comptée
    const a = await C.affecterPanne(loic({ entreeId: "p1", intervenants: ["Garage du Rail"], dureeMin: 60 }));
    expect(a.statut).toBe("en_cours");
    const liste = base.get("mnt_config/intervenants_externes").data.liste;
    expect(liste[0]).toMatchObject({ nom: "Garage du Rail", utilisations: 1, dernierePrestation: { panne: "p1" } });
  });
  it("un prestataire de départ s'attribue sans enregistrement", async () => {
    const a = await C.affecterPanne(loic({ entreeId: "p1", intervenants: ["Garage Diarra"], dureeMin: 120 }));
    expect(a.statut).toBe("en_cours");
  });
});

describe("Réparation à confirmer : chauffeur, superviseur (72 h), HSE à Tongon (30/12/2026)", () => {
  it("ANKRA et le superviseur prévenus ; ration du chauffeur bloquée jusqu'à sa réponse ; superviseur bloqué après 72 h", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2027-01-02T10:00:00Z");
    vi.setSystemTime(t0);
    try {
      ecrire("utilisateurs/ankra", { nom: "ANKRA KOMET YVES EMMANUEL", roleCaisse: "HSE" });
      ecrire("push_tokens/j-ankra", { uid: "ankra", token: "jeton-ankra" });
      ecrire("pointage_config/config", { validateursSites: { Tongon: [{ uid: "sup", nom: "OUATTARA IBRAHIMA" }] } });
      const r = await C.declarerRepare(req("meca", { m: "saisie", nom: "SAMBLE MOHAMED" }, { entreeId: "p1", note: "Démarreur changé" }));
      const rep = base.get(`mnt_reparations/${r.reparation}`).data;
      expect(rep).toMatchObject({ hseDemande: true, superviseursCles: ["IBRAHIMA OUATTARA"] });
      expect(destinataires()).toEqual(expect.arrayContaining(["chauffeur", "sup", "ankra"]));
      const { blocageReparationPour, oublierReparationsBloquantes } = await import("./reparations-blocage.js");
      oublierReparationsBloquantes();
      expect((await blocageReparationPour())("ALI KONE")).toMatchObject({ role: "chauffeur" });
      expect((await blocageReparationPour())("OUATTARA IBRAHIMA")).toBeNull();
      // Les écrans : chacun voit ce qu'il doit confirmer
      expect((await C.mesReparationsAConfirmer(req("chauffeur", { nom: "KONE ALI" }))).reparations[0].roles).toEqual(["chauffeur"]);
      expect((await C.mesReparationsAConfirmer(req("ankra", { nom: "ANKRA KOMET YVES EMMANUEL", c: "HSE" }))).reparations[0].roles).toEqual(["hse"]);
      expect((await C.mesReparationsAConfirmer(req("chauffeur2", { nom: "BAMBA ISSA" }))).reparations).toEqual([]);
      await expect(C.repondreReparation(req("chauffeur2", { nom: "BAMBA ISSA" }, { id: r.reparation, reponse: "oui" }))).rejects.toMatchObject({ code: "permission-denied" });
      // Le chauffeur répond oui : sa ration revient
      await C.repondreReparation(req("chauffeur", { nom: "KONE ALI" }, { id: r.reparation, reponse: "oui" }));
      oublierReparationsBloquantes();
      expect((await blocageReparationPour())("KONE ALI")).toBeNull();
      // 73 h plus tard, le superviseur n'a pas répondu : sa ration est bloquée, il est prévenu une fois
      vi.setSystemTime(t0 + 73 * 3600000);
      oublierReparationsBloquantes();
      expect((await blocageReparationPour())("IBRAHIMA OUATTARA")).toMatchObject({ role: "superviseur" });
      const { tournerRappelsReparations } = await import("./reparations.js");
      envoyes.length = 0;
      await tournerRappelsReparations();
      expect(envoyes.some((m) => m.data.titre.includes("ration est bloquée") && m.tokens.includes("jeton-sup"))).toBe(true);
      // Le superviseur répond oui : confirmée (le HSE n'est pas obligatoire), plus de blocage
      const fin = await C.repondreReparation(req("sup", { nom: "OUATTARA IBRAHIMA", c: "SUP" }, { id: r.reparation, reponse: "oui" }));
      expect(fin).toMatchObject({ statut: "confirmee", role: "superviseur" });
      oublierReparationsBloquantes();
      expect((await blocageReparationPour())("OUATTARA IBRAHIMA")).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
