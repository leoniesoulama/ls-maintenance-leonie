// Fin de service des coursiers (Mme SOULAMA, 14/12/2026) : à partir de 18 h, la question « Avez-vous fini de
// travailler ? » est envoyée à chaque coursier, puis chaque heure tant qu'il répond non.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { questionsFinService, appliquerRetoursAbidjanaise } from "./coursiers.js";

export const questionsFinServiceCoursiers = onSchedule(
  { schedule: "*/15 18-23 * * *", timeZone: "Africa/Abidjan", region: "europe-west1" },
  () => questionsFinService(),
);

// v451 : actions faites dans l'appli de l'Abidjanaise par un coursier sans compte LS (M. OUATTARA Aziz) sur ses
// courses de LS, appliquées toutes les 5 minutes (v453 : moins d’appels à la base de l’Abidjanaise).
export const retoursCoursesAbidjanaise = onSchedule(
  { schedule: "*/5 * * * *", timeZone: "Africa/Abidjan", region: "europe-west1" },
  () => appliquerRetoursAbidjanaise().catch((e) => console.warn("Abidjanaise : retours non appliqués", e?.message || e)),
);
