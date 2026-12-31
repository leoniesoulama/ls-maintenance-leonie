// =============================================================
// Démission et préavis (Mme SOULAMA, 31/12/2026). Données sur la fiche RH :
//   rh_salaries/{matricule}.demission { statut, recueLe, dateDemandee, option, preavisMois, dateFin, note, liste { k: { fait,
//     at, par, note } }, alertes { palier: date }, par, at, histo, sortieLe, annulation }
//   utilisateurs/{uid}.finContrat { statut, dateFin, matricule } : lu par le contrôle central des validations
//   (pointage-discipline.js) : à partir de la veille de la fin, plus de validation.
// Chaque jour (6 h 15) : compte à rebours à la Direction et à la RH ; le lendemain de la fin, sortie faite d'office.
// Gestionnaires RH seulement (RAF, Direction, support, habilités RH), module RH déverrouillé.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  OPTIONS_DEMISSION, LISTE_SORTIE, nettoyerDemission, controlerDemission, etatDemission, palierDu, messageCompteARebours, finPreavis,
} from "./shared/rh/demissions.js";
import { gestionnaire, uidDuSalarie, executerSortie } from "./rh-dossiers.js";
import { prevenir, destinataires } from "./arrivees.js";
import { horloge } from "./shared/pointage/index.js";

const db = () => getFirestore();
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (message, code = "failed-precondition") => { throw new HttpsError(code, message); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => horloge().date;
const dateFr = (d) => String(d || "").split("-").reverse().join("/");
const SYSTEME = { uid: "application", nom: "Application LS (fin de contrat après démission)", support: true, roleCaisse: null };

async function ficheRH(matricule) {
  const ref = db().doc(`rh_salaries/${texte(matricule, 20)}`);
  const snap = await ref.get();
  if (!snap.exists) refus("Fiche introuvable.", "not-found");
  return { ref, s: snap.data() };
}
/** Recopie la fin de contrat sur le compte de l'application (contrôle des validations) */
async function marquerCompte(s, demission) {
  const uid = await uidDuSalarie(s).catch(() => null);
  if (!uid) return null;
  await db().doc(`utilisateurs/${uid}`).set({
    finContrat: demission && demission.statut === "en_cours" ? { statut: "en_cours", dateFin: demission.dateFin, matricule: s.matricule } : null,
  }, { merge: true });
  return uid;
}
async function uidsDirection() {
  const snap = await db().collection("utilisateurs").where("roleCaisse", "==", "DG").get();
  return snap.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
}

async function enregistrerDemissionRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const { ref, s } = await ficheRH(v.matricule);
  if (s.statut === "sorti") refus("Cette personne est déjà sortie de l'entreprise.");
  const d = nettoyerDemission(v);
  const err = controlerDemission(d, { aujourdhui: aujourdhui() });
  if (err) refus(err, "invalid-argument");
  const avant = s.demission?.statut === "en_cours" ? s.demission : null;
  const motif = texte(v.motif, 300);
  if (avant && motif.length < 4) refus("La démission est déjà enregistrée : indiquez le motif de la modification.", "invalid-argument");
  const now = Date.now();
  const demission = {
    ...(avant || {}), ...d, statut: "en_cours", par: avant?.par || signature(u), at: avant?.at || now, majLe: now,
    liste: avant?.liste || {}, alertes: avant && avant.dateFin === d.dateFin ? avant.alertes || {} : {},
    histo: [...(avant?.histo || []), { at: now, par: signature(u), action: avant ? `Modifiée : fin le ${dateFr(d.dateFin)} (${OPTIONS_DEMISSION[d.option]})` : `Enregistrée : fin le ${dateFr(d.dateFin)} (${OPTIONS_DEMISSION[d.option]})`, ...(motif ? { motif } : {}) }],
  };
  await ref.update({ demission, majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Démission : fin du contrat le ${dateFr(d.dateFin)}` }) });
  const uid = await marquerCompte(s, demission);
  const direction = await uidsDirection();
  const { rh } = await destinataires();
  await prevenir([...direction, ...rh].filter((x) => x !== u.uid), {
    titre: `Démission ${avant ? "modifiée" : "enregistrée"} : ${s.nom}`,
    corps: `${OPTIONS_DEMISSION[d.option]}. Fin du contrat le ${dateFr(d.dateFin)} (préavis prévu jusqu'au ${dateFr(finPreavis(d.recueLe, d.preavisMois))}). Ses droits de validation seront retirés la veille ; la sortie se fera d'office le lendemain.`,
    tag: `demission-${s.matricule}`,
  }, "rh").catch(() => {});
  return { ok: true, compte: !!uid, etat: etatDemission(demission, aujourdhui()) };
}

async function annulerDemissionRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const motif = texte(v.motif, 300);
  if (motif.length < 4) refus("Indiquez le motif de l'annulation (démission retirée, erreur de saisie…).", "invalid-argument");
  const { ref, s } = await ficheRH(v.matricule);
  if (s.demission?.statut !== "en_cours") refus("Aucune démission en cours.");
  const now = Date.now();
  const demission = { ...s.demission, statut: "annulee", annulation: { at: now, par: signature(u), motif }, histo: [...(s.demission.histo || []), { at: now, par: signature(u), action: "Annulée", motif }] };
  await ref.update({ demission, majLe: now });
  await marquerCompte(s, demission);
  return { ok: true };
}

async function cocherSortieRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const item = LISTE_SORTIE.find((x) => x.k === v.item);
  if (!item) refus("Point de la liste inconnu.", "invalid-argument");
  const { ref, s } = await ficheRH(v.matricule);
  if (!s.demission || s.demission.statut === "annulee") refus("Aucune démission enregistrée.");
  const now = Date.now();
  await ref.update({
    [`demission.liste.${item.k}`]: { fait: v.fait === true, at: now, par: signature(u), note: texte(v.note, 200) },
    "demission.histo": FieldValue.arrayUnion({ at: now, par: signature(u), action: `${v.fait === true ? "Coché" : "Décoché"} : ${item.libelle}` }),
  });
  return { ok: true };
}

/** Démissions en cours (et terminées depuis 60 jours) pour l'écran RH */
async function listerDemissionsRH(request) {
  await gestionnaire(request);
  const snap = await db().collection("rh_salaries").where("demission.statut", "in", ["en_cours", "terminee"]).get();
  const jour = aujourdhui();
  const limite = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const liste = snap.docs.map((d) => d.data()).filter((s) => s.demission.statut === "en_cours" || (s.demission.dateFin || "") >= limite)
    .map((s) => ({ matricule: s.matricule, nom: s.nom, poste: s.poste || "", site: s.site || "", demission: s.demission, etat: etatDemission(s.demission, jour) }))
    .sort((a, b) => (a.demission.dateFin || "").localeCompare(b.demission.dateFin || ""));
  return { ok: true, demissions: liste, liste: LISTE_SORTIE };
}

/** Chaque jour : compte à rebours, droits retirés la veille (rappel), sortie d'office le lendemain de la fin */
export async function tournerDemissions(jour = aujourdhui()) {
  const snap = await db().collection("rh_salaries").where("demission.statut", "==", "en_cours").get();
  if (snap.empty) return { traitees: 0 };
  const direction = await uidsDirection();
  const { rh } = await destinataires();
  let sorties = 0;
  for (const doc of snap.docs) {
    const s = doc.data();
    const d = s.demission;
    const etat = etatDemission(d, jour);
    if (!etat) continue;
    try {
      await marquerCompte(s, d);
      if (etat.sortieDue) {
        await executerSortie(SYSTEME, { matricule: s.matricule, date: d.dateFin, motif: "demission", observation: `Fin du contrat après démission (${OPTIONS_DEMISSION[d.option] || ""}), sortie faite d'office par l'application.` });
        await doc.ref.update({ "demission.statut": "terminee", "demission.sortieLe": Date.now() });
        await marquerCompte(s, { ...d, statut: "terminee" });
        await prevenir([...direction, ...rh], { titre: `Sortie faite : ${s.nom}`, corps: `Contrat terminé le ${dateFr(d.dateFin)}. Liste du personnel, planning, Opérations et compte de l'application mis à jour. Pensez au solde de tout compte et aux documents de fin de contrat.`, tag: `demission-sortie-${s.matricule}` }, "rh").catch(() => {});
        sorties += 1;
        continue;
      }
      const p = palierDu(d, jour, d.alertes || {});
      if (p !== null) {
        await prevenir([...direction, ...rh], { ...messageCompteARebours(s, d, p), tag: `demission-${s.matricule}-${p}` }, "rh").catch(() => {});
        await doc.ref.update({ [`demission.alertes.${p}`]: jour });
      }
    } catch (e) {
      console.error(`Démission ${s.matricule} :`, e.message);
    }
  }
  return { traitees: snap.size, sorties };
}

export const demissionsQuotidiennes = onSchedule({ schedule: "15 6 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", timeoutSeconds: 300 }, () => tournerDemissions());

export const COMMANDES_DEMISSIONS = { enregistrerDemissionRH, annulerDemissionRH, cocherSortieRH, listerDemissionsRH };
