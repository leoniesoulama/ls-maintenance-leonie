// =============================================================
// Gestion des chauffeurs (Mme SOULAMA, 29/12/2026) :
// 1. Retrait d'urgence : un chauffeur est retiré de son site (maladie, décès dans la famille…) ; sa demande de transport
//    « Départ en repos » part directement en Caisse (trajet et montant saisis par la personne qui le retire).
// 2. Échange de postes entre deux chauffeurs : camions, sites, jour et nuit (un, deux ou les trois).
// 3. Rotation : les chauffeurs en repos ; on en rappelle un en cas de besoin (il est prévenu, sa demande de transport
//    « Départ sur site » part en Caisse).
// 4. Alertes RH : chauffeur pas sur un site depuis plus de 7 jours ; chauffeur sans camion 2 jours de suite ; chaque lundi,
//    chauffeurs sous 22 jours sur site au prorata du mois (Direction, superviseurs, personnel administratif).
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleMotsTries } from "../caisse/personnel.js";
import { waveValide } from "../caisse/groupe.js";

export const clePersonneC = (nom) => cleMotsTries(nom);
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (date, n) => jourIso(Date.parse(`${date}T12:00:00Z`) + n * 864e5);
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5);
const fr = (d) => String(d || "").split("-").reverse().join("/");
const montantDe = (x) => Math.round(Number(String(x ?? "").replace(/\s/g, "").replace(",", ".")) || 0);

/** Chauffeur ou conducteur d'engins (liste du personnel : catégorie ou poste) */
const sansAcc = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
// Mme SOULAMA (30/12/2026) : « les superviseurs n'ont pas de camion, ni maintenancier ; Mpayoulou est l'agent qui suit les
// caméras des camions et non opérateur ». Un poste d'encadrement, de maintenance ou de suivi n'est jamais un chauffeur, même
// classé « conduite » dans la liste de la paie.
export const POSTE_NON_CHAUFFEUR = /SUPERVIS|COORDIN|RESPONSABLE|DISPATCH|SUIVI|CAMERA|VIDEO|ASSISTANT|AIDE|CHEF|MECAN|SOUD|MAINTEN|ELECTR|PNEU|GRAISS|TOLIER|VIDANG|COURSIER|HSE|MAGASIN|GARDIEN/;
/** Agent de suivi des convois (Opérations > Paramètres), retrouvé par son compte ou son nom (mots dans le désordre) */
export function estAgentSuivi(p, agentsSuivi = []) {
  const l = Array.isArray(agentsSuivi) ? agentsSuivi : [];
  if (!p || !l.length) return false;
  const k = cleMotsTries(p.nom || "");
  return l.some((a) => (a?.uid && p.uid && a.uid === p.uid) || (k && a?.nom && cleMotsTries(a.nom) === k));
}
export const estChauffeurPersonnel = (p, opts) => {
  const poste = sansAcc(`${p?.poste || ""} ${p?.fonction || ""}`);
  if (POSTE_NON_CHAUFFEUR.test(poste)) return false;
  if (opts && typeof opts === "object" && estAgentSuivi(p, opts.agentsSuivi)) return false;
  return /CONDU|CHAUFF|OPERATEUR/.test(`${sansAcc(p?.categorie)} ${poste}`);
};

/** Personnes qui gèrent les chauffeurs : superviseurs, coordinateurs, responsables des Opérations, RH, Direction, support */
const dans = (l, uid) => (Array.isArray(l) ? l : []).some((x) => x?.uid === uid);
export function peutGererChauffeurs(u, { cfgOps = {}, rhUids = [], rhNomme = false } = {}) {
  if (!u?.uid) return false;
  if (u.support || u.c === "DG" || u.roleCaisse === "DG") return true;
  if (rhNomme || (rhUids || []).includes(u.uid)) return true;
  return dans(cfgOps.superviseurs, u.uid) || dans(cfgOps.coordinateurs, u.uid) || dans(cfgOps.responsables, u.uid);
}

// ---------------------------------------------------------------- 1. Retrait d'urgence
export const MOTIFS_RETRAIT = ["Maladie ou accident", "Décès ou urgence dans la famille", "Indiscipline ou sanction", "Demande du client", "Autre (à préciser)"];
export const AUTRE_RETRAIT = "Autre (à préciser)";
export const MONTANT_MAX_TRANSPORT = 200000;

function controlerTransport(v, e) {
  if (texte(v.trajet).length < 3) e.push("Indiquer le trajet (ex. Tongon → Korhogo).");
  const m = montantDe(v.montant);
  if (!(m > 0)) e.push("Indiquer le montant du transport.");
  else if (m > MONTANT_MAX_TRANSPORT) e.push(`Montant trop élevé (au plus ${MONTANT_MAX_TRANSPORT.toLocaleString("fr-FR")} F).`);
  if (!waveValide(String(v.wave || "").replace(/\D/g, ""))) e.push("Numéro Wave du chauffeur : 10 chiffres commençant par 0.");
}

/** Contrôle du retrait d'urgence → liste d'erreurs */
export function controlerRetrait(v = {}) {
  const e = [];
  if (texte(v.nom, 80).length < 3) e.push("Choisir le chauffeur.");
  if (texte(v.site, 80).length < 2) e.push("Indiquer le site qu'il quitte.");
  if (!MOTIFS_RETRAIT.includes(v.motif)) e.push("Choisir le motif du retrait.");
  else if (v.motif === AUTRE_RETRAIT && texte(v.precision).length < 4) e.push("Préciser le motif.");
  controlerTransport(v, e);
  return e;
}
export const libelleMotifRetrait = (v) => (v?.motif === AUTRE_RETRAIT ? texte(v.precision) || "Autre" : `${v?.motif || ""}${v?.precision ? ` (${texte(v.precision)})` : ""}`);

/** Demande de transport « Départ en repos » du retrait (forme attendue par creerDemandeAvec) */
export function demandeRetrait(v, { date, par = "", executant = null } = {}) {
  const nom = texte(v.nom, 80).toUpperCase();
  return {
    type: "transport", service: "Opération", site: texte(v.site, 80), sites: [texte(v.site, 80)], date,
    objet: `Départ d'urgence — ${nom} (${libelleMotifRetrait(v)})`.slice(0, 200),
    lignes: [], groupe: [{ lib: texte(v.trajet, 120), sens: "repos", nom, wave: String(v.wave || "").replace(/\D/g, ""), montant: montantDe(v.montant) }],
    mode: "Mobile money (Wave)", benef: "", wave: "", fournisseur: texte(v.compagnie, 80) || "Transport du personnel",
    obs: `Retrait d'urgence du site ${texte(v.site, 80)} par ${par || "un responsable"} : ${libelleMotifRetrait(v)}.`.slice(0, 300),
    demandeurNom: par, executant: executant?.uid || "", executantNom: executant?.nom || "",
  };
}

// ---------------------------------------------------------------- 3. Rotation : rappel d'un chauffeur en repos
/** Contrôle du rappel → liste d'erreurs (départ aujourd'hui ou demain : règle des 24 heures de la Caisse) */
export function controlerRappel(v = {}, aujourdhui) {
  const e = [];
  if (texte(v.nom, 80).length < 3) e.push("Choisir le chauffeur.");
  if (texte(v.site, 80).length < 2) e.push("Choisir le site où il doit monter.");
  if (!v.date) e.push("Indiquer la date du départ.");
  else if (v.date < aujourdhui) e.push("La date du départ est passée.");
  else if (v.date > plus(aujourdhui, 1)) e.push("Départ aujourd'hui ou demain seulement (la Caisse refuse un transport plus de 24 heures avant). Pour plus tard, utilisez « Rotations préparées » dans la Caisse.");
  if (texte(v.motif).length < 4) e.push("Indiquer pourquoi il est rappelé.");
  controlerTransport(v, e);
  return e;
}
export function demandeRappel(v, { par = "", executant = null } = {}) {
  const nom = texte(v.nom, 80).toUpperCase();
  return {
    type: "transport", service: "Opération", site: texte(v.site, 80), sites: [texte(v.site, 80)], date: v.date,
    objet: `Rappel sur site — ${nom} (${texte(v.motif, 80)})`.slice(0, 200),
    lignes: [], groupe: [{ lib: texte(v.trajet, 120), sens: "remontee", nom, wave: String(v.wave || "").replace(/\D/g, ""), montant: montantDe(v.montant) }],
    mode: "Mobile money (Wave)", benef: "", wave: "", fournisseur: texte(v.compagnie, 80) || "Transport du personnel",
    obs: `Rappelé(e) de son repos par ${par || "un responsable"} pour ${texte(v.site, 80)} : ${texte(v.motif)}.`.slice(0, 300),
    demandeurNom: par, executant: executant?.uid || "", executantNom: executant?.nom || "",
  };
}
export const messageRappel = (v, par) => ({
  titre: `🚨 Vous êtes rappelé(e) sur ${v.site}`,
  corps: `${par || "Votre responsable"} vous rappelle de votre repos : départ le ${fr(v.date)} (${texte(v.trajet, 80)}). Votre transport est demandé à la Caisse et vous sera envoyé sur Wave. Dès votre arrivée, pointez dans l'application.`,
});
export const messageRetrait = (v, par, num) => ({
  titre: `Retrait d'urgence : ${texte(v.nom, 80).toUpperCase()}`,
  corps: `${par || "Un responsable"} a retiré ${texte(v.nom, 80).toUpperCase()} du site ${v.site} (${libelleMotifRetrait(v)}). Transport demandé à la Caisse${num ? ` : ${num}` : ""}. Pensez à le remplacer.`,
});

// ---------------------------------------------------------------- 2. Échange de postes
export const CHAMPS_ECHANGE = [
  { k: "camion", libelle: "Leurs camions" },
  { k: "site", libelle: "Leurs sites" },
  { k: "service", libelle: "Jour et nuit" },
];
const libService = (s) => (s === "nuit" ? "nuit" : s === "jour" ? "jour" : "?");

/**
 * Contrôle d'un échange. `a`, `b` = { nom, camion, site, service } (situation actuelle de chacun) → liste d'erreurs
 */
export function controlerEchange({ a, b, champs = [], date, motif, aujourdhui } = {}) {
  const e = [];
  if (!a?.nom || !b?.nom) e.push("Choisir les deux chauffeurs.");
  else if (clePersonneC(a.nom) === clePersonneC(b.nom)) e.push("Choisir deux chauffeurs différents.");
  const ch = (champs || []).filter((k) => CHAMPS_ECHANGE.some((x) => x.k === k));
  if (!ch.length) e.push("Choisir ce qu'ils échangent : camions, sites, jour et nuit.");
  if (!date) e.push("Indiquer la date de l'échange.");
  else if (date < aujourdhui) e.push("La date de l'échange est passée.");
  else if (date > plus(aujourdhui, 14)) e.push("Échange au plus 14 jours à l'avance.");
  if (texte(motif).length < 4) e.push("Indiquer le motif de l'échange.");
  if (a?.nom && b?.nom) {
    if (ch.includes("camion") && (!a.camion || !b.camion)) e.push(`Camion inconnu pour ${!a.camion ? a.nom : b.nom} : il doit avoir pointé avec son camion ces 14 derniers jours.`);
    if (ch.includes("camion") && a.camion && b.camion && a.camion === b.camion) e.push("Ils ont le même camion.");
    if (ch.includes("site") && (!a.site || !b.site)) e.push(`Site inconnu pour ${!a.site ? a.nom : b.nom}.`);
    if (ch.includes("site") && a.site && b.site && a.site === b.site) e.push("Ils sont déjà sur le même site.");
    if (ch.includes("service") && a.service === b.service) e.push(`Ils sont tous les deux de ${libService(a.service)} : rien à échanger.`);
  }
  return e;
}

/** Nouvelle situation de chacun après l'échange */
export function apresEchange(a, b, champs = []) {
  const na = { ...a }; const nb = { ...b };
  for (const k of champs) { na[k] = b[k] || ""; nb[k] = a[k] || ""; }
  return { a: na, b: nb };
}

export const texteEchange = (a, b, champs) => champs.map((k) => (k === "camion" ? `camions (${a.camion} ⇄ ${b.camion})`
  : k === "site" ? `sites (${a.site} ⇄ ${b.site})` : `jour et nuit (${libService(a.service)} ⇄ ${libService(b.service)})`)).join(", ");

/** Cases du planning concernées : cases prévues par la RH (pas celles reprises du pointage ou du Drive) */
const casePrevue = (x) => !!x?.c && !["pointage", "drive"].includes(x.src);
const TRAVAIL_JN = ["J", "N"];
/**
 * Échange dans les cases prévues du planning, du `du` au `au` : jours où les deux ont une case prévue.
 * → { joursA, joursB, dates }
 */
export function echangerCases(joursA = {}, joursB = {}, { champs = [], du, au } = {}) {
  const ja = { ...joursA }; const jb = { ...joursB }; const dates = [];
  for (const d of Object.keys({ ...ja, ...jb }).sort()) {
    if (d < du || d > au) continue;
    const x = ja[d]; const y = jb[d];
    if (!casePrevue(x) || !casePrevue(y)) continue;
    const nx = { ...x }; const ny = { ...y };
    let change = false;
    if (champs.includes("site") && (x.s || y.s) && x.s !== y.s) { nx.s = y.s || ""; ny.s = x.s || ""; change = true; }
    if (champs.includes("camion") && (x.e || y.e) && x.e !== y.e) { nx.e = y.e || ""; ny.e = x.e || ""; change = true; }
    if (champs.includes("service") && TRAVAIL_JN.includes(x.c) && TRAVAIL_JN.includes(y.c) && x.c !== y.c) { nx.c = y.c; ny.c = x.c; change = true; }
    if (change) { ja[d] = nx; jb[d] = ny; dates.push(d); }
  }
  return { joursA: ja, joursB: jb, dates };
}
export const messageEchange = (a, b, champs, date, par) => ({
  titre: `Échange de postes : ${a.nom} ⇄ ${b.nom}`,
  corps: `À partir du ${fr(date)}, ${par || "votre responsable"} échange ${texteEchange(a, b, champs)}. Pointez avec votre nouveau camion, sur votre nouveau site et dans votre nouveau service.`,
});

// ---------------------------------------------------------------- Situation actuelle d'un chauffeur (pointage)
const ETATS = ["declaree", "validee"];
const HORS = ["Hors site", "Siège LS", ""];
const PRESENCE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "repos", "malade"];
export const presenceSurSiteC = (j) => !!j && ETATS.includes(j.etat) && PRESENCE.includes(j.situation) && !HORS.includes(String(j.site || "").trim());
const vehiculeDe = (j) => j?.soir?.changement?.vehicule || j?.details?.vehicule || "";

/** Journées par personne (clé mots triés), triées par date */
export function journeesParPersonne(journees = []) {
  const m = new Map();
  for (const j of journees) {
    if (!j?.nom || !j.date) continue;
    const k = clePersonneC(j.nom);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(j);
  }
  for (const l of m.values()) l.sort((x, y) => x.date.localeCompare(y.date));
  return m;
}

/**
 * Situation d'un chauffeur au jour `aujourdhui` d'après ses journées et son attribution :
 * { camion, service, site, dernierePresence, aujourdhuiSurSite }
 */
export function situationChauffeur(journees = [], { aujourdhui, attribution = null, affectation = "" } = {}) {
  const ok = journees.filter((j) => ETATS.includes(j.etat) && j.date <= aujourdhui);
  const recent = ok.filter((j) => ecart(j.date, aujourdhui) <= 14);
  const avecCamion = [...recent].reverse().find((j) => j.situation === "en_fonction_camion" && vehiculeDe(j));
  const avecService = [...recent].reverse().find((j) => j.service === "jour" || j.service === "nuit");
  const presences = ok.filter(presenceSurSiteC);
  const derniere = presences[presences.length - 1] || null;
  // Poste attribué par un échange : valable jusqu'au premier pointage qui suit le jour de l'échange
  const attrib = attribution && attribution.depuis <= aujourdhui ? attribution : null;
  const camionAttribue = attrib?.camion && !(avecCamion && avecCamion.date > attrib.depuis) ? attrib.camion : "";
  const serviceAttribue = attrib?.service && !(avecService && avecService.date > attrib.depuis) ? attrib.service : "";
  return {
    camion: camionAttribue || vehiculeDe(avecCamion) || "",
    service: serviceAttribue || avecService?.service || "jour",
    site: affectation || derniere?.site || "",
    dernierePresence: derniere?.date || "",
    aujourdhuiSurSite: presences.some((j) => j.date === aujourdhui),
    attribue: camionAttribue || serviceAttribue ? { camion: camionAttribue, service: serviceAttribue, depuis: attrib.depuis, avec: attrib.avec || "" } : null,
  };
}

// ---------------------------------------------------------------- 4. Alertes RH
export const JOURS_HORS_SITE = 7;
export const JOURS_SANS_CAMION = 2;
export const JOURS_DUS = 22;
const FENETRE = 60;

/**
 * Chauffeurs pas sur un site depuis plus de 7 jours (au moins une présence sur site dans les 60 derniers jours).
 * → [{ nom, cle, dernier, jours, site, derniereSituation, cleAlerte }]
 */
export function horsSiteTropLongtemps(parPersonne = new Map(), chauffeurs = [], aujourdhui) {
  const r = [];
  for (const p of chauffeurs) {
    const k = clePersonneC(p.nom);
    const l = (parPersonne.get(k) || []).filter((j) => j.date <= aujourdhui && ecart(j.date, aujourdhui) <= FENETRE);
    const pres = l.filter(presenceSurSiteC);
    const der = pres[pres.length - 1];
    if (!der) continue;
    const jours = ecart(der.date, aujourdhui);
    if (jours <= JOURS_HORS_SITE) continue;
    const apres = l.filter((j) => j.date > der.date && ETATS.includes(j.etat));
    const sit = apres[apres.length - 1];
    r.push({ nom: p.nom, cle: k, dernier: der.date, jours, site: der.site || "", derniereSituation: sit ? `${sit.situation}${sit.site ? ` (${sit.site})` : ""}` : "", cleAlerte: `hors_${k}_${der.date}` });
  }
  return r.sort((a, b) => b.jours - a.jours || a.nom.localeCompare(b.nom));
}

/**
 * Chauffeurs pointés « sans camion » au moins 2 jours de suite, la série allant jusqu'à aujourd'hui ou hier.
 * → [{ nom, cle, debut, fin, jours, site, motifs, cleAlerte }]
 */
export function sansCamionConsecutif(parPersonne = new Map(), chauffeurs = [], aujourdhui) {
  const r = [];
  const hier = plus(aujourdhui, -1);
  for (const p of chauffeurs) {
    const k = clePersonneC(p.nom);
    const l = (parPersonne.get(k) || []).filter((j) => ETATS.includes(j.etat) && j.date <= aujourdhui);
    const sc = new Map(l.filter((j) => j.situation === "sans_camion").map((j) => [j.date, j]));
    let fin = sc.has(aujourdhui) ? aujourdhui : sc.has(hier) ? hier : "";
    if (!fin) continue;
    let debut = fin; const motifs = new Set();
    while (sc.has(plus(debut, -1))) debut = plus(debut, -1);
    for (let d = debut; d <= fin; d = plus(d, 1)) { const m = sc.get(d)?.details?.motif; if (m) motifs.add(m); }
    const jours = ecart(debut, fin) + 1;
    if (jours < JOURS_SANS_CAMION) continue;
    r.push({ nom: p.nom, cle: k, debut, fin, jours, site: sc.get(fin)?.site || "", motifs: [...motifs], cleAlerte: `sanscam_${k}_${debut}` });
  }
  return r.sort((a, b) => b.jours - a.jours || a.nom.localeCompare(b.nom));
}

// ---------------------------------------------------------------- Chauffeurs en repos et jours sans camion (29/12/2026)
// Mme SOULAMA : « voir les chauffeurs plutôt en repos, tout site confondu, en mentionnant le dernier site sur lequel il
// était » ; « pour les chauffeurs sans camion, mentionner depuis combien de jours ils sont sans camion ».
const TRAVAIL_AUJ = ["en_fonction_camion", "demi_journee", "mixte", "mission"];
const SANS_CAMION_REPOS = "Repos à la villa";
const estReposPointage = (j) => !!j && ETATS.includes(j.etat) && (j.situation === "repos" || (j.situation === "sans_camion" && j.details?.motif === SANS_CAMION_REPOS));

/**
 * Chauffeurs en repos au jour `aujourdhui`, tous sites :
 * - transport « Départ en repos » payé (rotation) ;
 * - sinon pointé « Repos sur site » ou « Repos à la villa » aujourd'hui (à défaut hier) ;
 * - sinon case R (repos) du planning aujourd'hui.
 * Un chauffeur pointé au travail aujourd'hui n'est jamais en repos.
 * `repos(cle)` → { enRepos, depuis, jours, num } (rotation) ; `cases` : Map clé → { "AAAA-MM-JJ": case } du planning.
 * → [{ nom, cle, poste, source: transport | pointage | planning, libelle, depuis, jours, dernierSite, derniereDate, num, siteRepos }]
 */
export function chauffeursEnRepos({ chauffeurs = [], parPersonne = new Map(), repos = () => null, cases = new Map(), affectations = new Map(), aujourdhui }) {
  const hier = plus(aujourdhui, -1);
  const r = [];
  for (const p of chauffeurs) {
    const k = clePersonneC(p.nom);
    const l = (parPersonne.get(k) || []).filter((j) => ETATS.includes(j.etat) && j.date <= aujourdhui);
    const jt = l.find((j) => j.date === aujourdhui) || null;
    if (jt && (TRAVAIL_AUJ.includes(jt.situation) || (jt.situation === "sans_camion" && !estReposPointage(jt)))) continue;
    const pres = l.filter(presenceSurSiteC);
    const cs = cases.get(k) || {};
    const dates = Object.keys(cs).filter((d) => d <= aujourdhui).sort();
    let item = null;
    const t = repos(k);
    if (t?.enRepos) item = { source: "transport", libelle: "Transport « Départ en repos » payé", depuis: t.depuis, jours: t.jours, num: t.num || "" };
    if (!item) {
      const jr = estReposPointage(jt) ? jt : !jt && estReposPointage(l.find((j) => j.date === hier)) ? l.find((j) => j.date === hier) : null;
      if (jr) {
        const set = new Set(l.filter(estReposPointage).map((j) => j.date));
        let d = jr.date; while (set.has(plus(d, -1))) d = plus(d, -1);
        item = { source: "pointage", libelle: jr.situation === "repos" ? "Pointé « Repos sur site »" : "Pointé « Repos à la villa »", depuis: d, jours: ecart(d, aujourdhui) + 1, siteRepos: jr.site || "" };
      }
    }
    if (!item && !jt && cs[aujourdhui]?.c === "R") {
      let d = aujourdhui; while (cs[plus(d, -1)]?.c === "R") d = plus(d, -1);
      item = { source: "planning", libelle: "Repos au planning", depuis: d, jours: ecart(d, aujourdhui) + 1 };
    }
    if (!item) continue;
    // Dernier site : dernière présence sur un site (pointage), sinon dernière case du planning avec un site, sinon l'affectation
    const der = pres[pres.length - 1];
    const derCase = [...dates].reverse().find((d) => cs[d]?.s && !HORS.includes(String(cs[d].s).trim()));
    let dernierSite = der?.site || "", derniereDate = der?.date || "";
    if (derCase && (!derniereDate || derCase > derniereDate)) { dernierSite = cs[derCase].s; derniereDate = derCase; }
    if (!dernierSite) dernierSite = item.siteRepos || affectations.get(k) || p.site || "";
    r.push({ nom: p.nom, cle: k, poste: p.poste || "", ...item, dernierSite, derniereDate });
  }
  return r.sort((a, b) => b.jours - a.jours || a.nom.localeCompare(b.nom));
}

/**
 * Jours de suite « sans camion » qui finissent au jour `date` (ou à la dernière journée pointée, si elle est d'hier) :
 * → Map clé → { jours, depuis, motifs }
 */
export function joursSansCamion(parPersonne = new Map(), date) {
  const m = new Map();
  for (const [k, l0] of parPersonne) {
    const l = l0.filter((j) => j.date <= date && j.etat !== "retournee");
    const sc = new Map(l.filter((j) => j.situation === "sans_camion").map((j) => [j.date, j]));
    if (!sc.has(date)) continue;
    let d = date; const motifs = new Set();
    while (sc.has(plus(d, -1))) d = plus(d, -1);
    for (let x = d; x <= date; x = plus(x, 1)) { const mt = sc.get(x)?.details?.motif; if (mt) motifs.add(mt); }
    m.set(k, { jours: ecart(d, date) + 1, depuis: d, motifs: [...motifs] });
  }
  return m;
}

const finDeMois = (mois) => { const [a, m] = mois.split("-").map(Number); return jourIso(Date.UTC(a, m, 0, 12)); };
export const joursDuMois = (mois) => Number(finDeMois(mois).slice(8));
/**
 * Période du bilan du lundi : les 7 premiers jours du mois, le mois précédent complet ; ensuite le mois en cours jusqu'à hier.
 * → { mois, debut, fin, complet }
 */
export function periodeBilan(aujourdhui) {
  if (Number(aujourdhui.slice(8)) <= 7) {
    const fin = plus(`${aujourdhui.slice(0, 7)}-01`, -1);
    return { mois: fin.slice(0, 7), debut: `${fin.slice(0, 7)}-01`, fin, complet: true };
  }
  return { mois: aujourdhui.slice(0, 7), debut: `${aujourdhui.slice(0, 7)}-01`, fin: plus(aujourdhui, -1), complet: false };
}
const arrondi1 = (x) => Math.round(x * 10) / 10;

/**
 * Jours sur site au prorata de 22 jours par mois. Arrivée dans l'entreprise pendant le mois : comptée à partir de l'arrivée
 * (`embauches` : Map clé → date). → { periode, lignes: [{ nom, cle, debut, jours, attendu, manque, site }] } (sous le prorata)
 */
export function bilan22(parPersonne = new Map(), chauffeurs = [], periode, { embauches = new Map() } = {}) {
  const lignes = [];
  const nbMois = joursDuMois(periode.mois);
  for (const p of chauffeurs) {
    const k = clePersonneC(p.nom);
    const arrivee = embauches.get(k);
    const debut = arrivee && arrivee > periode.debut ? arrivee : periode.debut;
    if (debut > periode.fin) continue;
    const ecoules = ecart(debut, periode.fin) + 1;
    const attendu = arrondi1((JOURS_DUS * ecoules) / nbMois);
    const l = (parPersonne.get(k) || []).filter((j) => j.date >= debut && j.date <= periode.fin && presenceSurSiteC(j));
    const dates = new Set(l.map((j) => j.date));
    const jours = dates.size;
    if (jours >= attendu) continue;
    const der = l[l.length - 1];
    lignes.push({ nom: p.nom, cle: k, debut, jours, attendu, manque: arrondi1(attendu - jours), site: der?.site || p.site || "" });
  }
  return { periode, lignes: lignes.sort((a, b) => b.manque - a.manque || a.nom.localeCompare(b.nom)) };
}

const liste = (l, f, max = 12) => l.slice(0, max).map(f).join(" ; ") + (l.length > max ? ` ; et ${l.length - max} autre(s)` : "");
export const messageHorsSite = (l) => ({
  titre: `RH : ${l.length} chauffeur(s) pas sur un site depuis plus de ${JOURS_HORS_SITE} jours`,
  corps: liste(l, (x) => `${x.nom} (${x.jours} j, dernier jour sur site le ${fr(x.dernier)}${x.site ? ` à ${x.site}` : ""})`),
});
export const messageSansCamion = (l) => ({
  titre: `RH : ${l.length} chauffeur(s) sans camion ${JOURS_SANS_CAMION} jours de suite ou plus`,
  corps: liste(l, (x) => `${x.nom} (${x.jours} j depuis le ${fr(x.debut)}${x.site ? `, ${x.site}` : ""}${x.motifs.length ? ` : ${x.motifs.join(", ")}` : ""})`),
});
export const messageBilan22 = (b) => ({
  titre: `${b.lignes.length} chauffeur(s) sous ${JOURS_DUS} jours sur site (${b.periode.complet ? `mois de ${b.periode.mois.split("-").reverse().join("/")}` : `au ${fr(b.periode.fin)}, prorata du mois`})`,
  corps: liste(b.lignes, (x) => `${x.nom} : ${x.jours} j sur ${x.attendu} attendus`),
});
