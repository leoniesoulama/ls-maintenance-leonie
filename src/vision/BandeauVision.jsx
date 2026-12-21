// Vision d'un collaborateur (v543) : pastille violette posée sur tous les écrans tant que la vision est ouverte
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Users } from "lucide-react";
import { cibleVoirComme, surChangementVoirComme, arreterVoirComme } from "../voirComme";

export default function BandeauVision() {
  const [cible, setCible] = useState(() => cibleVoirComme());
  useEffect(() => surChangementVoirComme(() => setCible(cibleVoirComme())), []);
  if (!cible?.uid) return null;
  const changer = () => { arreterVoirComme(); window.dispatchEvent(new CustomEvent("ls-ouvrir-module", { detail: "voir_comme" })); };
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 bottom-[5.5rem] z-[950] w-[calc(100%-1rem)] max-w-md pointer-events-none">
      <div className="pointer-events-auto rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white shadow-xl border border-white/30 px-3 py-2 flex items-center gap-2">
        <Eye className="w-5 h-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold text-white/85 leading-tight">Vous voyez comme · consultation seulement</div>
          <div className="text-sm font-black leading-tight mot-entier">{cible.nom || "Collaborateur"}</div>
        </div>
        <button onClick={changer} aria-label="Voir un autre collaborateur"
          className="px-2 py-1.5 rounded-xl bg-white/15 border border-white/30 text-xs font-bold inline-flex items-center gap-1 shrink-0">
          <Users className="w-3.5 h-3.5" />Changer
        </button>
        <button onClick={arreterVoirComme}
          className="px-2 py-1.5 rounded-xl bg-white text-purple-800 text-xs font-black inline-flex items-center gap-1 shrink-0">
          <EyeOff className="w-3.5 h-3.5" />Quitter
        </button>
      </div>
    </div>,
    document.body
  );
}
