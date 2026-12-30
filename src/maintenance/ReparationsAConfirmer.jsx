// =====================================================================
// RÉPARATIONS À CONFIRMER (Mme SOULAMA, 30/12/2026) : une fois la panne fermée par la Maintenance, le chauffeur confirme si
// le camion est bien réparé (oui ou non) — pas de ration tant qu'il n'a pas répondu ; le superviseur du site aussi, sous
// 72 heures, sinon sa ration est bloquée ; M. ANKRA (HSE) confirme aussi à Tongon et Fonondara.
// Serveur : functions/reparations.js (mesReparationsAConfirmer, repondreReparation).
// =====================================================================
import React, { useEffect, useState } from "react";
import { Wrench, Truck, CheckCircle2, XCircle, RefreshCw, Loader2, Inbox, Clock, ShieldCheck, UserCheck, User } from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, BoutonRetour } from "../habillage";
import { classeChamp } from "../caisse/ui";
import { appeler, messageErreur } from "../session";

const dateHeure = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); };
const ROLES = {
  chauffeur: { titre: "Vous êtes le chauffeur", Icone: User, classe: "bg-ls-blue-50 text-ls-blue-800 border-ls-blue-200", aide: "Tant que vous n'avez pas répondu, votre ration ne peut pas être demandée." },
  superviseur: { titre: "Vous êtes le superviseur du site", Icone: UserCheck, classe: "bg-violet-50 text-violet-800 border-violet-200", aide: null },
  hse: { titre: "Vous êtes le HSE", Icone: ShieldCheck, classe: "bg-emerald-50 text-emerald-800 border-emerald-200", aide: "Vous confirmez les réparations de Tongon et de Fonondara." },
};
const etat = (x) => (!x ? "en attente" : x.reponse === "oui" ? `oui (${x.nom})` : `non (${x.nom})`);

function CarteReparation({ r, onFait, onToast }) {
  const [role, setRole] = useState(r.roles[0]);
  const [non, setNon] = useState(false);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const R = ROLES[role] || ROLES.chauffeur;
  const repondre = async (reponse) => {
    setEnvoi(true);
    try {
      const res = await appeler("repondreReparation", { id: r.id, role, reponse, motif });
      onToast(reponse === "oui" ? `✅ ${r.immat} : réparation confirmée.` : `❌ ${r.immat} : vous avez dit non, la Maintenance est prévenue.`);
      onFait(r.id, res);
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  const aide = role === "superviseur"
    ? (r.bloquant ? (r.heuresRestantes > 0 ? `Il vous reste ${r.heuresRestantes} h pour répondre ; ensuite votre ration est bloquée.` : "Le délai de 72 h est dépassé : votre ration est bloquée jusqu'à votre réponse.") : null)
    : R.aide;
  return (
    <li className="rounded-3xl border border-slate-200 bg-white shadow-sm p-3.5 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <b className="font-mono text-[15px] text-[#0B1E45]">{r.immat}</b>
            {r.numero && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{r.numero}</span>}
          </div>
          <div className="text-[12px] text-slate-500 mot-entier">{r.site || "Site ?"} · déclaré réparé le {dateHeure(r.at)} par {r.par || "?"}</div>
          {r.panne && <div className="text-sm text-slate-800 mt-1 mot-entier"><b>Panne : </b>{r.panne}</div>}
          {r.note && <div className="text-sm text-slate-700 mot-entier"><b>Travaux : </b>{r.note}</div>}
          {r.reparateurs?.length > 0 && <div className="text-[12px] text-slate-600 mot-entier"><b>Réparé par : </b>{r.reparateurs.join(", ")}</div>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">Chauffeur : {etat(r.chauffeur)}</span>
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">Superviseur : {etat(r.superviseur)}</span>
        {r.hseDemande && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">HSE : {etat(r.hse)}</span>}
      </div>
      {r.roles.length > 1 && (
        <div className="flex gap-1.5">
          {r.roles.map((k) => (
            <button key={k} type="button" onClick={() => setRole(k)} className={`px-3 py-1.5 rounded-full text-[12px] font-bold border ${role === k ? "bg-ls-blue-700 text-white border-ls-blue-700" : "bg-white text-slate-700 border-slate-200"}`}>{ROLES[k]?.titre.replace("Vous êtes ", "")}</button>
          ))}
        </div>
      )}
      <div className={`rounded-2xl border p-2.5 text-[12.5px] flex items-start gap-2 ${R.classe}`}>
        <R.Icone className="w-4 h-4 shrink-0 mt-0.5" />
        <span><b>{R.titre}.</b> Le camion est-il bien réparé ?{aide ? <> {aide}</> : null}</span>
      </div>
      {role === "superviseur" && r.bloquant && r.heuresRestantes > 0 && (
        <div className="text-[12px] font-bold text-violet-700 flex items-center gap-1.5"><Clock className="w-4 h-4" />Plus que {r.heuresRestantes} h</div>
      )}
      {!non ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={envoi} onClick={() => repondre("oui")}
            className="py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Oui, réparé
          </button>
          <button type="button" disabled={envoi} onClick={() => setNon(true)}
            className="py-3 rounded-2xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            <XCircle className="w-4 h-4" />Non, pas réparé
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block text-[12.5px] font-bold text-[#0B1E45]">Qu'est-ce qui ne va pas ?
            <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} maxLength={250} className={`${classeChamp} mt-1`} placeholder="Ex. le feu arrière ne marche toujours pas" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setNon(false); setMotif(""); }} className="py-3 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-sm">Annuler</button>
            <button type="button" disabled={envoi || motif.trim().length < 3} onClick={() => repondre("non")}
              className="py-3 rounded-2xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
              {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}Envoyer « non »
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function ReparationsAConfirmer({ session, onMenu, onToast, onRetour = null, libelleRetour = "Retour" }) {
  const [donnees, setDonnees] = useState(null);
  const [faits, setFaits] = useState([]);
  const charger = () => {
    setDonnees(null);
    appeler("mesReparationsAConfirmer", {}).then(setDonnees).catch((er) => setDonnees({ reparations: [], erreur: messageErreur(er) }));
  };
  useEffect(charger, []);
  const liste = (donnees?.reparations || []).filter((r) => !faits.includes(r.id));
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule nom="Réparations à confirmer" session={session} onMenu={onMenu} cle="maintenance" />
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        {onRetour && <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>}
        <EnTetePage Icone={Wrench} titre="Le camion est-il bien réparé ?" description="La Maintenance a fermé ces pannes. Répondez oui ou non : le chauffeur n'a pas de ration tant qu'il n'a pas répondu ; le superviseur du site a 72 heures."
          action={<button onClick={charger} className="bg-white border border-slate-200 text-slate-700 font-bold text-sm inline-flex items-center gap-1.5"><RefreshCw className="w-4 h-4" />Actualiser</button>} />
        {donnees === null ? <ChargementZone texte="Recherche des réparations…" />
          : donnees.erreur ? <p className="rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm p-3">{donnees.erreur}</p>
          : !liste.length ? (
            <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Inbox className="w-8 h-8 text-slate-300" />{faits.length ? "Merci : vous avez répondu à tout." : "Aucune réparation à confirmer pour vous."}
            </div>
          ) : (
            <>
              <p className="text-[12.5px] font-bold text-slate-600">{liste.length} réparation{liste.length > 1 ? "s" : ""} à confirmer</p>
              <ul className="space-y-3">{liste.map((r) => <CarteReparation key={r.id} r={r} onToast={onToast} onFait={(id) => setFaits((f) => [...f, id])} />)}</ul>
            </>
          )}
      </div>
    </div>
  );
}

