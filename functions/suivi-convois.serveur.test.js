// Suivi des convois (v509) : recette des deux porte-chars par les commandes, base simulée (même banc que bons).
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
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({ file: () => ({ exists: async () => [true], getSignedUrl: async () => ["https://lien-signe"] }) }) }) }));
const { COMMANDES_SUIVI_CONVOIS: C, tournerPointsSuivi } = await import("./suivi-convois.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const ms = (s) => Date.parse(`${s}:00Z`);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("ops_config/config", { agentsSuivi: [{ uid: "agent1", nom: "AGENT1" }, { uid: "agent2", nom: "AGENT2" }], coordinateurs: [{ uid: "coord", nom: "COORD" }] });
  ecrire("utilisateurs/agent2", { nom: "AGENT2", actif: true });
  ecrire("push_tokens/t1", { uid: "agent2", token: "jeton-agent2" });
});

const mission = {
  client: "Client minier", objet: "Transfert de six engins", depart: "Korhogo", departPrevu: "2026-12-19T06:00", chefConvoi: "CHEF", telChef: "0700000000",
  agent: { uid: "agent1", nom: "AGENT1" },
  vehicules: [
    { id: "v1", plaque: "AA-111-PC01", remorque: "RM-001", chauffeur: "CHAUFFEUR UN", etapes: [{ id: "e1", destination: "Tongon", items: [{ id: "i1", designation: "Pelle", quantite: 1 }, { id: "i2", designation: "Chargeuse", quantite: 1 }] }] },
    { id: "v2", plaque: "AA-222-PC02", remorque: "RM-002", chauffeur: "CHAUFFEUR DEUX", etapes: [{ id: "e2", destination: "Niellé", items: [{ id: "i3", designation: "Niveleuse", quantite: 4 }] }] },
  ],
};
const evenement = (id, e) => C.ajouterEvenementSuivi(req("agent1", { id, evenement: { mission: "mission01", ...e } }));

describe("Suivi des convois — commandes", () => {
  it("droits : un compte sans rôle ne saisit pas ; l'agent désigné saisit", async () => {
    await expect(C.enregistrerMissionSuivi(req("inconnu", { id: "mission01", mission }))).rejects.toThrow(/agents de suivi/);
    const r = await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission }));
    expect(r.ref).toMatch(/^SC-\d{4}-001$/);
    expect(r.statut).toBe("brouillon");
  });

  it("recette : soir, relève, lendemain, rapport final et clôture", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(ms("2026-12-19T05:30"));
    await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission }));
    await expect(evenement("evt-depart1", { vehicule: "v1", etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi" })).rejects.toThrow(/Lancez/);
    await C.lancerMissionSuivi(req("agent1", { id: "mission01" }));
    vi.setSystemTime(ms("2026-12-19T19:00"));
    await evenement("evt-depart1", { vehicule: "v1", etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi" });
    // Même identifiant renvoyé (réseau instable) : aucun doublon
    expect((await evenement("evt-depart1", { vehicule: "v1", etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi" })).deja).toBe(true);
    await evenement("evt-depart2", { vehicule: "v2", etape: "e2", type: "depart", at: "2026-12-19T06:12", lieu: "Korhogo", source: "chef_convoi" });
    await evenement("evt-entree1", { vehicule: "v1", etape: "e1", type: "entree_site", at: "2026-12-19T15:20", lieu: "Tongon", source: "camera" });
    await evenement("evt-dechar1", { vehicule: "v1", etape: "e1", type: "dechargement", at: "2026-12-19T18:37", lieu: "Tongon", source: "superviseur", livres: [{ item: "i1", quantite: 1 }, { item: "i2", quantite: 1 }] });
    vi.setSystemTime(ms("2026-12-19T20:00"));
    await evenement("evt-entree2", { vehicule: "v2", etape: "e2", type: "entree_site", at: "2026-12-19T19:30", lieu: "Niellé", source: "chef_convoi" });
    await evenement("evt-nuit2", { vehicule: "v2", etape: "e2", type: "stationnement", aDestination: true, at: "2026-12-19T19:45", lieu: "Niellé, parking du chantier", source: "hse",
      motif: "Déchargement de nuit interdit", consignePar: "HSE du site", consigne: "Déchargement demain matin", prochainPoint: "2026-12-20T07:00" });
    const dech = base.get("suivi_evenements/evt-dechar1").data;
    expect(dech.at).toBe(ms("2026-12-19T18:37"));
    expect(dech.saisiLe).toBe(ms("2026-12-19T19:00"));
    expect(dech.par.uid).toBe("agent1");
    const liste = await C.listerSuiviConvois(req("agent1", {}));
    expect(liste.missions).toHaveLength(1);
    expect(liste.evenements).toHaveLength(6);
    // Relève vers l'agent 2 : il retrouve Niellé, la consigne HSE et le prochain point, et il est prévenu
    const rel = await C.passerReleveSuivi(req("agent1", { id: "releve-0001", entrant: "agent2", note: "RAS" }));
    const v2 = rel.contenu.vehicules.find((v) => v.plaque === "AA-222-PC02");
    expect(v2.lieu).toBe("Niellé, parking du chantier");
    expect(v2.consigne).toMatch(/HSE du site/);
    expect(v2.prochainPoint).toBe(ms("2026-12-20T07:00"));
    expect(envoyes.some((m) => m.tokens.includes("jeton-agent2"))).toBe(true);
    // Le lendemain à 7 h 30 sans nouvelle : un seul rappel du point échu
    vi.setSystemTime(ms("2026-12-20T07:30"));
    expect((await tournerPointsSuivi(Date.now())).envoyes).toBe(1);
    expect((await tournerPointsSuivi(Date.now())).envoyes).toBe(0);
    // Clôture refusée tant que tout n'est pas réceptionné
    await expect(C.cloturerMissionSuivi(req("agent2", { id: "mission01" }))).rejects.toThrow(/AA-111-PC01 à Tongon/);
    vi.setSystemTime(ms("2026-12-20T09:00"));
    await C.ajouterEvenementSuivi(req("agent2", { id: "evt-dechar2", evenement: { mission: "mission01", vehicule: "v2", etape: "e2", type: "dechargement", at: "2026-12-20T08:15", lieu: "Niellé", source: "chef_convoi", livres: [{ item: "i3", quantite: 4 }] } }));
    await C.ajouterEvenementSuivi(req("agent2", { id: "evt-recep2", evenement: { mission: "mission01", vehicule: "v2", etape: "e2", type: "reception", at: "2026-12-20T08:40", lieu: "Niellé", source: "chef_convoi", receptionnaire: "M. RECEPTION" } }));
    await C.ajouterEvenementSuivi(req("agent2", { id: "evt-recep1", evenement: { mission: "mission01", vehicule: "v1", etape: "e1", type: "reception", at: "2026-12-19T18:50", lieu: "Tongon", source: "superviseur", receptionnaire: "Magasin Tongon" } }));
    await C.enregistrerRapportSuivi(req("agent2", { id: "mission01", conclusion: "Six engins livrés." }));
    await C.cloturerMissionSuivi(req("agent2", { id: "mission01" }));
    expect(base.get("suivi_missions/mission01").data.statut).toBe("cloturee");
    vi.useRealTimers();
  });

  it("correction : ancienne valeur, auteur, date et motif conservés", async () => {
    await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission }));
    await C.lancerMissionSuivi(req("agent1", { id: "mission01" }));
    await evenement("evt-depart1", { vehicule: "v1", etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi" });
    await expect(C.corrigerEvenementSuivi(req("agent1", { id: "evt-depart1", champs: { at: "2026-12-19T06:30" } }))).rejects.toThrow(/motif/);
    await C.corrigerEvenementSuivi(req("agent1", { id: "evt-depart1", champs: { at: "2026-12-19T06:30" }, motif: "Heure confirmée par le chef de convoi" }));
    const e = base.get("suivi_evenements/evt-depart1").data;
    expect(e.at).toBe(ms("2026-12-19T06:30"));
    expect(e.corrections[0].avant.at).toBe(ms("2026-12-19T06:10"));
    expect(e.corrections[0].par.uid).toBe("agent1");
    // Plaque changée sur une mission lancée : motif exigé, tracé sur le véhicule
    const autre = { ...mission, vehicules: mission.vehicules.map((v) => (v.id === "v1" ? { ...v, plaque: "AA-999-PC01" } : v)) };
    await expect(C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission: autre }))).rejects.toThrow(/motif/);
    await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission: autre, motif: "Erreur de plaque à la création" }));
    const v1 = base.get("suivi_missions/mission01").data.vehicules[0];
    expect(v1.plaque).toBe("AA-999-PC01");
    expect(v1.corrections[0]).toMatchObject({ avant: "AA-111-PC01", apres: "AA-999-PC01", motif: "Erreur de plaque à la création" });
    // Retirer un véhicule qui a des événements : refusé
    await expect(C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission: { ...autre, vehicules: [autre.vehicules[1]] }, motif: "essai" }))).rejects.toThrow(/ne peut pas être retiré/);
  });

  it("alerte : notifiée, suivie, résolue ; annulation d'étape réservée au profil habilité", async () => {
    await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission }));
    await C.lancerMissionSuivi(req("agent1", { id: "mission01" }));
    await C.signalerAlerteSuivi(req("agent1", { id: "alerte-0001", alerte: { mission: "mission01", vehicule: "v2", motif: "Panne", detecteeLe: "2026-12-19T10:00", prevenu: "Maintenance", responsable: "Chef de convoi", echeance: "2026-12-19T11:00" } }));
    expect(base.get("suivi_alertes/alerte-0001").data.plaque).toBe("AA-222-PC02");
    await C.suivreAlerteSuivi(req("agent1", { id: "alerte-0001", texte: "Mécanicien envoyé", echeance: ms("2026-12-19T12:00") }));
    await C.suivreAlerteSuivi(req("agent1", { id: "alerte-0001", resoudre: true, texte: "Réparé sur place" }));
    expect(base.get("suivi_alertes/alerte-0001").data.statut).toBe("resolue");
    await expect(C.annulerEtapeSuivi(req("agent1", { mission: "mission01", vehicule: "v2", etape: "e2", motif: "Client annule" }))).rejects.toThrow(/coordinateur/);
    await C.annulerEtapeSuivi(req("coord", { mission: "mission01", vehicule: "v2", etape: "e2", motif: "Client annule" }));
    expect(base.get("suivi_missions/mission01").data.vehicules[1].etapes[0].annulee.motif).toBe("Client annule");
  });
  it("observation du chauffeur : « bon » ne dérange personne, « à risque » prévient le HSE et les Opérations, « danger » est urgent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(ms("2026-12-19T08:00"));
    ecrire("utilisateurs/hse1", { nom: "HSE UN", roleCaisse: "HSE", actif: true });
    ecrire("push_tokens/t2", { uid: "hse1", token: "jeton-hse1" });
    ecrire("push_tokens/t3", { uid: "coord", token: "jeton-coord" });
    await C.enregistrerMissionSuivi(req("agent1", { id: "mission01", mission }));
    await C.lancerMissionSuivi(req("agent1", { id: "mission01" }));
    const oui = { ceinture: "oui", gilet: "oui", chaussures: "oui", casque: "oui" };
    const obs = (id, comportement) => evenement(id, { vehicule: "v1", type: "comportement", at: "2026-12-19T07:50", source: "camera_int", comportement: { conducteur: "CHAUFFEUR UN", epi: oui, ...comportement } });
    // « Bon comportement » alors que la ceinture n'est pas attachée : refusé
    await expect(obs("observation-0", { appreciation: "bon", epi: { ...oui, ceinture: "non" } })).rejects.toThrow(/ne peut pas être meilleure/);
    envoyes.length = 0;
    await obs("observation-1", { appreciation: "bon" });
    expect(envoyes).toHaveLength(0);
    await obs("observation-2", { appreciation: "risque", risques: ["telephone"], mesures: ["Chauffeur appelé"] });
    const jetons = envoyes.flatMap((m) => m.tokens);
    expect(jetons).toEqual(expect.arrayContaining(["jeton-hse1", "jeton-coord", "jeton-agent2"]));
    expect(envoyes[0].data.titre).toMatch(/Comportement à risque — chauffeur CHAUFFEUR UN \(AA-111-PC01\)/);
    expect(envoyes[0].data.urgent).toBeUndefined();
    envoyes.length = 0;
    await obs("observation-3", { appreciation: "danger", risques: ["fatigue"], mesures: ["Arrêt demandé"] });
    expect(envoyes[0].data.urgent).toBe("1");
    // La position et le statut du véhicule ne bougent pas ; l'observation reste dans la chronologie
    const e = base.get("suivi_evenements/observation-2").data;
    expect(e.comportement).toMatchObject({ conducteur: "CHAUFFEUR UN", appreciation: "risque", risques: ["telephone"] });
    vi.useRealTimers();
  });
});

describe("Rapport caméras (v620)", () => {
  const epi = { ceinture: "oui", gilet: "oui", chaussures: "non", casque: "oui" };
  it("camions du jour, rapport, alerte de fatigue, annulation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(ms("2026-12-30T09:00"));
    ecrire("pointage_jours/2026-12-30_n:a", { date: "2026-12-30", nom: "OUATTARA BRAHIMA", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" } });
    ecrire("ops_convois/CV-1", { date: "2026-12-30", statut: "en_route", contexte: "Tongon", depart: "Tongon", destination: "Korhogo", vehicules: [{ immat: "DD-3", chauffeurNom: "BAMBA" }] });
    const l = await C.camionsSuiviCamera(req("agent1", { date: "2026-12-30" }));
    expect(l.camions.map((c) => c.immat).sort()).toEqual(["AA-721-FZ01", "DD-3"]);
    expect(l.peutSaisir).toBe(true);
    await expect(C.enregistrerObservationCamera(req("inconnu", { id: "cam-000001", observation: {} }))).rejects.toThrow(/agents de suivi/);
    await expect(C.enregistrerObservationCamera(req("agent1", { id: "cam-000001", observation: { immat: "AA-721-FZ01", chauffeur: "OUATTARA BRAHIMA", site: "Tongon", fatigue: "fatigue", comportement: { appreciation: "bon", epi } } }))).rejects.toThrow(/ne peut pas être meilleure/);
    const r = await C.enregistrerObservationCamera(req("agent1", { id: "cam-000001", observation: { immat: "AA-721-FZ01", chauffeur: "OUATTARA BRAHIMA", site: "Tongon", fatigue: "fatigue", comportement: { appreciation: "risque", epi, mesures: ["Chauffeur appelé"] } } }));
    expect(r.ok).toBe(true);
    const e = base.get("suivi_evenements/cam-000001").data;
    expect(e).toMatchObject({ type: "comportement", camera: true, mission: null, date: "2026-12-30", plaque: "AA-721-FZ01", fatigue: "fatigue" });
    expect(e.comportement.risques).toContain("fatigue");
    expect(envoyes.some((m) => /fatigué/i.test(m.data.titre) && m.data.url === "/?module=suivi_camera")).toBe(true);
    expect((await C.enregistrerObservationCamera(req("agent1", { id: "cam-000001", observation: {} }))).deja).toBe(true);
    const l2 = await C.camionsSuiviCamera(req("agent1", { date: "2026-12-30" }));
    expect(l2.camions.find((c) => c.immat === "AA-721-FZ01").nombre).toBe(1);
    await expect(C.annulerObservationCamera(req("agent2", { id: "cam-000001", motif: "erreur de camion" }))).rejects.toThrow(/Seul l'agent/);
    await C.annulerObservationCamera(req("agent1", { id: "cam-000001", motif: "erreur de camion" }));
    expect(base.get("suivi_evenements/cam-000001").data.annule).toBe(true);
    await expect(C.camionsSuiviCamera(req("agent1", { date: "2027-01-05" }))).rejects.toThrow(/à venir/);
    vi.useRealTimers();
  });
  it("v624 : photos et chauffeurs du jour ; changement constaté prévient les Opérations et la Direction", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(ms("2026-12-30T09:00"));
    const P = "https://firebasestorage.googleapis.com/p";
    ecrire("ops_config/config", { agentsSuivi: [{ uid: "agent1", nom: "AGENT1" }], coordinateurs: [{ uid: "coord", nom: "COORD" }], responsables: [{ uid: "resp", nom: "RESP" }] });
    ecrire("utilisateurs/dg1", { nom: "DIRECTION", roleCaisse: "DG", actif: true });
    ecrire("push_tokens/t2", { uid: "coord", token: "jeton-coord" });
    ecrire("push_tokens/t3", { uid: "resp", token: "jeton-resp" });
    ecrire("push_tokens/t4", { uid: "dg1", token: "jeton-dg" });
    ecrire("pointage_jours/2026-12-30_n:a", { date: "2026-12-30", nom: "OUATTARA BRAHIMA", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" }, photoAgent: { url: `${P}/ob` } });
    ecrire("pointage_jours/2026-12-30_n:b", { date: "2026-12-30", nom: "KONE ALI", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "BB-2" }, photoAgent: { url: `${P}/ka` } });
    const l = await C.camionsSuiviCamera(req("agent1", { date: "2026-12-30" }));
    expect(l.camions.find((c) => c.immat === "AA-721-FZ01").photos["OUATTARA BRAHIMA"]).toBe(`${P}/ob`);
    expect(l.chauffeurs.map((x) => x.nom)).toEqual(["KONE ALI", "OUATTARA BRAHIMA"]);
    const base0 = { site: "Tongon", fatigue: "eveille", comportement: { appreciation: "bon", epi: { ceinture: "oui", gilet: "oui", chaussures: "oui", casque: "oui" } } };
    envoyes.length = 0;
    const r0 = await C.enregistrerObservationCamera(req("agent1", { id: "cam-000010", observation: { ...base0, immat: "AA-721-FZ01", chauffeur: "OUATTARA BRAHIMA", prevuImmat: "AA-721-FZ01" } }));
    expect(r0.modification).toBe("");
    expect(envoyes).toHaveLength(0);
    const r = await C.enregistrerObservationCamera(req("agent1", { id: "cam-000011", observation: { ...base0, immat: "AA-721-FZ01", chauffeur: "KONE ALI", prevuImmat: "AA-721-FZ01" } }));
    expect(r.modification).toMatch(/au volant : KONE ALI/);
    const e = base.get("suivi_evenements/cam-000011").data;
    expect(e.modification.chauffeur).toMatchObject({ prevus: ["OUATTARA BRAHIMA"], vers: "KONE ALI", ailleurs: "BB-2" });
    const jetons = envoyes.flatMap((m) => m.tokens);
    expect(jetons).toEqual(expect.arrayContaining(["jeton-coord", "jeton-resp", "jeton-dg"]));
    expect(envoyes.some((m) => /Changement constaté aux caméras : AA-721-FZ01/.test(m.data.titre))).toBe(true);
    vi.useRealTimers();
  });
  it("v624 : changement constaté → URGENT au service financier (ration), à la RH et au superviseur qui a déclaré la conduite", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(ms("2026-12-30T09:00"));
    ecrire("ops_config/config", { agentsSuivi: [{ uid: "agent1", nom: "AGENT1" }] });
    ecrire("utilisateurs/raf", { nom: "RAF UN", roleCaisse: "RAF", actif: true });
    ecrire("utilisateurs/caisse", { nom: "CAISSE UN", roleCaisse: "CAISSE", actif: true });
    ecrire("utilisateurs/rh1", { nom: "YTE FATIMAH KPILE", roleCaisse: "SUP", actif: true });
    ecrire("rh_config/config", { habiliteUids: ["rh2"] });
    for (const [t, uid] of [["a", "raf"], ["b", "caisse"], ["c", "rh1"], ["d", "rh2"], ["e", "sup1"], ["f", "sup2"]]) ecrire(`push_tokens/${t}`, { uid, token: `jeton-${uid}` });
    ecrire("pointage_jours/2026-12-30_n:a", { date: "2026-12-30", nom: "OUATTARA BRAHIMA", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "AA-721-FZ01" },
      declaration: { assiste: true, par: { uid: "sup1", nom: "SUP UN" } }, decision: { par: { uid: "sup2", nom: "SUP DEUX" }, valide: true } });
    ecrire("pointage_jours/2026-12-30_n:b", { date: "2026-12-30", nom: "KONE ALI", site: "Tongon", situation: "en_fonction_camion", details: { vehicule: "BB-2" }, decision: { auto: true, par: { uid: "x", nom: "X" } } });
    envoyes.length = 0;
    const base0 = { site: "Tongon", fatigue: "eveille", comportement: { appreciation: "bon", epi: { ceinture: "oui", gilet: "oui", chaussures: "oui", casque: "oui" } } };
    await C.enregistrerObservationCamera(req("agent1", { id: "cam-000012", observation: { ...base0, immat: "AA-721-FZ01", chauffeur: "KONE ALI", prevuImmat: "AA-721-FZ01" } }));
    const ration = envoyes.find((m) => /URGENT — Ration à vérifier : AA-721-FZ01/.test(m.data.titre));
    expect(ration.tokens).toEqual(expect.arrayContaining(["jeton-raf", "jeton-caisse", "jeton-rh1", "jeton-rh2"]));
    expect(ration.data.urgent).toBe("1");
    expect(ration.data.corps).toMatch(/OUATTARA BRAHIMA, KONE ALI/);
    const sup = envoyes.filter((m) => /Conduite contestée/.test(m.data.titre));
    expect(sup.map((m) => m.tokens[0]).sort()).toEqual(["jeton-sup1", "jeton-sup2"]);
    expect(sup.find((m) => m.tokens[0] === "jeton-sup1").data.corps).toMatch(/vous avez pointé OUATTARA BRAHIMA en conduite/);
    vi.useRealTimers();
  });
});

