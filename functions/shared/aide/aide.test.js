import { describe, it, expect } from "vitest";
import { QUESTIONS, NOUVEAUTES } from "./contenu.js";
import {
  MODULES_AIDE, ECRANS_MODULES, rechercherAide, cleModuleDepuisLibelle, ecransTrouves, nettoyerJournal, syntheseJournal,
  nettoyerQuestionAjoutee, controlerQuestionAjoutee, versQuestion, peutGererAide, chapitresVisibles, motsRecherche,
} from "./index.js";

const BLOCS = ["titre", "tuiles", "champ", "bouton", "liste", "choix", "case", "photo", "carte", "alerte", "barre", "recherche", "frise", "etat"];

describe("contenu du mode d'emploi", () => {
  it("identifiants uniques, modules connus, une image par étape", () => {
    const ids = new Set();
    for (const q of QUESTIONS) {
      expect(ids.has(q.id), q.id).toBe(false);
      ids.add(q.id);
      expect(MODULES_AIDE.some((m) => m.k === q.module), q.id).toBe(true);
      expect(q.etapes.length).toBeGreaterThan(0);
      for (const e of q.etapes) {
        expect(e.t.length, q.id).toBeGreaterThan(10);
        expect(Array.isArray(e.img?.b), q.id).toBe(true);
        for (const b of e.img.b) expect(BLOCS, `${q.id} ${b[0]}`).toContain(b[0]);
        if (e.img.f !== undefined) expect(e.img.f, q.id).toBeLessThan(e.img.b.length);
      }
    }
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(60);
  });
  it("les écrans à ouvrir existent dans la recherche du module", () => {
    for (const q of QUESTIONS.filter((x) => x.cible)) {
      const ecrans = (ECRANS_MODULES[q.cible.module] || []).map(([v]) => JSON.stringify(v));
      expect(ecrans, q.id).toContain(JSON.stringify(q.cible.vue));
    }
  });
  it("les nouveautés renvoient vers des questions existantes, plus récentes d'abord", () => {
    for (const n of NOUVEAUTES) if (n.question) expect(QUESTIONS.some((q) => q.id === n.question), n.question).toBe(true);
    const v = NOUVEAUTES.map((n) => n.version);
    expect([...v].sort((a, b) => b - a)).toEqual(v);
  });
  it("aucun nom de personne réel : noms d'exemple seulement", () => {
    const texte = JSON.stringify(QUESTIONS);
    for (const nom of ["SOULAMA ", "TRAORE", "KAMARA", "YTE", "SEKA", "TANO", "OUATTARA", "NAMORY", "DJAKI", "ANKRA"]) expect(texte.includes(nom), nom).toBe(false);
  });
});

describe("recherche", () => {
  it("trouve les questions par leurs mots, sans accents ni majuscules", () => {
    expect(rechercherAide("pointer le matin", QUESTIONS)[0].id).toBe("pointer-matin");
    expect(rechercherAide("FICHE DE PAIE", QUESTIONS)[0].id).toMatch(/fiche/);
    expect(rechercherAide("mot de passe oublié", QUESTIONS)[0].id).toBe("mot-de-passe-oublie");
    expect(rechercherAide("carburant compteur", QUESTIONS)[0].id).toBe("demande-carburant");
    expect(rechercherAide("le de la", QUESTIONS)).toEqual([]);
  });
  it("les questions du module en cours passent d'abord", () => {
    const r = rechercherAide("photo", QUESTIONS, { module: "caisse" });
    expect(r[0].module).toBe("caisse");
  });
  it("écrans du module et nom de l'en-tête", () => {
    expect(ecransTrouves("caisse", "bloc")[0].vue).toBe("bloc");
    expect(ecransTrouves("pointage", "rations")[0].vue).toBe("rations");
    expect(cleModuleDepuisLibelle("RESSOURCES HUMAINES")).toBe("rh");
    expect(cleModuleDepuisLibelle("PARAMÈTRES")).toBe("parametres");
    expect(cleModuleDepuisLibelle("Caisse AA")).toBe("caisseaa");
    expect(cleModuleDepuisLibelle("CAISSE")).toBe("caisse");
    expect(motsRecherche("Comment pointer ?")).toEqual(["pointer"]);
  });
  it("chapitres : ceux des modules du compte, plus Premiers pas et Mon dossier", () => {
    const c = chapitresVisibles(["caisse"]).map((x) => x.k);
    expect(c).toEqual(expect.arrayContaining(["general", "dossier", "caisse"]));
    expect(c).not.toContain("rh");
  });
});

describe("journal et amélioration quotidienne", () => {
  it("nettoyage du journal", () => {
    expect(nettoyerJournal({ sorte: "recherche", texte: "a" })).toBeNull();
    expect(nettoyerJournal({ sorte: "inconnue", texte: "abc" })).toBeNull();
    expect(nettoyerJournal({ sorte: "consultee" })).toBeNull();
    expect(nettoyerJournal({ sorte: "recherche", texte: " comment   payer ", nb: 0, module: "caisse", espace: "general" }))
      .toEqual({ sorte: "recherche", texte: "comment payer", question: "", module: "caisse", nb: 0, espace: "general" });
  });
  it("synthèse : populaires, sans réponse regroupées, déjà traitées écartées", () => {
    const s = syntheseJournal([
      { sorte: "consultee", question: "pointer-matin" }, { sorte: "consultee", question: "pointer-matin" }, { sorte: "consultee", question: "fiche-paie" },
      { sorte: "recherche", texte: "Prime de Noël", nb: 0, module: "rh", at: 1 }, { sorte: "recherche", texte: "prime de noel", nb: 0, module: "caisse", at: 2 },
      { sorte: "recherche", texte: "rations", nb: 3 }, { sorte: "question", texte: "Comment avoir une attestation ?", module: "rh" },
      { sorte: "recherche", texte: "deja vu", nb: 0 }, { sorte: "pas_utile", question: "fiche-paie" },
    ], ["Déjà vu"]);
    expect(s.populaires[0]).toEqual({ question: "pointer-matin", nb: 2 });
    expect(s.sansReponse[0].posee).toBe(true);
    const prime = s.sansReponse.find((x) => x.cle === "prime de noel");
    expect(prime.nb).toBe(2);
    expect(prime.modules).toEqual(["rh", "caisse"]);
    expect(s.sansReponse.some((x) => x.cle === "deja vu")).toBe(false);
    expect(s.pasUtiles[0]).toEqual({ question: "fiche-paie", nb: 1, utiles: 0 });
  });
  it("questions écrites par la Direction", () => {
    const x = nettoyerQuestionAjoutee({ q: "Comment avoir une attestation de travail ?", module: "rh", etapes: "Ouvrez RH\n\nDemandez à la RH", mots: "attestation, travail" });
    expect(x.etapes).toEqual(["Ouvrez RH", "Demandez à la RH"]);
    expect(controlerQuestionAjoutee(x)).toBe("");
    expect(controlerQuestionAjoutee(nettoyerQuestionAjoutee({ q: "court", etapes: "" }))).not.toBe("");
    expect(versQuestion({ id: "a1", ...x }).id).toBe("ajout-a1");
    expect(peutGererAide({ uid: "u", roleCaisse: "DG" })).toBe(true);
    expect(peutGererAide({ uid: "u", roleCaisse: "RAF" })).toBe(false);
    expect(peutGererAide({ uid: "u" }, { gestionnaire: { uid: "u" } })).toBe(true);
  });
});
