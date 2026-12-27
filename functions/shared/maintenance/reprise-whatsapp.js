// =============================================================
// Reprise des rapports du groupe WhatsApp de la Maintenance (demande de Mme SOULAMA du 27/12/2026 : « dans
// l'application »). Fichier préparé par outils/whatsapp/extraire_maintenance.py, lu par le serveur seulement
// (functions/donnees-drive/maintenance-whatsapp.json) : dépannages, rapports du jour, soudures, entretiens moteur et
// vidanges, graissages, pneus et pannes déclarées par les chauffeurs, du 16/09 au 27/12/2026.
//
// Chaque rapport devient une saisie de la Maintenance (`entries`) marquée `reprise: "whatsapp"`, déjà terminée :
//  - identifiant fixe `wa-mnt-…` : un import relancé n'écrit jamais deux fois le même rapport ;
//  - une saisie du même type, sur le même camion, le même jour, déjà faite dans l'application : pas reprise ;
//  - `maintenancier` = « Reprise WhatsApp » : ces saisies ne comptent jamais comme le travail saisi par quelqu'un
//    (ration du service Maintenance, rapport du soir) ; les maintenanciers nommés dans le rapport sont les intervenants ;
//  - une panne déclarée est close par la réparation du même camion dans les 10 jours qui suivent, sinon « suite non
//    indiquée » (`cloture_inconnue`, sans durée) ;
//  - aucun déclencheur ne réagit à ces saisies (pas de ticket, pas de changement d'état du camion, pas de notification).
// Logique pure, sans Firebase.
// =============================================================
import { fusionnerNomsDrive, resoudreNom } from "../planning/drive.js";
import { similariteNoms } from "../rh/contrats.js";
import { indexRegistre, regrouperHorsRegistre, resoudreImmat } from "../operations/reprise-whatsapp.js";
import { estEncadrementVehicule } from "./vehicules-service.js";

export const SOURCE_REPRISE_MNT = "whatsapp";
export const AUTEUR_REPRISE = "Reprise WhatsApp";
export const LIBELLE_SOURCE = "Groupe WhatsApp de la Maintenance";
/** Une panne déclarée est close par une réparation du même camion dans ce délai */
export const JOURS_SUITE = 10;
const SEUIL = 0.85;

export const SORTES = {
  reparation: { type: "reparation", libelle: "Réparation / dépannage" },
  soudure: { type: "reparation", libelle: "Soudure", depannage: ["soudure"] },
  pneu: { type: "reparation", libelle: "Pneus", depannage: ["pneumatique"] },
  vidange: { type: "vidange", libelle: "Vidange / entretien moteur" },
  graissage: { type: "maintenance_journaliere", libelle: "Graissage" },
  panne: { type: "panne", libelle: "Panne déclarée" },
};

const norm = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "");
const texte = (v, n) => String(v ?? "").slice(0, n);
const date = (d) => String(d || "").split("-").reverse().join("/");
export const idSaisieReprise = (id) => `wa-mnt-${String(id).replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;

/** Rapports du fichier, nettoyés */
export function nettoyerRapports(d = {}) {
  return (Array.isArray(d.rapports) ? d.rapports : [])
    .filter((r) => r?.id && SORTES[r.sorte] && /^\d{4}-\d{2}-\d{2}$/.test(r.date || "") && r.plaque)
    .map((r) => ({
      id: texte(r.id, 32), sorte: r.sorte, date: r.date, message: texte(r.message, 16), plaque: texte(r.plaque, 30), engin: !!r.engin,
      site: texte(r.site, 40), chauffeur: texte(r.chauffeur, 80), panne: texte(r.panne, 600), cause: texte(r.cause, 300),
      travaux: texte(r.travaux, 600), intervenants: (Array.isArray(r.intervenants) ? r.intervenants : []).map((x) => texte(x, 60)).filter(Boolean).slice(0, 8),
      intervenantsTexte: texte(r.intervenantsTexte, 200), km: Number.isFinite(r.km) ? r.km : null, heures: Number.isFinite(r.heures) ? r.heures : null,
      debut: /^\d{2}:\d{2}$/.test(r.debut || "") ? r.debut : "", fin: /^\d{2}:\d{2}$/.test(r.fin || "") ? r.fin : "",
      etat: ["operationnel", "immobilise"].includes(r.etat) ? r.etat : "", statut: texte(r.statut, 160), declaration: !!r.declaration,
      auteur: texte(r.auteur, 40),
    }));
}

/** Heure de la saisie : celle du message s'il est du même jour, sinon midi */
function heureDe(r) {
  if (r.message && r.message.slice(0, 10) === r.date) return `${r.date}T${r.message.slice(11, 16)}:00.000Z`;
  return `${r.date}T12:00:00.000Z`;
}
function duree(r) {
  if (!r.debut || !r.fin) return null;
  const [h1, m1] = r.debut.split(":").map(Number); const [h2, m2] = r.fin.split(":").map(Number);
  let min = h2 * 60 + m2 - (h1 * 60 + m1);
  if (min < 0) min += 24 * 60;
  return min > 0 && min <= 16 * 60 ? min * 60000 : null;
}

/** Noms écrits dans les rapports → personnes de la liste du personnel (jamais l'encadrement comme intervenant) */
export function resolveurNoms({ personnel = [], comptes = [] } = {}) {
  const connus = [...new Set([...personnel.map((p) => p.nom), ...comptes.map((c) => c.nom)].filter(Boolean))];
  const fiche = new Map(personnel.map((p) => [p.nom, p]));
  const encadre = (nom) => { const p = fiche.get(nom); return p ? estEncadrementVehicule(p) : false; };
  const maint = personnel.filter((p) => /MAINT/i.test(p.categorie || "") && !estEncadrementVehicule(p));
  const memo = new Map();
  return (brut, { intervenant = false } = {}) => {
    const k = `${intervenant ? "i" : "c"}|${brut}`;
    if (!brut) return { nom: "", via: "vide" };
    if (memo.has(k)) return memo.get(k);
    let res;
    const mots = norm(brut) ? String(brut).trim().split(/\s+/) : [];
    if (mots.length === 1 && intervenant) {
      // « Mickael », « Losseni » : un seul maintenancier porte ce mot dans son nom
      const m = maint.filter((p) => String(p.nom).toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[\s\-']+/).includes(norm(brut)));
      res = m.length === 1 ? { nom: m[0].nom, via: "rapproche" } : { nom: brut, via: "inconnu" };
    } else {
      const r = resoudreNom(brut, { connus });
      if (r && ["personnel", "proche", "planning"].includes(r.via)) res = { nom: r.nom, via: r.via };
      else if (r?.via === "a_verifier" && r.proches?.length === 1 && similariteNoms(r.proches[0], brut) >= SEUIL) res = { nom: r.proches[0], via: "rapproche" };
      else res = { nom: brut, via: r?.via === "a_verifier" ? "a_verifier" : "inconnu", proches: r?.proches || [] };
    }
    if (intervenant && res.via !== "inconnu" && res.via !== "a_verifier" && encadre(res.nom)) res = { nom: res.nom, via: "encadrement" };
    memo.set(k, res);
    return res;
  };
}

/**
 * Saisies à écrire.
 * @param donnees fichier de reprise
 * @param registre engins du registre (fusionnerRegistre) ; personnel, comptes pour les noms
 * @param existants saisies déjà dans l'application (id, type, camion, ts, reprise)
 */
export function saisiesDepuisReprise(donnees, { registre = [], personnel = [], comptes = [], existants = [], maintenant = Date.now(), par = { nom: AUTEUR_REPRISE, uid: null } } = {}) {
  const rapports = nettoyerRapports(donnees);
  const index = indexRegistre(registre);
  const resoudre = resolveurNoms({ personnel, comptes });
  const fusionChauffeurs = fusionnerNomsDrive(rapports.map((r) => r.chauffeur).filter(Boolean));
  const horsReg = regrouperHorsRegistre(rapports.filter((r) => !r.engin).map((r) => resoudreImmat(r.plaque, index)).filter((x) => !x.registre).map((x) => x.immat));
  const immatDe = (r) => {
    if (r.engin) return { immat: r.plaque, registre: registre.some((e) => e.id === r.plaque) };
    const im = resoudreImmat(r.plaque, index);
    return im.registre ? im : { immat: horsReg(im.immat), registre: false };
  };
  // Déjà dans l'application : même type, même camion, même jour (hors reprise)
  const cleJour = (type, camion, jour) => `${type}|${norm(camion)}|${jour}`;
  const deja = new Set(existants.filter((e) => !e.reprise && e.camion).map((e) => cleJour(e.type, e.camion, String(e.ts || "").slice(0, 10))));
  const existantsIds = new Set(existants.map((e) => e.id));

  const intervenants = { reconnus: new Map(), aVerifier: new Map(), inconnus: new Map(), encadrement: new Map() };
  const compter = (m, nom) => m.set(nom, (m.get(nom) || 0) + 1);
  const lignes = [];
  for (const r of rapports) {
    const im = immatDe(r);
    const s = SORTES[r.sorte];
    const qui = []; const textesQui = [];
    for (const n of r.intervenants) {
      const p = resoudre(n, { intervenant: true });
      if (["personnel", "proche", "planning", "rapproche"].includes(p.via)) { if (!qui.includes(p.nom)) qui.push(p.nom); compter(intervenants.reconnus, p.nom); if (p.via === "rapproche") textesQui.push(`écrit « ${n} »`); }
      else if (p.via === "encadrement") compter(intervenants.encadrement, p.nom);
      else if (p.via === "a_verifier") intervenants.aVerifier.set(n, p.proches);
      else compter(intervenants.inconnus, n);
    }
    const ch = r.chauffeur ? resoudre(fusionChauffeurs.get(r.chauffeur) || r.chauffeur) : { nom: "", via: "vide" };
    lignes.push({ r, im, s, qui, textesQui, chauffeur: ["personnel", "proche", "planning", "rapproche"].includes(ch.via) ? ch.nom : (r.chauffeur ? texte(r.chauffeur, 80) : "") });
  }
  // Suite d'une panne : la première réparation du même camion dans les 10 jours (le même jour compris)
  const reparations = lignes.filter((l) => l.s.type !== "panne" && l.r.sorte !== "graissage");
  const suiteDe = (l) => {
    const t0 = Date.parse(`${l.r.date}T00:00:00Z`);
    return reparations.filter((x) => norm(x.im.immat) === norm(l.im.immat)).map((x) => ({ x, t: Date.parse(`${x.r.date}T00:00:00Z`) }))
      .filter(({ t }) => t >= t0 && t <= t0 + JOURS_SUITE * 864e5).sort((a, b) => a.t - b.t)[0]?.x || null;
  };

  const saisies = []; const ignorees = { dejaDansAppli: 0, dejaImportees: 0 }; const horsRegistre = new Set();
  for (const l of lignes) {
    const { r, im, s } = l;
    const id = idSaisieReprise(r.id);
    if (existantsIds.has(id)) { ignorees.dejaImportees++; continue; }
    if (deja.has(cleJour(s.type, im.immat, r.date))) { ignorees.dejaDansAppli++; continue; }
    if (!im.registre) horsRegistre.add(im.immat);
    const ts = heureDe(r);
    const notes = [
      `${LIBELLE_SOURCE} (${date(r.date)}${r.auteur ? ` · rapport de ${r.auteur}` : ""})`,
      r.intervenantsTexte && !l.qui.length ? `intervenants écrits : ${r.intervenantsTexte}` : "",
      ...l.textesQui,
      im.registre ? "" : "camion hors registre du parc",
    ].filter(Boolean).join(" · ");
    const base = {
      id, ts, type: s.type, maintenancier: AUTEUR_REPRISE, camion: im.immat, site: r.site || null,
      description: texte((s.type === "panne" ? r.panne : (r.panne || r.travaux)) || s.libelle, 600) || s.libelle,
      statut: "termine", km: r.km, heures: r.heures,
      reprise: SOURCE_REPRISE_MNT, reprise_sorte: r.sorte, reprise_note: notes, reprise_le: maintenant, reprise_par: par,
      ...(r.chauffeur ? { chauffeur_nom: l.chauffeur || r.chauffeur } : {}),
      ...(r.intervenantsTexte ? { intervenants_rapport: r.intervenantsTexte } : {}),
      ...(r.cause ? { diag_cause: r.cause } : {}),
      ...(s.depannage ? { types_depannage: s.depannage } : {}),
      ...(im.registre ? {} : { hors_registre: true }),
    };
    if (s.type === "panne") {
      const suite = suiteDe(l);
      if (suite) {
        const fin = heureDe(suite.r);
        saisies.push({ ...base, closed_at: fin, closed_by: AUTEUR_REPRISE, duration_ms: Math.max(0, Date.parse(fin) - Date.parse(ts)) || null,
          resolution_note: texte(`Suite : ${SORTES[suite.r.sorte].libelle.toLowerCase()} du ${date(suite.r.date)} — ${suite.r.travaux || suite.r.panne}`, 600),
          ...(suite.qui.length ? { reparateurs: suite.qui, ot_intervenants: suite.qui } : {}), suite_reprise: idSaisieReprise(suite.r.id) });
      } else {
        saisies.push({ ...base, closed_at: ts, closed_by: AUTEUR_REPRISE, duration_ms: null, cloture_inconnue: true,
          resolution_note: "Suite non indiquée dans le groupe WhatsApp" });
      }
      continue;
    }
    saisies.push({
      ...base, closed_at: ts, closed_by: AUTEUR_REPRISE, duration_ms: duree(l.r),
      resolution_note: texte(r.travaux || r.statut || "", 600) || null,
      ...(l.qui.length ? { reparateurs: l.qui, ot_intervenants: l.qui } : {}),
      ...(r.etat ? { etat_apres: r.etat } : {}),
    });
  }
  const parSorte = {}; const parMois = {};
  for (const x of saisies) {
    parSorte[x.reprise_sorte] = (parSorte[x.reprise_sorte] || 0) + 1;
    const m = x.ts.slice(0, 7);
    parMois[m] = parMois[m] || { mois: m, total: 0 };
    parMois[m].total++;
    parMois[m][x.reprise_sorte] = (parMois[m][x.reprise_sorte] || 0) + 1;
  }
  const liste = (m) => [...m].map(([nom, n]) => ({ nom, n })).sort((a, b) => b.n - a.n);
  return {
    saisies, total: rapports.length, ignorees,
    parSorte, parMois: Object.values(parMois).sort((a, b) => a.mois.localeCompare(b.mois)),
    pannesSansSuite: saisies.filter((x) => x.cloture_inconnue).length,
    intervenants: { reconnus: liste(intervenants.reconnus), aVerifier: [...intervenants.aVerifier].map(([nom, proches]) => ({ nom, proches })),
      inconnus: liste(intervenants.inconnus), encadrement: liste(intervenants.encadrement) },
    horsRegistre: [...horsRegistre].sort(),
    du: rapports.map((r) => r.date).sort()[0] || "", au: rapports.map((r) => r.date).sort().at(-1) || "",
  };
}

/** Une saisie reprise du groupe WhatsApp (aucun déclencheur ni compteur de travail saisi ne la prend en compte) */
export const estReprise = (e) => !!e?.reprise;
