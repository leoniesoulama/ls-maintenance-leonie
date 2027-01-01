// Recherche dans la Caisse (v638, Mme SOULAMA, 01/01/2027) : comme la caisse de L'Abidjanaise, elle cherche dans
// toutes les demandes qu'on peut voir, tous mois et tous états (numéro, objet, bénéficiaire, personnes des lignes,
// numéros Wave, camions, montants, dates, observations, demandeur…). Résultats : nombre et total, 60 affichés.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, BookOpen, Loader2 } from "lucide-react";
import { rechercherDemandes } from "../../functions/shared/caisse/recherche.js";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { lireToutesLesDemandes } from "./caisse-service";
import { ouvrirRecherche } from "../aide/store.js";

// Toutes les demandes lues une fois, gardées 2 minutes (comme cqCharger de l'Abidjanaise)
let cache = { at: 0, demandes: null };
const DUREE_CACHE = 2 * 60 * 1000;

export default function RechercheCaisse({ tout, toutes, Carte, onOuvrir }) {
  const [q, setQ] = useState(() => { try { return sessionStorage.getItem("ls-caisse-recherche") || ""; } catch { return ""; } });
  const [base, setBase] = useState(() => (tout && cache.demandes && Date.now() - cache.at < DUREE_CACHE ? cache.demandes : null));
  const [erreur, setErreur] = useState("");
  const champ = useRef(null);
  useEffect(() => { champ.current?.focus(); }, []);
  useEffect(() => { try { sessionStorage.setItem("ls-caisse-recherche", q); } catch { /* rien */ } }, [q]);
  useEffect(() => {
    if (!tout || base) return;
    lireToutesLesDemandes().then((l) => { cache = { at: Date.now(), demandes: l }; setBase(l); })
      .catch(() => { setErreur("Lecture de toutes les demandes impossible : recherche dans les demandes déjà chargées."); setBase([]); });
  }, [tout, base]);
  // Demandes connues : toutes (Direction, finance…) ou celles déjà chargées (ses demandes, celles qu'on suit)
  const demandes = useMemo(() => {
    const m = new Map();
    (base || []).forEach((d) => m.set(d.id, d));
    (toutes || []).forEach((d) => m.set(d.id, d));
    return [...m.values()];
  }, [base, toutes]);
  const r = useMemo(() => (q.trim().length >= 2 ? rechercherDemandes(demandes, q) : null), [demandes, q]);
  const chargement = tout && !base;
  return (
    <div className="space-y-3">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="relative">
          <Search className="w-5 h-5 text-ls-blue-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input ref={champ} type="search" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search"
            placeholder="Nom, n° de demande, n° Wave, camion, montant, date…"
            className="w-full pl-10 pr-10 py-3 rounded-2xl border-2 border-ls-blue-200 bg-white text-[15px] focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
          {q && <button onClick={() => setQ("")} aria-label="Effacer" className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-100 grid place-items-center"><X className="w-4 h-4 text-slate-600" /></button>}
        </div>
        <p className="text-[11px] text-slate-500">
          {chargement ? <span className="inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />Lecture de toutes les demandes…</span>
            : `Dans ${demandes.length} demande${demandes.length > 1 ? "s" : ""}, tous mois et tous états. Chaque mot doit se trouver.`}
        </p>
        {erreur && <p className="text-[11px] font-bold text-amber-700">{erreur}</p>}
      </div>
      {r && (
        <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-sm text-ls-blue-900 flex items-center justify-between gap-2">
          <span><b>{r.nombre}</b> demande{r.nombre > 1 ? "s" : ""} trouvée{r.nombre > 1 ? "s" : ""}{r.nombre > r.affichees.length ? ` (${r.affichees.length} affichées)` : ""}</span>
          <b className="whitespace-nowrap font-chiffres">{formatF(r.total)}</b>
        </div>
      )}
      {r && r.nombre > 0 && <p className="text-[11px] text-slate-500 -mt-1">Total sans les demandes rejetées ni annulées.</p>}
      {r && !r.nombre && (
        <div className="text-center py-8 rounded-3xl border-2 border-dashed border-slate-200 bg-white text-slate-500 text-sm space-y-2">
          <Search className="w-7 h-7 mx-auto text-slate-300" />
          <p>Aucune demande avec « {q.trim()} ».</p>
        </div>
      )}
      {r && r.affichees.map((d) => <Carte key={d.id} d={d} onOuvrir={onOuvrir} />)}
      {!r && (
        <div className="text-center py-6 text-sm text-slate-500 space-y-3">
          <p>Tapez au moins 2 lettres ou chiffres.</p>
          <button onClick={() => ouvrirRecherche("caisse")} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white border border-slate-200 text-xs font-bold text-ls-blue-700">
            <BookOpen className="w-4 h-4" /> Chercher plutôt dans le mode d'emploi
          </button>
        </div>
      )}
    </div>
  );
}
