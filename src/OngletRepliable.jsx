// Onglet replié (Mme SOULAMA, 29/12/2026 : « seules les têtes d'onglets sont visibles, c'est en cliquant qu'on a accès ;
// il y a trop d'informations ») : une ligne avec icône, titre, explication et chiffre ; toucher l'ouvre ou le referme.
import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export default function OngletRepliable({ id, titre, sous = "", Icone, classe = "bg-ls-blue-50 text-ls-blue-700", valeur = null, alerte = false, ouvert, onBasculer, children }) {
  return (
    <section id={id} className={`rounded-3xl bg-white border shadow-sm scroll-mt-4 ${ouvert ? "border-ls-blue-200" : "border-slate-200"}`}>
      <button type="button" onClick={onBasculer} aria-expanded={!!ouvert}
        className="w-full flex items-center gap-3 px-3.5 py-3 text-left rounded-3xl hover:bg-slate-50/70">
        {Icone && <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${classe}`}><Icone className="w-5 h-5" /></span>}
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-black text-[#0B1E45] leading-tight mot-entier">{titre}</span>
          {sous && <span className="block text-[11.5px] text-slate-500 leading-snug mot-entier">{sous}</span>}
        </span>
        {valeur != null && valeur !== "" && (
          <span className={`text-[13px] font-black font-chiffres tabular-nums whitespace-nowrap ${alerte ? "text-red-600" : "text-ls-blue-800"}`}>{valeur}</span>
        )}
        {ouvert ? <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" /> : <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />}
      </button>
      {ouvert && <div className="px-3 pb-3.5 pt-1 border-t border-slate-100 space-y-3">{children}</div>}
    </section>
  );
}
