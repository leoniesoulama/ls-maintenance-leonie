// =============================================================
// Bons d'intervention (Mme SOULAMA, 22/12/2026) : « Chaque panne doit générer un bon d'intervention qui est attribué au
// superviseur ; le superviseur donne le temps que le maintenancier doit mettre sur la panne et choisit le maintenancier.
// Une alerte est envoyée au maintenancier qui doit cocher « Avoir reçu » : le temps commence alors à s'écouler et une
// validation part au maintenancier, à Loïc, à moi et au responsable de site. Au bout de 2 heures sans attribution par le
// responsable de la maintenance : Loïc ; encore 2 heures sans réponse : la Maintenance du site et tous les superviseurs
// du site. »
// Logique pure : états, contrôles, escalade, messages. Le serveur : functions/bons-intervention.js.
// =============================================================

import { tousExternes } from "./intervenants-externes.js";
export const DELAI_ESCALADE_MS = 2 * 3600000; // 2 heures par niveau
export const DELAI_RAPPEL_RECU_MS = 3600000; // attribué, « Avoir reçu » pas coché depuis 1 heure : rappel
export const DUREE_MIN = 15;
export const DUREE_MAX = 7 * 24 * 60;

/** Temps prévu proposé au superviseur (minutes) */
export const DUREES_PROPOSEES = [
  [30, "30 minutes"], [60, "1 heure"], [90, "1 h 30"], [120, "2 heures"], [180, "3 heures"], [240, "4 heures"],
  [360, "6 heures"], [480, "8 heures (une journée de travail)"], [720, "12 heures"], [1440, "24 heures"], [2880, "2 jours"], [4320, "3 jours"],
];

export const STATUTS_BON = {
  a_attribuer: { nom: "À attribuer", couleur: "bg-amber-100 text-amber-800" },
  attribue: { nom: "Attend « Avoir reçu »", couleur: "bg-ls-blue-100 text-ls-blue-800" },
  en_cours: { nom: "En cours", couleur: "bg-emerald-100 text-emerald-800" },
  termine: { nom: "Terminé", couleur: "bg-slate-100 text-slate-600" },
  annule: { nom: "Annulé", couleur: "bg-slate-100 text-slate-500" },
};
export const NIVEAUX_ESCALADE = {
  0: "Superviseur de maintenance",
  1: "Loïc (2 h sans attribution)",
  2: "Maintenance et superviseurs du site (4 h sans attribution)",
};

const cle = (n) => String(n || "").split(" (")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
export const memeNom = (a, b) => !!cle(a) && cle(a) === cle(b);
export const nomSeul = (n) => String(n || "").split(" (")[0].trim();

export function dureeLisible(min) {
  const m = Math.round(Number(min) || 0);
  if (m <= 0) return "—";
  if (m < 60) return `${m} min`;
  const j = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60); const r = m % 60;
  return [j ? `${j} j` : "", h ? `${h} h` : "", r ? `${String(r).padStart(j || h ? 2 : 1, "0")} min` : ""].filter(Boolean).join(" ");
}
export const heure = (ms) => new Date(ms).toISOString().slice(11, 16).replace(":", " h ");
export const dateHeure = (ms) => `${new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/")} à ${heure(ms)}`;

/** Numéro du bon : celui du ticket de la panne (BI-PAN-2026-12-0042), sinon celui de l'ordre de travail */
export const numeroBon = (e = {}) => `BI-${e.ticket_numero || e.ot_numero || String(e.id || "").slice(0, 8)}`;

export function nouveauBon(id, e, at = Date.now()) {
  return {
    id, entreeId: id, num: numeroBon({ ...e, id }), camion: e.camion || "", site: e.site || "", description: String(e.description || "").slice(0, 300),
    ticket: e.ticket_numero || e.ot_numero || "", creeLe: at, statut: "a_attribuer", niveau: 0, escalades: [{ niveau: 0, at }],
    proposes: (Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean),
    attribution: null, recu: null, finPrevue: null, rappels: {}, fin: null,
    histo: [{ at, texte: "Bon créé à la déclaration de la panne : à attribuer par le superviseur de maintenance" }],
  };
}


export function nettoyerMaintenanciers(liste) {
  const vus = new Set(); const out = [];
  for (const n of Array.isArray(liste) ? liste : []) {
    const s = nomSeul(n).replace(/\s+/g, " ").slice(0, 120);
    if (s && !vus.has(cle(s))) { vus.add(cle(s)); out.push(s); }
  }
  return out.slice(0, 10);
}
export function controlerAttribution({ maintenanciers, dureeMin }) {
  if (!nettoyerMaintenanciers(maintenanciers).length) return "Choisissez au moins un maintenancier.";
  const d = Number(dureeMin);
  if (!Number.isFinite(d) || d <= 0) return "Indiquez le temps que le maintenancier doit mettre sur la panne.";
  if (d < DUREE_MIN) return `Le temps prévu doit être d'au moins ${DUREE_MIN} minutes.`;
  if (d > DUREE_MAX) return "Le temps prévu ne peut pas dépasser 7 jours.";
  return "";
}

/**
 * Attribution (ou nouvelle attribution) par le superviseur : maintenanciers + temps prévu. Mêmes maintenanciers et bon
 * déjà « reçu » : seul le temps change (la fin prévue est recalculée depuis « Avoir reçu ») ; sinon le bon repart à
 * « Attend « Avoir reçu » ».
 */
export function appliquerAttribution(b, { par, parUid = null, maintenanciers, dureeMin, at = Date.now() }) {
  const noms = nettoyerMaintenanciers(maintenanciers);
  const d = Math.round(Number(dureeMin));
  const memes = b.attribution && noms.length === b.attribution.maintenanciers.length && noms.every((n) => b.attribution.maintenanciers.some((m) => memeNom(m, n)));
  const garderRecu = b.statut === "en_cours" && memes;
  const attribution = { par: nomSeul(par), parUid, at, maintenanciers: noms, dureeMin: d };
  // Prestataires extérieurs seulement (28/12/2026) : personne ne peut toucher « Avoir reçu », le temps commence tout de suite
  if (!garderRecu && tousExternes(noms)) {
    return {
      ...b, attribution, statut: "en_cours", recu: { par: nomSeul(par), uid: parUid, at, externe: true }, finPrevue: at + d * 60000,
      rappels: {}, histo: [...(b.histo || []), { at, par: nomSeul(par), texte: `Attribué à ${noms.join(", ")} (intervenant externe) · temps prévu ${dureeLisible(d)}, il commence tout de suite` }],
    };
  }
  const texte = b.attribution
    ? (garderRecu ? `Temps prévu changé : ${dureeLisible(b.attribution.dureeMin)} → ${dureeLisible(d)}` : `Nouvelle attribution : ${noms.join(", ")} · ${dureeLisible(d)}`)
    : `Attribué à ${noms.join(", ")} · temps prévu ${dureeLisible(d)}`;
  return {
    ...b, attribution, statut: garderRecu ? "en_cours" : "attribue",
    recu: garderRecu ? b.recu : null, finPrevue: garderRecu ? b.recu.at + d * 60000 : null,
    rappels: garderRecu ? { ...b.rappels, depasse: null } : {},
    histo: [...(b.histo || []), { at, par: nomSeul(par), texte }],
  };
}

/** Peut cocher « Avoir reçu » : un maintenancier du bon (la Direction et le support pour lui, en secours) */
export function peutRecevoir(b, u) {
  if (!b || b.statut !== "attribue" || !b.attribution) return false;
  if (u?.support || u?.roleCaisse === "DG") return true;
  return b.attribution.maintenanciers.some((n) => memeNom(n, u?.nom));
}
export function appliquerRecu(b, { par, uid = null, at = Date.now() }) {
  if (b.statut !== "attribue") throw new Error(b.statut === "en_cours" ? "« Avoir reçu » est déjà coché pour ce bon." : "Ce bon n'attend pas de « Avoir reçu ».");
  const finPrevue = at + b.attribution.dureeMin * 60000;
  return { ...b, statut: "en_cours", recu: { par: nomSeul(par), uid, at }, finPrevue,
    histo: [...(b.histo || []), { at, par: nomSeul(par), texte: `« Avoir reçu » coché : le temps commence, fin prévue le ${dateHeure(finPrevue)}` }] };
}
/** Panne fermée : temps réel et dépassement */
export function terminerBon(b, { at = Date.now(), par = "" } = {}) {
  if (["termine", "annule"].includes(b.statut)) return b;
  const debut = b.recu?.at || b.attribution?.at || b.creeLe;
  const reelMin = Math.max(0, Math.round((at - debut) / 60000));
  const depasseMin = b.finPrevue ? Math.max(0, Math.round((at - b.finPrevue) / 60000)) : 0;
  return { ...b, statut: "termine", fin: { at, par: nomSeul(par), reelMin, depasseMin, sansRecu: !b.recu },
    histo: [...(b.histo || []), { at, par: nomSeul(par), texte: `Panne fermée : ${dureeLisible(reelMin)}${b.finPrevue ? (depasseMin ? `, ${dureeLisible(depasseMin)} de plus que prévu` : ", dans le temps prévu") : ""}` }] };
}

/** Niveau d'alerte dû maintenant (bon encore à attribuer) : 1 = Loïc à 2 h, 2 = site à 4 h ; null si rien de nouveau */
export function escaladeDue(b, now = Date.now()) {
  if (!b || b.statut !== "a_attribuer") return null;
  const n = Math.min(2, Math.floor((now - b.creeLe) / DELAI_ESCALADE_MS));
  return n > (b.niveau || 0) ? n : null;
}
export function appliquerEscalade(b, niveau, at = Date.now()) {
  return { ...b, niveau, escalades: [...(b.escalades || []), { niveau, at }],
    histo: [...(b.histo || []), { at, texte: niveau === 1 ? "2 heures sans attribution : alerte à Loïc" : "4 heures sans attribution : alerte à la Maintenance et aux superviseurs du site" }] };
}
export const rappelRecuDu = (b, now = Date.now()) => b?.statut === "attribue" && !b.rappels?.nonRecu && now - (b.attribution?.at || now) >= DELAI_RAPPEL_RECU_MS;
export const depassementDu = (b, now = Date.now()) => b?.statut === "en_cours" && !!b.finPrevue && now > b.finPrevue && !b.rappels?.depasse;

/** Où en est le bon, pour l'affichage */
export function etatBon(b, now = Date.now()) {
  if (!b) return null;
  const s = STATUTS_BON[b.statut] || STATUTS_BON.a_attribuer;
  if (b.statut === "a_attribuer") return { ...s, texte: `À attribuer depuis ${dureeLisible((now - b.creeLe) / 60000)}`, alerte: (b.niveau || 0) > 0 };
  if (b.statut === "attribue") return { ...s, texte: `Attribué il y a ${dureeLisible((now - b.attribution.at) / 60000)} · ${dureeLisible(b.attribution.dureeMin)} prévus`, alerte: rappelRecuDu(b, now) || !!b.rappels?.nonRecu };
  if (b.statut === "en_cours") {
    const reste = b.finPrevue - now;
    return reste >= 0
      ? { ...s, texte: `Reste ${dureeLisible(reste / 60000)} · fin prévue ${heure(b.finPrevue)}`, reste }
      : { ...s, nom: "En retard", couleur: "bg-red-100 text-red-700", texte: `Dépassé de ${dureeLisible(-reste / 60000)} (fin prévue ${heure(b.finPrevue)})`, reste, alerte: true };
  }
  if (b.statut === "termine") return { ...s, texte: b.fin ? `En ${dureeLisible(b.fin.reelMin)}${b.fin.depasseMin ? ` · ${dureeLisible(b.fin.depasseMin)} de retard` : ""}` : "" };
  return { ...s, texte: "" };
}
/** Résumé recopié dans la panne (entries.bon_intervention) pour l'afficher partout sans autre lecture */
export const resumeBon = (b) => ({ num: b.num, statut: b.statut, niveau: b.niveau || 0, creeLe: b.creeLe ?? null, dureeMin: b.attribution?.dureeMin ?? null, par: b.attribution?.par || "",
  recuPar: b.recu?.par || "", reelMin: b.fin?.reelMin ?? null, depasseMin: b.fin?.depasseMin ?? null,
  maintenanciers: b.attribution?.maintenanciers || [], attribueLe: b.attribution?.at ?? null, recuLe: b.recu?.at ?? null, finPrevue: b.finPrevue ?? null });

/** Catégorie de liste (onglets de l'écran) */
export function categorieBon(b, now = Date.now()) {
  if (b.statut === "a_attribuer") return "a_attribuer";
  if (b.statut === "attribue") return "attribue";
  if (b.statut === "en_cours") return b.finPrevue && now > b.finPrevue ? "retard" : "en_cours";
  return "termine";
}
export function trierBons(bons, now = Date.now()) {
  const rang = { a_attribuer: 0, retard: 1, attribue: 2, en_cours: 3, termine: 4 };
  return [...bons].sort((a, b) => rang[categorieBon(a, now)] - rang[categorieBon(b, now)]
    || (categorieBon(a, now) === "termine" ? (b.fin?.at || 0) - (a.fin?.at || 0) : a.creeLe - b.creeLe));
}

// ---------------------------------------------------------------- Messages
const tete = (b) => [b.camion, b.site].filter(Boolean).join(" · ");
export const messageACreer = (b) => ({ titre: `🛠️ Bon d'intervention à attribuer : ${b.camion || "engin"}`,
  corps: `${b.num} · ${b.site || ""} · ${b.description || ""}`.slice(0, 180) + " — Choisissez le maintenancier et le temps prévu.", tag: `bon-${b.entreeId}-0` });
export const messageEscalade = (b, niveau) => ({
  titre: niveau === 1 ? `⏰ Bon non attribué depuis 2 h : ${b.camion || "engin"}` : `🚨 URGENT — Bon non attribué depuis 4 h : ${b.camion || "engin"}`,
  corps: `${b.num} · ${tete(b)} · ${b.description || ""}`.slice(0, 160) + (niveau === 1 ? " — Le superviseur n'a pas attribué : à vous d'attribuer le bon." : " — Ni le superviseur ni Loïc n'ont attribué : la Maintenance du site doit le prendre en charge."),
  tag: `bon-${b.entreeId}-${niveau}` });
export const messageAttribution = (b) => ({ titre: `🚨 URGENT — Bon d'intervention : ${b.camion || "engin"}`,
  corps: `${b.num} · ${b.site || ""} · temps prévu ${dureeLisible(b.attribution.dureeMin)} · par ${b.attribution.par} — Touchez « Avoir reçu » pour démarrer.`.slice(0, 200),
  tag: `bon-${b.entreeId}-attribution` });
export const messageRecu = (b) => ({ titre: `✅ Intervention démarrée : ${b.camion || "engin"}`,
  corps: `${b.num} · ${b.site || ""} · ${b.recu.par} a reçu le bon à ${heure(b.recu.at)} · ${dureeLisible(b.attribution.dureeMin)} prévus, fin prévue ${heure(b.finPrevue)}`.slice(0, 200),
  tag: `bon-${b.entreeId}-recu` });
export const messageRappelRecu = (b) => ({ titre: `⏰ Bon pas encore reçu : ${b.camion || "engin"}`,
  corps: `${b.num} · attribué à ${b.attribution.maintenanciers.join(", ")} il y a plus d'une heure : « Avoir reçu » n'est pas coché.`.slice(0, 200), tag: `bon-${b.entreeId}-rappel` });
export const messageDepassement = (b) => ({ titre: `🔴 Temps dépassé : ${b.camion || "engin"}`,
  corps: `${b.num} · ${b.site || ""} · ${b.attribution.maintenanciers.join(", ")} · ${dureeLisible(b.attribution.dureeMin)} prévus, fin prévue ${heure(b.finPrevue)} : la panne n'est pas fermée.`.slice(0, 200),
  tag: `bon-${b.entreeId}-depasse` });

/** Bon reconstitué à partir du résumé gardé dans la panne (affichage partout, sans autre lecture) */
export function bonDuResume(r) {
  if (!r?.statut) return null;
  return { num: r.num, statut: r.statut, niveau: r.niveau || 0, creeLe: r.creeLe || Date.now(),
    attribution: r.attribueLe ? { at: r.attribueLe, dureeMin: r.dureeMin, maintenanciers: r.maintenanciers || [], par: r.par || "" } : null,
    recu: r.recuLe ? { at: r.recuLe, par: r.recuPar || "" } : null, finPrevue: r.finPrevue || null, rappels: {},
    fin: r.reelMin != null ? { reelMin: r.reelMin, depasseMin: r.depasseMin || 0 } : null };
}
