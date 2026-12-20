// =============================================================
// Rapport journalier HSE dans l'application (Mme SOULAMA, 20/12/2026 : « au lieu que ce soit sur WhatsApp, que cela
// soit fait directement sur l'application »). Réponses : visa de M. ANKRA ; alcool et fatigue saisis chauffeur par
// chauffeur ; envoi au plus tard à 21 h ; destinataires une fois visé : Direction, M. KAMARA et M. TRAORE, Maintenance
// (M. Boris, Loïc), superviseur du site.
// Ce que l'application sait déjà n'est jamais ressaisi (personnes pointées, inspections et refus, camions pointés sans
// fiche, contrôles avant départ, accidents) : le rapport ne peut plus omettre un refus ni gonfler un chiffre.
// Le HSE ajoute ses activités (quart d'heure sécurité, réunion du soir… avec la photo de la feuille de présence) et les
// contrôles d'alcool et de fatigue, un par chauffeur, à l'heure réelle (heure du serveur).
// =============================================================
import { VALIDEUR_HSE } from "../caisse/circuit.js";
import { cleVehiculeHse } from "./inspections.js";

export const HEURE_RAPPEL_RAPPORT = 20;
export const HEURE_LIMITE_RAPPORT = 21;
export const MAX_ACTIVITES = 20;
export const MAX_PHOTOS = 6;
export const MAX_CONTROLES = 200;
export const MAX_PHOTOS_RAPPORT = 40;

// Listes déroulantes (Mme SOULAMA, 20/12/2026 : « des menus déroulants afin que ça ne soit pas éprouvant »)
export const THEMES_ACTIVITE = {
  causerie: ["Port des ÉPI", "Vitesse et distances de sécurité", "Fatigue et sommeil au volant", "Alcool et stupéfiants", "Angles morts et recul",
    "Arrimage des charges", "Huiles usées et déchets", "Poussière et arrosage", "Chaleur et hydratation", "Conduite de nuit", "Téléphone au volant",
    "Ceinture de sécurité", "Pneus et freins avant départ", "Extincteur et premiers secours"],
  reunion: ["Bilan de la journée", "Incident du jour", "Consignes de la mine", "Programme du lendemain", "Retour des inspections"],
  formation: ["Accueil sécurité site", "Conduite défensive", "Premiers secours", "Lutte contre l'incendie", "Gestes et postures", "Arrimage des charges",
    "Consignation / déconsignation", "Travail en hauteur", "Risques chimiques"],
  supervision: ["Chargement des camions", "Déchargement", "Opération de maintenance", "Ravitaillement en carburant", "Travaux de nuit", "Convoi"],
  arrosage: ["Arrosage des pistes", "Arrosage de la zone de chargement", "Arrosage de la base vie"],
  visite: ["Visite des ateliers", "Contrôle des extincteurs", "Contrôle de la signalisation", "Contrôle des ÉPI sur le terrain", "Visite de la base vie", "Contrôle de la trousse de secours"],
  autre: [],
};
export const LIEUX_ACTIVITE = ["Garage / atelier", "Parc à engins", "Zone de chargement", "Zone de déchargement", "Piste", "Fosse", "Station carburant",
  "Base vie", "Bureau du site", "Lavage", "Sur la route (convoi)"];
export const DUREES_ACTIVITE = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
export const OBSERVATIONS_RAPIDES = ["Rien à signaler.", "Poussière importante sur les pistes.", "Arrosage fait.", "Pluie : pistes glissantes.",
  "Tous les ÉPI portés.", "ÉPI manquants signalés.", "Vitesse excessive constatée.", "Signalisation à refaire.", "Extincteur à recharger.", "Trousse de secours à compléter."];
export const RAISONS_SANS_FICHE = ["Camion arrivé après mon passage", "Camion parti avant mon passage", "Camion en convoi hors du site",
  "Je n'étais pas sur ce site aujourd'hui", "Camion de nuit : fiche faite par l'équipe de nuit", "Oubli : fiche à faire demain"];
export const CATEGORIES_PHOTO = {
  equipe: "L'équipe au travail", epi: "Port des ÉPI", causerie: "Quart d'heure sécurité", formation: "Formation ou sensibilisation",
  inspection: "Inspection d'un véhicule", arrosage: "Arrosage des pistes", chantier: "Chantier ou opération", signalisation: "Signalisation et balisage",
  evenement: "Événement ou visite", autre: "Autre",
};

export const TYPES_ACTIVITE = {
  causerie: { libelle: "Quart d'heure sécurité", participants: true, feuille: true },
  reunion: { libelle: "Réunion de sécurité", participants: true, feuille: true },
  formation: { libelle: "Formation ou sensibilisation", participants: true, feuille: true },
  supervision: { libelle: "Supervision d'une opération" },
  arrosage: { libelle: "Arrosage des pistes" },
  visite: { libelle: "Visite ou contrôle de sécurité" },
  autre: { libelle: "Autre activité" },
};
export const RESULTATS_ALCOOL = { negatif: "Négatif", positif: "Positif", refus: "Refus du test" };
// Fiche collective de suivi de la fatigue : TA / A / LF / F
export const NIVEAUX_FATIGUE = { tres_alerte: "Très alerte", alerte: "Alerte", legere: "Légère fatigue", fatigue: "Fatigué" };
export const STATUTS_RAPPORT = {
  brouillon: "Brouillon",
  envoye: "Envoyé : à viser par le responsable HSE",
  vise: "Visé et diffusé",
  retourne: "Retourné au HSE : à corriger",
};

const texte = (s, max = 500) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const entier = (n, max) => { const v = Math.round(Number(n)); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0; };
export const cleNomRapport = (s) => String(s || "").split(" (")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9]+/g, " ").trim();
const motsTries = (s) => cleNomRapport(s).split(" ").filter(Boolean).sort().join(" ");
export const idRapportHse = (date, site) => `${date}_${cleNomRapport(site).replace(/ /g, "_") || "SITE"}`;
const photosPropres = (l) => (Array.isArray(l) ? l : [])
  .filter((p) => p && typeof p.path === "string" && /^photos\/hse\//.test(p.path) && typeof p.url === "string")
  .slice(0, MAX_PHOTOS).map((p) => ({ path: p.path, url: p.url, ...(p.galerie ? { galerie: true } : {}) }));

/** Photo du rapport (réutilisable pour les réseaux sociaux) : catégorie, légende, « bonne pour les réseaux » */
export function nettoyerPhotoRapport(p = {}) {
  if (!p || typeof p.path !== "string" || !/^photos\/hse\//.test(p.path) || typeof p.url !== "string" || !/^https:\/\//.test(p.url)) return null;
  return {
    path: p.path.slice(0, 300), url: p.url.slice(0, 2000),
    categorie: CATEGORIES_PHOTO[p.categorie] ? p.categorie : "autre",
    legende: texte(p.legende, 300),
    reseaux: p.reseaux === true,
    ...(p.galerie ? { galerie: true } : {}),
  };
}
/** Toutes les photos d'un rapport (rapport et activités), pour la galerie et le PDF */
export function photosDuRapport(r = {}) {
  const base = { date: r.date, site: r.site, rapport: r.id || "" };
  const l = (r.photos || []).map((p) => ({ ...base, ...p, origine: "rapport" }));
  for (const a of r.activites || []) {
    const lib = TYPES_ACTIVITE[a.type]?.libelle || "Activité";
    for (const p of a.photos || []) l.push({ ...base, ...p, categorie: a.type === "formation" ? "formation" : a.type === "causerie" ? "causerie" : a.type === "arrosage" ? "arrosage" : "autre",
      legende: `${lib} : ${a.theme}`, origine: "activite" });
  }
  return l;
}
/** Galerie de plusieurs rapports : plus récentes d'abord ; reseaux = seulement les photos cochées « bonne pour les réseaux » */
export function galeriePhotos(rapports = [], { site = "", reseaux = false, categorie = "" } = {}) {
  return rapports.filter((r) => !site || memeSite(r.site, site))
    .flatMap(photosDuRapport)
    .filter((p) => (!reseaux || p.reseaux) && (!categorie || p.categorie === categorie))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.site).localeCompare(String(b.site)));
}
/** Changement des photos d'un rapport : ajouter (liste), modifier (path + champs), retirer (path) */
export function appliquerPhotos(photos = [], { ajouter = [], modifier = null, retirer = "" } = {}) {
  let l = (photos || []).slice();
  if (retirer) l = l.filter((p) => p.path !== retirer);
  if (modifier?.path) l = l.map((p) => (p.path === modifier.path ? nettoyerPhotoRapport({ ...p, ...modifier, path: p.path, url: p.url }) || p : p));
  for (const p of ajouter || []) {
    const n = nettoyerPhotoRapport(p);
    if (n && !l.some((x) => x.path === n.path)) l.push(n);
  }
  return l.slice(0, MAX_PHOTOS_RAPPORT);
}

// ---------------------------------------------------------------- Droits
/** Rédige : comptes HSE (même règle que les inspections), support */
export function peutRedigerRapport(u, cfgOps = {}) {
  if (!u?.uid) return false;
  if (u.support || u.roleCaisse === "HSE") return true;
  if ((cfgOps?.hse || []).some((x) => x?.uid === u.uid)) return true;
  return !!u.roleCaisse && u.roleCaisse !== "DG" && cleNomRapport(u.nom) === cleNomRapport(VALIDEUR_HSE);
}
export const estViseurHse = (u) => !!u?.uid && u.roleCaisse !== "DG" && cleNomRapport(u.nom) === cleNomRapport(VALIDEUR_HSE);
/** Vise : M. ANKRA ; la Direction et le support en son absence ou quand il est l'auteur. Jamais son propre rapport. */
export function peutViserRapport(u, r) {
  if (!u?.uid || r?.statut !== "envoye") return false;
  if (r?.par?.uid === u.uid && !u.support) return false;
  return estViseurHse(u) || u.roleCaisse === "DG" || !!u.support;
}
const NOMS_MAINTENANCE = ["BOUANDZI ISAAC LOIC KEVANE"];
/** Lit les rapports : HSE, viseur, Direction, comptabilité, Maintenance, encadrement des Opérations */
export function voitRapportHse(u, cfgOps = {}) {
  if (!u?.uid) return false;
  if (u.support || ["DG", "RAF", "TECH", "HSE", "OPS", "N1"].includes(u.roleCaisse)) return true;
  if (estViseurHse(u) || NOMS_MAINTENANCE.some((n) => cleNomRapport(n) === cleNomRapport(u.nom))) return true;
  const dans = (l) => (l || []).some((x) => x?.uid === u.uid);
  return dans(cfgOps.responsables) || dans(cfgOps.coordinateurs) || dans(cfgOps.superviseurs) || dans(cfgOps.hse) || dans(cfgOps.maintenance);
}

// ---------------------------------------------------------------- Activités
export function nettoyerActivite(a = {}) {
  const type = TYPES_ACTIVITE[a.type] ? a.type : "autre";
  return {
    id: texte(a.id, 40) || `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type,
    theme: texte(a.theme, 200),
    texte: texte(a.texte, 1500),
    heure: /^\d{2}:\d{2}$/.test(String(a.heure || "")) ? a.heure : "",
    participants: entier(a.participants, 1000),
    duree: entier(a.duree, 600),
    lieu: texte(a.lieu, 120),
    photos: photosPropres(a.photos),
    feuilles: photosPropres(a.feuilles),
  };
}
export function controlerActivite(a) {
  const t = TYPES_ACTIVITE[a?.type];
  if (!t) return "Choisissez le type d'activité.";
  if (a.theme.length < 3) return `« ${t.libelle} » : indiquez le thème ou l'objet.`;
  if (t.participants) {
    if (!a.participants) return `« ${t.libelle} » : indiquez le nombre de participants.`;
    if (!a.duree) return `« ${t.libelle} » : indiquez la durée en minutes.`;
    if (!a.feuilles.length) return `« ${t.libelle} » : la photo de la feuille de présence est obligatoire.`;
  }
  if (a.type === "autre" && a.texte.length < 5) return "« Autre activité » : décrivez ce qui a été fait.";
  return null;
}

// ---------------------------------------------------------------- Contrôles alcool et fatigue
export function nettoyerControle(c = {}) {
  return {
    cle: texte(c.cle, 80),
    nom: texte(c.nom, 120).toUpperCase(),
    fonction: texte(c.fonction, 80),
    vehicule: texte(c.vehicule, 30).toUpperCase(),
    alcool: RESULTATS_ALCOOL[c.alcool] ? c.alcool : "",
    fatigue: NIVEAUX_FATIGUE[c.fatigue] ? c.fatigue : "",
    sommeil: c.sommeil === "oui" || c.sommeil === "non" ? c.sommeil : "",
    note: texte(c.note, 300),
  };
}
export function controlerControle(c, existants = []) {
  if (c.nom.length < 3) return "Choisissez le chauffeur contrôlé.";
  if (!c.alcool) return "Indiquez le résultat du test d'alcool.";
  if (!c.fatigue) return "Indiquez l'état de vigilance.";
  if (!c.sommeil) return "Indiquez s'il a dormi au moins 7 heures.";
  if ((c.alcool !== "negatif" || c.fatigue === "fatigue") && c.note.length < 3) return "Décrivez la mesure prise (retiré du volant, remplacé…).";
  const k = motsTries(c.nom);
  if (existants.some((x) => !x.annule && motsTries(x.nom) === k)) return `${c.nom} est déjà contrôlé aujourd'hui. Annulez l'ancien contrôle pour le refaire.`;
  return null;
}
/** Niveau d'alerte d'un contrôle : urgent (positif, refus), alerte (fatigué, sommeil insuffisant), null */
export function alerteControle(c) {
  if (!c || c.annule) return null;
  if (c.alcool === "positif" || c.alcool === "refus") return "urgent";
  if (c.fatigue === "fatigue" || c.fatigue === "legere" || c.sommeil === "non") return "alerte";
  return null;
}
export function resumeControles(controles = []) {
  const l = controles.filter((c) => !c.annule);
  const n = (f) => l.filter(f).length;
  return {
    total: l.length,
    negatifs: n((c) => c.alcool === "negatif"), positifs: n((c) => c.alcool === "positif"), refus: n((c) => c.alcool === "refus"),
    tresAlerte: n((c) => c.fatigue === "tres_alerte"), alerte: n((c) => c.fatigue === "alerte"),
    fatigues: n((c) => c.fatigue === "legere" || c.fatigue === "fatigue"), sommeilCourt: n((c) => c.sommeil === "non"),
    nonPointes: n((c) => c.pointe === false),
  };
}

// ---------------------------------------------------------------- Faits tirés de l'application
const AU_TRAVAIL = ["en_fonction_camion", "en_fonction_sans_camion", "demi_journee", "mixte", "autre", "mission"];
const estConduite = (f) => /CHAUFF|CONDUC|OPERAT/i.test(String(f || ""));
const memeSite = (a, b) => cleNomRapport(a) === cleNomRapport(b);

/**
 * Faits du jour sur un site, calculés à partir des données de l'application.
 * pointages : journées pointage_jours (site déjà ramené au nom actuel) ; fiches : hse_inspections du jour ;
 * vehicules : véhicules à inspecter du jour (vehiculesAInspecter) ; securite : pointage_securite du jour ;
 * accidents : saisies de la Maintenance du jour (accident, incident_pneu).
 */
export function faitsDuJour({ site, pointages = [], fiches = [], vehicules = [], securite = [], accidents = [] }) {
  const j = pointages.filter((p) => memeSite(p.site, site) && ["declaree", "validee"].includes(p.etat));
  const travail = j.filter((p) => AU_TRAVAIL.includes(p.situation));
  const conducteurs = travail.filter((p) => p.situation === "en_fonction_camion" || estConduite(p.fonction));
  const f = fiches.filter((x) => memeSite(x.site, site));
  const refusees = f.filter((x) => String(x.statut || "").startsWith("refus"));
  const v = vehicules.filter((x) => memeSite(x.site, site));
  const sansFiche = v.filter((x) => !x.inspection);
  const sec = securite.filter((x) => memeSite(x.site, site));
  return {
    personnes: {
      pointes: j.length,
      confirmes: j.filter((p) => p.etat === "validee").length,
      auTravail: travail.length,
      nuit: travail.filter((p) => p.service === "nuit").length,
      avecCamion: travail.filter((p) => p.situation === "en_fonction_camion").length,
    },
    conducteurs: conducteurs.map((p) => ({
      cle: p.cle || "", nom: p.nom || "", fonction: p.fonction || "", vehicule: p.details?.vehicule || "", nuit: p.service === "nuit",
    })).sort((a, b) => a.nom.localeCompare(b.nom)),
    inspections: {
      total: f.length,
      acceptees: f.filter((x) => x.statut === "acceptee").length,
      refusees: refusees.map((x) => ({ immat: x.immat, resultat: x.resultat || "", statut: x.statut, observations: x.observations || x.dommageTexte || "", par: x.par?.nom || "" })),
    },
    sansFiche: sansFiche.map((x) => ({ immat: x.immat, pointe: (x.sources || []).includes("pointage"), chauffeurs: x.chauffeurs || [] })),
    controlesDepart: {
      reponses: sec.length,
      graves: sec.filter((x) => (x.graves || []).length).map((x) => ({ nom: x.nom, vehicule: x.vehicule || "", points: x.graves })),
    },
    accidents: accidents.filter((a) => memeSite(a.site, site)).map((a) => ({
      type: a.type === "incident_pneu" ? "Incident pneu" : "Accident / incident", camion: a.camion || "", description: texte(a.description, 200),
    })),
  };
}

/** Écarts mis en évidence pour le viseur et la Direction */
export function ecartsRapport(rapport = {}, faits = {}) {
  const ctl = (rapport.controles || []).filter((c) => !c.annule);
  const testes = new Set(ctl.map((c) => motsTries(c.nom)));
  const conduisant = (faits.conducteurs || []).filter((c) => c.vehicule);
  return {
    sansAlcootest: conduisant.filter((c) => !testes.has(motsTries(c.nom))),
    controlesNonPointes: ctl.filter((c) => c.pointe === false),
    camionsSansFiche: (faits.sansFiche || []).filter((x) => x.pointe),
    refus: faits.inspections?.refusees || [],
  };
}

/** Avant l'envoi : au moins une activité ou un contrôle, activités complètes, explication des camions pointés sans fiche */
export function controlerEnvoi(r, faits) {
  const activites = r.activites || [];
  if (!activites.length && !(r.controles || []).some((c) => !c.annule)) return "Ajoutez au moins une activité ou un contrôle de chauffeur.";
  for (const a of activites) { const e = controlerActivite(a); if (e) return e; }
  const sans = (faits?.sansFiche || []).filter((x) => x.pointe).length;
  if (sans && texte(r.explicationSansFiche).length < 5) return `${sans} camion(s) ont travaillé sans fiche d'inspection : expliquez pourquoi avant d'envoyer.`;
  return null;
}
export function nettoyerRapport(r = {}) {
  return {
    activites: (Array.isArray(r.activites) ? r.activites : []).slice(0, MAX_ACTIVITES).map(nettoyerActivite),
    observations: texte(r.observations, 2000),
    explicationSansFiche: texte(r.explicationSansFiche, 1000),
  };
}

// ---------------------------------------------------------------- Heure limite et sites attendus
/** Sites où un rapport est attendu : un compte HSE pointé au travail sur un site (ni siège, ni Hors site) */
export function sitesAttendus({ pointages = [], uidsHse = [] }) {
  const hse = new Set(uidsHse);
  const sites = new Map();
  for (const p of pointages) {
    if (!p?.uid || !hse.has(p.uid) || !["declaree", "validee"].includes(p.etat) || !AU_TRAVAIL.includes(p.situation)) continue;
    if (!p.site || /^(HORS SITE|SIEGE)/.test(cleNomRapport(p.site))) continue;
    const x = sites.get(p.site) || { site: p.site, auteurs: [] };
    if (!x.auteurs.some((a) => a.uid === p.uid)) x.auteurs.push({ uid: p.uid, nom: p.nom || "" });
    sites.set(p.site, x);
  }
  return [...sites.values()].sort((a, b) => a.site.localeCompare(b.site));
}
/** Rapport en retard : non envoyé (ni visé) à l'heure limite du jour */
export const rapportEnRetard = (r) => !r || !["envoye", "vise"].includes(r.statut);

export function texteVehicules(l = []) { return l.map((x) => x.immat || x).filter(Boolean).join(", "); }
/** Corps de la notification de diffusion */
export function messageDiffusion(r) {
  const f = r.faits || {};
  const res = resumeControles(r.controles);
  const refus = (f.inspections?.refusees || []).length;
  const sans = (f.sansFiche || []).filter((x) => x.pointe).length;
  const parts = [
    `${f.personnes?.auTravail ?? 0} personne(s) au travail`,
    `${f.inspections?.total ?? 0} inspection(s)${refus ? ` dont ${refus} refus` : ""}`,
    `${res.total} contrôle(s) alcool${res.positifs + res.refus ? ` : ${res.positifs} positif(s), ${res.refus} refus` : " négatifs"}`,
    `${(r.activites || []).length} activité(s)`,
  ];
  if (sans) parts.push(`${sans} camion(s) sans fiche`);
  if ((f.accidents || []).length) parts.push(`${f.accidents.length} accident(s) ou incident(s)`);
  return `${parts.join(" · ")}.`;
}
export const cleVehicule = cleVehiculeHse;

// ---------------------------------------------------------------- Ma journée HSE (20/12/2026)
/**
 * Les 4 étapes de la journée d'un agent HSE, dans l'ordre où il les fait (demande de Mme SOULAMA : « il ne saura pas
 * où faire le rapport, ça doit être instinctif »). Chaque étape : { cle, numero, titre, etat, detail } ;
 * etat = "fait" | "afaire" | "corriger" | "rien" (rien à faire pour l'instant).
 */
export function etapesJourneeHse({ rapport = {}, faits = {}, photos = [] } = {}) {
  const sansFiche = (faits.sansFiche || []).filter((x) => x.pointe).length;
  const fiches = faits.inspections?.total || 0;
  const resume = resumeControles(rapport.controles || []);
  const sansCtl = ecartsRapport(rapport, faits).sansAlcootest.length;
  const activites = (rapport.activites || []).length;
  const nPhotos = (photos || rapport.photos || []).length;
  const statut = rapport.statut || "brouillon";
  const envoye = statut === "envoye" || statut === "vise";
  const pl = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  return [
    {
      cle: "inspections", numero: 1, titre: "Inspecter les véhicules",
      etat: sansFiche ? "afaire" : fiches ? "fait" : "rien",
      detail: sansFiche ? `${pl(sansFiche, "camion pointé", "camions pointés")} sans fiche d'inspection`
        : fiches ? `${pl(fiches, "fiche faite", "fiches faites")}` : "Aucun camion pointé pour l'instant",
    },
    {
      cle: "controles", numero: 2, titre: "Contrôler les chauffeurs (alcool, fatigue)",
      etat: sansCtl ? "afaire" : resume.total ? "fait" : "rien",
      detail: sansCtl ? `${pl(sansCtl, "chauffeur", "chauffeurs")} au volant sans contrôle${resume.total ? ` · ${pl(resume.total, "contrôlé", "contrôlés")}` : ""}`
        : resume.total ? `${pl(resume.total, "chauffeur contrôlé", "chauffeurs contrôlés")}` : "Aucun chauffeur au volant pour l'instant",
    },
    {
      cle: "activites", numero: 3, titre: "Mes activités et photos",
      etat: activites ? "fait" : "afaire",
      detail: activites || nPhotos ? `${pl(activites, "activité", "activités")} · ${pl(nPhotos, "photo", "photos")}`
        : "Quart d'heure sécurité, réunion, visite… et les photos",
    },
    {
      cle: "envoi", numero: 4, titre: "Envoyer mon rapport",
      etat: envoye ? "fait" : statut === "retourne" ? "corriger" : "afaire",
      detail: statut === "vise" ? "Visé et diffusé" : statut === "envoye" ? "Envoyé, en attente du visa de M. ANKRA"
        : statut === "retourne" ? "Retourné par le responsable HSE : à corriger" : `À envoyer avant ${HEURE_LIMITE_RAPPORT} h`,
    },
  ];
}
