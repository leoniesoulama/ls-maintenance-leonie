// =============================================================
// « RH aujourd'hui » (cahier et maquette de Mme SOULAMA du 16/12/2026) : dès sa connexion, la RH sait qui est attendu sur
// chaque site, quelles relèves organiser, quels dossiers traiter et quels recrutements suivre.
//
// Chaque chiffre est le nombre de lignes de sa liste détaillée (mêmes données) : `tableauRH` renvoie des lignes ; l'écran
// compte et filtre par site. Aucune donnée inventée : un pointage manquant reste « Sans pointage » (jamais une absence),
// un site sans planning pour la journée est signalé « Planning à compléter ».
// Logique pure : partagée par le serveur (functions/rh-aujourdhui.js) et les tests.
// =============================================================
import { ficheIndex, clePlanning, cleSansOrdre } from "../planning/index.js";
import { memeSite, siteEntree } from "../planning/entrees.js";
import { statutEntree, enCours } from "../planning/circuit-entrees.js";
import { horairesSite } from "../pointage/jour-nuit.js";
import { situationDe } from "../pointage/index.js";
import { siteActuel } from "../sites.js";

export const HORS_SITE = "Hors site";
export const SITE_INCONNU = "Site non connu";
const TRAVAIL = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte", "mission", "autre"];
const CODES_TRAVAIL = ["J", "N", "V", "M", "B", "F"];
const CODES_REPOS = ["R"];
const CODES_CONGE = ["C", "P"];
const CODES_ARRET = ["MA"];
/** Heure de prise de poste par défaut (pointage du matin) et du poste de nuit */
export const PRISE_JOUR_DEFAUT = "08:00";
export const PRISE_NUIT_DEFAUT = "18:00";
export const JOURS_REPRISE = 7;

const jour = (j, n) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const minutes = (hh) => { const [h, m] = String(hh || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const nomCle = (n) => cleSansOrdre(n);
const site = (s) => (s ? siteActuel(s) || s : "");

/** Case du planning d'une personne pour une date (fiche du planning, sinon nom) */
export function caseDu(nom, date, { index, cases }) {
  const fiche = index ? ficheIndex(index, nom) : null;
  return (fiche && cases?.get(clePlanning(fiche.nom))?.[date]) || cases?.get(clePlanning(nom))?.[date] || null;
}
const caseDeTravail = (x) => !!x && CODES_TRAVAIL.includes(x.c);

/** Heure de prise de poste prévue : heures du site (Tongon Machine 6 h / 18 h), sinon 8 h de jour, 18 h de nuit */
export function prisePoste(siteNom, service, defautJour = PRISE_JOUR_DEFAUT) {
  const h = horairesSite(siteNom)?.[service === "nuit" ? "nuit" : "jour"];
  if (h) return h[0];
  return service === "nuit" ? PRISE_NUIT_DEFAUT : defautJour || PRISE_JOUR_DEFAUT;
}
/** Une personne est attendue à cette heure : jour passé = toute la journée ; aujourd'hui = prise de poste atteinte */
export const attendueA = (prise, heure, date, aujourdhui) => date < aujourdhui || minutes(heure) >= minutes(prise);

/** Statut de pointage d'une personne attendue : un seul par personne */
export const STATUTS_POINTAGE = {
  confirme: "Confirmé",
  a_valider: "À valider",
  sans_pointage: "Sans pointage",
};
const statutPointage = (j) => (!j || !j.situation || !["declaree", "validee"].includes(j.etat) ? "sans_pointage" : j.etat === "validee" ? "confirme" : "a_valider");

/** Absence enregistrée par la RH ce jour-là (congé exceptionnel accordé ou congé maladie non annulé) */
function absenceRH(conges, nom, date) {
  const k = nomCle(nom);
  return conges.find((c) => nomCle(c.agent) === k && (c.jours || []).includes(date)
    && ((c.nature === "maladie" && c.statut !== "annule") || (c.nature !== "maladie" && c.statut === "accorde"))) || null;
}
/** Période d'absence RH (début, fin, reprise = lendemain de la fin) */
const periodeConge = (c) => ({ debut: c.debut, fin: c.fin, reprise: c.fin ? jour(c.fin, 1) : "" });

/**
 * Période de repos / congé / arrêt au planning autour d'une date : premiers et derniers jours consécutifs du même groupe,
 * et la date de reprise = premier jour de travail planifié après.
 */
function periodePlanning(nom, date, groupe, ctx) {
  const dans = (x) => !!x && groupe.includes(x.c);
  let debut = date; let fin = date;
  for (let i = 1; i <= 40; i += 1) { if (dans(caseDu(nom, jour(date, -i), ctx))) debut = jour(date, -i); else break; }
  for (let i = 1; i <= 40; i += 1) { if (dans(caseDu(nom, jour(date, i), ctx))) fin = jour(date, i); else break; }
  let reprise = "";
  for (let i = 1; i <= 10; i += 1) { const x = caseDu(nom, jour(fin, i), ctx); if (caseDeTravail(x)) { reprise = jour(fin, i); break; } if (x) break; }
  return { debut, fin, reprise };
}

/**
 * Présences et absences du jour.
 *  - pointé au travail (ou mission, autre) : attendu, avec son statut de pointage ;
 *  - pointé en repos / congé / malade, ou absence enregistrée par la RH, ou case R / C / P / MA du planning : repos, congé, arrêt ;
 *  - sinon : attendu à l'heure de sa prise de poste (jour ou nuit d'après le planning), au site prévu ;
 *    avant cette heure, il reste parmi les affectés du site (`plusTard`).
 * `superviseurs(site)` : noms des valideurs du pointage du site.
 */
export function presencesRH({ date, heure, aujourdhui, participants = [], jours = [], conges = [], index = new Map(), cases = new Map(), affectations = [], superviseurs = () => [], heureDefaut = PRISE_JOUR_DEFAUT }) {
  const ctx = { index, cases };
  const parCle = new Map(); const parNom = new Map();
  for (const j of jours) { if (j?.date !== date) continue; parCle.set(j.cle, j); if (j.nom) parNom.set(nomCle(j.nom), j); }
  const attendus = []; const plusTard = []; const repos = []; const conge = []; const arret = [];
  const vus = new Set();
  const affOps = (nom) => affectations.find((y) => y && y.statut !== "clos" && y.type !== "vehicule" && y.contexte && y.contexte !== HORS_SITE && nomCle(y.nom || "") === nomCle(nom));

  const traiter = (m) => {
    const k = nomCle(m.nom);
    if (!k || vus.has(k)) return;
    vus.add(k);
    const j = parCle.get(m.cle) || parNom.get(k) || null;
    const x = caseDu(m.nom, date, ctx);
    const base = { cle: m.cle || `n:${m.nom}`, nom: m.nom, fonction: m.fonction || j?.fonction || "" };
    const pointe = !!j && !!j.situation && ["declaree", "validee", "retournee"].includes(j.etat);
    // 1. Absence déclarée au pointage, ou enregistrée par la RH, ou au planning
    const absRH = absenceRH(conges, m.nom, date);
    const sitAbs = pointe && j.etat !== "retournee" && ["repos", "conge", "malade"].includes(j.situation) ? j.situation : null;
    const lieu = site(pointe ? j.site : x?.s) || site(siteEntree(ficheIndex(index, m.nom))) || site(affOps(m.nom)?.contexte) || SITE_INCONNU;
    if (absRH || sitAbs || (!pointe && x && [...CODES_REPOS, ...CODES_CONGE, ...CODES_ARRET].includes(x.c))) {
      const groupe = absRH ? (absRH.nature === "maladie" ? "arret" : "conge")
        : sitAbs ? ({ repos: "repos", conge: "conge", malade: "arret" }[sitAbs])
        : CODES_REPOS.includes(x.c) ? "repos" : CODES_ARRET.includes(x.c) ? "arret" : "conge";
      const periode = absRH ? periodeConge(absRH)
        : periodePlanning(m.nom, date, groupe === "repos" ? CODES_REPOS : groupe === "arret" ? CODES_ARRET : CODES_CONGE, ctx);
      const ligne = { ...base, site: lieu, ...periode, source: absRH ? "Enregistré par la RH" : sitAbs ? "Pointage" : x?.src === "drive" ? "Planning du Drive" : "Planning",
        statut: groupe === "arret" ? (absRH ? "Congé maladie" : "Maladie") : groupe === "conge" ? (absRH ? "Congé exceptionnel accordé" : x?.c === "P" ? "Permission" : "Congé") : "Repos" };
      (groupe === "repos" ? repos : groupe === "conge" ? conge : arret).push(ligne);
      return;
    }
    // 2. Attendu : site du pointage, sinon prévu (planning, entrée RH, Opérations)
    const service = pointe ? (j.service === "nuit" ? "nuit" : "jour") : x?.c === "N" ? "nuit" : "jour";
    const prevuPar = pointe ? "Pointage" : x?.s && x.src !== "pointage" ? (x.src === "drive" ? "Planning du Drive" : "Planning")
      : siteEntree(ficheIndex(index, m.nom)) ? "Entrée RH" : affOps(m.nom) ? "Opérations" : "";
    const prise = prisePoste(lieu, service, heureDefaut);
    const statut = statutPointage(j);
    const ligne = {
      ...base, site: lieu, service, prise, statut, situation: pointe ? situationDe(j.situation)?.court || j.situation : "",
      heurePointage: pointe ? j.declaration?.recuLe || null : null, retournee: pointe && j.etat === "retournee",
      superviseur: (superviseurs(lieu) || []).join(" ou "), prevuPar, planifie: !!(x && x.src !== "pointage") || pointe,
      vehicule: pointe ? j.details?.vehicule || "" : "",
    };
    if (pointe && TRAVAIL.includes(j.situation) && j.etat !== "retournee") { attendus.push(ligne); return; }
    if (attendueA(prise, heure, date, aujourdhui)) attendus.push(ligne); else plusTard.push(ligne);
  };
  for (const m of participants) traiter(m);
  // Pointés ce jour sans figurer dans la liste du pointage
  for (const j of jours) if (j?.date === date && j.nom) traiter({ cle: j.cle, nom: j.nom, fonction: j.fonction });
  const tri = (a, b) => String(a.nom).localeCompare(String(b.nom));
  return { attendus: attendus.sort(tri), plusTard: plusTard.sort(tri), repos: repos.sort(tri), conge: conge.sort(tri), arret: arret.sort(tri) };
}

/** Reprises prévues : retour au travail entre la date choisie et les 7 jours suivants */
export function reprisesRH({ date, absents = [] }) {
  const fin = jour(date, JOURS_REPRISE - 1);
  return absents.filter((l) => l.reprise && l.reprise >= date && l.reprise <= fin)
    .map((l) => ({ ...l, statut: `Reprise le ${l.reprise.split("-").reverse().join("/")}` }))
    .sort((a, b) => (a.reprise < b.reprise ? -1 : a.reprise > b.reprise ? 1 : String(a.nom).localeCompare(String(b.nom))));
}

// ---------------------------------------------------------------- Montées et descentes
const payee = (d) => !!d?.paiement || (Array.isArray(d?.acomptes) && d.acomptes.length > 0);
const ecartee = (d) => ["refuse", "annule"].includes(d?.statut) || ["refuse", "annule"].includes(d?.etat);
const siteDuLibelle = (lib) => { const m = /(?:remont[ée]e sur|vers|pour)\s+([^:—\-,(]+)/i.exec(String(lib || "")); return m ? m[1].trim() : ""; };
const premierSite = (d) => (Array.isArray(d?.sites) && d.sites[0]) || String(d?.site || "").split(",")[0].trim();
const dateDemande = (d) => String(d?.date || "").slice(0, 10) || (d?.createdAt ? new Date(d.createdAt).toISOString().slice(0, 10) : "");
const estPointeSurPlace = (j, s) => !!j && ["declaree", "validee"].includes(j.etat) && j.site && !["Siège LS", HORS_SITE].includes(j.site)
  && !["conge", "malade", "mission"].includes(j.situation) && (!s || memeSite(j.site, s));

/**
 * Montées, arrivées, descentes et relèves pour une date.
 *  - montées : transport « remontée sur site » daté du jour, remplaçant désigné à partir du jour, retour au travail au planning ;
 *  - arrivées confirmées : montée du jour avec un pointage sur place ce jour-là, ou entrée sur site validée ce jour-là ;
 *  - descentes : transport « départ en repos » daté du jour, personne remplacée à partir du jour, repos au planning après un jour de travail ;
 *  - relèves à confirmer : transports en attente de l'étape RH, remplacements sans transport, entrées sur site en cours.
 */
export function mouvementsRH({ date, demandes = [], remplacements = [], entrees = [], jours = [], participants = [], index = new Map(), cases = new Map() }) {
  const ctx = { index, cases };
  const pointeJour = new Map();
  for (const j of jours) if (j?.date === date && j.nom) pointeJour.set(nomCle(j.nom), j);
  const montees = []; const descentes = []; const releves = [];
  const vusM = new Set(); const vusD = new Set();
  const ajouter = (liste, vus, l) => { const k = nomCle(l.nom); if (!k || vus.has(k)) return; vus.add(k); liste.push(l); };

  for (const d of demandes) {
    if (d?.type !== "transport" || ecartee(d) || d?.entrainement) continue;
    const dd = dateDemande(d);
    for (const g of Array.isArray(d.groupe) ? d.groupe : []) {
      if (!g?.nom) continue;
      const s = site(siteDuLibelle(g.lib) || premierSite(d));
      const base = { nom: g.nom, site: s || SITE_INCONNU, date: dd, demande: d.id || null, num: d.num || "", remplacant: "" };
      if (dd === date && g.sens === "remontee") ajouter(montees, vusM, { ...base, statut: payee(d) ? "Transport payé" : "Transport demandé", source: "Transport" });
      if (dd === date && g.sens === "repos") ajouter(descentes, vusD, { ...base, statut: payee(d) ? "Transport payé" : "Transport demandé", source: "Transport" });
    }
    // Relève : transport en attente de l'étape RH (Mme YTE, circuit N1 → RH → RAF → Direction)
    const e = d.statut === "attente" ? d.circuit?.[d.etape] : null;
    if (e && e.niveau === "RH") {
      releves.push({ id: `tr-${d.id}`, nom: (d.groupe || []).map((g) => g.nom).filter(Boolean).join(", ") || d.benef || "", site: site(premierSite(d)) || SITE_INCONNU,
        date: dd, statut: "Transport à valider par la RH", remplacant: "", demande: d.id, num: d.num || "", sorte: "transport", echeance: d.createdAt || 0 });
    }
  }
  for (const r of remplacements) {
    if (["annule"].includes(r?.statut) || !r?.dateDebut) continue;
    const s = site(r.site) || SITE_INCONNU;
    if (r.dateDebut === date && r.remplacant && r.statut !== "sans_remplacant") {
      ajouter(montees, vusM, { nom: r.remplacant, site: s, date: r.dateDebut, statut: r.statut === "transport_demande" ? "Remplaçant · transport demandé" : "Remplaçant · transport à compléter", remplace: r.remplace, remplacant: r.remplacant, source: "Remplacement", remplacement: r.id || null });
    }
    if (r.dateDebut === date) ajouter(descentes, vusD, { nom: r.remplace, site: s, date: r.dateDebut, statut: r.statut === "sans_remplacant" ? "Sans remplaçant" : "Remplacé(e)", remplacant: r.remplacant || "", source: "Remplacement", remplacement: r.id || null });
    if (r.statut === "transport_a_completer" && r.dateDebut >= jour(date, -7)) {
      releves.push({ id: `rp-${r.id}`, nom: r.remplacant, site: s, date: r.dateDebut, statut: "Transport du remplaçant à compléter", remplace: r.remplace, remplacant: r.remplacant,
        remplacement: r.id || null, sorte: "remplacement", echeance: Date.parse(`${r.dateDebut}T06:00:00Z`) || 0 });
    }
  }
  // Planning : retour au travail ou départ en repos
  const veille = jour(date, -1);
  const noms = new Map();
  for (const m of participants) if (m?.nom) noms.set(nomCle(m.nom), m.nom);
  for (const nom of noms.values()) {
    const auj = caseDu(nom, date, ctx); const hier = caseDu(nom, veille, ctx);
    if (caseDeTravail(auj) && auj.src !== "pointage" && (!hier || !caseDeTravail(hier))) {
      ajouter(montees, vusM, { nom, site: site(auj.s) || SITE_INCONNU, date, statut: auj.src === "drive" ? "Prévue au planning du Drive" : "Prévue au planning", remplacant: "", source: "Planning" });
    }
    if (auj && [...CODES_REPOS, ...CODES_CONGE].includes(auj.c) && auj.src !== "pointage" && caseDeTravail(hier)) {
      ajouter(descentes, vusD, { nom, site: site(hier.s) || SITE_INCONNU, date, statut: "Repos prévu au planning", remplacant: "", source: "Planning" });
    }
  }
  // Arrivées confirmées : montée du jour pointée sur place, ou entrée sur site validée ce jour-là
  const arrivees = [];
  const vusA = new Set();
  for (const m of montees) {
    const j = pointeJour.get(nomCle(m.nom));
    if (estPointeSurPlace(j, m.site === SITE_INCONNU ? "" : m.site)) ajouter(arrivees, vusA, { ...m, site: site(j.site), statut: j.etat === "validee" ? "Arrivé(e) · pointage confirmé" : "Arrivé(e) · pointage à valider" });
  }
  for (const e of entrees) {
    const st = statutEntree(e);
    const quand = e.traitee?.at || e.at || 0;
    const jourE = quand ? new Date(quand).toISOString().slice(0, 10) : "";
    if (st === "validee" && jourE === date) ajouter(arrivees, vusA, { nom: e.nom, site: site(e.site) || SITE_INCONNU, date: jourE, statut: "Entrée sur site validée", remplacant: "", source: "Entrée sur site", entree: e.id || null });
    if (enCours(e)) {
      releves.push({ id: `en-${e.id}`, nom: e.nom, site: site(e.site) || SITE_INCONNU, date: e.at ? new Date(e.at).toISOString().slice(0, 10) : "",
        statut: st === "attente_rh" ? "Entrée sur site : validation RH" : st === "attente_coordinateur" ? "Entrée sur site : chez le coordinateur" : "Entrée sur site à faire",
        remplacant: "", entree: e.id || null, sorte: "entree", rh: st === "attente_rh", echeance: e.at || 0 });
    }
  }
  const tri = (a, b) => String(a.site).localeCompare(String(b.site)) || String(a.nom).localeCompare(String(b.nom));
  return { montees: montees.sort(tri), arrivees: arrivees.sort(tri), descentes: descentes.sort(tri), releves: releves.sort((a, b) => (a.echeance || 0) - (b.echeance || 0)) };
}

// ---------------------------------------------------------------- Dossiers à traiter
const HABILITATIONS = ["habilitation", "permis"];
/**
 * Dossiers qui demandent une action RH :
 *  - habilitations : certification / habilitation ou permis expiré, à échéance dans 30 jours, ou déposé à vérifier ;
 *  - pièce manquante : dossier (non sorti) dont une pièce obligatoire manque, ou pièce déposée par le salarié à vérifier ;
 *  - rations à vérifier : demandes de ration arrivées à l'étape RH du circuit de la Caisse.
 * `completude(salarie)` : { manquantes, aVerifier } (shared/rh/dossiers.js).
 */
export function dossiersRH({ aujourdhui, salaries = [], pieces = [], completude = () => ({ manquantes: [], aVerifier: [] }), demandes = [], siteDe = (s) => s.site || "" }) {
  const habilitations = []; const piecesManquantes = []; const rations = [];
  const actifs = salaries.filter((s) => !s.sortie && s.statut !== "sorti");
  const parMat = new Map(actifs.map((s) => [s.matricule, s]));
  const dans30 = jour(aujourdhui, 30);
  for (const p of pieces) {
    if (!HABILITATIONS.includes(p.type) || ["remplace", "archive", "rejete"].includes(p.statut)) continue;
    const s = parMat.get(p.matricule);
    if (!s) continue;
    let motif = ""; let action = "";
    if (p.fin && p.fin < aujourdhui) { motif = `${p.type === "permis" ? "Permis" : "Habilitation"} expiré(e) le ${p.fin.split("-").reverse().join("/")}`; action = "Demander le renouvellement"; }
    else if (p.fin && p.fin <= dans30) { motif = `${p.type === "permis" ? "Permis" : "Habilitation"} à échéance le ${p.fin.split("-").reverse().join("/")}`; action = "Prévoir le renouvellement"; }
    else if (p.statut === "a_verifier") { motif = `${p.type === "permis" ? "Permis" : "Habilitation"} déposé(e) à vérifier`; action = "Vérifier la pièce"; }
    if (!motif) continue;
    habilitations.push({ id: `hab-${p.id}`, nom: s.nom, matricule: s.matricule, site: site(siteDe(s)) || SITE_INCONNU, motif, echeance: p.fin || "", action, piece: p.id });
  }
  for (const s of actifs) {
    const c = completude(s);
    const manque = (c.manquantes || []).filter((t) => !HABILITATIONS.includes(t.id));
    const aVoir = (c.aVerifier || []).filter((t) => !HABILITATIONS.includes(t.id));
    if (!manque.length && !aVoir.length) continue;
    piecesManquantes.push({ id: `pm-${s.matricule}`, nom: s.nom, matricule: s.matricule, site: site(siteDe(s)) || SITE_INCONNU,
      motif: [manque.length ? `Manque : ${manque.map((t) => t.libelle).join(", ")}` : "", aVoir.length ? `À vérifier : ${aVoir.map((t) => t.libelle).join(", ")}` : ""].filter(Boolean).join(" · "),
      echeance: "", action: aVoir.length ? "Vérifier les pièces déposées" : "Réclamer la pièce" });
  }
  for (const d of demandes) {
    if (!["ration", "repas"].includes(d?.type) || d.statut !== "attente") continue;
    const e = d.circuit?.[d.etape];
    if (!e || e.niveau !== "RH") continue;
    const lignes = Array.isArray(d.lignes) ? d.lignes : [];
    rations.push({ id: `ra-${d.id}`, nom: `${lignes.length || (d.beneficiaires || []).length} personne(s)`, site: site(premierSite(d)) || SITE_INCONNU, demande: d.id, num: d.num || "",
      motif: `Feuille de présence ${d.num || ""} · ${Number(d.total || 0).toLocaleString("fr-FR")} F`, echeance: dateDemande(d), action: "Vérifier la feuille de présence et valider (étape RH)", at: d.createdAt || 0 });
  }
  const tri = (a, b) => String(a.echeance || "9").localeCompare(String(b.echeance || "9")) || String(a.nom).localeCompare(String(b.nom));
  return { habilitations: habilitations.sort(tri), piecesManquantes: piecesManquantes.sort(tri), rations: rations.sort(tri) };
}

// ---------------------------------------------------------------- Pointages par site
/** Une ligne par site : attendus, confirmés, à valider, sans pointage, dernière mise à jour, planning à compléter */
export function pointagesParSite(attendus = [], plusTard = [], jours = []) {
  const parSite = new Map();
  const ligne = (s) => { if (!parSite.has(s)) parSite.set(s, { site: s, attendus: 0, confirme: 0, a_valider: 0, sans_pointage: 0, maj: null, nonPlanifies: 0, plusTard: 0 }); return parSite.get(s); };
  for (const l of attendus) {
    const x = ligne(l.site);
    x.attendus += 1; x[l.statut] += 1;
    if (!l.planifie) x.nonPlanifies += 1;
  }
  for (const l of plusTard) { const x = ligne(l.site); x.plusTard += 1; if (!l.planifie) x.nonPlanifies += 1; }
  for (const j of jours) {
    const s = site(j.site);
    if (!s || !parSite.has(s)) continue;
    const t = Math.max(j.declaration?.recuLe || 0, j.decision?.at || 0);
    const x = parSite.get(s);
    if (t && (!x.maj || t > x.maj)) x.maj = t;
  }
  return [...parSite.values()].sort((a, b) => (a.site === SITE_INCONNU) - (b.site === SITE_INCONNU) || b.attendus - a.attendus || a.site.localeCompare(b.site));
}

/** Filtre d'une liste par site (« Tous les sites » = tout ; le siège sous « Siège LS ») */
export const filtrerSite = (liste = [], s) => (!s ? liste : liste.filter((l) => memeSite(l.site, s) || l.site === s));

// ---------------------------------------------------------------- À traiter ce matin
/**
 * Actions réelles, dans l'ordre de leur échéance : relèves (entrées à valider par la RH, transports à l'étape RH,
 * remplacements sans transport), feuilles de présence des rations, entretiens du jour, pièces déposées à vérifier.
 * Une action faite disparaît : la liste est recalculée sur les données du moment.
 */
export function actionsDuMatin({ releves = [], rations = [], entretiens = [], habilitations = [], piecesManquantes = [] }) {
  const a = [];
  for (const r of releves) {
    if (r.sorte === "entree" && !r.rh) continue; // chez le superviseur ou le coordinateur : pas encore l'affaire de la RH
    a.push({ id: r.id, site: r.site, texte: r.sorte === "entree" ? `Valider l'entrée sur site de ${r.nom}` : r.sorte === "transport" ? `Confirmer la relève : transport ${r.num} (${r.nom})` : `Confirmer la relève : transport de ${r.nom} à compléter`,
      echeance: r.echeance || 0, cible: r });
  }
  for (const r of rations) a.push({ id: r.id, site: r.site, texte: `Vérifier la feuille de présence pour les rations (${r.num})`, echeance: r.at || 0, cible: r });
  for (const e of entretiens) if (e.statut === "prevu") a.push({ id: `ent-${e.id}`, site: e.site || "Recrutement", texte: `Préparer l'entretien de ${e.heure} : ${e.candidat} (${e.poste})`, echeance: Date.parse(`${e.date}T${e.heure || "08:00"}:00Z`) || 0, cible: { ...e, sorte: "entretien" } });
  for (const h of habilitations) if (h.action === "Vérifier la pièce") a.push({ id: h.id, site: h.site, texte: `Vérifier la pièce de ${h.nom} (${h.motif})`, echeance: 0, cible: h });
  for (const p of piecesManquantes) if (p.action === "Vérifier les pièces déposées") a.push({ id: p.id, site: p.site, texte: `Vérifier les pièces déposées par ${p.nom}`, echeance: 0, cible: p });
  return a.sort((x, y) => (x.echeance || Number.MAX_SAFE_INTEGER) - (y.echeance || Number.MAX_SAFE_INTEGER) || String(x.texte).localeCompare(String(y.texte)));
}

// ---------------------------------------------------------------- Droits
/** Profil RH nommé (Mme SOULAMA, 16/12/2026) : Mme YTE (responsable RH) et Mme KOUMA OUMOU (assistante RH) */
export const RH_NOMMES = ["YTE FATIMAH KPILE", "KOUMA OUMOU"];
export const estRhNomme = (u) => !!u?.nom && RH_NOMMES.map(cleSansOrdre).includes(cleSansOrdre(u.nom));
const habiliteRH = (u, cfg) => !!u?.uid && (cfg?.habiliteUids || []).includes(u.uid);
const direction = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(u.roleCaisse || u.c || ""));
/** Lecture de « RH aujourd'hui » et gestion du recrutement : RH (habilités et nommées), Direction, RAF, support */
export const accesRhAujourdhui = (u, cfg) => !!u && (direction(u) || habiliteRH(u, cfg) || estRhNomme(u));
/** Arrive sur « RH aujourd'hui » dès la connexion : le profil RH (pas la Direction, qui l'ouvre depuis l'accueil) */
export const ouvreRhAujourdhui = (u, cfg) => !!u && !direction(u) && (habiliteRH(u, cfg) || estRhNomme(u));
