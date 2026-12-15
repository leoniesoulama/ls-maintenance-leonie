// Lecture des courses de l'Abidjanaise : connexion anonyme puis requête, jeton gardé, jamais bloquant
import { describe, it, expect, vi, beforeEach } from "vitest";
import { lireCoursesAbidjanaise, oublierJetonAbidjanaise, ecrireCourseLsChezAbidjanaise } from "./abidjanaise.js";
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
      expect(f.op).toBe("IN");
      expect(f.value.arrayValue.values.map((v) => v.stringValue)).toEqual(["a_faire", "en_attente"]);
      return reponse([{ document: { name: "projects/p/databases/(default)/documents/courses/abc", fields: { statut: { stringValue: "a_faire" }, coursierNom: { stringValue: "KOFFI Djaki" } } } }, { readTime: "x" }]);
    });
    const r = await lireCoursesAbidjanaise();
    expect(r).toEqual({ ok: true, docs: [{ id: "abc", data: { statut: "a_faire", coursierNom: "KOFFI Djaki" } }] });
    await lireCoursesAbidjanaise();
    expect(appels.filter((u) => u.includes("signUp"))).toHaveLength(1);
  });
  it("« Quota exceeded » (429) : plus aucun appel pendant 10 minutes (v453)", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      appels.push(url);
      if (url.includes("accounts:signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      return { ok: false, status: 429, json: async () => ({ error: { message: "Quota exceeded." } }) };
    });
    expect(await lireCoursesAbidjanaise()).toEqual({ ok: false, docs: [] });
    const n = appels.length;
    expect(await lireCoursesAbidjanaise()).toEqual({ ok: false, docs: [] });
    expect(appels.length).toBe(n);
  });
  it("liste gardée 90 secondes pour tous les écrans ouverts (v453)", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      appels.push(url);
      if (url.includes("accounts:signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      return reponse([]);
    });
    await lireCoursesAbidjanaise(); await lireCoursesAbidjanaise(); await lireCoursesAbidjanaise();
    expect(appels.filter((u) => u.includes("runQuery"))).toHaveLength(1);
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
