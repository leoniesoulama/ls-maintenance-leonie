import { describe, it, expect } from "vitest";
import {
  suiviDepuisDemande, prendre, acheter, deposer, arriver, confirmerRemise, poser, pasPose, actionsPossibles, questionsDuJour, enRetard, aPoser, libelleSuivi, pourStock,
} from "./suivi-pieces.js";

const photo = { path: "photos/suivi/a.jpg", url: "https://firebasestorage.googleapis.com/x" };
const coursier = { uid: "c1", nom: "DJAKI KOFFI" };
const sup = { uid: "s1", nom: "STONE" };
const meca = { uid: "m1", nom: "SAMBLE MOHAMED" };
const demande = (x = {}) => ({ id: "PDR-2026-000040", site: "Tongon", immat: "AA-721-FZ01", demandeur: { uid: "d1", nom: "LANDRY" },
  lignes: [{ designation: "Filtre à huile", qte: 2, unite: "pièce", recue: 0, montee: 0 }], ...x });
const T0 = Date.UTC(2026, 11, 20, 8);

describe("suivi des pièces : circuit complet", () => {
  it("achat, gare, arrivée, remise, pose avec photos", () => {
    let s = suiviDepuisDemande(demande(), T0);
    expect(s.statut).toBe("a_acheter");
    expect(questionsDuJour(s)[0]).toEqual({ a: "coursiers", sorte: "acheter" });
    s = prendre(s, coursier, T0);
    s = acheter(s, { note: "Chez CFAO" }, coursier, T0 + 1);
    expect(s.statut).toBe("achetee");
    expect(() => deposer(s, { compagnie: "UTB", colis: "123" }, coursier)).toThrow(/photo du reçu/);
    s = deposer(s, { compagnie: "UTB", colis: "123", photoRecu: photo, frais: 3000 }, coursier, T0 + 2);
    expect(s.statut).toBe("en_route");
    expect(s.envois[0]).toMatchObject({ compagnie: "UTB", colis: "123", frais: 3000, destination: "Tongon" });
    expect(actionsPossibles(s, sup, { site: true })).toContain("arriver");
    expect(() => arriver(s, { etat: "bon", photo }, sup)).toThrow(/personne du site/);
    const r = arriver(s, { etat: "bon", photo, remiseA: { nom: meca.nom, uid: meca.uid } }, sup, T0 + 3);
    expect(r.reception).toEqual([{ index: 0, conforme: 2, nonConforme: 0, motif: "En bon état et complète" }]);
    s = r.suivi;
    expect(s.statut).toBe("remise");
    expect(actionsPossibles(s, meca, {})).toEqual(["confirmer", "poser", "pas_pose"]);
    expect(questionsDuJour(s)).toEqual([{ a: "recepteur", sorte: "pose" }]);
    s = confirmerRemise(s, meca, T0 + 4);
    expect(() => poser(s, { lignes: [{ index: 0, qte: 2, remplace: true }] }, meca)).toThrow(/pièce abîmée/);
    expect(() => poser(s, { lignes: [{ index: 0, qte: 2 }] }, meca)).toThrow(/remplace-t-elle/);
    const p = poser(s, { lignes: [{ index: 0, qte: 2, remplace: true, photoAncienne: photo, photoNouvelle: photo, ancienne: "rebut" }] }, meca, T0 + 5);
    expect(p.montages[0]).toMatchObject({ index: 0, qte: 2, remplace: true, ancienne: "rebut" });
    expect(p.suivi.statut).toBe("posee");
    expect(p.suivi.ouvert).toBe(false);
    expect(questionsDuJour(p.suivi)).toEqual([]);
  });
  it("achat sur place : directement « arrivée ? »", () => {
    const s = acheter(suiviDepuisDemande(demande(), T0), { surPlace: true }, sup, T0);
    expect(s.statut).toBe("en_route");
    expect(questionsDuJour(s)[0].sorte).toBe("arrivee");
  });
  it("alerte au-delà de 3 jours sans arrivée", () => {
    const s = deposer(suiviDepuisDemande(demande(), T0), { compagnie: "UTB", colis: "9", photoRecu: photo }, coursier, T0);
    expect(enRetard(s, T0 + 2 * 86400000)).toBe(false);
    expect(enRetard(s, T0 + 3 * 86400000)).toBe(true);
  });
});

describe("problèmes à l'arrivée et pose", () => {
  const enRoute = () => deposer(suiviDepuisDemande(demande(), T0), { compagnie: "UTB", colis: "9", photoRecu: photo }, coursier, T0);
  it("mauvaise pièce : rien reçu de bon, problème, nouvel envoi possible", () => {
    expect(() => arriver(enRoute(), { etat: "mauvaise", photo }, sup)).toThrow(/Expliquer/);
    const r = arriver(enRoute(), { etat: "mauvaise", photo, note: "Filtre à gasoil", lignes: [{ index: 0, bonne: 0 }] }, sup, T0 + 1);
    expect(r.reception[0]).toMatchObject({ conforme: 0, nonConforme: 2 });
    expect(r.suivi.statut).toBe("probleme");
    expect(questionsDuJour(r.suivi)[0].sorte).toBe("probleme");
    expect(actionsPossibles(r.suivi, coursier, { coursier: true })).toContain("deposer");
    const n = deposer(r.suivi, { compagnie: "UTB", colis: "10", photoRecu: photo }, coursier, T0 + 2);
    expect(n.statut).toBe("en_route");
    expect(n.envois).toHaveLength(2);
  });
  it("incomplète : la partie arrivée se pose, le reste reste attendu", () => {
    const r = arriver(enRoute(), { etat: "incomplet", photo, note: "Une seule", lignes: [{ index: 0, bonne: 1 }], remiseA: { nom: "SAMBLE", uid: "m1" } }, sup, T0 + 1);
    expect(r.reception[0]).toMatchObject({ conforme: 1, nonConforme: 0 });
    expect(aPoser(r.suivi)).toHaveLength(1);
    const p = poser(r.suivi, { lignes: [{ index: 0, qte: 1, remplace: false }] }, meca, T0 + 2);
    expect(p.suivi.statut).toBe("remise");
    expect(p.suivi.ouvert).toBe(true);
  });
  it("pas encore posée : raison obligatoire, la question revient", () => {
    const r = arriver(enRoute(), { etat: "bon", photo, remiseA: { nom: "SAMBLE", uid: "m1" } }, sup, T0 + 1).suivi;
    expect(() => pasPose(r, { raison: "autre" }, meca)).toThrow(/Préciser/);
    const s = pasPose(r, { raison: "camion_absent" }, meca, T0 + 2);
    expect(s.nonPoses).toHaveLength(1);
    expect(questionsDuJour(s)[0].sorte).toBe("pose");
  });
  it("pièce pour le stock : en stock à l'arrivée, pas de question de pose", () => {
    const d = demande({ motifSansTicket: { code: "stock" } });
    expect(pourStock(d)).toBe(true);
    const s = deposer(suiviDepuisDemande(d, T0), { compagnie: "UTB", colis: "9", photoRecu: photo }, coursier, T0);
    const r = arriver(s, { etat: "bon", photo, remiseA: { nom: "MAGASINIER" } }, sup, T0 + 1);
    expect(r.suivi.statut).toBe("en_stock");
    expect(libelleSuivi(r.suivi)).toBe("2 × Filtre à huile (stock) (Tongon)");
  });
});
