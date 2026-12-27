// =============================================================
// Reprise des rapports du groupe WhatsApp « Site de tongon » (demande de Mme SOULAMA du 27/12/2026 : « prendre en compte
// ces données dans l'application »). Fichier préparé par outils/whatsapp/extraire_convois.py, lu par le serveur seulement
// (functions/donnees-drive/tongon-whatsapp.json) : une nuit = les camions partis avec leur chauffeur, les camions restés
// (panne, attente…), et les bons de livraison reçus ou manquants d'après les rapports du superviseur.
//
// Chaque nuit devient un convoi des Opérations « arrivé » marqué `reprise: "whatsapp"` :
//  - identifiant fixe WA-AAAAMMJJ-SITE-01 : un import relancé n'écrit jamais deux fois la même nuit ;
//  - un camion déjà présent dans un convoi saisi dans l'application la même nuit n'est pas repris (pas de doublon) ;
//  - heures du départ et de l'arrivée inconnues : 20 h et 6 h le lendemain (`heuresEstimees`) ;
//  - aucune alerte de production ni de BL pour un convoi repris (lignesARelancer), et dans le dossier RH les nuits
//    reprises restent « à confirmer » (jamais comptées dans les signaux rouges).
// Logique pure, sans Firebase.
// =============================================================
import { clePersonneOps, cleVehiculeOps, nettoyerLigneConvoi } from "./index.js";
import { fusionnerNomsDrive, resoudreNom } from "../planning/drive.js";
import { similariteNoms } from "../rh/contrats.js";

/** Orthographe proche d'un seul nom connu (≥ 0,85) : rapprochée pour l'historique, notée sur la ligne */
export const SEUIL_RAPPROCHEMENT = 0.85;

export const SOURCE_REPRISE = "whatsapp";
export const LIBELLE_REPRISE = "Rapport WhatsApp du superviseur";
export const BL_RECU = "Reçu (rapport WhatsApp du superviseur)";

const norm = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "");
/** Numéro d'un camion : « AA-078-JV-01 » → 078, « 441-WW-CI-01 » → 441, « 52460WC101 » → 52460 */
export function numeroImmat(p) {
  const s = norm(p);
  const a = s.match(/^[A-Z]{2}(\d{3,4})/);
  if (a) return a[1];
  const b = s.match(/^(\d{3,5})/);
  return b ? b[1] : "";
}

/** Index du registre du parc : plaque et alias complets, puis numéro (seulement s'il ne désigne qu'un engin) */
export function indexRegistre(registre = []) {
  const plein = new Map(); const numeros = new Map();
  for (const e of registre) {
    for (const p of [e.id, ...(e.alias || [])]) {
      if (!p) continue;
      plein.set(norm(p), e.id);
      const n = numeroImmat(p);
      if (n) numeros.set(n, (numeros.get(n) || new Set()).add(e.id));
    }
  }
  return { plein, numeros };
}

/** Plaque écrite dans le rapport → engin du registre (ou la plaque nettoyée, hors registre) */
export function resoudreImmat(brut, index) {
  const k = norm(brut);
  if (index.plein.has(k)) return { immat: index.plein.get(k), registre: true };
  const n = numeroImmat(brut);
  // « AA61901 » : numéro à 3 chiffres collé au 01 final
  for (const c of [n, n.length === 4 && /^[A-Z]{2}/.test(k) ? n.slice(0, 3) : "", n.startsWith("0") ? n.slice(1) : ""].filter(Boolean)) {
    const ids = index.numeros.get(c);
    if (ids && ids.size === 1) return { immat: [...ids][0], registre: true };
  }
  return { immat: k.slice(0, 30), registre: false };
}
/** Plaques hors registre d'un même camion (« 215LC01 », « 215LC101 », « 215KL01 ») : l'écriture la plus fréquente */
export function regrouperHorsRegistre(plaques = []) {
  const freq = new Map(); for (const p of plaques) freq.set(p, (freq.get(p) || 0) + 1);
  const parNumero = new Map();
  for (const [p, f] of freq) {
    const n = numeroImmat(p); if (!n) continue;
    const meilleur = parNumero.get(n);
    if (!meilleur || f > freq.get(meilleur)) parNumero.set(n, p);
  }
  return (p) => parNumero.get(numeroImmat(p)) || p;
}

/** Données du fichier, nettoyées (nuits datées, lignes avec une plaque) */
export function nettoyerDonnees(d = {}) {
  const nuits = (Array.isArray(d.nuits) ? d.nuits : []).filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n?.date || "")).map((n) => ({
    date: n.date,
    rapports: (n.rapports || []).slice(0, 10).map((r) => ({ le: String(r.le || "").slice(0, 40), par: String(r.par || "").slice(0, 40), type: r.type === "voyages" ? "voyages" : "depart" })),
    vehicules: (n.vehicules || []).filter((v) => v?.plaque).slice(0, 60).map((v) => ({
      plaque: String(v.plaque).slice(0, 40), chauffeur: String(v.chauffeur || "").slice(0, 80), suppleant: String(v.suppleant || "").slice(0, 80),
      etat: ["parti", "vide", "absent"].includes(v.etat) ? v.etat : "parti", motif: String(v.motif || "").slice(0, 80), convoi: String(v.convoi || "").slice(0, 3),
    })),
    bl: n.bl && typeof n.bl === "object" ? n.bl : {},
  }));
  return { site: String(d.site || "Tongon"), source: String(d.source || ""), nuits, blSansListe: d.blSansListe && typeof d.blSansListe === "object" ? d.blSansListe : {} };
}

/** Numéros des camions dont le BL manque cette nuit (minerai et agrégats) ; null si aucun rapport de BL pour la nuit */
export function blManquants(bl = {}) {
  const natures = Object.values(bl || {}).filter((x) => x && typeof x === "object");
  if (!natures.length) return null;
  return new Set(natures.flatMap((x) => (x.manquants || []).map(String)));
}

const slug = (s) => norm(s).slice(0, 20) || "SITE";
export const idConvoiReprise = (site, date) => `WA-${date.replace(/-/g, "")}-${slug(site)}-01`;
const DIX_HEURES = 10 * 3600000;

/**
 * Convois à écrire.
 * @param donnees fichier de reprise
 * @param registre engins du registre (fusionnerRegistre) ; personnel, comptes, fiches du planning pour les noms
 * @param existants convois déjà dans l'application (id, date, contexte, statut, vehicules)
 * @returns {{ convois, nuits, chauffeurs: { reconnus, aVerifier, inconnus }, horsRegistre, blSansListe }}
 */
export function convoisDepuisReprise(donnees, { registre = [], personnel = [], comptes = [], fiches = [], existants = [], maintenant = Date.now(), par = { nom: "Reprise WhatsApp", uid: null } } = {}) {
  const d = nettoyerDonnees(donnees);
  const site = d.site;
  const index = indexRegistre(registre);
  const connus = [...personnel.map((p) => p.nom), ...comptes.map((c) => c.nom)].filter(Boolean);
  const nomsBruts = d.nuits.flatMap((n) => n.vehicules.flatMap((v) => [v.chauffeur, v.suppleant])).filter(Boolean);
  const fusion = fusionnerNomsDrive(nomsBruts);
  const memo = new Map();
  const chauffeur = (brut) => {
    if (!brut) return { cle: "", nom: "", via: "vide" };
    if (memo.has(brut)) return memo.get(brut);
    const canon = fusion.get(brut) || brut;
    const essais = [...new Set([brut, canon])].map((x) => resoudreNom(x, { fiches, connus })).filter(Boolean);
    let r = essais.find((x) => ["planning", "personnel", "proche"].includes(x.via));
    if (!r) {
      const douteux = essais.find((x) => x.via === "a_verifier");
      const seul = douteux?.proches?.filter((x) => similariteNoms(x, brut) >= SEUIL_RAPPROCHEMENT || similariteNoms(x, canon) >= SEUIL_RAPPROCHEMENT);
      if (seul?.length === 1 && douteux.proches.length === 1) r = { nom: seul[0], via: "rapproche" };
    }
    const res = r
      ? { cle: clePersonneOps(r.nom), nom: r.nom, via: r.via }
      : { cle: "", nom: canon, via: essais.some((x) => x.via === "a_verifier") ? "a_verifier" : "inconnu", proches: essais.find((x) => x.via === "a_verifier")?.proches || [] };
    memo.set(brut, res);
    return res;
  };
  // Camions déjà saisis dans l'application, par nuit
  const deja = new Map();
  for (const c of existants) {
    if (c.reprise || c.contexte !== site || !["en_route", "arrive"].includes(c.statut)) continue;
    const s = deja.get(c.date) || new Set();
    for (const l of c.vehicules || []) s.add(cleVehiculeOps(l.immat));
    deja.set(c.date, s);
  }
  const existantsIds = new Set(existants.map((c) => c.id));
  const horsReg = regrouperHorsRegistre(d.nuits.flatMap((n) => n.vehicules.map((v) => resoudreImmat(v.plaque, index))).filter((x) => !x.registre).map((x) => x.immat));
  const immatDe = (plaque) => { const im = resoudreImmat(plaque, index); return im.registre ? im : { immat: horsReg(im.immat), registre: false }; };
  const convois = []; const nuits = []; const reconnus = new Set(); const aVerifier = new Map(); const inconnus = new Set(); const horsRegistre = new Set();
  for (const n of d.nuits) {
    const manque = blManquants(n.bl);
    const vus = deja.get(n.date) || new Set();
    const lignes = []; const absents = []; let dejaDansAppli = 0; const camions = new Set();
    for (const v of n.vehicules) {
      const im = immatDe(v.plaque);
      if (!im.registre) horsRegistre.add(im.immat);
      const cle = cleVehiculeOps(im.immat);
      const p = chauffeur(v.chauffeur);
      if (p.cle) reconnus.add(p.nom);
      else if (p.via === "a_verifier") aVerifier.set(p.nom, p.proches);
      else if (p.nom) inconnus.add(p.nom);
      if (v.etat === "absent") { absents.push({ immat: im.immat, chauffeurNom: p.nom, motif: v.motif || "Non parti" }); continue; }
      if (camions.has(cle)) continue;
      camions.add(cle);
      if (vus.has(cle)) { dejaDansAppli++; continue; }
      const num = numeroImmat(im.immat) || numeroImmat(v.plaque);
      const blManque = manque ? [...manque].some((m) => m === num || m.replace(/^0+/, "") === num.replace(/^0+/, "")) : false;
      const sup = v.suppleant ? chauffeur(v.suppleant).nom : "";
      const obs = [
        LIBELLE_REPRISE,
        v.convoi ? `convoi n° ${v.convoi}` : "",
        v.etat === "vide" ? "parti à vide" : "",
        p.cle ? (p.via === "rapproche" ? `écrit « ${v.chauffeur} » dans le rapport` : "") : (p.nom ? `chauffeur hors liste du personnel : ${p.nom}` : "chauffeur non précisé"),
        sup ? `suppléant prévu : ${sup}` : "",
        blManque ? "BL manquant selon le rapport" : "",
      ].filter(Boolean).join(" · ");
      lignes.push({
        ...nettoyerLigneConvoi({ immat: im.immat, chauffeur: p.cle, chauffeurNom: p.nom, observations: obs }),
        ...(p.cle ? {} : p.nom ? { chauffeurHorsListe: true } : {}),
        bl: blManque || !manque ? "" : BL_RECU,
        ...(manque ? {} : { blInconnu: true }),
        etatDepart: v.etat === "vide" ? "À vide" : "",
        chauffeurRapport: v.chauffeur || "",
      });
    }
    const id = idConvoiReprise(site, n.date);
    const info = { date: n.date, id, partis: lignes.length + dejaDansAppli, aEcrire: lignes.length, dejaDansAppli, absents: absents.length,
      sansChauffeur: lignes.filter((l) => !l.chauffeur).length, blManquants: lignes.filter((l) => !l.bl && !l.blInconnu).length,
      blInconnus: lignes.filter((l) => l.blInconnu).length, dejaImporte: existantsIds.has(id) };
    nuits.push(info);
    if (!lignes.length || info.dejaImporte) continue;
    const departAt = Date.parse(`${n.date}T20:00:00Z`);
    convois.push({
      id, contexte: site, lieu: "", date: n.date,
      mission: "Transport minerai et agrégats (repris des rapports WhatsApp du site)",
      depart: site, destination: "Fonondara", vehicules: lignes, absents,
      statut: "arrive", departAt, arriveeAt: departAt + DIX_HEURES, duree: null, heuresEstimees: true,
      reprise: SOURCE_REPRISE, rapports: n.rapports, blRapport: n.bl || {},
      aCompleter: [], par, at: maintenant,
      histo: [{ at: maintenant, par, action: `Repris du groupe WhatsApp du site (${n.rapports.map((r) => r.le).join(", ")})` }],
    });
  }
  return {
    convois, nuits,
    chauffeurs: { reconnus: [...reconnus].sort(), aVerifier: [...aVerifier].map(([nom, proches]) => ({ nom, proches })), inconnus: [...inconnus].sort() },
    horsRegistre: [...horsRegistre].sort(),
    blSansListe: Object.keys(d.blSansListe).sort(),
  };
}
