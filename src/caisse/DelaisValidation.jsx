// Délais de validation (demande de Mme SOULAMA du 21/12/2026) : « qu'on sache combien de temps la personne a fait
// sans valider ». Direction, RAF, support. Ce qui attend maintenant (le plus ancien d'abord, rouge au-delà de 24 h)
// et, sur 30 jours, le temps moyen et le plus long de chaque personne. Lecture par la commande `delaisValidation`.
import React, { useEffect, useMemo, useState } from "react";
import { Timer, Hourglass, AlertTriangle, Users, RefreshCw, MapPin, User, Loader2 } from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau } from "../habillage";
import { Carte, formatDateHeure } from "./ui";
import { commandeCaisse } from "./caisse-service";
import { formatF } from "../../functions/shared/caisse/index.js";
import { dureeLisible } from "../../functions/shared/caisse/delais.js";
import { ChoixBoutons } from "../hse/habillageHse";

export default function DelaisValidation({ onOuvrir, onRetour }) {
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState("attente");
  const [qui, setQui] = useState("");
  const charger = () => {
    setErreur("");
    commandeCaisse("delaisValidation", {}).then(setRes).catch((e) => { setErreur(e?.message || "Lecture impossible"); setRes({ attentes: [], personnes: [] }); });
  };
  useEffect(charger, []);
  const attentes = useMemo(() => (res?.attentes || []).filter((a) => !qui || a.qui === qui), [res, qui]);
  const enRetard = (res?.attentes || []).filter((a) => a.retard);
  const seuil = res?.seuilH || 24;

  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={Timer} titre="Délais de validation" sousTitre={`Combien de temps chacun garde une demande avant de la valider ou de la payer. En rouge : plus de ${seuil} h (la Direction est alertée).`} />
      {!res ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500"><Loader2 className="w-5 h-5 animate-spin" /> Calcul des délais…</div>
      ) : (
        <>
          {erreur && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{erreur}</div>}
          <Bandeau>
            <div className="grid grid-cols-3 gap-2">
              <ChiffreBandeau libelle="En attente" valeur={res.attentes.length} sous="validation ou paiement" onClick={() => { setVue("attente"); setQui(""); }} />
              <ChiffreBandeau libelle={`Plus de ${seuil} h`} valeur={enRetard.length} sous="en retard" alerte={enRetard.length > 0} onClick={() => { setVue("attente"); setQui(""); }} />
              <ChiffreBandeau libelle="Personnes" valeur={res.personnes.length} sous={`sur ${res.jours || 30} jours`} onClick={() => setVue("personnes")} />
            </div>
          </Bandeau>
          <div className="flex items-center gap-2">
            <div className="flex-1"><ChoixBoutons value={vue} onChange={setVue} options={[["attente", "Ce qui attend", Hourglass], ["personnes", "Par personne", Users]]} /></div>
            <button onClick={() => { setRes(null); charger(); }} className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-ls-blue-700"><RefreshCw className="w-4 h-4" />Actualiser</button>
          </div>

          {vue === "attente" && (
            <Carte titre={qui ? `Chez ${qui}` : "Ce qui attend maintenant"} Icone={Hourglass}>
              {qui && <button onClick={() => setQui("")} className="mb-2 text-xs font-bold text-ls-blue-700 underline">Voir tout le monde</button>}
              {!attentes.length ? (
                <div className="rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Rien n'attend en ce moment.</div>
              ) : (
                <ul className="space-y-2">
                  {attentes.map((a) => (
                    <li key={a.id}>
                      <button onClick={() => onOuvrir(a.id)} className={`w-full text-left rounded-2xl border border-l-4 px-3 py-2.5 bg-white shadow-sm ${a.retard ? "border-red-200 border-l-red-500" : a.infos ? "border-purple-200 border-l-purple-400" : "border-slate-200 border-l-amber-400"}`}>
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="text-[11px] text-slate-500">{a.num} · {a.type}</div>
                            <div className="text-sm font-black text-[#0B1E45] mot-entier">{a.sorte === "paiement" ? `Paiement — ${a.qui}` : `${a.label} — ${a.qui}`}</div>
                            <div className="flex flex-wrap gap-x-2 text-xs text-slate-600">
                              {a.site && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{a.site}</span>}
                              {a.demandeur && <span className="inline-flex items-center gap-1"><User className="w-3 h-3" /><span className="mot-entier">{a.demandeur}</span></span>}
                              <span>Reçue le {formatDateHeure(a.depuis).replace(" ", " à ")}</span>
                            </div>
                            {a.infos && <div className="text-xs font-bold text-purple-700">Informations attendues du demandeur (non compté)</div>}
                            {!a.infos && a.pause > 60e3 && <div className="text-xs text-purple-700">Sans compter {dureeLisible(a.pause)} d'attente de la réponse du demandeur</div>}
                          </div>
                          <div className="shrink-0 text-right">
                            <div className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black font-chiffres ${a.retard ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}`}>
                              {a.retard && <AlertTriangle className="w-3 h-3" />}{dureeLisible(a.ms)}
                            </div>
                            <div className="mt-1 text-xs font-bold text-slate-700 font-chiffres">{formatF(a.total)}</div>
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Carte>
          )}

          {vue === "personnes" && (
            <Carte titre={`Par personne (${res.jours || 30} derniers jours)`} Icone={Users}>
              {!res.personnes.length ? (
                <div className="rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Aucune validation sur la période.</div>
              ) : (
                <ul className="space-y-2">
                  {res.personnes.map((p) => (
                    <li key={p.nom} className={`rounded-2xl border border-l-4 px-3 py-2.5 bg-white shadow-sm ${p.attenteMax >= seuil * 3600e3 ? "border-red-200 border-l-red-500" : "border-slate-200 border-l-ls-blue-500"}`}>
                      <div className="text-sm font-black text-[#0B1E45] mot-entier">{p.nom}</div>
                      <div className="mt-1 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-slate-50 px-1 py-1.5"><div className="text-[10.5px] text-slate-500">Validées</div><div className="text-sm font-black font-chiffres">{p.nb}</div></div>
                        <div className="rounded-xl bg-slate-50 px-1 py-1.5"><div className="text-[10.5px] text-slate-500">Temps moyen</div><div className="text-sm font-black font-chiffres">{p.nb ? dureeLisible(p.moyenne) : "—"}</div></div>
                        <div className={`rounded-xl px-1 py-1.5 ${p.max >= seuil * 3600e3 ? "bg-red-50" : "bg-slate-50"}`}><div className="text-[10.5px] text-slate-500">Le plus long</div><div className="text-sm font-black font-chiffres">{p.nb ? dureeLisible(p.max) : "—"}</div></div>
                      </div>
                      {(p.enRetard > 0 || p.attente > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs">
                          {p.enRetard > 0 && <span className="font-bold text-red-700">{p.enRetard} validée(s) après plus de {seuil} h</span>}
                          {p.attente > 0 && (
                            <button onClick={() => { setQui(p.nom); setVue("attente"); }} className={`font-bold underline ${p.attenteMax >= seuil * 3600e3 ? "text-red-700" : "text-amber-800"}`}>
                              {p.attente} en attente chez elle/lui (la plus ancienne : {dureeLisible(p.attenteMax)})
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Carte>
          )}
          <p className="text-[11px] text-slate-500">Heures réelles, nuits et week-ends compris. Le temps où le valideur attend une réponse du demandeur (informations demandées) n'est pas compté. Une alerte part à la Direction et un rappel à la personne dès {seuil} h, puis toutes les {seuil} h, entre 7 h et 21 h.</p>
        </>
      )}
    </div>
  );
}
