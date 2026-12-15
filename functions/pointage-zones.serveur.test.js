// Zones de pointage : apprentissage, contrôle et notification, avec une base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const notes = [];
const fusion = (a, b) => {
  const r = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (k.includes(".")) { const [x, y] = k.split("."); r[x] = { ...(r[x] || {}), [y]: v }; continue; }
    r[k] = v;
  }
  return r;
};
const docRef = (chemin) => ({
  path: chemin,
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }),
  set: async (d) => { base.set(chemin, fusion({}, d)); },
  update: async (d) => { base.set(chemin, fusion(base.get(chemin), d)); },
});
const passe = (d, [c, op, v]) => (op === ">=" ? d[c] >= v : op === "==" ? d[c] === v : op === "in" ? v.includes(d[c]) : true);
const requete = (nom, filtres) => ({
  where: (c, op, v) => requete(nom, [...filtres, [c, op, v]]),
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && filtres.every((f) => passe(base.get(k), f)))
    .map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k), ref: docRef(k) })) }),
});
const db = {
  doc: docRef,
  collection: (nom) => ({ doc: (x) => docRef(`${nom}/${x}`), ...requete(nom, []) }),
  batch: () => { const ops = []; return { set: (r, d) => ops.push(() => r.set(d)), commit: async () => { for (const o of ops) await o(); } }; },
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { serverTimestamp: () => 0, arrayUnion: (...x) => x } }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));
vi.mock("./pointage.js", () => ({ envoyer: async (uids, m) => { notes.push({ uids, ...m }); return uids.length; } }));

const { tournerZones, lireZones } = await import("./pointage-zones.js");

const jour = (date, nom, lat, lng, extra = {}) => base.set(`pointage_jours/${date}_${nom}`, {
  date, cle: nom, nom, site: "Tongon", situation: "sans_camion", etat: "declaree", gps: { lat, lng, precision: 20 }, declaration: { assiste: false }, ...extra,
});

beforeEach(() => {
  base.clear(); notes.length = 0;
  base.set("pointage_config/config", { rhUids: ["rh1"], validateursSites: { Tongon: [{ uid: "stone", nom: "STONE" }] } });
  base.set("ops_config/config", { coordinateurs: [{ uid: "coord", nom: "TRAORE IBRAHIMA" }] });
  base.set("utilisateurs/dg", { roleCaisse: "DG", actif: true });
  for (const d of ["2026-12-13", "2026-12-14", "2026-12-15"]) for (const n of ["A", "B", "C", "D"]) jour(d, n, 9.926, -5.722);
});

describe("zones de pointage (serveur)", () => {
  it("apprend la zone de Tongon puis signale dès le 16/12 un pointage à Abidjan, une seule fois", async () => {
    jour("2026-12-16", "A", 9.926, -5.722);
    jour("2026-12-16", "X", 5.386, -3.969);
    const r = await tournerZones(Date.UTC(2026, 11, 16, 9, 0));
    const z = await lireZones();
    expect(z.Tongon.zones).toHaveLength(1);
    expect(z.Tongon.definitif).toBe(false);
    expect(r.horsZone).toBe(1);
    expect(notes).toHaveLength(1);
    expect(notes[0].titre).toContain("Tongon");
    expect(notes[0].corps).toContain("X");
    expect(new Set(notes[0].uids)).toEqual(new Set(["rh1", "stone", "coord", "dg"]));
    expect(base.get("pointage_jours/2026-12-16_X").zoneControle.matin.statut).toBe("hors_zone");
    expect(base.get("pointage_jours/2026-12-16_A").zoneControle.matin.statut).toBe("dans_zone");
    await tournerZones(Date.UTC(2026, 11, 16, 9, 30));
    expect(notes).toHaveLength(1); // déjà contrôlé : pas de seconde notification
  });

  it("rien n'est signalé pour le 15/12 ; les zones sont figées le 22/12", async () => {
    jour("2026-12-15", "X", 5.386, -3.969);
    await tournerZones(Date.UTC(2026, 11, 15, 21, 0));
    expect(notes).toHaveLength(0);
    await tournerZones(Date.UTC(2026, 11, 22, 6, 0));
    const z = await lireZones();
    expect(z.Tongon.definitif).toBe(true);
    // Après le gel, de nouveaux lieux ne changent plus la zone
    for (const n of ["E", "F", "G"]) jour("2026-12-23", n, 5.386, -3.969);
    await tournerZones(Date.UTC(2026, 11, 23, 9, 0));
    expect((await lireZones()).Tongon.zones).toHaveLength(1);
    expect(notes.at(-1).corps).toContain("définitifs");
  });
});
