// =====================================================================
// DÉMONSTRATION CHAUFFEUR (v542, demande de Mme SOULAMA du 21/12/2026) : « faire un profil chauffeur fictif au nom
// de Landry afin qu'il fasse une démonstration ; tout ce qu'il rentrera sera fictif ».
// Le superviseur garde son compte ; l'espace chauffeur s'ouvre avec un chauffeur fictif. Tant que la démonstration est
// ouverte, AUCUNE commande ne part au serveur (appeler → simulerCommande) et aucune photo n'est envoyée : tout reste
// dans la mémoire de ce navigateur (sessionStorage), effacé en quittant. Seule exception : le dernier relevé de
// compteur d'un camion (lecture, rien n'est écrit), pour montrer le contrôle du kilométrage.
// =====================================================================
import { joursPersonne, totauxJours, journalDuMois, debutFenetre } from "../../functions/shared/jours-travailles.js";

let actif = null; // { uid réel, uidDemo, nom }
const abonnes = new Set();

const CLE = (uid) => `ls-demo-${uid}`;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const decaler = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Commandes de lecture qui peuvent partir au serveur pendant la démonstration (elles n'écrivent rien) */
const LECTURES_PERMISES = new Set(["dernierCompteurPointage"]);

export const demoActive = () => !!actif;
export const uidDemo = (uid) => `demo-${uid}`;

function etatVide(nom, site) {
  // Quelques journées passées pour que « Mes jours et rations » ne soit pas vide
  const auj = aujourdhui();
  const jours = [];
  const modele = [
    [-1, "en_fonction_camion"], [-2, "en_fonction_camion"], [-3, "sans_camion"], [-4, "repos"], [-5, "en_fonction_camion"],
  ];
  for (const [n, situation] of modele) {
    const date = decaler(auj, n);
    jours.push({
      id: `demo_${date}`, date, situation, site, nom, fonction: "CHAUFFEUR", etat: "validee", service: "jour",
      details: situation === "en_fonction_camion" ? { vehicule: "DEMO-001", compteur: 120000 + n * 150, unite: "km" } : situation === "sans_camion" ? { motif: "Agent de bennage" } : {},
      soir: situation === "en_fonction_camion" ? { etat: "declaree", compteurFin: 120150 + n * 150, journee: { reponse: "oui", complete: true } } : undefined,
      decision: { par: { nom: "Superviseur (démonstration)" }, at: Date.parse(`${date}T18:00:00Z`) },
      declaration: { recuLe: Date.parse(`${date}T07:10:00Z`), par: { nom } },
    });
  }
  const versements = jours.filter((j) => j.situation !== "repos").map((j) => ({
    id: `v_${j.date}`, date: j.date, libelle: "Ration (démonstration)", montant: j.situation === "en_fonction_camion" ? 5000 : 5000,
  }));
  return { jours, demandes: [], versements, compteur: 0 };
}

function lire() {
  if (!actif) return null;
  try { const s = JSON.parse(sessionStorage.getItem(CLE(actif.uid)) || "null"); if (s?.jours) return s; } catch { /* rien */ }
  const s = etatVide(actif.nom, actif.site);
  ecrire(s);
  return s;
}
function ecrire(s) {
  if (!actif) return;
  try { sessionStorage.setItem(CLE(actif.uid), JSON.stringify(s)); } catch { /* stockage plein : la démo continue en mémoire */ }
  for (const f of abonnes) f(s);
}

/** Ouvre la démonstration pour ce compte ; renvoie la session fictive du chauffeur */
export function demarrerDemo(session, { site = "Tongon" } = {}) {
  const prenom = String(session?.nom || "").split(/\s+/).filter(Boolean).pop() || "";
  const nom = `CHAUFFEUR DÉMO ${prenom}`.trim();
  actif = { uid: session.uid, uidDemo: uidDemo(session.uid), nom, site };
  lire();
  return {
    uid: actif.uidDemo, nom, roleMaintenance: null, roleCaisse: null, terrain: true, actif: true, demo: true,
    poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS",
  };
}

export function arreterDemo() { actif = null; abonnes.clear(); }

/** Efface tout ce qui a été saisi pendant la démonstration */
export function recommencerDemo() {
  if (!actif) return;
  try { sessionStorage.removeItem(CLE(actif.uid)); } catch { /* rien */ }
  ecrire(etatVide(actif.nom, actif.site));
}

/** Montre ce que fait le superviseur : la journée du jour passe « confirmée » */
export function confirmerJourneeDemo() {
  const s = lire();
  const j = s?.jours.find((x) => x.date === aujourdhui());
  if (!j) return false;
  j.etat = "validee";
  j.decision = { par: { nom: "Superviseur (démonstration)" }, at: Date.now() };
  ecrire(s);
  return true;
}

/** Journées du chauffeur fictif (plus récentes d'abord), comme suivreMesJours */
export function suivreJoursDemo(callback) {
  const envoyer = (s) => callback([...(s?.jours || [])].sort((a, b) => b.date.localeCompare(a.date)));
  abonnes.add(envoyer);
  envoyer(lire());
  return () => abonnes.delete(envoyer);
}

/** Photo « envoyée » : gardée dans le navigateur seulement */
export function photoDemo(blob) {
  const id = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  let url = "";
  try { url = URL.createObjectURL(blob); } catch { /* rien */ }
  return { id, path: `demo/${id}.jpg`, url, at: Date.now() };
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const refus = (message) => Object.assign(new Error(message), { code: "failed-precondition" });

function nouvelleDemande(s, typeNom, total, objet) {
  s.compteur = (s.compteur || 0) + 1;
  const num = `DEMO-${String(s.compteur).padStart(3, "0")}`;
  s.demandes.unshift({ id: num, num, typeNom, total: Number(total) || 0, objet, date: aujourdhui(), etat: "attente", libelle: "En attente de validation (démonstration : rien n'est envoyé)" });
  return num;
}

/**
 * Remplace le serveur pendant la démonstration. `appelServeur` sert seulement aux lectures permises.
 * Toute autre commande est simulée : elle répond comme le serveur, sans rien écrire.
 */
export async function simulerCommande(type, data = {}, appelServeur) {
  if (LECTURES_PERMISES.has(type) && appelServeur) return appelServeur(type, data);
  await attendre(350);
  const s = lire();
  const auj = aujourdhui();
  const nom = actif?.nom || "CHAUFFEUR DÉMO";
  switch (type) {
    case "declarerSituation": {
      const date = data.datePassee || auj;
      const ancien = s.jours.find((j) => j.date === date);
      if (ancien && ancien.etat !== "retournee" && !data.corriger && !data.second) throw refus("Vous avez déjà pointé aujourd'hui (démonstration).");
      const details = {
        ...(data.vehicule ? { vehicule: String(data.vehicule).toUpperCase(), compteur: data.compteur === "" ? "" : Number(data.compteur), unite: data.unite === "h" ? "h" : "km" } : {}),
        ...(data.motif ? { motif: data.motif } : {}), ...(data.lieu ? { lieu: data.lieu } : {}), ...(data.commentaire ? { commentaire: data.commentaire } : {}),
        ...(data.superviseurCommission ? { superviseurCommission: data.superviseurCommission } : {}), ...(data.camionPartage ? { camionPartage: data.camionPartage } : {}),
      };
      const bloc = {
        situation: data.situation, site: data.site, precisionSite: data.precisionSite || "", service: data.service || "jour", details,
        photo: data.photo || null, photoAgent: data.photoAgent || null, photoImmat: data.photoImmat || null, gps: data.gps || null, etat: "declaree",
        declaration: { recuLe: Date.now(), par: { uid: actif?.uidDemo, nom }, assiste: false, heureAppareil: data.heureAppareil || Date.now() },
      };
      if (data.second && ancien) ancien.second = bloc;
      else {
        const j = { id: `demo_${date}`, date, nom, fonction: "CHAUFFEUR", uid: actif?.uidDemo, ...(ancien?.second ? { second: ancien.second } : {}), ...bloc,
          histo: [...(ancien?.histo || []), { at: Date.now(), par: { nom }, action: data.corriger ? "Pointage corrigé (démonstration)" : "Situation déclarée (démonstration)" }] };
        s.jours = [j, ...s.jours.filter((x) => x.date !== date)];
      }
      ecrire(s);
      return { ok: true };
    }
    case "declarerFinDeJournee": {
      const date = data.veille ? decaler(auj, -1) : auj;
      const j = s.jours.find((x) => x.date === date);
      if (!j) throw refus("Pointez d'abord votre arrivée du matin (démonstration).");
      const soir = {
        etat: "declaree", compteurFin: data.compteurFin === "" || data.compteurFin == null ? null : Number(data.compteurFin), motifEcart: data.motifEcart || "",
        ...(data.changement ? { changement: data.changement } : {}), ...(data.journee ? { journee: data.journee } : {}),
        panne: !!(data.journee?.panne && data.journee?.empeche), commentaire: data.commentaire || "", photo: data.photo || null, gps: data.gps || null,
        declaration: { recuLe: Date.now(), par: { nom } },
      };
      if (data.second && j.second) j.second.soir = soir; else j.soir = soir;
      ecrire(s);
      return { ok: true };
    }
    case "declarerPanneTerrain":
      return { ok: true, roule: data.roule === true, numero: "PAN-DEMO-0001" };
    case "signalerEpiManquant":
      return { ok: true };
    case "demanderTransportTerrain": {
      const num = nouvelleDemande(s, "Transport du personnel", data.montant, data.trajet);
      ecrire(s);
      return { ok: true, num };
    }
    case "demanderAvanceTerrain": {
      const num = nouvelleDemande(s, data.sorte === "pret" ? "Prêt salarié" : "Avance sur salaire", data.montant, data.motif);
      ecrire(s);
      return { ok: true, num };
    }
    case "monEspaceTerrain": {
      const mois = auj.slice(0, 7);
      const duMois = s.jours.filter((j) => j.date.startsWith(mois));
      const versements = (s.versements || []).filter((v) => v.date.startsWith(mois));
      return {
        ok: true, mois,
        resume: { jours: duMois.length, confirmes: duMois.filter((j) => j.etat === "validee").length, rations: versements.reduce((t, v) => t + v.montant, 0) },
        pointages: [...s.jours].sort((a, b) => b.date.localeCompare(a.date)).map((j) => ({ id: j.id, date: j.date, situation: j.situation, site: j.site, etat: j.etat })),
        versements: [...(s.versements || [])].sort((a, b) => b.date.localeCompare(a.date)),
        demandes: s.demandes,
      };
    }
    case "joursTravaillesPersonne": {
      const depuis = debutFenetre(auj);
      const pointages = s.jours.map((j) => ({ ...j, cle: "demo" }));
      const r = joursPersonne({ cases: [], pointages, depuis, aujourdhui: auj });
      const mois = /^\d{4}-\d{2}$/.test(String(data.mois || "")) ? data.mois : auj.slice(0, 7);
      const journal = journalDuMois({ cases: [], pointages, conges: [], mois, aujourdhui: auj });
      return { ok: true, nom, depuis, aujourdhui: auj, jours: r.jours, prevus: 0, total: totauxJours(r.jours).total,
        ceMois: totauxJours(r.jours.filter((j) => j.date.startsWith(auj.slice(0, 7)))).total, journal };
    }
    case "monDossierAdministratif":
      return {
        ok: true, montee: { statut: "sur_site", site: actif?.site || "Tongon", detail: "Démonstration : informations fictives." },
        identite: { nom, poste: "Chauffeur", site: actif?.site || "Tongon", matricule: "DEMO-0001", dateEntree: "2026-01-05" },
        fichesPaie: [], documents: [],
      };
    // Questions du matin : posées pour la démonstration
    case "epiPointage":
    case "securitePointage":
      return { ok: true, aRepondre: true };
    case "reparationsPourPointage":
      return { ok: true, obligatoires: [], facultatives: [], enPanne: null };
    case "piecesPointage":
      return { ok: true, etat: null };
    case "apercuAnnonce":
      return { ok: true, role: false };
    case "listerBennages":
      return { ok: true, bennages: [], liste: [] };
    case "definirCodePersonnel":
    case "deverrouillerModule":
      return { ok: true };
    default:
      // Toute autre action : rien n'est envoyé, réponse vide
      return { ok: true, demo: true };
  }
}
