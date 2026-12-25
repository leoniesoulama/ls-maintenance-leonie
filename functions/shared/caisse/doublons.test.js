import { describe, it, expect } from "vitest";
import { occurrences, memeDemande, doublonsPersonnes, texteDoublons, ouEnEst, chezQui, clePersonne } from "./doublons.js";

const transport = (nom, date, sens = "remontee", extra = {}) => ({ type: "transport", date, groupe: [{ nom, sens, wave: "0700000001", montant: 10000 }], statut: "attente", ...extra });
const ration = (lignes, extra = {}) => ({ type: "ration", date: "2026-12-25", lignes, statut: "attente", ...extra });

describe("une personne, une demande (25/12/2026)", () => {
  it("reconnaît la personne quel que soit l'ordre des mots", () => {
    expect(clePersonne("Koné Ali")).toBe(clePersonne("ALI KONE"));
  });

  it("même transport, même jour, même sens : doublon ; autre sens ou autre jour : non", () => {
    const v = transport("KONE ALI", "2026-12-26");
    const autres = [{ ...transport("ALI KONE", "2026-12-26"), num: "LS-2612-900", circuit: [{ niveau: "N1", nom: "TRAORE X" }], etape: 0 }];
    const l = doublonsPersonnes(v, autres);
    expect(l).toHaveLength(1);
    expect(l[0].num).toBe("LS-2612-900");
    expect(l[0].ou).toMatch(/en attente de validation chez TRAORE X \(responsable des opérations\)/);
    expect(doublonsPersonnes(transport("KONE ALI", "2026-12-26", "repos"), autres)).toHaveLength(0);
    expect(doublonsPersonnes(transport("KONE ALI", "2026-12-27"), autres)).toHaveLength(0);
  });

  it("ration de jour et ration de nuit le même jour : permis ; deux fois de jour : refusé", () => {
    const v = ration([{ benef: "KONE ALI", date: "2026-12-25" }, { benef: "KONE ALI", date: "2026-12-25", service: "nuit" }]);
    expect(doublonsPersonnes(v, [])).toHaveLength(0);
    const w = ration([{ benef: "KONE ALI", date: "2026-12-25" }, { benef: "ALI KONE", date: "2026-12-25" }]);
    const l = doublonsPersonnes(w, []);
    expect(l).toHaveLength(1);
    expect(l[0].interne).toBe(true);
    expect(texteDoublons(l)).toMatch(/figure deux fois/);
  });

  it("une demande refusée, annulée ou d'entraînement ne compte pas", () => {
    const v = ration([{ benef: "KONE ALI", date: "2026-12-25" }]);
    for (const extra of [{ statut: "refuse" }, { statut: "annule" }, { entrainement: true }]) {
      expect(doublonsPersonnes(v, [ration([{ benef: "KONE ALI", date: "2026-12-25" }], { num: "X", ...extra })])).toHaveLength(0);
    }
  });

  it("la demande qu'on modifie ne compte pas contre elle-même", () => {
    const v = ration([{ benef: "KONE ALI", date: "2026-12-25" }]);
    expect(doublonsPersonnes(v, [{ ...v, id: "d1", num: "LS-1" }], { id: "d1" })).toHaveLength(0);
  });

  it("avance encore en cours : refusée quel que soit le jour ; payée : de nouveau possible", () => {
    const v = { type: "avance", date: "2026-12-25", groupe: [{ nom: "KONE ALI", wave: "0700000001", montant: 20000 }] };
    const enCours = { type: "avance", date: "2026-12-01", groupe: [{ nom: "KONE ALI" }], statut: "valide", num: "LS-2612-100", paiement: null };
    expect(doublonsPersonnes(v, [enCours])[0].ou).toMatch(/attend seulement le paiement/);
    expect(doublonsPersonnes(v, [{ ...enCours, paiement: { at: 1 } }])).toHaveLength(0);
  });

  it("dit où en est la demande : Direction, Direction financière, payée", () => {
    expect(chezQui({ finale: true, role: "DG" }, () => "M. ou Mme SOULAMA")).toBe("à la Direction (M. ou Mme SOULAMA)");
    expect(chezQui({ niveau: "RAF", role: "RAF" }, () => "TANO A")).toBe("chez TANO A (Direction financière)");
    expect(ouEnEst({ paiement: { at: Date.parse("2026-12-24T10:00:00Z") } })).toBe("déjà payée le 24/12/2026");
    expect(ouEnEst({ preparee: true, entree: "2026-12-29" })).toMatch(/entrera dans la Caisse le 29\/12\/2026/);
  });

  it("le message dit que la demande sera exécutée très bientôt", () => {
    const t = texteDoublons([{ nom: "KONE ALI", type: "transport", sens: "remontee", date: "2026-12-26", num: "LS-1", ou: "en attente de validation à la Direction" }]);
    expect(t).toMatch(/KONE ALI a déjà une demande de transport \(Départ sur site\) pour le 26\/12\/2026 : LS-1/);
    expect(t).toMatch(/exécutée très bientôt/);
  });

  it("occurrences : frais de route par ligne, transport par personne", () => {
    expect(occurrences({ type: "route", date: "2026-12-25", lignes: [{ benef: "A B", date: "2026-12-24" }] })[0].date).toBe("2026-12-24");
    expect(occurrences({ type: "carburant", lignes: [{ benef: "A" }] })).toHaveLength(0);
    expect(memeDemande({ type: "transport", cle: "A", date: "d", sens: "", sous: "", service: "jour" }, { type: "transport", cle: "A", date: "d", sens: "repos", sous: "", service: "jour" })).toBe(true);
  });
});
