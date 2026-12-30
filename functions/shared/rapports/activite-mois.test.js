import { describe, it, expect } from "vitest";
import { activiteMois, tracesDuDoc, tracesSaisie, lignesActiviteMois, enMs } from "./activite-mois.js";

const T = (j, h = 10) => Date.parse(`2026-12-${String(j).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`);
const comptes = [
  { id: "a", nom: "AGENT UN", poste: "COMPTABLE", categorie: "ADMINISTRATION", roleCaisse: "CAISSE" },
  { id: "b", nom: "AGENT DEUX", poste: "SUPERVISEUR SITE", roleCaisse: "SUP" },
  { id: "c", nom: "AGENT TROIS", poste: "ASSISTANTE RH", categorie: "ADMINISTRATION", roleCaisse: "SUP" },
  { id: "d", nom: "AGENT QUATRE", poste: "RESPONSABLE HSE", roleCaisse: "HSE" },
  { id: "e", nom: "CHAUFFEUR CINQ", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", terrain: true },
  { id: "f", nom: "MECANO SIX", poste: "MECANICIEN", categorie: "MAINTENANCE", roleMaintenance: "saisie" },
  { id: "g", nom: "DIRECTRICE", roleCaisse: "DG" },
  { id: "h", nom: "PARTI", poste: "SUPERVISEUR SITE", roleCaisse: "SUP", actif: false },
];

describe("Activité du mois hors pointage (v628)", () => {
  it("lit les dates de toutes sortes", () => {
    expect(enMs(T(3))).toBe(T(3));
    expect(enMs("2026-12-03")).toBe(Date.parse("2026-12-03T12:00:00Z"));
    expect(enMs({ seconds: 1000000000 })).toBe(1e12);
    expect(enMs(null)).toBe(null);
  });
  it("trouve les auteurs datés dans une fiche", () => {
    const d = { createdAt: T(2), demandeur: { uid: "a", nom: "AGENT UN" }, histo: [{ at: T(5), by: { uid: "b", nom: "AGENT DEUX" } }, { at: Date.parse("2026-11-20T10:00:00Z"), by: { uid: "c", nom: "X" } }] };
    const t = tracesDuDoc(d, { debut: T(1, 0), fin: T(31, 23), source: "Caisse" });
    expect(t.map((x) => x.uid).sort()).toEqual(["a", "b"]);
  });
  it("saisies de la Maintenance : auteur et fermeture ; les reprises ne comptent pas", () => {
    expect(tracesSaisie({ maintenancier: "AGENT DEUX (Superviseur)", ts: "2026-12-04T08:00:00Z", closed_by: "AGENT UN", closed_at: T(6) }, { debut: T(1, 0), fin: T(31, 23) }).map((x) => x.nom)).toEqual(["AGENT DEUX", "AGENT UN"]);
    expect(tracesSaisie({ maintenancier: "AGENT DEUX", ts: "2026-12-04T08:00:00Z", reprise: "whatsapp" }, { debut: T(1, 0), fin: T(31, 23) })).toEqual([]);
  });
  it("classe chaque compte : actif, seulement pointé, pointage des autres, rien ; sans chauffeur, maintenance ni Direction", () => {
    const r = activiteMois({
      mois: "2026-12", maintenant: T(30, 14), comptes,
      actions: [
        { uid: "a", nom: "AGENT UN", type: "payerDemande", at: T(21), date: "2026-12-21" },
        { uid: "a", nom: "AGENT UN", type: "prendreConnaissance", at: T(22), date: "2026-12-22" },
        { uid: "b", nom: "AGENT DEUX", type: "decisionPointage", at: T(23), date: "2026-12-23" },
        { uid: "c", nom: "AGENT TROIS", type: "declarerSituation", at: T(24), date: "2026-12-24" },
        { uid: "c", nom: "AGENT TROIS", type: "confirmerSensibilisation", at: T(24), date: "2026-12-24" },
      ],
      traces: [{ uid: "a", nom: "AGENT UN", at: T(3), source: "Caisse" }],
      journees: [{ uid: "c", cle: "u:c", nom: "AGENT TROIS", date: "2026-12-26", situation: "en_fonction_sans_camion", etat: "validee", declaration: {} }],
    });
    const s = Object.fromEntries([...r.inactifs, ...r.actifs].map((p) => [p.nom, p]));
    expect(Object.keys(s).sort()).toEqual(["AGENT DEUX", "AGENT QUATRE", "AGENT TROIS", "AGENT UN"]);
    expect(s["AGENT UN"].statut).toBe("actif");
    expect(s["AGENT UN"].joursActifs).toBe(2);
    expect(s["AGENT UN"].derniere).toEqual({ date: "2026-12-21", quoi: "payerDemande" });
    expect(s["AGENT DEUX"].statut).toBe("pointage_autres");
    expect(s["AGENT TROIS"].statut).toBe("pointage_seul");
    expect(s["AGENT TROIS"].joursPointes).toBe(2);
    expect(s["AGENT QUATRE"].statut).toBe("rien");
    expect(r.inactifs.map((p) => p.statut)).toEqual(["rien", "pointage_seul", "pointage_autres"]);
    expect(r.compteurs).toEqual({ rien: 1, pointage_seul: 1, pointage_autres: 1, actif: 1 });
    expect(r.journalDepuis).toBe("2026-12-21");
    const L = lignesActiviteMois(r);
    expect(L[0][0]).toContain("décembre 2026");
    expect(L.some((l) => l[0] === "AGENT QUATRE")).toBe(true);
  });
  it("homonymes : jamais rattachés par le nom seul", () => {
    const r = activiteMois({ mois: "2026-12", maintenant: T(30), comptes: [{ id: "x", nom: "KONE ALI", poste: "COMPTABLE", roleCaisse: "CAISSE" }, { id: "y", nom: "ALI KONE", poste: "COMPTABLE", roleCaisse: "CAISSE" }],
      traces: [{ uid: null, nom: "KONE ALI", at: T(5), source: "Caisse" }] });
    expect(r.compteurs.actif).toBe(0);
  });
});
