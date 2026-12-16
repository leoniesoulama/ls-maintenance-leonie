// =============================================================
// Retour en arrière et accueil (demande de Mme SOULAMA du 16/12/2026) : « ajouter accueil en haut à droite ; ajouter
// une flèche pour retour en arrière sur l'application ».
// Chaque changement d'écran gardé (useVuePersistante) ou de module (App) est noté dans une pile. La flèche, et aussi le
// bouton « retour » du téléphone, ramènent à l'écran d'avant. Le bouton Accueil ramène à l'accueil de la personne.
// =============================================================
import { useEffect, useState } from "react";

const MAX = 60;
const pile = [];
const setters = new Map(); // clé → setter vivant (sans enregistrement)
const abonnes = new Set();
let enRetour = false;
let installe = false;

const prevenir = () => abonnes.forEach((f) => { try { f(pile.length); } catch { /* écran fermé */ } });
const egal = (a, b) => { try { return JSON.stringify(a) === JSON.stringify(b); } catch { return a === b; } };

/** Le setter vivant d'un écran (appelé sans enregistrer le changement) */
export function enregistrerSetter(cle, f) {
  setters.set(cle, f);
  return () => { if (setters.get(cle) === f) setters.delete(cle); };
}

/** Note un changement d'écran : `avant` est rétabli au retour */
export function noterPas(cle, avant, apres) {
  if (enRetour || egal(avant, apres)) return;
  pile.push({ cle, avant });
  if (pile.length > MAX) pile.shift();
  installer();
  try { window.history.pushState({ ...(window.history.state || {}), lsNav: pile.length }, "", window.location.href); } catch { /* navigateur ancien */ }
  prevenir();
}

function retablir() {
  const pas = pile.pop();
  prevenir();
  if (!pas) return;
  enRetour = true;
  try {
    const f = setters.get(pas.cle);
    if (f) f(pas.avant);
    else if (pas.cle !== "__module") {
      // Écran fermé entre-temps : il rouvrira sur la bonne vue
      if (pas.avant === undefined || pas.avant === null) sessionStorage.removeItem(`ls-vue-${pas.cle}`);
      else sessionStorage.setItem(`ls-vue-${pas.cle}`, JSON.stringify(pas.avant));
    }
  } catch { /* stockage interdit */ }
  // Les mises à jour d'état passent dans la même tâche : on lève le drapeau juste après
  setTimeout(() => { enRetour = false; }, 0);
}

function installer() {
  if (installe || typeof window === "undefined") return;
  installe = true;
  // Bouton retour du téléphone ou du navigateur
  window.addEventListener("popstate", () => { if (pile.length) retablir(); });
}

/** Flèche « retour » : l'écran d'avant, sinon l'accueil */
export function revenir() {
  if (pile.length) {
    try { window.history.back(); return; } catch { retablir(); return; }
  }
  allerAccueil();
}

/** Bouton « Accueil » : l'accueil de la personne (accueil général, espace chauffeur, atelier…) */
export function allerAccueil() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("ls-accueil"));
}

/** Nombre d'écrans à remonter (pour griser la flèche au besoin) */
export function useNavigation() {
  const [n, setN] = useState(pile.length);
  useEffect(() => { abonnes.add(setN); return () => abonnes.delete(setN); }, []);
  return n;
}

/** À la déconnexion : la personne suivante repart sans historique */
export function viderNavigation() { pile.length = 0; enRetour = false; prevenir(); }

/** Pour les tests */
export const _pile = () => pile;
export const _vider = () => { pile.length = 0; setters.clear(); enRetour = false; };
export const _retablir = retablir;
