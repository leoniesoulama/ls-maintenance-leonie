import { describe, it, expect } from "vitest";
import { indexEncadrement, encadrementParmi, estEncadrementNom, sansEncadrement, MESSAGE_ENCADREMENT_REPARATEUR } from "./reparateurs-autorises.js";
import { correctionsEncadrement } from "../../reparateurs-encadrement.js";

const personnel = [
  { nom: "KOUADIO ALAIN", poste: "SUPERVISEUR", categorie: "DIRECTION DE SITE" },
  { nom: "YAO PAUL", poste: "SUPERVISEUR MAINTENANCE", categorie: "MAINTENANCE" },
  { nom: "BAMBA JEAN", poste: "MECANICIEN", categorie: "MAINTENANCE" },
  { nom: "KONE ALI", poste: "ELECTRICIEN", categorie: "MAINTENANCE" },
];
const cfgOps = { coordinateurs: [{ uid: "c", nom: "DIARRA LUC" }], superviseurs: [{ uid: "s", nom: "TOURE ANNE", sites: [] }] };

describe("un superviseur ne se déclare jamais maintenancier", () => {
  const index = indexEncadrement({ personnel, comptes: [{ nom: "ZADI MARC", poste: "RESPONSABLE DES OPERATIONS" }], cfgOps });
  it("reconnaît l'encadrement (poste, Opérations, comptes), mots dans le désordre", () => {
    expect(estEncadrementNom("ALAIN KOUADIO", index)).toBe(true);
    expect(estEncadrementNom("YAO PAUL (Superviseur maintenance)", index)).toBe(true);
    expect(estEncadrementNom("DIARRA LUC", index)).toBe(true);
    expect(estEncadrementNom("TOURE ANNE", index)).toBe(true);
    expect(estEncadrementNom("ZADI MARC", index)).toBe(true);
    expect(estEncadrementNom("BAMBA JEAN", index)).toBe(false);
  });
  it("liste les refusés et garde les mécaniciens", () => {
    expect(encadrementParmi(["BAMBA JEAN", "YAO PAUL", "PAUL YAO"], index)).toEqual(["YAO PAUL"]);
    expect(sansEncadrement(["BAMBA JEAN", "KOUADIO ALAIN", "KONE ALI"], index)).toEqual(["BAMBA JEAN", "KONE ALI"]);
    expect(MESSAGE_ENCADREMENT_REPARATEUR(["YAO PAUL"])).toMatch(/ne peut pas être déclaré maintenancier/);
  });
  it("retire d'une saisie seulement les noms ajoutés par cette écriture", () => {
    const c = correctionsEncadrement({ ot_intervenants: ["KOUADIO ALAIN"] }, { ot_intervenants: ["KOUADIO ALAIN", "YAO PAUL", "BAMBA JEAN"], intervenant_pneu: "TOURE ANNE" }, index);
    expect(c.maj.ot_intervenants).toEqual(["KOUADIO ALAIN", "BAMBA JEAN"]);
    expect(c.maj.intervenant_pneu).toBe(null);
    expect(c.retires.map((r) => r.nom)).toEqual(["YAO PAUL", "TOURE ANNE"]);
    expect(correctionsEncadrement(null, { ot_intervenants: ["BAMBA JEAN"] }, index)).toBe(null);
    expect(correctionsEncadrement(null, { repare: { reparateurs: ["DIARRA LUC", "KONE ALI"] } }, index).maj["repare.reparateurs"]).toEqual(["KONE ALI"]);
  });
});
