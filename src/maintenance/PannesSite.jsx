// =============================================================
// Pannes du site et « Réparé » (Mme SOULAMA, 16/12/2026) : toutes les pannes en cours du site, déclarées par les
// chauffeurs (Pointage), le journal du jour, les Opérations ou la Maintenance, et les camions vus en panne au pointage
// sans ticket. Un maintenancier touche « Réparé », dit ce qui a été fait : la panne est close, le camion redevient
// opérationnel et le chauffeur est prévenu qu'il peut reprendre le travail.
// Logique : functions/shared/maintenance/reparation.js ; serveur : functions/reparations.js (declarerRepare).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Truck, Wrench, CheckCircle2, User, Clock, FileText, Siren, Inbox, Loader2, Smartphone } from "lucide-react";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { pannesDuSite, peutDeclarerRepare } from "../../functions/shared/maintenance/reparation.js";

const jjh = (ms) => { if (!ms) return "—"; const d = new Date(ms); return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`; };

export function useImmobilisationsPointage(demo) {
  const [liste, setListe] = useState(demo !== undefined ? demo : null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (demo !== undefined) return undefined;
    let vivant = true;
    appeler("listerImmobilisations", {}).then((r) => vivant && setListe(r.liste || [])).catch(() => vivant && setListe([]));
    return () => { vivant = false; };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { liste: liste || [], relire: () => setN((x) => x + 1) };
}

function FenetreRepare({ ligne, onToast, onClose, onFait }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const chauffeurs = ligne.chauffeurs || [];
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("declarerRepare", ligne.sorte === "ticket" ? { entreeId: ligne.id, note } : { immat: ligne.immat, chauffeurs, note });
      onToast(r.autrePanne
        ? `✅ Panne fermée. ${ligne.immat} a encore une autre panne ouverte : il reste immobilisé.`
        : `✅ ${ligne.immat} réparé et de nouveau opérationnel${r.chauffeurs?.length ? ` : ${r.chauffeurs.join(", ")} prévenu(s), il(s) peu${r.chauffeurs.length > 1 ? "vent" : "t"} reprendre le travail` : ""}.`);
      onFait?.();
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={`${ligne.immat} réparé`} Icone={CheckCircle2} sous={ligne.numero || ligne.origine} onClose={onClose}>
      <div className="space-y-3">
        {ligne.description && <div className="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-sm text-red-900 mot-entier"><b>Panne : </b>{ligne.description}</div>}
        <Champ label="Ce qui a été réparé" requis Icone={Wrench} teinte="vert">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={250} className={classeChamp} placeholder="Ex. démarreur changé, essai fait sur 5 km" />
        </Champ>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[12.5px] text-emerald-900 flex gap-2">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Le camion redevient opérationnel tout de suite.{chauffeurs.length ? ` ${chauffeurs.join(", ")} ${chauffeurs.length > 1 ? "sont prévenus qu'ils peuvent" : "est prévenu qu'il peut"} reprendre le travail.` : " Le chauffeur n'est pas connu : prévenez-le de vive voix."} Les Opérations du site et la Direction sont aussi prévenues.</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || note.trim().length < 3}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Réparé
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/**
 * @param site     site affiché ("" = tous les sites)
 * @param entries  saisies de la Maintenance (au moins les pannes ouvertes)
 * @param presences Map clé matériel → { site } (camions du jour), facultatif
 */
export default function PannesSite({ site = "", entries = [], presences = null, session, cfgOps, onToast, onOuvrirEntree, immobilisations: immoDemo }) {
  const { liste: immobilisations, relire } = useImmobilisationsPointage(immoDemo);
  const [repare, setRepare] = useState(null);
  const lignes = useMemo(() => pannesDuSite({ entries, immobilisations, presences, site }), [entries, immobilisations, presences, site]);
  const peut = peutDeclarerRepare(session, cfgOps || {});
  return (
    <Carte titre={`Pannes en cours${site ? ` à ${site}` : ""} (${lignes.length})`} Icone={Siren} classe="bg-red-100 text-red-700">
      <p className="text-[11.5px] text-slate-500 -mt-1">Déclarées par les chauffeurs au pointage, le journal du jour, les Opérations ou la Maintenance.{peut ? " Touchez « Réparé » quand le camion peut repartir : le chauffeur est prévenu." : ""}</p>
      {!lignes.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />Aucune panne en cours{site ? " sur ce site" : ""}.</div>
      ) : (
        <div className="space-y-2">
          {lignes.map((l) => (
            <div key={l.id} className="rounded-2xl border border-slate-200 border-l-4 border-l-red-600 bg-white shadow-sm p-3 space-y-2">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">{l.type === "accident" ? <AlertTriangle className="w-5 h-5" /> : <Truck className="w-5 h-5" />}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="font-mono text-[#0B1E45]">{l.immat}</b>
                    {l.numero && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{l.numero}</span>}
                    {l.jours != null && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10.5px] font-bold"><Clock className="w-3 h-3" />J{l.jours}</span>}
                    {!site && l.site && <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10.5px] font-bold">{l.site}</span>}
                  </div>
                  {l.description && <div className="text-sm font-bold text-slate-900 mot-entier mt-0.5">{l.description}</div>}
                  <div className="text-[11px] text-slate-500 mt-0.5 mot-entier">{l.origine}{l.declarant ? ` · ${l.declarant}` : ""} · {jjh(l.depuis)}{l.signalements ? ` · ${l.signalements} signalement(s)` : ""}{l.sorte === "pointage" ? " · pas encore de ticket" : ""}</div>
                  {l.chauffeurs.length > 0 && <div className="text-[11px] text-slate-600 mt-0.5 inline-flex items-center gap-1"><User className="w-3 h-3" />Chauffeur : {l.chauffeurs.join(", ")}</div>}
                </div>
              </div>
              {(l.sorte === "ticket" || peut) && (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                  {l.sorte === "ticket" && onOuvrirEntree && <button onClick={() => onOuvrirEntree(l.entree)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"><FileText className="w-3.5 h-3.5" />Voir la fiche</button>}
                  {peut && <button onClick={() => setRepare(l)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-xs font-black shadow-sm"><CheckCircle2 className="w-3.5 h-3.5" />Réparé</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {repare && <FenetreRepare ligne={repare} onToast={onToast} onClose={() => setRepare(null)} onFait={relire} />}
    </Carte>
  );
}
