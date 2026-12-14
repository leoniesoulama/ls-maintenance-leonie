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
    destination: texte(v.destination, 120),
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
  if (!c.destination) e.push("Choisir où le coursier doit aller.");
  if (c.destination === "Autre lieu" && c.precisionLieu.length < 3) e.push("Préciser le lieu de la course.");
  if (c.objet.length < 3) e.push("Indiquer ce que le coursier doit déposer, retirer ou faire.");
  if (c.telephone && !/^(225)?\d{10}$/.test(c.telephone)) e.push("Numéro de téléphone du contact : 10 chiffres.");
  if (aujourdhui && c.date < aujourdhui) e.push("La date de la course ne peut pas être passée.");
  return e;
}

/** Libellé court d'une course : « Dépôt de courrier → Plateau - Banques » */
export const libelleCourse = (c) => `${c.motif === "Autre motif" ? c.precisionMotif || "Course" : c.motif} → ${c.destination === "Autre lieu" ? c.precisionLieu || "Autre lieu" : c.destination}`;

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

/** Ordre de la liste d'un coursier : en route, puis urgentes, puis par date et heure limite, puis la plus ancienne demande */
export function trierCourses(liste = []) {
  const rang = (c) => (c.statut === "en_cours" ? 0 : c.statut === "a_faire" ? (c.urgence === "urgente" ? 1 : 2) : 3);
  return [...liste].sort((a, b) => rang(a) - rang(b)
    || (estOuverte(a) ? String(a.date || "").localeCompare(String(b.date || "")) || String(a.heureLimite || "99").localeCompare(String(b.heureLimite || "99")) || (a.creeLe || 0) - (b.creeLe || 0)
      : (b.majLe || b.creeLe || 0) - (a.majLe || a.creeLe || 0)));
}

/** Actions possibles sur une course pour une personne */
export function actionsCourse(c, u) {
  if (!c || !u) return [];
  const coursier = c.coursier?.uid === u.uid;
  const demandeur = c.demandeur?.uid === u.uid;
  const direction = estDirectionCourses(u);
  const a = [];
  if (c.statut === "a_faire" && (coursier || direction)) a.push("demarrer");
  if (c.statut === "en_cours" && (coursier || direction)) a.push("terminer", "echec");
  if (c.statut === "a_faire" && (demandeur || direction)) a.push("reaffecter", "annuler");
  if (c.statut === "en_cours" && direction) a.push("annuler");
  return a;
}

/**
 * Transition d'une course. @returns { maj, histo } ou lève une erreur. `donnees` : { note, remisA, motif, coursier }.
 */
export function agirSurCourse(c, action, u, donnees = {}, now = Date.now(), aujourdhui = "") {
  if (!actionsCourse(c, u).includes(action)) throw new Error("Action impossible sur cette course.");
  const par = { uid: u.uid, nom: u.nom };
  const note = texte(donnees.note, 300);
  if (action === "demarrer") return { maj: { statut: "en_cours", depart: { at: now, par } }, histo: { at: now, par, action: "Course commencée (en route)" } };
  if (action === "terminer") {
    const remisA = texte(donnees.remisA, 120);
    return { maj: { statut: "faite", fini: { at: now, date: aujourdhui, par, remisA, note } }, histo: { at: now, par, action: `Course faite${remisA ? ` (remis à ${remisA})` : ""}`, note } };
  }
  const motif = texte(donnees.motif, 200);
  if (action === "echec") {
    if (motif.length < 4) throw new Error("Indiquer pourquoi la course n'a pas pu être faite.");
    return { maj: { statut: "echec", fini: { at: now, date: aujourdhui, par, motif } }, histo: { at: now, par, action: "Course non faite", motif } };
  }
  if (action === "annuler") {
    if (motif.length < 4) throw new Error("Indiquer le motif de l'annulation.");
    return { maj: { statut: "annulee", annulation: { at: now, par, motif } }, histo: { at: now, par, action: "Course annulée", motif } };
  }
  if (action === "reaffecter") {
    const nouveau = donnees.coursier;
    if (!nouveau?.uid) throw new Error("Choisir le coursier.");
    if (nouveau.uid === c.coursier?.uid) throw new Error("C'est déjà ce coursier.");
    return { maj: { coursier: { uid: nouveau.uid, nom: nouveau.nom } }, histo: { at: now, par, action: `Confiée à ${nouveau.nom} (avant : ${c.coursier?.nom || "—"})`, motif } };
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
