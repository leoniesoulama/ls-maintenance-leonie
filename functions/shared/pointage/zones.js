// Zones de pointage par site (demande de Mme SOULAMA du 15/12/2026) : « pour chaque site, localiser les localisations
// les plus fiables de pointage du matin et du soir afin qu'à partir de la semaine prochaine, à la même date, il y ait
// des points définitifs et que tous ceux qui seront hors zone soient signalés ; néanmoins, notifier ceux qui semblent
// hors zone dès demain ».
//
// Apprentissage : positions GPS des pointages (matin et fin de journée) des 21 derniers jours, prises par la personne
// elle-même (pas en pointage assisté), précises (100 m au plus), pour une situation de travail sur le site. Les points
// proches (3 km) sont regroupés ; un groupe devient une zone quand au moins 3 personnes différentes y ont pointé, et une
// zone secondaire n'est gardée qu'à 30 km au plus de la zone principale du site (Fonondara et la base de Boundiali :
// 21 km ; un garage à 50 km, comme Korhogo pour Tongon, n'est pas une zone du site). Jusqu'au 22/12/2026, les zones sont
// recalculées chaque jour ; à partir du 22/12/2026, elles sont figées (points définitifs).
// Contrôle : un pointage est hors zone quand il est à plus de 5 km au-delà de toutes les zones de son site
// (distance au centre − rayon − précision du GPS). Signalé dès le 16/12/2026.
// Logique pure, sans Firebase.

import { siteActuel } from "../sites.js";
import { estServiceMaintenance } from "../rations/maintenance.js";

export const DEBUT_SIGNALEMENT = "2026-12-16";
export const DATE_ZONES_DEFINITIVES = "2026-12-22";
export const JOURS_APPRENTISSAGE = 21;
export const RAYON_GROUPE_KM = 3;
export const MARGE_KM = 5;
export const PRECISION_MAX_M = 100;
export const MIN_PERSONNES = 3;
export const MAX_ZONES = 5;
export const DISTANCE_MAX_ZONES_KM = 30;
export const HORS_CONTROLE = ["Hors site"];

/** Situations déclarées sur le site (travail) : apprises et contrôlées */
export const SITUATIONS_CONTROLEES = ["en_fonction_camion", "sans_camion", "demi_journee", "autre"];

export function distanceKm(a, b) {
  const R = 6371; const t = Math.PI / 180;
  const dl = (b.lat - a.lat) * t; const dn = (b.lng - a.lng) * t;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const gpsValide = (g) => g && Number.isFinite(Number(g.lat)) && Number.isFinite(Number(g.lng)) && Math.abs(Number(g.lat)) <= 90 && Math.abs(Number(g.lng)) <= 180
  && !(Number(g.lat) === 0 && Number(g.lng) === 0);

export const siteControle = (site) => {
  const s = siteActuel(String(site || "").trim());
  return s && !HORS_CONTROLE.includes(s) ? s : "";
};

/**
 * Positions d'une journée de pointage : matin (`gps`), fin de journée (`soir.gps`), et le second service des porte-chars.
 * Chaque position : { moment, lat, lng, precision, assiste, site, situation, cle, nom, date }.
 */
export function positionsJournee(j) {
  if (!j || !SITUATIONS_CONTROLEES.includes(j.situation)) return [];
  const out = [];
  const ajouter = (moment, gps, decl, sit = j.situation, site = j.site) => {
    if (!gpsValide(gps) || !SITUATIONS_CONTROLEES.includes(sit)) return;
    const s = siteControle(site);
    if (!s) return;
    out.push({ moment, lat: Number(gps.lat), lng: Number(gps.lng), precision: Number.isFinite(Number(gps.precision)) ? Number(gps.precision) : null,
      assiste: !!decl?.assiste, site: s, situation: sit, cle: j.cle || j.nom || "", nom: j.nom || "", date: j.date || "" });
  };
  ajouter("matin", j.gps, j.declaration);
  ajouter("soir", j.soir?.gps, j.soir?.declaration);
  if (j.second) {
    ajouter("second", j.second.gps, j.second.declaration, j.second.situation, j.second.site || j.site);
    ajouter("second_soir", j.second.soir?.gps, j.second.soir?.declaration, j.second.situation, j.second.site || j.site);
  }
  return out;
}

/** Positions retenues pour apprendre les zones : prises par la personne elle-même, précises */
export const positionFiable = (p) => !p.assiste && p.precision !== null && p.precision <= PRECISION_MAX_M;

const mediane = (v) => { const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Zones d'un site à partir de ses positions fiables. Regroupement glouton par densité : le point qui a le plus de voisins
 * à moins de 3 km ouvre un groupe (tous les points libres à moins de 3 km de lui), et ainsi de suite.
 * Renvoie [{ lat, lng, rayonKm, personnes, points, jours }] du plus fréquenté au moins fréquenté.
 */
export function calculerZones(positions) {
  const pts = (positions || []).filter(positionFiable);
  if (!pts.length) return [];
  const libres = new Set(pts.map((_, i) => i));
  const groupes = [];
  while (libres.size) {
    let meilleur = -1; let voisinsMax = -1;
    for (const i of libres) {
      let n = 0;
      for (const k of libres) if (distanceKm(pts[i], pts[k]) <= RAYON_GROUPE_KM) n += 1;
      if (n > voisinsMax) { voisinsMax = n; meilleur = i; }
    }
    const membres = [...libres].filter((k) => distanceKm(pts[meilleur], pts[k]) <= RAYON_GROUPE_KM);
    membres.forEach((k) => libres.delete(k));
    groupes.push(membres.map((k) => pts[k]));
  }
  const zones = [];
  for (const m of groupes) {
    const personnes = new Set(m.map((p) => p.cle)).size;
    const jours = new Set(m.map((p) => `${p.cle}|${p.date}`)).size;
    if (personnes < MIN_PERSONNES) continue;
    const c = { lat: mediane(m.map((p) => p.lat)), lng: mediane(m.map((p) => p.lng)) };
    const d = m.map((p) => distanceKm(c, p)).sort((a, b) => a - b);
    const p90 = d[Math.min(d.length - 1, Math.floor(d.length * 0.9))];
    zones.push({ lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), rayonKm: +Math.max(1, p90).toFixed(1), personnes, points: m.length, jours });
  }
  zones.sort((a, b) => b.personnes - a.personnes || b.points - a.points);
  return zones.filter((z) => distanceKm(zones[0], z) <= DISTANCE_MAX_ZONES_KM).slice(0, MAX_ZONES);
}

/** Positions des journées regroupées par site */
export function positionsParSite(journees) {
  const par = {};
  for (const j of journees || []) for (const p of positionsJournee(j)) (par[p.site] = par[p.site] || []).push(p);
  return par;
}

/** Zones de tous les sites { site: zones } */
export const zonesParSite = (journees) => Object.fromEntries(Object.entries(positionsParSite(journees)).map(([s, l]) => [s, calculerZones(l)]));

/** Les zones sont-elles figées à cette date ? */
export const zonesDefinitives = (date) => String(date || "") >= DATE_ZONES_DEFINITIVES;

/**
 * Contrôle d'une position par rapport aux zones de son site.
 * → { statut: "sans_zone" | "dans_zone" | "hors_zone", km (au centre le plus proche), au-delà (km au-delà de la zone), zone }
 */
export function controlerPosition(zones, p, marge = MARGE_KM) {
  if (!zones?.length) return { statut: "sans_zone" };
  let best = null;
  for (const z of zones) {
    const km = distanceKm(z, p);
    const marge = Math.max(0, km - z.rayonKm - (p.precision ? p.precision / 1000 : 0));
    if (!best || marge < best.audela) best = { km, audela: marge, zone: z };
  }
  const m = Number.isFinite(Number(marge)) && Number(marge) >= 0 ? Number(marge) : MARGE_KM;
  return { statut: best.audela > m ? "hors_zone" : "dans_zone", km: +best.km.toFixed(1), audela: +best.audela.toFixed(1), zone: { lat: best.zone.lat, lng: best.zone.lng, rayonKm: best.zone.rayonKm } };
}

/**
 * Rayon de pointage élargi pour une personne (Mme SOULAMA, 18/12/2026 : « permettre à M. Badji de pointer jusqu'à 200 km
 * autour de lui ») : `pointage_config/config.margesZone` = [{ uid, nom, km }] ; la marge remplace les 5 km habituels
 * au-delà des zones de son site. Réglable par la Direction dans Pointage > Réglages.
 */
export const MARGE_PERSO_MAX_KM = 300;
const motsNom = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");
export function nettoyerMarges(l) {
  const vus = new Set();
  return (Array.isArray(l) ? l : [])
    .filter((x) => x?.uid && Number(x.km) > 0 && !vus.has(String(x.uid)) && vus.add(String(x.uid)))
    .map((x) => ({ uid: String(x.uid), nom: String(x.nom || "").replace(/\s+/g, " ").trim().slice(0, 80), km: Math.min(MARGE_PERSO_MAX_KM, Math.round(Number(x.km))) }));
}
/**
 * Service Maintenance (Mme SOULAMA, 27/12/2026 : « leur permettre de [pointer] même dans les zones alentours, pas plus de
 * 100 km ») : les maintenanciers vont dépanner les camions autour du site ; leur pointage est accepté jusqu'à 100 km au-delà
 * des zones de leur site (encadrement et coursier exclus, comme pour la ration du service Maintenance).
 */
export const MARGE_MAINTENANCE_KM = 100;
/** Marge (km) d'une personne : la sienne si elle en a une, sinon 5 km (100 km pour le service Maintenance). Reconnue par son compte ou par son nom (mots dans le désordre). */
export function margeDe(config, { uid = "", nom = "", fonction = "", categorie = "" } = {}) {
  const l = nettoyerMarges(config?.margesZone);
  const x = l.find((m) => uid && m.uid === uid) || (nom ? l.find((m) => m.nom && motsNom(m.nom) === motsNom(nom)) : null);
  const base = x ? Math.max(MARGE_KM, x.km) : MARGE_KM;
  return (fonction || categorie) && estServiceMaintenance({ fonction, categorie }) ? Math.max(base, MARGE_MAINTENANCE_KM) : base;
}

/**
 * Fin de service (Mme SOULAMA, 20/12/2026 : « le soir, même si la localisation n'est pas dans la zone, permettre au chauffeur
 * de pointer la fin de service, du moment qu'il n'est pas à plus de 250 km de la zone ») : le soir, la position est acceptée
 * jusqu'à 250 km au-delà des zones du site (ou plus si la personne a un rayon élargi), ni refus ni signalement « hors zone ».
 */
export const MARGE_SOIR_KM = 250;
export const MOMENTS_SOIR = ["soir", "second_soir"];
export const margeSoir = (config, qui) => Math.max(MARGE_SOIR_KM, margeDe(config, qui));
export const margeDuMoment = (config, qui, moment) => (MOMENTS_SOIR.includes(moment) ? margeSoir(config, qui) : margeDe(config, qui));

const MOMENTS = { matin: "matin", soir: "fin de journée", second: "second service", second_soir: "fin du second service" };
export const libelleMoment = (m) => MOMENTS[m] || m;

/** Message regroupé par site */
export function messageHorsZone(site, liste, definitif) {
  const n = liste.length;
  const lignes = liste.map((x) => `${x.nom} (${libelleMoment(x.moment)}, ${Math.round(x.km)} km${x.assiste ? ", pointage assisté : téléphone du superviseur" : ""})`);
  return {
    titre: `Pointage hors zone — ${site}`,
    corps: `${n} pointage${n > 1 ? "s" : ""} loin des points de pointage ${definitif ? "définitifs" : "habituels"} du site : ${lignes.join(" ; ")}. À vérifier avant de confirmer.`,
  };
}

/**
 * Superviseur qui se pointe lui-même (Mme SOULAMA, 16/12/2026) : sa journée est confirmée d'office, la localisation
 * confirmant la zone du site. Position hors de la zone du site → la journée reste à confirmer par le valideur du site.
 * → { auto, raison, controle }
 */
export function confirmationSuperviseur({ site, situation, gps, zones, marge = MARGE_KM }) {
  const s = siteControle(site);
  if (!s || !SITUATIONS_CONTROLEES.includes(situation) || !gpsValide(gps)) return { auto: true, raison: "superviseur" };
  const c = controlerPosition(zones, { lat: Number(gps.lat), lng: Number(gps.lng), precision: Number.isFinite(Number(gps.precision)) ? Number(gps.precision) : null }, marge);
  if (c.statut === "hors_zone") return { auto: false, raison: `localisation hors de la zone de ${s} (${c.audela} km au-delà)`, controle: c };
  return { auto: true, raison: c.statut === "dans_zone" ? `localisation dans la zone de ${s}` : `zone de ${s} pas encore établie`, controle: c };
}
