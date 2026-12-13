// Entrées sur site : encadré affiché quand une personne n'a pas d'entrée sur le site choisi au pointage.
// Circuit du 13/12/2026 : un superviseur (ou le coordinateur, la RH, la Direction) fait l'entrée tout de suite, le
// coordinateur puis la RH la valident ; les autres envoient la demande aux superviseurs du site et au coordinateur.
import React, { useEffect, useState } from "react";
import { DoorOpen, Send, Check, Loader2 } from "lucide-react";
import { appeler, messageErreur, suivreSession } from "../session";
import { suivreConfigOps } from "../operations/operations-service";
import { suivreConfigPlanning } from "./planning-service";
import { peutFaireEntree } from "../../functions/shared/planning/circuit-entrees.js";

export default function DemandeEntree({ refus, origine = "pointage", onToast }) {
  const [session, setSession] = useState(null);
  useEffect(() => suivreSession(setSession), []);
  const [etat, setEtat] = useState("");
  const [cfgOps, setCfgOps] = useState(null);
  const [cfgPlanning, setCfgPlanning] = useState(null);
  useEffect(() => suivreConfigOps(setCfgOps), []);
  useEffect(() => suivreConfigPlanning(setCfgPlanning), []);
  useEffect(() => { setEtat(""); }, [refus?.nom, refus?.site]);
  if (!refus) return null;
  const peutFaire = !!session && !!cfgOps && peutFaireEntree(session, { cfgOps, cfgPlanning, site: refus.site });
  const faire = async () => {
    setEtat("envoi");
    try {
      const r = await appeler("faireEntreeSite", { nom: refus.nom, site: refus.site, note: `Faite depuis le ${origine}` });
      setEtat("faite");
      onToast?.(r?.statut === "validee" ? `✅ ${refus.nom} entré(e) sur ${refus.site}` : `✅ Entrée faite sur ${refus.site} : vous pouvez enregistrer. Le coordinateur puis la RH la valideront.`);
    } catch (e) { setEtat(""); onToast?.(messageErreur(e), "err"); }
  };
  const demander = async () => {
    setEtat("envoi");
    try {
      const r = await appeler("demanderEntreeRH", { nom: refus.nom, site: refus.site, origine });
      setEtat("envoyee");
      onToast?.(r?.dejaEntre ? "L'entrée vient d'être faite : vous pouvez enregistrer." : r?.deja ? "Demande déjà envoyée aux superviseurs du site." : "Demande envoyée aux superviseurs du site ; le coordinateur est prévenu.");
    } catch (e) { setEtat(""); onToast?.(messageErreur(e), "err"); }
  };
  return (
    <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 space-y-2">
      <div className="flex items-start gap-2.5">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-red-500 text-white flex items-center justify-center shrink-0"><DoorOpen className="w-5 h-5" /></span>
        <div className="text-sm text-red-900">
          <b className="block">Pas d'entrée sur {refus.site}</b>
          {refus.actuel ? `${refus.nom} est entré(e) sur ${refus.actuel}.` : `${refus.nom} n'est entré(e) sur aucun site.`}{" "}
          {peutFaire ? "Faites son entrée sur ce site : elle compte tout de suite, le coordinateur puis la RH la valideront." : "Un superviseur du site doit d'abord faire son entrée : envoyez-lui la demande."}
        </div>
      </div>
      {etat === "faite" || etat === "envoyee" ? (
        <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center gap-1.5"><Check className="w-4 h-4 shrink-0" />
          {etat === "faite" ? "Entrée faite : vous pouvez enregistrer le pointage." : "Demande envoyée aux superviseurs du site, le coordinateur est prévenu."}
        </p>
      ) : (
        <button type="button" disabled={etat === "envoi"} onClick={peutFaire ? faire : demander}
          className={`w-full py-3 rounded-xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2 bg-gradient-to-r ${peutFaire ? "from-ls-orange-500 to-ls-orange-600" : "from-ls-blue-700 to-ls-blue-500"}`}>
          {etat === "envoi" ? <Loader2 className="w-4 h-4 animate-spin" /> : peutFaire ? <DoorOpen className="w-4 h-4" /> : <Send className="w-4 h-4" />}
          {peutFaire ? `Faire l'entrée sur ${refus.site}` : "Demander l'entrée"}
        </button>
      )}
    </div>
  );
}
