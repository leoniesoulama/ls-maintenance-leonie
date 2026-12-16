import { describe, it, expect } from "vitest";
import { piecesManquantes, etatReclamation, messageRappelPieces, messageBlocagePieces, controlerDepotPointage, peutSansPermis } from "./pieces-pointage.js";

const chauffeur = { matricule: "LS-0010", nom: "KONE ADAMA", groupe: "chauffeurs" };
const admin = { matricule: "LS-0020", nom: "YAO AMA", groupe: "administratifs" };
const piece = (type, statut = "a_verifier", m = "LS-0010") => ({ type, statut, matricule: m });

describe("pièces réclamées au pointage", () => {
  it("CNI et permis manquants ; une pièce rejetée est de nouveau réclamée", () => {
    expect(piecesManquantes({ salarie: chauffeur, pieces: [] })).toEqual(["identite", "permis"]);
    expect(piecesManquantes({ salarie: chauffeur, pieces: [piece("identite"), piece("permis", "rejete")] })).toEqual(["permis"]);
    expect(piecesManquantes({ salarie: chauffeur, pieces: [piece("identite", "valide"), piece("permis")] })).toEqual([]);
    expect(piecesManquantes({ salarie: { ...chauffeur, statut: "sorti" }, pieces: [] })).toEqual([]);
  });
  it("« pas de permis » seulement hors chauffeurs et conducteurs d'engins", () => {
    expect(piecesManquantes({ salarie: { ...admin, sansPermis: { at: 1 } }, pieces: [piece("identite", "valide", "LS-0020")] })).toEqual([]);
    expect(piecesManquantes({ salarie: { ...chauffeur, sansPermis: { at: 1 } }, pieces: [] })).toEqual(["identite", "permis"]);
    expect(peutSansPermis(admin)).toBe(true);
    expect(peutSansPermis(chauffeur)).toBe(false);
    expect(controlerDepotPointage({ type: "permis", sansPermis: true }, chauffeur)).toMatch(/chauffeur/);
    expect(controlerDepotPointage({ type: "permis", sansPermis: true }, admin)).toBeNull();
  });
  it("rien avant le 17/12, rappel du 17 au 21, blocage à partir du 22/12", () => {
    expect(etatReclamation({ salarie: chauffeur, pieces: [], date: "2026-12-16" })).toBeNull();
    const j17 = etatReclamation({ salarie: chauffeur, pieces: [], date: "2026-12-17" });
    expect(j17.bloque).toBe(false);
    expect(j17.joursRestants).toBe(5);
    expect(messageRappelPieces(j17)).toMatch(/Il reste 5 jours : à partir du 22\/12\/2026/);
    expect(messageBlocagePieces(j17)).toBe("");
    expect(etatReclamation({ salarie: chauffeur, pieces: [], date: "2026-12-21" }).joursRestants).toBe(1);
    const j22 = etatReclamation({ salarie: chauffeur, pieces: [], date: "2026-12-22" });
    expect(j22.bloque).toBe(true);
    expect(messageBlocagePieces(j22)).toMatch(/Vous ne pouvez pas pointer : il manque dans le dossier RH CNI et permis de conduire/);
    expect(messageBlocagePieces(j22, { assiste: true })).toMatch(/KONE ADAMA ne peut pas être pointé/);
    expect(etatReclamation({ salarie: chauffeur, pieces: [piece("identite"), piece("permis")], date: "2026-12-22" })).toBeNull();
  });
  it("recto et verso obligatoires et différents", () => {
    expect(controlerDepotPointage({ type: "identite", recto: { path: "a" } }, chauffeur)).toMatch(/verso/);
    expect(controlerDepotPointage({ type: "identite", recto: { path: "a" }, verso: { path: "a" } }, chauffeur)).toMatch(/différentes/);
    expect(controlerDepotPointage({ type: "identite", recto: { path: "a" }, verso: { path: "b" } }, chauffeur)).toBeNull();
  });
});
