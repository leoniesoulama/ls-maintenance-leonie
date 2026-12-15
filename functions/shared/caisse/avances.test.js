import { describe, it, expect } from "vitest";
import { plafondAvance, textePlafondAvance, ajouterMois, ancienneteInsuffisante, texteAnciennete, anniversaire, dateEmbauche } from "./avances.js";

const NOW = Date.parse("2026-12-15T10:00:00Z");
const av = (o) => ({ type: "avance", statut: "attente", groupe: [{ nom: "KOUAME YAO", montant: 30000 }], ...o });
const payee = (o) => av({ statut: "paye", paiement: { at: NOW - 86400000 }, ...o });

describe("avance sur salaire : plafond de 100 000 F (avances payées)", () => {
  it("accepte tant que le cumul payé + la demande reste sous le plafond", () => {
    const autres = [payee({ id: "a", createdAt: Date.parse("2026-11-20T09:00:00Z"), groupe: [{ nom: "YAO KOUAME", montant: 40000 }] })];
    expect(plafondAvance(av({}), autres, NOW)).toEqual([]);
  });
  it("bloque une demande qui ferait dépasser le plafond et indique le reste possible", () => {
    const autres = [payee({ id: "a", createdAt: Date.parse("2026-11-20T09:00:00Z"), groupe: [{ nom: "YAO KOUAME", montant: 80000 }] })];
    const r = plafondAvance(av({}), autres, NOW);
    expect(r).toEqual([expect.objectContaining({ nom: "KOUAME YAO", cumul: 80000, reste: 20000 })]);
    expect(textePlafondAvance(r)).toMatch(/il reste 20 000 F/);
  });
  it("plafond atteint : bloqué 3 mois à compter de la demande qui l'a atteint", () => {
    const autres = [
      payee({ id: "a", num: "LS-2610-001", createdAt: Date.parse("2026-10-01T09:00:00Z"), groupe: [{ nom: "KOUAME YAO", montant: 60000 }] }),
      payee({ id: "b", num: "LS-2611-002", createdAt: Date.parse("2026-11-05T09:00:00Z"), groupe: [{ nom: "KOUAME YAO", montant: 40000 }] }),
    ];
    const r = plafondAvance(av({ groupe: [{ nom: "KOUAME YAO", montant: 1000 }] }), autres, NOW);
    expect(r[0]).toEqual(expect.objectContaining({ num: "LS-2611-002" }));
    expect(textePlafondAvance(r)).toMatch(/à partir du 05\/02\/2027/);
  });
  it("ne compte que les avances payées, des 3 derniers mois, de la même personne", () => {
    const autres = [
      av({ id: "a", createdAt: NOW - 86400000, groupe: [{ nom: "KOUAME YAO", montant: 99000 }] }), // pas payée
      payee({ id: "b", statut: "annule", createdAt: NOW - 86400000, groupe: [{ nom: "KOUAME YAO", montant: 99000 }] }),
      payee({ id: "c", createdAt: Date.parse("2026-09-01T09:00:00Z"), groupe: [{ nom: "KOUAME YAO", montant: 99000 }] }), // plus de 3 mois
      payee({ id: "d", createdAt: NOW - 86400000, groupe: [{ nom: "TRAORE ALI", montant: 99000 }] }),
    ];
    expect(plafondAvance(av({}), autres, NOW)).toEqual([]);
    expect(plafondAvance({ type: "pret", groupe: [{ nom: "KOUAME YAO", montant: 500000 }] }, autres, NOW)).toEqual([]);
  });
  it("fin de mois : 30/11 + 3 mois = 28/02", () => {
    expect(new Date(ajouterMois(Date.parse("2026-11-30T08:00:00Z"))).toISOString().slice(0, 10)).toBe("2027-02-28");
  });
});

describe("prêt : un an d'ancienneté (dossier RH)", () => {
  const salaries = [
    { nom: "KOUAME YAO", dateEntree: "2025-12-16" },
    { nom: "TRAORE ALI", contrat: { debut: "2024-03-01" } },
    { nom: "BAMBA ISSA" },
  ];
  const pret = (nom) => ({ type: "pret", groupe: [{ nom, montant: 100000 }] });
  it("refuse avant le premier anniversaire de l'embauche, accepte à partir de ce jour", () => {
    const r = ancienneteInsuffisante(pret("YAO KOUAME"), salaries, "2026-12-15");
    expect(r[0]).toEqual(expect.objectContaining({ possibleLe: "2026-12-16" }));
    expect(texteAnciennete(r)).toMatch(/à partir du 16\/12\/2026/);
    expect(ancienneteInsuffisante(pret("KOUAME YAO"), salaries, "2026-12-16")).toEqual([]);
  });
  it("date du contrat si la date d'entrée manque ; refus si aucune date ou aucun dossier", () => {
    expect(ancienneteInsuffisante(pret("TRAORE ALI"), salaries, "2026-12-15")).toEqual([]);
    expect(ancienneteInsuffisante(pret("BAMBA ISSA"), salaries, "2026-12-15")[0].raison).toMatch(/non renseignée/);
    expect(ancienneteInsuffisante(pret("INCONNU X"), salaries, "2026-12-15")[0].raison).toMatch(/introuvable/);
    expect(ancienneteInsuffisante({ ...pret("INCONNU X"), type: "avance" }, salaries, "2026-12-15")).toEqual([]);
  });
  it("29 février → 28 février ; date d'embauche", () => {
    expect(anniversaire("2024-02-29")).toBe("2025-02-28");
    expect(dateEmbauche({ dateEntree: "", contrat: { debut: "2023-01-02" } })).toBe("2023-01-02");
  });
});
