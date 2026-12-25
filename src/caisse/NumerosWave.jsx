// Numéros Wave à vérifier (v580, 25/12/2026) : personnes payées (ou à payer) sur un autre numéro depuis le 13/12/2026,
// quand le téléphone de la liste du personnel passait avant le numéro Wave déjà payé. RAF, caisse, Direction, support.
// Pour chaque personne : ses numéros, les demandes payées ou à payer sur chacun ; « Retenir ce numéro » le garde pour
// les prochaines fois. Une demande pas encore payée se corrige dans sa fiche (bouton « Corriger » près du numéro).
import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, Loader2, Check, AlertTriangle, Search } from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau } from "../habillage";
import { Carte } from "./ui";
import { commandeCaisse } from "./caisse-service";
import { formatF, correspondRecherche } from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import IconeWave from "../IconeWave";
import { confirmer } from "../Dialogues";

const formatDate = (ms) => (ms ? new Date(Number(ms)).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
const lisible = (t) => String(t || "").replace(/(\d{2})(?=\d)/g, "$1 ");

export default function NumerosWave({ onOuvrir, onRetour, onToast }) {
  const [res, setRes] = useState(null);
  const [q, setQ] = useState("");
  const [enCours, setEnCours] = useState("");
  const charger = () => {
    setRes(null);
    commandeCaisse("numerosWaveAVerifier", {}).then(setRes).catch((e) => setRes({ personnes: [], erreur: messageErreur(e) }));
  };
  useEffect(charger, []);
  const personnes = useMemo(() => (res?.personnes || []).filter((p) => !q.trim() || correspondRecherche({ libelle: p.nom, detail: p.numeros.map((n) => n.wave).join(" ") }, q)), [res, q]);
  const nonRetenues = (res?.personnes || []).filter((p) => !p.retenu).length;
  const aPayer = (res?.personnes || []).reduce((s, p) => s + p.numeros.reduce((t, n) => t + n.demandes.filter((x) => !x.paye).length, 0), 0);

  const retenir = async (p, wave) => {
    if (!(await confirmer(`Retenir le numéro ${lisible(wave)} pour ${p.nom} ? Il sera proposé pour tous ses prochains paiements.`, { titre: "Retenir le numéro Wave", ok: "Retenir" }))) return;
    setEnCours(p.cle);
    try { await commandeCaisse("retenirNumeroWave", { nom: p.nom, wave }); onToast(`✅ Numéro retenu pour ${p.nom}`); charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnCours("");
  };

  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={IconeWave} titre="Numéros Wave à vérifier" sousTitre="Personnes payées sur un autre numéro que d'habitude depuis le 13/12/2026. Retenez le bon numéro ; une demande pas encore payée se corrige dans sa fiche." />
      {!res ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500"><Loader2 className="w-5 h-5 animate-spin" /> Recherche des numéros…</div>
      ) : (
        <>
          {res.erreur && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{res.erreur}</div>}
          <Bandeau>
            <div className="grid grid-cols-3 gap-2">
              <ChiffreBandeau libelle="Personnes" valeur={res.personnes.length} sous="numéro changé" alerte={res.personnes.length > 0} />
              <ChiffreBandeau libelle="À retenir" valeur={nonRetenues} sous="bon numéro pas choisi" alerte={nonRetenues > 0} />
              <ChiffreBandeau libelle="Pas encore payées" valeur={aPayer} sous="à corriger avant paiement" />
            </div>
          </Bandeau>
          <div className="flex items-center gap-2">
            <label className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom ou un numéro…" className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-300" />
            </label>
            <button onClick={charger} className="shrink-0 inline-flex items-center gap-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-ls-blue-700"><RefreshCw className="w-4 h-4" />Actualiser</button>
          </div>
          {!personnes.length ? (
            <div className="rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Aucun numéro changé à vérifier.</div>
          ) : personnes.map((p) => (
            <Carte key={p.cle} titre={p.nom} Icone={p.retenu ? Check : AlertTriangle} classe={p.retenu ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}>
              <p className="text-xs text-slate-500 mb-2">
                {p.retenu ? <>Numéro retenu : <b className="font-mono text-emerald-700">{lisible(p.retenu)}</b></> : "Aucun numéro retenu"}
                {p.telephone && <> · téléphone de la liste du personnel : <b className="font-mono">{lisible(p.telephone)}</b></>}
                {!p.enListe && " · absent de la liste du personnel"}
              </p>
              <ul className="space-y-2">
                {p.numeros.map((n) => (
                  <li key={n.wave} className={`rounded-2xl border border-l-4 px-3 py-2 bg-white ${n.wave === p.retenu ? "border-emerald-200 border-l-emerald-500" : n.avant ? "border-slate-200 border-l-sky-400" : "border-amber-200 border-l-amber-500"}`}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <IconeWave className="w-4 h-4 text-sky-600" />
                      <b className="font-mono">{lisible(n.wave)}</b>
                      <span className="text-[11px] text-slate-500">{n.avant ? "utilisé avant le 13/12" : `nouveau depuis le ${formatDate(n.depuis)}`}</span>
                      {n.wave === p.telephone && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">= téléphone</span>}
                      {n.wave !== p.retenu && p.enListe && (
                        <button disabled={enCours === p.cle} onClick={() => retenir(p, n.wave)} className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold disabled:from-slate-300 disabled:to-slate-300">
                          <Check className="w-3.5 h-3.5" />Retenir ce numéro
                        </button>
                      )}
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {n.demandes.map((x, i) => (
                        <li key={`${x.id}-${i}`}>
                          <button onClick={() => onOuvrir(x.id)} className="w-full text-left text-xs flex items-center gap-2 hover:underline">
                            <span className="font-mono text-slate-600">{x.num || x.id}</span>
                            <span className="text-slate-500">{x.date ? x.date.split("-").reverse().join("/") : formatDate(x.at)}</span>
                            <b className="font-chiffres">{formatF(x.montant)}</b>
                            <span className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full ${x.paye ? "bg-slate-100 text-slate-700" : "bg-amber-100 text-amber-900"}`}>{x.paye ? "payée" : "pas encore payée"}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </Carte>
          ))}
        </>
      )}
    </div>
  );
}
