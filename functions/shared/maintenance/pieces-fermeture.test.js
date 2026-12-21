import { describe, it, expect } from "vitest";
import { nettoyerPiecesFermeture, controlerPiecesFermeture, textePiecesFermeture, lignesProposees, resteLigneDemande, recuNonPose, MESSAGE_PIECES_QUESTION } from "./pieces-fermeture.js";
import { monter } from "./pieces.js";
import { resteAPoser, lignesDepuisDemande } from "./suivi-pieces.js";

const filtre = { source: "demande", pdr: "PDR-2026-000040", index: 0, designation: "Filtre à gasoil", qte: 2 };

describe("Pièces à la fermeture d'une panne", () => {
  it("la question est obligatoire ; « Non » suffit", () => {
    expect(controlerPiecesFermeture({})).toBe(MESSAGE_PIECES_QUESTION);
    expect(controlerPiecesFermeture({ achat: false })).toBeNull();
    expect(nettoyerPiecesFermeture({ achat: false, pieces: [filtre] }).pieces).toEqual([]);
  });

  it("« Oui » : au moins une pièce, et ce que devient la nouvelle", () => {
    expect(controlerPiecesFermeture({ achat: true, pieces: [] })).toMatch(/Ajoutez la pièce/);
    expect(controlerPiecesFermeture({ achat: true, pieces: [filtre] })).toMatch(/qu'en est-il de la nouvelle pièce/);
  });

  it("une pièce posée exige le devenir de l'ancienne (première pose comprise)", () => {
    expect(controlerPiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "posee" }] })).toMatch(/ancienne pièce/);
    expect(controlerPiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "posee", ancienne: "rebut" }] })).toBeNull();
    expect(controlerPiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "posee", ancienne: "sans_objet" }] })).toBeNull();
    // remise en stock : pas de question sur l'ancienne
    expect(controlerPiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "stock", ancienne: "rebut" }] })).toBeNull();
    expect(nettoyerPiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "stock", ancienne: "rebut" }] }).pieces[0].ancienne).toBe("");
  });

  it("« pas encore posée » seulement si la réparation n'est pas complète", () => {
    const v = { achat: true, pieces: [{ ...filtre, nouvelle: "attente" }] };
    expect(controlerPiecesFermeture(v, { complete: true })).toMatch(/pas complète/);
    expect(controlerPiecesFermeture(v, { complete: false })).toBeNull();
  });

  it("une pièce prise dans le stock est forcément posée", () => {
    const v = nettoyerPiecesFermeture({ achat: true, pieces: [{ source: "stock", designation: "Courroie", qte: 1, nouvelle: "stock", ancienne: "conservee" }] });
    expect(v.pieces[0].nouvelle).toBe("posee");
    expect(controlerPiecesFermeture(v)).toBeNull();
  });

  it("jamais plus que ce qui reste sur la ligne de la demande, et seulement une demande de la panne", () => {
    const disponibles = { "PDR-2026-000040#0": 2 };
    const deux = { ...filtre, nouvelle: "posee", ancienne: "rebut" };
    expect(controlerPiecesFermeture({ achat: true, pieces: [deux] }, { disponibles })).toBeNull();
    expect(controlerPiecesFermeture({ achat: true, pieces: [deux, { ...filtre, qte: 1, nouvelle: "stock" }] }, { disponibles })).toMatch(/il n'en reste que 2/);
    expect(controlerPiecesFermeture({ achat: true, pieces: [{ ...deux, pdr: "PDR-2026-000099" }] }, { disponibles })).toMatch(/pas dans une demande d'achat de cette panne/);
  });

  it("texte de la fermeture", () => {
    expect(textePiecesFermeture({ achat: false })).toBe("Aucune pièce achetée ni changée");
    expect(textePiecesFermeture({ achat: true, pieces: [{ ...filtre, nouvelle: "posee", ancienne: "rebut" }, { designation: "Courroie", qte: 1, nouvelle: "stock" }] }))
      .toBe("2 × Filtre à gasoil : posée sur le camion (ancienne pièce : mise au rebut) ; 1 × Courroie : remise en stock du site (pas utilisée)");
  });

  it("lignes proposées : ce qui reste à poser ou à ranger, sans les pneus", () => {
    const d = { id: "PDR-2026-000040", statut: "recue", lignes: [
      { designation: "Filtre à gasoil", qte: 3, recue: 3, montee: 1 },
      { designation: "Courroie", qte: 1, recue: 1, montee: 1 },
      { designation: "Pneu 315/80 R22.5", famille: "pneus", qte: 2, recue: 2, montee: 0 },
      { designation: "Alternateur", qte: 1, recue: 0, montee: 0, remisEnStock: 0 },
    ] };
    const l = lignesProposees([d]);
    expect(l.map((x) => [x.designation, x.reste, x.recuNonPose])).toEqual([["Filtre à gasoil", 2, 2], ["Alternateur", 1, 0]]);
    expect(resteLigneDemande({ qte: 3, montee: 1, remisEnStock: 2 })).toBe(0);
    expect(recuNonPose({ recue: 3, montee: 1, remisEnStock: 1 })).toBe(1);
  });

  it("une ligne rangée en stock compte comme terminée pour la demande et le suivi", () => {
    const d = { immat: "AA-1", statut: "recue", lignes: [{ qte: 2, recue: 2, montee: 0, remisEnStock: 1 }] };
    const n = monter(d, { index: 0, qte: 1, technicien: "MECANO FICTIF", at: 1, par: { nom: "x" } });
    expect(n.statut).toBe("montee");
    const s = { lignes: [{ index: 0, qte: 2, recue: 0, montee: 0 }] };
    const l = lignesDepuisDemande(s, { lignes: [{ recue: 2, montee: 0, remisEnStock: 2 }] })[0];
    expect(resteAPoser(l)).toBe(0);
  });
});
