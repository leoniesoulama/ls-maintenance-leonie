// Accès au module Pilotage (léger, lu par App) : Direction, Mme Tano, support d'office ; pour un autre compte de la
// caisse, le serveur décide (deux personnes nommées côté serveur seulement), réponse gardée sur le téléphone.
import { useEffect, useState } from "react";
import { appeler } from "../session";

const cle = (uid) => `ls-acces-pilotage-${uid}`;
export const accesPilotageDirect = (s) => !!s?.uid && (s.support === true || ["DG", "RAF"].includes(s.roleCaisse));

export function useAccesPilotage(session) {
  const direct = accesPilotageDirect(session);
  const candidat = !direct && session?.roleCaisse === "CAISSE" && !!session?.uid;
  const [ok, setOk] = useState(() => {
    if (!candidat) return false;
    try { return localStorage.getItem(cle(session.uid)) === "1"; } catch { return false; }
  });
  useEffect(() => {
    if (!candidat) return undefined;
    let vivant = true;
    appeler("accesPilotage", {}).then((r) => {
      if (!vivant) return;
      setOk(!!r?.ok);
      try { localStorage.setItem(cle(session.uid), r?.ok ? "1" : "0"); } catch { /* stockage indisponible */ }
    }).catch(() => { /* hors réseau : dernière réponse gardée */ });
    return () => { vivant = false; };
  }, [candidat, session?.uid]);
  return direct || (candidat && ok);
}
