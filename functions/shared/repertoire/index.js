// Répertoire des fournisseurs et des clients (Mme SOULAMA, 16/12/2026 : « ajouter tous les fournisseurs, tous les
// clients, à chaque fois que les coursiers arrivent ou à chaque fois qu'il y a une démarche commerciale ; cliquer sur
// un fournisseur et voir tout ce qui a été acheté chez lui et à quel prix grâce à la caisse, et pour quelle
// immatriculation ; une barre de recherche pour retrouver une pièce chez un fournisseur ; toutes les informations
// retrouvées : numéro de téléphone, localisation, etc. »).
// Rien n'est ressaisi : le répertoire se construit à partir des demandes de la Caisse (fournisseur, lignes, prix,
// immatriculations), des demandes d'achat de la Maintenance (fournisseur par ligne), du Financier (clients et
// fournisseurs des chèques), des courses des coursiers (établissement visité, téléphone, zone, position) et des
// fiches complétées à la main (`repertoire/{cle}` : téléphones, adresse, activité, démarches commerciales).
import { estConfidentielle } from "../caisse/finance.js";
import { etatDe, ETATS } from "../caisse/etat.js";
import { enginDeLigne } from "../caisse/lignes.js";
import { TYPES_GROUPES } from "../caisse/groupe.js";
import { estDemandeEntrainement } from "../caisse/entrainement.js";

export const TYPES_TIERS = {
  fournisseur: { nom: "Fournisseur", couleur: "#2E78D0" },
  prestataire: { nom: "Prestataire", couleur: "#7030A0" },
  client: { nom: "Client", couleur: "#00B050" },
  prospect: { nom: "Client potentiel", couleur: "#ED7D31" },
  administration: { nom: "Administration / banque", couleur: "#808080" },
  autre: { nom: "Autre", couleur: "#94A3B8" },
};
/** Motif d'une course → type de l'établissement visité, proposé d'office */
export const TYPE_DU_MOTIF = {
  "Achat de pièces": "fournisseur", "Retrait de pièces": "fournisseur", "Recouvrement": "client", "Dépôt de facture": "client",
  "Retrait de chèque": "client", "Dépôt d'appel d'offres": "prospect", "Démarche commerciale": "prospect",
  "Opération bancaire": "administration", "Formalités fiscales": "administration", "Formalités douanières": "administration", "CNPS": "administration",
};
export const RESULTATS_DEMARCHE = { interesse: "Intéressé", a_relancer: "À relancer", devis: "Devis demandé / envoyé", contrat: "Contrat / commande obtenu", pas_interesse: "Pas intéressé", autre: "Autre" };

const sansAccents = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const texte = (x, n = 200) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const chiffres = (x) => String(x ?? "").replace(/\D/g, "");
const FORMES = new Set(["ets", "etablissement", "etablissements", "sarl", "sarlu", "sa", "sas", "ste", "societe", "ent", "entreprise", "group", "groupe"]);
/** Clé d'un tiers : sans accents, majuscules ni ponctuation ; « ETS », « SARL »… retirés quand il reste un nom */
export function cleTiers(nom) {
  const mots = sansAccents(nom).replace(/&/g, " et ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const utiles = mots.filter((m) => !FORMES.has(m));
  return (utiles.length ? utiles : mots).join(" ");
}
const BIDON = new Set(["", "neant", "ras", "aucun", "aucune", "na", "n a", "nc", "wave", "orange money", "mtn", "moov", "personnel", "non applicable", "divers", "x", "xx", "a preciser", "inconnu"]);
/** Nom de fournisseur exploitable (pas « Néant », « Wave »…) */
export const tiersValable = (nom) => { const k = cleTiers(nom); return k.length >= 2 && !BIDON.has(k); };

/** Téléphone lisible et sans doublon : 10 chiffres (225 retiré) */
export const telephoneNet = (t) => { const c = chiffres(t); const n = c.length === 13 && c.startsWith("225") ? c.slice(3) : c; return n.length >= 8 && n.length <= 10 ? n : ""; };
const dateIso = (x) => (typeof x === "number" ? new Date(x).toISOString().slice(0, 10) : /^\d{4}-\d{2}-\d{2}/.test(String(x || "")) ? String(x).slice(0, 10) : "");

// ---------------------------------------------------------------- Achats
/** Types de la Caisse qui ne sont pas des achats chez un fournisseur (rations, transport, paie…) */
export const TYPES_HORS_ACHAT = new Set([...TYPES_GROUPES, "ration", "route", "transport_admin"]);

/** Une ligne par article payé ou engagé chez un fournisseur, depuis les demandes de la Caisse */
export function achatsDepuisCaisse(demandes = []) {
  const out = [];
  for (const d of demandes) {
    if (!d || d.statut === "refuse" || d.statut === "annule" || estDemandeEntrainement(d)) continue;
    if (d.origine?.pdr || String(d.id || "").startsWith("pdr-")) continue; // comptées depuis la Maintenance, ligne par ligne
    if (TYPES_HORS_ACHAT.has(d.type) || !tiersValable(d.fournisseur)) continue;
    const camions = Array.isArray(d.camions) ? d.camions.filter(Boolean) : [];
    const etat = etatDe(d);
    (d.lignes || []).forEach((l, i) => {
      const designation = texte(l.piece?.nom || l.lib, 160);
      if (!designation) return;
      const qte = Number(l.piece?.qte) || null; const pu = Number(l.piece?.pu) || null;
      out.push({
        cle: cleTiers(d.fournisseur), fournisseur: texte(d.fournisseur, 120), designation, ref: texte(l.piece?.ref, 60),
        qte, pu: pu || (qte ? Math.round((Number(l.mt) || 0) / qte) : null), mt: Math.round(Number(l.mt) || 0),
        engin: (enginDeLigne(l) || (camions.length === 1 ? camions[0] : camions.join(", "))).toUpperCase(),
        date: dateIso(d.date) || dateIso(d.createdAt), num: d.num || "", id: d.id, ligne: i, site: d.site || "", type: d.typeNom || d.type || "",
        etat: ETATS[etat]?.court || "", paye: !!d.paiement, source: "caisse", ...(estConfidentielle(d) ? { confidentiel: true } : {}),
      });
    });
  }
  return out;
}

/** Une ligne par article des demandes d'achat de la Maintenance (fournisseur par ligne) */
export function achatsDepuisMaintenance(demandes = []) {
  const out = [];
  for (const d of demandes) {
    if (!d || ["brouillon", "refusee", "annulee"].includes(d.statut)) continue;
    const engin = (Array.isArray(d.immats) && d.immats.length > 1 ? d.immats.join(", ") : d.immat || "").toUpperCase();
    (d.lignes || []).forEach((l, i) => {
      if (!tiersValable(l.fournisseur) || !texte(l.designation)) return;
      const qte = Number(l.qte) || null; const pu = Number(l.pu) || null;
      out.push({
        cle: cleTiers(l.fournisseur), fournisseur: texte(l.fournisseur, 120), designation: texte(l.designation, 160), ref: texte(l.ref, 60),
        qte, pu, mt: Math.round((qte || 0) * (pu || 0)), engin, date: dateIso(d.soumiseLe) || dateIso(d.creeLe), num: d.num || d.id, id: d.id, ligne: i,
        site: d.site || "", type: d.typeDemande === "prestation" ? "Prestation (Maintenance)" : "Demande d'achat (Maintenance)",
        etat: d.paiement ? "Payée" : "En cours", paye: !!d.paiement, source: "maintenance",
      });
    });
  }
  return out;
}

/** Chèques du Financier : clients (reçus) et fournisseurs saisis à la main (ceux repris de la Caisse sont déjà comptés) */
export function operationsFinancier(ops = []) {
  const out = [];
  for (const o of ops) {
    if (!o || o.statut === "annule" || String(o.id || "").startsWith("caisse-")) continue;
    const nom = o.categorie === "client" ? o.client : o.categorie === "fournisseur" ? o.fournisseur : "";
    if (!tiersValable(nom)) continue;
    out.push({ cle: cleTiers(nom), tiers: texte(nom, 120), sens: o.categorie, montant: Math.round(Number(o.montant) || 0), numero: o.numero || "",
      facture: o.facture || o.objet || "", date: dateIso(o.dateReception || o.dateEmission), statut: o.statut || "" });
  }
  return out;
}

/** Établissements visités par les coursiers (nom indiqué à la demande ou à l'arrivée), avec téléphone, zone et position */
export function visitesDepuisCourses(courses = []) {
  const out = [];
  for (const c of courses) {
    const t = c?.fini?.tiers?.nom ? c.fini.tiers : c?.tiers;
    if (!t?.nom || !tiersValable(t.nom) || c.statut === "annulee") continue;
    out.push({
      cle: cleTiers(t.nom), tiers: texte(t.nom, 120), type: TYPES_TIERS[t.type] ? t.type : TYPE_DU_MOTIF[c.motif] || "autre",
      telephone: telephoneNet(c.fini?.tiers?.telephone || c.telephone), contact: texte(c.contact, 80),
      zone: c.zone === "Autre zone" ? texte(c.precisionZone, 80) : texte(c.zone, 80), lieu: texte(c.precisionLieu, 200),
      gps: c.statut === "faite" && c.fini?.gps ? c.fini.gps : null, date: dateIso(c.fini?.date || c.date), statut: c.statut,
      motif: c.motif === "Autre motif" ? c.precisionMotif || "Course" : c.motif || "", coursier: c.coursier?.nom || "", num: c.num || "", id: c.id,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Fiches
/** Fiche saisie à la main, nettoyée */
export function nettoyerFiche(v = {}) {
  const tels = [...new Set((Array.isArray(v.telephones) ? v.telephones : String(v.telephones || "").split(/[,;/]/)).map(telephoneNet).filter(Boolean))].slice(0, 6);
  const gps = v.gps && Number.isFinite(Number(v.gps.lat)) && Number.isFinite(Number(v.gps.lng)) ? { lat: Number(v.gps.lat), lng: Number(v.gps.lng), ...(v.gps.precision ? { precision: Math.round(Number(v.gps.precision)) } : {}) } : null;
  return {
    nom: texte(v.nom, 120), types: [...new Set((v.types || []).filter((t) => TYPES_TIERS[t]))].slice(0, 4), telephones: tels,
    contact: texte(v.contact, 120), email: texte(v.email, 120).toLowerCase(), adresse: texte(v.adresse, 240), zone: texte(v.zone, 80), ville: texte(v.ville, 80),
    activite: texte(v.activite, 300), notes: texte(v.notes, 800), gps,
  };
}
export function controlerFiche(f) {
  const e = [];
  if (!tiersValable(f.nom)) e.push("Indiquer le nom du fournisseur ou du client.");
  if (!f.types.length) e.push("Choisir au moins un type (fournisseur, client…).");
  if (f.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email)) e.push("Adresse e-mail incorrecte.");
  return e;
}
export function nettoyerDemarche(v = {}) {
  return { objet: texte(v.objet, 300), resultat: RESULTATS_DEMARCHE[v.resultat] ? v.resultat : "", precision: texte(v.precision, 300), date: dateIso(v.date) || "", relance: dateIso(v.relance) || "" };
}
export function controlerDemarche(d) {
  const e = [];
  if (d.objet.length < 4) e.push("Décrire la démarche commerciale (objet).");
  if (!d.resultat) e.push("Choisir le résultat de la démarche.");
  if (d.resultat === "autre" && d.precision.length < 3) e.push("Préciser le résultat.");
  return e;
}

// ---------------------------------------------------------------- Répertoire
const plusRecent = (a, b) => (String(a || "") >= String(b || "") ? a : b);
/**
 * Un tiers par clé : nom, types, téléphones, contact, localisation (zone, adresse, dernière position GPS d'un coursier),
 * achats (nombre, montant, payé, engins, dernières pièces), visites des coursiers, chèques, démarches.
 * Les clients et fournisseurs du Financier (listes des Paramètres) y sont aussi, même sans opération.
 */
export function construireRepertoire({ fiches = [], achats = [], operations = [], visites = [], noms = [] } = {}) {
  const m = new Map();
  const tiers = (cle, nom) => {
    if (!cle) return null;
    if (!m.has(cle)) m.set(cle, { cle, nom, noms: new Map(), types: new Set(), telephones: new Set(), contacts: new Set(), zones: new Set(), adresse: "", ville: "", email: "", activite: "", gps: null, gpsDate: "",
      achats: 0, montant: 0, paye: 0, engins: new Set(), pieces: new Map(), dernierAchat: "", visites: 0, derniereVisite: "", cheques: 0, montantCheques: 0, demarches: 0, derniereDemarche: "", fiche: false, sources: new Set() });
    const t = m.get(cle);
    if (nom) t.noms.set(nom, (t.noms.get(nom) || 0) + 1);
    return t;
  };
  for (const a of achats) {
    const t = tiers(a.cle, a.fournisseur); t.sources.add(a.source);
    t.types.add(/prestation/i.test(a.type) ? "prestataire" : "fournisseur");
    t.achats += 1; t.montant += a.mt; if (a.paye) t.paye += a.mt;
    for (const e of String(a.engin || "").split(",").map((x) => x.trim()).filter(Boolean)) t.engins.add(e);
    t.pieces.set(a.designation, (t.pieces.get(a.designation) || 0) + 1);
    t.dernierAchat = plusRecent(t.dernierAchat, a.date);
  }
  for (const o of operations) {
    const t = tiers(o.cle, o.tiers); t.sources.add("financier");
    t.types.add(o.sens === "client" ? "client" : "fournisseur");
    t.cheques += 1; t.montantCheques += o.montant;
  }
  for (const n of noms) { const t = tiers(cleTiers(n.nom), texte(n.nom, 120)); if (t) { t.types.add(n.type); t.sources.add("financier"); } }
  for (const v of visites) {
    const t = tiers(v.cle, v.tiers); t.sources.add("coursiers");
    t.types.add(v.type);
    if (v.telephone) t.telephones.add(v.telephone);
    if (v.contact) t.contacts.add(v.contact);
    if (v.zone) t.zones.add(v.zone);
    if (v.lieu && !t.adresse) t.adresse = v.lieu;
    if (v.gps && String(v.date) >= t.gpsDate) { t.gps = v.gps; t.gpsDate = v.date; }
    if (v.statut === "faite") { t.visites += 1; t.derniereVisite = plusRecent(t.derniereVisite, v.date); }
  }
  for (const f of fiches) {
    const t = tiers(f.cle || cleTiers(f.nom), f.nom); t.fiche = true; t.sources.add("fiche");
    if (f.nom) t.nom = f.nom;
    (f.types || []).forEach((x) => t.types.add(x)); (f.telephones || []).forEach((x) => t.telephones.add(x));
    if (f.contact) t.contacts.add(f.contact);
    if (f.zone) t.zones.add(f.zone);
    for (const k of ["adresse", "ville", "email", "activite"]) if (f[k]) t[k] = f[k];
    if (f.gps) { t.gps = f.gps; t.gpsDate = "fiche"; }
    t.demarches += (f.demarches || []).length;
    for (const d of f.demarches || []) t.derniereDemarche = plusRecent(t.derniereDemarche, d.date || dateIso(d.at));
  }
  return [...m.values()].map((t) => {
    // Nom affiché : celui de la fiche, sinon l'écriture la plus fréquente
    const nom = t.fiche ? t.nom : [...t.noms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || t.nom;
    return {
      cle: t.cle, nom, autresNoms: [...t.noms.keys()].filter((n) => n !== nom).slice(0, 5), types: [...t.types].filter((x) => TYPES_TIERS[x]),
      telephones: [...t.telephones], contacts: [...t.contacts], zones: [...t.zones], adresse: t.adresse, ville: t.ville, email: t.email, activite: t.activite, gps: t.gps,
      achats: t.achats, montant: t.montant, paye: t.paye, engins: t.engins.size, enginsListe: [...t.engins].slice(0, 30),
      pieces: [...t.pieces.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n]) => n), dernierAchat: t.dernierAchat,
      visites: t.visites, derniereVisite: t.derniereVisite, cheques: t.cheques, montantCheques: t.montantCheques, demarches: t.demarches, derniereDemarche: t.derniereDemarche,
      fiche: t.fiche, sources: [...t.sources], dernier: [t.dernierAchat, t.derniereVisite, t.derniereDemarche].filter(Boolean).sort().pop() || "",
    };
  }).sort((a, b) => b.achats + b.visites + b.cheques - (a.achats + a.visites + a.cheques) || a.nom.localeCompare(b.nom));
}

/** Seuls les noms : sans détail d'achat (pour les comptes qui ne voient pas les montants de la Caisse) */
export const sansMontants = (t) => ({ ...t, montant: null, paye: null, montantCheques: null });

// ---------------------------------------------------------------- Recherche
const mots = (q) => sansAccents(q).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const contient = (txt, ms) => { const s = sansAccents(txt).replace(/[^a-z0-9]+/g, " "); const c = s.replace(/ /g, ""); return ms.every((m) => s.includes(m) || c.includes(m)); };
/** Tiers dont le nom, les téléphones, la zone, l'adresse, le contact ou l'activité correspondent */
export function chercherTiers(liste = [], q = "") {
  const ms = mots(q);
  if (!ms.length) return liste;
  return liste.filter((t) => contient([t.nom, ...(t.autresNoms || []), ...(t.telephones || []), ...(t.zones || []), t.adresse, t.ville, ...(t.contacts || []), t.activite, ...(t.pieces || [])].join(" "), ms));
}
/**
 * Pièces trouvées chez les fournisseurs : une ligne par pièce et par fournisseur, avec le nombre d'achats, le dernier
 * prix, le plus bas, la date du dernier achat et les immatriculations.
 */
export function chercherPieces(achats = [], q = "", max = 150) {
  const ms = mots(q);
  if (!ms.length) return [];
  const g = new Map();
  for (const a of achats) {
    if (!contient(`${a.designation} ${a.ref} ${a.engin}`, ms)) continue;
    const k = `${a.cle}|${sansAccents(a.designation)}`;
    const x = g.get(k) || { cle: a.cle, fournisseur: a.fournisseur, designation: a.designation, ref: a.ref, achats: [], engins: new Set() };
    x.achats.push(a);
    for (const e of String(a.engin || "").split(",").map((s) => s.trim()).filter(Boolean)) x.engins.add(e);
    if (a.ref && !x.ref) x.ref = a.ref;
    g.set(k, x);
  }
  return [...g.values()].map((x) => {
    const tri = x.achats.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const prix = tri.map((a) => a.pu).filter((p) => p > 0);
    return { cle: x.cle, fournisseur: x.fournisseur, designation: x.designation, ref: x.ref, nombre: tri.length, dernierPrix: prix[0] || null,
      prixMin: prix.length ? Math.min(...prix) : null, prixMax: prix.length ? Math.max(...prix) : null, dernier: tri[0]?.date || "", engins: [...x.engins].slice(0, 12) };
  }).sort((a, b) => b.nombre - a.nombre || String(b.dernier).localeCompare(String(a.dernier))).slice(0, max);
}

/** Achats d'un tiers, du plus récent au plus ancien, avec les totaux par immatriculation */
export function achatsDuTiers(achats = [], cle) {
  const l = achats.filter((a) => a.cle === cle).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.num).localeCompare(String(a.num)));
  const parEngin = new Map();
  for (const a of l) for (const e of String(a.engin || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const x = parEngin.get(e) || { engin: e, achats: 0, montant: 0 }; x.achats += 1; x.montant += a.mt; parEngin.set(e, x);
  }
  return { achats: l, parEngin: [...parEngin.values()].sort((a, b) => b.montant - a.montant) };
}
