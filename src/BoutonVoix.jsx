// Bouton haut-parleur (v589) : coupe ou remet la voix à chaque toucher. Affiché seulement aux espaces de terrain.
import React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useVoix, basculerVoix } from "./voixClic";

export default function BoutonVoix({ className = "" }) {
  const { proposee, active } = useVoix();
  if (!proposee) return null;
  return (
    <button type="button" data-sans-voix onClick={basculerVoix} aria-label={active ? "Couper la voix" : "Activer la voix"} title={active ? "Couper la voix" : "Activer la voix"}
      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow border ${active ? "bg-emerald-500 border-emerald-300 text-white" : "bg-white/10 border-white/30 text-white/80"} ${className}`}>
      {active ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
    </button>
  );
}
