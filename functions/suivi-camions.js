// =============================================================
// Confirmation des camions par l'agent de suivi des convois (Mme SOULAMA, 29/12/2026) : colonne « Suivi » de la liste du
// site des Opérations. À chaque coche, l'agent dit si le camion a travaillé à 100 % ou s'il est tombé en panne.
// Lu et écrit par commandes (ops_suivi_camions) : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { fusionnerConfigOps, accesOps } from "./shared/operations/index.js";
import { horloge } from "./shared/pointage/index.js";
import { siteActuel } from "./shared/sites.js";
import { controlerSuiviCamion, nettoyerSuiviCamion, peutConfirmerSuiviCamion, idSuiviCamion, messagePanneSuivi, estProblemeSuivi, problemeDe, urgentSuivi } from "./shared/operations/suivi-camions.js";
import { appliquerSuiviAuxBons } from "./bons.js";
import { prevenir } from "./arrivees.js";

const db = () => getFirestore();
class ErreurSuivi extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurSuivi(code, m); };
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || null, roleCaisse: t.c || null, support: t.t === true };
}
const lireCfg = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());

/** Confirmations du jour (toute la liste, ou un site) et droit de confirmer */
async function confirmationsSuiviCamions(request) {
  const u = utilisateur(request);
  const cfg = await lireCfg();
  if (!accesOps(u, cfg) && !peutConfirmerSuiviCamion(u, cfg)) refus("Réservé aux Opérations.", "permission-denied");
  const date = String(request.data?.date || horloge(Date.now()).date).slice(0, 10);
  const snap = await db().collection("ops_suivi_camions").where("date", "==", date).get();
  const confirmations = snap.docs.map((d) => {
    const x = d.data();
    return { immat: x.immat, site: x.site || "", statut: x.statut, probleme: x.probleme || (x.statut === "panne" ? "panne" : ""), motif: x.motif || "", moment: x.moment || "", lieu: x.lieu || "", service: x.service || "jour", bon: x.bon || null, par: x.par || null, at: x.at || null, changements: (x.histo || []).length };
  });
  return { date, confirmations, peut: peutConfirmerSuiviCamion(u, cfg) };
}

/** L'agent de suivi confirme un camion : 100 % ou tombé en panne (la panne prévient la Maintenance et les Opérations) */
async function confirmerSuiviCamion(request) {
  const u = utilisateur(request);
  const cfg = await lireCfg();
  if (!peutConfirmerSuiviCamion(u, cfg)) refus("Réservé à l'agent de suivi des convois (Opérations › Paramètres › Agents de suivi des convois) et à la Direction.", "permission-denied");
  const v = request.data || {};
  const err = controlerSuiviCamion(v, horloge(Date.now()).date);
  if (err) refus(err, "invalid-argument");
  const c = nettoyerSuiviCamion(v);
  c.site = siteActuel(c.site) || c.site;
  const ref = db().doc(`ops_suivi_camions/${idSuiviCamion(c.date, c.immat)}`);
  const at = Date.now();
  const par = { uid: u.uid, nom: u.nom };
  let avant = null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    avant = s.exists ? s.data() : null;
    const histo = avant ? FieldValue.arrayUnion({ at, par, avant: { statut: avant.statut, probleme: avant.probleme || "", motif: avant.motif || "", par: avant.par || null, at: avant.at || null } }) : [];
    tx.set(ref, { ...c, par, at, histo }, { merge: true });
  });
  // v623 : convoi fait du début à la fin → bon attendu (immatriculation, date, service, heure) ; un problème retire la confirmation
  let bon = null;
  try {
    bon = await appliquerSuiviAuxBons({ date: c.date, plaque: c.immat, site: c.site, service: c.service, suivi: c.statut === "complet" ? { statut: "complet", par, at } : null });
    if (bon) await ref.set({ bon: { cle: bon.cle, libelle: bon.libelle, heure: bon.heure, statut: bon.statut } }, { merge: true });
  } catch (e) { console.error("Bon du suivi :", e.message); }
  // Un problème (nouveau, ou d'un autre type) prévient la Maintenance, les responsables, les coordinateurs et les superviseurs du site
  if (c.statut === "probleme" && (!estProblemeSuivi(avant) || problemeDe(avant) !== c.probleme)) {
    try {
      const { destinatairesImmobilisation } = await import("./immobilisations.js");
      const dest = await destinatairesImmobilisation();
      const uids = [...dest.centraux, ...(dest.parSite.get(c.site) || []),
        ...cfg.superviseurs.filter((s) => (s.sites || []).includes(c.site)).map((s) => s.uid), ...cfg.coordinateurs.map((x) => x.uid), ...(cfg.responsables || []).map((x) => x.uid)];
      await prevenir([...new Set(uids)].filter((x) => x && x !== u.uid), { ...messagePanneSuivi(c, u.nom || "L'agent de suivi"), url: "/?module=operations", tag: `suivi-camion-${idSuiviCamion(c.date, c.immat)}`, urgent: urgentSuivi(c) }, "operations");
    } catch { /* la confirmation est enregistrée même si la notification échoue */ }
  }
  return { ok: true, ...c, par, at, change: !!avant, bon };
}

export const COMMANDES_SUIVI_CAMIONS = { confirmationsSuiviCamions, confirmerSuiviCamion };
