import { describe, it, expect } from "vitest";
import {
  nettoyerCourse, controlerCourse, chargesCoursiers, alerteTropCharge, actionsCourse, agirSurCourse, trierCourses,
  modulesDuCoursier, numeroCourse, libelleCourse, estCoursier,
} from "./index.js";

const J = "2026-12-14";
const course = (o = {}) => ({ statut: "a_faire", coursier: { uid: "c1", nom: "DJAKI" }, demandeur: { uid: "a", nom: "AGENT" }, motif: "CNPS", destination: "CNPS", ...o });

describe("Module Coursier (14/12/2026)", () => {
  it("demande : contrôles et libellé", () => {
    const c = nettoyerCourse({ motif: "Autre motif", destination: "Autre lieu", objet: "x" }, J);
    const e = controlerCourse(c, J);
    expect(e).toEqual(expect.arrayContaining(["Préciser le motif de la course.", "Préciser le lieu de la course.", "Indiquer ce que le coursier doit déposer, retirer ou faire."]));
    const ok = nettoyerCourse({ motif: "Dépôt de courrier", destination: "CNPS", objet: "Déclaration", telephone: "07 07 07 07 07" }, J);
    expect(controlerCourse(ok, J)).toEqual([]);
    expect(ok.date).toBe(J);
    expect(controlerCourse({ ...ok, date: "2026-12-13" }, J)).toContain("La date de la course ne peut pas être passée.");
    expect(libelleCourse(ok)).toBe("Dépôt de courrier → CNPS");
    expect(numeroCourse(J, 7)).toBe("CO-2612-007");
  });
  it("charges : du moins au plus chargé, trop chargé à 5, alerte avec le moins chargé", () => {
    const courses = [...Array(5)].map(() => course()).concat([course({ coursier: { uid: "c2" }, statut: "faite", fini: { date: J } })]);
    const ch = chargesCoursiers([{ uid: "c1", nom: "DJAKI" }, { uid: "c2", nom: "SANGARE" }], courses, J);
    expect(ch.map((x) => x.uid)).toEqual(["c2", "c1"]);
    expect(ch[1]).toMatchObject({ charge: 5, tropCharge: true });
    expect(ch[0]).toMatchObject({ charge: 0, faitesJour: 1 });
    expect(alerteTropCharge(ch[1], ch)).toMatch(/DJAKI est trop chargé : 6 courses à faire avec la vôtre\. SANGARE est moins chargé \(0\)\./);
    expect(alerteTropCharge(ch[0], ch)).toBe("");
  });
  it("actions : le coursier commence et termine ; le demandeur annule ou confie à un autre ; motif exigé", () => {
    const coursierU = { uid: "c1", nom: "DJAKI", roleCaisse: "COURSIER" };
    expect(estCoursier(coursierU)).toBe(true);
    expect(estCoursier({ roleCaisse: "SUP", poste: "Coursier" })).toBe(true);
    expect(estCoursier({ roleCaisse: "SUP", poste: "Superviseur" })).toBe(false);
    expect(actionsCourse(course(), coursierU)).toEqual(["demarrer"]);
    expect(actionsCourse(course(), { uid: "a" })).toEqual(["reaffecter", "annuler"]);
    expect(actionsCourse(course({ statut: "en_cours" }), { uid: "a" })).toEqual([]);
    expect(actionsCourse(course({ statut: "en_cours" }), coursierU)).toEqual(["terminer", "echec"]);
    expect(() => agirSurCourse(course({ statut: "en_cours" }), "echec", coursierU, {})).toThrow(/pourquoi/);
    const r = agirSurCourse(course({ statut: "en_cours" }), "terminer", coursierU, { remisA: "Accueil CNPS" }, 1, J);
    expect(r.maj).toMatchObject({ statut: "faite", fini: { remisA: "Accueil CNPS", date: J } });
    expect(() => agirSurCourse(course(), "demarrer", { uid: "x" })).toThrow();
  });
  it("tri : en route, urgentes, puis par date ; modules d'un coursier : Caisse et Coursiers seulement", () => {
    const l = trierCourses([course({ id: 1, date: "2026-12-15" }), course({ id: 2, statut: "en_cours" }), course({ id: 3, urgence: "urgente", date: "2026-12-16" })]);
    expect(l.map((x) => x.id)).toEqual([2, 3, 1]);
    expect(modulesDuCoursier(["maintenance", "caisse", "pointage", "planning", "coursiers"])).toEqual(["coursiers", "caisse"]);
  });
});
