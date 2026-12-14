// Lecture des courses de l'Abidjanaise : connexion anonyme puis requête, jeton gardé, jamais bloquant
import { describe, it, expect, vi, beforeEach } from "vitest";
import { lireCoursesAbidjanaise, oublierJetonAbidjanaise } from "./abidjanaise.js";

const appels = [];
beforeEach(() => { appels.length = 0; oublierJetonAbidjanaise(); });
const reponse = (corps, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => corps });

describe("Lecture des courses de l'appli de l'Abidjanaise", () => {
  it("connexion anonyme une fois, puis lecture des courses à faire", async () => {
    globalThis.fetch = vi.fn(async (url, o) => {
      appels.push(url);
      if (url.includes("accounts:signUp")) return reponse({ idToken: "T", refreshToken: "R", expiresIn: "3600" });
      expect(o.headers.Authorization).toBe("Bearer T");
      expect(JSON.parse(o.body).structuredQuery.where.fieldFilter.value.stringValue).toBe("a_faire");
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
});
