// =============================================================
// Remplacements (Mme SOULAMA, 15/12/2026). Logique pure : shared/remplacements.js.
//   candidatsRemplacement   même famille de métier, les moins sollicités d'abord (30 derniers jours)
//   designerRemplacant      remplacement enregistré, demande de transport « à compléter », personnes prévenues
//   listerRemplacements     remplacements récents + personnes à remplacer (fin de rotation, panne qui a bloqué la journée)
//   lierTransportRemplacement  la demande de transport créée dans la Caisse est rattachée au remplacement
//   annulerRemplacement     avec motif
// Collection `remplacements` lue et écrite par les commandes : aucune règle Firestore à publier.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  candidatsRemplacement, controlerRemplacement, peutDesigner, familleMetier, libelleFamille, messageRemplacement, messageRemplacant, messageSansRemplacant,
  clePersonneR, ligneTransport, libelleMotifR,
} from "./shared/remplacements.js";
import { joursDeRepos } from "./shared/pointage/rotation.js";
import { bloquesParSanction } from "./shared/rh/sanctions.js";
import { estResponsableNomme } from "./shared/pointage/index.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { lireSitesConfig } from "./parametres.js";
import { lireIndexRotations } from "./rotations.js";
import { lireSanctions } from "./sanctions-blocage.js";
import { envoyer } from "./pointage.js";

const db = () => getFirestore();
const refus = (m, code = "failed-precondition") => { throw new HttpsError(code, m); };
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);

async function utilisateur(request) {
  if (!request.auth?.uid) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif === false) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  return u;
}
async function contexte() {
  const [ops, pt, rh] = await Promise.all([db().doc("ops_config/config").get(), db().doc("pointage_config/config").get(), db().doc("rh_config/config").get()]);
  const rhUids = [...new Set([...(pt.data()?.rhUids || []), ...(rh.data()?.habiliteUids || [])])];
  return { cfgOps: fusionnerConfigOps(ops.data()), rhUids };
}
async function exigerDesignation(u) {
  const ctx = await contexte();
  if (!peutDesigner(u, ctx) && !estResponsableNomme(u.nom)) refus("Réservé aux superviseurs, au coordinateur, à la RH et à la Direction.", "permission-denied");
  return ctx;
}
async function lirePersonnel() {
  const l = (await db().doc("caisse_config/personnel").get()).data()?.personnel || [];
  return l.map((p) => ({ nom: p.nom, poste: p.poste || "", categorie: p.categorie || "", site: p.site || "", telephone: p.telephone || "", wave: p.wave || "" }));
}
/** Fiche de la personne (liste du personnel, sinon fonction du dernier pointage) */
function trouver(personnel, nom, index) {
  const cle = clePersonneR(nom);
  const p = personnel.find((x) => clePersonneR(x.nom) === cle);
  if (p) return p;
  const x = index?.get?.(cle);
  return x ? { nom: x.nom, poste: x.fonction || "", categorie: "", site: "" } : null;
}

async function candidatsRemplacementCmd(request) {
  const u = await utilisateur(request);
  await exigerDesignation(u);
  const nom = texte(request.data?.nom, 100);
  if (!nom) refus("Choisir la personne à remplacer.", "invalid-argument");
  const aujourdhui = jourIso(Date.now());
  const [personnel, index, sanctions] = await Promise.all([lirePersonnel(), lireIndexRotations({ au: aujourdhui, joursAvant: 45 }), lireSanctions()]);
  const cible = trouver(personnel, nom, index);
  if (!cible) refus(`${nom} n'est pas dans la liste du personnel.`, "not-found");
  const exclus = new Set(bloquesParSanction(sanctions, personnel.map((p) => ({ nom: p.nom, date: aujourdhui }))).map((b) => clePersonneR(b.nom)));
  const r = candidatsRemplacement(cible, personnel, index, aujourdhui, { joursDeRepos, exclus });
  return { aujourdhui, personne: cible, famille: r.famille, libelleFamille: libelleFamille(r.famille), candidats: r.candidats.slice(0, 80) };
}

async function designerRemplacant(request) {
  const u = await utilisateur(request);
  const { cfgOps } = await exigerDesignation(u);
  await lireSitesConfig();
  const v = request.data || {};
  const aujourdhui = jourIso(Date.now());
  const [personnel, index, sanctions] = await Promise.all([lirePersonnel(), lireIndexRotations({ au: aujourdhui, joursAvant: 10 }), lireSanctions()]);
  const remplace = trouver(personnel, texte(v.remplace, 100), index);
  const sansRemplacant = v.sansRemplacant === true;
  const remplacant = sansRemplacant ? null : trouver(personnel, texte(v.remplacant, 100), index);
  const r = {
    remplace: remplace?.nom || texte(v.remplace, 100), remplacant: sansRemplacant ? "" : remplacant?.nom || texte(v.remplacant, 100), sansRemplacant,
    site: siteActuel(texte(v.site, 60)), dateDebut: texte(v.dateDebut, 10), motif: texte(v.motif, 60), precision: texte(v.precision, 200),
  };
  const erreurs = controlerRemplacement(r, { aujourdhui, familleRemplace: familleMetier(remplace), familleRemplacant: familleMetier(remplacant) });
  if (!remplacant && r.remplacant) erreurs.unshift(`${r.remplacant} n'est pas dans la liste du personnel.`);
  if (erreurs.length) refus(erreurs[0], "invalid-argument");
  if (sansRemplacant) return enregistrerSansRemplacant(u, cfgOps, r, v, remplace);
  const bloque = bloquesParSanction(sanctions, [{ nom: r.remplacant, date: r.dateDebut }]);
  if (bloque.length) refus(`${r.remplacant} est sous sanction à cette date (${bloque[0].libelle}) : choisissez une autre personne.`);
  const ouverts = await db().collection("remplacements").where("remplacantCle", "==", clePersonneR(r.remplacant)).get();
  const conflit = ouverts.docs.map((d) => d.data()).find((x) => x.statut !== "annule" && x.dateDebut === r.dateDebut);
  if (conflit) refus(`${r.remplacant} remplace déjà ${conflit.remplace} à ${conflit.site} à partir de cette date.`);
  const now = Date.now();
  const ref = db().collection("remplacements").doc();
  const doc = {
    ...r, telephone: remplacant?.telephone || "", wave: remplacant?.wave || "", famille: familleMetier(remplace), remplaceCle: clePersonneR(r.remplace), remplacantCle: clePersonneR(r.remplacant),
    origine: ["rotation", "panne", "bouton"].includes(v.origine) ? v.origine : "bouton", origineRef: texte(v.origineRef, 120),
    statut: "transport_a_completer", transport: null, par: { uid: u.uid, nom: u.nom }, at: now,
    histo: [{ at: now, par: { uid: u.uid, nom: u.nom }, action: `${r.remplacant} désigné(e) pour remplacer ${r.remplace} à ${r.site} à partir du ${r.dateDebut.split("-").reverse().join("/")} (${libelleMotifR(r)})` }],
  };
  await ref.set(doc);
  // Personnes prévenues : le remplaçant (s'il a un compte), les superviseurs du site, les coordinateurs, la RH
  const ctx = await contexte();
  const comptes = (await db().collection("utilisateurs").get()).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.actif !== false);
  const uidRemplacant = comptes.find((x) => clePersonneR(x.nom) === doc.remplacantCle)?.uid || null;
  const site = r.site;
  const equipe = [
    ...(cfgOps.superviseurs || []).filter((x) => (x.sites || []).some((y) => siteActuel(y) === site)).map((x) => x.uid),
    ...(cfgOps.coordinateurs || []).map((x) => x.uid), ...ctx.rhUids,
  ].filter((x) => x && x !== u.uid);
  await envoyer(equipe, { ...messageRemplacement(doc), tag: `remplacement-${ref.id}` }).catch((e) => console.error("Remplacement :", e.message));
  if (uidRemplacant) await envoyer([uidRemplacant], { ...messageRemplacant(doc), tag: `remplacement-${ref.id}` }).catch(() => {});
  return { ok: true, id: ref.id, ligne: ligneTransport(doc) };
}

/** « Pas de remplaçant » : la personne part sans être remplacée ; aucune demande de transport ; l'équipe est prévenue */
async function enregistrerSansRemplacant(u, cfgOps, r, v, remplace) {
  const now = Date.now();
  const ref = db().collection("remplacements").doc();
  const doc = {
    ...r, remplacant: "", sansRemplacant: true, telephone: "", famille: familleMetier(remplace), remplaceCle: clePersonneR(r.remplace), remplacantCle: "",
    origine: ["rotation", "panne", "bouton"].includes(v.origine) ? v.origine : "bouton", origineRef: texte(v.origineRef, 120),
    statut: "sans_remplacant", transport: null, par: { uid: u.uid, nom: u.nom }, at: now,
    histo: [{ at: now, par: { uid: u.uid, nom: u.nom }, action: `Pas de remplaçant pour ${r.remplace} à ${r.site} à partir du ${r.dateDebut.split("-").reverse().join("/")} (${libelleMotifR(r)})` }],
  };
  await ref.set(doc);
  const ctx = await contexte();
  const equipe = [
    ...(cfgOps.superviseurs || []).filter((x) => (x.sites || []).some((y) => siteActuel(y) === r.site)).map((x) => x.uid),
    ...(cfgOps.coordinateurs || []).map((x) => x.uid), ...ctx.rhUids,
  ].filter((x) => x && x !== u.uid);
  await envoyer([...new Set(equipe)], { ...messageSansRemplacant(doc), tag: `remplacement-${ref.id}` }).catch((e) => console.error("Remplacement :", e.message));
  return { ok: true, id: ref.id, sansRemplacant: true, ligne: null };
}

async function listerRemplacements(request) {
  const u = await utilisateur(request);
  const ctx = await contexte();
  const peut = peutDesigner(u, ctx) || estResponsableNomme(u.nom);
  if (!peut) return { peut: false, remplacements: [], aRemplacer: [] };
  const depuis = Date.now() - 45 * 864e5;
  const jour7 = jourIso(Date.now() - 7 * 864e5);
  const [rs, rot, bons] = await Promise.all([
    db().collection("remplacements").where("at", ">=", depuis).get(),
    db().collection("pointage_rotations").where("at", ">=", Date.now() - 6 * 864e5).get(),
    db().collection("bons").where("statut", "==", "non_produit").get(),
  ]);
  const remplacements = rs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
  const dejaRemplaces = new Set(remplacements.filter((x) => x.statut !== "annule").map((x) => `${x.remplaceCle}|${x.origineRef}`));
  const aRemplacer = [
    ...rot.docs.map((d) => ({ id: d.id, ...d.data() })).map((a) => ({ origine: "rotation", origineRef: a.id, nom: a.nom, site: a.site,
      detail: `Fin de rotation : ${a.jours} jours de présence, départ en repos prévu le ${String(a.departPrevu || "").split("-").reverse().join("/")}`, motif: "Fin de rotation (départ en repos)", date: a.departPrevu })),
    ...bons.docs.map((d) => ({ cle: d.id, ...d.data() })).filter((b) => b.panne && String(b.date || "") >= jour7)
      .flatMap((b) => (b.chauffeurs || []).map((nom) => ({ origine: "panne", origineRef: b.cle, nom, site: b.site, detail: `${b.plaque} : ${b.motif} (${String(b.date).split("-").reverse().join("/")})`, motif: "Panne qui a bloqué la journée", date: b.date }))),
  ].filter((a) => !dejaRemplaces.has(`${clePersonneR(a.nom)}|${a.origineRef}`));
  return { peut: true, remplacements, aRemplacer };
}

async function lierTransportRemplacement(request) {
  const u = await utilisateur(request);
  await exigerDesignation(u);
  const id = texte(request.data?.id, 60);
  const demandeId = texte(request.data?.demandeId, 80);
  const ref = db().doc(`remplacements/${id}`);
  const [s, d] = await Promise.all([ref.get(), db().doc(`demandes/${demandeId}`).get()]);
  if (!s.exists) refus("Remplacement introuvable.", "not-found");
  if (s.data().sansRemplacant) refus("Pas de remplaçant : aucune demande de transport à rattacher.");
  if (!d.exists || d.data().type !== "transport") refus("Demande de transport introuvable.", "not-found");
  await ref.update({ statut: "transport_demande", transport: { id: demandeId, num: d.data().num || "" },
    histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: `Demande de transport ${d.data().num || ""} envoyée à la Caisse` }) });
  return { ok: true };
}

async function annulerRemplacement(request) {
  const u = await utilisateur(request);
  await exigerDesignation(u);
  const id = texte(request.data?.id, 60);
  const motif = texte(request.data?.motif, 200);
  if (motif.length < 4) refus("Indiquer pourquoi le remplacement est annulé.", "invalid-argument");
  const ref = db().doc(`remplacements/${id}`);
  const s = await ref.get();
  if (!s.exists) refus("Remplacement introuvable.", "not-found");
  if (s.data().statut === "annule") refus("Déjà annulé.");
  await ref.update({ statut: "annule", annulation: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif },
    histo: FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: `Remplacement annulé : ${motif}` }) });
  return { ok: true };
}

export const COMMANDES_REMPLACEMENTS = {
  candidatsRemplacement: candidatsRemplacementCmd, designerRemplacant, listerRemplacements, lierTransportRemplacement, annulerRemplacement,
};
