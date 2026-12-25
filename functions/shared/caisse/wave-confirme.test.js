// v582 : confirmation du numéro Wave par la personne elle-même (trois confirmations, puis plus de changement)
import { describe, it, expect } from "vitest";
import { confirmerWavePersonnel, debloquerWavePersonnel, wavesConfirmes, ecartsWavesConfirmes, retenirWave, corrigerWave, MESSAGE_WAVE_VERROUILLE } from "./waves.js";
import { modifierPersonneListe, validerPersonnel } from "./personnel.js";
import { annuaireWaves, appliquerWaves, avecWavesConnus } from "../rations/index.js";

const liste = () => [{ nom: "KONE AMADOU", categorie: "CONDUITE POIDS LOURDS", telephone: "0101010101" }, { nom: "DIALLO SEKOU", categorie: "CONDUITE POIDS LOURDS", wave: "0505050505" }];
const par = { uid: "u1", nom: "KONE AMADOU" };

describe("confirmation du numéro Wave", () => {
  it("exige trois confirmations, un numéro valable et une personne de la liste", () => {
    expect(() => confirmerWavePersonnel(liste(), "KONE AMADOU", "0707070707", { confirmations: 2, par })).toThrow(/trois fois/);
    expect(() => confirmerWavePersonnel(liste(), "KONE AMADOU", "12345", { confirmations: 3, par })).toThrow(/10 chiffres/);
    expect(() => confirmerWavePersonnel(liste(), "INCONNU X", "0707070707", { confirmations: 3, par })).toThrow(/liste du personnel/);
  });
  it("noms dans le désordre reconnus ; une fois confirmé, plus de changement", () => {
    const r = confirmerWavePersonnel(liste(), "AMADOU KONE", "0707070707", { confirmations: 3, par, now: 5 });
    const f = r.personnel.find((p) => p.nom === "KONE AMADOU");
    expect(f.wave).toBe("0707070707");
    expect(f.waveConfirme).toEqual({ at: 5, par });
    expect(() => confirmerWavePersonnel(r.personnel, "KONE AMADOU", "0808080808", { confirmations: 3, par })).toThrow(MESSAGE_WAVE_VERROUILLE);
    // la caisse ne peut plus le remplacer
    expect(retenirWave(r.personnel, "KONE AMADOU", "0909090909").verrouille).toBe(true);
    // les Paramètres non plus
    const m = modifierPersonneListe(r.personnel, "KONE AMADOU", { nom: "KONE AMADOU", categorie: "CONDUITE POIDS LOURDS", wave: "0909090909" });
    expect(m.personnel.find((p) => p.nom === "KONE AMADOU")).toMatchObject({ wave: "0707070707", waveConfirme: { at: 5 } });
    // la confirmation survit à la revérification de la liste
    expect(validerPersonnel(r.personnel).personnel.find((p) => p.nom === "KONE AMADOU").waveConfirme).toEqual({ at: 5, par });
  });
  it("un numéro déjà confirmé par une autre personne est refusé", () => {
    const r = confirmerWavePersonnel(liste(), "DIALLO SEKOU", "0505050505", { confirmations: 3, par });
    expect(() => confirmerWavePersonnel(r.personnel, "KONE AMADOU", "0505050505", { confirmations: 3, par })).toThrow(/déjà confirmé par DIALLO SEKOU/);
  });
  it("déblocage par la RAF ou la Direction avec un motif ; la personne reconfirme", () => {
    const r = confirmerWavePersonnel(liste(), "KONE AMADOU", "0707070707", { confirmations: 3, par });
    expect(() => debloquerWavePersonnel(r.personnel, "KONE AMADOU", { motif: "x", par })).toThrow(/motif|pourquoi/i);
    const d = debloquerWavePersonnel(r.personnel, "KONE AMADOU", { motif: "téléphone perdu", par: { uid: "raf", nom: "RAF" } });
    const f = d.personnel.find((p) => p.nom === "KONE AMADOU");
    expect(f.waveConfirme).toBeUndefined();
    expect(f.deblocagesWave[0]).toMatchObject({ motif: "téléphone perdu", avant: "0707070707" });
    expect(confirmerWavePersonnel(d.personnel, "KONE AMADOU", "0808080808", { confirmations: 3, par }).wave).toBe("0808080808");
  });
});

describe("le numéro confirmé passe avant tout", () => {
  const confirmee = () => confirmerWavePersonnel(liste(), "KONE AMADOU", "0707070707", { confirmations: 3, par }).personnel;
  it("lots de rations : le superviseur ne peut plus le changer", () => {
    const annuaire = annuaireWaves([{ lignes: [{ benef: "KONE AMADOU", wave: "0606060606" }], createdAt: 9 }], confirmee());
    const droits = [{ nom: "KONE AMADOU", wave: "" }, { nom: "DIALLO SEKOU", wave: "" }];
    expect(avecWavesConnus(droits, annuaire)[0]).toMatchObject({ wave: "0707070707", waveConfirme: true });
    const lignes = appliquerWaves(droits, { "AMADOU KONE": "0303030303", "DIALLO SEKOU": "0404040404" }, annuaire);
    expect(lignes.map((l) => l.wave)).toEqual(["0707070707", "0404040404"]);
  });
  it("demande de la Caisse : un autre numéro est signalé ; la correction ne peut aller que vers le numéro confirmé", () => {
    const c = wavesConfirmes(confirmee());
    const d = { statut: "valide", lignes: [{ benef: "KONE AMADOU", wave: "0606060606", montant: 5000 }, { benef: "DIALLO SEKOU", wave: "0505050505", montant: 5000 }] };
    expect(ecartsWavesConfirmes(d, c)).toEqual([expect.objectContaining({ nom: "KONE AMADOU", confirme: "0707070707" })]);
    expect(() => corrigerWave(d, { index: 0, wave: "0808080808", motif: "autre numéro", confirmes: c })).toThrow(/confirmé lui-même/);
    expect(corrigerWave(d, { index: 0, wave: "0707070707", motif: "numéro confirmé", confirmes: c }).lignes[0].wave).toBe("0707070707");
  });
});
