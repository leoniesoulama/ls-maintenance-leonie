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
  "Recouvrement", "Course Direction", "Autre motif",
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
  echec: { libelle: "Non faite", couleur: "#C00000" },
  annulee: { libelle: "Annulée", couleur: "#808080" },
};
export const OUVERTS = ["a_faire", "en_cours"];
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
  };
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
 * Ordre de la liste d'un coursier : en route, puis ses courses de la même zone (« la mettre tout de suite à la suite de la
 * course, même si elle est enregistrée plus tard »), puis urgentes, puis par date et heure limite, puis la plus ancienne
 */
export function trierCourses(liste = []) {
  const enRoute = new Set(liste.filter((c) => c.statut === "en_cours" && cleZone(c)).map((c) => `${c.coursier?.uid}|${cleZone(c)}`));
  const memeZone = (c) => enRoute.has(`${c.coursier?.uid}|${cleZone(c)}`);
  const rang = (c) => (c.statut === "en_cours" ? 0 : c.statut === "a_faire" ? (memeZone(c) ? 1 : c.urgence === "urgente" ? 2 : 3) : 4);
  return [...liste].sort((a, b) => rang(a) - rang(b)
    || (estOuverte(a) ? String(a.date || "").localeCompare(String(b.date || "")) || String(a.heureLimite || "99").localeCompare(String(b.heureLimite || "99")) || (a.creeLe || 0) - (b.creeLe || 0)
      : (b.majLe || b.creeLe || 0) - (a.majLe || a.creeLe || 0)));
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
  return (courses.find((c) => c.statut === "en_cours" && ok(c)) || courses.find((c) => c.statut === "a_faire" && ok(c)))?.coursier?.uid || "";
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

/** Actions possibles sur une course pour une personne */
export function actionsCourse(c, u) {
  if (!c || !u) return [];
  const coursier = c.coursier?.uid === u.uid;
  const demandeur = c.demandeur?.uid === u.uid;
  const direction = estDirectionCourses(u);
  // Course de l'appli de l'Abidjanaise : comptée dans la charge, gérée dans l'autre appli
  if (c.source === "abidjanaise") return [];
  const enTransfert = !!c.transfert?.vers?.uid;
  const a = [];
  if (c.statut === "a_faire" && !enTransfert && (coursier || direction)) a.push("demarrer");
  if (c.statut === "en_cours" && (coursier || direction)) a.push("terminer", "echec");
  // Le coursier transfère à un autre coursier, qui accepte ou refuse (Mme SOULAMA, 14/12/2026)
  if (c.statut === "a_faire" && coursier && !enTransfert) a.push("transferer");
  if (c.statut === "a_faire" && enTransfert && c.transfert.vers.uid === u.uid) a.push("accepter", "refuser");
  if (c.statut === "a_faire" && enTransfert && (coursier || direction)) a.push("retirer_transfert");
  if (c.statut === "a_faire" && (demandeur || direction)) a.push("reaffecter", "annuler");
  if (c.statut === "en_cours" && direction) a.push("annuler");
  return [...new Set(a)];
}

/**
 * Transition d'une course. @returns { maj, histo } ou lève une erreur. `donnees` : { note, remisA, motif, coursier }.
 */
export function agirSurCourse(c, action, u, donnees = {}, now = Date.now(), aujourdhui = "") {
  if (!actionsCourse(c, u).includes(action)) throw new Error("Action impossible sur cette course.");
  const par = { uid: u.uid, nom: u.nom };
  const note = texte(donnees.note, 300);
  if (action === "demarrer") return { maj: { statut: "en_cours", depart: { at: now, par } }, histo: { at: now, par, action: "Course commencée (en route)" } };
  const moyen = MOYENS_COURSE[donnees.moyen] ? donnees.moyen : "";
  const parLeCoursier = c.coursier?.uid === u.uid;
  if (action === "terminer") {
    // Fin de course : comment elle a été faite ; le coursier confirme sur place avec la photo et la localisation
    if (!moyen) throw new Error("Indiquer comment la course a été faite (moto, taxi, avec le superviseur, véhicule).");
    if (parLeCoursier && !donnees.photo) throw new Error("Prenez une photo sur place pour confirmer la course.");
    if (parLeCoursier && !donnees.gps) throw new Error("Activez la localisation du téléphone pour confirmer la course sur place.");
    const remisA = texte(donnees.remisA, 120);
    return {
      maj: { statut: "faite", fini: { at: now, date: aujourdhui, par, remisA, note, moyen, ...(donnees.photo ? { photo: donnees.photo } : {}), ...(donnees.gps ? { gps: donnees.gps } : {}) } },
      histo: { at: now, par, action: `Course faite (${MOYENS_COURSE[moyen].toLowerCase()})${remisA ? `, remis à ${remisA}` : ""}`, note },
    };
  }
  const motif = texte(donnees.motif, 200);
  if (action === "echec") {
    if (!moyen) throw new Error("Indiquer comment le coursier s'est déplacé (moto, taxi, avec le superviseur, véhicule).");
    if (motif.length < 4) throw new Error("Indiquer pourquoi la course n'a pas pu être faite.");
    return { maj: { statut: "echec", fini: { at: now, date: aujourdhui, par, motif, moyen, ...(donnees.gps ? { gps: donnees.gps } : {}) } }, histo: { at: now, par, action: `Course non faite (${MOYENS_COURSE[moyen].toLowerCase()})`, motif } };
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
    return { maj: { statut: "annulee", annulation: { at: now, par, motif } }, histo: { at: now, par, action: "Course annulée", motif } };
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
export const modulesDuCoursier = (modules = []) => ["coursiers", ...modules.filter((m) => m === "caisse")];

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
