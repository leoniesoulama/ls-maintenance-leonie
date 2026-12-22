// =============================================================
// Chèques remis mais pas encore passés sur le compte (Mme SOULAMA, 22/12/2026) : « des fois il y a des chèques qui
// peuvent être remis mais non encaissés. Prévoir ça et prévoir la date à laquelle il sera encaissé avec des comptes à
// rebours pour prévenir le service financier, la Direction que ces chèques vont bientôt passer sur le compte. Et après,
// quand le compte à rebours se déclenche ou même sur l'opération, même possibilité de changer la date, mais on envoie
// une notification à la Direction. Possibilité également de changer le type de paiement, et possibilité d'enregistrer
// plusieurs chèques pour un échéancier, pour un achat. »
//
// Un chèque « en attente de passage » est une opération du module Financier :
//   - chèque fournisseur « émis » (remis au fournisseur, pas encore débité) : sortie prévue du compte ;
//   - chèque client « reçu » ou « déposé » (pas encore encaissé) : entrée prévue sur le compte.
// Sa date prévue de passage est `encaissementPrevu` (AAAA-MM-JJ). Chaque changement de cette date est gardé dans
// `reports` et prévient la Direction. Aucune dépendance Firebase (application et Cloud Functions).
// =============================================================

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const joursEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const jourFr = (iso) => (estDate(iso) ? iso.split("-").reverse().join("/") : "");
const montant = (v) => { const t = String(v ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", "."); if (t === "") return NaN; const n = Number(t); return Number.isFinite(n) ? Math.round(n) : NaN; };
const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} F`;

/** Nombre maximal de chèques d'une même répartition */
export const MAX_CHEQUES_REPARTITION = 24;
/** Paliers du compte à rebours (notification une fois par palier et par date prévue) */
export const PALIERS_CHEQUE = { j3: "dans 3 jours", j1: "demain", jour: "aujourd'hui", retard: "date dépassée" };

/** Le chèque attend-il de passer sur le compte ? */
export function enAttenteDePassage(op) {
  if (!op || op.annule) return false;
  if (op.categorie === "fournisseur") return op.statut === "emis";
  if (op.categorie === "client") return op.statut === "recu" || op.statut === "depose";
  return false;
}
/** Sens pour le compte : +1 entrée (client), −1 sortie (fournisseur) */
export const sensCheque = (op) => (op?.categorie === "client" ? 1 : -1);
/** Date la plus ancienne permise pour le passage : émission (fournisseur), dépôt sinon réception (client) */
export const dateMinPassage = (op) => (op?.categorie === "client" ? op.dateDepot || op.dateReception || "" : op?.dateEmission || "");

/**
 * Compte à rebours d'un chèque en attente : { etat, jours, date, texte, court, couleur }.
 * etat : sans_date | a_venir (plus de 3 jours) | bientot (2-3 jours) | demain | aujourdhui | retard.
 */
export function compteARebours(op, aujourdhui) {
  const date = estDate(op?.encaissementPrevu) ? op.encaissementPrevu : null;
  const verbe = op?.categorie === "client" ? "Entre sur le compte" : "Passe sur le compte";
  if (!date) return { etat: "sans_date", jours: null, date: null, texte: "Date de passage sur le compte à indiquer", court: "Date à indiquer", couleur: "#808080" };
  const j = joursEntre(aujourdhui, date);
  if (j < 0) return { etat: "retard", jours: j, date, texte: `Devait passer le ${jourFr(date)} : ${-j} jour${-j > 1 ? "s" : ""} de retard`, court: `Retard ${-j} j`, couleur: "#C00000" };
  if (j === 0) return { etat: "aujourdhui", jours: 0, date, texte: `${verbe} aujourd'hui (${jourFr(date)})`, court: "Aujourd'hui", couleur: "#E0533D" };
  if (j === 1) return { etat: "demain", jours: 1, date, texte: `${verbe} demain (${jourFr(date)})`, court: "Demain", couleur: "#ED7D31" };
  if (j <= 3) return { etat: "bientot", jours: j, date, texte: `${verbe} dans ${j} jours (le ${jourFr(date)})`, court: `J-${j}`, couleur: "#FFC000" };
  return { etat: "a_venir", jours: j, date, texte: `${verbe} dans ${j} jours (le ${jourFr(date)})`, court: `J-${j}`, couleur: "#2F75B5" };
}

/** Contrôle d'une date prévue de passage (facultative à la saisie) ; message ou null */
export function controlerDatePassage(op, date) {
  if (!date) return null;
  if (!estDate(date)) return "Date prévue de passage sur le compte invalide.";
  const min = dateMinPassage(op);
  if (min && date < min) return op.categorie === "client" ? "Le chèque ne peut pas passer avant sa réception ou son dépôt." : "Le chèque ne peut pas passer avant son émission.";
  return null;
}

/**
 * Changement de la date prévue de passage. Première date : motif facultatif ; changement d'une date déjà indiquée :
 * motif obligatoire (la Direction est prévenue). Renvoie { champs, avant, apres, report } ou lève une Error.
 */
export function appliquerReport(op, date, motif, { par, at = Date.now() } = {}) {
  if (!enAttenteDePassage(op)) throw new Error("Ce chèque n'est plus en attente : il est déjà passé sur le compte, rejeté ou annulé.");
  if (!estDate(date)) throw new Error("Choisir la nouvelle date prévue de passage sur le compte.");
  const err = controlerDatePassage(op, date);
  if (err) throw new Error(err);
  const avant = estDate(op.encaissementPrevu) ? op.encaissementPrevu : "";
  if (avant === date) throw new Error("C'est déjà la date prévue.");
  const m = texte(motif, 300);
  if (avant && m.length < 4) throw new Error("Indiquer le motif du changement de date (la Direction sera prévenue).");
  const report = { at, par: par || null, avant, apres: date, motif: m };
  return { champs: { encaissementPrevu: date, reports: [...(op.reports || []), report] }, avant, apres: date, report };
}

/** Types de paiement d'une opération fournisseur encore en attente */
export const TYPES_PAIEMENT_OPERATION = { cheque: "Chèque", virement: "Virement" };
/**
 * Changement du type de paiement d'une opération fournisseur pas encore débitée (chèque ↔ virement) :
 * renvoie les champs à écrire ou lève une Error.
 */
export function appliquerChangementType(op, mode, motif, { numero } = {}) {
  if (op?.categorie !== "fournisseur") throw new Error("Seul un paiement fournisseur change de type ici.");
  if (op.statut !== "emis") throw new Error("Ce paiement est déjà débité ou annulé : son type ne change plus.");
  if (!TYPES_PAIEMENT_OPERATION[mode]) throw new Error("Choisir le nouveau type de paiement.");
  if ((op.mode || "cheque") === mode) throw new Error("C'est déjà le type de paiement.");
  const m = texte(motif, 300);
  if (m.length < 4) throw new Error("Indiquer le motif du changement (la Direction sera prévenue).");
  const n = texte(numero, 40);
  if (mode === "cheque" && !n) throw new Error("Indiquer le numéro du chèque.");
  return { champs: { mode, numero: n || op.numero || "" }, avant: op.mode || "cheque", apres: mode, motif: m };
}

/** Lignes d'une répartition en plusieurs chèques, nettoyées */
export function nettoyerLignesCheques(lignes) {
  return (Array.isArray(lignes) ? lignes : []).slice(0, MAX_CHEQUES_REPARTITION + 1).map((l) => ({
    numero: texte(l?.numero ?? l?.num, 40), montant: montant(l?.montant), encaissementPrevu: texte(l?.encaissementPrevu, 10),
    banque: texte(l?.banque, 40), date: texte(l?.date, 10),
  })).filter((l) => l.numero || Number.isFinite(l.montant) || l.encaissementPrevu);
}
/**
 * Contrôle de plusieurs chèques pour un même paiement : chacun son numéro, son montant (> 0) et sa date prévue
 * (facultative, jamais avant `dateMin`) ; pas deux fois le même numéro ; total = `total` (exact) ou ≤ `plafond`.
 */
export function controlerLignesCheques(lignes, { total = null, plafond = null, dateMin = "", banques = null, min = 1 } = {}) {
  if (lignes.length < min) return min > 1 ? "Indiquer au moins deux chèques." : "Indiquer au moins un chèque.";
  if (lignes.length > MAX_CHEQUES_REPARTITION) return `${MAX_CHEQUES_REPARTITION} chèques au plus.`;
  const vus = new Set();
  for (const [i, l] of lignes.entries()) {
    const n = `Chèque ${i + 1}`;
    if (!l.numero) return `${n} : indiquer le numéro.`;
    if (vus.has(l.numero.toUpperCase())) return `Le numéro ${l.numero} est en double.`;
    vus.add(l.numero.toUpperCase());
    if (!(l.montant > 0)) return `${n} : indiquer le montant.`;
    if (l.encaissementPrevu && !estDate(l.encaissementPrevu)) return `${n} : date prévue de passage invalide.`;
    if (l.encaissementPrevu && dateMin && l.encaissementPrevu < dateMin) return `${n} : la date prévue de passage ne peut pas précéder l'émission.`;
    if (banques && !banques.some((b) => b.id === l.banque)) return `${n} : choisir la banque sur laquelle il est tiré.`;
  }
  const s = lignes.reduce((x, l) => x + l.montant, 0);
  if (total != null && s !== total) return `Le total des chèques (${F(s)}) doit être égal au montant (${F(total)}) : écart ${F(total - s)}.`;
  if (plafond != null && s > plafond) return `Le total des chèques (${F(s)}) dépasse le reste à payer (${F(plafond)}).`;
  return null;
}

/**
 * Chèques en attente de passage, rangés par période : en retard, aujourd'hui, 7 jours, plus tard, sans date.
 * Entrées (clients) et sorties (fournisseurs) totalisées à part ; `net7` = entrées − sorties des 7 prochains jours.
 */
export function syntheseChequesEnAttente(ops = [], aujourdhui) {
  const lignes = ops.filter(enAttenteDePassage).map((o) => ({ ...o, rebours: compteARebours(o, aujourdhui), sens: sensCheque(o) }))
    .sort((a, b) => String(a.encaissementPrevu || "9999").localeCompare(String(b.encaissementPrevu || "9999")) || b.montant - a.montant);
  const groupe = (f) => lignes.filter((o) => f(o.rebours));
  const somme = (l, sens) => l.filter((o) => o.sens === sens).reduce((s, o) => s + o.montant, 0);
  const g = {
    retard: groupe((r) => r.etat === "retard"),
    aujourdhui: groupe((r) => r.etat === "aujourdhui"),
    semaine: groupe((r) => ["demain", "bientot"].includes(r.etat) || (r.etat === "a_venir" && r.jours <= 7)),
    plusTard: groupe((r) => r.etat === "a_venir" && r.jours > 7),
    sansDate: groupe((r) => r.etat === "sans_date"),
  };
  const sept = [...g.retard, ...g.aujourdhui, ...g.semaine];
  return {
    lignes, ...g,
    sorties: somme(lignes, -1), entrees: somme(lignes, 1),
    sorties7: somme(sept, -1), entrees7: somme(sept, 1), net7: somme(sept, 1) - somme(sept, -1),
    bientot: lignes.filter((o) => ["bientot", "demain", "aujourdhui"].includes(o.rebours.etat)),
  };
}

/**
 * Alertes du compte à rebours (une par chèque, par palier et par date prévue : un report relance le compte à rebours).
 * J-3 (2 ou 3 jours), J-1, jour J, date dépassée.
 */
export function alertesCheques(ops = [], aujourdhui) {
  const res = [];
  for (const o of ops) {
    if (!enAttenteDePassage(o) || !estDate(o.encaissementPrevu)) continue;
    const j = joursEntre(aujourdhui, o.encaissementPrevu);
    const palier = j < 0 ? "retard" : j === 0 ? "jour" : j === 1 ? "j1" : j <= 3 ? "j3" : null;
    if (!palier) continue;
    res.push({ id: o.id, palier, jours: j, date: o.encaissementPrevu, cle: `chq_${o.id}_${palier}_${o.encaissementPrevu}`, op: o });
  }
  return res;
}
/** Nom du tiers et numéro d'un chèque, pour les notifications */
export const libelleCheque = (o) => `${o.categorie === "client" ? o.client || "Client" : o.fournisseur || "Fournisseur"}${o.numero ? ` (n° ${o.numero})` : ""}`;
/** Notification regroupée du compte à rebours : { titre, corps } */
export function messageChequesBientot(alertes) {
  const sorties = alertes.filter((a) => a.op.categorie !== "client"), entrees = alertes.filter((a) => a.op.categorie === "client");
  const total = (l) => l.reduce((s, a) => s + a.op.montant, 0);
  const lignes = alertes.slice(0, 8).map((a) => `${a.op.categorie === "client" ? "＋" : "−"} ${libelleCheque(a.op)} ${F(a.op.montant)} (${PALIERS_CHEQUE[a.palier]})`);
  const titre = `⏳ ${alertes.length} chèque(s) bientôt sur le compte` + [sorties.length && ` · sorties ${F(total(sorties))}`, entrees.length && ` · entrées ${F(total(entrees))}`].filter(Boolean).join("");
  return { titre, corps: lignes.join(" · ") + (alertes.length > 8 ? ` … et ${alertes.length - 8} autre(s)` : "") + ". Vérifiez le solde de la banque, ou changez la date si le chèque ne passera pas." };
}
/** Notification à la Direction d'un changement de date : { titre, corps } */
export function messageReport(op, avant, apres, motif, par) {
  return {
    titre: `📅 Chèque : date de passage changée — ${libelleCheque(op)}`,
    corps: `${F(op.montant)} · ${avant ? `du ${jourFr(avant)} au ${jourFr(apres)}` : `prévu le ${jourFr(apres)}`}${motif ? ` · motif : ${motif}` : ""}${par ? ` · par ${par}` : ""}`,
  };
}
/** Notification à la Direction d'un changement de type de paiement : { titre, corps } */
export function messageChangementType(quoi, montantTotal, avant, apres, motif, par) {
  const L = { cheque: "chèque", virement: "virement", especes: "espèces", traite: "traite", autre: "autre" };
  return { titre: `🔁 Type de paiement changé — ${quoi}`, corps: `${F(montantTotal)} · ${L[avant] || avant} → ${L[apres] || apres} · motif : ${motif}${par ? ` · par ${par}` : ""}` };
}
