import { describe, it, expect } from "vitest";
import {
  nettoyerActivite, controlerActivite, nettoyerControle, controlerControle, alerteControle, resumeControles, faitsDuJour, ecartsRapport,
  controlerEnvoi, peutRedigerRapport, peutViserRapport, voitRapportHse, sitesAttendus, idRapportHse, messageDiffusion,
  appliquerPhotos, galeriePhotos, photosDuRapport, nettoyerPhotoRapport, THEMES_ACTIVITE, TYPES_ACTIVITE,
} from "./rapport-jour.js";

const FEUILLE = [{ path: "photos/hse/f1.jpg", url: "https://x/f1.jpg" }];
const ctl = (nom, o = {}) => ({ ...nettoyerControle({ nom, alcool: "negatif", fatigue: "tres_alerte", sommeil: "oui", ...o }), id: nom, pointe: true });

describe("Rapport journalier HSE", () => {
  it("activité : feuille de présence, participants et durée obligatoires pour une réunion ; photo hors dossier refusée", () => {
    const a = nettoyerActivite({ type: "reunion", theme: "Vitesse et stupéfiants", participants: "36", duree: 15, feuilles: [...FEUILLE, { path: "ailleurs/x.jpg", url: "u" }] });
    expect(a.feuilles).toHaveLength(1);
    expect(controlerActivite(a)).toBeNull();
    expect(controlerActivite({ ...a, feuilles: [] })).toMatch(/feuille de présence/);
    expect(controlerActivite({ ...a, participants: 0 })).toMatch(/participants/);
    expect(controlerActivite(nettoyerActivite({ type: "arrosage", theme: "Pistes du ROMPAD" }))).toBeNull();
    expect(controlerActivite(nettoyerActivite({ type: "autre", theme: "Divers" }))).toMatch(/décrivez/);
  });
  it("contrôle : tout est obligatoire, mesure exigée si positif ou fatigué, une seule fois par personne (ordre des mots)", () => {
    expect(controlerControle(nettoyerControle({ nom: "KONE ALI", alcool: "negatif", fatigue: "tres_alerte" }))).toMatch(/7 heures/);
    expect(controlerControle(nettoyerControle({ nom: "KONE ALI", alcool: "positif", fatigue: "alerte", sommeil: "oui" }))).toMatch(/mesure/);
    expect(controlerControle(ctl("KONE ALI"), [ctl("ALI KONE")])).toMatch(/déjà contrôlé/);
    expect(controlerControle(ctl("KONE ALI"), [{ ...ctl("ALI KONE"), annule: { motif: "erreur" } }])).toBeNull();
    expect(alerteControle(ctl("A", { alcool: "refus", note: "retiré" }))).toBe("urgent");
    expect(alerteControle(ctl("A", { sommeil: "non" }))).toBe("alerte");
    expect(alerteControle(ctl("A"))).toBeNull();
    expect(resumeControles([ctl("A"), ctl("B", { alcool: "positif", note: "retiré" }), { ...ctl("C"), annule: {} }])).toMatchObject({ total: 2, negatifs: 1, positifs: 1 });
  });
  it("faits du jour : les refus et les camions pointés sans fiche ne peuvent pas être omis ; écarts", () => {
    const f = faitsDuJour({
      site: "Tongon",
      pointages: [
        { cle: "a", nom: "KONE ALI", site: "Tongon", etat: "validee", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "AA-1" } },
        { cle: "b", nom: "TRAORE SEYDOU", site: "Tongon", etat: "declaree", situation: "en_fonction_camion", service: "nuit", details: { vehicule: "AA-2" } },
        { cle: "c", nom: "BAMBA", site: "Tongon", etat: "retournee", situation: "en_fonction_camion" },
        { cle: "d", nom: "AUTRE", site: "Fonondara/Boundiali", etat: "validee", situation: "repos" },
      ],
      fiches: [{ site: "Tongon", immat: "AA-1", statut: "acceptee" }, { site: "Tongon", immat: "3138LU01", statut: "refus_attente", resultat: "D", observations: "Bip de recul" }],
      vehicules: [{ site: "Tongon", immat: "AA-1", inspection: {}, sources: ["pointage"] }, { site: "Tongon", immat: "AA-2", inspection: null, sources: ["operations", "pointage"] },
        { site: "Tongon", immat: "AA-3", inspection: null, sources: ["operations"] }],
    });
    expect(f.personnes).toMatchObject({ pointes: 2, confirmes: 1, auTravail: 2, nuit: 2, avecCamion: 2 });
    expect(f.inspections).toMatchObject({ total: 2, acceptees: 1 });
    expect(f.inspections.refusees[0]).toMatchObject({ immat: "3138LU01", resultat: "D" });
    expect(f.sansFiche.filter((x) => x.pointe).map((x) => x.immat)).toEqual(["AA-2"]);
    const e = ecartsRapport({ controles: [ctl("ALI KONE"), { ...ctl("TOE YVES"), pointe: false }] }, f);
    expect(e.sansAlcootest.map((x) => x.nom)).toEqual(["TRAORE SEYDOU"]);
    expect(e.controlesNonPointes.map((x) => x.nom)).toEqual(["TOE YVES"]);
    expect(controlerEnvoi({ activites: [], controles: [ctl("A")] }, f)).toMatch(/sans fiche/);
    expect(controlerEnvoi({ activites: [], controles: [ctl("A")], explicationSansFiche: "Arrivé après mon passage" }, f)).toBeNull();
    expect(controlerEnvoi({ activites: [], controles: [] }, f)).toMatch(/au moins une activité/);
    expect(messageDiffusion({ faits: f, controles: [ctl("A")], activites: [] })).toMatch(/2 inspection\(s\) dont 1 refus/);
  });
  it("droits : rédaction HSE, visa par M. ANKRA (jamais le sien, Direction en suppléance), lecture élargie", () => {
    const hse = { uid: "h", nom: "BADJI OMAR", roleCaisse: "HSE" };
    const ankra = { uid: "y", nom: "ANKRA KOMET YVES EMMANUEL", roleCaisse: "SUP" };
    const dg = { uid: "dg", nom: "SOULAMA", roleCaisse: "DG" };
    expect(peutRedigerRapport(hse)).toBe(true);
    expect(peutRedigerRapport(ankra)).toBe(true);
    expect(peutRedigerRapport({ uid: "s", nom: "STONE", roleCaisse: "SUP" })).toBe(false);
    const envoye = { statut: "envoye", par: { uid: "h" } };
    expect(peutViserRapport(ankra, envoye)).toBe(true);
    expect(peutViserRapport(hse, envoye)).toBe(false);
    expect(peutViserRapport(ankra, { statut: "envoye", par: { uid: "y" } })).toBe(false);
    expect(peutViserRapport(dg, { statut: "envoye", par: { uid: "y" } })).toBe(true);
    expect(peutViserRapport(ankra, { statut: "brouillon", par: { uid: "h" } })).toBe(false);
    expect(voitRapportHse({ uid: "k", nom: "KAMARA" }, { responsables: [{ uid: "k" }] })).toBe(true);
    expect(voitRapportHse({ uid: "l", nom: "BOUANDZI ISAAC LOIC KEVANE", roleCaisse: null })).toBe(true);
    expect(voitRapportHse({ uid: "z", nom: "CHAUFFEUR" })).toBe(false);
  });
  it("sites attendus : un compte HSE pointé au travail sur un site, ni siège ni Hors site", () => {
    const s = sitesAttendus({ uidsHse: ["h"], pointages: [
      { uid: "h", nom: "BADJI OMAR", site: "Tongon", etat: "validee", situation: "en_fonction_sans_camion" },
      { uid: "h2", nom: "X", site: "Fonondara/Boundiali", etat: "validee", situation: "en_fonction_sans_camion" },
      { uid: "h", nom: "BADJI OMAR", site: "Siège LS", etat: "validee", situation: "en_fonction_sans_camion" },
    ] });
    expect(s).toEqual([{ site: "Tongon", auteurs: [{ uid: "h", nom: "BADJI OMAR" }] }]);
    expect(idRapportHse("2026-12-18", "Fonondara/Boundiali")).toBe("2026-12-18_FONONDARA_BOUNDIALI");
  });
  it("photos réutilisables : nettoyées, sans doublon, galerie filtrée (réseaux, site), photos des activités comprises", () => {
    expect(nettoyerPhotoRapport({ path: "x/a.jpg", url: "https://a" })).toBeNull();
    expect(nettoyerPhotoRapport({ path: "photos/hse/a.jpg", url: "https://a", categorie: "??" }).categorie).toBe("autre");
    let l = appliquerPhotos([], { ajouter: [{ path: "photos/hse/a.jpg", url: "https://a", reseaux: true }, { path: "photos/hse/a.jpg", url: "https://a" }] });
    expect(l).toHaveLength(1);
    l = appliquerPhotos(l, { modifier: { path: "photos/hse/a.jpg", legende: "  Équipe   au travail ", path2: 1 } });
    expect(l[0]).toMatchObject({ legende: "Équipe au travail", reseaux: true, url: "https://a" });
    const r = { date: "2026-12-20", site: "Tongon", photos: l, activites: [{ type: "causerie", theme: "Port des ÉPI", photos: [{ path: "photos/hse/b.jpg", url: "https://b" }] }] };
    expect(photosDuRapport(r).map((p) => p.categorie)).toEqual(["autre", "causerie"]);
    const g = galeriePhotos([r, { date: "2026-12-19", site: "Gabiadji", photos: [{ path: "photos/hse/c.jpg", url: "https://c", reseaux: true }] }], { reseaux: true });
    expect(g.map((p) => p.site)).toEqual(["Tongon", "Gabiadji"]);
    expect(galeriePhotos([r], { site: "Gabiadji" })).toHaveLength(0);
    expect(Object.keys(THEMES_ACTIVITE).sort()).toEqual(Object.keys(TYPES_ACTIVITE).sort());
  });
});

import { etapesJourneeHse } from "./rapport-jour.js";
describe("etapesJourneeHse", () => {
  it("rien saisi : activités et envoi à faire, le reste sans objet", () => {
    const e = etapesJourneeHse({});
    expect(e.map((x) => x.etat)).toEqual(["rien", "rien", "afaire", "afaire"]);
    expect(e[3].detail).toMatch(/21 h/);
  });
  it("camion sans fiche et chauffeur sans contrôle : à faire", () => {
    const e = etapesJourneeHse({
      faits: { sansFiche: [{ immat: "AA-1", pointe: true }], inspections: { total: 2 }, conducteurs: [{ nom: "KONE ALI", vehicule: "AA-1" }] },
      rapport: { controles: [{ nom: "TRAORE ISSA", alcool: "negatif" }], activites: [{ theme: "Quart d'heure" }], statut: "brouillon" },
      photos: [{ path: "x" }],
    });
    expect(e[0]).toMatchObject({ etat: "afaire", detail: "1 camion pointé sans fiche d'inspection" });
    expect(e[1].etat).toBe("afaire");
    expect(e[2]).toMatchObject({ etat: "fait", detail: "1 activité · 1 photo" });
  });
  it("tout fait et envoyé ; rapport retourné = à corriger", () => {
    const base = { faits: { inspections: { total: 3 }, conducteurs: [{ nom: "KONE ALI", vehicule: "AA-1" }] },
      rapport: { controles: [{ nom: "ALI KONE", alcool: "negatif" }], activites: [{}], statut: "envoye" } };
    expect(etapesJourneeHse(base).map((x) => x.etat)).toEqual(["fait", "fait", "fait", "fait"]);
    expect(etapesJourneeHse({ ...base, rapport: { ...base.rapport, statut: "retourne" } })[3].etat).toBe("corriger");
  });
});
