// =============================================================
// Plan complet de maintenance préventive par engin (v575, Mme SOULAMA, 23/12/2026 : fichier
// « Plan_maintenance_preventive_LS.xlsx », choix « Plan complet par engin »).
// - planEnginsPreventif : pour chaque engin du registre, le dernier compteur, le kilométrage (ou les heures) par jour,
//   les dernières vidanges et les travaux du plan déjà notés « faits ». L'application calcule le plan et les échéances
//   (shared/maintenance/plan-preventif.js) : la réponse reste petite.
// - noterPreventif : la Maintenance note un ou plusieurs travaux faits (date, compteur, observation).
// Collection mnt_preventif/{engin} { engin, faits: { [action]: { date, ms, compteur, par, parUid, note, at } }, histo }
// lue et écrite par ces commandes seulement : aucune règle à publier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { horloge } from "./shared/pointage/index.js";
import { fusionnerRegistre } from "./shared/maintenance/registre.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { peutDeclarerRepare } from "./shared/maintenance/reparation.js";
import { planDeLEngin, actionsDuPlan, controlerFait, libelleAction } from "./shared/maintenance/plan-preventif.js";
import { chargerBasePreventif } from "./rapports-maintenance.js";

const db = () => getFirestore();
class Erreur extends Error { constructor(code, m) { super(m); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new Erreur(code, m); };
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const MESSAGE_NOTER_RESERVE = "Noter un travail du plan est réservé à la Maintenance, à Loïc et à la Direction.";
const MAX_HISTO = 300;

async function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const profil = t.t === true ? {} : ((await db().doc(`utilisateurs/${request.auth.uid}`).get()).data() || {});
  return { uid: request.auth.uid, roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true, nom: t.t === true ? "SUPPORT TECHNIQUE" : (profil.nom || t.name || "") };
}
const configOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data() || {});

/** Compteurs et travaux notés de toute la flotte */
async function planEnginsPreventif(request) {
  const u = await compte(request);
  const cfg = await configOps();
  if (!(u.roleMaintenance || u.roleCaisse || u.support || peutDeclarerRepare(u, cfg))) refus("Accès réservé aux comptes de l'entreprise.", "permission-denied");
  const maintenant = Date.now();
  const { registre, plan, vidanges, faits, siteDe } = await chargerBasePreventif(maintenant);
  const parCle = new Map(plan.map((p) => [cle(p.engin.id), p]));
  const engins = registre.map((e) => {
    const k = cle(e.id);
    const p = parCle.get(k);
    const cles = [e.id, ...(e.alias || [])].map(cle);
    const vid = vidanges.filter((v) => cles.includes(v.cle)).sort((a, b) => b.ms - a.ms).slice(0, 3)
      .map((v) => ({ ms: v.ms, valeur: Number.isFinite(v.valeur) ? v.valeur : null, par: v.par || "" }));
    return {
      id: e.id, site: siteDe(e.id), faits: faits.get(k) || {}, vidanges: vid,
      compteur: p?.dernier ? { valeur: p.dernier.valeur, ms: p.dernier.ms, date: p.dernier.date } : null,
      moyenne: p?.moyenne?.moyenne ?? null,
    };
  });
  return { engins, maintenant, aujourdhui: horloge(maintenant).date, peutNoter: peutDeclarerRepare(u, cfg) };
}

/** Noter un ou plusieurs travaux du plan comme faits */
async function noterPreventif(request) {
  const u = await compte(request);
  const cfg = await configOps();
  if (!peutDeclarerRepare(u, cfg)) refus(MESSAGE_NOTER_RESERVE, "permission-denied");
  const v = request.data || {};
  const regDoc = (await db().doc("mnt_config/parc").get()).data() || {};
  const engin = fusionnerRegistre(regDoc.fiches || {}).find((e) => !e.retire && [e.id, ...(e.alias || [])].map(cle).includes(cle(v.engin)));
  if (!engin) refus("Engin introuvable dans le registre du parc.", "not-found");
  const plan = planDeLEngin(engin);
  const actions = actionsDuPlan(plan);
  const idsPermis = new Set(actions.filter((a) => !a.routine).map((a) => a.id));
  const aujourdhui = horloge(Date.now()).date;
  const choix = [...new Set((Array.isArray(v.actions) ? v.actions : []).map(String))];
  const compteur = v.compteur === "" || v.compteur == null ? null : Math.round(Number(String(v.compteur).replace(/\s/g, "").replace(",", ".")));
  const ko = controlerFait({ date: v.date, compteur, actions: choix }, { aujourdhui, idsPermis });
  if (ko) refus(ko, "invalid-argument");
  const note = String(v.note || "").trim().slice(0, 300);
  const at = Date.now();
  const fait = { date: v.date, ms: Date.parse(`${v.date}T12:00:00Z`), compteur, unite: plan.unite, par: u.nom, parUid: u.uid, note, at };
  const libelles = choix.map((id) => { const a = actions.find((x) => x.id === id); return libelleAction(a.point, a); });
  const ref = db().doc(`mnt_preventif/${cle(engin.id)}`);
  await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    const faits = { ...(d.faits || {}) };
    for (const id of choix) {
      // Un travail noté plus ancien que celui déjà enregistré ne le remplace pas (il reste dans l'historique)
      if (!faits[id] || faits[id].ms <= fait.ms) faits[id] = fait;
    }
    const histo = [{ at, par: u.nom, date: v.date, compteur, actions: choix, libelles, note }, ...(d.histo || [])].slice(0, MAX_HISTO);
    tx.set(ref, { engin: engin.id, faits, histo, majLe: at }, { merge: false });
  });
  return { ok: true, engin: engin.id, notes: choix.length };
}

/** Historique des travaux notés d'un engin */
async function historiquePreventif(request) {
  await compte(request);
  const d = (await db().doc(`mnt_preventif/${cle(request.data?.engin)}`).get()).data() || {};
  return { histo: (d.histo || []).slice(0, 100) };
}

export const COMMANDES_PLAN_PREVENTIF = { planEnginsPreventif, noterPreventif, historiquePreventif };
