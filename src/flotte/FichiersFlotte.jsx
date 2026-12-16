// =============================================================
// « Fichiers de la flotte » (Mme SOULAMA, 16/12/2026) : tous les documents de tous les engins dans une seule liste
// (dépôts de la Flotte, saisies « document » de la Maintenance, cartes grises du Drive). Commande fichiersDeLaFlotte.
// Toucher une ligne ouvre le document ; « Dossier de l'engin » ouvre l'engin.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { FileText, ExternalLink, Truck, Inbox } from "lucide-react";
import Select from "../Select";
import { BoutonRetour, ChargementZone, EnTetePage } from "../habillage";
import { Recherche } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { correspondRecherche } from "../../functions/shared/caisse/index.js";
import { DOSSIERS_DOCUMENTS } from "../../functions/shared/flotte/documents.js";

const dateCourte = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const SOURCES = { flotte: "Déposé dans la Flotte", saisie: "Saisie Maintenance", drive: "Drive" };
const PAR_PAGE = 50;

export default function FichiersFlotte({ onRetour, onEngin }) {
  const [fichiers, setFichiers] = useState(null);
  const [erreur, setErreur] = useState("");
  const [q, setQ] = useState("");
  const [dossier, setDossier] = useState("");
  const [n, setN] = useState(PAR_PAGE);
  useEffect(() => { appeler("fichiersDeLaFlotte", {}).then((r) => setFichiers(r.fichiers || [])).catch((e) => setErreur(messageErreur(e))); }, []);
  const liste = useMemo(() => (fichiers || []).filter((f) => (!dossier || f.dossier === dossier)
    && (!q.trim() || correspondRecherche([f.engin, f.titre, f.dossierLabel, f.par, f.note].join(" "), q))), [fichiers, q, dossier]);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Flotte</BoutonRetour>
      <EnTetePage Icone={FileText} titre="Fichiers de la flotte" sousTitre="Tous les documents de tous les engins : cartes grises, factures, assurances, visites techniques…" />
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_240px] gap-2">
        <Recherche value={q} onChange={(v) => { setQ(v); setN(PAR_PAGE); }} placeholder="Immatriculation, titre, déposé par…" />
        <Select value={dossier} onChange={(e) => { setDossier(e.target.value); setN(PAR_PAGE); }} aria-label="Dossier" icone={FileText}>
          <option value="">Tous les dossiers</option>
          {DOSSIERS_DOCUMENTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </Select>
      </div>
      {erreur && <p className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800">{erreur}</p>}
      {!fichiers && !erreur && <ChargementZone texte="Lecture des documents…" />}
      {fichiers && <p className="text-xs font-bold text-[#0B1E45]">{liste.length} document{liste.length > 1 ? "s" : ""}</p>}
      {fichiers && !liste.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />Aucun document trouvé.</div>}
      <div className="space-y-2">
        {liste.slice(0, n).map((f) => {
          const expire = f.echeance && f.echeance < aujourdhui;
          return (
            <div key={f.id} className={`rounded-2xl bg-white border shadow-sm px-3 py-2.5 flex items-start gap-3 ${expire ? "border-red-200" : "border-slate-200"}`}>
              <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><FileText className="w-5 h-5" /></span>
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-[#0B1E45] mot-entier">{f.titre}</span>
                <span className="block text-[12.5px] text-slate-600 mot-entier">
                  <b className="font-mono">{f.engin || "Engin non précisé"}</b> · {f.dossierLabel}
                  {f.date ? ` · du ${dateCourte(f.date)}` : ""}{f.echeance ? ` · échéance ${dateCourte(f.echeance)}` : ""}
                </span>
                <span className="block text-[11.5px] text-slate-500 mot-entier">{SOURCES[f.source]}{f.par ? ` · ${f.par}` : ""}{f.note ? ` · ${f.note}` : ""}</span>
                {expire && <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[11px] font-bold">Échéance dépassée</span>}
              </span>
              <span className="flex flex-col gap-1.5 shrink-0">
                {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" />Ouvrir</a>}
                {f.engin && f.source !== "drive" && onEngin && <button onClick={() => onEngin(f.engin)} className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[#0B1E45] text-xs font-bold flex items-center gap-1"><Truck className="w-3.5 h-3.5" />Engin</button>}
              </span>
            </div>
          );
        })}
      </div>
      {liste.length > n && <button onClick={() => setN(n + PAR_PAGE)} className="w-full py-3 rounded-2xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45]">Afficher {Math.min(PAR_PAGE, liste.length - n)} de plus</button>}
    </div>
  );
}
