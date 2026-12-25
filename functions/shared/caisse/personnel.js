// Liste du personnel (choix des bénéficiaires dans la Caisse) : nettoyage et vérification.
// Stockée dans caisse_config/personnel (lisible par les membres de la caisse uniquement).

import { SITES } from "../sites.js";
import { similariteNoms } from "../rh/contrats.js";

/**
 * Numéro de téléphone d'un salarié (v420, Mme SOULAMA du 13/12/2026 : « dans les paramètres, modifier ou ajouter le
 * numéro de téléphone d'un collaborateur ») : chiffres seulement ; 10 chiffres, ou 225 + 10 chiffres (même règle que le numéro Wave).
 * C'est aussi son numéro Wave (rations : une personne, un numéro).
 */
export const chiffresTelephone = (t) => String(t ?? "").replace(/\D/g, "");
export const telephoneValide = (t) => { const c = chiffresTelephone(t); return c.length === 10 || (c.length === 13 && c.startsWith("225")); };
export const MESSAGE_TELEPHONE = "Numéro de téléphone : 10 chiffres (ex. 07 07 00 00 00).";

const net = (s, max = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Rangement de la liste (demande de David du 04/11/2026) : sites ramenés aux noms de l'application quand il n'y a aucun doute
 * (« TONGON » → Tongon, « SIEGE » → Siège LS, « — » → vide) ; les autres (KASSERE, CML, MOJ, COMMUNAUTE …) restent tels quels.
 */
const SITES_PAIE = { SIEGE: "Siège LS", "SIEGE LS": "Siège LS", BOUNDIALI: "Fonondara/Boundiali", SOUBRE: "PFO Soubré" };
export function siteDuPersonnel(site) {
  const t = net(site, 40);
  if (!t || /^[-—–.\s]+$/.test(t)) return "";
  const k = sansAccents(t).toUpperCase().replace(/\s*\/\s*/g, "/");
  if (SITES_PAIE[k]) return SITES_PAIE[k];
  return SITES.find((x) => sansAccents(x).toUpperCase().replace(/\s*\/\s*/g, "/") === k) || t;
}
/** Même nom, mots dans un autre ordre (« OUMAR KONATE » / « KONATE OUMAR ») */
export const cleMotsTries = (nom) => sansAccents(nom).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
/** Classement : catégorie, puis nom */
export const trierPersonnel = (liste) => [...liste].sort((a, b) => String(a.categorie).localeCompare(String(b.categorie), "fr") || String(a.nom).localeCompare(String(b.nom), "fr"));
/** Noms très proches déjà dans la liste (orthographe voisine, homonyme numéroté) : à confirmer, jamais bloquant seul */
export const SEUIL_NOM_PROCHE = 0.9;
export function nomsProches(nom, liste = []) {
  return liste.map((p) => ({ nom: p.nom, score: similariteNoms(nom, p.nom) }))
    .filter((x) => x.score >= SEUIL_NOM_PROCHE && x.nom !== net(nom).toUpperCase()).sort((a, b) => b.score - a.score).slice(0, 3);
}

/**
 * Nettoie une liste saisie : noms en majuscules, sans doublon, vides retirés.
 * @returns {{ personnel: Array<{nom, poste, categorie, site}>, erreurs: string[] }}
 */
export function validerPersonnel(liste) {
  const erreurs = [];
  if (!Array.isArray(liste)) return { personnel: [], erreurs: ["Liste du personnel invalide."] };
  const vus = new Map();
  const personnel = [];
  for (const p of liste) {
    const nom = net(p?.nom).toUpperCase();
    if (!nom) continue;
    if (nom.length < 3) { erreurs.push(`Nom trop court : « ${nom} ».`); continue; }
    const k = cleMotsTries(nom);
    if (vus.has(k)) { erreurs.push(vus.get(k) === nom ? `Nom en double : ${nom}.` : `${nom} et ${vus.get(k)} : même nom dans un autre ordre, gardez une seule ligne.`); continue; }
    vus.set(k, nom);
    const tel = chiffresTelephone(p.telephone);
    const telOk = !tel || telephoneValide(tel);
    if (!telOk) erreurs.push(`${nom} : ${MESSAGE_TELEPHONE}`);
    // Numéro Wave retenu (v580) : distinct du téléphone, il passe avant lui pour les paiements
    const wave = chiffresTelephone(p.wave);
    const waveOk = !wave || telephoneValide(wave);
    if (!waveOk) erreurs.push(`${nom} : numéro Wave faux (10 chiffres).`);
    const waveMaj = wave && waveOk && p.waveMaj && typeof p.waveMaj === "object" ? { waveMaj: p.waveMaj } : {};
    // v582 : numéro confirmé par la personne (et historique des déblocages) gardé
    if (wave && waveOk && p.waveConfirme && typeof p.waveConfirme === "object") waveMaj.waveConfirme = p.waveConfirme;
    if (Array.isArray(p.deblocagesWave) && p.deblocagesWave.length) waveMaj.deblocagesWave = p.deblocagesWave.slice(-20);
    personnel.push({ nom, poste: net(p.poste), categorie: net(p.categorie, 40).toUpperCase() || "AUTRES", site: siteDuPersonnel(p.site), ...(tel && telOk ? { telephone: tel } : {}), ...(wave && waveOk ? { wave, ...waveMaj } : {}) });
  }
  if (!personnel.length) erreurs.push("La liste du personnel est vide.");
  personnel.splice(0, personnel.length, ...trierPersonnel(personnel));
  if (personnel.length > 2000) erreurs.push("Liste trop longue (2 000 personnes au maximum).");
  return { personnel, erreurs };
}

/** Ajout d'une personne (chauffeur, nouvel employé) : accessible à la RAF, qui ne modifie pas le reste de la liste */
export const peutAjouterPersonne = (u) => u.roles.includes("DG") || u.roles.includes("RAF") || !!u.support;

/**
 * Superviseurs (demande de David du 04/11/2026) : ajoutent des chauffeurs et conducteurs d'engins, rien d'autre.
 * Superviseur = rôle Caisse SUP, ou superviseur de site désigné dans Opérations > Paramètres.
 */
export const CATEGORIES_CHAUFFEURS = ["CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS"];
export const MESSAGE_CHAUFFEURS_SEULEMENT = "Les superviseurs ajoutent seulement des chauffeurs ou conducteurs d'engins (catégorie Conduite poids lourds ou Conduite d'engins).";
export const estSuperviseurCaisse = (u, cfgOps) => (u?.roles || []).includes("SUP") || (cfgOps?.superviseurs || []).some((x) => x.uid && x.uid === u?.uid);
/** "tout" (RAF, Direction, support), "chauffeurs" (superviseurs) ou null */
export const droitAjoutPersonne = (u, cfgOps) => (peutAjouterPersonne(u) ? "tout" : estSuperviseurCaisse(u, cfgOps) ? "chauffeurs" : null);

/** Ajoute une personne à la liste : personne d'autre n'est modifié, un nom déjà présent est refusé */
export function ajouterPersonne(liste, p, { chauffeursSeulement = false, confirmeProche = false } = {}) {
  const { personnel, erreurs } = validerPersonnel([p]);
  if (erreurs.length) return { personnel: liste, erreurs: [net(p?.nom) ? erreurs[0] : "Nom obligatoire."] };
  const nouveau = personnel[0];
  if (chauffeursSeulement && !CATEGORIES_CHAUFFEURS.includes(nouveau.categorie)) return { personnel: liste, erreurs: [MESSAGE_CHAUFFEURS_SEULEMENT] };
  if (liste.some((x) => x.nom === nouveau.nom)) {
    return { personnel: liste, erreurs: [`${nouveau.nom} est déjà dans la liste. Pour un homonyme, ajoutez un chiffre (ex. ${nouveau.nom} 2).`] };
  }
  const inverse = liste.find((x) => cleMotsTries(x.nom) === cleMotsTries(nouveau.nom));
  if (inverse) return { personnel: liste, erreurs: [`${inverse.nom} est déjà dans la liste (mêmes noms dans un autre ordre) : c'est la même personne.`] };
  const proches = nomsProches(nouveau.nom, liste);
  if (proches.length && !confirmeProche) {
    return { personnel: liste, proches, erreurs: [`Nom proche de ${proches.map((x) => x.nom).join(", ")} : vérifiez que ce n'est pas la même personne, puis confirmez.`] };
  }
  return { personnel: trierPersonnel([...liste, nouveau]), nom: nouveau.nom, erreurs: [] };
}

/**
 * Modification ou retrait d'une seule personne (tableau du personnel, 04/11/2026) : la liste entière est revérifiée
 * (doublons, noms inversés) et rangée. `p` = null : retrait.
 */
export function modifierPersonneListe(liste, nomAvant, p) {
  const i = liste.findIndex((x) => x.nom === net(nomAvant).toUpperCase());
  if (i < 0) return { personnel: liste, erreurs: [`${net(nomAvant)} n'est plus dans la liste.`] };
  // Numéro Wave retenu (v580) : gardé si la fiche envoyée ne le mentionne pas (ancien écran) ou ne le change pas
  const ancien = liste[i];
  let q = p;
  if (p && !Object.prototype.hasOwnProperty.call(p, "wave")) q = { ...p, ...(ancien.wave ? { wave: ancien.wave, ...(ancien.waveMaj ? { waveMaj: ancien.waveMaj } : {}) } : {}) };
  else if (p && chiffresTelephone(p.wave) && chiffresTelephone(p.wave) === chiffresTelephone(ancien.wave)) q = { ...p, ...(ancien.waveMaj ? { waveMaj: ancien.waveMaj } : {}) };
  else if (p && chiffresTelephone(p.wave)) q = { ...p, waveMaj: { source: "Paramètres" } };
  if (q) {
    // v582 : un numéro confirmé par la personne ne se change pas ici (déblocage par la RAF ou la Direction)
    const { waveConfirme: _ignore, deblocagesWave: _ignore2, ...propre } = q;
    q = ancien.waveConfirme
      ? { ...propre, wave: ancien.wave, ...(ancien.waveMaj ? { waveMaj: ancien.waveMaj } : {}), waveConfirme: ancien.waveConfirme }
      : propre;
    if (ancien.deblocagesWave) q.deblocagesWave = ancien.deblocagesWave;
  }
  const suite = p ? liste.map((x, k) => (k === i ? q : x)) : liste.filter((_, k) => k !== i);
  if (p && !net(p.nom)) return { personnel: liste, erreurs: ["Nom obligatoire."] };
  return validerPersonnel(suite);
}

/**
 * Comptes absents de la liste du personnel (v378, demande de David du 08/12/2026 : « fais-le automatiquement », après le
 * cas de M. N'GUESSAN, nouveau superviseur introuvable dans les listes) : chaque compte actif de l'application est ajouté
 * à la liste du personnel s'il n'y est pas. Jamais de doublon : même nom, mêmes mots dans un autre ordre, ou nom très proche
 * (à vérifier par la RAF) → laissé de côté. Catégorie et poste du compte, sinon déduits du rôle.
 * @returns {{ personnel, ajouts: string[], proches: Array<{nom, proche}> }}
 */
const CATEGORIE_DU_ROLE = { SUP: "DIRECTION DE SITE", TECH: "MAINTENANCE", HSE: "ADMINISTRATION", DG: "ADMINISTRATION", RAF: "ADMINISTRATION", CAISSE: "ADMINISTRATION", N1: "DIRECTION DE SITE", OPS: "DIRECTION DE SITE", COURSIER: "SERVICES GENERAUX" };
const POSTE_DU_ROLE = { SUP: "Superviseur", TECH: "Maintenance", HSE: "HSE", RAF: "RAF", CAISSE: "Comptabilité", COURSIER: "Coursier", N1: "Responsable des opérations", OPS: "Opérations" };
export function personneDuCompte(c) {
  const role = c?.roleCaisse || "";
  const categorie = net(c?.categorie, 40).toUpperCase() || CATEGORIE_DU_ROLE[role] || (c?.roleMaintenance ? "MAINTENANCE" : "AUTRES");
  return { nom: net(c?.nom).toUpperCase(), poste: net(c?.poste) || POSTE_DU_ROLE[role] || (c?.roleMaintenance ? "Maintenance" : ""), categorie, site: c?.site || "" };
}
export function comptesVersPersonnel(liste = [], comptes = []) {
  let personnel = [...liste];
  const ajouts = [];
  const proches = [];
  for (const c of comptes) {
    if (!c || c.actif === false || net(c.nom).length < 3) continue;
    const p = personneDuCompte(c);
    const r = ajouterPersonne(personnel, p);
    if (!r.erreurs.length) { personnel = r.personnel; ajouts.push(r.nom); } else if (r.proches?.length) proches.push({ nom: p.nom, proche: r.proches[0].nom });
  }
  return { personnel, ajouts, proches };
}
