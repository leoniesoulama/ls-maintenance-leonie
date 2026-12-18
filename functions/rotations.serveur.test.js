// Prolongation de la rotation par la RH (18/12/2026), base simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const snap = (chemin) => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() });
const docRef = (chemin) => ({ path: chemin, id: chemin.split("/").pop(), get: async () => snap(chemin), set: async (d) => { base.set(chemin, structuredClone(d)); } });
const dans = (nom) => [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && k.split("/").length === 2);
const requete = (nom, f) => ({
  where: (c, o, v) => requete(nom, [...f, [c, o, v]]),
  get: async () => ({ docs: dans(nom).filter((k) => f.every(([c, o, v]) => { const x = base.get(k)[c]; return o === ">=" ? x >= v : o === "<=" ? x <= v : x === v; })).map(snap) }),
});
const db = { doc: docRef, collection: (nom) => ({ ...requete(nom, []), doc: (id) => docRef(`${nom}/${id}`) }) };
const envois = [];
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db }));
vi.mock("./pointage.js", () => ({ envoyer: async (uids, m) => { envois.push({ uids, m }); return uids.length; }, lireConfigPointage: async () => ({}) }));
const { COMMANDES_ROTATIONS: R, lireIndexRotations, bloquerSiEnRepos } = await import("./rotations.js");
const { auDelaDeLaRotation, clePersonne } = await import("./shared/pointage/rotation.js");
const req = (uid, nom, data, c = null) => ({ auth: { uid, nom, token: { actif: true, c } }, data });
const plus = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

beforeEach(() => {
  base.clear(); envois.length = 0;
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-30T10:00:00Z"));
  for (let i = 0; i < 15; i++) {
    const date = plus("2026-12-16", i);
    base.set(`pointage_jours/${date}_n:OUATTARA OULA`, { nom: "OUATTARA OULA", cle: "n:OUATTARA OULA", date, etat: "validee", situation: "en_fonction_camion", site: "Tongon", fonction: "CHAUFFEUR" });
  }
  base.set("utilisateurs/fatima", { nom: "YTE FATIMAH KPILE", actif: true });
  base.set("utilisateurs/chauffeur", { nom: "OUATTARA OULA", actif: true });
});

describe("prolongation de la rotation", () => {
  it("seule la RH (ou la Direction) prolonge ; la ration n'est plus coupée jusqu'à la date", async () => {
    await expect(R.prolongerRotation(req("x", "AUTRE PERSONNE", { nom: "OUATTARA OULA", jusquau: "2027-01-03", motif: "Transport annulé" }))).rejects.toThrow(/RH/);
    let idx = await lireIndexRotations({ au: "2026-12-30" });
    expect(auDelaDeLaRotation(idx.get(clePersonne("OUATTARA OULA")), "2026-12-30")).toBe(true);
    const r = await R.prolongerRotation(req("fatima", "YTE FATIMAH KPILE", { nom: "OUATTARA OULA", jusquau: "2027-01-03", motif: "Transport annulé, reste sur site" }));
    expect(r.prolongation.site).toBe("Tongon");
    idx = await lireIndexRotations({ au: "2026-12-30" });
    expect(auDelaDeLaRotation(idx.get(clePersonne("OUATTARA OULA")), "2026-12-30")).toBe(false);
    expect(envois[0].uids).toContain("chauffeur");
    const liste = await R.rotationsAProlonger(req("fatima", "YTE FATIMAH KPILE", {}));
    expect(liste.peutProlonger).toBe(true);
    expect(liste.prolongations).toHaveLength(1);
    await R.annulerProlongation(req("dg", "DIRECTION", { nom: "OUATTARA OULA", motif: "Il descend finalement" }, "DG"));
    idx = await lireIndexRotations({ au: "2026-12-30" });
    expect(auDelaDeLaRotation(idx.get(clePersonne("OUATTARA OULA")), "2026-12-30")).toBe(true);
  });
  it("un transport de repos payé ne bloque pas le pointage d'une personne prolongée", async () => {
    base.set("demandes/t1", { type: "transport", statut: "paye", num: "LS-1", site: "Tongon", paiement: { at: Date.parse("2026-12-29T10:00:00Z") }, groupe: [{ nom: "OUATTARA OULA", sens: "repos", montant: 15000 }] });
    await expect(bloquerSiEnRepos({ nom: "OUATTARA OULA", situation: "en_fonction_camion", u: {}, site: "Fonondara/Boundiali", date: "2026-12-30" })).rejects.toThrow();
    await R.prolongerRotation(req("fatima", "YTE FATIMAH KPILE", { nom: "OUATTARA OULA", jusquau: "2027-01-03", motif: "Transport annulé" }));
    await expect(bloquerSiEnRepos({ nom: "OUATTARA OULA", situation: "en_fonction_camion", u: {}, site: "Fonondara/Boundiali", date: "2026-12-30" })).resolves.toBeUndefined();
  });
});
