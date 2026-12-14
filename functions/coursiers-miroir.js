// =============================================================
// Courses de LS visibles dans l'appli de L'Abidjanaise (Mme SOULAMA, 14/12/2026 : « les deux entreprises doivent voir
// les courses de Koffi, triées par zone »). À chaque écriture d'une course de LS confiée à un coursier commun aux deux
// sociétés, sa copie est écrite dans la base de l'Abidjanaise (`courses_ls/{id}`, lecture seule là-bas) ; si la course
// passe à un coursier qui n'est pas à l'Abidjanaise, ou est supprimée, la copie est retirée. Jamais bloquant.
// Rattrapage toutes les heures (courses ouvertes et courses changées depuis 2 jours).
// =============================================================
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore } from "firebase-admin/firestore";
import { OUVERTS } from "./shared/coursiers/index.js";
import { membreAbidjanaisePour, courseVersAbidjanaise } from "./shared/coursiers/abidjanaise.js";
import { equipeAbidjanaise, ecrireCourseLsChezAbidjanaise } from "./abidjanaise.js";

/** Recopie une course de LS (ou retire sa copie) ; @returns "ecrite" | "retiree" | "ignoree" */
export async function recopierCourse(id, course, avant = null) {
  const equipe = await equipeAbidjanaise();
  const membre = course ? membreAbidjanaisePour(course.coursier?.nom, equipe) : null;
  if (membre) {
    await ecrireCourseLsChezAbidjanaise(id, courseVersAbidjanaise(course, membre));
    return "ecrite";
  }
  // Plus de coursier commun (ou course supprimée) : la copie éventuelle est retirée
  const avaitCopie = !avant || membreAbidjanaisePour(avant.coursier?.nom, equipe);
  if (avaitCopie) { await ecrireCourseLsChezAbidjanaise(id, null); return "retiree"; }
  return "ignoree";
}

export const onCourseLsVersAbidjanaise = onDocumentWritten({ document: "courses/{id}", region: "europe-west1" }, async (event) => {
  const apres = event.data?.after?.exists ? event.data.after.data() : null;
  const avant = event.data?.before?.exists ? event.data.before.data() : null;
  try { await recopierCourse(event.params.id, apres, avant); }
  catch (e) { console.warn("Abidjanaise : copie de la course impossible", event.params.id, e?.message || e); }
});

/** Rattrapage : courses ouvertes et courses changées depuis 2 jours */
export async function rattraperCoursesAbidjanaise(maintenant = Date.now()) {
  const db = getFirestore();
  const [ouvertes, recentes] = await Promise.all([
    db.collection("courses").where("statut", "in", OUVERTS).get(),
    db.collection("courses").where("majLe", ">=", maintenant - 2 * 86400000).get(),
  ]);
  const vues = new Map();
  for (const d of [...ouvertes.docs, ...recentes.docs]) vues.set(d.id, d.data());
  let ecrites = 0;
  for (const [id, c] of vues) {
    try { if ((await recopierCourse(id, c, c)) === "ecrite") ecrites += 1; }
    catch (e) { console.warn("Abidjanaise : rattrapage impossible", id, e?.message || e); }
  }
  return { ecrites, vues: vues.size };
}

export const coursesVersAbidjanaise = onSchedule({ schedule: "15 * * * *", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => rattraperCoursesAbidjanaise());
