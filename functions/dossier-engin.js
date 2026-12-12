// =============================================================
// Module Flotte (12/12/2026) : dossier complet d'un engin, lu par le serveur pour ne pas ouvrir au téléphone les
// journées de pointage ni les demandes des autres (règles inchangées). Commande `dossierEngin` { immat } :
//   conduite (convois / journées de production des 400 derniers jours + journées de pointage sur l'engin),
//   sites (affectations des Opérations, en cours et passées), états de la Maintenance et immobilisations,
//   dépenses (demandes de la Caisse et demandes d'achat de la Maintenance).
// Les saisies de la Maintenance, le stock et les pneus sont déjà chargés par l'application et lus sur le téléphone.
// Logique : shared/flotte/dossier.js.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { fusionnerConfigOps, cleVehiculeOps } from "./shared/operations/index.js";
import { cleMateriel } from "./shared/maintenance/etats.js";
import { plateKey } from "./shared/maintenance/parc-base.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { accesFlotte, ecrituresEngin, clesEngin, conduiteEngin, sitesEngin, depensesEngin } from "./shared/flotte/dossier.js";

const db = () => getFirestore();
class ErreurFlotte extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurFlotte(code, m); };
const JOURS_CONDUITE = 400;
const morceaux = (liste, n) => { const r = []; for (let i = 0; i < liste.length; i += n) r.push(liste.slice(i, i + n)); return r; };

/** Lecture tolérante : une requête qui échoue (index absent…) n'empêche pas le reste du dossier */
async function lire(etiquette, fn, manques) {
  try { return await fn(); } catch (e) { console.error(`dossierEngin ${etiquette} :`, e.message); manques.push(etiquette); return []; }
}
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));

async function requetesIn(collection, champ, valeurs, op = "in", taille = 30) {
  const res = new Map();
  for (const lot of morceaux(valeurs, taille)) {
    const s = await db().collection(collection).where(champ, op, lot).get();
    s.docs.forEach((d) => res.set(d.id, { id: d.id, ...d.data() }));
  }
  return [...res.values()];
}

async function dossierEngin(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!accesFlotte(u, cfgOps)) refus("Module Flotte réservé à la Direction, aux finances, à la Maintenance et aux Opérations.", "permission-denied");

  const demande = plateKey(request.data?.immat);
  if (!demande) refus("Engin non précisé.");
  const registre = fusionnerRegistre((await db().doc("mnt_config/parc").get()).data()?.fiches || {});
  const engin = registre.find((e) => [e.id, ...(e.alias || [])].some((x) => plateKey(x) === demande)) || { id: String(request.data.immat).toUpperCase(), alias: [] };
  const ecritures = ecrituresEngin(engin);
  const cles = clesEngin(engin);
  const variantes = [...new Set([...ecritures, ...[...cles]])].slice(0, 30);
  const manques = [];
  const depuis = Date.now() - JOURS_CONDUITE * 86400000;

  const [convois, joursMatin, joursChangement, mouvements, affectations, etat, historique, episodes, demandesCaisse, demandesCamion, achats, achatsMulti] = await Promise.all([
    lire("convois", async () => docs(await db().collection("ops_convois").where("departAt", ">=", depuis).get()), manques),
    lire("pointage", () => requetesIn("pointage_jours", "details.vehicule", variantes), manques),
    lire("pointage (changement de camion)", () => requetesIn("pointage_jours", "soir.changement.vehicule", variantes), manques),
    lire("affectations passées", () => requetesIn("ops_mouvements", "cle", [...new Set(ecritures.map(cleVehiculeOps))]), manques),
    lire("affectation en cours", async () => (await Promise.all([...new Set(ecritures.map(cleVehiculeOps))].map((k) => db().doc(`ops_affectations/${k}`).get())))
      .filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() })), manques),
    lire("état Maintenance", async () => { const s = await db().doc(`mnt_parc/${cleMateriel(engin.id)}`).get(); return s.exists ? [s.data()] : []; }, manques),
    lire("historique des états", () => requetesIn("mnt_historique", "cle", [...cles]), manques),
    lire("immobilisations", () => requetesIn("mnt_episodes", "cle", [...cles]), manques),
    lire("demandes de la Caisse", () => requetesIn("demandes", "camions", ecritures.slice(0, 10), "array-contains-any", 10), manques),
    lire("demandes de la Caisse (anciennes)", () => requetesIn("demandes", "camion", variantes), manques),
    lire("demandes d'achat", () => requetesIn("mnt_demandes", "immat", variantes), manques),
    lire("demandes d'achat (plusieurs matériels)", () => requetesIn("mnt_demandes", "immats", ecritures.slice(0, 10), "array-contains-any", 10), manques),
  ]);

  const jours = [...new Map([...joursMatin, ...joursChangement].map((j) => [j.id, j])).values()];
  const conduite = conduiteEngin({ convois, jours, cles }).slice(0, 600);
  const affectation = affectations.find((a) => a.statut === "actif") || null;
  const sites = sitesEngin({ mouvements, affectation }).slice(0, 200);
  const unique = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
  const depenses = depensesEngin({ demandes: unique([...demandesCaisse, ...demandesCamion]), achats: unique([...achats, ...achatsMulti]) });
  const e0 = etat[0] || null;
  return {
    engin: { id: engin.id, alias: engin.alias || [], famille: engin.famille || "", marque: engin.marque || "", compteur: engin.compteur || null, attelage: engin.attelage || "",
      retire: engin.retire || null, sousTraitant: affectation?.sousTraitant || null },
    etat: e0 ? { etat: e0.etat || null, site: e0.site || null, depuis: e0.depuis || e0.majLe || null, motif: e0.motif || "", episode: e0.episode || null } : null,
    conduite,
    sites,
    historiqueEtats: historique.map((h) => ({ de: h.de || null, vers: h.vers || null, at: h.effectifLe || h.enregistreLe || null, motif: h.motif || "", par: h.par?.nom || h.par || "", site: h.site || "" }))
      .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 200),
    immobilisations: episodes.map((x) => ({ debut: x.debut || null, fin: x.fin || null, motifs: (x.motifs || []).map((m) => m.motif).filter(Boolean), site: x.site || "" }))
      .sort((a, b) => (b.debut || 0) - (a.debut || 0)).slice(0, 100),
    depenses: { ...depenses, lignes: depenses.lignes.slice(0, 300) },
    manques,
    depuis,
  };
}

export const COMMANDES_FLOTTE = { dossierEngin };
