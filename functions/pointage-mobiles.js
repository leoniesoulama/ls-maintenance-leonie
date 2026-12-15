// Valideur « là où il se trouve » (Mme SOULAMA, 15/12/2026) : site du jour de chaque valideur mobile, lu à la demande.
// Site = entrée sur site (fiche du planning), sinon le site de son pointage du jour. Logique : shared/pointage/validateurs.js.
import { getFirestore } from "firebase-admin/firestore";
import { SITE_MOBILE } from "./shared/pointage/validateurs.js";
import { clePlanning } from "./shared/planning/index.js";
import { idJour, horloge } from "./shared/pointage/index.js";

/** Configuration du Pointage complétée de `sitesMobiles` { uid: site } */
export async function avecSitesMobiles(config) {
  const db = getFirestore();
  const out = {};
  for (const x of config?.validateursSites?.[SITE_MOBILE] || []) {
    const fiche = (await db.doc(`planning/${clePlanning(x.nom)}`).get()).data();
    let site = fiche && !fiche.retire ? fiche.site || "" : "";
    if (!site) site = (await db.doc(`pointage_jours/${idJour(horloge().date, `u:${x.uid}`)}`).get()).data()?.site || "";
    if (site) out[x.uid] = site;
  }
  return { ...config, sitesMobiles: out };
}
