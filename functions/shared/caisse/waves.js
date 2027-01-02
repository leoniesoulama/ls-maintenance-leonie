// =============================================================
// Numéros Wave des personnes payées (v580, signalement d'un superviseur transmis par Mme SOULAMA le 25/12/2026 :
// « depuis le 19, les numéros pour le paiement de ration de certains chauffeurs et moi-même ont été modifiés, causant le
// paiement sur d'autres numéros »).
//
// Cause : depuis la v420, le téléphone de la liste du personnel passait AVANT le numéro Wave déjà payé. Ce téléphone est
// parfois un numéro de contact (contrats importés, complétés chaque matin depuis les dossiers RH), pas le compte Wave.
// Règle désormais :
//   1. le numéro Wave retenu pour la personne (champ `wave` de la liste du personnel : saisi dans les Paramètres, ou corrigé
//      par un superviseur, ou retenu par la caisse) ;
//   2. sinon le dernier numéro Wave payé à la personne ;
//   3. sinon seulement son téléphone.
// Logique pure.
// =============================================================

import { waveValide } from "./groupe.js";
import { cleSansOrdre } from "../planning/index.js";

export const chiffresWave = (w) => String(w ?? "").replace(/\D/g, "");
export const MESSAGE_WAVE_FAUX = "Numéro Wave : 10 chiffres (ex. 07 07 00 00 00).";
export const MESSAGE_WAVE_PAYE = "Cette demande est déjà payée : l'argent est parti sur le numéro de la demande. La caisse doit voir avec Wave et la personne pour le récupérer. Le bon numéro peut être retenu pour les prochaines fois (Caisse > Numéros Wave à vérifier).";
export const MESSAGE_MOTIF_WAVE = "Indiquez pourquoi le numéro change (4 caractères au moins).";
/** Types où chaque personne est payée sur son propre numéro */
export const TYPES_WAVE_PAR_PERSONNE = ["ration", "route", "transport", "transport_admin", "salaire", "heures_sup", "repas", "avance", "pret", "sante"];
/** Début du contrôle des numéros changés : la v420 (13/12/2026) a fait passer le téléphone avant le numéro Wave */
export const DEBUT_CONTROLE_WAVE = Date.parse("2026-12-13T00:00:00Z");

/** Demande déjà payée, en tout ou en partie : son argent est parti */
export const estPayee = (d) => !!d?.paiement || (d?.acomptes || []).length > 0 || ["paye_attente", "justifiee", "paiement_partiel"].includes(d?.etat);

/** Personnes payées d'une demande : { sorte: "ligne" | "groupe", index, nom, wave, montant, date } */
export function payesDeLaDemande(d) {
  const out = [];
  (d?.lignes || []).forEach((l, index) => { if (l?.benef && l?.wave) out.push({ sorte: "ligne", index, nom: l.benef, wave: chiffresWave(l.wave), montant: Number(l.montant) || 0, date: l.date || "" }); });
  (d?.groupe || []).forEach((p, index) => { if (p?.nom && p?.wave) out.push({ sorte: "groupe", index, nom: p.nom, wave: chiffresWave(p.wave), montant: Number(p.montant) || 0, date: "" }); });
  return out;
}

/** Fiche de la liste du personnel : nom exact, sinon mêmes mots dans un autre ordre (une seule fiche) */
export function ficheDuPersonnel(personnel = [], nom) {
  const n = String(nom || "").replace(/\s+/g, " ").trim().toUpperCase();
  const exacte = (personnel || []).findIndex((p) => String(p?.nom || "").toUpperCase() === n);
  if (exacte >= 0) return exacte;
  const k = cleSansOrdre(nom);
  const proches = (personnel || []).map((p, i) => [p, i]).filter(([p]) => p?.nom && cleSansOrdre(p.nom) === k);
  return proches.length === 1 ? proches[0][1] : -1;
}

/**
 * Retient le numéro Wave d'une personne dans la liste du personnel (champ `wave`).
 * @returns {{ personnel, retenu: boolean, nom?: string, avant?: string }}
 */
export function retenirWave(personnel = [], nom, wave, trace = {}) {
  const w = chiffresWave(wave);
  if (!waveValide(w)) return { personnel, retenu: false };
  const i = ficheDuPersonnel(personnel, nom);
  if (i < 0) return { personnel, retenu: false };
  const p = personnel[i];
  if (chiffresWave(p.wave) === w) return { personnel, retenu: false, nom: p.nom };
  // v582 : un numéro confirmé par la personne ne se remplace jamais ici (déblocage par la RAF ou la Direction)
  if (p.waveConfirme) return { personnel, retenu: false, nom: p.nom, verrouille: true };
  const suite = personnel.map((x, k) => (k === i ? { ...x, wave: w, waveMaj: { ...trace } } : x));
  return { personnel: suite, retenu: true, nom: p.nom, avant: chiffresWave(p.wave) };
}

/**
 * Correction du numéro Wave d'une personne dans une demande pas encore payée.
 * @returns {object} champs à écrire sur la demande. Lève une Error lisible.
 */
export function corrigerWave(d, { sorte = "ligne", index, wave, motif, par, now = Date.now(), confirmes = null } = {}) {
  if (!d) throw new Error("Demande introuvable.");
  if (["refuse", "annule"].includes(d.statut)) throw new Error("Cette demande est refusée ou annulée.");
  if (estPayee(d)) throw new Error(MESSAGE_WAVE_PAYE);
  const champ = sorte === "groupe" ? "groupe" : "lignes";
  const liste = Array.isArray(d[champ]) ? d[champ] : [];
  const i = Number(index);
  const x = Number.isInteger(i) ? liste[i] : null;
  if (!x || !x.wave) throw new Error("Ligne introuvable dans la demande.");
  const w = chiffresWave(wave);
  if (!waveValide(w)) throw new Error(MESSAGE_WAVE_FAUX);
  const avant = chiffresWave(x.wave);
  if (w === avant) throw new Error("C'est déjà ce numéro.");
  const m = String(motif || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (m.length < 4) throw new Error(MESSAGE_MOTIF_WAVE);
  const nom = champ === "groupe" ? x.nom : x.benef;
  // v582 : la personne a confirmé elle-même son numéro : seul ce numéro est accepté
  const c = confirmes?.get?.(cleSansOrdre(nom));
  if (c && c.wave !== w) throw new Error(`${nom} a confirmé lui-même / elle-même son numéro Wave : seul ce numéro peut être mis dans la demande.`);
  // Une personne = un numéro : pas le numéro de quelqu'un d'autre dans la même demande
  const autre = payesDeLaDemande(d).find((p) => p.wave === w && cleSansOrdre(p.nom) !== cleSansOrdre(nom));
  if (autre) throw new Error(`Ce numéro est déjà celui de ${autre.nom} dans cette demande : une personne = un numéro.`);
  const suite = liste.map((y, k) => (k === i ? { ...y, wave: w } : y));
  const correction = { at: now, par, sorte: champ === "groupe" ? "groupe" : "ligne", index: i, nom, avant, apres: w, motif: m };
  return {
    [champ]: suite,
    correctionsWave: [...(d.correctionsWave || []), correction],
    histo: [...(d.histo || []), { at: now, by: par?.nom || "", action: `Numéro Wave corrigé pour ${nom} : ${m}` }],
  };
}

/**
 * Personnes dont le numéro Wave a changé dans les paiements depuis `depuis` (contrôle après la v420).
 * Une personne est signalée si, dans les demandes faites depuis cette date, elle a été payée (ou est à payer) sur un numéro
 * différent de celui utilisé avant, ou sur plusieurs numéros.
 * @returns {Array<{ cle, nom, retenu, telephone, numeros: Array<{ wave, avant, depuis, demandes: Array<{id, num, date, montant, paye, statut}> }> }>}
 */
export function numerosAVerifier(demandes = [], personnel = [], { depuis = DEBUT_CONTROLE_WAVE } = {}) {
  const parCle = new Map();
  for (const d of demandes || []) {
    if (["refuse", "annule"].includes(d?.statut) || d?.entrainement) continue;
    const at = Number(d?.createdAt) || 0;
    for (const p of payesDeLaDemande(d)) {
      if (!waveValide(p.wave)) continue;
      const k = cleSansOrdre(p.nom);
      if (!k) continue;
      if (!parCle.has(k)) parCle.set(k, { cle: k, nom: p.nom, usages: [] });
      parCle.get(k).usages.push({ wave: p.wave, at, id: d.id, num: d.num || "", date: p.date || "", montant: p.montant, paye: estPayee(d), statut: d.etat || d.statut || "" });
    }
  }
  const out = [];
  for (const x of parCle.values()) {
    const avant = new Set(x.usages.filter((u) => u.at < depuis).map((u) => u.wave));
    const apres = x.usages.filter((u) => u.at >= depuis);
    const nouveaux = new Set(apres.map((u) => u.wave));
    const change = [...nouveaux].some((w) => avant.size && !avant.has(w)) || nouveaux.size > 1;
    if (!change) continue;
    const i = ficheDuPersonnel(personnel, x.nom);
    const fiche = i >= 0 ? personnel[i] : null;
    const numeros = [...new Set(x.usages.map((u) => u.wave))].map((w) => {
      const us = x.usages.filter((u) => u.wave === w).sort((a, b) => a.at - b.at);
      return { wave: w, avant: avant.has(w), depuis: us[0]?.at || 0, demandes: us.map(({ id, num, date, montant, paye, statut, at }) => ({ id, num, date, montant, paye, statut, at })) };
    }).sort((a, b) => a.depuis - b.depuis);
    out.push({ cle: x.cle, nom: fiche?.nom || x.nom, retenu: chiffresWave(fiche?.wave), confirme: !!fiche?.waveConfirme, telephone: chiffresWave(fiche?.telephone), enListe: !!fiche, numeros });
  }
  return out.sort((a, b) => a.nom.localeCompare(b.nom));
}

// =============================================================
// Confirmation du numéro Wave par la personne elle-même (v582, Mme SOULAMA, 25/12/2026 : « une notification à tout le
// monde afin qu'ils confirment leur numéro de téléphone Wave ; s'il y a une erreur, ils ont la possibilité de corriger ;
// demander une deuxième fois s'ils confirment bien que c'est leur numéro, et une troisième fois : êtes-vous bien sûr ?
// Après ça, vous ne pourrez plus changer le numéro de téléphone. »)
//   - le numéro confirmé est gardé dans la liste du personnel (`wave`, `waveConfirme` { at, par }) ;
//   - il passe avant tout : lots de rations (le superviseur ne peut plus le changer), demandes de la Caisse, paiement ;
//   - la personne ne peut plus le changer ; seules la RAF et la Direction peuvent le débloquer, avec un motif
//     (téléphone perdu, numéro changé), et la personne le confirme de nouveau.
// =============================================================
export const CONFIRMATIONS_WAVE = 3;
export const MESSAGE_WAVE_VERROUILLE = "Votre numéro Wave est déjà confirmé : il ne peut plus être changé. En cas de changement de numéro (téléphone perdu…), voyez la RAF ou la Direction.";
export const MESSAGE_CONFIRMATIONS = "Confirmez trois fois votre numéro Wave avant de l'enregistrer.";
export const MESSAGE_MOTIF_DEBLOCAGE = "Indiquez pourquoi le numéro confirmé est débloqué (4 caractères au moins).";

/** Numéro Wave confirmé par la personne (ou "") */
export const waveConfirmeDe = (fiche) => (fiche?.waveConfirme && waveValide(chiffresWave(fiche.wave)) ? chiffresWave(fiche.wave) : "");

/** Numéros confirmés de la liste du personnel : Map(clé sans ordre → { nom, wave }) */
export function wavesConfirmes(personnel = []) {
  const m = new Map();
  for (const p of personnel || []) {
    const w = waveConfirmeDe(p);
    if (p?.nom && w) m.set(cleSansOrdre(p.nom), { nom: p.nom, wave: w });
  }
  return m;
}

/**
 * La personne confirme son numéro (après trois confirmations à l'écran).
 * @returns {{ personnel, nom, wave }} Lève une Error lisible.
 */
export function confirmerWavePersonnel(personnel = [], nom, wave, { confirmations, par, now = Date.now() } = {}) {
  if (Number(confirmations) !== CONFIRMATIONS_WAVE) throw new Error(MESSAGE_CONFIRMATIONS);
  const w = chiffresWave(wave);
  if (!waveValide(w)) throw new Error(MESSAGE_WAVE_FAUX);
  const i = ficheDuPersonnel(personnel, nom);
  if (i < 0) throw new Error("Votre nom n'est pas dans la liste du personnel : prévenez les RH, qui vous ajouteront.");
  const p = personnel[i];
  if (p.waveConfirme) throw new Error(MESSAGE_WAVE_VERROUILLE);
  const autre = personnel.find((x, k) => k !== i && waveConfirmeDe(x) === w);
  if (autre) throw new Error(`Ce numéro est déjà confirmé par ${autre.nom}. Une personne = un numéro : vérifiez votre numéro, ou voyez la RAF.`);
  const fiche = { ...p, wave: w, waveConfirme: { at: now, par }, waveMaj: { at: now, par, source: "Confirmé par la personne (3 confirmations)" } };
  return { personnel: personnel.map((x, k) => (k === i ? fiche : x)), nom: p.nom, wave: w };
}

/**
 * v648 (Mme SOULAMA, 02/01/2027 : « Miss Kone peut confirmer à la place ») : la personne désignée par la Direction
 * confirme le numéro Wave d'une personne à sa place (après l'avoir vérifié avec elle). Mêmes règles : 10 chiffres, une
 * seule fiche, jamais un numéro déjà confirmé par une autre personne ; ensuite le numéro est verrouillé comme si la
 * personne l'avait confirmé elle-même. Trace : `waveConfirme.aLaPlace`.
 * @returns {{ personnel, nom, wave }} Lève une Error lisible.
 */
export function confirmerWaveALaPlace(personnel = [], nom, wave, { par, now = Date.now() } = {}) {
  const w = chiffresWave(wave);
  if (!waveValide(w)) throw new Error(MESSAGE_WAVE_FAUX);
  const i = ficheDuPersonnel(personnel, nom);
  if (i < 0) throw new Error("Cette personne n'est pas dans la liste du personnel (ou plusieurs fiches portent ce nom).");
  const p = personnel[i];
  if (p.waveConfirme) throw new Error(`Le numéro de ${p.nom} est déjà confirmé. Pour le changer : déblocage par la RAF ou la Direction.`);
  const autre = personnel.find((x, k) => k !== i && waveConfirmeDe(x) === w);
  if (autre) throw new Error(`Ce numéro est déjà confirmé par ${autre.nom}. Une personne = un numéro : vérifiez le numéro avec ${p.nom}.`);
  const fiche = { ...p, wave: w, waveConfirme: { at: now, par, aLaPlace: true }, waveMaj: { at: now, par, source: `Confirmé par ${par?.nom || "la caisse"} à la place de la personne` } };
  return { personnel: personnel.map((x, k) => (k === i ? fiche : x)), nom: p.nom, wave: w };
}

/**
 * Débloque le numéro confirmé d'une personne (RAF, Direction), avec un motif ; un nouveau numéro peut être donné.
 * @returns {{ personnel, nom, avant }} Lève une Error lisible.
 */
export function debloquerWavePersonnel(personnel = [], nom, { motif, par, now = Date.now(), wave = "" } = {}) {
  const m = String(motif || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (m.length < 4) throw new Error(MESSAGE_MOTIF_DEBLOCAGE);
  const i = ficheDuPersonnel(personnel, nom);
  if (i < 0) throw new Error("Personne introuvable dans la liste du personnel.");
  const p = personnel[i];
  if (!p.waveConfirme) throw new Error("Ce numéro n'est pas confirmé : rien à débloquer.");
  const w = chiffresWave(wave);
  if (w && !waveValide(w)) throw new Error(MESSAGE_WAVE_FAUX);
  const { waveConfirme, ...reste } = p;
  const fiche = { ...reste, ...(w ? { wave: w } : {}), waveMaj: { at: now, par, source: `Débloqué : ${m}` },
    deblocagesWave: [...(p.deblocagesWave || []), { at: now, par, motif: m, avant: chiffresWave(p.wave), confirmeLe: waveConfirme?.at || null }] };
  return { personnel: personnel.map((x, k) => (k === i ? fiche : x)), nom: p.nom, avant: chiffresWave(p.wave) };
}

/**
 * Lignes d'une demande dont le numéro n'est pas celui confirmé par la personne.
 * @returns {Array<{ sorte, index, nom, wave, confirme }>}
 */
export function ecartsWavesConfirmes(d, confirmes) {
  if (!confirmes?.size) return [];
  return payesDeLaDemande(d).map((p) => {
    const c = confirmes.get(cleSansOrdre(p.nom));
    return c && c.wave !== p.wave ? { ...p, confirme: c.wave } : null;
  }).filter(Boolean);
}
export const texteEcartsWave = (ecarts, { paiement = false } = {}) => {
  const noms = [...new Set(ecarts.map((e) => e.nom))].join(", ");
  return paiement
    ? `Numéro Wave différent du numéro confirmé par la personne pour : ${noms}. Corrigez la demande (bouton « Corriger » près du numéro) avant de payer.`
    : `Numéro Wave différent du numéro confirmé par la personne pour : ${noms}. Ces personnes ont confirmé elles-mêmes leur numéro : il ne peut pas être changé dans une demande.`;
};

/**
 * v647 (Mme SOULAMA, 02/01/2027 : « Aucun paiement validé sur Wave sans numéro confirmé ») : au paiement d'une demande
 * en mobile money, chaque personne de la liste du personnel payée par la demande (lignes, paiement groupé, bénéficiaire
 * global) doit avoir confirmé elle-même son numéro Wave, et la demande doit porter ce numéro. Les fournisseurs, stations
 * et autres bénéficiaires absents de la liste du personnel ne sont pas concernés (ils ne peuvent pas confirmer).
 * Remplace la case « L'argent est déjà parti sur le numéro de la demande » (v603), supprimée.
 * @returns {Array<{ nom, wave, confirme, raison: "non_confirme" | "different" | "sans_numero" }>}
 */
export function wavesNonConfirmesAuPaiement(d, personnel = [], { estWave = true } = {}) {
  if (!estWave || !Array.isArray(personnel) || !personnel.length) return [];
  const payes = payesDeLaDemande(d);
  const lignesSansNumero = (d?.lignes || []).filter((l) => l?.benef && !chiffresWave(l.wave)).map((l) => ({ nom: l.benef, wave: "" }));
  const groupeSansNumero = (d?.groupe || []).filter((p) => p?.nom && !chiffresWave(p.wave)).map((p) => ({ nom: p.nom, wave: "" }));
  // Chaque personne sur son numéro (lignes, groupe) ; sinon l'argent part au bénéficiaire global, sur le numéro de la demande
  const tous = payes.length ? [...payes, ...lignesSansNumero, ...groupeSansNumero] : (d?.benef ? [{ nom: d.benef, wave: chiffresWave(d.wave) }] : []);
  const vus = new Set();
  const out = [];
  for (const p of tous) {
    const i = ficheDuPersonnel(personnel, p.nom);
    if (i < 0) continue;
    const confirme = waveConfirmeDe(personnel[i]);
    const raison = !confirme ? "non_confirme" : !p.wave ? "sans_numero" : p.wave !== confirme ? "different" : "";
    if (!raison) continue;
    const cle = `${cleSansOrdre(p.nom)}|${raison}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push({ nom: personnel[i].nom, wave: p.wave, confirme, raison });
  }
  return out;
}
const RAISONS_NON_CONFIRME = { non_confirme: "n'a pas encore confirmé son numéro", sans_numero: "pas de numéro dans la demande", different: "numéro différent du numéro confirmé" };
export const texteWavesNonConfirmes = (liste = []) => {
  const noms = liste.map((e) => `${e.nom} (${RAISONS_NON_CONFIRME[e.raison] || "numéro à vérifier"})`).join(", ");
  const aConfirmer = liste.some((e) => e.raison === "non_confirme");
  return `Paiement Wave impossible : aucun paiement sans numéro confirmé par la personne. ${noms}.`
    + (aConfirmer ? " La personne confirme son numéro dans l'application (Mon dossier administratif > Mon numéro Wave), puis la demande est corrigée si besoin (bouton « Corriger » près du numéro)." : " Corrigez la demande (bouton « Corriger » près du numéro) avant de payer.")
    + " Payez les autres demandes en attendant.";
};
