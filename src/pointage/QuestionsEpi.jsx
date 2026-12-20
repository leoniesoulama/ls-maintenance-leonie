// =============================================================
// Questions sur les ÉPI au pointage (Mme SOULAMA, 20/12/2026) : une fois par mois, avant d'enregistrer son pointage au
// travail (hors siège), chaque personne dit pour chaque ÉPI si elle l'a en bon état, usé ou abîmé, ou pas du tout.
// Ce qui manque ou est usé part au service HSE. Serveur : commande epiPointage et contrôle dans declarerSituation.
// =============================================================
import React, { useEffect, useState } from "react";
import { HardHat, CheckCircle2 } from "lucide-react";
import { appeler } from "../session";
import { EPI_QUESTIONS, REPONSES_EPI, epiConcerne, epiAFournir } from "../../functions/shared/pointage/epi.js";
import { horloge } from "../../functions/shared/pointage/index.js";

const TEINTES = {
  ok: "border-emerald-500 bg-emerald-50 text-emerald-800",
  use: "border-amber-500 bg-amber-50 text-amber-800",
  non: "border-red-500 bg-red-50 text-red-800",
};

export default function QuestionsEpi({ cle = "", situation, site, assiste = false, nomPersonne = "", valeur, onChange, onEtat }) {
  const [aRepondre, setARepondre] = useState(false);
  const concerne = epiConcerne({ situation, site, date: horloge().date });
  useEffect(() => {
    let fini = false;
    setARepondre(false);
    if (!concerne) return undefined;
    appeler("epiPointage", { cle }).then((r) => { if (!fini) setARepondre(!!r?.aRepondre); }).catch(() => { if (!fini) setARepondre(false); });
    return () => { fini = true; };
  }, [cle, concerne]);
  const actif = concerne && aRepondre;
  const reponses = valeur?.reponses || {};
  const complet = EPI_QUESTIONS.every((e) => REPONSES_EPI[reponses[e]]);
  useEffect(() => { onEtat?.(!actif || complet); }, [actif, complet]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actif) return null;
  const poser = (e, r) => onChange?.({ ...valeur, reponses: { ...reponses, [e]: r } });
  const tout = (r) => onChange?.({ ...valeur, reponses: Object.fromEntries(EPI_QUESTIONS.map((e) => [e, r])) });
  const manque = epiAFournir(reponses).articles;
  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-3 space-y-3">
      <div className="flex items-start gap-2">
        <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0"><HardHat className="w-5 h-5" /></span>
        <div className="min-w-0">
          <p className="text-sm font-black text-slate-900">Vos équipements de protection (ÉPI)</p>
          <p className="text-xs text-slate-600">{assiste ? `Demandez à ${nomPersonne || "la personne"} : pour chaque équipement, l'a-t-il ?` : "Une fois par mois : pour chaque équipement, dites si vous l'avez."} Ce qui manque est envoyé au service HSE.</p>
        </div>
      </div>
      <button type="button" onClick={() => tout("ok")} className="w-full py-2 rounded-xl border-2 border-emerald-500 bg-white text-emerald-800 text-xs font-black">J'ai tout, en bon état</button>
      <div className="space-y-2">
        {EPI_QUESTIONS.map((e) => (
          <div key={e} className={`rounded-xl bg-white border p-2 ${REPONSES_EPI[reponses[e]] ? "border-slate-200" : "border-amber-300"}`}>
            <p className="text-sm font-bold text-slate-900 mot-entier mb-1.5">{e}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {Object.entries(REPONSES_EPI).map(([k, x]) => (
                <button key={k} type="button" onClick={() => poser(e, k)}
                  className={`rounded-lg border-2 px-1 py-2 text-[11px] font-black leading-tight flex items-center justify-center text-center ${reponses[e] === k ? TEINTES[k] : "border-slate-200 bg-white text-slate-600"}`}>
                  {reponses[e] === k && <CheckCircle2 className="w-3.5 h-3.5 mr-0.5 shrink-0" />}{x.libelle}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <label className="block text-xs font-bold text-slate-700">Taille ou pointure (facultatif)
        <input value={valeur?.taille || ""} onChange={(ev) => onChange?.({ ...valeur, reponses, taille: ev.target.value })} placeholder="Ex. 42, XL"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" />
      </label>
      {complet && manque.length > 0 && <p className="text-xs font-bold text-amber-900">À fournir par le HSE : {manque.join(", ")}.</p>}
      {!complet && <p className="text-xs font-bold text-red-700">Répondez pour chaque équipement avant d'enregistrer.</p>}
    </div>
  );
}
