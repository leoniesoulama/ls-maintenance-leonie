// =============================================================
// Caisse — notifications sur les téléphones à chaque écriture d'une demande
//
// 1. Valideur suivant (cahier SAF, point 7) : quand une demande de ration ou de transport du personnel (ou toute
//    demande à l'étape de validation finale SOULAMA) arrive à une nouvelle étape, les personnes de cette étape
//    sont prévenues : comptes actifs ayant le rôle de l'étape (et le nom, pour une étape nominative).
// 2. Achat répété (rapport d'évolution du 15/10/2026) : une pièce déjà achetée pour le même engin dans les
//    90 jours → la Direction technique (Boris) et le HSE, nommés dans `config.destinatairesRepetition`.
// Envoi aux jetons `push_tokens` portant l'uid de ces comptes (enregistrés depuis la Caisse ou la Maintenance).
// =============================================================
import { estDemandeEntrainement } from "./shared/caisse/entrainement.js";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { cleMotsTries } from "./shared/caisse/personnel.js";

const payee = (d) => !!d?.paiement || (Array.isArray(d?.acomptes) && d.acomptes.length > 0);
/** Lignes « remontée sur site » d'un transport qui vient d'être payé */
export function monteesConfirmees(avant, apres) {
  if (apres?.type !== "transport" || !payee(apres) || payee(avant)) return [];
  const site = (Array.isArray(apres.sites) && apres.sites[0]) || String(apres.site || "").split(",")[0].trim();
  return (Array.isArray(apres.groupe) ? apres.groupe : []).filter((g) => g?.sens === "remontee" && g.nom)
    .map((g) => ({ nom: g.nom, site: (/remont[ée]e sur ([^:—\-,]+)/i.exec(g.lib || "")?.[1] || site || "").trim(), date: String(apres.date || "").slice(0, 10) }));
}
import { notificationValidation, notificationRepetition, notificationInfos, notificationRefusPaiement, notificationDemandeur, notificationPayeur, nomCle, fusionnerConfig } from "./shared/caisse/index.js";
import { ROLES_PAYEURS } from "./shared/caisse/permissions.js";

const JETON_INVALIDE = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

/** Envoie la notification aux téléphones des comptes `uids` */
async function envoyer(db, uids, n) {
  if (!uids.length) return;
  await journaliser(uids, { ...n, url: n.url || "/?module=caisse" }, "caisse");
  const jetons = (await Promise.all(
    Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
      db.collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get())
  )).flatMap((s) => s.docs);
  if (!jetons.length) { console.log(`${n.tag} : aucun téléphone abonné pour ${uids.length} compte(s)`); return; }
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: n.titre, corps: n.corps, url: n.url || "/", tag: n.tag, urgent: n.urgent ? "1" : "" },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  const echecs = res.responses.map((r, i) => (r.success ? null : `${r.error?.code || "?"} : ${r.error?.message || ""}`)).filter(Boolean);
  if (echecs.length) console.warn(`Échecs d'envoi (${echecs.length}) :`, [...new Set(echecs)].join(" | "));
  await Promise.all(res.responses.map((r, i) =>
    (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  console.log(`${n.tag} : ${res.successCount}/${jetons.length} notification(s) envoyée(s)`);
}

export const onDemandeCaisseEcrite = onDocumentWritten(
  { document: "demandes/{id}", region: "europe-west1" },
  async (event) => {
    const avant = event.data?.before?.data();
    const apres = event.data?.after?.data();
    // Sites d'entraînement (v376) : aucune notification aux valideurs ni aux destinataires d'alertes
    if (estDemandeEntrainement(apres || avant)) return;
    const db = getFirestore();

    const n = notificationValidation(avant, apres, event.params.id);
    if (n && n.roles.length) {
      const comptes = await db.collection("utilisateurs").where("roleCaisse", "in", n.roles.slice(0, 30)).get();
      const uids = comptes.docs
        .filter((c) => c.data().actif !== false && (!n.nom || nomCle(c.data().nom) === nomCle(n.nom)))
        .map((c) => c.id);
      // Étape nominative (valideur RH des rations, 30/11/2026) : la personne est prévenue même si son rôle Caisse a changé
      if (n.nom) {
        const parNom = await db.collection("utilisateurs").where("nom", "==", n.nom).get();
        parNom.docs.filter((c) => c.data().actif !== false && !uids.includes(c.id)).forEach((c) => uids.push(c.id));
      }
      await envoyer(db, uids, n);
    }

    // Demande d'informations au demandeur, puis sa réponse (v108)
    const q = notificationInfos(avant, apres, event.params.id);
    if (q && q.uids.length) await envoyer(db, q.uids, q);
    // Paiement refusé (formation du 19/10/2026, point 19)
    // Accueils du 16/12/2026 : transport de remontée payé → « Votre prochaine montée sur site est confirmée »
    const montees = monteesConfirmees(avant, apres);
    if (montees.length) {
      const cles = new Set(montees.map((m) => cleMotsTries(m.nom)));
      const comptes = (await db.collection("utilisateurs").get()).docs.filter((c) => c.data().actif !== false && cles.has(cleMotsTries(c.data().nom)));
      for (const c of comptes) {
        const m = montees.find((x) => cleMotsTries(x.nom) === cleMotsTries(c.data().nom));
        await envoyer(db, [c.id], { titre: "🚚 Votre prochaine montée sur site est confirmée", corps: `${[m.site && `Site : ${m.site}`, m.date && `Le ${m.date.split("-").reverse().join("/")}`].filter(Boolean).join(" · ") || "Touchez pour voir la date et le site."}`
          // Tongon (17/12/2026) : l'arrivée se confirme dans l'application, position vérifiée, avant toute ration
          + " Dès votre arrivée sur le site, pointez dans l'application pour confirmer votre arrivée : votre position est vérifiée, et vos rations commencent à partir de ce jour-là.",
          tag: `montee-${event.params.id}-${c.id}`, url: "/?espace=dossier" });
      }
    }

    // Suivi par le demandeur à chaque étape (19/12/2026)
    const sd = notificationDemandeur(avant, apres, event.params.id);
    if (sd && sd.uids.length) await envoyer(db, sd.uids, sd);
    // Demande entièrement validée : avis urgent au payeur désigné, sinon à tous les payeurs habilités (19/12/2026)
    const py = notificationPayeur(avant, apres, event.params.id);
    if (py) {
      const payeurs = (await db.collection("utilisateurs").where("payeur", "==", true).get()).docs
        .filter((c) => c.data().actif !== false && ROLES_PAYEURS.includes(c.data().roleCaisse)).map((c) => c.id);
      const uids = py.executant && payeurs.includes(py.executant) ? [py.executant] : payeurs;
      await envoyer(db, uids, py);
    }

    const rp = notificationRefusPaiement(avant, apres, event.params.id);
    if (rp && rp.uids.length) await envoyer(db, rp.uids, rp);

    const r = notificationRepetition(avant, apres, event.params.id);
    if (r) {
      const config = fusionnerConfig((await db.doc("caisse_config/config").get()).data() || null);
      const noms = new Set((config.destinatairesRepetition || []).map(nomCle));
      const comptes = await db.collection("utilisateurs").get();
      // Personnes nommées dans la configuration, et tous les comptes du profil HSE (demande du SAF du 16/10/2026)
      const uids = comptes.docs.filter((c) => c.data().actif !== false && (noms.has(nomCle(c.data().nom)) || c.data().roleCaisse === "HSE")).map((c) => c.id);
      await envoyer(db, uids, r);
    }
  }
);
