// =====================================================================
// DÉMONSTRATION CHAUFFEUR (v542) : l'espace d'un chauffeur fictif, pour montrer aux chauffeurs comment pointer,
// déclarer une panne, signaler un ÉPI manquant, demander leur transport… Rien n'est enregistré : voir demo.js.
// =====================================================================
import React, { useState } from "react";
import { PlayCircle, RotateCcw, LogOut, CheckCircle2 } from "lucide-react";
import EspaceTerrain from "../terrain/EspaceTerrain";
import { demarrerDemo, recommencerDemo, confirmerJourneeDemo } from "./demo";
import { confirmer } from "../Dialogues";

export default function DemoChauffeur({ session, onQuitter, onToast }) {
  // La démonstration s'active avant le premier affichage de l'espace : aucune lecture ni commande ne part avant.
  // Elle s'arrête dans App dès qu'un autre écran est ouvert (arreterDemo).
  const [sessionDemo] = useState(() => demarrerDemo(session));
  const [cle, setCle] = useState(0);

  const recommencer = async () => {
    if (!(await confirmer("Effacer tout ce qui a été saisi pendant la démonstration et repartir de zéro ?", { titre: "Recommencer la démonstration", ok: "Recommencer" }))) return;
    recommencerDemo();
    setCle((n) => n + 1);
    onToast("Démonstration remise à zéro.", "info");
  };
  const confirmerSup = () => {
    if (confirmerJourneeDemo()) onToast("✅ Journée confirmée par le superviseur (démonstration).");
    else onToast("Pointez d'abord l'arrivée du jour.", "info");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="sticky top-0 z-40 bg-gradient-to-r from-purple-700 to-purple-500 text-white shadow-md">
        <div className="max-w-3xl mx-auto px-3 py-2 flex items-center gap-2 flex-wrap">
          <PlayCircle className="w-5 h-5 shrink-0" />
          <div className="flex-1 min-w-[10rem]">
            <div className="text-sm font-black leading-tight">Démonstration : chauffeur fictif</div>
            <div className="text-[11px] text-white/85 leading-tight">Rien n'est enregistré ni envoyé. Tout s'efface en quittant.</div>
          </div>
          <button onClick={confirmerSup} className="px-2.5 py-1.5 rounded-xl bg-white/15 border border-white/30 text-xs font-bold inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />Confirmer comme superviseur
          </button>
          <button onClick={recommencer} className="px-2.5 py-1.5 rounded-xl bg-white/15 border border-white/30 text-xs font-bold inline-flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5" />Recommencer
          </button>
          <button onClick={onQuitter} className="px-2.5 py-1.5 rounded-xl bg-white text-purple-800 text-xs font-black inline-flex items-center gap-1">
            <LogOut className="w-3.5 h-3.5" />Quitter
          </button>
        </div>
      </div>
      <EspaceTerrain key={cle} session={sessionDemo} onMenu={() => onToast("Démonstration : touchez « Quitter » en haut pour revenir à votre compte.", "info")} onToast={onToast} onCloche={() => onToast("Démonstration : pas de notifications.", "info")}
        onCourses={() => onToast("Les courses ne font pas partie de la démonstration.", "info")} />
    </div>
  );
}
