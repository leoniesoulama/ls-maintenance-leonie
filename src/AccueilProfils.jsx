// =====================================================================
// ACCUEIL (v400, demande de Mme SOULAMA du 12/12/2026) : à l'ouverture du site, la photo des Lions de LS et trois choix :
// « Je suis un chauffeur ou un opérateur », « Je suis un maintenancier », « Je suis un agent ».
// Le choix filtre la liste des noms de la connexion et décide de l'écran d'arrivée.
// =====================================================================
import React from "react";
import { Truck, Wrench, BriefcaseBusiness, ChevronRight, Container, ClipboardCheck } from "lucide-react";
import Logo from "./Logo";
import { PROFILS_ACCUEIL } from "../functions/shared/terrain.js";

export const PHOTO_ACCUEIL = "/accueil-lions.jpg";

const CHOIX = [
  { k: "chauffeur", Icone: Truck, teinte: "from-ls-orange-500 to-ls-orange-600" },
  { k: "maintenancier", Icone: Wrench, teinte: "from-ls-blue-700 to-ls-blue-500" },
  { k: "benneur", Icone: Container, teinte: "from-amber-500 to-amber-400" },
  { k: "agent", Icone: BriefcaseBusiness, teinte: "from-emerald-600 to-emerald-500" },
  // v594 : personne qui vient postuler (test en ligne, sans compte)
  { k: "candidat", Icone: ClipboardCheck, teinte: "from-purple-700 to-purple-500" },
];

/** Fond commun : la photo en haut de l'écran, entière, pour que le dos des t-shirts se voie bien ;
 *  le contenu se place dessous, sur le bleu de LS (v402). */
export function FondPhoto({ children }) {
  return (
    <div className="min-h-screen bg-[#0B1E45] flex flex-col">
      <div className="relative w-full max-w-3xl mx-auto shrink-0">
        <img src={PHOTO_ACCUEIL} alt="Les Lions de LS" className="block w-full h-auto max-h-[62vh] sm:max-h-[50vh] object-cover object-[50%_80%] sm:rounded-b-3xl" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-b from-transparent to-[#0B1E45] sm:rounded-b-3xl" />
      </div>
      <div className="flex-1 flex flex-col items-center p-4 pb-8 -mt-2">{children}</div>
    </div>
  );
}

export default function AccueilProfils({ version, onChoisir }) {
  return (
    <FondPhoto>
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center gap-3">
          <span className="bg-white/95 rounded-2xl p-2 shadow-lg"><Logo size={44} /></span>
          <div className="text-white">
            <p className="text-[11px] font-black tracking-[0.2em] text-ls-orange-300">LS LOGISTIC & TRANSPORT</p>
            <h1 className="text-2xl font-black leading-tight">Bienvenue chez les Lions de LS</h1>
          </div>
        </div>
        <p className="text-white/85 text-sm">Qui êtes-vous ? Touchez votre profil.</p>
        <div className="space-y-2.5">
          {CHOIX.map(({ k, Icone, teinte }) => (
            <button key={k} onClick={() => onChoisir(k)}
              className="group w-full flex items-center gap-3 rounded-2xl bg-white/95 hover:bg-white p-3 shadow-xl text-left">
              <span className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${teinte} text-white flex items-center justify-center shadow-md shrink-0`}><Icone className="w-6 h-6" /></span>
              <span className="flex-1 min-w-0 font-black text-[#0B1E45] text-base leading-tight">{PROFILS_ACCUEIL[k].libelle}</span>
              <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-ls-orange-500 shrink-0" />
            </button>
          ))}
        </div>
        <p className="text-center text-[11px] text-white/60">{version}</p>
      </div>
    </FondPhoto>
  );
}
