import { describe, it, expect } from "vitest";
import { controlerFinDeJournee, controlerJourneeSoir, nettoyerJourneeSoir, libelleJourneeSoir, journeeProductive } from "./index.js";

const jour = (o = {}) => ({ date: "2026-12-16", site: "Tongon", situation: "en_fonction_camion", etat: "declaree", details: { vehicule: "AA-721-FZ01", compteur: 1000, unite: "km" }, ...o });
const PHOTO = { url: "x" };

describe("Journée complète confirmée le soir (15/12/2026)", () => {
  it("la question est obligatoire à partir du 16/12, le kilométrage devient facultatif", () => {
    expect(controlerFinDeJournee({ photo: PHOTO }, jour())[0]).toMatch(/journée complète/);
    expect(controlerFinDeJournee({ photo: PHOTO, journee: { reponse: "oui" } }, jour())).toEqual([]);
    expect(controlerFinDeJournee({ photo: PHOTO, journee: { reponse: "oui" }, compteurFin: 900 }, jour())[0]).toMatch(/inférieur/);
    // Avant le 16/12 : ancienne règle (kilométrage obligatoire, pas de question)
    expect(controlerFinDeJournee({ photo: PHOTO }, jour({ date: "2026-12-15" }))[0]).toMatch(/kilométrage de fin/);
  });
  it("panne ou arrêt : motif dans la liste et question « empêché ? »", () => {
    expect(controlerJourneeSoir({ reponse: "panne" })).toHaveLength(2);
    expect(controlerJourneeSoir({ reponse: "panne", motif: "Moteur", empeche: true })).toEqual([]);
    expect(controlerJourneeSoir({ reponse: "arret", motif: "Autre (à préciser)", empeche: false })[0]).toMatch(/Précisez/);
    expect(controlerJourneeSoir({ reponse: "panne", motif: "Inventé", empeche: true })[0]).toMatch(/motif de la panne/);
    const p = nettoyerJourneeSoir({ reponse: "panne", motif: "Freinage", empeche: true });
    expect(p).toMatchObject({ complete: false, panne: true });
    expect(libelleJourneeSoir(p)).toBe("Panne : Freinage");
    expect(nettoyerJourneeSoir({ reponse: "panne", motif: "Freinage", empeche: false }).complete).toBe(true);
    expect(journeeProductive({ journee: p })).toBe(false);
    expect(journeeProductive({})).toBe(null);
    // Compteur inchangé : expliqué par la journée non complète
    expect(controlerFinDeJournee({ photo: PHOTO, compteurFin: 1000, journee: { reponse: "arret", motif: "Attente de chargement", empeche: true } }, jour())).toEqual([]);
    expect(controlerFinDeJournee({ photo: PHOTO, compteurFin: 1000, journee: { reponse: "oui" } }, jour())[0]).toMatch(/inchangé/);
  });
});
