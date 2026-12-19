import { describe, it, expect } from "vitest";
import { rapportMaintenance, rapportMensuelMaintenance, accesRapportMaintenance, dateMaintenance, momentMaintenance, indicateursDuSite,
  echeancesPapiers, messageRapportMaintenance, lignesExportMaintenance, joursAttendusMaintenance } from "./maintenance.js";

const MAINT = Date.parse("2026-12-19T19:00:00Z");
const h = (s) => Date.parse(s);
const base = () => ({
  date: "2026-12-19", moment: "soir", maintenant: MAINT, aujourdhui: "2026-12-19",
  flotte: [{ id: "AA-1", cle: "AA1", site: "Tongon" }, { id: "AA-2", cle: "AA2", site: "Tongon" }, { id: "BB-1", cle: "BB1", site: "PFO Soubré" }],
  parc: [{ cle: "AA1", immat: "AA-1", site: "Tongon", etat: "panne" }, { cle: "AA2", immat: "AA-2", site: "Tongon", etat: "operationnel" },
    { cle: "BB1", immat: "BB-1", site: "PFO Soubré", etat: "attente_piece", episode: { debut: h("2026-12-15T08:00:00Z") } }],
  immo: { liste: [{ immat: "AA-1", site: "Tongon", jours: 5, cause: "Moteur", sources: ["maintenance"] }, { immat: "BB-1", site: "PFO Soubré", jours: 1, cause: "Attente pièce", sources: ["maintenance"] }],
    aVerifier: [{ immat: "CC-9", site: "Tongon", depuis: "2026-12-01", dernierTravail: "2026-12-18", cause: "Panne", preuve: "Convoi" }] },
  entries: [
    { id: "p1", type: "panne", camion: "AA-1", site: "Tongon", ts: h("2026-12-14T08:00:00Z"), statut: "en_cours", description: "Moteur", ticket_numero: "PAN-2026-12-0001" },
    { id: "p2", type: "panne", camion: "AA-2", site: "Tongon", ts: h("2026-12-19T09:00:00Z"), statut: "en_cours", ot_intervenants: ["KONE"], description: "Frein", roule: true, roule_depuis: h("2026-12-19T09:00:00Z") },
    { id: "p3", type: "panne", camion: "AA-2", site: "Tongon", ts: h("2026-12-10T09:00:00Z"), closed_at: h("2026-12-19T10:00:00Z"), statut: "termine", diag_systeme: "x", diag_sous_systeme: "y", diag_symptome: "z" },
    { id: "p4", type: "panne", camion: "AA-2", site: "Tongon", ts: h("2026-12-05T09:00:00Z"), closed_at: h("2026-12-06T09:00:00Z"), statut: "termine" },
  ],
  demandes: [
    { id: "PDR-1", statut: "a_valider", etape: 2, immat: "AA-1", site: "Tongon", soumiseLe: h("2026-12-15T08:00:00Z"), lignes: [{ designation: "Filtre", qte: 2, pu: 5000 }] },
    { id: "PDR-2", statut: "approuvee", etape: 4, immat: "BB-1", site: "PFO Soubré", soumiseLe: h("2026-12-16T08:00:00Z"), lignes: [{ designation: "Pompe", qte: 1, pu: 100000 }] },
    { id: "PDR-3", statut: "commandee", immat: "AA-1", site: "Tongon", paiement: { at: h("2026-12-19T08:00:00Z") }, lignes: [{ designation: "Joint", qte: 3, pu: 2000 }] },
  ],
  reparations: [{ id: "r1", immat: "AA-2", site: "Tongon", statut: "contestee", chauffeur: { reponse: "non", motif: "Fuit encore" } }],
  blocages: [{ cle: "DD1", immat: "DD-1", site: "Tongon", actif: true, motif: "Freins" }],
  stock: [{ id: "s1", name: "Courroie", site: "Tongon", quantity: 0 }],
  pneus: [{ serial: "P1", location: "CAMION", immat: "AA-1", position: "E1G", sculpture: 2 }],
  plan: [{ engin: { id: "AA-1" }, statut: "retard", unite: "km", prochaine: { statut: "retard", reste: -500 } }],
  activites: [{ site: "Tongon", at: h("2026-12-19T10:00:00Z"), nature: "panne" }],
});

describe("Rapport de la Maintenance (v515)", () => {
  it("urgences, disponibilité, pièces, préventif, discipline, coûts", () => {
    const r = rapportMaintenance(base());
    const n = (k) => r.indicateurs[k].lignes.length;
    expect(n("sans_affectation")).toBe(1); // p1 sans intervenant
    expect(n("immo_48h")).toBe(1); // AA-1 5 jours
    expect(n("contestees")).toBe(1);
    expect(n("roulantes")).toBe(1);
    expect(n("hse_refus")).toBe(1);
    expect(n("a_mettre_a_jour")).toBe(1);
    expect(r.indicateurs.disponibilite.valeur).toBe("1 / 3");
    expect(n("declarees")).toBe(1); // p2 aujourd'hui
    expect(n("cloturees")).toBe(1); // p3
    expect(n("repetitives")).toBe(1); // AA-2 : 3 pannes en 30 jours
    expect(n("visa_technique")).toBe(1);
    expect(n("bloquees_circuit")).toBe(1); // PDR-2 approuvée non payée
    expect(n("payees_non_recues")).toBe(1);
    expect(n("attente_piece")).toBe(1);
    expect(n("ruptures")).toBe(1);
    expect(n("pneus_uses")).toBe(1);
    expect(n("vidanges_retard")).toBe(1);
    expect(r.indicateurs.sites_silencieux.lignes.map((l) => l.titre)).toEqual(["PFO Soubré"]);
    expect(n("diagnostics")).toBe(2);
    expect(r.totaux.coutJour).toBe(6000);
    expect(r.totaux.urgences).toBe(6);
    expect(r.points[0]).toMatch(/sans maintenancier/);
    expect(messageRapportMaintenance(r).titre).toMatch(/19 h/);
    expect(lignesExportMaintenance(r).length).toBeGreaterThan(20);
  });
  it("filtre par site", () => {
    const r = rapportMaintenance(base());
    const s = indicateursDuSite(r, "PFO Soubré");
    expect(s.disponibilite.valeur).toBe("0 / 1");
    expect(s.attente_piece.lignes.length).toBe(1);
    expect(s.sans_affectation.lignes.length).toBe(0);
  });
  it("journée du rapport et accès", () => {
    expect(dateMaintenance("matin", "2026-12-19")).toBe("2026-12-18");
    expect(dateMaintenance("soir", "2026-12-19")).toBe("2026-12-19");
    expect(momentMaintenance(7)).toBe("matin");
    expect(momentMaintenance(12)).toBe(null);
    expect(accesRapportMaintenance({ nom: "X", roleCaisse: "TECH" })).toBe(true);
    expect(accesRapportMaintenance({ nom: "KEVANE LOIC ISAAC BOUANDZI" }, ["BOUANDZI ISAAC LOIC KEVANE"])).toBe(true);
    expect(accesRapportMaintenance({ nom: "Autre", roleCaisse: "RAF" }, ["BOUANDZI ISAAC LOIC KEVANE"])).toBe(false);
  });
  it("papiers expirés ou à 30 jours", () => {
    const l = echeancesPapiers({ registre: [{ id: "ZZ-1" }], aujourdhui: "2026-12-19",
      entries: [{ type: "document_admin", doc_type: "vt", camion: "ZZ-1", date_expiration: "2026-12-01", ts: 1 }, { type: "document_admin", doc_type: "assurance", camion: "ZZ-1", date_expiration: "2027-06-01", ts: 1 }] });
    expect(l.length).toBe(1);
    expect(l[0].alerte).toBe(true);
  });
  it("rapport du mois à partir des rapports du jour", () => {
    const r1 = rapportMaintenance(base());
    const r0 = { ...rapportMaintenance({ ...base(), date: "2026-12-18", moment: "matin" }), rattrape: true };
    expect(joursAttendusMaintenance("2026-12", "2026-12-19").length).toBe(19);
    const m = rapportMensuelMaintenance({ mois: "2026-12", aujourdhui: "2026-12-19", rapports: [r1, r0] });
    expect(m.totaux.jours).toBe(2);
    expect(m.manquants.length).toBe(17);
    expect(m.totaux.pctDispoMoyen).toBeCloseTo(33.3, 1); // le rattrapé n'entre pas dans la moyenne
    expect(m.engins[0].immat).toBe("AA-2");
    expect(m.points.length).toBeGreaterThan(2);
  });
});
