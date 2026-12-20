// ÉPI manquants signalés par les chauffeurs et opérateurs depuis leur espace (v400, Mme SOULAMA, 12/12/2026)
import React, { useEffect, useState } from "react";
import { HardHat, Check } from "lucide-react";
import { Carte } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import { demanderTexte } from "../Dialogues";

const quand = (ms) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function SignalementsEpi({ onToast }) {
  const [liste, setListe] = useState(null);
  const charger = () => appeler("listerSignalementsHse", {}).then((r) => setListe(r.signalements || [])).catch(() => setListe([]));
  useEffect(() => { charger(); }, []);
  const ouverts = (liste || []).filter((s) => s.statut === "ouvert");
  if (!ouverts.length) return null;
  const traiter = async (s) => {
    const note = await demanderTexte(`ÉPI pour ${s.par?.nom} : qu'avez-vous fait ?`, { titre: "Demande d'ÉPI traitée", ok: "Marquer traitée", min: 0, placeholder: "Ex. remis le casque ce matin (facultatif)" });
    if (note === null) return;
    try { await appeler("traiterSignalementHse", { id: s.id, note }); onToast("✅ Demande traitée, la personne est prévenue"); charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  return (
    <Carte titre={`ÉPI manquants signalés (${ouverts.length})`} Icone={HardHat}>
      <ul className="space-y-2">
        {ouverts.map((s) => (
          <li key={s.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-3 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <span className="font-black text-sm text-[#0B1E45] mot-entier">{s.par?.nom}{s.origine === "pointage" && <span className="ml-1.5 text-[10px] font-bold text-amber-800 bg-amber-100 rounded-full px-1.5 py-0.5">au pointage</span>}</span>
              <span className="text-[11px] text-slate-500 shrink-0">{quand(s.at)}</span>
            </div>
            <p className="text-sm text-amber-900"><b>{s.articles.join(", ")}</b>{s.taille ? ` · taille ${s.taille}` : ""} · {s.site}</p>
            {s.note && <p className="text-xs text-slate-600">{s.note}</p>}
            <button onClick={() => traiter(s)} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Traité</button>
          </li>
        ))}
      </ul>
    </Carte>
  );
}
