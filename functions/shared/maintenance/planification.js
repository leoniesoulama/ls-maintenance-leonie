// =============================================================
// Planification de la maintenance et kilomètres des chauffeurs (Mme SOULAMA, 16/12/2026) :
// « ajouter dans le module maintenance l'onglet planification : les planifications de la maintenance seront générées
// grâce au kilométrage journalier moyen » ; « prendre en compte chaque kilomètre enregistré par les chauffeurs et
// l'ajouter dans le dossier du camion ou de l'engin ».
// Relevés : pointage des chauffeurs (matin, fin de journée, changement de camion, second service), saisies de la
// Maintenance (compteurs). Kilométrage journalier moyen sur les 30 derniers jours. Aucune dépendance Firebase.
// =============================================================
import { intervalleVidange } from "./vidanges-plan.js";

export const JOURS_MOYENNE = 30;
/** Entretiens planifiés : intervalle par type de compteur (valeurs de la Maintenance, à confirmer par le responsable) */
export const ENTRETIENS_PLANIFIES = [
  { k: "vidange", nom: "Vidange", km: 10000, h: 250 },
];
export const MAX_PAR_JOUR = { km: 1200, h: 24 };
export const STATUTS_PLAN = {
  retard: { nom: "En retard", ordre: 0 },
  semaine: { nom: "Cette semaine", ordre: 1 },
  mois: { nom: "Dans le mois", ordre: 2 },
  plus_tard: { nom: "Plus tard", ordre: 3 },
  inconnu: { nom: "À compléter", ordre: 4 },
};

const nb = (x) => {
  if (x === null || x === undefined || x === "") return NaN;
  const n = Number(String(x).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const msJour = (date) => Date.parse(`${date}T12:00:00Z`) || 0;
const situationsTravail = ["en_fonction_camion", "demi_journee", "mixte", "autre", "mission"];

/**
 * Kilomètres d'une journée de pointage, par véhicule : départ → fin, ou départ → remise puis prise → fin (changement de
 * camion) ; second service des porte-chars à part. Journée retournée : rien.
 * @returns [{ vehicule, cle, km, unite, date, nom, depart, fin }]
 */
export function kmDeLaJournee(j) {
  if (!j || j.etat === "retournee") return [];
  const out = [];
  const service = (d, soir, suffixe = "") => {
    const vehicule = d?.vehicule;
    if (!vehicule || !soir) return;
    const unite = d.unite === "h" ? "h" : "km";
    const a = nb(d.compteur);
    const ch = soir.changement;
    if (ch && ch.vehicule) {
      const r = nb(ch.compteurRemise); const p = nb(ch.compteurPrise); const f = nb(soir.compteurFin);
      if (Number.isFinite(a) && Number.isFinite(r) && r >= a) out.push({ vehicule, cle: cle(vehicule), km: r - a, unite, date: j.date, nom: j.nom || "", depart: a, fin: r, service: suffixe });
      if (Number.isFinite(p) && Number.isFinite(f) && f >= p) out.push({ vehicule: ch.vehicule, cle: cle(ch.vehicule), km: f - p, unite: ch.unite === "h" ? "h" : unite, date: j.date, nom: j.nom || "", depart: p, fin: f, service: suffixe, changement: true });
      return;
    }
    const f = nb(soir.compteurFin);
    if (Number.isFinite(a) && Number.isFinite(f) && f >= a) out.push({ vehicule, cle: cle(vehicule), km: f - a, unite, date: j.date, nom: j.nom || "", depart: a, fin: f, service: suffixe });
  };
  service(j.details, j.soir);
  if (j.second) service(j.second.details, j.second.soir, "second");
  // Écart impossible (saisie fausse) : jamais compté
  return out.filter((x) => x.km <= MAX_PAR_JOUR[x.unite]);
}

/** Relevés de compteur tirés du pointage (matin, fin, changement), datés */
export function relevesDuPointage(jours = []) {
  const out = [];
  const add = (vehicule, valeur, unite, date, source) => {
    const v = nb(valeur);
    if (!vehicule || !Number.isFinite(v) || v <= 0 || !date) return;
    out.push({ cle: cle(vehicule), vehicule: String(vehicule).toUpperCase(), valeur: v, unite: unite === "h" ? "h" : "km", date, ms: msJour(date), source });
  };
  for (const j of jours) {
    if (!j || j.etat === "retournee" || !situationsTravail.includes(j.situation)) continue;
    for (const [d, s] of [[j.details, j.soir], [j.second?.details, j.second?.soir]]) {
      if (!d?.vehicule) continue;
      add(d.vehicule, d.compteur, d.unite, j.date, "pointage");
      if (s?.changement?.vehicule) {
        add(d.vehicule, s.changement.compteurRemise, d.unite, j.date, "pointage");
        add(s.changement.vehicule, s.changement.compteurPrise, s.changement.unite || d.unite, j.date, "pointage");
        add(s.changement.vehicule, s.compteurFin, s.changement.unite || d.unite, j.date, "pointage");
      } else add(d.vehicule, s?.compteurFin, d.unite, j.date, "pointage");
    }
  }
  return out;
}

/** Relevés tirés des saisies de la Maintenance (km / heures de toute saisie) */
export function relevesDesSaisies(entries = [], msDe = (t) => Date.parse(t) || 0) {
  const out = [];
  for (const e of entries) {
    if (!e?.camion) continue;
    const ms = msDe(e.ts);
    if (!ms) continue;
    const date = new Date(ms).toISOString().slice(0, 10);
    for (const [champ, unite] of [["km", "km"], ["heures", "h"]]) {
      const v = nb(e[champ]);
      if (Number.isFinite(v) && v > 0) out.push({ cle: cle(e.camion), vehicule: String(e.camion).toUpperCase(), valeur: v, unite, date, ms, source: "maintenance", type: e.type });
    }
  }
  return out;
}

/**
 * Kilométrage (ou heures) journalier moyen sur la fenêtre : (dernier relevé − premier relevé) / jours écoulés.
 * Valeurs aberrantes (plus de 1 200 km ou 24 h par jour) écartées. null sans deux relevés sur deux jours différents.
 */
export function moyenneJournaliere(releves = [], { jours = JOURS_MOYENNE, maintenant = Date.now(), unite = "km" } = {}) {
  const debut = maintenant - jours * 86400000;
  const liste = releves.filter((r) => r.unite === unite && r.ms >= debut && r.ms <= maintenant + 86400000).sort((a, b) => a.ms - b.ms || a.valeur - b.valeur);
  if (liste.length < 2) return null;
  // On retire les relevés qui reculent ou qui font un saut impossible par rapport au précédent retenu
  const gardes = [liste[0]];
  for (const r of liste.slice(1)) {
    const p = gardes[gardes.length - 1];
    const ecartJ = Math.max(1, Math.round((r.ms - p.ms) / 86400000));
    if (r.valeur < p.valeur) continue;
    if (r.valeur - p.valeur > MAX_PAR_JOUR[unite] * ecartJ) continue;
    gardes.push(r);
  }
  const a = gardes[0]; const b = gardes[gardes.length - 1];
  const nbJours = Math.round((b.ms - a.ms) / 86400000);
  if (nbJours < 1) return null;
  return { moyenne: Math.round(((b.valeur - a.valeur) / nbJours) * 10) / 10, jours: nbJours, releves: gardes.length, de: a.date, a: b.date };
}

/** Dernier relevé (le plus récent, puis le plus grand) */
export function dernierReleve(releves = [], unite = "km") {
  return releves.filter((r) => r.unite === unite).sort((a, b) => b.ms - a.ms || b.valeur - a.valeur)[0] || null;
}

const ajouterJours = (ms, j) => new Date(ms + j * 86400000).toISOString().slice(0, 10);

/**
 * Planification d'un engin : pour chaque entretien, prochain compteur et date prévue d'après la moyenne journalière.
 * @param engin    { id, compteur: "km" | "h", ... }
 * @param releves  relevés de cet engin (pointage + Maintenance)
 * @param vidanges saisies « vidange » de cet engin [{ ms, valeur }]
 */
export function planEngin({ engin, releves = [], vidanges = [], maintenant = Date.now() }) {
  const unite = engin?.compteur === "h" ? "h" : "km";
  const dernier = dernierReleve(releves, unite);
  const moy = moyenneJournaliere(releves, { maintenant, unite });
  const entretiens = ENTRETIENS_PLANIFIES.map((t) => {
    // v575 : intervalle propre à l'engin (plan de maintenance préventive), et durée maximale (1 an, 6 mois, 1 mois)
    const iv = t.k === "vidange" ? intervalleVidange(engin) : { intervalle: t[unite], jours: null };
    const intervalle = iv.intervalle;
    const derniere = vidanges.filter((v) => Number.isFinite(v.valeur)).sort((a, b) => b.ms - a.ms)[0] || null;
    const base = derniere ? derniere.valeur : null;
    const prochain = base != null ? base + intervalle : null;
    const reste = prochain != null && dernier ? prochain - dernier.valeur : null;
    // Jours avant la limite de durée (dernière vidange + N jours), même sans compteur
    const parDate = derniere && iv.jours ? Math.ceil((derniere.ms + iv.jours * 86400000 - maintenant) / 86400000) : null;
    let joursRestants = null; let datePrevue = null; let statut = "inconnu"; let manque = "";
    if (parDate != null && parDate <= 0) { statut = "retard"; joursRestants = 0; datePrevue = new Date(maintenant).toISOString().slice(0, 10); }
    else if (!dernier) manque = "Aucun relevé de compteur";
    else if (prochain == null) manque = derniere ? "Compteur de la dernière vidange non noté" : "Aucune vidange enregistrée";
    else if (reste <= 0) { statut = "retard"; joursRestants = 0; datePrevue = new Date(maintenant).toISOString().slice(0, 10); }
    else if (!moy || moy.moyenne <= 0) manque = "Moyenne journalière inconnue (relevés insuffisants)";
    else joursRestants = Math.ceil(reste / moy.moyenne);
    if (statut !== "retard" && parDate != null && (joursRestants == null || parDate < joursRestants)) { joursRestants = parDate; manque = ""; }
    if (statut !== "retard" && joursRestants != null) {
      datePrevue = ajouterJours(maintenant, joursRestants);
      statut = joursRestants <= 7 ? "semaine" : joursRestants <= 30 ? "mois" : "plus_tard";
    }
    return { k: t.k, nom: t.nom, intervalle, jours: iv.jours, unite, derniere: derniere ? { date: new Date(derniere.ms).toISOString().slice(0, 10), valeur: derniere.valeur } : null,
      prochain, reste, joursRestants, datePrevue, statut, manque };
  });
  const pire = entretiens.slice().sort((a, b) => STATUTS_PLAN[a.statut].ordre - STATUTS_PLAN[b.statut].ordre || (a.joursRestants ?? 1e9) - (b.joursRestants ?? 1e9))[0];
  return { engin, unite, dernier, moyenne: moy, entretiens, statut: pire?.statut || "inconnu", prochaine: pire || null };
}

/** Planification de tout le parc, triée par urgence */
export function planification({ engins = [], releves = [], vidanges = [], maintenant = Date.now() }) {
  const parCle = new Map();
  for (const r of releves) { if (!parCle.has(r.cle)) parCle.set(r.cle, []); parCle.get(r.cle).push(r); }
  const vParCle = new Map();
  for (const v of vidanges) { if (!vParCle.has(v.cle)) vParCle.set(v.cle, []); vParCle.get(v.cle).push(v); }
  return engins.filter((e) => e.compteur).map((engin) => {
    const cles = [engin.id, ...(engin.alias || [])].map(cle);
    const rel = cles.flatMap((k) => parCle.get(k) || []);
    const vid = cles.flatMap((k) => vParCle.get(k) || []);
    return planEngin({ engin, releves: rel, vidanges: vid, maintenant });
  }).sort((a, b) => STATUTS_PLAN[a.statut].ordre - STATUTS_PLAN[b.statut].ordre
    || (a.prochaine?.joursRestants ?? 1e9) - (b.prochaine?.joursRestants ?? 1e9) || String(a.engin.id).localeCompare(String(b.engin.id)));
}

/**
 * Kilomètres enregistrés par les chauffeurs pour un engin : total, par mois, par chauffeur, et les journées.
 * @param lignes kmDeLaJournee de toutes les journées, déjà filtrées sur l'engin
 */
export function kilometresEngin(lignes = []) {
  const parMois = new Map(); const parChauffeur = new Map();
  let total = 0;
  for (const l of lignes) {
    total += l.km;
    const m = String(l.date).slice(0, 7);
    parMois.set(m, (parMois.get(m) || 0) + l.km);
    const n = l.nom || "Non renseigné";
    const c = parChauffeur.get(n) || { nom: n, km: 0, jours: 0 };
    c.km += l.km; c.jours += 1;
    parChauffeur.set(n, c);
  }
  return {
    total, unite: lignes[0]?.unite || "km", journees: lignes.length,
    parMois: [...parMois.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mois, km]) => ({ mois, km })),
    parChauffeur: [...parChauffeur.values()].sort((a, b) => b.km - a.km),
    lignes: lignes.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))),
  };
}
