// =============================================================
// Rapport du soir pour Mme SOULAMA (26/12/2026) : « chaque jour envoie-moi un PDF des collaborateurs qui n'ont rien
// saisi dans l'appli, des camions en panne et depuis quand, et des contrôles HSE non effectués ».
// Logique pure : le serveur lit les données, l'application fabrique le PDF.
// =============================================================
import { cleSansOrdre } from "../planning/index.js";
import { espaceDe } from "../espaces.js";
import { estServiceMaintenance } from "../rations/maintenance.js";

export const GROUPES_DISCIPLINE = [
  { cle: "terrain", titre: "Chauffeurs, opérateurs et manutention" },
  { cle: "atelier", titre: "Maintenance (aucun travail saisi, même pointés)" },
  { cle: "coursier", titre: "Coursiers" },
  { cle: "general", titre: "Bureau et encadrement" },
];
const groupeDe = (espace) => (espace === "benneur" ? "terrain" : GROUPES_DISCIPLINE.some((g) => g.cle === espace) ? espace : "general");
const SITUATIONS_EXCUSEES = { repos: "En repos", malade: "Malade", conge: "En congé" };
const nomSeul = (n) => String(n || "").split(" (")[0].trim();
const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

/**
 * Collaborateurs qui n'ont rien saisi ce jour-là.
 * - comptes : profils `utilisateurs` (uid ou id, nom, poste, categorie, site, roleCaisse, roleMaintenance, terrain, actif, sortieRH)
 * - actions : journal des actions du jour (uid, nom, service) ; entries : saisies de la Maintenance du jour (maintenancier = nom) ;
 *   pneus : opérations du registre des pneus du jour (saisiPar) ; journees : journées de pointage du jour
 *   (uid, cle, nom, situation, etat, declaration.assiste, site) ; personnel : liste du personnel (nom, poste, categorie, site)
 * Une personne a « saisi » si elle a fait une action, une saisie de la Maintenance ou son propre pointage.
 * Service Maintenance (mécaniciens, aides, soudeurs, pneumaticiens, graisseurs…, v599) : le pointage seul ne compte pas,
 * il faut une saisie de travail (saisie de la Maintenance, opération sur les pneus, action de la Maintenance : « Avoir reçu »,
 * fermer une panne, poser une pièce…). Les maintenanciers de la liste du personnel sans compte sont aussi comptés.
 * En repos, malade ou en congé ce jour-là (pointage) : excusée, listée à part. La Direction n'est pas comptée.
 */
export function inactifsDuJour({ comptes = [], actions = [], entries = [], pneus = [], journees = [], personnel = [], cfgs = {} } = {}) {
  const cle = (n) => cleSansOrdre(nomSeul(n));
  const uidsActifs = new Set(actions.map((a) => a.uid).filter(Boolean));
  const nomsActions = new Set(actions.map((a) => cle(a.nom)).filter(Boolean));
  const uidsMaintenance = new Set(actions.filter((a) => a.service === "maintenance").map((a) => a.uid).filter(Boolean));
  const nomsMaintenance = new Set([
    ...actions.filter((a) => a.service === "maintenance").map((a) => cle(a.nom)),
    ...entries.filter((e) => !e.doublon_de && !e.reprise).map((e) => cle(e.maintenancier)),
    ...pneus.map((x) => cle(x.saisiPar)),
  ].filter(Boolean));
  const journeesDe = (uid, nom) => {
    const k = cle(nom);
    return journees.filter((j) => j.etat !== "retournee" && ((uid && (j.uid === uid || j.cle === `u:${uid}`)) || (k && j.nom && cleSansOrdre(j.nom) === k)));
  };
  const groupes = Object.fromEntries(GROUPES_DISCIPLINE.map((g) => [g.cle, []]));
  const excuses = [];
  let attendus = 0;
  let ontSaisi = 0;
  const examiner = ({ uid, nom, poste, categorie, site, groupe, sansCompte }) => {
    const js = journeesDe(uid, nom);
    const excuse = js.map((j) => SITUATIONS_EXCUSEES[j.situation]).find(Boolean);
    const maintenance = estServiceMaintenance({ poste, categorie });
    const personne = { nom: nom || "", poste: poste || categorie || "", site: js.find((j) => j.site)?.site || site || "", groupe: maintenance ? "atelier" : groupe };
    if (excuse) { excuses.push({ ...personne, motif: excuse }); return; }
    attendus++;
    const k = cle(nom);
    const pointeSoi = js.some((j) => j.declaration?.assiste !== true);
    const parResp = js.find((j) => j.declaration?.assiste === true);
    const pointe = pointeSoi || !!parResp;
    const a = sansCompte ? "Sans compte dans l'application · " : "";
    if (maintenance) {
      if ((uid && uidsMaintenance.has(uid)) || nomsMaintenance.has(k)) { ontSaisi++; return; }
      const note = pointe ? `A pointé${parResp && !pointeSoi ? ` (par ${parResp.declaration?.par?.nom || "un responsable"})` : ""}, aucun travail saisi` : "N'a ni pointé ni saisi de travail";
      groupes.atelier.push({ ...personne, pointe, note: a + note });
      return;
    }
    if ((uid && uidsActifs.has(uid)) || (!uid && nomsActions.has(k)) || pointeSoi) { ontSaisi++; return; }
    groupes[personne.groupe].push({ ...personne, pointe, note: a + (parResp ? `Pointé(e) par ${parResp.declaration?.par?.nom || "un responsable"}, rien saisi soi-même` : "Rien du tout aujourd'hui") });
  };
  const vus = new Set();
  for (const c of comptes) {
    const uid = c.uid || c.id || null;
    if (c.actif === false || c.sortieRH || c.roleCaisse === "DG") continue;
    vus.add(cle(c.nom));
    const groupe = groupeDe(espaceDe({ uid, roleCaisse: c.roleCaisse || null, roleMaintenance: c.roleMaintenance || null, terrain: c.terrain === true }, c, cfgs));
    examiner({ uid, nom: c.nom, poste: c.poste, categorie: c.categorie, site: c.site, groupe });
  }
  for (const p of personnel) {
    const k = cle(p?.nom);
    if (!k || vus.has(k) || !estServiceMaintenance({ poste: p.poste, categorie: p.categorie })) continue;
    vus.add(k);
    examiner({ uid: null, nom: p.nom, poste: p.poste, categorie: p.categorie, site: p.site, groupe: "atelier", sansCompte: true });
  }
  const tri = (a, b) => (a.site || "~").localeCompare(b.site || "~", "fr") || a.nom.localeCompare(b.nom, "fr");
  const liste = GROUPES_DISCIPLINE.map((g) => ({ ...g, personnes: groupes[g.cle].sort(tri) }));
  return { attendus, ontSaisi, rien: liste.reduce((s, g) => s + g.personnes.length, 0), groupes: liste, excuses: excuses.sort(tri) };
}

/** Camions en panne, du plus ancien au plus récent (liste du serveur des immobilisations) */
export function pannesDuRapport(liste = [], aVerifier = []) {
  const p = (x) => ({ immat: x.immat || x.nom || "", site: x.site || "", depuis: x.depuis || "", jours: x.jours ?? null, cause: x.cause || x.description || "",
    maintenancier: x.maintenancier || (x.aucunMaintenancier ? "Aucun maintenancier affecté" : ""), chauffeur: x.chauffeur || "", source: x.source || "" });
  return { pannes: liste.map(p).sort((a, b) => (b.jours ?? 0) - (a.jours ?? 0)), aVerifier: aVerifier.map(p) };
}

/** Contrôles HSE non effectués, à partir du tableau de bord HSE du jour */
export function hseDuRapport(ind = {}) {
  const l = (k) => ind?.[k]?.lignes || [];
  const envoyes = new Set(l("rapports_envoyes").map((x) => x.titre));
  return {
    vehicules: l("a_inspecter").map((x) => ({ immat: x.titre, site: x.site || "", detail: x.sous || "" })),
    rapports: l("rapports_attendus").filter((x) => !envoyes.has(x.titre)).map((x) => ({ site: x.titre, detail: x.sous || "" })),
    inspectes: l("inspectes").length,
  };
}

/** Lignes pour le PDF / Excel (format de sectionsDesLignes) */
export function lignesRapportDiscipline(r) {
  const L = [[`Rapport du soir : ${fr(r.date)}`], ["Collaborateurs sans saisie, camions en panne, contrôles HSE non effectués"], []];
  L.push(["En bref", "Nombre"],
    ["Collaborateurs qui n'ont rien saisi", r.inactifs.rien], [`Collaborateurs qui ont saisi (sur ${r.inactifs.attendus})`, r.inactifs.ontSaisi],
    ["Camions et engins en panne", r.pannes.pannes.length], ["Véhicules non inspectés par le HSE", r.hse.vehicules.length], ["Rapports HSE non envoyés", r.hse.rapports.length], []);
  for (const g of r.inactifs.groupes) {
    if (!g.personnes.length) continue;
    L.push([`Rien saisi : ${g.titre} (${g.personnes.length})`, "Poste", "Site", "Remarque"], ...g.personnes.map((p) => [p.nom, p.poste, p.site, p.note]), []);
  }
  L.push([`Camions en panne (${r.pannes.pannes.length})`, "Site", "Depuis", "Jours", "Cause", "Maintenancier"],
    ...r.pannes.pannes.map((p) => [p.immat, p.site, fr(p.depuis), p.jours ?? "", p.cause, p.maintenancier]), []);
  if (r.pannes.aVerifier.length) L.push([`En panne à la Maintenance mais vus au travail (${r.pannes.aVerifier.length})`, "Site", "Depuis", "Cause"], ...r.pannes.aVerifier.map((p) => [p.immat, p.site, fr(p.depuis), p.cause]), []);
  L.push([`Véhicules non inspectés par le HSE (${r.hse.vehicules.length})`, "Site", "Détail"], ...r.hse.vehicules.map((v) => [v.immat, v.site, v.detail]), []);
  L.push([`Rapports HSE du jour non envoyés (${r.hse.rapports.length})`, "Détail"], ...r.hse.rapports.map((x) => [x.site, x.detail]), []);
  if (r.inactifs.excuses.length) L.push([`Excusés : repos, malade ou congé (${r.inactifs.excuses.length})`, "Poste", "Site", "Motif"], ...r.inactifs.excuses.map((p) => [p.nom, p.poste, p.site, p.motif]));
  return L;
}

export function messageRapportPret(r) {
  return { titre: `📄 Rapport du soir : ${fr(r.date)}`,
    corps: `${r.inactifs.rien} collaborateur(s) sans saisie · ${r.pannes.pannes.length} camion(s) en panne · ${r.hse.vehicules.length} véhicule(s) non inspecté(s). Touchez pour ouvrir le PDF.` };
}
