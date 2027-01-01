// =============================================================
// « Mon dossier administratif » (maquette des accueils de Mme SOULAMA, 16/12/2026) : chauffeurs, opérateurs,
// débâcheurs et maintenanciers voient leur prochaine montée sur site, leurs fiches de paie (la plus récente d'abord),
// leurs informations et leurs documents. Chacun ne voit que son propre dossier : tout est lu ici, à partir du compte
// connecté, jamais d'après un nom envoyé par le téléphone. Les fiches de paie s'ouvrent avec le code personnel.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { exigerDeverrouillage } from "./code-personnel.js";
import { cleSansOrdre } from "./shared/planning/index.js";
import { horloge } from "./shared/pointage/index.js";
import { prochaineMontee } from "./shared/espaces.js";
import { siteActuel } from "./shared/sites.js";

const db = () => getFirestore();
class ErreurDossier extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurDossier(code, m); };
const DUREE_LIEN_MS = 5 * 60000;
const STATUTS_CACHES = ["remplace", "archive", "rejete"];

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || t.name || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}

/** Fiche RH de la personne connectée : rattachée au compte, sinon la seule fiche du même nom (mots dans n'importe quel ordre) */
export async function salarieDuCompte(u) {
  const parUid = await db().collection("rh_salaries").where("uid", "==", u.uid).limit(1).get();
  if (!parUid.empty) return parUid.docs[0].data();
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data() || {};
  const cle = cleSansOrdre(profil.nom || u.nom);
  if (!cle) return null;
  const memes = (await db().collection("rh_salaries").get()).docs.map((d) => d.data())
    .filter((s) => !s.uid && s.statut !== "sorti" && cleSansOrdre(s.nom) === cle);
  return memes.length === 1 ? memes[0] : null;
}

const moisSuivant = (m) => { const [a, n] = m.split("-").map(Number); return n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, "0")}`; };

async function casesPlanning(nom, aujourdhui) {
  const cle = cleSansOrdre(nom);
  const fiches = (await db().collection("planning").get()).docs.filter((d) => cleSansOrdre(d.data()?.nom) === cle && !d.data()?.retire);
  if (fiches.length !== 1) return { cases: {}, fiche: null };
  const id = fiches[0].id;
  const mois = [aujourdhui.slice(0, 7), moisSuivant(aujourdhui.slice(0, 7))];
  const lignes = await Promise.all(mois.map((m) => db().doc(`planning_lignes/${m}_${id}`).get()));
  const cases = {};
  lignes.forEach((s, i) => { for (const [jj, c] of Object.entries(s.data()?.j || {})) if (c?.c) cases[`${mois[i]}-${jj}`] = { c: c.c, s: siteActuel(c.s || "") }; });
  return { cases, fiche: fiches[0].data() };
}

/** Lecture du dossier de la personne connectée */
async function monDossierAdministratif(request) {
  const u = utilisateur(request);
  const { date: aujourdhui } = horloge();
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data() || {};
  const nom = profil.nom || u.nom;
  const sal = await salarieDuCompte(u);
  const depuis = Date.now() - 20 * 86400000;
  const [transports, remplacements, jours, planning, personnel, rotations] = await Promise.all([
    db().collection("demandes").where("type", "==", "transport").where("createdAt", ">=", depuis).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    db().collection("remplacements").where("remplacantCle", "==", cleSansOrdre(nom)).get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
    db().collection("pointage_jours").where("uid", "==", u.uid).orderBy("date", "desc").limit(10).get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
    casesPlanning(nom, aujourdhui),
    db().doc("caisse_config/personnel").get().then((s) => s.data()?.personnel || []).catch(() => []),
    db().collection("rotations_preparees").where("dateDepart", ">=", aujourdhui).get().then((s) => s.docs.map((d) => d.data())).catch(() => []),
  ]);
  const montee = prochaineMontee({ nom, aujourdhui, demandes: transports, remplacements, cases: planning.cases, pointages: jours.map((j) => ({ ...j, site: siteActuel(j.site || "") })),
    rotations: rotations.map((r) => ({ ...r, site: siteActuel(r.site || "") })) });
  const ligne = personnel.find((p) => cleSansOrdre(p?.nom) === cleSansOrdre(nom)) || {};
  const pieces = sal ? (await db().collection("rh_documents").where("matricule", "==", sal.matricule).get()).docs.map((d) => d.data()) : [];
  const visibles = pieces.filter((p) => !p.confidentiel && !STATUTS_CACHES.includes(p.statut));
  const fichesPaie = visibles.filter((p) => p.type === "fiche_paie").sort((a, b) => String(b.mois || "").localeCompare(String(a.mois || "")) || (b.depot?.at || 0) - (a.depot?.at || 0))
    .map((p) => ({ id: p.id, mois: p.mois || "", deposeLe: p.depot?.at || null, pdf: !!p.fichier?.pdf }));
  const documents = visibles.filter((p) => p.type !== "fiche_paie").sort((a, b) => String(a.libelleType).localeCompare(String(b.libelleType), "fr"))
    .map((p) => ({ id: p.id, libelle: p.titre || p.libelleType, type: p.type, fin: p.fin || "", statut: p.statut, pdf: !!p.fichier?.pdf }));
  return {
    ok: true,
    identite: {
      nom, matricule: sal?.matricule || "", poste: ligne.poste || profil.poste || sal?.poste || "", categorie: ligne.categorie || profil.categorie || "",
      site: siteActuel(planning.fiche?.site || ligne.site || sal?.site || ""), telephone: ligne.telephone || sal?.telephone || "",
      dateEntree: sal?.dateEntree || sal?.contrat?.debut || "", contrat: sal?.contrat ? { type: sal.contrat.type || "", fin: sal.contrat.fin || "" } : null,
      communautaire: !!sal?.communautaire,
    },
    montee, fichesPaie, documents, sansFiche: !sal,
  };
}

/** Ouvrir un de ses documents (lien de 5 minutes) ; une fiche de paie demande le code personnel */
async function ouvrirMonDocument(request) {
  const u = utilisateur(request);
  const id = String(request.data?.id || "").slice(0, 60);
  const s = await db().doc(`rh_documents/${id}`).get();
  if (!s.exists) refus("Document introuvable.", "not-found");
  const p = s.data();
  const sal = await salarieDuCompte(u);
  if (!sal || p.matricule !== sal.matricule || p.confidentiel || STATUTS_CACHES.includes(p.statut)) refus("Document introuvable.", "not-found");
  if (p.type === "fiche_paie") await exigerDeverrouillage(u.uid, "dossier");
  let url;
  try {
    [url] = await getStorage().bucket().file(p.fichier.path).getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4" });
  } catch (e) {
    console.error("Lien signé dossier :", e);
    refus("Le document ne peut pas être ouvert pour le moment. Prévenez le support.", "internal");
  }
  await db().collection("rh_audit").add({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, role: "SALARIE", action: "ouverture", objet: `rh_documents/${id}`, matricule: p.matricule, type: p.type });
  return { ok: true, url, pdf: !!p.fichier?.pdf };
}

export const COMMANDES_DOSSIER_ADMIN = { monDossierAdministratif, ouvrirMonDocument };
