// =============================================================
// Pièces d'identité réclamées au pointage (Mme SOULAMA, 16/12/2026). Logique pure : shared/rh/pieces-pointage.js.
// La fiche RH d'une personne est retrouvée par son compte, sinon par son nom (mots dans n'importe quel ordre, une seule
// fiche) ; sans fiche, rien n'est réclamé ni bloqué. Les photos (recto, verso) vont dans le dossier RH
// (Storage rh/dossiers/{matricule}/…, pièce « à vérifier », origine « pointage »).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { cleSansOrdre } from "./shared/planning/index.js";
import { cleNom, masquer } from "./shared/rh/dossiers.js";
import { etatReclamation, controlerDepotPointage, LIBELLES_PIECES } from "./shared/rh/pieces-pointage.js";

const db = () => getFirestore();
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

let cacheFiches = { at: 0, liste: null };
/** Fiche RH d'une personne (compte, puis nom exact, puis mots dans n'importe quel ordre ; une seule fiche) */
export async function ficheDe({ uid, nom }) {
  if (uid) {
    const s = await db().collection("rh_salaries").where("uid", "==", uid).limit(1).get();
    if (!s.empty) return s.docs[0].data();
  }
  const cle = cleNom(nom);
  if (!cle) return null;
  const exact = await db().collection("rh_salaries").where("cleNom", "==", cle).limit(2).get();
  if (exact.size === 1) return exact.docs[0].data();
  if (!cacheFiches.liste || Date.now() - cacheFiches.at > 5 * 60000) {
    cacheFiches = { at: Date.now(), liste: (await db().collection("rh_salaries").get()).docs.map((d) => d.data()) };
  }
  const k = cleSansOrdre(nom);
  const trouves = cacheFiches.liste.filter((s) => s.statut !== "sorti"
    && [s.nom, ...(Array.isArray(s.autresNoms) ? s.autresNoms : [])].some((n) => cleSansOrdre(n) === k));
  return trouves.length === 1 ? trouves[0] : null;
}
export const viderCacheFiches = () => { cacheFiches = { at: 0, liste: null }; };

/** Réclamation du jour pour une personne : null si rien ne manque, avant le 17/12 ou sans fiche RH */
export async function reclamationDe({ uid, nom, date }) {
  const salarie = await ficheDe({ uid, nom });
  if (!salarie) return null;
  const pieces = (await db().collection("rh_documents").where("matricule", "==", salarie.matricule).get()).docs.map((d) => d.data());
  return etatReclamation({ salarie, pieces, date });
}

async function fichierPropre(f, matricule) {
  if (!f || typeof f.path !== "string" || !f.path.startsWith(`rh/dossiers/${matricule}/`) || f.path.includes("..")) throw new Error("Photo manquante.");
  const [existe] = await getStorage().bucket().file(f.path).exists();
  if (!existe) throw new Error("La photo n'a pas été reçue : reprenez-la.");
  return { path: f.path, nom: texte(f.nom, 120) || "Photo", pdf: !!f.pdf };
}

/**
 * Dépôt fait au pointage, par la personne ou par le responsable qui la pointe : pièce « à vérifier » avec le recto et le
 * verso, ou déclaration « je n'ai pas de permis ». `par` = { uid, nom } de l'auteur.
 */
export async function deposerAuPointage({ membre, v, par, assiste }) {
  const salarie = await ficheDe({ uid: membre.uid, nom: membre.nom });
  if (!salarie) throw Object.assign(new Error("Aucun dossier RH n'est trouvé à ce nom : adressez-vous à la RH."), { code: "not-found" });
  const err = controlerDepotPointage(v, salarie);
  if (err) throw Object.assign(new Error(err), { code: "invalid-argument" });
  const now = Date.now();
  const auteur = { uid: par.uid, nom: par.nom };
  if (v.sansPermis) {
    await db().doc(`rh_salaries/${salarie.matricule}`).update({
      sansPermis: { at: now, par: auteur, assiste: !!assiste },
      histo: FieldValue.arrayUnion({ at: now, par: auteur, action: "Déclare ne pas avoir de permis de conduire (au pointage)" }),
    });
    await db().collection("rh_audit").add({ at: now, par: auteur, role: "POINTAGE", action: "sans_permis", objet: `rh_salaries/${salarie.matricule}`, matricule: salarie.matricule });
    viderCacheFiches();
    return { ok: true, sansPermis: true };
  }
  const recto = await fichierPropre(v.recto, salarie.matricule);
  const verso = await fichierPropre(v.verso, salarie.matricule);
  const numero = texte(v.numero, 40);
  const docRef = db().collection("rh_documents").doc();
  const existantes = (await db().collection("rh_documents").where("matricule", "==", salarie.matricule).get()).docs.map((d) => d.data());
  if (existantes.some((d) => d.type === v.type && !["remplace", "archive", "rejete"].includes(d.statut))) {
    throw Object.assign(new Error(`${LIBELLES_PIECES[v.type]} : déjà déposée dans le dossier.`), { code: "already-exists" });
  }
  const tx = db().batch();
  {
    tx.set(docRef, {
      id: docRef.id, matricule: salarie.matricule, nom: salarie.nom, uid: salarie.uid || null, type: v.type, titre: "", dateDocument: "", fin: "",
      categories: [], emetteur: "", observation: "", libelleType: LIBELLES_PIECES[v.type], rubrique: v.type === "permis" ? "permis" : "identite",
      confidentiel: false, numeroMasque: masquer(numero), fichier: recto, verso, version: 1, remplace: null, remplacePar: null,
      statut: "a_verifier", aCompleter: true, origine: "pointage",
      depot: { at: now, par: auteur, parLeSalarie: !assiste, auPointage: true },
      verification: null,
      histo: [{ at: now, par: auteur, action: assiste ? "Déposée au pointage (photos prises par le responsable)" : "Déposée au pointage (recto et verso)" }],
    });
    if (numero) tx.set(db().doc(`rh_secrets/${docRef.id}`), { numero, matricule: salarie.matricule });
    tx.set(db().collection("rh_audit").doc(), { at: now, par: auteur, role: "POINTAGE", action: "depot", objet: `rh_documents/${docRef.id}`, matricule: salarie.matricule, type: v.type, version: 1 });
  }
  await tx.commit();
  return { ok: true, id: docRef.id };
}
