import { describe, it, expect } from "vitest";
import { aPayer, lignesPaiement, blocPaiement, regrouperParNumero, totauxBloc, texteBloc, typePaiement, blocsParType, refusDansBloc, numeroBloc, sortieDemande, fichierWave, telephoneWave, COLONNES_WAVE } from "./bloc-paiement.js";

const W = "Mobile money (Wave)";
const ration = { id: "r", num: "LS-2612-002", statut: "valide", type: "ration", typeNom: "Ration", mode: W, site: "Tongon", montant: 10000, frais: 100, total: 10100,
  lignes: [{ lib: "12/12 · KONE ALI · Chauffeur", benef: "KONE ALI", wave: "07 07 00 00 01", mt: 5000 }, { lib: "12/12 · YAO PAUL · Chauffeur", benef: "YAO PAUL", wave: "0707000002", mt: 5000 }] };
const carburant = { id: "c", num: "LS-2612-001", statut: "valide", type: "carburant", typeNom: "Carburant", mode: "Espèces", objet: "Gasoil convoi", benef: "STATION TOTAL", montant: 80000, frais: 0, total: 80000 };
const groupe = { id: "g", num: "LS-2612-003", statut: "valide", type: "transport", typeNom: "Transport", mode: W, montant: 3000, frais: 30, total: 3030,
  groupe: [{ lib: "Tongon → Korhogo", nom: "KONE ALI", wave: "0707000001", montant: 3000 }] };

describe("bloc de paiement (14/12/2026)", () => {
  it("seules les demandes validées non payées ; une ligne par personne pour les rations et les groupes", () => {
    expect(aPayer({ ...carburant, paiement: { at: 1 } })).toBe(false);
    expect(aPayer({ ...carburant, statut: "attente" })).toBe(false);
    expect(aPayer({ ...carburant, site: "CML FICTIF ENTRAINEMENT" })).toBe(false);
    const r = lignesPaiement(ration);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ num: "LS-2612-002", nom: "KONE ALI", wave: "0707000001", montant: 5000 });
    expect(lignesPaiement(groupe)[0]).toMatchObject({ intitule: "Tongon → Korhogo", wave: "0707000001", montant: 3000 });
    expect(lignesPaiement(carburant)[0]).toMatchObject({ intitule: "Gasoil convoi", nom: "STATION TOTAL", montant: 80000 });
  });
  it("paiement partiel : une ligne, le reste à payer", () => {
    const l = lignesPaiement({ ...carburant, acomptes: [{ montant: 30000 }] });
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ montant: 50000, reste: true });
    expect(l[0].intitule).toMatch(/déjà payé 30 000 F/);
  });
  it("bloc rangé par n° de demande, frais à part ; un envoi par numéro", () => {
    const b = blocPaiement([ration, carburant, groupe, { ...carburant, id: "x", paiement: {} }]);
    expect(b.demandes.map((d) => d.num)).toEqual(["LS-2612-001", "LS-2612-002", "LS-2612-003"]);
    expect(b.lignes).toHaveLength(4);
    expect(b.frais).toBe(130);
    expect(totauxBloc(b.lignes, b.frais)).toMatchObject({ lignes: 4, montant: 93000, frais: 130, total: 93130, sansNumero: 0 });
    const g = regrouperParNumero(b.lignes);
    expect(g).toHaveLength(3);
    const kone = g.find((x) => x.wave === "0707000001");
    expect(kone).toMatchObject({ montant: 8000, nb: 2, num: "LS-2612-002, LS-2612-003", nomsDifferents: false });
    expect(totauxBloc(g).montant).toBe(93000);
  });
  it("même numéro pour deux noms signalé ; Wave sans numéro compté ; texte à coller", () => {
    const g = regrouperParNumero([{ num: "A", intitule: "x", nom: "KONE ALI", wave: "0101010101", montant: 1, mode: W }, { num: "B", intitule: "y", nom: "YAO PAUL", wave: "0101010101", montant: 2, mode: W }]);
    expect(g[0].nomsDifferents).toBe(true);
    expect(totauxBloc(g).nomsDifferents).toBe(1);
    expect(totauxBloc([{ montant: 5, mode: W, wave: "" }]).sansNumero).toBe(1);
    const t = texteBloc(lignesPaiement(ration));
    expect(t.split("\n")[0]).toMatch(/^N° demande\tIntitulé\tBénéficiaire\tN° Wave\tMontant/);
    expect(t.split("\n")[1]).toBe("LS-2612-002\t12/12 · KONE ALI · Chauffeur\tKONE ALI\t0707000001\t5000\tMobile money (Wave)\tTongon");
  });
  it("blocs par type de paiement : Wave d'abord, un type par bloc ; contrôle avant paiement", () => {
    expect(typePaiement("Mobile money (Wave)")).toBe("wave");
    expect(typePaiement("Espèces")).toBe("especes");
    expect(typePaiement("Chèque")).toBe("cheque");
    expect(typePaiement("Virement bancaire")).toBe("virement");
    const b = blocsParType([carburant, ration, groupe, { ...carburant, id: "y", num: "LS-2612-009", mode: "Chèque", total: 5000 }]);
    expect(b.map((x) => x.libelle)).toEqual(["Wave", "Espèces", "Chèque"]);
    expect(b[0].demandes.map((d) => d.id)).toEqual(["r", "g"]);
    expect(b[0].total).toBe(13130);
    expect(refusDansBloc(ration, "wave")).toBe("");
    expect(refusDansBloc(carburant, "wave")).toMatch(/pas dans ce bloc/);
    expect(refusDansBloc({ ...ration, paiement: { at: 1 } }, "wave")).toBe("Déjà payée.");
    expect(refusDansBloc({ ...ration, statut: "attente" }, "wave")).toMatch(/validée/);
    const nonFinie = { ...ration, circuit: [{ label: "N1", fait: { at: 1 } }, { label: "SOULAMA", finale: true }] };
    expect(aPayer(nonFinie)).toBe(false);
    expect(refusDansBloc(nonFinie, "wave")).toMatch(/tout le circuit/);
    expect(aPayer({ ...nonFinie, circuit: nonFinie.circuit.map((e) => ({ ...e, fait: { at: 1 } })) })).toBe(true);
    expect(sortieDemande({ ...carburant, acomptes: [{ montant: 30000 }] })).toBe(50000);
    expect(numeroBloc("2026-12", 7)).toBe("BP-2612-007");
  });
  it("fichier Wave (Bulk Pay) : colonnes du modèle, +225, XOF, référence = n° de demande ; sans numéro écarté", () => {
    expect(telephoneWave("07 07 00 00 01")).toBe("+2250707000001");
    expect(telephoneWave("2250707000001")).toBe("+2250707000001");
    expect(telephoneWave("123")).toBe("");
    const f = fichierWave([...lignesPaiement(ration), { nom: "SANS NUMERO", wave: "", montant: 5000, num: "LS-1", intitule: "x" }]);
    expect(f.lignes[0]).toEqual(COLONNES_WAVE);
    expect(f.lignes[1]).toEqual(["KONE ALI", "+2250707000001", 5000, "XOF", "12/12 · KONE ALI · Chauffeur", "", "LS-2612-002"]);
    expect(f.envois).toBe(2);
    expect(f.montant).toBe(10000);
    expect(f.ignores.map((l) => l.nom)).toEqual(["SANS NUMERO"]);
  });
});
