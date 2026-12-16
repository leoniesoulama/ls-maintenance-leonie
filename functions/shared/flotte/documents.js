// =============================================================
// Module Flotte — onglet « Documents » de chaque engin (Mme SOULAMA, 12/12/2026) : un dossier par sorte de document
// (carte grise, facture d'achat, visite technique, assurance, carte de transport, autres documents) et un bouton
// pour en ajouter. Les cartes grises et récépissés du Drive sont rattachés d'office par la plaque écrite dans le
// nom du fichier (cartes-grises-drive.json, lu sans rien modifier dans le Drive).
// Fichiers déposés : Storage flotte/documents/{engin}/… ; fiche : flotte_documents/{id} (écrite par le serveur).
// =============================================================
import driveCartes from "./cartes-grises-drive.json" with { type: "json" };

const plaque = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const texte = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const dateIso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);

/** Les dossiers de l'onglet Documents, dans l'ordre d'affichage */
export const DOSSIERS_DOCUMENTS = [
  { id: "carte_grise", label: "Carte grise", echeance: false },
  { id: "facture_achat", label: "Facture d'achat", echeance: false, montant: true },
  { id: "vt", label: "Visite technique", echeance: true },
  { id: "assurance", label: "Assurance", echeance: true },
  { id: "carte_transport", label: "Carte de transport", echeance: true },
  { id: "autre", label: "Autres documents", echeance: false, titreObligatoire: true },
];
export const dossierDocument = (id) => DOSSIERS_DOCUMENTS.find((d) => d.id === id) || null;
/** Dossiers dont le document est aussi recopié en saisie « document » de la Maintenance (alertes, suivi administratif) */
export const DOSSIERS_SAISIE = ["carte_grise", "vt", "assurance", "carte_transport"];

/** Qui ajoute un document : gestionnaires du parc, finances, Maintenance (responsable ou saisie), support */
export const peutAjouterDocument = (u, cfgOps) => !!u && (u.support === true || ["DG", "RAF", "TECH", "CAISSE"].includes(u.roleCaisse)
  || ["responsable", "saisie"].includes(u.roleMaintenance)
  || ["superviseurs", "responsables", "coordinateurs", "maintenance"].some((k) => (cfgOps?.[k] || []).some((x) => x.uid === u.uid)));

/** Qui retire un document : la personne qui l'a déposé, la Direction, la RAF, le support (jamais effacé : archivé) */
export const peutRetirerDocument = (u, doc) => !!u && !!doc && (u.support === true || ["DG", "RAF"].includes(u.roleCaisse) || doc.par?.uid === u.uid);

/** Données d'un document nettoyées */
export function nettoyerDocument(v = {}) {
  const dossier = dossierDocument(v.dossier) ? v.dossier : "autre";
  const def = dossierDocument(dossier);
  const montant = Math.round(Number(String(v.montant ?? "").replace(/\s/g, "").replace(",", ".")));
  return {
    dossier,
    titre: texte(v.titre, 120) || (def.titreObligatoire ? "" : def.label),
    dateDocument: dateIso(v.dateDocument),
    echeance: def.echeance ? dateIso(v.echeance) : null,
    fournisseur: def.montant ? texte(v.fournisseur, 120) : "",
    montant: def.montant && Number.isFinite(montant) && montant > 0 ? montant : null,
    note: texte(v.note, 500),
    path: texte(v.path, 300),
    url: texte(v.url, 1200),
    nom: texte(v.nom, 160),
    pdf: v.pdf === true,
  };
}

/** Contrôles avant enregistrement : renvoie la liste des problèmes (vide = bon) */
export function controlerDocument(d, cleEngin) {
  const ko = [];
  if (!d.path || !d.url) ko.push("Joignez le document (photo ou PDF).");
  else if (cleEngin && !d.path.startsWith(`flotte/documents/${cleEngin}/`)) ko.push("Fichier déposé au mauvais endroit.");
  if (dossierDocument(d.dossier)?.titreObligatoire && !d.titre) ko.push("Donnez un nom au document (ex. : contrat de location, PV de réception).");
  if (d.dateDocument && d.echeance && d.echeance < d.dateDocument) ko.push("L'échéance ne peut pas être avant la date du document.");
  return ko;
}

/** Cartes grises et récépissés du Drive de cet engin (rattachés par la plaque écrite dans le nom du fichier) */
export function cartesGrisesDrive(cles) {
  const ok = (p) => cles.has(p) || cles.has(`${p}01`) || [...cles].some((k) => k.length >= 8 && /WWCI/.test(k) && p.endsWith(k));
  return (driveCartes.documents || []).filter((d) => d.plaques.some((p) => ok(plaque(p))))
    .map((d) => ({ titre: d.titre, lien: d.lien, sorte: d.sorte }));
}

/**
 * Contenu de chaque dossier pour un engin :
 *   deposes = documents déposés dans la Flotte (flotte_documents, non retirés),
 *   saisies = saisies « document » de la Maintenance (sauf celles recopiées d'un dépôt de la Flotte),
 *   drive = cartes grises du Drive, docsFiche = documents de l'ancienne fiche (assurance, contrôle général, check-list).
 * Pour un dossier à échéance : la date la plus récente connue (dépôt, saisie, sinon fiche de départ).
 */
export function dossiersEngin({ deposes = [], saisies = [], drive = [], docsFiche = [], fiche = {} }) {
  const champFiche = { vt: "vt_expiration", assurance: "assurance_echeance", carte_transport: "carte_transport_echeance" };
  return DOSSIERS_DOCUMENTS.map((def) => {
    const elements = [];
    deposes.filter((d) => d.dossier === def.id && !d.retire).forEach((d) => elements.push({ source: "flotte", id: d.id, titre: d.titre || def.label, url: d.url, pdf: d.pdf,
      date: d.dateDocument, echeance: d.echeance, fournisseur: d.fournisseur, montant: d.montant, note: d.note, par: d.par?.nom || "", at: d.at || 0, brut: d }));
    saisies.filter((e) => e.type === "document_admin" && (e.doc_type || "") === def.id && !e.flotte_doc).forEach((e) => elements.push({ source: "saisie", id: e.id,
      titre: def.label, url: e.photoURL || null, date: e.date_effet || null, echeance: e.date_expiration || null, note: e.description || "",
      par: String(e.maintenancier || "").split(" (")[0], at: typeof e.ts === "number" ? e.ts : (e.ts?.seconds ? e.ts.seconds * 1000 : Date.parse(e.ts) || 0), brut: e }));
    if (def.id === "carte_grise") drive.forEach((d) => elements.push({ source: "drive", id: d.lien, titre: d.titre, url: d.lien, pdf: true, note: d.sorte === "recepisse" ? "Récépissé (en attente de la carte grise)" : "", at: 0 }));
    const verse = (re) => docsFiche.filter((d) => re.test(d.type || "")).map((d) => ({ source: "drive", id: d.lien, titre: d.type, url: d.lien, note: "Lien du Drive (fiche de départ)", at: 0 }));
    if (def.id === "assurance") elements.push(...verse(/ASSURANCE/i));
    if (def.id === "autre") elements.push(...verse(/^(?!.*ASSURANCE)/i));
    elements.sort((a, b) => (b.at || 0) - (a.at || 0));
    let echeance = null;
    if (def.echeance) {
      const dates = elements.map((x) => x.echeance).filter(Boolean).sort();
      echeance = dates[dates.length - 1] || fiche[champFiche[def.id]] || null;
    }
    return { ...def, elements, echeanceActuelle: echeance };
  });
}

/**
 * « Fichiers de la flotte » (Mme SOULAMA, 16/12/2026) : tous les documents de tous les engins dans une seule liste —
 * dépôts de la Flotte (non retirés), saisies « document » de la Maintenance (sauf les copies d'un dépôt), cartes grises
 * et récépissés du Drive. Plus récents d'abord, puis par engin.
 */
export function fichiersFlotte({ deposes = [], saisies = [], drive = driveCartes.documents || [] } = {}) {
  const lib = (id) => dossierDocument(id)?.label || "Autres documents";
  const quand = (e) => (typeof e.ts === "number" ? e.ts : e.ts?.seconds ? e.ts.seconds * 1000 : Date.parse(e.ts) || 0);
  const l = [];
  deposes.filter((d) => !d.retire).forEach((d) => l.push({ id: `f-${d.id}`, engin: d.engin || d.cle || "", dossier: d.dossier, dossierLabel: lib(d.dossier),
    titre: d.titre || lib(d.dossier), url: d.url || null, pdf: !!d.pdf, date: d.dateDocument || null, echeance: d.echeance || null,
    par: d.par?.nom || "", at: d.at || 0, source: "flotte", note: d.note || "" }));
  saisies.filter((e) => e.type === "document_admin" && !e.flotte_doc && dossierDocument(e.doc_type)).forEach((e) => l.push({ id: `s-${e.id}`,
    engin: e.camion || "", dossier: e.doc_type, dossierLabel: lib(e.doc_type), titre: lib(e.doc_type), url: e.photoURL || null, pdf: false,
    date: e.date_effet || null, echeance: e.date_expiration || null, par: String(e.maintenancier || "").split(" (")[0], at: quand(e), source: "saisie", note: e.description || "" }));
  drive.forEach((d) => l.push({ id: `d-${d.lien}`, engin: (d.plaques || []).join(", "), dossier: "carte_grise", dossierLabel: lib("carte_grise"),
    titre: d.titre, url: d.lien, pdf: true, date: null, echeance: null, par: "", at: 0, source: "drive", note: d.sorte === "recepisse" ? "Récépissé (en attente de la carte grise)" : "" }));
  return l.sort((a, b) => (b.at || 0) - (a.at || 0) || a.engin.localeCompare(b.engin, "fr"));
}
