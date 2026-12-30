// =============================================================
// Rapport caméras (v620, demande de Mme SOULAMA du 30/12/2026) : « Mpayoulou et son collègue doivent avoir leur propre
// module où ils font le rapport des différents convois, très épuré comme le module opérateur : le comportement du chauffeur,
// les ÉPI et surtout la fatigue ; et bien sûr, quel chauffeur avec quel camion. »
// Une ligne par camion du jour (pointé avec ce camion, ou parti en convoi) avec son chauffeur ; un rapport = une observation
// « comportement » sans mission (suivi_evenements, camera: true) : elle compte comme les observations des missions dans le
// dossier RH et le classement du soir. Logique pure, sans Firebase.
// =============================================================
import {
  APPRECIATIONS, EPI_CHAUFFEUR, ETATS_EPI, RISQUES_CONDUITE, MESURES_COMPORTEMENT, nettoyerComportement, controlerComportement,
  appreciationMinimale, epiManquants, resumeComportement, normPlaque, cleConducteur,
} from "./index.js";

export { APPRECIATIONS, EPI_CHAUFFEUR, ETATS_EPI, MESURES_COMPORTEMENT };

/** Fatigue vue à la caméra intérieure ; chaque niveau impose une appréciation minimale */
export const FATIGUES = {
  eveille: { libelle: "Bien éveillé", aide: "Regard sur la route, attentif", couleur: "#059669", rang: 0, minimum: "bon" },
  signes: { libelle: "Quelques signes", aide: "Bâille, se frotte les yeux", couleur: "#D97706", rang: 1, minimum: "ameliorer" },
  fatigue: { libelle: "Fatigué", aide: "Paupières lourdes, regard vide", couleur: "#EA580C", rang: 2, minimum: "risque" },
  somnolent: { libelle: "S'endort au volant", aide: "Yeux qui se ferment, tête qui tombe", couleur: "#DC2626", rang: 3, minimum: "danger" },
};
/** Comportements proposés (la fatigue a sa propre question) */
export const COMPORTEMENTS_CAMERA = RISQUES_CONDUITE.filter((x) => x.cle !== "fatigue");
export const MESSAGE_SOMNOLENT = "Le chauffeur s'endort : faites arrêter le camion tout de suite (« Arrêt demandé » ou « Chauffeur appelé »).";

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const rangApp = (k) => APPRECIATIONS[k]?.rang ?? 0;

/** Appréciation la plus favorable possible d'après ce qui est coché et la fatigue */
export function appreciationMinimaleCamera(c, fatigue) {
  const a = appreciationMinimale(c);
  const f = FATIGUES[fatigue]?.minimum || "bon";
  return rangApp(f) > rangApp(a) ? f : a;
}

export function nettoyerObservationCamera(o) {
  const fatigue = FATIGUES[o?.fatigue] ? o.fatigue : "";
  const chauffeur = texte(o?.chauffeur, 80).toUpperCase();
  const c = nettoyerComportement({ ...(o?.comportement || {}), conducteur: chauffeur });
  // Fatigué ou pire : la somnolence apparaît aussi parmi les comportements relevés (dossier RH, classement)
  c.risques = c.risques.filter((k) => k !== "fatigue");
  if (FATIGUES[fatigue]?.rang >= 2) c.risques.push("fatigue");
  return {
    immat: texte(o?.immat, 30).toUpperCase(),
    chauffeur,
    site: texte(o?.site, 60),
    service: o?.service === "nuit" ? "nuit" : "jour",
    convoi: texte(o?.convoi, 60),
    fatigue,
    comportement: c,
    note: texte(o?.note, 300),
  };
}

export function controlerObservationCamera(o) {
  const ko = [];
  if (!o.immat) ko.push("Le camion");
  if (!o.chauffeur) ko.push("Le chauffeur");
  if (!o.fatigue) ko.push("La fatigue du chauffeur");
  const c = o.comportement || {};
  for (const m of controlerComportement(c)) {
    if (/Le chauffeur observé/.test(m)) continue;
    if (/ne peut pas être meilleure/.test(m)) continue; // recalculé ci-dessous avec la fatigue
    ko.push(m);
  }
  if (c.appreciation) {
    const min = appreciationMinimaleCamera(c, o.fatigue);
    if (rangApp(c.appreciation) < rangApp(min)) ko.push(`Avec ce qui est coché, l'appréciation ne peut pas être meilleure que « ${APPRECIATIONS[min].libelle} »`);
  }
  if (o.fatigue === "somnolent" && !(c.mesures || []).some((m) => m === "Arrêt demandé" || m === "Chauffeur appelé")) ko.push(MESSAGE_SOMNOLENT);
  return ko;
}

/** Faut-il prévenir les Opérations tout de suite ? Danger, à risque, ou fatigue marquée */
export const alerteObservation = (o) => ["risque", "danger"].includes(o?.comportement?.appreciation) || FATIGUES[o?.fatigue]?.rang >= 2;
export const urgenteObservation = (o) => o?.comportement?.appreciation === "danger" || o?.fatigue === "somnolent";

/** Phrase courte : « Fatigué · À risque — téléphone en main, gilet : non » */
export function resumeObservation(o) {
  const f = FATIGUES[o?.fatigue]?.libelle;
  const r = resumeComportement({ ...(o?.comportement || {}), risques: (o?.comportement?.risques || []).filter((k) => k !== "fatigue") });
  return [f ? `Fatigue : ${f.toLowerCase()}` : "", r].filter(Boolean).join(" · ");
}

export function titreAlerteObservation(o) {
  const quoi = o.fatigue === "somnolent" ? "🚨 Chauffeur qui s'endort"
    : o.comportement?.appreciation === "danger" ? "🚨 Danger immédiat"
      : FATIGUES[o.fatigue]?.rang >= 2 ? "⚠️ Chauffeur fatigué"
        : APPRECIATIONS[o.comportement?.appreciation]?.libelle || "Observation";
  return `${quoi} — ${o.chauffeur} (${o.immat})`;
}

const SITUATIONS_CAMION = new Set(["en_fonction_camion", "mixte", "demi_journee"]);

/**
 * Camions du jour avec leur chauffeur : journées pointées avec un camion (matin, changement de camion, second service des
 * porte-chars ; pas les journées retournées) et convois partis ce jour-là (chauffeur, suppléant). Un camion une fois.
 * observations : observations « caméra » du jour (non annulées) → dernière observation et nombre par camion.
 */
export function camionsDuJour({ jours = [], convois = [], observations = [] } = {}) {
  const par = new Map();
  const ajouter = (immat, nom, { site = "", service = "jour", source, convoi = "", trajet = "" } = {}) => {
    const k = normPlaque(immat);
    if (!k) return;
    if (!par.has(k)) par.set(k, { cle: k, immat: String(immat).toUpperCase(), site: "", services: new Set(), chauffeurs: [], sources: new Set(), convoi: "", trajet: "" });
    const l = par.get(k);
    if (site && !l.site) l.site = site;
    l.services.add(service === "nuit" ? "nuit" : "jour");
    if (source) l.sources.add(source);
    if (convoi && !l.convoi) { l.convoi = convoi; l.trajet = trajet; }
    const n = String(nom || "").trim().toUpperCase();
    if (n && !l.chauffeurs.some((c) => cleConducteur(c) === cleConducteur(n))) l.chauffeurs.push(n);
  };
  for (const j of jours) {
    if (!j || j.etat === "retournee") continue;
    const nom = j.nom || "";
    if (SITUATIONS_CAMION.has(j.situation) && j.details?.vehicule) ajouter(j.details.vehicule, nom, { site: j.site, service: j.service, source: "Pointage" });
    if (j.soir?.changement?.vehicule) ajouter(j.soir.changement.vehicule, nom, { site: j.site, service: j.service, source: "Pointage (changement de camion)" });
    if (j.second && j.second.etat !== "retournee" && j.second.details?.vehicule) ajouter(j.second.details.vehicule, nom, { site: j.second.site || j.site, service: j.second.service, source: "Pointage (second service)" });
  }
  for (const c of convois) {
    if (!c || c.reprise || !["en_route", "arrive"].includes(c.statut)) continue;
    const trajet = [c.depart, c.destination].filter(Boolean).join(" → ");
    for (const v of c.vehicules || []) {
      const nom = v.suppleantNom || v.suppleant || v.chauffeurNom || v.chauffeur;
      ajouter(v.immat, nom, { site: c.contexte || c.site || "", source: `Convoi ${c.numero || c.id || ""}`.trim(), convoi: c.numero || c.id || "", trajet });
    }
  }
  const obs = observations.filter((o) => o && !o.annule).sort((a, b) => (b.at || 0) - (a.at || 0));
  return [...par.values()].map((l) => {
    const siennes = obs.filter((o) => normPlaque(o.plaque || o.immat) === l.cle);
    return {
      ...l, services: [...l.services], sources: [...l.sources],
      derniere: siennes[0] || null, nombre: siennes.length,
    };
  }).sort((a, b) => (a.site || "~").localeCompare(b.site || "~") || a.immat.localeCompare(b.immat));
}

/** État des trois cases d'une ligne : comportement, ÉPI, fatigue (null = pas encore observé aujourd'hui) */
export function casesObservation(o) {
  if (!o) return null;
  const c = o.comportement || {};
  const manquants = epiManquants(c);
  return {
    comportement: c.appreciation || "",
    epi: manquants.length ? "non" : Object.values(c.epi || {}).some((v) => v === "oui") ? "oui" : "nv",
    epiManquants: manquants.map((x) => x.libelle),
    fatigue: o.fatigue || "",
  };
}

export function chiffresCamera(camions = [], observations = []) {
  const obs = observations.filter((o) => o && !o.annule);
  return {
    camions: camions.length,
    observes: camions.filter((c) => c.nombre > 0).length,
    aObserver: camions.filter((c) => !c.nombre).length,
    fatigues: obs.filter((o) => FATIGUES[o.fatigue]?.rang >= 2).length,
    risques: obs.filter((o) => ["risque", "danger"].includes(o.comportement?.appreciation)).length,
    epi: obs.filter((o) => epiManquants(o.comportement).length).length,
    total: obs.length,
  };
}

const heure = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : "");
const libelleConvoi = (c) => {
  if (!c) return "À confirmer";
  if (c.statut === "complet") return "Fait du début à la fin, sans problème";
  const P = { panne: "Panne", accident: "Accident", arret: "Arrêt non prévu", detour: "Détour", retard: "Gros retard", pas_parti: "Pas parti", chargement: "Chargement mal fait", autre: "Autre" };
  const p = P[c.statut === "panne" ? "panne" : c.probleme] || "Problème";
  return `Problème : ${p}${c.moment ? `, ${String(c.moment).toLowerCase()}` : ""}${c.motif ? ` : ${c.motif}` : ""}${c.lieu ? ` (${c.lieu})` : ""}`;
};
/**
 * Rapport du jour en lignes de tableur (PDF, Excel, WhatsApp). v623 : avec les camions (`camions`) et la confirmation de leur
 * convoi (`confirmations` : Map clé de camion → confirmation), il commence par les convois du jour, puis les observations.
 */
export function lignesExportCamera(observations = [], { date = "", site = "", camions = null, confirmations = null } = {}) {
  const obs = observations.filter((o) => o && !o.annule).sort((a, b) => (a.at || 0) - (b.at || 0));
  const ch = chiffresCamera([], obs);
  const lignes = [[`Rapport caméras des convois — ${date.split("-").reverse().join("/")}${site ? ` — ${site}` : ""}`]];
  if (Array.isArray(camions)) {
    const conf = (c) => confirmations?.get?.(normPlaque(c.immat)) || null;
    const faits = camions.filter((c) => conf(c)?.statut === "complet").length;
    const pbs = camions.filter((c) => conf(c) && conf(c).statut !== "complet").length;
    lignes.push([`${camions.length} camion(s) · ${faits} convoi(s) fait(s) du début à la fin · ${pbs} avec un problème · ${camions.length - faits - pbs} à confirmer`]);
  }
  lignes.push([`${obs.length} observation(s) · ${ch.fatigues} chauffeur(s) fatigué(s) · ${ch.risques} comportement(s) à risque · ${ch.epi} ÉPI manquant(s)`]);
  if (Array.isArray(camions) && camions.length) {
    lignes.push([], ["Convois du jour"], ["Camion", "Chauffeur", "Site", "Convoi", "Bon attendu", "Confirmé par"]);
    for (const c of camions) {
      const k = confirmations?.get?.(normPlaque(c.immat)) || null;
      lignes.push([c.immat, (c.chauffeurs || []).join(", "), c.site || "", libelleConvoi(k), k?.statut === "complet" ? `Oui, à ${k.bon?.heure || heure(k.at)}` : "", k?.par?.nom || ""]);
    }
  }
  lignes.push([], ["Observations des chauffeurs"], ["Heure", "Camion", "Chauffeur", "Site", "Fatigue", "Comportement", "ÉPI manquants", "Relevé", "Mesure", "Agent"]);
  for (const o of obs) {
    const c = o.comportement || {};
    lignes.push([
      heure(o.at), o.plaque || o.immat || "", c.conducteur || o.chauffeur || "", o.site || "",
      FATIGUES[o.fatigue]?.libelle || "", APPRECIATIONS[c.appreciation]?.court || "",
      epiManquants(c).map((x) => x.libelle).join(", "),
      [...(c.risques || []).filter((k) => k !== "fatigue").map((k) => (k === "autre" ? c.autre : RISQUES_CONDUITE.find((x) => x.cle === k)?.libelle)), o.note].filter(Boolean).join(" ; "),
      (c.mesures || []).join(", "), o.par?.nom || "",
    ]);
  }
  return lignes;
}
