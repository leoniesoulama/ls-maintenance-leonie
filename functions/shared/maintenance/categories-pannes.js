// =============================================================
// Catégories détaillées des pannes (Mme SOULAMA, 22/12/2026 : « affiner de la même manière pour l'enregistrement des
// pannes »). Même principe que les dépenses (v561-v562) : chaque panne reçoit
//   - un système (moteur, freinage, électricité…), un sous-système, puis l'organe précis (3e niveau, « Autre » toujours
//     proposé) : champs diag_systeme, diag_sous_systeme, diag_composant ;
//   - un symptôme choisi dans une liste simple (diag_symptome), compréhensible par un chauffeur ;
//   - une cause (diag_cause_cat) rangée par origine : usure ou exploitation, chauffeur, Maintenance, fournisseur ;
// À la déclaration par un chauffeur (Pointage, Opérations) : système et symptôme. À la déclaration par la Maintenance :
// système, sous-système, organe, symptôme. À la fermeture complète : système, sous-système, organe et la cause connue.
// Logique pure : aucune dépendance Firebase.
// =============================================================
import { SYSTEMES, NOMS_SYSTEMES } from "./etats.js";
import { estCodePosition } from "./schema-pneus.js";

export const ORGANE_AUTRE = "Autre (à préciser dans la description)";

/** 3e niveau : système → sous-système → organes */
export const ORGANES = {
  moteur: {
    "Bloc moteur": ["Culasse, joint de culasse", "Pistons, segments", "Vilebrequin, coussinets", "Distribution", "Supports moteur"],
    "Alimentation / carburant": ["Pompe d'injection", "Injecteurs", "Pompe d'alimentation", "Filtre à gasoil", "Réservoir, conduites", "Prise d'air, désamorçage"],
    "Refroidissement": ["Radiateur", "Pompe à eau", "Thermostat", "Durites", "Ventilateur, visco", "Vase d'expansion"],
    "Lubrification": ["Pompe à huile", "Joints, fuite d'huile", "Filtre à huile", "Carter"],
    "Échappement / turbo": ["Turbo", "Collecteur, silencieux", "AdBlue, dépollution"],
    "Courroies": ["Courroie d'accessoires", "Tendeur, galets"],
  },
  transmission: {
    "Embrayage": ["Disque, mécanisme", "Butée", "Émetteur, récepteur", "Commande d'embrayage"],
    "Boîte de vitesses": ["Synchros, pignons", "Commande de boîte", "Fuite de boîte", "Prise de force"],
    "Arbre / cardan": ["Croisillons", "Palier", "Arbre de transmission"],
    "Pont / différentiel": ["Différentiel", "Réducteurs de roue", "Arbres de roue", "Fuite de pont"],
  },
  freinage: {
    "Freins de service": ["Garnitures, plaquettes", "Tambours, disques", "Cylindres, étriers", "Réglage, rattrapage"],
    "Frein de parc": ["Vase à ressort", "Commande du frein de parc"],
    "Circuit d'air": ["Compresseur", "Dessiccateur", "Fuite d'air, flexibles", "Valves, relais", "Réservoirs d'air"],
    "ABS / EBS": ["Capteurs de roue", "Modulateur", "Calculateur de freinage"],
  },
  direction: {
    "Boîtier / crémaillère": ["Jeu dans la direction", "Fuite du boîtier"],
    "Pompe de direction": ["Pompe", "Flexibles de direction"],
    "Rotules / biellettes": ["Rotules", "Barre de direction"],
  },
  suspension: {
    "Ressorts / lames": ["Lame cassée", "Brides, axes, silentblocs"],
    "Amortisseurs": ["Amortisseur"],
    "Coussins d'air": ["Coussin", "Valve de nivellement"],
    "Essieux": ["Moyeu, roulement", "Essieu, fusée"],
  },
  electricite: {
    "Batterie / charge": ["Batterie", "Alternateur", "Coupe-batterie, cosses"],
    "Démarrage": ["Démarreur", "Contacteur, relais"],
    "Éclairage / signalisation": ["Phares, feux", "Clignotants", "Gyrophare, bip de recul"],
    "Faisceaux": ["Court-circuit", "Fil coupé, connecteur"],
    "Électronique / capteurs": ["Calculateur", "Capteur", "Tableau de bord, voyants"],
  },
  hydraulique: {
    "Pompe": ["Pompe hydraulique", "Prise de force hydraulique"],
    "Vérins": ["Vérin de benne", "Vérin de bras ou de flèche", "Joints de vérin"],
    "Flexibles / raccords": ["Flexible éclaté", "Raccord qui fuit"],
    "Distributeur": ["Distributeur", "Commande, manette"],
  },
  pneumatiques: {
    "Pneu": ["Crevaison", "Éclatement", "Usure anormale", "Coupure, arrachement"],
    "Jante": ["Jante voilée ou fissurée", "Écrous, goujons"],
    "Moyeu / roulement": ["Roulement de roue", "Moyeu"],
  },
  carrosserie: {
    "Cabine": ["Portière, serrure", "Siège", "Climatisation", "Essuie-glace"],
    "Benne / plateau": ["Benne", "Ridelles, porte arrière", "Bâche"],
    "Châssis": ["Fissure, soudure", "Attelage, sellette", "Pare-chocs"],
    "Vitrage": ["Pare-brise", "Rétroviseurs", "Vitres"],
  },
  equipement: {
    "Godet, lame, outil": ["Godet", "Dents, couteaux", "Lame", "Marteau, outil"],
    "Bras, flèche": ["Axes, bagues", "Fissure de bras", "Graissage"],
    "Chenilles, train de roulement": ["Chenille", "Galets, barbotin", "Tension de chenille"],
    "Tourelle, rotation": ["Couronne d'orientation", "Moteur de rotation"],
  },
  autre: { "Autre": [] },
};

/** Organes proposés pour un sous-système (« Autre » toujours en dernier) */
export const organesDe = (systeme, sous) => (SYSTEMES[systeme]?.includes(sous) ? [...(ORGANES[systeme]?.[sous] || []), ORGANE_AUTRE] : []);
export const nomSysteme = (k) => NOMS_SYSTEMES[k] || "";

/** Symptômes (ce que voit le chauffeur), avec le système le plus probable */
export const SYMPTOMES = [
  ["Ne démarre pas", "electricite"], ["Batterie à plat", "electricite"], ["S'arrête en roulant", "moteur"], ["Perte de puissance", "moteur"],
  ["Surchauffe, température haute", "moteur"], ["Fumée anormale", "moteur"], ["Fuite d'huile", "moteur"], ["Fuite de gasoil", "moteur"],
  ["Fuite d'eau, de liquide", "moteur"], ["Fuite d'air", "freinage"], ["Freins faibles ou qui bloquent", "freinage"],
  ["Vitesses qui ne passent pas", "transmission"], ["Embrayage qui patine", "transmission"], ["Direction dure ou avec du jeu", "direction"],
  ["Crevaison, pneu à plat", "pneumatiques"], ["Pneu éclaté", "pneumatiques"], ["Phares ou feux en panne", "electricite"],
  ["Voyant allumé au tableau de bord", "electricite"], ["Benne ou vérin qui ne fonctionne pas", "hydraulique"], ["Fuite hydraulique", "hydraulique"],
  ["Bruit anormal", ""], ["Vibrations", ""], ["Cabine, porte ou vitre cassée", "carrosserie"], ["Choc, accident", "carrosserie"],
  ["Godet, chenille ou bras abîmé", "equipement"], ["Autre (à préciser dans la description)", ""],
].map(([nom, systeme]) => ({ nom, systeme }));
export const NOMS_SYMPTOMES = SYMPTOMES.map((s) => s.nom);
export const systemeDuSymptome = (nom) => SYMPTOMES.find((s) => s.nom === nom)?.systeme || "";

/** Causes, rangées par origine (l'équivalent de « fixe ou variable » des dépenses) */
export const ORIGINES_CAUSE = { exploitation: "Usure, exploitation", chauffeur: "Liée à la conduite", maintenance: "Liée à l'entretien ou à la réparation",
  fournisseur: "Liée à une pièce ou un produit", inconnue: "Cause pas encore connue" };
export const CAUSES_PANNE = {
  usure: { nom: "Usure normale", origine: "exploitation" },
  route: { nom: "État de la piste ou de la route", origine: "exploitation" },
  conduite: { nom: "Mauvaise utilisation, conduite", origine: "chauffeur" },
  surcharge: { nom: "Surcharge", origine: "chauffeur" },
  choc: { nom: "Choc, accident", origine: "chauffeur" },
  entretien: { nom: "Défaut d'entretien (vidange, graissage, contrôle oubliés)", origine: "maintenance" },
  reparation: { nom: "Réparation précédente mal faite", origine: "maintenance" },
  piece: { nom: "Pièce défectueuse ou de mauvaise qualité", origine: "fournisseur" },
  produit: { nom: "Carburant ou huile de mauvaise qualité", origine: "fournisseur" },
  inconnue: { nom: "À diagnostiquer (cause pas encore connue)", origine: "inconnue" },
};
export const nomCause = (k) => CAUSES_PANNE[k]?.nom || "";
export const origineCause = (k) => CAUSES_PANNE[k]?.origine || "";

// ---------------------------------------------------------------- Contrôles
/**
 * Ce qui manque pour classer la panne.
 * @param etape "terrain" (chauffeur : système + symptôme), "maintenance" (+ sous-système + organe), "fermeture" (+ cause connue)
 */
export function manquesCategoriePanne(e = {}, etape = "maintenance") {
  const m = [];
  const sys = String(e.diag_systeme || "");
  if (!SYSTEMES[sys]) m.push("le système en panne (moteur, freinage, électricité…)");
  if (etape !== "fermeture" && !NOMS_SYMPTOMES.includes(String(e.diag_symptome || "")) && !String(e.diag_symptome || "").trim()) m.push("le symptôme");
  if (etape !== "terrain") {
    if (!SYSTEMES[sys]?.includes(String(e.diag_sous_systeme || ""))) m.push("le sous-système");
    else if (organesDe(sys, e.diag_sous_systeme).length > 1 && !String(e.diag_composant || "").trim()) m.push("l'organe précis");
  }
  if (etape === "fermeture" && (!CAUSES_PANNE[e.diag_cause_cat] || e.diag_cause_cat === "inconnue")) m.push("la cause de la panne");
  return m;
}
export const messageCategoriePanne = (m) => (m.length ? `Pour bien classer la panne, indiquez ${m.join(", ")}.` : "");

/** Champs de classement d'une panne, nettoyés (pour une écriture serveur) */
export function nettoyerCategoriePanne(v = {}) {
  const t = (x, n = 120) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const sys = SYSTEMES[v.diag_systeme] ? v.diag_systeme : "";
  const sous = sys && SYSTEMES[sys].includes(v.diag_sous_systeme) ? v.diag_sous_systeme : "";
  const r = {};
  if (sys) r.diag_systeme = sys;
  if (sous) r.diag_sous_systeme = sous;
  if (sous && t(v.diag_composant)) r.diag_composant = t(v.diag_composant);
  if (t(v.diag_symptome)) r.diag_symptome = t(v.diag_symptome);
  if (CAUSES_PANNE[v.diag_cause_cat]) r.diag_cause_cat = v.diag_cause_cat;
  if (t(v.diag_cause, 300)) r.diag_cause = t(v.diag_cause, 300);
  return r;
}

/**
 * v564 : pneu concerné par une panne de pneus, touché sur le plan en 3D (position E1G, E3GE…, RS) et numéro lu sur le
 * pneu par le chauffeur (facultatif). Rien pour une autre panne.
 */
export function nettoyerPneuPanne(v = {}) {
  if (v.diag_systeme !== "pneumatiques") return {};
  const pos = String(v.pneu_position || "").toUpperCase().trim();
  if (!estCodePosition(pos)) return {};
  const serie = String(v.pneu_serie_vue || "").toUpperCase().replace(/\s+/g, " ").trim().slice(0, 40);
  return { pneu_position: pos, ...(serie.replace(/\s/g, "").length >= 3 ? { pneu_serie_vue: serie } : {}) };
}
export const textePneuPanne = (e = {}) => (e.pneu_position
  ? `Pneu ${e.pneu_position}${e.pneu_serie ? ` (n° enregistré ${e.pneu_serie})` : ""}${e.pneu_serie_vue ? ` · n° lu sur le pneu : ${e.pneu_serie_vue}` : ""}` : "");

// ---------------------------------------------------------------- Analyse
const JOUR = 86400000;
const tsDe = (x) => (typeof x === "number" ? x : x?.seconds ? x.seconds * 1000 : Date.parse(x || "") || 0);
const cleImmat = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const JOURS_RECIDIVE = 30;
const estPanne = (e) => (e?.type === "panne" || (e?.type === "accident" && e?.accident_immobilise)) && !e?.doublon_de;

/** La panne revient-elle ? Même engin, même système, une autre panne dans les 30 jours avant */
export function recidive(e, pannes) {
  if (!e?.diag_systeme) return null;
  const t = tsDe(e.ts); const c = cleImmat(e.camion);
  return (pannes || []).filter((p) => p.id !== e.id && estPanne(p) && cleImmat(p.camion) === c && p.diag_systeme === e.diag_systeme
    && tsDe(p.ts) < t && t - tsDe(p.ts) <= JOURS_RECIDIVE * JOUR).sort((a, b) => tsDe(b.ts) - tsDe(a.ts))[0] || null;
}

/**
 * Pannes d'une période par catégorie (déclarées dans la période).
 * @returns { total, immobilisantes, roulantes, recidives, nonClassees, sansOrgane, joursImmobilisation, parSysteme,
 *            parSousSysteme, parOrgane, parSymptome, parCause, parOrigine, parSite, parEngin, lignes }
 */
export function pannesParCategorie(entries, { debut = 0, fin = Infinity, site = "" } = {}) {
  const toutes = (entries || []).filter(estPanne);
  const dans = toutes.filter((e) => { const t = tsDe(e.ts); return t >= debut && t < fin && (!site || e.site === site); });
  const maps = {}; const cumul = (axe, cle, libelle, extra = {}) => {
    const m = (maps[axe] ||= new Map());
    if (!m.has(cle)) m.set(cle, { cle, libelle, nombre: 0, jours: 0, ...extra });
    const x = m.get(cle); x.nombre += 1; return x;
  };
  const lignes = []; let jours = 0; let immob = 0; let roul = 0; let rec = 0; let nonClassees = 0; let sansOrgane = 0;
  for (const e of dans) {
    const sys = SYSTEMES[e.diag_systeme] ? e.diag_systeme : "";
    const sous = sys && SYSTEMES[sys].includes(e.diag_sous_systeme) ? e.diag_sous_systeme : "";
    const organe = sous ? String(e.diag_composant || "").trim() : "";
    const t0 = tsDe(e.ts); const t1 = e.closed_at ? tsDe(e.closed_at) : Date.now();
    const roule = !!e.roule && e.statut !== "termine";
    const j = roule ? 0 : Math.max(0, (t1 - t0) / JOUR);
    const r = recidive(e, toutes);
    jours += j; if (roule) roul++; else immob++; if (r) rec++;
    if (!sys) nonClassees++; else if (!organe) sansOrgane++;
    const cause = CAUSES_PANNE[e.diag_cause_cat] ? e.diag_cause_cat : "";
    const add = (axe, cle, libelle, extra) => { const x = cumul(axe, cle, libelle, extra); x.jours += j; };
    add("parSysteme", sys || "?", sys ? nomSysteme(sys) : "Système non indiqué");
    add("parSousSysteme", sous ? `${sys}|${sous}` : "?", sous ? `${nomSysteme(sys)} › ${sous}` : "Sous-système non indiqué");
    add("parOrgane", organe ? `${sys}|${sous}|${organe}` : "?", organe ? `${organe} (${nomSysteme(sys)})` : "Organe non indiqué");
    add("parSymptome", String(e.diag_symptome || "").trim() || "?", String(e.diag_symptome || "").trim() || "Symptôme non indiqué");
    add("parCause", cause || "?", cause ? nomCause(cause) : "Cause non indiquée");
    add("parOrigine", cause ? origineCause(cause) : "?", cause ? ORIGINES_CAUSE[origineCause(cause)] : "Cause non indiquée");
    add("parSite", e.site || "?", e.site || "Site non indiqué");
    add("parEngin", cleImmat(e.camion) || "?", e.camion || "Engin non indiqué");
    lignes.push({ id: e.id, ts: t0, camion: e.camion || "", site: e.site || "", numero: e.ticket_numero || e.ot_numero || "", description: e.description || "",
      systeme: sys ? nomSysteme(sys) : "", sous, organe, symptome: String(e.diag_symptome || ""), cause: cause ? nomCause(cause) : "",
      origine: cause ? ORIGINES_CAUSE[origineCause(cause)] : "", roule, ferme: e.statut === "termine", jours: Math.round(j * 10) / 10,
      recidive: r ? { id: r.id, ts: tsDe(r.ts) } : null, chauffeur: e.chauffeur_nom || "" });
  }
  const liste = (axe) => [...(maps[axe] || new Map()).values()].map((x) => ({ ...x, jours: Math.round(x.jours * 10) / 10 }))
    .sort((a, b) => b.nombre - a.nombre || b.jours - a.jours);
  return {
    total: dans.length, immobilisantes: immob, roulantes: roul, recidives: rec, nonClassees, sansOrgane, joursImmobilisation: Math.round(jours * 10) / 10,
    parSysteme: liste("parSysteme"), parSousSysteme: liste("parSousSysteme"), parOrgane: liste("parOrgane"), parSymptome: liste("parSymptome"),
    parCause: liste("parCause"), parOrigine: liste("parOrigine"), parSite: liste("parSite"), parEngin: liste("parEngin"),
    lignes: lignes.sort((a, b) => b.ts - a.ts),
  };
}

/** Lignes de tableur (PDF / Excel) */
export function lignesExportPannes(r, titre = "Pannes par catégorie") {
  const l = [[titre], [], ["Pannes", r.total], ["dont immobilisantes", r.immobilisantes], ["dont le camion roule encore", r.roulantes],
    ["Pannes qui reviennent (même système, moins de 30 jours)", r.recidives], ["Jours d'immobilisation", r.joursImmobilisation]];
  if (r.nonClassees) l.push(["Sans système indiqué", r.nonClassees]);
  if (r.sansOrgane) l.push(["Sans organe précis", r.sansOrgane]);
  for (const [axe, titreAxe] of [["parSysteme", "Par système"], ["parOrgane", "Par organe"], ["parSymptome", "Par symptôme"], ["parCause", "Par cause"],
    ["parOrigine", "Par origine de la cause"], ["parSite", "Par site"], ["parEngin", "Par engin"]]) {
    l.push([], [titreAxe], ["", "Pannes", "Jours d'immobilisation"], ...r[axe].map((x) => [x.libelle, x.nombre, x.jours]));
  }
  const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
  l.push([], ["Détail"], ["Date", "N°", "Engin", "Site", "Système", "Sous-système", "Organe", "Symptôme", "Cause", "Origine", "Roule encore", "Fermée", "Jours", "Revient", "Chauffeur", "Description"]);
  for (const x of r.lignes) l.push([jour(x.ts), x.numero, x.camion, x.site, x.systeme, x.sous, x.organe, x.symptome, x.cause, x.origine, x.roule ? "oui" : "non",
    x.ferme ? "oui" : "non", x.jours, x.recidive ? `oui (panne du ${jour(x.recidive.ts)})` : "", x.chauffeur, x.description]);
  return l;
}
