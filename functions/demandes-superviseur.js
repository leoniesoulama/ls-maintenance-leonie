// =============================================================
// Onglet « En attente » du superviseur dans la Caisse (Mme SOULAMA, 14/12/2026). Logique : shared/caisse/superviseur.js.
// Lecture par commande (le superviseur ne lit pas les demandes des autres directement : aucune règle à publier).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { sitesSuperviseur, pourSuperviseur, compteSuperviseur, ETATS_SUPERVISEUR } from "./shared/caisse/superviseur.js";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import { siteActuel } from "./shared/sites.js";
import { estConfidentielle } from "./shared/caisse/finance.js";
import { lireSitesConfig } from "./parametres.js";

const db = () => getFirestore();
class ErreurSup extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Liste allégée (le résultat d'une commande tient dans un document) : la fiche complète se lit par `demandeSuperviseur` */
export function allegee(d) {
  const { histo, ...reste } = d;
  return {
    ...reste,
    allegee: true,
    lignes: (d.lignes || []).map((l) => ({ benef: l?.benef || "", poste: l?.poste || "", chauffeur: l?.chauffeur || "" })),
    groupe: (d.groupe || []).map((g) => ({ nom: g?.nom || "", lib: g?.lib || "" })),
    photos: (d.photos || []).map(() => ({})),
    proformas: (d.proformas || []).map(() => ({})),
    ...(d.infos ? { infos: { attente: !!d.infos.attente, echanges: (d.infos.echanges || []).slice(-1) } } : {}),
    acomptes: (d.acomptes || []).map((a) => ({ montant: Number(a?.montant) || 0 })),
  };
}

async function contexte(request) {
  if (!request.auth) throw new ErreurSup("unauthenticated", "Connexion requise.");
  const t = request.auth.token || {};
  if (t.actif !== true) throw new ErreurSup("permission-denied", "Compte inactif.");
  const u = { uid: request.auth.uid };
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  const sites = sitesSuperviseur(u, cfg);
  if (sites === undefined) throw new ErreurSup("permission-denied", "Réservé aux superviseurs, dispatcheurs, responsables et coordinateurs des Opérations.");
  await lireSitesConfig();
  return { u, sites };
}

async function demandesSuperviseur(request) {
  const { u, sites } = await contexte(request);
  const s = await db().collection("demandes").where("etat", "in", ETATS_SUPERVISEUR).get();
  const maintenant = Date.now();
  const demandes = s.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((d) => pourSuperviseur(d, { uid: u.uid, sites, actuel: siteActuel, maintenant }) && (!estConfidentielle(d) || d.demandeur?.uid === u.uid))
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  return { demandes: demandes.slice(0, 400).map(allegee), total: demandes.length, sites, compte: compteSuperviseur(demandes), maintenant };
}

/** Fiche complète d'une demande de l'onglet (mêmes conditions que la liste) */
async function demandeSuperviseur(request) {
  const { u, sites } = await contexte(request);
  const id = String(request.data?.id || "").slice(0, 120);
  const snap = id ? await db().doc(`demandes/${id}`).get() : null;
  const d = snap?.exists ? { id, ...snap.data() } : null;
  if (!d || !pourSuperviseur(d, { uid: u.uid, sites, actuel: siteActuel }) || (estConfidentielle(d) && d.demandeur?.uid !== u.uid)) throw new ErreurSup("not-found", "Demande introuvable ou hors de vos sites.");
  return { demande: d };
}

export const COMMANDES_SUPERVISEUR = { demandesSuperviseur, demandeSuperviseur };
