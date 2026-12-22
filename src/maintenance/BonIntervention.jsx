// =============================================================
// Bon d'intervention d'une panne (Mme SOULAMA, 22/12/2026) : état affiché partout où la panne apparaît, et bouton
// « Avoir reçu » du maintenancier (le temps prévu commence à ce moment-là). Serveur : functions/bons-intervention.js.
// =============================================================
import React, { useEffect, useState } from "react";
import { ClipboardCheck, Hourglass, Loader2, AlertTriangle } from "lucide-react";
import { appeler, messageErreur } from "../session";
import { bonDuResume, etatBon, memeNom, dureeLisible } from "../../functions/shared/maintenance/bons-intervention.js";

/** Relit l'heure toutes les 30 s pour le compte à rebours */
export function useMaintenant(actif = true) {
  const [t, setT] = useState(Date.now());
  useEffect(() => { if (!actif) return undefined; const i = setInterval(() => setT(Date.now()), 30000); return () => clearInterval(i); }, [actif]);
  return t;
}

/** Pastille « Bon d'intervention » d'une panne (résumé entries.bon_intervention) */
export function EtatBonPanne({ e, compact = false }) {
  const b = bonDuResume(e?.bon_intervention);
  const now = useMaintenant(!!b && ["a_attribuer", "attribue", "en_cours"].includes(b.statut));
  if (!b) return null;
  const etat = etatBon(b, now);
  return (
    <span className={`flex items-start gap-1.5 ${compact ? "text-[11px] mt-0.5" : "text-[12px]"} leading-snug`}>
      <ClipboardCheck className={`${compact ? "w-3.5 h-3.5" : "w-4 h-4"} shrink-0 mt-0.5 ${etat.alerte ? "text-red-600" : "text-ls-blue-600"}`} />
      <span className="min-w-0">
        <span className={`px-1.5 py-0.5 rounded-full font-bold whitespace-nowrap ${etat.couleur}`}>{b.num ? "Bon " : ""}{etat.nom}</span>
        {etat.texte && <span className={`ml-1 ${etat.alerte ? "text-red-700 font-bold" : "text-slate-600"}`}>{etat.texte}</span>}
        {b.attribution?.maintenanciers?.length > 0 && b.statut !== "a_attribuer" && <span className="text-slate-500"> · {b.attribution.maintenanciers.join(", ")}</span>}
      </span>
    </span>
  );
}

/** Le maintenancier à qui le bon est attribué coche « Avoir reçu » */
export function BoutonAvoirRecu({ e, nom, onToast, onFait }) {
  const b = bonDuResume(e?.bon_intervention);
  const [envoi, setEnvoi] = useState(false);
  if (!b || b.statut !== "attribue" || !(b.attribution?.maintenanciers || []).some((n) => memeNom(n, nom))) return null;
  const recevoir = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("recevoirBonIntervention", { entreeId: e.id });
      onToast?.(`✅ Bon reçu : vous avez ${dureeLisible(r.dureeMin)} pour cette panne.`);
      onFait?.(r);
    } catch (er) { onToast?.("❌ " + messageErreur(er), "err"); }
    setEnvoi(false);
  };
  return (
    <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-3 space-y-2">
      <p className="text-sm font-bold text-orange-900 flex items-start gap-2"><AlertTriangle className="w-5 h-5 shrink-0" />
        Bon d'intervention {b.num} : {dureeLisible(b.attribution.dureeMin)} prévus{b.attribution.par ? `, attribué par ${b.attribution.par}` : ""}. Le temps commence quand vous touchez « Avoir reçu ».</p>
      <button onClick={recevoir} disabled={envoi}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-base flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Hourglass className="w-5 h-5" />} Avoir reçu
      </button>
    </div>
  );
}
