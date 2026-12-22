// =============================================================
// Comptabilité et trésorerie (Mme SOULAMA, 22/12/2026) : « pour le service financier et la Direction, dans
// Comptabilité et trésorerie, différents onglets : Caisse, factures et recouvrement, et d'autres onglets importants
// pour une gestion à 360 degrés du service financier ».
//
// Commande syntheseTresorerie : les chiffres du tableau de bord de l'écran Comptabilité et trésorerie, lus en une fois
// (rien n'est écrit) : caisse (soldes Wave et espèces, demandes à valider, à payer, payées ce mois, justificatifs
// manquants), banques (solde, chèques déposés à encaisser, émis à débiter), recouvrement clients, dépenses à payer,
// bons de travail à recevoir. Mêmes droits que le module Financier (RAF, Direction, comptabilité, support), avec le
// code personnel déverrouillé comme le Financier.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { accesFinancier, fusionnerConfigFin, tableauBanque } from "./shared/financier/index.js";
import { syntheseRecouvrement, syntheseEngagements } from "./shared/financier/recouvrement.js";
import { resteAPayer, totalDemande, montantPaye } from "./shared/caisse/acomptes.js";
import { compteBons } from "./shared/bons/index.js";
import { syntheseTresorerieDe } from "./shared/financier/tresorerie-hub.js";
import { exigerDeverrouillage } from "./code-personnel.js";

const db = () => getFirestore();
class ErreurTre extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurTre(code, m); };

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const tous = async (col) => (await db().collection(col).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const donnees = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const sansEntrainement = (l) => l.filter((d) => !d.entrainement);

/** Lit tout ce qu'il faut pour le tableau de bord (jour = AAAA-MM-JJ du serveur) */
export async function lireTresorerie(jour = new Date().toISOString().slice(0, 10), now = Date.now()) {
  const debutMoisMs = Date.parse(`${jour.slice(0, 7)}-01T00:00:00Z`);
  const D = db();
  const [wave, especes, cfgCaisse, attente, aPayer, sansJustif, mvts, cfgFin, ops, factures, encaissements, relances, engagements, bons] = await Promise.all([
    D.doc("caisse_solde/actuel").get(), D.doc("caisse_solde/especes").get(), D.doc("caisse_config/config").get(),
    D.collection("demandes").where("statut", "==", "attente").get(),
    D.collection("demandes").where("etat", "in", ["a_payer", "paiement_partiel"]).get(),
    D.collection("demandes").where("etat", "==", "paye_attente").get(),
    D.collection("caisse_mouvements").where("at", ">=", debutMoisMs).get(),
    D.doc("fin_config/config").get(), tous("fin_operations"),
    tous("fin_factures"), tous("fin_encaissements"), tous("fin_relances"), tous("fin_engagements"),
    D.collection("bons").where("statut", "in", ["attendu", "remis"]).get(),
  ]);
  const cfg = fusionnerConfigFin(cfgFin.data());
  const opsMap = new Map(ops.map((o) => [o.id, o]));
  const engs = engagements.map((e) => {
    const op = e.cheque?.operationId ? opsMap.get(e.cheque.operationId) : null;
    return e.statut === "cheque_emis" && op?.statut === "debite" ? { ...e, statut: "paye" } : e;
  });
  return syntheseTresorerieDe({
    jour, now,
    soldes: { wave: wave.exists ? wave.data().montant : null, especes: especes.exists ? especes.data().montant : null },
    seuil: cfgCaisse.data()?.seuilSolde ?? 1500000,
    attente: sansEntrainement(donnees(attente)), aPayer: sansEntrainement(donnees(aPayer)), sansJustif: sansEntrainement(donnees(sansJustif)),
    mouvements: donnees(mvts),
    banques: (cfg.banques || []).filter((b) => b.actif !== false).map((b) => ({ id: b.id, nom: b.nom, ...tableauBanque(b, ops, { du: jour.slice(0, 7) + "-01", au: jour, aujourdhui: jour }) })),
    recouvrement: syntheseRecouvrement({ factures, encaissements, relances, delais: cfg.delaisClients || {} }, jour),
    echeancier: syntheseEngagements(engs, jour),
    bons: compteBons(donnees(bons), now),
    outils: { resteAPayer, totalDemande, montantPaye },
  });
}

async function syntheseTresorerie(request) {
  const u = utilisateur(request);
  if (!accesFinancier(u)) refus("Réservé à la RAF, à la Direction et à la comptabilité.", "permission-denied");
  await exigerDeverrouillage(u.uid, "financier", u.support || u.roleCaisse === "DG");
  return lireTresorerie();
}

export const COMMANDES_TRESORERIE = { syntheseTresorerie };
