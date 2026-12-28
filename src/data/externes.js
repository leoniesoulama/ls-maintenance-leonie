// =============================================================
// Intervenants externes enregistrés (mnt_config/intervenants_externes, écrit par le serveur ; 28/12/2026).
// Abonnement lancé par App.jsx à la connexion : le registre du module partagé (estIntervenantExterne, listes des
// maintenanciers) est tenu à jour, et gardé sur le téléphone pour le hors-ligne.
// =============================================================
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { definirExternesEnregistres } from "../../functions/shared/maintenance/intervenants-externes.js";

const CLE_CACHE = "ls-intervenants-externes";
try { definirExternesEnregistres(JSON.parse(localStorage.getItem(CLE_CACHE) || "[]")); } catch { /* cache illisible */ }
const abonnes = new Set();
let empreinte = "";

export function suivreIntervenantsExternes() {
  return onSnapshot(doc(db, "mnt_config", "intervenants_externes"), (s) => {
    const liste = (s.exists() ? s.data()?.liste : null) || [];
    const e = JSON.stringify(liste);
    if (e === empreinte) return;
    empreinte = e;
    definirExternesEnregistres(liste);
    try { localStorage.setItem(CLE_CACHE, e); } catch { /* stockage plein */ }
    abonnes.forEach((f) => f());
  }, (er) => console.error("Intervenants externes :", er));
}
export const surChangementExternes = (f) => { abonnes.add(f); return () => abonnes.delete(f); };
