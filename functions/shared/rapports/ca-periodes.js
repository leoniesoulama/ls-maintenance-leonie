// =============================================================
// Chiffre d'affaires par jour, par mois et pour le mois en cours (Mme SOULAMA, 21/12/2026 : « là où il y a les données du
// chiffre d'affaires, elles doivent être visibles par jour et par mois, et pour le mois en cours »).
// Une seule source : les rapports d'activité gardés (un par journée : bilan de 8 h du lendemain, sinon point de 20 h),
// et, pour aujourd'hui, le rapport « en direct ». Rien n'est recalculé autrement. Aucune dépendance Firebase.
// =============================================================
import { siteActuel } from "../sites.js";
import { rapportsParJour, datesAttendues, joursDuMoisRapport, titreMois } from "./quotidien.js";
import { BUDGET_CA } from "../operations/grille-ca.js";

/** Nombre de mois montrés dans « Par mois » */
export const MOIS_CA = 12;
const memeSite = (a, b) => (siteActuel(a || "") || a || "") === (siteActuel(b || "") || b || "");
const moisAvant = (m) => { const [a, mm] = m.split("-").map(Number); return mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`; };
/** Mois proposés, du plus récent au plus ancien, jamais avant `premier` */
export function moisDuCa(aujourdhui, premier = "2026-10", n = MOIS_CA) {
  const l = []; let m = aujourdhui.slice(0, 7);
  while (m >= premier && l.length < n) { l.push(m); m = moisAvant(m); }
  return l;
}

/** Montant d'un rapport pour un site ("" = tous les sites) */
function montantDe(r, site) {
  if (!site) { const t = r.totaux || {}; return { ca: Math.round(t.ca || 0), caLs: Math.round(t.caLs ?? t.ca ?? 0), vehicules: t.vehiculesTravail || 0 }; }
  const l = (r.sites || []).find((s) => memeSite(s.site, site));
  return l ? { ca: Math.round(l.ca || 0), caLs: Math.round(l.caLs ?? l.ca ?? 0), vehicules: (l.camionsTravail || 0) + (l.enginsTravail || 0) } : { ca: 0, caLs: 0, vehicules: 0 };
}
const budgetDuMois = (mois) => { const b = BUDGET_CA[mois]; return b ? Object.values(b).reduce((s, [p]) => s + p, 0) : 0; };

/**
 * @param rapports  rapports gardés (champs date, moment, totaux, sites)
 * @param direct    rapport « en direct » d'aujourd'hui (facultatif), compté si aujourd'hui n'a pas encore de rapport gardé
 * @param site      "" = tous les sites
 * @returns { jours (du plus récent), mois (MOIS_CA, du plus récent), moisEnCours, aujourdhui, site }
 */
export function caParPeriodes({ rapports = [], direct = null, aujourdhui, site = "", premier = "2026-10" }) {
  const listeMois = moisDuCa(aujourdhui, premier);
  const plusAncien = listeMois[listeMois.length - 1] || aujourdhui.slice(0, 7);
  const gardes = rapportsParJour(rapports.filter((r) => r?.date && r.date <= aujourdhui && r.date >= `${plusAncien}-01`));
  const parDate = new Map(gardes.map((r) => [r.date, { r, direct: false }]));
  if (direct?.date === aujourdhui && !parDate.has(aujourdhui)) parDate.set(aujourdhui, { r: direct, direct: true });

  const jours = [...parDate.values()].map(({ r, direct: d }) => ({ date: r.date, ...montantDe(r, site), direct: d, moment: r.moment || "" }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const mois = listeMois.map((m) => {
    const js = jours.filter((j) => j.date.startsWith(`${m}-`));
    const attendus = datesAttendues(m, aujourdhui);
    const presents = new Set(js.map((j) => j.date));
    const ca = js.reduce((s, j) => s + j.ca, 0);
    return {
      mois: m, titre: titreMois(m), ca, caLs: js.reduce((s, j) => s + j.caLs, 0), jours: js.length,
      joursDuMois: joursDuMoisRapport(m), manquants: attendus.filter((d) => !presents.has(d)),
      moyenne: js.length ? Math.round(ca / js.length) : 0, budget100: site ? 0 : budgetDuMois(m),
      enCours: m === aujourdhui.slice(0, 7),
    };
  });

  const courant = mois.find((m) => m.enCours) || { mois: aujourdhui.slice(0, 7), titre: titreMois(aujourdhui.slice(0, 7)), ca: 0, caLs: 0, jours: 0, joursDuMois: joursDuMoisRapport(aujourdhui.slice(0, 7)), manquants: [], moyenne: 0, budget100: 0, enCours: true };
  const joursEcoules = Number(aujourdhui.slice(8, 10));
  const moisEnCours = {
    ...courant, joursEcoules,
    // Projection : moyenne des journées comptées × nombre de jours du mois
    projection: courant.jours ? Math.round((courant.ca / courant.jours) * courant.joursDuMois) : 0,
    // Budget des jours écoulés (au prorata), pour comparer au réalisé à date
    budgetADate: courant.budget100 ? Math.round((courant.budget100 / courant.joursDuMois) * joursEcoules) : 0,
    aujourdhui: jours.find((j) => j.date === aujourdhui) || null,
  };
  moisEnCours.tauxADate = moisEnCours.budgetADate ? Math.round((courant.ca / moisEnCours.budgetADate) * 1000) / 10 : null;
  return { jours, mois, moisEnCours, aujourdhui, site };
}

/** Lignes du tableur (Excel / PDF) : mois en cours, par mois, jour par jour */
export function lignesExportCa(p) {
  const fr = (d) => String(d || "").split("-").reverse().join("/");
  const c = p.moisEnCours;
  return [
    [`Chiffre d'affaires estimé — ${p.site || "tous les sites"}`], [`Arrêté au ${fr(p.aujourdhui)}`], [],
    ["Mois en cours", "CA estimé (F)", "Part LS (F)", "Journées comptées", "Jours écoulés", "CA moyen par jour (F)", "Projection fin de mois (F)", "Budget à date (F)", "Réalisé à date (%)"],
    [c.titre, c.ca, c.caLs, c.jours, c.joursEcoules, c.moyenne, c.projection, c.budgetADate || "", c.tauxADate ?? ""], [],
    ["Mois", "CA estimé (F)", "Part LS (F)", "Journées comptées", "CA moyen par jour (F)", "Budget du mois (F)"],
    ...p.mois.map((m) => [m.titre, m.ca, m.caLs, m.jours, m.moyenne, m.budget100 || ""]), [],
    ["Jour", "CA estimé (F)", "Part LS (F)", "Camions et engins au travail", "Source"],
    ...p.jours.map((j) => [fr(j.date), j.ca, j.caLs, j.vehicules, j.direct ? "En direct" : j.moment === "matin" ? "Bilan du lendemain 8 h" : "Point de 20 h"]),
  ];
}
