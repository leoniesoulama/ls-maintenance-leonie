// =============================================================
// Rations et plats de la Caisse : pointage confirmé exigé (processus de Mme SOULAMA, décision de David du 08/11/2026).
// 1. la RH planifie la personne sur le site (module Planning) ;
// 2. le superviseur la pointe et confirme sa journée (module Pointage) : il atteste qu'elle est là ;
// 3. alors seulement une demande de ration ou de plat peut être faite pour elle, ce jour-là, sur ce site.
// Sans planning ni pointage confirmé, la demande est impossible. Logique pure (aucune dépendance Firebase).
// =============================================================
import { LIBELLES_BLOCAGE_MAINTENANCE, CONSEILS_BLOCAGE_MAINTENANCE } from "./maintenance.js";
import { nourrituresDatees } from "../planning/grille.js";
import { cleSansOrdre } from "../planning/index.js";
import { SITE_SIEGE, HORS_SITE, baremeDu } from "./index.js";

/** Natures de la Caisse soumises au pointage confirmé : ration, plat (repas) et frais de route (David, 10/11/2026) */
export const TYPES_PRESENCE = ["ration", "repas", "route"];
/**
 * Frais de route : le chauffeur doit être pointé et confirmé le jour du trajet ; il roule entre deux sites, donc ni le site de
 * la demande ni le siège ne sont comparés, et les lots de rations du Pointage ne le concernent pas.
 */
export const estRoute = (d) => d?.type === "route";
export const exigePresence = (type) => TYPES_PRESENCE.includes(type);
/** Situations qui ne se rattachent pas à un seul site (deux sites, déplacement) : le site n'est pas comparé */
const SANS_SITE_UNIQUE = ["mixte", "mission"];

const jourValide = (j) => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ""));
/** Clé nom + date, quel que soit l'ordre des mots du nom */
export const clePresence = (nom, date) => `${date}|${cleSansOrdre(nom)}`;

/** Personnes nourries par la demande avec leur jour (ration et plat seulement) */
export const nourrituresAPointer = (d) => (!exigePresence(d?.type) ? []
  : estRoute(d) ? (Array.isArray(d.lignes) ? d.lignes : []).filter((l) => l?.benef).map((l) => ({ nom: String(l.benef).toUpperCase().trim(), date: l.date || "" }))
    : nourrituresDatees(d));
/** Jours à vérifier dans le pointage (30 au plus : limite d'une requête) */
export const datesAPointer = (d) => [...new Set(nourrituresAPointer(d).map((x) => x.date).filter(jourValide))].sort().slice(0, 30);

/** Index des journées du pointage par nom et date ; une journée confirmée l'emporte sur une autre du même nom */
export function indexPresences(jours = []) {
  const m = new Map();
  for (const j of jours) {
    if (!j?.nom || !jourValide(j.date)) continue;
    const k = clePresence(j.nom, j.date);
    if (!m.has(k) || (j.etat === "validee" && m.get(k).etat !== "validee")) m.set(k, j);
  }
  return m;
}

/**
 * Présence d'une journée du pointage : { ok, libelle }. Confirmée par le responsable, présente (ni congé, ni malade hors site,
 * ni au siège) et, si la demande porte des sites, pointée sur l'un d'eux.
 */
/**
 * Fin de journée exigée (Mme SOULAMA, 12/12/2026) : le chauffeur avec un camion ou un engin confirme sa journée le soir avec
 * le compteur, sinon pas de ration. À partir du 13/12/2026 (les journées d'avant ne sont pas bloquées après coup).
 */
export const DEBUT_SOIR_EXIGE = "2026-12-13";
const soirEtat = (j) => j?.soirEtat ?? j?.soir?.etat ?? "";
export const soirManquant = (j) => j?.situation === "en_fonction_camion" && String(j?.date || "") >= DEBUT_SOIR_EXIGE && soirEtat(j) !== "declaree";
/** Camion en panne ce jour-là (déclaré le soir, ou le matin « sans camion : camion en panne ») */
export const enPanne = (j) => !!(j?.panne || j?.soir?.panne || j?.details?.motif === "Camion en panne");

export function presenceNourriture(j, sitesDemande = [], route = false) {
  if (!j || !j.situation || j.etat === "attendu") return { ok: false, libelle: "pas pointé(e) ce jour" };
  if (j.etat !== "validee") return { ok: false, libelle: "pointage pas encore confirmé par le superviseur" };
  if (j.situation === "conge") return { ok: false, libelle: "en congé ou permission au pointage" };
  if (route) return j.situation === "malade" ? { ok: false, libelle: "malade au pointage" } : { ok: true, libelle: "" };
  if (soirManquant(j)) return { ok: false, libelle: "fin de journée pas pointée le soir avec le compteur" };
  // Service Maintenance (26/12/2026) : pointage du soir et au moins une saisie dans la journée
  if (j.maintenance) return { ok: false, libelle: LIBELLES_BLOCAGE_MAINTENANCE[j.maintenance] || LIBELLES_BLOCAGE_MAINTENANCE.saisie };
  // Réparation à confirmer (30/12/2026)
  if (j.reparation) return { ok: false, libelle: j.reparation };
  // Rotation (15/12/2026) : un chauffeur au-delà de 14 jours de présence dans sa rotation n'a plus de ration
  if (j.finRotation) return { ok: false, libelle: "au-delà des jours de la rotation : 12 jours à Tongon, 14 jours ailleurs (repos à prendre)" };
  if (j.situation === "malade" && (!j.site || j.site === HORS_SITE)) return { ok: false, libelle: "malade hors site au pointage" };
  if (j.site === SITE_SIEGE) return { ok: false, libelle: "pointé(e) au siège" };
  const sites = (sitesDemande || []).filter(Boolean);
  if (sites.length && j.site && !SANS_SITE_UNIQUE.includes(j.situation) && !sites.includes(j.site)) return { ok: false, libelle: `pointé(e) à ${j.site}` };
  return { ok: true, libelle: "" };
}

const sitesDe = (d) => (Array.isArray(d?.sites) && d.sites.length ? d.sites : d?.site ? String(d.site).split(",").map((s) => s.trim()) : []).filter(Boolean);

/**
 * Personnes de la demande sans pointage confirmé : [{ nom, date, libelle }].
 * `engages` : clés `clePresence` des journées déjà payées par un lot de rations du Pointage (pas deux fois).
 */
export function refusPresence(d, index = new Map(), engages = new Set()) {
  const route = estRoute(d);
  const sites = route ? [] : sitesDe(d);
  if (route) engages = new Set();
  const r = [];
  for (const x of nourrituresAPointer(d)) {
    if (!jourValide(x.date)) { r.push({ ...x, libelle: "date à indiquer" }); continue; }
    const k = clePresence(x.nom, x.date);
    const p = presenceNourriture(index.get(k), sites, route);
    if (!p.ok) r.push({ ...x, libelle: p.libelle });
    else if (engages.has(k)) r.push({ ...x, libelle: "journée déjà dans un lot de rations du Pointage" });
  }
  // Camion en panne ce jour-là : la ration est réduite (2 500 F au barème) ; une ligne au-delà est refusée
  if (d?.type === "ration") {
    for (const l of Array.isArray(d.lignes) ? d.lignes : []) {
      const date = l?.date || d.date;
      if (!l?.benef || !jourValide(date)) continue;
      const j = index.get(clePresence(l.benef, date));
      const plafond = baremeDu(date)?.reduit;
      if (j && enPanne(j) && plafond && Number(l.mt) > plafond) {
        r.push({ nom: String(l.benef).toUpperCase().trim(), date, libelle: `camion en panne ce jour : ration de ${plafond.toLocaleString("fr-FR")} F au plus` });
      } else if (j?.bachage && Number(l.mt) > 1000) {
        // Bâcheur / débâcheur (23/12/2026) : 1 000 F au plus
        r.push({ nom: String(l.benef).toUpperCase().trim(), date, libelle: "bâcheur / débâcheur ce jour : ration de 1 000 F au plus" });
      } else if (j?.camionPartage && plafond && Number(l.mt) > plafond) {
        // Tongon (17/12/2026) : deuxième chauffeur sur un camion : 2 500 F au plus
        r.push({ nom: String(l.benef).toUpperCase().trim(), date, libelle: `deuxième chauffeur sur le camion ce jour : ration de ${plafond.toLocaleString("fr-FR")} F au plus` });
      }
    }
  }
  return r;
}

/** Personnes proposées pour une ration ou un plat ce jour-là : pointées et confirmées (sur les sites de la demande) */
export function presentsLe(personnes = [], index = new Map(), date, sitesDemande = [], engages = new Set(), route = false) {
  if (!jourValide(date)) return [];
  return personnes.filter((p) => {
    const k = clePresence(p.nom, date);
    return presenceNourriture(index.get(k), route ? [] : sitesDemande, route).ok && (route || !engages.has(k));
  });
}

/**
 * Personnes proposées, complétées par le pointage lui-même (v375, 07/12/2026 : « une personne pointée n'est toujours pas
 * proposée ») : une journée confirmée et valable dont le nom ne correspond à personne de la liste du personnel (personne
 * renommée, tiret, homonyme, absente de la liste) est ajoutée telle qu'elle a été pointée, au lieu de disparaître.
 * Le serveur contrôle la ration sur le pointage, pas sur la liste : ces personnes y sont acceptées.
 */
export function presentsAvecPointage(personnes = [], jours = [], date, sitesDemande = [], engages = new Set(), route = false) {
  const base = presentsLe(personnes, indexPresences(jours), date, sitesDemande, engages, route);
  if (!jourValide(date) || route) return base;
  const connus = new Set(personnes.map((p) => cleSansOrdre(p.nom)));
  const vus = new Set();
  const ajouts = [];
  for (const j of jours) {
    if (j?.date !== date || !j.nom) continue;
    const c = cleSansOrdre(j.nom);
    if (connus.has(c) || vus.has(c)) continue;
    const k = clePresence(j.nom, date);
    if (!presenceNourriture(j, sitesDemande).ok || engages.has(k)) continue;
    vus.add(c);
    const ici = (sitesDemande || []).includes(j.site);
    ajouts.push({ nom: String(j.nom).toUpperCase().trim(), poste: j.fonction || "", site: j.site || "",
      groupe: ici ? `📍 Personnel de ${j.site}` : "Pointé(e) ce jour (nom hors liste du personnel)", depuisPointage: true });
  }
  return [...base, ...ajouts];
}

const ligne = (x) => `${x.nom}${x.date && jourValide(x.date) ? ` le ${x.date.split("-").reverse().join("/")}` : ""} (${x.libelle})`;
export const listeRefusPresence = (refus) => refus.map(ligne).join(", ");
export const texteRefusPresence = (refus, type = "") =>
  `${type === "route" ? "Frais de route impossibles" : "Ration ou plat impossible"} sans pointage confirmé : ${listeRefusPresence(refus)}. La RH planifie la personne, le superviseur la pointe et confirme sa journée, puis la demande peut être faite.`;

const jj = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d.split("-").reverse().join("/") : "ce jour");
/**
 * Pourquoi une personne est (ou n'est pas) proposée pour une ration ou un plat ce jour-là : { ok, raison, conseil }.
 * Texte pour l'écran (08/11/2026 : refus toujours expliqués clairement, avec la marche à suivre).
 */
export function explicationPresence(j, date, sitesDemande = [], engage = false, route = false) {
  const le = jj(date);
  const sites = route ? [] : (sitesDemande || []).filter(Boolean);
  if (!j || !j.situation || j.etat === "attendu" || j.etat === "non_renseignee") {
    return { ok: false, raison: `Pas pointé(e) le ${le}.`, conseil: "Le superviseur doit d'abord la pointer (Pointage → Équipe du jour → « Pointer pour lui / elle »), puis confirmer sa journée." };
  }
  if (j.etat === "retournee") return { ok: false, raison: `Pointage du ${le} retourné par le superviseur.`, conseil: "La journée doit être corrigée puis confirmée par le superviseur." };
  if (j.etat !== "validee") return { ok: false, raison: `Pointé(e) le ${le}, mais la journée n'est pas encore confirmée.`, conseil: "Le superviseur doit confirmer sa journée (Pointage → Équipe du jour → « Confirmer »). Touchez ensuite « Revérifier le pointage »." };
  const p = presenceNourriture(j, sites, route);
  if (!p.ok && route) {
    if (j.situation === "conge") return { ok: false, raison: `En congé ou permission le ${le} selon le pointage.`, conseil: "Pas de frais de route un jour de congé." };
    return { ok: false, raison: `Malade le ${le} selon le pointage.`, conseil: "Pas de frais de route un jour de maladie." };
  }
  if (!p.ok) {
    if (j.finRotation) return { ok: false, raison: `Le ${le}, au-delà des jours de sa rotation (12 jours à Tongon, 14 jours ailleurs).`, conseil: "Après la fin de la rotation (13e jour à Tongon, 15e ailleurs), le chauffeur sort de la liste des rations : il doit partir en repos (transport « Départ en repos »)." };
    if (j.reparation) return { ok: false, raison: `Ration en attente : ${j.reparation}.`, conseil: "La personne répond « Oui, réparé » ou « Non » dans « Réparations à confirmer » (notification reçue, ou Accueil). La ration revient dès la réponse." };
    if (j.maintenance) return { ok: false, raison: j.maintenance === "soir" ? `Maintenancier : fin de journée du ${le} pas pointée le soir.` : `Maintenancier : aucune donnée saisie dans l'application le ${le}.`, conseil: CONSEILS_BLOCAGE_MAINTENANCE[j.maintenance] || CONSEILS_BLOCAGE_MAINTENANCE.saisie };
    if (soirManquant(j)) return { ok: false, raison: `Fin de journée du ${le} pas pointée le soir.`, conseil: "Le chauffeur (ou son superviseur) pointe la fin de journée avec le kilométrage du camion ou de l'engin. Sans cela, pas de ration." };
    if (j.situation === "conge") return { ok: false, raison: `En congé ou permission le ${le} selon le pointage.`, conseil: "Pas de ration ni de plat un jour de congé." };
    if (j.situation === "malade") return { ok: false, raison: `Malade hors site le ${le} selon le pointage.`, conseil: "Pas de ration ni de plat hors site." };
    if (j.site === SITE_SIEGE) return { ok: false, raison: `Pointé(e) au siège le ${le}.`, conseil: "Pas de ration ni de plat au siège." };
    return { ok: false, raison: `Pointé(e) à ${j.site} le ${le}, pas sur ${sites.join(", ")}.`, conseil: `Faites une demande séparée sur le site ${j.site} (une demande par site).` };
  }
  if (engage && !route) return { ok: false, raison: `Sa journée du ${le} est déjà dans un lot de rations du Pointage.`, conseil: "Elle est déjà payée par ce lot : pas de seconde ration." };
  if (enPanne(j)) return { ok: true, raison: `Pointé(e) et confirmé(e) le ${le}${j.site ? ` à ${j.site}` : ""}, camion en panne : elle est proposée, ration réduite.`, conseil: `Ration de ${(baremeDu(date)?.reduit || 2500).toLocaleString("fr-FR")} F au plus ce jour-là.` };
  return { ok: true, raison: `Pointé(e) et confirmé(e) le ${le}${j.site ? ` à ${j.site}` : ""} : elle est proposée.`, conseil: "" };
}
