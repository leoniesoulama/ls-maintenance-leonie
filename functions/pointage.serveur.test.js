// Planificateur et commandes du pointage, avec une base Firestore simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map(); // chemin → données
const envoyes = [];
const fusion = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    // Chemin pointé (« soir.compteurFin ») : comme Firestore, met à jour le champ imbriqué
    if (k.includes(".")) { const [a, c] = k.split("."); r[a] = { ...(r[a] || {}), [c]: v && typeof v === "object" && v.__union ? [...((r[a] || {})[c] || []), ...v.__union] : v }; continue; }
    if (v === "__suppr") { delete r[k]; continue; }
    r[k] = v && typeof v === "object" && v.__union ? [...(r[k] || []), ...v.__union] : v;
  }
  return r;
};
const docRef = (chemin) => ({
  path: chemin,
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
  limit: () => requete(nom, filtres),
  select: () => requete(nom, filtres),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && filtres.every((f) => passe(base.get(k), f)))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
});
const collectionRef = (nom) => ({
  doc: (x) => docRef(`${nom}/${x || `auto${++auto}`}`),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
  where: (champ, op, valeurs) => requete(nom, [[champ, op, valeurs]]),
});
const db = {
  doc: docRef,
  collection: collectionRef,
  batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => r.set(d, o)), update: (r, d) => ops.push(() => r.update(d)), commit: async () => { for (const f of ops) await f(); } }; },
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => r.set(d, o), update: (r, d) => r.update(d), delete: (r) => r.delete() }),
};
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { serverTimestamp: () => "maintenant", arrayUnion: (...x) => ({ __union: x }), delete: () => "__suppr" },
  Timestamp: { fromMillis: (ms) => ({ ms, toMillis: () => ms }) },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => { envoyes.push(m); return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) }; } }),
}));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({ file: (p) => ({ exists: async () => [!p.includes("absent")] }) }) }) }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));

const { tournerRappels, tournerAlertesJours, tournerListeNonPointes, tournerAlertesRotation, COMMANDES_POINTAGE } = await import("./pointage.js");

const t = (h, m = 0) => Date.UTC(2026, 9, 14, h, m);
const PHOTO = { id: "p", path: "photos/pointage/p.jpg", url: "https://firebasestorage.googleapis.com/p" };
import { estResponsableNomme } from "./shared/pointage/index.js";
// Localisation obligatoire pour tous (12/12/2026) : position par défaut, sauf si le test en donne une (ou null)
const GPS_TEST = { lat: 9.53, lng: -5.63, precision: 20 };
const avecGps = (d) => (d && d.situation && !("gps" in d) ? { ...d, gps: GPS_TEST } : d);
const req = (uid, data, c = "SUP") => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data: avecGps(data) });

beforeEach(() => {
  // Les déclarations prennent la date du jour : on fixe l'horloge au 14/10/2026
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 12, 0)));
  base.clear(); envoyes.length = 0;
  base.set("pointage_config/config", { actif: true, sitesPilotes: [], superviseurs: [{ uid: "sup1", nom: "ASSEKE" }, { uid: "sup2", nom: "SEKA" }] });
  base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1" }, { cle: "n:yao-paul", nom: "YAO PAUL", uid: null }] });
  // Processus de Mme SOULAMA (08/11/2026) : seules les personnes planifiées par la RH sont attendues
  for (const nom of ["KOUASSI JEAN", "YAO PAUL"]) base.set(`planning/${nom}`, { nom, poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-09-01" });
  for (const uid of ["ch1", "sup1", "sup2"]) base.set(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
  // Responsables : Équipe du jour ouverte avec leur code personnel (functions/code-personnel.js)
  for (const uid of ["sup1", "sup2"]) base.set(`deverrouillages/${uid}`, { pointage: { toMillis: () => Date.now() + 3600000 } });
});

describe("hors connexion (TEC-03, TEC-04, REC34, REC46)", () => {
  const matin = Date.UTC(2026, 9, 13, 8, 30);
  const decl = (o = {}) => ({ site: "Tongon", situation: "repos", photo: PHOTO, horsLigneId: "h1", heureAppareil: matin, depuisFile: true, ...o });
  const soir = "pointage_jours/2026-10-13_u:ch1";
  it("garde la date de saisie, signale l'envoi tardif ; reçue deux fois, une seule prise en compte", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    const j = base.get(soir);
    expect(j).toMatchObject({ date: "2026-10-13", etat: "declaree", situation: "repos", horsLigneIds: ["h1"] });
    expect(j.declaration).toMatchObject({ horsLigne: true, horlogeSuspecte: false, heureAppareil: matin });
    expect(j.histo).toHaveLength(1);
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
  });
  it("une journée « non renseignée » se complète ; le soir suit le matin ; un relevé plus récent du camion reste le dernier", async () => {
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", etat: "non_renseignee" });
    base.set("pointage_compteurs/1791LR01", { valeur: 5000, date: "2026-10-14" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 4000 })));
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { photo: PHOTO, compteurFin: 4100, horsLigneId: "h2", heureAppareil: matin + 3600000, depuisFile: true }));
    expect(base.get(soir)).toMatchObject({ etat: "declaree", soir: { etat: "declaree", compteurFin: 4100 } });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 5000, date: "2026-10-14" });
  });
  it("ce qui ne peut être retenu n'est pas perdu : journée confirmée, autre déclaration, trop ancienne ; rejouée, une seule trace", async () => {
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", uid: "ch1", etat: "validee", situation: "repos" });
    const r = await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    expect(r.nonRetenue).toMatch(/confirmée/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl()));
    expect(base.get(soir).tentatives).toHaveLength(1);
    expect(base.get(soir)).toMatchObject({ etat: "validee" });
    base.set(soir, { date: "2026-10-13", cle: "u:ch1", etat: "declaree", situation: "mission", declaration: { par: { uid: "sup1" }, recuLe: matin + 60000 } });
    // Jamais deux pointages le même jour (13/12/2026) : la déclaration de la file est gardée, non retenue
    expect((await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ horsLigneId: "h3" })))).nonRetenue).toMatch(/déjà pointé/);
    expect(base.get(soir).situation).toBe("mission");
    const vieux = Date.UTC(2026, 9, 1, 8);
    expect((await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ horsLigneId: "h4", heureAppareil: vieux })))).nonRetenue).toMatch(/trop ancienne/);
    expect(base.get("pointage_jours/2026-10-01_u:ch1")).toMatchObject({ etat: "non_renseignee", tentatives: [expect.objectContaining({ id: "h4" })] });
  });
  it("heure du téléphone dans le futur : date du serveur et anomalie ; hors reprise de file, un refus reste un refus", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ heureAppareil: Date.UTC(2026, 9, 20, 8) })));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").declaration).toMatchObject({ horlogeSuspecte: true });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }))).rejects.toThrow(/déjà pointé/);
    base.delete("pointage_jours/2026-10-14_u:ch1");
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos" }))).rejects.toThrow(/Photo/);
  });
  it("pointage assisté repris de la file : date de saisie gardée, non retenu = sur la journée de la personne, jamais pour un non-responsable", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", motifAssistance: "Sans téléphone" })));
    expect(base.get("pointage_jours/2026-10-13_n:yao-paul").declaration).toMatchObject({ assiste: true, horsLigne: true, par: { uid: "sup1" } });
    base.set("pointage_jours/2026-10-12_n:yao-paul", { date: "2026-10-12", etat: "validee" });
    const r = await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", motifAssistance: "Sans téléphone", horsLigneId: "h9", heureAppareil: Date.UTC(2026, 9, 12, 9) })));
    expect(r.nonRetenue).toMatch(/confirmée/);
    expect(base.get("pointage_jours/2026-10-12_n:yao-paul").tentatives[0]).toMatchObject({ id: "h9", par: { uid: "sup1" } });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ cle: "n:yao-paul", motifAssistance: "x", horsLigneId: "h10" })))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("planning : jamais bloquant (08/11/2026), mais localisation exigée en cas d'écart (09/11/2026) ; au travail un jour de repos au planning → écart signalé ; non planifié pointable", async () => {
    base.set("planning_lignes/2026-10_KOUASSI JEAN", { cle: "KOUASSI JEAN", mois: "2026-10", j: { 14: { c: "R" } } });
    // 09/11/2026 : écart avec le planning → localisation obligatoire
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 10, photo: PHOTO, gps: null })))
      .rejects.toThrow(/localisation/i);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 10, photo: PHOTO, gps: { lat: 9.4, lng: -5.6, precision: 20 } }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").ecartPlanning).toMatch(/planning/);
    base.delete("planning/YAO PAUL");
    // Pointage assisté : écart avec le planning accepté (12/12/2026 : la localisation du téléphone reste obligatoire pour tous)
    base.set("planning_lignes/2026-10_YAO PAUL", { cle: "YAO PAUL", mois: "2026-10", j: { 14: { c: "J" } } });
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Sans téléphone" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").situation).toBe("repos");
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").ecartPlanning).toBe("Travail prévu au planning");
  });
  it("alerte J20 puis J22 : une seule alerte, notifiée à chaque palier ; close au repos confirmé", async () => {
    base.set("pointage_config/config", { actif: true, sitesPilotes: [], enServiceDepuis: "2026-09-01", superviseurs: [{ uid: "sup1", nom: "ASSEKE" }] });
    const midi = (j) => Date.UTC(2026, 8, j, 23);
    for (let i = 1; i <= 20; i++) { const d = `2026-09-${String(i).padStart(2, "0")}`; base.set(`pointage_jours/${d}_u:ch1`, { date: d, cle: "u:ch1", etat: "declaree", situation: "mission" }); }
    await tournerAlertesJours(midi(20));
    await tournerAlertesJours(midi(20));
    const id = "pointage_alertes/u:ch1_2026-09-01";
    expect(base.get(id)).toMatchObject({ n: 20, palier: 20, statut: "active", incomplet: true });
    expect(envoyes).toHaveLength(1);
    for (const j of [21, 22]) base.set(`pointage_jours/2026-09-${j}_u:ch1`, { date: `2026-09-${j}`, cle: "u:ch1", etat: "validee", situation: "sans_camion" });
    await tournerAlertesJours(midi(22));
    expect(base.get(id)).toMatchObject({ n: 22, palier: 22 });
    expect(envoyes).toHaveLength(2);
    expect(envoyes[1].data.corps).not.toMatch(/malad|repos :/i);
    base.set("pointage_jours/2026-09-23_u:ch1", { date: "2026-09-23", cle: "u:ch1", etat: "validee", situation: "repos" });
    await tournerAlertesJours(midi(23));
    expect(base.get(id).statut).toBe("close");
    expect(envoyes).toHaveLength(2);
  });
  it("pointage assisté : jamais antidaté", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ cle: "n:yao-paul", depuisFile: false, motifAssistance: "Sans téléphone" })));
    expect(base.has("pointage_jours/2026-10-14_n:yao-paul")).toBe(true);
    expect(base.has("pointage_jours/2026-10-13_n:yao-paul")).toBe(false);
  });
});

describe("planificateur du pointage (matin 8 h, soir 21 h)", () => {
  it("rien avant 8 h ; à 8 h : notification au chauffeur, alerte aux deux responsables pour la personne sans compte", async () => {
    expect((await tournerRappels(t(7, 50))).personnes).toBe(0);
    await tournerRappels(t(8, 0));
    expect(envoyes.map((e) => e.tokens)).toEqual([["jeton-ch1"], ["jeton-sup1", "jeton-sup2"]]);
    expect(envoyes[1].data.corps).toContain("YAO PAUL");
    expect(base.get("pointage_jours/2026-10-14_u:ch1").rappels).toHaveLength(1);
  });
  it("congé validé par les RH : ni rappel ni « non renseignée » ; un congé en attente ne dispense pas", async () => {
    base.set("rh_conges/c1", { agent: "Kouassi  Jean", nature: "exceptionnel", statut: "accorde", motif: "Mariage", jours: ["2026-10-14"] });
    base.set("rh_conges/c2", { agent: "YAO PAUL", nature: "exceptionnel", statut: "attente", jours: ["2026-10-14"] });
    await tournerRappels(t(8, 0));
    expect(envoyes.some((e) => e.tokens.includes("jeton-ch1"))).toBe(false);
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").rappels).toHaveLength(1);
    await tournerRappels(t(20, 5));
    expect(base.has("pointage_jours/2026-10-14_u:ch1")).toBe(false);
    // Le responsable reçoit la clé, jamais la nature ni le motif
    expect(await COMMANDES_POINTAGE.congesDuJourPointage(req("sup1", {}))).toEqual({ cles: ["u:ch1"] });
    await expect(COMMANDES_POINTAGE.congesDuJourPointage(req("ch1", {}))).rejects.toThrow(/responsables/);
  });
  it("mise en service datée par le serveur : une valeur envoyée par l'écran est ignorée", async () => {
    base.set("pointage_config/config", { actif: false });
    base.set("deverrouillages/dg", { pointage: { toMillis: () => Date.now() + 3600000 } });
    await COMMANDES_POINTAGE.enregistrerConfigPointage(req("dg", { actif: true, enServiceDepuis: "2020-01-01" }, "DG"));
    expect(base.get("pointage_config/config")).toMatchObject({ enServiceDepuis: "2026-10-14", arreteLe: null });
    await COMMANDES_POINTAGE.enregistrerConfigPointage(req("dg", { actif: false }, "DG"));
    expect(base.get("pointage_config/config")).toMatchObject({ enServiceDepuis: "2026-10-14", arreteLe: "2026-10-14" });
  });
  it("un seul envoi par rang ; une réponse arrête les rappels", async () => {
    await tournerRappels(t(8, 0));
    await tournerRappels(t(8, 10));
    expect(envoyes).toHaveLength(2);
    await COMMANDES_POINTAGE.declarerSituation({ ...req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }), data: { site: "Tongon", situation: "repos", photo: PHOTO, gps: GPS_TEST } });
    await tournerRappels(t(8, 30));
    expect(envoyes.some((e) => e.tokens.includes("jeton-ch1") && e.data.titre.includes("Rappel"))).toBe(false);
  });
  it("16/12 : journée complète confirmée le soir, kilométrage facultatif ; panne qui a bloqué la journée → ticket et notification à tout le monde", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 16, 18, 0)));
    base.set("ops_config/config", { superviseurs: [{ uid: "sup2", nom: "SEKA", sites: ["Tongon"] }] });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO, gps: { lat: 9.6, lng: -5.4, precision: 20 } }));
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { photo: PHOTO }))).rejects.toThrow(/journée complète/);
    envoyes.length = 0;
    const r = await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { photo: PHOTO, journee: { reponse: "panne", motif: "Moteur", empeche: true } }));
    expect(r.panneBloquante).toBe(true);
    const j = base.get("pointage_jours/2026-12-16_u:ch1");
    expect(j.soir).toMatchObject({ compteurFin: null, panne: true, journee: { complete: false, motif: "Moteur" } });
    expect(envoyes.some((e) => /Panne/.test(e.data.titre))).toBe(true);
    expect([...base.keys()].some((k) => k.startsWith("entries/") && base.get(k).type === "panne" && base.get(k).camion === "1791LR01")).toBe(true);
    // Correction : panne sans effet sur la journée → plus de ration réduite, pas de nouvelle notification
    envoyes.length = 0;
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { photo: PHOTO, compteurFin: 120150, journee: { reponse: "panne", motif: "Moteur", empeche: false } }));
    expect(base.get("pointage_jours/2026-12-16_u:ch1").soir).toMatchObject({ compteurFin: 120150, panne: false, journee: { complete: true } });
    expect(envoyes.some((e) => /Panne/.test(e.data?.titre || ""))).toBe(false);
  });
  it("à 20 h : « non renseignée » (jamais une absence) et point aux responsables", async () => {
    await tournerRappels(t(20, 5));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").etat).toBe("non_renseignee");
    expect(envoyes.at(-1).data.titre).toContain("non renseignée");
  });
  it("soir : rappel seulement après une situation de travail, arrêt après la fin de journée", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO }));
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "malade", motifAssistance: "Pas de téléphone" }));
    envoyes.length = 0;
    await tournerRappels(t(21, 0));
    expect(envoyes.map((e) => e.tokens)).toEqual([["jeton-ch1"]]);
    expect(envoyes[0].data.titre).toContain("soir");
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 119000, photo: PHOTO }))).rejects.toThrow(/inférieur/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 120180, photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").soir.compteurFin).toBe(120180);
    expect(base.get("pointage_compteurs/1791LR01").valeur).toBe(120180);
    envoyes.length = 0;
    await tournerRappels(t(21, 30));
    expect(envoyes).toHaveLength(0);
  });
  it("changement de camion pendant la journée (13/11/2026) : fin sur le nouveau camion, les deux relevés mis à jour", async () => {
    base.set("pointage_compteurs/AA025BJ01", { vehicule: "AA-025-BJ01", valeur: 44900, unite: "km", date: "2026-10-12", cle: "u:autre" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO }));
    // Sans changement déclaré : refusé, avec l'indication à suivre
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, photo: PHOTO }))).rejects.toThrow(/changé de camion/);
    const ch = { vehicule: "AA-025-BJ01", unite: "km", compteurRemise: 120150, compteurPrise: 45000 };
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, changement: { ...ch, compteurPrise: 44000 }, photo: PHOTO }))).rejects.toThrow(/dernier relevé/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45200, changement: ch, photo: PHOTO }));
    const j = base.get("pointage_jours/2026-10-14_u:ch1");
    expect(j.soir).toMatchObject({ compteurFin: 45200, changement: { vehicule: "AA-025-BJ01", compteurRemise: 120150, compteurPrise: 45000 } });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 120150, fin: true });
    expect(base.get("pointage_compteurs/AA025BJ01")).toMatchObject({ valeur: 45200, fin: true, avant: 44900, cle: "u:ch1" });
    // Correction de la même fin de journée : toujours contrôlée par le relevé d'avant du nouveau camion
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { compteurFin: 45250, changement: ch, photo: PHOTO }));
    expect(base.get("pointage_compteurs/AA025BJ01").valeur).toBe(45250);
  });
  it("tous les superviseurs sont responsables de tous les sites ; un autre compte ne peut pas pointer pour quelqu'un", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "test test" })))
      .rejects.toThrow(/responsable/);
    await COMMANDES_POINTAGE.declarerSituation(req("sup2", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }));
    const j = base.get("pointage_jours/2026-10-14_n:yao-paul");
    expect(j.superviseurUids).toEqual(["sup1", "sup2"]);
    expect(j.declaration.assiste).toBe(true);
    await COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_n:yao-paul", decision: "valider" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").etat).toBe("validee");
  });
});

describe("code personnel des responsables", () => {
  it("sans ouverture avec le code (ou après 12 h), un responsable ne peut ni pointer pour quelqu'un ni confirmer", async () => {
    base.delete("deverrouillages/sup1");
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" })))
      .rejects.toThrow(/Code personnel/);
    base.set("deverrouillages/sup1", { pointage: { toMillis: () => Date.now() - 1 } });
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_n:yao-paul", decision: "valider" }))).rejects.toThrow(/Code personnel/);
  });
  it("Mme YTE (RH) lit tout mais ne pointe pas et ne confirme pas, même inscrite parmi les superviseurs (13/12/2026)", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("autre", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" })))
      .rejects.toThrow(/responsable/);
    base.set("deverrouillages/yte fatimah kpile", { pointage: { toMillis: () => Date.now() + 60000 } });
    const cfg = base.get("pointage_config/config") || {};
    base.set("pointage_config/config", { ...cfg, superviseurUids: [...(cfg.superviseurUids || []), "yte fatimah kpile"] });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("yte fatimah kpile", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" })))
      .rejects.toThrow(/responsable/);
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }));
    await expect(COMMANDES_POINTAGE.decisionPointage(req("yte fatimah kpile", { id: "2026-10-14_n:yao-paul", decision: "valider" }))).rejects.toThrow(/responsable/i);
    await expect(COMMANDES_POINTAGE.enregistrerConfigPointage(req("yte fatimah kpile", {}))).rejects.toThrow(/Direction/);
    expect(estResponsableNomme("TANO AXELLE MARIE-ANDREE")).toBe(false);
    expect(estResponsableNomme("KONE TILOKENI")).toBe(false);
    base.set("pointage_config/config", cfg);
    base.delete("pointage_jours/2026-10-14_n:yao-paul");
  });
  it("la Direction n'a pas besoin du code : une connexion suffit (décision du 16/10/2026)", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("dg1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }, "DG"));
    await COMMANDES_POINTAGE.decisionPointage(req("dg1", { id: "2026-10-14_n:yao-paul", decision: "valider" }, "DG"));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").etat).toBe("validee");
  });
});

describe("valideur des pointages par site (Mme SOULAMA, 14/12/2026)", () => {
  const jour = (site) => ({ date: "2026-10-14", cle: "n:yao-paul", nom: "YAO PAUL", uid: null, etat: "declaree", site, situation: "sans_camion", superviseurUids: [] });
  const id = "2026-10-14_n:yao-paul";
  beforeEach(() => {
    const cfg = base.get("pointage_config/config");
    base.set("pointage_config/config", { ...cfg, validateursSites: { Tongon: [{ uid: "sup2", nom: "SEKA" }], "Siège LS": [{ uid: "yte fatimah kpile", nom: "YTE FATIMAH KPILE" }] } });
    base.set("deverrouillages/yte fatimah kpile", { pointage: { toMillis: () => Date.now() + 60000 } });
  });
  it("à Tongon, seul le valideur désigné confirme ; un autre superviseur est refusé avec le nom du valideur", async () => {
    base.set(`pointage_jours/${id}`, jour("Tongon"));
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id, decision: "valider" }))).rejects.toThrow(/validés par SEKA/);
    await COMMANDES_POINTAGE.decisionPointage(req("sup2", { id, decision: "valider" }));
    expect(base.get(`pointage_jours/${id}`).etat).toBe("validee");
  });
  it("au siège, Mme YTE (RH) confirme ; ailleurs elle reste en lecture ; la Direction supplée partout", async () => {
    base.set(`pointage_jours/${id}`, jour("Siège LS"));
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id, decision: "valider" }))).rejects.toThrow(/YTE FATIMAH KPILE/);
    await COMMANDES_POINTAGE.decisionPointage(req("yte fatimah kpile", { id, decision: "valider" }));
    expect(base.get(`pointage_jours/${id}`).etat).toBe("validee");
    base.set(`pointage_jours/${id}`, jour("Nassian"));
    await expect(COMMANDES_POINTAGE.decisionPointage(req("yte fatimah kpile", { id, decision: "valider" }))).rejects.toThrow(/responsable/i);
    // Site sans valideur désigné : tout responsable du Pointage
    await COMMANDES_POINTAGE.decisionPointage(req("sup1", { id, decision: "valider" }));
    base.set(`pointage_jours/${id}`, jour("Tongon"));
    await COMMANDES_POINTAGE.decisionPointage(req("dg1", { id, decision: "valider" }, "DG"));
    expect(base.get(`pointage_jours/${id}`).etat).toBe("validee");
  });
  it("v481 : Mme YTE confirme sa propre journée au siège et les coursiers ; personne d'autre (sauf support) pour les coursiers", async () => {
    base.set(`pointage_jours/2026-10-14_u:yte fatimah kpile`, { ...jour("Siège LS"), cle: "u:yte fatimah kpile", nom: "YTE FATIMAH KPILE", uid: "yte fatimah kpile" });
    await COMMANDES_POINTAGE.decisionPointage(req("yte fatimah kpile", { id: "2026-10-14_u:yte fatimah kpile", decision: "valider" }));
    expect(base.get("pointage_jours/2026-10-14_u:yte fatimah kpile")).toMatchObject({ etat: "validee", decision: { soiMeme: true } });
    // Un valideur ne confirme jamais sa propre journée sur un autre site, ni un simple superviseur
    base.set("pointage_jours/2026-10-14_u:sup1", { ...jour("Nassian"), cle: "u:sup1", nom: "SUP1", uid: "sup1" });
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_u:sup1", decision: "valider" }))).rejects.toThrow(/propre journée/);
    // Coursier : Mme YTE oui, la Direction non
    base.set("utilisateurs/cour1", { nom: "DJAKI KOFFI", poste: "COURSIER", actif: true });
    base.set("pointage_jours/2026-10-14_u:cour1", { ...jour("Siège LS"), cle: "u:cour1", nom: "DJAKI KOFFI", uid: "cour1" });
    await expect(COMMANDES_POINTAGE.decisionPointage(req("dg1", { id: "2026-10-14_u:cour1", decision: "valider" }, "DG"))).rejects.toThrow(/YTE FATIMAH KPILE/);
    await COMMANDES_POINTAGE.decisionPointage(req("yte fatimah kpile", { id: "2026-10-14_u:cour1", decision: "valider" }));
    expect(base.get("pointage_jours/2026-10-14_u:cour1").etat).toBe("validee");
  });
  it("une ancienne version de l'écran des Réglages ne retire pas les valideurs", async () => {
    await COMMANDES_POINTAGE.enregistrerConfigPointage(req("dg1", { actif: true, superviseurs: [{ uid: "sup1", nom: "ASSEKE" }] }, "DG"));
    const c = base.get("pointage_config/config");
    expect(c.validateursSites.Tongon[0].uid).toBe("sup2");
    // Le valideur reste responsable du Pointage (lecture des journées, pointage assisté)
    expect(c.superviseurUids).toEqual(expect.arrayContaining(["sup1", "sup2"]));
    expect(c.superviseurUids).not.toContain("yte fatimah kpile");
  });
});

describe("lien avec les Opérations (affectation)", () => {
  it("site déclaré différent de l'affectation → écart signalé dans la journée ; sans affectation, rien", async () => {
    base.set("ops_affectations/P_KOUASSI_JEAN", { statut: "actif", contexte: "Nassian" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ ecartSite: true, affectationOps: { site: "Nassian", transit: false } });
    // Une journée retournée par le responsable se refait (jamais deux pointages sinon)
    const retourner = () => base.set("pointage_jours/2026-10-14_u:ch1", { ...base.get("pointage_jours/2026-10-14_u:ch1"), etat: "retournee" });
    retourner();
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").ecartSite).toBe(false);
    base.delete("ops_affectations/P_KOUASSI_JEAN");
    retourner();
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ ecartSite: false, affectationOps: null });
  });
});

describe("site déclaré chaque matin", () => {
  it("le site choisi est enregistré ; un site inconnu est refusé ; pointage hors service refusé", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").site).toBe("Nassian");
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Mars", situation: "repos", photo: PHOTO }))).rejects.toThrow(/Site inconnu/);
    base.set("pointage_config/config", { actif: false });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Nassian", situation: "repos", photo: PHOTO }))).rejects.toThrow(/pas encore en service/);
  });
});
describe("derniers relevés de plusieurs engins (saisie Maintenance, 01/01/2027)", () => {
  it("le relevé le plus récent de la plaque ou d'une ancienne plaque, avec le nom du chauffeur", async () => {
    base.set("pointage_jours/2026-12-30_u:ch1", { date: "2026-12-30", cle: "u:ch1", nom: "KOUASSI JEAN", histo: [] });
    base.set("pointage_compteurs/AA721FZ01", { valeur: 152300, unite: "km", date: "2026-12-30", cle: "u:ch1", fin: true });
    base.set("pointage_compteurs/WW1234", { valeur: 140000, unite: "km", date: "2026-11-02" });
    const r = await COMMANDES_POINTAGE.derniersCompteursEngins(req("sup1", { vehicules: [{ id: "AA-721-FZ01", alias: ["WW1234"] }, "INCONNU"] }));
    expect(r.releves["AA-721-FZ01"]).toMatchObject({ valeur: 152300, date: "2026-12-30", nom: "KOUASSI JEAN", fin: true });
    expect(r.releves.INCONNU).toBeUndefined();
  });
});
describe("correction d'un relevé de compteur mal saisi (08/11/2026)", () => {
  const releve = () => {
    base.set("pointage_jours/2026-10-12_u:ch1", { date: "2026-10-12", cle: "u:ch1", nom: "KOUASSI JEAN", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 912000, unite: "km" }, histo: [] });
    base.set("pointage_compteurs/1791LR01", { vehicule: "1791LR01", valeur: 912000, unite: "km", date: "2026-10-12", cle: "u:ch1", avant: 120000 });
  };
  const decl = { cle: "u:ch1", site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 120300, photo: PHOTO, motifAssistance: "Téléphone en panne" };
  it("le relevé faux bloque ; un responsable le corrige (journée + compteur, historique) ; le pointage passe ensuite", async () => {
    releve();
    expect((await COMMANDES_POINTAGE.dernierCompteurPointage(req("sup1", { vehicule: "1791lr01" }))).releve).toMatchObject({ valeur: 912000, date: "2026-10-12", nom: "KOUASSI JEAN", fin: false });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", decl))).rejects.toThrow();
    const r = await COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }));
    expect(r).toMatchObject({ ok: true, ancienne: 912000, valeur: 120200 });
    expect(base.get("pointage_compteurs/1791LR01")).toMatchObject({ valeur: 120200, date: "2026-10-12", corrige: { ancienne: 912000, nouvelle: 120200, motif: "Compteur mal lu", par: { uid: "sup1" } } });
    const j = base.get("pointage_jours/2026-10-12_u:ch1");
    expect(j.details.compteur).toBe(120200);
    expect(j.etat).toBe("validee");
    expect(j.histo.at(-1).action).toBe("Compteur du matin corrigé : 912000 → 120200 km");
    expect(j.correctionsCompteur).toHaveLength(1);
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ etat: "declaree", details: { compteur: 120300 } });
  });
  it("réservé aux responsables avec leur code ; motif et valeur exigés", async () => {
    releve();
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("ch1", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }, "CHAUF"))).rejects.toThrow(/responsable/);
    base.delete("deverrouillages/sup2");
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup2", { vehicule: "1791LR01", valeur: 120200, motif: "Compteur mal lu" }))).rejects.toThrow(/Code personnel/);
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120200, motif: "" }))).rejects.toThrow(/motif/);
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: "", motif: "Compteur mal lu" }))).rejects.toThrow(/valeur/);
    expect(base.get("pointage_compteurs/1791LR01").valeur).toBe(912000);
  });
  it("relevé du soir : corrigé dans la fin de journée, jamais sous le départ du même jour", async () => {
    releve();
    base.set("pointage_jours/2026-10-12_u:ch1", { ...base.get("pointage_jours/2026-10-12_u:ch1"), details: { vehicule: "1791LR01", compteur: 120000, unite: "km" }, soir: { etat: "declaree", compteurFin: 912000 } });
    base.set("pointage_compteurs/1791LR01", { ...base.get("pointage_compteurs/1791LR01"), fin: true });
    await expect(COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 119000, motif: "Compteur mal lu" }))).rejects.toThrow(/inférieur/);
    await COMMANDES_POINTAGE.corrigerDernierCompteur(req("sup1", { vehicule: "1791LR01", valeur: 120180, motif: "Compteur mal lu" }));
    expect(base.get("pointage_jours/2026-10-12_u:ch1").soir).toMatchObject({ etat: "declaree", compteurFin: 120180 });
  });
});
describe("service de nuit : fin de service de la veille le lendemain matin (08/11/2026)", () => {
  const nuit = () => base.set("pointage_jours/2026-10-13_n:yao-paul", { date: "2026-10-13", cle: "n:yao-paul", nom: "YAO PAUL", etat: "validee", situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 120000, unite: "km" }, soir: { etat: "non_renseignee" }, histo: [] });
  const fin = { cle: "n:yao-paul", photo: PHOTO, compteurFin: 120250, motifAssistance: "Service de nuit fini à 4 h" };
  it("à 6 h, le superviseur ferme la journée de la veille ; sans « veille », la journée du jour reste exigée", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 6, 0)));
    nuit();
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", fin))).rejects.toThrow(/situation du matin/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, veille: true }));
    const j = base.get("pointage_jours/2026-10-13_n:yao-paul");
    expect(j.soir).toMatchObject({ etat: "declaree", compteurFin: 120250 });
    expect(j.histo.at(-1).action).toMatch(/le lendemain \(service de nuit\)/);
    expect(base.has("pointage_jours/2026-10-14_n:yao-paul")).toBe(false);
  });
  it("après midi : refusé, à régulariser avec les RH ; personne sans journée la veille : refusé", async () => {
    nuit();
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, veille: true }))).rejects.toThrow(/avant 12 h/);
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 6, 0)));
    await expect(COMMANDES_POINTAGE.declarerFinDeJournee(req("sup1", { ...fin, cle: "u:ch1", veille: true }))).rejects.toThrow(/veille à fermer/);
  });
});

describe("modification et suppression d'un pointage (RAF, Direction, support — 22/11/2026)", () => {
  const id = "pointage_jours/2026-10-14_u:ch1";
  beforeEach(async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    base.set("deverrouillages/raf1", { pointage: { toMillis: () => Date.now() + 3600000 } });
  });
  it("refusée au superviseur ; la RAF modifie avec un motif, tracé", async () => {
    await expect(COMMANDES_POINTAGE.corrigerPointage(req("ch2", { id: "2026-10-14_u:ch1", situation: "malade", motif: "Erreur de saisie" }))).rejects.toThrow(/RAF/);
    await expect(COMMANDES_POINTAGE.corrigerPointage(req("raf1", { id: "2026-10-14_u:ch1", situation: "malade" }, "RAF"))).rejects.toThrow(/motif/);
    const r = await COMMANDES_POINTAGE.corrigerPointage(req("raf1", { id: "2026-10-14_u:ch1", situation: "malade", motif: "Erreur du superviseur" }, "RAF"));
    expect(r.resume).toMatch(/Repos → Malade/);
    const j = base.get(id);
    expect(j.situation).toBe("malade");
    expect(j.corrections[0]).toMatchObject({ motif: "Erreur du superviseur", par: { uid: "raf1" } });
    expect(j.histo.at(-1).action).toMatch(/Pointage modifié/);
  });
  it("le superviseur du site corrige un pointage de son site (20/12/2026), jamais d'un site qu'il ne valide pas", async () => {
    const r = await COMMANDES_POINTAGE.corrigerPointage(req("sup1", { id: "2026-10-14_u:ch1", situation: "sans_camion", site: "Tongon", motifSansCamion: "Agent de bennage", motif: "Il a benné toute la journée" }));
    expect(r.resume).toMatch(/Repos → /);
    expect(base.get(id).details.motif).toBe("Agent de bennage");
    base.set("pointage_config/config", { ...base.get("pointage_config/config"), validateursSites: { Tongon: [{ uid: "autre", nom: "AUTRE" }] } });
    await expect(COMMANDES_POINTAGE.corrigerPointage(req("sup1", { id: "2026-10-14_u:ch1", situation: "repos", site: "Tongon", motif: "Erreur de saisie" }))).rejects.toThrow(/valideur du site/);
  });
  it("la Direction supprime : copie dans les suppressions, journée retirée", async () => {
    await COMMANDES_POINTAGE.supprimerPointage(req("dg1", { id: "2026-10-14_u:ch1", motif: "Pointage en double" }, "DG"));
    expect(base.has(id)).toBe(false);
    const trace = [...base.entries()].find(([k]) => k.startsWith("suppressions/"))[1];
    expect(trace).toMatchObject({ collection: "pointage_jours", motif: "Pointage en double", donnees: { situation: "repos" } });
  });
  it("une journée dans un lot de rations ne se supprime pas", async () => {
    base.set("rations_droits/2026-10-14_u:ch1", { lot: "RAT-9", libere: false });
    await expect(COMMANDES_POINTAGE.supprimerPointage(req("dg1", { id: "2026-10-14_u:ch1", motif: "Pointage en double" }, "DG"))).rejects.toThrow(/RAT-9/);
  });
});

describe("annulation par son auteur dans les 2 heures (25/12/2026)", () => {
  const id = "pointage_jours/2026-10-14_u:ch1";
  it("la personne annule elle-même : copie dans les suppressions, elle peut pointer de nouveau", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    await expect(COMMANDES_POINTAGE.annulerMonPointage(req("ch2", { id: "2026-10-14_u:ch1" }))).rejects.toThrow(/Seule la personne/);
    await COMMANDES_POINTAGE.annulerMonPointage(req("ch1", { id: "2026-10-14_u:ch1" }));
    expect(base.has(id)).toBe(false);
    const trace = [...base.entries()].find(([k]) => k.startsWith("suppressions/"))[1];
    expect(trace).toMatchObject({ collection: "pointage_jours", annulationAuteur: true, donnees: { situation: "repos" } });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "malade", photo: PHOTO }));
    expect(base.get(id).situation).toBe("malade");
  });
  it("refusée après 2 heures, ou dans un lot de rations", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    base.set("rations_droits/2026-10-14_u:ch1", { lot: "RAT-9", libere: false });
    await expect(COMMANDES_POINTAGE.annulerMonPointage(req("ch1", { id: "2026-10-14_u:ch1" }))).rejects.toThrow(/RAT-9/);
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 14, 1)));
    await expect(COMMANDES_POINTAGE.annulerMonPointage(req("ch1", { id: "2026-10-14_u:ch1" }))).rejects.toThrow(/2 heures/);
  });
});

describe("correction par son auteur dans les 2 heures, gestion des pointages (18/12/2026)", () => {
  const id = "pointage_jours/2026-10-14_u:ch1";
  it("la personne corrige elle-même son pointage dans les 2 heures, tous les contrôles refaits, tracé", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "malade", photo: PHOTO }))).rejects.toThrow(/déjà pointé/);
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 13, 30)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "malade", photo: PHOTO, corriger: true }));
    const j = base.get(id);
    expect(j.situation).toBe("malade");
    expect(j.corrections[0]).toMatchObject({ auteur: true, avant: { situation: "repos" } });
    expect(j.histo.at(-1).action).toMatch(/corrigé par son auteur/);
  });
  it("après 2 heures, ou par quelqu'un d'autre : refusé", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "u:ch1", site: "Tongon", situation: "malade", photo: PHOTO, motifAssistance: "Erreur", corriger: true })))
      .rejects.toThrow(/Seule la personne/);
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 14, 14, 1)));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "malade", photo: PHOTO, corriger: true }))).rejects.toThrow(/2 heures/);
  });
  it("un responsable de la gestion des pointages modifie, supprime et confirme sur tous les sites", async () => {
    base.set("pointage_config/config", { ...base.get("pointage_config/config"), suppresseurs: [{ uid: "gest", nom: "GEST" }], gestionnairesInitiaux: true,
      validateursSites: { Tongon: [{ uid: "sup2", nom: "SEKA" }] } });
    base.set("deverrouillages/gest", { pointage: { toMillis: () => Date.now() + 3600000 } });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    await expect(COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_u:ch1", decision: "valider" }))).rejects.toThrow(/SEKA/);
    await COMMANDES_POINTAGE.decisionPointage(req("gest", { id: "2026-10-14_u:ch1", decision: "valider" }));
    expect(base.get(id).etat).toBe("validee");
    await COMMANDES_POINTAGE.corrigerPointage(req("gest", { id: "2026-10-14_u:ch1", situation: "malade", motif: "Erreur de saisie" }));
    expect(base.get(id).situation).toBe("malade");
    await COMMANDES_POINTAGE.supprimerPointage(req("gest", { id: "2026-10-14_u:ch1", motif: "Pointage en double" }));
    expect(base.has(id)).toBe(false);
  });
});

describe("liste des non-pointés du 18 (12/12/2026)", () => {
  it("le 18 seulement, une fois par mois, aux RH, à la RAF, au coordinateur et à la Direction", async () => {
    base.set("utilisateurs/raf1", { nom: "TANO AXELLE MARIE-ANDREE", roleCaisse: "RAF", actif: true });
    base.set("utilisateurs/dg9", { nom: "SOULAMA", roleCaisse: "DG", actif: true });
    base.set("ops_config/config", { coordinateurs: [{ uid: "coord1", nom: "TRAORE IBRAHIMA" }] });
    base.set("rh_config/config", { habiliteUids: ["rh7"] });
    expect((await tournerListeNonPointes(Date.UTC(2026, 11, 17, 7))).envoye).toBe(false);
    const r = await tournerListeNonPointes(Date.UTC(2026, 11, 18, 7));
    expect(r.envoye).toBe(true);
    const doc = base.get("pointage_listes/2026-12");
    expect([doc.debut, doc.fin]).toEqual(["2026-12-01", "2026-12-17"]);
    expect(doc.destinataires).toEqual(expect.arrayContaining(["rh7", "raf1", "dg9", "coord1"]));
    expect(doc.liste.length).toBeGreaterThan(0);
    expect((await tournerListeNonPointes(Date.UTC(2026, 11, 18, 7))).deja).toBe(true);
  });
});

describe("jours passés, une seule fois par jour, service de nuit (13/12/2026)", () => {
  const assiste = (o = {}) => req("sup1", { cle: "n:yao-paul", site: "Tongon", situation: "repos", service: "jour", photo: PHOTO, motifAssistance: "Pointage oublié", ...o });
  it("un responsable pointe un jour passé ; jamais la personne elle-même ; pas au-delà de 7 jours", async () => {
    await COMMANDES_POINTAGE.declarerSituation(assiste({ datePassee: "2026-10-11" }));
    expect(base.get("pointage_jours/2026-10-11_n:yao-paul")).toMatchObject({ date: "2026-10-11", etat: "declaree", declaration: { assiste: true, apresCoup: true } });
    expect(base.get("pointage_jours/2026-10-11_n:yao-paul").histo.at(-1).action).toMatch(/jour passé/);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO, datePassee: "2026-10-11" }))).rejects.toThrow(/responsable/);
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste({ datePassee: "2026-10-01" }))).rejects.toThrow(/7 jours/);
  });
  it("jamais deux fois la même personne le même jour, même sous une autre clé ; une journée retournée se refait", async () => {
    await COMMANDES_POINTAGE.declarerSituation(assiste());
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste({ situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 10 }))).rejects.toThrow(/déjà pointé.*une seule fois par jour/);
    // Même personne déjà pointée sous une autre clé (ancienne écriture, nom dans un autre ordre)
    base.set("pointage_jours/2026-10-14_u:ch1", { date: "2026-10-14", cle: "n:jean-kouassi", nom: "JEAN KOUASSI", situation: "repos", etat: "validee" });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "u:ch1", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pointage oublié" }))).rejects.toThrow(/déjà/);
    base.delete("pointage_jours/2026-10-14_u:ch1");
    base.set("pointage_jours/2026-10-14_n:jean-kouassi", { date: "2026-10-14", cle: "n:jean-kouassi", nom: "JEAN KOUASSI", situation: "repos", etat: "declaree" });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { cle: "u:ch1", site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pointage oublié" }))).rejects.toThrow(/JEAN KOUASSI est déjà pointé/);
    base.set("pointage_jours/2026-10-14_n:yao-paul", { ...base.get("pointage_jours/2026-10-14_n:yao-paul"), etat: "retournee" });
    await COMMANDES_POINTAGE.declarerSituation(assiste({ situation: "sans_camion", motif: "Travail sans camion" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul")).toMatchObject({ etat: "declaree", situation: "sans_camion" });
  });
  it("maintenancier sans camion : « Au travail sur le site », sans la question des chauffeurs, motif posé d'office (26/12/2026)", async () => {
    base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1" }, { cle: "n:yao-paul", nom: "YAO PAUL", uid: null, fonction: "MECANICIEN", categorie: "MAINTENANCE" }] });
    await COMMANDES_POINTAGE.declarerSituation(assiste({ situation: "sans_camion" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul")).toMatchObject({ situation: "sans_camion", details: { motif: "Travail sans camion" } });
  });
  it("chauffeur sans camion commissionné par un superviseur : 2 jours au plus sur 14 jours (16/12/2026)", async () => {
    const commission = { situation: "sans_camion", motif: "Commissionné par un superviseur" };
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste(commission))).rejects.toThrow(/superviseur qui vous a commissionné/);
    for (const d of ["10", "12"]) base.set(`pointage_jours/2026-10-${d}_n:yao-paul`, { date: `2026-10-${d}`, cle: "n:yao-paul", etat: "validee", situation: "sans_camion", details: { motif: "Commissionné par un superviseur" } });
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste({ ...commission, superviseurCommission: "KAMARA" }))).rejects.toThrow(/2 jours au plus/);
    base.set("pointage_jours/2026-10-12_n:yao-paul", { ...base.get("pointage_jours/2026-10-12_n:yao-paul"), etat: "retournee" });
    await COMMANDES_POINTAGE.declarerSituation(assiste({ ...commission, superviseurCommission: "KAMARA" }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul").details).toMatchObject({ motif: "Commissionné par un superviseur", superviseurCommission: "KAMARA" });
  });
  it("service de nuit : seulement à Tongon et Fonondara ; jour et nuit le même jour impossibles", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste({ site: "Nassian", situation: "sans_camion", motif: "Travail sans camion", nuit: true }))).rejects.toThrow(/ne se pointe qu/);
    await COMMANDES_POINTAGE.declarerSituation(assiste({ situation: "sans_camion", motif: "Travail sans camion", nuit: true }));
    expect(base.get("pointage_jours/2026-10-14_n:yao-paul")).toMatchObject({ service: "nuit" });
    await expect(COMMANDES_POINTAGE.declarerSituation(assiste({ situation: "sans_camion", motif: "Travail sans camion" }))).rejects.toThrow(/service de nuit.*déjà|déjà.*service de nuit/);
  });
});

describe("Tableau de bord RH : situation du jour (14/12/2026)", () => {
  it("compte au travail, repos, pas encore pointés par site ; réservé au RH et à la Direction", async () => {
    base.set("pointage_jours/2026-10-14_u:ch1", { cle: "u:ch1", nom: "KOUASSI JEAN", date: "2026-10-14", situation: "en_fonction_camion", site: "Tongon", etat: "validee", details: { vehicule: "1791LR01" } });
    base.set("rh_config/config", { habiliteUids: ["rh1"] });
    const r = await COMMANDES_POINTAGE.syntheseJourRH({ auth: { uid: "rh1", token: { actif: true, c: "SUP" } }, data: {} });
    expect(r.date).toBe("2026-10-14");
    expect(r.compte.travail).toBeGreaterThanOrEqual(1);
    expect(r.lignes.find((l) => l.nom === "YAO PAUL")).toMatchObject({ categorie: "nonPointe", site: "Tongon" });
    expect(r.parSite.Tongon.travail).toBe(1);
    await expect(COMMANDES_POINTAGE.syntheseJourRH({ auth: { uid: "chx", token: { actif: true, c: "SUP" } }, data: {} })).rejects.toMatchObject({ code: "permission-denied" });
    const raf = await COMMANDES_POINTAGE.syntheseJourRH({ auth: { uid: "raf", token: { actif: true, c: "RAF" } }, data: { date: "2026-10-13" } });
    expect(raf.date).toBe("2026-10-13");
  });
});

describe("rotation des chauffeurs (15/12/2026)", () => {
  const transport = (sens, at) => ({ type: "transport", statut: "paye", num: `LS-${sens}`, paiement: { at }, groupe: [{ nom: "JEAN KOUASSI", sens, montant: 15000 }] });
  it("transport de départ en repos payé : plus de pointage sur site jusqu'à la remontée payée ; congé et malade possibles", async () => {
    base.set("demandes/t1", transport("repos", Date.UTC(2026, 9, 12, 9)));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO })))
      .rejects.toThrow(/en repos depuis le 12\/10\/2026.*LS-repos/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Hors site", precisionSite: "Abidjan", situation: "conge" }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ situation: "conge" });
    base.delete("pointage_jours/2026-10-14_u:ch1");
    base.set("demandes/t2", transport("remontee", Date.UTC(2026, 9, 14, 7)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-10-14_u:ch1")).toMatchObject({ situation: "repos" });
  });
});

describe("alerte 3 jours avant la fin de la rotation", () => {
  it("au 11e jour : chauffeur, RH et superviseur du site, une seule fois", async () => {
    base.set("pointage_config/config", { ...base.get("pointage_config/config"), rhUids: ["rh1"] });
    base.set("ops_config/config", { superviseurs: [{ uid: "sup2", nom: "SEKA", sites: ["Tongon"] }] });
    for (const uid of ["rh1"]) base.set(`push_tokens/${uid}`, { uid, token: `jeton-${uid}` });
    for (let i = 0; i < 11; i++) {
      const date = `2026-12-${String(16 + i).padStart(2, "0")}`;
      base.set(`pointage_jours/${date}_u:ch1`, { date, cle: "u:ch1", uid: "ch1", nom: "KOUASSI JEAN", fonction: "CHAUFFEUR", site: "Tongon", etat: "validee", situation: "en_fonction_camion" });
    }
    const r = await tournerAlertesRotation(Date.UTC(2026, 11, 26, 7, 30));
    expect(r).toMatchObject({ alertes: 1 });
    // Tongon (17/12/2026) : rotation de 12 jours ; le chauffeur reçoit son propre message
    const m = envoyes.at(-2);
    expect(m.tokens.sort()).toEqual(["jeton-rh1", "jeton-sup2"]);
    expect(m.data.corps).toMatch(/KOUASSI JEAN : 11 jours de présence sur Tongon.*plus que 1 jour.*28\/12\/2026/);
    expect(envoyes.at(-1).tokens).toEqual(["jeton-ch1"]);
    expect(envoyes.at(-1).data.corps).toMatch(/Prévenez dès maintenant votre superviseur.*13e jour/);
    const n = envoyes.length;
    await tournerAlertesRotation(Date.UTC(2026, 11, 26, 7, 30));
    expect(envoyes.length).toBe(n);
  });
});

describe("double pointage des porte-chars (15/12/2026)", () => {
  const matin = (o = {}) => ({ site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 1000, photo: PHOTO, ...o });
  const id = "pointage_jours/2026-10-14_u:ch1";
  it("CHAUFFEUR PORTE-CHAR : jour puis nuit le même jour, enregistrés à part ; fin et confirmation du second à part", async () => {
    base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1", fonction: "CHAUFFEUR PORTE-CHAR" }] });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", matin()));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", matin({ service: "nuit", compteur: 1100 })))).rejects.toThrow(/une fois|déjà/i);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", matin({ second: true, compteur: 1100 })))).rejects.toThrow(/second service est l'autre/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", matin({ second: true, service: "nuit", compteur: 1100 })));
    expect(base.get(id)).toMatchObject({ service: "jour", situation: "en_fonction_camion", second: { service: "nuit", etat: "declaree", details: { vehicule: "1791LR01", compteur: 1100 } } });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", matin({ second: true, service: "nuit", compteur: 1150 })))).rejects.toThrow(/déjà pointé/);
    await COMMANDES_POINTAGE.declarerFinDeJournee(req("ch1", { second: true, compteurFin: 1250, photo: PHOTO }));
    expect(base.get(id).second.soir).toMatchObject({ etat: "declaree", compteurFin: 1250 });
    expect(base.get(id).soir).toBeUndefined();
    await COMMANDES_POINTAGE.decisionPointage(req("sup1", { id: "2026-10-14_u:ch1", decision: "valider", second: true }));
    expect(base.get(id)).toMatchObject({ etat: "declaree", second: { etat: "validee" } });
  });
  it("refusé pour une autre fonction", async () => {
    base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1", fonction: "APPRENTI CHAUFFEUR PORTE-CHAR" }] });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", matin()));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", matin({ second: true, service: "nuit", compteur: 1100 })))).rejects.toThrow(/CHAUFFEUR PORTE-CHAR/);
  });
});

describe("superviseurs : sans camion, confirmés d'office par la localisation (16/12/2026)", () => {
  const decl = (o = {}) => ({ site: "Tongon", situation: "sans_camion", service: "jour", ...o });
  it("sans zone connue : journée confirmée d'office, motif posé, sans photo", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl()));
    const j = base.get("pointage_jours/2026-10-14_u:sup1");
    expect(j).toMatchObject({ etat: "validee", superviseur: true, details: { motif: "Supervision du site" } });
    expect(j.decision).toMatchObject({ auto: true, valide: true });
  });
  it("dans la zone du site : confirmée ; hors zone : reste à confirmer", async () => {
    base.set("pointage_zones/tongon", { site: "Tongon", zones: [{ lat: 9.53, lng: -5.63, rayonKm: 2 }] });
    await COMMANDES_POINTAGE.declarerSituation(req("sup1", decl()));
    expect(base.get("pointage_jours/2026-10-14_u:sup1").etat).toBe("validee");
    await COMMANDES_POINTAGE.declarerSituation(req("sup2", decl({ gps: { lat: 6.3, lng: -4.0, precision: 20 } })));
    const j = base.get("pointage_jours/2026-10-14_u:sup2");
    expect(j.etat).toBe("declaree");
    expect(j.confirmationAuto.raison).toMatch(/hors de la zone/);
  });
  it("pas de camion pour un superviseur ; un chauffeur n'est pas confirmé d'office", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", decl({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 10 })))).rejects.toThrow(/sans camion/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", decl({ motif: "Travail sans camion", photo: PHOTO })));
    expect(base.get("pointage_jours/2026-10-14_u:ch1").etat).toBe("declaree");
  });
});

describe("pièces d'identité réclamées au pointage (16/12/2026)", () => {
  const fiche = () => base.set("rh_salaries/LS-0001", { matricule: "LS-0001", nom: "KOUASSI JEAN", cleNom: "KOUASSI JEAN", uid: "ch1", groupe: "chauffeurs" });
  const photo = (n) => ({ path: `rh/dossiers/LS-0001/${n}.jpg`, nom: `${n}.jpg` });
  it("rappel du 17 au 21/12, blocage le 22/12, déblocage dès le dépôt du recto et du verso", async () => {
    fiche();
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 17, 7, 0)));
    const r = await COMMANDES_POINTAGE.piecesPointage(req("ch1", {}));
    expect(r.etat.manquantes.map((m) => m.type)).toEqual(["identite", "permis"]);
    expect(r.etat.rappel).toMatch(/Il reste 5 jours/);
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 22, 7, 0)));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Tongon", situation: "repos", photo: PHOTO }))).rejects.toThrow(/Vous ne pouvez pas pointer : il manque/);
    await expect(COMMANDES_POINTAGE.deposerPiecePointage(req("ch1", { type: "identite", recto: photo("r") }))).rejects.toThrow(/verso/);
    await expect(COMMANDES_POINTAGE.deposerPiecePointage(req("ch1", { type: "permis", sansPermis: true }))).rejects.toThrow(/chauffeur/);
    await COMMANDES_POINTAGE.deposerPiecePointage(req("ch1", { type: "identite", recto: photo("r1"), verso: photo("v1") }));
    await COMMANDES_POINTAGE.deposerPiecePointage(req("ch1", { type: "permis", recto: photo("r2"), verso: photo("v2") }));
    await expect(COMMANDES_POINTAGE.deposerPiecePointage(req("ch1", { type: "permis", recto: photo("r3"), verso: photo("v3") }))).rejects.toThrow(/déjà déposée/);
    const docs = [...base.entries()].filter(([k]) => k.startsWith("rh_documents/")).map(([, d]) => d);
    expect(docs.map((d) => d.statut)).toEqual(["a_verifier", "a_verifier"]);
    expect(docs[0].verso.path).toBe("rh/dossiers/LS-0001/v1.jpg");
    expect((await COMMANDES_POINTAGE.piecesPointage(req("ch1", {}))).etat).toBeNull();
    // Pièce rejetée par la RH : de nouveau réclamée, pointage de nouveau bloqué
    const [cle] = [...base.keys()].filter((k) => k.startsWith("rh_documents/"));
    base.set(cle, { ...base.get(cle), statut: "rejete" });
    expect((await COMMANDES_POINTAGE.piecesPointage(req("ch1", {}))).etat.manquantes.map((m) => m.type)).toEqual(["identite"]);
  });
  it("pointage assisté : seul un responsable dépose pour une autre personne", async () => {
    fiche();
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 22, 7, 0)));
    await expect(COMMANDES_POINTAGE.piecesPointage(req("ch2", { cle: "u:ch1" }))).rejects.toThrow(/responsable/);
    const r = await COMMANDES_POINTAGE.piecesPointage(req("sup1", { cle: "u:ch1" }));
    expect(r.etat.blocage).toMatch(/KOUASSI JEAN ne peut pas être pointé/);
    await COMMANDES_POINTAGE.deposerPiecePointage(req("sup1", { cle: "u:ch1", type: "identite", recto: photo("a"), verso: photo("b") }));
    const d = [...base.entries()].find(([k]) => k.startsWith("rh_documents/"))[1];
    expect(d.depot.parLeSalarie).toBe(false);
    expect(d.histo[0].action).toMatch(/responsable/);
  });
});

describe("Tongon : pointage autonome à partir du 18/12/2026 (17/12/2026)", () => {
  const ZONE = { site: "Tongon", zones: [{ lat: 9.53, lng: -5.63, rayonKm: 2 }] };
  const camion = (o = {}) => ({ site: "Tongon", situation: "en_fonction_camion", service: "jour", vehicule: "AA-635-JV01", compteur: 1000, photo: PHOTO, photoImmat: PHOTO, ...o });
  beforeEach(() => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 18, 7, 0)));
    base.set("pointage_zones/tongon", ZONE);
    base.set("pointage_equipes/tous", { membres: [{ cle: "u:ch1", nom: "KOUASSI JEAN", uid: "ch1", fonction: "CHAUFFEUR POIDS LOURD" }, { cle: "u:ch2", nom: "KONE ALI", uid: "ch2", fonction: "CHAUFFEUR POIDS LOURD" }] });
    base.set("planning/KONE ALI", { nom: "KONE ALI", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-09-01" });
  });
  it("dans la zone, photo et immatriculation en direct : journée confirmée d'office", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", camion({ photoImmat: null })))).rejects.toThrow(/immatriculation/);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", camion({ photoGalerie: true })))).rejects.toThrow(/galerie/);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", camion({ gps: { lat: 6.3, lng: -4.0, precision: 20 } })))).rejects.toThrow(/pas sur le site de Tongon/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()));
    const j = base.get("pointage_jours/2026-12-18_u:ch1");
    expect(j).toMatchObject({ etat: "validee", decision: { auto: true }, autonome: { auto: true }, photoImmat: { path: PHOTO.path } });
  });
  it("le superviseur ne pointe plus pour un autre", async () => {
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { ...camion(), cle: "u:ch1", motifAssistance: "Téléphone en panne" })))
      .rejects.toThrow(/chacun se pointe lui-même/);
  });
  it("deux chauffeurs sur le même camion : le second touche 2 500 F", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch2", camion({ compteur: 1010 })))).rejects.toThrow(/déjà pointé par KOUASSI JEAN.*Deuxième chauffeur/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch2", { site: "Tongon", situation: "sans_camion", service: "jour", motif: "Deuxième chauffeur sur le camion", camionPartage: "AA-635-JV01", photo: PHOTO }));
    expect(base.get("pointage_jours/2026-12-18_u:ch2")).toMatchObject({ etat: "validee", details: { motif: "Deuxième chauffeur sur le camion", camionPartage: "AA-635-JV01" } });
  });
  it("le même camion la nuit : un autre chauffeur peut toucher 5 000 F", async () => {
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()));
    await COMMANDES_POINTAGE.declarerSituation(req("ch2", camion({ service: "nuit", compteur: 1100 })));
    expect(base.get("pointage_jours/2026-12-18_u:ch2")).toMatchObject({ etat: "validee", service: "nuit" });
  });
  it("repos de 7 jours au moins après le départ en repos, même avec la remontée payée", async () => {
    const t = (sens, at) => ({ type: "transport", statut: "paye", num: `LS-${sens}`, paiement: { at }, groupe: [{ nom: "KOUASSI JEAN", sens, montant: 15000 }] });
    base.set("demandes/t1", t("repos", Date.UTC(2026, 11, 12, 18)));
    base.set("demandes/t2", t("remontee", Date.UTC(2026, 11, 17, 8)));
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()))).rejects.toThrow(/pas de reprise du travail avant 7 jours.*20\/12\/2026/);
  });
  it("prolongation après un départ en repos payé : le chauffeur pointe de nouveau (19/12/2026, cas de OUATTARA Oula)", async () => {
    base.set("demandes/t1", { type: "transport", statut: "paye", num: "LS-repos", paiement: { at: Date.UTC(2026, 11, 16, 10) }, groupe: [{ nom: "KOUASSI JEAN", sens: "repos", montant: 15000 }] });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()))).rejects.toThrow(/en repos/);
    base.set("pointage_prolongations/KOUASSI_JEAN", { cle: "JEAN KOUASSI", nom: "KOUASSI JEAN", jusquau: "2026-12-23", debut: "2026-12-17", motif: "Reste jusqu'au 23", at: Date.UTC(2026, 11, 17, 19), annule: false });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", camion()));
    expect(base.get("pointage_jours/2026-12-18_u:ch1")).toMatchObject({ etat: "validee" });
  });
  it("jour passé : la Direction régularise à Tongon pour la personne (journée à confirmer)", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 19, 7, 0)));
    await COMMANDES_POINTAGE.declarerSituation(req("dg1", { ...camion({ photoImmat: null }), cle: "u:ch1", datePassee: "2026-12-18", motifAssistance: "Pointage bloqué le 18" }, "DG"));
    expect(base.get("pointage_jours/2026-12-18_u:ch1")).toMatchObject({ etat: "declaree", declaration: { assiste: true, apresCoup: true } });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("sup1", { ...camion(), cle: "u:ch2", datePassee: "2026-12-18", motifAssistance: "Pointage bloqué" })))
      .rejects.toThrow(/chacun se pointe lui-même/);
  });
});

describe("photo de l'agent sur tous les sites (18/12/2026)", () => {
  const AGENT = { id: "a", path: "photos/pointage/a.jpg", url: "https://firebasestorage.googleapis.com/a" };
  it("à partir du 19/12 : refusé sans la photo de la personne ou avec une photo de la galerie, enregistrée sinon", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 20, 8, 0)));
    const d = { site: "Siège LS", situation: "sans_camion", service: "jour" };
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", d))).rejects.toThrow(/photo de la personne/);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, photoAgent: AGENT, photoAgentGalerie: true }))).rejects.toThrow(/galerie/);
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, photoAgent: AGENT }));
    expect(base.get("pointage_jours/2026-12-20_u:ch1").photoAgent).toMatchObject({ url: AGENT.url });
  });
  it("malade : pas de photo demandée", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 20, 8, 0)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Siège LS", situation: "malade" }));
    expect(base.get("pointage_jours/2026-12-20_u:ch1").situation).toBe("malade");
  });
});

describe("questions ÉPI au pointage (20/12/2026)", () => {
  const AGENT = { id: "a", path: "photos/pointage/a.jpg", url: "https://firebasestorage.googleapis.com/a" };
  const d = { site: "Gabiadji", situation: "sans_camion", service: "jour", motif: "Agent de bennage", photo: PHOTO, photoAgent: AGENT };
  const reponses = (o = {}) => ({ reponses: { "Casque de chantier": "ok", "Chaussures de sécurité": "ok", "Gilet réfléchissant": "ok", Gants: "non", "Lunettes de protection": "use", "Tenue de travail (haut et pantalon)": "ok", Imperméable: "ok", "Bouchons d'oreilles": "ok", ...o }, taille: "42" });
  it("à partir du 21/12 : obligatoire une fois par mois ; ce qui manque part au HSE", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 8, 0)));
    expect((await COMMANDES_POINTAGE.epiPointage(req("ch1", {}))).aRepondre).toBe(true);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", d))).rejects.toThrow(/ÉPI/);
    const r = await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, epi: reponses() }));
    expect(r.epi.aFournir).toEqual(["Gants", "Lunettes de protection (usé)"]);
    expect(base.get("pointage_epi/2026-12_u:ch1")).toMatchObject({ mois: "2026-12", site: "Gabiadji", taille: "42", aFournir: ["Gants", "Lunettes de protection (usé)"] });
    const sig = [...base.entries()].filter(([k]) => k.startsWith("hse_signalements/")).map(([, v]) => v);
    expect(sig[0]).toMatchObject({ type: "epi", origine: "pointage", statut: "ouvert", articles: ["Gants", "Lunettes de protection (usé)"] });
    expect((await COMMANDES_POINTAGE.epiPointage(req("ch1", {}))).aRepondre).toBe(false);
  });
  it("pas au siège, ni en repos ni avant le 21/12", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 20, 8, 0)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", d));
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 8, 0)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { site: "Siège LS", situation: "sans_camion", service: "jour", photoAgent: AGENT }));
    expect(base.get("pointage_epi/2026-12_u:ch1")).toBeUndefined();
  });
});

describe("point des ÉPI (20/12/2026)", () => {
  it("réponses du mois comparées aux remises du stock HSE ; synthèse du soir au HSE et à la Direction", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 18, 30)));
    const { COMMANDES_POINTAGE_EPI, tournerSyntheseEpi } = await import("./pointage-epi.js");
    const toutes = (r) => Object.fromEntries(["Casque de chantier", "Chaussures de sécurité", "Gilet réfléchissant", "Gants", "Lunettes de protection", "Tenue de travail (haut et pantalon)", "Imperméable", "Bouchons d'oreilles"].map((e) => [e, r]));
    base.set("pointage_epi/2026-12_u:ch1", { cle: "u:ch1", nom: "KOUASSI JEAN", site: "Gabiadji", mois: "2026-12", date: "2026-12-21", reponses: { ...toutes("ok"), Gants: "non" }, aFournir: ["Gants"] });
    base.set("hse_mouvements/m1", { sorte: "sortie", rubrique: "epi", designation: "Gants", beneficiaire: { nom: "Jean Kouassi" }, date: "2026-12-02" });
    base.set("hse_stocks/G", { rubrique: "epi", site: "Gabiadji", designation: "Gants", quantite: 5 });
    base.set("pointage_jours/2026-12-21_u:ch1", { nom: "KOUASSI JEAN", site: "Gabiadji", situation: "sans_camion", etat: "declaree", date: "2026-12-21" });
    base.set("pointage_jours/2026-12-21_n:yao-paul", { nom: "YAO PAUL", site: "Gabiadji", situation: "en_fonction_camion", etat: "validee", date: "2026-12-21" });
    await expect(COMMANDES_POINTAGE_EPI.pointEpi(req("ch1", {}))).rejects.toThrow(/Réservé/);
    const p = await COMMANDES_POINTAGE_EPI.pointEpi(req("dg1", {}, "DG"));
    expect(p.mois).toBe("2026-12");
    expect(p.ecarts.find((e) => e.epi === "Gants").sorte).toBe("non_recu_mais_sorti");
    expect(p.sansReponse.map((x) => x.nom)).toEqual(["YAO PAUL"]);
    expect(p.jamaisDotes.map((x) => x.nom)).toEqual(["YAO PAUL"]);
    expect(p.besoins.Gants).toEqual({ manque: 1, use: 0, stock: 5 });
    base.set("utilisateurs/dg1", { nom: "SOULAMA", roleCaisse: "DG", actif: true });
    base.set("push_tokens/dg1", { uid: "dg1", token: "jeton-dg1" });
    const r = await tournerSyntheseEpi();
    expect(r).toEqual({ reponses: 1, manque: 1 });
    expect(envoyes.some((m) => /ÉPI/.test(m.data.titre))).toBe(true);
    expect(await tournerSyntheseEpi()).toEqual({ deja: true });
  });
});

describe("sécurité HSE avant départ (20/12/2026)", () => {
  const AGENT = { id: "a", path: "photos/pointage/a.jpg", url: "https://firebasestorage.googleapis.com/a" };
  const toutesEpi = Object.fromEntries(["Casque de chantier", "Chaussures de sécurité", "Gilet réfléchissant", "Gants", "Lunettes de protection", "Tenue de travail (haut et pantalon)", "Imperméable", "Bouchons d'oreilles"].map((e) => [e, "ok"]));
  const oui = (o = {}) => ({ reponses: { repos: "oui", alcool: "oui", sante: "oui", epi: "oui", briefing: "oui", freins: "oui", direction: "oui", pneus: "oui", feux: "oui", recul: "oui", ceinture: "oui", extincteur: "oui", fuites: "oui", retro: "oui", chargement: "nc", ...o } });
  const d = { site: "Gabiadji", situation: "en_fonction_camion", service: "jour", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO, photoAgent: AGENT, epi: { reponses: toutesEpi } };
  it("chaque jour avec camion : obligatoire ; un « non » grave prévient sans bloquer", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 7, 0)));
    expect((await COMMANDES_POINTAGE.securitePointage(req("ch1", {}))).aRepondre).toBe(true);
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", d))).rejects.toThrow(/sécurité/);
    base.set("utilisateurs/t1", { nom: "BORIS", roleCaisse: "TECH", actif: true });
    base.set("push_tokens/t1", { uid: "t1", token: "jeton-t1" });
    const r = await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, securite: { ...oui({ freins: "non", feux: "non" }), note: "frein mou" } }));
    expect(r.securite).toMatchObject({ ok: false, graves: ["freins"], autres: ["feux"], camion: true });
    expect(base.get("pointage_securite/2026-12-21_u:ch1")).toMatchObject({ vehicule: "1791LR01", graves: ["freins"], autres: ["feux"], note: "frein mou" });
    expect(base.get("pointage_jours/2026-12-21_u:ch1").securite).toMatchObject({ graves: ["freins"] });
    expect(envoyes.some((m) => /Freinage signalé/.test(m.data.titre) && m.data.urgent === "1")).toBe(true);
    // Freinage (20/12/2026) : ticket de panne qui laisse travailler, marqué « freinage »
    const tickets = [...base.keys()].filter((k) => k.startsWith("entries/")).map((k) => [k, base.get(k)]);
    expect(tickets).toHaveLength(1);
    const [cheminTicket, ticket] = tickets[0];
    expect(ticket).toMatchObject({ type: "panne", camion: "1791LR01", roule: true, chauffeur_nom: expect.any(String), statut: "en_cours" });
    expect(ticket.freinage).toMatchObject({ questions: [], suivi: [] });
    expect((await COMMANDES_POINTAGE.securitePointage(req("ch1", {}))).aRepondre).toBe(false);
    const { COMMANDES_POINTAGE_SECURITE, tournerSyntheseSecurite } = await import("./pointage-securite.js");
    await expect(COMMANDES_POINTAGE_SECURITE.controlesAvantDepart(req("ch1", {}))).rejects.toThrow(/Réservé/);
    const c = await COMMANDES_POINTAGE_SECURITE.controlesAvantDepart(req("dg1", {}, "DG"));
    expect(c.lignes[0]).toMatchObject({ vehicule: "1791LR01", graves: [expect.stringMatching(/freins/)] });
    expect(c.synthese).toMatchObject({ reponses: 1, graves: 1, avecNon: 1 });
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 18, 30)));
    expect(await tournerSyntheseSecurite()).toEqual({ reponses: 1, graves: 1 });
    expect(await tournerSyntheseSecurite()).toEqual({ deja: true });
  });
  it("direction et pneus : même ticket suivi, points ajoutés au ticket ouvert", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 7, 0)));
    base.set("utilisateurs/t1", { nom: "BORIS", roleCaisse: "TECH", actif: true });
    base.set("push_tokens/t1", { uid: "t1", token: "jeton-t1" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, securite: oui({ direction: "non" }) }));
    const id = [...base.keys()].find((k) => k.startsWith("entries/")).split("/")[1];
    expect(base.get(`entries/${id}`).freinage.points).toEqual(["direction"]);
    expect(envoyes.some((m) => /Direction signalé/.test(m.data.titre))).toBe(true);
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 22, 7, 0)));
    base.set("mnt_parc/1791LR01", { cle: "1791LR01", panneActive: id });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, securite: oui({ pneus: "non" }) }));
    expect(base.get(`entries/${id}`).freinage.points).toEqual(["direction", "pneus"]);
    const { tournerQuestionsFreinage } = await import("./pointage-securite.js");
    envoyes.length = 0;
    await tournerQuestionsFreinage(Date.UTC(2026, 11, 22, 8, 0));
    expect(envoyes.some((m) => /Direction et pneus et écrous de 1791LR01/.test(m.data.titre))).toBe(true);
  });
  it("freinage : question chaque jour à la Maintenance, « pas encore réparé »", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 7, 0)));
    base.set("utilisateurs/t1", { nom: "BORIS", roleCaisse: "TECH", actif: true });
    base.set("push_tokens/t1", { uid: "t1", token: "jeton-t1" });
    base.set("utilisateurs/l1", { nom: "BOUANDZI ISAAC LOIC KEVANE", roleMaintenance: "responsable", actif: true });
    base.set("push_tokens/l1", { uid: "l1", token: "jeton-l1" });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, securite: oui({ freins: "non" }) }));
    const id = [...base.keys()].find((k) => k.startsWith("entries/")).split("/")[1];
    const { tournerQuestionsFreinage, COMMANDES_POINTAGE_SECURITE } = await import("./pointage-securite.js");
    envoyes.length = 0;
    expect(await tournerQuestionsFreinage(Date.UTC(2026, 11, 21, 8, 0))).toEqual({ posees: 1 });
    expect(envoyes.some((m) => /est-ce réparé/.test(m.data.titre) && m.tokens.includes("jeton-t1") && m.tokens.includes("jeton-l1"))).toBe(true);
    expect(await tournerQuestionsFreinage(Date.UTC(2026, 11, 21, 9, 0))).toEqual({ posees: 0 });
    await expect(COMMANDES_POINTAGE_SECURITE.freinagePasRepare(req("ch1", { entreeId: id }))).rejects.toThrow(/Réservé/);
    await COMMANDES_POINTAGE_SECURITE.freinagePasRepare({ ...req("l1", { entreeId: id, note: "pièce commandée" }), auth: { uid: "l1", nom: "BOUANDZI ISAAC LOIC KEVANE", token: { actif: true, m: "responsable" } } });
    expect(base.get(`entries/${id}`).freinage.suivi[0]).toMatchObject({ reponse: "non", note: "pièce commandée" });
    expect(await tournerQuestionsFreinage(Date.UTC(2026, 11, 22, 8, 0))).toEqual({ posees: 1 });
    // Un second signalement le lendemain complète le même ticket
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 22, 7, 0)));
    base.set("mnt_parc/1791LR01", { cle: "1791LR01", panneActive: id });
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, securite: oui({ freins: "non" }) }));
    expect([...base.keys()].filter((k) => k.startsWith("entries/"))).toHaveLength(1);
    expect(base.get(`entries/${id}`).signalements).toHaveLength(1);
  });
  it("pas sans camion, ni avant le 21/12", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 20, 7, 0)));
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", { ...d, epi: undefined }));
    expect(base.get("pointage_securite/2026-12-20_u:ch1")).toBeUndefined();
  });
});

describe("règles du 31/12/2026 : galerie, retard au siège, ordre de mission, validations", () => {
  const AGENT = { id: "a", path: "photos/pointage/a.jpg", url: "https://firebasestorage.googleapis.com/a" };
  const siege = (x = {}) => ({ site: "Siège LS", situation: "sans_camion", service: "jour", photoAgent: AGENT, ...x });
  it("arrivée au siège après 8 h : marquée en retard", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 31, 8, 55)));
    const r = await COMMANDES_POINTAGE.declarerSituation(req("ch1", siege()));
    expect(r.retard).toBe(55);
    expect(base.get("pointage_jours/2026-12-31_u:ch1").retard).toBe(55);
  });
  it("Mixte au siège : refusé sans ordre de mission, accepté avec", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 31, 7, 50)));
    const d = siege({ situation: "mixte", lieu: "Abidjan Yopougon", photo: PHOTO });
    await expect(COMMANDES_POINTAGE.declarerSituation(req("ch1", d))).rejects.toThrow(/ordre de mission/);
    const { COMMANDES_DISCIPLINE } = await import("./pointage-discipline.js");
    await expect(COMMANDES_DISCIPLINE.donnerOrdreMission(req("sup1", { nom: "KOUASSI JEAN", du: "2026-12-31", lieu: "Yopougon", objet: "Visite du garage" }))).rejects.toThrow(/responsable/);
    const om = await COMMANDES_DISCIPLINE.donnerOrdreMission(req("raf1", { nom: "KOUASSI JEAN", du: "2026-12-31", lieu: "Yopougon", objet: "Visite du garage" }, "RAF"));
    expect(om.numero).toBe("OM-2026-001");
    await COMMANDES_POINTAGE.declarerSituation(req("ch1", d));
    expect(base.get("pointage_jours/2026-12-31_u:ch1")).toMatchObject({ situation: "mixte", ordreMission: { numero: "OM-2026-001" }, retard: null });
  });
  it("malade aujourd'hui ou veille de la fin du contrat : validation refusée", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 31, 9, 0)));
    const { controlerValidation } = await import("./pointage-discipline.js");
    const auth = { uid: "ch1", nom: "KOUASSI JEAN", token: { actif: true, c: "TECH" } };
    await controlerValidation("validerDemande", auth);
    base.set("pointage_jours/2026-12-31_u:ch1", { date: "2026-12-31", uid: "ch1", nom: "KOUASSI JEAN", situation: "malade", etat: "declaree" });
    await expect(controlerValidation("validerDemande", auth)).rejects.toThrow(/malade/);
    await controlerValidation("declarerSituation", auth);
    base.delete("pointage_jours/2026-12-31_u:ch1");
    base.set("utilisateurs/ch1", { finContrat: { statut: "en_cours", dateFin: "2027-01-01" } });
    await expect(controlerValidation("deciderDemandePieces", auth)).rejects.toThrow(/droits de validation/);
  });
  it("Mme TANO : ses validations restent possibles même déclarée malade (31/12/2026)", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 31, 9, 0)));
    const { controlerValidation } = await import("./pointage-discipline.js");
    const auth = { uid: "raf1", nom: "TANO AXELLE MARIE-ANDREE", token: { actif: true, c: "RAF" } };
    base.set("pointage_jours/2026-12-31_u:raf1", { date: "2026-12-31", uid: "raf1", nom: "TANO AXELLE MARIE-ANDREE", situation: "malade", etat: "validee" });
    await controlerValidation("validerDemande", auth);
    await controlerValidation("payerDemande", { ...auth, nom: "AXELLE TANO MARIE-ANDREE" });
  });
});
