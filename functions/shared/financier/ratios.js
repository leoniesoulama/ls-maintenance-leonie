// =============================================================
// Onglet « Ratios » de Comptabilité et trésorerie (Mme SOULAMA, 29/12/2026) : les ratios du mois à partir de ce que
// l'application calcule déjà (Pilotage : chiffre d'affaires part LS, charges payées par nature, masse salariale saisie)
// et du recouvrement (délai de paiement des clients). Chaque ratio a sa norme et un état : bon, à surveiller, alerte.
// Aucune dépendance Firebase.
// =============================================================
export const NORME_DELAI_CLIENTS = 45;
const arrondi = (x) => Math.round(x * 10) / 10;
const pctTexte = (x) => `${String(arrondi(x)).replace(".", ",")} %`;

/** État d'un ratio de charge par rapport à son objectif (au plus) : bon, à surveiller (jusqu'à +20 %), alerte */
export function etatCharge(part, objectif) {
  if (part == null || objectif == null) return "info";
  if (part <= objectif) return "bon";
  return part <= objectif * 1.2 ? "surveiller" : "alerte";
}

/**
 * @param r     résultat de pilotageRentabilite (ensemble, global, objectifs, facture)
 * @param treso résultat de syntheseTresorerie (recouvrement.total), facultatif
 */
export function ratiosTresorerie(r, treso = null) {
  const e = r?.ensemble || {};
  const o = r?.objectifs || {};
  const ca = Number(e.ca) || 0;
  if (!(ca > 0)) return { ca: 0, lignes: [], entete: null, vide: "Pas encore de chiffre d'affaires calculé pour cette période." };
  const lignes = [];
  const ajouter = (k, libelle, valeur, { pct = null, norme = "", etat = "info", barre = null } = {}) => lignes.push({ k, libelle, valeur, pct, norme, etat, barre: barre ?? (pct == null ? null : Math.max(0, Math.min(100, pct))) });
  ajouter("coef", "Coefficient d'exploitation directe", pctTexte(e.coef ?? 0), { pct: e.coef, norme: `Objectif : ${o.objectifDirect ?? 60} % au plus`, etat: etatCharge(e.coef, o.objectifDirect ?? 60) });
  ajouter("marge", "Marge directe", pctTexte(e.margePct ?? 0), { pct: e.margePct, norme: `Objectif : ${o.margeDirecte ?? 40} % au moins`, etat: (e.margePct ?? 0) >= (o.margeDirecte ?? 40) ? "bon" : (e.margePct ?? 0) >= (o.margeDirecte ?? 40) * 0.8 ? "surveiller" : "alerte" });
  for (const c of o.categories || []) {
    const part = e.parts?.[c.k];
    if (part == null) continue;
    let etat = etatCharge(part, c.objectif);
    let norme = c.objectif != null ? `Objectif : ${c.objectif} % au plus` : "Suivi sans objectif";
    // Maintenance très basse : jamais félicitée, l'entretien est peut-être reporté (règle du Pilotage)
    if (c.k === "maintenance" && c.objectif != null && part < c.objectif / 3) { etat = "surveiller"; norme = `Très bas : vérifier que l'entretien est fait (objectif ${c.objectif} %)`; }
    if (c.k === "salaires" && r.salairesSaisis === false) { etat = "info"; norme = "Masse salariale du mois pas encore saisie (Pilotage › Salaires)"; }
    ajouter(c.k, `${c.court || c.libelle} / CA`, pctTexte(part), { pct: part, norme, etat });
  }
  const g = r?.global || {};
  if (g.coef != null) ajouter("global", "Coefficient global (structure comprise)", pctTexte(g.coef), { pct: g.coef, norme: `Objectif : ${g.objectif ?? 80} % au plus${g.completee ? "" : " · sans amortissements ni frais de structure"}`, etat: etatCharge(g.coef, g.objectif ?? 80) });
  // Délai de paiement des clients : ce qui reste à recevoir rapporté à la facturation moyenne d'un mois
  const ttc = Number(r?.facture?.ttc) || 0;
  const nbMois = Number(r?.facture?.mois) || 0;
  const aRecevoir = Number(treso?.recouvrement?.total);
  if (ttc > 0 && nbMois > 0 && Number.isFinite(aRecevoir)) {
    const jours = Math.round((aRecevoir / (ttc / nbMois)) * 30);
    ajouter("dso", "Délai de paiement des clients", `≈ ${jours} jours`, { norme: `Objectif : ${NORME_DELAI_CLIENTS} jours`, etat: jours <= NORME_DELAI_CLIENTS ? "bon" : jours <= 60 ? "surveiller" : "alerte", barre: Math.min(100, Math.round((jours / 120) * 100)) });
  }
  return {
    ca, lignes,
    entete: { ca, marge: e.marge ?? null, margePct: e.margePct ?? null, coef: e.coef ?? null, resultatGlobal: g.marge ?? null, margeGlobale: g.margePct ?? null },
  };
}
