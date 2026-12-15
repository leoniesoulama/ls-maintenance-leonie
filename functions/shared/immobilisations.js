// =============================================================
// Camions immobilisés (Mme SOULAMA, 15/12/2026) : « afficher les camions immobilisés, en panne ; par le pointage des
// chauffeurs déterminer aussi les immobilisations ; envoyer une notification de tous les camions immobilisés avec le
// nombre de jours et la cause ».
// Deux sources réunies, un camion une seule fois :
//  - la Maintenance : matériel indisponible (panne, attente de pièce, arrêt…) depuis le début de son épisode ;
//  - le pointage des chauffeurs : fin de journée « panne / arrêt qui a empêché la journée », ou matin « sans camion »
//    pour « Camion en panne » (camion = le dernier conduit par ce chauffeur). Une journée de travail complète sur le
//    camion après coup lève l'immobilisation vue au pointage.
// =============================================================
import { ETATS, estIndisponible, cleMateriel } from "./maintenance/etats.js";
import { libelleJourneeSoir, MOTIF_PANNE } from "./pointage/index.js";

export const JOURS_POINTAGE_IMMOBILISATION = 21;
const VALIDE = ["declaree", "validee"];
const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Nombre de jours d'immobilisation, jour de début compris */
export const joursDepuis = (debut, aujourdhui) => Math.max(1, Math.round((Date.parse(`${aujourdhui}T12:00:00Z`) - Date.parse(`${debut}T12:00:00Z`)) / 86400000) + 1);

/** Événements d'un camion tirés des journées de pointage : { cle, immat, date, type: travail | immobilise, cause, site, chauffeur } */
export function evenementsPointage(jours = []) {
  const ev = [];
  const dernierCamion = new Map(); // chauffeur → dernier camion conduit
  const tries = [...jours].filter((j) => VALIDE.includes(j.etat)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const j of tries) {
    const immat = j.details?.vehicule || "";
    const qui = j.cle || j.nom;
    const base = { date: j.date, site: j.site || "", chauffeur: j.nom || "" };
    if (immat) {
      const journee = j.soir?.journee;
      if (journee && journee.complete === false && journee.empeche !== false && journee.reponse !== "oui") {
        ev.push({ ...base, cle: cleMateriel(immat), immat, type: "immobilise", cause: libelleJourneeSoir(journee) || "Panne déclarée en fin de journée" });
      } else if (j.situation === "en_fonction_camion") {
        ev.push({ ...base, cle: cleMateriel(immat), immat, type: "travail" });
      }
      dernierCamion.set(qui, immat);
    } else if (j.situation === "sans_camion" && j.details?.motif === MOTIF_PANNE && dernierCamion.has(qui)) {
      const im = dernierCamion.get(qui);
      ev.push({ ...base, cle: cleMateriel(im), immat: im, type: "immobilise", cause: "Camion en panne (déclaré au pointage du matin)" });
    }
  }
  return ev;
}

/** Immobilisations vues au pointage : Map clé → { immat, depuis, cause, site, chauffeur } (la dernière série sans travail) */
export function immobilisationsPointage(jours = []) {
  const parCamion = new Map();
  for (const e of evenementsPointage(jours)) {
    if (!parCamion.has(e.cle)) parCamion.set(e.cle, []);
    parCamion.get(e.cle).push(e);
  }
  const res = new Map();
  for (const [cle, l] of parCamion) {
    // Un camion au travail et en panne le même jour : la panne l'emporte (journée non complète)
    const parJour = new Map();
    for (const e of l) if (!parJour.has(e.date) || e.type === "immobilise") parJour.set(e.date, e);
    const suite = [...parJour.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (suite[suite.length - 1]?.type !== "immobilise") continue;
    let i = suite.length - 1;
    while (i > 0 && suite[i - 1].type === "immobilise") i--;
    const dernier = suite[suite.length - 1];
    res.set(cle, { immat: dernier.immat, depuis: suite[i].date, cause: dernier.cause, site: dernier.site, chauffeur: dernier.chauffeur });
  }
  return res;
}

/**
 * Liste des camions immobilisés : [{ immat, site, depuis, jours, cause, sources: ["maintenance" | "pointage"], etat, chauffeur }]
 * `parc` = mnt_parc (Maintenance) ; `jours` = journées de pointage récentes ; `retires` = clés des engins retirés de la flotte.
 */
export function listeImmobilisations({ parc = [], jours = [], aujourdhui, retires = new Set() }) {
  const res = new Map();
  for (const m of parc) {
    if (m.retire || !estIndisponible(m.etat)) continue;
    const cle = m.cle || cleMateriel(m.immat);
    if (retires.has(cle)) continue;
    const debut = m.episode?.debut || m.depuis;
    const depuis = typeof debut === "number" ? jourDe(debut) : String(debut || aujourdhui).slice(0, 10);
    res.set(cle, { immat: m.immat || cle, site: m.site || "", depuis, cause: m.motif || ETATS[m.etat]?.nom || "Indisponible", etat: m.etat, sources: ["maintenance"], chauffeur: "" });
  }
  for (const [cle, p] of immobilisationsPointage(jours)) {
    if (retires.has(cle)) continue;
    const x = res.get(cle);
    if (x) {
      x.sources.push("pointage");
      if (p.depuis < x.depuis) x.depuis = p.depuis;
      x.chauffeur = p.chauffeur;
      if (!x.site) x.site = p.site;
    } else {
      res.set(cle, { immat: p.immat, site: p.site, depuis: p.depuis, cause: p.cause, etat: "", sources: ["pointage"], chauffeur: p.chauffeur });
    }
  }
  return [...res.values()].map((x) => ({ ...x, jours: joursDepuis(x.depuis, aujourdhui) }))
    .sort((a, b) => b.jours - a.jours || String(a.site).localeCompare(String(b.site)) || String(a.immat).localeCompare(String(b.immat)));
}

/** Texte de la notification : une ligne par camion « AA-123-BB (Tongon) : 5 j · cause » */
export function texteImmobilisations(liste = []) {
  if (!liste.length) return "Aucun camion immobilisé.";
  return liste.map((x) => `${x.immat}${x.site ? ` (${x.site})` : ""} : ${x.jours} j · ${x.cause}${x.sources.length === 1 && x.sources[0] === "pointage" ? " [pointage]" : ""}`).join(" ; ");
}
