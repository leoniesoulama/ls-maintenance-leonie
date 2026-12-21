// =============================================================
// Accueil des Opérations (maquette du 16/12/2026) : 10 indicateurs cliquables. Chaque chiffre est le nombre de lignes
// de sa liste : la même fonction calcule les deux, à partir des mêmes données, du même site et du même jour.
//   Personnel et pointages : affectés, pointés, à pointer
//   Camions et engins      : affectés, immobilisés, disponibles (affectés = immobilisés + disponibles)
//   Convois et bons        : convois réalisés, bons de livraison
//   Alertes à traiter      : en cours, prioritaires
// Chaque personne ou véhicule n'est compté qu'une fois. Aucune dépendance Firebase.
// =============================================================
import { HORS_SITE, cleVehiculeOps, voyagesDe, moisDe, heuresLocation, uniteCourte } from "./index.js";
import { etatPointe } from "./accueil.js";
import { estIndisponible, cleMateriel } from "../maintenance/etats.js";
import { cleMotsPointage, estSurPlace, auTravailSurPlace, situationDe } from "../pointage/index.js";
import { siteActuel } from "../sites.js";

export const INDICATEURS_OPS = {
  // Personnes présentes sur le site (Mme SOULAMA, 16/12/2026) : pointées sur le site, au travail ou non ; une affectation
  // seule ne suffit pas (la personne peut être au siège, chez elle ou ailleurs)
  surplace: { carte: "personnel", libelle: "Sur le site", titre: "Personnes sur le site", vide: "Personne n'a pointé sur ce site à cette date." },
  autravail: { carte: "personnel", libelle: "Au travail", titre: "Personnes au travail sur le site", vide: "Personne au travail sur ce site à cette date." },
  pasautravail: { carte: "personnel", libelle: "Pas au travail", titre: "Sur le site, pas au travail (repos, malade, autre)", vide: "Personne sur ce site sans travailler à cette date." },
  vehicules: { carte: "camions", libelle: "Sur le site", titre: "Camions et engins sur le site", vide: "Aucun camion ni engin pointé, annoncé, parti en convoi ou immobilisé sur ce site à cette date." },
  immobilises: { carte: "camions", libelle: "Immobilisés", titre: "Camions immobilisés", vide: "Aucun camion immobilisé sur ce site." },
  disponibles: { carte: "camions", libelle: "Disponibles", titre: "Camions et engins disponibles", vide: "Aucun camion ni engin disponible sur ce site." },
  convois: { carte: "convois", libelle: "Convois réalisés", titre: "Convois réalisés", vide: "Aucun convoi réalisé pour ce site à cette date." },
  bons: { carte: "convois", libelle: "Bons de livraison", titre: "Bons de livraison", vide: "Aucun bon pour ce site à cette date (ni bon de travail du pointage, ni BL de convoi)." },
  alertes: { carte: "alertes", libelle: "En cours", titre: "Alertes en cours", vide: "Aucune alerte en cours pour ce site." },
  prioritaires: { carte: "alertes", libelle: "Prioritaires", titre: "Alertes prioritaires", vide: "Aucune alerte prioritaire pour ce site." },
};

const msDe = (v) => (typeof v === "number" ? v : v?.seconds ? v.seconds * 1000 : Date.parse(v || "") || 0);
const finDuJour = (date) => Date.parse(`${date}T23:59:59.999Z`);
const memeSite = (site) => (s) => !site || (siteActuel(s || "") || s) === site;
/** Statut de pointage lisible : confirmé, en attente de validation, retourné (à refaire), pas pointé */
export const STATUTS_POINTAGE_OPS = { confirme: "Confirmé", attente: "En attente de validation", retourne: "Retourné : à refaire", aucun: "Pas pointé" };

/**
 * @param site        site choisi ("" = tous les sites)
 * @param date        jour affiché (AAAA-MM-JJ) ; aujourdhui = jour du serveur
 * @param jours       journées du Pointage de ce jour (null = illisible, undefined = en cours de lecture)
 * @param immobilisations liste du serveur (listerImmobilisations) ; null = indisponible (repli sur l'état de la Maintenance)
 */
export function indicateursAccueilOps({ site = "", date, aujourdhui, actives = [], personnes = [], jours, parc = [], convois = [], alertes = [], immobilisations = null, camionsJour = null, bonsTravail = null }) {
  const surSite = memeSite(site);
  const passe = date < aujourdhui;
  const fin = finDuJour(date);
  const enCours = jours === undefined;
  const pointageLisible = Array.isArray(jours);

  // ---- Personnel : affectations actives (les affectations prises après ce jour ne comptent pas)
  const posteDe = new Map(personnes.map((p) => [p.cle, p]));
  const journees = new Map();
  for (const j of pointageLisible ? jours : []) {
    if (!j?.situation) continue;
    const k = cleMotsPointage(j.nom);
    const avant = journees.get(k);
    // Une personne une seule fois : la journée retenue passe avant une journée retournée
    if (!avant || (etatPointe(avant) === "retourne" && etatPointe(j) !== "retourne")) journees.set(k, j);
  }
  const siteJournee = (j) => siteActuel(j.site || j.affectationOps?.siteAffecte || "") || j.site || "";
  // Sur le site = journée pointée sur ce site ce jour-là, au travail ou non (repos, malade, autre), ni congé ni mission ;
  // ni retournée. Les affectations des Opérations ne servent plus à compter les présents.
  const etatJournee = (j) => (j.etat === "validee" ? "validee" : j.etat === "retournee" ? "retournee" : "declaree");
  const surplace = [];
  for (const [k, j] of journees) {
    const sj = siteJournee(j);
    if (!surSite(sj) || !estSurPlace({ ...j, site: sj, etat: etatJournee(j) })) continue;
    surplace.push({ cle: k, nom: j.nom, fonction: j.fonction || posteDe.get(j.cle)?.poste || "", site: sj, etat: etatPointe(j),
      heure: j.declaration?.recuLe || j.declaration?.heureAppareil || 0, situation: j.situation,
      libelleSituation: situationDe(j.situation)?.court || j.situation, service: j.service || "",
      travail: auTravailSurPlace({ ...j, site: sj, etat: etatJournee(j) }), vehicule: j.details?.vehicule || "" });
  }
  surplace.sort((x, y) => Number(y.travail) - Number(x.travail) || String(x.nom).localeCompare(String(y.nom)));
  const autravail = surplace.filter((x) => x.travail);
  const pasautravail = surplace.filter((x) => !x.travail);

  // ---- Camions et engins : affectés = immobilisés + disponibles
  const etatParc = new Map(parc.map((m) => [m.cle || cleMateriel(m.immat), m]));
  const immo = Array.isArray(immobilisations) ? new Map(immobilisations.map((x) => [cleMateriel(x.immat), x])) : null;
  const partis = convois.filter((c) => c.date === date && ["en_route", "arrive"].includes(c.statut));
  const enConvoi = new Set(partis.flatMap((c) => (c.vehicules || []).map((l) => l.cleVehicule || cleVehiculeOps(l.immat))));
  const auPointage = new Set();
  for (const j of pointageLisible ? jours : []) {
    if (etatPointe(j) === "retourne") continue;
    if (j.details?.vehicule) auPointage.add(cleVehiculeOps(j.details.vehicule));
    if (j.soir?.changement?.vehicule) auPointage.add(cleVehiculeOps(j.soir.changement.vehicule));
  }
  // Ce que le superviseur a dit (Mme SOULAMA, 16/12/2026) : la clôture du soir, sinon l'annonce du matin
  const dits = superviseurDit(camionsJour);
  // Bons de travail du jour (21/12/2026, Mme SOULAMA : « les bons de camions qui ont travaillé ne sont pas comptabilisés ») :
  // un bon attendu, remis ou reçu = le camion a travaillé (journée complète confirmée par le chauffeur le soir, ou validée
  // par le superviseur à la clôture, qui l'emporte déjà dans le bon) ; il passe avant l'annonce du matin. « Pas de bon »
  // (journée non complète) = pas de travail.
  const bonsJour = new Map(); // plaque normalisée → { produit, bon }
  for (const b of Array.isArray(bonsTravail) ? bonsTravail : []) {
    if (!b || b.statut === "annule" || (b.date && b.date !== date)) continue;
    const k = cleMateriel(b.plaque);
    if (!k) continue;
    const produit = b.statut !== "non_produit";
    const prev = bonsJour.get(k);
    if (!prev || (produit && !prev.produit)) bonsJour.set(k, { produit, bon: b });
  }
  // Sur le site (Mme SOULAMA, 16/12/2026 : même logique que les personnes) : un camion n'est compté sur un site que s'il y a
  // une preuve ce jour-là : pointé par un chauffeur, annoncé le matin ou confirmé le soir par le superviseur, parti en convoi
  // de ce site, ou immobilisé sur ce site (liste du serveur). Une affectation seule ne compte pas.
  const presences = new Map(); // plaque normalisée → { site, force, preuves: [] }
  const FORCE = { bon: 6, cloture: 5, annonce: 4, pointage: 3, convoi: 2, immobilisation: 1 };
  const noter = (plaque, siteP, sorte, texte, extra = {}) => {
    const k = cleMateriel(plaque);
    const sp = siteActuel(siteP || "") || siteP || "";
    if (!k || !sp) return;
    const p = presences.get(k) || { nom: String(plaque).trim().toUpperCase(), site: sp, force: 0, preuves: [], type: "" };
    if (FORCE[sorte] > p.force) { p.site = sp; p.force = FORCE[sorte]; }
    if (!p.preuves.includes(texte)) p.preuves.push(texte);
    if (extra.type && !p.type) p.type = extra.type;
    presences.set(k, p);
  };
  for (const j of pointageLisible ? jours : []) {
    if (etatPointe(j) === "retourne" || !estSurPlace({ ...j, site: siteJournee(j), etat: j.etat === "validee" ? "validee" : "declaree" })) continue;
    if (j.details?.vehicule) noter(j.details.vehicule, siteJournee(j), "pointage", `Pointé par ${j.nom}`);
    if (j.soir?.changement?.vehicule) noter(j.soir.changement.vehicule, siteJournee(j), "pointage", `Pointé par ${j.nom} (changement de camion)`);
  }
  for (const c of partis) for (const l of c.vehicules || []) if (l.immat) noter(l.immat, c.contexte, "convoi", c.mode === "journee" ? "Camion journalier" : `Convoi ${c.id}`);
  for (const an of camionsJour?.annonces || []) for (const v of an.vehicules || []) noter(v.plaque, an.site, "annonce", `Annoncé ce matin${an.par ? ` par ${an.par}` : ""}`, { type: v.type });
  for (const cl of camionsJour?.clotures || []) for (const v of cl.vehicules || []) noter(v.plaque, cl.site, "cloture", `Confirmé le soir${cl.par ? ` par ${cl.par}` : ""}`, { type: v.type });
  for (const { produit, bon } of bonsJour.values()) {
    noter(bon.plaque, bon.site, produit ? "bon" : "pointage", produit ? `Bon de travail ${bon.service === "nuit" ? "de nuit " : ""}attendu (journée complète)` : `Pas de bon : ${bon.motif || "journée non complète"}`);
  }
  for (const x of Array.isArray(immobilisations) ? immobilisations : []) noter(x.immat, x.site, "immobilisation", "Immobilisé sur le site");
  // Liste du serveur indisponible : état de la Maintenance avec son site
  if (!Array.isArray(immobilisations)) for (const m of parc) if (estIndisponible(m.etat) && m.site) noter(m.immat || m.cle, m.site, "immobilisation", "Immobilisé (Maintenance)");
  const affParPlaque = new Map();
  for (const a of actives) if (a.statut !== "clos" && a.type === "vehicule") affParPlaque.set(cleMateriel(a.nom), a);
  const vehicules = [];
  for (const [k, p] of presences) {
    if (!surSite(p.site)) continue;
    const a = affParPlaque.get(k);
    const m = etatParc.get(k);
    const x = immo ? immo.get(k) : null;
    const immobilise = immo ? !!x : !!(m && estIndisponible(m.etat));
    const cle = a?.cle || cleVehiculeOps(p.nom);
    const dit = dits.get(k) || null;
    const bj = bonsJour.get(k) || null;
    // Le bon du jour l'emporte (il tient déjà compte de la clôture du superviseur), puis le superviseur (« au travail » ou
    // « n'a pas travaillé »), puis les convois et le pointage des chauffeurs
    const travail = bj ? bj.produit : dit ? dit.travail : enConvoi.has(cle) || auPointage.has(cle);
    const ditTravail = bj ? bj.produit : !!dit?.travail;
    vehicules.push({ cle: k, nom: a?.nom || p.nom, type: (a?.nature || p.type) === "engin" ? "Engin" : "Camion", sousTraitant: a?.sousTraitant || "", site: p.site,
      etat: ditTravail ? "travail" : immobilise ? "immobilise" : travail ? "travail" : "disponible",
      source: bj ? "bon" : dit ? "superviseur" : travail ? (enConvoi.has(cle) ? "convoi" : "pointage") : "", superviseur: dit, bonTravail: bj ? { produit: bj.produit, statut: bj.bon.statut, motif: bj.bon.motif || "" } : null, preuves: p.preuves,
      affecteAilleurs: a && a.contexte && siteActuel(a.contexte) !== p.site ? a.contexte : "",
      ecartMaintenance: !!(ditTravail && immobilise),
      etatMaintenance: m?.etat || "", jours: x?.jours ?? null, depuis: x?.depuis || "", cause: x?.cause || m?.motif || "", chauffeur: x?.chauffeur || "", sources: x?.sources || (immobilise ? ["maintenance"] : []),
      // Panne et maintenancier qui intervient (21/12/2026)
      panne: x?.panne || m?.panneActive || null, maintenancier: x?.maintenancier || "", aucunMaintenancier: !!x?.aucunMaintenancier, detailPanne: x?.detailPanne || "" });
  }
  const ordre = { immobilise: 0, travail: 1, disponible: 2 };
  vehicules.sort((x, y) => ordre[x.etat] - ordre[y.etat] || String(x.nom).localeCompare(String(y.nom)));
  const immobilises = vehicules.filter((v) => v.etat === "immobilise").sort((x, y) => (y.jours || 0) - (x.jours || 0) || String(x.nom).localeCompare(String(y.nom)));
  const disponibles = vehicules.filter((v) => v.etat !== "immobilise");

  // ---- Convois réalisés (partis ou arrivés ce jour-là) et leurs bons de livraison (un par camion)
  const realises = partis.filter((c) => surSite(c.contexte))
    .map((c) => ({ id: c.id, convoi: c, journee: c.mode === "journee", trajet: c.mode === "journee" ? `Camion journalier · ${c.contexte}` : `${c.depart || c.contexte || "?"} → ${c.destination || "?"}`,
      vehicules: (c.vehicules || []).map((l) => l.immat).filter(Boolean), statut: c.statut, site: c.contexte, at: c.departAt || 0 }))
    .sort((x, y) => (x.at || 0) - (y.at || 0) || String(x.id).localeCompare(String(y.id)));
  // Bons (19/12/2026) : les bons de travail nés du pointage (un par camion, jour ou nuit : attendu, remis, reçu) + les BL
  // saisis dans un convoi. Le BL d'un convoi complète le bon de travail du même camion ; sinon il compte à part.
  const vusB = new Set();
  const bons = [];
  const nonProduits = [];
  const parPlaque = new Map();
  const bonsLisibles = Array.isArray(bonsTravail);
  for (const b of bonsLisibles ? bonsTravail : []) {
    if (!b || b.statut === "annule" || (b.date && b.date !== date) || !surSite(b.site)) continue;
    const ligne = { cle: `bt|${b.cle}`, bl: b.numero || "", convoi: "", convoiObj: null, immat: b.plaque, site: siteActuel(b.site || "") || b.site || "", photo: b.photo || "",
      quantite: "", source: "pointage", statut: b.statut, date: b.date || date, service: b.service, chauffeurs: b.chauffeurs || [], motif: b.motif || "", bon: b };
    if (b.statut === "non_produit") { nonProduits.push(ligne); continue; }
    bons.push(ligne);
    const k = cleVehiculeOps(b.plaque);
    if (!parPlaque.has(k)) parPlaque.set(k, ligne);
  }
  for (const r of realises) {
    for (const l of r.convoi.vehicules || []) {
      const bl = String(l.bl || "").trim();
      if (!bl) continue;
      const k = `${r.id}|${bl}|${cleVehiculeOps(l.immat)}`;
      if (vusB.has(k)) continue;
      vusB.add(k);
      const bt = parPlaque.get(cleVehiculeOps(l.immat));
      if (bt && !bt.convoi) {
        Object.assign(bt, { bl: bt.bl || bl, convoi: r.id, convoiObj: r.convoi, photo: bt.photo || l.blPhoto?.url || "", quantite: quantiteBon(l) });
        continue;
      }
      bons.push({ cle: k, bl, convoi: r.id, convoiObj: r.convoi, immat: l.immat, site: r.site, photo: l.blPhoto?.url || "", quantite: quantiteBon(l), source: "convoi", statut: "bl", date: r.convoi.date || date });
    }
  }
  const ordreBon = { attendu: 0, remis: 1, bl: 2, recu: 3 };
  bons.sort((x, y) => (ordreBon[x.statut] ?? 9) - (ordreBon[y.statut] ?? 9) || String(x.site).localeCompare(String(y.site)) || String(x.immat).localeCompare(String(y.immat)));
  const compteBonsJour = (st) => bons.filter((b) => b.statut === st).length;
  const noteBons = [
    !bonsLisibles ? (bonsTravail === undefined ? "Lecture des bons de travail…" : "Bons de travail du pointage illisibles : seuls les BL des convois sont comptés.") : "",
    bons.length ? `${compteBonsJour("recu")} reçu(s) par la finance, ${compteBonsJour("remis")} remis à confirmer, ${compteBonsJour("attendu")} attendu(s)${compteBonsJour("bl") ? `, ${compteBonsJour("bl")} BL de convoi seul(s)` : ""}.` : "",
    nonProduits.length ? `${nonProduits.length} journée(s) non complète(s) sans bon (panne, arrêt), non comptée(s).` : "",
  ].filter(Boolean).join(" ");

  // ---- Alertes ouvertes ce jour-là (aujourd'hui : actives ; jour passé : créées avant la fin du jour et pas encore résolues)
  const ouvertes = alertes.filter((a) => {
    if (passe) return msDe(a.at) <= fin && (a.statut === "active" || msDe(a.resolution?.at) > fin);
    return a.statut === "active";
  }).filter((a) => !site || !a.contexte || surSite(a.contexte) || surSite(a.contexteOrigine))
    .map((a) => ({ id: a.id, titre: String(a.titre || a.regle || "Alerte").replace(/^[^\p{L}\p{N}]+/u, ""), regle: a.regle || "", niveau: a.niveau || "", prioritaire: a.niveau === "rouge",
      statut: a.statut === "active" ? "En cours" : "Résolue depuis", lue: !!Object.keys(a.lus || {}).length, site: a.contexte || "", at: msDe(a.at), alerte: a }))
    .sort((x, y) => Number(y.prioritaire) - Number(x.prioritaire) || y.at - x.at);
  const uniques = [...new Map(ouvertes.map((a) => [a.id, a])).values()];

  const lot = (lignes, extra = {}) => ({ lignes, nombre: lignes.length, ...extra });
  const notePointage = !pointageLisible ? (enCours ? "Lecture du pointage…" : "") : "";
  return {
    surplace: lot(surplace, { indisponible: !pointageLisible && !enCours, chargement: enCours, note: notePointage || "D'après le pointage du jour : présent sur le site, au travail ou non (ni congé, ni mission). Une affectation seule ne compte pas." }),
    autravail: lot(autravail, { indisponible: !pointageLisible && !enCours, chargement: enCours, note: notePointage }),
    pasautravail: lot(pasautravail, { indisponible: !pointageLisible && !enCours, chargement: enCours, note: notePointage }),
    vehicules: lot(vehicules, { note: ["Sur le site = pointé par un chauffeur, annoncé ou confirmé par le superviseur, parti en convoi ou immobilisé sur ce site ce jour-là. Une affectation seule ne compte pas.",
      passe ? "Immobilisations : état actuel." : ""].filter(Boolean).join(" ") }),
    immobilises: lot(immobilises, { note: [passe ? "Immobilisations : état actuel (la Maintenance ne garde pas l'état d'un jour passé)." : "",
      !immo ? "Liste du serveur indisponible : état de la Maintenance seul." : ""].filter(Boolean).join(" ") }),
    disponibles: lot(disponibles, { note: "Sur le site et non immobilisés ; « au travail » d'après le superviseur, sinon les convois et le pointage de ce jour." }),
    convois: lot(realises),
    bons: lot(bons, { note: noteBons, sansBon: nonProduits, recus: compteBonsJour("recu"), attendus: compteBonsJour("attendu"), remis: compteBonsJour("remis") }),
    alertes: lot(uniques, { note: passe ? "Alertes ouvertes à la fin de ce jour." : "" }),
    prioritaires: lot(uniques.filter((a) => a.prioritaire), { note: "Prioritaire = alerte rouge (règles des Opérations)." }),
    horsSite: site === HORS_SITE,
  };
}

/** Quantité d'un bon avec son unité : « 32 t », « 2 voyage(s) », « 3 j » ; vide si pas encore saisie */
export function quantiteBon(l) {
  const f = l?.facturation || "tonnage";
  const q = f === "tonnage" ? Number(l.tonnage) || 0 : f === "voyage" ? voyagesDe(l) : f === "mois" ? moisDe(l) : f === "heure" ? heuresLocation(l) : Number(l.duree) || 0;
  return q ? `${String(q).replace(".", ",")} ${uniteCourte(f)}` : "";
}

/**
 * Ce que les superviseurs ont dit des camions un jour donné (commande etatCamionsJour) : par plaque, la clôture du soir
 * (service de jour, sinon de nuit), sinon l'annonce du matin. → Map(plaque normalisée → { moment, travail, motif, duree, par })
 */
export function superviseurDit(camionsJour) {
  const out = new Map();
  for (const a of camionsJour?.annonces || []) for (const v of a.vehicules || []) {
    out.set(cleMateriel(v.plaque), { moment: "matin", travail: !!v.travail, motif: v.motif || "", duree: "", par: a.par || "" });
  }
  for (const c of camionsJour?.clotures || []) for (const v of [...(c.vehicules || [])].sort((x) => (x.service === "jour" ? 1 : -1))) {
    if (!v.decision) continue;
    out.set(cleMateriel(v.plaque), { moment: "soir", travail: !!v.decision.travaille, motif: v.decision.motif || "", duree: v.decision.duree || "", par: c.par || "" });
  }
  return out;
}
/** Phrase courte : « Annoncé au travail ce matin (SUP) », « Confirmé le soir : n'a pas travaillé, Panne (SUP) » */
export function texteSuperviseur(d) {
  if (!d) return "";
  const quoi = d.travail ? (d.duree === "demi" ? "demi-journée" : "au travail") : `pas de travail${d.motif ? `, ${d.motif}` : ""}`;
  return `${d.moment === "soir" ? "Confirmé le soir" : "Annoncé ce matin"} : ${quoi}${d.par ? ` (${d.par})` : ""}`;
}
