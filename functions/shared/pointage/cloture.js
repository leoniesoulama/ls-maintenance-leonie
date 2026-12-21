// =============================================================
// Clôture de la journée d'un site par le superviseur (Mme SOULAMA, 16/12/2026) :
// « Le soir, pour valider sa journée, il devra confirmer les camions qui ont travaillé afin de pouvoir valider les bons en
//   attente et envoyer une notification à la Direction des camions qui ont travaillé, ainsi qu'au service financier. Moi,
//   j'ai juste besoin du nombre de camions et de machines qui ont travaillé sur chaque site. Au service financier : les
//   immatriculations, les chauffeurs et engins qui ont travaillé en journée intégrale et en demi-journée, pareil pour la
//   nuit, et les opérateurs. À la RH, toutes les personnes qui ont travaillé. Et ajouter ces données dans chaque dossier. »
//
// Logique pure (écran et serveur). Une clôture = un site + une date : pointage_clotures/{date}_{cleSite}.
// Véhicules du jour : ceux des journées de pointage déclarées ou confirmées sur le site (un véhicule par service jour / nuit ;
// changement de camion : les deux). Le superviseur dit pour chacun : journée complète, demi-journée, ou n'a pas travaillé
// (motif). Les véhicules du service de jour doivent tous être confirmés ; ceux de la nuit peuvent l'être le lendemain.
// =============================================================
import { situationDe, libelleJourneeSoir, estSuperviseurFonction } from "./index.js";
import { familleVehicule } from "./jour-nuit.js";
import { categorieParc } from "../maintenance/registre.js";
import { estIndisponible, cleMateriel } from "../maintenance/etats.js";
import { siteActuel } from "../sites.js";
import { estVehiculeSuperviseur } from "../maintenance/vehicules-service.js";

export const DUREES_CLOTURE = { journee: "Journée complète", demi: "Demi-journée" };
export const AUTRE_MOTIF_CLOTURE = "Autre (à préciser)";
export const MOTIFS_NON_TRAVAIL = ["Panne", "Pas de programme (en attente)", "Pas de chauffeur", "Arrêt demandé par le client",
  "Route fermée / pluie", "Pas de carburant", AUTRE_MOTIF_CLOTURE];
/** Situations de travail sur le site (la mission est hors du site) */
export const SITUATIONS_SUR_SITE = ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"];
const ETATS_RETENUS = ["declaree", "validee"];
const FONCTION_OPERATEUR = /OP[EÉ]RAT|ENGIN/i;

const plaqueCle = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const cleVehiculeCloture = (plaque, service) => `${plaqueCle(plaque) || "X"}_${service === "nuit" ? "nuit" : "jour"}`;
export const jourFrCloture = (d) => String(d || "").split("-").reverse().join("/");
const nomCourt = (n) => String(n || "").trim();

/** Services d'une journée : le service principal, et le second service d'un porte-char */
export function servicesDeJournee(j) {
  if (!j) return [];
  const out = [{ ...j, chemin: "", service: j.service === "nuit" ? "nuit" : "jour" }];
  if (j.second?.situation) out.push({ ...j.second, id: j.id, nom: j.nom, fonction: j.fonction, date: j.date, site: j.second.site || j.site, chemin: "second.", service: j.second.service === "nuit" ? "nuit" : "jour" });
  return out;
}

/** Type d'un véhicule d'après le registre du parc : « engin » (chantier, compteur horaire) ou « camion » */
export function typeVehicule(plaque, registre = []) {
  const k = plaqueCle(plaque);
  const e = registre.find((x) => plaqueCle(x.id) === k || (x.alias || []).some((a) => plaqueCle(a) === k));
  if (e?.compteur === "h") return "engin";
  return categorieParc(e?.famille || familleVehicule(plaque, registre)) === "engin" ? "engin" : "camion";
}

/** Ce que le pointage laisse prévoir pour un véhicule (proposition affichée au superviseur, qu'il peut changer) */
function propositionDe(services, annonce = null) {
  const soirs = services.map((s) => s.soir?.journee).filter(Boolean);
  // Annonce du matin (16/12/2026) : sans réponse du chauffeur le soir, ce que le superviseur a annoncé
  if (annonce && !soirs.length && !services.some((s) => s.situation === "demi_journee")) {
    return annonce.travail ? { travaille: true, duree: "journee", note: "Annoncé au travail ce matin" }
      : { travaille: false, duree: null, motif: annonce.motif || "", note: `Annoncé à l'arrêt ce matin : ${annonce.motif || "?"}` };
  }
  if (soirs.some((x) => x.complete)) return { travaille: true, duree: "journee", note: "Journée complète confirmée par le chauffeur" };
  if (services.some((s) => s.situation === "demi_journee")) return { travaille: true, duree: "demi", note: "Demi-journée pointée" };
  if (soirs.length) {
    const x = soirs[0];
    return { travaille: true, duree: "demi", note: `Chauffeur : ${libelleJourneeSoir(x)}${x.empeche ? " (journée non complète)" : ""}` };
  }
  return { travaille: true, duree: "journee", note: "Fin de journée du chauffeur pas encore pointée" };
}

/**
 * Véhicules et personnes d'un site à une date, d'après les journées (déjà ramenées au site actuel).
 * @param journees [{ id, date, site, nom, fonction, situation, details, soir, service, etat, second }]
 * @returns { vehicules: [{ cle, plaque, service, type, journees, chauffeurs:[{nom,fonction}], proposition }], personnes }
 */
export function journeeDuSite({ journees = [], site, date, registre = [], annonce = null }) {
  const vehicules = new Map();
  const personnes = [];
  for (const j of journees) {
    if (!j || j.date !== date) continue;
    for (const s of servicesDeJournee(j)) {
      const etat = s.chemin ? (s.etat || j.etat) : j.etat;
      if (s.site !== site || !ETATS_RETENUS.includes(etat)) continue;
      if (!SITUATIONS_SUR_SITE.includes(s.situation)) continue;
      const plaques = situationDe(s.situation)?.vehicule
        ? [s.details?.vehicule, s.soir?.changement?.vehicule].map((p) => String(p || "").trim().toUpperCase()).filter(Boolean) : [];
      personnes.push({
        id: j.id, chemin: s.chemin, nom: nomCourt(j.nom), fonction: j.fonction || "", service: s.service, situation: s.situation,
        vehicules: [...new Set(plaques)], duree: s.situation === "demi_journee" ? "demi" : "journee", etat,
        operateur: FONCTION_OPERATEUR.test(j.fonction || ""),
      });
      for (const p of new Set(plaques)) {
        // Véhicule de service des superviseurs (21/12/2026) : pas un véhicule de production, rien à confirmer le soir
        if (estVehiculeSuperviseur(p, registre)) continue;
        const cle = cleVehiculeCloture(p, s.service);
        const v = vehicules.get(cle) || { cle, plaque: p, service: s.service, type: typeVehicule(p, registre), journees: [], chauffeurs: [], services: [] };
        if (!v.journees.includes(j.id)) v.journees.push(j.id);
        if (!v.chauffeurs.some((c) => c.nom === nomCourt(j.nom))) v.chauffeurs.push({ nom: nomCourt(j.nom), fonction: j.fonction || "" });
        v.services.push(s);
        vehicules.set(cle, v);
      }
    }
  }
  // Annonce du matin : les véhicules annoncés (au travail ou à l'arrêt) sans chauffeur pointé sont aussi à confirmer le soir
  const parPlaque = new Map((annonce?.vehicules || []).map((a) => [plaqueCle(a.plaque), a]));
  for (const a of parPlaque.values()) {
    if (estVehiculeSuperviseur(a.plaque, registre)) continue;
    const cle = cleVehiculeCloture(a.plaque, "jour");
    if (!vehicules.has(cle)) vehicules.set(cle, { cle, plaque: a.plaque, service: "jour", type: a.type || typeVehicule(a.plaque, registre), journees: [], chauffeurs: [], services: [] });
  }
  const liste = [...vehicules.values()].map(({ services, ...v }) => {
    const a = v.service === "jour" ? parPlaque.get(plaqueCle(v.plaque)) : null;
    return { ...v, ...(a ? { annonce: { travail: !!a.travail, motif: a.motif || "" } } : {}), proposition: propositionDe(services, a) };
  })
    .sort((a, b) => (a.service === b.service ? a.plaque.localeCompare(b.plaque) : a.service === "jour" ? -1 : 1));
  return { site, date, vehicules: liste, personnes: personnes.sort((a, b) => a.nom.localeCompare(b.nom)) };
}

/** Décision nettoyée : { travaille, duree, motif } ou null (pas encore décidé) */
export function nettoyerDecision(d) {
  if (!d || typeof d !== "object" || typeof d.travaille !== "boolean") return null;
  const t = (s, m) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, m);
  if (d.travaille) return { travaille: true, duree: d.duree === "demi" ? "demi" : "journee", motif: "" };
  const motif = MOTIFS_NON_TRAVAIL.includes(d.motif) ? d.motif : t(d.motif, 200);
  const precision = t(d.precision, 200);
  return { travaille: false, duree: null, motif: motif === AUTRE_MOTIF_CLOTURE ? (precision ? `Autre : ${precision}` : "") : motif || precision };
}

/**
 * Applique les décisions du superviseur (`decisions` = { cle: décision }) aux véhicules, en gardant celles d'une clôture
 * précédente (`anciennes`). Erreur si un véhicule de jour n'est pas décidé, ou si un motif manque.
 */
export function appliquerDecisions(vehicules = [], decisions = {}, anciennes = {}) {
  const out = vehicules.map((v) => {
    const d = nettoyerDecision(decisions?.[v.cle]) || nettoyerDecision(anciennes?.[v.cle]);
    return { ...v, decision: d };
  });
  const sansMotif = out.find((v) => v.decision && !v.decision.travaille && String(v.decision.motif || "").length < 3);
  if (sansMotif) return { erreur: `${sansMotif.plaque} : indiquez pourquoi il n'a pas travaillé.`, vehicules: out };
  return { erreur: null, vehicules: out };
}
/** Véhicules du service de jour encore à confirmer (la nuit peut être confirmée le lendemain) */
export const nonDecides = (vehicules = [], service = "jour") => vehicules.filter((v) => !v.decision && (!service || v.service === service));
export function messageNonDecides(site, liste) {
  return `Avant de valider votre journée, confirmez les ${liste.length > 1 ? `${liste.length} camions et engins` : "véhicules"} de ${site} qui ont travaillé aujourd'hui `
    + `(${liste.slice(0, 6).map((v) => v.plaque).join(", ")}${liste.length > 6 ? "…" : ""}) : bouton « Clôturer la journée du site ».`;
}

/** Durée d'une personne après la clôture : demi-journée si son véhicule est confirmé en demi-journée */
export function personnesApresCloture(personnes = [], vehicules = []) {
  const parCle = new Map(vehicules.map((v) => [v.cle, v]));
  return personnes.map((p) => {
    const vs = p.vehicules.map((pl) => parCle.get(cleVehiculeCloture(pl, p.service))).filter(Boolean);
    const decides = vs.filter((v) => v.decision);
    const travailles = decides.filter((v) => v.decision.travaille);
    let duree = p.duree;
    if (decides.length && travailles.length && travailles.every((v) => v.decision.duree === "demi")) duree = "demi";
    const nonTravail = decides.length > 0 && !travailles.length ? decides[0].decision.motif : "";
    return { ...p, duree, nonTravail };
  });
}

const compte = (l, f) => l.filter(f).length;
/** Résumé : camions et engins au travail (jour, nuit), demi-journées, véhicules arrêtés, personnes au travail */
export function resumeCloture(vehicules = [], personnes = []) {
  const ok = vehicules.filter((v) => v.decision?.travaille);
  const par = (type, service) => compte(ok, (v) => v.type === type && (!service || v.service === service));
  return {
    camions: par("camion"), engins: par("engin"),
    camionsJour: par("camion", "jour"), camionsNuit: par("camion", "nuit"), enginsJour: par("engin", "jour"), enginsNuit: par("engin", "nuit"),
    demi: compte(ok, (v) => v.decision.duree === "demi"),
    arretes: compte(vehicules, (v) => v.decision && !v.decision.travaille),
    aConfirmer: compte(vehicules, (v) => !v.decision),
    personnes: personnes.length, personnesNuit: compte(personnes, (p) => p.service === "nuit"), personnesDemi: compte(personnes, (p) => p.duree === "demi"),
  };
}

const pluriel = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;
/** Direction (Mme SOULAMA) : le nombre de camions et d'engins au travail sur le site */
export function messageDirectionCloture({ site, date, resume: r, majour = false }) {
  const nuit = r.camionsNuit || r.enginsNuit ? ` (dont nuit : ${pluriel(r.camionsNuit, "camion")}, ${pluriel(r.enginsNuit, "engin")})` : "";
  return {
    titre: `${majour ? "Mise à jour · " : ""}${site} · ${jourFrCloture(date)} : ${pluriel(r.camions, "camion")} et ${pluriel(r.engins, "engin")} au travail`,
    corps: `${pluriel(r.camions, "camion")} et ${pluriel(r.engins, "engin")} ont travaillé${nuit}${r.demi ? `, dont ${r.demi} en demi-journée` : ""}.`
      + `${r.arretes ? ` ${pluriel(r.arretes, "véhicule")} n'${r.arretes > 1 ? "ont" : "a"} pas travaillé.` : ""} ${pluriel(r.personnes, "personne")} au travail sur le site.`,
  };
}

/** Lignes « immatriculation (chauffeur) » par groupe : service × type × durée */
export function groupesFinance(vehicules = []) {
  const ok = vehicules.filter((v) => v.decision?.travaille);
  const groupes = [];
  for (const service of ["jour", "nuit"]) for (const type of ["camion", "engin"]) for (const duree of ["journee", "demi"]) {
    const l = ok.filter((v) => v.service === service && v.type === type && v.decision.duree === duree);
    if (!l.length) continue;
    groupes.push({
      service, type, duree, libelle: `${service === "nuit" ? "Nuit" : "Jour"} · ${type === "engin" ? "engins" : "camions"} · ${DUREES_CLOTURE[duree].toLowerCase()}`,
      vehicules: l.map((v) => `${v.plaque}${v.chauffeurs.length ? ` (${v.chauffeurs.map((c) => c.nom).join(", ")})` : ""}`),
    });
  }
  return groupes;
}
/** Service financier : immatriculations, chauffeurs et opérateurs, journée intégrale ou demi-journée, jour et nuit */
export function messageFinanceCloture({ site, date, vehicules, resume: r, majour = false }) {
  const g = groupesFinance(vehicules);
  return {
    titre: `${majour ? "Mise à jour · " : ""}Journée du ${jourFrCloture(date)} · ${site} : ${pluriel(r.camions + r.engins, "véhicule")} au travail`,
    corps: g.length ? g.map((x) => `${x.libelle} : ${x.vehicules.join(", ")}`).join(" · ") : "Aucun véhicule n'a travaillé.",
  };
}
/** RH : toutes les personnes qui ont travaillé (jour, nuit, demi-journée) */
export function messageRhCloture({ site, date, personnes, majour = false }) {
  const ligne = (l) => l.map((p) => `${p.nom}${p.duree === "demi" ? " (demi)" : ""}`).join(", ");
  const jour = personnes.filter((p) => p.service !== "nuit");
  const nuit = personnes.filter((p) => p.service === "nuit");
  return {
    titre: `${majour ? "Mise à jour · " : ""}${site} · ${jourFrCloture(date)} : ${pluriel(personnes.length, "personne")} au travail`,
    corps: [jour.length && `Jour : ${ligne(jour)}`, nuit.length && `Nuit : ${ligne(nuit)}`].filter(Boolean).join(" · ") || "Personne n'a travaillé.",
  };
}

/** Lignes d'export (une par véhicule) */
export function lignesExportCloture(c) {
  return (c?.vehicules || []).map((v) => ({
    date: jourFrCloture(c.date), site: c.site, service: v.service === "nuit" ? "Nuit" : "Jour", type: v.type === "engin" ? "Engin" : "Camion",
    immatriculation: v.plaque, chauffeurs: v.chauffeurs.map((x) => x.nom).join(", "),
    travail: !v.decision ? "À confirmer" : v.decision.travaille ? DUREES_CLOTURE[v.decision.duree] : "N'a pas travaillé", motif: v.decision?.motif || "",
  }));
}

// ---------------------------------------------------------------- Annonce du matin (Mme SOULAMA, 16/12/2026)
// « Au moment du pointage, il doit confirmer les camions qui sont en travail ou pas. Et le soir, lui demander s'il confirme
//   ce qu'il a dit le matin et si ces camions-là ont pu travailler. C'est ça qui sera visible sur l'application. »
// Réponses du 16/12/2026 : tous les superviseurs de site (et le responsable des opérations, M. KAMARA), chacun pour son
// site ; le matin, son pointage n'est pas validé tant qu'il n'a pas dit, pour chaque camion du site, s'il travaille.
// Une annonce = un site + une date : pointage_annonces/{date}_{cleSite}.

/**
 * Rôle « camions » d'une personne : responsable des opérations, superviseur (fonction ou liste des Opérations), ou rien.
 * → { role: "responsable" | "superviseur", libelle, sites } | null
 */
export function roleCamions({ uid, fonction = "" } = {}, cfgOps = {}) {
  const dans = (l) => (Array.isArray(l) ? l : []).find((x) => x?.uid && x.uid === uid);
  if (uid && dans(cfgOps.responsables)) return { role: "responsable", libelle: "responsable des opérations", sites: [] };
  const sup = uid ? dans(cfgOps.superviseurs) : null;
  if (sup || estSuperviseurFonction(fonction)) return { role: "superviseur", libelle: "superviseur", sites: (sup?.sites || []).map((x) => siteActuel(x) || x) };
  return null;
}
/** Message de rôle envoyé avec les rappels du pointage */
export function messageRoleCamions(r, moment = "matin") {
  if (!r) return "";
  const qui = r.role === "responsable" ? "Vous êtes responsable des opérations" : `Vous êtes superviseur${r.sites.length ? ` de ${r.sites.slice(0, 4).join(", ")}${r.sites.length > 4 ? "…" : ""}` : ""}`;
  return moment === "soir"
    ? `${qui} : avant votre fin de journée, confirmez ce que vous avez annoncé ce matin et si les camions de votre site ont pu travailler.`
    : `${qui} : pointez-vous et dites, pour chaque camion de votre site, s'il travaille aujourd'hui ou non. Le soir, vous confirmerez ce que vous avez annoncé et si ces camions ont pu travailler. C'est ce que l'application montre à la Direction, aux Opérations et au service financier.`;
}

/**
 * Véhicules du site le matin : affectés au site (Opérations) et pointés sur le site ce jour-là par un chauffeur.
 * Un véhicule immobilisé par la Maintenance est signalé (proposé « à l'arrêt : panne »).
 */
export function vehiculesDuMatin({ affectations = [], journees = [], parc = [], site, date, registre = [] }) {
  const out = new Map();
  const etat = new Map(parc.map((m) => [m.cle || cleMateriel(m.immat), m]));
  const ajouter = (plaque, chauffeur = "") => {
    const p = String(plaque || "").trim().toUpperCase();
    const k = plaqueCle(p);
    if (!k || estVehiculeSuperviseur(p, registre)) return;
    const v = out.get(k) || { cle: k, plaque: p, type: typeVehicule(p, registre), chauffeurs: [], immobilise: false, motifMaintenance: "" };
    if (chauffeur && !v.chauffeurs.includes(chauffeur)) v.chauffeurs.push(chauffeur);
    const m = etat.get(cleMateriel(p));
    if (m && estIndisponible(m.etat)) { v.immobilise = true; v.motifMaintenance = m.motif || "Panne (Maintenance)"; }
    out.set(k, v);
  };
  for (const a of affectations) {
    if (a?.type === "vehicule" && a.statut !== "clos" && (siteActuel(a.contexte || "") || a.contexte) === site) ajouter(a.nom);
  }
  // Camions en panne du site (16/12/2026) : le superviseur confirme chaque matin s'ils sont toujours en panne
  for (const m of parc) {
    if (m?.site && !m.retire && estIndisponible(m.etat) && (siteActuel(m.site) || m.site) === site) ajouter(m.immat || m.cle);
  }
  for (const j of journees) {
    if (!j || j.date !== date || !ETATS_RETENUS.includes(j.etat)) continue;
    for (const s of servicesDeJournee(j)) {
      if (s.site !== site || s.service !== "jour" || !situationDe(s.situation)?.vehicule) continue;
      ajouter(s.details?.vehicule, nomCourt(j.nom));
      if (s.soir?.changement?.vehicule) ajouter(s.soir.changement.vehicule, nomCourt(j.nom));
    }
  }
  return [...out.values()].sort((a, b) => Number(a.immobilise) - Number(b.immobilise) || a.plaque.localeCompare(b.plaque));
}

/** Réponse du matin nettoyée : { travail, motif } ou null */
export function nettoyerAnnonce(a) {
  if (!a || typeof a !== "object" || typeof a.travail !== "boolean") return null;
  if (a.travail) return { travail: true, motif: "" };
  const d = nettoyerDecision({ travaille: false, motif: a.motif, precision: a.precision });
  return { travail: false, motif: d.motif };
}
/** Applique les réponses du matin ; erreur si un véhicule n'a pas de réponse ou si un motif manque */
export function appliquerAnnonce(vehicules = [], reponses = {}) {
  const out = vehicules.map((v) => ({ ...v, reponse: nettoyerAnnonce(reponses?.[v.cle]) }));
  const manquants = out.filter((v) => !v.reponse);
  if (manquants.length) return { erreur: `Dites pour chaque camion s'il travaille aujourd'hui : ${manquants.slice(0, 6).map((v) => v.plaque).join(", ")}${manquants.length > 6 ? "…" : ""}.`, vehicules: out };
  const sansMotif = out.find((v) => !v.reponse.travail && String(v.reponse.motif || "").length < 3);
  if (sansMotif) return { erreur: `${sansMotif.plaque} : indiquez pourquoi il ne travaille pas.`, vehicules: out };
  return { erreur: null, vehicules: out };
}
export const messageAnnonceManquante = (site, n) =>
  `Avant de valider votre pointage, dites pour ${n > 1 ? `chacun des ${n} camions et engins` : "le camion"} de ${site} s'il travaille aujourd'hui ou non (étape « Camions du site »).`;
/** Décisions du soir tirées de l'annonce du matin (« tout s'est passé comme annoncé ») */
export function decisionsDepuisAnnonce(vehicules = []) {
  return Object.fromEntries(vehicules.filter((v) => v.annonce).map((v) => [v.cle, v.annonce.travail ? { travaille: true, duree: "journee", motif: "" } : { travaille: false, duree: null, motif: v.annonce.motif }]));
}
