// =============================================================
// Rations (cahier V1.1, §15 à §17) : calcul depuis les journées confirmées du Pointage, exception « sans camion », lot envoyé en Caisse.
// Logique pure : shared/rations/index.js. Collections écrites uniquement ici :
//   pointage_config/baremes      { lignes, journal } : barèmes décidés par la Direction, toujours à une date à venir (REF-06)
//   rations_lots/{id}            { site, du, au, lignes, total, demande, num, par, at } : photographie du lot
//   rations_droits/{date}_{cle}  { lot, demande, montant, libere } : un droit journalier engagé une seule fois (RAT-02, CAI-05)
//   rations_lots/{id}.remise     réceptions sur site, émargements, retours, clôture (shared/rations/remise.js)
//   rations_emargements/{lot}_{cle} { lot, cle, nom, montant, dates, signature, par, at } : preuve nominative (CAI-04)
//   rations_ajustements/{id}     correction après paiement, liée à son lot (COR-01, shared/rations/ajustements.js)
// Un complément validé devient un mini-lot (complementDe) avec sa demande de Caisse ; un trop payé revient par `retour_ration`.
// Sans réseau, réception et émargement attendent sur le téléphone (src/pointage/attente-service.js) et partent avec le code personnel.
// Ce que le serveur ne peut pas retenir à l'arrivée n'est jamais perdu : il reste dans remise.tentatives, signature comprise.
// Une demande rejetée ou annulée libère ses journées pour un nouveau lot. L'argent reste à la Caisse : le lot crée une demande de
// ration qui suit son circuit (N1, RAF, validation finale) ; rien n'est payé ici. Une journée non remise est libérée à la clôture du lot.
// =============================================================
import { lireIndexRotations } from "./rotations.js";
import { marquerDemandesEnvoyees } from "./rations-demandes.js";
import { regleMaintenancePour } from "./rations-maintenance.js";
import { blocageReparationPour } from "./reparations-blocage.js";
import { texteBlocageReparation } from "./shared/maintenance/reparation.js";
import { auDelaDeLaRotation, clePersonne as clePersonneRotation } from "./shared/pointage/rotation.js";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { siteActuel } from "./shared/sites.js";
import { calculerRations, demandeDuLot, actionsException, avancerException, MAX_LIGNES_LOT, baremesDe, ajouterBareme, annulerBareme, retirerDuLot, appliquerMontants, ligneDuLot, annuaireWaves, avecWavesConnus, appliquerWaves, MESSAGE_CONFIRMER_MONTANTS, doublonsAvecLot, texteDoublonsLot, demandePourJournee,
  demandeRegroupable, lotAvecAjout, demandeAvecAjout, MESSAGE_DEJA_VALIDEE, indexExclus, exclusDe, marquerExclus } from "./shared/rations/index.js";
import { fusionnerConfig, avecEtat, estMobileMoney, cleCompteur, formaterNumero, modesPermis, MESSAGE_RATION_WAVE } from "./shared/caisse/index.js";
import { fusionnerConfigPointage, estResponsableNomme, horloge } from "./shared/pointage/index.js";
import { peutValiderSite, messageValidateur, validateursDuSite, mobilesDuSite, suppleantsDuSite } from "./shared/pointage/validateurs.js";
import { avecSitesMobiles } from "./pointage-mobiles.js";
import { indexPlanning, clePlanning, cleSansOrdre } from "./shared/planning/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { exigerDeverrouillage, verifierCodePersonnel } from "./code-personnel.js";
import { ajouterReception, emarger, declarerRetour, confirmerRetour, cloturer, bilanRemise, etatRemise, personnesDuLot, remiseDe, blocagesCloture, signatureValide, MAX_FEUILLES } from "./shared/rations/remise.js";
import { dateDeclaration } from "./shared/pointage/attente.js";
import { proposerAjustement, deciderAjustement, lotDuComplement, reglerRemboursement, abandonnerRemboursement } from "./shared/rations/ajustements.js";
import { journaliser } from "./journal-notifications.js";
import { retenirWaves } from "./waves-caisse.js";
import { COMPTES, montantPaye, resteAPayer } from "./shared/caisse/index.js";
import { lireSanctions } from "./sanctions-blocage.js";
import { doublonsDe } from "./doublons-demandes.js";
import { clePersonne as cleDoublon, texteDoublons } from "./shared/caisse/doublons.js";
import { sanctionLe } from "./shared/rh/sanctions.js";
import { droitEngage, peutMarquerHorsApp, peutAnnulerHorsApp, controlerPeriodeHors, lignesHorsApp, controlerMarquageHors, totalHors, droitHors, messageHorsApp, MAX_JUSTIFICATIFS_HORS } from "./shared/rations/hors-application.js";

const db = () => getFirestore();
class ErreurRation extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRation(code, m); };
const dateIso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : refus("Période invalide.", "invalid-argument"));

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || null, support: t.t === true };
}
/** Droits de la personne : préparer le lot, justifier (RH), transmettre (Opérations), valider (Direction, jamais le support) */
async function droitsDe(u) {
  const pointage = await avecSitesMobiles(fusionnerConfigPointage((await db().doc("pointage_config/config").get()).data()));
  const ops = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const direction = u.c === "DG" && !u.support;
  const nomme = estResponsableNomme(u.nom);
  const general = !nomme && pointage.superviseurUids.includes(u.uid);
  return {
    // La RH ne prépare pas les rations (13/12/2026) : les superviseurs du site ; valideur désigné par site (14/12/2026)
    preparer: direction || u.support || general || pointage.validateurUids.includes(u.uid),
    // Envoi des rations d'un site : son valideur désigné (la Direction le supplée), sinon tout responsable du Pointage
    preparerSite: (site) => peutValiderSite({ uid: u.uid, direction: direction || u.support, general }, pointage, site),
    messageSite: (site) => messageValidateur(pointage, site),
    pointage,
    rh: nomme || direction || u.support,
    ops: ["OPS", "N1"].includes(u.c) || ops.responsables.some((x) => x.uid === u.uid),
    direction,
  };
}

/** Journées engagées dans un lot dont la demande n'est ni rejetée ni annulée, et montants corrigés qui restent attachés aux journées */
async function etatDroits(du, au) {
  const snap = await db().collection("rations_droits").where("date", ">=", du).where("date", "<=", au).get();
  const engages = new Set();
  const corriges = new Map();
  const envoyes = new Map();
  for (const d of snap.docs) {
    if (typeof d.data().montantCorrige === "number") corriges.set(d.id, d.data().montantCorrige);
    const dem = d.data().demande ? (await db().doc(`demandes/${d.data().demande}`).get()).data() : null;
    if (droitEngage(d.data(), dem)) {
      engages.add(d.id);
      // v633 : montant réellement envoyé et n° de la demande, affichés dans « Déjà dans un lot »
      if (typeof d.data().montant === "number") envoyes.set(d.id, { montant: d.data().montant, num: dem?.num || "" });
    }
  }
  return { engages, corriges, envoyes };
}

const refBaremes = () => db().doc("pointage_config/baremes");

export async function calcul(v) {
  const site = String(v.site || "").slice(0, 80);
  const du = dateIso(v.du); const au = dateIso(v.au);
  if (!site || au < du) refus("Choisissez un site et une période.", "invalid-argument");
  const jours = (await db().collection("pointage_jours").where("date", ">=", du).where("date", "<=", au).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const index = indexPlanning((await db().collection("planning").get()).docs.map((d) => d.data()));
  const posteDe = (nom) => index.get(clePlanning(nom))?.poste || "";
  const baremes = baremesDe((await refBaremes().get()).data());
  const sanctions = await lireSanctions();
  const sanctionDe = (nom, date) => sanctionLe(sanctions, nom, date);
  // Rotation des chauffeurs (15/12/2026) : au-delà de 14 jours de présence dans la rotation, plus de ration
  const rotations = await lireIndexRotations({ au, joursAvant: Math.max(75, Math.round((Date.parse(au) - Date.parse(du)) / 864e5) + 60) });
  const finRotation = (j) => auDelaDeLaRotation(rotations.get(clePersonneRotation(j.nom)), j.date);
  // Service Maintenance (26/12/2026) : pointage du matin et du soir, et au moins une saisie dans la journée
  const maintenanceDe = await regleMaintenancePour(du, au);
  // Réparation à confirmer (30/12/2026) : ration en attente pour le chauffeur de la panne, et pour le superviseur après 72 h
  const bloque = await blocageReparationPour();
  const reparationDe = (nom) => { const b = bloque(nom); return b ? { id: b.id, texte: texteBlocageReparation(b) } : null; };
  const aujourdhui = horloge(Date.now()).date;
  return { site, du, au, baremes, r: calculerRations(jours, { site, du, au, posteDe, baremes, sanctionDe, finRotation, maintenanceDe, reparationDe, aujourdhui, ...(await etatDroits(du, au)) }) };
}

/** Numéros Wave déjà connus dans l'application (lignes de ration, paiements groupés des 400 derniers jours) */
export async function lireAnnuaireWaves() {
  const depuis = Date.now() - 400 * 864e5;
  const [snap, pers] = await Promise.all([
    db().collection("demandes").where("createdAt", ">=", depuis).select("lignes", "groupe", "createdAt", "statut", "entrainement").get(),
    db().doc("caisse_config/personnel").get(),
  ]);
  return annuaireWaves(snap.docs.map((d) => d.data()), (pers.exists && pers.data()?.personnel) || []);
}

/** Calcul proposé, sans rien écrire */
async function apercuRations(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  if (!droits.preparer && !droits.ops && !["RAF", "CAISSE"].includes(u.c)) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const { r, baremes } = await calcul(request.data || {});
  const avecActions = (l) => ({ ...l, actions: l.exceptionPossible ? actionsException(l.exception, droits) : [] });
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  // Un numéro Wave par personne (13/12/2026) : celui déjà connu est proposé, le superviseur le vérifie
  const annuaire = droits.preparer ? await lireAnnuaireWaves() : null;
  // Une personne, une ration par jour (25/12/2026) : déjà dans une autre demande de ration (faite à la main dans la Caisse)
  const deja = droits.preparer ? await dejaDemandees(r.droits) : new Map();
  const avecDeja = (l) => (deja.has(`${cleDoublon(l.nom)}|${l.date}`) ? { ...l, dejaDemande: deja.get(`${cleDoublon(l.nom)}|${l.date}`) } : l);
  // « Non » déjà donné à un envoi précédent : la personne reste à « Non » (01/01/2027)
  const exclus = await exclusDuSite(r.site || request.data?.site).catch(() => new Map());
  return { ...r, aConfirmer: r.aConfirmer.map(avecActions), sansDroit: r.sansDroit.map(avecActions), droits: marquerExclus(avecWavesConnus(r.droits, annuaire).map(avecActions).map(avecDeja), exclus), modes: modesPermis("ration", config.modes), peutEnvoyer: droits.preparerSite(r.site || request.data?.site), baremes,
    valideurs: (() => { const p = droits.pointage; const s = r.site || request.data?.site; return [...validateursDuSite(p, s), ...mobilesDuSite(p, s), ...suppleantsDuSite(p, s)].map((x) => x.nom); })(),
    regroupables: droits.preparerSite(r.site || request.data?.site) ? await demandesRegroupables(r.site || request.data?.site) : [] };
}

/** Journées répondues « Non » par le superviseur dans les lots du site (01/01/2027) */
async function exclusDuSite(site) {
  if (!site) return new Map();
  let q = db().collection("rations_lots").where("site", "==", site);
  if (typeof q.select === "function") q = q.select("exclus", "num", "at");
  return indexExclus((await q.get()).docs.map((d) => d.data()));
}

/** Personnes du calcul qui ont déjà une ration ce jour-là dans une autre demande : clé « nom|date » → où en est cette demande */
async function dejaDemandees(droits, sauf = "") {
  if (!droits.length) return new Map();
  const liste = await doublonsDe({ type: "ration", lignes: droits.map((l) => ({ benef: l.nom, date: l.date })) }, { id: sauf, sansLots: true });
  return new Map(liste.filter((x) => !x.interne).map((x) => [`${cleDoublon(x.nom)}|${x.date}`, `${x.num}, ${x.ou}`]));
}

/** Demandes de ration du Pointage du site encore au niveau de la demande (aucune validation) : on peut y ajouter (13/12/2026) */
async function demandesRegroupables(site) {
  const snap = await db().collection("demandes").where("type", "==", "ration").where("statut", "==", "attente").get();
  return snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((d) => demandeRegroupable(d, site))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 10)
    .map((d) => ({ id: d.id, num: d.num, total: d.total, nb: (d.lignes || []).length, benef: d.benef, demandeur: d.demandeur?.nom || "", objet: d.objet, mode: d.mode, createdAt: d.createdAt }));
}

/** Exception « sans camion » : la RH justifie, les Opérations transmettent, la Direction décide */
async function exceptionRation(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  const { id, action, motif } = request.data || {};
  const ref = db().doc(`pointage_jours/${String(id || "x").slice(0, 120)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Journée introuvable.", "not-found");
    const j = s.data();
    if (j.situation !== "sans_camion" || j.etat !== "validee") refus("Exception possible seulement sur une journée « sans camion » confirmée.");
    if ((await tx.get(db().doc(`rations_droits/${j.date}_${j.cle}`))).exists) refus("Cette journée est déjà dans un lot.");
    let exception;
    try { exception = avancerException(j.exception, action, droits, { now: Date.now(), par: { uid: u.uid, nom: u.nom }, motif }); }
    catch (e) { refus(e.message); }
    tx.update(ref, { exception, histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: `Exception ration : ${action}` }) });
  });
  return { ok: true };
}

/** Lot du site et de la période : photographie des droits et demande de ration dans la Caisse, dans la même transaction */
async function soumettreLotRations(request) {
  const u = utilisateur(request);
  const droitsU = await droitsDe(u);
  if (!droitsU.preparer) refus("Réservé aux responsables du pointage.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
  const v = request.data || {};
  const { site, du, au, r: brut } = await calcul(v);
  if (!droitsU.preparerSite(site)) refus(droitsU.messageSite(site), "permission-denied");
  // Rations du jour par oui / non (12/12/2026) : les journées dites « non » ne partent pas et ne sont pas engagées
  const { droits: gardees, exclus } = retirerDuLot(brut, v.exclus);
  if (!brut.droits.length) refus("Aucun droit à envoyer sur cette période.");
  // Montants confirmés (ou modifiés avec motif) par le superviseur avant l'envoi (13/12/2026)
  if (v.montantsConfirmes !== true) refus(MESSAGE_CONFIRMER_MONTANTS, "invalid-argument");
  let r;
  try { r = appliquerMontants({ ...brut, droits: gardees }, v.montants); }
  catch (e) { refus(e.message, "invalid-argument"); }
  if (!r.droits.length) refus("Aucune ration à envoyer : toutes les personnes sont à « Non ».");
  // 1 personne, 1 numéro Wave, 1 ration (Mme SOULAMA, 13/12/2026)
  try { r = { ...r, droits: appliquerWaves(r.droits, v.waves, await lireAnnuaireWaves()) }; }
  catch (e) { refus(e.message, "invalid-argument"); }
  if (r.droits.length > MAX_LIGNES_LOT) refus(`${MAX_LIGNES_LOT} lignes au plus par lot : réduisez la période.`);
  // Une personne, une ration par jour : refus si une personne envoyée a déjà sa ration dans une autre demande
  {
    const liste = (await doublonsDe({ type: "ration", lignes: r.droits.map((l) => ({ benef: l.nom, date: l.date })) }, { id: v.ajouterA ? String(v.ajouterA) : "", sansLots: true })).filter((x) => !x.interne);
    if (liste.length) refus(`${texteDoublons(liste)} Répondez « Non » pour ces personnes, puis renvoyez.`);
  }
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  // Regroupement (13/12/2026) : ajout à une demande du site encore sans validation, même numéro, même circuit
  // v580 : un numéro corrigé par le superviseur est retenu pour la personne (il ne sera plus remplacé par son téléphone)
  const saisis = r.droits.filter((l) => v.waves && typeof v.waves === "object" && v.waves[cleSansOrdre(l.nom)]).map((l) => ({ nom: l.nom, wave: l.wave }));
  const retenir = (x) => (saisis.length ? retenirWaves(u, saisis, `Numéro saisi par le superviseur (rations ${site})`).then(() => x) : x);
  // 29/12/2026 : les demandes de ration des personnes envoyées passent « envoyée » (liste du site des Opérations)
  const marquer = (x) => marquerDemandesEnvoyees(r.droits, x?.num).catch(() => null).then(() => x);
  if (v.ajouterA) return Promise.resolve(retenir(await ajouterAuLot(u, { site, r, exclus, config, id: String(v.ajouterA).slice(0, 120) }))).then(marquer);
  const mode = String(v.mode || "");
  if (!config.modes.includes(mode)) refus("Choisissez le mode de paiement.", "invalid-argument");
  if (!modesPermis("ration", config.modes).includes(mode)) refus(MESSAGE_RATION_WAVE, "invalid-argument");
  const wave = "";
  const now = Date.now();
  const mois = new Date(now).toISOString().slice(0, 7);
  const refCompteur = db().doc(`compteurs/${cleCompteur("LS", mois)}`);
  const refLot = db().collection("rations_lots").doc();
  const refDemande = db().doc(`demandes/rat-${refLot.id}`);
  const refsDroits = r.droits.map((l) => db().doc(`rations_droits/${l.date}_${l.cle}`));
  return db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    for (const ref of refsDroits) {
      const x = await tx.get(ref);
      if (!x.exists || x.data().libere) continue;
      if (x.data().horsApplication) refus("Une journée est déjà payée en dehors de l'application : relancez le calcul.");
      const dem = (await tx.get(db().doc(`demandes/${x.data().demande}`))).data();
      if (dem && !["refuse", "annule"].includes(dem.statut)) refus("Une journée vient d'être engagée dans un autre lot : relancez le calcul.");
    }
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero("LS", mois, n);
    const lignes = r.droits.map(ligneDuLot);
    const lot = { id: refLot.id, num, site, du, au, lignes, total: r.total, exclus, nbAConfirmer: r.aConfirmer.length, nbSansDroit: r.sansDroit.length, demande: refDemande.id, par: { uid: u.uid, nom: u.nom }, at: now, montantsConfirmes: { par: { uid: u.uid, nom: u.nom }, at: now, modifies: lignes.filter((l) => l.montantCalcule != null).length } };
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refLot, lot);
    tx.set(refDemande, avecEtat(demandeDuLot(lot, { config, now, demandeur: { uid: u.uid, nom: u.nom }, mode, wave })));
    refsDroits.forEach((ref, i) => tx.set(ref, { date: lignes[i].date, cle: lignes[i].cle, lot: refLot.id, demande: refDemande.id, montant: lignes[i].montant, at: now, ...(lignes[i].corrige ? { montantCorrige: lignes[i].montant } : {}) }));
    return { id: refDemande.id, num, total: r.total, lignes: lignes.length };
  }).then(retenir).then(marquer);
}

/** Ajoute les rations calculées à une demande de ration du Pointage du même site qui n'a encore reçu aucune validation */
async function ajouterAuLot(u, { site, r, exclus, config, id, auto = false }) {
  const refDemande = db().doc(`demandes/${id}`);
  const now = Date.now();
  const refsDroits = r.droits.map((l) => db().doc(`rations_droits/${l.date}_${l.cle}`));
  return db().runTransaction(async (tx) => {
    const sd = await tx.get(refDemande);
    if (!sd.exists) refus("Demande introuvable.", "not-found");
    const d = { id: sd.id, ...sd.data() };
    if (String(d.site || "") !== site) refus("Cette demande est d'un autre site : choisissez une demande du même site, ou faites une nouvelle demande.");
    if (!demandeRegroupable(d, site)) refus(MESSAGE_DEJA_VALIDEE);
    const refLot = db().doc(`rations_lots/${d.origine.id}`);
    const sl = await tx.get(refLot);
    if (!sl.exists) refus("Lot de la demande introuvable : faites une nouvelle demande.", "not-found");
    for (const ref of refsDroits) {
      const x = await tx.get(ref);
      if (!x.exists || x.data().libere) continue;
      if (x.data().horsApplication) refus("Une journée est déjà payée en dehors de l'application : relancez le calcul.");
      const dem = (await tx.get(db().doc(`demandes/${x.data().demande}`))).data();
      if (dem && !["refuse", "annule"].includes(dem.statut)) refus("Une journée vient d'être engagée dans un autre lot : relancez le calcul.");
    }
    const nouvelles = r.droits.map(ligneDuLot);
    // Jamais la même personne deux fois le même jour dans une demande (13/12/2026)
    const doublons = doublonsAvecLot(sl.data().lignes, nouvelles);
    if (doublons.length) refus(texteDoublonsLot(doublons));
    const par = { uid: u.uid, nom: u.nom };
    const lot = { ...lotAvecAjout(sl.data(), nouvelles, { now, par, exclus }), ...(auto ? { ajoutsAuto: [...(sl.data().ajoutsAuto || []), { at: now, par, lignes: nouvelles.map((l) => ({ date: l.date, nom: l.nom, montant: l.montant })) }] } : {}) };
    if (lot.lignes.length > MAX_LIGNES_LOT) refus(`${MAX_LIGNES_LOT} lignes au plus par demande : faites une nouvelle demande.`);
    tx.set(refLot, lot);
    tx.set(refDemande, avecEtat(demandeAvecAjout(d, lot, { config, now, par, nb: nouvelles.length })));
    refsDroits.forEach((ref, i) => tx.set(ref, { date: nouvelles[i].date, cle: nouvelles[i].cle, lot: refLot.id, demande: refDemande.id, montant: nouvelles[i].montant, at: now, ...(nouvelles[i].corrige ? { montantCorrige: nouvelles[i].montant } : {}) }));
    return { id: refDemande.id, num: d.num, total: lot.total, ajoutees: nouvelles.length, lignes: lot.lignes.length, regroupe: true };
  });
}

/**
 * Mme SOULAMA, 13/12/2026 : « un chauffeur qui fait le pointage peut être ajouté, mais la validation doit être faite par son
 * superviseur et s'ajouter directement en caisse après ça ». Appelé après la confirmation d'une journée : si la demande de
 * ration de ce site et de ce jour n'a encore reçu aucune validation, la ration de la journée y est ajoutée (même numéro,
 * circuit au début). Sinon rien : la journée reste au calcul des rations. Jamais d'erreur bloquante pour la confirmation.
 */
export async function ajouterRationApresConfirmation(u, jourId) {
  try {
    const j = (await db().doc(`pointage_jours/${jourId}`).get()).data();
    if (!j || j.etat !== "validee" || !j.site || !j.date) return null;
    const site = siteActuel(j.site) || j.site;
    const snap = await db().collection("demandes").where("type", "==", "ration").where("statut", "==", "attente").get();
    const demandes = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((d) => demandeRegroupable(d, site));
    if (!demandes.length) return null;
    const lots = {};
    for (const d of demandes) { const l = (await db().doc(`rations_lots/${d.origine.id}`).get()).data(); if (l) lots[d.origine.id] = l; }
    const cible = demandePourJournee(demandes, lots, { site, date: j.date });
    if (!cible) return null;
    const { r } = await calcul({ site, du: j.date, au: j.date });
    const exclus = await exclusDuSite(site);
    // Jamais d'ajout d'office d'une journée répondue « Non » par le superviseur (01/01/2027)
    const trouvees = r.droits.filter((l) => l.cle === j.cle && l.date === j.date && !exclusDe(exclus, l));
    if (!trouvees.length) return null;
    // Pas d'ajout sans numéro Wave connu pour la personne (sinon la journée reste au calcul du superviseur)
    const droits = appliquerWaves(trouvees, {}, await lireAnnuaireWaves());
    if (doublonsAvecLot(lots[cible.origine.id].lignes, droits).length) return null;
    // Déjà une ration ce jour-là dans une autre demande (25/12/2026) : rien n'est ajouté
    if ((await dejaDemandees(droits, cible.id)).size) return null;
    const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
    const res = await ajouterAuLot(u, { site, r: { ...r, droits, total: droits.reduce((t, l) => t + (Number(l.montant) || 0), 0) }, exclus: [], config, id: cible.id, auto: true });
    return { num: res.num, montant: droits[0].montant };
  } catch (e) {
    console.warn("Ajout automatique de la ration après confirmation impossible", jourId, e?.message);
    return null;
  }
}

// ---------------------------------------------------------------- Barème (REF-06)
/** Barèmes en vigueur et à venir, journal ; seule la Direction les change (jamais le support) */
async function lireBaremesRations(request) {
  const u = utilisateur(request);
  const droits = await droitsDe(u);
  if (!droits.preparer && !droits.ops && !["RAF", "CAISSE"].includes(u.c)) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const doc = (await refBaremes().get()).data();
  return { baremes: baremesDe(doc), journal: doc?.journal || [], aujourdhui: horloge(Date.now()).date, peutModifier: droits.direction };
}
async function modifierBaremeRations(request) {
  const u = utilisateur(request);
  if (!(await droitsDe(u)).direction) refus("Réservé à la Direction.", "permission-denied");
  const v = request.data || {};
  const now = Date.now();
  const ctx = { aujourdhui: horloge(now).date, now, par: { uid: u.uid, nom: u.nom } };
  return db().runTransaction(async (tx) => {
    const doc = (await tx.get(refBaremes())).data() || null;
    let suite;
    try { suite = v.annuler ? annulerBareme(doc, String(v.annuler), ctx) : ajouterBareme(doc, v, ctx); }
    catch (e) { refus(e.message); }
    tx.set(refBaremes(), suite);
    return { ok: true };
  });
}

// ---------------------------------------------------------------- Remise sur site et émargement (CAI-04, CAI-05)
const nomPar = (u) => ({ uid: u.uid, nom: u.nom });
const metier = (fn) => { try { return fn(); } catch (e) { return refus(e.message); } };
const finance = (u) => u.support || ["RAF", "DG"].includes(u.c);

/** Droits sur la remise : le responsable agit sur site, la caisse et la Finance contrôlent */
async function droitsRemise(u) {
  const d = await droitsDe(u);
  const profil = u.c === "CAISSE" || u.c === "RAF" ? await db().doc(`utilisateurs/${u.uid}`).get() : null;
  const payeur = profil?.exists === true && profil.data().payeur === true;
  return { ...d, finance: finance(u), confirmer: finance(u) || payeur, codeRequis: !finance(u), voir: d.preparer || d.ops || finance(u) || u.c === "CAISSE" };
}
const exigerResponsable = async (u) => {
  if (!(await droitsDe(u)).preparer) refus("Réservé aux responsables du pointage.", "permission-denied");
  await exigerDeverrouillage(u.uid, "pointage", u.support || u.c === "DG");
};

/** Corrections du lot, relues dans la transaction : une décision et une signature ne peuvent pas se croiser */
const corrections = async (tx, idLot) => Promise.all((await tx.get(db().collection("rations_ajustements").where("lot", "==", idLot))).docs.map(async (d) => {
  const a = d.data();
  if (!a.complement) return a;
  const dem = (await tx.get(db().doc(`demandes/${a.complement.demande}`))).data();
  return { ...a, rejete: !dem || ["refuse", "annule"].includes(dem.statut) };
}));

/** Modifie la remise d'un lot : lot et demande relus dans la transaction */
async function surLot(id, fn) {
  const refLot = db().doc(`rations_lots/${String(id || "x").slice(0, 120)}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(refLot);
    if (!s.exists) refus("Lot introuvable.", "not-found");
    const lot = s.data();
    const dem = (await tx.get(db().doc(`demandes/${lot.demande}`))).data();
    if (!dem || ["refuse", "annule"].includes(dem.statut)) refus("La demande de ce lot est rejetée ou annulée.");
    return fn(tx, refLot, lot, dem);
  });
}

/** Lots d'un site, les plus récents d'abord, avec leur rapprochement */
async function listeRemises(request) {
  const u = utilisateur(request);
  if (!(await droitsRemise(u)).voir) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const site = String(request.data?.site || "").slice(0, 80);
  if (!site) refus("Choisissez un site.", "invalid-argument");
  const lots = (await db().collection("rations_lots").where("site", "==", site).get()).docs.map((d) => d.data()).sort((a, b) => b.at - a.at).slice(0, 40);
  const aDecider = (await db().collection("rations_ajustements").where("site", "==", site).get()).docs.map((d) => d.data()).filter((a) => ["proposee", "a_rembourser"].includes(a.etat));
  const lignes = [];
  for (const lot of lots) {
    const dem = (await db().doc(`demandes/${lot.demande}`).get()).data();
    if (!dem || ["refuse", "annule"].includes(dem.statut)) continue;
    const paye = montantPaye(dem);
    lignes.push({ id: lot.id, num: lot.num, complementDe: lot.complementDe || null, corrections: aDecider.filter((a) => a.lot === lot.id).length, site: lot.site, du: lot.du, au: lot.au, personnes: personnesDuLot(lot).length, etat: etatRemise(lot, paye), bilan: bilanRemise(lot, paye) });
  }
  return { lots: lignes };
}

/** Fiche d'un lot : rapprochement, personnes, signatures, et ce que la personne connectée peut faire */
async function ficheRemise(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.voir) refus("Réservé aux responsables, aux Opérations et à la Finance.", "permission-denied");
  const s = await db().doc(`rations_lots/${String(request.data?.id || "x").slice(0, 120)}`).get();
  if (!s.exists) refus("Lot introuvable.", "not-found");
  const lot = s.data();
  const dem = (await db().doc(`demandes/${lot.demande}`).get()).data() || {};
  const paye = montantPaye(dem);
  const ajustements = await ajustementsDuLot(lot.id);
  const preuves = (await db().collection("rations_emargements").where("lot", "==", lot.id).get()).docs.map((d) => d.data());
  const signatures = new Map(preuves.filter((x) => !x.tentative).map((x) => [x.cle, x]));
  const brute = remiseDe(lot);
  const r = { ...brute, tentatives: brute.tentatives.map((t) => ({ ...t, signature: preuves.find((x) => x.tentative === t.id)?.signature || null })) };
  const personnes = personnesDuLot(lot).map((p) => ({ ...p, emargement: signatures.get(p.cle) || null }));
  const reste = resteAPayer(dem);
  const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
  return {
    ajustements, baremes: baremesDe((await refBaremes().get()).data()), modes: config.modes,
    id: lot.id, num: lot.num, site: lot.site, du: lot.du, au: lot.au, par: lot.par, remise: r, personnes, lignes: lot.lignes.map(({ date, cle, nom, poste, montant }) => ({ date, cle, nom, poste, montant })),
    etat: etatRemise(lot, paye), bilan: bilanRemise(lot, paye), statutDemande: dem.statut, numDemande: dem.num,
    blocages: blocagesCloture(lot, { paye, resteAPayer: reste, direction: droits.direction, motif: "motif", ajustements }),
    peut: { uid: u.uid, agir: droits.preparer && !r.cloture, confirmer: droits.confirmer, cloturer: droits.finance && !r.cloture, direction: droits.direction, codeRequis: droits.codeRequis,
      corriger: droits.preparer && paye > 0 && !lot.complementDe, decider: decideCorrection(u), feuille: droits.preparer || droits.finance },
  };
}

/** Heure de l'opération : celle du téléphone si elle a été faite sans réseau et que l'horloge est crédible */
function momentDe(v) {
  const recuLe = Date.now();
  const d = dateDeclaration(v, recuLe);
  return v.horsLigneId && !d.horlogeSuspecte ? { now: Math.min(Number(v.heureAppareil) || recuLe, recuLe), recuLe, horlogeSuspecte: false } : { now: recuLe, recuLe, horlogeSuspecte: d.horlogeSuspecte };
}
/** Opération arrivée de la file que les règles refusent : elle a eu lieu sur site, on la garde pour décision */
function garderTentative(tx, ref, lot, u, v, { sorte, nom, montant, raison, cle = "" }) {
  const { now, recuLe } = momentDe(v);
  const r = remiseDe(lot);
  tx.update(ref, { remise: { ...r, tentatives: [...r.tentatives, { id: v.horsLigneId, sorte, cle, nom, montant, at: now, recuLe, par: nomPar(u), raison }] } });
  if (v.signature) tx.set(db().doc(`rations_emargements/${lot.id}_t_${v.horsLigneId}`), { lot: lot.id, cle, nom, montant, signature: v.signature, par: nomPar(u), at: now, tentative: v.horsLigneId });
  return { ok: true, nonRetenue: `${nom} : ${raison}` };
}
const dejaTraitee = (lot, id) => !!id && (remiseDe(lot).emarges.some((x) => x.horsLigneId === id) || remiseDe(lot).receptions.some((x) => x.id === id) || remiseDe(lot).tentatives.some((x) => x.id === id));
/** Le lot lui-même n'est plus utilisable : une entrée de la file ne doit pas bloquer les suivantes */
const depuisFileSansBlocage = async (v, travail) => {
  try { return await travail(); }
  catch (e) { if (v.depuisFile && e instanceof ErreurRation && e.code !== "permission-denied") return { ok: true, nonRetenue: e.message }; throw e; }
};

async function recevoirFondsRations(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  return depuisFileSansBlocage(v, () => surLot(v.id, (tx, ref, lot, dem) => {
    if (dejaTraitee(lot, v.horsLigneId)) return { ok: true };
    const { now, recuLe } = momentDe(v);
    let remise;
    try { remise = ajouterReception(lot, v, { now, par: nomPar(u), paye: montantPaye(dem), id: v.horsLigneId || db().collection("rations_lots").doc().id, ...(v.horsLigneId ? { recuLe } : {}) }); }
    catch (e) {
      if (!v.depuisFile) refus(e.message);
      return garderTentative(tx, ref, lot, u, v, { sorte: "reception", nom: "Réception sur site", montant: Number(v.montant) || 0, raison: e.message });
    }
    tx.update(ref, { remise });
    return { ok: true };
  }));
}

/** Émargement : la signature de la personne est gardée à part, l'argent disponible est contrôlé dans la transaction */
async function emargerRation(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  if (!signatureValide(v.signature)) refus("La signature de la personne est obligatoire.", "invalid-argument");
  return depuisFileSansBlocage(v, () => surLot(v.id, async (tx, ref, lot, dem) => {
    if (dejaTraitee(lot, v.horsLigneId)) return { ok: true };
    const ajustements = await corrections(tx, lot.id);
    const { now, recuLe, horlogeSuspecte } = momentDe(v);
    const cle = String(v.cle || "");
    let resultat;
    try { resultat = emarger(lot, cle, { now, par: nomPar(u), paye: montantPaye(dem), horsLigneId: v.horsLigneId || null, recuLe, ajustements }); }
    catch (e) {
      if (!v.depuisFile) refus(e.message);
      const p = personnesDuLot(lot).find((x) => x.cle === cle);
      return garderTentative(tx, ref, lot, u, v, { sorte: "emargement", cle, nom: p?.nom || cle, montant: p?.montant || 0, raison: e.message });
    }
    const { remise, personne } = resultat;
    tx.set(db().doc(`rations_emargements/${lot.id}_${personne.cle}`), { lot: lot.id, cle: personne.cle, nom: personne.nom, montant: personne.montant, dates: personne.dates, signature: v.signature, par: nomPar(u), at: now, ...(v.horsLigneId ? { horsLigneId: v.horsLigneId, recuLe, horlogeSuspecte } : {}) });
    tx.update(ref, { remise });
    return { ok: true };
  }));
}

/** Photo de la feuille d'émargement papier signée : responsables du pointage et Finance, même après la clôture ; réseau obligatoire */
async function joindreFeuilleEmargement(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.preparer && !droits.finance) refus("Réservé aux responsables du pointage et à la Finance.", "permission-denied");
  const v = request.data || {};
  const photo = preuvePropre(v.photo);
  if (!photo) refus("La photo de la feuille est obligatoire.", "invalid-argument");
  return surLot(v.id, (tx, ref, lot) => {
    const remise = remiseDe(lot);
    if (remise.feuilles.length >= MAX_FEUILLES) refus(`${MAX_FEUILLES} photos de feuille au plus par lot.`);
    const feuille = { id: db().collection("rations_lots").doc().id, ...photo, ...(v.galerie === true ? { galerie: true } : {}), par: nomPar(u), at: Date.now() };
    tx.update(ref, { remise: { ...remise, feuilles: [...remise.feuilles, feuille] } });
    return { ok: true };
  });
}

async function declarerRetourRations(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  return surLot(v.id, (tx, ref, lot, dem) => {
    const remise = metier(() => declarerRetour(lot, v, { now: Date.now(), par: nomPar(u), paye: montantPaye(dem), id: db().collection("rations_lots").doc().id }));
    tx.update(ref, { remise });
    return { ok: true };
  });
}

/** La caisse confirme l'argent revenu : il entre sur le compte choisi, avec son mouvement, dans la même transaction */
async function confirmerRetourRations(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.confirmer) refus("Réservé à la RAF, à la Direction et à la caisse habilitée.", "permission-denied");
  const v = request.data || {};
  if (droits.codeRequis) await verifierCodePersonnel(u.uid, v.code);
  const compte = COMPTES[v.compte] && v.compte !== "banque" ? v.compte : refus("Choisissez le compte qui reçoit l'argent.", "invalid-argument");
  return surLot(v.id, (tx, ref, lot, dem) => {
    const now = Date.now();
    const { remise, montant } = metier(() => confirmerRetour(lot, String(v.retour || ""), { now, par: nomPar(u), compte }));
    tx.update(ref, { remise });
    tx.set(db().doc(`caisse_solde/${COMPTES[compte].doc}`), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(db().collection("caisse_mouvements").doc(), {
      type: "retour_ration", compte, montant, at: now, par: nomPar(u), note: `Reliquat du lot ${lot.num}`, enregistreLe: FieldValue.serverTimestamp(),
      demande: { id: lot.demande, num: dem.num, objet: dem.objet, benef: dem.benef, mode: dem.paiement?.mode || dem.mode, site: dem.site || "", service: dem.service || "", type: dem.type || "", typeNom: dem.typeNom || "", demandeur: dem.demandeur?.nom || "" },
    });
    return { ok: true };
  });
}

/** Clôture par la Finance : rapprochement figé, journées non remises libérées pour un nouveau lot */
async function cloturerRemiseRations(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  if (!droits.finance) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  const v = request.data || {};
  return surLot(v.id, async (tx, ref, lot, dem) => {
    const ajustements = await corrections(tx, lot.id);
    const { remise, lignesLiberees, montantsCorriges } = metier(() => cloturer(lot, { now: Date.now(), par: nomPar(u), paye: montantPaye(dem), resteAPayer: resteAPayer(dem), direction: droits.direction, motif: v.motif, ajustements }));
    tx.update(ref, { remise });
    lignesLiberees.forEach((cle) => tx.update(db().doc(`rations_droits/${cle}`), { libere: true, ...(cle in montantsCorriges ? { montantCorrige: montantsCorriges[cle] } : {}) }));
    return { ok: true, liberees: lignesLiberees.length };
  });
}

// ---------------------------------------------------------------- Correction après paiement (COR-01)
const decideCorrection = (u) => ["RAF", "DG"].includes(u.c) && !u.support;

/** Corrections d'un lot ; un complément rejeté ou annulé en Caisse est signalé et ne compte pas */
async function ajustementsDuLot(idLot) {
  const liste = (await db().collection("rations_ajustements").where("lot", "==", idLot).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  return Promise.all(liste.map(async (a) => {
    if (!a.complement) return a;
    const dem = (await db().doc(`demandes/${a.complement.demande}`).get()).data();
    return { ...a, complementNum: a.complement.num, rejete: !dem || ["refuse", "annule"].includes(dem.statut) };
  }));
}
async function prevenirFinance(a) {
  try {
    const s = await db().collection("utilisateurs").where("roleCaisse", "in", ["RAF", "DG"]).get();
    await journaliser(s.docs.filter((d) => d.data().actif !== false).map((d) => d.id), { titre: "Correction de ration à décider", corps: `${a.nom}, ${a.date} : ${a.avant} F → ${a.apres} F (${a.site}, lot ${a.lotNum})`, url: "/?module=pointage", tag: "correction-ration" }, "pointage");
  } catch (e) { console.error("Correction de ration :", e.message); }
}

async function proposerCorrectionRation(request) {
  const u = utilisateur(request);
  await exigerResponsable(u);
  const v = request.data || {};
  const baremes = baremesDe((await refBaremes().get()).data());
  const ajustements = await ajustementsDuLot(String(v.id || "x").slice(0, 120));
  const ref = db().collection("rations_ajustements").doc();
  const a = await surLot(v.id, (tx, _r, lot, dem) => {
    const doc = metier(() => proposerAjustement(lot, ajustements, { date: String(v.date || ""), cle: String(v.cle || ""), valeur: String(v.valeur || ""), motif: v.motif, preuve: preuvePropre(v.preuve) }, { paye: montantPaye(dem), baremes, now: Date.now(), par: nomPar(u) }));
    tx.set(ref, doc);
    return doc;
  });
  await prevenirFinance(a);
  return { ok: true, id: ref.id };
}
const PREFIXE_PREUVE = "photos/pointage/";
const preuvePropre = (p) => (p && String(p.path || "").startsWith(PREFIXE_PREUVE) && String(p.url || "").startsWith("https://firebasestorage.googleapis.com/") ? { path: p.path, url: p.url } : null);

/** Décision, remboursement ou abandon d'une correction */
async function traiterCorrectionRation(request) {
  const u = utilisateur(request);
  const droits = await droitsRemise(u);
  const v = request.data || {};
  const ref = db().doc(`rations_ajustements/${String(v.id || "x").slice(0, 120)}`);
  const now = Date.now();
  const par = nomPar(u);
  if (v.sorte === "decider") {
    if (!decideCorrection(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
    const config = fusionnerConfig((await db().doc("caisse_config/config").get()).data());
    const mode = String(v.mode || ""); const wave = String(v.wave || "").replace(/\s/g, "");
    const mois = new Date(now).toISOString().slice(0, 7);
    const refCompteur = db().doc(`compteurs/${cleCompteur("LS", mois)}`);
    const refLot = db().collection("rations_lots").doc();
    const refDemande = db().doc(`demandes/rat-${refLot.id}`);
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      const a = { id: ref.id, ...s.data() };
      const lotCorrige = (await tx.get(db().doc(`rations_lots/${a.lot}`))).data();
      const emarge = remiseDe(lotCorrige).emarges.some((x) => x.cle === a.cle);
      const suite = metier(() => deciderAjustement(a, v.decision, { now, par, motif: v.motif, emarge }));
      if (suite.etat !== "complement") { const { id, ...doc } = suite; tx.set(ref, doc); return { ok: true }; }
      if (!config.modes.includes(mode)) refus("Choisissez le mode de paiement.", "invalid-argument");
      if (estMobileMoney(mode) && !/^0\d{9}$/.test(wave)) refus("Indiquez le numéro Wave du responsable (10 chiffres).", "invalid-argument");
      const c = await tx.get(refCompteur);
      const n = ((c.exists && c.data().n) || 0) + 1;
      const num = formaterNumero("LS", mois, n);
      const mini = lotDuComplement(a, { id: refLot.id, num, demande: refDemande.id, now, par: lotCorrige.par });
      tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
      tx.set(refLot, mini);
      tx.set(refDemande, avecEtat(demandeDuLot(mini, { config, now, demandeur: lotCorrige.par, mode, wave })));
      const { id, ...doc } = suite;
      tx.set(ref, { ...doc, complement: { lot: refLot.id, demande: refDemande.id, num } });
      return { ok: true, num };
    });
  }
  if (v.sorte === "rembourser") {
    if (!droits.confirmer) refus("Réservé à la RAF, à la Direction et à la caisse habilitée.", "permission-denied");
    if (droits.codeRequis) await verifierCodePersonnel(u.uid, v.code);
    const compte = COMPTES[v.compte] && v.compte !== "banque" ? v.compte : refus("Choisissez le compte qui reçoit l'argent.", "invalid-argument");
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      const a = s.data();
      const suite = metier(() => reglerRemboursement(a, { now, par, compte }));
      const dem = (await tx.get(db().doc(`demandes/${a.demande}`))).data() || {};
      const montant = -a.ecart;
      tx.set(ref, suite);
      tx.set(db().doc(`caisse_solde/${COMPTES[compte].doc}`), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
      tx.set(db().collection("caisse_mouvements").doc(), {
        type: "retour_ration", compte, montant, at: now, par, note: `Remboursement de ${a.nom}, journée du ${a.date}, lot ${a.lotNum}`, enregistreLe: FieldValue.serverTimestamp(),
        demande: { id: a.demande, num: dem.num || "", objet: dem.objet || "", benef: a.nom, mode: dem.paiement?.mode || dem.mode || "", site: a.site, service: dem.service || "", type: dem.type || "ration", typeNom: dem.typeNom || "", demandeur: dem.demandeur?.nom || "" },
      });
      return { ok: true };
    });
  }
  if (v.sorte === "abandonner") {
    if (!droits.direction) refus("Réservé à la Direction.", "permission-denied");
    return db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Correction introuvable.", "not-found");
      tx.set(ref, metier(() => abandonnerRemboursement(s.data(), { now, par, motif: v.motif })));
      return { ok: true };
    });
  }
  return refus("Action inconnue.", "invalid-argument");
}


// ---------------------------------------------------------------- Rations payées en dehors de l'application (v605)
// Finance et Direction : les journées marquées sont engagées pour toujours (rations_droits.horsApplication), justificatif obligatoire.
const PREFIXE_JUSTIF = "photos/caisse/";
function justificatifPropre(p, now) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_JUSTIF)) return null;
  const url = String(p.url || "");
  if (!url.startsWith("https://firebasestorage.googleapis.com/")) return null;
  return { path: p.path, url, nom: String(p.nom || "Justificatif").slice(0, 120), pdf: p.pdf === true || /\.pdf$/i.test(p.path), at: Number(p.at) || now };
}
function exigerHorsApp(u) {
  if (!peutMarquerHorsApp(u)) refus("Réservé à la RAF, à la caisse, à la Direction et au support.", "permission-denied");
}
async function calculHors(v) {
  const err = controlerPeriodeHors(v || {}, horloge(Date.now()).date);
  if (err) refus(err, "invalid-argument");
  return calcul(v);
}

/** Journées du site et de la période qu'on peut marquer (droits et journées à confirmer), et celles déjà engagées */
async function apercuRationsHorsApp(request) {
  const u = utilisateur(request);
  exigerHorsApp(u);
  const { site, du, au, r } = await calculHors(request.data || {});
  // Où sont les journées déjà engagées (n° de la demande, ou « hors application »)
  const deja = [];
  for (const l of r.dejaEngages.slice(0, 600)) {
    const x = (await db().doc(`rations_droits/${l.date}_${l.cle}`).get()).data() || {};
    const dem = x.demande ? (await db().doc(`demandes/${x.demande}`).get()).data() : null;
    deja.push({ id: l.id, date: l.date, nom: l.nom, poste: l.poste || "", montant: l.montant ?? null, ou: x.horsApplication ? "Déjà payée en dehors de l'application" : dem ? `Dans la demande ${dem.num || x.demande}` : "Déjà engagée" });
  }
  return { site, du, au, lignes: lignesHorsApp(r), deja, sansDroit: r.sansDroit.length };
}

/** Marque les journées cochées « payées en dehors de l'application », avec justificatif(s) et motif */
async function marquerRationsHorsApp(request) {
  const u = utilisateur(request);
  exigerHorsApp(u);
  const v = request.data || {};
  const now = Date.now();
  const { site, du, au, r } = await calculHors(v);
  const lignes = lignesHorsApp(r, v.exclus);
  const justificatifs = (Array.isArray(v.justificatifs) ? v.justificatifs : []).slice(0, MAX_JUSTIFICATIFS_HORS).map((p) => justificatifPropre(p, now)).filter(Boolean);
  const motif = String(v.motif || "").trim().slice(0, 500);
  const reference = String(v.reference || "").trim().slice(0, 120);
  const err = controlerMarquageHors({ motif, justificatifs, lignes });
  if (err) refus(err, "invalid-argument");
  const ref = db().collection("rations_hors_app").doc();
  const par = { uid: u.uid, nom: u.nom };
  const res = await db().runTransaction(async (tx) => {
    const refsDroits = lignes.map((l) => db().doc(`rations_droits/${l.date}_${l.cle}`));
    const lus = await Promise.all(refsDroits.map((x) => tx.get(x)));
    const gardees = []; const ignorees = [];
    for (let i = 0; i < lignes.length; i++) {
      const x = lus[i].exists ? lus[i].data() : null;
      const dem = x && !x.libere && !x.horsApplication && x.demande ? (await tx.get(db().doc(`demandes/${x.demande}`))).data() : null;
      if (droitEngage(x, dem)) ignorees.push(lignes[i]); else gardees.push({ l: lignes[i], ref: refsDroits[i], ancien: x });
    }
    if (!gardees.length) refus("Ces journées sont déjà engagées : relancez la recherche.");
    const m = { id: ref.id, site, du, au, motif, reference, justificatifs, lignes: gardees.map((g) => g.l), total: totalHors(gardees.map((g) => g.l)), par, at: now, annule: null };
    tx.set(ref, m);
    gardees.forEach((g) => tx.set(g.ref, droitHors(g.l, { id: ref.id, now, ancien: g.ancien })));
    return { m, ignorees: ignorees.length };
  });
  try { const { prevenirRoles } = await import("./financier.js"); await prevenirRoles(["DG"], { ...messageHorsApp(res.m), url: "/?module=caisse&vue=hors_app" }); }
  catch (e) { console.warn("Notification rations hors application", e?.message); }
  return { ok: true, id: ref.id, journees: res.m.lignes.length, total: res.m.total, ignorees: res.ignorees };
}

/** Marquages faits (les 60 derniers) */
async function listerRationsHorsApp(request) {
  const u = utilisateur(request);
  exigerHorsApp(u);
  const snap = await db().collection("rations_hors_app").orderBy("at", "desc").limit(60).get();
  return { marquages: snap.docs.map((d) => ({ id: d.id, ...d.data() })), peutAnnuler: peutAnnulerHorsApp(u) };
}

/** Annule un marquage fait par erreur : les journées reviennent au calcul (RAF, Direction, support ; motif obligatoire) */
async function annulerRationsHorsApp(request) {
  const u = utilisateur(request);
  if (!peutAnnulerHorsApp(u)) refus("Réservé à la RAF, à la Direction et au support.", "permission-denied");
  const { id } = request.data || {};
  const motif = String(request.data?.motif || "").trim().slice(0, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation (4 caractères au moins).", "invalid-argument");
  const ref = db().doc(`rations_hors_app/${String(id || "x").slice(0, 80)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Marquage introuvable.", "not-found");
    const m = s.data();
    if (m.annule) refus("Ce marquage est déjà annulé.");
    const refs = (m.lignes || []).map((l) => db().doc(`rations_droits/${l.date}_${l.cle}`));
    const lus = await Promise.all(refs.map((x) => tx.get(x)));
    tx.update(ref, { annule: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif } });
    lus.forEach((x, i) => { if (x.exists && x.data().hors === m.id && !x.data().libere) tx.update(refs[i], { libere: true, horsAnnule: true }); });
  });
  return { ok: true };
}

export const COMMANDES_RATIONS = { apercuRationsHorsApp, marquerRationsHorsApp, listerRationsHorsApp, annulerRationsHorsApp, proposerCorrectionRation, traiterCorrectionRation, apercuRations, exceptionRation, soumettreLotRations, lireBaremesRations, modifierBaremeRations, listeRemises, ficheRemise, recevoirFondsRations, emargerRation, joindreFeuilleEmargement, declarerRetourRations, confirmerRetourRations, cloturerRemiseRations };
