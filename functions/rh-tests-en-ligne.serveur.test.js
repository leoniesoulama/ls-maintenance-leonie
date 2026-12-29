// Tests en ligne des candidats (v594), base Firestore simulée en mémoire (même banc que rh-aujourdhui.serveur.test.js).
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
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop(), ref: docRef(chemin) }),
  set: async (d, o) => { base.set(chemin, o?.merge ? fusion(base.get(chemin), d) : fusion({}, d)); },
  create: async (d) => { if (base.has(chemin)) throw new Error("ALREADY_EXISTS"); base.set(chemin, fusion({}, d)); },
  update: async (d) => { base.set(chemin, fusion(base.get(chemin), d)); },
  delete: async () => { base.delete(chemin); },
});
let auto = 0;
const passe = (d, [champ, op, v]) => (op === "array-contains" ? (d[champ] || []).includes(v) : op === ">=" ? d[champ] >= v : op === "<=" ? d[champ] <= v : op === "==" ? d[champ] === v : v.includes(d[champ]));
// Requête simulée, filtres enchaînables (where().where().get())
const requete = (nom, filtres) => ({
  where: (champ, op, v) => requete(nom, [...filtres, [champ, op, v]]),
  orderBy: () => requete(nom, filtres), limit: () => requete(nom, filtres),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && filtres.every((f) => passe(base.get(k), f)))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
});
const collectionRef = (nom) => ({
  doc: (x) => docRef(`${nom}/${x || `auto${++auto}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  where: (champ, op, valeurs) => requete(nom, [[champ, op, valeurs]]),
  orderBy: () => requete(nom, []),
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
const fichiers = new Map();
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({ file: (p) => ({
  exists: async () => [fichiers.has(p) || p.includes("ok")], getSignedUrl: async () => [`https://lien/${p}`], save: async (b) => { fichiers.set(p, b); },
  download: async () => [fichiers.get(p)], delete: async () => { fichiers.delete(p); },
}) }) }) }));
const { COMMANDES_TESTS_EN_LIGNE: C } = await import("./rh-tests-en-ligne.js");
const req = (uid, data, c = "SUP", nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const yte = (data) => req("yte", data, "SUP", "YTE FATIMAH KPILE");
const sans = (data) => ({ auth: null, data });
const PHOTO = `data:image/jpeg;base64,${Buffer.alloc(5000, 7).toString("base64")}`;
const GPS = { lat: 5.35, lng: -3.98, precision: 15 };
const QUESTIONS = [
  { type: "qcm", texte: "Vitesse maximale en ville ?", choix: ["30 km/h", "50 km/h"], bonne: 1, points: 2 },
  { type: "image", texte: "Que signifie ce panneau ?", choix: ["Stop", "Sens interdit"], bonne: 0, image: { path: "rh/tests-en-ligne/ok.jpg" }, points: 2 },
];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 27, 9, 0)));
  base.clear(); envoyes.length = 0; fichiers.clear();
  base.set("rh_config/config", { habiliteUids: ["oumou"] });
});

describe("Tests en ligne (serveur)", () => {
  it("la RH prépare le test et ouvre une séance ; un autre compte est refusé", async () => {
    await expect(C.enregistrerTestEnLigne(req("x", { titre: "Test chauffeur", questions: QUESTIONS }, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test chauffeur", dureeMin: 20, questions: QUESTIONS }));
    const s = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    expect(s.code).toMatch(/^\d{6}$/);
    expect(s.expire).toBe(Date.UTC(2026, 11, 27, 23, 59, 59));
  });

  it("QCM seuls : le candidat passe le test sans compte, ne voit pas les réponses ; note sur 100 dans sa candidature", async () => {
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test chauffeur", dureeMin: 20, questions: QUESTIONS }));
    const { code } = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    const cand = { nom: "Kouassi Jean", cni: "CI 0012 3456", telephone: "0701020304" };
    await expect(C.testCandidatOuvrir(sans({ code: "000000", ...cand, photo: PHOTO, gps: GPS }))).rejects.toThrow(/Code inconnu/);
    await expect(C.testCandidatOuvrir(sans({ code, ...cand, photo: PHOTO, gps: null }))).rejects.toThrow(/localisation/);
    await expect(C.testCandidatOuvrir(sans({ code, ...cand, photo: "", gps: GPS }))).rejects.toThrow(/photo/);
    const o = await C.testCandidatOuvrir(sans({ code, ...cand, photo: PHOTO, gps: GPS }));
    expect(o.questions.every((q) => !("bonne" in q))).toBe(true);
    expect(o.questions[1].image).toMatch(/^https:\/\/lien\//);
    expect(fichiers.has(`rh/candidats/${o.passageId}.jpg`)).toBe(true);
    await expect(C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: "faux", reponses: {} }))).rejects.toThrow(/introuvable/);
    const [q1, q2] = o.questions;
    const r = await C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: o.jeton, reponses: { [q1.id]: { choix: 1 }, [q2.id]: { choix: 1 } } }));
    expect(r).toEqual({ ok: true });
    const p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p).toMatchObject({ statut: "corrige", note: 50, auto: { points: 2, max: 4 } });
    const c = base.get(`rh_candidatures/${p.candidatureId}`);
    expect(c).toMatchObject({ nom: "KOUASSI JEAN", cni: "CI00123456", statut: "a_examiner", source: "test_en_ligne" });
    expect(c.evaluations[0]).toMatchObject({ type: "test_ecrit", note: 50, sur: 100, intitule: "Test en ligne : Test chauffeur" });
    // Déjà passé : refus
    await expect(C.testCandidatOuvrir(sans({ code, ...cand, photo: PHOTO, gps: GPS }))).rejects.toThrow(/déjà passé/);
  });

  it("réponse écrite : note à la correction par la RH, rattachée à la candidature existante (même CNI)", async () => {
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test atelier", questions: [QUESTIONS[0], { type: "ecrit", texte: "Expliquez la vidange", points: 6 }] }));
    const p0 = { posteId: "", nom: "YAO MARC", cni: "CI99887766", statut: "retenue", at: 1, evaluations: [] };
    base.set("rh_candidatures/c1", p0);
    const { code } = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    const o = await C.testCandidatOuvrir(sans({ code, nom: "Yao Marc", cni: "CI99887766", telephone: "0505050505", photo: PHOTO, gps: GPS }));
    await C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: o.jeton, reponses: { [o.questions[0].id]: { choix: 1 }, [o.questions[1].id]: { texte: "On vide l'huile." } } }));
    let p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p).toMatchObject({ statut: "envoye", note: null, candidatureId: "c1" });
    const lst = await C.listerTestsEnLigne(yte({}));
    expect(lst.passages[0]).toMatchObject({ ecritsANoter: 1 });
    expect(lst.passages[0].reponses).toBeUndefined();
    const r = await C.corrigerPassageTest(yte({ id: o.passageId, notes: { [o.questions[1].id]: "4" } }));
    expect(r.note).toBe(75);
    p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p.statut).toBe("corrige");
    expect(base.get("rh_candidatures/c1").evaluations.at(-1)).toMatchObject({ note: 75, sur: 100 });
    // Nouvelle correction : l'ancienne note est annulée, pas effacée
    await C.corrigerPassageTest(yte({ id: o.passageId, notes: { [o.questions[1].id]: "6" } }));
    const ev = base.get("rh_candidatures/c1").evaluations;
    expect(ev.filter((e) => !e.annulee).map((e) => e.note)).toEqual([100]);
    expect(ev.filter((e) => e.annulee)).toHaveLength(1);
  });

  it("v595 : sortie de l'application = test terminé ; rouvrir le test avec le code le termine aussi", async () => {
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test chauffeur", questions: QUESTIONS }));
    const { code } = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    const a = { nom: "Kone Paul", cni: "CI123456", telephone: "0701020304", photo: PHOTO, gps: GPS };
    const o = await C.testCandidatOuvrir(sans({ code, ...a }));
    await C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: o.jeton, reponses: { [o.questions[0].id]: { choix: 1 } }, sortie: { raison: "sortie", at: 1 } }));
    const p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p).toMatchObject({ statut: "corrige", note: 50, sortie: { raison: "sortie" } });
    expect(p.histo.at(-1).action).toMatch(/quitté l'application/);
    // Un autre candidat ferme l'application puis rouvre avec le code : refus, test terminé sans réponse
    const b = { ...a, nom: "Yao Marc", cni: "CI999888" };
    const o2 = await C.testCandidatOuvrir(sans({ code, ...b }));
    await expect(C.testCandidatOuvrir(sans({ code, ...b }))).rejects.toThrow(/quitté l'application/);
    expect(base.get(`rh_passages_test/${o2.passageId}`)).toMatchObject({ statut: "corrige", note: 0, sortie: { raison: "rouvert" } });
    await expect(C.testCandidatOuvrir(sans({ code, ...b }))).rejects.toThrow(/déjà passé/);
  });

  it("séance fermée : plus de test possible", async () => {
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test chauffeur", questions: QUESTIONS }));
    const s = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    await C.fermerSeanceTest(yte({ id: s.id }));
    await expect(C.testCandidatOuvrir(sans({ code: s.code, nom: "Kone Paul", cni: "CI123456", telephone: "0701020304", photo: PHOTO, gps: GPS }))).rejects.toThrow(/Code inconnu/);
  });

  it("v596 : réponse orale envoyée en morceaux, une seule fois ; hésitations mesurées ; notée par la RH", async () => {
    const t = await C.enregistrerTestEnLigne(yte({ titre: "Test oral", questions: [QUESTIONS[0], { type: "oral", texte: "Présentez-vous", points: 8, dureeOral: 60 }] }));
    const { code } = await C.ouvrirSeanceTest(yte({ testId: t.id }));
    expect(await C.testCandidatInfo(sans({ code }))).toMatchObject({ titre: "Test oral", oral: 1, nbQuestions: 2 });
    await expect(C.testCandidatInfo(sans({ code: "999999" }))).rejects.toThrow(/Code inconnu/);
    const o = await C.testCandidatOuvrir(sans({ code, nom: "Kone Paul", cni: "CI123456", telephone: "0701020304", photo: PHOTO, gps: GPS }));
    const qo = o.questions[1];
    expect(qo).toMatchObject({ type: "oral", dureeOral: 60 });
    const b64 = Buffer.alloc(9000, 3).toString("base64");
    const niveaux = [...Array(20).fill(2), ...Array(80).fill(45)];
    const base0 = { passageId: o.passageId, jeton: o.jeton, questionId: qo.id, envoi: "e1", mime: "audio/webm;codecs=opus", parties: 2 };
    await expect(C.testCandidatOral(sans({ ...base0, jeton: "x", partie: 0, morceau: b64.slice(0, 6000) }))).rejects.toThrow(/introuvable/);
    await expect(C.testCandidatOral(sans({ ...base0, questionId: o.questions[0].id, partie: 0, morceau: "AAAA" }))).rejects.toThrow(/Question introuvable/);
    expect(await C.testCandidatOral(sans({ ...base0, partie: 0, morceau: b64.slice(0, 6000) }))).toMatchObject({ partie: 0 });
    expect(await C.testCandidatOral(sans({ ...base0, partie: 1, morceau: b64.slice(6000), niveaux, reflexion: 4000 }))).toEqual({ ok: true });
    let p = base.get(`rh_passages_test/${o.passageId}`);
    const or = p.oraux[qo.id];
    expect(or).toMatchObject({ path: `rh/candidats/oral/${o.passageId}/${qo.id}.webm`, mime: "audio/webm", octets: 9000, mesures: { niveau: "fluide", delaiDebut: 2000, reflexion: 4000 } });
    expect(fichiers.get(or.path).length).toBe(9000);
    expect([...fichiers.keys()].some((k) => k.includes(".part"))).toBe(false);
    // Renvoi du même envoi : accepté sans rien changer ; nouvel enregistrement : refusé
    expect(await C.testCandidatOral(sans({ ...base0, partie: 1, morceau: b64.slice(6000) }))).toMatchObject({ deja: true });
    await expect(C.testCandidatOral(sans({ ...base0, envoi: "e2", parties: 1, partie: 0, morceau: b64 }))).rejects.toThrow(/une seule réponse orale/);
    await C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: o.jeton, reponses: { [o.questions[0].id]: { choix: 1 } } }));
    p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p).toMatchObject({ statut: "envoye", note: null });
    const lst = await C.listerTestsEnLigne(yte({}));
    expect(lst.passages[0]).toMatchObject({ ecritsANoter: 1, nbOraux: 1 });
    const fiche = await C.passageTestEnLigne(yte({ id: o.passageId }));
    expect(fiche.audios[qo.id]).toMatch(/^https:\/\/lien\//);
    const r = await C.corrigerPassageTest(yte({ id: o.passageId, notes: { [qo.id]: "6" } }));
    expect(r.note).toBe(80);
    // Test terminé depuis longtemps : plus d'envoi
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 27, 10, 0)));
    base.set(`rh_passages_test/${o.passageId}`, { ...base.get(`rh_passages_test/${o.passageId}`), oraux: {} });
    await expect(C.testCandidatOral(sans({ ...base0, envoi: "e3", parties: 1, partie: 0, morceau: b64 }))).rejects.toThrow(/terminé/);
  });

  it("v606 : la RH installe le modèle « superviseur de maintenance » ; réponses mélangées pour le candidat, correction juste", async () => {
    await expect(C.installerModeleTestRH(req("x", { modele: "superviseur_maintenance" }, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.installerModeleTestRH(yte({ modele: "inconnu" }))).rejects.toThrow(/inconnu/);
    const r = await C.installerModeleTestRH(yte({ modele: "superviseur_maintenance" }));
    const t = base.get(`rh_tests_en_ligne/${r.id}`);
    expect(t).toMatchObject({ modele: "superviseur_maintenance", melanger: true, dureeMin: 90 });
    expect(t.questions).toHaveLength(61);
    expect(fichiers.has("rh/tests-en-ligne/modeles/superviseur_maintenance/pneus.jpg")).toBe(true);
    expect(t.questions.find((q) => q.id === "b01").image.path).toBe("rh/tests-en-ligne/modeles/superviseur_maintenance/pneus.jpg");
    // Déjà installé : le même test revient
    expect(await C.installerModeleTestRH(yte({ modele: "superviseur_maintenance" }))).toMatchObject({ id: r.id, deja: true });
    const lst = await C.listerTestsEnLigne(yte({}));
    expect(lst.modeles[0]).toMatchObject({ id: "superviseur_maintenance", installe: r.id, nbQuestions: 61, total: 100 });
    // Le candidat : ni bonne réponse ni corrigé ; ses réponses justes donnent tous les points des QCM
    const { code } = await C.ouvrirSeanceTest(yte({ testId: r.id }));
    const o = await C.testCandidatOuvrir(sans({ code, nom: "Yao Marc", cni: "CI11223344", telephone: "0505050505", photo: PHOTO, gps: GPS }));
    expect(o.questions.every((q) => !("bonne" in q) && !("corrige" in q))).toBe(true);
    expect(o.questions.find((q) => q.id === "b30")).toMatchObject({ type: "ecrit", partie: "Partie B – Lecture d'images" });
    expect(o.questions.find((q) => q.id === "b30").image).toMatch(/^https:\/\/lien\//);
    const p0 = base.get(`rh_passages_test/${o.passageId}`);
    const justes = Object.fromEntries(p0.questions.filter((q) => q.choix.length).map((q) => [q.id, { choix: q.bonne }]));
    await C.testCandidatEnvoyer(sans({ passageId: o.passageId, jeton: o.jeton, reponses: justes }));
    const p = base.get(`rh_passages_test/${o.passageId}`);
    expect(p.auto.points).toBe(p.auto.max);
    expect(p.auto.max).toBe(65);
    const f = await C.passageTestEnLigne(yte({ id: o.passageId }));
    expect(f.guideRh).toMatch(/70\/100/);
  });
  it("v607 / v609 : les modèles s'installent tout seuls à la première ouverture, une seule fois, jamais après un retrait", async () => {
    const l1 = await C.listerTestsEnLigne(yte({}));
    expect(l1.tests.map((t) => t.id).sort()).toEqual(["modele-superviseur_maintenance", "modele-superviseur_operationnel"]);
    expect(l1.tests.find((t) => t.id === "modele-superviseur_maintenance")).toMatchObject({ modele: "superviseur_maintenance", total: 100 });
    expect(l1.tests.find((t) => t.id === "modele-superviseur_operationnel")).toMatchObject({ modele: "superviseur_operationnel", total: 100 });
    expect(l1.modeles.find((m) => m.id === "superviseur_maintenance").installe).toBe("modele-superviseur_maintenance");
    expect(base.get("rh_tests_en_ligne/modele-superviseur_maintenance").histo[0].action).toMatch(/automatiquement/);
    expect((await C.listerTestsEnLigne(yte({}))).tests).toHaveLength(2);
    await C.retirerTestEnLigne(yte({ id: "modele-superviseur_maintenance" }));
    const l3 = await C.listerTestsEnLigne(yte({}));
    expect(l3.tests.map((t) => t.id)).toEqual(["modele-superviseur_operationnel"]);
    expect(l3.modeles.find((m) => m.id === "superviseur_maintenance").installe).toBe(null);
    // Prêt à servir : une séance s'ouvre tout de suite, avec chacun des deux tests
    const r = await C.installerModeleTestRH(yte({ modele: "superviseur_maintenance" }));
    const { code } = await C.ouvrirSeanceTest(yte({ testId: r.id }));
    expect(code).toMatch(/^\d{6}$/);
    const s2 = await C.ouvrirSeanceTest(yte({ testId: "modele-superviseur_operationnel" }));
    expect(s2.code).toMatch(/^\d{6}$/);
    expect(s2.code).not.toBe(code);
  });
});
