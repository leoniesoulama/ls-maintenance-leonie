import { describe, it, expect } from "vitest";
import { controlerDateDepart, nettoyerRotation, controlerRotation, validerLigne, validerGlobal, doitEntrerEnCaisse, estExpiree,
  dateEntreeCaisse, transportTropTot, demandeDepuisRotation, commeDemande } from "./rotations-preparees.js";

const AUJ = "2026-12-25";
const base = () => nettoyerRotation({ sens: "remontee", site: "Tongon", dateDepart: "2027-01-02", lignes: [
  { nom: "KONE ALI", trajet: "Abidjan → Tongon", wave: "0700000001", montant: "15 000" },
  { nom: "BAMBA SEYDOU", trajet: "Abidjan → Tongon", wave: "0700000002", montant: 15000 },
] });
const par = { uid: "s1", nom: "SUPERVISEUR" };

describe("rotations préparées à l'avance (25/12/2026)", () => {
  it("départ du lendemain à 14 jours seulement", () => {
    expect(controlerDateDepart("2026-12-25", AUJ)).toMatch(/au plus tôt demain/);
    expect(controlerDateDepart("2026-12-26", AUJ)).toBe("");
    expect(controlerDateDepart("2027-01-08", AUJ)).toBe("");
    expect(controlerDateDepart("2027-01-09", AUJ)).toMatch(/14 jours/);
  });

  it("contrôle chaque ligne (nom, trajet, Wave, montant)", () => {
    const r = nettoyerRotation({ sens: "repos", site: "Tongon", dateDepart: "2026-12-30", lignes: [{ nom: "A B", trajet: "x", wave: "12", montant: 0 }] });
    const pb = controlerRotation(r, AUJ).join(" ");
    expect(pb).toMatch(/Ligne 1 \(A B\) : le trajet, le numéro Wave \(10 chiffres\), le montant/);
    expect(controlerRotation(base(), AUJ)).toEqual([]);
    expect(base().lignes[0].montant).toBe(15000);
  });

  it("validation détaillée ligne par ligne, puis validation globale", () => {
    let r = { ...base(), statut: "a_valider", histo: [] };
    expect(() => validerGlobal(r, { par, at: 1, aujourdhui: AUJ })).toThrow(/chaque ligne \(0 sur 2\)/);
    r = validerLigne(r, 0, true, { par, at: 1 });
    expect(() => validerGlobal(r, { par, at: 1, aujourdhui: AUJ })).toThrow(/1 sur 2/);
    r = validerLigne(r, 1, true, { par, at: 2 });
    const g = validerGlobal(r, { par, at: 3, aujourdhui: AUJ });
    expect(g.statut).toBe("validee");
    expect(g.entree).toBe("2027-01-01");
    expect(() => validerLigne(g, 0, false, { par, at: 4 })).toThrow(/plus à valider/);
  });

  it("entre dans la Caisse la veille du départ (24 heures avant), pas avant", () => {
    const r = { ...base(), statut: "validee" };
    expect(dateEntreeCaisse(r.dateDepart)).toBe("2027-01-01");
    expect(doitEntrerEnCaisse(r, "2026-12-31")).toBe(false);
    expect(doitEntrerEnCaisse(r, "2027-01-01")).toBe(true);
    expect(doitEntrerEnCaisse(r, "2027-01-02")).toBe(true);
    expect(doitEntrerEnCaisse({ ...r, statut: "a_valider" }, "2027-01-01")).toBe(false);
    expect(estExpiree({ ...r, statut: "a_valider" }, "2027-01-03")).toBe(true);
  });

  it("pas de paiement d'un transport à plus de 24 heures du départ", () => {
    expect(transportTropTot({ type: "transport", date: "2026-12-27" }, AUJ)).toBe(true);
    expect(transportTropTot({ type: "transport", date: "2026-12-26" }, AUJ)).toBe(false);
    expect(transportTropTot({ type: "ration", date: "2027-01-01" }, AUJ)).toBe(false);
  });

  it("devient une demande de transport de la Caisse, une ligne par personne", () => {
    const v = demandeDepuisRotation({ ...base(), par, at: Date.parse("2026-12-25T08:00:00Z") }, { executant: { uid: "c1", nom: "CAISSE" } });
    expect(v.type).toBe("transport");
    expect(v.date).toBe("2027-01-02");
    expect(v.groupe).toHaveLength(2);
    expect(v.groupe.every((p) => p.sens === "remontee")).toBe(true);
    expect(v.executant).toBe("c1");
    expect(commeDemande({ ...base(), statut: "validee", par }).preparee).toBe(true);
  });
});

import { aPrevenir, messagePrevu, messageAnnule, lignesListeRotation, cleNomRotation } from "./rotations-preparees.js";
import { prochaineMontee } from "../espaces.js";

describe("rotation : prévenir les personnes et liste pour WhatsApp (v641)", () => {
  const rot = { id: "R1", sens: "remontee", site: "Tongon", dateDepart: "2027-01-03", statut: "validee", par: { nom: "ONDZIE STONE" },
    lignes: [{ nom: "KONE Ali", trajet: "Abidjan → Tongon", wave: "0102030405", montant: 15000 }, { nom: "Traore Moussa", trajet: "Korhogo → Tongon", wave: "0506070809", montant: 5000 }] };
  it("nom reconnu quel que soit l'ordre des mots et les accents", () => {
    expect(cleNomRotation("Koné Ali")).toBe(cleNomRotation("ALI KONE"));
  });
  it("première validation : tout le monde est nouveau", () => {
    const x = aPrevenir(rot, []);
    expect(x.nouveaux.map((n) => n.nom)).toEqual(["KONE Ali", "Traore Moussa"]);
    expect(x.retires).toEqual([]);
  });
  it("revalidation : personne retirée, personne gardée, date changée = prévenue à nouveau", () => {
    const prevenus = [
      { cle: cleNomRotation("ALI KONE"), nom: "ALI KONE", uid: "u1", date: "2027-01-03", sens: "remontee", site: "Tongon", ok: true },
      { cle: cleNomRotation("YAO PAUL"), nom: "YAO PAUL", uid: "u3", date: "2027-01-03", sens: "remontee", site: "Tongon", ok: true },
    ];
    const x = aPrevenir(rot, prevenus);
    expect(x.gardes.map((p) => p.uid)).toEqual(["u1"]);
    expect(x.nouveaux.map((n) => n.nom)).toEqual(["Traore Moussa"]);
    expect(x.retires.map((p) => p.uid)).toEqual(["u3"]);
    expect(aPrevenir({ ...rot, dateDepart: "2027-01-04" }, prevenus).nouveaux).toHaveLength(2);
  });
  it("une personne sans compte est retentée à la validation suivante", () => {
    const prevenus = [{ cle: cleNomRotation("KONE Ali"), nom: "KONE Ali", uid: null, date: "2027-01-03", sens: "remontee", site: "Tongon", ok: false }];
    expect(aPrevenir(rot, prevenus).nouveaux.map((n) => n.nom)).toContain("KONE Ali");
  });
  it("messages : ne pas faire de demande, annulation avec motif", () => {
    expect(messagePrevu(rot, rot.lignes[0]).corps).toMatch(/Ne faites pas de demande de transport/);
    expect(messagePrevu(rot).titre).toMatch(/03\/01\/2027/);
    expect(messageAnnule(rot, "client arrêté").corps).toMatch(/annulée : client arrêté/);
  });
  it("liste à envoyer : ni numéro Wave ni montant", () => {
    const l = lignesListeRotation(rot);
    const texte = JSON.stringify(l);
    expect(texte).not.toMatch(/0102030405|15000/);
    expect(l[0][0]).toMatch(/Rotation du 03\/01\/2027 — Départ sur site — Tongon/);
    expect(l.at(-1)).toEqual([2, "Traore Moussa", "Korhogo → Tongon"]);
  });
  it("prochaine montée : la rotation validée donne la date, pas une rotation à valider", () => {
    const m = prochaineMontee({ nom: "ALI KONE", aujourdhui: "2027-01-01", rotations: [rot] });
    expect(m).toMatchObject({ statut: "confirmee", date: "2027-01-03", site: "Tongon", source: "rotation" });
    expect(prochaineMontee({ nom: "ALI KONE", aujourdhui: "2027-01-01", rotations: [{ ...rot, statut: "a_valider" }] }).source).not.toBe("rotation");
  });
});
