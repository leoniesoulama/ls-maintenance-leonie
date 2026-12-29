// =============================================================
// Arrivées par transport (Mme SOULAMA, 29/12/2026) : « tous les chauffeurs pour qui le transport a été payé vers un site
// doivent figurer sur la liste jusqu'à ce que Madame Soro puisse faire la rotation ; elle peut le faire via les opérations
// ou via le module RH ; quand on clique sur le chauffeur, on voit les jours, depuis quand il est là ».
// Arrivée = dernier trajet payé de la personne : « Départ sur site » (remontée) vers ce site, dans les 30 derniers jours.
// Rotation faite = rotation enregistrée depuis la liste, ou affectation des Opérations / entrée sur site faite sur ce
// site après le paiement du transport. Aucune dépendance Firebase.
// =============================================================
import { cleMotsTries } from "../caisse/personnel.js";
import { siteActuel } from "../sites.js";

export const JOURS_ARRIVEES = 30;
const MARGE_MS = 12 * 3600e3; // une entrée faite la veille au soir du paiement compte
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5);
const site1 = (s) => { const x = String(s || "").split(",")[0].trim(); return siteActuel(x) || x; };
const memeSite = (a, b) => !!a && !!b && site1(a) === site1(b);
export const cleArrivee = (id, cle) => `${String(id || "x").replace(/[^A-Za-z0-9_-]/g, "_")}_${String(cle || "").replace(/[^A-Z0-9]/gi, "_")}`.slice(0, 200);

/**
 * @param trajets       trajets payés (trajetsPayes) : { cle, nom, sens, at, date, num, site, id }
 * @param affectations  affectations actives des Opérations (personnes) : { nom, contexte, depuis }
 * @param entrees       entrées sur site de la RH (fiches du planning) : { nom, site, at }
 * @param faites        clés des rotations enregistrées depuis la liste (Set de cleArrivee)
 * → [{ cle, nom, site, date, at, num, id, jours }] (rotation à faire), les plus anciennes d'abord
 */
export function arriveesATourner({ trajets = [], affectations = [], entrees = [], faites = new Set(), aujourdhui } = {}) {
  const dernier = new Map();
  for (const t of trajets) {
    if (!t?.cle || !Number.isFinite(t.at)) continue;
    const avant = dernier.get(t.cle);
    if (!avant || t.at > avant.at) dernier.set(t.cle, t);
  }
  const limite = jourIso(Date.parse(`${aujourdhui}T12:00:00Z`) - JOURS_ARRIVEES * 864e5);
  const r = [];
  for (const t of dernier.values()) {
    if (t.sens !== "remontee" || t.date < limite || t.date > aujourdhui) continue;
    const site = site1(t.site);
    if (!site) continue;
    if (faites.has(cleArrivee(t.id, t.cle))) continue;
    const apres = (x, at) => cleMotsTries(x.nom) === t.cle && Number(at) >= t.at - MARGE_MS;
    if (affectations.some((a) => apres(a, a.depuis) && memeSite(a.contexte, site))) continue;
    if (entrees.some((e) => apres(e, e.at) && memeSite(e.site, site))) continue;
    r.push({ cle: t.cle, nom: t.nom, site, date: t.date, at: t.at, num: t.num || "", id: t.id || "", jours: ecart(t.date, aujourdhui) + 1 });
  }
  return r.sort((a, b) => a.at - b.at || a.nom.localeCompare(b.nom));
}

/** Début du séjour : le transport payé vers ce site, s'il est plus récent que l'affectation connue */
export function debutAvecTransport(arrivee = "", transport = "") {
  if (!transport) return arrivee;
  return !arrivee || arrivee < transport ? transport : arrivee;
}
