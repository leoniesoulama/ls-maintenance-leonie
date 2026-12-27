// Ration du service Maintenance (Mme SOULAMA, 26/12/2026) : lecture des saisies de la journée et des profils du personnel.
// Logique pure : shared/rations/maintenance.js. Lecture seule ; utilisé par le calcul des rations (rations.js) et la Caisse.
import { getFirestore } from "firebase-admin/firestore";
import { cleSansOrdre } from "./shared/planning/index.js";
import { indexSaisies, estServiceMaintenance, cleSaisie, DEBUT_RATION_MAINTENANCE } from "./shared/rations/maintenance.js";

const db = () => getFirestore();
const lendemain = (d) => new Date(Date.parse(`${d}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
const enDate = (v) => (v?.toDate ? v.toDate().toISOString() : typeof v === "number" ? new Date(v < 1e11 ? v * 1000 : v).toISOString() : typeof v === "string" ? v : "");

/** Profil de chaque personne de la liste du personnel : clé « mots dans le désordre » → { fonction, categorie } */
export async function lireProfilsPersonnel() {
  const d = await db().doc("caisse_config/personnel").get();
  const m = new Map();
  for (const p of (d.exists && d.data()?.personnel) || []) if (p?.nom) m.set(cleSansOrdre(p.nom), { fonction: p.poste || "", categorie: p.categorie || "" });
  return m;
}

/** Index des saisies de la Maintenance du `du` au `au` (dates AAAA-MM-JJ) : clé `date|nom` → nombre */
export async function lireSaisiesMaintenance(du, au) {
  if (au < DEBUT_RATION_MAINTENANCE) return new Map();
  const debut = du < DEBUT_RATION_MAINTENANCE ? DEBUT_RATION_MAINTENANCE : du;
  const fin = lendemain(au);
  const champs = ["maintenancier", "ts", "doublon_de"];
  const [parDate, parTexte, pneus, actions] = await Promise.all([
    db().collection("entries").where("ts", ">=", new Date(`${debut}T00:00:00Z`)).where("ts", "<", new Date(`${fin}T00:00:00Z`)).select(...champs).get(),
    db().collection("entries").where("ts", ">=", debut).where("ts", "<", fin).select(...champs).get(),
    db().collection("journal_pneus").where("date", ">=", debut).where("date", "<=", au).select("saisiPar", "date").get(),
    db().collection("journal_actions").where("date", ">=", debut).where("date", "<=", au).select("nom", "date", "service").get(),
  ]);
  const vus = new Set();
  const entries = [];
  for (const x of [...parDate.docs, ...parTexte.docs]) {
    if (vus.has(x.id)) continue;
    vus.add(x.id);
    const e = x.data();
    entries.push({ maintenancier: e.maintenancier, doublon_de: e.doublon_de, date: enDate(e.ts).slice(0, 10) });
  }
  return indexSaisies({ entries, pneus: pneus.docs.map((x) => x.data()), actions: actions.docs.map((x) => x.data()) });
}

/**
 * Fonction pour le calcul : (journée, poste du planning) → { saisies } si la personne est du service Maintenance, sinon null.
 * La fonction de la journée passe en premier, puis la liste du personnel (catégorie MAINTENANCE), puis le planning.
 */
export async function regleMaintenancePour(du, au) {
  if (au < DEBUT_RATION_MAINTENANCE) return () => null;
  const [profils, saisies] = await Promise.all([lireProfilsPersonnel(), lireSaisiesMaintenance(du, au)]);
  return (j, poste = "") => {
    const p = profils.get(cleSansOrdre(j?.nom)) || {};
    const fonction = j?.fonction || p.fonction || "";
    if (!estServiceMaintenance({ fonction, poste: fonction ? "" : poste, categorie: p.categorie || j?.categorie || "" })) return null;
    return { saisies: saisies.get(cleSaisie(j.nom, j.date)) || 0 };
  };
}
