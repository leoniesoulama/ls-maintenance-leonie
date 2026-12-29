// =============================================================
// Arrivées par transport (Mme SOULAMA, 29/12/2026) : chauffeurs dont le transport « Départ sur site » est payé vers un
// site. Ils restent dans la liste du site jusqu'à ce que Mme Soro (RH) fasse leur rotation, depuis les Opérations ou le
// module RH. Toucher le nom ou la photo ouvre ses jours sur le site (depuis quand il est là).
// =============================================================
import React, { useState } from "react";
import { Bus, CalendarDays, RefreshCcw, Loader2 } from "lucide-react";
import { useArriveesTransport, faireRotation } from "./arriveesTransport";
import ProgrammeSite from "./ProgrammeSite";

const jj = (d) => String(d || "").split("-").reverse().join("/");
const initiales = (nom) => String(nom || "").replace(/'/g, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("") || "?";

/** site : un site, ou vide pour tous ; vide = rien (la carte ne s'affiche pas s'il n'y a personne) */
export default function ArriveesTransport(props) {
  const etat = useArriveesTransport(props.site || "");
  return <ListeArrivees {...props} etat={etat} />;
}

/** Liste seule (données passées par `etat`) ; `sansEnTete` : dans un onglet replié de l'accueil (29/12/2026) */
export function ListeArrivees({ site = "", onToast, titre = "En attente de rotation (transport payé)", etat, sansEnTete = false }) {
  const { liste, peut, lu, recharger } = etat;
  const [programme, setProgramme] = useState(null);
  const [enCours, setEnCours] = useState("");
  if (sansEnTete && lu && !liste.length) return <div className="rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">Personne en attente de rotation.</div>;
  if (!lu || !liste.length) return null;
  const tourner = async (a) => { setEnCours(a.id + a.cle); await faireRotation(a, onToast, recharger); setEnCours(""); };
  const ligne = (a) => ({ nom: a.nom, site: a.site, fonction: "Chauffeur", cleJournee: "" });
  return (
    <div className={sansEnTete ? "rounded-2xl border border-violet-100 overflow-hidden" : "rounded-3xl bg-white border border-violet-200 shadow-sm overflow-hidden"}>
      {!sansEnTete && <div className="flex items-center gap-2 px-3.5 py-2.5 bg-violet-50 text-violet-900">
        <Bus className="w-5 h-5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="text-[15px] font-black">{titre}</span>
          <span className="block text-[11px] font-semibold opacity-80">Restent ici jusqu'à la rotation faite par la RH (Mme Soro){peut ? "" : " · lecture"}</span>
        </span>
        <span className="px-2 py-0.5 rounded-full bg-white text-[12px] font-black font-chiffres">{liste.length}</span>
      </div>}
      {liste.map((a, i) => (
        <div key={a.id + a.cle} className={`flex items-center gap-2.5 px-3 py-2 ${i || !sansEnTete ? "border-t border-slate-100" : ""}`}>
          <button type="button" onClick={() => setProgramme(ligne(a))} aria-label={`Jours de ${a.nom} sur le site`}
            className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 ring-2 ring-white shadow bg-violet-100 text-violet-800 font-black text-[15px]">{initiales(a.nom)}</button>
          <div className="flex-1 min-w-0">
            <button type="button" onClick={() => setProgramme(ligne(a))} className="block text-left text-[14px] font-black text-[#0B1E45] leading-tight mot-entier hover:underline">{a.nom}</button>
            <span className="block text-[12px] text-slate-500 mot-entier">
              Transport payé le <b className="font-chiffres">{jj(a.date)}</b>{a.num ? ` · ${a.num}` : ""}{!site ? ` · ${a.site}` : ""}
            </span>
            <span className="inline-flex mt-0.5 items-center gap-1 px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[11px] font-black">
              <CalendarDays className="w-3 h-3" />Depuis {a.jours} jour{a.jours > 1 ? "s" : ""}
            </span>
          </div>
          {peut && (
            <button type="button" disabled={!!enCours} onClick={() => tourner(a)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-violet-700 to-violet-500 text-white text-xs font-black disabled:from-slate-300 disabled:to-slate-300">
              {enCours === a.id + a.cle ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCcw className="w-4 h-4" />}Faire la rotation
            </button>
          )}
        </div>
      ))}
      {programme && <ProgrammeSite ligne={programme} onClose={() => setProgramme(null)} />}
    </div>
  );
}
