// Fin de service des coursiers (Mme SOULAMA, 14/12/2026) : à partir de 18 h, la question « Avez-vous fini de
// travailler ? » est envoyée à chaque coursier, puis chaque heure tant qu'il répond non.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { questionsFinService } from "./coursiers.js";

export const questionsFinServiceCoursiers = onSchedule(
  { schedule: "*/15 18-23 * * *", timeZone: "Africa/Abidjan", region: "europe-west1" },
  () => questionsFinService(),
);
