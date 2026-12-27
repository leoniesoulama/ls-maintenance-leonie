// Zones de pointage par site (Mme SOULAMA, 15/12/2026) : apprentissage des lieux de pointage habituels du matin et du
// soir, figés le 22/12/2026, et signalement des pointages hors zone dès le 16/12/2026.
//
//   pointage_zones/{cleSite}   { site, zones: [{ lat, lng, rayonKm, personnes, points, jours }], positions, definitif, majLe, figeLe }
//   pointage_zones/_etat       { apprisLe: AAAA-MM-JJ }
//   pointage_jours.zoneControle.{matin|soir|second|second_soir} = { statut, km, audela, at, notifie }
//
// Planificateur `zonesPointage` (toutes les 30 min) : une fois par jour, recalcul des zones (sauf zones figées) ;
// à chaque passage, contrôle des pointages du jour et de la veille et une notification par site, regroupée, au valideur
// du site, aux coordinateurs des Opérations, aux RH et à la Direction. Commande `zonesPointage` (lecture, Réglages).

import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { envoyer } from "./pointage.js";
import { cleSite, horloge } from "./shared/pointage/index.js";
import { validateursDuSite } from "./shared/pointage/validateurs.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import {
  DEBUT_SIGNALEMENT, JOURS_APPRENTISSAGE, positionsParSite, calculerZones, positionFiable, zonesDefinitives, positionsJournee, controlerPosition, messageHorsZone, margeDuMoment,
} from "./shared/pointage/zones.js";

const db = () => getFirestore();
const jourAvant = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

/** Zones enregistrées { site: { zones, definitif } } */
export async function lireZones() {
  const snap = await db().collection("pointage_zones").get();
  const out = {};
  for (const d of snap.docs) if (d.id !== "_etat") out[d.data().site] = d.data();
  return out;
}

/** Recalcule les zones des sites non figés à partir des 21 derniers jours ; fige au 22/12/2026 */
export async function apprendreZones(maintenant = Date.now()) {
  const { date } = horloge(maintenant);
  const debut = jourAvant(date, JOURS_APPRENTISSAGE);
  const jours = (await db().collection("pointage_jours").where("date", ">=", debut).get()).docs.map((d) => d.data());
  const parSite = positionsParSite(jours);
  const existantes = await lireZones();
  const figer = zonesDefinitives(date);
  const batch = db().batch();
  let nb = 0;
  for (const [site, liste] of Object.entries(parSite)) {
    const avant = existantes[site];
    if (avant?.definitif) continue;
    const zones = calculerZones(liste);
    const positions = liste.length;
    const fiables = liste.filter(positionFiable).length;
    const definitif = figer && zones.length > 0;
    batch.set(db().doc(`pointage_zones/${cleSite(site)}`), {
      site, zones, positions, fiables, definitif, majLe: maintenant, depuis: debut, ...(definitif ? { figeLe: maintenant } : {}),
    });
    nb += 1;
  }
  batch.set(db().doc("pointage_zones/_etat"), { apprisLe: date, at: maintenant });
  await batch.commit();
  return { sites: nb };
}

async function destinataires(site, cache) {
  if (!cache.base) {
    const [p, o, rh, dg] = await Promise.all([
      db().doc("pointage_config/config").get(), db().doc("ops_config/config").get(), db().doc("rh_config/config").get(),
      db().collection("utilisateurs").where("roleCaisse", "==", "DG").get(),
    ]);
    cache.config = p.data() || {};
    const ops = fusionnerConfigOps(o.data());
    cache.base = [...(cache.config.rhUids || []), ...(rh.data()?.habiliteUids || []), ...ops.coordinateurs.map((x) => x.uid),
      ...dg.docs.filter((d) => d.data().actif !== false).map((d) => d.id)];
  }
  return [...new Set([...cache.base, ...validateursDuSite(cache.config, site).map((x) => x.uid)].filter(Boolean))];
}

/** Contrôle les pointages du jour et de la veille (à partir du 16/12/2026) et notifie les nouveaux hors zone */
export async function controlerZones(maintenant = Date.now()) {
  const { date } = horloge(maintenant);
  const dates = [jourAvant(date, 1), date].filter((d) => d >= DEBUT_SIGNALEMENT);
  if (!dates.length) return { controles: 0, horsZone: 0 };
  const zones = await lireZones();
  // Rayon de pointage élargi par personne (18/12/2026)
  const config = (await db().doc("pointage_config/config").get()).data() || {};
  const snap = await db().collection("pointage_jours").where("date", "in", dates).get();
  const aSignaler = {};
  let controles = 0;
  for (const doc of snap.docs) {
    const j = doc.data();
    const maj = {};
    for (const p of positionsJournee(j)) {
      if (j.zoneControle?.[p.moment]) continue;
      const z = zones[p.site];
      const c = controlerPosition(z?.zones, p, margeDuMoment(config, { uid: j.uid, nom: j.nom, fonction: j.fonction }, p.moment)); // fin de service : 250 km (20/12/2026)
      if (c.statut === "sans_zone") continue; // contrôlé plus tard, quand le site aura ses zones
      maj[`zoneControle.${p.moment}`] = { statut: c.statut, km: c.km, audela: c.audela, at: maintenant, definitif: !!z?.definitif };
      controles += 1;
      if (c.statut === "hors_zone") (aSignaler[p.site] = aSignaler[p.site] || []).push({ nom: j.nom, moment: p.moment, km: c.km, assiste: p.assiste, definitif: !!z?.definitif });
    }
    if (Object.keys(maj).length) await doc.ref.update(maj);
  }
  const cache = {};
  let envois = 0;
  for (const [site, liste] of Object.entries(aSignaler)) {
    const uids = await destinataires(site, cache);
    envois += await envoyer(uids, { ...messageHorsZone(site, liste, liste.some((x) => x.definitif)), tag: `pointage-hors-zone-${cleSite(site)}-${maintenant}` });
  }
  return { controles, horsZone: Object.values(aSignaler).flat().length, envois };
}

export async function tournerZones(maintenant = Date.now()) {
  const { date } = horloge(maintenant);
  const etat = (await db().doc("pointage_zones/_etat").get()).data();
  const appris = etat?.apprisLe === date ? null : await apprendreZones(maintenant);
  const controle = await controlerZones(maintenant);
  return { appris, ...controle };
}

export const zonesPointage = onSchedule({ schedule: "*/30 * * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300, memory: "512MiB" }, () => tournerZones());

/** Lecture des zones (Réglages du Pointage : Direction, support, responsables) */
async function zonesPointageCommande(request) {
  if (!request.auth || request.auth.token?.actif !== true) throw Object.assign(new Error("Connexion requise."), { code: "unauthenticated" });
  const z = await lireZones();
  return { sites: Object.values(z).sort((a, b) => String(a.site).localeCompare(String(b.site))) };
}

export const COMMANDES_ZONES = { zonesPointage: zonesPointageCommande };
