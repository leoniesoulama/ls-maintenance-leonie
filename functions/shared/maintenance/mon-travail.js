/**
 * « Mon travail du jour » (v649, demande de Stone, accord de Mme SOULAMA du 02/01/2027) :
 * le maintenancier enregistre lui-même son travail en 30 secondes (engin, ce qu'il a fait, photo en direct),
 * comme les bennages. Une saisie à son nom dans `entries` : elle compte pour la ration du service Maintenance (v592).
 */

export const TRAVAUX = [
  { k: "mecanique", libelle: "Réparation mécanique", type: "reparation", depannage: "Mécanique" },
  { k: "electricite", libelle: "Électricité", type: "reparation", depannage: "Électricité" },
  { k: "soudure", libelle: "Soudure", type: "reparation", depannage: "Soudure" },
  { k: "pneu", libelle: "Pneu", type: "reparation", depannage: "Pneumatique" },
  { k: "hydraulique", libelle: "Hydraulique", type: "reparation", depannage: "Hydraulique" },
  { k: "carrosserie", libelle: "Carrosserie", type: "reparation", depannage: "Carrosserie" },
  { k: "vidange", libelle: "Vidange", type: "vidange" },
  { k: "graissage", libelle: "Graissage", type: "maintenance_journaliere" },
  { k: "entretien", libelle: "Entretien / contrôle", type: "maintenance_journaliere" },
  { k: "autre", libelle: "Autre travail", type: "reparation", depannage: "Autre" },
];

export const travailDe = (k) => TRAVAUX.find((t) => t.k === k) || null;

const nombre = (v) => {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Ce qui manque (liste de phrases). `unite` = "km" | "h" | null (compteur de l'engin, null = attelage). */
export function controlerTravail({ travail, engin, site, note, compteur, photo, unite } = {}) {
  const manque = [];
  const t = travailDe(travail);
  if (!engin) manque.push("Choisissez le camion ou l'engin.");
  if (!t) manque.push("Touchez ce que vous avez fait.");
  if (!site) manque.push("Choisissez le site.");
  if (t?.k === "autre" && String(note || "").trim().length < 4) manque.push("Pour « Autre travail », écrivez ce que vous avez fait.");
  if (t?.type === "vidange" && unite && !nombre(compteur)) manque.push(`Pour une vidange, écrivez le compteur (${unite === "h" ? "heures" : "km"}).`);
  if (!photo) manque.push("Prenez la photo du travail.");
  return manque;
}

/** Saisie Maintenance à enregistrer (sans id ni photo : l'application les ajoute). */
export function entreeTravail({ travail, engin, site, note, compteur, unite, panne, nom, at = new Date().toISOString() }) {
  const t = travailDe(travail);
  if (!t) throw new Error("Travail inconnu");
  const court = String(nom || "").split(" (")[0].trim();
  const texte = String(note || "").trim();
  const description = [panne?.numero ? `Panne ${panne.numero}` : "", t.libelle, texte].filter(Boolean).join(" — ");
  const n = nombre(compteur);
  return {
    ts: at, type: t.type, maintenancier: nom, camion: engin, site,
    description,
    statut: "termine", closed_at: at, closed_by: nom, resolution_note: texte || null, duration_ms: null,
    km: unite === "km" ? n : null, heures: unite === "h" ? n : null,
    types_depannage: t.depannage ? [t.depannage] : undefined,
    prestations_jour: t.type === "maintenance_journaliere" ? [t.libelle] : undefined,
    ot_intervenants: t.type === "reparation" || t.type === "vidange" ? (court ? [court] : []) : undefined,
    ot_nature: t.type === "reparation" || t.type === "vidange" ? (t.type === "vidange" ? "Préventif" : "Correctif") : undefined,
    panne_liee: panne?.id || undefined,
    origine: "mon_travail", travail: t.k,
  };
}

/** Travaux enregistrés aujourd'hui par la personne (saisies à son nom, reprises et doublons exclus). */
export function mesTravauxDuJour(entries = [], nom, jour = new Date().toISOString().slice(0, 10)) {
  const cle = String(nom || "").split(" (")[0].trim().toUpperCase().split(/\s+/).sort().join(" ");
  if (!cle) return [];
  const iso = (ts) => (typeof ts === "string" ? ts : ts?.toDate?.()?.toISOString?.() || "");
  return entries.filter((e) => !e?._supprime && !e?.reprise && !e?.doublon_de
    && String(e.maintenancier || "").split(" (")[0].trim().toUpperCase().split(/\s+/).sort().join(" ") === cle
    && iso(e.ts).slice(0, 10) === jour);
}
