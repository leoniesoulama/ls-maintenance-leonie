import { describe, it, expect } from "vitest";
import {
  nettoyerCourse, controlerCourse, chargesCoursiers, alerteTropCharge, actionsCourse, agirSurCourse, trierCourses,
  modulesDuCoursier, numeroCourse, libelleCourse, estCoursier, coursierDeZone, aRegrouper, prochaineDansZone, cleZone,
  estJourneeCoursier, peutConfirmerPresenceCoursier, presencesCoursiers,
} from "./index.js";
import { apresHeureFin, courseHorsService, lendemain, questionDue, reponseService, refusFinService, etatsService, conseilleSoir } from "./service.js";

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
    expect(actionsCourse(course({ statut: "en_cours" }), coursierU)).toEqual(["arriver", "terminer", "chercher_ailleurs", "attendre", "echec"]);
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
    expect(modulesDuCoursier(["caisse", "suivi_pieces"])).toEqual(["coursiers", "caisse", "suivi_pieces"]);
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
    // v570 : la course faite reste visible (terminée), mais ne compte pas dans la charge
    const abj = coursesAbidjanaise(docs, ls);
    expect(abj).toHaveLength(2);
    expect(abj[1]).toMatchObject({ id: "abj-b", statut: "faite" });
    expect(abj[0]).toMatchObject({ id: "abj-a", source: "abidjanaise", coursier: { uid: "c1" }, urgence: "urgente" });
    expect(libelleCourse(abj[0])).toBe("Course Abidjanaise → SUNU Assurances");
    expect(actionsCourse(abj[0], { uid: "c1", nom: "DJAKI" })).toEqual(["arriver", "terminer", "attendre"]);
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

describe("Coursiers : chercher ailleurs, fin de service, course du soir (14/12/2026)", () => {
  const coursierU = { uid: "c1", nom: "DJAKI" };
  it("pas trouvé ici : nouvel endroit et zone, l'ancien est gardé, autant de fois que nécessaire", () => {
    const c = course({ statut: "en_cours", motif: "Achat de pièces", destination: "Fournisseur de pièces", zone: "Adjamé" });
    expect(() => agirSurCourse(c, "chercher_ailleurs", coursierU, { zone: "Treichville" })).toThrow(/nouvel endroit/);
    expect(() => agirSurCourse(c, "chercher_ailleurs", coursierU, { lieu: "Rue 12" })).toThrow(/zone/);
    const r1 = agirSurCourse(c, "chercher_ailleurs", coursierU, { lieu: "Garage Kone, rue 12", zone: "Treichville", note: "Pas en stock" }, 1000);
    expect(r1.maj).toMatchObject({ statut: "en_cours", destination: "Autre lieu", precisionLieu: "Garage Kone, rue 12", zone: "Treichville" });
    expect(r1.maj.recherches).toEqual([expect.objectContaining({ lieu: "Fournisseur de pièces", zone: "Adjamé", note: "Pas en stock" })]);
    expect(r1.histo.action).toBe("Pas trouvé à Fournisseur de pièces · Adjamé : recherche à Garage Kone, rue 12 · Treichville");
    // Depuis une attente, et une deuxième fois : la liste s'allonge
    const c2 = { ...c, ...r1.maj, statut: "en_attente", attente: { cause: "ferme" } };
    expect(actionsCourse(c2, coursierU)).toContain("chercher_ailleurs");
    const r2 = agirSurCourse(c2, "chercher_ailleurs", coursierU, { lieu: "Zone 4 Auto", zone: "Autre zone", precisionZone: "Zone 4 bis" }, 2000);
    expect(r2.maj).toMatchObject({ statut: "en_cours", attente: null, zone: "Autre zone", precisionZone: "Zone 4 bis" });
    expect(r2.maj.recherches).toHaveLength(2);
    expect(libelleCourse({ ...c2, ...r2.maj })).toBe("Achat de pièces → Zone 4 bis · Zone 4 Auto");
  });
  it("heures : hors service après 18 h pour le jour même ; lendemain", () => {
    expect(apresHeureFin(Date.parse("2026-12-14T17:59:00Z"))).toBe(false);
    expect(apresHeureFin(Date.parse("2026-12-14T18:00:00Z"))).toBe(true);
    expect(courseHorsService("2026-12-14", Date.parse("2026-12-14T19:00:00Z"))).toBe(true);
    expect(courseHorsService("2026-12-15", Date.parse("2026-12-14T19:00:00Z"))).toBe(false);
    expect(courseHorsService("2026-12-14", Date.parse("2026-12-14T11:00:00Z"))).toBe(false);
    expect(lendemain("2026-12-31")).toBe("2027-01-01");
  });
  it("fin de service : à partir de 18 h ; question chaque heure tant que la réponse est non", () => {
    const u = coursierU;
    const h = (x) => Date.parse(`2026-12-14T${x}:00Z`);
    expect(refusFinService(null, h("17:30"))).toMatch(/18 h/);
    expect(() => reponseService(null, true, u, h("17:30"))).toThrow(/18 h/);
    expect(questionDue(null, h("17:59"))).toBe(false);
    expect(questionDue(null, h("18:00"))).toBe(true);
    const non = reponseService(null, false, u, h("18:05"));
    expect(questionDue(non, h("18:30"))).toBe(false);
    expect(questionDue(non, h("19:05"))).toBe(true);
    // Notification : pas deux fois dans l'heure
    expect(questionDue({ derniereQuestion: h("18:00") }, h("18:45"), { notification: true })).toBe(false);
    expect(questionDue({ derniereQuestion: h("18:00") }, h("19:00"), { notification: true })).toBe(true);
    const oui = reponseService(non, true, u, h("19:10"), "bouton");
    expect(oui.fin).toMatchObject({ at: h("19:10"), origine: "bouton" });
    expect(oui.reponses).toHaveLength(2);
    expect(questionDue(oui, h("21:00"))).toBe(false);
    expect(() => reponseService(oui, true, u, h("21:00"))).toThrow(/déjà/);
    const etats = etatsService([{ uid: "c1", ...oui }]);
    expect(etats.c1).toMatchObject({ fin: true, heure: "19 h 10" });
    expect(conseilleSoir([{ uid: "c1" }, { uid: "c2" }], etats).uid).toBe("c2");
  });
  it("course du soir : le coursier accepte, ou refuse et elle passe au lendemain", () => {
    const c = course({ horsService: { demande: 1, reponse: null } });
    expect(actionsCourse(c, coursierU)).toEqual(["accepter_soir", "refuser_soir"]);
    expect(actionsCourse(c, { uid: "a" })).toEqual(["reaffecter", "annuler"]);
    expect(actionsCourse(c, { uid: "x" })).toEqual([]);
    const ok = agirSurCourse(c, "accepter_soir", coursierU, {}, 5);
    expect(ok.maj.horsService).toMatchObject({ reponse: "acceptee", demande: 1 });
    expect(actionsCourse({ ...c, ...ok.maj }, coursierU)).toContain("demarrer");
    const non = agirSurCourse(c, "refuser_soir", coursierU, { motif: "Déjà rentré", demain: "2026-12-15" }, 5);
    expect(non.maj).toMatchObject({ date: "2026-12-15", horsService: { reponse: "refusee", motif: "Déjà rentré" } });
    expect(non.histo.action).toMatch(/reportée au 15\/12\/2026/);
  });
});

import { champsVersAbidjanaise } from "./abidjanaise.js";
describe("Arrivée sur le lieu de la course (18/12/2026)", () => {
  const coursierU = { uid: "c1", nom: "DJAKI", roleCaisse: "COURSIER" };
  it("le coursier pointe son arrivée une fois, avec ou sans position ; chercher ailleurs permet de la repointer", () => {
    const c = course({ statut: "en_cours" });
    expect(actionsCourse(c, coursierU)).toContain("arriver");
    const r = agirSurCourse(c, "arriver", coursierU, { gps: { lat: 5.3, lng: -4 } }, 1000);
    expect(r.maj.arrivee).toMatchObject({ at: 1000, gps: { lat: 5.3, lng: -4 } });
    expect(r.maj.arrivees).toHaveLength(1);
    const arrive = { ...c, ...r.maj };
    expect(actionsCourse(arrive, coursierU)).not.toContain("arriver");
    const sans = agirSurCourse(c, "arriver", coursierU, {}, 1000);
    expect(sans.maj.arrivee.sansGps).toBe(true);
    expect(sans.histo.action).toMatch(/position non disponible/);
    expect(() => agirSurCourse(course({ statut: "a_faire" }), "arriver", coursierU)).toThrow();
  });
  it("course de l'Abidjanaise : arrivée pointée dans LS, recopiée en arriveeLs", () => {
    const c = { id: "abj-1", source: "abidjanaise", statut: "a_faire", coursier: { uid: coursierU.uid } };
    expect(actionsCourse(c, coursierU)).toContain("arriver");
    const res = agirSurCourse(c, "arriver", coursierU, { gps: { lat: 5, lng: -4, precision: 12 } }, 2000);
    const champs = champsVersAbidjanaise("arriver", res, coursierU, {}, 2000);
    expect(champs.arriveeLs).toMatchObject({ at: 2000, gps: { lat: 5, lng: -4, acc: 12 } });
    expect(actionsCourse({ ...c, arrivee: { at: 2000 } }, coursierU)).not.toContain("arriver");
  });
});

import { courseAbjAGarder, debutFinisAbj } from "./abidjanaise.js";
describe("v570 — courses de l'Abidjanaise terminées vues dans LS", () => {
  const ls = [{ uid: "c1", nom: "DJAKI KOFFI BRAHIMAN" }];
  const auj = Date.parse("2026-12-22T15:00:00Z");
  it("une course faite aujourd'hui reste visible, faite, avec son moyen et l'heure ; jamais modifiable", () => {
    const docs = [
      { id: "f", data: { statut: "faite", coursierNom: "KOFFI Djaki", lieu: "AFG ASSURANCES", zone: "Cocody Centre", date: "2026-12-22", faiteAt: Date.parse("2026-12-22T10:46:00Z"), faitePar: { nom: "DJAKI KOFFI BRAHIMAN (appli LS)" }, moyen: "moto", remisA: "Accueil", gps: { lat: 5.3, lng: -4, acc: 10 }, photoLs: "https://x/y.jpg" } },
      { id: "x", data: { statut: "annulee", coursierNom: "KOFFI Djaki", lieu: "SN SOTICI", date: "2026-12-22", annuleeAt: Date.parse("2026-12-22T09:00:00Z"), motifAnnul: "Reportée" } },
      { id: "v", data: { statut: "faite", coursierNom: "KOFFI Djaki", lieu: "Vieux", date: "2026-11-30", faiteAt: Date.parse("2026-11-30T10:00:00Z") } },
      { id: "f", data: { statut: "faite", coursierNom: "KOFFI Djaki", lieu: "doublon", date: "2026-12-22", faiteAt: 1 } },
    ];
    const abj = coursesAbidjanaise(docs, ls, debutFinisAbj(auj));
    expect(abj.map((c) => c.id)).toEqual(["abj-f", "abj-x"]);
    expect(abj[0]).toMatchObject({ statut: "faite", lectureSeule: true, fini: { date: "2026-12-22", moyen: "moto", remisA: "Accueil", gps: { lat: 5.3, lng: -4 }, photo: { url: "https://x/y.jpg" } } });
    expect(abj[1]).toMatchObject({ statut: "annulee", annulation: { motif: "Reportée" } });
    expect(actionsCourse(abj[0], { uid: "c1", nom: "DJAKI" })).toEqual([]);
    const ch = chargesCoursiers(ls, abj, "2026-12-22");
    expect(ch[0]).toMatchObject({ charge: 0, abidjanaise: 0, faitesJour: 1 });
  });
  it("garde les ouvertes, et les terminées des 14 derniers jours seulement", () => {
    const debut = debutFinisAbj(auj);
    expect(debut).toBe("2026-12-08");
    expect(courseAbjAGarder({ statut: "a_faire", date: "2026-10-01" }, debut)).toBe(true);
    expect(courseAbjAGarder({ statut: "faite", date: "2026-12-01", faiteAt: Date.parse("2026-12-10T08:00:00Z") }, debut)).toBe(true);
    expect(courseAbjAGarder({ statut: "faite", date: "2026-12-01", faiteAt: Date.parse("2026-12-02T08:00:00Z") }, debut)).toBe(false);
    expect(courseAbjAGarder({ statut: "brouillon", date: "2026-12-22" }, debut)).toBe(false);
  });
});
