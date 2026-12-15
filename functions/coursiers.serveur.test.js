// Module Coursier (14/12/2026), base simulée (même banc que bons.serveur.test.js).
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → { data, v }
let compteur = 0;
const envoyes = [];
const union = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v && typeof v === "object" && "__inc" in v ? (Number(r[k]) || 0) + v.__inc : v;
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

vi.mock("./journal-notifications.js", () => ({ journaliser: async () => {} }));
let abidjanaise = { ok: true, docs: [] };
let gerees = [];
const majsAbj = [];
vi.mock("./abidjanaise.js", () => ({
  lireCoursesAbidjanaise: async () => abidjanaise,
  lireCourseAbidjanaise: async (id) => abidjanaise.docs.find((d) => d.id === id)?.data || null,
  lireCoursesLsGereesAbidjanaise: async () => gerees,
  majCourseAbidjanaise: async (id, champs) => {
    majsAbj.push({ id, champs });
    const d = abidjanaise.docs.find((x) => x.id === id); if (d) Object.assign(d.data, champs);
  },
}));
const { COMMANDES_COURSIERS: C } = await import("./coursiers.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const demande = (o = {}) => ({ motif: "Dépôt de courrier", zone: "Plateau", destination: "Plateau - Banques", objet: "Courrier pour la BICICI", ...o });
const PHOTO = { path: "photos/courses/x.jpg", url: "https://firebasestorage.googleapis.com/x" };
const GPS = { lat: 5.3, lng: -4.0 };

// Heure fixe en journée (les courses du soir ont leurs propres tests)
const fixer = (iso) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  fixer("2026-12-14T10:00:00Z");
  base.clear(); envoyes.length = 0; abidjanaise = { ok: true, docs: [] }; majsAbj.length = 0; gerees = [];
  ecrire("utilisateurs/c1", { nom: "DJAKI", roleCaisse: "COURSIER" });
  // Poste « Coursier » avec un autre rôle Caisse : reconnu comme coursier
  ecrire("utilisateurs/c2", { nom: "SANGARE", roleCaisse: "SUP", poste: "Coursier" });
  ecrire("utilisateurs/agent", { nom: "AGENT", roleCaisse: "SUP" });
  for (const u of ["c1", "c2", "agent"]) ecrire(`push_tokens/j-${u}`, { uid: u, token: `jeton-${u}` });
});

describe("Module Coursier (serveur)", () => {
  it("demande : numéro, coursier le moins chargé par défaut, coursier prévenu ; liste et charges", async () => {
    const r = await C.demanderCourse(req("agent", demande()));
    expect(r.num).toMatch(/^CO-\d{4}-001$/);
    expect(r.alerte).toBe("");
    const c = base.get(`courses/${r.id}`).data;
    expect(c).toMatchObject({ statut: "a_faire", demandeur: { uid: "agent" }, choixAuto: true });
    expect(envoyes.some((m) => m.tokens.includes(`jeton-${c.coursier.uid}`))).toBe(true);
    // Le suivant (autre zone) va à l'autre coursier (le moins chargé)
    const r2 = await C.demanderCourse(req("agent", demande({ zone: "Yopougon" })));
    expect(base.get(`courses/${r2.id}`).data.coursier.uid).not.toBe(c.coursier.uid);
    const l = await C.listerCourses(req("agent", {}));
    expect(l.courses).toHaveLength(2);
    expect(l.charges.filter((x) => !x.externe).map((x) => x.charge)).toEqual([1, 1]);
    // M. OUATTARA Aziz (coursier de l'Abidjanaise) est visible, mais ne peut pas être choisi par cet agent (v451)
    expect(l.charges.find((x) => x.externe)).toMatchObject({ nom: "OUATTARA Aziz", choisissable: false });
  });
  it("coursier trop chargé : l'agent est prévenu avec le moins chargé ; contrôles", async () => {
    for (let i = 0; i < 4; i++) await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    envoyes.length = 0;
    const r = await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    expect(r.alerte).toMatch(/DJAKI est trop chargé : 5 courses à faire.*SANGARE est moins chargé \(0\)/);
    expect(envoyes.some((m) => m.tokens.includes("jeton-agent") && m.data.titre === "Coursier trop chargé")).toBe(true);
    await expect(C.demanderCourse(req("agent", demande({ objet: "" })))).rejects.toMatchObject({ code: "invalid-argument" });
  });
  it("le coursier commence et termine ; le demandeur est prévenu ; un autre agent ne peut pas terminer", async () => {
    const { id } = await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    await expect(C.agirCourse(req("c2", { id, action: "demarrer" }))).rejects.toMatchObject({ code: "failed-precondition" });
    await C.agirCourse(req("c1", { id, action: "demarrer" }));
    envoyes.length = 0;
    await expect(C.agirCourse(req("c1", { id, action: "terminer", moyen: "moto", gps: GPS }))).rejects.toMatchObject({ code: "failed-precondition" });
    await C.agirCourse(req("c1", { id, action: "terminer", remisA: "Mme Koné", moyen: "moto", photo: PHOTO, gps: GPS }));
    const c = base.get(`courses/${id}`).data;
    expect(c).toMatchObject({ statut: "faite", fini: { remisA: "Mme Koné", moyen: "moto", photo: { path: PHOTO.path }, gps: GPS } });
    expect(c.histo).toHaveLength(3);
    expect(envoyes.some((m) => m.tokens.includes("jeton-agent") && m.data.titre === "Votre course est faite")).toBe(true);
  });
  it("le demandeur confie la course à un autre coursier ou l'annule avec motif", async () => {
    const { id } = await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    await C.agirCourse(req("agent", { id, action: "reaffecter", coursier: "c2" }));
    expect(base.get(`courses/${id}`).data.coursier).toEqual({ uid: "c2", nom: "SANGARE" });
    await expect(C.agirCourse(req("agent", { id, action: "annuler" }))).rejects.toMatchObject({ code: "failed-precondition" });
    await C.agirCourse(req("agent", { id, action: "annuler", motif: "Plus nécessaire" }));
    expect(base.get(`courses/${id}`).data.statut).toBe("annulee");
  });
});

describe("Coursiers : même zone, transfert, présence au siège (14/12/2026)", () => {
  it("une course de la même zone va au coursier qui y va déjà ; au départ, les courses de la zone le suivent ; la suivante est proposée", async () => {
    const a = await C.demanderCourse(req("agent", demande({ coursier: "c1", zone: "Mermoz" })));
    const b = await C.demanderCourse(req("agent", demande({ zone: "Mermoz" })));
    expect(b.memeZone).toBe(true);
    expect(base.get(`courses/${b.id}`).data.coursier.uid).toBe("c1");
    // Une course de la zone confiée d'office à SANGARE avant le départ de DJAKI le suit au départ
    const x = await C.demanderCourse(req("agent", demande({ zone: "Cocody Centre" })));
    const cx = base.get(`courses/${x.id}`).data;
    ecrire(`courses/${x.id}`, { ...cx, zone: "Mermoz", coursier: { uid: "c2", nom: "SANGARE" } });
    const r = await C.agirCourse(req("c1", { id: a.id, action: "demarrer" }));
    expect(r.regroupees.map((y) => y.id)).toEqual([x.id]);
    expect(base.get(`courses/${x.id}`).data.coursier.uid).toBe("c1");
    const fin = await C.agirCourse(req("c1", { id: a.id, action: "terminer", moyen: "taxi", photo: PHOTO, gps: GPS }));
    expect([b.id, x.id]).toContain(fin.suivante.id);
  });
  it("transfert : l'autre coursier accepte ou refuse", async () => {
    const { id } = await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    await C.agirCourse(req("c1", { id, action: "transferer", coursier: "c2" }));
    expect(base.get(`courses/${id}`).data.coursier.uid).toBe("c1");
    await expect(C.agirCourse(req("c1", { id, action: "demarrer" }))).rejects.toMatchObject({ code: "failed-precondition" });
    await C.agirCourse(req("c2", { id, action: "refuser", motif: "Trop de courses" }));
    expect(base.get(`courses/${id}`).data).toMatchObject({ coursier: { uid: "c1" }, transfert: null });
    await C.agirCourse(req("c1", { id, action: "transferer", coursier: "c2" }));
    await C.agirCourse(req("c2", { id, action: "accepter" }));
    expect(base.get(`courses/${id}`).data).toMatchObject({ coursier: { uid: "c2" }, transfert: null });
  });
  it("présence au siège : seule Mme YTE confirme", async () => {
    ecrire("utilisateurs/rh", { nom: "YTE FATIMAH KPILE", roleCaisse: "SUP" });
    ecrire("pointage_jours/2026-12-14_u:c1", { date: "2026-12-14", uid: "c1", nom: "DJAKI", etat: "declaree", site: "Siège LS" });
    await expect(C.presenceCoursiers(req("agent", {}))).rejects.toMatchObject({ code: "permission-denied" });
    const fatima = { auth: { uid: "rh", nom: "YTE FATIMAH KPILE", token: { actif: true, c: "SUP" } }, data: { date: "2026-12-14" } };
    const l = await C.presenceCoursiers(fatima);
    expect(l.presences.find((p) => p.uid === "c1").etat).toBe("declaree");
    await C.confirmerPresenceCoursier({ ...fatima, data: { id: "2026-12-14_u:c1", decision: "valider" } });
    expect(base.get("pointage_jours/2026-12-14_u:c1").data.etat).toBe("validee");
    await expect(C.confirmerPresenceCoursier({ auth: { uid: "agent", nom: "AGENT", token: { actif: true } }, data: { id: "2026-12-14_u:c1" } })).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("Coursiers : courses de l'appli de l'Abidjanaise", () => {
  it("comptées dans la charge de DJAKI (KOFFI Djaki), le moins chargé est choisi d'office", async () => {
    abidjanaise = { ok: true, docs: [1, 2, 3].map((i) => ({ id: `x${i}`, data: { statut: "a_faire", coursierNom: "KOFFI Djaki", lieu: "NSIA", objet: "Dépôt", date: "2026-12-14" } })) };
    ecrire("utilisateurs/c1", { nom: "DJAKI KOFFI BRAHIMAN", roleCaisse: "COURSIER" });
    const l = await C.listerCourses(req("agent", {}));
    expect(l.abidjanaise).toBe(true);
    expect(l.charges.find((x) => x.uid === "c1")).toMatchObject({ charge: 3, abidjanaise: 3 });
    const r = await C.demanderCourse(req("agent", demande({ zone: "Plateau" })));
    expect(base.get(`courses/${r.id}`).data.coursier.uid).toBe("c2");
    await expect(C.agirCourse(req("c1", { id: "abj-x1", action: "demarrer" }))).rejects.toMatchObject({ code: "failed-precondition" });
  });
  it("v439 : DJAKI confirme dans LS ses courses de l'Abidjanaise ; l'appli de l'Abidjanaise est mise à jour", async () => {
    abidjanaise = { ok: true, docs: [
      { id: "x1", data: { statut: "a_faire", coursierNom: "KOFFI Djaki", lieu: "NSIA Plateau", zone: "Plateau", objet: "Dépôt", date: "2026-12-14" } },
      { id: "x2", data: { statut: "a_faire", coursierNom: "KOFFI Djaki", lieu: "SUNU Plateau", zone: "Plateau", objet: "Retrait", date: "2026-12-14" } },
      { id: "x3", data: { statut: "a_faire", type: "recup", coursierNom: "KOFFI Djaki", lieu: "Client", objet: "Argent", date: "2026-12-14" } },
    ] };
    ecrire("utilisateurs/c1", { nom: "DJAKI KOFFI BRAHIMAN", roleCaisse: "COURSIER" });
    // Un autre agent ne peut pas confirmer la course du coursier
    await expect(C.agirCourse(req("agent", { id: "abj-x1", action: "attendre", cause: "absent" }))).rejects.toMatchObject({ code: "failed-precondition" });
    // Mise en attente avec la cause, puis la course suivante de la même zone est proposée
    const a = await C.agirCourse(req("c1", { id: "abj-x1", action: "attendre", cause: "absent", repasser: "15:00" }));
    expect(a).toMatchObject({ abidjanaise: true, statut: "en_attente", suivante: { id: "abj-x2" } });
    expect(majsAbj[0]).toMatchObject({ id: "x1", champs: { statut: "en_attente", attente: { cause: "absent", repasser: "15:00" } } });
    expect(majsAbj[0].champs.attentes).toHaveLength(1);
    // De retour sur place, puis faite : moyen, photo et position exigés
    await C.agirCourse(req("c1", { id: "abj-x1", action: "reprendre" }));
    expect(majsAbj[1].champs).toMatchObject({ statut: "a_faire", attente: null });
    await expect(C.agirCourse(req("c1", { id: "abj-x1", action: "terminer", moyen: "moto" }))).rejects.toMatchObject({ code: "failed-precondition" });
    const photo = { path: "photos/courses/p.jpg", url: "https://firebasestorage.googleapis.com/v0/b/x/o/p.jpg?alt=media" };
    await C.agirCourse(req("c1", { id: "abj-x1", action: "terminer", moyen: "moto", remisA: "Mme X", photo, gps: { lat: 5.3, lng: -4.0, precision: 12 } }));
    expect(majsAbj[2].champs).toMatchObject({ statut: "faite", faiteDepuis: "ls", moyen: "moto", remisA: "Mme X", photoLs: photo.url, gps: { lat: 5.3, lng: -4.0, acc: 12 } });
    expect(majsAbj[2].champs.faitePar.nom).toMatch(/appli LS/);
    // Déjà faite, ou récupération d'argent : refusées
    await expect(C.agirCourse(req("c1", { id: "abj-x1", action: "attendre", cause: "absent" }))).rejects.toMatchObject({ code: "failed-precondition" });
    await expect(C.agirCourse(req("c1", { id: "abj-x3", action: "attendre", cause: "absent" }))).rejects.toMatchObject({ code: "failed-precondition" });
  });
  it("base de l'Abidjanaise injoignable : LS continue sans ces courses", async () => {
    abidjanaise = { ok: false, docs: [] };
    const l = await C.listerCourses(req("agent", {}));
    expect(l.abidjanaise).toBe(false);
  });
});


describe("Coursiers : chercher ailleurs, fin de service, course du soir (14/12/2026)", () => {
  it("pas trouvé ici : le coursier cherche ailleurs, le demandeur est prévenu", async () => {
    const { id } = await C.demanderCourse(req("agent", demande({ coursier: "c1", motif: "Achat de pièces", zone: "Adjamé" })));
    await C.agirCourse(req("c1", { id, action: "demarrer" }));
    envoyes.length = 0;
    await C.agirCourse(req("c1", { id, action: "chercher_ailleurs", lieu: "Garage Kone", zone: "Treichville", note: "Rupture" }));
    const c = base.get(`courses/${id}`).data;
    expect(c).toMatchObject({ statut: "en_cours", zone: "Treichville", precisionLieu: "Garage Kone" });
    expect(c.recherches).toHaveLength(1);
    expect(envoyes.some((m) => m.tokens.includes("jeton-agent") && m.data.titre === "Recherche en cours ailleurs")).toBe(true);
  });
  it("après 18 h : course du jour refusée sans confirmation ; sinon le coursier accepte ou refuse (reportée à demain)", async () => {
    fixer("2026-12-14T19:00:00Z");
    await expect(C.demanderCourse(req("agent", demande({ coursier: "c1" })))).rejects.toMatchObject({ message: expect.stringMatching(/hors service/) });
    // Pour demain : pas de question
    const d = await C.demanderCourse(req("agent", demande({ coursier: "c1", date: "2026-12-15" })));
    expect(base.get(`courses/${d.id}`).data.horsService).toBeUndefined();
    envoyes.length = 0;
    const r = await C.demanderCourse(req("agent", { ...demande({ coursier: "c1" }), ceSoir: true }));
    expect(r.soir).toBe(true);
    expect(base.get(`courses/${r.id}`).data.horsService).toMatchObject({ reponse: null });
    expect(envoyes.some((m) => m.tokens.includes("jeton-c1") && m.data.titre === "Course demandée ce soir (hors service)")).toBe(true);
    await expect(C.agirCourse(req("c1", { id: r.id, action: "demarrer" }))).rejects.toMatchObject({ code: "failed-precondition" });
    await C.agirCourse(req("c1", { id: r.id, action: "refuser_soir", motif: "Déjà rentré" }));
    expect(base.get(`courses/${r.id}`).data).toMatchObject({ date: "2026-12-15", horsService: { reponse: "refusee" } });
    expect(envoyes.some((m) => m.tokens.includes("jeton-agent") && m.data.titre === "Course reportée à demain")).toBe(true);
    const r2 = await C.demanderCourse(req("agent", { ...demande({ coursier: "c1" }), ceSoir: true }));
    await C.agirCourse(req("c1", { id: r2.id, action: "accepter_soir" }));
    await C.agirCourse(req("c1", { id: r2.id, action: "demarrer" }));
    // Course faite le soir : on demande au coursier s'il peut clôturer sa journée
    const f = await C.agirCourse(req("c1", { id: r2.id, action: "terminer", moyen: "moto", photo: PHOTO, gps: GPS }));
    expect(f.demanderFin).toBe(true);
  });
  it("fin de service : question à 18 h, chaque heure si non ; oui = visible de tous ; le soir, l'autre coursier est choisi", async () => {
    const { questionsFinService } = await import("./coursiers.js");
    fixer("2026-12-14T17:00:00Z");
    await expect(C.repondreFinService(req("c1", { oui: true }))).rejects.toMatchObject({ message: expect.stringMatching(/18 h/) });
    expect((await questionsFinService(Date.now())).envoyees).toBe(0);
    fixer("2026-12-14T18:00:00Z");
    expect((await questionsFinService(Date.now())).envoyees).toBe(2);
    expect((await questionsFinService(Date.now() + 15 * 60000)).envoyees).toBe(0);
    expect((await C.listerCourses(req("c1", {}))).moi.question).toBe(true);
    await C.repondreFinService(req("c1", { oui: false }));
    expect((await C.listerCourses(req("c1", {}))).moi.question).toBe(false);
    fixer("2026-12-14T19:05:00Z");
    expect((await questionsFinService(Date.now())).envoyees).toBe(2);
    const r = await C.repondreFinService(req("c1", { oui: true, origine: "bouton" }));
    expect(r).toMatchObject({ fin: true, heure: "19 h 05" });
    const l = await C.listerCourses(req("agent", {}));
    expect(l.charges.find((x) => x.uid === "c1")).toMatchObject({ finService: true, heureFin: "19 h 05" });
    expect((await questionsFinService(Date.now() + 3600000)).envoyees).toBe(1);
    await expect(C.repondreFinService(req("agent", { oui: true }))).rejects.toMatchObject({ code: "permission-denied" });
    // Course du soir sans choix : SANGARE (encore en service) plutôt que DJAKI
    const s = await C.demanderCourse(req("agent", { ...demande(), ceSoir: true }));
    expect(base.get(`courses/${s.id}`).data.coursier.uid).toBe("c2");
  });
});

describe("Coursier de l'Abidjanaise sans compte LS (v451)", () => {
  const AZIZ = "abj-ext-m_aziz";
  const ouattara = (data) => ({ auth: { uid: "ouat", nom: "OUATTARA MAGA KOFFI PATRICK", token: { actif: true, c: "CAISSE" } }, data });
  it("choisi seulement par M. OUATTARA (caisse), jamais d'office, jamais par transfert ; pas de notification LS", async () => {
    await expect(C.demanderCourse(req("agent", demande({ coursier: AZIZ })))).rejects.toMatchObject({ code: "permission-denied" });
    for (let i = 0; i < 3; i++) {
      const r = await C.demanderCourse(req("agent", demande({ zone: ["Plateau", "Yopougon", "Abobo"][i] })));
      expect(base.get(`courses/${r.id}`).data.coursier.uid).not.toBe(AZIZ);
    }
    envoyes.length = 0;
    const r = await C.demanderCourse(ouattara(demande({ coursier: AZIZ, zone: "Marcory" })));
    expect(base.get(`courses/${r.id}`).data.coursier).toEqual({ uid: AZIZ, nom: "OUATTARA Aziz" });
    expect(envoyes).toHaveLength(0);
    expect((await C.listerCourses(ouattara({}))).charges.find((x) => x.uid === AZIZ)).toMatchObject({ charge: 1, choisissable: true });
    // Transfert d'un coursier de LS vers lui : refusé ; « autre coursier » par un agent : refusé
    const r2 = await C.demanderCourse(req("agent", demande({ coursier: "c1" })));
    await expect(C.agirCourse(req("c1", { id: r2.id, action: "transferer", coursier: AZIZ }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.agirCourse(req("agent", { id: r2.id, action: "reaffecter", coursier: AZIZ }))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("ses actions dans l'appli de l'Abidjanaise sont appliquées une seule fois ; une action incomplète est refusée", async () => {
    const { appliquerRetoursAbidjanaise } = await import("./coursiers.js");
    ecrire("push_tokens/j-ouat", { uid: "ouat", token: "jeton-ouat" });
    const r = await C.demanderCourse(ouattara(demande({ coursier: AZIZ })));
    const t = Date.now();
    const par = { k: "m_aziz", nom: "OUATTARA Aziz" };
    gerees = [{ id: r.id, data: { gestion: "abidjanaise", retours: [
      { id: "r1", action: "attendre", at: t + 1000, cause: "absent", par },
      { id: "r2", action: "reprendre", at: t + 2000, par },
      { id: "r3", action: "terminer", at: t + 3000, moyen: "moto", remisA: "Accueil", gps: { lat: 5.3, lng: -4, acc: 12 }, pointage: "p1", par },
    ] } }];
    envoyes.length = 0;
    expect(await appliquerRetoursAbidjanaise()).toEqual({ appliques: 3, refuses: 0 });
    const c = base.get(`courses/${r.id}`).data;
    expect(c).toMatchObject({ statut: "faite", retoursAbj: ["r1", "r2", "r3"], fini: { moyen: "moto", remisA: "Accueil", photo: { source: "abidjanaise", pointage: "p1" } } });
    expect(c.histo.some((h) => /appli de L'Abidjanaise par OUATTARA Aziz/.test(h.note || ""))).toBe(true);
    expect(envoyes.some((m) => m.tokens.includes("jeton-ouat") && m.data?.titre === "Votre course est faite")).toBe(true);
    expect(await appliquerRetoursAbidjanaise()).toEqual({ appliques: 0, refuses: 0 });
    // Fin sans moyen : refusée et gardée pour l'appli de l'Abidjanaise
    const r2 = await C.demanderCourse(ouattara(demande({ coursier: AZIZ })));
    gerees = [{ id: r2.id, data: { retours: [{ id: "x1", action: "terminer", at: t + 5000, gps: { lat: 5, lng: -4 }, pointage: "p2", par }] } }];
    expect(await appliquerRetoursAbidjanaise()).toEqual({ appliques: 0, refuses: 1 });
    expect(base.get(`courses/${r2.id}`).data).toMatchObject({ statut: "a_faire", retourRefus: { id: "x1", message: expect.stringMatching(/moto, taxi/) } });
  });
});
