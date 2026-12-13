// =============================================================
// Question posée au HSE (Mme SOULAMA, 13/12/2026) : des véhicules ont été enregistrés sur un site par un superviseur ou
// pointés par un chauffeur aujourd'hui, sans fiche d'inspection. « Remplir les fiches maintenant ? » — une fois par jour
// sur ce téléphone (« Plus tard » la remet au lendemain). Affichée sur le portail et à l'ouverture du module HSE.
// =============================================================
import React, { useEffect, useState } from "react";
import { ClipboardCheck, MapPin } from "lucide-react";
import { appeler } from "../session";
import { Fenetre } from "../caisse/ui";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const cle = (uid) => `ls-insp-question-${uid}-${aujourdhui()}`;
export const questionDejaPosee = (uid) => { try { return localStorage.getItem(cle(uid)) === "1"; } catch { return false; } };
const marquer = (uid) => { try { localStorage.setItem(cle(uid), "1"); } catch { /* stockage interdit */ } };

export default function QuestionInspections({ session, onOui }) {
  const [reste, setReste] = useState(null);
  useEffect(() => {
    if (!session?.uid || questionDejaPosee(session.uid)) return undefined;
    let vivant = true;
    appeler("listerInspectionsHse", {}).then((r) => { if (vivant && r?.droits?.inspecter && r.reste?.total > 0) setReste(r.reste); }).catch(() => {});
    return () => { vivant = false; };
  }, [session?.uid]);
  if (!reste) return null;
  const fermer = () => { marquer(session.uid); setReste(null); };
  return (
    <Fenetre titre="Inspections du jour" Icone={ClipboardCheck} onClose={fermer} z="z-[60]">
      <div className="space-y-3">
        <p className="text-sm text-slate-800">
          <b>{reste.total} véhicule{reste.total > 1 ? "s" : ""}</b> {reste.total > 1 ? "ont été enregistrés" : "a été enregistré"} sur un site ou pointé{reste.total > 1 ? "s" : ""} aujourd'hui sans fiche d'inspection.
          Voulez-vous remplir {reste.total > 1 ? "les fiches" : "la fiche"} maintenant ?
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {reste.parSite.map((x) => <li key={x.site} className="px-2.5 py-1 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{x.site} : {x.n}</li>)}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={fermer} className="min-h-[44px] rounded-xl border border-slate-200 bg-white text-slate-700 font-bold">Plus tard</button>
          <button type="button" onClick={() => { fermer(); onOui(); }} className="min-h-[44px] rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black">Oui, remplir</button>
        </div>
      </div>
    </Fenetre>
  );
}
