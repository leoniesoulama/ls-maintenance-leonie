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
import { estDemandeFinance } from "./shared/caisse/finance.js";
import { depensesParCategorie } from "./shared/caisse/categories-finance.js";
import REF from "./shared/caisse/listes-tableau-de-bord.json" with { type: "json" };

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

// ---------------------------------------------------------------- Dépenses du service financier par catégorie (v561)
const moisValide = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ""));
/** Paiements du mois (ou de la période du…au) des demandes du service financier, répartis par catégorie détaillée */
export async function lireDepensesCategories({ mois, du, au, perimetre = "finance" } = {}) {
  const m = moisValide(mois) ? mois : new Date().toISOString().slice(0, 7);
  const debut = Date.parse(`${du || `${m}-01`}T00:00:00Z`);
  const finMois = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).getTime();
  const fin = au ? Date.parse(`${au}T00:00:00Z`) + 86400000 : finMois;
  const D = db();
  const mvts = donnees(await D.collection("caisse_mouvements").where("at", ">=", debut).where("at", "<", fin).get())
    .filter((x) => x.type === "paiement" && Number(x.montant) < 0 && x.demande?.id);
  const ids = [...new Set(mvts.map((x) => x.demande.id))];
  const demandes = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const docs = await D.getAll(...ids.slice(i, i + 200).map((id) => D.doc(`demandes/${id}`)));
    for (const d of docs) if (d.exists) demandes.set(d.id, { id: d.id, ...d.data() });
  }
  // « finance » : paiements du service financier ; « tout » : toutes les dépenses de la Caisse (v562), les autres avec une
  // catégorie automatique d'après leur nature
  const tout = perimetre === "tout";
  const retenues = new Map([...demandes].filter(([, d]) => !d.entrainement && (tout || estDemandeFinance(d))));
  const r = depensesParCategorie({ mouvements: mvts.filter((x) => retenues.has(x.demande.id)), demandes: retenues, ref: REF });
  return { mois: m, perimetre: tout ? "tout" : "finance", du: du || `${m}-01`, au: au || new Date(finMois - 86400000).toISOString().slice(0, 10), ...r };
}
async function depensesFinanceParCategorie(request) {
  const u = utilisateur(request);
  if (!accesFinancier(u)) refus("Réservé à la RAF, à la Direction et à la comptabilité.", "permission-denied");
  await exigerDeverrouillage(u.uid, "financier", u.support || u.roleCaisse === "DG");
  const d = request.data || {};
  return lireDepensesCategories({ mois: d.mois, du: d.du, au: d.au, perimetre: d.perimetre });
}
COMMANDES_TRESORERIE.depensesFinanceParCategorie = depensesFinanceParCategorie;
