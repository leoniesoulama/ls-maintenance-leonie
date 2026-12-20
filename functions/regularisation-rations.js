// =============================================================
// Rations à rétablir (Mme SOULAMA, 20/12/2026) : notification à chaque chauffeur concerné, il coche sa situation jour par
// jour, le superviseur valideur du site confirme, la ration suit ensuite le circuit habituel (Pointage > Rations, Caisse).
// Logique pure : shared/rations/regularisation.js. Collection rations_regul/{id de la journée}, lue par commandes
// (aucune règle à publier) ; résumé recopié dans pointage_jours.regulRation (lu par le calcul des rations).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { journaliser } from "./journal-notifications.js";
import { fusionnerConfigPointage } from "./shared/pointage/index.js";
import { peutValiderSite, validateursDuSite, mobilesDuSite, suppleantsDesignes } from "./shared/pointage/validateurs.js";
import { avecSitesMobiles } from "./pointage-mobiles.js";
import { indexPlanning, clePlanning, cleSansOrdre } from "./shared/planning/index.js";
import { nourrituresDatees } from "./shared/planning/grille.js";
import { estChauffeur, baremeDu, baremesDe } from "./shared/rations/index.js";
import { siteActuel } from "./shared/sites.js";
import { DEBUT_REGUL, CHOIX_REGUL, journeeARegulariser, montantChoix, repondre, decider, resumeJournee, estLaPersonne, cleNourrie, messageChauffeur, choixRegul } from "./shared/rations/regularisation.js";
import { ajouterRationApresConfirmation } from "./rations.js";

const db = () => getFirestore();
class ErreurRegul extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRegul(code, m); };
const URL = "/?module=regularisation";
const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", c: t.c || null, support: t.t === true };
}
const estDirection = (u) => u.support || u.c === "DG";

const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: URL }, "pointage");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  let ok = 0;
  for (let i = 0; i < jetons.length; i += 450) {
    const lot = jetons.slice(i, i + 450);
    const res = await getMessaging().sendEachForMulticast({ tokens: lot.map((d) => d.data().token),
      data: { titre: message.titre, corps: message.corps, url: URL, tag: message.tag || "regul-rations" }, webpush: { headers: { Urgency: "high", TTL: "43200" } } });
    ok += res.successCount;
    await Promise.all(res.responses.map((r, k) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? lot[k].ref.delete() : null)));
  }
  return ok;
}

async function configPointage() {
  return avecSitesMobiles(fusionnerConfigPointage((await db().doc("pointage_config/config").get()).data()));
}
/** Valideurs à prévenir pour un site : titulaires, « là où il se trouve », suppléants désignés */
const valideursDuSite = (config, site) => {
  const l = [...validateursDuSite(config, site), ...mobilesDuSite(config, site), ...suppleantsDesignes(config, site)];
  return l.length ? l : (config.superviseurs || []);
};
/** Comptes actifs : uid par nom (mots dans n'importe quel ordre ; homonymes jamais devinés) */
async function comptesParNom() {
  const snap = await db().collection("utilisateurs").select("nom", "actif").get();
  const m = new Map();
  for (const d of snap.docs) {
    const x = d.data();
    if (x.actif === false || !x.nom) continue;
    const k = cleSansOrdre(x.nom);
    m.set(k, m.has(k) ? null : d.id);
  }
  return m;
}
const baremes = async () => baremesDe((await db().doc("pointage_config/baremes").get()).data());
/** Ligne renvoyée à l'écran : cases avec leur montant à la date */
const avecMontants = (r, bs) => {
  const b = baremeDu(r.date, bs);
  return { ...r, montants: Object.fromEntries(CHOIX_REGUL.map((c) => [c.k, montantChoix(c.k, b)])) };
};

/** Journées à reprendre : chauffeur, sans camion, 0 F, ni déjà payées à la main dans la Caisse, ni engagées dans un lot */
async function journeesAReprendre(du, au) {
  const jours = (await db().collection("pointage_jours").where("date", ">=", du).where("date", "<=", au)
    .select("date", "cle", "nom", "uid", "site", "situation", "etat", "fonction", "details", "exception", "regulRation").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const index = indexPlanning((await db().collection("planning").get()).docs.map((d) => d.data()));
  const posteDe = (nom) => index.get(clePlanning(nom))?.poste || "";
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const candidats = jours.filter((j) => journeeARegulariser(j, { chauffeur: estChauffeur(j.fonction, posteDe(j.nom)), aujourdHui }));
  // Déjà nourris par une demande de la Caisse faite à la main (ration, plat, ration du personnel administratif)
  const depuis = Date.parse(`${du}T00:00:00Z`) - 20 * 864e5;
  const dem = (await db().collection("demandes").where("createdAt", ">=", depuis).select("type", "lignes", "beneficiaires", "groupe", "date", "statut").get()).docs.map((d) => d.data());
  const nourris = new Set();
  for (const d of dem) {
    if (["refuse", "annule"].includes(d.statut)) continue;
    for (const x of nourrituresDatees(d)) if (x.date) nourris.add(cleNourrie(x.nom, x.date));
  }
  // Engagées dans un lot de rations du Pointage encore actif
  const droits = (await db().collection("rations_droits").where("date", ">=", du).where("date", "<=", au).get()).docs;
  const engages = new Set(droits.filter((d) => !d.data().libere).map((d) => d.id));
  const garder = []; const dejaPayees = [];
  for (const j of candidats) {
    if (nourris.has(cleNourrie(j.nom, j.date)) || engages.has(`${j.date}_${j.cle}`)) dejaPayees.push(j);
    else garder.push(j);
  }
  return { garder, dejaPayees };
}

/** Direction : aperçu puis envoi des notifications */
async function lancerRegularisationRations(request) {
  const u = utilisateur(request);
  if (!estDirection(u)) refus("Réservé à la Direction.", "permission-denied");
  const v = request.data || {};
  const du = /^\d{4}-\d{2}-\d{2}$/.test(v.du || "") && v.du >= DEBUT_REGUL ? v.du : DEBUT_REGUL;
  const au = /^\d{4}-\d{2}-\d{2}$/.test(v.au || "") ? v.au : new Date().toISOString().slice(0, 10);
  const { garder, dejaPayees } = await journeesAReprendre(du, au);
  const comptes = await comptesParNom();
  const parPersonne = new Map();
  for (const j of garder) {
    const k = cleSansOrdre(j.nom);
    if (!parPersonne.has(k)) parPersonne.set(k, { nom: j.nom, uid: j.uid || comptes.get(k) || null, jours: [] });
    parPersonne.get(k).jours.push(j);
  }
  const resume = { journees: garder.length, personnes: parPersonne.size, sansCompte: [...parPersonne.values()].filter((p) => !p.uid).length,
    dejaPayees: dejaPayees.length, du, au,
    sites: Object.entries(garder.reduce((m, j) => { const s = siteActuel(j.site) || j.site; m[s] = (m[s] || 0) + 1; return m; }, {})).map(([site, n]) => ({ site, n })).sort((a, b) => b.n - a.n) };
  if (v.mode !== "envoyer") return resume;
  const now = Date.now();
  let ecrits = 0;
  for (let i = 0; i < garder.length; i += 200) {
    const b = db().batch();
    for (const j of garder.slice(i, i + 200)) {
      const p = parPersonne.get(cleSansOrdre(j.nom));
      const r = { id: j.id, jour: j.id, date: j.date, cle: j.cle, nom: j.nom, uid: p.uid, sansCompte: !p.uid, site: siteActuel(j.site) || j.site,
        motifInitial: j.details?.motif || "", etatPointage: j.etat || "", etat: "a_remplir", choix: null, creeLe: now, par: u.nom,
        histo: [{ at: now, par: u.nom, action: "Ration à rétablir : demande envoyée au chauffeur" }] };
      b.set(db().doc(`rations_regul/${j.id}`), r);
      b.update(db().doc(`pointage_jours/${j.id}`), { regulRation: resumeJournee(r) });
      ecrits++;
    }
    await b.commit();
  }
  // Une notification par personne ; les valideurs de chaque site sont prévenus
  let notifiees = 0;
  for (const p of parPersonne.values()) {
    if (!p.uid) continue;
    const ds = p.jours.map((j) => j.date).sort();
    notifiees += (await prevenir([p.uid], { ...messageChauffeur(p.jours.length, ds[0], ds[ds.length - 1]), tag: `regul-${p.uid}` })) > 0 ? 1 : 0;
  }
  const config = await configPointage();
  for (const { site, n } of resume.sites) {
    const pers = [...parPersonne.values()].filter((p) => p.jours.some((j) => (siteActuel(j.site) || j.site) === site));
    const sans = pers.filter((p) => !p.uid).length;
    await prevenir(valideursDuSite(config, site).map((x) => x.uid), { titre: `💰 Rations à rétablir — ${site}`,
      corps: `${pers.length} chauffeur(s), ${n} journée(s) sans camion à 0 F. Chacun coche sa situation, puis vous confirmez dans « Rations à rétablir ».${sans ? ` ${sans} sans compte : cochez et confirmez pour eux.` : ""}`, tag: `regul-site-${site}` });
  }
  await db().doc("config/regulRations").set({ lanceLe: now, par: u.nom, du, au, journees: ecrits, personnes: parPersonne.size }, { merge: true });
  return { ...resume, ecrits, notifiees };
}

/** Ce que la personne voit : ses journées, celles qu'elle confirme comme valideur, et (Direction) l'avancement */
async function listerRegularisations(request) {
  const u = utilisateur(request);
  const direction = estDirection(u);
  const [snap, config, bs] = await Promise.all([db().collection("rations_regul").get(), configPointage(), baremes()]);
  const toutes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const general = (config.superviseurUids || []).includes(u.uid);
  const valide = (site) => peutValiderSite({ uid: u.uid, direction, general }, config, site);
  const mes = toutes.filter((r) => estLaPersonne(r, u)).map((r) => avecMontants(r, bs));
  const aConfirmer = toutes.filter((r) => r.etat !== "validee" && valide(r.site) && (!estLaPersonne(r, u) || direction)).map((r) => avecMontants(r, bs));
  const avancement = direction ? {
    total: toutes.length, aRemplir: toutes.filter((r) => r.etat === "a_remplir").length, proposees: toutes.filter((r) => r.etat === "proposee").length,
    validees: toutes.filter((r) => r.etat === "validee").length,
  } : null;
  const recentes = toutes.filter((r) => r.etat === "validee" && valide(r.site)).sort((a, b) => (b.decision?.at || 0) - (a.decision?.at || 0)).slice(0, 60).map((r) => avecMontants(r, bs));
  const lance = (await db().doc("config/regulRations").get()).data() || null;
  return { mes, aConfirmer, recentes, avancement, lance, direction, choix: CHOIX_REGUL };
}

/** Le chauffeur coche sa situation (ou le superviseur pour une personne sans compte) */
async function repondreRegularisation(request) {
  const u = utilisateur(request);
  const liste = Array.isArray(request.data?.reponses) ? request.data.reponses.slice(0, 60) : [];
  if (!liste.length) refus("Cochez au moins une journée.", "invalid-argument");
  const config = await configPointage();
  const general = (config.superviseurUids || []).includes(u.uid);
  // 20/12/2026 (Mme SOULAMA) : « ils doivent forcément mettre une situation » : le chauffeur coche tous ses jours en une fois
  const mesOuvertes = (await db().collection("rations_regul").where("uid", "==", u.uid).get()).docs
    .filter((d) => d.data().etat === "a_remplir").map((d) => d.id);
  const repondus = new Set(liste.filter((x) => x.choix).map((x) => String(x.id || "")));
  const manquants = mesOuvertes.filter((id) => !repondus.has(id));
  if (manquants.length) refus(`Cochez une situation pour chaque jour : ${manquants.length} jour(s) sans situation.`, "invalid-argument");
  const faits = []; const sites = new Map();
  for (const x of liste) {
    const ref = db().doc(`rations_regul/${String(x.id || "").slice(0, 200)}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Journée introuvable.", "not-found");
      const r = { id: s.id, ...s.data() };
      const moi = estLaPersonne(r, u);
      const pourLui = !moi && (r.sansCompte || estDirection(u)) && peutValiderSite({ uid: u.uid, direction: estDirection(u), general }, config, r.site);
      if (!moi && !pourLui) refus("Seul le chauffeur coche sa situation ; son superviseur la confirme ensuite.", "permission-denied");
      let n;
      try { n = repondre(r, { choix: x.choix, note: x.note }, u); } catch (e) { refus(e.message); }
      tx.set(ref, n);
      tx.update(db().doc(`pointage_jours/${r.jour}`), { regulRation: resumeJournee(n) });
      faits.push(n);
      if (moi) { if (!sites.has(r.site)) sites.set(r.site, []); sites.get(r.site).push(n); }
    });
  }
  // Valideurs prévenus (une notification par site)
  for (const [site, l] of sites) {
    await prevenir(valideursDuSite(config, site).map((v) => v.uid).filter((x) => x !== u.uid), { titre: `💰 Ration à confirmer — ${site}`,
      corps: `${u.nom} a coché ${l.length} journée(s) : ${l.slice(0, 4).map((r) => `${fr(r.date)} ${choixRegul(r.choix)?.libelle}`).join(" · ")}${l.length > 4 ? "…" : ""}. Confirmez dans « Rations à rétablir ».`, tag: `regul-conf-${site}` });
  }
  return { faits: faits.length };
}

/** Le superviseur confirme (ou corrige, ou refuse) ; la journée revient au calcul des rations au montant de la case */
async function deciderRegularisation(request) {
  const u = utilisateur(request);
  const direction = estDirection(u);
  const liste = Array.isArray(request.data?.decisions) ? request.data.decisions.slice(0, 100) : [];
  if (!liste.length) refus("Aucune décision.", "invalid-argument");
  const config = await configPointage();
  const general = (config.superviseurUids || []).includes(u.uid);
  const valides = []; const refuses = [];
  for (const x of liste) {
    const ref = db().doc(`rations_regul/${String(x.id || "").slice(0, 200)}`);
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) refus("Journée introuvable.", "not-found");
      const r = { id: s.id, ...s.data() };
      if (!peutValiderSite({ uid: u.uid, direction, general }, config, r.site)) refus(`Les rations de ${r.site} sont confirmées par le valideur du site.`, "permission-denied");
      const jref = db().doc(`pointage_jours/${r.jour}`);
      const j = (await tx.get(jref)).data();
      if (!j) refus(`Journée du ${r.date} introuvable dans le pointage.`, "not-found");
      let n;
      try { n = decider(r, { decision: x.decision, choix: x.choix, motif: x.motif }, { ...u, direction }); } catch (e) { refus(e.message); }
      tx.set(ref, n);
      const maj = { regulRation: resumeJournee(n) };
      // Journée pas encore confirmée : la confirmation du superviseur sur la ration vaut confirmation de la journée
      if (n.etat === "validee" && j.etat === "declaree") {
        maj.etat = "validee";
        maj.decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: true, regul: true };
        maj.histo = FieldValue.arrayUnion({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action: "Confirmée avec la ration à rétablir" });
      }
      tx.update(jref, maj);
      (n.etat === "validee" ? valides : refuses).push(n);
    });
  }
  // Ajout automatique à une demande de ration du site encore sans validation, sinon la journée attend le prochain lot
  const ajouts = [];
  for (const n of valides) { const a = await ajouterRationApresConfirmation(u, n.jour); if (a) ajouts.push({ date: n.date, nom: n.nom, ...a }); }
  // Chauffeurs prévenus
  const bs = await baremes();
  const parUid = new Map();
  for (const n of [...valides, ...refuses]) { if (!n.uid) continue; if (!parUid.has(n.uid)) parUid.set(n.uid, []); parUid.get(n.uid).push(n); }
  for (const [uid, l] of parUid) {
    const ok = l.filter((n) => n.etat === "validee"); const ko = l.filter((n) => n.etat !== "validee");
    const total = ok.reduce((t, n) => t + (montantChoix(n.choix, baremeDu(n.date, bs)) || 0), 0);
    const morceaux = [];
    if (ok.length) morceaux.push(`${ok.length} journée(s) confirmée(s) par ${u.nom} : ${total.toLocaleString("fr-FR")} F à payer dans la prochaine demande de ration du site.`);
    if (ko.length) morceaux.push(`${ko.length} refusée(s) : ${ko.map((n) => `${fr(n.date)} (${n.refus?.motif})`).join(" · ")}. Cochez de nouveau.`);
    await prevenir([uid], { titre: ok.length ? "✅ Ration rétablie" : "↩️ Ration à revoir", corps: morceaux.join(" "), tag: `regul-dec-${uid}` });
  }
  return { valides: valides.length, refuses: refuses.length, ajouts,
    sites: [...new Set(valides.map((n) => n.site))].map((site) => { const ds = valides.filter((n) => n.site === site).map((n) => n.date).sort(); return { site, du: ds[0], au: ds[ds.length - 1] }; }) };
}

export const COMMANDES_REGUL_RATIONS = { lancerRegularisationRations, listerRegularisations, repondreRegularisation, deciderRegularisation };
