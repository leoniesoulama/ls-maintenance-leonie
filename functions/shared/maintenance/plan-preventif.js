// =============================================================
// Plan complet de maintenance préventive, engin par engin (v575). Source : « Plan_maintenance_preventive_LS.xlsx »
// du 22/12/2026, envoyé par Mme SOULAMA le 23/12/2026 (choix : « Plan complet par engin »). Données reprises par
// outils/plan-preventif/construire.py dans plan-preventif.json (rien n'est réécrit à la main).
//
// Chaque engin reçoit le ou les plans qui le concernent : bennes 12 roues, tracteurs (= plan des bennes sans la benne
// + points propres aux tracteurs), remorques et citernes (points communs + ceux de son type), engins (selon la
// machine), pick-up, motos. Chaque point du plan (organe, ce qu'il faut faire, quand, qui, produit) a une ou plusieurs
// actions, chacune avec son échéance : kilomètres, heures et / ou durée ; la plus proche décide (règle d'or du
// fichier : l'intervalle écrit est un maximum).
// Les contrôles de tous les jours ou de toutes les semaines (« routine ») sont affichés, pas suivis : ils sont sur la
// check-list du chauffeur et le contrôle avant départ. Les autres se suivent : la Maintenance note « fait » (date,
// compteur), l'application calcule la prochaine fois d'après le compteur du jour et le kilométrage journalier moyen.
// La vidange suit aussi les saisies « vidange » de la Maintenance.
// Aucune dépendance Firebase.
// =============================================================
import DONNEES from "./plan-preventif.json" with { type: "json" };
import { intervalleVidange } from "./vidanges-plan.js";

export { DONNEES as DONNEES_PLAN };
export const JOUR = 86400000;
export const STATUTS_ACTION = {
  retard: { nom: "En retard", ordre: 0 },
  semaine: { nom: "Cette semaine", ordre: 1 },
  mois: { nom: "Dans le mois", ordre: 2 },
  a_noter: { nom: "Jamais noté", ordre: 3 },
  a_completer: { nom: "À compléter", ordre: 4 },
  a_jour: { nom: "À jour", ordre: 5 },
  condition: { nom: "Selon besoin", ordre: 6 },
  routine: { nom: "Routine", ordre: 7 },
};
/** Statuts d'une action suivie qui demandent du travail */
export const STATUTS_A_FAIRE = ["retard", "semaine", "mois", "a_noter"];
export const TITRES_PLANS = {
  BENNES: "Camion (plan des bennes 12 roues)", TRACTEURS: "Tracteur (points propres)", REMORQUES: "Remorque / citerne",
  ENGINS: "Engin", PICKUP: "Pick-up", MOTOS: "Moto",
};
export const TYPES_REMORQUE = {
  semi_benne: "Semi-benne", citerne_huile: "Citerne à huile de palme", citerne_carburant: "Citerne à carburant", porte_char: "Porte-char", plateau: "Plateau",
};
const SYSTEME_BENNE = "BENNE ET HYDRAULIQUE";

const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fr = (d) => String(d || "").split("-").reverse().join("/");
const nombre = (n) => Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ");
const isoDe = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Action de vidange de chaque plan (le point « Huile moteur + filtre ») */
export const IDS_VIDANGE = new Set(Object.values(DONNEES.plans).flatMap((p) => p.points.filter((x) => x.vidange).flatMap((x) => x.actions.map((a) => a.id))));

/** Ligne du fichier (onglet PARC) qui correspond à un engin du registre, par sa plaque ou un de ses alias */
export function ficheDuPlan(engin = {}) {
  const cles = new Set([engin.id, ...(engin.alias || [])].map(cle).filter(Boolean));
  return DONNEES.engins.find((e) => e.cles.some((k) => cles.has(k))) || null;
}

/** Machine d'un engin de chantier, pour la colonne « Machines concernées » */
export function machineDe(engin = {}, fiche = null) {
  if (fiche?.machine) return fiche.machine;
  const m = String(engin.marque || "").toLowerCase();
  if (/pc ?300/.test(m)) return "PC300";
  if (/\bd7\b/.test(m)) return "D7";
  if (/140|niveleuse/.test(m)) return "140 GC";
  if (/compacteur|\bcs\b/.test(m)) return "CS";
  if (/pelle|330|333/.test(m)) return "Pelles";
  return null;
}
function concerneMachine(machines, machine) {
  if (!machines || /^tous$/i.test(machines)) return true;
  if (!machine) return true;
  const l = machines.toLowerCase();
  if (machine === "PC300") return l.includes("pc300") || l.includes("pelle");
  if (machine === "Pelles") return l.includes("pelle");
  if (machine === "D7") return l.includes("d7") || l.includes("bull");
  if (machine === "140 GC") return l.includes("140") || l.includes("niveleuse");
  if (machine === "CS") return /\bcs\b/.test(l) || l.includes("compacteur");
  return true;
}
function remorqueDe(engin, fiche) {
  if (fiche?.remorque) return fiche.remorque;
  const m = `${engin.marque || ""} ${engin.famille || ""}`.toLowerCase();
  if (m.includes("carburant")) return "citerne_carburant";
  if (m.includes("citerne") || m.includes("huile")) return "citerne_huile";
  if (m.includes("plateau")) return "plateau";
  if (m.includes("porte-char") || m.includes("porte char")) return "porte_char";
  return "semi_benne";
}

/** Plans qui s'appliquent à un engin : ceux du fichier, sinon d'après la famille du registre */
export function plansDeLEngin(engin = {}, fiche = ficheDuPlan(engin)) {
  if (fiche?.plans?.length) return { plans: fiche.plans, sansBenne: !!fiche.sansBenne, remorque: fiche.plans.includes("REMORQUES") ? remorqueDe(engin, fiche) : null };
  const f = engin.famille;
  if (f === "BENNES") return { plans: ["BENNES"], sansBenne: false, remorque: null };
  if (f === "CHANTIER") return { plans: ["ENGINS"], sansBenne: false, remorque: null };
  if (f === "VL") return { plans: ["PICKUP"], sansBenne: false, remorque: null };
  if (f === "MOTOS") return { plans: ["MOTOS"], sansBenne: false, remorque: null };
  if (f === "ATTELAGES") return { plans: ["REMORQUES"], sansBenne: false, remorque: remorqueDe(engin, null) };
  if (f === "TRACTEURS") return { plans: ["TRACTEURS"], sansBenne: true, remorque: null };
  if (f === "CITERNES" && /carburant/i.test(engin.marque || "")) return { plans: ["BENNES", "REMORQUES"], sansBenne: true, remorque: "citerne_carburant" };
  if (["SEMI-REMORQUES", "CITERNES", "PLATEAUX", "PORTE-CHAR"].includes(f)) return { plans: ["TRACTEURS", "REMORQUES"], sansBenne: true, remorque: remorqueDe(engin, null) };
  return { plans: ["BENNES"], sansBenne: false, remorque: null };
}

/**
 * Plan complet d'un engin : sections (une par plan), systèmes, points, actions ; intervalle de vidange.
 * Un tracteur prend le plan des bennes sans la benne, puis ses points propres (« Pour tout le reste, appliquer l'onglet
 * BENNES 8x4 sans la partie benne »).
 */
export function planDeLEngin(engin = {}) {
  const fiche = ficheDuPlan(engin);
  const { plans, sansBenne, remorque } = plansDeLEngin(engin, fiche);
  const unite = engin.compteur === "h" ? "h" : engin.compteur === "km" ? "km" : null;
  const vidange = unite ? intervalleVidange(engin) : null;
  const machine = plans.includes("ENGINS") ? machineDe(engin, fiche) : null;
  const ordre = [];
  if (plans.includes("BENNES") || plans.includes("TRACTEURS")) ordre.push("BENNES");
  for (const k of ["TRACTEURS", "ENGINS", "PICKUP", "MOTOS", "REMORQUES"]) if (plans.includes(k)) ordre.push(k);
  const sections = ordre.map((k) => {
    const pl = DONNEES.plans[k];
    let points = pl.points;
    if (k === "BENNES" && (sansBenne || plans.includes("TRACTEURS"))) points = points.filter((p) => p.sys !== SYSTEME_BENNE);
    if (k === "ENGINS") points = points.filter((p) => concerneMachine(p.machines, machine));
    if (k === "REMORQUES") points = points.filter((p) => !p.type || p.type === remorque);
    const systemes = [];
    for (const p of points) {
      let s = systemes.find((x) => x.sys === p.sys);
      if (!s) { s = { sys: p.sys, points: [] }; systemes.push(s); }
      s.points.push(p);
    }
    const titre = k === "BENNES" && plans.includes("TRACTEURS") ? "Camion (plan des bennes, sans la benne)"
      : k === "REMORQUES" ? `Remorque · ${TYPES_REMORQUE[remorque] || "semi-remorque"}` : k === "ENGINS" && machine ? `Engin · ${machine}` : TITRES_PLANS[k];
    return { k, titre, intro: pl.intro?.[1] || "", systemes };
  });
  const marque = plans.includes("TRACTEURS") ? DONNEES.plans.TRACTEURS.marques.find((m) => fiche?.marque === m.modele || m.plaques.some((p) => [engin.id, ...(engin.alias || [])].map(cle).includes(p))) : null;
  return { engin, fiche, plans, remorque, machine, unite, vidange, sections, marque: marque || null };
}

/** Toutes les actions d'un plan, à plat, avec leur point */
export function actionsDuPlan(plan) {
  return plan.sections.flatMap((s) => s.systemes.flatMap((y) => y.points.flatMap((p) => p.actions.map((a) => ({ ...a, point: p, section: s.k })))));
}

/** Échéance d'une action pour cet engin : kilomètres ou heures (si l'engin a ce compteur), durée */
export function intervalleAction(a, plan) {
  if (a.routine) return null;
  const vid = plan.vidange;
  const estVidange = IDS_VIDANGE.has(a.id);
  if (estVidange || a.avecVidange) {
    if (!vid) return a.jours ? { jours: a.jours } : null;
    return { [vid.unite]: vid.intervalle, ...(estVidange && (vid.jours || a.jours) ? { jours: vid.jours || a.jours } : {}) };
  }
  const iv = {};
  if (a.km && plan.unite === "km") iv.km = a.km;
  if (a.h && plan.unite === "h") iv.h = a.h;
  if (a.jours) iv.jours = a.jours;
  return Object.keys(iv).length ? iv : null;
}

/**
 * État d'une action.
 * @param fait      dernier « fait » noté { date, ms, compteur, par }
 * @param vidanges  saisies « vidange » de l'engin [{ ms, valeur }]
 * @param compteur  dernier relevé { valeur, ms, date }
 * @param moyenne   km ou h par jour (30 derniers jours) ou null
 */
export function etatAction(a, plan, { fait = null, vidanges = [], compteur = null, moyenne = null, maintenant = Date.now() } = {}) {
  if (a.routine) return { statut: "routine" };
  if (a.unique) return { statut: "condition", detail: a.unique };
  const iv = intervalleAction(a, plan);
  if (!iv) return { statut: "condition", detail: a.condition || (a.km || a.h ? "Selon le compteur du tracteur" : "Selon besoin") };
  // Dernière fois : « fait » noté, ou pour la vidange (et ce qui se fait avec elle) la dernière saisie « vidange »
  let dernier = fait ? { ms: fait.ms || Date.parse(`${fait.date}T12:00:00Z`), valeur: Number.isFinite(Number(fait.compteur)) && fait.compteur !== null && fait.compteur !== "" ? Number(fait.compteur) : null, par: fait.par || "", source: "plan" } : null;
  if (IDS_VIDANGE.has(a.id) || a.avecVidange) {
    const v = vidanges.filter((x) => x.ms).sort((x, y) => y.ms - x.ms)[0];
    if (v && (!dernier || v.ms > dernier.ms)) dernier = { ms: v.ms, valeur: Number.isFinite(v.valeur) ? v.valeur : null, par: v.par || "", source: "vidange" };
  }
  if (!dernier) return { statut: "a_noter", iv, detail: "Jamais noté dans l'application" };
  const unite = iv.km ? "km" : iv.h ? "h" : null;
  const res = { iv, derniere: { date: isoDe(dernier.ms), valeur: dernier.valeur, par: dernier.par, source: dernier.source }, unite };
  const js = [];
  if (unite) {
    if (dernier.valeur != null && compteur) {
      res.prochain = dernier.valeur + iv[unite];
      res.reste = res.prochain - compteur.valeur;
      if (res.reste <= 0) js.push(0);
      else if (moyenne > 0) js.push(Math.ceil(res.reste / moyenne));
    } else res.manque = dernier.valeur == null ? `Compteur non noté la dernière fois` : "Aucun relevé de compteur récent";
  }
  if (iv.jours) js.push(Math.ceil((dernier.ms + iv.jours * JOUR - maintenant) / JOUR));
  if (!js.length) return { ...res, statut: "a_completer", detail: res.manque || "Moyenne journalière inconnue" };
  const j = Math.min(...js);
  res.j = j;
  res.datePrevue = isoDe(maintenant + Math.max(0, j) * JOUR);
  res.statut = j <= 0 ? "retard" : j <= 7 ? "semaine" : j <= 30 ? "mois" : "a_jour";
  return res;
}

/** Texte de l'échéance (« 10 000 km ou 1 an ») */
export function texteIntervalle(iv) {
  if (!iv) return "";
  const t = [];
  if (iv.km) t.push(`${nombre(iv.km)} km`);
  if (iv.h) t.push(`${nombre(iv.h)} h`);
  if (iv.jours) t.push(iv.jours % 365 === 0 ? `${iv.jours / 365} an${iv.jours > 365 ? "s" : ""}` : iv.jours % 30 === 0 ? `${iv.jours / 30} mois` : `${iv.jours} jours`);
  return t.join(" ou ");
}
/** Une ligne : quand cela a été fait et quand le refaire */
export function texteEtat(e, unite) {
  if (!e) return "";
  if (e.statut === "routine") return "Contrôle de routine (check-list)";
  if (e.statut === "condition") return e.detail || "Selon besoin";
  if (e.statut === "a_noter") return "Jamais noté : à faire puis à noter";
  const der = e.derniere ? `Fait le ${fr(e.derniere.date)}${e.derniere.valeur != null ? ` à ${nombre(e.derniere.valeur)} ${unite || ""}` : ""}` : "";
  if (e.statut === "a_completer") return [der, e.detail].filter(Boolean).join(" · ");
  const suite = e.statut === "retard"
    ? (e.reste != null && e.reste <= 0 ? `dépassé de ${nombre(-e.reste)} ${unite}` : "à refaire maintenant")
    : `à refaire ${e.j === 1 ? "demain" : `dans ${e.j} jours`} (vers le ${fr(e.datePrevue)})${e.prochain != null ? ` ou à ${nombre(e.prochain)} ${unite}` : ""}`;
  return [der, suite].filter(Boolean).join(" · ");
}

/**
 * Plan d'un engin avec l'état de chaque action, et ses compteurs (à faire, en retard…).
 * @param base { faits: { [actionId]: fait }, vidanges, compteur, moyenne, site }
 */
export function planAvecEtats(engin, base = {}, maintenant = Date.now()) {
  const plan = planDeLEngin(engin);
  const compte = Object.fromEntries(Object.keys(STATUTS_ACTION).map((k) => [k, 0]));
  let suivies = 0;
  const etat = (a) => {
    const e = etatAction(a, plan, { fait: base.faits?.[a.id] || null, vidanges: base.vidanges || [], compteur: base.compteur || null, moyenne: base.moyenne ?? null, maintenant });
    compte[e.statut] += 1;
    if (!["routine", "condition"].includes(e.statut)) suivies += 1;
    return e;
  };
  // Copie des points (les objets du fichier sont partagés entre engins) avec l'état de chaque action
  // La vidange suit l'intervalle de cet engin (et, pour un tracteur, les repères de sa marque), pas celui du plan des bennes
  const vid = plan.vidange ? texteIntervalle({ [plan.vidange.unite]: plan.vidange.intervalle, ...(plan.vidange.jours ? { jours: plan.vidange.jours } : {}) }) : "";
  const propre = (p) => (p.vidange && vid ? { quand: `${vid} au plus (intervalle de cet engin)`, ...(plan.marque ? { repere: plan.marque.vidange } : {}) } : {});
  const sections = plan.sections.map((s) => ({ ...s, systemes: s.systemes.map((y) => ({ ...y, points: y.points.map((p) => ({ ...p, ...propre(p), etats: p.actions.map(etat) })) })) }));
  return { ...plan, sections, compte, suivies, site: base.site || "", compteur: base.compteur || null, moyenne: base.moyenne ?? null };
}

/** Résumé d'un engin pour la liste : nombres à faire, et la prochaine action */
export function resumeEngin(p) {
  const actions = p.sections.flatMap((s) => s.systemes.flatMap((y) => y.points.flatMap((pt) => pt.actions.map((a, i) => ({ a, pt, e: pt.etats[i] })))));
  const urg = actions.filter((x) => ["retard", "semaine", "mois"].includes(x.e.statut))
    .sort((x, y) => STATUTS_ACTION[x.e.statut].ordre - STATUTS_ACTION[y.e.statut].ordre || (x.e.j ?? 1e9) - (y.e.j ?? 1e9));
  const pire = urg[0]?.e.statut || (p.compte.a_noter ? "a_noter" : p.compte.a_completer ? "a_completer" : "a_jour");
  return { pire, prochaine: urg[0] ? { lib: libelleAction(urg[0].pt, urg[0].a), e: urg[0].e } : null };
}

export function libelleAction(point, a) {
  return a.lib ? `${point.org} — ${a.lib}` : point.org;
}

/** Actions suivies qui tombent dans les `horizon` jours (pour le calendrier du préventif), hors vidange */
export function echeancesPlan(p, horizon = 60) {
  const t = [];
  for (const s of p.sections) for (const y of s.systemes) for (const pt of y.points) pt.actions.forEach((a, i) => {
    const e = pt.etats[i];
    if (IDS_VIDANGE.has(a.id) || !["retard", "semaine", "mois", "a_jour"].includes(e.statut) || e.j == null || e.j > horizon) return;
    t.push({ action: a.id, lib: libelleAction(pt, a), qui: pt.qui, sys: y.sys, e });
  });
  return t;
}

/** Contrôle d'un « fait » noté par la Maintenance */
export function controlerFait({ date, compteur, actions }, { aujourdhui, idsPermis }) {
  if (!Array.isArray(actions) || !actions.length) return "Choisissez au moins un travail.";
  if (actions.length > 60) return "60 travaux au plus à la fois.";
  if (actions.some((x) => !idsPermis.has(x))) return "Un des travaux ne fait pas partie du plan de cet engin.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return "Indiquez la date.";
  if (date > aujourdhui) return "La date ne peut pas être dans le futur.";
  if (Date.parse(`${date}T12:00:00Z`) < Date.parse(`${aujourdhui}T12:00:00Z`) - 400 * JOUR) return "Date trop ancienne (plus d'un an).";
  if (compteur !== null && compteur !== undefined && compteur !== "") {
    const n = Number(compteur);
    if (!Number.isFinite(n) || n < 0 || n > 9999999) return "Compteur non valable.";
  }
  return "";
}

/** Lignes du plan d'un engin pour l'export (PDF, Excel) */
export function lignesExportPlan(p) {
  const u = p.unite || "";
  const l = [[`Plan de maintenance préventive — ${p.engin.id}`], [p.engin.marque || p.fiche?.modele || ""], []];
  if (p.vidange) l.push(["Vidange", `${texteIntervalle({ [p.vidange.unite]: p.vidange.intervalle, ...(p.vidange.jours ? { jours: p.vidange.jours } : {}) })}`], []);
  if (p.fiche?.constat) l.push(["Constat du 30/11/2026"], [p.fiche.constat], []);
  for (const s of p.sections) {
    l.push([s.titre]);
    l.push(["Système", "Organe / point", "Ce qu'il faut faire", "Quand", "Qui", "Repère, produit", "État"]);
    for (const y of s.systemes) for (const pt of y.points) {
      pt.actions.forEach((a, i) => {
        const e = pt.etats?.[i];
        l.push([y.sys, libelleAction(pt, a), i === 0 ? pt.faire : "", pt.quand, pt.qui, i === 0 ? pt.repere : "",
          e ? `${STATUTS_ACTION[e.statut].nom}${texteEtat(e, u) ? ` — ${texteEtat(e, u)}` : ""}` : ""]);
      });
    }
    l.push([]);
  }
  l.push(["Règle d'or"], [DONNEES.regles.regleOr]);
  return l;
}
