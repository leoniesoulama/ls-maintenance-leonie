// =============================================================
// Module Flotte (Mme SOULAMA, 12/12/2026 : « un module flotte qui contiendra toutes les infos de chaque engin : qui l'a
// conduit, carte grise, pannes, sites, vidanges, réparations… »). Logique pure, sans Firebase, partagée par l'écran
// (src/flotte/FlotteApp.jsx) et le serveur (functions/dossier-engin.js).
// Rien n'est ressaisi : le dossier rassemble ce que les autres modules enregistrent déjà
//   - Maintenance (entries : pannes, réparations, vidanges, journalières, lavages, pièces, documents, relevés),
//   - Pointage et Opérations (qui a conduit, sur quel site), Caisse et demandes d'achat (dépenses),
//   - registre des pneus.
// =============================================================

const plate = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const ROLES_FLOTTE = ["DG", "RAF", "TECH", "OPS", "N1", "CAISSE"];

/** Qui ouvre le module : Direction, finances, technique, opérations, tout compte Maintenance, acteurs des Opérations, support */
export const accesFlotte = (u, cfgOps) => !!u && (u.support === true || ROLES_FLOTTE.includes(u.roleCaisse)
  || !!u.roleMaintenance || (cfgOps?.acteurUids || []).includes(u.uid));

/** Écritures connues d'un engin : immatriculation, anciennes plaques et codes provisoires (formes telles qu'enregistrées) */
export function ecrituresEngin(engin) {
  const brutes = [engin?.id, ...(engin?.alias || [])].filter(Boolean).map((s) => String(s).toUpperCase().trim());
  return [...new Set(brutes)];
}
/** Clés normalisées (sans tirets ni espaces) : sert à reconnaître l'engin quelle que soit l'écriture */
export const clesEngin = (engin) => new Set(ecrituresEngin(engin).map(plate).filter(Boolean));
export const estDeLengin = (immat, cles) => !!immat && cles.has(plate(immat));

const jour = (v) => {
  if (v == null) return "";
  if (typeof v === "number") return new Date(v).toISOString().slice(0, 10);
  if (typeof v === "object" && v.seconds) return new Date(v.seconds * 1000).toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};
const temps = (v) => {
  if (v == null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "object" && v.seconds) return v.seconds * 1000;
  const t = Date.parse(v); return Number.isFinite(t) ? t : 0;
};

// ---------------------------------------------------------------- Conduite : qui a conduit l'engin
/**
 * Une ligne par convoi (ou journée de production) où l'engin est parti, conducteur réel = suppléant s'il y en a un ;
 * une ligne par journée de Pointage « en fonction avec camion » sur cet engin (à confirmer si aucun convoi ne la prouve).
 */
export function conduiteEngin({ convois = [], jours = [], cles }) {
  const lignes = [];
  const prouve = new Set();
  for (const c of convois) {
    if (!["en_route", "arrive"].includes(c.statut) || !c.departAt) continue;
    for (const l of c.vehicules || []) {
      if (!estDeLengin(l.immat, cles)) continue;
      const nom = l.suppleant ? l.suppleantNom : l.chauffeurNom;
      const date = jour(c.departAt);
      prouve.add(`${date}|${plate(nom)}`);
      lignes.push({
        date, at: temps(c.departAt), nom: nom || "—", source: c.mode === "journee" ? "journee" : "convoi", statut: "confirme",
        site: c.contexte || "", trajet: c.mode === "journee" ? "Journée de production" : [c.depart || c.contexte, c.destination].filter(Boolean).join(" → "),
        mission: c.mission || "", convoi: c.id || null, km: l.kmArrivee != null && l.kmDepart != null ? l.kmArrivee - l.kmDepart : null,
        compteurDebut: l.kmDepart ?? null, compteurFin: l.kmArrivee ?? null, tonnage: l.tonnage ?? null, bl: l.bl || "",
        suppleantDe: l.suppleant ? l.chauffeurNom || "" : "",
      });
    }
  }
  for (const j of jours) {
    if (!j?.date || j.etat === "retournee") continue; // pointage retourné par le superviseur : pas une conduite
    const d = j.details || {};
    const changement = j.soir?.changement || null;
    const surCeCamion = estDeLengin(d.vehicule, cles) ? "matin" : changement && estDeLengin(changement.vehicule, cles) ? "changement" : null;
    if (!surCeCamion) continue;
    if (prouve.has(`${j.date}|${plate(j.nom)}`)) continue;
    const debut = surCeCamion === "matin" ? d.compteur ?? null : changement.compteurPrise ?? null;
    const fin = surCeCamion === "matin" ? (changement ? changement.compteurRemise ?? null : j.soir?.compteurFin ?? null) : j.soir?.compteurFin ?? null;
    lignes.push({
      date: j.date, at: Date.parse(`${j.date}T08:00:00Z`), nom: j.nom || "—", source: "pointage", statut: j.etat === "validee" ? "pointage_confirme" : "a_confirmer",
      site: d.site || j.site || "", trajet: surCeCamion === "changement" ? "Camion pris en cours de journée" : "", mission: "", convoi: null,
      km: debut != null && fin != null ? fin - debut : null, compteurDebut: debut, compteurFin: fin, tonnage: null, bl: "", suppleantDe: "",
    });
  }
  return lignes.sort((a, b) => b.at - a.at);
}

/** Conducteurs de l'engin : nombre de jours, premier et dernier jour, du plus récent au plus ancien */
export function conducteursEngin(lignes = []) {
  const m = new Map();
  for (const l of lignes) {
    const k = plate(l.nom);
    if (!k) continue;
    const x = m.get(k) || { nom: l.nom, jours: new Set(), premier: l.date, dernier: l.date, confirmes: 0 };
    x.jours.add(l.date);
    if (l.date < x.premier) x.premier = l.date;
    if (l.date > x.dernier) x.dernier = l.date;
    if (l.statut !== "a_confirmer") x.confirmes++;
    m.set(k, x);
  }
  return [...m.values()].map((x) => ({ ...x, jours: x.jours.size })).sort((a, b) => b.dernier.localeCompare(a.dernier) || b.jours - a.jours);
}

// ---------------------------------------------------------------- Sites : où l'engin a été affecté
/** Périodes d'affectation (Opérations), de la plus récente à la plus ancienne ; l'affectation en cours en tête */
export function sitesEngin({ mouvements = [], affectation = null }) {
  const periodes = mouvements.map((m) => ({
    site: m.contexte || "—", lieu: m.lieu || "", mission: m.mission || "", transit: !!m.transit, du: temps(m.depuis), au: temps(m.jusqu) || null,
    motif: m.motifCloture || "", par: m.par?.nom || "", enCours: false,
  }));
  if (affectation && affectation.statut === "actif") {
    periodes.push({ site: affectation.contexte || "—", lieu: affectation.lieu || "", mission: affectation.mission || "", transit: !!affectation.transit,
      du: temps(affectation.depuis), au: null, motif: "", par: affectation.par?.nom || "", enCours: true });
  }
  return periodes.sort((a, b) => (b.enCours - a.enCours) || b.du - a.du);
}

// ---------------------------------------------------------------- Maintenance : saisies de l'engin
export const RUBRIQUES_SAISIES = {
  pannes: { titre: "Pannes et incidents", types: ["panne", "accident", "incident_pneu"] },
  reparations: { titre: "Réparations", types: ["reparation", "attente_piece"] },
  entretien: { titre: "Entretien", types: ["vidange", "maintenance_journaliere", "lavage"] },
  pieces: { titre: "Pièces posées et retirées", types: ["piece_changee", "rebut"] },
  documents: { titre: "Documents", types: ["document_admin"] },
  releves: { titre: "Relevés de compteur", types: ["releve_compteur"] },
};
/** Saisies de la Maintenance rangées par rubrique, de la plus récente à la plus ancienne (enginDe : écriture → id du registre) */
export function saisiesEngin(entries = [], cles) {
  const res = Object.fromEntries(Object.keys(RUBRIQUES_SAISIES).map((k) => [k, []]));
  for (const e of entries) {
    if (!e || !estDeLengin(e.camion, cles)) continue;
    const k = Object.keys(RUBRIQUES_SAISIES).find((r) => RUBRIQUES_SAISIES[r].types.includes(e.type));
    if (k) res[k].push(e);
  }
  for (const k of Object.keys(res)) res[k].sort((a, b) => temps(b.ts) - temps(a.ts));
  return res;
}

/** Dernier relevé connu (saisies de la Maintenance et pointages) : le plus récent, pas le plus grand */
export function dernierCompteur({ entries = [], conduite = [], cles }) {
  const vals = [];
  for (const e of entries) {
    if (!estDeLengin(e?.camion, cles)) continue;
    const v = e.km ?? e.heures;
    if (v != null && Number.isFinite(Number(v))) vals.push({ at: temps(e.ts), valeur: Number(v), unite: e.heures != null && e.km == null ? "h" : "km", source: "Maintenance" });
  }
  for (const l of conduite) {
    const v = l.compteurFin ?? l.compteurDebut;
    if (v != null && Number.isFinite(Number(v))) vals.push({ at: l.at, valeur: Number(v), unite: "", source: l.source === "pointage" ? "Pointage" : "Opérations" });
  }
  return vals.sort((a, b) => b.at - a.at)[0] || null;
}

// ---------------------------------------------------------------- Dépenses
const ETATS_EXCLUS = ["refuse", "annule"];
/** Demandes de la Caisse et demandes d'achat de la Maintenance de l'engin (une demande d'achat et son miroir comptés une fois) */
export function depensesEngin({ demandes = [], achats = [] }) {
  const lignes = [];
  const miroirs = new Set();
  for (const a of achats) {
    const total = (a.lignes || []).reduce((s, l) => s + (Number(l.qte) || 0) * (Number(l.pu) || 0), 0);
    miroirs.add(`pdr-${a.id}`);
    lignes.push({ id: a.id, sorte: "achat", num: a.num || a.id, date: jour(a.creeLe || a.at), libelle: (a.lignes || []).map((l) => l.designation).filter(Boolean).join(", ") || "Demande d'achat",
      montant: total, etat: a.statut || "", paye: !!a.paiement, exclu: ["refusee", "annulee", "brouillon"].includes(a.statut) });
  }
  for (const d of demandes) {
    if (d.entrainement || miroirs.has(d.id)) continue;
    lignes.push({ id: d.id, sorte: "caisse", num: d.num || d.id, date: jour(d.createdAt || d.date), libelle: d.typeNom || d.type || "Demande de paiement",
      montant: Number(d.total ?? d.montant) || 0, etat: d.etat || d.statut || "", paye: !!d.paiement, exclu: ETATS_EXCLUS.includes(d.statut) || ETATS_EXCLUS.includes(d.etat) });
  }
  const retenues = lignes.filter((l) => !l.exclu);
  return {
    lignes: lignes.sort((a, b) => b.date.localeCompare(a.date)),
    paye: retenues.filter((l) => l.paye).reduce((s, l) => s + l.montant, 0),
    engage: retenues.filter((l) => !l.paye).reduce((s, l) => s + l.montant, 0),
  };
}

/** Chiffres clés du dossier : pannes des 12 derniers mois, dernière vidange, jours conduits, conducteurs */
export function resumeEngin({ saisies, conduite = [], maintenant = Date.now() }) {
  const unAn = maintenant - 365 * 86400000;
  const vid = (saisies?.entretien || []).find((e) => e.type === "vidange");
  return {
    pannes12mois: (saisies?.pannes || []).filter((e) => e.type === "panne" && temps(e.ts) >= unAn && !e.doublon_de).length,
    ouvertes: [...(saisies?.pannes || []), ...(saisies?.reparations || [])].filter((e) => e.statut !== "termine" && !e.closed_at).length,
    derniereVidange: vid ? jour(vid.ts) : null,
    joursConduits: new Set(conduite.map((l) => l.date)).size,
    conducteurs: conducteursEngin(conduite).length,
  };
}
