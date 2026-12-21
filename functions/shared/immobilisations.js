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
import { estTravail } from "./planning/grille.js";

export const JOURS_POINTAGE_IMMOBILISATION = 21;
/** Fenêtre des preuves de travail (18/12/2026) : un camion « en panne » depuis longtemps peut avoir travaillé il y a des semaines */
export const JOURS_PREUVES_TRAVAIL = 120;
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

/**
 * Immobilisations vues au pointage : Map clé → { immat, depuis, cause, site, chauffeur } (la dernière série sans travail).
 * `reparations` : Map clé → jour (AAAA-MM-JJ) où la Maintenance a déclaré le camion « Réparé » (16/12/2026) : les pannes
 * vues au pointage jusqu'à ce jour-là sont levées.
 */
export function immobilisationsPointage(jours = [], reparations = new Map()) {
  const parCamion = new Map();
  for (const e of evenementsPointage(jours)) {
    if (e.type === "immobilise" && reparations.get(e.cle) && reparations.get(e.cle) >= e.date) continue;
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

/** Dernier jour de travail vu au pointage par camion (journée « en fonction avec camion » sans panne ce jour-là) : Map clé → { date, chauffeur, site } */
export function derniersTravaux(jours = []) {
  const ev = evenementsPointage(jours);
  const pannes = new Set(ev.filter((e) => e.type === "immobilise").map((e) => `${e.cle}|${e.date}`));
  const res = new Map();
  for (const e of ev) {
    if (e.type !== "travail" || pannes.has(`${e.cle}|${e.date}`)) continue;
    const x = res.get(e.cle);
    if (!x || x.date < e.date) res.set(e.cle, { date: e.date, chauffeur: e.chauffeur, site: e.site });
  }
  return res;
}

/**
 * Autres preuves de travail d'un camion (18/12/2026, Mme SOULAMA : « des camions en immobilisation maintenance pour de
 * longue durée, pourtant ils ont travaillé ») : convois partis, clôture du soir du superviseur (« a travaillé »),
 * bennages, planning du Drive ou recopié du pointage (case de travail portant le camion, jusqu'à aujourd'hui).
 * → [{ cle, immat, date, source, qui, site }]
 */
export function preuvesTravail({ convois = [], clotures = [], bennages = [], lignesPlanning = [], aujourdhui } = {}) {
  const out = [];
  const add = (immat, date, source, qui = "", site = "") => {
    const cle = cleMateriel(immat);
    if (cle && /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) && (!aujourdhui || date <= aujourdhui)) out.push({ cle, immat, date, source, qui, site });
  };
  for (const c of convois) {
    if (!["en_route", "arrive"].includes(c.statut)) continue;
    const date = c.date || (c.departAt ? jourDe(c.departAt) : "");
    for (const v of c.vehicules || []) add(v.immat, date, c.mode === "journee" ? "Camion journalier" : `Convoi ${c.id || ""}`.trim(), v.chauffeurNom || "", c.contexte || "");
  }
  for (const k of clotures) for (const v of k.vehicules || []) if (v.decision?.travaille) add(v.plaque || v.cle, k.date, "Clôture du soir du superviseur", k.par?.nom || "", k.site || "");
  for (const b of bennages) if (!b.annule) add(b.immat, b.date, "Bennage", b.par?.nom || "", b.site || "");
  for (const l of lignesPlanning) {
    for (const [jj, x] of Object.entries(l.j || {})) {
      if (!x?.e || !estTravail(x.c) || !["drive", "pointage"].includes(x.src)) continue;
      add(x.e, `${l.mois}-${String(jj).padStart(2, "0")}`, x.src === "drive" ? "Planning du superviseur (Drive)" : "Planning (pointage)", l.nom || "", x.s || "");
    }
  }
  return out;
}

/**
 * Camions immobilisés et états à vérifier.
 * - `liste` : [{ immat, site, depuis, jours, cause, sources: ["maintenance" | "pointage"], etat, chauffeur }]
 * - `aVerifier` : indisponibles à la Maintenance mais pointés au travail par un chauffeur après le début de la panne
 *   (sans panne déclarée depuis) : l'état de la Maintenance n'a sans doute pas été remis à jour ; ils ne comptent
 *   pas parmi les immobilisés. [{ immat, site, depuis, jours, cause, etat, dernierTravail, chauffeur }]
 * `parc` = mnt_parc (Maintenance) ; `jours` = journées de pointage récentes ; `retires` = clés des engins retirés.
 */
export function analyseImmobilisations({ parc = [], jours = [], aujourdhui, retires = new Set(), preuves = [], joursVehicules = [] }) {
  const res = new Map();
  const aVerifier = [];
  // Pointage récent (21 j) + pointage des camions en panne sur la fenêtre longue + autres preuves (convois, clôtures, bennages, Drive)
  const travaux = derniersTravaux([...jours, ...joursVehicules]);
  for (const t of travaux.values()) t.source = "Pointage du chauffeur";
  for (const p of preuves) {
    const x = travaux.get(p.cle);
    if (!x || x.date < p.date) travaux.set(p.cle, { date: p.date, chauffeur: p.qui, site: p.site, source: p.source });
  }
  // « Réparé » déclaré par la Maintenance (16/12/2026) : lève les pannes vues au pointage jusqu'à ce jour
  const reparations = new Map(parc.filter((m) => m.repareLe).map((m) => [m.cle || cleMateriel(m.immat), jourDe(m.repareLe)]));
  const pannesPointage = immobilisationsPointage(jours, reparations);
  for (const m of parc) {
    if (m.retire || !estIndisponible(m.etat)) continue;
    const cle = m.cle || cleMateriel(m.immat);
    if (retires.has(cle)) continue;
    const debut = m.episode?.debut || m.depuis;
    const depuis = typeof debut === "number" ? jourDe(debut) : String(debut || aujourdhui).slice(0, 10);
    const x = { immat: m.immat || cle, site: m.site || "", depuis, cause: m.motif || ETATS[m.etat]?.nom || "Indisponible", etat: m.etat, sources: ["maintenance"], chauffeur: "", panne: m.panneActive || null };
    const t = travaux.get(cle);
    if (t && t.date > depuis && !pannesPointage.has(cle)) {
      aVerifier.push({ ...x, jours: joursDepuis(depuis, aujourdhui), dernierTravail: t.date, preuve: t.source || "Pointage du chauffeur", chauffeur: t.chauffeur, site: x.site || t.site });
      continue;
    }
    res.set(cle, x);
  }
  for (const [cle, p] of pannesPointage) {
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
  const liste = [...res.values()].map((x) => ({ ...x, jours: joursDepuis(x.depuis, aujourdhui) }))
    .sort((a, b) => b.jours - a.jours || String(a.site).localeCompare(String(b.site)) || String(a.immat).localeCompare(String(b.immat)));
  aVerifier.sort((a, b) => String(a.site).localeCompare(String(b.site)) || String(a.immat).localeCompare(String(b.immat)));
  return { liste, aVerifier };
}

/** Liste des camions immobilisés seule (voir analyseImmobilisations) */
export const listeImmobilisations = (args) => analyseImmobilisations(args).liste;

/** Texte des états à mettre à jour : « AA-1 (Tongon) : en panne depuis le 18/10, pointé au travail le 15/12 » */
export function texteAVerifier(liste = []) {
  const jj = (d) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`;
  return liste.map((x) => `${x.immat}${x.site ? ` (${x.site})` : ""} : ${ETATS[x.etat]?.nom?.toLowerCase() || "indisponible"} depuis le ${jj(x.depuis)}, au travail le ${jj(x.dernierTravail)} (${(x.preuve || "pointage").toLowerCase()})`).join(" ; ");
}

/** Texte de la notification : une ligne par camion « AA-123-BB (Tongon) : 5 j · cause » */
export function texteImmobilisations(liste = []) {
  if (!liste.length) return "Aucun camion immobilisé.";
  return liste.map((x) => `${x.immat}${x.site ? ` (${x.site})` : ""} : ${x.jours} j · ${x.cause}${x.sources.length === 1 && x.sources[0] === "pointage" ? " [pointage]" : ""}${x.maintenancier ? ` · ${x.maintenancier}` : ""}`).join(" ; ");
}
