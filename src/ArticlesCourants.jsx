// Choisir plusieurs articles d'un coup pour une vidange ou une panne (Mme SOULAMA, 01/01/2027) : une ligne par
// article coché. Utilisé par la demande de paiement de la Caisse et la demande d'achat de la Maintenance.
import React, { useState } from "react";
import { Check, CheckSquare, Square, ListPlus, Plus } from "lucide-react";
import { Fenetre } from "./caisse/ui";
import { ARTICLES_COURANTS } from "../functions/shared/maintenance/articles-courants.js";

/** Bouton qui ouvre la fenêtre */
export function BoutonArticlesCourants({ onClick, libelle = "Choisir plusieurs articles (vidange, panne…)" }) {
  return (
    <button type="button" onClick={onClick}
      className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border-2 border-ls-orange-300 bg-ls-orange-50 hover:bg-ls-orange-100 text-ls-orange-700 font-bold text-sm">
      <ListPlus className="w-4 h-4" /> {libelle}
    </button>
  );
}

/**
 * Fenêtre : articles groupés (Vidange, Freinage…), cases à cocher, « Tout le groupe », article libre.
 * `sansMo` : cache la main-d'œuvre (demande d'achat de pièces). `extra` : contenu sous la liste (camion commun…).
 * `onValider(noms)` reçoit les noms cochés, dans l'ordre de la liste.
 */
export function FenetreArticlesCourants({ onClose, onValider, sansMo = false, extra = null, titre = "Plusieurs articles d'un coup" }) {
  const [coches, setCoches] = useState([]);
  const [libre, setLibre] = useState("");
  const [libres, setLibres] = useState([]);
  const groupes = ARTICLES_COURANTS.map((g) => ({ ...g, articles: g.articles.filter((a) => !(sansMo && a.mo)) })).filter((g) => g.articles.length);
  const basculer = (n) => setCoches((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n]));
  const toutGroupe = (g) => {
    const noms = g.articles.map((a) => a.nom);
    const tous = noms.every((n) => coches.includes(n));
    setCoches((c) => (tous ? c.filter((x) => !noms.includes(x)) : [...new Set([...c, ...noms])]));
  };
  const ajouterLibre = () => {
    const t = libre.trim().replace(/\s+/g, " ").slice(0, 80);
    if (t && !libres.includes(t)) setLibres((l) => [...l, t]);
    setLibre("");
  };
  const ordre = [...groupes.flatMap((g) => g.articles.map((a) => a.nom)).filter((n) => coches.includes(n)), ...libres];
  return (
    <Fenetre titre={titre} Icone={ListPlus} sous="Cochez les articles : une ligne sera ajoutée pour chacun" onClose={onClose}>
      <div className="max-h-[55vh] overflow-y-auto space-y-3 pr-1">
        {groupes.map((g) => {
          const tous = g.articles.every((a) => coches.includes(a.nom));
          return (
            <section key={g.groupe} className="rounded-2xl border border-slate-200 bg-white p-2.5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h4 className="text-sm font-black text-[#0B1E45]">{g.groupe}</h4>
                <button type="button" onClick={() => toutGroupe(g)} className="text-xs font-bold text-ls-blue-700 underline">{tous ? "Tout enlever" : "Tout le groupe"}</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.articles.map((a) => { const ok = coches.includes(a.nom); return (
                  <button key={a.nom} type="button" onClick={() => basculer(a.nom)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 text-xs font-bold text-left ${ok ? "bg-gradient-to-r from-emerald-600 to-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>
                    {ok ? <CheckSquare className="w-4 h-4 shrink-0" /> : <Square className="w-4 h-4 shrink-0 text-slate-400" />}<span className="mot-entier">{a.nom}</span>
                  </button>
                ); })}
              </div>
            </section>
          );
        })}
        <section className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
          <h4 className="text-sm font-black text-[#0B1E45]">Un autre article</h4>
          <div className="flex gap-2">
            <input value={libre} onChange={(e) => setLibre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouterLibre(); } }}
              placeholder="Écrire l'article puis +" className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm shadow-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
            <button type="button" onClick={ajouterLibre} aria-label="Ajouter l'article" className="w-10 rounded-xl bg-ls-blue-700 text-white flex items-center justify-center"><Plus className="w-4 h-4" /></button>
          </div>
          {libres.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {libres.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold"><span className="mot-entier">{t}</span>
                  <button type="button" onClick={() => setLibres((l) => l.filter((x) => x !== t))} aria-label={`Retirer ${t}`} className="font-black">×</button></span>
              ))}
            </div>
          )}
        </section>
      </div>
      {extra}
      <button type="button" disabled={!ordre.length} onClick={() => onValider(ordre)}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2">
        <Check className="w-4 h-4" /> {ordre.length ? `Ajouter ${ordre.length} ligne${ordre.length > 1 ? "s" : ""}` : "Cochez au moins un article"}
      </button>
    </Fenetre>
  );
}
