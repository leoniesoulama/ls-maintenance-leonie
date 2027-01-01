// Validation par la Direction avant les autres valideurs (v638, Mme SOULAMA, 01/01/2027) : elle choisit à chaque fois
// « Envoyer au paiement maintenant » (les étapes restantes sont validées à sa place, tracées) ou « Donner mon accord
// d'avance » (les autres valident quand même ; la demande ne revient plus chez elle).
import React, { useState } from "react";
import { Send, ThumbsUp, Check, Loader2 } from "lucide-react";
import { Fenetre, nomsDesRoles } from "./ui";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { commandeCaisse } from "./caisse-service";
import { messageErreur } from "../session";
import { accordDirectionPossible } from "../../functions/shared/caisse/transitions.js";

export default function FenetreValidationDirection({ d, utilisateurs, onClose, onFini, onToast }) {
  const accordPossible = accordDirectionPossible(d);
  const [mode, setMode] = useState(accordPossible ? "" : "paiement");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const restantes = (d.circuit || []).slice(d.etape).filter((s) => !s.fait && !s.finale);
  const valider = async () => {
    setEnvoi(true);
    try {
      await commandeCaisse("validerDirectionDemande", { id: d.id, mode, note });
      onToast?.(mode === "paiement" ? `${d.num} validée : envoyée au paiement` : `${d.num} : votre accord est donné d'avance`);
      onFini?.();
    } catch (e) { onToast?.(messageErreur(e), "err"); setEnvoi(false); }
  };
  const Choix = ({ k, Icone, titre, texte, couleur }) => (
    <button type="button" onClick={() => setMode(k)}
      className={`w-full text-left rounded-2xl border-2 p-3 flex gap-3 ${mode === k ? `${couleur} shadow-sm` : "border-slate-200 bg-white"}`}>
      <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${mode === k ? "bg-white/80" : "bg-slate-100"}`}><Icone className="w-5 h-5" /></span>
      <span className="min-w-0">
        <span className="block font-black text-sm text-[#0B1E45]">{titre}</span>
        <span className="block text-xs text-slate-600">{texte}</span>
      </span>
      {mode === k && <Check className="w-5 h-5 text-emerald-600 shrink-0 ml-auto" />}
    </button>
  );
  return (
    <Fenetre titre="Valider à la place des autres" sous={`${d.num} · ${formatF(d.total)}`} onClose={onClose} Icone={ThumbsUp}>
      <div className="space-y-3">
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-700">
          <b>Pas encore validée par :</b>{" "}
          {restantes.length ? restantes.map((s) => `${s.label} (${nomsDesRoles(s, utilisateurs)})`).join(" · ") : "—"}
        </div>
        <Choix k="paiement" Icone={Send} couleur="border-emerald-500 bg-emerald-50" titre="Envoyer au paiement maintenant"
          texte="La demande part tout de suite à la caisse. Les étapes restantes sont validées à votre nom ; les valideurs le voient dans la fiche." />
        {accordPossible && (
          <Choix k="accord" Icone={ThumbsUp} couleur="border-ls-blue-500 bg-ls-blue-50" titre="Donner mon accord d'avance"
            texte="Les autres valident quand même, dans l'ordre. Quand ils ont fini, la demande part au paiement sans revenir chez vous." />
        )}
        <label className="block">
          <span className="text-xs font-bold text-[#0B1E45]">Note (facultative)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Par exemple : urgence sur site"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={!mode || envoi || !navigator.onLine}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none shadow-md">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Valider
          </button>
        </div>
      </div>
    </Fenetre>
  );
}
