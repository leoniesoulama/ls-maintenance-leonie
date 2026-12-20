// =============================================================
// Module Coursier (Mme SOULAMA, 14/12/2026 : « chaque collaborateur aura l'onglet coursier ; ils pourront faire une demande
// de course et voir les courses à faire du coursier ; notifier toujours à l'agent quel coursier est trop chargé ; les
// coursiers n'ont besoin que de la Caisse et de leur module »). Logique pure, partagée par l'application et le serveur.
// =============================================================

/**
 * Les coursiers : comptes au rôle Caisse COURSIER, ou dont le poste est « Coursier » (Mme SOULAMA, 14/12/2026 : DJAKI et
 * SANGARE gardent leur rôle, « ils sont coursiers »)
 */
export const ROLE_COURSIER = "COURSIER";
export const posteCoursier = (poste) => /coursier/i.test(String(poste || ""));
export const estCoursier = (u) => (u?.roleCaisse || u?.c) === ROLE_COURSIER || posteCoursier(u?.poste);
export const estDirectionCourses = (u) => u?.support === true || (u?.roleCaisse || u?.c) === "DG";

/** Un coursier est « trop chargé » à partir de 5 courses à faire ou en route */
export const SEUIL_CHARGE = 5;

export const MOTIFS_COURSE = [
  "Dépôt de courrier", "Retrait de courrier", "Dépôt de facture", "Retrait de chèque", "Dépôt de dossier",
  "Retrait d'attestation", "Opération bancaire", "Formalités fiscales", "Formalités douanières", "CNPS",
  "Achat de pièces", "Retrait de pièces", "Livraison de documents", "Visite technique", "Dépôt d'appel d'offres",
  "Recouvrement", "Démarche commerciale", "Course Direction", "Autre motif",
];
export const LIEUX_COURSE = [
  "Siège LS", "L'Abidjanaise d'Assurances", "Plateau - Banques", "Plateau - Administration", "Plateau - Impôts (DGI)",
  "Plateau - Trésor", "Adjamé", "Treichville", "Marcory Zone 4", "Koumassi Zone industrielle", "Yopougon Zone industrielle",
  "Vridi", "Port d'Abidjan", "Douanes", "CNPS", "SICTA - Visite technique", "Mairie", "Tribunal / Greffe",
  "Fournisseur de pièces", "Aéroport", "Bingerville", "Grand-Bassam", "Anyama", "Songon", "Autre lieu",
];
/**
 * Zones d'Abidjan (Mme SOULAMA, 14/12/2026 : « un menu déroulant avec les différents types de zones : Cocody, Mermoz,
 * Engrais 8e tranche, Yopougon, Maroc, etc. et Autres. Le but est de faciliter. ») ; les courses d'une même zone se font
 * ensemble.
 */
export const ZONE_AUTRE = "Autre zone";
export const ZONES_COURSE = [
  { commune: "Plateau", zones: ["Plateau"] },
  { commune: "Cocody", zones: ["Cocody Centre", "Mermoz", "Deux Plateaux", "Vallons", "Riviera", "Riviera Palmeraie", "Angré", "8e tranche / Engrais", "Faya", "Bonoumin"] },
  { commune: "Adjamé", zones: ["Adjamé", "Williamsville"] },
  { commune: "Attécoubé", zones: ["Attécoubé"] },
  { commune: "Yopougon", zones: ["Yopougon", "Yopougon Maroc", "Yopougon Niangon", "Yopougon Zone industrielle"] },
  { commune: "Abobo", zones: ["Abobo"] },
  { commune: "Treichville", zones: ["Treichville", "Port d'Abidjan"] },
  { commune: "Marcory", zones: ["Marcory", "Zone 4", "Biétry"] },
  { commune: "Koumassi", zones: ["Koumassi", "Koumassi Zone industrielle"] },
  { commune: "Port-Bouët", zones: ["Port-Bouët", "Vridi", "Aéroport"] },
  { commune: "Hors Abidjan", zones: ["Bingerville", "Anyama", "Songon", "Grand-Bassam"] },
  { commune: "Autre", zones: [ZONE_AUTRE] },
];
export const ZONES = ZONES_COURSE.flatMap((g) => g.zones);
const sansAccents = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Zone devinée d'un lieu écrit à la main (courses de l'Abidjanaise sans zone) : le nom de zone le plus long trouvé */
export function zoneDepuisTexte(t) {
  const x = ` ${sansAccents(t)} `;
  if (!x.trim()) return "";
  const alias = { "8e tranche / Engrais": ["8e tranche", "8eme tranche", "engrais"], "Deux Plateaux": ["2 plateaux", "deux plateaux"], "Zone 4": ["zone 4", "zone iv"], "Port d'Abidjan": ["port autonome", "port d abidjan"], "Aéroport": ["aeroport"] };
  let best = ""; let lg = 0;
  for (const z of ZONES) {
    if (z === ZONE_AUTRE) continue;
    for (const m of [sansAccents(z), ...(alias[z] || [])]) {
      if (m && x.includes(` ${m} `) && m.length > lg) { best = z; lg = m.length; }
    }
  }
  return best;
}
/** Zone d'une course pour la regrouper (anciennes courses sans zone : leur lieu) */
export const cleZone = (c) => (c?.zone ? (c.zone === ZONE_AUTRE ? `autre:${sansAccents(c.precisionZone)}` : c.zone) : c?.destination ? `lieu:${c.destination === "Autre lieu" ? sansAccents(c.precisionLieu) : c.destination}` : "");
export const libelleZone = (c) => (c?.zone ? (c.zone === ZONE_AUTRE ? c.precisionZone || ZONE_AUTRE : c.zone) : "");

/**
 * Comment la course a été faite (Mme SOULAMA, 14/12/2026 : « en moto, en taxi, avec son superviseur en véhicule ou en
 * véhicule »), demandé à la fin de chaque course
 */
export const MOYENS_COURSE = {
  moto: "À moto",
  taxi: "En taxi",
  superviseur: "Avec son superviseur (véhicule)",
  vehicule: "En véhicule",
};
/** Départ des coursiers : toujours du siège ; ils pointent au siège, présence confirmée par la RH (Mme YTE) */
export const MESSAGE_COURSIER_SIEGE = "Coursier : le pointage se fait au « Siège LS », d'où partent toutes les courses.";
export const MESSAGE_PRESENCE_COURSIER = "La présence des coursiers au siège est confirmée par Mme YTE FATIMAH KPILE (RH).";
export const URGENCES = { normale: "Normale", urgente: "Urgente" };
export const STATUTS_COURSE = {
  a_faire: { libelle: "À faire", couleur: "#2F75B5" },
  en_cours: { libelle: "En route", couleur: "#ED7D31" },
  faite: { libelle: "Faite", couleur: "#00B050" },
  en_attente: { libelle: "En attente sur place", couleur: "#B7791F" },
  echec: { libelle: "Non faite", couleur: "#C00000" },
  annulee: { libelle: "Annulée", couleur: "#808080" },
};
export const OUVERTS = ["a_faire", "en_cours", "en_attente"];
/**
 * Mise en attente (Mme SOULAMA, 14/12/2026 : « le coursier arrive à l'endroit mais ne peut pas encore effectuer la
 * course ; il doit pouvoir mettre en attente et aller faire une autre course ; l'appli doit lui demander la cause »)
 */
export const CAUSES_ATTENTE = {
  absent: "La personne à voir est absente",
  ferme: "Bureau fermé ou pause",
  pas_pret: "Le document ou le paiement n'est pas prêt",
  file: "Trop d'attente sur place",
  rendez_vous: "On m'a dit de repasser plus tard",
  autre: "Autre cause (à préciser)",
};
export const texteAttente = (a) => (a ? (a.cause === "autre" ? a.precision || CAUSES_ATTENTE.autre : CAUSES_ATTENTE[a.cause] || "") + (a.cause !== "autre" && a.precision ? ` (${a.precision})` : "") + (a.repasser ? ` · repasser vers ${a.repasser}` : "") : "");
export const estOuverte = (c) => OUVERTS.includes(c?.statut);

const texte = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const chiffres = (x) => String(x ?? "").replace(/\D/g, "");
const jourOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));

/** Demande de course nettoyée */
export function nettoyerCourse(v = {}, aujourdhui = "") {
  return {
    motif: MOTIFS_COURSE.includes(v.motif) ? v.motif : "",
    precisionMotif: texte(v.precisionMotif, 200),
    depart: texte(v.depart, 120) || "Siège LS",
    zone: ZONES.includes(v.zone) ? v.zone : "",
    precisionZone: v.zone === ZONE_AUTRE ? texte(v.precisionZone, 120) : "",
    destination: LIEUX_COURSE.includes(v.destination) ? v.destination : "",
    precisionLieu: texte(v.precisionLieu, 200),
    objet: texte(v.objet, 300),
    contact: texte(v.contact, 80),
    telephone: chiffres(v.telephone).slice(0, 13),
    urgence: v.urgence === "urgente" ? "urgente" : "normale",
    date: jourOk(v.date) ? v.date : aujourdhui,
    heureLimite: /^\d{2}:\d{2}$/.test(String(v.heureLimite || "")) ? v.heureLimite : "",
    coursier: texte(v.coursier, 80),
    // Répertoire (16/12/2026) : fournisseur, client ou administration où va le coursier (facultatif)
    tiers: tiersCourse(v.tiers),
  };
}
const TYPES_TIERS_COURSE = ["fournisseur", "prestataire", "client", "prospect", "administration", "autre"];
/** Établissement visité : { nom, type, telephone } ou null */
export function tiersCourse(t) {
  const nom = texte(t?.nom, 120);
  if (nom.length < 2) return null;
  return { nom, type: TYPES_TIERS_COURSE.includes(t.type) ? t.type : "autre", ...(chiffres(t.telephone).length >= 8 ? { telephone: chiffres(t.telephone).slice(0, 13) } : {}) };
}

/** Contrôle de la demande ; @returns liste d'erreurs */
export function controlerCourse(c, aujourdhui = "") {
  const e = [];
  if (!c.motif) e.push("Choisir le motif de la course.");
  if (c.motif === "Autre motif" && c.precisionMotif.length < 4) e.push("Préciser le motif de la course.");
  if (!c.zone) e.push("Choisir la zone de la course (Cocody, Plateau, Yopougon…).");
  if (c.zone === ZONE_AUTRE && c.precisionZone.length < 3) e.push("Préciser la zone de la course.");
  if (c.destination === "Autre lieu" && c.precisionLieu.length < 3) e.push("Préciser le lieu de la course.");
  if (c.objet.length < 3) e.push("Indiquer ce que le coursier doit déposer, retirer ou faire.");
  if (c.telephone && !/^(225)?\d{10}$/.test(c.telephone)) e.push("Numéro de téléphone du contact : 10 chiffres.");
  if (aujourdhui && c.date < aujourdhui) e.push("La date de la course ne peut pas être passée.");
  return e;
}

/** Lieu de départ d'une course (texte) et heure du départ : anciennes courses où l'heure avait remplacé le lieu */
export const lieuDepart = (c) => (typeof c?.depart === "string" && c.depart ? c.depart : "Siège LS");
export const heureDepart = (c) => Number(c?.parti?.at || (c?.depart && typeof c.depart === "object" ? c.depart.at : 0)) || 0;

/** Libellé court d'une course : « Dépôt de courrier → Plateau · Plateau - Banques » */
export function libelleCourse(c) {
  const lieu = c.destination === "Autre lieu" ? c.precisionLieu || "" : c.destination || "";
  const ou = [libelleZone(c), lieu].filter(Boolean).join(" · ") || "Lieu à préciser";
  return `${c.motif === "Autre motif" ? c.precisionMotif || "Course" : c.motif} → ${ou}`;
}

/**
 * Charge de chaque coursier : courses à faire et en route (tous jours), urgentes, faites aujourd'hui.
 * @returns [{ uid, nom, aFaire, enCours, urgentes, faitesJour, charge, tropCharge }] du moins au plus chargé
 */
export function chargesCoursiers(coursiers = [], courses = [], aujourdhui = "") {
  return coursiers.map((p) => {
    const siens = courses.filter((c) => c.coursier?.uid === p.uid);
    const ouvertes = siens.filter(estOuverte);
    const charge = ouvertes.length;
    return {
      uid: p.uid, nom: p.nom,
      aFaire: ouvertes.filter((c) => c.statut === "a_faire").length,
      enCours: ouvertes.filter((c) => c.statut === "en_cours").length,
      enAttente: ouvertes.filter((c) => c.statut === "en_attente").length,
      urgentes: ouvertes.filter((c) => c.urgence === "urgente").length,
      abidjanaise: ouvertes.filter((c) => c.source === "abidjanaise").length,
      faitesJour: siens.filter((c) => c.statut === "faite" && String(c.fini?.date || "") === aujourdhui).length,
      charge, tropCharge: charge >= SEUIL_CHARGE,
    };
  }).sort((a, b) => a.charge - b.charge || a.urgentes - b.urgentes || String(a.nom).localeCompare(String(b.nom)));
}

/** Coursier conseillé : le moins chargé */
export const coursierConseille = (charges = []) => charges[0] || null;

/**
 * Alerte « coursier trop chargé » pour l'agent qui demande (toujours donnée quand le coursier choisi l'est, avec le moins
 * chargé en face). `charge` : charge du coursier choisi AVANT la nouvelle course. @returns texte ou ""
 */
export function alerteTropCharge(choisi, charges = []) {
  if (!choisi) return "";
  const apres = (choisi.charge || 0) + 1;
  if (apres < SEUIL_CHARGE) return "";
  const autre = charges.find((x) => x.uid !== choisi.uid && !x.tropCharge);
  return `${choisi.nom} est trop chargé : ${apres} courses à faire avec la vôtre.${autre ? ` ${autre.nom} est moins chargé (${autre.charge}).` : " Tous les coursiers sont chargés : la course peut prendre du retard."}`;
}

/**
 * Ordre de la liste (Mme SOULAMA, 14/12/2026 : « triés par zone ») : la course en route, celles en attente sur place,
 * puis les courses à faire regroupées par zone — d'abord la zone où le coursier se trouve déjà, puis les zones qui ont
 * une course urgente, puis par date ; dans une zone : urgentes, date, heure limite, la plus ancienne.
 */
export function trierCourses(liste = []) {
  const ici = new Set(liste.filter((c) => ["en_cours", "en_attente"].includes(c.statut) && cleZone(c)).map((c) => `${c.coursier?.uid}|${cleZone(c)}`));
  const memeZone = (c) => ici.has(`${c.coursier?.uid}|${cleZone(c)}`);
  const ouvertesAFaire = liste.filter((c) => c.statut === "a_faire");
  const infoZone = new Map();
  for (const c of ouvertesAFaire) {
    const k = cleZone(c) || "~";
    const i = infoZone.get(k) || { urgente: false, date: "9999", heure: "99" };
    if (c.urgence === "urgente") i.urgente = true;
    const d = String(c.date || "9999");
    if (d < i.date || (d === i.date && String(c.heureLimite || "99") < i.heure)) { i.date = d; i.heure = String(c.heureLimite || "99"); }
    infoZone.set(k, i);
  }
  const rang = (c) => (c.statut === "en_cours" ? 0 : c.statut === "en_attente" ? 1 : c.statut === "a_faire" ? (memeZone(c) ? 2 : 3) : 4);
  const cleTri = (c) => { const k = cleZone(c) || "~"; const i = infoZone.get(k) || {}; return `${i.urgente ? 0 : 1}|${i.date}|${i.heure}|${k}`; };
  return [...liste].sort((a, b) => rang(a) - rang(b)
    || (a.statut === "a_faire" && b.statut === "a_faire" ? cleTri(a).localeCompare(cleTri(b)) : 0)
    || (estOuverte(a) ? (a.urgence === "urgente" ? 0 : 1) - (b.urgence === "urgente" ? 0 : 1) || String(a.date || "").localeCompare(String(b.date || "")) || String(a.heureLimite || "99").localeCompare(String(b.heureLimite || "99")) || (a.creeLe || 0) - (b.creeLe || 0)
      : (b.majLe || b.creeLe || 0) - (a.majLe || a.creeLe || 0)));
}

/** Liste triée découpée par zone pour l'affichage : [{ zone, libelle, courses }] (zone vide = « Zone non précisée ») */
export function parZone(liste = []) {
  const groupes = [];
  for (const c of trierCourses(liste)) {
    const k = cleZone(c);
    const g = groupes[groupes.length - 1];
    if (g && g.zone === k) g.courses.push(c);
    else groupes.push({ zone: k, libelle: libelleZone(c) || (c.destination ? (c.destination === "Autre lieu" ? c.precisionLieu : c.destination) : "") || "Zone non précisée", courses: [c] });
  }
  return groupes;
}

const pourAujourdhui = (c, aujourdhui) => !aujourdhui || String(c.date || "") <= aujourdhui;

/**
 * Coursier qui va déjà dans cette zone aujourd'hui (une course en route, sinon à faire) : une nouvelle course de la zone
 * lui est confiée d'office (« même si une personne a ajouté une course avant son départ, l'ajouter si elle est dans la même
 * zone »). @returns uid ou ""
 */
export function coursierDeZone(courses = [], zone, aujourdhui = "", uids = null) {
  if (!zone) return "";
  const ok = (c) => cleZone(c) === zone && (!uids || uids.includes(c.coursier?.uid)) && pourAujourdhui(c, aujourdhui);
  return (courses.find((c) => ["en_cours", "en_attente"].includes(c.statut) && ok(c)) || courses.find((c) => c.statut === "a_faire" && ok(c)))?.coursier?.uid || "";
}

/**
 * Au départ d'un coursier : les courses de la même zone, du jour, confiées d'office (sans choix du demandeur) à un autre
 * coursier qui n'est pas encore parti, sont regroupées avec lui. Un choix fait par le demandeur n'est jamais déplacé.
 */
export function aRegrouper(courses = [], course, uid, aujourdhui = "") {
  const zone = cleZone(course);
  if (!zone) return [];
  return courses.filter((c) => c.id !== course.id && c.statut === "a_faire" && c.coursier?.uid && c.coursier.uid !== uid && c.choixAuto === true
    && !c.transfert?.vers && cleZone(c) === zone && pourAujourdhui(c, aujourdhui));
}

/** Prochaine course du coursier dans la même zone, proposée dès qu'il termine (sinon null) */
export function prochaineDansZone(courses = [], course, uid) {
  const zone = cleZone(course);
  if (!zone) return null;
  return trierCourses(courses.filter((c) => c.id !== course.id && c.statut === "a_faire" && c.coursier?.uid === uid && !c.transfert?.vers && cleZone(c) === zone))[0] || null;
}

/** Après une mise en attente : la prochaine course de la même zone, sinon la première course à faire du coursier */
export function suivanteApresAttente(courses = [], course, uid) {
  return prochaineDansZone(courses, course, uid)
    || trierCourses(courses.filter((c) => c.id !== course.id && c.statut === "a_faire" && c.coursier?.uid === uid && !c.transfert?.vers))[0] || null;
}

/** Course demandée après 18 h, en attente de la réponse du coursier */
export const soirEnAttente = (c) => !!c?.horsService && !c.horsService.reponse;

/** Endroit actuel d'une course (lieu, zone) : pour l'historique de la recherche */
export const endroitDe = (c) => ({
  lieu: c.destination === "Autre lieu" ? c.precisionLieu || "" : c.destination || "",
  zone: c.zone || "", precisionZone: c.zone === ZONE_AUTRE ? c.precisionZone || "" : "",
});
const texteEndroit = (e) => [e.lieu, e.zone === ZONE_AUTRE ? e.precisionZone || ZONE_AUTRE : e.zone].filter(Boolean).join(" · ") || "lieu non précisé";

/** Actions possibles sur une course pour une personne */
export function actionsCourse(c, u) {
  if (!c || !u) return [];
  const coursier = c.coursier?.uid === u.uid;
  const demandeur = c.demandeur?.uid === u.uid;
  const direction = estDirectionCourses(u);
  // Course de l'appli de l'Abidjanaise : le coursier la confirme aussi dans LS (v439), sauf les récupérations d'argent
  if (c.source === "abidjanaise") {
    if (c.recup || c.lectureSeule || !(coursier || direction)) return [];
    if (c.statut === "a_faire") return [...(c.arrivee ? [] : ["arriver"]), "terminer", "attendre"];
    if (c.statut === "en_attente") return ["reprendre", "terminer"];
    return [];
  }
  const enTransfert = !!c.transfert?.vers?.uid;
  const a = [];
  // Course demandée hors service (après 18 h) : le coursier accepte de la faire ce soir ou la refuse (reportée à demain)
  if (c.statut === "a_faire" && soirEnAttente(c)) {
    if (coursier || direction) a.push("accepter_soir", "refuser_soir");
    if (demandeur || direction) a.push("reaffecter", "annuler");
    return [...new Set(a)];
  }
  if (c.statut === "a_faire" && !enTransfert && (coursier || direction)) a.push("demarrer");
  // Recherche d'une pièce : « pas trouvé ici, je cherche ailleurs » (lieu et zone), autant de fois que nécessaire
  // Arrivée sur le lieu de la course (Mme SOULAMA, 18/12/2026 : « Kofi n'arrive pas à pointer son arrivée sur les lieux ») :
  // une fois par endroit ; « chercher ailleurs » permet de la pointer de nouveau au nouvel endroit
  if (c.statut === "en_cours" && (coursier || direction) && !c.arrivee) a.push("arriver");
  if (c.statut === "en_cours" && (coursier || direction)) a.push("terminer", "chercher_ailleurs", "attendre", "echec");
  if (c.statut === "en_attente" && (coursier || direction)) a.push("reprendre", "terminer", "chercher_ailleurs", "echec");
  // Le coursier transfère à un autre coursier, qui accepte ou refuse (Mme SOULAMA, 14/12/2026)
  if (c.statut === "a_faire" && coursier && !enTransfert) a.push("transferer");
  if (c.statut === "a_faire" && enTransfert && c.transfert.vers.uid === u.uid) a.push("accepter", "refuser");
  if (c.statut === "a_faire" && enTransfert && (coursier || direction)) a.push("retirer_transfert");
  if (c.statut === "a_faire" && (demandeur || direction)) a.push("reaffecter", "annuler");
  if (["en_cours", "en_attente"].includes(c.statut) && direction) a.push("annuler");
  return [...new Set(a)];
}

/**
 * Transition d'une course. @returns { maj, histo } ou lève une erreur. `donnees` : { note, remisA, motif, coursier }.
 */
export function agirSurCourse(c, action, u, donnees = {}, now = Date.now(), aujourdhui = "") {
  if (!actionsCourse(c, u).includes(action)) throw new Error("Action impossible sur cette course.");
  const par = { uid: u.uid, nom: u.nom };
  const note = texte(donnees.note, 300);
  // `depart` est le lieu de départ (texte) : l'heure du départ va dans `parti` (avant la v436 elle écrasait `depart`)
  if (action === "demarrer") return { maj: { statut: "en_cours", parti: { at: now, par }, ...(typeof c.depart === "object" && c.depart ? { depart: "Siège LS" } : {}) }, histo: { at: now, par, action: "Course commencée (en route)" } };
  if (action === "arriver") {
    // La position est prise si le téléphone la donne ; sans elle l'arrivée est quand même pointée, et signalée
    const arrivee = { at: now, par, ...(donnees.gps ? { gps: donnees.gps } : { sansGps: true }) };
    return {
      maj: { arrivee, arrivees: [...(c.arrivees || []), { ...arrivee, lieu: texteEndroit(endroitDe(c)) }] },
      histo: { at: now, par, action: `Arrivé(e) sur place${donnees.gps ? "" : " (position non disponible)"}` },
    };
  }
  if (action === "attendre") {
    // La cause est toujours demandée ; « Autre » doit être précisée
    const cause = CAUSES_ATTENTE[donnees.cause] ? donnees.cause : "";
    if (!cause) throw new Error("Indiquer la cause de l'attente.");
    const precision = texte(donnees.precision, 200);
    if (cause === "autre" && precision.length < 4) throw new Error("Préciser la cause de l'attente.");
    const repasser = /^\d{2}:\d{2}$/.test(String(donnees.repasser || "")) ? donnees.repasser : "";
    const attente = { cause, precision, repasser, at: now, par, ...(donnees.gps ? { gps: donnees.gps } : {}) };
    return {
      maj: { statut: "en_attente", attente, attentes: [...(c.attentes || []), attente] },
      histo: { at: now, par, action: `Mise en attente : ${texteAttente(attente)}` },
    };
  }
  if (action === "chercher_ailleurs") {
    // Pas trouvé à cet endroit : le coursier indique le nouvel endroit et sa zone ; l'ancien est gardé dans `recherches`
    const lieu = texte(donnees.lieu, 200);
    const zone = ZONES.includes(donnees.zone) ? donnees.zone : "";
    const precisionZone = zone === ZONE_AUTRE ? texte(donnees.precisionZone, 120) : "";
    if (lieu.length < 2) throw new Error("Indiquer le nouvel endroit où chercher (magasin, quartier…).");
    if (!zone) throw new Error("Choisir la zone du nouvel endroit.");
    if (zone === ZONE_AUTRE && precisionZone.length < 3) throw new Error("Préciser la zone du nouvel endroit.");
    const avant = endroitDe(c);
    const etape = { ...avant, at: now, par, note, ...(donnees.gps ? { gps: donnees.gps } : {}) };
    const nouvel = { lieu, zone, precisionZone };
    return {
      maj: { statut: "en_cours", attente: null, arrivee: null, destination: "Autre lieu", precisionLieu: lieu, zone, precisionZone, recherches: [...(c.recherches || []), etape] },
      histo: { at: now, par, action: `Pas trouvé à ${texteEndroit(avant)} : recherche à ${texteEndroit(nouvel)}`, note },
    };
  }
  if (action === "accepter_soir") {
    return { maj: { horsService: { ...c.horsService, reponse: "acceptee", at: now, par } }, histo: { at: now, par, action: "Course du soir acceptée par le coursier (hors service)" } };
  }
  if (action === "refuser_soir") {
    const motif = texte(donnees.motif, 200);
    const demain = donnees.demain || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(demain)) throw new Error("Date du lendemain inconnue.");
    return {
      maj: { horsService: { ...c.horsService, reponse: "refusee", at: now, par, motif }, date: demain },
      histo: { at: now, par, action: `Course du soir refusée par le coursier : reportée au ${demain.split("-").reverse().join("/")}`, motif },
    };
  }
  if (action === "reprendre") return { maj: { statut: "en_cours", attente: null, repris: { at: now, par } }, histo: { at: now, par, action: "Course reprise (de retour sur place)" } };
  const moyen = MOYENS_COURSE[donnees.moyen] ? donnees.moyen : "";
  const parLeCoursier = c.coursier?.uid === u.uid;
  if (action === "terminer") {
    // Fin de course : comment elle a été faite ; le coursier confirme sur place avec la photo et la localisation
    if (!moyen) throw new Error("Indiquer comment la course a été faite (moto, taxi, avec le superviseur, véhicule).");
    if (parLeCoursier && !donnees.photo) throw new Error("Prenez une photo sur place pour confirmer la course.");
    if (parLeCoursier && !donnees.gps) throw new Error("Activez la localisation du téléphone pour confirmer la course sur place.");
    const remisA = texte(donnees.remisA, 120);
    return {
      maj: { statut: "faite", attente: null, fini: { at: now, date: aujourdhui, par, remisA, note, moyen, ...(donnees.photo ? { photo: donnees.photo } : {}), ...(donnees.gps ? { gps: donnees.gps } : {}), ...(tiersCourse(donnees.tiers) ? { tiers: tiersCourse(donnees.tiers) } : {}) } },
      histo: { at: now, par, action: `Course faite (${MOYENS_COURSE[moyen].toLowerCase()})${remisA ? `, remis à ${remisA}` : ""}`, note },
    };
  }
  const motif = texte(donnees.motif, 200);
  if (action === "echec") {
    if (!moyen) throw new Error("Indiquer comment le coursier s'est déplacé (moto, taxi, avec le superviseur, véhicule).");
    if (motif.length < 4) throw new Error("Indiquer pourquoi la course n'a pas pu être faite.");
    return { maj: { statut: "echec", attente: null, fini: { at: now, date: aujourdhui, par, motif, moyen, ...(donnees.gps ? { gps: donnees.gps } : {}) } }, histo: { at: now, par, action: `Course non faite (${MOYENS_COURSE[moyen].toLowerCase()})`, motif } };
  }
  if (action === "transferer") {
    const vers = donnees.coursier;
    if (!vers?.uid) throw new Error("Choisir le coursier.");
    if (vers.uid === c.coursier?.uid) throw new Error("C'est déjà votre course.");
    return { maj: { transfert: { vers: { uid: vers.uid, nom: vers.nom }, de: par, at: now, motif } }, histo: { at: now, par, action: `Transfert proposé à ${vers.nom} (en attente de sa réponse)`, motif } };
  }
  if (action === "accepter") {
    return { maj: { coursier: { uid: c.transfert.vers.uid, nom: c.transfert.vers.nom }, transfert: null, choixAuto: false }, histo: { at: now, par, action: `Transfert accepté par ${c.transfert.vers.nom} (avant : ${c.coursier?.nom || "—"})` } };
  }
  if (action === "refuser") {
    return { maj: { transfert: null }, histo: { at: now, par, action: `Transfert refusé par ${c.transfert.vers.nom}`, motif } };
  }
  if (action === "retirer_transfert") {
    return { maj: { transfert: null }, histo: { at: now, par, action: `Transfert à ${c.transfert.vers.nom} retiré` } };
  }
  if (action === "annuler") {
    if (motif.length < 4) throw new Error("Indiquer le motif de l'annulation.");
    return { maj: { statut: "annulee", attente: null, annulation: { at: now, par, motif } }, histo: { at: now, par, action: "Course annulée", motif } };
  }
  if (action === "reaffecter") {
    const nouveau = donnees.coursier;
    if (!nouveau?.uid) throw new Error("Choisir le coursier.");
    if (nouveau.uid === c.coursier?.uid) throw new Error("C'est déjà ce coursier.");
    return { maj: { coursier: { uid: nouveau.uid, nom: nouveau.nom }, transfert: null }, histo: { at: now, par, action: `Confiée à ${nouveau.nom} (avant : ${c.coursier?.nom || "—"})`, motif } };
  }
  throw new Error("Action inconnue.");
}

/** Numéro d'une course : CO-AAMM-NNN */
export const numeroCourse = (aujourdhui, n) => `CO-${aujourdhui.slice(2, 4)}${aujourdhui.slice(5, 7)}-${String(n).padStart(3, "0")}`;

/**
 * Modules d'un coursier (Mme SOULAMA, 14/12/2026 : « ils n'ont besoin que de la Caisse et de leur module »)
 * @param modules liste calculée pour le compte ; @returns liste réduite
 */
// Suivi des pièces (20/12/2026) : le coursier achète et dépose les pièces à la gare
export const modulesDuCoursier = (modules = []) => ["coursiers", ...modules.filter((m) => m === "caisse" || m === "suivi_pieces")];

// ---------------------------------------------------------------------------------------------------------------------
// Présence des coursiers au siège (Mme SOULAMA, 14/12/2026) : ils partent toujours du siège, y pointent, et seule
// Mme YTE FATIMAH KPILE (RH) confirme leur présence (le compte support aussi, pour l'assistance).
// ---------------------------------------------------------------------------------------------------------------------
export const CONFIRME_PRESENCE_COURSIERS = "YTE FATIMAH KPILE";
const motsTries = (n) => sansAccents(n).split(" ").filter(Boolean).sort().join(" ");
export const memeNomCoursier = (a, b) => !!motsTries(a) && motsTries(a) === motsTries(b);
/** Journée de pointage d'un coursier (par son compte, sinon par son nom, mots dans n'importe quel ordre) */
export const estJourneeCoursier = (j, coursiers = []) => coursiers.some((c) => (j?.uid && c.uid === j.uid) || memeNomCoursier(c.nom, j?.nom));
export const peutConfirmerPresenceCoursier = (u) => !!u && (u.support === true || memeNomCoursier(u.nom, CONFIRME_PRESENCE_COURSIERS));
export const MESSAGE_CONFIRMATION_COURSIER = "La présence d'un coursier au siège est confirmée seulement par Mme YTE FATIMAH KPILE (RH).";
/** Pour Mme YTE : chaque coursier et sa journée du jour (pas encore pointé, à confirmer, confirmé, retourné) */
export function presencesCoursiers(coursiers = [], jours = []) {
  return coursiers.map((c) => {
    const j = jours.find((x) => estJourneeCoursier(x, [c]));
    const etat = !j || !["declaree", "validee", "retournee"].includes(j.etat) ? "absent" : j.etat;
    return { uid: c.uid, nom: c.nom, etat, jour: j ? { id: j.id, situation: j.situation, site: j.site, heure: j.declaration?.recuLe || j.declaration?.at || null, photo: j.photo?.url || "", gps: !!j.gps } : null };
  }).sort((a, b) => ({ declaree: 0, retournee: 1, absent: 2, validee: 3 }[a.etat] - { declaree: 0, retournee: 1, absent: 2, validee: 3 }[b.etat]) || a.nom.localeCompare(b.nom));
}
