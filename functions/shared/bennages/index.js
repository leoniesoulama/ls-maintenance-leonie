// =============================================================
// Benneurs (Mme SOULAMA, 16/12/2026) : « à l'entrée de l'application, je suis un benneur ; ils y mettront tous les
// bennages effectués ; une estimation des bons : chaque camion benné veut dire que le camion a eu un trajet complet ».
// Un bennage = un camion qui a vidé sa benne = un voyage estimé sur le bon de travail du camion (date, jour / nuit).
// Saisie : camion + heure (date et site posés d'office) + photo prise dans l'application. Logique pure, sans Firebase.
// =============================================================
import { cleImmat } from "../bons/index.js";

const majuscules = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

/** Poste ou fonction de benneur */
export const estBenneur = (poste) => /BENN/.test(majuscules(poste));
/** Deux saisies du même camion à moins de 10 minutes : la seconde est refusée (double appui) */
export const ECART_MIN_BENNAGES_MS = 10 * 60000;
/** Le benneur annule lui-même sa saisie pendant 30 minutes ; ensuite, un superviseur ou la Direction */
export const DELAI_ANNULATION_MS = 30 * 60000;
export const MAX_RETARD_MS = 12 * 3600000;
export const MESSAGE_PHOTO_BENNAGE = "Prenez la photo du camion au moment du bennage (appareil photo de l'application).";

/**
 * Date et service du bon auquel le bennage se rattache : de 6 h à 18 h = jour du même jour ; de 18 h à minuit = nuit du
 * même jour ; de minuit à 6 h = nuit de la veille (Abidjan = UTC).
 */
export function serviceDuBennage(at) {
  const d = new Date(Number(at));
  const h = d.getUTCHours();
  if (h >= 6 && h < 18) return { date: d.toISOString().slice(0, 10), service: "jour" };
  if (h >= 18) return { date: d.toISOString().slice(0, 10), service: "nuit" };
  return { date: new Date(d.getTime() - 86400000).toISOString().slice(0, 10), service: "nuit" };
}

/** Contrôle d'une saisie (heure dans les 12 dernières heures, jamais dans le futur ; photo ; pas de doublon) */
export function controlerBennage({ immat, at, photo, maintenant = Date.now(), derniers = [] }) {
  if (!cleImmat(immat)) return "Choisissez le camion benné.";
  const t = Number(at);
  if (!Number.isFinite(t)) return "Heure du bennage invalide.";
  if (t > maintenant + 5 * 60000) return "L'heure du bennage ne peut pas être dans le futur.";
  if (t < maintenant - MAX_RETARD_MS) return "Un bennage se saisit au plus tard 12 heures après. Au-delà, voyez votre superviseur.";
  if (!photo?.path) return MESSAGE_PHOTO_BENNAGE;
  const k = cleImmat(immat);
  const proche = derniers.find((b) => !b.annule && cleImmat(b.immat) === k && Math.abs(Number(b.at) - t) < ECART_MIN_BENNAGES_MS);
  if (proche) return `Ce camion a déjà un bennage à ${new Date(Number(proche.at)).toISOString().slice(11, 16)} (moins de 10 minutes). Pas de double saisie.`;
  return null;
}

/** Peut annuler : l'auteur pendant 30 minutes, ou l'encadrement */
export const peutAnnulerBennage = (u, b, { encadrement = false, maintenant = Date.now() } = {}) =>
  !!u && !!b && !b.annule && (encadrement || (b.par?.uid === u.uid && maintenant - Number(b.recuLe || b.at) <= DELAI_ANNULATION_MS));

/** Voyages estimés par bon : clé du bon (immatriculation_date_service) → nombre de bennages non annulés */
export function voyagesParBon(bennages = []) {
  const m = new Map();
  for (const b of bennages) {
    if (b.annule) continue;
    const { date, service } = serviceDuBennage(b.at);
    const k = `${cleImmat(b.immat)}_${date}_${service}`;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

/**
 * Ajoute aux bons leur estimation (`voyagesEstimes`) ; un bennage sans bon du même service va sur le bon de l'autre
 * service du même camion le même jour ; ceux qui ne trouvent aucun bon sont rendus à part (camion benné sans pointage).
 */
export function bonsAvecBennages(bons = [], bennages = []) {
  const parBon = voyagesParBon(bennages);
  const cles = new Set(bons.map((b) => `${cleImmat(b.plaque)}_${b.date}_${b.service === "nuit" ? "nuit" : "jour"}`));
  const report = new Map();
  const sansBon = [];
  for (const [k, n] of parBon) {
    if (cles.has(k)) continue;
    const [p, date, service] = k.split("_");
    const autre = `${p}_${date}_${service === "nuit" ? "jour" : "nuit"}`;
    if (cles.has(autre)) report.set(autre, (report.get(autre) || 0) + n);
    else sansBon.push({ plaque: p, date, service, voyages: n });
  }
  const out = bons.map((b) => {
    const k = `${cleImmat(b.plaque)}_${b.date}_${b.service === "nuit" ? "nuit" : "jour"}`;
    const n = (parBon.get(k) || 0) + (report.get(k) || 0);
    return n ? { ...b, voyagesEstimes: n } : b;
  });
  return { bons: out, sansBon: sansBon.sort((a, b) => b.date.localeCompare(a.date) || a.plaque.localeCompare(b.plaque)) };
}

/** Récapitulatif d'une liste de bennages : total, par camion (du plus au moins benné) */
export function recapBennages(bennages = []) {
  const parCamion = new Map();
  let total = 0;
  for (const b of bennages) {
    if (b.annule) continue;
    total += 1;
    const k = cleImmat(b.immat);
    const c = parCamion.get(k) || { immat: b.immat, voyages: 0, dernier: 0 };
    c.voyages += 1; c.dernier = Math.max(c.dernier, Number(b.at) || 0);
    parCamion.set(k, c);
  }
  return { total, camions: [...parCamion.values()].sort((a, b) => b.voyages - a.voyages || a.immat.localeCompare(b.immat)) };
}
