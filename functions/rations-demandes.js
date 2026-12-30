// =============================================================
// Demande de ration par le chauffeur et programme sur le site (Mme SOULAMA, 29/12/2026) :
//   « la validation des rations se fera à partir de [la liste du site des Opérations], avec du surlignage pour un chauffeur
//     qui a fait sa demande de ration ; le superviseur clique sur plusieurs pour valider » ;
//   « cliquer sur la photo ou sur le nom pour voir son programme sur le site depuis qu'il est monté sur le site ».
// La demande est écrite sur la journée du Pointage (pointage_jours.demandeRation) : la liste du site la voit sans autre
// lecture. L'envoi en Caisse reste celui du Pointage (soumettreLotRations) ; il marque les demandes « envoyée ».
// =============================================================
import { blocageReparationPour } from "./reparations-blocage.js";
import { texteBlocageReparation } from "./shared/maintenance/reparation.js";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { controlerDemandeRation, debutSejour, programmeSejour } from "./shared/operations/liste-site.js";
import { fusionnerConfigOps, accesOps, clePersonneOps } from "./shared/operations/index.js";
import { fusionnerConfigPointage, horloge, estResponsableNomme } from "./shared/pointage/index.js";
import { debutAvecTransport } from "./shared/operations/arrivees-transport.js";
import { validateursDuSite, suppleantsDuSite, mobilesDuSite } from "./shared/pointage/validateurs.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { siteActuel } from "./shared/sites.js";
import { prevenir } from "./arrivees.js";

const db = () => getFirestore();
class ErreurDemande extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurDemande(code, m); };
function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || null, support: t.t === true };
}

/** Journée du jour de la personne connectée (par son compte, sinon par son nom) */
async function journeeDuJour(u, date) {
  const parUid = (await db().collection("pointage_jours").where("date", "==", date).where("uid", "==", u.uid).get()).docs;
  let docs = parUid;
  if (!docs.length && u.nom) docs = (await db().collection("pointage_jours").where("date", "==", date).where("nom", "==", u.nom).get()).docs;
  const liste = docs.map((d) => ({ id: d.id, ...d.data() }));
  return liste.find((j) => j.etat !== "retournee") || liste[0] || null;
}

/** Le chauffeur demande sa ration du jour : sa ligne est surlignée dans la liste du site, le valideur du site est prévenu */
async function demanderMaRation(request) {
  const u = utilisateur(request);
  const date = horloge(Date.now()).date;
  const j = await journeeDuJour(u, date);
  const err = controlerDemandeRation(j);
  if (err) refus(err);
  // Réparation à confirmer (30/12/2026) : pas de demande de ration avant la réponse oui ou non
  const b = (await blocageReparationPour())(j.nom || u.nom);
  if (b) refus(`Pas de ration pour le moment : ${texteBlocageReparation(b)}. Répondez d'abord dans « Réparations à confirmer » (Oui, réparé / Non).`);
  const at = Date.now();
  await db().doc(`pointage_jours/${j.id}`).update({
    demandeRation: { statut: "attente", at, par: { uid: u.uid, nom: u.nom } },
    histo: FieldValue.arrayUnion({ at, par: { uid: u.uid, nom: u.nom }, action: "Ration demandée par la personne" }),
  });
  // Prévenir ceux qui valident les rations du site (valideurs, suppléants, « là où il se trouve »), sinon les superviseurs
  try {
    const p = fusionnerConfigPointage((await db().doc("pointage_config/config").get()).data());
    const ops = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
    const site = siteActuel(j.site || "") || j.site;
    let uids = [...validateursDuSite(p, site), ...suppleantsDuSite(p, site), ...mobilesDuSite(p, site)].map((x) => x.uid);
    if (!uids.length) uids = ops.superviseurs.filter((s) => (s.sites || []).includes(site)).map((s) => s.uid);
    await prevenir(uids.filter((x) => x && x !== u.uid), {
      titre: `🍽 Ration demandée : ${j.nom}`, corps: `${j.nom} (${site}) demande sa ration du ${date.split("-").reverse().join("/")}. Validez-la dans Opérations : sa ligne est surlignée.`,
      url: "/?module=operations", tag: `ration-${j.id}`,
    }, "operations");
  } catch { /* la demande est enregistrée même si la notification échoue */ }
  return { ok: true, site: j.site, date };
}

/** Après l'envoi d'un lot de rations : les demandes des personnes envoyées passent « envoyée » (jamais bloquant) */
export async function marquerDemandesEnvoyees(lignes = [], num = "") {
  const ids = [...new Set(lignes.filter((l) => l?.date && l?.cle).map((l) => `${l.date}_${l.cle}`))];
  for (let i = 0; i < ids.length; i += 20) {
    const docs = await Promise.all(ids.slice(i, i + 20).map((id) => db().doc(`pointage_jours/${id}`).get()));
    await Promise.all(docs.filter((d) => d.exists && d.data().demandeRation).map((d) =>
      d.ref.update({ "demandeRation.statut": "envoyee", "demandeRation.num": num || "", "demandeRation.envoyeeLe": Date.now() })));
  }
}

/** Programme de la personne sur le site depuis son arrivée (Opérations, Direction, finance, la personne elle-même) */
async function programmeSurSite(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const nom = String(v.nom || "").slice(0, 120);
  const cle = String(v.cle || "").slice(0, 160);
  const site = String(v.site || "").slice(0, 80);
  if (!nom || !site) refus("Personne ou site manquant.", "invalid-argument");
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const soiMeme = cleSansOrdre(nom) === cleSansOrdre(u.nom);
  if (!soiMeme && !accesOps(u, cfg)) {
    // La RH (Mme Soro, habilités RH) consulte aussi le programme depuis le module RH (29/12/2026)
    const [pt, rh] = await Promise.all([db().doc("pointage_config/config").get(), db().doc("rh_config/config").get()]);
    const rhUids = [...(pt.data()?.rhUids || []), ...(rh.data()?.habiliteUids || [])];
    if (!estResponsableNomme(u.nom) && !rhUids.includes(u.uid)) refus("Réservé aux Opérations, à la RH, à la Direction et à la finance.", "permission-denied");
  }
  const aujourdhui = horloge(Date.now()).date;
  const depuis = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const champs = ["date", "nom", "cle", "site", "etat", "situation", "service", "details", "soir", "photoAgent", "photo"];
  const lire = (q) => q.where("date", ">=", depuis).select(...champs).get().catch(() => ({ docs: [] }));
  const [parCle, parNom, sejours] = await Promise.all([
    cle ? lire(db().collection("pointage_jours").where("cle", "==", cle)) : { docs: [] },
    lire(db().collection("pointage_jours").where("nom", "==", nom)),
    db().collection("ops_sejours").where("cle", "==", clePersonneOps(nom)).where("clos", "==", false).get().catch(() => ({ docs: [] })),
  ]);
  const vus = new Map();
  for (const d of [...parCle.docs, ...parNom.docs]) vus.set(d.id, d.data());
  const journees = [...vus.values()].filter((j) => cleSansOrdre(j.nom) === cleSansOrdre(nom));
  const s = sejours.docs.map((d) => d.data()).find((x) => (siteActuel(x.site || "") || x.site) === (siteActuel(site) || site));
  const arriveeOps = s?.arriveeAt ? new Date(Number(s.arriveeAt)).toISOString().slice(0, 10) : "";
  // Transport « Départ sur site » payé vers ce site (29/12/2026) : il est là depuis ce jour, même si l'affectation est plus ancienne
  let transport = "";
  try {
    const { lireTrajets } = await import("./rotations.js");
    const { cleMotsTries } = await import("./shared/caisse/personnel.js");
    const t = (await lireTrajets()).filter((x) => x.cle === cleMotsTries(nom) && x.date <= aujourdhui).sort((a, b) => b.at - a.at)[0];
    if (t?.sens === "remontee" && (siteActuel(String(t.site || "").split(",")[0].trim()) || t.site) === (siteActuel(site) || site)) transport = t.date;
  } catch { /* trajets illisibles : on garde l'affectation */ }
  const arrivee = debutAvecTransport(arriveeOps, transport);
  const debut = debutSejour(journees, site, aujourdhui, arrivee);
  // Rations engagées sur ces jours (lot du Pointage)
  const rations = new Map();
  const cles = [...new Set(journees.filter((j) => j.date >= debut && j.cle).map((j) => `${j.date}_${j.cle}`))];
  const docs = await Promise.all(cles.map((id) => db().doc(`rations_droits/${id}`).get()));
  for (const d of docs) if (d.exists) rations.set(d.id.slice(0, 10), { montant: d.data().montant ?? null, libere: !!d.data().libere, horsApplication: !!d.data().horsApplication });
  const jours = programmeSejour(journees, debut, aujourdhui, rations);
  const pointes = jours.filter((x) => !x.aucun);
  return {
    nom, site, debut, arrivee: arrivee || "", transport, source: transport && arrivee === transport ? "Transport « Départ sur site » payé" : arrivee ? "Affectation des Opérations" : "Pointages sur le site", jours,
    totaux: {
      jours: jours.length, pointes: pointes.length, travail: pointes.filter((x) => ["en_fonction_camion", "sans_camion", "demi_journee", "mixte"].includes(x.situation)).length,
      repos: pointes.filter((x) => x.situation === "repos").length, malade: pointes.filter((x) => x.situation === "malade").length,
      km: pointes.reduce((t, x) => t + (x.distance || 0), 0), rations: [...rations.values()].filter((r) => !r.libere).reduce((t, r) => t + (Number(r.montant) || 0), 0),
    },
  };
}

export const COMMANDES_RATIONS_DEMANDES = { demanderMaRation, programmeSurSite };
