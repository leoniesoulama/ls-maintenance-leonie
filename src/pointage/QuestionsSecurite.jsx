// =============================================================
// Questions de sécurité HSE avant départ (Mme SOULAMA, 20/12/2026) : chaque jour, avant d'enregistrer un pointage
// « avec camion », la personne répond sur elle-même (repos, alcool, santé, ÉPI, briefing) et sur son camion (freins,
// direction, pneus…). Un « Non » à un point grave prévient tout de suite le HSE, les superviseurs et la Maintenance :
// le pointage n'est pas bloqué. Serveur : commande securitePointage et contrôle dans declarerSituation.
// =============================================================
import React, { useEffect, useState } from "react";
import { ShieldCheck, User, Truck, CheckCircle2, AlertTriangle } from "lucide-react";
import { appeler } from "../session";
import { QUESTIONS_CHAUFFEUR, QUESTIONS_CAMION, TOUTES_QUESTIONS, securiteConcernee, pointsNon } from "../../functions/shared/pointage/securite.js";
import { horloge } from "../../functions/shared/pointage/index.js";

const CHOIX = [
  { k: "oui", libelle: "Oui", on: "border-emerald-500 bg-emerald-50 text-emerald-800" },
  { k: "non", libelle: "Non", on: "border-red-500 bg-red-50 text-red-800" },
  { k: "nc", libelle: "Pas concerné", on: "border-slate-500 bg-slate-100 text-slate-800" },
];

function Groupe({ titre, Icone, questions, reponses, poser, toutOui }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 rounded-lg bg-white border border-sky-200 text-sky-700 flex items-center justify-center shrink-0"><Icone className="w-4 h-4" /></span>
        <p className="text-sm font-black text-slate-900 flex-1">{titre}</p>
        <button type="button" onClick={toutOui} className="px-2.5 py-1 rounded-full border-2 border-emerald-500 bg-white text-emerald-800 text-[11px] font-black">Tout est bon</button>
      </div>
      {questions.map((q) => (
        <div key={q.cle} className={`rounded-xl bg-white border p-2 ${reponses[q.cle] ? (reponses[q.cle] === "non" && q.grave ? "border-red-300" : "border-slate-200") : "border-sky-300"}`}>
          <p className="text-sm font-bold text-slate-900 mot-entier mb-1.5">
            {q.libelle}{q.grave && <span className="ml-1.5 align-middle text-[10px] font-black text-red-700 bg-red-50 border border-red-200 rounded-full px-1.5 py-0.5">Important</span>}
          </p>
          <div className={`grid gap-1.5 ${q.pasConcerne ? "grid-cols-3" : "grid-cols-2"}`}>
            {CHOIX.filter((c) => c.k !== "nc" || q.pasConcerne).map((c) => (
              <button key={c.k} type="button" onClick={() => poser(q.cle, c.k)}
                className={`rounded-lg border-2 px-1 py-2 text-xs font-black flex items-center justify-center ${reponses[q.cle] === c.k ? c.on : "border-slate-200 bg-white text-slate-600"}`}>
                {reponses[q.cle] === c.k && <CheckCircle2 className="w-3.5 h-3.5 mr-1 shrink-0" />}{c.libelle}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function QuestionsSecurite({ cle = "", situation, site, assiste = false, nomPersonne = "", valeur, onChange, onEtat }) {
  const [aRepondre, setARepondre] = useState(false);
  const concerne = securiteConcernee({ situation, site, date: horloge().date });
  useEffect(() => {
    let fini = false;
    setARepondre(false);
    if (!concerne) return undefined;
    // Sans réseau, les questions sont quand même posées (réponses gardées avec la déclaration)
    appeler("securitePointage", { cle }).then((r) => { if (!fini) setARepondre(!!r?.aRepondre); }).catch(() => { if (!fini) setARepondre(true); });
    return () => { fini = true; };
  }, [cle, concerne]);
  const actif = concerne && aRepondre;
  const reponses = valeur?.reponses || {};
  const complet = TOUTES_QUESTIONS.every((q) => reponses[q.cle] === "oui" || reponses[q.cle] === "non" || (q.pasConcerne && reponses[q.cle] === "nc"));
  useEffect(() => { onEtat?.(!actif || complet); }, [actif, complet]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actif) return null;
  const poser = (k, r) => onChange?.({ ...valeur, reponses: { ...reponses, [k]: r } });
  const toutOui = (qs) => onChange?.({ ...valeur, reponses: { ...reponses, ...Object.fromEntries(qs.map((q) => [q.cle, reponses[q.cle] === "nc" ? "nc" : "oui"])) } });
  const p = pointsNon(reponses);
  return (
    <div className="rounded-2xl border-2 border-sky-300 bg-sky-50/60 p-3 space-y-3">
      <div className="flex items-start gap-2">
        <span className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0"><ShieldCheck className="w-5 h-5" /></span>
        <div className="min-w-0">
          <p className="text-sm font-black text-slate-900">Sécurité avant départ</p>
          <p className="text-xs text-slate-600">{assiste ? `Posez les questions à ${nomPersonne || "la personne"} et faites le tour du camion avec elle.` : "Chaque jour, avant de partir : répondez pour vous et pour votre camion."} Répondez honnêtement : un « Non » prévient le HSE et la Maintenance pour vous aider.</p>
        </div>
      </div>
      <Groupe titre="Vous" Icone={User} questions={QUESTIONS_CHAUFFEUR} reponses={reponses} poser={poser} toutOui={() => toutOui(QUESTIONS_CHAUFFEUR)} />
      <Groupe titre="Votre camion ou engin" Icone={Truck} questions={QUESTIONS_CAMION} reponses={reponses} poser={poser} toutOui={() => toutOui(QUESTIONS_CAMION)} />
      {(p.graves.length > 0 || p.autres.length > 0) && (
        <label className="block text-xs font-bold text-slate-700">Expliquez ce qui ne va pas (facultatif)
          <input value={valeur?.note || ""} onChange={(ev) => onChange?.({ ...valeur, reponses, note: ev.target.value })} placeholder="Ex. frein mou, pneu avant gauche coupé"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
      )}
      {complet && p.graves.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs font-bold text-red-800 bg-red-50 border border-red-200 rounded-xl p-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />Point important : le HSE, votre superviseur{p.graves.some((g) => g.groupe === "camion") ? " et la Maintenance" : ""} seront prévenus tout de suite. Attendez leur accord avant de partir.
          {["freins", "direction", "pneus"].some((k) => reponses[k] === "non") && " Un ticket de panne est ouvert ; la Maintenance vous demandera de confirmer la réparation à votre pointage."}
        </p>
      )}
      {!complet && <p className="text-xs font-bold text-red-700">Répondez à chaque question avant d'enregistrer.</p>}
    </div>
  );
}
