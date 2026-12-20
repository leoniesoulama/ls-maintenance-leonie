// =============================================================
// Journal des actions (Pilotage, Mme SOULAMA, 20/12/2026) : chaque action réussie d'un compte (pas les lectures)
// est notée dans journal_actions { at, date, uid, nom, roleCaisse, type, service, pour } pour savoir, chaque jour,
// quels services et quels responsables n'ont rien fait. Jamais bloquant ; le support technique n'est pas noté.
// Lu par la commande du module Pilotage (aucune règle à publier).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { estAction } from "./shared/pilotage/activite.js";

/** Note une action réussie (ne lève jamais d'erreur) */
export async function journaliserAction(cmd, auth, service, maintenant = Date.now()) {
  try {
    if (!auth?.uid || auth.token?.t === true || !estAction(cmd?.type)) return;
    const pour = typeof cmd.data?.cle === "string" ? cmd.data.cle.slice(0, 120) : null;
    await getFirestore().collection("journal_actions").add({
      at: maintenant, date: new Date(maintenant).toISOString().slice(0, 10), uid: auth.uid, nom: String(auth.nom || "").slice(0, 120),
      roleCaisse: auth.token?.c || null, type: cmd.type, service: service || "administration", ...(pour ? { pour } : {}),
    });
  } catch (e) {
    console.error("Journal des actions :", e.message);
  }
}
