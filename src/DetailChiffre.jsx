// =============================================================
// Détail d'un chiffre (demande de Mme SOULAMA du 19/12/2026 : « possibilité d'appuyer pour consultation sur toutes les
// données d'un tableau de bord »). Toucher un chiffre ouvre la liste de ce qui est compté.
// Utilisation :
//   const detail = useDetail();
//   <Tuile onClick={() => detail.ouvrir({ titre: "Pannes ouvertes", lignes: pannes.map(...) })} />
//   {detail.fenetre}
// Une ligne : { cle, titre, sous, valeur, groupe, alerte, onClick }.
// =============================================================
import React, { useMemo, useState } from "react";
import { ChevronRight, Inbox, Info, ListChecks, Search, Target } from "lucide-react";
import { Fenetre } from "./caisse/ui";
import { correspondRecherche } from "../functions/shared/caisse/outils.js";

const sansCasse = (t) => String(t ?? "");

/** Initiales d'un nom (pastille) */
const initiales = (t) => sansCasse(t).replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map((m) => m[0] || "").join("").toUpperCase() || "•";

export function FenetreDetail({ titre, sous, sens, faire, lignes = [], vide = "Rien à afficher.", unite = "", onClose }) {
  const [q, setQ] = useState("");
  const trouvees = useMemo(() => {
    if (!q.trim()) return lignes;
    return lignes.filter((l) => correspondRecherche({ libelle: sansCasse(l.titre), detail: `${sansCasse(l.sous)} ${sansCasse(l.groupe)} ${sansCasse(l.valeur)}` }, q));
  }, [lignes, q]);
  const groupes = useMemo(() => {
    const m = new Map();
    trouvees.forEach((l) => { const g = l.groupe || ""; if (!m.has(g)) m.set(g, []); m.get(g).push(l); });
    return [...m.entries()];
  }, [trouvees]);
  return (
    <Fenetre titre={`${titre} (${lignes.length})`} sous={sous} Icone={ListChecks} onClose={onClose} z="z-[80]">
      {(sens || faire) && (
        <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50/60 p-3 space-y-1.5 text-[13px] leading-snug">
          {sens && <p className="flex gap-2 text-slate-700"><Info aria-hidden className="w-4 h-4 text-ls-blue-600 shrink-0 mt-0.5" /><span><b className="text-[#0B1E45]">Ce que ça veut dire : </b>{sens}</span></p>}
          {faire && <p className="flex gap-2 text-slate-700"><Target aria-hidden className="w-4 h-4 text-ls-orange-600 shrink-0 mt-0.5" /><span><b className="text-[#0B1E45]">Ce qu'il faut faire : </b>{lignes.length ? faire : "Rien à faire pour le moment."}</span></p>}
        </div>
      )}
      {lignes.length > 8 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher dans la liste…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
        </div>
      )}
      {!trouvees.length && (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />{lignes.length ? "Aucun résultat." : vide}
        </p>
      )}
      {groupes.map(([g, l]) => (
        <div key={g || "_"} className="space-y-1">
          {g && <div className="flex items-center gap-1.5 pt-1 text-[11px] font-black text-ls-blue-700">{g} <span className="px-1.5 rounded-full bg-ls-blue-50 font-chiffres">{l.length}</span></div>}
          {l.map((x, i) => {
            const Balise = x.onClick ? "button" : "div";
            return (
              <Balise key={x.cle ?? i} type={x.onClick ? "button" : undefined}
                onClick={x.onClick ? () => { x.onClick(); onClose(); } : undefined}
                className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[13px] shadow-sm ${x.alerte ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"} ${x.onClick ? "hover:border-ls-blue-200 active:scale-[0.99]" : ""}`}>
                <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[11px] font-black ${x.alerte ? "bg-red-100 text-red-700" : "bg-ls-blue-50 text-ls-blue-700"}`}>
                  {x.Icone ? <x.Icone className="w-4 h-4" /> : initiales(x.titre)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block mot-entier text-slate-900 leading-tight">{x.titre}</b>
                  {x.sous && <span className="block mot-entier text-[11.5px] text-slate-500 leading-tight">{x.sous}</span>}
                </span>
                {x.valeur !== undefined && x.valeur !== null && x.valeur !== "" && <b className="whitespace-nowrap font-chiffres tabular-nums text-slate-800">{x.valeur}{unite}</b>}
                {x.onClick && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
              </Balise>
            );
          })}
        </div>
      ))}
    </Fenetre>
  );
}

/** Petit état commun : `detail.ouvrir({ titre, lignes, ... })` puis `{detail.fenetre}` dans l'écran */
export function useDetail() {
  const [d, setD] = useState(null);
  return {
    ouvrir: (x) => setD(x),
    fermer: () => setD(null),
    fenetre: d ? <FenetreDetail {...d} onClose={() => setD(null)} /> : null,
  };
}

/** Montant lisible */
export const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;

/** Fait défiler l'écran jusqu'à l'élément `id` (chiffre qui renvoie à une liste déjà affichée plus bas) */
export const defiler = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
