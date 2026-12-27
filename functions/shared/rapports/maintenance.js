// =============================================================
// Rapport d'activité de la Maintenance (Mme SOULAMA, 19/12/2026 : « pareil pour Boris et Loïc, un rapport d'activité basé
// sur la maintenance » ; indicateurs proposés et validés : « tout est parfait »). Logique pure, sans Firebase.
// Deux rapports par jour : 7 h (urgences du jour et bilan d'hier) et 19 h (point du jour). L'état (pannes ouvertes,
// immobilisations, pièces en attente…) est celui du moment du rapport ; les flux (pannes déclarées, clôturées, coûts)
// sont ceux de la journée du rapport (hier à 7 h, aujourd'hui à 19 h).
// Chaque indicateur porte ses lignes (une ligne = un ticket, un camion, une demande…) : le chiffre affiché est le nombre
// de lignes, sauf les indicateurs chiffrés (disponibilité, durée moyenne, coûts). Les lignes portent leur site : l'écran
// filtre par site sans autre calcul.
// =============================================================
import { estOuverte as panneOuverte } from "../maintenance/reparation.js";
import { intervenantsDe } from "../maintenance/cycle.js";
import { texteIntervention } from "../maintenance/intervention.js";
import { estRoulante, jourRoulante, delaiDepasse, DELAI_ROULANTE_JOURS } from "../maintenance/panne-roulante.js";
import { estIndisponible, statutPhotos, diagnosticComplet, ETATS } from "../maintenance/etats.js";
import { msDe, numeroTicket } from "../maintenance/tickets.js";
import { ETAPES, ecartsOuverts, libelleMateriel, totalDemande, estPrestation } from "../maintenance/pieces.js";
import { coutsPieces } from "../maintenance/stock-pose.js";
import { statutSite } from "../maintenance/relances.js";
import { siteActuel } from "../sites.js";
import echeancesInitiales from "../flotte/echeances-initiales.json" with { type: "json" };

export const MOMENTS_MAINTENANCE = {
  matin: { heure: 7, nom: "Urgences du jour et bilan d'hier", court: "7 h" },
  soir: { heure: 19, nom: "Point du jour", court: "19 h" },
};
export const momentMaintenance = (heure) => (heure === 7 ? "matin" : heure === 19 ? "soir" : null);
const ajouterJours = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Journée couverte par les flux : hier pour le rapport de 7 h, aujourd'hui pour celui de 19 h */
export const dateMaintenance = (moment, aujourdhui) => (moment === "matin" ? ajouterJours(aujourdhui, -1) : aujourdhui);
export const idRapportMaintenance = (date, moment) => `${date}_${moment}`;
export function titreRapportMaintenance({ date, moment }) {
  const j = String(date || "").split("-").reverse().join("/");
  return moment === "matin" ? `7 h — urgences et bilan du ${j}` : `19 h — point du ${j}`;
}

export { accesRapportMaintenance, voitRapportMaintenance } from "./acces-maintenance.js";
export const MESSAGE_RAPPORT_MAINTENANCE_RESERVE = "Le rapport de la Maintenance est réservé au chef du service Maintenance, au responsable de la Maintenance et à la Direction.";

export const SECTIONS_MAINTENANCE = [
  { cle: "urgences", titre: "Urgences", sous: "À traiter tout de suite", couleur: "#C00000" },
  { cle: "disponibilite", titre: "Disponibilité de la flotte", sous: "Camions disponibles, pannes du jour", couleur: "#2F75B5" },
  { cle: "pieces", titre: "Pièces et achats", sous: "Ce qui bloque les réparations", couleur: "#ED7D31" },
  { cle: "preventif", titre: "Maintenance préventive", sous: "Vidanges, pneus", couleur: "#7030A0" },
  { cle: "administratif", titre: "Administratif", sous: "Papiers des engins : VT, assurance, carte de transport", couleur: "#1F4E79" },
  { cle: "discipline", titre: "Discipline de l'équipe", sous: "Saisies, photos, diagnostics", couleur: "#548235" },
  { cle: "couts", titre: "Coûts", sous: "Pièces payées", couleur: "#375623" },
];

const JOUR = 86400000;
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fr = (d) => String(d || "").split("-").reverse().join("/");
const jourDe = (ms) => new Date(Number(ms)).toISOString().slice(0, 10);
const joursDepuis = (ms, maintenant) => (ms ? Math.max(0, Math.floor((maintenant - ms) / JOUR)) : null);
const site = (s) => siteActuel(s) || s || "";
const formatF = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const lienTicket = (e) => ({ sorte: "ticket", id: e.id || null });
const lienEngin = (immat) => ({ sorte: "engin", id: String(immat || "") });
/** v535 : une ligne qui dit « en panne » ouvre la fiche de la panne (id = camion ; entree = la saisie si elle est connue) */
const lienPanne = (immat, entree = null, x = null) => ({ sorte: "panne", id: String(immat || ""), entree: entree || null,
  ...(x ? { info: { site: x.site || "", cause: x.cause || "", depuis: x.depuis || "", jours: x.jours || null, chauffeur: x.chauffeur || "",
    source: (x.sources || []).includes("pointage") && !(x.sources || []).includes("maintenance") ? "Pointage du chauffeur" : x.preuve ? `Maintenance (vu au travail : ${x.preuve})` : "Maintenance" } } : {}) });
const lienDemande = (d) => ({ sorte: "demande", id: d.id || null });
const pluriel = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;

/** Lignes des tickets ouverts (panne, accident) */
function ligneTicket(e, maintenant, extra = "") {
  const j = joursDepuis(msDe(e.ts), maintenant);
  return {
    cle: e.id, titre: `${numeroTicket(e)} · ${String(e.camion || "Sans engin").toUpperCase()}`, site: site(e.site),
    sous: [e.description, extra, e.chauffeur_nom ? `chauffeur ${e.chauffeur_nom}` : "", texteIntervention(e).texte].filter(Boolean).join(" · "),
    valeur: j != null ? `J${j + 1}` : undefined, lien: lienTicket(e),
  };
}

/** Date depuis laquelle une demande d'achat attend à son étape : dernier visa, sinon soumission */
const attendDepuis = (d) => Math.max(0, ...(d.visas || []).filter((v) => v.version === (d.version || 1)).map((v) => Number(v.at) || 0), Number(d.soumiseLe) || 0, Number(d.creeLe) || 0);

/**
 * Échéances des papiers (visite technique, assurance, carte de transport) : saisie « document » la plus récente, sinon
 * fiche de départ. Expirées ou à 30 jours.
 */
export function echeancesBrutes({ registre = [], entries = [], deposes = [], aujourdhui, jours = 30, sites = new Map(), manquants = false }) {
  const DOCS = [["vt", "Visite technique", "vt_expiration"], ["assurance", "Assurance", "assurance_echeance"], ["carte_transport", "Carte de transport", "carte_transport_echeance"]];
  const limite = ajouterJours(aujourdhui, jours);
  const res = [];
  for (const e of registre) {
    if (e.retire) continue;
    const cles = new Set([e.id, ...(e.alias || [])].map(cle));
    const fiche = Object.entries(echeancesInitiales.fiches || {}).find(([k]) => cles.has(cle(k)))?.[1] || {};
    for (const [id, nom, champ] of DOCS) {
      const saisies = [
        ...entries.filter((x) => x.type === "document_admin" && x.doc_type === id && x.date_expiration && cles.has(cle(x.camion))).map((x) => ({ date: x.date_expiration, at: msDe(x.ts) || 0 })),
        ...deposes.filter((x) => !x.retire && x.dossier === id && x.echeance && cles.has(cle(x.engin))).map((x) => ({ date: x.echeance, at: Number(x.at) || 0 })),
      ].sort((a, b) => b.at - a.at);
      const date = saisies[0]?.date || fiche[champ] || null;
      // v583 : planification administrative, un papier sans aucune date enregistrée est à compléter
      if (!date) { if (manquants) res.push({ engin: e.id, site: site(sites.get(cle(e.id))?.site), doc: id, nom, date: null, j: null, expire: false, manque: true, source: null }); continue; }
      if (date > limite) continue;
      const j = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / JOUR);
      res.push({ engin: e.id, site: site(sites.get(cle(e.id))?.site), doc: id, nom, date, j, expire: date < aujourdhui, source: saisies.length ? "saisie" : "fiche" });
    }
  }
  return res;
}

/** Échéances des papiers en lignes de rapport */
export function echeancesPapiers(args) {
  return echeancesBrutes(args).map((x) => ({ cle: `${x.engin}-${x.doc}`, titre: `${x.engin} · ${x.nom}`, site: x.site,
    sous: x.expire ? `Expirée le ${fr(x.date)}` : `Expire le ${fr(x.date)}`, valeur: x.expire ? `−${-x.j} j` : `${x.j} j`, alerte: x.expire, lien: lienEngin(x.engin) }))
    .sort((a, b) => (b.alerte - a.alerte) || String(a.sous).localeCompare(String(b.sous)));
}

/**
 * Rapport de la Maintenance.
 * @param entries     saisies de la Maintenance (pannes, accidents, réparations, vidanges, documents, pièces changées…)
 * @param parc        mnt_parc (état de chaque matériel)
 * @param flotte      flotte intégrale [{ cle, id, site }] (registre en service hors attelages)
 * @param registre    registre du parc (pour les papiers)
 * @param immo        { liste, aVerifier } de lireAnalyseImmobilisations
 * @param reparations mnt_reparations récentes ; blocages hse_blocages actifs ; demandes mnt_demandes ; stock ; pneus ;
 *                    lots lots_pneus ; alertesAchat mnt_alertes_reachat ; plan planification ; activites mnt_activite
 */
export function rapportMaintenance({
  date, moment, maintenant = Date.now(), aujourdhui = jourDe(maintenant),
  entries = [], parc = [], flotte = [], registre = [], immo = { liste: [], aVerifier: [] }, reparations = [], blocages = [],
  demandes = [], stock = [], pneus = [], lots = [], alertesAchat = [], plan = [], activites = [], deposes = [],
}) {
  const de = Date.parse(`${date}T00:00:00Z`); const a = Date.parse(`${date}T23:59:59.999Z`);
  const sitesParc = new Map(parc.map((m) => [m.cle || cle(m.immat), m]));
  const tickets = entries.filter((e) => ["panne", "accident"].includes(e.type) && !e.doublon_de);
  const ouverts = tickets.filter(panneOuverte);
  const ind = {};
  const mettre = (k, section, libelle, lignes, opts = {}) => { ind[k] = { cle: k, section, libelle, lignes, ...opts }; };

  // ---------- 1. Urgences
  mettre("sans_affectation", "urgences", "Pannes sans maintenancier affecté",
    ouverts.filter((e) => !intervenantsDe(e).length).sort((x, y) => (msDe(x.ts) || 0) - (msDe(y.ts) || 0)).map((e) => ligneTicket(e, maintenant)), { alerte: true });
  mettre("immo_48h", "urgences", "Immobilisés depuis plus de 48 h",
    (immo.liste || []).filter((x) => (x.jours || 0) >= 3).map((x) => ({ cle: cle(x.immat), titre: x.immat, site: site(x.site),
      sous: [x.cause, x.sources?.includes("pointage") && !x.sources?.includes("maintenance") ? "vu au pointage" : "", x.chauffeur ? `chauffeur ${x.chauffeur}` : "", x.maintenancier || ""].filter(Boolean).join(" · "),
      valeur: `${x.jours} j`, lien: lienPanne(x.immat, x.panne, x) })), { alerte: true });
  mettre("contestees", "urgences", "Réparations contestées",
    reparations.filter((r) => r.statut === "contestee").map((r) => ({ cle: r.id, titre: r.immat, site: site(r.site),
      sous: [r.chauffeur?.reponse === "non" ? `chauffeur : ${r.chauffeur.motif || "pas réparé"}` : "", r.superviseur?.reponse === "non" ? `superviseur : ${r.superviseur.motif || "pas réparé"}` : "", r.par?.nom ? `déclaré réparé par ${r.par.nom}` : ""].filter(Boolean).join(" · "),
      lien: lienPanne(r.immat, r.entreeId) })), { alerte: true });
  const roulantes = entries.filter(estRoulante).map((e) => ({ e, j: jourRoulante(e, maintenant) }));
  mettre("roulantes", "urgences", `Roulent avec une panne (délai ${DELAI_ROULANTE_JOURS} j)`,
    roulantes.sort((x, y) => y.j - x.j).map(({ e, j }) => ({ ...ligneTicket(e, maintenant), valeur: `J${j}/${DELAI_ROULANTE_JOURS}`, alerte: delaiDepasse(e, maintenant) })), { alerte: true });
  mettre("hse_refus", "urgences", "Bloqués par l'inspection HSE",
    blocages.filter((b) => b.actif !== false).map((b) => ({ cle: b.cle, titre: b.immat || b.cle, site: site(b.site), sous: b.motif || "Refus confirmé par la Direction",
      valeur: b.depuis ? `${joursDepuis(b.depuis, maintenant) + 1} j` : undefined, lien: lienEngin(b.immat || b.cle) })), { alerte: true });
  mettre("a_mettre_a_jour", "urgences", "En panne à la Maintenance mais au travail",
    (immo.aVerifier || []).map((x) => ({ cle: cle(x.immat), titre: x.immat, site: site(x.site),
      sous: `${x.cause || "En panne"} depuis le ${fr(x.depuis)} · au travail le ${fr(x.dernierTravail)}${x.preuve ? ` (${x.preuve})` : ""}`, lien: lienPanne(x.immat, x.panne, x) })), { alerte: true });

  // ---------- 2. Disponibilité
  const immoCles = new Set((immo.liste || []).map((x) => cle(x.immat)));
  const flotteSites = flotte.map((f) => ({ ...f, site: site(f.site) }));
  const indispo = flotteSites.filter((f) => immoCles.has(f.cle) || immoCles.has(cle(f.id || f.nom)) || (f.alias || []).some((x) => immoCles.has(cle(x))));
  const dispo = flotteSites.length - indispo.length;
  mettre("disponibilite", "disponibilite", "Camions et engins disponibles",
    (immo.liste || []).map((x) => ({ cle: cle(x.immat), titre: x.immat, site: site(x.site), sous: `Indisponible · ${x.cause}${x.maintenancier ? ` · ${x.maintenancier}` : ""}`, valeur: `${x.jours} j`, lien: lienPanne(x.immat, x.panne, x) })),
    { valeur: flotteSites.length ? `${dispo} / ${flotteSites.length}` : "—", pct: flotteSites.length ? Math.round((dispo / flotteSites.length) * 1000) / 10 : null,
      parSite: Object.fromEntries([...new Set(flotteSites.map((f) => f.site))].map((s) => {
        const t = flotteSites.filter((f) => f.site === s).length; const i = indispo.filter((f) => f.site === s).length;
        return [s, { total: t, dispo: t - i }];
      })), note: "Les lignes sont les camions et engins indisponibles." });
  mettre("ouvertes", "disponibilite", "Pannes ouvertes",
    ouverts.slice().sort((x, y) => (msDe(x.ts) || 0) - (msDe(y.ts) || 0)).map((e) => ligneTicket(e, maintenant)));
  mettre("declarees", "disponibilite", moment === "matin" ? "Pannes déclarées hier" : "Pannes déclarées aujourd'hui",
    tickets.filter((e) => { const t = msDe(e.ts); return t && t >= de && t <= a; }).map((e) => ligneTicket(e, maintenant, e.statut === "termine" ? "déjà clôturée" : "")));
  // Pannes reprises du groupe WhatsApp sans suite connue : ni clôture du jour, ni durée de réparation
  const clotures = tickets.filter((e) => { const t = msDe(e.closed_at); return t && !e.cloture_inconnue && t >= de && t <= a; });
  mettre("cloturees", "disponibilite", moment === "matin" ? "Pannes clôturées hier" : "Pannes clôturées aujourd'hui",
    clotures.map((e) => ({ ...ligneTicket(e, maintenant, e.resolution_note || ""), valeur: `${Math.round((msDe(e.closed_at) - msDe(e.ts)) / 3600000)} h` })));
  const recentes = tickets.filter((e) => { const t = msDe(e.closed_at); return t && !e.cloture_inconnue && t > maintenant - 30 * JOUR && msDe(e.ts); });
  const durees = recentes.map((e) => (msDe(e.closed_at) - msDe(e.ts)) / 3600000).filter((h) => h >= 0);
  const mttr = durees.length ? durees.reduce((s, h) => s + h, 0) / durees.length : null;
  mettre("mttr", "disponibilite", "Durée moyenne de réparation (30 jours)",
    recentes.map((e) => ({ ...ligneTicket(e, maintenant), valeur: `${Math.round((msDe(e.closed_at) - msDe(e.ts)) / 3600000)} h` })).sort((x, y) => parseInt(y.valeur) - parseInt(x.valeur)),
    { valeur: mttr == null ? "—" : mttr >= 48 ? `${Math.round((mttr / 24) * 10) / 10} j`.replace(".", ",") : `${Math.round(mttr)} h`, note: `${pluriel(durees.length, "panne clôturée")} sur 30 jours.` });
  const repet = new Map();
  for (const e of tickets) {
    const t = msDe(e.ts);
    if (!t || t < maintenant - 30 * JOUR || !e.camion) continue;
    const k = cle(e.camion);
    if (!repet.has(k)) repet.set(k, { immat: String(e.camion).toUpperCase(), site: site(e.site), n: 0, descr: [] });
    const r = repet.get(k); r.n++; if (e.description) r.descr.push(e.description);
  }
  mettre("repetitives", "disponibilite", "Pannes à répétition (3 ou plus en 30 jours)",
    [...repet.values()].filter((r) => r.n >= 3).sort((x, y) => y.n - x.n).map((r) => ({ cle: cle(r.immat), titre: r.immat, site: r.site, sous: r.descr.slice(0, 3).join(" · "), valeur: `${r.n} pannes`, alerte: true, lien: lienEngin(r.immat) })));

  // ---------- 3. Pièces et achats
  const ouvertesD = demandes.filter((d) => !["refusee", "annulee", "cloturee", "brouillon"].includes(d.statut));
  const ligneDemande = (d, sous = "") => {
    const j = joursDepuis(attendDepuis(d), maintenant);
    return { cle: d.id, titre: `${d.id} · ${libelleMateriel(d)}`, site: site(d.site), sous: [sous, `${(d.lignes || []).length} ligne(s) · ${formatF(totalDemande(d))}`, d.urgence && d.urgence !== "normale" ? "URGENT" : ""].filter(Boolean).join(" · "),
      valeur: j != null ? `${j} j` : undefined, alerte: (j || 0) >= 3 || (d.urgence && d.urgence !== "normale"), lien: lienDemande(d) };
  };
  const parAttente = (x, y) => attendDepuis(x) - attendDepuis(y);
  mettre("visa_technique", "pieces", "Attendent le visa de M. Boris",
    ouvertesD.filter((d) => d.statut === "a_valider" && d.etape === 2).sort(parAttente).map((d) => ligneDemande(d, d.demandeur?.nom ? `de ${d.demandeur.nom}` : "")), { alerte: true });
  mettre("bloquees_circuit", "pieces", "Bloquées plus loin (RAF, Direction, Caisse)",
    ouvertesD.filter((d) => (d.statut === "a_valider" && d.etape >= 3) || (d.statut === "approuvee" && !d.paiement)).sort(parAttente)
      .map((d) => ligneDemande(d, d.statut === "a_valider" ? `chez ${ETAPES[d.etape - 1]?.label || "?"}` : "à payer à la Caisse")));
  mettre("payees_non_recues", "pieces", "Pièces payées, pas encore reçues",
    ouvertesD.filter((d) => !estPrestation(d) && d.paiement && ["approuvee", "commandee", "en_livraison", "recue_partielle"].includes(d.statut))
      .sort((x, y) => (x.paiement?.at || 0) - (y.paiement?.at || 0))
      .map((d) => ({ ...ligneDemande(d, `payée le ${fr(jourDe(d.paiement.at))}`), valeur: `${joursDepuis(d.paiement.at, maintenant)} j` })));
  mettre("recues_non_posees", "pieces", "Pièces reçues, pas encore posées",
    ouvertesD.filter((d) => !estPrestation(d) && d.statut === "recue")
      .map((d) => ({ ...ligneDemande(d, d.recueLe ? `reçue le ${fr(jourDe(d.recueLe))}` : "reçue"), valeur: d.recueLe ? `${joursDepuis(d.recueLe, maintenant)} j` : undefined })));
  mettre("attente_piece", "pieces", "Camions en attente de pièce",
    parc.filter((m) => !m.retire && m.etat === "attente_piece").map((m) => {
      const debut = Number(m.episode?.debut || m.depuis) || null;
      return { cle: m.cle, titre: m.immat || m.cle, site: site(m.site), sous: m.motif || ETATS.attente_piece.nom, valeur: debut ? `${joursDepuis(debut, maintenant) + 1} j` : undefined, lien: lienPanne(m.immat || m.cle, m.panneActive) };
    }), { alerte: true });
  mettre("ecarts", "pieces", "Écarts de réception à traiter",
    demandes.flatMap((d) => ecartsOuverts(d).map((x, i) => ({ cle: `${d.id}-${i}`, titre: `${d.id} · ${d.lignes?.[x.ligne]?.designation || "ligne"}`, site: site(d.site),
      sous: `${x.quantite} non conforme(s) · ${x.motif}`, lien: lienDemande(d) }))));
  mettre("ruptures", "pieces", "Articles en rupture de stock",
    stock.filter((it) => it.destination !== "Camion" && (Number(it.quantity) || 0) <= 0).map((it) => ({ cle: it.id, titre: it.name || it.nom || it.piece || "Article", site: site(it.site),
      sous: [it.reference || it.ref, it.category || it.categorie].filter(Boolean).join(" · "), lien: { sorte: "stock", id: it.id } })));
  mettre("troisieme_achat", "pieces", "Alertes de 3e achat de la même pièce",
    alertesAchat.filter((x) => x.traitee !== true).map((x) => ({ cle: x.id, titre: `${x.designation}${x.ref ? ` (${x.ref})` : ""}`, site: site(x.site),
      sous: `${x.rang}e achat${x.immat ? ` · ${x.immat}` : ""}`, alerte: true, lien: x.demande ? { sorte: "demande", id: x.demande } : null })));

  // ---------- 4. Préventif
  const lignePlan = (p) => ({ cle: p.engin?.id, titre: p.engin?.id, site: site(p.site),
    sous: p.prochaine?.statut === "retard" ? `Vidange dépassée de ${Math.abs(Math.round(p.prochaine.reste || 0)).toLocaleString("fr-FR")} ${p.unite}` : `Vidange prévue le ${fr(p.prochaine?.datePrevue)}`,
    valeur: p.prochaine?.statut === "retard" ? "En retard" : `${p.prochaine?.joursRestants} j`, alerte: p.prochaine?.statut === "retard", lien: lienEngin(p.engin?.id) });
  mettre("vidanges_retard", "preventif", "Vidanges en retard", plan.filter((p) => p.statut === "retard").map(lignePlan), { alerte: true });
  mettre("vidanges_semaine", "preventif", "Vidanges dans les 7 jours", plan.filter((p) => p.statut === "semaine").map(lignePlan));
  mettre("papiers", "administratif", "Papiers expirés ou à 30 jours (VT, assurance, carte de transport)",
    echeancesPapiers({ registre, entries, deposes, aujourdhui, sites: sitesParc }));
  mettre("pneus_uses", "preventif", "Pneus de moins de 3 mm",
    pneus.filter((t) => t.location === "CAMION" && t.sculpture != null && Number(t.sculpture) < 3).map((t) => ({ cle: t.serial || t.id, titre: `${String(t.immat || "").toUpperCase()} · ${t.position || ""}`,
      site: site(sitesParc.get(cle(t.immat))?.site), sous: `n° ${t.serial || "?"}`, valeur: `${t.sculpture} mm`, alerte: true, lien: lienEngin(t.immat) })));
  mettre("lots_sans_series", "preventif", "Lots de pneus sans numéros de série",
    lots.filter((l) => l.statut === "series_a_completer").map((l) => ({ cle: l.id, titre: l.id, site: site(l.site), sous: [l.fournisseur, l.dimension].filter(Boolean).join(" · "),
      valeur: `${l.reste ?? (l.qte - (l.identifies || 0))} / ${l.qte}`, lien: { sorte: "lot", id: l.id } })));

  // ---------- 5. Discipline
  const sitesSuivis = [...new Set(parc.filter((m) => !m.retire && m.site).map((m) => site(m.site)))].filter((s) => s && s !== "Hors site").sort((x, y) => x.localeCompare(y, "fr"));
  mettre("sites_silencieux", "discipline", moment === "matin" ? "Sites sans saisie Maintenance hier" : "Sites sans saisie Maintenance aujourd'hui",
    sitesSuivis.filter((s) => statutSite(s, date, activites.map((x) => ({ ...x, site: site(x.site) }))).statut === "aucune")
      .map((s) => ({ cle: s, titre: s, site: s, sous: "Ni information ni « RAS »", lien: { sorte: "site", id: s } })));
  mettre("photos", "discipline", "Pannes sans photo depuis plus de 7 jours",
    tickets.filter((e) => statutPhotos(e, maintenant) === "rouge").map((e) => ligneTicket(e, maintenant)));
  mettre("diagnostics", "discipline", "Diagnostics à compléter",
    ouverts.filter((e) => e.type === "panne" && !diagnosticComplet(e)).map((e) => ligneTicket(e, maintenant)));
  mettre("a_confirmer", "discipline", "Réparations pas encore confirmées",
    reparations.filter((r) => r.statut === "a_confirmer").map((r) => ({ cle: r.id, titre: r.immat, site: site(r.site),
      sous: `déclarée réparée${r.par?.nom ? ` par ${r.par.nom}` : ""} · superviseur : ${r.superviseur?.reponse ? "a répondu" : "en attente"} · chauffeur : ${r.chauffeur?.reponse ? "a répondu" : "en attente"}`,
      valeur: r.at ? `${joursDepuis(r.at, maintenant)} j` : undefined, lien: lienEngin(r.immat) })));

  // ---------- 6. Coûts (pièces payées : demandes d'achat de la Maintenance + sorties du stock)
  const debutMois = Date.parse(`${date.slice(0, 7)}-01T00:00:00Z`);
  const cJour = coutsPieces(demandes, entries, { du: de, au: a });
  const cMois = coutsPieces(demandes, entries, { du: debutMois, au: a });
  const sitesMat = (k) => site(sitesParc.get(cle(k))?.site);
  const lignesCout = (c) => c.parMateriel.map((x) => ({ cle: x.cle, titre: String(x.cle || "Sans engin").toUpperCase(), site: sitesMat(x.cle), valeur: formatF(x.montant), lien: lienEngin(x.cle) }));
  mettre("cout_jour", "couts", moment === "matin" ? "Dépenses de pièces d'hier" : "Dépenses de pièces du jour", lignesCout(cJour),
    { valeur: formatF(cJour.total), montant: cJour.total, note: `Pannes ${formatF(cJour.parCategorie.panne)} · entretien ${formatF(cJour.parCategorie.entretien)} · autres ${formatF(cJour.parCategorie.autre)}` });
  mettre("cout_mois", "couts", "Dépenses de pièces du mois", lignesCout(cMois),
    { valeur: formatF(cMois.total), montant: cMois.total, note: `Pannes ${formatF(cMois.parCategorie.panne)} · entretien ${formatF(cMois.parCategorie.entretien)} · autres ${formatF(cMois.parCategorie.autre)}`, parCategorie: cMois.parCategorie });
  mettre("top_couts", "couts", "Les 5 camions qui ont coûté le plus ce mois", lignesCout(cMois).slice(0, 5));

  // Graphique : pannes déclarées sur les 7 jours qui finissent à la date du rapport
  const serie = [];
  for (let i = 6; i >= 0; i--) {
    const d = ajouterJours(date, -i); const d0 = Date.parse(`${d}T00:00:00Z`); const d1 = d0 + JOUR - 1;
    serie.push({ date: d, lignes: tickets.filter((e) => { const t = msDe(e.ts); return t && t >= d0 && t <= d1; }).map((e) => ligneTicket(e, maintenant, e.statut === "termine" ? "déjà clôturée" : "")) });
  }

  // Le chiffre d'un indicateur = nombre de lignes (sauf indicateurs chiffrés)
  for (const x of Object.values(ind)) if (x.valeur == null) x.valeur = String(x.lignes.length);
  const urgences = Object.values(ind).filter((x) => x.section === "urgences").reduce((s, x) => s + x.lignes.length, 0);
  const r = {
    date, moment, aujourdhui, genereLe: maintenant, titre: titreRapportMaintenance({ date, moment }),
    indicateurs: ind, serie, totaux: {
      urgences, flotte: flotteSites.length, disponibles: dispo, pctDispo: ind.disponibilite.pct, ouverts: ouverts.length,
      declarees: ind.declarees.lignes.length, cloturees: ind.cloturees.lignes.length, visaTechnique: ind.visa_technique.lignes.length,
      coutJour: cJour.total, coutMois: cMois.total, mttrHeures: mttr == null ? null : Math.round(mttr),
    },
  };
  r.points = pointsMaintenance(r);
  return r;
}

/** Les points à retenir, du plus urgent au moins urgent */
export function pointsMaintenance(r) {
  const i = r.indicateurs; const t = r.totaux; const p = [];
  const n = (k) => i[k]?.lignes?.length || 0;
  if (!t.urgences) p.push("Aucune urgence en ce moment.");
  if (n("sans_affectation")) p.push(`${pluriel(n("sans_affectation"), "panne")} sans maintenancier affecté : à affecter tout de suite.`);
  if (n("immo_48h")) p.push(`${pluriel(n("immo_48h"), "camion immobilisé", "camions immobilisés")} depuis plus de 48 h (le plus ancien : ${i.immo_48h.lignes[0].titre}, ${i.immo_48h.lignes[0].valeur}).`);
  if (n("contestees")) p.push(`${pluriel(n("contestees"), "réparation contestée", "réparations contestées")} par le chauffeur ou le superviseur.`);
  if (n("a_mettre_a_jour")) p.push(`${n("a_mettre_a_jour")} état(s) de la Maintenance à corriger : camion en panne pointé au travail.`);
  if (t.flotte) p.push(`${t.disponibles} camions et engins disponibles sur ${t.flotte} (${String(t.pctDispo ?? 0).replace(".", ",")} %).`);
  p.push(`${pluriel(t.declarees, "panne déclarée", "pannes déclarées")}, ${pluriel(t.cloturees, "clôturée")} ${r.moment === "matin" ? "hier" : "aujourd'hui"} ; ${pluriel(t.ouverts, "panne ouverte", "pannes ouvertes")} en tout.`);
  if (n("visa_technique")) p.push(`${pluriel(n("visa_technique"), "demande d'achat attend", "demandes d'achat attendent")} le visa de M. Boris (la plus ancienne : ${i.visa_technique.lignes[0].valeur}).`);
  if (n("attente_piece")) p.push(`${pluriel(n("attente_piece"), "camion")} en attente de pièce.`);
  if (n("payees_non_recues")) p.push(`${pluriel(n("payees_non_recues"), "commande payée", "commandes payées")} pas encore reçue(s).`);
  if (n("vidanges_retard")) p.push(`${pluriel(n("vidanges_retard"), "vidange")} en retard.`);
  if (n("sites_silencieux")) p.push(`${pluriel(n("sites_silencieux"), "site")} sans saisie Maintenance : ${i.sites_silencieux.lignes.map((l) => l.titre).join(", ")}.`);
  p.push(`Pièces payées : ${formatF(t.coutJour)} ${r.moment === "matin" ? "hier" : "aujourd'hui"}, ${formatF(t.coutMois)} depuis le début du mois.`);
  return p;
}

/** Notification « rapport prêt » */
export function messageRapportMaintenance(r) {
  const t = r.totaux;
  return {
    titre: `🛠️ Rapport Maintenance de ${MOMENTS_MAINTENANCE[r.moment].court} prêt`,
    corps: `${t.urgences ? `${pluriel(t.urgences, "urgence")}` : "Aucune urgence"} · ${t.disponibles}/${t.flotte} disponibles · ${pluriel(t.ouverts, "panne ouverte", "pannes ouvertes")} · ${t.visaTechnique} achat(s) à viser`,
  };
}

/** Résumé pour la liste des rapports */
export const resumeRapportMaintenance = (r) => ({ id: idRapportMaintenance(r.date, r.moment), date: r.date, moment: r.moment, titre: r.titre, genereLe: r.genereLe, totaux: r.totaux });

/** Filtre d'un rapport sur un site (l'écran recalcule les chiffres à partir des lignes) */
export function indicateursDuSite(r, s) {
  if (!s) return r.indicateurs;
  const res = {};
  for (const [k, x] of Object.entries(r.indicateurs || {})) {
    const lignes = x.lignes.filter((l) => l.site === s);
    let valeur = String(lignes.length);
    if (k === "disponibilite") { const v = x.parSite?.[s]; valeur = v ? `${v.dispo} / ${v.total}` : "—"; }
    else if (["mttr", "cout_jour", "cout_mois"].includes(k)) valeur = x.valeur;
    res[k] = { ...x, lignes, valeur };
  }
  return res;
}

/** Lignes pour l'export Excel */
export function lignesExportMaintenance(r) {
  const out = [[`Rapport Maintenance — ${r.titre}`], []];
  for (const s of SECTIONS_MAINTENANCE) {
    out.push([s.titre.toUpperCase()]);
    for (const x of Object.values(r.indicateurs).filter((y) => y.section === s.cle)) {
      out.push([x.libelle, x.valeur]);
      for (const l of x.lignes) out.push(["", l.titre, l.site || "", l.sous || "", l.valeur || ""]);
    }
    out.push([]);
  }
  return out;
}

// ---------------------------------------------------------------- Rapport du mois
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const titreMoisMaintenance = (mois) => { const [a, m] = String(mois).split("-").map(Number); return `${MOIS_FR[m - 1] || "?"} ${a}`; };
/** Jours du mois jusqu'à aujourd'hui (compris) */
export function joursAttendusMaintenance(mois, aujourdhui) {
  const [a, m] = String(mois).split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const res = [];
  for (let j = 1; j <= n; j++) { const d = `${mois}-${String(j).padStart(2, "0")}`; if (d <= aujourdhui) res.push(d); }
  return res;
}
/**
 * Un rapport par jour : le bilan de 7 h du lendemain (journée entière), sinon le point de 19 h, sinon un rattrapage.
 * Un rapport « rattrapé » (calculé après coup) a des flux justes (pannes déclarées, clôturées, coûts) mais pas d'état du
 * jour (disponibilité, pannes ouvertes) : il n'entre pas dans les moyennes de disponibilité.
 */
export function rapportsMaintenanceParJour(rapports = []) {
  const par = new Map();
  const rang = (r) => (r.rattrape ? 0 : r.moment === "soir" ? 1 : 2);
  for (const r of rapports) { const p = par.get(r.date); if (!p || rang(r) > rang(p)) par.set(r.date, r); }
  return par;
}
export function rapportMensuelMaintenance({ mois, rapports = [], aujourdhui }) {
  const attendus = joursAttendusMaintenance(mois, aujourdhui);
  const par = rapportsMaintenanceParJour(rapports.filter((r) => String(r.date).startsWith(mois)));
  const jours = []; const manquants = [];
  const sites = new Map(); const engins = new Map();
  const site = (s) => { if (!sites.has(s)) sites.set(s, { site: s, declarees: 0, cloturees: 0, joursDispo: 0, sommePct: 0 }); return sites.get(s); };
  let declarees = 0; let cloturees = 0; let couts = 0; let sommePct = 0; let joursDispo = 0; let sommeUrg = 0;
  let dernier = null;
  for (const d of attendus) {
    const r = par.get(d);
    if (!r) { manquants.push(d); continue; }
    const t = r.totaux || {}; const i = r.indicateurs || {};
    declarees += t.declarees || 0; cloturees += t.cloturees || 0; couts += t.coutJour || 0;
    if (!r.rattrape && t.flotte) { sommePct += t.pctDispo || 0; joursDispo++; sommeUrg += t.urgences || 0; }
    for (const l of i.declarees?.lignes || []) {
      site(l.site || "Sans site").declarees++;
      const k = String(l.titre || "").split(" · ")[1] || "";
      if (k) { if (!engins.has(k)) engins.set(k, { immat: k, site: l.site, pannes: 0, lien: { sorte: "engin", id: k } }); engins.get(k).pannes++; }
    }
    for (const l of i.cloturees?.lignes || []) site(l.site || "Sans site").cloturees++;
    if (!r.rattrape) for (const [s, v] of Object.entries(i.disponibilite?.parSite || {})) { if (!v.total) continue; const x = site(s); x.joursDispo++; x.sommePct += (v.dispo / v.total) * 100; }
    jours.push({ date: d, moment: r.moment, rattrape: !!r.rattrape, disponibles: t.disponibles, flotte: t.flotte, pctDispo: r.rattrape ? null : t.pctDispo,
      declarees: t.declarees || 0, cloturees: t.cloturees || 0, ouverts: r.rattrape ? null : t.ouverts, urgences: r.rattrape ? null : t.urgences, coutJour: t.coutJour || 0 });
    if (!dernier || !r.rattrape) dernier = r;
  }
  const arr = (x) => Math.round(x * 10) / 10;
  const totaux = {
    jours: jours.length, joursDuMois: attendus.length, declarees, cloturees, couts: Math.round(couts),
    pctDispoMoyen: joursDispo ? arr(sommePct / joursDispo) : null, urgencesMoyennes: joursDispo ? arr(sommeUrg / joursDispo) : null,
    declareesParJour: jours.length ? arr(declarees / jours.length) : 0, mttrHeures: dernier?.totaux?.mttrHeures ?? null,
    ouverts: dernier?.totaux?.ouverts ?? null, coutMois: dernier?.date?.startsWith(mois) ? dernier.totaux?.coutMois ?? Math.round(couts) : Math.round(couts),
    parCategorie: dernier?.indicateurs?.cout_mois?.parCategorie || null,
  };
  const r = {
    mois, titre: titreMoisMaintenance(mois), aujourdhui, manquants, totaux, jours,
    sites: [...sites.values()].map((s) => ({ site: s.site, declarees: s.declarees, cloturees: s.cloturees, pctDispo: s.joursDispo ? arr(s.sommePct / s.joursDispo) : null }))
      .sort((a, b) => b.declarees - a.declarees || String(a.site).localeCompare(String(b.site), "fr")),
    engins: [...engins.values()].sort((a, b) => b.pannes - a.pannes || a.immat.localeCompare(b.immat)),
    topCouts: dernier?.indicateurs?.top_couts?.lignes || [],
  };
  r.points = pointsMoisMaintenance(r);
  return r;
}
export function pointsMoisMaintenance(r) {
  const t = r.totaux; const p = [];
  if (!t.jours) return ["Aucun rapport pour ce mois."];
  p.push(`${pluriel(t.declarees, "panne déclarée", "pannes déclarées")} et ${pluriel(t.cloturees, "clôturée")} sur ${pluriel(t.jours, "jour")} (${String(t.declareesParJour).replace(".", ",")} par jour).`);
  if (t.pctDispoMoyen != null) p.push(`Disponibilité moyenne de la flotte : ${String(t.pctDispoMoyen).replace(".", ",")} %.`);
  if (t.mttrHeures != null) p.push(`Durée moyenne de réparation : ${t.mttrHeures >= 48 ? `${String(Math.round((t.mttrHeures / 24) * 10) / 10).replace(".", ",")} jours` : `${t.mttrHeures} h`}.`);
  const rep = r.engins.filter((e) => e.pannes >= 3);
  if (rep.length) p.push(`${pluriel(rep.length, "camion")} avec 3 pannes ou plus ce mois : ${rep.slice(0, 5).map((e) => `${e.immat} (${e.pannes})`).join(", ")}.`);
  p.push(`Pièces payées ce mois : ${formatF(t.coutMois)}.`);
  if (r.manquants.length) p.push(`${pluriel(r.manquants.length, "jour")} sans rapport.`);
  return p;
}
export function lignesExportMoisMaintenance(r) {
  return [
    [`Rapport Maintenance du mois — ${r.titre}`], [],
    ["Jour", "Disponibles", "Flotte", "Disponibilité %", "Pannes déclarées", "Pannes clôturées", "Pannes ouvertes", "Urgences", "Pièces payées (F)"],
    ...r.jours.map((j) => [fr(j.date), j.disponibles ?? "", j.flotte ?? "", j.pctDispo ?? "", j.declarees, j.cloturees, j.ouverts ?? "", j.urgences ?? "", j.coutJour]),
    [], ["Site", "Pannes déclarées", "Pannes clôturées", "Disponibilité moyenne %"], ...r.sites.map((s) => [s.site, s.declarees, s.cloturees, s.pctDispo ?? ""]),
    [], ["Camion / engin", "Pannes du mois"], ...r.engins.map((e) => [e.immat, e.pannes]),
  ];
}
