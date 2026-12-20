// Rapport journalier HSE (20/12/2026), base simulée (même banc que hse-inspections).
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
const { COMMANDES_HSE_RAPPORT: C, tournerRapportsHse } = await import("./hse-rapport-jour.js");
const req = (uid, data, c = null) => ({ auth: { uid, nom: base.get(`utilisateurs/${uid}`)?.data?.nom || uid.toUpperCase(), token: { actif: true, c } }, data });
const auj = new Date().toISOString().slice(0, 10);
const FEUILLE = [{ path: "photos/hse/f1.jpg", url: "https://x/f1.jpg" }];
const notifs = () => dansCollection("notifications").map((k) => base.get(k).data);

beforeEach(() => {
  base.clear(); envoyes.length = 0;
  ecrire("utilisateurs/badji", { nom: "BADJI OMAR", roleCaisse: "HSE" });
  ecrire("utilisateurs/ankra", { nom: "ANKRA KOMET YVES EMMANUEL", roleCaisse: "SUP" });
  ecrire("utilisateurs/dg", { nom: "SOULAMA LEONIE", roleCaisse: "DG" });
  ecrire("utilisateurs/boris", { nom: "BORIS", roleCaisse: "TECH" });
  ecrire("utilisateurs/loic", { nom: "BOUANDZI ISAAC LOIC KEVANE" });
  ecrire("utilisateurs/stone", { nom: "STONE", roleCaisse: "SUP" });
  ecrire("ops_config/config", { responsables: [{ uid: "kamara", nom: "KAMARA" }], coordinateurs: [{ uid: "traore", nom: "TRAORE" }],
    superviseurs: [{ uid: "stone", nom: "STONE", sites: ["Tongon"] }] });
  ecrire(`pointage_jours/${auj}_u:badji`, { date: auj, cle: "u:badji", uid: "badji", nom: "BADJI OMAR", etat: "validee", site: "Tongon", situation: "en_fonction_sans_camion" });
  ecrire(`pointage_jours/${auj}_n:KONE ALI`, { date: auj, cle: "n:KONE ALI", nom: "KONE ALI", fonction: "CHAUFFEUR POIDS LOURD", etat: "validee", site: "Tongon", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "AA-721-FZ01" } });
  ecrire(`pointage_jours/${auj}_n:TRAORE SEYDOU`, { date: auj, cle: "n:TRAORE SEYDOU", nom: "TRAORE SEYDOU", fonction: "CHAUFFEUR POIDS LOURD", etat: "validee", site: "Tongon", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "3138LU01" } });
  ecrire("hse_inspections/i1", { date: auj, site: "Tongon", immat: "3138LU01", cle: "3138LU01", statut: "refus_attente", resultat: "D", observations: "Bip de recul" });
});

describe("Rapport journalier HSE (serveur)", () => {
  it("le rapport voit tout seul le refus et le camion pointé sans fiche ; l'explication est exigée à l'envoi", async () => {
    const r = await C.rapportHseJour(req("badji", { date: auj, site: "Tongon" }, "HSE"));
    expect(r.faits.inspections.refusees.map((x) => x.immat)).toEqual(["3138LU01"]);
    expect(r.faits.sansFiche.filter((x) => x.pointe).map((x) => x.immat)).toEqual(["AA-721-FZ01"]);
    expect(r.droits).toMatchObject({ rediger: true, controler: true, viser: false });
    expect(r.pointes.map((x) => x.nom)).toContain("KONE ALI");
    const act = { type: "reunion", theme: "Vitesse", participants: 36, duree: 15, feuilles: FEUILLE };
    await expect(C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", activites: [act], envoyer: true }, "HSE"))).rejects.toThrow(/sans fiche/);
    await expect(C.enregistrerRapportHse(req("stone", { date: auj, site: "Tongon", activites: [act] }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    const ok = await C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", activites: [act], explicationSansFiche: "Camion arrivé après mon passage", envoyer: true }, "HSE"));
    expect(ok.statut).toBe("envoye");
    expect(notifs().some((n) => n.uids.includes("ankra") && /à viser/.test(n.titre))).toBe(true);
    await expect(C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", activites: [act] }, "HSE"))).rejects.toThrow(/déjà envoyé/);
  });
  it("contrôle d'alcool à l'heure du serveur ; positif = alerte urgente ; une fois par personne ; non pointé signalé", async () => {
    const avant = Date.now();
    const { controle } = await C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "KONE ALI", alcool: "negatif", fatigue: "tres_alerte", sommeil: "oui" }, "HSE"));
    expect(controle.at).toBeGreaterThanOrEqual(avant);
    expect(controle).toMatchObject({ pointe: true, vehicule: "AA-721-FZ01" });
    await expect(C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "ALI KONE", alcool: "negatif", fatigue: "alerte", sommeil: "oui" }, "HSE"))).rejects.toThrow(/déjà contrôlé/);
    const t = await C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "TOE YVES", alcool: "positif", fatigue: "alerte", sommeil: "oui", note: "Retiré du volant" }, "HSE"));
    expect(t.controle.pointe).toBe(false);
    expect(t.alerte).toBe("urgent");
    const u = notifs().find((n) => /URGENT/.test(n.titre));
    expect(u.uids).toEqual(expect.arrayContaining(["dg", "ankra", "kamara", "traore", "stone"]));
    await expect(C.controleChauffeurHse(req("badji", { date: "2026-01-01", site: "Tongon", nom: "X Y", alcool: "negatif", fatigue: "alerte", sommeil: "oui" }, "HSE"))).rejects.toThrow(/au moment/);
    const r = await C.rapportHseJour(req("badji", { date: auj, site: "Tongon" }, "HSE"));
    expect(r.ecarts.sansAlcootest.map((x) => x.nom)).toEqual(["TRAORE SEYDOU"]);
    expect(r.ecarts.controlesNonPointes.map((x) => x.nom)).toEqual(["TOE YVES"]);
    await C.annulerControleHse(req("badji", { date: auj, site: "Tongon", id: t.controle.id, motif: "Saisi par erreur" }, "HSE"));
    expect((await C.rapportHseJour(req("badji", { date: auj, site: "Tongon" }, "HSE"))).resume.total).toBe(1);
  });
  it("visa de M. ANKRA (jamais le sien) : diffusion à la Direction, aux Opérations, à la Maintenance et au superviseur ; retour motivé", async () => {
    await C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "KONE ALI", alcool: "negatif", fatigue: "tres_alerte", sommeil: "oui" }, "HSE"));
    await C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", explicationSansFiche: "Arrivé tard", envoyer: true }, "HSE"));
    await expect(C.viserRapportHse(req("badji", { date: auj, site: "Tongon" }, "HSE"))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.viserRapportHse(req("ankra", { date: auj, site: "Tongon", decision: "retourner" }, "SUP"))).rejects.toThrow(/corriger/);
    await C.viserRapportHse(req("ankra", { date: auj, site: "Tongon", decision: "retourner", motif: "Ajoutez la réunion du soir" }, "SUP"));
    expect(notifs().some((n) => n.uids.includes("badji") && /retourné/.test(n.titre))).toBe(true);
    await C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", explicationSansFiche: "Arrivé tard", envoyer: true }, "HSE"));
    expect((await C.rapportsHseJour(req("ankra", { date: auj }, "SUP"))).aViser.map((x) => x.site)).toEqual(["Tongon"]);
    await C.viserRapportHse(req("ankra", { date: auj, site: "Tongon" }, "SUP"));
    const diff = notifs().find((n) => /^Rapport HSE du/.test(n.titre));
    expect(diff.uids).toEqual(expect.arrayContaining(["dg", "kamara", "traore", "boris", "loic", "stone"]));
    expect(diff.corps).toMatch(/dont 1 refus/);
    await expect(C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "B C", alcool: "negatif", fatigue: "alerte", sommeil: "oui" }, "HSE"))).rejects.toThrow(/visé/);
  });
  it("photos du jour : le HSE ajoute, légende et retire à tout moment (même après le visa) ; galerie pour les réseaux ; lien rapide vers son site", async () => {
    const liste = await C.rapportsHseJour(req("badji", { date: auj }, "HSE"));
    expect(liste.monSite).toBe("Tongon");
    expect(liste.rediger).toBe(true);
    const P = [{ path: "photos/hse/a.jpg", url: "https://x/a.jpg", categorie: "epi", legende: "Équipe en ÉPI", reseaux: true }, { path: "photos/hse/b.jpg", url: "https://x/b.jpg" }, { path: "ailleurs/c.jpg", url: "https://x/c.jpg" }];
    const r1 = await C.photosRapportHse(req("badji", { date: auj, site: "Tongon", ajouter: P }, "HSE"));
    expect(r1.photos.map((p) => p.path)).toEqual(["photos/hse/a.jpg", "photos/hse/b.jpg"]);
    await expect(C.photosRapportHse(req("stone", { date: auj, site: "Tongon", ajouter: P }, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
    await C.enregistrerRapportHse(req("badji", { date: auj, site: "Tongon", explicationSansFiche: "Arrivé tard", activites: [{ type: "causerie", theme: "Port des ÉPI", participants: 10, duree: 15, feuilles: FEUILLE, photos: [{ path: "photos/hse/d.jpg", url: "https://x/d.jpg" }] }], envoyer: true }, "HSE"));
    await C.viserRapportHse(req("ankra", { date: auj, site: "Tongon" }, "SUP"));
    const r2 = await C.photosRapportHse(req("badji", { date: auj, site: "Tongon", modifier: { path: "photos/hse/b.jpg", categorie: "arrosage", legende: "Arrosage du matin", reseaux: true } }, "HSE"));
    expect(r2.photos[1]).toMatchObject({ categorie: "arrosage", legende: "Arrosage du matin", reseaux: true });
    const g = await C.galeriePhotosHse(req("dg", { depuis: auj, jusqua: auj, reseaux: true }, "DG"));
    expect(g.photos.map((p) => p.path)).toEqual(["photos/hse/a.jpg", "photos/hse/b.jpg"]);
    expect((await C.galeriePhotosHse(req("dg", { depuis: auj, jusqua: auj }, "DG"))).total).toBe(3);
    const r3 = await C.photosRapportHse(req("badji", { date: auj, site: "Tongon", retirer: "photos/hse/a.jpg" }, "HSE"));
    expect(r3.photos.map((p) => p.path)).toEqual(["photos/hse/b.jpg"]);
    expect((await C.rapportHseJour(req("badji", { date: auj, site: "Tongon" }, "HSE"))).droits.photos).toBe(true);
  });
  it("heure limite : 20 h rappel au HSE du site, 21 h alerte Direction + M. ANKRA, une seule fois", async () => {
    const h = (n) => Date.parse(`${auj}T${String(n).padStart(2, "0")}:10:00Z`);
    expect(await tournerRapportsHse(h(19))).toEqual({ rappels: 0, alertes: 0 });
    expect(await tournerRapportsHse(h(20))).toEqual({ rappels: 1, alertes: 0 });
    expect(await tournerRapportsHse(h(20))).toEqual({ rappels: 0, alertes: 0 });
    expect(await tournerRapportsHse(h(21))).toEqual({ rappels: 0, alertes: 1 });
    expect(notifs().find((n) => /non envoyé/.test(n.titre)).uids).toEqual(expect.arrayContaining(["dg", "ankra"]));
    expect(await tournerRapportsHse(h(22))).toEqual({ rappels: 0, alertes: 0 });
  });
});

describe("Tableau de bord HSE (serveur)", () => {
  it("rassemble inspections, refus, contrôles et rapports ; réservé aux comptes du HSE et de l'encadrement", async () => {
    const { COMMANDES_HSE_TABLEAU: T } = await import("./hse-tableau.js");
    await C.controleChauffeurHse(req("badji", { date: auj, site: "Tongon", nom: "TOE YVES", alcool: "positif", fatigue: "alerte", sommeil: "oui", note: "Retiré du volant" }, "HSE"));
    ecrire(`pointage_securite/${auj}_x`, { date: auj, nom: "KONE ALI", site: "Tongon", vehicule: "AA-721-FZ01", reponses: { freins: "non" }, at: Date.now() });
    const { tableau: t } = await T.tableauHse(req("dg", { date: auj }, "DG"));
    expect(t.indicateurs.refus_attente.lignes.map((l) => l.titre)).toEqual(["3138LU01"]);
    expect(t.indicateurs.a_inspecter.lignes.map((l) => l.titre)).toContain("AA-721-FZ01");
    expect(t.indicateurs.alcool.valeur).toBe(1);
    expect(t.indicateurs.points_graves.valeur).toBe(1);
    expect(t.indicateurs.rapports_attendus.lignes.map((l) => l.titre)).toEqual(["Tongon"]);
    expect(t.serie).toHaveLength(7);
    await expect(T.tableauHse(req("inconnu", {}, "SUP"))).rejects.toMatchObject({ code: "permission-denied" });
  });
});
