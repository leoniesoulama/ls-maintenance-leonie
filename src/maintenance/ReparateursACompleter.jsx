// =====================================================================
// PANNES SANS LE NOM DU RÉPARATEUR (Mme SOULAMA, 21/12/2026) : « demander aux superviseurs concernés de corriger par
// notification ; ils devront corriger avec un menu déroulant ». Chaque personne qui a fermé une panne sans indiquer quel
// maintenancier a réparé choisit le maintenancier dans une liste ; la Maintenance, Loïc et la Direction voient tout.
// Serveur : functions/reparations.js (pannesSansReparateur, corrigerReparateurs, planificateur reparateursACompleter).
// =====================================================================
import React, { useEffect, useState } from "react";
import { Wrench, Truck, CheckCircle2, Plus, X, RefreshCw, Loader2, Inbox } from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, BoutonRetour } from "../habillage";
import { classeChamp } from "../caisse/ui";
import BoutonNouveauPrestataire from "./NouveauPrestataire";
import Select from "../Select";
import { appeler, messageErreur } from "../session";

const dateFr = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR", { timeZone: "UTC" }); };
const enPhrase = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : "");

function CartePanne({ p, maintenanciers, onFait, onToast, tout, onNouveau }) {
  const [choix, setChoix] = useState([""]);
  const [envoi, setEnvoi] = useState(false);
  const pris = choix.filter(Boolean);
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await appeler("corrigerReparateurs", { entreeId: p.id, reparateurs: pris, ...(tout ? { motif: "Réparateur indiqué (pannes à compléter)" } : {}) });
      onToast(`✅ ${String(p.camion).toUpperCase()} : réparée par ${pris.join(", ")}.`);
      onFait(p.id);
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  return (
    <li className="rounded-3xl border border-slate-200 bg-white shadow-sm p-3.5 space-y-2.5">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <b className="font-mono text-[15px] text-[#0B1E45]">{String(p.camion || "?").toUpperCase()}</b>
            {p.numero && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{p.numero}</span>}
          </div>
          <div className="text-[12px] text-slate-500">{p.site || "Site ?"} · fermée le {dateFr(p.closed_at)} par {p.ferme_par || "?"}</div>
          {p.description && <div className="text-sm text-slate-800 mt-1 mot-entier"><b>Panne : </b>{p.description}</div>}
          {p.travaux && <div className="text-sm text-slate-700 mot-entier"><b>Travaux : </b>{p.travaux}</div>}
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-[12.5px] font-black text-[#0B1E45] flex items-center gap-1.5"><Wrench className="w-4 h-4 text-ls-blue-600" />Quel maintenancier a réparé ?</div>
        {choix.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <Select value={v} onChange={(ev) => setChoix(choix.map((x, j) => (j === i ? ev.target.value : x)))} aria-label="Maintenancier" className={classeChamp}>
                <option value="">Choisir le maintenancier…</option>
                {maintenanciers.filter((m) => m.nom === v || !choix.includes(m.nom)).map((m) => <option key={m.nom} value={m.nom}>{m.nom}{m.poste ? ` — ${enPhrase(m.poste)}` : ""}</option>)}
              </Select>
            </div>
            {choix.length > 1 && <button type="button" onClick={() => setChoix(choix.filter((_, j) => j !== i))} className="p-2 rounded-xl text-red-500 hover:bg-red-50" aria-label="Retirer"><X className="w-4 h-4" /></button>}
          </div>
        ))}
        {choix.length < 4 && pris.length === choix.length && (
          <button type="button" onClick={() => setChoix([...choix, ""])} className="text-[12.5px] font-bold text-ls-blue-700 inline-flex items-center gap-1"><Plus className="w-4 h-4" />Un autre maintenancier a aussi réparé</button>
        )}
        {/* Rubrique « Autre » (28/12/2026) : un prestataire extérieur absent de la liste s'enregistre d'abord */}
        {choix.length < 4 && (
          <BoutonNouveauPrestataire onAjoute={(nom) => {
            onNouveau?.({ nom, poste: "Intervenant externe (nouveau)", site: "" });
            const vide = choix.findIndex((x) => !x);
            setChoix(vide >= 0 ? choix.map((x, j) => (j === vide ? nom : x)) : [...choix, nom]);
          }} />
        )}
      </div>
      <button type="button" onClick={enregistrer} disabled={envoi || !pris.length}
        className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Enregistrer
      </button>
    </li>
  );
}

export default function ReparateursACompleter({ session, onMenu, onToast, onRetour = null, libelleRetour = "Retour" }) {
  const [donnees, setDonnees] = useState(null);
  const [faits, setFaits] = useState([]);
  const charger = () => {
    setDonnees(null);
    appeler("pannesSansReparateur", {}).then(setDonnees).catch((er) => { setDonnees({ pannes: [], maintenanciers: [], erreur: messageErreur(er) }); });
  };
  useEffect(charger, []);
  const pannes = (donnees?.pannes || []).filter((p) => !faits.includes(p.id));
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule nom="Pannes à compléter" session={session} onMenu={onMenu} cle="maintenance" />
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        {onRetour && <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>}
        <EnTetePage Icone={Wrench} titre="Qui a réparé ces pannes ?" description="Vous avez fermé ces pannes sans indiquer quel maintenancier a réparé. Choisissez-le dans la liste, pour que son nom apparaisse dans le dossier du camion."
          action={<button onClick={charger} className="bg-white border border-slate-200 text-slate-700 font-bold text-sm inline-flex items-center gap-1.5"><RefreshCw className="w-4 h-4" />Actualiser</button>} />
        {donnees === null ? <ChargementZone texte="Recherche des pannes…" />
          : donnees.erreur ? <p className="rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm p-3">{donnees.erreur}</p>
          : !pannes.length ? (
            <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Inbox className="w-8 h-8 text-slate-300" />{faits.length ? "Merci : toutes vos pannes ont leur réparateur." : "Aucune panne à compléter."}
            </div>
          ) : (
            <>
              <p className="text-[12.5px] font-bold text-slate-600">{pannes.length} panne{pannes.length > 1 ? "s" : ""} à compléter{donnees.tout ? " (toutes les personnes)" : ""}</p>
              {!donnees.maintenanciers?.length && <p className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-3">La liste des maintenanciers n'est pas lisible : prévenez la Maintenance.</p>}
              <ul className="space-y-3">
                {pannes.map((p) => <CartePanne key={p.id} p={p} maintenanciers={donnees.maintenanciers || []} tout={donnees.tout} onToast={onToast} onFait={(id) => setFaits((f) => [...f, id])}
                  onNouveau={(m) => setDonnees((d) => ({ ...d, maintenanciers: (d.maintenanciers || []).some((x) => x.nom === m.nom) ? d.maintenanciers : [...(d.maintenanciers || []), m] }))} />)}
              </ul>
            </>
          )}
      </div>
    </div>
  );
}
