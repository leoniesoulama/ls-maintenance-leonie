// =============================================================
// Pointage autonome à Tongon (Mme SOULAMA, 17/12/2026 : « à Tongon, il y a eu beaucoup d'erreurs et des problèmes au niveau
// des paiements des rations ») — à partir du 18/12/2026, sur les sites de SITES_AUTONOMES (Tongon seulement) :
// - chacun se pointe seul, avec son téléphone : plus de pointage par le superviseur (réponse : « Non, plus jamais ») ;
// - la position doit être dans la zone du site (zones de pointage, v457), sinon pas de pointage ; dans la zone, la journée
//   est confirmée d'office, sans validation du superviseur ;
// - photo prise en direct, jamais la galerie : une photo de la personne ; pour « En fonction avec camion » (5 000 F), en plus
//   la photo de l'immatriculation du camion ;
// - deux chauffeurs ne touchent pas 5 000 F sur le même camion : un seul « avec camion » par camion et par service (jour,
//   nuit : réponse « un 5 000 F par service ») ; l'autre se pointe « Deuxième chauffeur sur le camion » (2 500 F, sans photo
//   d'immatriculation).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { controlerPosition, MARGE_KM, MARGE_SOIR_KM } from "./zones.js";
import { MOTIF_CAMION_PARTAGE } from "./index.js";

export const SITES_AUTONOMES = ["Tongon"];
export const DEBUT_AUTONOME = "2026-12-18";
export { MOTIF_CAMION_PARTAGE };

/** Le site (nom actuel) applique-t-il le pointage autonome à cette date ? */
export const estAutonome = (site, date) => SITES_AUTONOMES.includes(String(site || "").trim()) && String(date || "") >= DEBUT_AUTONOME;

export const MESSAGE_SEUL = "À Tongon, chacun se pointe lui-même avec son téléphone : le superviseur ne peut plus pointer pour une autre personne.";
export const MESSAGE_PHOTO_DIRECTE = "À Tongon, la photo doit être prise en direct avec l'appareil photo de l'application : une photo de la galerie n'est pas acceptée.";
export const MESSAGE_PHOTO_PERSONNE = "Prenez une photo de vous, en direct.";
export const MESSAGE_PHOTO_IMMAT = "Prenez en direct la photo de l'immatriculation du camion : elle est obligatoire pour la ration de 5 000 F. Si vous n'êtes pas au volant de ce camion, choisissez « Sur site sans camion » puis « Deuxième chauffeur sur le camion » (2 500 F).";
export const MESSAGE_GPS = "Activez la localisation : à Tongon, votre position est vérifiée pour pointer.";
export const messageHorsZone = (site, c, soir = false) => soir
  ? `Vous êtes à ${c?.audela ?? "?"} km de la zone de ${site} : la fin de service se pointe à ${MARGE_SOIR_KM} km au plus de la zone du site.`
  : `Vous n'êtes pas sur le site de ${site} (position à ${c?.audela ?? "?"} km au-delà de la zone du site) : pointage impossible. Pointez une fois arrivé sur le site.`;

const gpsOk = (g) => g && Number.isFinite(Number(g.lat)) && Number.isFinite(Number(g.lng)) && Math.abs(Number(g.lat)) <= 90 && Math.abs(Number(g.lng)) <= 180;

/**
 * Contrôle d'un pointage (matin ou fin de journée) sur un site autonome.
 * `photo` = photo de la personne (null si absente), `galerie` = photo importée ; `immat` = photo de l'immatriculation
 * (seulement le matin, « avec camion »). → { erreur } ou { auto, raison, controle }
 * Zone pas encore établie : pointage accepté, journée à confirmer par le valideur du site.
 */
export function controlerAutonome({ site, assiste = false, photo = null, galerie = false, avecCamion = false, immat = null, immatGalerie = false, gps = null, zones = [], soir = false, marge = MARGE_KM }) {
  if (assiste) return { erreur: MESSAGE_SEUL };
  if (!photo) return { erreur: soir ? "Prenez une photo en direct pour pointer votre fin de journée." : MESSAGE_PHOTO_PERSONNE };
  if (galerie) return { erreur: MESSAGE_PHOTO_DIRECTE };
  if (avecCamion && !soir) {
    if (!immat) return { erreur: MESSAGE_PHOTO_IMMAT };
    if (immatGalerie) return { erreur: MESSAGE_PHOTO_DIRECTE };
  }
  if (!gpsOk(gps)) return { erreur: MESSAGE_GPS };
  const pos = { lat: Number(gps.lat), lng: Number(gps.lng), precision: Number.isFinite(Number(gps.precision)) ? Number(gps.precision) : null };
  const c = controlerPosition(zones, pos, marge);
  if (c.statut === "hors_zone" && soir) {
    // Fin de service : tolérée jusqu'à 250 km au-delà de la zone (20/12/2026)
    const large = controlerPosition(zones, pos, Math.max(MARGE_SOIR_KM, Number(marge) || 0));
    if (large.statut !== "hors_zone") return { auto: true, raison: `fin de service à ${Math.round(c.audela)} km de la zone de ${site} (tolérée jusqu'à ${MARGE_SOIR_KM} km)`, controle: { ...large, horsZoneTolere: true } };
    return { erreur: messageHorsZone(site, large, true), controle: large };
  }
  if (c.statut === "hors_zone") return { erreur: messageHorsZone(site, c), controle: c };
  if (c.statut === "sans_zone") return { auto: false, raison: `zone de ${site} pas encore établie : à confirmer par le valideur du site`, controle: c };
  return { auto: true, raison: `position dans la zone de ${site}`, controle: c };
}

const plaque = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const mots = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");

/**
 * Autre chauffeur déjà pointé « avec camion » sur ce camion, ce jour, au même service (jour / nuit), journée non retournée ;
 * le second service des porte-chars compte aussi. → { nom, service } ou null
 */
export function camionDejaPris(journees = [], { vehicule, service = "jour", cle = "", nom = "" }) {
  const p = plaque(vehicule);
  if (!p) return null;
  const moi = mots(nom);
  const svc = service === "nuit" ? "nuit" : "jour";
  for (const j of journees) {
    if (!j || j.etat === "retournee" || j.cle === cle || (moi && mots(j.nom) === moi)) continue;
    const services = [j, j.second ? { ...j.second, etat: j.second.etat || j.etat } : null].filter(Boolean);
    for (const x of services) {
      if (x.situation !== "en_fonction_camion" || x.etat === "retournee") continue;
      if ((x.service === "nuit" ? "nuit" : "jour") !== svc) continue;
      if (plaque(x.details?.vehicule) === p) return { nom: j.nom, service: svc };
    }
  }
  return null;
}
export const messageCamionPris = (vehicule, pris) =>
  `Le camion ${String(vehicule || "").toUpperCase()} est déjà pointé par ${pris.nom} (travail de ${pris.service}) : deux chauffeurs ne touchent pas 5 000 F sur le même camion. `
  + `Choisissez « Sur site sans camion » puis « ${MOTIF_CAMION_PARTAGE} » (2 500 F).`;
