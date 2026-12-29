// Arrivées par transport (29/12/2026) : chauffeurs au transport « Départ sur site » payé, rotation à faire par la RH.
import { useCallback, useEffect, useState } from "react";
import { appeler, messageErreur } from "../session";
import { confirmer } from "../Dialogues";

/** Liste relue toutes les 2 minutes ; site vide = tous les sites */
export function useArriveesTransport(site = "") {
  const [etat, setEtat] = useState({ liste: [], peut: false, lu: false });
  const recharger = useCallback(() => {
    appeler("arriveesParTransport", { site }).then((r) => setEtat({ liste: r.arrivees || [], peut: !!r.peut, lu: true })).catch(() => setEtat((e) => ({ ...e, lu: true })));
  }, [site]);
  useEffect(() => { recharger(); const t = setInterval(recharger, 120000); return () => clearInterval(t); }, [recharger]);
  return { ...etat, recharger };
}

/** « Faire la rotation » (RH) : entrée sur le site, la ligne sort de la liste */
export async function faireRotation(a, onToast, apres) {
  if (!(await confirmer(`Faire la rotation de ${a.nom} sur ${a.site} ? Il est entré sur le site (Opérations et planning suivent).`, { titre: "Rotation", ok: "Faire la rotation" }))) return;
  try { await appeler("faireRotationArrivee", { nom: a.nom, site: a.site, id: a.id }); onToast?.(`Rotation faite : ${a.nom} sur ${a.site}`); apres?.(); }
  catch (e) { onToast?.(messageErreur(e), "err"); }
}
