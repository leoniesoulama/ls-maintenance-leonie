// =============================================================
// Classements du soir (Mme SOULAMA, 16/12/2026) — serveur. Logique : shared/classements.js.
// Chaque soir à 19 h 30 (Abidjan) : le coursier qui a fait le plus de courses depuis le début du mois est félicité
// (prime en fin de mois s'il continue), les autres coursiers sont prévenus qu'ils ne sont pas en tête ; pareil pour
// les chauffeurs, le premier de chaque site (jours de travail, kilométrages justes, pannes déclarées). Une fois par
// soir (config/classements) ; le classement du jour est gardé dans classements/{date}.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { classementCoursiers, messagesCoursiers, classementChauffeurs, messagesChauffeurs, debutDuMois } from "./shared/classements.js";
import { horloge } from "./shared/pointage/index.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { lireCoursiers } from "./coursiers.js";
import { prevenir } from "./arrivees.js";

const db = () => getFirestore();
const estChauffeurJour = (j) => /CHAUFF|CONDUC/i.test(String(j?.fonction || ""));

async function coursesDuMois(jour) {
  const s = await db().collection("courses").where("statut", "==", "faite").get();
  return s.docs.map((d) => d.data()).filter((c) => String(c.fini?.date || c.date || "") >= debutDuMois(jour));
}

/** Calcule et envoie les classements du soir ; `forcer` pour les essais */
export async function tournerClassements(maintenant = Date.now(), { forcer = false } = {}) {
  const { date: jour } = horloge(maintenant);
  const ref = db().doc("config/classements");
  if (!forcer && (await ref.get()).data()?.dernier === jour) return { deja: true };

  // Coursiers de LS (jamais un coursier sans compte LS)
  const coursiers = await lireCoursiers();
  const clCoursiers = classementCoursiers(await coursesDuMois(jour), coursiers, jour);
  const msgCoursiers = messagesCoursiers(clCoursiers, jour);
  for (const m of msgCoursiers) await prevenir([m.uid], { titre: m.titre, corps: m.corps, tag: `classement-coursiers-${jour}` }, "coursiers");

  // Chauffeurs : le premier de chaque site
  const [jours, pannes, annuaire, observations] = await Promise.all([
    db().collection("pointage_jours").where("date", ">=", debutDuMois(jour)).get(),
    db().collection("entries").where("type", "==", "panne").get(),
    db().collection("annuaire").get(),
    // Comportement au volant (caméras intérieures, Suivi des convois) : retire des points
    db().collection("suivi_evenements").where("type", "==", "comportement").get().then((q) => q.docs.map((d) => d.data())).catch(() => []),
  ]);
  const uidParNom = new Map();
  annuaire.docs.forEach((d) => { const k = cleSansOrdre(d.data().nom); if (k && !uidParNom.has(k)) uidParNom.set(k, d.id); else if (k) uidParNom.set(k, null); });
  const parSite = classementChauffeurs({ journees: jours.docs.map((d) => d.data()), pannes: pannes.docs.map((d) => d.data()), observations, estChauffeur: estChauffeurJour, jour });
  let nChauffeurs = 0;
  const resume = {};
  for (const [site, cl] of Object.entries(parSite)) {
    for (const l of cl) if (!l.uid) l.uid = uidParNom.get(l.cle) || null; // homonymes : jamais deviné
    for (const m of messagesChauffeurs(site, cl, jour)) {
      await prevenir([m.uid], { titre: m.titre, corps: m.corps, tag: `classement-chauffeurs-${jour}` }, "pointage");
      nChauffeurs += 1;
    }
    resume[site] = cl.map(({ nom, uid, jours: j, km, pannes: p, comportement, score, rang }) => ({ nom, uid, jours: j, km, pannes: p, comportement, score, rang }));
  }
  await db().doc(`classements/${jour}`).set({ jour, at: maintenant, coursiers: clCoursiers, chauffeurs: resume });
  await ref.set({ dernier: jour, at: maintenant }, { merge: true });
  return { coursiers: msgCoursiers.length, chauffeurs: nChauffeurs };
}

export const classementsDuSoir = onSchedule({ schedule: "30 19 * * *", timeZone: "Africa/Abidjan", region: "europe-west1", memory: "512MiB" }, async () => {
  await tournerClassements();
});
