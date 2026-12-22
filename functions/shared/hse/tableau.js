// =============================================================
// Tableau de bord du HSE (Mme SOULAMA, 20/12/2026 : « fais pareil pour HSE », sur le modèle du tableau de bord de la Maintenance v524/v525).
// Logique pure : tout est tiré de ce que l'application a déjà (inspections, contrôles avant départ, rapports du jour avec les
// contrôles d'alcool et de fatigue, accidents et incidents de la Maintenance, ÉPI signalés, stock ÉPI, formations, observations
// des caméras intérieures). Chaque indicateur = { cle, section, libelle, lignes [{ titre, site, sous, valeur, alerte, lien }], valeur }.
// =============================================================
import { cleVehiculeHse, STATUTS_INSPECTION } from "./inspections.js";
import { alerteControle, cleNomRapport, rapportEnRetard, HEURE_LIMITE_RAPPORT, STATUTS_RAPPORT, RESULTATS_ALCOOL, NIVEAUX_FATIGUE } from "./rapport-jour.js";
import { stockFaible, libelleArticle } from "./stocks.js";

export const SECTIONS_HSE = {
  urgences: "Urgences",
  vehicules: "Inspection des véhicules",
  chauffeurs: "Chauffeurs",
  epi: "ÉPI, stock et formations",
  rapports: "Rapports du jour",
};

/** Explications en mots simples : ce que ça veut dire, ce qu'il faut faire */
export const EXPLICATIONS_HSE = {
  refus_attente: { court: "Refus à trancher", sens: "Le HSE a refusé qu'un véhicule travaille ; la Direction doit confirmer ou lever le refus.", faire: "Direction : ouvrir l'inspection et décider." },
  bloques: { court: "Véhicules bloqués", sens: "Refus confirmé par la Direction : ces véhicules ne peuvent pas partir.", faire: "Faire réparer, puis une nouvelle inspection acceptée par le HSE." },
  points_graves: { court: "Points graves avant départ", sens: "Au pointage du matin, le chauffeur a répondu « Non » à une question grave (freins, direction, pneus, alcool, repos, santé).", faire: "Vérifier avant tout départ ; arrêter le camion si besoin." },
  alcool: { court: "Alcool positif ou refus", sens: "Contrôle d'alcool positif, ou chauffeur qui a refusé le test.", faire: "Retirer du volant, remplacer, prévenir les RH." },
  accidents: { court: "Accidents et incidents", sens: "Accidents et incidents de pneus déclarés à la Maintenance ce jour-là.", faire: "Vérifier les blessés, les mesures prises et le rapport." },
  danger: { court: "Conduite à risque", sens: "Comportement « à risque » ou « danger immédiat » vu aux caméras intérieures.", faire: "Appeler le chauffeur et son superviseur, prendre une mesure." },
  rapports_retard: { court: "Rapports HSE en retard", sens: `Rapport du jour pas envoyé à ${HEURE_LIMITE_RAPPORT} h sur un site où un HSE a travaillé.`, faire: "Relancer le HSE du site." },
  a_inspecter: { court: "Véhicules sans fiche", sens: "Véhicules au travail ou affectés au site sans fiche d'inspection aujourd'hui.", faire: "Remplir la fiche d'inspection." },
  inspectes: { court: "Fiches du jour", sens: "Fiches d'inspection remplies aujourd'hui.", faire: "Rien : pour consultation." },
  acceptes: { court: "Acceptés au travail", sens: "Le HSE a dit « Oui » : le véhicule peut travailler.", faire: "Rien : pour consultation." },
  refuses: { court: "Refusés", sens: "Le HSE a dit « Non » (en attente de la Direction, confirmé ou levé).", faire: "Suivre les réparations." },
  controles_depart: { court: "Contrôles avant départ", sens: "Chauffeurs qui ont répondu aux questions de sécurité au pointage.", faire: "Rien : pour consultation." },
  autres_points: { court: "Autres points signalés", sens: "« Non » à une question non grave (feux, klaxon, extincteur, rétroviseurs…).", faire: "Faire corriger par la Maintenance." },
  fatigue: { court: "Fatigue ou sommeil court", sens: "Chauffeurs fatigués ou qui ont dormi moins de 7 heures au contrôle du HSE.", faire: "Surveiller, faire une pause ou remplacer." },
  controles_hse: { court: "Contrôles alcool et fatigue", sens: "Chauffeurs contrôlés par le HSE aujourd'hui (rapport du jour).", faire: "Rien : pour consultation." },
  ameliorer: { court: "Conduite à améliorer", sens: "Petits écarts vus aux caméras (ÉPI, téléphone…).", faire: "Rappeler les règles au chauffeur." },
  epi_signales: { court: "ÉPI manquants signalés", sens: "Personnes qui disent ne pas avoir un ÉPI (ou l'avoir usé), pas encore traité.", faire: "Remettre l'ÉPI, puis marquer « traité »." },
  ruptures: { court: "ÉPI presque épuisés", sens: "Articles ÉPI au seuil d'alerte ou à zéro sur un site.", faire: "Faire une demande d'achat." },
  formations: { court: "Formations du mois", sens: "Formations HSE enregistrées ce mois-ci.", faire: "Rien : pour consultation." },
  rapports_attendus: { court: "Rapports attendus", sens: "Sites où un compte HSE a travaillé aujourd'hui.", faire: "Rien : pour consultation." },
  rapports_envoyes: { court: "Rapports envoyés", sens: "Rapports du jour envoyés ou visés.", faire: "Rien : pour consultation." },
  a_viser: { court: "Rapports à viser", sens: "Rapports envoyés, en attente du visa de M. ANKRA.", faire: "Ouvrir le rapport et le viser." },
};
export const explicationHse = (cle) => EXPLICATIONS_HSE[cle] || null;
export const ETATS_HSE = {
  vert: { mot: "Bonne situation", fond: "#E6F5EC", texte: "#1F8A4C", jauge: "#34C17B" },
  orange: { mot: "À surveiller", fond: "#FFF4E5", texte: "#A84C06", jauge: "#F2A33A" },
  rouge: { mot: "Situation difficile", fond: "#FDECEA", texte: "#B42318", jauge: "#F0645A" },
};
/** Rouge : alcool, accident, danger ou moins de la moitié des véhicules inspectés ; orange : une urgence ou moins de 80 % */
export function etatHse(pct, urgences = 0, graves = 0) {
  if (graves > 0 || (pct != null && pct < 50)) return "rouge";
  if (urgences > 0 || (pct != null && pct < 80)) return "orange";
  return "vert";
}
const pl = (n, s, p) => `${n} ${n > 1 ? p : s}`;
export function phraseHse({ inspectes, total, urgences, direct, date, aujourdhui }) {
  const quand = date === aujourdhui ? "aujourd'hui" : `le ${String(date).split("-").reverse().join("/")}`;
  const phrase = total ? `${inspectes} véhicules sur ${total} ont leur fiche d'inspection ${quand}.` : `Aucun véhicule à inspecter ${quand}.`;
  const sous = urgences ? `${pl(urgences, "point demande", "points demandent")} d'agir tout de suite.` : "Aucune urgence de sécurité.";
  return { phrase, sous, direct: !!direct };
}

const jourDe = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "");
const tsMs = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : t?.seconds ? t.seconds * 1000 : Date.parse(t || ""));
const memeSite = (a, b) => cleNomRapport(a) === cleNomRapport(b);
const jourLisible = (d) => String(d || "").split("-").reverse().join("/");
const heure = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");
/** Les 7 jours finissant à la date */
export function septJours(date) {
  const l = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - i); l.push(d.toISOString().slice(0, 10)); }
  return l;
}

/**
 * vehicules : vehiculesAInspecter du jour ; fiches : hse_inspections du jour ; attente : refus en attente (tous jours) ;
 * blocages : hse_blocages ; securite : pointage_securite des 7 jours ; rapports : hse_rapports des 7 jours ;
 * attendus : sitesAttendus du jour [{site}] ; accidents : saisies accident / incident_pneu (7 jours) ;
 * signalements : hse_signalements ouverts ; stocks : hse_stocks ÉPI ; formations : hse_formations du mois ;
 * comportements : observations « comportement » (suivi_evenements, 7 jours) ; graves(reponses) : points graves d'un contrôle avant départ.
 */
export function tableauHse({
  date, maintenant = Date.now(), vehicules = [], fiches = [], attente = [], blocages = [], securite = [], rapports = [], attendus = [],
  accidents = [], signalements = [], stocks = [], formations = [], comportements = [], points = () => ({ graves: [], autres: [] }),
}) {
  const aujourdhui = jourDe(maintenant);
  const jours = septJours(date);
  const ind = {};
  const mettre = (cle, section, lignes) => { ind[cle] = { cle, section, libelle: EXPLICATIONS_HSE[cle]?.court || cle, lignes, valeur: lignes.length }; };
  const lienInsp = (site) => ({ sorte: "inspection", id: site || "tout" });
  const lienRapport = (site) => ({ sorte: "rapport", id: site || "tout", date });

  // ---------------- Véhicules
  const fichesJour = fiches.filter((f) => f.date === date && !f.annule);
  const sansFiche = vehicules.filter((v) => !v.inspection);
  mettre("a_inspecter", "vehicules", sansFiche.map((v) => ({ titre: v.immat, site: v.site, sous: v.chauffeurs?.length ? `Chauffeur : ${v.chauffeurs.join(", ")}` : (v.sources || []).includes("pointage") ? "Pointé aujourd'hui" : "Affecté au site", lien: { sorte: "engin", id: v.immat } })));
  const ligneFiche = (f) => ({ titre: f.immat, site: f.site, sous: `${STATUTS_INSPECTION[f.statut] || f.statut}${f.par?.nom ? ` · ${f.par.nom}` : ""}${f.resultat ? ` · résultat ${f.resultat}` : ""}`, alerte: f.statut !== "acceptee", lien: lienInsp(f.site) });
  mettre("inspectes", "vehicules", fichesJour.map(ligneFiche));
  mettre("acceptes", "vehicules", fichesJour.filter((f) => f.statut === "acceptee").map(ligneFiche));
  mettre("refuses", "vehicules", fichesJour.filter((f) => f.statut !== "acceptee").map(ligneFiche));

  // ---------------- Urgences
  mettre("refus_attente", "urgences", attente.filter((f) => !f.annule).map((f) => ({ titre: f.immat, site: f.site, sous: `Refusé le ${jourLisible(f.date)}${f.par?.nom ? ` par ${f.par.nom}` : ""}${f.observations ? ` : ${f.observations}` : ""}`, alerte: true, lien: lienInsp(f.site) })));
  mettre("bloques", "urgences", blocages.filter((b) => b.actif).map((b) => ({ titre: b.immat, site: b.site || "", sous: b.motif || "Refus validé par la Direction", alerte: true, lien: { sorte: "engin", id: b.immat } })));
  const secuJour = securite.filter((s) => s.date === date);
  const avecPoints = secuJour.map((s) => ({ s, p: points(s.reponses || {}) }));
  mettre("points_graves", "urgences", avecPoints.filter((x) => x.p.graves.length).map(({ s, p }) => ({ titre: s.nom, site: s.site || "", sous: `${s.vehicule ? `${s.vehicule} · ` : ""}${p.graves.map((g) => g.libelle || g).join(", ")}`, alerte: true, lien: { sorte: "controles", id: s.site || "tout" } })));
  const rapportsJour = rapports.filter((r) => r.date === date);
  const controlesJour = rapportsJour.flatMap((r) => (r.controles || []).filter((c) => !c.annule).map((c) => ({ ...c, site: r.site })));
  const ligneControle = (c) => ({ titre: c.nom, site: c.site, sous: `Alcool : ${RESULTATS_ALCOOL[c.alcool] || "—"} · ${NIVEAUX_FATIGUE[c.fatigue] || "—"}${c.sommeil === "non" ? " · moins de 7 h de sommeil" : ""}${c.note ? ` · ${c.note}` : ""}`, valeur: heure(c.at), alerte: !!alerteControle(c), lien: lienRapport(c.site) });
  mettre("alcool", "urgences", controlesJour.filter((c) => alerteControle(c) === "urgent").map(ligneControle));
  const accJour = accidents.filter((e) => jourDe(tsMs(e.ts)) === date);
  const ligneAcc = (e) => ({ titre: e.camion || "Sans véhicule", site: e.site || "", sous: `${e.type === "accident" ? "Accident" : "Incident de pneu"}${e.description ? ` : ${e.description}` : ""}`, alerte: true, lien: { sorte: "ticket", id: e.id } });
  mettre("accidents", "urgences", accJour.map(ligneAcc));
  const compJour = comportements.filter((e) => jourDe(e.at) === date && e.comportement);
  const ligneComp = (e) => ({ titre: e.comportement.conducteur || "Chauffeur", site: "", sous: `${e.vehicule ? `${e.vehicule} · ` : ""}${e.comportement.appreciation === "danger" ? "Danger immédiat" : e.comportement.appreciation === "risque" ? "À risque" : "À améliorer"}${e.comportement.consigne ? ` · ${e.comportement.consigne}` : ""}`, valeur: heure(e.at), alerte: ["risque", "danger"].includes(e.comportement.appreciation), lien: { sorte: "suivi", id: e.mission || "" } });
  mettre("danger", "urgences", compJour.filter((e) => ["risque", "danger"].includes(e.comportement.appreciation)).map(ligneComp));
  const limite = date < aujourdhui || new Date(maintenant).getUTCHours() >= HEURE_LIMITE_RAPPORT;
  const enRetard = limite ? attendus.filter((a) => rapportEnRetard(rapportsJour.find((r) => memeSite(r.site, a.site)))) : [];
  mettre("rapports_retard", "urgences", enRetard.map((a) => ({ titre: a.site, site: a.site, sous: `HSE : ${(a.auteurs || []).map((x) => x.nom).join(", ") || "—"}`, alerte: true, lien: lienRapport(a.site) })));

  // ---------------- Chauffeurs
  mettre("controles_depart", "chauffeurs", avecPoints.map(({ s, p }) => ({ titre: s.nom, site: s.site || "", sous: p.graves.length || p.autres.length ? `« Non » : ${[...p.graves, ...p.autres].map((g) => g.libelle || g).join(", ")}` : `Tout est bon${s.vehicule ? ` · ${s.vehicule}` : ""}`, valeur: heure(s.at), alerte: p.graves.length > 0, lien: { sorte: "controles", id: s.site || "tout" } })));
  mettre("autres_points", "chauffeurs", avecPoints.filter((x) => !x.p.graves.length && x.p.autres.length).map(({ s, p }) => ({ titre: s.nom, site: s.site || "", sous: `${s.vehicule ? `${s.vehicule} · ` : ""}${p.autres.map((g) => g.libelle || g).join(", ")}`, lien: { sorte: "controles", id: s.site || "tout" } })));
  mettre("controles_hse", "chauffeurs", controlesJour.map(ligneControle));
  mettre("fatigue", "chauffeurs", controlesJour.filter((c) => alerteControle(c) === "alerte").map(ligneControle));
  mettre("ameliorer", "chauffeurs", compJour.filter((e) => e.comportement.appreciation === "ameliorer").map(ligneComp));

  // ---------------- ÉPI, stock, formations
  mettre("epi_signales", "epi", signalements.filter((s) => s.statut !== "traite").sort((a, b) => (a.at || 0) - (b.at || 0)).map((s) => ({ titre: s.par?.nom || "—", site: s.site || "", sous: `${(s.articles || []).join(", ")}${s.taille ? ` · taille ${s.taille}` : ""}${s.origine === "pointage" ? " · au pointage" : ""}`, valeur: jourLisible(jourDe(s.at)), lien: { sorte: "epi", id: "signalements" } })));
  mettre("ruptures", "epi", stocks.filter((s) => s.rubrique === "epi" && stockFaible(s)).sort((a, b) => (a.quantite || 0) - (b.quantite || 0)).map((s) => ({ titre: libelleArticle(s), site: s.site || "", sous: `Seuil d'alerte : ${s.seuil ?? 2}`, valeur: `${s.quantite || 0} en stock`, alerte: !(s.quantite > 0), lien: { sorte: "epi", id: "stock" } })));
  mettre("formations", "epi", formations.filter((f) => !f.annulee).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((f) => ({ titre: f.theme || "Formation", site: f.site || "", sous: `${jourLisible(f.date)}${f.formateur ? ` · ${f.formateur}` : ""}`, valeur: `${(f.participants || []).length} pers.`, lien: { sorte: "formation", id: f.id } })));

  // ---------------- Rapports
  const ligneRapport = (site) => { const r = rapportsJour.find((x) => memeSite(x.site, site)); return { titre: site, site, sous: r ? `${STATUTS_RAPPORT[r.statut] || r.statut}${r.par?.nom ? ` · ${r.par.nom}` : ""}` : "Pas encore commencé", alerte: !r || !["envoye", "vise"].includes(r.statut), lien: lienRapport(site) }; };
  const sitesRapports = [...new Set([...attendus.map((a) => a.site), ...rapportsJour.map((r) => r.site)])].sort();
  mettre("rapports_attendus", "rapports", sitesRapports.map(ligneRapport));
  mettre("rapports_envoyes", "rapports", rapportsJour.filter((r) => ["envoye", "vise"].includes(r.statut)).map((r) => ligneRapport(r.site)));
  mettre("a_viser", "rapports", rapports.filter((r) => r.statut === "envoye").sort((a, b) => b.date.localeCompare(a.date)).map((r) => ({ titre: r.site, site: r.site, sous: `Rapport du ${jourLisible(r.date)}${r.par?.nom ? ` · ${r.par.nom}` : ""}`, alerte: true, lien: { sorte: "rapport", id: r.site, date: r.date } })));

  // ---------------- Série des 7 jours : incidents de sécurité
  const serie = jours.map((d) => {
    const lignes = [
      ...accidents.filter((e) => jourDe(tsMs(e.ts)) === d).map(ligneAcc),
      ...securite.filter((s) => s.date === d).map((s) => ({ s, p: points(s.reponses || {}) })).filter((x) => x.p.graves.length).map(({ s, p }) => ({ titre: s.nom, site: s.site || "", sous: `Point grave : ${p.graves.map((g) => g.libelle || g).join(", ")}`, alerte: true, lien: { sorte: "controles", id: s.site || "tout" } })),
      ...rapports.filter((r) => r.date === d).flatMap((r) => (r.controles || []).filter((c) => !c.annule && alerteControle(c) === "urgent").map((c) => ligneControle({ ...c, site: r.site }))),
      ...comportements.filter((e) => jourDe(e.at) === d && e.comportement && ["risque", "danger"].includes(e.comportement.appreciation)).map(ligneComp),
    ];
    return { date: d, lignes };
  });

  // ---------------- Par site
  const sitesConnus = [...new Set([...vehicules.map((v) => v.site), ...fichesJour.map((f) => f.site), ...secuJour.map((s) => s.site), ...accJour.map((e) => e.site), ...sitesRapports].filter(Boolean))];
  const sites = sitesConnus.map((site) => {
    const v = vehicules.filter((x) => memeSite(x.site, site));
    const insp = v.filter((x) => x.inspection).length;
    const urg = ["refus_attente", "bloques", "points_graves", "alcool", "accidents", "rapports_retard"].reduce((s, k) => s + ind[k].lignes.filter((l) => memeSite(l.site, site)).length, 0);
    const r = rapportsJour.find((x) => memeSite(x.site, site));
    return {
      site, vehicules: v.length, inspectes: insp, pct: v.length ? Math.round((insp / v.length) * 1000) / 10 : null,
      refus: ind.refuses.lignes.filter((l) => memeSite(l.site, site)).length, urgences: urg,
      rapport: r ? r.statut : sitesRapports.includes(site) ? "non_commence" : null,
    };
  }).sort((a, b) => (b.urgences - a.urgences) || ((a.pct ?? 101) - (b.pct ?? 101)) || a.site.localeCompare(b.site));

  const total = vehicules.length;
  const inspectes = vehicules.filter((v) => v.inspection).length;
  const pct = total ? Math.round((inspectes / total) * 1000) / 10 : null;
  const urgences = ["refus_attente", "bloques", "points_graves", "alcool", "accidents", "danger", "rapports_retard"].reduce((s, k) => s + ind[k].valeur, 0);
  const graves = ind.alcool.valeur + ind.accidents.valeur + compJour.filter((e) => e.comportement.appreciation === "danger").length;
  const etat = etatHse(pct, urgences, graves);
  const aRetenir = [];
  if (ind.a_inspecter.valeur) aRetenir.push(`${pl(ind.a_inspecter.valeur, "véhicule n'a", "véhicules n'ont")} pas de fiche d'inspection.`);
  if (ind.refus_attente.valeur) aRetenir.push(`${pl(ind.refus_attente.valeur, "refus attend", "refus attendent")} la décision de la Direction.`);
  if (ind.points_graves.valeur) aRetenir.push(`${pl(ind.points_graves.valeur, "chauffeur a signalé", "chauffeurs ont signalé")} un point grave avant le départ.`);
  if (ind.alcool.valeur) aRetenir.push(`${pl(ind.alcool.valeur, "contrôle d'alcool positif ou refusé", "contrôles d'alcool positifs ou refusés")}.`);
  if (ind.accidents.valeur) aRetenir.push(`${pl(ind.accidents.valeur, "accident ou incident", "accidents ou incidents")} déclaré(s).`);
  if (ind.epi_signales.valeur) aRetenir.push(`${pl(ind.epi_signales.valeur, "ÉPI manquant signalé", "ÉPI manquants signalés")}, pas encore remis.`);
  if (ind.ruptures.valeur) aRetenir.push(`${pl(ind.ruptures.valeur, "article ÉPI est", "articles ÉPI sont")} au seuil d'alerte.`);
  if (!aRetenir.length) aRetenir.push("Rien de particulier à signaler.");
  return {
    date, genereLe: maintenant, direct: date === aujourdhui,
    totaux: { vehicules: total, inspectes, pct, urgences, graves, controlesDepart: ind.controles_depart.valeur, controlesHse: ind.controles_hse.valeur, accidents7j: serie.reduce((s, j) => s + j.lignes.filter((l) => l.lien?.sorte === "ticket").length, 0) },
    etat, ...phraseHse({ inspectes, total, urgences, date, aujourdhui, direct: date === aujourdhui }),
    indicateurs: ind, serie, sites, aRetenir,
  };
}

/** Lignes de l'export (Excel) */
export function lignesExportHse(t) {
  const l = [["Rubrique", "Indicateur", "Nombre", "Élément", "Site", "Détail", "Valeur"]];
  for (const x of Object.values(t?.indicateurs || {})) {
    if (!x.lignes.length) l.push([SECTIONS_HSE[x.section], x.libelle, 0, "", "", "", ""]);
    for (const y of x.lignes) l.push([SECTIONS_HSE[x.section], x.libelle, x.valeur, y.titre, y.site || "", y.sous || "", y.valeur || ""]);
  }
  return l;
}
export const cleVehicule = cleVehiculeHse;

/**
 * Rapport HSE du jour pour le PDF et WhatsApp (22/12/2026) : en-tête (site, date, phrase), puis une rubrique par partie,
 * chaque indicateur avec son nombre et ses éléments.
 */
export function lignesRapportHse(t, { site = "", date = "", phrase = "", sous = "" } = {}) {
  const l = [[`Tableau de bord HSE — ${site || "tous les sites"}`], [[String(date).split("-").reverse().join("/"), phrase, sous].filter(Boolean).join(" · ")], []];
  const parSection = {};
  for (const x of Object.values(t?.indicateurs || {})) (parSection[x.section] ||= []).push(x);
  let premier = true;
  for (const [cle, titre] of Object.entries(SECTIONS_HSE)) {
    const xs = parSection[cle];
    if (!xs?.length) continue;
    if (!premier) l.push([]);
    premier = false;
    l.push([titre]);
    for (const x of xs) {
      l.push([x.libelle, x.lignes.length]);
      for (const y of x.lignes) l.push(["", [y.titre, y.site, y.sous, y.valeur].filter((v) => v !== "" && v != null).join(" · ")]);
    }
  }
  return l;
}
