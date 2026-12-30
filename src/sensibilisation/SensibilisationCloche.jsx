// Sensibilisation « Consultez toujours la cloche » (v627, demande de Mme SOULAMA du 30/12/2026).
// Montrée une fois à chaque membre de LS après la connexion, avec la cloche telle qu'elle est dans l'application.
// La personne coche « J'ai compris » ; la confirmation est gardée sur son compte (la Direction voit qui l'a fait).
import React, { useState } from "react";
import { Bell, CheckCircle2, Volume2, Wrench, Wallet, Truck, CalendarCheck, ShieldAlert, MousePointerClick, AlarmClock, ArrowUpRight } from "lucide-react";
import Logo from "../Logo";
import { appeler, messageErreur } from "../session";
import { dire, voixDisponible } from "../voixClic";
import { retenirClocheVue } from "./vue";

const MARINE = "#0B1E45";
const prenom = (nom) => String(nom || "").split(/\s+/).slice(-1)[0] || "";

const POURQUOI = [
  [Wrench, "Une panne vous est attribuée", "text-ls-orange-600 bg-ls-orange-50"],
  [Wallet, "Une demande à valider, un paiement fait", "text-emerald-600 bg-emerald-50"],
  [Truck, "Votre montée sur site est confirmée", "text-ls-blue-700 bg-ls-blue-50"],
  [CalendarCheck, "Un pointage, une ration, une rotation", "text-violet-600 bg-violet-50"],
  [ShieldAlert, "Une alerte de sécurité ou une urgence", "text-red-600 bg-red-50"],
];

const PHRASE = "Consultez toujours la cloche. La cloche, en haut à droite de l'écran, c'est votre boîte de messages de LS. "
  + "Le point rouge vous dit combien de messages vous attendent. Ouvrez-la le matin, à midi et le soir. "
  + "Touchez chaque message et cochez J'ai lu. Au bout de vingt-quatre heures sans lecture, la Direction est prévenue. "
  + "Ne pas avoir lu un message n'est pas une excuse.";

/** La cloche, dessinée exactement comme dans l'en-tête de l'application (point rouge animé) */
export function ClocheModele({ n = 3, taille = "grande" }) {
  const g = taille === "grande";
  return (
    <span className={`relative inline-flex items-center justify-center rounded-full text-white ${g ? "w-20 h-20" : "w-12 h-12"}`} style={{ background: MARINE }}>
      <Bell className={g ? "w-12 h-12" : "w-8 h-8"} strokeWidth={2.2} />
      <span className={`absolute ${g ? "top-1 right-1 min-w-[30px] h-[30px] text-[15px]" : "top-0.5 right-0 min-w-[22px] h-[22px] text-[12px]"} px-1 rounded-full bg-red-600 border-2 border-[#0B1E45] font-black flex items-center justify-center font-chiffres`}>
        {n}
      </span>
      <span className={`absolute ${g ? "top-1 right-1 w-[30px] h-[30px]" : "top-0.5 right-0 w-[22px] h-[22px]"} rounded-full bg-red-500 animate-ping opacity-60`} aria-hidden />
    </span>
  );
}

/** L'en-tête de l'application en miniature, avec une flèche orange vers la cloche */
function EnTeteMiniature() {
  return (
    <div className="relative">
      <div className="rounded-2xl shadow-lg px-3 h-[60px] flex items-center gap-2" style={{ background: MARINE }}>
        <Logo size={26} />
        <span className="text-white leading-[1.05]">
          <span className="block font-black text-[13px] tracking-tight">LOGISTIC</span>
          <span className="block font-bold text-[9.5px] tracking-tight">&amp;TRANSPORT</span>
        </span>
        <span className="flex-1" />
        <span className="w-8 h-8 rounded-full bg-white/10 border border-white/30 text-white text-[10px] font-black flex items-center justify-center">AB</span>
        <span className="ring-4 ring-ls-orange-500 rounded-full"><ClocheModele taille="petite" /></span>
      </div>
      <div className="flex justify-end pr-1 mt-1">
        <span className="inline-flex items-center gap-1 text-ls-orange-600 font-black text-sm">
          Elle est toujours ici <ArrowUpRight className="w-5 h-5" />
        </span>
      </div>
    </div>
  );
}

export default function SensibilisationCloche({ session, onFini, onOuvrirCloche }) {
  const [compris, setCompris] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const valider = async (ouvrir) => {
    if (!compris) { setErreur("Cochez « J'ai compris » avant de continuer."); return; }
    setEnvoi(true); setErreur("");
    try {
      await appeler("confirmerSensibilisation", { sujet: "cloche", compris: true });
      retenirClocheVue(session.uid);
      onFini();
      if (ouvrir) onOuvrirCloche?.();
    } catch (e) {
      setErreur(messageErreur(e));
    }
    setEnvoi(false);
  };
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-white">
      <div className="max-w-md mx-auto px-4 py-5 space-y-4">
        <EnTeteMiniature />

        <div className="text-center space-y-2 pt-1">
          <div className="flex justify-center"><ClocheModele n={3} /></div>
          <p className="text-sm font-bold text-slate-500">Bonjour {prenom(session?.nom)},</p>
          <h1 className="text-2xl font-black text-[#0B1E45] leading-tight">Consultez toujours la cloche</h1>
          <p className="text-[15px] text-slate-700">
            La cloche, c'est <b>votre boîte de messages de LS</b>. Tout ce qui vous concerne arrive ici.
            Le <b className="text-red-600">point rouge</b> dit combien de messages vous attendent.
          </p>
          {voixDisponible() && (
            <button onClick={() => dire(PHRASE, true, true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-600 text-white text-sm font-bold shadow">
              <Volume2 className="w-4 h-4" /> Écouter le message
            </button>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-2">
          <p className="text-[15px] font-black text-[#0B1E45]">Par la cloche, vous apprenez par exemple :</p>
          {POURQUOI.map(([Icone, texte, teinte]) => (
            <div key={texte} className="flex items-center gap-3">
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${teinte}`}><Icone className="w-5 h-5" /></span>
              <span className="text-sm font-semibold text-slate-700">{texte}</span>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
          <p className="text-[15px] font-black text-[#0B1E45]">Ce que vous devez faire</p>
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><AlarmClock className="w-5 h-5" /></span>
            <span className="text-sm text-slate-700"><b>Ouvrez la cloche le matin, à midi et le soir</b>, et chaque fois que votre téléphone sonne.</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><MousePointerClick className="w-5 h-5" /></span>
            <span className="text-sm text-slate-700"><b>Touchez chaque message</b> : il s'ouvre sur ce qu'il faut faire. Cochez <b>« J'ai lu »</b>.</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0"><ShieldAlert className="w-5 h-5" /></span>
            <span className="text-sm text-slate-700">Un message <b>non lu au bout de 24 heures</b> : la Direction est prévenue. <b>Ne pas avoir lu n'est pas une excuse.</b></span>
          </div>
        </div>

        <label className={`flex items-start gap-3 rounded-2xl border-2 p-3 cursor-pointer ${compris ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-white"}`}>
          <input type="checkbox" checked={compris} onChange={(e) => { setCompris(e.target.checked); setErreur(""); }} className="mt-0.5 w-6 h-6 shrink-0" />
          <span className="text-[15px] font-bold text-slate-800">J'ai compris : je consulterai la cloche chaque jour et je lirai tous mes messages.</span>
        </label>
        {erreur && <p className="text-sm font-bold text-red-600 text-center">{erreur}</p>}

        <div className="space-y-2 pb-6">
          <button onClick={() => valider(true)} disabled={envoi}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-base shadow-lg flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            <Bell className="w-5 h-5" /> J'ai compris, j'ouvre ma cloche
          </button>
          <button onClick={() => valider(false)} disabled={envoi}
            className="w-full py-3 rounded-2xl bg-white border-2 border-slate-300 text-slate-700 font-bold flex items-center justify-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" /> J'ai compris, continuer
          </button>
        </div>
      </div>
    </div>
  );
}
