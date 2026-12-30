// « RH aujourd'hui » et recrutement (16/12/2026), base Firestore simulée en mémoire (même banc que remplacements.serveur.test.js).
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
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [p.includes("ok")], getSignedUrl: async () => ["https://lien/cv"] }) }) }) }));
const { COMMANDES_RH_AUJOURDHUI: C } = await import("./rh-aujourdhui.js");
const req = (uid, data, c = "SUP", nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const D = "2026-12-16";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 16, 8, 0)));
  base.clear(); envoyes.length = 0;
  base.set("rh_config/config", { habiliteUids: ["oumou"] });
  base.set("pointage_config/config", { actif: true, heure: "08:00", validateursSites: { Tongon: [{ uid: "stone", nom: "STONE" }] } });
  base.set("caisse_config/personnel", { personnel: [
    { nom: "KONE ALI", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" }, { nom: "BAMBA MOUSSA", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "DIALLO SEYDOU", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" },
  ] });
  base.set(`pointage_jours/${D}_n:KONE ALI`, { date: D, cle: "n:KONE ALI", nom: "KONE ALI", situation: "en_fonction_camion", etat: "declaree", site: "Tongon", declaration: { recuLe: Date.UTC(2026, 11, 16, 7, 30) } });
  base.set(`planning_lignes/2026-12_BAMBA MOUSSA`, { cle: "BAMBA MOUSSA", nom: "BAMBA MOUSSA", mois: "2026-12", j: { 16: { c: "N", s: "Tongon", src: "drive" } } });
  base.set(`planning_lignes/2026-12_DIALLO SEYDOU`, { cle: "DIALLO SEYDOU", nom: "DIALLO SEYDOU", mois: "2026-12", j: { 16: { c: "J", s: "Tongon" } } });
});

describe("RH aujourd'hui (serveur)", () => {
  it("accès : RH nommée et Direction ; refus pour un autre compte", async () => {
    await expect(C.rhAujourdhui(req("x", {}, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await C.rhAujourdhui(req("yte", {}, "SUP", "YTE FATIMAH KPILE"));
    expect(r.date).toBe(D);
    expect(r.heure).toBe("08:00");
  });
  it("à 8 h : chauffeur de jour attendu, poste de nuit pas encore ; « À valider » de Tongon = KONE ALI", async () => {
    const r = await C.rhAujourdhui(req("oumou", {}, "SUP", "KOUMA OUMOU"));
    const noms = (l) => l.map((x) => x.nom).sort();
    expect(noms(r.presences.attendus.filter((x) => x.site === "Tongon"))).toEqual(["DIALLO SEYDOU", "KONE ALI"]);
    expect(noms(r.presences.plusTard)).toEqual(["BAMBA MOUSSA"]);
    const tg = r.parSite.find((x) => x.site === "Tongon");
    expect(tg).toMatchObject({ attendus: 2, a_valider: 1, sans_pointage: 1, confirme: 0, plusTard: 1 });
    expect(r.presences.attendus.find((x) => x.nom === "KONE ALI").superviseur).toBe("STONE");
    // Le superviseur confirme : le total suit
    base.set(`pointage_jours/${D}_n:KONE ALI`, { ...base.get(`pointage_jours/${D}_n:KONE ALI`), etat: "validee" });
    const r2 = await C.rhAujourdhui(req("oumou", {}, "SUP", "KOUMA OUMOU"));
    expect(r2.parSite.find((x) => x.site === "Tongon")).toMatchObject({ a_valider: 0, confirme: 1 });
  });
});

describe("Recrutement (serveur)", () => {
  it("poste, candidature avec CV, revue, entretiens rangés par heure", async () => {
    await expect(C.creerPosteRH(req("x", { intitule: "Chauffeur", site: "Tongon" }, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    const p = await C.creerPosteRH(req("yte", { intitule: "Chauffeur poids lourd", site: "Tongon", responsable: { nom: "YTE FATIMAH KPILE" } }, "SUP", "YTE FATIMAH KPILE"));
    await expect(C.ajouterCandidatureRH(req("yte", { posteId: p.id, nom: "Kone Paul", cni: "CI 0012 3456 78", recuLe: D, telephone: "0700000001", cv: { path: "rh/dossiers/RECRUTEMENT/absent.pdf", pdf: true } }, "SUP", "YTE FATIMAH KPILE"))).rejects.toThrow(/CV/);
    const c1 = await C.ajouterCandidatureRH(req("yte", { posteId: p.id, nom: "Kone Paul", cni: "CI 0012 3456 78", recuLe: D, telephone: "0700000001", cv: { path: "rh/dossiers/RECRUTEMENT/ok.pdf", pdf: true } }, "SUP", "YTE FATIMAH KPILE"));
    const c2 = await C.ajouterCandidatureRH(req("yte", { posteId: p.id, nom: "Yao Marc", cni: "CI0099887766", recuLe: D, telephone: "0700000001" }, "SUP", "YTE FATIMAH KPILE"));
    expect(base.get(`rh_postes/${p.id}`).etat).toBe("candidatures");
    let r = await C.rhAujourdhui(req("yte", {}, "SUP", "YTE FATIMAH KPILE"));
    expect(r.recrutement.postesOuverts).toHaveLength(1);
    expect(r.recrutement.candidaturesAExaminer).toHaveLength(2);
    await C.planifierEntretienRH(req("yte", { candidatureId: c2.id, date: D, heure: "15:00", interlocuteur: "Mme YTE", lieu: "Siège LS" }, "SUP", "YTE FATIMAH KPILE"));
    await C.planifierEntretienRH(req("yte", { candidatureId: c1.id, date: D, heure: "09:30", interlocuteur: "Mme YTE", lien: "https://meet.example/abc" }, "SUP", "YTE FATIMAH KPILE"));
    r = await C.rhAujourdhui(req("yte", {}, "SUP", "YTE FATIMAH KPILE"));
    expect(r.recrutement.entretiens.map((e) => e.candidat)).toEqual(["KONE PAUL", "YAO MARC"]);
    expect(r.recrutement.candidaturesAExaminer).toHaveLength(0);
    expect(r.actions.some((a) => /entretien de 09:30/.test(a.texte))).toBe(true);
    const cv = await C.ouvrirCvRH(req("yte", { id: c1.id }, "SUP", "YTE FATIMAH KPILE"));
    expect(cv.url).toBe("https://lien/cv");
    await expect(C.deciderCandidatureRH(req("yte", { id: c2.id, decision: "refusee" }, "SUP", "YTE FATIMAH KPILE"))).rejects.toThrow(/motif/);
  });

  it("v538 : CNI obligatoire, même CNI signalée, notes des tests et de l'entretien, tests vierges", async () => {
    const yte = (data) => req("yte", data, "SUP", "YTE FATIMAH KPILE");
    const p = await C.creerPosteRH(yte({ intitule: "Chauffeur poids lourd", site: "Tongon" }));
    await expect(C.ajouterCandidatureRH(yte({ posteId: p.id, nom: "Kone Paul", recuLe: D, telephone: "0700000001" }))).rejects.toThrow(/CNI/);
    const c1 = await C.ajouterCandidatureRH(yte({ posteId: p.id, nom: "Kone Paul", cni: "ci-0012 3456 78", recuLe: D, telephone: "0700000001" }));
    expect(c1.dejaVu).toEqual([]);
    expect(base.get(`rh_candidatures/${c1.id}`).cni).toBe("CI0012345678");
    const c2 = await C.ajouterCandidatureRH(yte({ posteId: p.id, nom: "Paul Kone", cni: "CI0012345678", recuLe: D, telephone: "0700000001" }));
    expect(c2.dejaVu.map((x) => x.id)).toEqual([c1.id]);
    // Notes
    await expect(C.noterCandidatureRH(yte({ id: c1.id, type: "test_ecrit", date: D, note: "25", sur: "20" }))).rejects.toThrow(/entre 0 et 20/);
    await expect(C.noterCandidatureRH(yte({ id: c1.id, type: "test_ecrit", date: "2026-12-30", note: "12" }))).rejects.toThrow(/futur/);
    const n1 = await C.noterCandidatureRH(yte({ id: c1.id, type: "test_ecrit", intitule: "Code de la route", date: D, note: "14,5", sur: "20" }));
    await C.noterCandidatureRH(yte({ id: c1.id, type: "test_pratique", date: D, note: "8", sur: "10", appreciation: "bien" }));
    let cand = base.get(`rh_candidatures/${c1.id}`);
    expect(cand.evaluations.map((e) => e.note)).toEqual([14.5, 8]);
    await expect(C.annulerNoteRH(yte({ id: c1.id, evaluationId: n1.id }))).rejects.toThrow(/motif/);
    await C.annulerNoteRH(yte({ id: c1.id, evaluationId: n1.id, motif: "Mauvaise copie" }));
    cand = base.get(`rh_candidatures/${c1.id}`);
    expect(cand.evaluations.find((e) => e.id === n1.id)).toMatchObject({ annulee: true, annulation: { motif: "Mauvaise copie" } });
    // Entretien fait avec une note : la note va aussi sur la candidature
    const ent = await C.planifierEntretienRH(yte({ candidatureId: c1.id, date: D, heure: "09:00", interlocuteur: "Mme YTE", lieu: "Siège LS" }));
    await C.majEntretienRH(yte({ id: ent.id, statut: "fait", note: "15", sur: "20", appreciation: "tres_bien", compteRendu: "Bon candidat" }));
    expect(base.get(`rh_entretiens/${ent.id}`).note).toEqual({ note: 15, sur: 20, appreciation: "tres_bien" });
    expect(base.get(`rh_candidatures/${c1.id}`).evaluations.at(-1)).toMatchObject({ type: "entretien", note: 15, entretienId: ent.id, commentaire: "Bon candidat" });
    // Modifier le n° de CNI
    await expect(C.modifierCandidatureRH(yte({ id: c2.id, cni: "12" }))).rejects.toThrow(/CNI/);
    await C.modifierCandidatureRH(yte({ id: c2.id, cni: "CI 0055 5555 55", nom: "Kone Paul Junior" }));
    expect(base.get(`rh_candidatures/${c2.id}`)).toMatchObject({ cni: "CI0055555555", nom: "KONE PAUL JUNIOR" });
    // Tests vierges
    await expect(C.ajouterTestViergeRH(yte({ titre: "Test écrit", fichier: { path: "rh/tests/absent.pdf", nom: "t.pdf", type: "application/pdf" } }))).rejects.toThrow(/reçu/);
    await expect(C.ajouterTestViergeRH(yte({ titre: "Test écrit", fichier: { path: "photos/ok.pdf", nom: "t.pdf", type: "application/pdf" } }))).rejects.toThrow(/refusé/);
    const t = await C.ajouterTestViergeRH(yte({ titre: "Test écrit chauffeur", categorie: "test_ecrit", fichier: { path: "rh/tests/ok.docx", nom: "Test chauffeur.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } }));
    let l = await C.listerRecrutementRH(yte({}));
    expect(l.testsVierges.map((x) => x.titre)).toEqual(["Test écrit chauffeur"]);
    const o = await C.ouvrirTestViergeRH(yte({ id: t.id }));
    expect(o.url).toBe("https://lien/cv");
    await expect(C.ouvrirTestViergeRH(req("x", { id: t.id }, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.retirerTestViergeRH(yte({ id: t.id }));
    l = await C.listerRecrutementRH(yte({}));
    expect(l.testsVierges).toEqual([]);
  });

  it("v539 : notes sur 100, recrutée (date plus tard), retenue pour plus tard, recrutement annulé", async () => {
    const yte = (data) => req("yte", data, "SUP", "YTE FATIMAH KPILE");
    const p = await C.creerPosteRH(yte({ intitule: "Mécanicien", site: "Tongon" }));
    const c = await C.ajouterCandidatureRH(yte({ posteId: p.id, nom: "Bamba Issa", cni: "CI7777777", recuLe: D, telephone: "0700000001" }));
    await expect(C.noterCandidatureRH(yte({ id: c.id, type: "test_ecrit", date: D, note: "105" }))).rejects.toThrow(/entre 0 et 100/);
    await C.noterCandidatureRH(yte({ id: c.id, type: "test_ecrit", date: D, note: "72" }));
    expect(base.get(`rh_candidatures/${c.id}`).evaluations[0]).toMatchObject({ note: 72, sur: 100 });
    expect((await C.listerRecrutementRH(yte({}))).bareme).toBe(100);
    // Retenue pour plus tard, puis recrutée sans date ; la date vient après
    await C.deciderCandidatureRH(yte({ id: c.id, decision: "reserve" }));
    expect(base.get(`rh_candidatures/${c.id}`).statut).toBe("reserve");
    await C.deciderCandidatureRH(yte({ id: c.id, decision: "embauchee" }));
    expect(base.get(`rh_candidatures/${c.id}`)).toMatchObject({ statut: "embauchee", recrutement: { date: null } });
    await expect(C.dateRecrutementRH(yte({ id: c.id, date: "2026-11-01" }))).rejects.toThrow(/avant la réception/);
    await C.dateRecrutementRH(yte({ id: c.id, date: D }));
    expect(base.get(`rh_candidatures/${c.id}`).recrutement.date).toBe(D);
    await expect(C.planifierEntretienRH(yte({ candidatureId: c.id, date: D, heure: "09:00", interlocuteur: "Mme YTE", lieu: "Siège LS" }))).rejects.toThrow(/close/);
    // Recrutement annulé : motif exigé, retour en « retenue pour plus tard »
    await expect(C.deciderCandidatureRH(yte({ id: c.id, decision: "reserve" }))).rejects.toThrow(/pourquoi/);
    await C.deciderCandidatureRH(yte({ id: c.id, decision: "reserve", note: "Ne s'est pas présenté" }));
    expect(base.get(`rh_candidatures/${c.id}`)).toMatchObject({ statut: "reserve", recrutement: null });
    await expect(C.dateRecrutementRH(yte({ id: c.id, date: D }))).rejects.toThrow(/Recrutée/);
  });
});

describe("Registre des entretiens et des tests (v618)", () => {
  it("retrouve la personne par sa CNI, sinon la crée ; la note peut venir plus tard", async () => {
    await expect(C.enregistrerRegistreRH(req("oumou", { nom: "Yao Koffi", cni: "ci 001-2345", type: "entretien", date: "2026-12-15", poste: "Chauffeur" }, "SUP", "KOUMA OUMOU"))).rejects.toThrow(/téléphone/);
    const r1 = await C.enregistrerRegistreRH(req("oumou", { nom: "Yao Koffi", cni: "ci 001-2345", telephone: "07 01 02 03 04", type: "entretien", date: "2026-12-15", poste: "Chauffeur" }, "SUP", "KOUMA OUMOU"));
    expect(r1.nouvelle).toBe(true);
    const c = base.get(`rh_candidatures/${r1.id}`);
    expect(c).toMatchObject({ nom: "YAO KOFFI", cni: "CI0012345", telephone: "0701020304", poste: "Chauffeur", source: "registre", recuLe: "2026-12-15" });
    expect(c.evaluations[0].note).toBeNull();
    const r2 = await C.enregistrerRegistreRH(req("oumou", { nom: "YAO KOFFI", cni: "CI0012345", type: "test_pratique", date: "2026-12-16", note: "68" }, "SUP", "KOUMA OUMOU"));
    expect(r2).toMatchObject({ nouvelle: false, id: r1.id });
    expect(base.get(`rh_candidatures/${r1.id}`).evaluations.length).toBe(2);
    // même CNI : le téléphone de la fiche suffit ; un nouveau numéro remplace l'ancien (tracé)
    await C.enregistrerRegistreRH(req("oumou", { nom: "YAO KOFFI", cni: "CI0012345", telephone: "0509080706", type: "entretien", date: "2026-12-16" }, "SUP", "KOUMA OUMOU"));
    expect(base.get(`rh_candidatures/${r1.id}`).telephone).toBe("0509080706");
    await C.completerNoteRH(req("oumou", { id: r1.id, evaluationId: c.evaluations[0].id, note: "80" }, "SUP", "KOUMA OUMOU"));
    expect(base.get(`rh_candidatures/${r1.id}`).evaluations[0].note).toBe(80);
    await expect(C.completerNoteRH(req("oumou", { id: r1.id, evaluationId: c.evaluations[0].id, note: "50" }, "SUP", "KOUMA OUMOU"))).rejects.toThrow(/déjà mise/);
    await expect(C.enregistrerRegistreRH(req("oumou", { nom: "YAO KOFFI", cni: "12", type: "entretien", date: "2026-12-15" }, "SUP", "KOUMA OUMOU"))).rejects.toThrow(/CNI/);
    await expect(C.enregistrerRegistreRH(req("oumou", { nom: "YAO KOFFI", cni: "CI0012345", type: "entretien", date: "2026-12-20" }, "SUP", "KOUMA OUMOU"))).rejects.toThrow(/futur/);
    await expect(C.enregistrerRegistreRH(req("intrus", { nom: "YAO KOFFI", cni: "CI0012345", type: "entretien", date: "2026-12-15" }))).rejects.toThrow();
  });
});

describe("Objectifs RH (v626)", () => {
  it("mesure en direct, relevé de 18 h et une seule notification aux deux responsables RH", async () => {
    const { COMMANDES_RH_OBJECTIFS: O, tournerObjectifsRH } = await import("./rh-objectifs.js");
    base.set("utilisateurs/yte", { nom: "YTE FATIMAH KPILE", actif: true });
    base.set("utilisateurs/kouma", { nom: "KOUMA OUMOU", actif: true });
    base.set("utilisateurs/autre", { nom: "KONE BOB", actif: true });
    base.set("push_tokens/t1", { uid: "yte", token: "jeton-yte" });
    base.set("rh_salaries/LS-1", { matricule: "LS-1", nom: "KONE ALI", groupe: "chauffeurs", statut: "actif", contrat: { type: "cdd", fin: "2026-12-01" } });
    base.set("journal_actions/a1", { date: D, uid: "yte", nom: "YTE FATIMAH KPILE", type: "decisionPointage" });
    await expect(O.objectifsRH(req("x", {}, "SUP", "KONE BOB"))).rejects.toMatchObject({ code: "permission-denied" });
    const r = await O.objectifsRH(req("kouma", {}, "SUP", "KOUMA OUMOU"));
    expect(r.objectifs.length).toBe(14);
    expect(r.objectifs.find((o) => o.cle === "contrats").valeur).toBe(1);
    expect(r.activite.find((a) => a.nom === "YTE FATIMAH KPILE").total).toBe(1);
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 16, 18, 0)));
    const t = await tournerObjectifsRH();
    expect(t).toMatchObject({ notifie: true, destinataires: 2 });
    expect(envoyes).toHaveLength(1);
    expect(envoyes[0].tokens).toEqual(["jeton-yte"]);
    expect(envoyes[0].data.titre).toMatch(/Objectifs RH du 16\/12\/2026/);
    expect(envoyes[0].data.url).toBe(`/?module=rh&objectifs=${D}`);
    expect(base.get(`rh_objectifs/${D}`).objectifs).toHaveLength(14);
    expect((await tournerObjectifsRH()).notifie).toBe(false);
    expect(envoyes).toHaveLength(1);
    const h = await O.historiqueObjectifsRH(req("kouma", { mois: "2026-12" }, "SUP", "KOUMA OUMOU"));
    expect(h.releves.map((x) => x.date)).toEqual([D]);
  });
});
