// Entrées de site par la RH (12/12/2026) : encadré affiché quand une personne n'a pas d'entrée RH sur le site choisi,
// avec le bouton qui envoie la demande d'entrée à la RH (le coordinateur des Opérations est prévenu).
import React, { useState } from "react";
import { DoorOpen, Send, Check, Loader2 } from "lucide-react";
import { appeler, messageErreur } from "../session";

export default function DemandeEntree({ refus, origine = "pointage", onToast }) {
  const [etat, setEtat] = useState("");
  if (!refus) return null;
  const demander = async () => {
    setEtat("envoi");
    try {
      const r = await appeler("demanderEntreeRH", { nom: refus.nom, site: refus.site, origine });
      setEtat("envoyee");
      onToast?.(r?.dejaEntre ? "La RH vient de faire l'entrée : vous pouvez enregistrer." : r?.deja ? "Demande déjà chez la RH : le coordinateur est prévenu." : "Demande envoyée à la RH ; le coordinateur est prévenu.");
    } catch (e) { setEtat(""); onToast?.(messageErreur(e), "err"); }
  };
  return (
    <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 space-y-2">
      <div className="flex items-start gap-2.5">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-red-500 text-white flex items-center justify-center shrink-0"><DoorOpen className="w-5 h-5" /></span>
        <div className="text-sm text-red-900">
          <b className="block">Pas d'entrée RH sur {refus.site}</b>
          {refus.actuel ? `La RH a fait entrer ${refus.nom} sur ${refus.actuel}.` : `La RH n'a encore fait entrer ${refus.nom} sur aucun site.`} Seule la RH fait entrer une personne sur un site : demandez-lui l'entrée.
        </div>
      </div>
      {etat === "envoyee" ? (
        <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center gap-1.5"><Check className="w-4 h-4 shrink-0" />Demande envoyée à la RH, le coordinateur est prévenu. Vous pourrez pointer dès que la RH aura fait l'entrée.</p>
      ) : (
        <button type="button" disabled={etat === "envoi"} onClick={demander}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
          {etat === "envoi" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Demander l'entrée à la RH
        </button>
      )}
    </div>
  );
}
