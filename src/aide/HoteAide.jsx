// Hôte du mode d'emploi et de la recherche des modules (16/12/2026), monté une fois dans main.jsx :
// écoute l'événement « ls-aide » et charge l'écran demandé à la demande (pas dans le paquet principal).
import React, { Suspense, lazy, useEffect, useState } from "react";

const ModeEmploi = lazy(() => import("./ModeEmploi"));
const RechercheModule = lazy(() => import("./RechercheModule"));

export default function HoteAide() {
  const [ouvert, setOuvert] = useState(null);
  useEffect(() => {
    const ecoute = (e) => setOuvert({ ...(e.detail || {}), n: Date.now() });
    const accueil = () => setOuvert(null); // bouton « Accueil » : on referme le mode d'emploi et la recherche
    window.addEventListener("ls-aide", ecoute);
    window.addEventListener("ls-accueil", accueil);
    return () => { window.removeEventListener("ls-aide", ecoute); window.removeEventListener("ls-accueil", accueil); };
  }, []);
  if (!ouvert) return null;
  const fermer = () => setOuvert(null);
  return (
    <Suspense fallback={null}>
      {ouvert.sorte === "recherche"
        ? <RechercheModule key={ouvert.n} module={ouvert.module || ""} onClose={fermer} />
        : <ModeEmploi key={ouvert.n} chapitre={ouvert.chapitre || ""} question={ouvert.question || ""} module={ouvert.module || ""} q={ouvert.q || ""} onClose={fermer} />}
    </Suspense>
  );
}
