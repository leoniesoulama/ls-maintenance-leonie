// =============================================================
// Accueil des Opérations, liste du site (Mme SOULAMA, 29/12/2026) : « le nom du chauffeur, sa photo à côté, le camion et
// son poste, classés par poste (chauffeurs ensemble, opérateurs ensemble, maintenanciers ensemble…), à côté une case
// pointage confirmé et une case camion effectif ; tous les camions affichés, même sans chauffeur, en panne avec une croix
// rouge ». Les rations se valident depuis cette liste : un chauffeur qui a demandé sa ration est surligné.
// Aucune dépendance Firebase.
// =============================================================
import { cleMateriel, estIndisponible } from "../maintenance/etats.js";
import { cleMotsPointage, MOTIF_BENNAGE } from "../pointage/index.js";
import { siteActuel } from "../sites.js";

/** Groupes de postes, dans l'ordre de la page */
export const GROUPES_POSTE = [
  { k: "chauffeurs", titre: "Chauffeurs", teinte: "bleu" },
  // Mme SOULAMA (29/12/2026) : « ajouter dans les sections chauffeur au déchargement, ils n'ont pas de camions »
  { k: "dechargement", titre: "Chauffeurs au déchargement", teinte: "indigo", sous: "Sans camion : au déchargement (bennage)" },
  { k: "sansChauffeur", titre: "Camions sans chauffeur", teinte: "gris" },
  { k: "operateurs", titre: "Opérateurs", teinte: "orange" },
  { k: "maintenance", titre: "Maintenanciers", teinte: "violet" },
  { k: "encadrement", titre: "Encadrement", teinte: "turquoise" },
  // Mme SOULAMA (30/12/2026) : « Mpayoulou est l'agent qui suit les caméras des camions et non opérateur »
  { k: "suivi", titre: "Suivi des convois (caméras)", teinte: "indigo", sous: "Pas de camion : suit les camions par les caméras" },
  { k: "hse", titre: "HSE", teinte: "vert" },
  { k: "manutention", titre: "Débâcheurs et manutention", teinte: "ambre" },
  { k: "coursiers", titre: "Coursiers", teinte: "rose" },
  { k: "autres", titre: "Autres", teinte: "gris" },
];

const sans = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Groupe d'un poste, d'après la fonction pointée, sinon le poste et la catégorie de la liste du personnel */
export function groupeDePoste(fonction = "", categorie = "") {
  const f = sans(fonction);
  const c = sans(categorie);
  if (/SUIVI|CAMERA|VIDEO/.test(f)) return "suivi";
  if (/SUPERVIS|COORDIN|RESPONSABLE|DISPATCH|CHEF |CHEF$|ASSISTANT LOGIST|DIRECT/.test(f)) return "encadrement";
  if (/HSE|SECURITE/.test(f)) return "hse";
  if (/COURSIER/.test(f)) return "coursiers";
  if (/BACH|BENNEUR|MANUT/.test(f) || /MANUTENTION/.test(c)) return "manutention";
  if (/OPERAT|ENGIN|PELLE|NIVELEU|BULL|COMPACT|CHARGEU/.test(f) || /CONDUITE D.?ENGIN/.test(c)) return "operateurs";
  if (/CHAUFF|CONDUCT/.test(f) || /POIDS LOURD/.test(c)) return "chauffeurs";
  if (/MECAN|SOUD|ELECTR|PNEU|GRAISS|MAINTEN|AIDE|TOLIER|VIDANG/.test(f) || /MAINTENANCE/.test(c)) return "maintenance";
  if (/HSE/.test(c)) return "hse";
  if (/DIRECTION DE SITE|ENCADREMENT/.test(c)) return "encadrement";
  return "autres";
}

/** Chauffeur au déchargement : pointé sans camion, « Agent de bennage » (au déchargement) */
export function auDechargement(j, plaque = "") {
  return !plaque && !!j && j.etat !== "retournee" && j.situation === "sans_camion" && j.details?.motif === MOTIF_BENNAGE;
}

/** Groupes de personnes qui ont un camion ou un engin à elles (les autres n'en ont jamais : pas de « sans camion ») */
export const GROUPES_AVEC_CAMION = ["chauffeurs", "dechargement", "operateurs"];

/** Agent de suivi des convois (Opérations > Paramètres), par son compte ou son nom (mots dans le désordre) */
const estAgent = (agentsSuivi, cle, uid) => (Array.isArray(agentsSuivi) ? agentsSuivi : []).some((a) => (uid && a?.uid === uid) || (a?.nom && cleMotsPointage(a.nom) === cle));

/** État du camion pour la case « Camion effectif » : travail, panne, arret (disponible sans travail) */
const ETAT_CASE = { travail: "travail", immobilise: "panne", disponible: "arret" };

/**
 * @param ind       résultat de indicateursAccueilOps (surplace, vehicules) pour le site et le jour
 * @param jours     journées du Pointage du jour (pour la photo, l'identifiant et la demande de ration)
 * @param personnes liste du personnel des Opérations (poste, catégorie)
 * @param actives   affectations actives des Opérations (camions affectés au site, même sans preuve du jour)
 * @param parc      états de la Maintenance (mnt_parc)
 */
export function listeSiteOps({ ind, jours = [], personnes = [], actives = [], parc = [], site = "", agentsSuivi = [] }) {
  const parNom = new Map(personnes.map((p) => [cleMotsPointage(p.nom), p]));
  const journees = new Map();
  for (const j of Array.isArray(jours) ? jours : []) {
    if (!j?.situation) continue;
    const k = cleMotsPointage(j.nom);
    const avant = journees.get(k);
    if (!avant || (avant.etat === "retournee" && j.etat !== "retournee")) journees.set(k, j);
  }
  const vehicules = new Map((ind?.vehicules?.lignes || []).map((v) => [v.cle || cleMateriel(v.nom), v]));
  const utilises = new Set();
  const groupes = new Map(GROUPES_POSTE.map((g) => [g.k, []]));
  for (const x of ind?.surplace?.lignes || []) {
    const j = journees.get(x.cle) || null;
    const p = parNom.get(x.cle) || null;
    const fonction = x.fonction || p?.poste || "";
    const plaque = x.vehicule || "";
    let g = groupeDePoste(fonction, p?.categorie || "");
    if (estAgent(agentsSuivi, x.cle, j?.uid || p?.uid)) g = "suivi";
    if (g === "chauffeurs" && auDechargement(j, plaque)) g = "dechargement";
    const kv = plaque ? cleMateriel(plaque) : "";
    const v = kv ? vehicules.get(kv) : null;
    if (kv) utilises.add(kv);
    const etatCamion = !plaque ? null : v ? ETAT_CASE[v.etat] || "arret" : x.travail ? "travail" : "arret";
    groupes.get(g).push({
      cle: x.cle, nom: x.nom, fonction: g === "suivi" && !/SUIVI|CAMERA|VIDEO/.test(sans(fonction)) ? "Agent de suivi des convois (caméras)" : fonction || "Poste non renseigné", groupe: g, site: x.site,
      camion: plaque, etatCamion, panne: v?.etat === "immobilise" ? { cause: v.cause || "", jours: v.jours ?? null, depuis: v.depuis || "", id: v.panne || null } : null,
      pointage: x.etat, situation: x.libelleSituation || "", travail: !!x.travail, service: x.service || "",
      id: j?.id || "", uid: j?.uid || p?.uid || null, cleJournee: j?.cle || "", date: j?.date || "",
      photo: j?.photoAgent?.url || j?.photo?.url || "",
      demande: j?.demandeRation ? { statut: j.demandeRation.statut || "attente", num: j.demandeRation.num || "", at: j.demandeRation.at || 0 } : null,
    });
  }
  // Camions et engins du site sans chauffeur : présents ce jour (preuve) ou affectés au site dans les Opérations
  const etatParc = new Map(parc.map((m) => [m.cle || cleMateriel(m.immat), m]));
  const seuls = [];
  for (const [k, v] of vehicules) {
    if (utilises.has(k)) continue;
    utilises.add(k);
    seuls.push({ cle: `v|${k}`, nom: "", vehicule: true, fonction: v.type || "Camion", groupe: "sansChauffeur", site: v.site, camion: v.nom,
      etatCamion: ETAT_CASE[v.etat] || "arret", panne: v.etat === "immobilise" ? { cause: v.cause || "", jours: v.jours ?? null, depuis: v.depuis || "", id: v.panne || null } : null,
      preuves: v.preuves || [], sousTraitant: v.sousTraitant || "" });
  }
  const surSite = (s) => !site || (siteActuel(s || "") || s) === site;
  for (const a of actives) {
    if (a.statut === "clos" || a.type !== "vehicule" || !surSite(a.contexte)) continue;
    const k = cleMateriel(a.nom);
    if (!k || utilises.has(k)) continue;
    utilises.add(k);
    const m = etatParc.get(k);
    const panne = !!(m && estIndisponible(m.etat));
    seuls.push({ cle: `v|${k}`, nom: "", vehicule: true, fonction: a.nature === "engin" ? "Engin" : "Camion", groupe: "sansChauffeur", site: siteActuel(a.contexte || "") || a.contexte || "",
      camion: a.nom, etatCamion: panne ? "panne" : "arret", panne: panne ? { cause: m.motif || "", jours: null, depuis: "", id: m.panneActive || null } : null,
      preuves: ["Affecté au site (Opérations)"], sousTraitant: a.sousTraitant || "" });
  }
  const ordreCase = { panne: 0, arret: 1, travail: 2 };
  seuls.sort((a, b) => (ordreCase[a.etatCamion] ?? 9) - (ordreCase[b.etatCamion] ?? 9) || String(a.camion).localeCompare(String(b.camion)));
  groupes.set("sansChauffeur", seuls);
  for (const [k, l] of groupes) if (k !== "sansChauffeur") l.sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
  const liste = GROUPES_POSTE.map((g) => ({ ...g, lignes: groupes.get(g.k) })).filter((g) => g.lignes.length);
  const toutes = liste.flatMap((g) => g.lignes);
  const gens = toutes.filter((l) => !l.vehicule);
  const camions = toutes.filter((l) => l.camion);
  return {
    groupes: liste,
    totaux: {
      personnes: gens.length, confirmes: gens.filter((l) => l.pointage === "confirme").length,
      camions: camions.length, travail: camions.filter((l) => l.etatCamion === "travail").length, panne: camions.filter((l) => l.etatCamion === "panne").length,
      demandes: gens.filter((l) => l.demande?.statut === "attente").length,
    },
  };
}

// ---------------------------------------------------------------- Demande de ration du chauffeur
/** Situations qui peuvent donner une ration (sur un site, pas en congé) */
const SITUATIONS_RATION = new Set(["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "mission", "repos", "malade", "autre"]);
export const MESSAGE_PAS_DE_POINTAGE_RATION = "Pointez d'abord votre arrivée d'aujourd'hui : la ration se demande sur une journée pointée sur un site.";
export const MESSAGE_RATION_SIEGE = "Pas de ration au siège.";

/** Contrôle d'une demande de ration sur la journée du jour : message d'erreur, ou "" si possible */
export function controlerDemandeRation(j) {
  if (!j || !["declaree", "validee"].includes(j.etat)) return MESSAGE_PAS_DE_POINTAGE_RATION;
  if (!SITUATIONS_RATION.has(j.situation)) return "Pas de ration pour cette situation (congé).";
  if (/^SIEGE/.test(sans(siteActuel(j.site || "") || j.site))) return MESSAGE_RATION_SIEGE;
  if (j.demandeRation?.statut === "envoyee") return `Votre ration est déjà envoyée à la Caisse${j.demandeRation.num ? ` (${j.demandeRation.num})` : ""}.`;
  if (j.demandeRation) return "Vous avez déjà demandé votre ration aujourd'hui : votre superviseur va la valider.";
  return "";
}

// ---------------------------------------------------------------- Programme depuis l'arrivée sur le site
const plus = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const ECART_SEJOUR_JOURS = 3;

/**
 * Début du séjour sur le site : la date de l'affectation (séjour des Opérations) si elle est connue, sinon le premier jour
 * de la suite des journées pointées sur ce site jusqu'à aujourd'hui (un trou de plus de 3 jours ou un autre site l'arrête).
 */
export function debutSejour(journees = [], site, aujourdhui, sejourDebut = "") {
  if (/^\d{4}-\d{2}-\d{2}$/.test(sejourDebut || "") && sejourDebut <= aujourdhui) return sejourDebut;
  const s = (x) => siteActuel(x || "") || x || "";
  const tri = journees.filter((j) => j?.date && j.date <= aujourdhui && j.etat !== "retournee").sort((a, b) => b.date.localeCompare(a.date));
  let debut = "";
  let prec = aujourdhui;
  for (const j of tri) {
    if (s(j.site) !== s(site)) { if (debut) break; continue; }
    const ecart = Math.round((Date.parse(prec) - Date.parse(j.date)) / 864e5);
    if (debut && ecart > ECART_SEJOUR_JOURS) break;
    debut = j.date; prec = j.date;
  }
  return debut || aujourdhui;
}

/** Une ligne par jour, du début du séjour à aujourd'hui : la journée pointée, sinon « pas de pointage » */
export function programmeSejour(journees = [], debut, aujourdhui, rations = new Map()) {
  const parDate = new Map();
  for (const j of journees) {
    if (!j?.date) continue;
    const avant = parDate.get(j.date);
    if (!avant || (avant.etat === "retournee" && j.etat !== "retournee")) parDate.set(j.date, j);
  }
  const jours = [];
  for (let d = debut, n = 0; d <= aujourdhui && n < 120; d = plus(d, 1), n++) {
    const j = parDate.get(d);
    const r = rations.get(d) || null;
    if (!j) { jours.push({ date: d, rang: n + 1, aucun: true, ration: r }); continue; }
    const debutKm = j.details?.compteur ?? null;
    const finKm = j.soir?.compteurFin ?? null;
    jours.push({ date: d, rang: n + 1, situation: j.situation, site: j.site || "", camion: j.details?.vehicule || "", service: j.service || "jour",
      etat: j.etat, debutKm, finKm, distance: typeof debutKm === "number" && typeof finKm === "number" && finKm >= debutKm ? finKm - debutKm : null,
      soir: j.soir?.etat || "", journee: j.soir?.journee?.reponse || "", motif: j.details?.motif || "", ration: r, photo: j.photoAgent?.url || j.photo?.url || "" });
  }
  return jours.reverse();
}
