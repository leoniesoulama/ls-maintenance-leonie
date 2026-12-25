import { describe, it, expect } from "vitest";
import { validerPersonnel, modifierPersonneListe, ajouterPersonne, telephoneValide } from "./personnel.js";
import { wavesAvecTelephones } from "./lignes.js";
import { annuaireWaves, waveConnu } from "../rations/index.js";

const liste = [{ nom: "KONE YAYA", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS", site: "Tongon" }];

describe("téléphone d'un salarié (v420)", () => {
  it("garde le numéro en chiffres ; refuse un numéro faux", () => {
    expect(telephoneValide("07 07 00 00 01")).toBe(true);
    expect(telephoneValide("2250707000001")).toBe(true);
    expect(telephoneValide("0707")).toBe(false);
    const r = modifierPersonneListe(liste, "KONE YAYA", { ...liste[0], telephone: "07 07 00 00 01" });
    expect(r.erreurs).toEqual([]);
    expect(r.personnel[0].telephone).toBe("0707000001");
    expect(modifierPersonneListe(liste, "KONE YAYA", { ...liste[0], telephone: "0707" }).erreurs[0]).toMatch(/téléphone/);
    expect(validerPersonnel(liste).personnel[0].telephone).toBeUndefined();
  });
  it("ajout d'une personne avec son numéro", () => {
    const r = ajouterPersonne(liste, { nom: "SORO ALI", categorie: "MANUTENTION", telephone: "05-05-00-00-02" });
    expect(r.personnel.find((x) => x.nom === "SORO ALI").telephone).toBe("0505000002");
  });
  it("v580 : le numéro Wave retenu passe avant tout, puis le dernier payé ; le téléphone seulement à défaut", () => {
    const demandes = [{ createdAt: 1, lignes: [{ benef: "KONE YAYA", wave: "0101010101" }] }];
    // Téléphone de contact différent : le numéro déjà payé reste proposé
    const a = annuaireWaves(demandes, [{ nom: "YAYA KONE", telephone: "0707000001" }]);
    expect(waveConnu(a, "KONE YAYA")).toBe("0101010101");
    expect(wavesAvecTelephones(new Map([["KONE YAYA", "0101010101"]]), [{ nom: "KONE YAYA", telephone: "0707000001" }]).get("KONE YAYA")).toBe("0101010101");
    // Numéro Wave retenu dans la liste du personnel (mots dans un autre ordre) : il passe avant
    const a2 = annuaireWaves(demandes, [{ nom: "YAYA KONE", telephone: "0707000001", wave: "0505050505" }]);
    expect(waveConnu(a2, "KONE YAYA")).toBe("0505050505");
    expect(wavesAvecTelephones(new Map([["KONE YAYA", "0101010101"]]), [{ nom: "KONE YAYA", wave: "0505050505" }]).get("KONE YAYA")).toBe("0505050505");
    // Rien de payé ni retenu : le téléphone
    const a3 = annuaireWaves([], [{ nom: "KONE YAYA", telephone: "0707000001" }]);
    expect(waveConnu(a3, "KONE YAYA")).toBe("0707000001");
    expect(wavesAvecTelephones(new Map(), [{ nom: "KONE YAYA", telephone: "0707000001" }]).get("KONE YAYA")).toBe("0707000001");
  });
  it("la liste du personnel garde le numéro Wave, refuse un numéro faux", () => {
    const r = modifierPersonneListe(liste, "KONE YAYA", { ...liste[0], wave: "05 05 05 05 05" });
    expect(r.erreurs).toEqual([]);
    expect(r.personnel[0].wave).toBe("0505050505");
    expect(modifierPersonneListe(liste, "KONE YAYA", { ...liste[0], wave: "0505" }).erreurs[0]).toMatch(/Wave/);
  });
});
