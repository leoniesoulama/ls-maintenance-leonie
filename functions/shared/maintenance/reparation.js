// =============================================================
// Pannes du site et « Réparé » (Mme SOULAMA, 16/12/2026) : « quand on clique dans Maintenance, consulter toutes les
// pannes du site déclarées par les chauffeurs et autres ; les maintenanciers peuvent cliquer pour dire réparé ; le
// chauffeur peut maintenant reprendre son travail ».
// - Pannes du site : tickets ouverts de la Maintenance (déclarés par un chauffeur au Pointage, le journal du jour, les
//   Opérations ou la Maintenance) + camions immobilisés vus seulement au pointage des chauffeurs (sans ticket).
// - Réparé : un maintenancier (ou le responsable, la Direction) le déclare avec ce qui a été fait ; la panne est close,
//   le camion redevient opérationnel tout de suite (sans les deux attestations : décision de Mme SOULAMA) et le chauffeur
//   est prévenu qu'il peut reprendre le travail.
// Aucune dépendance Firebase.
// =============================================================
import { estIndisponible, cleMateriel } from "./etats.js";
import { siteActuel } from "../sites.js";
import { SUPPLEANTS_VALIDATION, cleNom } from "./pieces.js";

const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || 0 : typeof t?.toMillis === "function" ? t.toMillis()
  : typeof t?.seconds === "number" ? t.seconds * 1000 : typeof t?._seconds === "number" ? t._seconds * 1000 : 0);
const nomSeul = (s) => String(s || "").split(" (")[0].trim();

/** Types qui immobilisent un camion et se ferment par « Réparé » */
export const TYPES_REPARABLES = ["panne", "accident"];
export const estOuverte = (e) => !!e && TYPES_REPARABLES.includes(e.type) && e.statut !== "termine" && !e.closed_at && !e.doublon_de
  && (e.type !== "accident" || !!e.accident_immobilise);

/** Qui a déclaré la panne, lisible */
export const ORIGINES_DECLARATION = {
  pointage: "Déclarée par le chauffeur (Pointage)",
  journal: "Journal du jour de la Maintenance",
  operations: "Déclarée par les Opérations",
  maintenance: "Déclarée par la Maintenance",
};
export function declarantDe(e) {
  if (!e) return { origine: "", nom: "" };
  if (e.origine === "pointage") return { origine: ORIGINES_DECLARATION.pointage, nom: e.declarant?.nom || e.chauffeur_nom || nomSeul(e.maintenancier) };
  if (e.origine === "journal") return { origine: ORIGINES_DECLARATION.journal, nom: nomSeul(e.maintenancier) };
  if (e.origine === "operations") return { origine: ORIGINES_DECLARATION.operations, nom: e.declarant?.nom || nomSeul(e.maintenancier) };
  return { origine: ORIGINES_DECLARATION.maintenance, nom: nomSeul(e.maintenancier) };
}

/** Chauffeurs à prévenir quand le camion est réparé : chauffeur présent, déclarant (Pointage), signalements */
export function chauffeursDeLaPanne(e) {
  const noms = [e?.chauffeur_nom, ...(Array.isArray(e?.chauffeurs) ? e.chauffeurs : []), e?.origine === "pointage" ? e?.declarant?.nom : null,
    ...(Array.isArray(e?.signalements) ? e.signalements.flatMap((s) => [s.chauffeur, s.origine === "pointage" ? s.par?.nom : null]) : [])];
  const uids = [e?.origine === "pointage" ? e?.declarant?.uid : null, ...(Array.isArray(e?.signalements) ? e.signalements.map((s) => (s.origine === "pointage" ? s.par?.uid : null)) : [])];
  return { noms: [...new Set(noms.map((n) => String(n || "").trim()).filter(Boolean))], uids: [...new Set(uids.filter(Boolean))] };
}

/** Loïc (suppléant de M. Boris, 21/12/2026) : affecte et ferme toute panne */
export const estSuppleantMaintenance = (u) => !!u && SUPPLEANTS_VALIDATION.some((n) => cleNom(n) === cleNom(u.nom));

/** Maintenanciers et responsables qui peuvent dire « Réparé » (et affecter un maintenancier à une panne) */
export function peutDeclarerRepare(u, cfgOps = {}) {
  if (!u) return false;
  if (u.support || ["DG", "TECH"].includes(u.roleCaisse)) return true;
  if (["responsable", "saisie"].includes(u.roleMaintenance)) return true;
  if (estSuppleantMaintenance(u)) return true;
  return (cfgOps.maintenance || []).some((x) => x.uid === u.uid);
}
export const peutAffecterPanne = peutDeclarerRepare;
export const MESSAGE_AFFECTER_RESERVE = "Affecter un maintenancier est réservé à la Maintenance, à Loïc et à la Direction.";

// ---------------------------------------------------------------- Fermeture complète ou partielle (21/12/2026)
// Mme SOULAMA : « fermer une panne en confirmant qui a réparé, la date de réparation définitive et si l'intégralité a
// été réparée ». Réparation complète : la panne est fermée. Réparation partielle : la panne reste ouverte (ce qui reste
// à faire est noté) ; le camion travaille en attendant ou reste immobilisé, selon la réponse.
export const MAX_REPARATEURS = 10;
export const nettoyerReparateurs = (l) => [...new Set((Array.isArray(l) ? l : []).map((n) => String(n || "").split(" (")[0].replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean))].slice(0, MAX_REPARATEURS);

/** Date de réparation : « AAAA-MM-JJTHH:MM » (heure d'Abidjan = UTC) ou millisecondes → millisecondes, sinon null */
export function dateReparation(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Date.parse(`${s}T12:00:00Z`) || null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?$/.test(s)) return Date.parse(s.endsWith("Z") ? s : `${s}Z`) || null;
  return null;
}

/**
 * Contrôle de la fermeture.
 * @param v { reparateurs, date, complete, reste, roule, note }
 * @param debut début de la panne (ms), maintenant (ms)
 */
export function controlerFermeture(v = {}, { debut = 0, maintenant = Date.now() } = {}) {
  const note = controlerRepare({ note: v.note });
  if (note) return note;
  if (!nettoyerReparateurs(v.reparateurs).length) return "Indiquez qui a réparé (au moins un maintenancier).";
  const at = dateReparation(v.date);
  if (!at) return "Indiquez la date de la réparation.";
  if (at > maintenant + 5 * 60000) return "La date de la réparation ne peut pas être dans le futur.";
  if (debut && at < debut - 60000) return "La date de la réparation ne peut pas être avant la déclaration de la panne.";
  if (v.complete !== true && v.complete !== false) return "Dites si toute la panne a été réparée.";
  if (v.complete === false) {
    if (String(v.reste || "").replace(/\s+/g, " ").trim().length < 3) return "Indiquez ce qu'il reste à réparer.";
    if (v.roule !== true && v.roule !== false) return "Dites si le camion peut travailler en attendant.";
  }
  return null;
}

/** Texte court d'une réparation : « Réparé par A, B le 21/12/2026 à 14 h 05 (complète) » */
export function texteReparation(r = {}) {
  const d = r.date ? new Date(r.date) : null;
  const quand = d ? ` le ${d.toISOString().slice(0, 10).split("-").reverse().join("/")} à ${String(d.getUTCHours()).padStart(2, "0")} h ${String(d.getUTCMinutes()).padStart(2, "0")}` : "";
  return `Réparé par ${(r.reparateurs || []).join(", ") || r.par?.nom || "?"}${quand} (${r.complete === false ? "réparation partielle" : "réparation complète"})`;
}
export const MESSAGE_REPARE_RESERVE = "« Réparé » est réservé aux maintenanciers, au responsable de la Maintenance et à la Direction.";

export function controlerRepare({ note } = {}) {
  const n = String(note || "").replace(/\s+/g, " ").trim();
  if (n.length < 3) return "Indiquez ce qui a été réparé (au moins quelques mots).";
  return null;
}

/**
 * Remise en service après réparation déclarée par la Maintenance : le matériel indisponible redevient opérationnel,
 * l'épisode d'immobilisation est clos. Un matériel déjà disponible est seulement confirmé.
 */
export function reparerMateriel(m, { par, at, note, motif = "", source = "" }) {
  if (!estIndisponible(m?.etat)) return { materiel: { ...m, confirmeLe: at, confirmePar: par, repareLe: at, reparation: { par, at, note } }, evenement: null, notification: null };
  const episode = m.episode ? { ...m.episode, fin: at } : null;
  return {
    materiel: { ...m, etat: "operationnel", depuis: at, motif: motif || `Réparé : ${note}`, episode: null, dernierEpisode: episode, retour: null, panneActive: null,
      confirmeLe: at, confirmePar: par, repareLe: at, reparation: { par, at, note, ...(source ? { source } : {}) } },
    evenement: { de: m.etat, vers: "operationnel", effectifLe: at, source: source || "reparation", par, motif: motif || `Réparé : ${note}` },
    episodeClos: episode,
    notification: "retour",
  };
}

/** Site d'une panne : celui du camion ce jour-là (preuve du jour), sinon celui de la déclaration */
const siteDe = (e, presences) => {
  const p = presences?.get?.(cleMateriel(e.camion));
  return p?.site || siteActuel(e.site || "") || e.site || "";
};

/**
 * Pannes à traiter, un camion une fois : tickets ouverts, puis camions immobilisés vus au pointage sans ticket.
 * @param entries         saisies de la Maintenance (pannes ouvertes au moins)
 * @param immobilisations liste du serveur (listerImmobilisations) ; ne retient que celles vues au pointage
 * @param presences       Map clé matériel → { site } (camions sur les sites ce jour-là), facultatif
 * @param site            "" = tous les sites
 */
export function pannesDuSite({ entries = [], immobilisations = [], presences = null, site = "", maintenant = Date.now() }) {
  const lignes = [];
  const vus = new Set();
  for (const e of entries) {
    if (!estOuverte(e) || !e.camion) continue;
    const s = siteDe(e, presences);
    if (site && s !== site) continue;
    const d = declarantDe(e);
    const debut = msDe(e.ts);
    lignes.push({ id: e.id, sorte: "ticket", entree: e, immat: String(e.camion).toUpperCase(), cle: cleMateriel(e.camion), site: s, numero: e.ticket_numero || e.ot_numero || "",
      type: e.type, description: e.description || "", origine: d.origine, declarant: d.nom, chauffeurs: chauffeursDeLaPanne(e).noms, depuis: debut,
      jours: debut ? Math.max(1, Math.ceil((maintenant - debut) / 86400000)) : null, signalements: (e.signalements || []).length,
      roule: e.roule === true, freinage: e.freinage || null });
    vus.add(cleMateriel(e.camion));
  }
  for (const x of immobilisations || []) {
    const cle = cleMateriel(x.immat);
    if (vus.has(cle) || !(x.sources || []).includes("pointage") || (x.sources || []).includes("maintenance")) continue;
    const s = siteActuel(x.site || "") || x.site || "";
    if (site && s !== site) continue;
    lignes.push({ id: `pointage-${cle}`, sorte: "pointage", immat: x.immat, cle, site: s, numero: "", type: "panne", description: x.cause || "", origine: ORIGINES_DECLARATION.pointage,
      declarant: x.chauffeur || "", chauffeurs: x.chauffeur ? [x.chauffeur] : [], depuis: Date.parse(`${x.depuis}T08:00:00Z`) || 0, jours: x.jours ?? null, signalements: 0 });
    vus.add(cle);
  }
  return lignes.sort((a, b) => String(a.site).localeCompare(String(b.site), "fr") || (a.depuis || 0) - (b.depuis || 0));
}

/** Texte de la notification au chauffeur */
export const messageRepare = (immat, nom, note) => ({
  titre: `✅ ${immat} réparé : vous pouvez reprendre le travail`,
  corps: `Réparé par ${nom}${note ? ` : ${note}` : ""}. Vous pouvez de nouveau pointer « En fonction avec camion ».`,
});

// ---------------------------------------------------------------- Confirmation de la réparation (16/12/2026)
// Mme SOULAMA : « quand un maintenancier confirme avoir réparé un camion, le responsable des opérations et le superviseur
// confirment ; le chauffeur aussi : quand il pointera, il devra confirmer, ou le dernier chauffeur qui a été sur le camion
// peut également confirmer, au moment du pointage. Si les réponses sont négatives, notifier la Direction, le responsable
// de la Maintenance, le superviseur et le maintenancier. »
// Une réparation (mnt_reparations) attend deux réponses : « superviseur » (superviseur, responsable des opérations) et
// « chauffeur » (celui qui pointe sur le camion, ou le dernier chauffeur). Deux « oui » : confirmée ; un « non » : contestée
// (le camion repasse en panne, la panne est rouverte).
export const STATUTS_REPARATION = { a_confirmer: "À confirmer", confirmee: "Confirmée", contestee: "Contestée" };
export const REPONSES_CHAUFFEUR = { oui: "Oui, il est bien réparé", non: "Non, il n'est pas réparé", pas_vu: "Je n'étais pas sur ce camion" };
export const MESSAGE_CONFIRMER_REPARATION = (immat) => `Le camion ${immat} a été déclaré réparé : confirmez s'il est bien réparé avant d'enregistrer.`;
export const MESSAGE_NON_REPARE_AVEC_CAMION = (immat) => `Vous dites que ${immat} n'est pas réparé : déclarez « Sur site sans camion », motif « Camion en panne ».`;

/** Réparations qui attendent la réponse du chauffeur pour ce pointage : celles du camion pointé (obligatoires) et celles
 * dont la personne était le chauffeur (facultatives) */
export function reparationsPourPointage({ reparations = [], vehicule = "", nom = "", cleNom = (s) => String(s || "").trim().toUpperCase() }) {
  const k = cleMateriel(vehicule);
  const n = cleNom(nom);
  const attente = reparations.filter((r) => r.statut === "a_confirmer" && !r.chauffeur);
  const obligatoires = k ? attente.filter((r) => r.cle === k) : [];
  const facultatives = n ? attente.filter((r) => r.cle !== k && (r.chauffeursCles || []).includes(n)) : [];
  return { obligatoires, facultatives };
}

/** Contrôle des réponses du chauffeur : { [id]: { reponse, motif } } */
export function controlerReponsesChauffeur({ obligatoires = [], facultatives = [], reponses = {}, situation }) {
  for (const r of obligatoires) {
    const x = reponses[r.id];
    if (!x || !["oui", "non"].includes(x.reponse)) return MESSAGE_CONFIRMER_REPARATION(r.immat);
    // Panne qui laisse travailler (freinage signalé au contrôle avant départ, 20/12/2026) : « non » permis avec le camion
    if (x.reponse === "non" && situation === "en_fonction_camion" && !r.roulante) return MESSAGE_NON_REPARE_AVEC_CAMION(r.immat);
  }
  for (const r of [...obligatoires, ...facultatives]) {
    const x = reponses[r.id];
    if (x?.reponse === "non" && String(x.motif || "").trim().length < 3) return `Dites ce qui ne va pas sur ${r.immat}.`;
  }
  return null;
}

/** Applique une réponse (« superviseur » ou « chauffeur ») et recalcule le statut */
export function appliquerReponseReparation(r, { role, reponse, motif = "", par, at }) {
  if (!["superviseur", "chauffeur", "hse"].includes(role)) throw new Error("Réponse inconnue.");
  if (role === "hse" && !r.hseDemande) throw new Error("Le HSE ne confirme pas les réparations de ce site.");
  if (r.statut !== "a_confirmer") throw new Error(`Cette réparation est déjà ${STATUTS_REPARATION[r.statut]?.toLowerCase() || "traitée"}.`);
  if (r[role]) throw new Error(role === "superviseur" ? "Le superviseur a déjà répondu." : role === "hse" ? "Le HSE a déjà répondu." : "Le chauffeur a déjà répondu.");
  if (!["oui", "non"].includes(reponse)) throw new Error("Répondez oui ou non.");
  if (reponse === "non" && String(motif).trim().length < 3) throw new Error("Dites ce qui ne va pas.");
  if (par?.uid && r.par?.uid === par.uid) throw new Error("Le maintenancier qui a réparé ne confirme pas sa propre réparation.");
  const apres = { ...r, [role]: { reponse, motif: String(motif).trim().slice(0, 250), par, at } };
  apres.statut = reponse === "non" ? "contestee" : apres.superviseur?.reponse === "oui" && apres.chauffeur?.reponse === "oui" ? "confirmee" : "a_confirmer";
  return apres;
}

// ---------------------------------------------------------------- Ration bloquée et HSE (Mme SOULAMA, 30/12/2026)
// « Une fois la panne fermée, le chauffeur reçoit une notification pour confirmer si la panne est réparée, oui ou non. La
// ration ne peut être demandée tant qu'il n'a pas confirmé ou infirmé. Envoyer aussi une notification à M. Ankra pour qu'il
// puisse confirmer sur le site de Tongon et Fonondara. Pareil pour le superviseur du site où la panne est déclarée. Il a
// 72 heures pour confirmer ou infirmer… s'il ne répond pas, après ça, sa ration est bloquée. »
// Réparations déclarées à partir du 31/12/2026 seulement (les anciennes ne bloquent personne après coup).
export const DEBUT_BLOCAGE_REPARATION = Date.parse("2026-12-31T00:00:00Z");
export const DELAI_SUPERVISEUR_H = 72;
/** Sites où M. ANKRA (HSE) confirme aussi les réparations */
export const SITES_HSE_REPARATION = ["Tongon", "Fonondara/Boundiali"];
export const hseDemandePour = (site) => SITES_HSE_REPARATION.includes(String(site || "").trim());
export const ROLES_REPARATION = { chauffeur: "Chauffeur", superviseur: "Superviseur du site", hse: "HSE" };

/**
 * Réparation qui bloque la ration de cette personne : { id, immat, role, at } ou null.
 * Chauffeur de la panne sans réponse : tout de suite ; superviseur attendu du site sans réponse du superviseur : après 72 h.
 */
export function blocageReparation(reparations = [], nom = "", now = Date.now(), cleNom = (s) => String(s || "").trim().toUpperCase()) {
  const n = cleNom(nom);
  if (!n) return null;
  for (const r of reparations) {
    if (r?.statut !== "a_confirmer" || !(Number(r.at) >= DEBUT_BLOCAGE_REPARATION)) continue;
    if (!r.chauffeur && (r.chauffeursCles || []).includes(n)) return { id: r.id, immat: r.immat, role: "chauffeur", at: r.at };
    if (!r.superviseur && (r.superviseursCles || []).includes(n) && now - r.at >= DELAI_SUPERVISEUR_H * 3600000) return { id: r.id, immat: r.immat, role: "superviseur", at: r.at };
  }
  return null;
}
export const texteBlocageReparation = (b) => !b ? "" : b.role === "superviseur"
  ? `réparation de ${b.immat} pas confirmée par le superviseur depuis plus de ${DELAI_SUPERVISEUR_H} heures`
  : `réparation de ${b.immat} pas encore confirmée par le chauffeur (oui ou non)`;
export const CONSEIL_BLOCAGE_REPARATION = "La personne répond « Oui, réparé » ou « Non » dans « Réparations à confirmer » (notification reçue, ou Accueil). La ration revient dès la réponse.";

/** Heures restantes au superviseur avant le blocage de sa ration (0 si dépassé) */
export const heuresRestantesSuperviseur = (r, now = Date.now()) => Math.max(0, Math.ceil((Number(r?.at || 0) + DELAI_SUPERVISEUR_H * 3600000 - now) / 3600000));

/**
 * Rôles que cette personne peut tenir sur une réparation à confirmer : ["chauffeur" | "superviseur" | "hse"].
 * `superviseur` = superviseur attendu du site, ou superviseur / responsable des opérations ; `hse` = M. ANKRA.
 */
export function rolesPourReparation(r, { uid = "", cle = "", superviseur = false, hse = false } = {}) {
  if (r?.statut !== "a_confirmer" || (uid && r.par?.uid === uid)) return [];
  const out = [];
  if (!r.chauffeur && ((cle && (r.chauffeursCles || []).includes(cle)) || (uid && (r.chauffeursUids || []).includes(uid)))) out.push("chauffeur");
  if (!r.superviseur && (superviseur || (cle && (r.superviseursCles || []).includes(cle)) || (uid && (r.superviseursAttendus || []).some((x) => x.uid === uid)))) out.push("superviseur");
  if (!r.hse && r.hseDemande && hse) out.push("hse");
  return out;
}

export const etatReponse = (x) => (!x ? "En attente" : x.reponse === "oui" ? `Oui · ${x.par?.nom || ""}` : `Non · ${x.par?.nom || ""}${x.motif ? ` : ${x.motif}` : ""}`);

// ---------------------------------------------------------------- Camions en panne qui travaillent (16/12/2026)
// Mme SOULAMA : « beaucoup de camions sont en panne alors que les chauffeurs sont en train de travailler : si le chauffeur
// a travaillé dessus, le camion n'est pas en panne ». Et : « le superviseur, en se pointant, doit confirmer les camions en
// panne ou annoncer les camions en panne, de telle sorte que le chauffeur ne puisse pas se pointer comme s'il travaillait ».
/** États qui interdisent de pointer « avec camion » (panne, attente de pièce, arrêt complet) */
export const ETATS_BLOQUANTS = ["panne", "attente_piece", "arret"];
export const MOTIF_PANNE_ANNONCE = "Panne";
export const messageCamionEnPanne = (immat, { motif = "", depuis = "", par = "" } = {}) =>
  `Le camion ${immat} est déclaré en panne${par ? ` par ${par}` : ""}${depuis ? ` depuis le ${depuis}` : ""}${motif ? ` (${motif})` : ""}. Vous ne pouvez pas pointer « En fonction avec camion » dessus : pointez « Sur site sans camion », motif « Camion en panne ». S'il est réparé, la Maintenance doit d'abord toucher « Réparé ».`;
// Pointer et travailler sur un camion en panne (Mme SOULAMA, 28/12/2026 : « mettre la possibilité de pointer et de travailler
// sur un véhicule ou un engin en panne, malgré le fait qu'il soit en panne, mais ça envoie un message à la maintenance, à la
// direction, disant que normalement il ne peut pas conduire ») : la panne et l'attente de pièce (et la panne annoncée le matin)
// ne bloquent plus ; l'arrêt complet bloque toujours.
export const ETATS_PANNE_TOLERES = ["panne", "attente_piece"];
export const MESSAGE_PANNE_CONDUITE = "C'est enregistré, mais la Maintenance et la Direction sont prévenues : normalement, il ne peut pas être conduit.";
export const messagePanneConduite = (immat, { motif = "", depuis = "", par = "" } = {}) =>
  `Le camion ${immat} est déclaré en panne${par ? ` par ${par}` : ""}${depuis ? ` depuis le ${depuis}` : ""}${motif ? ` (${motif})` : ""}. ${MESSAGE_PANNE_CONDUITE}`;
/** Message à la Maintenance et à la Direction quand quelqu'un pointe ou travaille sur un camion en panne */
export function alertePanneConduite({ immat, personne = "", site = "", motif = "", contexte = "pointage" } = {}) {
  const verbe = contexte === "convoi" ? "est parti(e) en convoi avec" : contexte === "production" ? "travaille en production avec" : "a pointé sur";
  return {
    titre: `⚠️ ${immat} est en panne`,
    corps: `${personne || "Un chauffeur"} ${verbe} ${immat}${site ? ` à ${site}` : ""}, alors que ce camion est déclaré en panne dans la Maintenance${motif ? ` (${motif})` : ""}. Normalement, il ne peut pas le conduire.`,
  };
}
/** Panne annoncée le matin par le superviseur pour ce camion ce jour-là (annonces du jour, tous sites) */
export function panneAnnoncee(annonces = [], immat) {
  const k = cleMateriel(immat);
  for (const a of annonces) for (const v of a.vehicules || []) {
    if (cleMateriel(v.plaque) === k && v.travail === false && v.motif === MOTIF_PANNE_ANNONCE) return { site: a.site, par: a.par?.nom || a.par || "" };
  }
  return null;
}
