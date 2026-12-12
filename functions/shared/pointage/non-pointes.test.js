import { describe, it, expect } from "vitest";
import { periodeListe, nonPointes, messageListe } from "./non-pointes.js";

describe("liste des non-pointés du 18 (12/12/2026)", () => {
  it("seulement le 18 ; décembre 2026 du 1er au 17, puis du 20 au 17", () => {
    expect(periodeListe("2026-12-17")).toBeNull();
    const dec = periodeListe("2026-12-18");
    expect([dec.debut, dec.fin, dec.dates.length]).toEqual(["2026-12-01", "2026-12-17", 17]);
    const jan = periodeListe("2027-01-18");
    expect([jan.debut, jan.fin]).toEqual(["2026-12-20", "2027-01-17"]);
  });
  it("compte les jours sans journée déclarée ou confirmée, hors congés", () => {
    const p = [{ cle: "a", nom: "AKA" }, { cle: "b", nom: "BOLI" }, { cle: "c", nom: "CISSE" }];
    const dates = ["2026-12-01", "2026-12-02", "2026-12-03"];
    const jours = [
      { cle: "a", date: "2026-12-01", etat: "validee" }, { cle: "a", date: "2026-12-02", etat: "declaree" }, { cle: "a", date: "2026-12-03", etat: "validee" },
      { cle: "b", date: "2026-12-01", etat: "non_renseignee" }, { cle: "b", date: "2026-12-02", etat: "retournee" },
    ];
    const l = nonPointes(p, jours, dates, (m, d) => m.cle === "c" && d === "2026-12-03");
    expect(l.map((x) => [x.nom, x.nb])).toEqual([["BOLI", 3], ["CISSE", 2]]);
    expect(messageListe(l, { debut: "2026-12-01", fin: "2026-12-17" }).titre).toMatch(/01\/12 au 17\/12 : 2/);
  });
});
