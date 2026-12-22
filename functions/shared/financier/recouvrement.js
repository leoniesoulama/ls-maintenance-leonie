// =============================================================
// Factures clients, recouvrement et échéancier des dépenses par chèque (Mme SOULAMA, 22/12/2026 : « extraire le
// recouvrement, les factures aux clients doivent être dans l'appli pour un meilleur suivi, ainsi que toutes les dépenses
// par chèques »). Aucune dépendance Firebase (application et Cloud Functions).
//   - facture : émise à un client (n°, date, montants, déductions, net à payer, échéance) ;
//   - encaissement : argent reçu d'un client (chèque, virement, traite, espèces, compensation), rattaché ou non à une
//     facture ; une ligne « écart de reprise » ramène le solde du client au point des arriérés du Drive ;
//   - relance : courrier, appel, visite, mail, avec la prochaine action ;
//   - engagement : dépense à payer (fournisseur, sous-traitant, impôts, traite) avec son mode prévu et son échéance,
//     puis le chèque émis (numéro, banque) et le paiement.
// Solde d'un client = net des factures comptées − encaissements. Les encaissements sont affectés aux factures les plus
// anciennes d'abord (sauf rattachement explicite) pour calculer l'âge des créances.
// =============================================================

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
import { CATEGORIES_FINANCE, detailValable } from "../caisse/categories-finance.js";
export const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const montant = (v) => { const t = String(v ?? "").replace(/\s/g, "").replace(",", "."); if (t === "") return NaN; const n = Number(t); return Number.isFinite(n) ? Math.round(n) : NaN; };
const ajouterJours = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const joursEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Délai de paiement par défaut d'une facture sans échéance (jours après la date de facture) */
export const DELAI_PAIEMENT_DEFAUT = 30;
export const MODES_ENCAISSEMENT = {
  cheque: "Chèque", virement: "Virement", traite: "Traite", especes: "Espèces", compensation: "Compensation",
  deduction: "Déduction par le client", mixte: "Chèque et virement", autre: "Autre", ecart_reprise: "Écart de reprise (à justifier)",
};
export const MODES_PAIEMENT = { cheque: "Chèque", traite: "Traite", virement: "Virement", especes: "Espèces", autre: "Autre" };
export const TYPES_RELANCE = { appel: "Appel téléphonique", courrier: "Courrier", mail: "Mail", visite: "Visite", whatsapp: "Message WhatsApp", autre: "Autre" };
export const CATEGORIES_ENGAGEMENT = {
  fournisseur: "Fournisseur", sous_traitant: "Sous-traitant", impots: "Impôts et taxes", assurance: "Assurance",
  investissement: "Achat de matériel", loyer: "Loyer", autre: "Autre",
};
export const STATUTS_ENGAGEMENT = {
  a_payer: { nom: "À payer", couleur: "#C00000" },
  en_caisse: { nom: "En Caisse (à valider et payer)", couleur: "#7030A0" },
  cheque_emis: { nom: "Chèque émis", couleur: "#ED7D31" },
  paye: { nom: "Payé", couleur: "#00B050" },
  annule: { nom: "Annulé", couleur: "#808080" },
};
/** Tranches d'âge des créances (jours de retard après l'échéance) */
export const TRANCHES_AGE = [
  { cle: "a_echoir", nom: "Pas encore échu", max: 0, couleur: "#2F75B5" },
  { cle: "j30", nom: "1 à 30 jours de retard", max: 30, couleur: "#FFC000" },
  { cle: "j60", nom: "31 à 60 jours", max: 60, couleur: "#ED7D31" },
  { cle: "j90", nom: "61 à 90 jours", max: 90, couleur: "#E0533D" },
  { cle: "plus90", nom: "Plus de 90 jours", max: Infinity, couleur: "#C00000" },
];
export const trancheDe = (retard) => TRANCHES_AGE.find((t) => retard <= t.max) || TRANCHES_AGE[TRANCHES_AGE.length - 1];

// ---------------------------------------------------------------- clients
/** Clé d'un client : même client quel que soit l'écriture (accents, sigles, ponctuation) */
export const cleClient = (nom) => String(nom || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\b(SA|SARL|SAS|CI|COTE D ?IVOIRE|STE|SOCIETE)\b/g, " ").replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "CLIENT";

// ---------------------------------------------------------------- droits (mêmes que le Financier)
const role = (u) => u?.roleCaisse || u?.c || "";
/** Consulter et saisir factures, encaissements, relances, engagements : RAF, Direction, comptabilité (Caisse), support */
export const peutSaisirRecouvrement = (u) => !!u && (u.support === true || ["DG", "RAF", "CAISSE"].includes(role(u)));
/** Modifier ou annuler, importer la reprise du Drive : RAF, Direction, support */
export const peutGererRecouvrement = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(role(u)));

// ---------------------------------------------------------------- saisie
export function nettoyerFacture(v) {
  const deductions = {};
  for (const k of ["carburant", "freintes", "backCharges", "reverser", "retenue", "autre"]) {
    const n = montant(v?.deductions?.[k]);
    if (Number.isFinite(n) && n) deductions[k] = n;
  }
  const caht = montant(v?.caht), tva = montant(v?.tva);
  const ttc = Number.isFinite(montant(v?.ttc)) ? montant(v?.ttc) : (Number.isFinite(caht) ? caht + (Number.isFinite(tva) ? tva : 0) : NaN);
  const totalDed = Object.values(deductions).reduce((s, x) => s + x, 0);
  const net = Number.isFinite(montant(v?.net)) ? montant(v?.net) : (Number.isFinite(ttc) ? ttc - totalDed : NaN);
  return {
    num: texte(v?.num, 40), client: texte(v?.client, 120), date: texte(v?.date, 10), echeance: texte(v?.echeance, 10),
    nature: texte(v?.nature, 300), periode: texte(v?.periode, 120), site: texte(v?.site, 60),
    caht: Number.isFinite(caht) ? caht : null, tva: Number.isFinite(tva) ? tva : null, ttc: Number.isFinite(ttc) ? ttc : null,
    deductions, net: Number.isFinite(net) ? net : null, codeChantier: texte(v?.codeChantier, 60), bonCommande: texte(v?.bonCommande, 60),
    observation: texte(v?.observation, 500), avoir: v?.avoir === true,
  };
}
export function controlerFacture(f) {
  if (!f.client) return "Indiquer le client.";
  if (!f.num) return "Indiquer le numéro de la facture.";
  if (!estDate(f.date)) return "Indiquer la date de la facture.";
  if (f.echeance && (!estDate(f.echeance) || f.echeance < f.date)) return "L'échéance ne peut pas précéder la date de la facture.";
  if (!f.nature) return "Indiquer l'objet de la facture (prestation, période, site).";
  if (!Number.isFinite(f.net) || f.net === 0) return "Indiquer le montant net à payer.";
  if (!f.avoir && f.net < 0) return "Un montant négatif est un avoir : cochez « Avoir ».";
  return null;
}
export function nettoyerEncaissement(v) {
  return {
    client: texte(v?.client, 120), date: texte(v?.date, 10), montant: montant(v?.montant),
    mode: MODES_ENCAISSEMENT[v?.mode] && v.mode !== "ecart_reprise" ? v.mode : "", banque: texte(v?.banque, 60), ref: texte(v?.ref, 80),
    factures: [...new Set((Array.isArray(v?.factures) ? v.factures : []).map((x) => texte(x, 60)).filter(Boolean))].slice(0, 30),
    observation: texte(v?.observation, 500),
  };
}
export function controlerEncaissement(e) {
  if (!e.client) return "Indiquer le client.";
  if (!estDate(e.date)) return "Indiquer la date de l'encaissement.";
  if (!(e.montant > 0)) return "Indiquer le montant reçu.";
  if (!e.mode) return "Choisir le mode (chèque, virement…).";
  if ((e.mode === "cheque" || e.mode === "traite") && !e.ref) return "Indiquer le numéro du chèque ou de la traite.";
  return null;
}
export function nettoyerRelance(v) {
  return {
    client: texte(v?.client, 120), date: texte(v?.date, 10), type: TYPES_RELANCE[v?.type] ? v.type : "", contact: texte(v?.contact, 120),
    note: texte(v?.note, 800), promesse: texte(v?.promesse, 10), montantPromis: Number.isFinite(montant(v?.montantPromis)) ? montant(v?.montantPromis) : null,
    prochaine: texte(v?.prochaine, 10), factures: [...new Set((Array.isArray(v?.factures) ? v.factures : []).map((x) => texte(x, 60)).filter(Boolean))].slice(0, 30),
  };
}
export function controlerRelance(r) {
  if (!r.client) return "Indiquer le client.";
  if (!estDate(r.date)) return "Indiquer la date de la relance.";
  if (!r.type) return "Choisir le type de relance (appel, courrier…).";
  if (!r.note) return "Écrire ce qui a été dit ou envoyé.";
  if (r.promesse && !estDate(r.promesse)) return "Date de paiement promise invalide.";
  if (r.prochaine && (!estDate(r.prochaine) || r.prochaine < r.date)) return "La prochaine relance doit être après celle-ci.";
  return null;
}
export function nettoyerEngagement(v) {
  return {
    fournisseur: texte(v?.fournisseur, 120), designation: texte(v?.designation, 300), date: texte(v?.date, 10),
    montant: montant(v?.montant), modePrevu: MODES_PAIEMENT[v?.modePrevu] ? v.modePrevu : "", echeance: texte(v?.echeance, 10),
    categorie: CATEGORIES_ENGAGEMENT[v?.categorie] ? v.categorie : "fournisseur", site: texte(v?.site, 60), facture: texte(v?.facture, 60),
    observation: texte(v?.observation, 500), cat: CATEGORIES_FINANCE[v?.cat] ? v.cat : "",
    detail: CATEGORIES_FINANCE[v?.cat] && detailValable(v.cat, v?.detail) ? v.detail : "",
  };
}
export function controlerEngagement(e) {
  if (!e.fournisseur) return "Indiquer le fournisseur ou le bénéficiaire.";
  if (!e.designation) return "Indiquer l'objet de la dépense.";
  if (!(e.montant > 0)) return "Indiquer le montant.";
  if (!e.modePrevu) return "Choisir le mode de paiement prévu (chèque, traite…).";
  if (e.date && !estDate(e.date)) return "Date invalide.";
  if (e.echeance && !estDate(e.echeance)) return "Échéance invalide.";
  return null;
}
/** Chèque émis pour un engagement (numéro et banque obligatoires ; date d'encaissement prévue facultative) */
export function controlerChequeEmis(c, { banques = [] } = {}) {
  if (!texte(c?.num)) return "Indiquer le numéro du chèque (ou de la traite).";
  if (!estDate(c?.date)) return "Indiquer la date d'émission.";
  if (banques.length && !banques.some((b) => b.id === c?.banque)) return "Choisir la banque sur laquelle le chèque est tiré.";
  if (c?.encaissementPrevu && (!estDate(c.encaissementPrevu) || c.encaissementPrevu < c.date)) return "La date d'encaissement prévue doit suivre l'émission.";
  return null;
}

// ---------------------------------------------------------------- plusieurs chèques pour une même dépense (22/12/2026)
/**
 * Chèques d'une dépense (Mme SOULAMA, 22/12/2026 : « possibilité d'enregistrer plusieurs chèques pour un échéancier,
 * pour un achat »). Ancienne dépense à un seul chèque (`cheque`) : un chèque du montant de la dépense.
 */
export function chequesDe(e) {
  const l = Array.isArray(e?.cheques) && e.cheques.length ? e.cheques
    : e?.cheque && (e.cheque.num || e.cheque.operationId) ? [{ ...e.cheque, montant: Number.isFinite(Number(e.cheque.montant)) && e.cheque.montant !== null ? Number(e.cheque.montant) : e.montant }] : [];
  return l.filter((c) => c && !c.annule);
}
export const montantCheques = (e) => chequesDe(e).filter((c) => c.statutOp !== "annule").reduce((s, c) => s + (Number(c.montant) || 0), 0);
/** Reste à couvrir par des chèques (ou un autre paiement) */
export const resteAEmettre = (e) => Math.max(0, (Number(e?.montant) || 0) - montantCheques(e));
/**
 * Dépense suivie d'après ses chèques (opérations fournisseur) : chaque chèque reçoit l'état de son opération (émis,
 * débité, annulé) et sa date prévue de passage ; tous débités et rien à couvrir → « payée ». `ops` : Map id → opération.
 */
export function suivreCheques(e, ops = new Map()) {
  const cheques = chequesDe(e).map((c) => {
    const op = c.operationId ? ops.get(c.operationId) : null;
    return { ...c, num: c.num || op?.numero || "", statutOp: op?.statut || null, dateDebit: op?.dateDebit || "", encaissementPrevu: op?.encaissementPrevu || c.encaissementPrevu || "", mode: op?.mode || c.mode || "cheque", reports: op?.reports || [] };
  });
  const vivants = cheques.filter((c) => c.statutOp !== "annule");
  const res = { ...e, cheques, resteAEmettre: Math.max(0, (Number(e.montant) || 0) - vivants.reduce((s, c) => s + (Number(c.montant) || 0), 0)) };
  if (["a_payer", "cheque_emis"].includes(e.statut) && vivants.length && res.resteAEmettre === 0 && vivants.every((c) => c.statutOp === "debite")) {
    const date = vivants.map((c) => c.dateDebit).filter(Boolean).sort().pop() || "";
    return { ...res, statut: "paye", paiement: { date, viaCheque: true } };
  }
  return res;
}

// ---------------------------------------------------------------- calculs
const actif = (x) => x && !x.annule && !x.exclu;
/** Échéance d'une facture : la sienne, sinon date + délai du client (ou 30 jours) */
export const echeanceFacture = (f, delais = {}) => (estDate(f.echeance) ? f.echeance : estDate(f.date) ? ajouterJours(f.date, Number(delais[f.client]) || DELAI_PAIEMENT_DEFAUT) : null);

/**
 * Situation d'un client à une date : factures (net, réglé, reste, retard), encaissements, relances, tranches d'âge.
 * Affectation : d'abord aux factures citées par l'encaissement, puis aux plus anciennes (FIFO).
 */
export function situationClient(cle, { factures = [], encaissements = [], relances = [], delais = {} }, aujourdhui) {
  const fs = factures.filter((f) => f.client === cle && actif(f))
    .map((f) => ({ ...f, echeanceCalc: echeanceFacture(f, delais), regle: 0 }))
    .sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")) || String(a.num).localeCompare(String(b.num)));
  const es = encaissements.filter((e) => e.client === cle && actif(e));
  const parCle = new Map(fs.map((f) => [f.id, f]));
  let libre = 0;
  // les avoirs réduisent la facture la plus ancienne comme un encaissement
  for (const f of fs.filter((x) => x.net < 0)) libre += -f.net;
  for (const e of es) {
    let reste = e.montant;
    for (const id of [e.facture, ...(e.factures || [])].filter(Boolean)) {
      const f = parCle.get(id);
      if (!f || f.net <= 0 || reste <= 0) continue;
      const pris = Math.min(reste, f.net - f.regle);
      f.regle += pris; reste -= pris;
    }
    libre += reste;
  }
  for (const f of fs.filter((x) => x.net > 0)) {
    if (libre <= 0) break;
    const pris = Math.min(libre, f.net - f.regle);
    f.regle += pris; libre -= pris;
  }
  const tranches = Object.fromEntries(TRANCHES_AGE.map((t) => [t.cle, 0]));
  const lignes = fs.map((f) => {
    const reste = f.net > 0 ? Math.max(0, f.net - f.regle) : 0;
    const retard = reste > 0 && f.echeanceCalc ? joursEntre(f.echeanceCalc, aujourdhui) : 0;
    if (reste > 0) tranches[trancheDe(retard).cle] += reste;
    return { ...f, reste, retard, statut: f.net < 0 ? "avoir" : reste <= 0 ? "reglee" : f.regle > 0 ? "partielle" : retard > 0 ? "echue" : "a_echoir" };
  });
  const facture = fs.reduce((s, f) => s + f.net, 0);
  const encaisse = es.reduce((s, e) => s + e.montant, 0);
  const rel = relances.filter((r) => r.client === cle && !r.annule).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const ouvertes = lignes.filter((l) => l.reste > 0);
  return {
    cle, factures: lignes, encaissements: es.sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))), relances: rel,
    facture, encaisse, solde: facture - encaisse, excedent: Math.max(0, libre), tranches,
    echu: ouvertes.filter((l) => l.retard > 0).reduce((s, l) => s + l.reste, 0),
    plusAncienne: ouvertes[0] || null, retardMax: Math.max(0, ...ouvertes.map((l) => l.retard)),
    derniereRelance: rel[0] || null, prochaineRelance: rel.find((r) => r.prochaine)?.prochaine || null,
    promesse: rel.find((r) => r.promesse && r.promesse >= aujourdhui) || null,
    ecartReprise: es.filter((e) => e.mode === "ecart_reprise").reduce((s, e) => s + e.montant, 0),
  };
}

/** Tableau de bord du recouvrement : par client (du plus gros solde au plus petit), totaux, tranches d'âge, alertes */
export function syntheseRecouvrement(donnees, aujourdhui, { clients = [] } = {}) {
  const noms = new Map(clients.map((c) => [c.cle, c.nom]));
  for (const f of donnees.factures || []) if (!noms.has(f.client)) noms.set(f.client, f.clientNom || f.client);
  for (const e of donnees.encaissements || []) if (!noms.has(e.client)) noms.set(e.client, e.clientNom || e.client);
  const lignes = [...noms.keys()].map((cle) => ({ ...situationClient(cle, donnees, aujourdhui), nom: noms.get(cle) }));
  const tranches = Object.fromEntries(TRANCHES_AGE.map((t) => [t.cle, 0]));
  for (const l of lignes) for (const t of TRANCHES_AGE) tranches[t.cle] += l.tranches[t.cle];
  const debiteurs = lignes.filter((l) => l.solde > 0).sort((a, b) => b.solde - a.solde);
  const mois = aujourdhui.slice(0, 7);
  const encMois = (donnees.encaissements || []).filter((e) => actif(e) && e.mode !== "ecart_reprise" && String(e.date || "").startsWith(mois));
  const factMois = (donnees.factures || []).filter((f) => actif(f) && String(f.date || "").startsWith(mois));
  const relancesDues = lignes.filter((l) => l.solde > 0 && l.prochaineRelance && l.prochaineRelance <= aujourdhui);
  const sansRelance = debiteurs.filter((l) => l.echu > 0 && (!l.derniereRelance || joursEntre(l.derniereRelance.date, aujourdhui) > 30));
  return {
    clients: lignes.sort((a, b) => b.solde - a.solde || a.nom.localeCompare(b.nom)),
    total: debiteurs.reduce((s, l) => s + l.solde, 0),
    aReverser: lignes.filter((l) => l.solde < 0).reduce((s, l) => s - l.solde, 0),
    echu: debiteurs.reduce((s, l) => s + l.echu, 0), tranches,
    plus90: tranches.plus90,
    encaisseMois: encMois.reduce((s, e) => s + e.montant, 0), factureMois: factMois.reduce((s, f) => s + f.net, 0),
    nbFacturesOuvertes: lignes.reduce((s, l) => s + l.factures.filter((f) => f.reste > 0).length, 0),
    relancesDues, sansRelance,
    ecartsReprise: lignes.filter((l) => l.ecartReprise).map((l) => ({ cle: l.cle, nom: l.nom, montant: l.ecartReprise })),
    aConfirmer: (donnees.factures || []).filter((f) => actif(f) && f.aConfirmer),
    horsPoint: (donnees.factures || []).filter((f) => f.exclu && !f.annule),
  };
}

/** Échéancier des dépenses (engagements) : à payer, en retard, cette semaine, ce mois, par fournisseur */
export function syntheseEngagements(engagements = [], aujourdhui) {
  const ouverts = engagements.filter((e) => !e.annule && ["a_payer", "en_caisse", "cheque_emis"].includes(e.statut));
  const fin7 = ajouterJours(aujourdhui, 7), fin30 = ajouterJours(aujourdhui, 30);
  // Chèques encore à passer sur le compte (émis, pas débités) ; la dépense se range à la date du premier d'entre eux
  const enCours = (e) => chequesDe(e).filter((c) => !c.statutOp || c.statutOp === "emis");
  const ech = (e) => {
    const prochain = enCours(e).map((c) => c.encaissementPrevu).filter(Boolean).sort()[0];
    return (e.statut === "cheque_emis" ? prochain || e.echeance : e.echeance) || null;
  };
  const lignes = ouverts.map((e) => {
    const d = ech(e);
    const retard = d ? joursEntre(d, aujourdhui) : null;
    const cs = enCours(e);
    return { ...e, dateCle: d, retard, periode: !d ? "sans_date" : d < aujourdhui ? "retard" : d <= fin7 ? "semaine" : d <= fin30 ? "mois" : "plus_tard",
      chequesEnCours: cs, montantChequesEnCours: cs.reduce((s, c) => s + (Number(c.montant) || 0), 0), reste: e.resteAEmettre ?? resteAEmettre(e) };
  }).sort((a, b) => String(a.dateCle || "9999").localeCompare(String(b.dateCle || "9999")));
  const somme = (l) => l.reduce((s, e) => s + (e.montant || 0), 0);
  const parFournisseur = new Map();
  for (const e of lignes) {
    const k = cleClient(e.fournisseur);
    const f = parFournisseur.get(k) || { cle: k, nom: e.fournisseur, total: 0, nb: 0, retard: 0 };
    f.total += e.montant; f.nb++; if (e.periode === "retard") f.retard += e.montant;
    parFournisseur.set(k, f);
  }
  return {
    lignes, total: somme(lignes),
    retard: lignes.filter((e) => e.periode === "retard"), semaine: lignes.filter((e) => e.periode === "semaine"),
    mois: lignes.filter((e) => e.periode === "mois"), plusTard: lignes.filter((e) => e.periode === "plus_tard"), sansDate: lignes.filter((e) => e.periode === "sans_date"),
    chequesEmis: lignes.filter((e) => e.montantChequesEnCours > 0),
    parFournisseur: [...parFournisseur.values()].sort((a, b) => b.total - a.total),
    sommes: { retard: somme(lignes.filter((e) => e.periode === "retard")), semaine: somme(lignes.filter((e) => e.periode === "semaine")), mois: somme(lignes.filter((e) => e.periode === "mois")), chequesEmis: lignes.reduce((x, e) => x + e.montantChequesEnCours, 0) },
    payes: engagements.filter((e) => !e.annule && e.statut === "paye"),
  };
}

/** Chèques émis et payés (historique des dépenses par chèque), du plus récent au plus ancien */
export function historiqueCheques(engagements = []) {
  return engagements.filter((e) => !e.annule).flatMap((e) => chequesDe(e).filter((c) => c.num && c.statutOp !== "annule").map((c, i) => ({
    id: e.id, cle: `${e.id}_${c.operationId || i}`, date: c.date || e.date, num: c.num, banque: c.nomBanque || c.banque || "", fournisseur: e.fournisseur, objet: e.designation,
    montant: Number(c.montant) || 0, statut: c.statutOp === "debite" ? "paye" : "cheque_emis", encaissementPrevu: c.encaissementPrevu || "",
  }))).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

/** Notifications du jour : engagements arrivant à échéance (J-3, J, retard) et créances qui passent un palier */
export function alertesEcheances(engagements = [], aujourdhui) {
  const res = [];
  for (const e of engagements) {
    if (e.annule || !["a_payer", "en_caisse", "cheque_emis"].includes(e.statut)) continue;
    // Les chèques déjà émis ont leur propre compte à rebours (alertesCheques) ; seul le reste non couvert compte ici
    if (e.statut === "cheque_emis") continue;
    const reste = e.statut === "a_payer" ? (e.resteAEmettre ?? resteAEmettre(e)) : e.montant;
    if (!(reste > 0)) continue;
    const d = e.echeance;
    if (!estDate(d)) continue;
    const j = joursEntre(aujourdhui, d);
    const palier = j < 0 ? "retard" : j === 0 ? "jour" : j <= 3 ? "j3" : null;
    if (!palier) continue;
    res.push({ id: e.id, palier, jours: j, cle: `${e.id}_${palier}_${palier === "retard" ? aujourdhui.slice(0, 7) : d}`, engagement: { ...e, montant: reste }, date: d });
  }
  return res;
}
export function lignesExportRecouvrement(synthese) {
  const l = [["Point du recouvrement"], [], ["Client", "Facturé (net)", "Encaissé", "Solde", "Échu", "Plus ancienne facture ouverte", "Retard max (jours)", "Dernière relance", "Prochaine relance"]];
  for (const c of synthese.clients) {
    l.push([c.nom, c.facture, c.encaisse, c.solde, c.echu, c.plusAncienne ? `${c.plusAncienne.num} du ${c.plusAncienne.date || "?"}` : "", c.retardMax,
      c.derniereRelance ? `${c.derniereRelance.date} (${TYPES_RELANCE[c.derniereRelance.type] || ""})` : "", c.prochaineRelance || ""]);
  }
  l.push(["Total à recouvrer", "", "", synthese.total, synthese.echu]);
  l.push([], ["Âge des créances"], ["Tranche", "Montant"]);
  for (const t of TRANCHES_AGE) l.push([t.nom, synthese.tranches[t.cle]]);
  l.push([], ["Factures ouvertes"], ["Client", "N° facture", "Date", "Échéance", "Objet", "Net à payer", "Réglé", "Reste", "Retard (jours)"]);
  for (const c of synthese.clients) for (const f of c.factures.filter((x) => x.reste > 0)) l.push([c.nom, f.num, f.date || "", f.echeanceCalc || "", f.nature, f.net, f.regle, f.reste, Math.max(0, f.retard)]);
  return l;
}
export function lignesExportEngagements(s) {
  const l = [["Échéancier des dépenses (chèques, traites, virements à payer)"], [], ["Échéance", "Fournisseur", "Objet", "Catégorie", "Mode prévu", "Montant", "État", "Chèques (n°, montant, passage prévu)", "Reste à couvrir"]];
  for (const e of s.lignes) {
    const cs = chequesDe(e).filter((c) => c.statutOp !== "annule").map((c) => `${c.num || "?"} ${c.montant} F${c.encaissementPrevu ? ` le ${c.encaissementPrevu.split("-").reverse().join("/")}` : ""}${c.statutOp === "debite" ? " (débité)" : ""}`).join(" ; ");
    l.push([e.dateCle || "", e.fournisseur, e.designation, CATEGORIES_ENGAGEMENT[e.categorie] || "", MODES_PAIEMENT[e.modePrevu] || "", e.montant, STATUTS_ENGAGEMENT[e.statut]?.nom || "", cs, e.reste ?? ""]);
  }
  l.push(["Total à payer", "", "", "", "", s.total]);
  return l;
}
