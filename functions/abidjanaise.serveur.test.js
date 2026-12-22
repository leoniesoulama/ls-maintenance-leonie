// Lecture des courses de l'Abidjanaise : connexion anonyme puis requête, jeton gardé, jamais bloquant
import { describe, it, expect, vi, beforeEach } from "vitest";
import { lireCoursesAbidjanaise, oublierJetonAbidjanaise, ecrireCourseLsChezAbidjanaise, allegerCourseAbj } from "./abidjanaise.js";
import { recopierCourse } from "./coursiers-miroir.js";

const appels = [];
beforeEach(() => { appels.length = 0; oublierJetonAbidjanaise(); });
const reponse = (corps, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => corps });

describe("Lecture des courses de l'appli de l'Abidjanaise", () => {
  it("connexion anonyme une fois, puis lecture des courses à faire", async () => {
    globalThis.fetch = vi.fn(async (url, o) => {
      appels.push(url);
      if (url.includes("accounts:signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      expect(o.headers.Authorization).toBe("Bearer T");
      const f = JSON.parse(o.body).structuredQuery.where.fieldFilter;
      if (f.field.fieldPath !== "statut") return reponse([]); // v570 : courses terminées, lues à part
      expect(f.op).toBe("IN");
      expect(f.value.arrayValue.values.map((v) => v.stringValue)).toEqual(["a_faire", "en_attente"]);
      return reponse([{ document: { name: "projects/p/databases/(default)/documents/courses/abc", fields: { statut: { stringValue: "a_faire" }, coursierNom: { stringValue: "KOFFI Djaki" } } } }, { readTime: "x" }]);
    });
    const r = await lireCoursesAbidjanaise();
    expect(r).toEqual({ ok: true, docs: [{ id: "abc", data: { statut: "a_faire", coursierNom: "KOFFI Djaki" } }] });
    await lireCoursesAbidjanaise();
    expect(appels.filter((u) => u.includes("signUp"))).toHaveLength(1);
  });
  it("refus ou panne : rien de bloquant", async () => {
    globalThis.fetch = vi.fn(async () => reponse({ error: { message: "PERMISSION_DENIED" } }, false));
    expect(await lireCoursesAbidjanaise()).toEqual({ ok: false, docs: [] });
  });
  it("copie d'une course de LS : écrite pour Koffi, retirée quand elle passe à un autre coursier", async () => {
    globalThis.fetch = vi.fn(async (url, o) => {
      appels.push(`${o.method} ${url}`);
      if (url.includes("accounts:signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      if (url.endsWith("/settings/config")) return reponse({ fields: { equipe: { arrayValue: { values: [{ mapValue: { fields: { k: { stringValue: "m_djaki" }, nom: { stringValue: "KOFFI Djaki" }, role: { stringValue: "COURSIER" } } } }] } } } });
      return reponse({});
    });
    const c = { num: "CO-2612-001", statut: "a_faire", zone: "Plateau", destination: "CNPS", motif: "CNPS", coursier: { uid: "u1", nom: "DJAKI KOFFI BRAHIMAN" }, demandeur: { nom: "AGENT" } };
    expect(await recopierCourse("abc", c, null)).toBe("ecrite");
    const patch = globalThis.fetch.mock.calls.find(([u, o]) => o.method === "PATCH");
    expect(patch[0]).toMatch(/courses_ls\/abc\?updateMask/);
    expect(patch[0]).not.toMatch(/fieldPaths=retours(&|$)/);
    expect(JSON.parse(patch[1].body).fields.coursier.stringValue).toBe("m_djaki");
    expect(await recopierCourse("abc", { ...c, coursier: { uid: "u2", nom: "SANGARE MOHAMED" } }, c)).toBe("retiree");
    expect(appels.some((a) => a.startsWith("DELETE") && a.endsWith("courses_ls/abc"))).toBe(true);
    expect(await recopierCourse("def", { ...c, coursier: { uid: "u2", nom: "SANGARE MOHAMED" } }, { ...c, coursier: { uid: "u2", nom: "SANGARE MOHAMED" } })).toBe("ignoree");
    await ecrireCourseLsChezAbidjanaise("abc", null);
  });
});

// v453 : la base de l'Abidjanaise refuse le serveur (quota) : une lecture toutes les 2 minutes, pause de 10 minutes après un refus
describe("Lecture ménagée de la base de l'Abidjanaise (v453)", () => {
  it("une seule lecture toutes les 2 minutes", async () => {
    globalThis.fetch = vi.fn(async (url) => (url.includes("signUp") ? reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" })
      : reponse([{ document: { name: "x/courses/a", fields: { statut: { stringValue: "a_faire" } } } }])));
    const t = 1_000_000_000_000;
    await lireCoursesAbidjanaise(t);
    await lireCoursesAbidjanaise(t + 60000);
    // v570 : courses ouvertes + d'aujourd'hui (3 petites requêtes) et une fois par heure les terminées des jours précédents
    expect(globalThis.fetch.mock.calls.filter(([u]) => u.includes("runQuery"))).toHaveLength(4);
    await lireCoursesAbidjanaise(t + 3 * 60000);
    expect(globalThis.fetch.mock.calls.filter(([u]) => u.includes("runQuery"))).toHaveLength(7);
  });
  it("quota dépassé : pas de nouvel essai pendant 10 minutes", async () => {
    globalThis.fetch = vi.fn(async (url) => (url.includes("signUp") ? reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" })
      : { ok: false, status: 429, json: async () => ({ error: { message: "Quota exceeded." } }) }));
    const t = 1_000_000_000_000;
    expect(await lireCoursesAbidjanaise(t)).toEqual({ ok: false, docs: [] });
    await lireCoursesAbidjanaise(t + 5 * 60000);
    expect(globalThis.fetch.mock.calls.filter(([u]) => u.includes("runQuery"))).toHaveLength(3);
  });
  it("copie allégée : pas de photo ni de champ inconnu", () => {
    expect(allegerCourseAbj({ statut: "a_faire", lieu: "CIAPOL", photo: "data:...", demandePar: { nom: "A", tel: "0" } }))
      .toEqual({ statut: "a_faire", lieu: "CIAPOL", demandePar: { nom: "A" } });
  });
});

describe("v570 — courses terminées de l'Abidjanaise", () => {
  it("les courses faites aujourd'hui sont lues avec les ouvertes ; les plus anciennes une fois par heure", async () => {
    const t = Date.parse("2026-12-22T15:00:00Z");
    const doc = (id, f) => ({ document: { name: `x/courses/${id}`, fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === "number" ? { integerValue: String(v) } : { stringValue: v }])) } });
    globalThis.fetch = vi.fn(async (url, o) => {
      if (url.includes("signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      const w = JSON.parse(o.body).structuredQuery.where.fieldFilter;
      if (w.field.fieldPath === "statut") return reponse([doc("a", { statut: "a_faire", date: "2026-12-22" })]);
      if (w.field.fieldPath === "faiteAt") return reponse([doc("f", { statut: "faite", date: "2026-12-22", faiteAt: t - 3600000 })]);
      if (w.value.stringValue === "2026-12-22") return reponse([doc("f", { statut: "faite", date: "2026-12-22", faiteAt: t - 3600000 })]);
      return reponse([doc("v", { statut: "faite", date: "2026-12-20", faiteAt: Date.parse("2026-12-20T10:00:00Z") }), doc("f", { statut: "faite", date: "2026-12-22", faiteAt: t - 3600000 })]);
    });
    const r = await lireCoursesAbidjanaise(t);
    expect(r.ok).toBe(true);
    expect(r.docs.map((d) => d.id).sort()).toEqual(["a", "f", "v"]);
    await lireCoursesAbidjanaise(t + 3 * 60000);
    const anciens = globalThis.fetch.mock.calls.filter(([u, o]) => u.includes("runQuery") && JSON.parse(o.body).structuredQuery.where.fieldFilter.value.stringValue === "2026-12-08");
    expect(anciens).toHaveLength(1);
  });
});
