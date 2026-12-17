// =============================================================
// Contrôle des sites (Mme SOULAMA, 17/12/2026) : « notification urgente ce jour avec questionnaire à Fatima, Ibrahim,
// James et aux superviseurs afin de confirmer et faire un comparatif de chaque donnée des sites : personnel et flotte ».
// Pour chaque site, l'application photographie ce qu'elle sait ce jour-là :
//   - personnel : pointé sur le site (au travail, repos, malade…), affecté au site dans les Opérations, entré sur le
//     site au planning (entrée RH) ;
//   - camions et engins : présents avec une preuve du jour (pointage, convoi, annonce, clôture, immobilisation),
//     affectés au site dans les Opérations, rattachés au site dans la Maintenance.
// Chaque personne invitée répond ligne par ligne : présent sur le site ? (oui, non, je ne sais pas) et, si oui, son état ;
// elle ajoute ce qui manque. Le comparatif met côte à côte l'application et chaque réponse, et signale les écarts.
// Aucune dépendance Firebase.
// =============================================================
import { cleMotsPointage } from "../pointage/index.js";
import { cleMateriel, estIndisponible } from "../maintenance/etats.js";
import { siteActuel } from "../sites.js";

export const PRESENCES = [["oui", "Présent"], ["non", "Absent"], ["nsp", "Je ne sais pas"]];
export const ETATS_PERSONNE = [["travail", "Au travail"], ["repos", "En repos"], ["malade", "Malade"], ["autre", "Autre"]];
export const ETATS_VEHICULE = [["travail", "Au travail"], ["panne", "En panne"], ["arret", "En état, à l'arrêt"]];
const CLES_PRESENCE = new Set(PRESENCES.map(([k]) => k));
const CLES_ETAT = { personnes: new Set(ETATS_PERSONNE.map(([k]) => k)), vehicules: new Set(ETATS_VEHICULE.map(([k]) => k)) };
export const libelle = (liste, k) => (liste.find(([x]) => x === k) || [null, ""])[1];
export const ECHEANCE_CONTROLE = "18:00";
export const QUI = { rh: "RH", coordinateur: "Coordinateur", responsable: "Resp. opérations", superviseur: "Superviseur", direction: "Direction" };

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const site = (s) => siteActuel(String(s || "").trim()) || String(s || "").trim();
export const clePersonneControle = (nom) => cleMotsPointage(nom);
export const cleVehiculeControle = (nom) => cleMateriel(nom);
export const cleSiteControle = (s) => String(site(s)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "site";

/** État « personne » de l'application à partir d'une ligne « sur le site » de l'accueil des Opérations */
export function etatPersonneApp(l) {
  if (l.travail) return "travail";
  if (/repos/i.test(l.situation || "")) return "repos";
  if (/malade/i.test(l.situation || "")) return "malade";
  return "autre";
}
/** État « véhicule » de l'application : travail | panne (immobilisé) | arret (disponible, sans travail) */
export const etatVehiculeApp = (etat) => (etat === "travail" ? "travail" : etat === "immobilise" ? "panne" : "arret");

/**
 * Ce que l'application sait de chaque site ce jour-là.
 * personnes : lignes « sur le site » (nom, fonction, site, travail, situation, libelleSituation, vehicule, etat)
 * vehicules : lignes « sur le site » (nom, site, etat travail | immobilise | disponible, type, preuves, cause)
 * affectations : ops_affectations actives (type personne | vehicule, nom, contexte, poste, nature)
 * planning : fiches du planning (nom, site, poste, retire)
 * parc : mnt_parc (immat, site, etat, motif)
 * Renvoie { [site]: { site, personnes: [...], vehicules: [...] } }.
 */
export function instantaneSites({ personnes = [], vehicules = [], affectations = [], planning = [], parc = [], exclus = ["Hors site"] }) {
  const sites = new Map();
  const du = (s) => {
    const n = site(s);
    if (!n || exclus.includes(n)) return null;
    if (!sites.has(n)) sites.set(n, { site: n, p: new Map(), v: new Map() });
    return sites.get(n);
  };
  const personne = (s, nom, extra = {}) => {
    const x = du(s);
    const k = clePersonneControle(nom);
    if (!x || !k) return null;
    const l = x.p.get(k) || { cle: k, nom: texte(nom, 80), fonction: "", app: { pointe: false, etat: "", situation: "", vehicule: "", affecte: false, planning: false }, sources: [] };
    if (extra.fonction && !l.fonction) l.fonction = texte(extra.fonction, 60);
    x.p.set(k, l);
    return l;
  };
  const vehicule = (s, nom, extra = {}) => {
    const x = du(s);
    const k = cleVehiculeControle(nom);
    if (!x || !k) return null;
    const l = x.v.get(k) || { cle: k, nom: String(nom).trim().toUpperCase(), type: "", app: { present: false, etat: "", affecte: false, parc: false, cause: "" }, sources: [] };
    if (extra.type && !l.type) l.type = extra.type;
    x.v.set(k, l);
    return l;
  };
  const source = (l, t) => { if (l && t && !l.sources.includes(t)) l.sources.push(t); };

  for (const p of personnes) {
    const l = personne(p.site, p.nom, { fonction: p.fonction });
    if (!l) continue;
    l.app.pointe = true;
    l.app.etat = etatPersonneApp(p);
    l.app.situation = p.libelleSituation || p.situation || "";
    l.app.vehicule = p.vehicule || "";
    source(l, `Pointé(e) : ${l.app.situation || "sur le site"}${p.etat === "attente" ? " (à confirmer)" : ""}`);
  }
  for (const v of vehicules) {
    const l = vehicule(v.site, v.nom, { type: v.type });
    if (!l) continue;
    l.app.present = true;
    l.app.etat = etatVehiculeApp(v.etat);
    l.app.cause = v.cause || "";
    for (const t of v.preuves || []) source(l, t);
  }
  for (const a of affectations) {
    if (a.statut === "clos" || a.transit) continue;
    if (a.type === "personne") {
      const l = personne(a.contexte, a.nom, { fonction: a.poste });
      if (l) { l.app.affecte = true; source(l, "Affecté(e) au site (Opérations)"); }
    } else if (a.type === "vehicule") {
      const l = vehicule(a.contexte, a.nom, { type: a.nature === "engin" ? "Engin" : "Camion" });
      if (l) { l.app.affecte = true; source(l, `Affecté au site (Opérations)${a.sousTraitant ? ` · sous-traitant ${a.sousTraitant}` : ""}`); }
    }
  }
  for (const f of planning) {
    if (f.retire || !f.site) continue;
    const l = personne(f.site, f.nom, { fonction: f.poste });
    if (l) { l.app.planning = true; source(l, "Entrée sur le site (planning RH)"); }
  }
  for (const m of parc) {
    if (m.retire || !m.site) continue;
    const l = vehicule(m.site, m.immat || m.cle);
    if (!l) continue;
    l.app.parc = true;
    if (!l.app.present && estIndisponible(m.etat)) l.app.cause = m.motif || "";
    source(l, `Rattaché au site (Maintenance)${estIndisponible(m.etat) ? ` · ${m.etat}${m.motif ? ` : ${m.motif}` : ""}` : ""}`);
  }
  const res = {};
  const tri = (a, b) => Number(!!(b.app.pointe || b.app.present)) - Number(!!(a.app.pointe || a.app.present)) || String(a.nom).localeCompare(String(b.nom));
  for (const [n, x] of [...sites].sort(([a], [b]) => a.localeCompare(b))) {
    res[n] = { site: n, personnes: [...x.p.values()].sort(tri), vehicules: [...x.v.values()].sort(tri) };
  }
  return res;
}

/** Réponse nettoyée : seules les lignes connues, des valeurs permises ; ajouts bornés */
export function nettoyerReponse(instant, v = {}) {
  const r = { personnes: {}, vehicules: {}, ajoutsPersonnes: [], ajoutsVehicules: [], obs: texte(v.obs, 500) };
  for (const sorte of ["personnes", "vehicules"]) {
    const connues = new Set((instant?.[sorte] || []).map((l) => l.cle));
    for (const [k, x] of Object.entries(v[sorte] || {})) {
      if (!connues.has(k) || !CLES_PRESENCE.has(x?.p)) continue;
      r[sorte][k] = { p: x.p, e: x.p === "oui" && CLES_ETAT[sorte].has(x.e) ? x.e : "", n: texte(x.n, 150) };
    }
  }
  for (const a of (Array.isArray(v.ajoutsPersonnes) ? v.ajoutsPersonnes : []).slice(0, 100)) {
    const nom = texte(a?.nom, 80);
    if (!nom || !clePersonneControle(nom)) continue;
    r.ajoutsPersonnes.push({ nom, fonction: texte(a.fonction, 60), e: CLES_ETAT.personnes.has(a.e) ? a.e : "", n: texte(a.n, 150) });
  }
  for (const a of (Array.isArray(v.ajoutsVehicules) ? v.ajoutsVehicules : []).slice(0, 100)) {
    const nom = texte(a?.nom, 30).toUpperCase();
    if (!nom || !cleVehiculeControle(nom)) continue;
    r.ajoutsVehicules.push({ nom, e: CLES_ETAT.vehicules.has(a.e) ? a.e : "", n: texte(a.n, 150) });
  }
  return r;
}

/** Lignes restant sans réponse (toutes les lignes doivent avoir « présent », « absent » ou « je ne sais pas ») */
export function sansReponse(instant, r) {
  return ["personnes", "vehicules"].flatMap((s) => (instant?.[s] || []).filter((l) => !r?.[s]?.[l.cle]?.p || (r[s][l.cle].p === "oui" && !r[s][l.cle].e)).map((l) => ({ sorte: s, cle: l.cle, nom: l.nom })));
}
export const MESSAGE_INCOMPLET = (n) => `Il reste ${n} ligne(s) sans réponse : pour chaque personne et chaque camion, répondez « Présent » (avec son état), « Absent » ou « Je ne sais pas ».`;

const LIB = { personnes: ETATS_PERSONNE, vehicules: ETATS_VEHICULE };
/** Écarts d'un avis par rapport à l'application (textes courts) */
export function ecartsAvis(sorte, app, avis) {
  if (!avis?.p || avis.p === "nsp") return [];
  const present = sorte === "personnes" ? app.pointe : app.present;
  const qui = avis.nom || "?";
  const lib = (k) => libelle(LIB[sorte], k).toLowerCase();
  if (present && avis.p === "non") return [sorte === "personnes" ? `Pointé(e) sur le site dans l'application, absent(e) selon ${qui}` : `Présent sur le site dans l'application, absent selon ${qui}`];
  if (!present && avis.p === "oui") return [sorte === "personnes" ? `Présent(e) selon ${qui}, mais pas pointé(e) sur ce site aujourd'hui` : `Sur le site selon ${qui}, aucune preuve aujourd'hui dans l'application`];
  if (!present && avis.p === "non" && (app.affecte || app.planning || app.parc)) {
    const ou = [app.affecte && "affecté(e) au site (Opérations)", app.planning && "entré(e) sur le site (planning)", app.parc && "rattaché au site (Maintenance)"].filter(Boolean).join(", ");
    return [`Absent(e) selon ${qui}, mais ${ou} : à corriger`];
  }
  if (present && avis.p === "oui" && avis.e && app.etat && avis.e !== app.etat) return [`État : application « ${lib(app.etat)} », ${qui} « ${lib(avis.e)} »`];
  return [];
}

/**
 * Comparatif d'un site : lignes de l'application (instantané + données fraîches) et avis de chaque personne.
 * reponses : [{ nom, qui, uid, personnes, vehicules, ajoutsPersonnes, ajoutsVehicules }]
 */
export function comparerSite(instant, reponses = []) {
  const res = {};
  for (const sorte of ["personnes", "vehicules"]) {
    const lignes = (instant?.[sorte] || []).map((l) => {
      const avis = reponses.filter((r) => r[sorte]?.[l.cle]).map((r) => ({ uid: r.uid, nom: r.nom, qui: r.qui, ...r[sorte][l.cle] }));
      const ecarts = avis.flatMap((a) => ecartsAvis(sorte, l.app, a));
      const ps = new Set(avis.filter((a) => a.p !== "nsp").map((a) => a.p));
      if (ps.size > 1) ecarts.push(`Réponses différentes : ${avis.filter((a) => a.p !== "nsp").map((a) => `${a.nom} « ${a.p === "oui" ? "présent" : "absent"} »`).join(", ")}`);
      const es = new Set(avis.filter((a) => a.p === "oui" && a.e).map((a) => a.e));
      if (es.size > 1) ecarts.push(`États différents : ${avis.filter((a) => a.p === "oui" && a.e).map((a) => `${a.nom} « ${libelle(LIB[sorte], a.e).toLowerCase()} »`).join(", ")}`);
      return { ...l, avis, ecarts, statut: !avis.length ? "sans_reponse" : ecarts.length ? "ecart" : "accord" };
    });
    // Ajouts : absents de l'application, signalés par quelqu'un
    const ajouts = new Map();
    const connues = new Set(lignes.map((l) => l.cle));
    for (const r of reponses) {
      for (const a of r[sorte === "personnes" ? "ajoutsPersonnes" : "ajoutsVehicules"] || []) {
        const k = sorte === "personnes" ? clePersonneControle(a.nom) : cleVehiculeControle(a.nom);
        if (!k) continue;
        if (connues.has(k)) {
          // Ajouté alors qu'il était déjà dans la liste : compté comme un avis « présent »
          const l = lignes.find((x) => x.cle === k);
          if (l && !l.avis.some((x) => x.uid === r.uid)) {
            const av = { uid: r.uid, nom: r.nom, qui: r.qui, p: "oui", e: a.e, n: a.n };
            l.avis.push(av);
            l.ecarts.push(...ecartsAvis(sorte, l.app, av));
            l.statut = l.ecarts.length ? "ecart" : "accord";
          }
          continue;
        }
        const x = ajouts.get(k) || { cle: k, nom: a.nom, fonction: a.fonction || "", type: "", ajout: true, app: sorte === "personnes" ? { pointe: false } : { present: false }, sources: [], avis: [], ecarts: [], statut: "ecart" };
        x.avis.push({ uid: r.uid, nom: r.nom, qui: r.qui, p: "oui", e: a.e, n: a.n });
        ajouts.set(k, x);
      }
    }
    for (const x of ajouts.values()) x.ecarts.push(`Absent(e) de l'application : signalé(e) présent(e) par ${x.avis.map((a) => a.nom).join(", ")}`);
    const toutes = [...lignes, ...ajouts.values()];
    toutes.sort((a, b) => ({ ecart: 0, sans_reponse: 1, accord: 2 }[a.statut] - { ecart: 0, sans_reponse: 1, accord: 2 }[b.statut]) || String(a.nom).localeCompare(String(b.nom)));
    res[sorte] = { lignes: toutes, accord: toutes.filter((l) => l.statut === "accord").length, ecarts: toutes.filter((l) => l.statut === "ecart").length,
      sansReponse: toutes.filter((l) => l.statut === "sans_reponse").length, total: toutes.length };
  }
  return res;
}

/** Fusion de l'instantané pris au lancement et des données de l'application au moment du comparatif */
export function fusionnerInstantanes(ancien, frais) {
  const res = { site: ancien?.site || frais?.site || "" };
  for (const sorte of ["personnes", "vehicules"]) {
    const m = new Map((ancien?.[sorte] || []).map((l) => [l.cle, { ...l, app: sorte === "personnes" ? { ...l.app, pointe: false, etat: "", affecte: false, planning: false } : { ...l.app, present: false, etat: "", affecte: false, parc: false }, sources: [] }]));
    for (const l of frais?.[sorte] || []) m.set(l.cle, { ...(m.get(l.cle) || {}), ...l });
    res[sorte] = [...m.values()];
  }
  return res;
}

/** Sites proposés à une personne invitée : ceux où elle est valideur / suppléant, son site du jour, ses sites cochés */
export function sitesDeLInvite({ uid, cfgPointage = {}, cfgOps = {}, siteDuJour = "" }) {
  const s = new Set();
  for (const cle of ["validateursSites", "suppleantsSites"]) {
    for (const [n, l] of Object.entries(cfgPointage?.[cle] || {})) if (n !== "*" && (l || []).some((x) => x.uid === uid)) s.add(site(n));
  }
  if (siteDuJour && siteDuJour !== "Hors site") s.add(site(siteDuJour));
  if (!s.size) {
    const sup = (cfgOps?.superviseurs || []).find((x) => x.uid === uid);
    const cochés = (sup?.sites || []).map(site);
    if (cochés.length && cochés.length <= 3) cochés.forEach((x) => s.add(x));
  }
  return [...s].filter(Boolean);
}

/** Message de la notification urgente */
export function messageControle({ sites = [], echeance = ECHEANCE_CONTROLE, relance = false }) {
  const ou = sites.length ? (sites.length === 1 ? sites[0] : `${sites.slice(0, -1).join(", ")} et ${sites.at(-1)}`) : "tous les sites";
  return {
    titre: relance ? "RAPPEL URGENT — Contrôle des sites" : "URGENT — Contrôle des sites aujourd'hui",
    corps: `${relance ? "Vous n'avez pas encore répondu. " : ""}Confirmez avant ${echeance.replace(":", " h ")} le personnel et les camions de ${ou} : présent ou non, au travail ou non. Un comparatif sera fait site par site avec l'application.`,
    tag: "controle-sites",
  };
}

/** Lignes du tableur du comparatif */
export function lignesExportComparatif(comparatifs) {
  const lignes = [["Site", "Sorte", "Nom", "Fonction / type", "Application", "Réponses", "Statut", "Écarts"]];
  for (const [s, c] of Object.entries(comparatifs)) {
    for (const sorte of ["personnes", "vehicules"]) {
      for (const l of c[sorte]?.lignes || []) {
        const app = l.ajout ? "Absent de l'application" : sorte === "personnes"
          ? (l.app.pointe ? `Pointé(e) · ${libelle(ETATS_PERSONNE, l.app.etat)}` : [l.app.affecte && "Affecté(e)", l.app.planning && "Planning"].filter(Boolean).join(", ") || "—")
          : (l.app.present ? `Sur le site · ${libelle(ETATS_VEHICULE, l.app.etat)}` : [l.app.affecte && "Affecté", l.app.parc && "Maintenance"].filter(Boolean).join(", ") || "—");
        const avis = l.avis.map((a) => `${a.nom} : ${libelle(PRESENCES, a.p)}${a.e ? ` (${libelle(LIB[sorte], a.e)})` : ""}${a.n ? ` — ${a.n}` : ""}`).join(" | ");
        lignes.push([s, sorte === "personnes" ? "Personnel" : "Camion / engin", l.nom, l.fonction || l.type || "", app, avis,
          l.statut === "accord" ? "D'accord" : l.statut === "ecart" ? "Écart" : "Sans réponse", l.ecarts.join(" ; ")]);
      }
    }
  }
  return lignes;
}
