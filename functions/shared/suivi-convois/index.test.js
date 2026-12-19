import { describe, it, expect } from "vitest";
import {
  normPlaque, versMs, nettoyerMission, controlerMission, nettoyerEvenement, controlerEvenement, etatVehicule, tableauSuivi,
  correspondMission, contenuReleve, rapportMission, etapesOuvertes, differencesMission, nettoyerAlerte, controlerAlerte, peutSaisirSuivi, peutValiderSuivi,
} from "./index.js";

// Recette obligatoire : convoi de deux porte-chars ; le premier décharge deux engins à Tongon à 18 h 37,
// le second arrive à Niellé avec quatre engins et stationne la nuit sur consigne du HSE.
const mission = {
  id: "m1", ref: "SC-2612-001", statut: "en_cours", agent: { uid: "a1", nom: "AGENT SUIVI" },
  ...nettoyerMission({
    client: "Client minier", objet: "Transfert de six engins", depart: "Korhogo", departPrevu: "2026-12-19T06:00", chefConvoi: "CHEF CONVOI", telChef: "0700000000",
    agent: { uid: "a1", nom: "AGENT SUIVI" },
    vehicules: [
      { id: "v1", plaque: "AA-111-PC01", remorque: "RM-001", chauffeur: "CHAUFFEUR UN", etapes: [{ id: "e1", destination: "Tongon", items: [{ id: "i1", designation: "Pelle", quantite: 1 }, { id: "i2", designation: "Chargeuse", quantite: 1 }] }] },
      { id: "v2", plaque: "AA 222 PC 02", remorque: "RM-002", chauffeur: "CHAUFFEUR DEUX", etapes: [{ id: "e2", destination: "Niellé", items: [{ id: "i3", designation: "Niveleuse", quantite: 4, unite: "engin(s)" }] }] },
    ],
  }),
};
const evt = (id, x, saisiLe) => ({ id, mission: "m1", ...nettoyerEvenement({ mission: "m1", ...x }), saisiLe: saisiLe ?? versMs(x.at) });
const soir = [
  evt("d1", { vehicule: "v1", etape: "e1", type: "depart", at: "2026-12-19T06:10", lieu: "Korhogo", source: "chef_convoi" }),
  evt("d2", { vehicule: "v2", etape: "e2", type: "depart", at: "2026-12-19T06:12", lieu: "Korhogo", source: "chef_convoi" }),
  evt("s1", { vehicule: "v1", etape: "e1", type: "entree_site", at: "2026-12-19T15:20", lieu: "Tongon, portail principal", source: "camera" }),
  // Déchargement confirmé pour 18 h 37, saisi à 19 h
  evt("f1", { vehicule: "v1", etape: "e1", type: "dechargement", at: "2026-12-19T18:37", lieu: "Tongon", source: "superviseur", livres: [{ item: "i1", quantite: 1 }, { item: "i2", quantite: 1 }] }, versMs("2026-12-19T19:00")),
  evt("s2", { vehicule: "v2", etape: "e2", type: "entree_site", at: "2026-12-19T19:30", lieu: "Niellé, entrée du chantier", source: "chef_convoi" }),
  evt("n2", { vehicule: "v2", etape: "e2", type: "stationnement", aDestination: true, at: "2026-12-19T19:45", lieu: "Niellé, parking du chantier", source: "hse",
    motif: "Déchargement de nuit interdit", consignePar: "HSE du site", consigne: "Stationner sur le parking, déchargement demain matin", prochainPoint: "2026-12-20T07:00" }),
];
const SOIR = versMs("2026-12-19T21:00");

describe("Suivi des convois — référentiels", () => {
  it("plaque saisie avec ou sans espaces ni tirets", () => {
    expect(normPlaque("aa 222-pc 02")).toBe("AA222PC02");
    expect(correspondMission(mission, "aa222pc02")).toBe(true);
    expect(correspondMission(mission, "RM 001")).toBe(true);
    expect(correspondMission(mission, "niellé")).toBe(true);
    expect(correspondMission(mission, "SC-2612")).toBe(true);
    expect(correspondMission(mission, "ZZ999")).toBe(false);
  });
  it("heure d'Abidjan lue telle quelle", () => {
    expect(new Date(versMs("2026-12-19T18:37")).toISOString()).toBe("2026-12-19T18:37:00.000Z");
  });
  it("mission complète au lancement ; un véhicule n'est ajouté qu'une fois", () => {
    expect(controlerMission(mission)).toEqual([]);
    const double = nettoyerMission({ ...mission, vehicules: [...mission.vehicules, { ...mission.vehicules[0], id: "v3" }] });
    expect(controlerMission({ ...mission, ...double }).some((x) => /une seule fois/.test(x))).toBe(true);
    expect(controlerMission(nettoyerMission({})).length).toBeGreaterThan(4);
  });
  it("droits : l'agent désigné saisit, le coordinateur valide", () => {
    const cfg = { agentsSuivi: [{ uid: "a1" }], coordinateurs: [{ uid: "c1" }] };
    expect(peutSaisirSuivi({ uid: "a1" }, cfg)).toBe(true);
    expect(peutValiderSuivi({ uid: "a1" }, cfg)).toBe(false);
    expect(peutValiderSuivi({ uid: "c1" }, cfg)).toBe(true);
    expect(peutSaisirSuivi({ uid: "x" }, cfg)).toBe(false);
  });
});

describe("Suivi des convois — recette des deux porte-chars", () => {
  it("le soir : un convoi en cours, un véhicule en attente de déchargement (Niellé)", () => {
    const t = tableauSuivi({ missions: [mission], evenements: soir, alertes: [] }, SOIR);
    expect(t.enCours).toHaveLength(1);
    expect(t.attente.map((v) => v.plaque)).toEqual(["AA 222 PC 02"]);
    const v2 = t.vehicules.find((v) => v.id === "v2");
    expect(v2.statut).toBe("attente");
    expect(v2.position.lieu).toBe("Niellé, parking du chantier");
    expect(v2.consigne.consignePar).toBe("HSE du site");
    expect(new Date(v2.prochainPoint).toISOString()).toBe("2026-12-20T07:00:00.000Z");
    expect(v2.pointEchu).toBe(false);
    const v1 = t.vehicules.find((v) => v.id === "v1");
    expect(v1.statut).toBe("decharge");
    expect(v1.attenteDechargement).toBe(false);
  });
  it("le déchargement saisi à 19 h garde l'heure réelle 18 h 37 et l'heure de saisie", () => {
    const v1 = etatVehicule(mission.vehicules[0], soir, SOIR);
    expect(new Date(v1.etapes[0].finDechargement.at).toISOString()).toBe("2026-12-19T18:37:00.000Z");
    expect(new Date(v1.etapes[0].finDechargement.saisiLe).toISOString()).toBe("2026-12-19T19:00:00.000Z");
  });
  it("rapport intermédiaire : deux engins déchargés à Tongon, quatre en attente à Niellé, chacun à sa plaque", () => {
    const r = rapportMission(mission, { evenements: soir }, SOIR);
    expect(r.intermediaire).toBe(true);
    const tongon = r.bilan.find((b) => b.destination === "Tongon");
    const niele = r.bilan.find((b) => b.destination === "Niellé");
    expect(tongon.livre).toBe("1 Pelle, 1 Chargeuse");
    expect(niele.livre).toBe("Rien");
    expect(niele.attendu).toBe("4 Niveleuse");
    expect(r.ouvertes.map((o) => `${o.plaque}|${o.destination}`)).toEqual(["AA-111-PC01|Tongon", "AA 222 PC 02|Niellé"]);
    expect(r.detail[0].etapes[0].finDechargement).toBe(versMs("2026-12-19T18:37"));
    expect(r.detail[1].etapes[0].reste).toBe("4 Niveleuse");
  });
  it("relève : l'agent entrant retrouve la plaque de Niellé, le lieu, la consigne HSE et le prochain point", () => {
    const c = contenuReleve({ missions: [mission], evenements: soir, alertes: [] }, SOIR);
    const v2 = c.vehicules.find((v) => v.plaque === "AA 222 PC 02");
    expect(v2.lieu).toBe("Niellé, parking du chantier");
    expect(v2.consigne).toMatch(/consigne de HSE du site/);
    expect(v2.prochainPoint).toBe(versMs("2026-12-20T07:00"));
    expect(c.actions.some((a) => /AA 222 PC 02 : déchargement à saisir à Niellé/.test(a))).toBe(true);
  });
  it("le lendemain à 7 h 30 sans nouvelle : point de suivi échu", () => {
    const t = tableauSuivi({ missions: [mission], evenements: soir, alertes: [] }, versMs("2026-12-20T07:30"));
    expect(t.points).toHaveLength(1);
    expect(t.points[0].vehicule.plaque).toBe("AA 222 PC 02");
  });
  it("le lendemain : déchargement et réceptions, puis rapport final et clôture possible", () => {
    const lendemain = [...soir,
      evt("f2", { vehicule: "v2", etape: "e2", type: "dechargement", at: "2026-12-20T08:15", lieu: "Niellé", source: "chef_convoi", livres: [{ item: "i3", quantite: 4 }] }),
      evt("r2", { vehicule: "v2", etape: "e2", type: "reception", at: "2026-12-20T08:40", lieu: "Niellé", source: "chef_convoi", receptionnaire: "M. RECEPTION", bonNumero: "BL-77" }),
      evt("r1", { vehicule: "v1", etape: "e1", type: "reception", at: "2026-12-19T18:50", lieu: "Tongon", source: "superviseur", receptionnaire: "Magasin Tongon" }),
    ];
    const t = tableauSuivi({ missions: [mission], evenements: lendemain, alertes: [] }, versMs("2026-12-20T09:00"));
    expect(t.attente).toHaveLength(0);
    expect(t.points).toHaveLength(0);
    expect(etapesOuvertes(mission, lendemain)).toEqual([]);
    const r = rapportMission({ ...mission, statut: "cloturee", cloture: { at: versMs("2026-12-20T09:00") } }, { evenements: lendemain }, versMs("2026-12-20T09:00"));
    expect(r.intermediaire).toBe(false);
    expect(r.bilan.find((b) => b.destination === "Niellé").livre).toBe("4 Niveleuse");
    expect(r.detail[1].etapes[0].receptionnaire).toBe("M. RECEPTION");
    expect(r.detail[1].etapes[0].bon).toBe("BL-77");
  });
});

describe("Suivi des convois — contrôles", () => {
  it("stationnement de nuit : lieu, motif, consigne et prochain point exigés", () => {
    const e = nettoyerEvenement({ mission: "m1", vehicule: "v2", etape: "e2", type: "stationnement", at: "2026-12-19T19:45", lieu: "", source: "hse" });
    const ko = controlerEvenement(e, { mission, evenements: soir, maintenant: SOIR });
    expect(ko).toEqual(expect.arrayContaining(["Le lieu exact", "Le motif", "La personne qui a donné la consigne", "La date et l'heure du prochain point"]));
  });
  it("déchargement partiel : le solde reste visible ; jamais plus que prévu", () => {
    const partiel = [...soir, evt("p", { vehicule: "v2", etape: "e2", type: "dechargement", at: "2026-12-20T08:00", lieu: "Niellé", source: "chef_convoi", livres: [{ item: "i3", quantite: 3 }] })];
    const v2 = etatVehicule(mission.vehicules[1], partiel, versMs("2026-12-20T08:10"));
    expect(v2.enCours.statut).toBe("partielle");
    expect(v2.enCours.reste).toBe(1);
    expect(v2.attenteDechargement).toBe(true);
    const trop = nettoyerEvenement({ mission: "m1", vehicule: "v2", etape: "e2", type: "dechargement", at: "2026-12-20T08:20", lieu: "Niellé", source: "chef_convoi", livres: [{ item: "i3", quantite: 2 }] });
    expect(controlerEvenement(trop, { mission, evenements: partiel, maintenant: versMs("2026-12-20T09:00") }).some((x) => /5 déchargé/.test(x))).toBe(true);
  });
  it("heure du fait jamais dans le futur ; réception sans réceptionnaire refusée", () => {
    const futur = nettoyerEvenement({ mission: "m1", vehicule: "v1", etape: "e1", type: "passage", at: "2026-12-19T23:00", lieu: "Carrefour", source: "gps" });
    expect(controlerEvenement(futur, { mission, maintenant: SOIR })).toContain("L'heure du fait ne peut pas être dans le futur");
    const rec = nettoyerEvenement({ mission: "m1", vehicule: "v1", etape: "e1", type: "reception", at: "2026-12-19T18:50", lieu: "Tongon", source: "superviseur" });
    expect(controlerEvenement(rec, { mission, maintenant: SOIR })).toContain("Le nom du réceptionnaire");
  });
  it("perte de signal : dernière position confirmée gardée", () => {
    const perte = [...soir.slice(0, 2), evt("ps", { vehicule: "v2", etape: "e2", type: "perte_signal", at: "2026-12-19T10:00", source: "gps" })];
    const v2 = etatVehicule(mission.vehicules[1], perte, SOIR);
    expect(v2.perteSignal).toBe(true);
    expect(v2.position.lieu).toBe("Korhogo");
  });
  it("alerte : motif, détection, personne prévenue, responsable et échéance", () => {
    expect(controlerAlerte(nettoyerAlerte({}), { maintenant: SOIR }).length).toBe(5);
    const a = nettoyerAlerte({ motif: "Panne", detecteeLe: "2026-12-19T12:00", prevenu: "Maintenance", responsable: "Chef de convoi", echeance: "2026-12-19T13:00" });
    expect(controlerAlerte(a, { maintenant: SOIR })).toEqual([]);
    const t = tableauSuivi({ missions: [mission], evenements: soir, alertes: [{ id: "al1", mission: "m1", plaque: "AA-111-PC01", statut: "ouverte", ...a }] }, SOIR);
    expect(t.alertes).toHaveLength(1);
    expect(t.points.some((p) => p.sorte === "alerte")).toBe(true);
  });
  it("mission lancée : changer une plaque est un changement sensible (motif exigé)", () => {
    const apres = nettoyerMission({ ...mission, vehicules: mission.vehicules.map((v) => (v.id === "v1" ? { ...v, plaque: "AA-999-PC01" } : v)) });
    const diff = differencesMission(nettoyerMission(mission), apres);
    expect(diff.some((d) => d.sensible && /plaque/.test(d.champ))).toBe(true);
  });
});
