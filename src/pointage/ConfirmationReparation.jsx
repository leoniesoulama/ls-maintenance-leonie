// =============================================================
// Réparation à confirmer au pointage (Mme SOULAMA, 16/12/2026) : un camion déclaré « Réparé » par la Maintenance est
// confirmé par le chauffeur qui pointe dessus (obligatoire) ou par le dernier chauffeur du camion (facultatif).
// « Non » : la Direction, le responsable de la Maintenance, le superviseur et le maintenancier sont prévenus, le camion
// repasse en panne. Serveur : functions/reparations.js (reparationsPourPointage) ; contrôle dans declarerSituation.
// =============================================================
import React, { useEffect, useState } from "react";
import { Wrench, CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { appeler } from "../session";
import { classeChamp } from "../caisse/ui";

const jj = (ms) => (ms ? new Date(ms).toLocaleDateString("fr-FR") : "");

export default function ConfirmationReparation({ vehicule = "", nom = "", situation = "", valeur = {}, onChange, onEtat }) {
  const [liste, setListe] = useState({ obligatoires: [], facultatives: [], enPanne: null, panneSignalee: null });
  useEffect(() => {
    let vivant = true;
    if (!vehicule && !nom) { setListe({ obligatoires: [], facultatives: [], enPanne: null, panneSignalee: null }); return undefined; }
    const t = setTimeout(() => {
      appeler("reparationsPourPointage", { vehicule, nom }).then((r) => vivant && setListe({ obligatoires: r.obligatoires || [], facultatives: r.facultatives || [], enPanne: r.enPanne || null, panneSignalee: r.panneSignalee || null }))
        .catch(() => vivant && setListe({ obligatoires: [], facultatives: [], enPanne: null, panneSignalee: null }));
    }, 400);
    return () => { vivant = false; clearTimeout(t); };
  }, [vehicule, nom]);
  const tous = [...liste.obligatoires.map((r) => ({ ...r, oblig: true })), ...liste.facultatives];
  const manque = tous.some((r) => {
    const x = valeur[r.id];
    if (r.oblig && !["oui", "non"].includes(x?.reponse)) return true;
    if (x?.reponse === "non" && String(x.motif || "").trim().length < 3) return true;
    return r.oblig && x?.reponse === "non" && situation === "en_fonction_camion";
  });
  // Camion à l'arrêt complet : pas de pointage « avec camion » dessus. Camion en panne (28/12/2026) : accepté, avec un
  // avertissement ; la Maintenance et la Direction sont prévenues à l'enregistrement
  const bloque = !!liste.enPanne && !!vehicule;
  useEffect(() => { onEtat?.(!manque && !bloque); }, [manque, bloque]); // eslint-disable-line react-hooks/exhaustive-deps
  if (bloque) return (
    <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 flex items-start gap-2.5 text-sm text-red-900">
      <span className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0"><Wrench className="w-5 h-5" /></span>
      <span className="font-semibold">{liste.enPanne}</span>
    </div>
  );
  const avertissement = !!liste.panneSignalee && !!vehicule && (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 flex items-start gap-2.5 text-sm text-amber-950">
      <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0"><Wrench className="w-5 h-5" /></span>
      <span className="font-semibold">{liste.panneSignalee}</span>
    </div>
  );
  if (!tous.length) return avertissement || null;
  const poser = (id, champ, val) => onChange({ ...valeur, [id]: { ...(valeur[id] || {}), [champ]: val } });
  const Bouton = ({ id, rep, Icone, libelle, classe }) => {
    const pris = valeur[id]?.reponse === rep;
    return (
      <button type="button" onClick={() => poser(id, "reponse", rep)} aria-pressed={pris}
        className={`flex-1 min-w-0 py-2.5 px-2 rounded-xl border-2 text-xs font-black inline-flex items-center justify-center gap-1.5 ${pris ? classe : "bg-white border-slate-200 text-slate-700"}`}>
        <Icone className="w-4 h-4 shrink-0" />{libelle}
      </button>
    );
  };
  return (
    <div className="space-y-2">
      {avertissement}
      {tous.map((r) => (
        <div key={r.id} className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0"><Wrench className="w-5 h-5" /></span>
            <div className="min-w-0 text-sm text-amber-950">
              <b className="font-mono">{r.immat}</b> a été déclaré réparé par {r.par}{r.at ? ` le ${jj(r.at)}` : ""}{r.note ? ` : « ${r.note} »` : ""}.
              <div className="font-black mt-0.5">{r.oblig ? "Est-il bien réparé ? (réponse obligatoire)" : "Vous étiez sur ce camion : est-il bien réparé ?"}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Bouton id={r.id} rep="oui" Icone={CheckCircle2} libelle="Oui, réparé" classe="bg-emerald-600 border-emerald-600 text-white" />
            <Bouton id={r.id} rep="non" Icone={XCircle} libelle="Non, pas réparé" classe="bg-red-600 border-red-600 text-white" />
            {!r.oblig && <Bouton id={r.id} rep="pas_vu" Icone={HelpCircle} libelle="Je ne sais pas" classe="bg-slate-600 border-slate-600 text-white" />}
          </div>
          {valeur[r.id]?.reponse === "non" && (
            <>
              <textarea value={valeur[r.id]?.motif || ""} onChange={(e) => poser(r.id, "motif", e.target.value)} rows={2} maxLength={250} className={classeChamp} placeholder="Ce qui ne va pas (ex. ne démarre toujours pas)" />
              {r.oblig && situation === "en_fonction_camion" && <p className="text-xs font-bold text-red-700">Le camion n'est pas réparé : choisissez « Sur site sans camion », motif « Camion en panne ».</p>}
              <p className="text-[11px] text-amber-900">La Direction, le responsable de la Maintenance, le superviseur et le maintenancier seront prévenus ; le camion repasse en panne.</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
