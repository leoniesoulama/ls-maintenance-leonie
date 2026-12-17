import { describe, it, expect } from "vitest";
import { CONFIG_DEFAUT, fusionnerConfig, circuitPour, peutValider, valider, niveauAttendu } from "./index.js";
import { confirmationOperationsExigee, CONFIRMATEUR_OPERATIONS } from "./circuit.js";
import { demandeDuLot } from "../rations/index.js";

// Rations de Tongon et de Fonondara : M. KAMARA JAMES IBRAHIM confirme avant le N1 (17/12/2026)
const cfg = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));
const NOW = 1_797_000_000_000;
const JAMES = { uid: "james", nom: CONFIRMATEUR_OPERATIONS, roles: ["OPS"] };
const N1 = { uid: "n1", nom: "TRAORE IBRAHIMA", roles: ["N1"] };
const SUPPORT = { uid: "s", nom: CONFIRMATEUR_OPERATIONS, roles: ["DG"], support: true };

describe("confirmation des rations de Tongon et Fonondara par le responsable des opérations", () => {
  it("seulement pour les rations de Tongon et de Fonondara/Boundiali", () => {
    expect(confirmationOperationsExigee("ration", ["Tongon"])).toBe(true);
    expect(confirmationOperationsExigee("ration", ["Fonondara/Boundiali"])).toBe(true);
    expect(confirmationOperationsExigee("ration", ["PFO Soubré"])).toBe(false);
    expect(confirmationOperationsExigee("ration", ["Tongon Machine"])).toBe(false);
    expect(confirmationOperationsExigee("transport", ["Tongon"])).toBe(false);
    const t = circuitPour("Opération", 50000, cfg, "ration", ["Tongon"]).etapes;
    expect(t[0].operations).toBe(true);
    expect(t.map((e) => e.niveau)).toEqual(["Resp. opérations", "N1", "RH", undefined, "SOULAMA"].map((x, i) => (i === 3 ? t[3].niveau : x)));
    expect(circuitPour("Opération", 50000, cfg, "ration", ["PFO Soubré"]).etapes[0].niveau).toBe("N1");
  });
  it("lot de rations du Pointage : James d'abord, puis le N1", () => {
    const lot = { id: "L1", num: "RAT-1", site: "Tongon", du: "2026-12-16", au: "2026-12-16",
      lignes: [{ date: "2026-12-16", nom: "KONE MOUSSA", poste: "Chauffeur", engin: "AA-609-JV01", montant: 5000, wave: "0700000000" }] };
    const d = { ...demandeDuLot(lot, { config: cfg, now: NOW, demandeur: { uid: "sup", nom: "ONDZIE" }, mode: "Mobile money (Wave)" }), id: "rat-L1" };
    expect(niveauAttendu(d)).toBe("Resp. opérations");
    expect(peutValider(d, N1, cfg)).toBe(false);
    expect(peutValider(d, SUPPORT, cfg)).toBe(false);
    expect(peutValider(d, JAMES, cfg)).toBe(true);
    const apres = valider(d, JAMES, cfg, { now: NOW });
    expect(niveauAttendu(apres)).toBe("N1");
    expect(peutValider(apres, N1, cfg)).toBe(true);
  });
});
