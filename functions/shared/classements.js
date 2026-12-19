// Classements du soir (Mme SOULAMA, 16/12/2026) : chaque soir, le coursier qui a fait le plus de courses depuis le
// début du mois est félicité (« si vous continuez comme ça, il y aura une prime cette fin de mois ») et les autres
// sont prévenus qu'ils ne sont pas en tête ; pareil pour les chauffeurs, par site : pannes déclarées, kilométrages
// justes et jours de travail. Une égalité en tête : tous les premiers sont félicités. Personne n'est classé à zéro.
import { cleSansOrdre } from "./planning/index.js";

export const debutDuMois = (jour) => `${String(jour).slice(0, 7)}-01`;
const dansLeMois = (d, jour) => !!d && String(d).slice(0, 10) >= debutDuMois(jour) && String(d).slice(0, 10) <= String(jour).slice(0, 10);
/** Jours restants dans le mois après `jour` */
export function joursRestants(jour) {
  const [a, m, j] = String(jour).split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate() - j;
}

/** Rang de chaque ligne (score décroissant), égalités au même rang ; les lignes à 0 ne sont pas classées */
export function classer(lignes = []) {
  const avec = lignes.filter((l) => l.score > 0).sort((a, b) => b.score - a.score || String(a.nom).localeCompare(String(b.nom)));
  let rang = 0; let prec = null;
  return avec.map((l, i) => { if (l.score !== prec) { rang = i + 1; prec = l.score; } return { ...l, rang }; });
}

// ---------------------------------------------------------------- Coursiers
/** Courses faites depuis le début du mois, par coursier (uid) */
export function classementCoursiers(courses = [], coursiers = [], jour) {
  const n = new Map(coursiers.map((c) => [c.uid, 0]));
  for (const c of courses) {
    if (c?.statut !== "faite" || !n.has(c.coursier?.uid)) continue;
    if (dansLeMois(c.fini?.date || c.date, jour)) n.set(c.coursier.uid, n.get(c.coursier.uid) + 1);
  }
  return classer(coursiers.map((c) => ({ uid: c.uid, nom: c.nom, score: n.get(c.uid) || 0, courses: n.get(c.uid) || 0 })));
}

const s = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
export function messagesCoursiers(classement = [], jour) {
  const tete = classement.filter((l) => l.rang === 1);
  if (!tete.length) return [];
  const max = tete[0].courses; const reste = joursRestants(jour);
  return classement.map((l) => l.rang === 1
    ? { uid: l.uid, titre: "🏆 Bravo, vous êtes en tête !", corps: `${tete.length > 1 ? "À égalité en tête des coursiers" : "Vous êtes le premier des coursiers"} ce mois-ci avec ${s(l.courses, "course faite")}. Si vous continuez comme ça, il y aura une prime pour vous à la fin du mois.` }
    : { uid: l.uid, titre: "Vous n'êtes pas en tête ce mois-ci", corps: `Malheureusement, vous n'êtes pas en tête des coursiers : ${s(l.courses, "course faite")} ce mois-ci, le premier en a ${max}. Vous risquez de ne pas avoir de prime ce mois-ci${reste > 0 ? ` ; il reste ${s(reste, "jour")} pour remonter` : ""}.` });
}

// ---------------------------------------------------------------- Chauffeurs
const AU_TRAVAIL = { en_fonction_camion: 1, sans_camion: 1, demi_journee: 0.5, mixte: 1, mission: 1 };
const SANS_SITE = ["Siège LS", "Hors site", ""];
const corrige = (j) => (j.correctionsCompteur || []).length > 0 || (j.corrections || []).some((c) => (c.champs || []).some((x) => /compteur|kilom|horam/i.test(String(x))));
/** Kilométrage juste : compteur du matin et de fin de journée donnés, cohérents, jamais corrigés après coup */
export function kilometrageJuste(j) {
  if (j?.situation !== "en_fonction_camion" || j.etat === "retournee") return false;
  const a = Number(j.details?.compteur); const b = Number(j.soir?.compteurFin);
  if (!Number.isFinite(a) || j.details?.compteur === "" || j.details?.compteur == null) return false;
  if (j.soir?.compteurFin === "" || j.soir?.compteurFin == null || !Number.isFinite(b)) return false;
  return b >= a && !corrige(j);
}

/**
 * Score du mois de chaque chauffeur : jours de travail (demi-journée 0,5) + kilométrages justes + pannes déclarées
 * par lui (nouvelle panne ou signalement depuis le Pointage). Site = celui de son dernier pointage du mois ;
 * Siège LS et Hors site ne sont pas classés. @param journees pointage_jours du mois ; @param pannes saisies `entries`.
 * @returns { [site]: classement }
 */
// Comportement au volant observé aux caméras intérieures par l'agent de suivi des convois (19/12/2026, réponse « Oui »
// de Mme SOULAMA) : chaque observation du mois retire des points ; « Bon comportement » ne retire rien.
export const POINTS_COMPORTEMENT = { bon: 0, ameliorer: -1, risque: -2, danger: -3 };
const dateDe = (at) => (typeof at === "number" ? new Date(at).toISOString().slice(0, 10) : String(at || "").slice(0, 10));

export function classementChauffeurs({ journees = [], pannes = [], observations = [], estChauffeur = () => true, jour }) {
  const parCle = new Map();
  const fiche = (nom) => {
    const k = cleSansOrdre(nom);
    if (!k) return null;
    if (!parCle.has(k)) parCle.set(k, { cle: k, nom, uid: null, jours: 0, km: 0, pannes: 0, comportement: 0, observations: 0, site: "", dernier: "" });
    return parCle.get(k);
  };
  for (const j of journees) {
    if (!dansLeMois(j.date, jour) || j.etat === "retournee" || !estChauffeur(j)) continue;
    const f = fiche(j.nom); if (!f) continue;
    if (j.uid && !f.uid) f.uid = j.uid;
    f.jours += AU_TRAVAIL[j.situation] || 0;
    if (kilometrageJuste(j)) f.km += 1;
    if (j.site && String(j.date) >= f.dernier) { f.site = j.site; f.dernier = String(j.date); }
  }
  for (const e of pannes) {
    if (e.doublon_de) continue;
    const declarations = [];
    if (e.origine === "pointage" && e.declarant?.nom) declarations.push({ nom: e.declarant.nom, at: e.ts });
    for (const g of e.signalements || []) if (g.origine === "pointage" && g.par?.nom) declarations.push({ nom: g.par.nom, at: g.at });
    for (const x of declarations) {
      const date = typeof x.at === "number" ? new Date(x.at).toISOString().slice(0, 10) : String(x.at || "").slice(0, 10);
      if (!dansLeMois(date, jour)) continue;
      const f = parCle.get(cleSansOrdre(x.nom));
      if (f) f.pannes += 1; // seulement les chauffeurs pointés ce mois-ci
    }
  }
  for (const e of observations) {
    if (e?.type !== "comportement" || e.annule || !e.comportement) continue;
    if (!dansLeMois(dateDe(e.at), jour)) continue;
    const f = parCle.get(cleSansOrdre(e.comportement.conducteur));
    if (!f) continue; // seulement les chauffeurs pointés ce mois-ci
    f.observations += 1;
    f.comportement += POINTS_COMPORTEMENT[e.comportement.appreciation] || 0;
  }
  const parSite = {};
  for (const f of parCle.values()) {
    if (SANS_SITE.includes(f.site)) continue;
    f.score = Math.round((f.jours + f.km + f.pannes + f.comportement) * 10) / 10;
    (parSite[f.site] ||= []).push(f);
  }
  return Object.fromEntries(Object.entries(parSite).map(([site, l]) => [site, classer(l)]));
}

const virgule = (n) => String(n).replace(".", ",");
const detail = (l) => `${s(virgule(l.jours), "jour")} de travail, ${s(l.km, "kilométrage")} juste${l.km > 1 ? "s" : ""}, ${s(l.pannes, "panne")} déclarée${l.pannes > 1 ? "s" : ""}${l.comportement < 0 ? `, ${l.comportement} point${l.comportement < -1 ? "s" : ""} pour le comportement au volant (caméra)` : ""}`;
/** Messages du soir pour les chauffeurs d'un site (seulement ceux qui ont un compte) */
export function messagesChauffeurs(site, classement = [], jour) {
  const tete = classement.filter((l) => l.rang === 1);
  if (!tete.length) return [];
  const max = tete[0].score; const reste = joursRestants(jour);
  return classement.filter((l) => l.uid).map((l) => l.rang === 1
    ? { uid: l.uid, titre: "🏆 Bravo, vous êtes le premier chauffeur de votre site !", corps: `${tete.length > 1 ? "À égalité en tête" : "En tête"} des chauffeurs de ${site} ce mois-ci : ${detail(l)}. Si vous continuez comme ça, il y aura une prime pour vous à la fin du mois.` }
    : { uid: l.uid, titre: "Vous n'êtes pas en tête de votre site", corps: `Malheureusement, vous n'êtes pas en tête des chauffeurs de ${site} ce mois-ci (${detail(l)} ; ${virgule(l.score)} point${l.score > 1 ? "s" : ""}, le premier en a ${virgule(max)}). Vous risquez de ne pas avoir de prime ce mois-ci${reste > 0 ? ` ; il reste ${s(reste, "jour")} pour remonter` : ""} : pointez chaque jour, donnez votre vrai kilométrage matin et soir, déclarez chaque panne${l.comportement < 0 ? ", et conduisez prudemment avec vos ÉPI (ceinture, gilet), sans téléphone" : ""}.` });
}
