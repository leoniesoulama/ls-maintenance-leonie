// Bandeau léger des accueils (30/12/2026) : « N réparation(s) à confirmer » ; rien s'il n'y en a pas.
// Fichier à part pour ne pas charger l'écran complet (ReparationsAConfirmer.jsx) avec l'accueil.
import React, { useEffect, useState } from "react";
import { Wrench, ArrowRight } from "lucide-react";
import { appeler } from "../session";

export function useReparationsAConfirmer(actif = true) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!actif) return undefined;
    let fini = false;
    const lire = () => appeler("mesReparationsAConfirmer", {}).then((d) => { if (!fini) setN((d?.reparations || []).length); }).catch(() => {});
    lire();
    const t = setInterval(lire, 5 * 60000);
    return () => { fini = true; clearInterval(t); };
  }, [actif]);
  return n;
}

export default function BandeauReparations({ onOuvrir, actif = true }) {
  const n = useReparationsAConfirmer(actif && !!onOuvrir);
  if (!n || !onOuvrir) return null;
  return (
    <button type="button" onClick={onOuvrir} className="w-full rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-left flex items-center gap-3">
      <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-400 text-white flex items-center justify-center shrink-0"><Wrench className="w-5 h-5" /></span>
      <span className="flex-1 text-sm text-amber-900"><b>{n} réparation{n > 1 ? "s" : ""} à confirmer.</b> Le camion est-il bien réparé ? Répondez oui ou non (sinon la ration est bloquée).</span>
      <ArrowRight className="w-5 h-5 text-amber-700 shrink-0" />
    </button>
  );
}
