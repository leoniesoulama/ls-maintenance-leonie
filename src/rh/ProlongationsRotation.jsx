import React, { useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarPlus, XCircle, Truck } from "lucide-react";
import Select from "../Select";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { ChargementZone } from "../habillage";
import { appeler, messageErreur } from "../session";
import { demanderTexte } from "../Dialogues";

// =============================================================
// Prolongation de la rotation (Mme SOULAMA, 18/12/2026) : « permettre à Fatima de prolonger un chauffeur qui doit
// descendre ; quand elle fait la modification, il continue à percevoir les rations ». Liste des chauffeurs en fin de
// rotation, prolongations en cours, bouton « Prolonger ». Droits contrôlés par le serveur (RH nommée, habilités RH,
// Direction, support). Logique : functions/shared/pointage/rotation.js ; commandes : functions/rotations.js.
// =============================================================
const fr = (d) => String(d || "").split("-").reverse().join("/");
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export default function ProlongationsRotation({ onToast, personnes = [] }) {
  const [d, setD] = useState(null);
  const [fen, setFen] = useState(null);
  const charger = () => appeler("rotationsAProlonger", {}).then(setD).catch((e) => { onToast?.(messageErreur(e), "err"); setD({ liste: [], prolongations: [], erreur: true }); });
  useEffect(() => { charger(); }, []);
  const annuler = async (p) => {
    const motif = await demanderTexte(`Annuler la prolongation de ${p.nom} ? La fin de rotation s’appliquera de nouveau.`, { titre: "Annuler la prolongation", ok: "Annuler la prolongation", min: 4, placeholder: "Motif" });
    if (!motif) return;
    try { await appeler("annulerProlongation", { nom: p.nom, motif }); onToast?.("Prolongation annulée."); charger(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  const enCours = new Set((d?.prolongations || []).map((p) => p.cle));
  return (
    <Carte titre="Prolonger une rotation" Icone={CalendarClock} classe="bg-amber-100 text-amber-700">
      <div className="space-y-3">
        <p className="text-xs text-slate-600">Un chauffeur qui devait descendre reste sur le site : prolongez sa rotation jusqu’à une date. Jusqu’à cette date, ses rations continuent et il n’est plus signalé en fin de rotation.</p>
        {!d ? <ChargementZone texte="Lecture des rotations…" /> : (<>
          {d.peutProlonger && (
            <button onClick={() => setFen({ nom: "", site: "" })} className="w-full py-3 rounded-2xl text-white font-bold bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-600 flex items-center justify-center gap-2">
              <CalendarPlus className="w-5 h-5" /> Prolonger la rotation d’un chauffeur
            </button>
          )}
          {(d.prolongations || []).length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#0B1E45]">Prolongations en cours</p>
              {d.prolongations.map((p) => (
                <div key={p.cle} className="rounded-2xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-[#0B1E45] mot-entier">{p.nom}</p>
                    <p className="text-xs text-slate-700">{p.site ? `${p.site} · ` : ""}jusqu’au <b>{fr(p.jusquau)}</b></p>
                    <p className="text-[11px] text-slate-500 mot-entier">{p.motif} — {p.par?.nom}</p>
                  </div>
                  {d.peutProlonger && <div className="flex flex-col gap-1 shrink-0">
                    <button onClick={() => setFen({ nom: p.nom, site: p.site, jusquau: p.jusquau, motif: p.motif })} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-amber-300 text-amber-800">Modifier</button>
                    <button onClick={() => annuler(p)} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-red-200 text-red-700 flex items-center gap-1"><XCircle className="w-3.5 h-3.5" />Annuler</button>
                  </div>}
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#0B1E45]">Chauffeurs en fin de rotation</p>
            {(d.liste || []).length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2"><Truck className="w-4 h-4" />Aucun chauffeur en fin de rotation aujourd’hui.</div>
            ) : d.liste.map((x) => (
              <div key={x.cle} className={`rounded-2xl border p-3 flex items-center gap-2 ${x.depasse ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-[#0B1E45] mot-entier">{x.nom}</p>
                  <p className="text-xs text-slate-600">{x.site} · {x.jours} jours sur {x.max}{x.depasse ? " · rotation dépassée" : ""}</p>
                  {x.prolongation && <p className="text-[11px] font-bold text-amber-700">Prolongée jusqu’au {fr(x.prolongation.jusquau)}</p>}
                </div>
                {d.peutProlonger && !enCours.has(x.cle) && <button onClick={() => setFen({ nom: x.nom, site: x.site })} className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-amber-500 to-amber-400 shrink-0">Prolonger</button>}
              </div>
            ))}
          </div>
        </>)}
      </div>
      {fen && <FenetreProlonger init={fen} aujourdhui={d?.aujourdhui} max={d?.max || 21} personnes={personnes}
        onClose={() => setFen(null)} onFait={() => { setFen(null); charger(); }} onToast={onToast} />}
    </Carte>
  );
}

function FenetreProlonger({ init, aujourdhui, max, personnes, onClose, onFait, onToast }) {
  const [nom, setNom] = useState(init.nom || "");
  const [jusquau, setJusquau] = useState(init.jusquau || "");
  const [motif, setMotif] = useState(init.motif || "");
  const [envoi, setEnvoi] = useState(false);
  const noms = useMemo(() => [...new Set(personnes.filter(Boolean))].sort(), [personnes]);
  const valider = async () => {
    setEnvoi(true);
    try {
      await appeler("prolongerRotation", { nom, jusquau, motif, site: init.site || "" });
      onToast?.(`Rotation de ${nom} prolongée jusqu’au ${fr(jusquau)}.`);
      onFait();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const pret = nom && jusquau && motif.trim().length >= 4;
  return (
    <Fenetre titre="Prolonger la rotation" Icone={CalendarPlus} onClose={onClose} sous={init.site ? `Site : ${init.site}` : undefined}>
      <div className="space-y-3">
        <Champ label="Chauffeur" requis>
          {init.nom ? <p className="font-bold text-[#0B1E45]">{init.nom}</p> : (
            <Select value={nom} onChange={(e) => setNom(e.target.value)} recherche aria-label="Chauffeur">
              <option value="">— Choisir —</option>
              {noms.map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          )}
        </Champ>
        <Champ label="Reste sur le site jusqu’au" requis>
          <input type="date" className={classeChamp} value={jusquau} min={aujourdhui} max={aujourdhui ? decaler(aujourdhui, max) : undefined} onChange={(e) => setJusquau(e.target.value)} />
        </Champ>
        <Champ label="Motif" requis>
          <textarea className={classeChamp} rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : transport annulé, reste pour finir le chantier" />
        </Champ>
        <p className="text-xs text-slate-600">Ses rations continuent jusqu’à cette date (au plus {max} jours). Le chauffeur, les superviseurs du site et la Direction sont prévenus.</p>
        <button disabled={!pret || envoi} onClick={valider} className="w-full py-3 rounded-2xl text-white font-bold bg-gradient-to-r from-amber-500 to-amber-400 disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? "Enregistrement…" : "Prolonger"}
        </button>
      </div>
    </Fenetre>
  );
}
