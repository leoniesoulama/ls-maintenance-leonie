// =============================================================
// Un superviseur ne se déclare jamais maintenancier (Mme SOULAMA, 26/12/2026) — partie serveur.
// - lireIndexEncadrement : noms de l'encadrement (liste du personnel, comptes, Opérations > Paramètres), gardés 5 min.
// - refuserEncadrement : refus d'une commande (affecter une panne, réparé, corriger le réparateur).
// - onIntervenantsEncadrement : une saisie de la Maintenance écrite directement par l'application (intervenants d'un
//   ordre de travail, maintenancier d'un incident de pneu, réparateurs) qui ajoute le nom d'un superviseur : le nom est
//   retiré, et la trace gardée dans intervenants_retires.
// Logique : shared/maintenance/reparateurs-autorises.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { indexEncadrement, encadrementParmi, estEncadrementNom, MESSAGE_ENCADREMENT_REPARATEUR } from "./shared/maintenance/reparateurs-autorises.js";

const db = () => getFirestore();
let cache = null;
const DUREE_CACHE = 5 * 60 * 1000;

export async function lireIndexEncadrement({ frais = false } = {}) {
  if (!frais && cache && Date.now() - cache.at < DUREE_CACHE) return cache.index;
  const [p, comptes, cfg] = await Promise.all([
    db().doc("caisse_config/personnel").get().then((s) => s.data()?.personnel || []).catch(() => []),
    db().collection("utilisateurs").get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
    db().doc("ops_config/config").get().then((s) => fusionnerConfigOps(s.data())).catch(() => fusionnerConfigOps({})),
  ]);
  const index = indexEncadrement({ personnel: p, comptes, cfgOps: cfg });
  cache = { at: Date.now(), index };
  return index;
}

/** Erreur à lancer si un des noms est de l'encadrement (sinon null) */
export async function encadrementRefuse(noms) {
  const index = await lireIndexEncadrement();
  const refuses = encadrementParmi(noms, index);
  return refuses.length ? MESSAGE_ENCADREMENT_REPARATEUR(refuses) : null;
}

export async function estEncadrement(nom) {
  return estEncadrementNom(nom, await lireIndexEncadrement());
}

export function oublierIndexEncadrement() { cache = null; }

const liste = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const cle = (n) => String(n ?? "").split(" (")[0].replace(/\s+/g, " ").trim().toUpperCase();

/** Noms nouvellement ajoutés dans un champ (absents avant) */
function ajoutes(avant, apres) {
  const deja = new Set(liste(avant).map(cle));
  return liste(apres).filter((n) => !deja.has(cle(n)));
}

/**
 * Corrections à appliquer à une saisie : { maj, retires } ou null. Seuls les noms ajoutés par cette écriture sont
 * regardés (un ancien nom n'est pas retiré d'office, il se corrige avec « Corriger qui a réparé »).
 */
export function correctionsEncadrement(avant, apres, index) {
  if (!apres) return null;
  const maj = {}; const retires = [];
  for (const champ of ["ot_intervenants", "reparateurs"]) {
    const refus = encadrementParmi(ajoutes(avant?.[champ], apres[champ]), index);
    if (!refus.length) continue;
    const garder = liste(apres[champ]).filter((n) => !refus.includes(String(n).split(" (")[0].replace(/\s+/g, " ").trim()));
    maj[champ] = garder; retires.push(...refus.map((nom) => ({ champ, nom })));
  }
  const rAvant = liste(avant?.repare?.reparateurs), rApres = liste(apres?.repare?.reparateurs);
  const refusR = encadrementParmi(ajoutes(rAvant, rApres), index);
  if (refusR.length) {
    maj["repare.reparateurs"] = rApres.filter((n) => !refusR.includes(String(n).split(" (")[0].replace(/\s+/g, " ").trim()));
    retires.push(...refusR.map((nom) => ({ champ: "repare.reparateurs", nom })));
  }
  if (apres.intervenant_pneu && cle(apres.intervenant_pneu) !== cle(avant?.intervenant_pneu) && estEncadrementNom(apres.intervenant_pneu, index)) {
    maj.intervenant_pneu = null; retires.push({ champ: "intervenant_pneu", nom: String(apres.intervenant_pneu).split(" (")[0] });
  }
  return retires.length ? { maj, retires } : null;
}

export const onIntervenantsEncadrement = onDocumentWritten({ document: "entries/{id}", region: "europe-west1" }, async (event) => {
  const avant = event.data?.before?.data(); const apres = event.data?.after?.data();
  if (!apres || apres.reprise) return; // historique repris : l'encadrement y est déjà écarté
  const champs = ["ot_intervenants", "reparateurs", "intervenant_pneu"];
  const change = champs.some((k) => JSON.stringify(avant?.[k] ?? null) !== JSON.stringify(apres[k] ?? null))
    || JSON.stringify(avant?.repare?.reparateurs ?? null) !== JSON.stringify(apres?.repare?.reparateurs ?? null);
  if (!change) return;
  const c = correctionsEncadrement(avant, apres, await lireIndexEncadrement());
  if (!c) return;
  await event.data.after.ref.update({
    ...c.maj,
    intervenants_retires: FieldValue.arrayUnion({ at: Date.now(), retires: c.retires, motif: "Un superviseur ne peut pas être déclaré maintenancier" }),
  }).catch((e) => console.error("Intervenants retirés :", e.message));
});
