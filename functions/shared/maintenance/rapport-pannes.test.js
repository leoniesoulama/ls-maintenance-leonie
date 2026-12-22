import { describe, it, expect } from "vitest";
import { lignesRapportPannes, lignesUnePanne, etatPanne } from "./rapport-pannes.js";
import { sectionsDesLignes, texteWhatsApp } from "../export-lignes.js";

const J = 86400000;
const NOW = Date.UTC(2026, 11, 22, 10, 0);
const panne = {
  id: "p1", type: "panne", ticket_numero: "PAN-2026-12-0102", camion: "AA-696-EH01", site: "Tongon", ts: NOW - 3 * J,
  statut: "en_cours", description: "Panne annoncée au pointage du matin", chauffeur_nom: "CHAUFFEUR UN", origine: "pointage",
  declarant: { nom: "CHAUFFEUR UN" }, diag_systeme: "freinage", diag_symptome: "Freins faibles", ot_intervenants: ["MECANO DEUX"],
};
const fermee = { id: "p2", type: "panne", ot_numero: "OT-2026-0500", camion: "AA-1", site: "Gabiadji", ts: NOW - 10 * J, closed_at: NOW - 8 * J, statut: "termine",
  description: "Fuite", repare: { reparateurs: ["MECANO TROIS"], note: "Joint changé", at: NOW - 8 * J } };

describe("rapport des pannes", () => {
  it("état : immobilisé depuis N jours, ou fermée", () => {
    expect(etatPanne(panne, NOW).texte).toBe("Immobilisé depuis 3 j");
    expect(etatPanne(fermee, NOW).texte).toMatch(/^Fermée le 14\/12\/2026 10:00 \(2 j\)$/);
    expect(etatPanne({ ...panne, roule: true, roule_depuis: NOW - J }, NOW).texte).toMatch(/roule encore/);
  });
  it("le détail d'une panne : déclarant, chauffeur, maintenancier, constat, diagnostic", () => {
    const l = Object.fromEntries(lignesUnePanne(panne, NOW));
    expect(l["Chauffeur présent"]).toBe("CHAUFFEUR UN");
    expect(l["Déclarée par"]).toMatch(/chauffeur/);
    expect(l["Maintenancier"]).toMatch(/MECANO DEUX/);
    expect(l["Constat"]).toBe("Panne annoncée au pointage du matin");
    expect(l["Symptôme"]).toBe("Freins faibles");
  });
  it("PDF : en-tête, tableau récapitulatif, une rubrique par panne (ouvertes d'abord)", () => {
    const lignes = lignesRapportPannes([fermee, panne, { type: "vidange", camion: "X" }], { titre: "Pannes", maintenant: NOW });
    const s = sectionsDesLignes(lignes);
    expect(s.titre).toBe("Pannes");
    expect(s.sousTitre).toMatch(/2 panne\(s\) · 1 ouverte\(s\) · 1 camion\(s\) immobilisé\(s\)/);
    expect(s.sections[0].head[0]).toBe("N°");
    expect(s.sections[0].body.map((r) => r[0])).toEqual(["PAN-2026-12-0102", "OT-2026-0500"]);
    expect(s.sections.slice(1).map((x) => x.titre)).toEqual(["Panne PAN-2026-12-0102 — AA-696-EH01 — Tongon", "Panne OT-2026-0500 — AA-1 — Gabiadji"]);
    expect(s.sections[2].body.some((r) => r[0] === "Travaux réalisés" && r[1] === "Joint changé")).toBe(true);
  });
  it("message WhatsApp lisible", () => {
    const t = texteWhatsApp(lignesRapportPannes([panne], { titre: "Pannes en cours", maintenant: NOW }));
    expect(t).toMatch(/^\*Pannes en cours\*/);
    expect(t).toMatch(/\*Panne PAN-2026-12-0102 — AA-696-EH01 — Tongon\*/);
    expect(t).toMatch(/• Chauffeur présent · CHAUFFEUR UN/);
  });
});
