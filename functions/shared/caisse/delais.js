// Délais de validation (demande de Mme SOULAMA du 21/12/2026) :
// « Mettre l'heure après chaque validation et qu'on sache combien de temps la personne a fait sans valider.
//   Mettre en action maintenant, alerte à la Direction quand une personne traîne. »
//
// Une étape « arrive » chez son valideur quand l'étape précédente est validée (sinon à l'envoi de la demande,
// ou à son dernier renvoi après correction). Le temps passé à attendre la réponse du demandeur à une demande
// d'informations n'est pas compté au valideur. Le paiement arrive à la dernière validation.
// Heures réelles (nuits et week-ends compris).
import { msDe } from "./reprise-maintenance.js";
import { formatF } from "./outils.js";
import { rolesEtape } from "./permissions.js";

/** Au-delà de ce délai (heures), l'étape est en retard : alerte à la Direction et rappel au valideur, puis toutes les 24 h */
export const DELAI_ALERTE_VALIDATION_H = 24;
const H = 3600e3;

/** « 45 min », « 3 h 20 », « 1 j 4 h » */
export function dureeLisible(ms) {
  if (ms == null || !Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
  const j = Math.floor(h / 24), rh = h % 24;
  return rh ? `${j} j ${rh} h` : `${j} j`;
}

/** Début du circuit : dernier renvoi en validation après correction, sinon la création */
export function departCircuit(d) {
  let t = msDe(d?.createdAt);
  for (const h of d?.histo || []) {
    if (/renvoy|resoumi|corrig[ée]e et renvoy/i.test(String(h?.action || "")) && !/paiement refus/i.test(String(h?.action || ""))) {
      const a = msDe(h.at);
      if (a > t) t = a;
    }
  }
  return t;
}

/** Périodes où l'étape attendait la réponse du demandeur (demande d'informations) : [début, fin] */
export function pausesInfos(d, now = Date.now()) {
  const ech = d?.infos?.echanges || [];
  const res = [];
  for (let i = 0; i < ech.length; i++) {
    if (ech[i]?.sorte !== "question") continue;
    const rep = ech.slice(i + 1).find((x) => x?.sorte === "reponse");
    res.push({ debut: msDe(ech[i].at), fin: rep ? msDe(rep.at) : now, etape: ech[i].etape || "" });
  }
  return res;
}
const chevauchement = (a, b, c, e) => Math.max(0, Math.min(b, e) - Math.max(a, c));

/** Qui doit agir à une étape : le nom désigné, sinon le niveau (RAF, SOULAMA…) */
export const quiEtape = (e) => e?.nom || e?.niveau || e?.label || "";

/** Nom affiché pour la validation finale ou une étape de la Direction */
export const NOM_DIRECTION = "M. ou Mme SOULAMA";

/**
 * Fonction qui donne le nom de la personne qui doit agir à une étape, d'après les comptes actifs :
 * la personne nommée, sinon la Direction pour la validation finale, sinon le ou les comptes du rôle
 * (RAF → TANO…, N1 → TRAORE…, TECH → M. Boris…). Plus de 3 comptes ou aucun : le niveau de l'étape.
 * `paiement(d)` : l'exécutant désigné, sinon les comptes habilités à payer.
 */
export function nommeurEtapes(comptes = []) {
  const actifs = comptes.filter((c) => c && c.actif !== false && c.nom);
  const parRole = (roles) => [...new Set(actifs.filter((c) => roles.includes(c.roleCaisse)).map((c) => c.nom))];
  const joindre = (noms) => (noms.length >= 1 && noms.length <= 3 ? noms.join(" ou ") : "");
  const etape = (e) => {
    if (!e) return "";
    if (e.nom) return e.nom;
    const roles = rolesEtape(e).filter((r) => r !== "SUP");
    if (e.finale || (roles.length && roles.every((r) => r === "DG"))) return NOM_DIRECTION;
    return joindre(parRole(roles.filter((r) => r !== "DG"))) || quiEtape(e);
  };
  const paiement = (d) => d?.executantNom
    || joindre([...new Set(actifs.filter((c) => c.payeur === true && ["CAISSE", "RAF"].includes(c.roleCaisse)).map((c) => c.nom))])
    || "la caisse";
  return { etape, paiement };
}

/**
 * Délais d'une demande de la Caisse : une ligne par étape du circuit, puis le paiement.
 * etat : fait | encours | refuse | avenir ; ms = temps passé chez le valideur (pauses d'informations retirées) ;
 * retard = au-delà du seuil (étape en cours seulement ou déjà faite trop lentement).
 */
export function delaisCircuit(d, now = Date.now(), seuilH = DELAI_ALERTE_VALIDATION_H, nommer = null) {
  const circuit = Array.isArray(d?.circuit) ? d.circuit : [];
  const depart = departCircuit(d);
  const pauses = pausesInfos(d, now);
  const seuil = seuilH * H;
  let prec = depart;
  const etapes = circuit.map((e, i) => {
    const fin = e?.fait ? msDe(e.fait.at) : null;
    const courant = i === d.etape && !e?.fait;
    const etat = e?.fait ? "fait" : courant && d.statut === "attente" ? "encours" : courant && d.statut === "refuse" ? "refuse" : "avenir";
    const arrivee = etat === "avenir" ? null : Math.max(depart, prec || 0) || null;
    let bout = fin ?? (etat === "encours" ? now : etat === "refuse" ? msDe(d.refus?.at) || null : null);
    let ms = null, pause = 0;
    if (arrivee && bout && bout >= arrivee) {
      pause = pauses.filter((x) => !x.etape || x.etape === e?.label).reduce((s, x) => s + chevauchement(arrivee, bout, x.debut, x.fin), 0);
      ms = Math.max(0, bout - arrivee - pause);
    }
    if (fin) prec = fin;
    return { index: i, label: e?.label || "", niveau: e?.niveau || "", qui: (nommer?.etape && nommer.etape(e)) || quiEtape(e), par: e?.fait?.by?.nom || "", arrivee, fin, ms, pause, etat, retard: ms != null && ms >= seuil };
  });
  // Paiement : arrive à la dernière validation ; terminé au paiement (ou au premier acompte)
  const toutFait = circuit.length > 0 && circuit.every((e) => e?.fait);
  let paiement = null;
  if (d?.statut === "valide" && toutFait) {
    const arrivee = Math.max(...circuit.map((e) => msDe(e.fait.at)));
    const premierAcompte = (d.acomptes || []).map((a) => msDe(a.at)).filter(Boolean).sort((a, b) => a - b)[0];
    const fin = msDe(d.paiement?.at) || premierAcompte || null;
    const ms = Math.max(0, (fin || now) - arrivee);
    paiement = { arrivee, fin, ms, enCours: !fin, qui: d.executantNom || (nommer?.paiement && nommer.paiement(d)) || "Caisse", par: d.paiement?.by?.nom || "", retard: ms >= seuil };
  }
  return { etapes, paiement };
}

/** Ce qui traîne maintenant sur une demande : l'étape en attente ou le paiement, au-delà du seuil, sinon null */
export function retardDemande(d, now = Date.now(), seuilH = DELAI_ALERTE_VALIDATION_H, nommer = null) {
  if (!d || d.entrainement) return null;
  const { etapes, paiement } = delaisCircuit(d, now, seuilH, nommer);
  const e = etapes.find((x) => x.etat === "encours");
  // Attente d'informations : la balle est chez le demandeur, pas chez le valideur
  if (e && d.infos?.attente) return null;
  const base = { id: d.id || "", num: d.num || d.id || "", type: d.typeNom || d.type || "", total: d.total || 0, site: d.site || "", demandeur: d.demandeur?.nom || "" };
  if (e && e.retard) {
    const et = d.circuit[e.index] || {};
    return { ...base, sorte: "validation", etape: e.index, label: e.label, qui: e.qui, nom: et.nom || null, roles: Array.isArray(et.roles) ? et.roles : [], niveau: et.niveau || "", maintenance: !!et.maintenance, finale: !!et.finale, depuis: e.arrivee, ms: e.ms };
  }
  if (paiement && paiement.enCours && paiement.retard) {
    return { ...base, sorte: "paiement", etape: "paiement", label: "Paiement", qui: paiement.qui, executant: d.executant || null, depuis: paiement.arrivee, ms: paiement.ms };
  }
  return null;
}

/** Palier de retard atteint : 1 = plus de 24 h, 2 = plus de 48 h… (une alerte par palier) */
export const palierRetard = (ms, seuilH = DELAI_ALERTE_VALIDATION_H) => Math.floor(ms / (seuilH * H));
/** Clé d'une alerte : même demande, même étape, même arrivée, même palier → une seule fois */
export const cleRetard = (r, seuilH = DELAI_ALERTE_VALIDATION_H) => `${r.id}_${r.etape}_${r.depuis}_${palierRetard(r.ms, seuilH)}`;

const ligneRetard = (r) => `${r.num} (${r.type} ${formatF(r.total)}${r.site ? `, ${r.site}` : ""}) : ${dureeLisible(r.ms)}`;

/** Message regroupé à la Direction : par personne (ou niveau), la plus longue attente d'abord */
export function messageRetardsDirection(retards = []) {
  if (!retards.length) return null;
  const parQui = new Map();
  for (const r of retards) {
    const k = r.sorte === "paiement" ? `Paiement (${r.qui})` : r.qui;
    parQui.set(k, [...(parQui.get(k) || []), r]);
  }
  const groupes = [...parQui.entries()].sort((a, b) => Math.max(...b[1].map((x) => x.ms)) - Math.max(...a[1].map((x) => x.ms)));
  const corps = groupes.map(([qui, l]) => `${qui} : ${l.length} demande${l.length > 1 ? "s" : ""}, la plus ancienne depuis ${dureeLisible(Math.max(...l.map((x) => x.ms)))}`).join(" · ");
  return {
    titre: `⏰ ${retards.length} validation${retards.length > 1 ? "s" : ""} en retard (plus de ${DELAI_ALERTE_VALIDATION_H} h)`,
    corps: corps.slice(0, 900), url: "/?module=caisse&vue=delais", urgent: true,
  };
}

/** Rappel à la personne qui doit valider (ou payer) */
export function messageRetardsValideur(retards = []) {
  if (!retards.length) return null;
  const paiement = retards.every((r) => r.sorte === "paiement");
  const l = [...retards].sort((a, b) => b.ms - a.ms);
  return {
    titre: `⏰ ${l.length} demande${l.length > 1 ? "s" : ""} ${paiement ? "à payer" : "à valider"} en attente depuis plus de ${DELAI_ALERTE_VALIDATION_H} h`,
    corps: `${l.slice(0, 6).map(ligneRetard).join(" · ")}${l.length > 6 ? ` · et ${l.length - 6} autre(s)` : ""}. La Direction est prévenue.`.slice(0, 900),
    url: l.length === 1 && l[0].id ? `/?module=caisse&demande=${encodeURIComponent(l[0].id)}` : "/?module=caisse", urgent: true,
  };
}

/**
 * Délais par personne sur une période : validations données (nombre, temps moyen, le plus long, en retard)
 * et ce qui attend encore chez elle. Le paiement est compté au nom de la personne qui a payé.
 */
export function delaisParPersonne(demandes = [], now = Date.now(), { depuis = 0, seuilH = DELAI_ALERTE_VALIDATION_H, nommer = null } = {}) {
  const m = new Map();
  const ajouter = (nom, ms, fin, retard) => {
    if (!nom) return;
    const p = m.get(nom) || { nom, nb: 0, total: 0, max: 0, enRetard: 0, attente: 0, attenteMax: 0 };
    if (fin != null) {
      if (fin < depuis) return;
      p.nb += 1; p.total += ms; p.max = Math.max(p.max, ms); if (retard) p.enRetard += 1;
    } else {
      p.attente += 1; p.attenteMax = Math.max(p.attenteMax, ms);
    }
    m.set(nom, p);
  };
  for (const d of demandes) {
    if (!d || d.entrainement) continue;
    const { etapes, paiement } = delaisCircuit(d, now, seuilH, nommer);
    for (const e of etapes) {
      if (e.ms == null) continue;
      if (e.etat === "fait") ajouter(e.par, e.ms, e.fin, e.retard);
      else if (e.etat === "encours" && !d.infos?.attente) ajouter(e.qui, e.ms, null, e.retard);
    }
    if (paiement) paiement.fin ? ajouter(paiement.par || paiement.qui, paiement.ms, paiement.fin, paiement.retard) : ajouter(paiement.qui, paiement.ms, null, paiement.retard);
  }
  return [...m.values()].map((p) => ({ ...p, moyenne: p.nb ? Math.round(p.total / p.nb) : 0 }))
    .sort((a, b) => b.attenteMax - a.attenteMax || b.moyenne - a.moyenne);
}

/** Demande d'achat de la Maintenance : temps passé à chaque visa (version en cours) */
export function delaisVisasPdr(d, niveaux = [], now = Date.now(), seuilH = DELAI_ALERTE_VALIDATION_H) {
  const version = d?.version || 1;
  let depart = msDe(d?.soumiseLe || d?.creeLe);
  // Dernière soumission (« Soumise », « Version 2 soumise » après une correction)
  for (const h of d?.histo || []) if (/soumise/i.test(String(h?.action || ""))) depart = Math.max(depart, msDe(h.at));
  const visas = (d?.visas || []).filter((v) => (v.version || 1) === version);
  let prec = depart;
  const res = {};
  for (const n of niveaux) {
    const v = visas.find((x) => x.etape === n && x.decision === "valider");
    const r = !v ? visas.find((x) => x.etape === n && x.decision !== "valider") : null;
    const courant = d?.statut === "a_valider" && d?.etape === n;
    const fin = msDe((v || r)?.at) || null;
    if (!v && !r && !courant) { res[n] = null; continue; }
    const ms = Math.max(0, (fin || now) - prec);
    res[n] = { arrivee: prec, fin, ms, enCours: !fin, retard: ms >= seuilH * H };
    if (fin) prec = fin;
  }
  return res;
}
