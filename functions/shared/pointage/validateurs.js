// =============================================================
// Valideur des pointages et des rations par site (Mme SOULAMA, 14/12/2026)
//
// « Les validations des rations du siège ou des pointages sont validées par Fatima. Pour Tongon, validé par Stone.
//   Pour Tongon Machine et Gabiadji, validé par Seka. Pour Bouna et Soubré, validé par Kamara. Hors site, validé par
//   Ibrahim Traoré. Grand-Béréby, validé par Seka. Pointage et ration. »
//
// Sur un site qui a un valideur désigné, seul ce valideur confirme ou retourne les journées du site et envoie les
// rations du site en Caisse ; la Direction (et le support) peut toujours le suppléer. Les autres superviseurs pointent
// toujours (pointage assisté). Un site sans valideur désigné garde la règle d'avant (tout superviseur du Pointage).
// La liste se règle dans Pointage > Réglages (Direction) : pointage_config/config.validateursSites { site: [{uid, nom}] }.
// =============================================================
import { siteActuel } from "../sites.js";

export const MAX_VALIDATEURS_SITE = 5;
/**
 * Valideur « là où il se trouve » (Mme SOULAMA, 15/12/2026 : « Landry peut aussi valider sur le site sur lequel il est ») :
 * clé spéciale de validateursSites ; le site est celui de son entrée sur site (fiche du planning), sinon de son pointage
 * du jour, résolu à la lecture (`sitesMobiles` { uid: site }). Il valide en plus des valideurs du site, jamais à leur place.
 */
export const SITE_MOBILE = "*";
export const LIBELLE_SITE_MOBILE = "Là où il se trouve (son site du jour)";

const cleS = (s) => String(siteActuel(s) || s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[\s/-]+/g, " ").trim();

/** Liste propre : sites ramenés au nom actuel, valideurs { uid, nom } sans doublon, 5 au plus par site */
export function nettoyerValidateurs(v) {
  const out = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [site, liste] of Object.entries(v)) {
    const nom = site === SITE_MOBILE ? SITE_MOBILE : String(siteActuel(site) || site || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!nom) continue;
    const deja = out[nom] || [];
    const vus = new Set(deja.map((x) => x.uid));
    for (const x of Array.isArray(liste) ? liste : []) {
      if (!x?.uid || vus.has(String(x.uid)) || deja.length >= MAX_VALIDATEURS_SITE) continue;
      vus.add(String(x.uid));
      deja.push({ uid: String(x.uid), nom: String(x.nom || "").replace(/\s+/g, " ").trim().slice(0, 80) });
    }
    if (deja.length) out[nom] = deja;
  }
  return out;
}

/** Valideurs désignés d'un site (anciens noms de sites reconnus) ; [] si aucun */
export function validateursDuSite(config, site) {
  const c = cleS(site);
  if (!c) return [];
  for (const [s, l] of Object.entries(config?.validateursSites || {})) if (s !== SITE_MOBILE && cleS(s) === c) return Array.isArray(l) ? l : [];
  return [];
}

/** Valideurs « là où il se trouve » dont le site du jour est ce site */
export function mobilesDuSite(config, site) {
  const c = cleS(site);
  if (!c) return [];
  return (config?.validateursSites?.[SITE_MOBILE] || []).filter((x) => cleS(config?.sitesMobiles?.[x.uid]) === c);
}

/** Tous les comptes valideurs (lecture des journées, accès aux Rations) */
export const validateurUids = (v) => [...new Set(Object.values(v || {}).flat().map((x) => x?.uid).filter(Boolean))];

/** Sites dont la personne est valideur */
export function sitesValidesPar(config, uid) {
  const fixes = Object.entries(config?.validateursSites || {}).filter(([s, l]) => s !== SITE_MOBILE && (l || []).some((x) => x.uid === uid)).map(([s]) => s);
  const mobile = (config?.validateursSites?.[SITE_MOBILE] || []).some((x) => x.uid === uid) ? config?.sitesMobiles?.[uid] : "";
  return mobile && !fixes.some((s) => cleS(s) === cleS(mobile)) ? [...fixes, siteActuel(mobile) || mobile] : fixes;
}

/**
 * Peut confirmer un pointage ou envoyer les rations de ce site :
 *  - la Direction et le support, toujours (suppléance) ;
 *  - sur un site avec valideur désigné, ce valideur seulement ;
 *  - sinon la règle d'avant (`general` : responsable du Pointage).
 */
export function peutValiderSite({ uid, direction = false, general = false }, config, site) {
  if (direction) return true;
  if (mobilesDuSite(config, site).some((x) => x.uid === uid)) return true;
  const l = validateursDuSite(config, site);
  if (l.length) return l.some((x) => x.uid === uid);
  return !!general;
}

/** Refus expliqué */
export function messageValidateur(config, site) {
  const l = [...validateursDuSite(config, site), ...mobilesDuSite(config, site)];
  const s = siteActuel(site) || site;
  if (!l.length) return "Réservé aux responsables du pointage.";
  return `À ${s}, les pointages et les rations sont validés par ${l.map((x) => x.nom).join(" ou ")}. La Direction peut le suppléer.`;
}
