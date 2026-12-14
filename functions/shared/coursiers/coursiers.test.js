import { describe, it, expect } from "vitest";
import {
  nettoyerCourse, controlerCourse, chargesCoursiers, alerteTropCharge, actionsCourse, agirSurCourse, trierCourses,
  modulesDuCoursier, numeroCourse, libelleCourse, estCoursier, coursierDeZone, aRegrouper, prochaineDansZone, cleZone,
  estJourneeCoursier, peutConfirmerPresenceCoursier, presencesCoursiers,
} from "./index.js";

const J = "2026-12-14";
const course = (o = {}) => ({ statut: "a_faire", coursier: { uid: "c1", nom: "DJAKI" }, demandeur: { uid: "a", nom: "AGENT" }, motif: "CNPS", zone: "Plateau", destination: "CNPS", ...o });

describe("Module Coursier (14/12/2026)", () => {
  it("demande : contrôles et libellé", () => {
    const c = nettoyerCourse({ motif: "Autre motif", destination: "Autre lieu", objet: "x" }, J);
    const e = controlerCourse(c, J);
    expect(e).toEqual(expect.arrayContaining(["Préciser le motif de la course.", "Choisir la zone de la course (Cocody, Plateau, Yopougon…).", "Préciser le lieu de la course.", "Indiquer ce que le coursier doit déposer, retirer ou faire."]));
    expect(controlerCourse(nettoyerCourse({ motif: "CNPS", zone: "Autre zone", objet: "Déclaration" }, J), J)).toContain("Préciser la zone de la course.");
    const ok = nettoyerCourse({ motif: "Dépôt de courrier", zone: "Plateau", destination: "CNPS", objet: "Déclaration", telephone: "07 07 07 07 07" }, J);
    expect(controlerCourse(ok, J)).toEqual([]);
    expect(ok.date).toBe(J);
    expect(controlerCourse({ ...ok, date: "2026-12-13" }, J)).toContain("La date de la course ne peut pas être passée.");
    expect(libelleCourse(ok)).toBe("Dépôt de courrier → Plateau · CNPS");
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
    expect(actionsCourse(course(), coursierU)).toEqual(["demarrer", "transferer"]);
    expect(actionsCourse(course(), { uid: "a" })).toEqual(["reaffecter", "annuler"]);
    expect(actionsCourse(course({ statut: "en_cours" }), { uid: "a" })).toEqual([]);
    expect(actionsCourse(course({ statut: "en_cours" }), coursierU)).toEqual(["terminer", "attendre", "echec"]);
    expect(() => agirSurCourse(course({ statut: "en_cours" }), "echec", coursierU, { moyen: "moto" })).toThrow(/pourquoi/);
    expect(() => agirSurCourse(course({ statut: "en_cours" }), "terminer", coursierU, { remisA: "x" })).toThrow(/comment/);
    expect(() => agirSurCourse(course({ statut: "en_cours" }), "terminer", coursierU, { moyen: "taxi", gps: { lat: 5 } })).toThrow(/photo/);
    expect(() => agirSurCourse(course({ statut: "en_cours" }), "terminer", coursierU, { moyen: "taxi", photo: { path: "p" } })).toThrow(/localisation/);
    const r = agirSurCourse(course({ statut: "en_cours" }), "terminer", coursierU, { remisA: "Accueil CNPS", moyen: "taxi", photo: { path: "p" }, gps: { lat: 5, lng: -4 } }, 1, J);
    expect(r.maj).toMatchObject({ statut: "faite", fini: { remisA: "Accueil CNPS", date: J, moyen: "taxi", gps: { lat: 5 } } });
    expect(() => agirSurCourse(course(), "demarrer", { uid: "x" })).toThrow();
  });
  it("tri : en route, urgentes, puis par date ; modules d'un coursier : Caisse et Coursiers seulement", () => {
    const l = trierCourses([course({ id: 1, zone: "Abobo", date: "2026-12-15" }), course({ id: 2, statut: "en_cours" }), course({ id: 3, zone: "Marcory", urgence: "urgente", date: "2026-12-16" })]);
    expect(l.map((x) => x.id)).toEqual([2, 3, 1]);
    expect(modulesDuCoursier(["maintenance", "caisse", "pointage", "planning", "coursiers"])).toEqual(["coursiers", "caisse"]);
  });
});

describe("Coursiers : zones, transfert, présence au siège (14/12/2026)", () => {
  const coursierU = { uid: "c1", nom: "DJAKI KOFFI BRAHIMAN", roleCaisse: "SUP", poste: "Coursier" };
  it("même zone : à la suite de la course en route, coursier de la zone proposé, regroupement des courses confiées d'office", () => {
    const enRoute = course({ id: "r", statut: "en_cours", zone: "Mermoz", num: "CO-1" });
    const plusTard = course({ id: "p", zone: "Mermoz", date: "2026-12-14", creeLe: 9 });
    const urgente = course({ id: "u", zone: "Yopougon", urgence: "urgente", creeLe: 1 });
    expect(trierCourses([urgente, plusTard, enRoute]).map((x) => x.id)).toEqual(["r", "p", "u"]);
    expect(coursierDeZone([enRoute], cleZone({ zone: "Mermoz" }), J, ["c1", "c2"])).toBe("c1");
    expect(coursierDeZone([enRoute], cleZone({ zone: "Plateau" }), J)).toBe("");
    const autre = course({ id: "a", zone: "Mermoz", coursier: { uid: "c2", nom: "SANGARE" }, choixAuto: true, date: J });
    const choisie = course({ id: "b", zone: "Mermoz", coursier: { uid: "c2", nom: "SANGARE" }, choixAuto: false, date: J });
    const demain = course({ id: "d", zone: "Mermoz", coursier: { uid: "c2", nom: "SANGARE" }, choixAuto: true, date: "2026-12-15" });
    expect(aRegrouper([autre, choisie, demain, enRoute], enRoute, "c1", J).map((x) => x.id)).toEqual(["a"]);
    expect(prochaineDansZone([enRoute, plusTard, urgente], enRoute, "c1")?.id).toBe("p");
  });
  it("transfert : le coursier propose, l'autre accepte ou refuse", () => {
    const c = course({ coursier: { uid: "c1", nom: "DJAKI" } });
    const t = agirSurCourse(c, "transferer", coursierU, { coursier: { uid: "c2", nom: "SANGARE" } }, 5, J);
    const proposee = { ...c, ...t.maj };
    expect(actionsCourse(proposee, coursierU)).not.toContain("demarrer");
    expect(actionsCourse(proposee, { uid: "c2", nom: "SANGARE" })).toEqual(["accepter", "refuser"]);
    expect(agirSurCourse(proposee, "accepter", { uid: "c2", nom: "SANGARE" }, {}, 6, J).maj).toMatchObject({ coursier: { uid: "c2" }, transfert: null });
    expect(agirSurCourse(proposee, "refuser", { uid: "c2", nom: "SANGARE" }, { motif: "déjà chargé" }, 6, J).maj).toEqual({ transfert: null });
    expect(() => agirSurCourse(proposee, "accepter", { uid: "c3" }, {}, 6, J)).toThrow();
  });
  it("présence au siège : seule Mme YTE confirme ; journées des coursiers reconnues par le nom", () => {
    expect(peutConfirmerPresenceCoursier({ nom: "FATIMAH KPILE YTE" })).toBe(true);
    expect(peutConfirmerPresenceCoursier({ nom: "TANO AXELLE MARIE-ANDREE", roleCaisse: "RAF" })).toBe(false);
    expect(peutConfirmerPresenceCoursier({ support: true })).toBe(true);
    const coursiers = [{ uid: "c1", nom: "DJAKI KOFFI BRAHIMAN" }, { uid: "c3", nom: "TRAORE NAMORY" }];
    expect(estJourneeCoursier({ nom: "NAMORY TRAORE" }, coursiers)).toBe(true);
    expect(estJourneeCoursier({ nom: "BAMBA BRAHIMA" }, coursiers)).toBe(false);
    const p = presencesCoursiers(coursiers, [{ id: "j", uid: "c1", etat: "declaree", site: "Siège LS" }]);
    expect(p.map((x) => [x.nom, x.etat])).toEqual([["DJAKI KOFFI BRAHIMAN", "declaree"], ["TRAORE NAMORY", "absent"]]);
  });
});

import { coursierLsPour, coursesAbidjanaise, objetRest } from "./abidjanaise.js";
describe("Courses de l'appli de l'Abidjanaise (14/12/2026)", () => {
  const ls = [{ uid: "c1", nom: "DJAKI KOFFI BRAHIMAN" }, { uid: "c2", nom: "SANGARE MOHAMED" }, { uid: "c3", nom: "TRAORE NAMORY" }];
  it("rapproche « KOFFI Djaki » de DJAKI KOFFI BRAHIMAN ; un coursier inconnu de LS n'est pas compté", () => {
    expect(coursierLsPour("KOFFI Djaki", ls)?.uid).toBe("c1");
    expect(coursierLsPour("OUATTARA Aziz", ls)).toBe(null);
    expect(coursierLsPour("Koffi", ls)).toBe(null);
  });
  it("seules les courses à faire comptent ; elles s'ajoutent à la charge ; le coursier les confirme dans LS (v439)", () => {
    const docs = [
      { id: "a", data: { statut: "a_faire", coursierNom: "KOFFI Djaki", lieu: "SUNU Assurances", objet: "Déposer le dossier", date: "2026-12-14", priorite: "urgent", demandePar: { nom: "Charbelle" } } },
      { id: "b", data: { statut: "faite", coursierNom: "KOFFI Djaki", lieu: "X", objet: "y", date: "2026-12-14" } },
      { id: "c", data: { statut: "a_faire", coursierNom: "OUATTARA Aziz", lieu: "X", objet: "y", date: "2026-12-14" } },
    ];
    const abj = coursesAbidjanaise(docs, ls);
    expect(abj).toHaveLength(1);
    expect(abj[0]).toMatchObject({ id: "abj-a", source: "abidjanaise", coursier: { uid: "c1" }, urgence: "urgente" });
    expect(libelleCourse(abj[0])).toBe("Course Abidjanaise → SUNU Assurances");
    expect(actionsCourse(abj[0], { uid: "c1", nom: "DJAKI" })).toEqual(["terminer", "attendre"]);
    expect(actionsCourse(abj[0], { uid: "autre", nom: "AUTRE" })).toEqual([]);
    expect(actionsCourse({ ...abj[0], statut: "en_attente" }, { uid: "c1", nom: "DJAKI" })).toEqual(["reprendre", "terminer"]);
    expect(actionsCourse({ ...abj[0], recup: true }, { uid: "c1", nom: "DJAKI" })).toEqual([]);
    const ch = chargesCoursiers(ls, [...abj, course({ coursier: { uid: "c1" } })], J);
    expect(ch.find((x) => x.uid === "c1")).toMatchObject({ charge: 2, abidjanaise: 1 });
  });
  it("lit les valeurs de l'API REST", () => {
    expect(objetRest({ a: { stringValue: "x" }, n: { integerValue: "3" }, m: { mapValue: { fields: { nom: { stringValue: "Y" } } } } })).toEqual({ a: "x", n: 3, m: { nom: "Y" } });
  });
});

import { parZone, zoneDepuisTexte, suivanteApresAttente, texteAttente, OUVERTS } from "./index.js";
import { membreAbidjanaisePour, courseVersAbidjanaise, courseDepuisAbidjanaise, versRest, objetRest as objetRest2 } from "./abidjanaise.js";

describe("Courses : mise en attente, tri par zone, copie vers l'Abidjanaise (14/12/2026)", () => {
  const coursier = { uid: "c1", nom: "DJAKI" };
  it("mise en attente : cause obligatoire, puis reprise ou fin ; comptée dans la charge", () => {
    const c = course({ statut: "en_cours" });
    expect(actionsCourse(c, coursier)).toEqual(expect.arrayContaining(["terminer", "attendre", "echec"]));
    expect(() => agirSurCourse(c, "attendre", coursier, {}, 1, J)).toThrow(/cause/);
    expect(() => agirSurCourse(c, "attendre", coursier, { cause: "autre", precision: "x" }, 1, J)).toThrow(/Préciser/);
    const r = agirSurCourse(c, "attendre", coursier, { cause: "absent", repasser: "15:00" }, 1, J);
    expect(r.maj.statut).toBe("en_attente");
    expect(texteAttente(r.maj.attente)).toBe("La personne à voir est absente · repasser vers 15:00");
    const att = { ...c, ...r.maj };
    expect(actionsCourse(att, coursier)).toEqual(expect.arrayContaining(["reprendre", "terminer", "echec"]));
    expect(agirSurCourse(att, "reprendre", coursier, {}, 2, J).maj).toMatchObject({ statut: "en_cours", attente: null });
    expect(OUVERTS).toContain("en_attente");
    expect(chargesCoursiers([coursier], [att], J)[0]).toMatchObject({ charge: 1, enAttente: 1 });
  });
  it("tri par zone : en route, en attente, zone où il se trouve, zones urgentes, puis les autres ; groupes par zone", () => {
    const L = [
      course({ id: "a", zone: "Yopougon", date: J }),
      course({ id: "b", zone: "Plateau", statut: "en_cours" }),
      course({ id: "c", zone: "Riviera", date: J }),
      course({ id: "d", zone: "Yopougon", date: J, urgence: "urgente" }),
      course({ id: "e", zone: "Plateau", date: J }),
      course({ id: "f", zone: "Riviera", date: J }),
      course({ id: "g", zone: "Angré", statut: "en_attente" }),
    ];
    expect(trierCourses(L).map((c) => c.id)).toEqual(["b", "g", "e", "d", "a", "c", "f"]);
    expect(parZone(L).map((g) => `${g.libelle}:${g.courses.length}`)).toEqual(["Plateau:1", "Angré:1", "Plateau:1", "Yopougon:2", "Riviera:2"]);
  });
  it("après une attente : prochaine course de la même zone, sinon la première à faire", () => {
    const att = course({ id: "x", zone: "Plateau", statut: "en_attente" });
    expect(suivanteApresAttente([att, course({ id: "y", zone: "Riviera" })], att, "c1").id).toBe("y");
    expect(suivanteApresAttente([att, course({ id: "y", zone: "Riviera" }), course({ id: "z", zone: "Plateau" })], att, "c1").id).toBe("z");
  });
  it("zone devinée d'un lieu écrit à la main", () => {
    expect(zoneDepuisTexte("NSIA siège, Plateau avenue Chardy")).toBe("Plateau");
    expect(zoneDepuisTexte("Client Riviera Palmeraie")).toBe("Riviera Palmeraie");
    expect(zoneDepuisTexte("SGBCI 2 plateaux vallons")).toBe("Deux Plateaux");
    expect(zoneDepuisTexte("Chez le client")).toBe("");
    expect(courseDepuisAbidjanaise("1", { statut: "en_attente", lieu: "Banque Marcory", attente: { cause: "ferme" } }, coursier)).toMatchObject({ zone: "Marcory", statut: "en_attente", attente: { cause: "ferme" } });
  });
  it("copie d'une course de LS chez l'Abidjanaise : coursier commun seulement", () => {
    const equipe = [{ k: "m_djaki", nom: "KOFFI Djaki", role: "COURSIER" }, { k: "m_aziz", nom: "OUATTARA Aziz", role: "COURSIER" }, { k: "m_x", nom: "KOFFI Djaki", role: "COMPTA" }];
    expect(membreAbidjanaisePour("DJAKI KOFFI BRAHIMAN", equipe)?.k).toBe("m_djaki");
    expect(membreAbidjanaisePour("SANGARE MOHAMED", equipe)).toBeNull();
    const d = courseVersAbidjanaise(course({ num: "CO-2612-004", statut: "en_attente", attente: { cause: "pas_pret", at: 5 }, objet: "Déposer la déclaration", urgence: "urgente", date: J }), equipe[0], 9);
    expect(d).toMatchObject({ source: "ls", num: "CO-2612-004", coursier: "m_djaki", zone: "Plateau", lieu: "Plateau · CNPS", objet: "CNPS : Déposer la déclaration", statut: "en_attente", priorite: "urgent", demandePar: { nom: "AGENT (LS)" } });
    expect(d.attente.texte).toBe("Le document ou le paiement n'est pas prêt");
    expect(objetRest2(versRest(d).mapValue.fields)).toEqual(d);
  });
});

import { lieuDepart, heureDepart } from "./index.js";
describe("Départ d'une course (correctif v436)", () => {
  it("l'heure du départ ne remplace plus le lieu de départ ; anciennes courses lues sans planter", () => {
    const r = agirSurCourse(course({ depart: "Siège LS" }), "demarrer", { uid: "c1", nom: "DJAKI" }, {}, 7, J);
    expect(r.maj.depart).toBeUndefined();
    expect(r.maj.parti.at).toBe(7);
    const ancienne = course({ statut: "en_cours", depart: { at: 5, par: { nom: "X" } } });
    expect(lieuDepart(ancienne)).toBe("Siège LS");
    expect(heureDepart(ancienne)).toBe(5);
    expect(agirSurCourse(course({ depart: { at: 5 } }), "demarrer", { uid: "c1", nom: "DJAKI" }, {}, 7, J).maj.depart).toBe("Siège LS");
  });
});
