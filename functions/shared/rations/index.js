// Rations calculées depuis le Pointage (cahier V1.1, §15 à §17) : logique pure, partagée entre l'application et les fonctions.
// Décisions de David du 02/11/2026 : 2 500 F en repos, en demi-journée et pour toute journée mixte (siège puis site, montée,
// descente, mission, deux sites) ; chauffeur sur site sans camion : rien, sauf justification via la RH auprès des Opérations
// et validation de la Direction, alors 2 500 F. Une présence seule ne vaut pas droit (RAT-01) : seule une journée confirmée
// par le responsable compte ; le reste apparaît à part, jamais caché dans un zéro (RAT-03).
import { circuitPour } from "../caisse/circuit.js";
import { calculerTotaux, optionsFrais } from "../caisse/montants.js";
import { nettoyerLigne, derniersWaves } from "../caisse/lignes.js";
import { waveValide } from "../caisse/groupe.js";
import { cleSansOrdre } from "../planning/index.js";
import { RAISON_FIN_ROTATION } from "../pointage/rotation.js";
import { droitRegul } from "./regularisation.js";
import { regleMaintenance } from "./maintenance.js";
import { MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_VILLA, MOTIF_BACHAGE, RATION_BACHAGE, MOTIF_CAMION_PARTAGE, MAX_JOURS_COMMISSION, FENETRE_COMMISSION_JOURS, joursCommission } from "../pointage/index.js";

/** Barèmes datés (REF-06) : un changement ajoute une ligne à venir, les journées passées gardent leur barème. Premier barème : décisions de David */
export const BAREMES = [{ depuis: "2026-11-03", plein: 5000, reduit: 2500 }];
const entierF = (x) => { const n = Number(String(x ?? "").replace(/[\s\u202F\u00A0]/g, "")); return Number.isInteger(n) ? n : 0; };
export const MONTANT_MAX_BAREME = 100000;
/** Barèmes en vigueur : le premier, plus ceux décidés à l'écran (pointage_config/baremes), du plus ancien au plus récent */
export const baremesDe = (doc) => [...BAREMES, ...(doc?.lignes || [])].sort((a, b) => a.depuis.localeCompare(b.depuis));
export const baremeDu = (date, baremes = BAREMES) => [...baremes].reverse().find((b) => b.depuis <= date) || null;

/** Nouveau barème : toujours à une date à venir, jamais rétroactif ; motif obligatoire, tout changement reste au journal */
export function ajouterBareme(doc, v, { aujourdhui, now, par }) {
  const depuis = String(v.depuis || "");
  const plein = entierF(v.plein); const reduit = entierF(v.reduit);
  const motif = String(v.motif || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depuis) || depuis <= aujourdhui) throw new Error("Choisissez une date à venir : un barème n'est jamais rétroactif.");
  if (plein <= 0 || reduit <= 0 || plein > MONTANT_MAX_BAREME) throw new Error("Montants invalides.");
  if (reduit > plein) throw new Error("Le montant réduit ne peut pas dépasser le montant plein.");
  if (motif.length < 4) throw new Error("Indiquez le motif du changement.");
  if (baremesDe(doc).some((b) => b.depuis === depuis)) throw new Error("Un barème existe déjà à cette date : annulez-le d'abord.");
  const ligne = { depuis, plein, reduit, motif, par, at: now };
  return { lignes: [...(doc?.lignes || []), ligne], journal: [...(doc?.journal || []), { action: "ajout", ...ligne }] };
}
/** Un barème pas encore entré en vigueur peut être annulé ; une fois commencé, on le remplace par un nouveau */
export function annulerBareme(doc, depuis, { aujourdhui, now, par }) {
  const ligne = (doc?.lignes || []).find((b) => b.depuis === depuis);
  if (!ligne) throw new Error("Barème introuvable.");
  if (depuis <= aujourdhui) throw new Error("Ce barème est déjà entré en vigueur : ajoutez-en un nouveau.");
  return { lignes: doc.lignes.filter((b) => b.depuis !== depuis), journal: [...(doc.journal || []), { action: "annulation", depuis, plein: ligne.plein, reduit: ligne.reduit, par, at: now }] };
}
export const SITE_SIEGE = "Siège LS";
export const HORS_SITE = "Hors site";
export const MAX_LIGNES_LOT = 400;

export const estChauffeur = (fonction, poste) => poste === "chauffeur" || /CONDUC|CHAUFF|OP[EÉ]RATEUR/i.test(String(fonction || ""));

const droit = (montant, raison) => ({ sorte: "droit", montant, raison });
const sansDroit = (raison) => ({ sorte: "sans_droit", montant: 0, raison });
const aConfirmer = (raison) => ({ sorte: "a_confirmer", montant: null, raison });

/** Droit d'une journée ; `chauffeur` : la personne relève de la règle « sans camion » */
export function droitJour(j, { chauffeur = false, baremes = BAREMES } = {}) {
  if (j.site === SITE_SIEGE) return sansDroit("Siège : pas de ration");
  if (j.etat !== "validee") return aConfirmer(j.situation ? "Journée pas encore confirmée par le responsable" : "Situation non déclarée");
  const b = baremeDu(j.date, baremes);
  if (!b) return aConfirmer("Aucun barème à cette date");
  switch (j.situation) {
    // Le soir, le chauffeur confirme sa journée avec le compteur (Mme SOULAMA, 12/12/2026) ; camion tombé en panne : ration réduite
    case "en_fonction_camion":
      if (j.soir?.etat !== "declaree") return aConfirmer("Fin de journée non pointée");
      return j.soir?.panne ? droit(b.reduit, "Camion en panne (déclaré le soir)") : droit(b.plein, "En fonction");
    case "sans_camion":
      if (!chauffeur) return droit(b.plein, "En fonction");
      // Ration à rétablir (20/12/2026) : la case cochée par le chauffeur et confirmée par le superviseur décide
      { const rg = droitRegul(j, b); if (rg) return rg; }
      if (j.details?.motif === "Camion en panne") return droit(b.reduit, "Camion en panne");
      // Chauffeur sans son camion (16/12/2026) : agent de bennage ou commissionné par un superviseur = ration pleine ;
      // repos à la villa = ration de repos ; les courses du superviseur : 2 jours au plus (contrôle dans calculerRations)
      if (j.details?.motif === MOTIF_BENNAGE) return droit(b.plein, "Agent de bennage");
      if (j.details?.motif === MOTIF_COMMISSION) return droit(b.plein, `Commissionné par un superviseur${j.details.superviseurCommission ? ` (${j.details.superviseurCommission})` : ""}`);
      if (j.details?.motif === MOTIF_VILLA) return droit(b.reduit, "Repos à la villa");
      // Bâchage / débâchage (23/12/2026) : 1 000 F, montant fixe
      if (j.details?.motif === MOTIF_BACHAGE) return droit(RATION_BACHAGE, "Bâcheur / Débâcheur");
      // Tongon (17/12/2026) : deux chauffeurs ne touchent pas 5 000 F sur le même camion : le deuxième touche 2 500 F
      if (j.details?.motif === MOTIF_CAMION_PARTAGE) return droit(b.reduit, `Deuxième chauffeur sur le camion${j.details.camionPartage ? ` ${j.details.camionPartage}` : ""}`);
      // Toute personne sur site a une ration, seul le montant change (Mme SOULAMA, 20/12/2026) : un chauffeur sans camion pour
      // une autre raison (attente, aide, travail sans camion…) touche la ration réduite ; le superviseur peut corriger la raison
      // ou le montant avant l'envoi ; une exception validée par la Direction donne la ration pleine.
      if (j.exception?.etat === "validee") return droit(b.plein, "Sans camion : exception validée par la Direction");
      return droit(b.reduit, `Sans camion sur site${j.details?.motif ? ` (${j.details.motif})` : ""}`);
    case "repos": return droit(b.reduit, "Repos sur site");
    case "malade": return !j.site || j.site === HORS_SITE ? sansDroit("Malade hors site") : droit(b.reduit, "Malade sur site");
    case "mission": case "mixte": return droit(b.reduit, "Journée mixte");
    case "demi_journee": return droit(b.reduit, "Demi-journée");
    case "conge": return sansDroit("Congé ou permission");
    // « Autre » sur un site (Mme SOULAMA, 02/01/2027) : toute personne sur site a une ration, seul le montant change ;
    // même montant que « sur site sans camion » : ration pleine, réduite pour un chauffeur (pleine avec l'exception validée)
    case "autre": {
      if (!j.site) return aConfirmer("Situation à préciser");
      const precision = String(j.details?.commentaire || j.commentaire || "").trim().slice(0, 60);
      const raison = `Autre${precision ? ` (${precision})` : ""}`;
      if (!chauffeur || j.exception?.etat === "validee") return droit(b.plein, raison);
      return droit(b.reduit, `${raison} : chauffeur sans camion`);
    }
    default: return aConfirmer("Situation à préciser");
  }
}

/** Camion de la ligne : celui de la journée, sinon les cas sans camion acceptés par la Caisse */
const enginDe = (j) => j.details?.vehicule || (j.situation === "malade" ? "Malade" : "Pas de camion");

/** Calcul d'un site sur une période ; `posteDe(nom)` : poste du planning ; `engages` : clés date_cle déjà dans un lot actif ; `corriges` : clé → montant */
export function calculerRations(jours, { site, du, au, posteDe = () => "", engages = new Set(), baremes = BAREMES, corriges = new Map(), envoyes = new Map(), sanctionDe = () => null, finRotation = () => false, maintenanceDe = () => null, reparationDe = () => null, aujourdhui = "" }) {
  const r = { droits: [], aConfirmer: [], sansDroit: [], dejaEngages: [], total: 0 };
  // Courses pour un superviseur : au-delà de 2 jours sur 14 jours glissants, pas de ration (16/12/2026)
  const parCle = new Map();
  for (const j of jours) { if (!parCle.has(j.cle)) parCle.set(j.cle, []); parCle.get(j.cle).push(j); }
  for (const j of jours) {
    if (j.site !== site || j.date < du || j.date > au) continue;
    if (j.situation === "sans_camion" && j.details?.motif === MOTIF_COMMISSION && joursCommission(parCle.get(j.cle) || [], j.date).length >= MAX_JOURS_COMMISSION) {
      r.sansDroit.push({ id: j.id, date: j.date, cle: j.cle, nom: j.nom, poste: j.fonction || posteDe(j.nom), engin: enginDe(j), situation: j.situation, sorte: "sans_droit", montant: 0,
        raison: `Courses pour un superviseur : plus de ${MAX_JOURS_COMMISSION} jours sur ${FENETRE_COMMISSION_JOURS} jours` });
      continue;
    }
    const poste = posteDe(j.nom);
    const chauffeur = estChauffeur(j.fonction, poste);
    // Sanction validée par la Direction ce jour-là : aucun droit (David, 10/11/2026)
    const sanction = sanctionDe(j.nom, j.date);
    const calcule = sanction ? { sorte: "sans_droit", montant: 0, raison: `Sanction : ${sanction.libelle}` } : droitJour(j, { chauffeur, baremes });
    // Rotation (15/12/2026) : un chauffeur sort de la liste des rations au 15e jour de présence de sa rotation
    const rot = chauffeur && calcule.sorte === "droit" && finRotation(j) ? { sorte: "sans_droit", montant: 0, raison: RAISON_FIN_ROTATION, rotation: true } : calcule;
    // Service Maintenance (26/12/2026) : pointage du matin et du soir, et au moins une saisie dans la journée
    const m = maintenanceDe(j, poste);
    const brut0 = m ? regleMaintenance(j, rot, { saisies: m.saisies, aujourdhui: aujourdhui || new Date().toISOString().slice(0, 10) }) : rot;
    // Réparation à confirmer (30/12/2026) : le chauffeur de la panne qui n'a pas répondu, le superviseur après 72 h → « à confirmer »
    const rep = brut0.sorte === "droit" ? reparationDe(j.nom) : null;
    const brut = rep ? { sorte: "a_confirmer", montant: 0, raison: `Ration en attente : ${rep.texte}`, reparation: rep.id } : brut0;
    // Journée corrigée après paiement puis revenue au calcul : le montant décidé par la Finance prime sur le pointage
    const corrige = brut.sorte === "droit" ? corriges.get(`${j.date}_${j.cle}`) : undefined;
    const d = corrige === undefined ? brut : { ...brut, montant: corrige, raison: `${brut.raison} (montant corrigé)`, corrige: true };
    const l = { id: j.id, date: j.date, cle: j.cle, nom: j.nom, poste: j.fonction || poste, engin: enginDe(j), situation: j.situation || "", ...d,
      exceptionPossible: chauffeur && j.situation === "sans_camion" && j.etat === "validee", exception: j.exception || null };
    // Une journée déjà engagée (lot actif, ou payée en dehors de l'application : v605) ne repart jamais, même « à confirmer »
    // v633 (31/12/2026) : une journée déjà envoyée affiche le montant réellement envoyé (modifié par le superviseur) et le n° de
    // la demande, plus le montant du barème (le superviseur croyait que son 1 000 F était revenu à 2 500 F et renvoyait le lot)
    if ((d.sorte === "droit" || d.sorte === "a_confirmer") && engages.has(`${j.date}_${j.cle}`)) {
      const e = envoyes.get(`${j.date}_${j.cle}`);
      r.dejaEngages.push(e && typeof e.montant === "number"
        ? { ...l, montant: e.montant, ...(e.num ? { demandeNum: e.num } : {}), ...(e.montant !== d.montant ? { montantCalcule: d.montant, raison: `${l.raison || ""} · montant envoyé ${e.montant.toLocaleString("fr-FR")} F (calculé ${Number(d.montant || 0).toLocaleString("fr-FR")} F)`.replace(/^ · /, "") } : {}) }
        : l);
    }
    else if (d.sorte === "droit") { r.droits.push(l); r.total += d.montant; }
    else if (d.sorte === "a_confirmer") r.aConfirmer.push(l);
    else r.sansDroit.push(l);
  }
  const ordre = (a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom);
  [r.droits, r.aConfirmer, r.sansDroit, r.dejaEngages].forEach((x) => x.sort(ordre));
  return r;
}

// ---------------------------------------------------------------- Exception « sans camion »
export const ETATS_EXCEPTION = {
  rh: "Justifiée par la RH, à transmettre par les Opérations",
  operations: "Transmise, à valider par la Direction",
  validee: "Validée par la Direction",
  refusee: "Refusée par la Direction",
};
/** Actions ouvertes à cette personne ; `u` = { rh, ops, direction } */
export function actionsException(e, u) {
  if (!e || e.etat === "refusee") return u.rh && !e?.etat ? ["justifier"] : [];
  if (e.etat === "rh") return u.ops ? ["transmettre", "refuser"] : [];
  if (e.etat === "operations") return u.direction ? ["valider", "refuser"] : [];
  return [];
}
/** Étape suivante de l'exception ; le motif est obligatoire pour justifier et pour refuser */
export function avancerException(e, action, u, { now, par, motif = "" }) {
  if (!actionsException(e, u).includes(action)) throw new Error("Cette action n'est pas possible à cette étape.");
  const m = String(motif || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (["justifier", "refuser"].includes(action) && m.length < 4) throw new Error("Indiquez le motif.");
  const etat = { justifier: "rh", transmettre: "operations", valider: "validee", refuser: "refusee" }[action];
  return { etat, ...(action === "justifier" ? { motif: m } : { motif: e.motif }), histo: [...(e?.histo || []), { at: now, par, action, motif: m }] };
}

// ---------------------------------------------------------------- Demande de caisse du lot (CAI-01)
/** Demande de type ration ; elle suit le circuit de la Caisse : N1 (TRAORE IBRAHIMA), RH (Mme SORO, depuis le 30/11/2026), RAF (Finance), validation finale */
export function demandeDuLot(lot, { config, now, demandeur, mode, wave = "" }) {
  const lignes = lot.lignes.map((l) => nettoyerLigne({ date: l.date, benef: l.nom, poste: l.poste, engin: l.engin, mt: l.montant, wave: l.wave }, "ration"));
  // Payée sur le numéro Wave de chaque personne quand toutes les lignes en ont un (13/12/2026)
  const parPersonne = lignes.length > 0 && lignes.every((l) => l.wave);
  const { montant, frais, total } = calculerTotaux(lignes, mode, config.fraisPct, optionsFrais(config, { lignes }));
  const { etapes, palier } = circuitPour("Opération", total, config, "ration", [lot.site]);
  const camions = [...new Set(lignes.map((l) => l.engin).filter((x) => !/^(PAS DE CAMION|MALADE)$/.test(x)))];
  const type = (config.types || []).find((t) => t.k === "ration");
  const date = new Date(now).toISOString().slice(0, 10);
  return {
    type: "ration", typeNom: type?.nom || "Ration", poste: type?.poste || "", service: "Opération", sites: [lot.site], site: lot.site, date, mois: date.slice(0, 7),
    objet: lot.complementDe ? `Complément de ration ${lot.site} (correction de ${lot.complementDe})` : `Rations ${lot.site} du ${lot.du} au ${lot.au}`, camions, camion: camions.join(", "), lignes, montant, frais, total, mode,
    benef: parPersonne ? `Chaque personne, sur son numéro Wave (${new Set(lignes.map((l) => l.benef)).size})` : demandeur.nom, groupe: [], beneficiaires: [...new Set(lignes.map((l) => l.benef))], wave: parPersonne ? "" : wave, executant: "", executantNom: "",
    obs: `Lot calculé par le Pointage ; ${parPersonne ? "payé sur le numéro Wave de chaque personne" : "remise par le superviseur"}. ${noteMontants(lot.lignes)}`,
    modele: "", fournisseur: "Rations du personnel", cause: "", devis: "", palier: palier?.nom || "", proformas: [], sansProforma: false, motifSansProforma: "",
    origine: { module: "pointage", id: lot.id, type: "lot_rations", typeNom: "Lot de rations (Pointage)", ...(lot.ajustement ? { ajustement: lot.ajustement } : {}) },
    num: lot.num, photos: [], circuit: etapes, etape: 0, statut: "attente", refus: null, demandeur, paiement: null, recuPaiement: null, justificatif: null, annulation: null,
    createdAt: now, updatedAt: now, histo: [{ at: now, by: demandeur, action: `Lot de rations ${lot.id} envoyé par le Pointage`, note: "" }],
  };
}

/**
 * Rations du jour par oui / non (réorganisation du 12/12/2026) : le superviseur retire du lot les journées qu'il ne
 * demande pas (ex. personne nourrie par le client). Les journées retirées ne sont pas engagées : elles restent au calcul.
 * @returns { droits, total, exclus } — exclus = [{ id, date, cle, nom }]
 */
export function retirerDuLot(r, idsExclus = []) {
  const ids = new Set((Array.isArray(idsExclus) ? idsExclus : []).map(String));
  const droits = (r?.droits || []).filter((l) => !ids.has(String(l.id)));
  const exclus = (r?.droits || []).filter((l) => ids.has(String(l.id))).map(({ id, date, cle, nom }) => ({ id, date, cle, nom }));
  return { droits, exclus, total: droits.reduce((s, l) => s + (Number(l.montant) || 0), 0) };
}

// ---------------------------------------------------------------- Montants confirmés par le superviseur (Mme SOULAMA, 13/12/2026)
// « Avant l'envoi vers la Caisse, le superviseur doit confirmer les différents montants ou pouvoir les modifier. »
export const MESSAGE_CONFIRMER_MONTANTS = "Confirmez les montants avant l'envoi : cochez « Je confirme les montants de chaque personne ».";
const fcfa = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
/**
 * Montants modifiés par le superviseur : `modifs` = { [id de la journée]: { montant, motif } }. Un montant différent du
 * calcul exige un motif (4 caractères au moins) ; il reste tracé (montantCalcule, motifMontant). Pour ne rien demander,
 * on répond « Non » : un montant nul est refusé. Lève une Error lisible.
 */
export function appliquerMontants(r, modifs = {}) {
  const m = modifs && typeof modifs === "object" ? modifs : {};
  const droits = (r?.droits || []).map((l) => {
    const x = m[String(l.id)];
    const brut = x && typeof x === "object" ? x.montant : x;
    if (brut === undefined || brut === null || String(brut).trim() === "") return l;
    const montant = Math.round(Number(String(brut).replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")));
    const qui = `${l.nom} (${String(l.date || "").split("-").reverse().join("/")})`;
    if (!Number.isFinite(montant) || montant <= 0) throw new Error(`${qui} : montant invalide. Pour ne pas demander de ration, répondez « Non ».`);
    if (montant > MONTANT_MAX_BAREME) throw new Error(`${qui} : ${fcfa(montant)} dépasse le plafond de ${fcfa(MONTANT_MAX_BAREME)} par journée.`);
    if (montant === Number(l.montant)) return l;
    const motif = String((x && typeof x === "object" ? x.motif : "") || "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (motif.length < 4) throw new Error(`${qui} : indiquez le motif du changement de montant (${fcfa(l.montant)} → ${fcfa(montant)}).`);
    return { ...l, montant, montantCalcule: Number(l.montant), motifMontant: motif, raison: `${l.raison || ""} · montant modifié par le superviseur (${fcfa(l.montant)} → ${fcfa(montant)}) : ${motif}`.replace(/^ · /, "") };
  });
  return { ...r, droits, total: droits.reduce((s, l) => s + (Number(l.montant) || 0), 0) };
}
/** Champs d'une ligne gardés dans le lot */
export const ligneDuLot = ({ date, cle, nom, poste, engin, situation, montant, raison, corrige, montantCalcule, motifMontant, wave }) =>
  ({ date, cle, nom, poste, engin, situation, montant, raison, ...(wave ? { wave } : {}), ...(corrige ? { corrige } : {}), ...(montantCalcule != null ? { montantCalcule, motifMontant } : {}) });

// ---------------------------------------------------------------- Un numéro Wave par personne (Mme SOULAMA, 13/12/2026)
// « Les rations sont payées sur chaque numéro de téléphone : 1 personne, 1 numéro, 1 ration. »
export const chiffresTel = (w) => String(w || "").replace(/\D/g, "");
/** Numéros déjà connus dans l'application (lignes de ration, paiements groupés) : clé exacte et clé « mots dans le désordre » */
export function annuaireWaves(demandes, personnel = []) {
  const exact = derniersWaves(demandes, personnel);
  const desordre = new Map();
  for (const [k, w] of exact) { const c = cleSansOrdre(k); if (!desordre.has(c)) desordre.set(c, w); }
  // v580 (25/12/2026) : le numéro Wave retenu pour la personne (Paramètres, correction) passe avant tout ; puis le dernier
  // numéro Wave payé ; son téléphone seulement à défaut (un numéro de contact n'est pas forcément son compte Wave)
  const fiches = new Map();
  const tels = new Map();
  // v582 : numéro confirmé par la personne elle-même (trois confirmations) : il passe avant tout et ne se change pas
  const confirmes = new Map();
  for (const p of personnel || []) {
    if (!p?.nom) continue;
    const w = chiffresTel(p.wave); if (waveValide(w)) fiches.set(cleSansOrdre(p.nom), w);
    if (waveValide(w) && p.waveConfirme) confirmes.set(cleSansOrdre(p.nom), w);
    const t = chiffresTel(p.telephone); if (waveValide(t)) tels.set(cleSansOrdre(p.nom), t);
  }
  return { exact, desordre, fiches, tels, confirmes };
}
export function waveConnu(annuaire, nom) {
  if (!annuaire || !nom) return "";
  const k = String(nom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  return annuaire.confirmes?.get(cleSansOrdre(nom)) || annuaire.fiches?.get(cleSansOrdre(nom)) || annuaire.exact?.get(k) || annuaire.desordre?.get(cleSansOrdre(nom)) || annuaire.tels?.get(cleSansOrdre(nom)) || "";
}
/** Numéro proposé pour chaque ligne du calcul (celui déjà connu dans l'application) */
export const avecWavesConnus = (droits, annuaire) => (droits || []).map((l) => {
  const confirme = annuaire?.confirmes?.get(cleSansOrdre(l.nom));
  return confirme ? { ...l, wave: confirme, waveConfirme: true } : { ...l, wave: l.wave || waveConnu(annuaire, l.nom) };
});
/**
 * Numéro Wave de chaque ligne du lot : celui saisi par le superviseur (`saisies` = { [nom en clé sans ordre]: numéro }),
 * sinon celui déjà connu. Exige un numéro valable par personne et jamais le même numéro pour deux personnes.
 * Lève une Error lisible.
 */
export function appliquerWaves(droits, saisies = {}, annuaire = null) {
  const s = saisies && typeof saisies === "object" ? saisies : {};
  const lignes = (droits || []).map((l) => {
    const confirme = annuaire?.confirmes?.get(cleSansOrdre(l.nom));
    if (confirme) return { ...l, wave: confirme, waveConfirme: true };
    const saisi = chiffresTel(s[cleSansOrdre(l.nom)]);
    return { ...l, wave: saisi || chiffresTel(l.wave) || waveConnu(annuaire, l.nom) };
  });
  const manquants = [...new Set(lignes.filter((l) => !waveValide(l.wave)).map((l) => l.nom))];
  if (manquants.length) throw new Error(`Numéro Wave manquant ou faux (10 chiffres commençant par 0) pour : ${manquants.join(", ")}. Une personne = un numéro = une ration.`);
  const parNumero = new Map();
  for (const l of lignes) {
    const c = cleSansOrdre(l.nom);
    const deja = parNumero.get(l.wave);
    if (deja && deja.cle !== c) throw new Error(`Le numéro ${l.wave} est donné à deux personnes (${deja.nom} et ${l.nom}) : une personne = un numéro.`);
    parNumero.set(l.wave, { cle: c, nom: l.nom });
  }
  return lignes;
}
/** Note de la demande de Caisse : montants confirmés par le superviseur, et ceux qu'il a modifiés */
export function noteMontants(lignes = []) {
  const modifiees = lignes.filter((l) => l.montantCalcule != null && Number(l.montantCalcule) !== Number(l.montant));
  if (!modifiees.length) return "Montants confirmés par le superviseur.";
  const detail = modifiees.map((l) => `${l.nom} (${String(l.date || "").split("-").reverse().join("/")}) ${fcfa(l.montantCalcule)} → ${fcfa(l.montant)} : ${l.motifMontant}`).join(" ; ");
  return `Montants confirmés par le superviseur ; ${modifiees.length} modifié(s) : ${detail}`.slice(0, 1500);
}

// ---------------------------------------------------------------- Regroupement (Mme SOULAMA, 13/12/2026)
// « S'il y a déjà des demandes de son site en caisse, cette demande peut être ajoutée s'il n'y a pas eu encore de validation
//   et que la demande est encore au niveau de la demande. S'il y a déjà eu des validations, impossible. »
export const MESSAGE_DEJA_VALIDEE = "Cette demande a déjà reçu une validation (ou n'est plus en attente) : on ne peut plus y ajouter de rations. Faites une nouvelle demande.";
/** Demande de ration du Pointage qui peut encore recevoir des rations : même site, aucune validation, rien de payé */
export function demandeRegroupable(d, site) {
  if (!d || d.type !== "ration" || d.origine?.type !== "lot_rations" || d.origine?.ajustement || d.entrainement) return false;
  if (d.statut !== "attente" || Number(d.etape || 0) !== 0) return false;
  if ((d.circuit || []).some((e) => e?.fait)) return false;
  if (d.paiement || (d.acomptes || []).length || d.infos?.attente) return false;
  return String(d.site || "") === String(site || "");
}
/**
 * Regroupement (Mme SOULAMA, 13/12/2026) : « à condition que ce ne soit pas les mêmes personnes le même jour ».
 * Lignes nouvelles dont la personne (mêmes mots du nom, dans n'importe quel ordre) est déjà dans le lot à la même date.
 */
export function doublonsAvecLot(lignesLot = [], nouvelles = []) {
  const deja = new Set((lignesLot || []).map((l) => `${l.date}|${cleSansOrdre(l.nom)}`));
  return (nouvelles || []).filter((l) => deja.has(`${l.date}|${cleSansOrdre(l.nom)}`));
}
export const texteDoublonsLot = (lignes) => `Déjà dans cette demande le même jour : ${lignes.map((l) => `${l.nom} (${String(l.date || "").split("-").reverse().join("/")})`).join(", ")}. Répondez « Non » pour ces personnes, puis renvoyez.`;
/**
 * Journée d'une personne confirmée par son superviseur après l'envoi des rations du site (13/12/2026) : la demande où
 * l'ajouter = demande regroupable du même site qui contient déjà ce jour-là (la plus récente) ; sinon aucune.
 */
export function demandePourJournee(demandes = [], lots = {}, { site, date }) {
  return (demandes || []).filter((d) => demandeRegroupable(d, site) && (lots[d.origine?.id]?.lignes || []).some((l) => l.date === date))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
}

/** Lot après ajout de nouvelles lignes (journées pas encore engagées) */
/**
 * « Non » du superviseur gardé (signalement de Tongon, 01/01/2027 : « lorsque je décoche pour ne pas leur attribuer de
 * ration, au moment de lancer la demande, leurs noms se recochent automatiquement ») : les journées répondues « Non » à
 * l'envoi d'un lot (`lot.exclus`) restent « Non » au calcul suivant et ne sont jamais ajoutées d'office à une demande.
 * Le superviseur peut toujours les repasser à « Oui » lui-même.
 */
export function indexExclus(lots = []) {
  const idx = new Map();
  for (const lot of lots || []) {
    for (const x of lot?.exclus || []) {
      const info = { num: lot.num || "", at: lot.at || 0 };
      if (x?.id) idx.set(`id:${x.id}`, info);
      if (x?.date && x?.cle) idx.set(`j:${x.date}|${x.cle}`, info);
    }
  }
  return idx;
}
export const exclusDe = (idx, l) => (idx && l ? idx.get(`id:${l.id}`) || idx.get(`j:${l.date}|${l.cle}`) || null : null);
/** Lignes du calcul marquées `exclu` (n° de la demande où le « Non » a été donné) */
export function marquerExclus(droits = [], idx) {
  return (droits || []).map((l) => { const e = exclusDe(idx, l); return e ? { ...l, exclu: e.num || true } : l; });
}
export function lotAvecAjout(lot, nouvelles, { now, par, exclus = [] }) {
  const lignes = [...(lot.lignes || []), ...nouvelles];
  const dates = lignes.map((l) => l.date).filter(Boolean).sort();
  return {
    ...lot, lignes, total: lignes.reduce((s, l) => s + (Number(l.montant) || 0), 0),
    du: dates[0] || lot.du, au: dates[dates.length - 1] || lot.au,
    exclus: [...(lot.exclus || []), ...exclus],
    ajouts: [...(lot.ajouts || []), { at: now, par, lignes: nouvelles.length, total: nouvelles.reduce((s, l) => s + (Number(l.montant) || 0), 0) }],
  };
}
/** Demande de la Caisse recalculée sur le lot regroupé : même numéro, même demandeur, même circuit (toujours au début) */
export function demandeAvecAjout(d, lot, { config, now, par, nb }) {
  const neuve = demandeDuLot(lot, { config, now: d.createdAt || now, demandeur: d.demandeur, mode: d.mode, wave: d.wave || "" });
  return {
    ...d, lignes: neuve.lignes, montant: neuve.montant, frais: neuve.frais, total: neuve.total, camions: neuve.camions, camion: neuve.camion,
    beneficiaires: neuve.beneficiaires, benef: neuve.benef, wave: neuve.wave, objet: neuve.objet, obs: neuve.obs, circuit: neuve.circuit, palier: neuve.palier, etape: 0, updatedAt: now,
    histo: [...(d.histo || []), { at: now, by: par, action: `${nb} ration(s) ajoutée(s) par le Pointage (regroupement)`, note: "" }],
  };
}
