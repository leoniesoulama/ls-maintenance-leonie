// Onglet « Outils » de la Caisse (v638, maquette validée par Mme SOULAMA le 01/01/2027) : les écrans qui étaient
// empilés en boutons au-dessus des demandes, rangés en trois rubriques de tuiles de même taille.
import React from "react";
import { EnTetePage } from "../habillage";
import { Wrench } from "lucide-react";

export default function OutilsCaisse({ rubriques, haut = null }) {
  return (
    <div className="space-y-4">
      <EnTetePage Icone={Wrench} titre="Outils de la Caisse" sousTitre="Paiements, suivi et réglages, rangés ici pour alléger la liste des demandes." />
      {haut}
      {rubriques.filter((r) => r.outils.some((o) => o)).map((r) => (
        <section key={r.titre} className="space-y-2">
          <h3 className="px-1 text-[11px] font-black tracking-wide text-slate-500">{r.titre}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 auto-rows-fr">
            {r.outils.filter(Boolean).map((o) => (
              <button key={o.id} onClick={o.onClick}
                className="relative flex flex-col items-center justify-center text-center gap-1.5 p-3 rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-300 transition-shadow">
                <span className={`w-11 h-11 rounded-2xl grid place-items-center ${o.teinte || "bg-ls-blue-50 text-ls-blue-700"}`}><o.Icone className="w-5 h-5" /></span>
                <span className="text-[13px] font-black text-[#0B1E45] leading-tight mot-entier">{o.titre}</span>
                {o.sous && <span className="text-[11px] text-slate-500 leading-tight mot-entier">{o.sous}</span>}
                {o.badge ? <span className="absolute top-2 right-2 min-w-5 h-5 px-1.5 rounded-full bg-ls-orange-500 text-white text-[11px] font-black grid place-items-center">{o.badge}</span> : null}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
