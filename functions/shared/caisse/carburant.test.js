import { describe, it, expect } from "vitest";
import { controlerReleves, relevesConnus, nettoyerReleves, vehiculesCarburant, incoherence, MESSAGE_CERTIFIER } from "./carburant.js";
import { creerDemande } from "./transitions.js";
import { fusionnerConfig } from "./config.js";

const photo = { url: "https://firebasestorage.googleapis.com/c", path: "photos/caisse/c.jpg" };
const base = (o = {}) => ({
  type: "carburant", camions: ["1791LR01"], certifieCompteur: true,
  releves: [{ engin: "1791LR01", valeur: 1500, unite: "km", photo, enDirect: true }], ...o,
});
const controle = (v, connus = {}, jour = "2026-12-15") => {
  const out = { ok: [], ko: [], warn: [] };
  controlerReleves(v, connus, jour, { ok: (m) => out.ok.push(m), ko: (m) => out.ko.push(m), warn: (m) => out.warn.push(m) });
  return out;
};

describe("Carburant : compteur et photo du compteur (15/12/2026)", () => {
  it("camion obligatoire, puis compteur, photo prise dans l'application et certification", () => {
    expect(controle(base({ camions: [] })).ko[0]).toMatch(/choisir le camion/);
    expect(controle(base({ releves: [] })).ko.join(" ")).toMatch(/kilométrage du compteur à saisir/);
    expect(controle(base({ releves: [] })).ko.join(" ")).toMatch(/photo du compteur obligatoire/);
    expect(controle(base({ releves: [{ engin: "1791LR01", valeur: 1500, photo, enDirect: false }] })).ko.join(" ")).toMatch(/pas de galerie/);
    expect(controle(base({ certifieCompteur: false })).ko).toContain(MESSAGE_CERTIFIER);
    const bon = controle(base());
    expect(bon.ko).toEqual([]);
    expect(bon.warn.join(" ")).toMatch(/convocation à la Direction/);
  });
  it("compteur hors service (16/12/2026) : pas de kilométrage, photo prise dans l'application toujours exigée", () => {
    const hs = (o = {}) => base({ releves: [{ engin: "1791LR01", horsService: true, valeur: 999, photo, enDirect: true, ...o }] });
    const r = controle(hs(), { "1791LR01": { valeur: 5000, unite: "km", date: "2026-12-14" } });
    expect(r.ko).toEqual([]);
    expect(r.warn.join(" ")).toMatch(/Compteur hors service/);
    expect(controle(hs({ photo: null })).ko.join(" ")).toMatch(/photo du véhicule obligatoire/);
    expect(controle(hs({ enDirect: false })).ko.join(" ")).toMatch(/pas de galerie/);
    const n = nettoyerReleves([{ engin: "1791LR01", horsService: true, valeur: 999, photo, enDirect: true }], ["1791LR01"]);
    expect(n[0]).toMatchObject({ horsService: true, valeur: null });
    // un relevé hors service n'est jamais repris comme dernier relevé connu
    expect(relevesConnus({ demandes: [{ type: "carburant", statut: "valide", date: "2026-12-16", releves: n }] })).toEqual({});
  });
  it("un relevé par véhicule ; compteur horaire pour un engin", () => {
    const v = base({ camions: ["1791LR01", "AA-123-BB01"], releves: [
      { engin: "1791LR01", valeur: 1500, unite: "km", photo, enDirect: true },
      { engin: "AA123BB01", valeur: 320, unite: "h", photo, enDirect: true },
    ] });
    expect(vehiculesCarburant(v)).toEqual(["1791LR01", "AA-123-BB01"]);
    expect(controle(v).ko).toEqual([]);
    expect(controle(base({ camions: ["1791LR01", "AA-123-BB01"] })).ko.join(" ")).toMatch(/AA-123-BB01 : kilométrage/);
  });
  it("cohérence : jamais sous le dernier relevé, et pas plus que ce que le véhicule peut rouler", () => {
    const connus = { "1791LR01": { valeur: 1400, unite: "km", date: "2026-12-14", source: "Pointage" } };
    expect(controle(base(), connus).ko).toEqual([]);
    expect(controle(base(), connus).ok.join(" ")).toMatch(/\+100 km depuis le 14\/12\/2026/);
    const bas = controle(base({ releves: [{ engin: "1791LR01", valeur: 1300, photo, enDirect: true }] }), connus);
    expect(bas.ko.join(" ")).toMatch(/inférieur au dernier relevé connu \(1[\s ]400 km le 14\/12\/2026, Pointage\)/);
    expect(bas.ko.join(" ")).toMatch(/convocation à la Direction/);
    const saut = controle(base({ releves: [{ engin: "1791LR01", valeur: 9999, photo, enDirect: true }] }), connus);
    expect(saut.ko.join(" ")).toMatch(/n'est pas possible/);
    expect(saut.ko.join(" ")).not.toMatch(/ration/);
    // autre unité : pas de comparaison
    expect(incoherence({ engin: "X", valeur: 5, unite: "h" }, { valeur: 1000, unite: "km" }, "2026-12-15")).toBeNull();
  });
  it("derniers relevés connus : pointage et demandes de carburant, le plus récent", () => {
    const connus = relevesConnus({
      compteurs: [{ vehicule: "1791 LR 01", valeur: 1400, unite: "km", date: "2026-12-14" }],
      demandes: [
        { id: "a", num: "LS-2612-001", type: "carburant", date: "2026-12-15", statut: "attente", releves: [{ engin: "1791LR01", valeur: 1450, unite: "km" }] },
        { id: "b", num: "LS-2612-002", type: "carburant", date: "2026-12-15", statut: "refuse", releves: [{ engin: "1791LR01", valeur: 9000, unite: "km" }] },
        { id: "c", num: "LS-2612-003", type: "ration", date: "2026-12-15", releves: [{ engin: "1791LR01", valeur: 9000 }] },
      ],
    });
    expect(connus["1791LR01"]).toEqual({ valeur: 1450, unite: "km", date: "2026-12-15", source: "Demande LS-2612-001" });
    expect(relevesConnus({ demandes: [{ id: "a", type: "carburant", date: "2026-12-15", releves: [{ engin: "1791LR01", valeur: 1450 }] }], saufId: "a" })).toEqual({});
  });
  it("la demande garde le relevé, la photo et le dernier relevé connu", () => {
    const r = nettoyerReleves([{ engin: "1791LR01", valeur: "1 500,5", unite: "km", photo, enDirect: true }], ["1791LR01"],
      { "1791LR01": { valeur: 1400, unite: "km", date: "2026-12-14", source: "Pointage" } });
    expect(r).toEqual([{ engin: "1791LR01", valeur: 1500.5, unite: "km", photo: { url: photo.url, path: photo.path }, enDirect: true,
      precedent: { valeur: 1400, unite: "km", date: "2026-12-14", source: "Pointage" } }]);
  });
  it("creerDemande refuse un kilométrage incohérent et garde les relevés", () => {
    const cfg = fusionnerConfig(null);
    const v = {
      ...base(), service: "Administration", sites: ["Tongon"], site: "Tongon", date: "2026-12-15", objet: "Gasoil camion convoi",
      lignes: [{ lib: "Gasoil", mt: 20000 }], benef: "KOUASSI JEAN", fournisseur: "Total", mode: "Espèces",
      executant: "c", executantNom: "Caisse", demandeurNom: "Nom sup",
    };
    const u = { uid: "sup", nom: "Nom sup", roles: ["SUP"] };
    const ctx = { now: Date.parse("2026-12-15T10:00:00Z"), num: "LS-2612-010", photos: [] };
    const d = creerDemande(v, u, cfg, { ...ctx, relevesConnus: { "1791LR01": { valeur: 1400, unite: "km", date: "2026-12-14", source: "Pointage" } } });
    expect(d.releves[0]).toMatchObject({ engin: "1791LR01", valeur: 1500, enDirect: true, precedent: { valeur: 1400 } });
    expect(d.certifieCompteur).toBe(true);
    expect(() => creerDemande(v, u, cfg, { ...ctx, relevesConnus: { "1791LR01": { valeur: 1600, unite: "km", date: "2026-12-14" } } }))
      .toThrow(/inférieur au dernier relevé/);
  });
});
