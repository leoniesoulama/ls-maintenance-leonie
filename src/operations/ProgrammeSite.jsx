// Programme d'une personne sur un site depuis son arrivée (jours, pointages, rations) : ouvert en touchant son nom ou sa photo
// dans la liste du site des Opérations, la liste des arrivées par transport (Opérations et RH).
import React, { useState } from "react";
import { Loader2, CalendarDays, Truck, Gauge, Wallet } from "lucide-react";
import { situationDe } from "../../functions/shared/pointage/index.js";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { appeler, messageErreur } from "../session";
import { Fenetre } from "../caisse/ui";

const jj = (d) => String(d || "").split("-").reverse().join("/");
const initiales = (nom) => String(nom || "").replace(/'/g, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("") || "?";
const COULEURS_SITUATION = { en_fonction_camion: "bg-emerald-100 text-emerald-800", sans_camion: "bg-ls-blue-100 text-ls-blue-800", repos: "bg-slate-100 text-slate-700", malade: "bg-red-100 text-red-800" };
export default function ProgrammeSite({ ligne, onClose }) {
  const [p, setP] = useState(null);
  const [erreur, setErreur] = useState("");
  React.useEffect(() => {
    appeler("programmeSurSite", { nom: ligne.nom, cle: ligne.cleJournee, site: ligne.site }).then(setP).catch((e) => setErreur(messageErreur(e)));
  }, [ligne]);
  return (
    <Fenetre titre={ligne.nom} sous={`${ligne.fonction || "Chauffeur"} · ${ligne.site}`} Icone={CalendarDays} onClose={onClose}>
      <div className="flex items-center gap-3">
        <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center shrink-0 ring-2 ring-white shadow bg-ls-blue-100 text-ls-blue-800">
          {ligne.photo ? <img src={ligne.photo} alt={`Photo de ${ligne.nom}`} className="w-full h-full object-cover" /> : <span className="font-black text-[17px]">{initiales(ligne.nom)}</span>}
        </span>
        <div className="min-w-0 text-sm">
          <div className="font-black text-[#0B1E45] mot-entier">{ligne.nom}</div>
          <div className="text-slate-600">{ligne.fonction || "Chauffeur"}{ligne.camion ? ` · ${ligne.camion}` : ""}</div>
          {p && <div className="text-[12px] text-slate-500">Sur le site depuis le <b>{jj(p.debut)}</b> ({p.totaux.jours} jour{p.totaux.jours > 1 ? "s" : ""}) · {p.source}</div>}
          {p?.transport && <div className="text-[12px] text-emerald-700 font-bold">Transport « Départ sur site » payé le {jj(p.transport)}</div>}
        </div>
      </div>
      {erreur && <p className="text-sm text-red-700">{erreur}</p>}
      {!p && !erreur && <p className="py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Lecture du programme…</p>}
      {p && (<>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          {[["Jours sur site", p.totaux.jours], ["Pointés", p.totaux.pointes], ["Au travail", p.totaux.travail], ["Repos", p.totaux.repos], ["Kilomètres", p.totaux.km.toLocaleString("fr-FR")], ["Rations", formatF(p.totaux.rations)]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-slate-50 border border-slate-200 py-2"><div className="text-[16px] font-black font-chiffres text-[#0B1E45]">{v}</div><div className="text-[10.5px] text-slate-500">{l}</div></div>
          ))}
        </div>
        <div className="space-y-1.5 max-h-[55vh] overflow-y-auto">
          {p.jours.map((j) => (
            <div key={j.date} className={`rounded-xl border px-2.5 py-2 text-[12.5px] ${j.aucun ? "border-dashed border-slate-300 bg-white text-slate-500" : "border-slate-200 bg-white"}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <b className="font-chiffres text-[#0B1E45]">{jj(j.date)}</b>
                <span className="text-[11px] text-slate-400">jour {j.rang}</span>
                {j.aucun ? <span className="italic">Pas de pointage</span> : (
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${COULEURS_SITUATION[j.situation] || "bg-amber-100 text-amber-900"}`}>{situationDe(j.situation)?.court || j.situation}{j.service === "nuit" ? " · nuit" : ""}</span>
                )}
                {!j.aucun && j.etat !== "validee" && <span className="text-[11px] font-bold text-amber-700">{j.etat === "retournee" ? "retourné" : "à confirmer"}</span>}
                {j.ration && !j.ration.libere && <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-black text-emerald-700"><Wallet className="w-3 h-3" />{j.ration.horsApplication ? "ration payée hors appli" : formatF(j.ration.montant)}</span>}
              </div>
              {!j.aucun && (j.camion || j.distance != null || j.motif) && (
                <div className="mt-0.5 text-slate-600 flex flex-wrap gap-x-3">
                  {j.camion && <span className="inline-flex items-center gap-1"><Truck className="w-3 h-3" /><span className="font-mono">{j.camion}</span></span>}
                  {j.distance != null && <span className="inline-flex items-center gap-1"><Gauge className="w-3 h-3" />{j.distance.toLocaleString("fr-FR")} km</span>}
                  {j.motif && <span className="mot-entier">{j.motif}</span>}
                  {j.journee && j.journee !== "oui" && <span className="text-red-700 font-bold">{j.journee === "panne" ? "Panne dans la journée" : "Arrêt dans la journée"}</span>}
                </div>
              )}
            </div>
          ))}
        </div>
      </>)}
    </Fenetre>
  );
}

