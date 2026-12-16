// Camions et engins présents sur les sites un jour donné (preuve du jour, commande serveur `vehiculesSurSites`),
// pour le module Flotte et le tableau de bord de la Maintenance (Mme SOULAMA, 16/12/2026). Relu toutes les 5 minutes.
// undefined = en cours de lecture ; null = illisible (repli sur l'ancien calcul).
import { useEffect, useState } from "react";
import { appeler } from "./session";

export function useVehiculesJour(date, demo) {
  const [etat, setEtat] = useState(demo !== undefined ? demo : undefined);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (demo !== undefined) return undefined;
    let vivant = true;
    const lire = () => appeler("vehiculesSurSites", date ? { date } : {})
      .then((r) => vivant && setEtat({ date: r.date, aujourdhui: r.aujourdhui, vehicules: r.vehicules || [] }))
      .catch(() => vivant && setEtat(null));
    lire();
    const t = setInterval(lire, 5 * 60000);
    return () => { vivant = false; clearInterval(t); };
  }, [date, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...(etat || {}), lu: etat !== undefined, illisible: etat === null, relire: () => setN((x) => x + 1) };
}
