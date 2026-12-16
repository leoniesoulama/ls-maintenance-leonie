// =============================================================
// Pièces d'identité réclamées au pointage (Mme SOULAMA, 16/12/2026) : à partir du 17/12/2026, la personne dont le
// dossier RH n'a pas sa CNI ou son permis de conduire en dépose la photo du recto et du verso, lisible, au moment du
// pointage. Rappel jusqu'au 21/12 ; à partir du 22/12/2026 le pointage est bloqué tant que la pièce manque, et débloqué
// dès le dépôt (la RH vérifie ensuite). Serveur : commandes piecesPointage et deposerPiecePointage (functions/pointage.js).
// =============================================================
import React, { useEffect, useRef, useState } from "react";
import { Contact, Camera, CheckCircle2, Loader2, Lock, AlertTriangle, Send } from "lucide-react";
import { appeler } from "../session";
import { envoyerFichierDossier } from "../rh/rh-service";
import { confirmer } from "../Dialogues";

function Face({ libelle, fichier, onChoix }) {
  const ref = useRef(null);
  const [apercu, setApercu] = useState(null);
  useEffect(() => {
    if (!fichier) { setApercu(null); return undefined; }
    const url = URL.createObjectURL(fichier);
    setApercu(url);
    return () => URL.revokeObjectURL(url);
  }, [fichier]);
  return (
    <button type="button" onClick={() => ref.current?.click()}
      className={`flex-1 min-w-0 h-28 rounded-xl border-2 ${fichier ? "border-emerald-400 bg-emerald-50" : "border-dashed border-slate-300 bg-white"} flex flex-col items-center justify-center gap-1 overflow-hidden relative`}>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onChoix(f); e.target.value = ""; }} />
      {apercu ? <img src={apercu} alt={libelle} className="absolute inset-0 w-full h-full object-cover" /> : <Camera className="w-7 h-7 text-slate-400" />}
      <span className={`relative z-10 px-2 py-0.5 rounded-full text-xs font-black ${fichier ? "bg-emerald-600 text-white" : "text-slate-600"}`}>{fichier ? `✓ ${libelle}` : libelle}</span>
    </button>
  );
}

function Piece({ m, etat, cle, onDepose, onToast }) {
  const [recto, setRecto] = useState(null);
  const [verso, setVerso] = useState(null);
  const [envoi, setEnvoi] = useState("");
  const envoyer = async () => {
    setEnvoi("Envoi des photos…");
    try {
      const r = await envoyerFichierDossier(recto, etat.matricule);
      const v = await envoyerFichierDossier(verso, etat.matricule);
      setEnvoi("Enregistrement…");
      await appeler("deposerPiecePointage", { cle, type: m.type, recto: r, verso: v });
      onToast?.(`${m.libelle} déposée : la RH va la vérifier`);
      onDepose();
    } catch (e) { onToast?.(e.message || "Envoi impossible", "err"); }
    setEnvoi("");
  };
  const sansPermis = async () => {
    if (!(await confirmer("Vous déclarez ne pas avoir de permis de conduire. La RH sera informée.", { titre: "Pas de permis", ok: "Je confirme" }))) return;
    setEnvoi("Enregistrement…");
    try {
      await appeler("deposerPiecePointage", { cle, type: "permis", sansPermis: true });
      onToast?.("C'est noté : pas de permis de conduire");
      onDepose();
    } catch (e) { onToast?.(e.message || "Enregistrement impossible", "err"); }
    setEnvoi("");
  };
  return (
    <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-2">
      <p className="text-sm font-black text-slate-900 flex items-center gap-2"><Contact className="w-4 h-4 text-ls-blue-600 shrink-0" />{m.libelle}</p>
      <div className="flex gap-2">
        <Face libelle="Recto" fichier={recto} onChoix={setRecto} />
        <Face libelle="Verso" fichier={verso} onChoix={setVerso} />
      </div>
      <button type="button" onClick={envoyer} disabled={!recto || !verso || !!envoi}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black shadow-md flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{envoi || (!recto || !verso ? "Prenez le recto et le verso" : "Envoyer à la RH")}
      </button>
      {m.type === "permis" && etat.peutSansPermis && (
        <button type="button" onClick={sansPermis} disabled={!!envoi} className="w-full py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold text-slate-600">Je n'ai pas de permis de conduire</button>
      )}
    </div>
  );
}

/** Carte affichée en tête du pointage ; `onEtat(ok)` : false tant que le pointage est bloqué (à partir du 22/12/2026) */
export default function PiecesIdentite({ cle = "", onEtat, onToast }) {
  const [etat, setEtat] = useState(undefined);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let vivant = true;
    appeler("piecesPointage", cle ? { cle } : {})
      .then((r) => vivant && setEtat(r.etat || null))
      .catch(() => vivant && setEtat(null)); // hors connexion ou erreur : jamais bloquant ici (le serveur contrôle)
    return () => { vivant = false; };
  }, [cle, tour]);
  useEffect(() => { onEtat?.(!etat?.bloque); }, [etat]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!etat) return null;
  return (
    <div className={`rounded-2xl border-2 p-3 space-y-2.5 ${etat.bloque ? "border-red-300 bg-red-50" : "border-amber-300 bg-amber-50"}`}>
      <div className="flex items-start gap-2.5">
        <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${etat.bloque ? "bg-red-600" : "bg-amber-500"}`}>
          {etat.bloque ? <Lock className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
        </span>
        <div className="min-w-0 text-sm">
          <p className={`font-black ${etat.bloque ? "text-red-900" : "text-amber-950"}`}>
            {etat.bloque ? "Pointage bloqué : pièces manquantes" : `Pièces à déposer : encore ${etat.joursRestants} jour${etat.joursRestants > 1 ? "s" : ""}`}
          </p>
          <p className={etat.bloque ? "text-red-800" : "text-amber-900"}>{etat.bloque ? etat.blocage : etat.rappel}</p>
        </div>
      </div>
      {etat.manquantes.map((m) => <Piece key={m.type} m={m} etat={etat} cle={cle} onToast={onToast} onDepose={() => setTour((n) => n + 1)} />)}
      {!etat.bloque && <p className="text-xs text-amber-900 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 shrink-0" />Vous pouvez quand même pointer aujourd'hui.</p>}
    </div>
  );
}
