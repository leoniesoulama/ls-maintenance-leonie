// =============================================================
// Chauffeurs en repos, tous sites (Mme SOULAMA, 29/12/2026 : « voir les chauffeurs plutôt en repos, tout site confondu,
// en mentionnant le dernier site sur lequel il était ; l'onglet ne doit être visible que quand on clique »).
// Données : commande `chauffeursRepos` (transport « Départ en repos » payé, pointage « Repos », case R du planning),
// qui donne aussi les jours de suite « sans camion » de chaque personne (liste du site de l'accueil).
// =============================================================
import React, { useCallback, useEffect, useState } from "react";
import { BedDouble, MapPin, CalendarDays, Bus, ClipboardList, Search } from "lucide-react";
import { appeler } from "../session";
import ProgrammeSite from "./ProgrammeSite";

const jj = (d) => String(d || "").split("-").reverse().join("/");
const initiales = (nom) => String(nom || "").replace(/'/g, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("") || "?";
const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SOURCES = {
  transport: { Icone: Bus, ton: "bg-violet-100 text-violet-800" },
  pointage: { Icone: CalendarDays, ton: "bg-emerald-100 text-emerald-800" },
  planning: { Icone: ClipboardList, ton: "bg-sky-100 text-sky-800" },
};

/** Relu toutes les 5 minutes et au changement de jour */
export function useChauffeursRepos(date) {
  const [etat, setEtat] = useState({ repos: [], sansCamion: {}, lu: false });
  const lire = useCallback(() => {
    appeler("chauffeursRepos", { date }).then((r) => setEtat({ repos: r.repos || [], sansCamion: r.sansCamion || {}, lu: true }))
      .catch(() => setEtat((e) => ({ ...e, lu: true })));
  }, [date]);
  useEffect(() => { lire(); const t = setInterval(lire, 300000); return () => clearInterval(t); }, [lire]);
  return etat;
}

export default function ChauffeursRepos({ etat, onGestion }) {
  const [q, setQ] = useState("");
  const [programme, setProgramme] = useState(null);
  if (!etat.lu) return <p className="text-center text-xs text-slate-500 py-3">Lecture…</p>;
  const liste = etat.repos.filter((x) => !q || sansAccent(`${x.nom} ${x.dernierSite}`).includes(sansAccent(q)));
  if (!etat.repos.length) return <div className="rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">Aucun chauffeur en repos ce jour-là.</div>;
  const parSite = etat.repos.reduce((m, x) => { const s = x.dernierSite || "Site non connu"; m[s] = (m[s] || 0) + 1; return m; }, {});
  return (
    <div className="space-y-2.5">
      <p className="text-[12px] text-slate-500 mot-entier">
        Tous les sites. En repos = transport « Départ en repos » payé, ou pointé « Repos » ce jour-là, ou repos au planning de la RH.
        Dernier site : {Object.entries(parSite).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} (${n})`).join(" · ")}
      </p>
      {etat.repos.length > 6 && (
        <label className="relative block">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou site…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-500" />
        </label>
      )}
      <div className="rounded-2xl border border-emerald-100 overflow-hidden">
        {liste.map((x, i) => {
          const s = SOURCES[x.source] || SOURCES.pointage;
          return (
            <div key={x.cle} className={`flex items-center gap-2.5 px-3 py-2 ${i ? "border-t border-slate-100" : ""}`}>
              <button type="button" onClick={() => setProgramme({ nom: x.nom, site: x.dernierSite, fonction: x.poste || "Chauffeur", cleJournee: "" })} aria-label={`Jours de ${x.nom} sur son dernier site`}
                className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 ring-2 ring-white shadow bg-emerald-100 text-emerald-800 font-black text-[14px]">{initiales(x.nom)}</button>
              <div className="flex-1 min-w-0">
                <button type="button" onClick={() => setProgramme({ nom: x.nom, site: x.dernierSite, fonction: x.poste || "Chauffeur", cleJournee: "" })}
                  className="block text-left text-[14px] font-black text-[#0B1E45] leading-tight mot-entier hover:underline">{x.nom}</button>
                <span className="block text-[12px] text-slate-600 mot-entier">
                  <MapPin className="inline w-3 h-3 -mt-0.5" /> Dernier site : <b>{x.dernierSite || "non connu"}</b>{x.derniereDate ? ` (le ${jj(x.derniereDate)})` : ""}
                </span>
                <span className="flex flex-wrap gap-1 mt-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-black">
                    <BedDouble className="w-3 h-3" />En repos depuis {x.jours} jour{x.jours > 1 ? "s" : ""}{x.depuis ? ` (${jj(x.depuis)})` : ""}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${s.ton}`}><s.Icone className="w-3 h-3" />{x.libelle}{x.num ? ` · ${x.num}` : ""}</span>
                </span>
              </div>
            </div>
          );
        })}
        {!liste.length && <p className="p-4 text-center text-sm text-slate-500">Aucun résultat.</p>}
      </div>
      {onGestion && <button type="button" onClick={onGestion} className="w-full text-xs font-bold text-ls-blue-700 py-1.5">Rappeler un chauffeur en repos : Gestion des chauffeurs › Rotation ›</button>}
      {programme && <ProgrammeSite ligne={programme} onClose={() => setProgramme(null)} />}
    </div>
  );
}
