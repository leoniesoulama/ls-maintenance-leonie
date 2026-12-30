// Rappels à l'arrivée d'une nouvelle personne (réorganisation du 12/12/2026) : déclencheur sur la liste du personnel.
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { journaliser } from "./journal-notifications.js";
import { nouvellesArrivees, rappelsArrivee } from "./shared/rh/arrivees.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { RESPONSABLES_POINTAGE } from "./shared/pointage/index.js";

const db = () => getFirestore();
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

export async function prevenir(uids, message, module) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  const url = message.url || `/?module=${module}`;
  await journaliser(liste, { ...message, url }, module);
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token), data: { titre: message.titre, corps: message.corps, url, tag: message.tag || "", ...(message.urgent ? { urgent: "1" } : {}) },
    webpush: { headers: { Urgency: message.urgent ? "high" : "normal", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

/** HSE : comptes de rôle HSE et responsables HSE des Opérations ; RH : habilités RH et responsable RH nommée */
export async function destinataires() {
  const actifs = (q) => q.docs.filter((d) => d.data().actif !== false);
  const hseComptes = actifs(await db().collection("utilisateurs").where("roleCaisse", "==", "HSE").get()).map((d) => d.id);
  const cfgOps = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const habilites = (await db().doc("rh_config/config").get()).data()?.habiliteUids || [];
  const nommees = RESPONSABLES_POINTAGE.length
    ? actifs(await db().collection("utilisateurs").where("nom", "in", RESPONSABLES_POINTAGE).get()).map((d) => d.id) : [];
  return { hse: [...hseComptes, ...cfgOps.hse.map((x) => x.uid)], rh: [...habilites, ...nommees] };
}

export async function traiterArrivees(avant, apres) {
  const nouveaux = nouvellesArrivees(avant, apres);
  if (!nouveaux.length || nouveaux.length > 50) return { arrivees: nouveaux.length, envois: 0 }; // un chargement en masse n'est pas une arrivée
  const d = await destinataires();
  let envois = 0;
  for (const p of nouveaux) {
    const m = rappelsArrivee(p);
    envois += await prevenir(d.hse, m.hse, "hse");
    if (m.rh) envois += await prevenir(d.rh, m.rh, "rh");
  }
  return { arrivees: nouveaux.length, envois };
}

export const onArriveePersonnel = onDocumentWritten({ document: "caisse_config/personnel", region: "europe-west1" }, async (event) => {
  const avant = event.data?.before?.data()?.personnel || [];
  const apres = event.data?.after?.data()?.personnel || [];
  if (!event.data?.before?.exists) return; // premier chargement de la liste de la paie : pas de rappels
  const r = await traiterArrivees(avant, apres);
  if (r.arrivees) console.log("Arrivées :", JSON.stringify(r));
});
