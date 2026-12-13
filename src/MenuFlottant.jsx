// =============================================================
// Menu flottant des listes déroulantes (v411, demande de Mme SOULAMA du 13/12/2026 : « facilite la sélection des
// chauffeurs, c'est difficile de faire descendre le curseur »).
// Avant, le menu s'ouvrait DANS son conteneur : dans une fenêtre (Affecter du personnel…) il était coupé en bas et
// la fenêtre défilait elle aussi, deux barres de défilement l'une dans l'autre. Maintenant le menu est posé
// par-dessus tout l'écran (portail), sous la case, ou au-dessus s'il y a plus de place, à la hauteur disponible ;
// sinon centré sur l'écran ; la liste défile seule (la page ne bouge pas quand on arrive au bout). Il suit la case si on fait défiler.
// Enfants : en-tête, recherche, puis la liste avec la classe LISTE_FLOTTANTE.
// =============================================================
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Classe de la partie qui défile (remplace max-h-64 / max-h-72) */
export const LISTE_FLOTTANTE = "flex-1 min-h-0 overflow-y-auto overscroll-contain";

const MARGE = 8;
const ECART = 6;

/** Position du menu d'après la case (calcul pur, testé) */
export function positionMenu(r, { largeur: W, hauteur: H, haut: H0 = 0, largeurMin = 256, hauteurMax = 560, alignerDroite = false }) {
  const largeur = Math.min(Math.max(r.width, largeurMin), W - 2 * MARGE);
  let left = alignerDroite ? r.right - largeur : r.left;
  if (left + largeur > W - MARGE) left = r.right - largeur;
  left = Math.min(Math.max(MARGE, left), W - MARGE - largeur);
  const bas = H0 + H - r.bottom - MARGE - ECART;
  const haut = r.top - H0 - MARGE - ECART;
  // Ni dessous ni dessus assez de place (portable, fenêtre au milieu de l'écran) : liste centrée sur presque tout l'écran
  if (Math.max(bas, haut) < 420) {
    const dispo = Math.max(150, Math.min(hauteurMax, H - 2 * MARGE));
    return { left, width: largeur, top: H0 + Math.max(MARGE, (H - dispo) / 2), maxHeight: dispo, centre: true, ecranHaut: H0, ecranHauteur: H };
  }
  const versLeHaut = bas < 320 && haut > bas;
  const dispo = Math.max(150, Math.min(hauteurMax, versLeHaut ? haut : bas));
  return versLeHaut
    ? { left, width: largeur, top: Math.max(H0 + MARGE, r.top - ECART - dispo), maxHeight: dispo, versLeHaut: true, ancreHaut: r.top - ECART }
    : { left, width: largeur, top: r.bottom + ECART, maxHeight: dispo, versLeHaut: false };
}

export default function MenuFlottant({ ancre, onFermer, largeurMin = 256, hauteurMax = 560, alignerDroite = false, className = "", children }) {
  const panneau = useRef(null);
  const [pos, setPos] = useState(null);
  const calculer = useCallback(() => {
    const el = ancre.current;
    if (!el) return;
    const vv = window.visualViewport;
    const p = positionMenu(el.getBoundingClientRect(), {
      largeur: window.innerWidth, hauteur: vv ? vv.height : window.innerHeight, haut: vv ? vv.offsetTop : 0,
      largeurMin, hauteurMax, alignerDroite,
    });
    // Ouvert vers le haut : collé au-dessus de la case même si le contenu est moins haut que la place disponible
    if (p.versLeHaut && panneau.current) {
      const h = Math.min(panneau.current.scrollHeight, p.maxHeight);
      p.top = Math.max(MARGE, p.ancreHaut - h);
    }
    if (p.centre && panneau.current) {
      const h = Math.min(panneau.current.scrollHeight, p.maxHeight);
      p.top = p.ecranHaut + Math.max(MARGE, (p.ecranHauteur - h) / 2);
    }
    setPos((a) => (a && a.left === p.left && a.top === p.top && a.width === p.width && a.maxHeight === p.maxHeight ? a : p));
  }, [ancre, largeurMin, hauteurMax, alignerDroite]);
  useLayoutEffect(() => { calculer(); });
  useEffect(() => {
    const vv = window.visualViewport;
    window.addEventListener("resize", calculer);
    window.addEventListener("scroll", calculer, true);
    vv?.addEventListener("resize", calculer);
    vv?.addEventListener("scroll", calculer);
    return () => {
      window.removeEventListener("resize", calculer);
      window.removeEventListener("scroll", calculer, true);
      vv?.removeEventListener("resize", calculer);
      vv?.removeEventListener("scroll", calculer);
    };
  }, [calculer]);
  useEffect(() => {
    if (!onFermer) return undefined;
    const dehors = (e) => {
      if (ancre.current?.contains(e.target) || panneau.current?.contains(e.target)) return;
      onFermer();
    };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("touchstart", dehors);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("touchstart", dehors); };
  }, [ancre, onFermer]);
  return createPortal(
    <div ref={panneau} data-menu-flottant=""
      style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? 0, width: pos?.width, maxHeight: pos?.maxHeight, visibility: pos ? "visible" : "hidden" }}
      className={`z-[1000] flex flex-col ${className}`}>
      {children}
    </div>,
    document.body
  );
}
