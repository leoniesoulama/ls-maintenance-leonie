// =============================================================
// Pilotage : activité de toute l'entreprise et services qui n'ont rien fait (Mme SOULAMA, 20/12/2026).
// Chaque jour, par service (Opérations, Maintenance, HSE, Caisse et finances, RH, Pointage, Coursiers, Financier,
// Administration) : ce qui a été fait (actions enregistrées par l'application + données du jour), et chaque responsable
// attendu sans aucune action dans la journée. La Direction et le support ne sont pas comptés.
// Sources : journal des actions (journal_actions, écrit par le serveur à chaque action réussie depuis la v530),
// saisies de la Maintenance (écrites directement par le téléphone) et compteurs du jour (convois, pointages, inspections…).
// Le pointage d'une personne pour elle-même n'est pas une activité de son service.
// Logique pure, sans Firebase.
// =============================================================

export const SERVICES_PILOTAGE = [
  { k: "operations", libelle: "Opérations", icone: "truck" },
  { k: "maintenance", libelle: "Maintenance", icone: "wrench" },
  { k: "hse", libelle: "HSE", icone: "shield" },
  { k: "caisse", libelle: "Caisse et finances", icone: "wallet" },
  { k: "rh", libelle: "Ressources humaines", icone: "users" },
  { k: "pointage", libelle: "Pointage et rations", icone: "clock" },
  { k: "coursiers", libelle: "Coursiers", icone: "bike" },
  { k: "financier", libelle: "Financier (banque)", icone: "landmark" },
  { k: "administration", libelle: "Administration et paramètres", icone: "settings" },
];
export const CLES_SERVICES = SERVICES_PILOTAGE.map((s) => s.k);

/** Verbes d'action (début du nom de la commande) : les lectures (lister, lire, rapport…) ne sont pas des actions */
const PREFIXES_ACTION = ["creer", "enregistrer", "declarer", "modifier", "valider", "refuser", "payer", "joindre", "annuler", "decider", "decision",
  "confirmer", "signer", "soumettre", "affecter", "sortir", "receptionner", "monter", "ajouter", "retirer", "traiter", "attester", "completer",
  "prolonger", "remettre", "cloturer", "annoncer", "agir", "demander", "proposer", "inscrire", "saisir", "importer", "corriger", "supprimer",
  "deposer", "lancer", "repondre", "approvisionner", "transferer", "poser", "signaler", "relancer", "resoudre", "emettre", "lier", "regulariser",
  "marquer", "terminer", "reprendre", "passer", "faire", "designer", "accepter", "habiliter", "reinitialiser", "definir", "changer", "envoyer",
  "controle", "viser", "photos", "separer", "arreter", "exception", "contester", "freinage", "lever", "classer", "synchroniser", "aligner",
  "noter", "initialiser", "prendre", "suivre", "observer", "basculer", "rattacher", "habiliter"];
/** Commandes automatiques ou personnelles, jamais comptées */
export const COMMANDES_IGNOREES = ["prendreConnaissance", "noterAide", "deverrouillerModule", "definirCodePersonnel", "definirCodeCaisse",
  "definirPremierMotDePasse", "connexionSansMotDePasse", "changerRoleTest", "activerSupport", "copieCoursesAbidjanaise", "preparerJourRapport",
  "preparerJourMaintenance", "genererRapportQuotidien", "genererRapportMaintenance", "enregistrerFavori", "retirerFavori", "repondreFinService",
  "initialiserComptes", "initialiserSalariesRH", "migrerProfilsCaisse", "suivreCourrierRH"];
/** Pointage de la personne elle-même : pas une activité de son service */
const POINTAGE_PERSONNEL = ["declarerSituation", "declarerFinDeJournee", "deposerPiecePointage", "demanderEntreeRH"];

/** La commande est-elle une action (et pas une lecture ni une commande automatique) ? */
export function estAction(type) {
  const t = String(type || "");
  if (!t || COMMANDES_IGNOREES.includes(t)) return false;
  return PREFIXES_ACTION.some((p) => t.startsWith(p) && (t.length === p.length || /[A-Z]/.test(t[p.length])));
}
/** Une action du journal compte-t-elle comme activité de service ? */
export function actionComptee(a) {
  if (!a || !estAction(a.type) || a.roleCaisse === "DG") return false;
  if (POINTAGE_PERSONNEL.includes(a.type) && (!a.pour || a.pour === `u:${a.uid}`)) return false;
  return true;
}

// ---------------------------------------------------------------- Libellés
const VERBES = {
  creer: "Création", enregistrer: "Enregistrement", declarer: "Déclaration", modifier: "Modification", valider: "Validation", refuser: "Refus",
  payer: "Paiement", joindre: "Pièce jointe", annuler: "Annulation", decider: "Décision", decision: "Décision", confirmer: "Confirmation",
  signer: "Signature", soumettre: "Envoi", affecter: "Affectation", sortir: "Sortie", receptionner: "Réception", monter: "Montage",
  ajouter: "Ajout", retirer: "Retrait", traiter: "Traitement", attester: "Attestation", completer: "Complément", prolonger: "Prolongation",
  remettre: "Remise", cloturer: "Clôture", annoncer: "Annonce", agir: "Action", demander: "Demande", proposer: "Proposition",
  inscrire: "Inscription", saisir: "Saisie", importer: "Import", corriger: "Correction", supprimer: "Suppression", deposer: "Dépôt",
  lancer: "Lancement", repondre: "Réponse", approvisionner: "Approvisionnement", transferer: "Transfert", poser: "Pose", signaler: "Signalement",
  relancer: "Relance", resoudre: "Résolution", emettre: "Envoi", lier: "Lien", regulariser: "Régularisation", marquer: "Marquage",
  terminer: "Fin", reprendre: "Reprise", passer: "Passage", faire: "Réalisation", designer: "Désignation", accepter: "Acceptation",
  habiliter: "Habilitation", reinitialiser: "Réinitialisation", definir: "Définition", changer: "Changement", envoyer: "Envoi",
  controle: "Contrôle", viser: "Visa", photos: "Photos", separer: "Séparation", arreter: "Arrêt", exception: "Exception",
  contester: "Contestation", freinage: "Freinage", lever: "Levée", classer: "Classement", synchroniser: "Synchronisation", aligner: "Alignement",
  noter: "Note", initialiser: "Initialisation", prendre: "Prise en charge", suivre: "Suivi", observer: "Observation", basculer: "Bascule", rattacher: "Rattachement",
};
const MOTS = {
  Demande: "demande", Demandes: "demandes", Pieces: "pièces", Piece: "pièce", Pdr: "demande d'achat", Rh: "RH", Hse: "HSE", Fin: "(banque)",
  Situation: "pointage", Fin_: "", DeJournee: "de journée", Convoi: "convoi", Etat: "état", Materiel: "matériel", Ration: "ration", Rations: "rations",
  Lot: "lot", Course: "course", Entree: "entrée", Site: "site", Equipe: "équipe", Personne: "personne", Personnel: "personnel", Compte: "compte",
  Caisse: "caisse", Bon: "bon", Bons: "bons", Panne: "panne", Repare: "réparation", Reparation: "réparation", Inspection: "inspection",
  Rapport: "rapport", Mouvement: "mouvement", Formation: "formation", Absence: "absence", Conge: "congé", Planning: "planning", Pointage: "pointage",
  Affectation: "affectation", Ressource: "ressource", Arrivee: "arrivée", Depart: "départ", Mission: "mission", Evenement: "événement", Suivi: "suivi",
  Alerte: "alerte", Journee: "journée", Production: "production", Camions: "camions", Securite: "sécurité", Epi: "ÉPI", Pneus: "pneus", Pneu: "pneu",
  Article: "article", Ticket: "ticket", Saisie: "saisie", Signalement: "signalement", Courrier: "courrier", Sanction: "sanction", Contrat: "contrat",
  Document: "document", Tiers: "fournisseur ou client", Demarche: "démarche", Bennage: "bennage", Prolongation: "prolongation", Remplacant: "remplaçant",
  Transport: "transport", Avance: "avance", Acompte: "acompte", Bloc: "bloc", Justificatif: "justificatif", Recu: "reçu", Infos: "informations",
};
/** Libellé lisible d'une commande (« creerDemande » → « Création demande ») */
export function libelleAction(type) {
  const t = String(type || "");
  if (t.startsWith("saisie_")) return `Saisie Maintenance : ${t.slice(7).replace(/_/g, " ")}`;
  const verbe = PREFIXES_ACTION.filter((p) => t.startsWith(p)).sort((a, b) => b.length - a.length)[0];
  if (!verbe) return t;
  const reste = t.slice(verbe.length).match(/[A-Z][a-z0-9]*/g) || [];
  const mots = reste.map((m) => MOTS[m] ?? m.toLowerCase()).filter(Boolean).join(" ");
  return `${VERBES[verbe] || verbe}${mots ? ` : ${mots}` : ""}`;
}

// ---------------------------------------------------------------- Personnes
const motsTries = (s) => String(s || "").replace(/\(.*?\)/g, " ").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
export const cleNom = motsTries;

/**
 * Responsables attendus chaque jour, par service (jamais la Direction ni le support).
 * @param utilisateurs  [{ uid, nom, roleCaisse, roleMaintenance, poste, actif, terrain }]
 * @param cfgOps        configuration des Opérations fusionnée
 * @param cfgRH         { habiliteUids }
 * @param noms          { rh: [...], maintenance: [...], hse: [...] } personnes nommées (côté serveur)
 */
export function responsablesAttendus({ utilisateurs = [], cfgOps = {}, cfgRH = {}, noms = {} } = {}) {
  const uidsDe = (l) => new Set((l || []).map((x) => x?.uid).filter(Boolean));
  const ops = new Set([...uidsDe(cfgOps.responsables), ...uidsDe(cfgOps.coordinateurs), ...uidsDe(cfgOps.superviseurs), ...uidsDe(cfgOps.dispatcheurs), ...uidsDe(cfgOps.agentsSuivi), ...uidsDe(cfgOps.preenregistreurs)]);
  const mnt = uidsDe(cfgOps.maintenance); const hse = uidsDe(cfgOps.hse); const rh = new Set(cfgRH.habiliteUids || []);
  const nomme = (cle, liste) => (liste || []).some((n) => motsTries(n) === cle);
  const res = [];
  for (const u of utilisateurs) {
    if (!u?.uid || u.actif === false || u.terrain === true || u.roleCaisse === "DG" || u.support) continue;
    const cle = motsTries(u.nom); const r = u.roleCaisse; const services = new Set();
    if (["OPS", "N1"].includes(r) || ops.has(u.uid)) services.add("operations");
    if (r === "TECH" || u.roleMaintenance === "responsable" || mnt.has(u.uid) || nomme(cle, noms.maintenance)) services.add("maintenance");
    if (r === "HSE" || hse.has(u.uid) || nomme(cle, noms.hse)) services.add("hse");
    if (["RAF", "CAISSE"].includes(r)) services.add("caisse");
    if (rh.has(u.uid) || nomme(cle, noms.rh)) services.add("rh");
    if (r === "COURSIER" || /COURSIER/i.test(String(u.poste || ""))) services.add("coursiers");
    if (services.size) res.push({ uid: u.uid, nom: u.nom || "", poste: u.poste || "", roleCaisse: r || null, services: [...services], cle });
  }
  return res.sort((a, b) => a.nom.localeCompare(b.nom));
}

// ---------------------------------------------------------------- Activité d'une journée
/** Saisies de la Maintenance → actions (le nom de l'auteur, sans le rôle entre parenthèses) */
export const actionsDesSaisies = (saisies = []) => saisies.filter((s) => s?.maintenancier).map((s) => ({
  at: Date.parse(s.ts) || null, uid: null, nom: String(s.maintenancier).replace(/\s*\(.*\)\s*$/, "").trim(),
  type: `saisie_${s.type || "autre"}`, service: "maintenance", detail: [s.camion, s.site].filter(Boolean).join(" · "),
}));

/**
 * Activité d'une journée.
 * @param actions      journal_actions de la journée { at, uid, nom, type, service, pour }
 * @param saisies      saisies de la Maintenance de la journée
 * @param indicateurs  { service: [{ k, libelle, valeur }] } compteurs tirés des données du jour
 * @param responsables responsablesAttendus(...)
 * @param journalComplet false : le journal des actions n'existait pas encore ce jour-là (avant la v530)
 */
export function activiteDuJour({ date, actions = [], saisies = [], indicateurs = {}, responsables = [], journalComplet = true } = {}) {
  const toutes = [...actions.filter(actionComptee), ...actionsDesSaisies(saisies)].sort((a, b) => (a.at || 0) - (b.at || 0));
  const parUid = new Map(); const parCle = new Map();
  for (const a of toutes) {
    const k = a.uid ? `u:${a.uid}` : `n:${motsTries(a.nom)}`;
    (parUid.get(k) || parUid.set(k, []).get(k)).push(a);
    const c = motsTries(a.nom); if (c) (parCle.get(c) || parCle.set(c, []).get(c)).push(a);
  }
  const actionsDe = (r) => {
    const l = new Map();
    for (const a of [...(parUid.get(`u:${r.uid}`) || []), ...(parCle.get(r.cle) || [])]) l.set(`${a.at}|${a.type}|${a.detail || ""}`, a);
    return [...l.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
  };
  const personnes = responsables.map((r) => { const l = actionsDe(r); return { ...r, actions: l.length, premiere: l[0]?.at || null, derniere: l.at(-1)?.at || null, liste: l.slice(-100) }; });
  const services = SERVICES_PILOTAGE.map((s) => {
    const liste = toutes.filter((a) => a.service === s.k);
    const ind = (indicateurs[s.k] || []).filter((i) => i && i.libelle);
    const volume = liste.length + ind.reduce((t, i) => t + (Number(i.valeur) || 0), 0);
    const resp = personnes.filter((p) => p.services.includes(s.k));
    const auteurs = new Map();
    for (const a of liste) { const n = a.nom || "?"; auteurs.set(n, (auteurs.get(n) || 0) + 1); }
    return {
      ...s, actions: liste.length, indicateurs: ind, volume, inactif: volume === 0,
      responsables: resp.map((p) => ({ uid: p.uid, nom: p.nom, poste: p.poste, actions: p.actions, derniere: p.derniere })),
      sansActivite: resp.filter((p) => p.actions === 0).map((p) => ({ uid: p.uid, nom: p.nom, poste: p.poste })),
      auteurs: [...auteurs.entries()].map(([nom, n]) => ({ nom, actions: n })).sort((a, b) => b.actions - a.actions).slice(0, 30),
      liste: liste.slice(-200).reverse(),
    };
  });
  const inactifs = personnes.filter((p) => p.actions === 0).map((p) => ({ uid: p.uid, nom: p.nom, poste: p.poste, services: p.services }));
  const actifs = personnes.filter((p) => p.actions > 0).sort((a, b) => b.actions - a.actions).map((p) => ({ uid: p.uid, nom: p.nom, poste: p.poste, services: p.services, actions: p.actions, premiere: p.premiere, derniere: p.derniere }));
  const servicesInactifs = services.filter((s) => s.inactif);
  return {
    date, journalComplet,
    totaux: { actions: toutes.length, services: services.length, servicesActifs: services.length - servicesInactifs.length, servicesInactifs: servicesInactifs.length,
      responsables: personnes.length, responsablesActifs: actifs.length, responsablesInactifs: journalComplet ? inactifs.length : null },
    services, inactifs: journalComplet ? inactifs : [], actifs, servicesInactifs: servicesInactifs.map((s) => s.libelle),
    points: pointsActivite({ services, inactifs, journalComplet }),
  };
}

export function pointsActivite({ services = [], inactifs = [], journalComplet = true }) {
  const p = [];
  const sans = services.filter((s) => s.inactif);
  if (sans.length) p.push({ niveau: "alerte", texte: `Aucune activité enregistrée : ${sans.map((s) => s.libelle).join(", ")}.` });
  else p.push({ niveau: "ok", texte: "Tous les services ont une activité enregistrée." });
  if (!journalComplet) p.push({ niveau: "info", texte: "Le relevé des actions par personne commence le jour de la mise en ligne de la version 530 : avant, seuls les compteurs du jour et les saisies de la Maintenance sont connus." });
  else if (inactifs.length) p.push({ niveau: "alerte", texte: `${inactifs.length} responsable(s) sans aucune action aujourd'hui : ${inactifs.slice(0, 8).map((x) => x.nom).join(", ")}${inactifs.length > 8 ? "…" : ""}.` });
  const top = services.filter((s) => !s.inactif).sort((a, b) => b.volume - a.volume)[0];
  if (top) p.push({ niveau: "info", texte: `Service le plus actif : ${top.libelle} (${top.volume}).` });
  return p;
}
