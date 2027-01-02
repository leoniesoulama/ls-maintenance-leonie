// Rations : lot, double envoi et exception, avec une base Firestore simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin) }),
  set: async (d, o) => {
    const suite = o?.merge ? { ...(base.get(chemin) || {}), ...d } : { ...d };
    for (const [k, v] of Object.entries(suite)) if (v?.constructor?.name === "DeleteTransform") delete suite[k];
    base.set(chemin, suite);
  },
  update: async (d) => { const a = base.get(chemin); base.set(chemin, { ...a, ...d, histo: d.histo?.__union ? [...(a.histo || []), ...d.histo.__union] : a.histo }); },
});
const docsDe = (nom, f = () => true) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && f(base.get(k))).map((k) => ({ id: k.slice(nom.length + 1), ref: docRef(k), data: () => base.get(k) }));
const requete = (nom, filtres) => ({
  where: (c, op, v) => requete(nom, [...filtres, (d) => (op === ">=" ? d[c] >= v : op === "==" ? d[c] === v : op === "in" ? v.includes(d[c]) : d[c] <= v)]),
  select: () => requete(nom, filtres),
  get: async () => ({ docs: docsDe(nom, (d) => filtres.every((x) => x(d))) }),
});
const db = {
  doc: docRef,
  collection: (nom) => ({ doc: () => docRef(`${nom}/L${++n}`), ...requete(nom, []) }),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => r.set(d, o), update: (r, d) => r.update(d) }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }), serverTimestamp: () => 1, increment: (n) => ({ __plus: n }) } }));
vi.mock("./code-personnel.js", () => ({ exigerDeverrouillage: async () => {}, verifierCodePersonnel: async (_u, c) => { if (c !== "1234") throw new Error("Code incorrect"); } }));
const { COMMANDES_RATIONS: C, ajouterRationApresConfirmation } = await import("./rations.js");

const req = (uid, c, data, nom = uid.toUpperCase()) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const jour = (cle, plus = {}) => ({ date: "2026-11-03", cle, nom: cle.toUpperCase(), site: "Tongon", etat: "validee", situation: "repos", fonction: "CHAUFFEUR", ...plus });
const periode = { site: "Tongon", du: "2026-11-03", au: "2026-11-03", mode: "Mobile money (Wave)", wave: "0707000000", montantsConfirmes: true };

beforeEach(() => {
  base.clear();
  base.set("pointage_config/config", { superviseurs: [{ uid: "sup", nom: "SUP" }, { uid: "sup2", nom: "SUP2" }] });
  base.set("pointage_jours/1", jour("a", { situation: "en_fonction_camion", details: { vehicule: "1791LR01" }, soir: { etat: "declaree" } }));
  base.set("pointage_jours/2", jour("b"));
  base.set("pointage_jours/3", jour("c", { etat: "declaree" }));
  // Congé : seule journée sans droit (un chauffeur sur site sans camion a désormais une ration, 20/12/2026)
  base.set("pointage_jours/4", jour("d", { situation: "conge" }));
  // Numéros Wave déjà connus (une ancienne demande) : 1 personne, 1 numéro (13/12/2026)
  base.set("demandes/ancienne", { createdAt: Date.now(), lignes: ["A", "B", "C", "D", "X", "Z", "T"].map((nom, i) => ({ benef: nom, wave: `07000000${String(i).padStart(2, "0")}` })) });
});

describe("lot de rations", () => {
  it("valideur du site (14/12/2026) : à Tongon, seul le valideur désigné envoie les rations ; la Direction le supplée", async () => {
    base.set("pointage_config/config", { superviseurs: [{ uid: "sup", nom: "SUP" }, { uid: "sup2", nom: "SUP2" }], validateursSites: { Tongon: [{ uid: "sup2", nom: "STONE" }] } });
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a).toMatchObject({ peutEnvoyer: false, valideurs: ["STONE"] });
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).rejects.toThrow(/validés par STONE/);
    expect((await C.apercuRations(req("sup2", "SUP", periode))).peutEnvoyer).toBe(true);
    const r = await C.soumettreLotRations(req("sup2", "SUP", periode));
    expect(r.lignes).toBe(2);
  });
  it("oui / non (12/12/2026) : une journée à « Non » ne part pas et reste disponible", async () => {
    const a = await C.apercuRations(req("sup", "SUP", periode));
    const non = a.droits[0];
    const r = await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: [non.id] }));
    expect(r.lignes).toBe(a.droits.length - 1);
    expect(docsDe("rations_droits")).toHaveLength(a.droits.length - 1);
    const b = await C.apercuRations(req("sup", "SUP", periode));
    expect(b.droits.map((l) => l.id)).toEqual([non.id]);
  });
  it("calcule sans écrire, puis crée le lot et une seule demande ; un second envoi ne double rien", async () => {
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a).toMatchObject({ total: 7500, peutEnvoyer: true });
    expect(a.aConfirmer).toHaveLength(1);
    expect(docsDe("demandes", (d) => !!d.type)).toHaveLength(0);
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    expect(r).toMatchObject({ total: 7500, lignes: 2 });
    expect(base.get(`demandes/${r.id}`)).toMatchObject({ type: "ration", benef: "Chaque personne, sur son numéro Wave (2)", total: 7575, statut: "attente", etat: "attente" });
    expect(docsDe("rations_droits")).toHaveLength(2);
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).rejects.toThrow(/Aucun droit/);
  });
  it("une demande rejetée libère les journées", async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "refuse" });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(7500);
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).resolves.toMatchObject({ total: 7500 });
  });
  it("droits : seul un responsable envoie ; mode de paiement exigé", async () => {
    await expect(C.soumettreLotRations(req("x", "SUP", periode))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, mode: "" }))).rejects.toThrow(/mode/);
  });
});

describe("exception sans camion", () => {
  it("sans camion sur site : 2 500 F d'office, 5 000 F après l'exception (RH, Opérations, Direction) ; le support ne décide pas", async () => {
    base.set("pointage_jours/4", jour("d", { situation: "sans_camion" }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(10000);
    await expect(C.exceptionRation(req("o", "OPS", { id: "4", action: "justifier", motif: "Camion en panne" }))).rejects.toThrow();
    await C.exceptionRation(req("sup", "DG", { id: "4", action: "justifier", motif: "Camion en panne" }));
    await C.exceptionRation(req("o", "OPS", { id: "4", action: "transmettre" }));
    await expect(C.exceptionRation({ auth: { uid: "t", nom: "T", token: { actif: true, c: "DG", t: true } }, data: { id: "4", action: "valider" } })).rejects.toThrow();
    await C.exceptionRation(req("dg", "DG", { id: "4", action: "valider" }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(12500);
  });
});

describe("remise sur site", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const envoye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    const demande = r.id;
    base.set(`demandes/${demande}`, { ...base.get(`demandes/${demande}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return { lot: demande.replace("rat-", ""), demande };
  };
  it("réception, signature, retour confirmé par la caisse, clôture : la journée non remise revient au calcul", async () => {
    const { lot } = await envoye();
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }))).rejects.toThrow(/reste/);
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: "" }))).rejects.toThrow(/signature/);
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    expect(base.get(`rations_emargements/${lot}_a`)).toMatchObject({ nom: "A", montant: 5000, signature: SIG });
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 2500, motif: "B absent" }));
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.bilan).toMatchObject({ recu: 7500, distribue: 5000, resteADistribuer: 0 });
    expect(f.personnes.find((p) => p.cle === "a").emargement.signature).toBe(SIG);
    await expect(C.cloturerRemiseRations(req("raf", "RAF", { id: lot }))).rejects.toThrow(/caisse/);
    await expect(C.confirmerRetourRations(req("sup", "SUP", { id: lot, retour: f.remise.retours[0].id, compte: "especes" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.confirmerRetourRations(req("raf", "RAF", { id: lot, retour: f.remise.retours[0].id, compte: "especes" }));
    expect(docsDe("caisse_mouvements")[0].data()).toMatchObject({ type: "retour_ration", compte: "especes", montant: 2500 });
    expect(base.get("caisse_solde/especes").montant).toEqual({ __plus: 2500 });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(0);
    await expect(C.cloturerRemiseRations(req("sup", "SUP", { id: lot }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.cloturerRemiseRations(req("raf", "RAF", { id: lot }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).droits.map((l) => l.nom)).toEqual(["B"]);
  });
  it("caisse habilitée : code exigé ; compte Caisse non habilité : refusé", async () => {
    const { lot } = await envoye();
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 7500, motif: "Personne présente" }));
    const retour = base.get(`rations_lots/${lot}`).remise.retours[0].id;
    await expect(C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes" }))).rejects.toMatchObject({ code: "permission-denied" });
    base.set("utilisateurs/c", { payeur: true });
    await expect(C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes", code: "0000" }))).rejects.toThrow(/Code/);
    await C.confirmerRetourRations(req("c", "CAISSE", { id: lot, retour, compte: "especes", code: "1234" }));
    expect(base.get(`rations_lots/${lot}`).remise.retours[0].confirme.compte).toBe("especes");
  });
  it("liste du site : un lot rejeté n'y figure pas", async () => {
    const { demande } = await envoye();
    expect((await C.listeRemises(req("sup", "SUP", { site: "Tongon" }))).lots).toHaveLength(1);
    base.set(`demandes/${demande}`, { ...base.get(`demandes/${demande}`), statut: "refuse" });
    expect((await C.listeRemises(req("sup", "SUP", { site: "Tongon" }))).lots).toHaveLength(0);
  });
});

describe("remise sans réseau", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const heure = Date.now() - 3600000;
  const lotPaye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return r.id.replace("rat-", "");
  };
  const file = (d) => ({ ...d, depuisFile: true, heureAppareil: heure });
  it("heure du téléphone gardée, entrée arrivée deux fois comptée une fois", async () => {
    const lot = await lotPaye();
    const rec = file({ id: lot, montant: 7500, horsLigneId: "h1" });
    await C.recevoirFondsRations(req("sup", "SUP", rec));
    await C.recevoirFondsRations(req("sup", "SUP", rec));
    const sig = file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h2" });
    await C.emargerRation(req("sup", "SUP", sig));
    await C.emargerRation(req("sup", "SUP", sig));
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.bilan).toMatchObject({ recu: 7500, distribue: 5000 });
    expect(f.remise.emarges[0]).toMatchObject({ at: heure, horsLigneId: "h2" });
    expect(f.remise.tentatives).toHaveLength(0);
  });
  it("deux téléphones signent la même personne : la seconde signature n'est pas perdue et n'est pas comptée", async () => {
    const lot = await lotPaye();
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h1" })));
    const r = await C.emargerRation(req("sup2", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h2" })));
    expect(r.nonRetenue).toMatch(/déjà émargé/);
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.bilan.distribue).toBe(5000);
    expect(f.remise.tentatives[0]).toMatchObject({ sorte: "emargement", nom: "A", signature: SIG });
    expect(f.personnes.find((p) => p.cle === "a").emargement.par.uid).toBe("sup");
  });
  it("un envoi sans droit reste dans la file : le serveur refuse au lieu de classer", async () => {
    const lot = await lotPaye();
    await expect(C.emargerRation(req("x", "SUP", file({ id: lot, cle: "a", signature: SIG, horsLigneId: "h" })))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("photo de la feuille signée : responsable, photo du pointage exigée, origine galerie gardée ; pas sans droit", async () => {
    const lot = await lotPaye();
    const photo = { path: "photos/pointage/f1.jpg", url: "https://firebasestorage.googleapis.com/f1" };
    await expect(C.joindreFeuilleEmargement(req("sup", "SUP", { id: lot, photo: { path: "ailleurs/x.jpg", url: photo.url } }))).rejects.toThrow(/obligatoire/);
    await expect(C.joindreFeuilleEmargement(req("x", "SUP", { id: lot, photo }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.joindreFeuilleEmargement(req("sup", "SUP", { id: lot, photo, galerie: true }));
    const f = await C.ficheRemise(req("sup", "SUP", { id: lot }));
    expect(f.remise.feuilles).toHaveLength(1);
    expect(f.remise.feuilles[0]).toMatchObject({ path: photo.path, galerie: true, par: { uid: "sup" } });
    expect(f.peut.feuille).toBe(true);
  });
});

describe("barème à l'écran", () => {
  const demain = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const v = { depuis: demain, plein: 6000, reduit: 3000, motif: "Nouvelle décision" };
  it("seule la Direction le change, le support non ; le calcul s'en sert", async () => {
    await expect(C.modifierBaremeRations(req("raf", "RAF", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.modifierBaremeRations({ auth: { uid: "t", nom: "T", token: { actif: true, c: "DG", t: true } }, data: v })).rejects.toMatchObject({ code: "permission-denied" });
    await C.modifierBaremeRations(req("dg", "DG", v));
    const r = await C.lireBaremesRations(req("raf", "RAF", {}));
    expect(r.baremes.map((b) => b.plein)).toEqual([5000, 6000]);
    expect(r.peutModifier).toBe(false);
    base.set("pointage_jours/9", jour("z", { date: demain, situation: "repos" }));
    expect((await C.apercuRations(req("sup", "SUP", { site: "Tongon", du: demain, au: demain }))).total).toBe(3000);
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(7500);
    await C.modifierBaremeRations(req("dg", "DG", { annuler: demain }));
    expect((await C.lireBaremesRations(req("dg", "DG", {}))).baremes).toHaveLength(1);
  });
});

describe("correction après paiement", () => {
  const lotPaye = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    return { lot: r.id.replace("rat-", ""), demande: r.id };
  };
  const correction = (lot, cle, valeur) => ({ id: lot, date: "2026-11-03", cle, valeur, motif: "Erreur de situation" });
  const dejaSignee = async (lot, cle) => {
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", { id: lot, cle, signature: `data:image/png;base64,${"A".repeat(200)}` }));
  };
  it("REC26 : trop payé : ajustement lié, lot et paiement inchangés, remboursement au solde", async () => {
    const { lot, demande } = await lotPaye();
    await dejaSignee(lot, "a");
    const avantLot = JSON.stringify(base.get(`rations_lots/${lot}`));
    const avantDem = JSON.stringify(base.get(`demandes/${demande}`));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "reduit")));
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "zero")))).rejects.toThrow(/déjà ouverte/);
    await expect(C.traiterCorrectionRation(req("o", "OPS", { id, sorte: "decider", decision: "valider" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`)).toMatchObject({ etat: "a_rembourser", avant: 5000, apres: 2500, ecart: -2500 });
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "rembourser", compte: "especes" }));
    expect(docsDe("caisse_mouvements")[0].data()).toMatchObject({ type: "retour_ration", montant: 2500, compte: "especes" });
    expect(JSON.stringify(base.get(`rations_lots/${lot}`))).toBe(avantLot);
    expect(JSON.stringify(base.get(`demandes/${demande}`))).toBe(avantDem);
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.ajustements[0].etat).toBe("rembourse");
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "rembourser", compte: "especes" }))).rejects.toThrow(/Rien à rembourser/);
  });
  it("complément : mini-lot et demande de Caisse liés ; rejeté en Caisse, il ne compte pas", async () => {
    const { lot } = await lotPaye();
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "b", "plein")));
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }))).rejects.toThrow(/mode/);
    const r = await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider", mode: "Espèces" }));
    const a = base.get(`rations_ajustements/${id}`);
    expect(a.etat).toBe("complement");
    expect(base.get(`rations_lots/${a.complement.lot}`)).toMatchObject({ complementDe: base.get(`rations_lots/${lot}`).num, total: 2500 });
    expect(base.get(`demandes/${a.complement.demande}`)).toMatchObject({ type: "ration", total: 2500, statut: "attente", benef: "SUP", num: r.num });
    base.set(`demandes/${a.complement.demande}`, { ...base.get(`demandes/${a.complement.demande}`), statut: "refuse" });
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.ajustements[0].rejete).toBe(true);
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "b", "plein")))).resolves.toBeTruthy();
  });
  it("jamais sa propre correction, pas avant le paiement, abandon par la Direction seule", async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    const lot = r.id.replace("rat-", "");
    await expect(C.proposerCorrectionRation(req("sup", "SUP", correction(lot, "a", "reduit")))).rejects.toThrow(/pas encore payé/);
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    await dejaSignee(lot, "a");
    const { id } = await C.proposerCorrectionRation(req("dg", "DG", correction(lot, "a", "reduit")));
    await expect(C.traiterCorrectionRation(req("dg", "DG", { id, sorte: "decider", decision: "valider" }))).rejects.toThrow(/propre correction/);
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    await expect(C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "abandonner", motif: "Personne partie" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.traiterCorrectionRation(req("dg", "DG", { id, sorte: "abandonner", motif: "Personne partie" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("abandonne");
  });
});

describe("remise et correction", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const pret = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    const lot = r.id.replace("rat-", "");
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    return lot;
  };
  const cor = (lot) => ({ id: lot, date: "2026-11-03", cle: "a", valeur: "reduit", motif: "Était en repos" });
  it("signature refusée pendant la correction ; baisse validée avant signature : déduite, pas de remboursement", async () => {
    const lot = await pret();
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    await expect(C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }))).rejects.toThrow(/bloquée/);
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "b", signature: SIG }));
    await expect(C.cloturerRemiseRations(req("raf", "RAF", { id: lot }))).rejects.toThrow(/décision de la Finance/);
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("deduite");
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    expect(base.get(`rations_emargements/${lot}_a`).montant).toBe(2500);
  });
  it("déjà signée : la baisse reste un remboursement", async () => {
    const lot = await pret();
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG }));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    expect(base.get(`rations_ajustements/${id}`).etat).toBe("a_rembourser");
  });
  it("signature arrivée de la file pendant une correction : gardée, pas comptée", async () => {
    const lot = await pret();
    await C.proposerCorrectionRation(req("sup", "SUP", cor(lot)));
    const r = await C.emargerRation(req("sup", "SUP", { id: lot, cle: "a", signature: SIG, horsLigneId: "h", heureAppareil: Date.now() - 1000, depuisFile: true }));
    expect(r.nonRetenue).toMatch(/bloquée/);
    const f = await C.ficheRemise(req("raf", "RAF", { id: lot }));
    expect(f.bilan.distribue).toBe(0);
    expect(f.remise.tentatives[0]).toMatchObject({ sorte: "emargement", signature: SIG });
  });
});

describe("journée corrigée revenue au calcul", () => {
  const SIG = `data:image/png;base64,${"A".repeat(200)}`;
  const nonServieCorrigee = async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "valide", paiement: { at: 1, mode: "Espèces" } });
    const lot = r.id.replace("rat-", "");
    await C.recevoirFondsRations(req("sup", "SUP", { id: lot, montant: 7500 }));
    await C.emargerRation(req("sup", "SUP", { id: lot, cle: "b", signature: SIG }));
    const { id } = await C.proposerCorrectionRation(req("sup", "SUP", { id: lot, date: "2026-11-03", cle: "a", valeur: "reduit", motif: "Était en repos" }));
    await C.traiterCorrectionRation(req("raf", "RAF", { id, sorte: "decider", decision: "valider" }));
    await C.declarerRetourRations(req("sup", "SUP", { id: lot, montant: 5000, motif: "A absent" }));
    const retour = base.get(`rations_lots/${lot}`).remise.retours[0].id;
    await C.confirmerRetourRations(req("raf", "RAF", { id: lot, retour, compte: "especes" }));
    await C.cloturerRemiseRations(req("raf", "RAF", { id: lot }));
  };
  it("elle revient au montant corrigé, pas à celui du pointage", async () => {
    await nonServieCorrigee();
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a.droits.map((l) => [l.nom, l.montant])).toEqual([["A", 2500]]);
    expect(a.total).toBe(2500);
    expect(a.droits[0].raison).toMatch(/corrigé/);
  });
  it("le nouveau lot garde ce montant ; rejeté, la journée le garde encore", async () => {
    await nonServieCorrigee();
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    expect(r.total).toBe(2500);
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "refuse" });
    expect((await C.apercuRations(req("sup", "SUP", periode))).total).toBe(2500);
  });
});

describe("regroupement des demandes de ration (13/12/2026)", () => {
  it("ajout à une demande du site sans validation : même numéro, mêmes lignes plus les nouvelles, total recalculé", async () => {
    // Première demande : seulement « a »
    const a0 = await C.apercuRations(req("sup", "SUP", periode));
    const sauf = (cle) => a0.droits.filter((l) => l.cle !== cle).map((l) => l.id);
    const r1 = await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: sauf("a") }));
    expect(r1.lignes).toBe(1);
    // « c » confirmé ensuite : la demande du site est proposée au regroupement
    base.set("pointage_jours/3", { ...base.get("pointage_jours/3"), etat: "validee" });
    const a1 = await C.apercuRations(req("sup2", "SUP", periode));
    expect(a1.regroupables.map((d) => d.id)).toEqual([r1.id]);
    const r2 = await C.soumettreLotRations(req("sup2", "SUP", { site: "Tongon", du: "2026-11-03", au: "2026-11-03", ajouterA: r1.id, montantsConfirmes: true }));
    expect(r2).toMatchObject({ id: r1.id, num: r1.num, regroupe: true, lignes: 3, ajoutees: 2 }); // « b » (à Non la 1re fois) et « c »
    expect(docsDe("demandes", (d) => !!d.type)).toHaveLength(1);
    const d = base.get(`demandes/${r1.id}`);
    expect(d.lignes).toHaveLength(3);
    expect(d.total).toBeGreaterThan(base.get(`rations_lots/${d.origine.id}`).total); // frais Wave compris
    expect(d.etape).toBe(0);
    expect(d.histo.at(-1).action).toMatch(/ajoutée\(s\).*regroupement/);
    expect(base.get(`rations_lots/${d.origine.id}`).ajouts).toHaveLength(1);
    expect(docsDe("rations_droits").every((x) => x.data().demande === r1.id)).toBe(true);
  });
  it("impossible après une validation, ou sur une demande d'un autre site", async () => {
    const a0 = await C.apercuRations(req("sup", "SUP", periode));
    const r1 = await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: a0.droits.slice(1).map((l) => l.id) }));
    const d = base.get(`demandes/${r1.id}`);
    base.set(`demandes/${r1.id}`, { ...d, etape: 1, circuit: d.circuit.map((e, i) => (i === 0 ? { ...e, fait: { at: 1, by: { nom: "N1" } } } : e)) });
    expect((await C.apercuRations(req("sup", "SUP", periode))).regroupables).toEqual([]);
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, ajouterA: r1.id }))).rejects.toThrow(/déjà reçu une validation/);
    base.set(`demandes/${r1.id}`, { ...d, site: "Nassian", sites: ["Nassian"] });
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, ajouterA: r1.id }))).rejects.toThrow(/autre site/);
  });
});

describe("montants confirmés par le superviseur avant l'envoi (13/12/2026)", () => {
  it("refuse l'envoi sans confirmation ; garde un montant modifié avec son motif", async () => {
    const { montantsConfirmes, ...sans } = periode;
    await expect(C.soumettreLotRations(req("sup", "SUP", sans))).rejects.toThrow(/Confirmez les montants/);
    const a = await C.apercuRations(req("sup", "SUP", periode));
    const l = a.droits[0];
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, montants: { [l.id]: { montant: l.montant + 1000 } } }))).rejects.toThrow(/motif/);
    const r = await C.soumettreLotRations(req("sup", "SUP", { ...periode, montants: { [l.id]: { montant: l.montant + 1000, motif: "Heures de nuit" } } }));
    expect(r.total).toBe(a.total + 1000);
    const lot = docsDe("rations_lots")[0].data();
    expect(lot.lignes.find((x) => x.cle === l.cle)).toMatchObject({ montant: l.montant + 1000, montantCalcule: l.montant, motifMontant: "Heures de nuit" });
    expect(lot.montantsConfirmes).toMatchObject({ modifies: 1 });
    expect(base.get(`demandes/${r.id}`).obs).toMatch(/Heures de nuit/);
    expect(docsDe("rations_droits").map((x) => x.data()).find((x) => x.cle === l.cle).montant).toBe(l.montant + 1000);
  });
});

describe("« Non » du superviseur gardé (01/01/2027)", () => {
  it("une journée répondue « Non » reste à « Non » au calcul suivant et n'est jamais ajoutée d'office", async () => {
    const a0 = await C.apercuRations(req("sup", "SUP", periode));
    const b = a0.droits.find((l) => l.cle === "b");
    const r1 = await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: [b.id] }));
    const a1 = await C.apercuRations(req("sup", "SUP", periode));
    expect(a1.droits.find((l) => l.cle === "b")?.exclu).toBe(base.get(`demandes/${r1.id}`).num);
    // confirmée à nouveau (correction, valideur) : pas d'ajout automatique à la demande
    expect(await ajouterRationApresConfirmation({ uid: "sup", nom: "SUP" }, "2")).toBeNull();
    const lot = base.get(`rations_lots/${base.get(`demandes/${r1.id}`).origine.id}`);
    expect(lot.lignes.map((l) => l.cle)).not.toContain("b");
  });
});

describe("journée confirmée après l'envoi : ajoutée directement à la demande du jour (13/12/2026)", () => {
  it("ajoute la ration de la journée confirmée à la demande du site et du jour, une seule fois ; refuse un doublon au regroupement", async () => {
    const a0 = await C.apercuRations(req("sup", "SUP", periode));
    const r1 = await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: a0.droits.filter((l) => l.cle !== "a").map((l) => l.id) }));
    base.set("pointage_jours/3", { ...base.get("pointage_jours/3"), etat: "validee" });
    const res = await ajouterRationApresConfirmation({ uid: "sup", nom: "SUP" }, "3");
    expect(res).toMatchObject({ num: base.get(`demandes/${r1.id}`).num });
    const lot = base.get(`rations_lots/${base.get(`demandes/${r1.id}`).origine.id}`);
    expect(lot.lignes.map((l) => l.cle)).toEqual(["a", "c"]);
    expect(lot.ajoutsAuto).toHaveLength(1);
    expect(await ajouterRationApresConfirmation({ uid: "sup", nom: "SUP" }, "3")).toBeNull();
    // Même personne sous une autre clé, le même jour : regroupement refusé
    base.set("pointage_jours/5", jour("x", { nom: "A", situation: "repos" }));
    await expect(C.soumettreLotRations(req("sup2", "SUP", { site: "Tongon", du: "2026-11-03", au: "2026-11-03", ajouterA: r1.id, montantsConfirmes: true,
      exclus: (await C.apercuRations(req("sup", "SUP", periode))).droits.filter((l) => l.cle !== "x").map((l) => l.id) }))).rejects.toThrow(/Déjà dans cette demande/);
  });
});

describe("un numéro Wave par personne (13/12/2026)", () => {
  it("chaque ligne part avec le numéro connu ; la demande est payée à chaque personne", async () => {
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a.droits.every((l) => /^0\d{9}$/.test(l.wave))).toBe(true);
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    const d = base.get(`demandes/${r.id}`);
    expect(d.lignes.every((l) => /^0\d{9}$/.test(l.wave))).toBe(true);
    expect(d.benef).toMatch(/Chaque personne/);
    expect(d.wave).toBe("");
  });
  it("numéro inconnu : refusé tant que le superviseur ne l'a pas saisi ; un même numéro pour deux personnes refusé", async () => {
    base.delete("demandes/ancienne");
    await expect(C.soumettreLotRations(req("sup", "SUP", periode))).rejects.toThrow(/Numéro Wave manquant/);
    const a = await C.apercuRations(req("sup", "SUP", periode));
    const noms = [...new Set(a.droits.map((l) => l.nom))];
    await expect(C.soumettreLotRations(req("sup", "SUP", { ...periode, waves: Object.fromEntries(noms.map((x) => [x, "0700000001"])) }))).rejects.toThrow(/deux personnes/);
    const r = await C.soumettreLotRations(req("sup", "SUP", { ...periode, waves: Object.fromEntries(noms.map((x, i) => [x, `070000001${i}`])) }));
    expect(base.get(`demandes/${r.id}`).lignes.map((l) => l.wave).every(Boolean)).toBe(true);
  });
});

describe("numéros Wave changés (v580, 25/12/2026)", () => {
  it("le téléphone de contact ne remplace plus le numéro déjà payé ; un numéro saisi est retenu ; la demande se corrige avant paiement", async () => {
    // Téléphone de contact différent du numéro Wave déjà payé (cas signalé à PFO-Bouna)
    base.set("caisse_config/personnel", { personnel: [{ nom: "A", categorie: "CONDUITE POIDS LOURDS", telephone: "0101999999" }, { nom: "B", categorie: "CONDUITE POIDS LOURDS" }] });
    const a = await C.apercuRations(req("sup", "SUP", periode));
    expect(a.droits.find((l) => l.nom === "A").wave).toBe("0700000000");
    // Le superviseur corrige le numéro de B : retenu dans la liste du personnel
    const r = await C.soumettreLotRations(req("sup", "SUP", { ...periode, waves: { B: "0505050505" } }));
    expect(base.get(`demandes/${r.id}`).lignes.find((l) => l.benef === "B").wave).toBe("0505050505");
    expect(base.get("caisse_config/personnel").personnel.find((p) => p.nom === "B").wave).toBe("0505050505");
    // Correction dans la demande (pas encore payée) par la caisse : la ligne du lot suit, le numéro est retenu
    const { COMMANDES_WAVES: W } = await import("./waves-caisse.js");
    const d = base.get(`demandes/${r.id}`);
    const i = d.lignes.findIndex((l) => l.benef === "A");
    await expect(W.corrigerWaveDemande(req("x", "SUP", { id: r.id, index: i, wave: "0606060606", motif: "bon numéro" }))).rejects.toThrow(/Réservé/);
    await W.corrigerWaveDemande(req("caisse", "CAISSE", { id: r.id, index: i, wave: "0606060606", motif: "numéro donné par la personne" }));
    expect(base.get(`demandes/${r.id}`).lignes[i].wave).toBe("0606060606");
    expect(base.get(`rations_lots/${d.origine.id}`).lignes.find((l) => l.nom === "A").wave).toBe("0606060606");
    expect(base.get("caisse_config/personnel").personnel.find((p) => p.nom === "A").wave).toBe("0606060606");
    // Payée : plus de correction
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), paiement: { at: 1 } });
    await expect(W.corrigerWaveDemande(req("caisse", "CAISSE", { id: r.id, index: i, wave: "0707070707", motif: "encore" }))).rejects.toThrow(/déjà payée/);
  });
});

describe("confirmation du numéro Wave à la place de la personne (v648)", () => {
  it("Mme KONE confirme à la place (vérifié) ; personne d'autre ; jamais un numéro d'une autre personne", async () => {
    const { COMMANDES_WAVES: W } = await import("./waves-caisse.js");
    base.set("caisse_config/personnel", { personnel: [{ nom: "A", categorie: "CONDUITE POIDS LOURDS" }, { nom: "B", wave: "0505050505", waveConfirme: { at: 1 } }] });
    base.set("utilisateurs/ua", { nom: "A", actif: true, roleCaisse: "SUP" });
    expect(await W.droitsWaveCaisse(req("k", "CAISSE", {}, "TILOKENI KONE"))).toEqual({ confirmerALaPlace: true });
    expect(await W.droitsWaveCaisse(req("c", "CAISSE", {}, "AUTRE CAISSE"))).toEqual({ confirmerALaPlace: false });
    await expect(W.confirmerWaveALaPlace(req("c", "CAISSE", { nom: "A", wave: "0707070707", verifie: true }, "AUTRE CAISSE"))).rejects.toThrow(/Réservé/);
    await expect(W.confirmerWaveALaPlace(req("k", "CAISSE", { nom: "A", wave: "0707070707" }, "KONE TILOKENI"))).rejects.toThrow(/vérifié/);
    await expect(W.confirmerWaveALaPlace(req("k", "CAISSE", { nom: "A", wave: "0505050505", verifie: true }, "KONE TILOKENI"))).rejects.toThrow(/déjà confirmé par B/);
    await W.confirmerWaveALaPlace(req("k", "CAISSE", { nom: "A", wave: "0707070707", verifie: true }, "KONE TILOKENI"));
    expect(base.get("caisse_config/personnel").personnel.find((p) => p.nom === "A")).toMatchObject({ wave: "0707070707", waveConfirme: { aLaPlace: true, par: { uid: "k" } } });
    expect(base.get("utilisateurs/ua").waveConfirme).toMatchObject({ aLaPlace: true });
    await expect(W.confirmerWaveALaPlace(req("k", "CAISSE", { nom: "A", wave: "0808080808", verifie: true }, "KONE TILOKENI"))).rejects.toThrow(/déjà confirmé/);
  });
});

describe("confirmation du numéro Wave par la personne (v582)", () => {
  it("la personne confirme (3 fois) ; le lot prend son numéro ; plus de changement ; rappel à ceux qui ne l'ont pas fait", async () => {
    const { COMMANDES_WAVES: W, tournerRappelsWave } = await import("./waves-caisse.js");
    base.set("caisse_config/personnel", { personnel: [{ nom: "A", categorie: "CONDUITE POIDS LOURDS" }, { nom: "B", categorie: "CONDUITE POIDS LOURDS", wave: "0505050505" }] });
    base.set("utilisateurs/ua", { nom: "A", actif: true, roleCaisse: "SUP" });
    base.set("utilisateurs/ub", { nom: "B", actif: true, roleCaisse: "SUP" });
    base.set("utilisateurs/dg", { nom: "DG", actif: true, roleCaisse: "DG" });
    const m = await W.monNumeroWave(req("ua", "SUP", {}, "A"));
    expect(m).toMatchObject({ enListe: true, confirme: false });
    await expect(W.confirmerMonNumeroWave(req("ua", "SUP", { wave: "0707070707", confirmations: 2 }, "A"))).rejects.toThrow(/trois fois/);
    await W.confirmerMonNumeroWave(req("ua", "SUP", { wave: "0707070707", confirmations: 3 }, "A"));
    expect(base.get("caisse_config/personnel").personnel.find((p) => p.nom === "A")).toMatchObject({ wave: "0707070707", waveConfirme: { par: { uid: "ua" } } });
    expect(base.get("utilisateurs/ua").waveConfirme.at).toBeTruthy();
    await expect(W.confirmerMonNumeroWave(req("ua", "SUP", { wave: "0808080808", confirmations: 3 }, "A"))).rejects.toThrow(/ne peut plus être changé/);
    // Le lot de rations : le numéro confirmé l'emporte sur ce que tape le superviseur
    const r = await C.soumettreLotRations(req("sup", "SUP", { ...periode, waves: { A: "0303030303" } }));
    expect(base.get(`demandes/${r.id}`).lignes.filter((l) => l.benef === "A").every((l) => l.wave === "0707070707")).toBe(true);
    // La caisse ne peut plus le remplacer ; la RAF le débloque avec un motif
    await expect(W.retenirNumeroWave(req("caisse", "CAISSE", { nom: "A", wave: "0909090909" }))).rejects.toThrow(/confirmé lui-même/);
    await expect(W.debloquerNumeroWave(req("caisse", "CAISSE", { nom: "A", motif: "téléphone perdu" }))).rejects.toThrow(/RAF/);
    await W.debloquerNumeroWave(req("raf", "RAF", { nom: "A", motif: "téléphone perdu" }));
    expect(base.get("caisse_config/personnel").personnel.find((p) => p.nom === "A").waveConfirme).toBeUndefined();
    // Rappel : une fois par jour, à ceux qui n'ont pas confirmé (pas la Direction)
    const t = Date.parse("2026-12-26T08:00:00Z");
    const x = await tournerRappelsWave(t);
    expect(x.envoye).toBe(2);
    expect((await tournerRappelsWave(t + 3600e3)).envoye).toBe(0);
  });
});


describe("rations payées en dehors de l'application (v605)", () => {
  const justif = [{ path: "photos/caisse/recu.jpg", url: "https://firebasestorage.googleapis.com/x", nom: "Reçu Wave" }];
  it("la Finance marque les journées avec justificatif : elles ne repartent plus, même après l'annulation de leur lot", async () => {
    const r = await C.soumettreLotRations(req("sup", "SUP", periode));
    base.set(`demandes/${r.id}`, { ...base.get(`demandes/${r.id}`), statut: "annule" });
    await expect(C.apercuRationsHorsApp(req("sup", "SUP", periode))).rejects.toThrow(/RAF/);
    const a = await C.apercuRationsHorsApp(req("raf", "RAF", periode));
    expect(a.lignes.map((l) => l.sorte).sort()).toEqual(["a_confirmer", "droit", "droit"]);
    await expect(C.marquerRationsHorsApp(req("raf", "RAF", { ...periode, motif: "Payé par Wave le 18/12" }))).rejects.toThrow(/justificatif/);
    const m = await C.marquerRationsHorsApp(req("raf", "RAF", { ...periode, motif: "Payé par Wave le 18/12", justificatifs: justif }));
    expect(m).toMatchObject({ journees: 3, total: 7500, ignorees: 0 });
    expect(base.get("rations_droits/2026-11-03_a")).toMatchObject({ horsApplication: true, hors: m.id });
    // Ni nouveau lot, ni journée « à confirmer » qui repartirait une fois confirmée
    const b = await C.apercuRations(req("sup", "SUP", periode));
    expect(b.droits).toHaveLength(0);
    expect(b.dejaEngages).toHaveLength(3);
    base.set("pointage_jours/3", jour("c"));
    expect((await C.apercuRations(req("sup", "SUP", periode))).droits).toHaveLength(0);
    expect(await ajouterRationApresConfirmation({ uid: "sup", nom: "SUP" }, "3")).toBeNull();
    // Annulation par erreur (RAF, motif) : les journées reviennent au calcul
    await expect(C.annulerRationsHorsApp(req("cai", "CAISSE", { id: m.id, motif: "Erreur de site" }))).rejects.toThrow(/RAF/);
    await C.annulerRationsHorsApp(req("raf", "RAF", { id: m.id, motif: "Erreur de site" }));
    expect((await C.apercuRations(req("sup", "SUP", periode))).droits).toHaveLength(3);
  });
  it("une journée déjà dans une demande en cours n'est pas marquée", async () => {
    await C.soumettreLotRations(req("sup", "SUP", { ...periode, exclus: [] }));
    const a = await C.apercuRationsHorsApp(req("cai", "CAISSE", periode));
    expect(a.deja).toHaveLength(2);
    expect(a.deja[0].ou).toMatch(/Dans la demande/);
    const m = await C.marquerRationsHorsApp(req("cai", "CAISSE", { ...periode, motif: "Payé par Wave", justificatifs: justif }));
    expect(m.journees).toBe(1);
  });
});
