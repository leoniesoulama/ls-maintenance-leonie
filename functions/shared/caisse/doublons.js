// Une personne, une demande (Mme SOULAMA, 25/12/2026) : un chauffeur, un opérateur ou toute autre personne ne peut pas
// avoir deux fois la même demande pour le même jour (ration, plat, transport, frais de route, transport / ration du
// personnel administratif), sauf service de jour et service de nuit. Une avance ou un prêt encore en cours ne se redemande
// pas. Quand la personne refait la demande, on lui dit où en est la première (chez qui, ou en attente du paiement) et
// qu'elle sera exécutée très bientôt, pour qu'elle ne la refasse pas.
import { formatDate, norm } from "./outils.js";
import { sensDe } from "./groupe.js";

export const TYPES_UNE_FOIS_PAR_JOUR = ["ration", "repas", "transport", "route", "transport_admin"];
export const TYPES_UNE_EN_COURS = ["avance", "pret"];
const NOMS_TYPE = {
  ration: "ration", repas: "repas", transport: "transport", route: "frais de route",
  transport_admin: "transport / ration", avance: "avance sur salaire", pret: "prêt",
};
// Niveau des étapes du circuit, en mots simples
const NIVEAUX = {
  N1: "responsable des opérations", RH: "RH", RAF: "Direction financière", SOULAMA: "Direction",
  "Resp. opérations": "responsable des opérations", "Resp. maintenance": "responsable Maintenance",
};

/** Clé d'une personne : les mots du nom, sans accent ni majuscule, dans n'importe quel ordre */
export const clePersonne = (nom) => norm(nom).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");
const service = (s) => (s === "nuit" ? "nuit" : "jour");

/** Personnes d'une demande (ou d'une rotation préparée) : [{ type, cle, nom, date, sens, sous, service }] */
export function occurrences(d) {
  const t = d?.type;
  if (!TYPES_UNE_FOIS_PAR_JOUR.includes(t) && !TYPES_UNE_EN_COURS.includes(t)) return [];
  const groupe = Array.isArray(d.groupe) ? d.groupe.filter((p) => p?.nom) : [];
  if (groupe.length) {
    return groupe.map((p) => ({ type: t, cle: clePersonne(p.nom), nom: String(p.nom).trim(), date: d.date || "",
      sens: t === "transport" && sensDe(p.sens) ? p.sens : "", sous: "", service: service(p.service) })).filter((o) => o.cle);
  }
  return (Array.isArray(d.lignes) ? d.lignes : []).filter((l) => l?.benef).map((l) => ({
    type: t, cle: clePersonne(l.benef), nom: String(l.benef).trim(), date: l.date || d.date || "", sens: "",
    sous: t === "transport_admin" ? String(l.nature || "") : "", service: service(l.service),
  })).filter((o) => o.cle);
}

/**
 * Occurrences d'une demande déjà faite, sans les dates impossibles (28/12/2026) : une ligne datée plus d'un jour après le
 * jour où la demande a été faite est une faute de frappe (ex. « 28/12 » au lieu du 28/11, demande du 01/12) ; elle ne doit
 * pas bloquer la vraie demande de ce jour-là. Les rotations préparées (à l'avance) gardent toutes leurs dates.
 */
export function occurrencesPlausibles(d) {
  const occ = occurrences(d);
  if (!d || d.preparee || TYPES_UNE_EN_COURS.includes(d.type)) return occ;
  const cree = jour(d.createdAt) || (/^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? d.date : "");
  if (!cree) return occ;
  const limite = new Date(Date.parse(`${cree}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return occ.filter((o) => !o.date || o.date <= limite);
}

/** Deux occurrences sont-elles « la même demande » ? */
export function memeDemande(a, b) {
  if (!a || !b || a.type !== b.type || !a.cle || a.cle !== b.cle) return false;
  if (TYPES_UNE_EN_COURS.includes(a.type)) return true;
  if (!a.date || a.date !== b.date) return false;
  if (a.sous !== b.sous) return false;
  // Ancienne demande sans sens : comptée comme la même
  if (a.sens && b.sens && a.sens !== b.sens) return false;
  return a.service === b.service;
}

/** Une demande compte-t-elle encore ? (ni refusée, ni annulée, ni d'entraînement ; avance / prêt : seulement en cours) */
export function compte(d) {
  if (!d || d.entrainement || ["refuse", "annule", "annulee", "erreur", "expiree"].includes(d.statut)) return false;
  if (TYPES_UNE_EN_COURS.includes(d.type)) return !d.paiement;
  return true;
}

const jour = (at) => { const n = Number(at); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString().slice(0, 10) : ""; };
const fr = (iso) => (iso ? formatDate(iso) : "");

/** « chez TRAORE IBRAHIMA (responsable des opérations) », « à la Direction (M. ou Mme SOULAMA) »… */
export function chezQui(e, nommer = null) {
  if (!e) return "";
  const qui = String((nommer ? nommer(e) : "") || e.nom || "").trim();
  const niveau = NIVEAUX[e.niveau] || (e.finale ? "Direction" : "") || e.niveau || e.label || "";
  if (e.finale || niveau === "Direction") return `à la Direction${qui && qui !== niveau ? ` (${qui})` : ""}`;
  if (qui && niveau && qui !== niveau) return `chez ${qui} (${niveau})`;
  if (niveau === "Direction financière") return "à la Direction financière";
  return `chez ${qui || niveau || "le valideur suivant"}`;
}

/** Où en est la demande, en une phrase */
export function ouEnEst(d, nommer = null) {
  if (!d) return "";
  if (d.preparee) return `préparée à l'avance${d.entree ? `, elle entrera dans la Caisse le ${fr(d.entree)}` : ""}${d.aValider ? " (validations du superviseur à terminer)" : ""}`;
  if (d.paiement) return `déjà payée${jour(d.paiement.at) ? ` le ${fr(jour(d.paiement.at))}` : ""}`;
  if (d.statut === "attente") return `en attente de validation ${chezQui(d.circuit?.[d.etape], nommer)}`;
  if (Array.isArray(d.acomptes) && d.acomptes.length) return "payée en partie : le reste sera payé très bientôt par la caisse";
  if (d.statut === "valide") return "validée : elle attend seulement le paiement par la caisse";
  return "en cours de traitement";
}

/**
 * Doublons des personnes de `v` : dans la demande elle-même, puis dans les autres demandes (et rotations préparées).
 * `id` / `num` : la demande elle-même quand on la modifie. Renvoie [{ nom, type, date, sens, num, ou, interne }].
 */
export function doublonsPersonnes(v, autres = [], { id = "", num = "", nommer = null } = {}) {
  const occ = occurrences(v);
  if (!occ.length) return [];
  const out = [];
  const vus = new Set();
  const ajouter = (o, x) => { const k = `${o.cle}|${o.date}|${o.sens}|${o.service}|${x.num || x.interne}`; if (!vus.has(k)) { vus.add(k); out.push(x); } };
  occ.forEach((o, i) => {
    for (let j = 0; j < i; j++) if (memeDemande(o, occ[j])) ajouter(o, { nom: o.nom, type: o.type, date: o.date, sens: o.sens, service: o.service, interne: true });
  });
  for (const d of autres || []) {
    if (!compte(d) || (id && d.id === id) || (num && d.num === num)) continue;
    const leurs = occurrencesPlausibles(d);
    for (const o of occ) {
      if (leurs.some((x) => memeDemande(o, x))) ajouter(o, { nom: o.nom, type: o.type, date: o.date, sens: o.sens, service: o.service, num: d.num || (d.preparee ? "rotation préparée" : "une autre demande"), ou: ouEnEst(d, nommer) });
    }
  }
  return out;
}

/** Message pour la personne (ou le superviseur) qui refait la demande */
export function texteDoublons(liste = []) {
  if (!liste.length) return "";
  const phrases = liste.slice(0, 8).map((x) => {
    const quoi = `${NOMS_TYPE[x.type] || "demande"}${x.sens ? ` (${sensDe(x.sens)?.court || x.sens})` : ""}${x.service === "nuit" ? " de nuit" : ""}`;
    const quand = x.date && !TYPES_UNE_EN_COURS.includes(x.type) ? ` pour le ${fr(x.date)}` : "";
    if (x.interne) return `${x.nom} figure deux fois dans cette demande${quand} (${quoi}).`;
    return `${x.nom} a déjà une demande de ${quoi}${quand} : ${x.num}, ${x.ou}.`;
  });
  const plus = liste.length > 8 ? ` Et ${liste.length - 8} autre(s).` : "";
  const enCours = liste.some((x) => !x.interne);
  return `Demande déjà faite. ${phrases.join(" ")}${plus}${enCours ? " Elle sera exécutée très bientôt : inutile de refaire la même demande." : ""} Une seule demande par personne et par jour, sauf service de jour et service de nuit.`;
}

/** Plus petite date des personnes de la demande (pour lire les demandes à comparer) */
export function premiereDate(v) {
  const ds = occurrences(v).map((o) => o.date).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
  return ds[0] || (/^\d{4}-\d{2}-\d{2}$/.test(String(v?.date || "")) ? v.date : "");
}
