// =============================================================
// Panne déclarée, camion qui travaille encore (Mme SOULAMA, 16/12/2026) : « un chauffeur peut être sur site, déclarer
// une panne, travailler, même avec la panne ; laisser un délai de 7 jours maximum ; envoyer une alerte à la Maintenance
// tous les jours, ainsi qu'aux Opérations ». Au-delà des 7 jours : le camion continue, la Direction est prévenue aussi
// (réponse du même jour : pas de blocage).
// La panne reste un ticket de la Maintenance (saisie « panne » avec `roule: true`) ; le camion n'est pas immobilisé.
// Aucune dépendance Firebase.
// =============================================================
export const DELAI_ROULANTE_JOURS = 7;
export const QUESTION_ROULANTE = "Le camion peut-il encore travailler ?";
export const REPONSES_ROULANTE = {
  oui: `Oui, il travaille encore (réparation sous ${DELAI_ROULANTE_JOURS} jours)`,
  non: "Non, il est immobilisé",
};
export const MESSAGE_ROULANTE = `Panne enregistrée : le camion peut continuer à travailler. La Maintenance a ${DELAI_ROULANTE_JOURS} jours pour la réparer ; elle et les Opérations sont prévenues chaque jour.`;

const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : typeof t?.toMillis === "function" ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0) || 0;

/** Début de la panne roulante : déclaration (t0), sinon date de la saisie */
export const debutRoulante = (e) => Number(e?.roule_depuis) || Number(e?.t0) || msDe(e?.ts);

/** Panne encore ouverte, déclarée « le camion travaille encore » */
export const estRoulante = (e) => !!e && e.type === "panne" && e.roule === true && e.statut !== "termine";

/** Jour de la panne roulante (1 = le jour de la déclaration) */
export function jourRoulante(e, maintenant = Date.now()) {
  const d = debutRoulante(e);
  if (!d) return 1;
  const j0 = Date.UTC(new Date(d).getUTCFullYear(), new Date(d).getUTCMonth(), new Date(d).getUTCDate());
  const j1 = Date.UTC(new Date(maintenant).getUTCFullYear(), new Date(maintenant).getUTCMonth(), new Date(maintenant).getUTCDate());
  return Math.max(1, Math.round((j1 - j0) / 86400000) + 1);
}

/** Délai dépassé (au-delà du 7e jour) */
export const delaiDepasse = (e, maintenant = Date.now()) => jourRoulante(e, maintenant) > DELAI_ROULANTE_JOURS;

/** Étiquette courte : « Roule encore · J3/7 » ou « Délai dépassé · J9 » */
export function libelleRoulante(e, maintenant = Date.now()) {
  const j = jourRoulante(e, maintenant);
  return j > DELAI_ROULANTE_JOURS ? `Délai de ${DELAI_ROULANTE_JOURS} jours dépassé · J${j}` : `Roule encore · J${j}/${DELAI_ROULANTE_JOURS}`;
}

/**
 * Pannes roulantes à signaler, rangées par site. Un camion une fois (la plus ancienne). Les camions déjà immobilisés à la
 * Maintenance (état bloquant) sont laissés aux alertes d'immobilisation.
 * @param entries   saisies (pannes)
 * @param bloques   Set des clés de matériel immobilisés (facultatif)
 * @param cleDe     fonction immatriculation → clé
 */
export function pannesRoulantes(entries = [], { maintenant = Date.now(), bloques = new Set(), cleDe = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "") } = {}) {
  const parCamion = new Map();
  for (const e of entries) {
    if (!estRoulante(e) || !e.camion) continue;
    const cle = cleDe(e.camion);
    if (bloques.has(cle)) continue;
    const prec = parCamion.get(cle);
    if (prec && debutRoulante(prec) <= debutRoulante(e)) continue;
    parCamion.set(cle, e);
  }
  const lignes = [...parCamion.entries()].map(([cle, e]) => ({
    id: e.id || null, cle, immat: String(e.camion).toUpperCase(), site: e.site || "", description: e.description || "",
    chauffeur: e.chauffeur_nom || "", numero: e.ticket_numero || e.ot_numero || "", jour: jourRoulante(e, maintenant), depasse: delaiDepasse(e, maintenant),
  }));
  const parSite = new Map();
  for (const l of lignes) {
    if (!parSite.has(l.site)) parSite.set(l.site, []);
    parSite.get(l.site).push(l);
  }
  return [...parSite.entries()].map(([site, liste]) => ({ site, lignes: liste.sort((a, b) => b.jour - a.jour), depassees: liste.filter((l) => l.depasse).length }))
    .sort((a, b) => String(a.site).localeCompare(String(b.site), "fr"));
}

/** Texte de l'alerte quotidienne d'un site */
export function texteAlerteRoulantes({ site, lignes }) {
  const n = lignes.length;
  const titre = `🛠️ ${site || "Site ?"} : ${n} camion${n > 1 ? "s" : ""} en panne qui travaille${n > 1 ? "nt" : ""} encore`;
  const corps = lignes.map((l) => `${l.immat} J${l.jour}/${DELAI_ROULANTE_JOURS}${l.depasse ? " (délai dépassé)" : ""}${l.description ? ` : ${l.description}` : ""}`).join(" · ");
  return { titre, corps };
}
