// =============================================================
// Reprise des convois de Tongon d'après le groupe WhatsApp « Site de tongon » (demande de Mme SOULAMA du 27/12/2026).
// Direction : « Voir ce qui sera repris » (aperçu, rien n'est écrit) puis « Reprendre dans l'application ».
// Commande serveur importerConvoisWhatsApp (functions/reprise-convois.js).
// =============================================================
import React, { useState } from "react";
import { MessageCircle, Download, CheckCircle2, AlertTriangle, Truck, Users } from "lucide-react";
import { CarteOps as Carte } from "./ui-ops";
import Tableau from "../Tableau";
import { Tuile } from "../hse/habillageHse";
import { commandeOps } from "./operations-service";
import { messageErreur } from "../session";
import { confirmer } from "../Dialogues";

const jj = (d) => String(d || "").split("-").reverse().join("/");

export default function RepriseWhatsApp({ onToast }) {
  const [r, setR] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [voir, setVoir] = useState("nuits");

  const lancer = async (mode) => {
    if (mode === "importer" && !(await confirmer(`Reprendre ${r?.convois || 0} nuits de convois (${r?.lignes || 0} camions) dans l'application ? Les nuits déjà saisies ne sont pas touchées.`, { titre: "Reprise des convois de Tongon", ok: "Reprendre" }))) return;
    setEnvoi(true);
    try {
      const res = await commandeOps("importerConvoisWhatsApp", { mode });
      setR(res);
      if (mode === "importer") onToast?.(`✓ ${res.ecrits} nuit(s) de convois reprises dans l'application`);
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    finally { setEnvoi(false); }
  };

  return (
    <Carte titre="Reprise des convois de Tongon (groupe WhatsApp)" Icone={MessageCircle}>
      <p className="text-sm text-slate-600">
        Les rapports du groupe « Site de tongon » (septembre à décembre 2026) : chaque nuit, les camions partis avec leur chauffeur,
        les camions restés (panne, attente) et les bons de livraison reçus ou manquants. Ils deviennent des convois « arrivés »
        marqués « repris de WhatsApp ». Un camion déjà saisi dans l'application la même nuit n'est pas repris. Aucune alerte
        n'est envoyée pour ces convois.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
        <button onClick={() => lancer("apercu")} disabled={envoi}
          className="py-3 rounded-xl font-bold text-ls-blue-700 bg-white border border-ls-blue-200 hover:bg-ls-blue-50 disabled:opacity-50">
          {envoi && !r ? "Lecture…" : "Voir ce qui sera repris"}
        </button>
        <button onClick={() => lancer("importer")} disabled={envoi || !r || !r.convois}
          className="py-3 rounded-xl font-bold text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none inline-flex items-center justify-center gap-2">
          <Download className="w-4 h-4" /> Reprendre dans l'application
        </button>
      </div>
      {r && (
        <div className="mt-4 space-y-3">
          {r.ecrit && (
            <div className="rounded-xl border-l-4 border-emerald-500 bg-emerald-50 p-3 text-sm text-emerald-900 flex gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" /> {r.ecrits} nuit(s) reprises. Elles apparaissent dans les convois, le dossier de chaque camion et les jours de chaque chauffeur.
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tuile valeur={r.convois} libelle={r.ecrit ? "Nuits restantes" : "Nuits à reprendre"} />
            <Tuile valeur={r.lignes} libelle="Camions partis" />
            <Tuile valeur={r.chauffeurs?.reconnus?.length || 0} libelle="Chauffeurs reconnus" />
            <Tuile valeur={(r.chauffeurs?.aVerifier?.length || 0) + (r.chauffeurs?.inconnus?.length || 0)} libelle="Noms hors liste" />
          </div>
          <p className="text-xs text-slate-500">Du {jj(r.du)} au {jj(r.au)} · site {r.site}. Les heures exactes ne figurent pas dans les rapports : départ noté à 20 h, arrivée à 6 h.</p>
          <div className="flex flex-wrap gap-2">
            {[["nuits", "Nuit par nuit", Truck], ["noms", "Noms à vérifier", Users], ["camions", "Camions hors registre", AlertTriangle]].map(([k, l, I]) => (
              <button key={k} onClick={() => setVoir(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 ${voir === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
                <I className="w-3.5 h-3.5" /> {l}
              </button>
            ))}
          </div>
          {voir === "nuits" && (
            <Tableau largeurMin={560} lignes={r.nuits} cle={(n) => n.date} colonnes={[
              { titre: "Nuit", rendu: (n) => <span className="font-bold mot-entier">{jj(n.date)}</span> },
              { titre: "Partis", classe: "text-right", rendu: (n) => n.partis },
              { titre: "Déjà dans l'appli", classe: "text-right", rendu: (n) => n.dejaDansAppli || "—" },
              { titre: "Restés", classe: "text-right", rendu: (n) => n.absents || "—" },
              { titre: "Sans chauffeur", classe: "text-right", rendu: (n) => n.sansChauffeur || "—" },
              { titre: "BL manquants", classe: "text-right", rendu: (n) => (n.blManquants ? <span className="text-red-600 font-bold">{n.blManquants}</span> : n.blInconnus ? <span className="text-slate-400">non précisé</span> : "0") },
              { titre: "État", rendu: (n) => (n.dejaImporte ? <span className="text-emerald-700 font-bold">Déjà repris</span> : n.aEcrire ? "À reprendre" : "Rien de nouveau") },
            ]} />
          )}
          {voir === "noms" && (
            <div className="space-y-2 text-sm">
              <p className="text-xs text-slate-500">Ces noms ne sont pas dans la liste du personnel : ils sont gardés tels qu'écrits dans le rapport (souvent des chauffeurs de sous-traitants). Pour les rattacher, corrigez la liste du personnel puis relancez la reprise.</p>
              {(r.chauffeurs?.aVerifier || []).map((x) => (
                <div key={x.nom} className="rounded-xl border border-amber-200 bg-amber-50 p-2"><b className="mot-entier">{x.nom}</b> <span className="text-xs text-amber-800">ressemble à : {x.proches.join(", ")}</span></div>
              ))}
              {(r.chauffeurs?.inconnus || []).map((x) => <div key={x} className="rounded-xl border border-slate-200 bg-white p-2 mot-entier">{x}</div>)}
              {!r.chauffeurs?.aVerifier?.length && !r.chauffeurs?.inconnus?.length && <p className="text-slate-500">Tous les chauffeurs sont reconnus.</p>}
            </div>
          )}
          {voir === "camions" && (
            <div className="space-y-2 text-sm">
              <p className="text-xs text-slate-500">Plaques absentes du registre du parc (sous-traitants ou camions à ajouter dans Flotte). Elles sont reprises telles quelles.</p>
              <div className="flex flex-wrap gap-2">{(r.horsRegistre || []).map((x) => <span key={x} className="px-2 py-1 rounded-full bg-slate-100 font-mono text-xs">{x}</span>)}</div>
            </div>
          )}
        </div>
      )}
    </Carte>
  );
}
