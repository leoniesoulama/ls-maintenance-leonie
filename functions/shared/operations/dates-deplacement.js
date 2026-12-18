/**
 * Déplacement d'un véhicule vers un site (Opérations > Rotation) — demande de Mme SOULAMA du 18/12/2026 :
 * « permettre à James et Ibrahim Traoré de déplacer les véhicules, et poser les bonnes questions avant de valider
 * pour être sûr que les dates correspondent ».
 *
 * Réponses : date plus ancienne (au-delà de 24 h) et « Sortir du site » ouverts aux responsables des opérations et
 * aux coordinateurs ; avant d'enregistrer, l'application compare la date au pointage des chauffeurs et aux convois /
 * camions journaliers, fait confirmer la date et exige un motif ; un écart n'est PAS bloquant : la personne confirme
 * avec un motif et la Direction est prévenue.
 */
import { siteActuel } from "../sites.js";

const cleImmat = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const memeSite = (a, b) => siteActuel(a || "") === siteActuel(b || "");
const jour = (t) => new Date(t).toISOString().slice(0, 10);

/** Peut saisir une date de plus de 24 h dans le passé et sortir un véhicule du site : Direction, support, responsables des opérations, coordinateurs */
export function peutDateAncienne(u, cfg) {
  if (!u) return false;
  if (u.support === true || u.roleCaisse === "DG") return true;
  return [...(cfg?.responsables || []), ...(cfg?.coordinateurs || [])].some((x) => x?.uid === u.uid);
}

/** Véhicules d'une journée de pointage (matin, changement de camion, second service des porte-chars) */
function vehiculesJournee(j) {
  return [j?.details?.vehicule, j?.soir?.changement?.vehicule, j?.second?.details?.vehicule].filter(Boolean);
}

/**
 * Écarts entre un déplacement (immatriculation → site, à partir d'une date) et ce qui a été enregistré ailleurs :
 * pointage d'un chauffeur sur ce camion sur un autre site, convoi ou camion journalier d'un autre site.
 * Période : du jour de la date choisie à aujourd'hui. Une journée retournée ou un convoi annulé ne comptent pas.
 */
export function ecartsDeplacement({ immat, contexte, depuis, aujourdhui, journees = [], convois = [] }) {
  const k = cleImmat(immat);
  const debut = jour(depuis);
  const fin = aujourdhui || jour(Date.now());
  const dansPeriode = (d) => d && d >= debut && d <= fin;
  const ecarts = [];
  for (const j of journees) {
    if (!dansPeriode(j?.date) || j.etat === "retournee") continue;
    if (!vehiculesJournee(j).some((v) => cleImmat(v) === k)) continue;
    if (!j.site || memeSite(j.site, contexte)) continue;
    ecarts.push({ date: j.date, source: "pointage", site: siteActuel(j.site), detail: `Pointé sur ${siteActuel(j.site)} par ${j.nom || "un chauffeur"}${j.etat === "validee" ? " (confirmé)" : ""}` });
  }
  for (const c of convois) {
    const d = c?.date || (c?.departAt ? jour(c.departAt) : "");
    if (!dansPeriode(d) || c.statut === "annule") continue;
    if (!(c.vehicules || []).some((l) => cleImmat(l?.immat) === k)) continue;
    if (!c.contexte || memeSite(c.contexte, contexte)) continue;
    ecarts.push({ date: d, source: "convoi", site: siteActuel(c.contexte), detail: `${c.mode === "journee" ? "Camion journalier" : "Convoi"} ${c.id || ""} de ${siteActuel(c.contexte)}`.replace(/\s+/g, " ").trim() });
  }
  return ecarts.sort((a, b) => a.date.localeCompare(b.date));
}

/** Question posée avant d'enregistrer */
export function questionDate({ nom, contexte, at }) {
  const d = new Date(at);
  const date = Number.isFinite(d.getTime()) ? `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()} à ${String(d.getUTCHours()).padStart(2, "0")} h ${String(d.getUTCMinutes()).padStart(2, "0")}` : at;
  return `${nom || "Le véhicule"} est-il bien arrivé à ${contexte} le ${date} ?`;
}

export const MESSAGE_CONFIRMER_DATE = "Confirmez la date du déplacement (case « Je confirme la date ») et indiquez le motif.";

/**
 * Contrôle avant enregistrement : une date de plus de 24 h ou un écart avec le pointage / les convois exigent
 * la confirmation de la date et un motif (4 caractères au moins). L'écart n'est jamais bloquant au-delà.
 */
export function controlerConfirmation({ retro, ecarts = [], confirme, motif }) {
  if (!retro && !ecarts.length) return null;
  if (confirme !== true || String(motif || "").trim().length < 4) return MESSAGE_CONFIRMER_DATE;
  return null;
}

/** Message à la Direction quand un déplacement est confirmé malgré un écart */
export function messageEcartDirection({ nom, contexte, at, ecarts, par, motif }) {
  const liste = ecarts.slice(0, 6).map((e) => `${e.date.split("-").reverse().join("/")} : ${e.detail}`).join(" ; ");
  return {
    titre: "Déplacement de véhicule à vérifier",
    corps: `${par} a affecté ${nom} à ${contexte} depuis le ${String(at).slice(0, 10).split("-").reverse().join("/")} alors que ${liste}${ecarts.length > 6 ? ` (+${ecarts.length - 6})` : ""}. Motif : ${motif}`,
    tag: "deplacement-ecart",
  };
}
