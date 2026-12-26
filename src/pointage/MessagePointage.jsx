// =============================================================
// Message de confirmation après le pointage (v495, demande de Mme SOULAMA du 18/12/2026) :
//   - matin : « Arrivée pointée ! », résumé, rappel de la fin de service et la pensée du jour ;
//   - soir  : « Fin de service pointée », « Bonne soirée ! » (pas de citation).
//   await montrerMessagePointage({ sorte: "matin" | "soir", lignes: [[libellé, valeur]], rappel, horsLigne })
// L'hôte <HoteMessagePointage /> est monté une seule fois dans main.jsx.
// =============================================================
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Clock, Lightbulb, Moon, WifiOff } from "lucide-react";
import { penseeDuJour } from "../../functions/shared/pensees.js";
import { dire, voixActive } from "../voixClic";

let afficher = null;
const enAttente = [];

export function montrerMessagePointage(o) {
  return new Promise((resolve) => {
    const req = { ...o, resolve };
    if (afficher) afficher(req); else enAttente.push(req);
  });
}

const dateLongue = (d) => {
  const t = d.toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).replace(":", " h ");
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} · ${h}`;
};

export function HoteMessagePointage() {
  const [file, setFile] = useState([]);
  useEffect(() => {
    afficher = (req) => setFile((f) => [...f, req]);
    if (enAttente.length) setFile((f) => [...f, ...enAttente.splice(0)]);
    return () => { afficher = null; };
  }, []);
  const m = file[0];
  useEffect(() => {
    if (!m || !voixActive()) return;
    dire(m.sorte === "soir" ? "C'est fait. Votre fin de service est bien pointée. Bonne soirée !"
      : m.horsLigne ? "C'est fait. Votre arrivée est gardée sur le téléphone, elle partira avec le réseau. Avant de partir, pointez votre fin de service."
      : "C'est fait. Votre arrivée est bien pointée. Avant de partir, pointez votre fin de service. Bonne journée !");
  }, [m]);
  if (!m) return null;
  const fermer = () => { m.resolve(); setFile((f) => f.slice(1)); };
  const matin = m.sorte !== "soir";
  const maintenant = new Date();
  const pensee = matin ? penseeDuJour(maintenant) : null;
  const lignes = [["Date", dateLongue(maintenant)], ...(m.lignes || []).filter(([, v]) => v)];

  return createPortal(
    <div className="fixed inset-0 z-[1200] bg-ls-blue-800/60 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={matin ? "Arrivée pointée" : "Fin de service pointée"}>
      <div className="w-full max-w-sm max-h-[94vh] overflow-y-auto bg-white rounded-[28px] shadow-2xl">
        <div className={`px-5 py-5 flex items-center gap-3.5 text-white ${matin ? "bg-gradient-to-r from-green-700 to-green-600" : "bg-gradient-to-r from-ls-blue-600 to-ls-blue-500"}`}>
          <span className="w-14 h-14 rounded-full bg-white flex items-center justify-center shrink-0">
            {matin ? <Check className="w-8 h-8 text-green-600" strokeWidth={3} /> : <Moon className="w-7 h-7 text-ls-blue-600" strokeWidth={2.4} />}
          </span>
          <div className="min-w-0">
            <p className="font-black text-xl leading-tight">{matin ? "Arrivée pointée !" : "Fin de service pointée"}</p>
            <p className="text-[13px] opacity-95">{m.horsLigne ? "Gardée sur ce téléphone : envoi au retour du réseau." : matin ? "Merci, votre présence est enregistrée." : "Merci pour votre travail aujourd'hui."}</p>
          </div>
        </div>

        <div className="px-5 pt-2 text-[13.5px]">
          {lignes.map(([l, v]) => (
            <div key={l} className="flex justify-between gap-3 py-2 border-b border-slate-100">
              <span className="text-slate-500">{l}</span><span className="font-bold text-ls-blue-800 text-right mot-entier">{v}</span>
            </div>
          ))}
        </div>

        {m.horsLigne && (
          <p className="mx-4 mt-3 rounded-2xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 flex gap-2"><WifiOff className="w-4 h-4 shrink-0" />Pas de réseau : le pointage partira tout seul dès que le téléphone retrouve une connexion.</p>
        )}

        {matin ? (
          <>
            <p className="mx-4 mt-3 rounded-2xl bg-orange-50 px-3 py-2.5 text-[13px] text-orange-900 flex gap-2"><Clock className="w-4 h-4 shrink-0 mt-0.5 text-ls-orange-500" />
              <span>{m.rappel || <>Avant de partir ce soir, pointez votre <b>fin de service</b>.</>}</span></p>
            {pensee && (
              <div className="mx-4 mt-3.5 rounded-[22px] bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 px-4 py-4 relative overflow-hidden">
                <span aria-hidden="true" className="absolute right-3 -top-3 text-[88px] leading-none font-serif text-white/15">“</span>
                <p className="flex items-center gap-1.5 text-amber-300 font-black text-[11.5px] tracking-wider"><Lightbulb className="w-4 h-4" />Pensée du jour · n° {pensee.numero}</p>
                <p className="mt-2.5 mb-2 font-serif italic font-semibold text-[19px] leading-snug text-white">« {pensee.texte} »</p>
                <p className="text-[11.5px] text-blue-100">365 pensées de la réussite</p>
              </div>
            )}
          </>
        ) : (
          <p className="mx-4 mt-4 text-center font-black text-2xl text-ls-blue-800">Bonne soirée !</p>
        )}

        <div className="p-4">
          <button type="button" onClick={fermer}
            className="w-full py-3.5 rounded-2xl text-white font-black text-[15px] bg-gradient-to-r from-ls-orange-600 to-ls-orange-500 hover:from-ls-orange-500 shadow-md">
            {matin ? "Merci, bonne journée !" : "Bonne soirée !"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
