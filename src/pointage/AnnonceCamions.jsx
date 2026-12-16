// Annonce du matin des camions (Mme SOULAMA, 16/12/2026) : « au moment du pointage, il doit confirmer les camions qui sont
// en travail ou pas ». Superviseurs (chacun pour son site) et responsable des opérations (M. KAMARA) : leur pointage du
// matin n'est validé qu'après avoir dit, pour chaque camion et engin du site, s'il travaille aujourd'hui.
// Le soir, la clôture du site part de cette annonce. Commandes apercuAnnonce, annoncerCamionsSite (functions/clotures.js).
import React, { useEffect, useState } from "react";
import { Truck, Construction, Check, X, Loader2, Send, Wrench, CircleCheck, Megaphone } from "lucide-react";
import { appeler } from "../session";
import Select from "../Select";
import { classeChamp } from "../caisse/ui";
import { MOTIFS_NON_TRAVAIL, AUTRE_MOTIF_CLOTURE } from "../../functions/shared/pointage/cloture.js";

const heure = (ms) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
// Camions en panne (16/12/2026) : le superviseur confirme lui-même chaque camion en panne (rien n'est coché d'avance)
const reponseDepart = (v) => v.reponse || null;

/**
 * @param site     site choisi au pointage
 * @param onEtat   (ok: boolean) : true quand rien n'est exigé ou que l'annonce est faite
 * @param toujours affiche le bloc même si rien n'est exigé (bouton de Mon site)
 */
export default function AnnonceCamions({ site, onEtat, onToast, toujours = false }) {
  const [a, setA] = useState(undefined); // undefined = lecture, null = lecture impossible (hors réseau)
  const [rep, setRep] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const charger = () => {
    setA(undefined);
    appeler("apercuAnnonce", { site }).then((r) => {
      setA(r);
      setRep(Object.fromEntries(r.vehicules.map((v) => [v.cle, reponseDepart(v)])));
      setOuvert(!r.annonce);
    }).catch(() => setA(null));
  };
  useEffect(() => { if (site) charger(); else setA(null); }, [site]);
  const exige = !!a?.exige && a.vehicules.length > 0;
  const fait = !!a?.annonce;
  useEffect(() => { onEtat?.(!exige || fait); }, [exige, fait]);
  if (!site || a === null) return null;
  if (a === undefined) return <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" />Camions du site…</p>;
  if (!exige && !(toujours && a.peut && a.vehicules.length)) return null;

  const manquants = a.vehicules.filter((v) => !rep[v.cle] || (rep[v.cle].travail === false && String(rep[v.cle].motif || "").length < 3));
  const envoyer = async () => {
    if (manquants.length) { onToast?.(`Dites pour chaque camion s'il travaille : ${manquants.map((v) => v.plaque).join(", ")}`, "err"); return; }
    setEnvoi(true);
    try {
      const r = await appeler("annoncerCamionsSite", { site, reponses: rep });
      onToast?.(`✅ Camions de ${site} annoncés : ${r.resume.travail} au travail, ${r.resume.arret} à l'arrêt${r.pannes?.length ? ` · panne ouverte : ${r.pannes.join(", ")}` : ""}${r.regularises?.length ? ` · remis en service : ${r.regularises.join(", ")}` : ""}`);
      charger();
    } catch (e) { onToast?.(e.message || "Annonce impossible", "err"); } finally { setEnvoi(false); }
  };
  const choisir = (v, travail) => setRep((y) => ({ ...y, [v.cle]: travail ? { travail: true, motif: "" } : { travail: false, motif: y[v.cle]?.travail === false ? y[v.cle].motif : (v.immobilise ? "Panne" : "") } }));
  const tous = () => setRep(Object.fromEntries(a.vehicules.map((v) => [v.cle, v.immobilise ? { travail: false, motif: "Panne" } : { travail: true, motif: "" }])));

  return (
    <div className={`rounded-2xl border-2 p-3 space-y-2.5 ${fait ? "border-emerald-200 bg-emerald-50/60" : "border-ls-orange-300 bg-ls-orange-50/50"}`}>
      <div className="flex items-start gap-2.5">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${fait ? "bg-emerald-600 text-white" : "bg-ls-orange-500 text-white"}`}>{fait ? <CircleCheck className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-black text-[#0B1E45]">Camions de {site} aujourd'hui</div>
          {fait ? (
            <p className="text-xs text-emerald-900">Annoncés par <b>{a.annonce.par?.nom || "?"}</b> à {heure(a.annonce.at)} : {a.annonce.resume?.travail ?? 0} au travail, {a.annonce.resume?.arret ?? 0} à l'arrêt.
              {!ouvert && <> <button type="button" onClick={() => setOuvert(true)} className="underline font-bold">Voir ou corriger</button></>}</p>
          ) : (
            <p className="text-xs text-slate-700">{a.role?.role === "responsable" ? "Responsable des opérations" : "Superviseur"} : avant de valider votre pointage, dites pour chaque camion et engin s'il travaille aujourd'hui, et confirmez les camions en panne. Un camion annoncé en panne ne peut pas être pointé « avec camion » par un chauffeur. Ce soir, vous confirmerez ce que vous avez annoncé.</p>
          )}
        </div>
      </div>
      {ouvert && (
        <>
          <div className="flex justify-end"><button type="button" onClick={tous} className="text-[11.5px] font-bold text-ls-blue-700 underline">Tous au travail (sauf immobilisés)</button></div>
          <ul className="space-y-2">
            {a.vehicules.map((v) => {
              const r = rep[v.cle];
              const I = v.type === "engin" ? Construction : Truck;
              return (
                <li key={v.cle} className={`rounded-xl border border-slate-200 border-l-4 bg-white p-2.5 space-y-2 ${!r ? "border-l-slate-300" : r.travail ? "border-l-emerald-500" : "border-l-red-500"}`}>
                  <div className="flex items-start gap-2">
                    <I className="w-5 h-5 text-ls-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <b className="font-mono text-[14px] text-[#0B1E45]">{v.plaque}</b>
                      {v.chauffeurs.length > 0 && <span className="block text-[11.5px] text-slate-600 mot-entier">{v.chauffeurs.join(", ")}</span>}
                      {v.immobilise && <span className="block text-[11.5px] font-semibold text-amber-800 mot-entier"><Wrench className="inline w-3.5 h-3.5 mr-1" />Maintenance : {v.motifMaintenance}</span>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => choisir(v, true)} className={`min-h-[40px] rounded-xl border-2 text-[12px] font-bold flex items-center justify-center gap-1 ${r?.travail === true ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}><Check className="w-4 h-4" />{v.immobilise ? "Réparé, au travail" : "Au travail"}</button>
                    <button type="button" onClick={() => choisir(v, false)} className={`min-h-[40px] rounded-xl border-2 text-[12px] font-bold flex items-center justify-center gap-1 ${r?.travail === false ? "bg-red-600 border-red-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}><X className="w-4 h-4" />{v.immobilise ? "Toujours en panne" : "Ne travaille pas"}</button>
                  </div>
                  {r?.travail === true && v.immobilise && <p className="text-[11px] font-bold text-emerald-800">Le camion sera remis en service et la Maintenance prévenue.</p>}
                  {r?.travail === false && r.motif === "Panne" && !v.immobilise && <p className="text-[11px] font-bold text-red-700">Une panne sera ouverte dans la Maintenance : le chauffeur ne pourra pas pointer « avec camion » dessus.</p>}
                  {r?.travail === false && (
                    <div className="space-y-1.5">
                      <Select value={MOTIFS_NON_TRAVAIL.includes(r.motif) ? r.motif : r.motif ? AUTRE_MOTIF_CLOTURE : ""} onChange={(e) => setRep((y) => ({ ...y, [v.cle]: { travail: false, motif: e.target.value } }))} aria-label="Pourquoi il ne travaille pas" className={classeChamp}>
                        <option value="">— Pourquoi ? —</option>
                        {MOTIFS_NON_TRAVAIL.map((m) => <option key={m} value={m}>{m}</option>)}
                      </Select>
                      {(r.motif === AUTRE_MOTIF_CLOTURE || (r.motif && !MOTIFS_NON_TRAVAIL.includes(r.motif))) && (
                        <input value={r.precision ?? ""} onChange={(e) => setRep((y) => ({ ...y, [v.cle]: { travail: false, motif: AUTRE_MOTIF_CLOTURE, precision: e.target.value } }))} placeholder="Précisez" className={classeChamp} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={envoyer} disabled={envoi} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} {fait ? "Enregistrer la correction" : `Enregistrer les camions (${a.vehicules.length - manquants.length}/${a.vehicules.length})`}
          </button>
        </>
      )}
    </div>
  );
}
