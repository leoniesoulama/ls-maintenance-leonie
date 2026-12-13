// Entrées et sorties de site par la RH (décision de Mme SOULAMA du 12/12/2026) — écrans du module Planning :
// demandes d'entrée envoyées par les superviseurs (RH), sortie du site d'une personne, alignement initial (Direction).
import React, { useEffect, useState } from "react";
import { DoorOpen, DoorClosed, Check, X, RefreshCw, MapPin, Users, UserPlus, AlertTriangle, Loader2, Send } from "lucide-react";
import { commandePlanning } from "./planning-service";
import { messageErreur } from "../session";
import { Carte, Fenetre, formatDateHeure } from "../caisse/ui";
import { demanderTexte, confirmer } from "../Dialogues";

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const LIB_STATUT = { faite: ["Entrée faite", "bg-emerald-100 text-emerald-800"], autre_site: ["Entrée sur un autre site", "bg-sky-100 text-sky-800"], refusee: ["Refusée", "bg-red-100 text-red-800"] };

/** Demandes d'entrée (RH) : faire l'entrée ou refuser, avec un motif */
export function DemandesEntree({ onToast }) {
  const [liste, setListe] = useState(null);
  const [envoi, setEnvoi] = useState("");
  const charger = () => commandePlanning("listerDemandesEntreeRH", {}).then(setListe).catch((e) => { setListe({ attente: [], traitees: [] }); onToast(messageErreur(e), "err"); });
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const traiter = async (d, decision) => {
    let motif = "";
    if (decision === "refuser") {
      motif = await demanderTexte(`Pourquoi refuser l'entrée de ${d.nom} sur ${d.site} ?`, { titre: "Refuser l'entrée", ok: "Refuser", min: 4, placeholder: "Motif (le demandeur et le coordinateur le verront)" });
      if (!motif) return;
    } else if (!(await confirmer(`Faire entrer ${d.nom} sur ${d.site} ?${d.actuel ? ` Il ou elle sort de ${d.actuel}.` : ""}`, { titre: "Entrée sur site", ok: "Faire l'entrée" }))) return;
    setEnvoi(d.id);
    try {
      await commandePlanning("traiterDemandeEntreeRH", { id: d.id, decision, motif });
      onToast(decision === "refuser" ? "Entrée refusée : le demandeur et le coordinateur sont prévenus" : `✅ ${d.nom} entré(e) sur ${d.site}`);
      await charger();
    } catch (e) { onToast(messageErreur(e), "err"); }
    setEnvoi("");
  };
  if (!liste) return <Carte titre="Demandes d'entrée sur site" Icone={DoorOpen} classe="bg-ls-orange-50 text-ls-orange-600"><p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Chargement…</p></Carte>;
  return (
    <Carte titre={`Demandes d'entrée sur site${liste.attente.length ? ` (${liste.attente.length})` : ""}`} Icone={DoorOpen} classe="bg-ls-orange-50 text-ls-orange-600">
      {!liste.attente.length ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex flex-col items-center gap-1"><Check className="w-5 h-5 text-emerald-500" />Aucune demande en attente. Les superviseurs vous écrivent ici quand une personne n'a pas d'entrée sur leur site.</p>
      ) : (
        <div className="space-y-2">
          {liste.attente.map((d) => (
            <div key={d.id} className="rounded-2xl border border-l-4 border-slate-200 border-l-ls-orange-500 bg-white p-3 shadow-sm">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-black flex items-center justify-center shrink-0">{initiales(d.nom)}</span>
                <div className="min-w-0 flex-1 text-sm">
                  <b className="mot-entier block text-slate-900">{d.nom}</b>
                  <div className="flex flex-wrap gap-1 mt-1 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-ls-orange-100 text-ls-orange-800 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />Entrée sur {d.site}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{d.actuel ? `Entrée actuelle : ${d.actuel}` : "Aucune entrée"}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Demandé par {d.par?.nom || "?"} ({d.origine}) · {formatDateHeure(d.at)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <button disabled={!!envoi} onClick={() => traiter(d, "faire")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm shadow-sm disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-1.5">{envoi === d.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <DoorOpen className="w-4 h-4" />}Faire l'entrée</button>
                <button disabled={!!envoi} onClick={() => traiter(d, "refuser")} className="py-2.5 rounded-xl bg-white border-2 border-red-200 text-red-700 font-black text-sm disabled:opacity-50 flex items-center justify-center gap-1.5"><X className="w-4 h-4" />Refuser</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {liste.traitees.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-black text-ls-blue-700">Demandes traitées récemment ({liste.traitees.length})</summary>
          <div className="mt-2 space-y-1">
            {liste.traitees.map((d) => {
              const [lib, coul] = LIB_STATUT[d.statut] || [d.statut, "bg-slate-100 text-slate-700"];
              return (
                <div key={d.id} className="flex items-center gap-2 text-xs rounded-xl bg-slate-50 px-2.5 py-1.5">
                  <b className="mot-entier flex-1 min-w-0">{d.nom} · {d.site}</b>
                  <span className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${coul}`}>{lib}</span>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </Carte>
  );
}

/** Entrée RH d'une fiche du planning et bouton « Sortie du site » (RH) */
export function EntreeFiche({ d, gere, onToast, onFini }) {
  const [envoi, setEnvoi] = useState(false);
  const sortir = async () => {
    const motif = await demanderTexte(`Sortie de ${d.nom} du site ${d.site} : pourquoi ?`, { titre: "Sortie du site", ok: "Faire la sortie", min: 3, placeholder: "Repos, mutation, fin de contrat…" });
    if (!motif) return;
    setEnvoi(true);
    try { await commandePlanning("sortieSiteRH", { id: d.id, motif }); onToast(`✅ ${d.nom} sorti(e) de ${d.site}`); onFini?.(); }
    catch (e) { onToast(messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <div className={`mb-2 rounded-2xl border-2 p-3 text-sm flex items-start gap-2.5 ${d.site ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      <span className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0 ${d.site ? "bg-gradient-to-br from-emerald-600 to-emerald-500" : "bg-gradient-to-br from-amber-500 to-amber-400"}`}>{d.site ? <DoorOpen className="w-5 h-5" /> : <DoorClosed className="w-5 h-5" />}</span>
      <div className="flex-1 min-w-0">
        <b className="block">{d.site ? `Entrée sur ${d.site}` : "Aucune entrée sur un site"}</b>
        <span className="text-xs">
          {d.site ? (d.entree?.at ? `Faite le ${formatDateHeure(d.entree.at)} par ${d.entree.par?.nom || "?"}.` : "Site enregistré par la RH.")
            : d.sortie ? `Sortie de ${d.sortie.site} le ${formatDateHeure(d.sortie.at)} (${d.sortie.motif}).` : "Personne ne peut la pointer sur un site."}
          {d.entree?.statut && d.entree.statut !== "validee" ? ` En attente de validation (${d.entree.statut === "attente_rh" ? "RH" : "coordinateur"}).` : ""}
          {gere ? " Pour la faire entrer sur un autre site, changez le site ci-dessous : c'est son entrée sur ce site." : ""}
        </span>
        {gere && d.site && (
          <button disabled={envoi} onClick={sortir} className="mt-2 w-full py-2.5 rounded-xl bg-white border-2 border-amber-300 text-amber-800 font-black text-sm flex items-center justify-center gap-1.5 disabled:opacity-50">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <DoorClosed className="w-4 h-4" />}Sortie du site {d.site}</button>
        )}
      </div>
    </div>
  );
}

/** Alignement initial (Direction) : entrée RH de chacun sur son site actuel, fichier RH aligné, règle activée */
export function FenetreAlignementEntrees({ cfg, onToast, onClose }) {
  const [apercu, setApercu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(null);
  useEffect(() => {
    if (cfg.entreesRH) return;
    commandePlanning("initialiserEntreesRH", { mode: "apercu" }).then(setApercu).catch((e) => { onToast(messageErreur(e), "err"); onClose(); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const appliquer = async () => {
    setEnvoi(true);
    try { const r = await commandePlanning("initialiserEntreesRH", { mode: "appliquer" }); setFait(r); onToast("✅ Entrées RH en place : la règle s'applique dès maintenant"); }
    catch (e) { onToast(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const r = (fait || apercu)?.resume;
  return (
    <Fenetre titre="Aligner tout et activer les entrées RH" Icone={RefreshCw} onClose={onClose}>
      {cfg.entreesRH ? (
        <p className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex gap-2"><Check className="w-5 h-5 shrink-0" />Les entrées RH sont actives depuis le {formatDateHeure(cfg.entreesRH.depuis)}. Le fichier RH s'aligne chaque matin.</p>
      ) : !r ? <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Préparation de l'aperçu…</p> : (<>
        <p className="text-sm text-slate-700 mb-3">
          Chaque personne reçoit une entrée sur son site actuel (le relevé le plus récent : planning du Drive, pointage ou Opérations). Le fichier RH est ensuite aligné.
          Après cela, personne ne peut être pointé ni affecté sur un site sans entrée : un superviseur fait l'entrée (elle compte tout de suite), puis le coordinateur et la RH la valident.
        </p>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[[Users, "Entrées", r.personnes], [UserPlus, "Inscrites", r.inscrire], [MapPin, "Site changé", r.changer]].map(([I, l, n]) => (
            <div key={l} className="rounded-2xl border border-slate-200 bg-white p-2.5 text-center shadow-sm">
              <I className="w-4 h-4 mx-auto text-ls-blue-600" />
              <div className="text-xl font-black text-ls-blue-800 font-chiffres tabular-nums">{n}</div>
              <div className="text-[11px] font-bold text-slate-500">{l}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1 mb-3">
          {r.parSite.map((x) => <span key={x.site} className="px-2 py-0.5 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[11px] font-bold">{x.site} · {x.n}</span>)}
        </div>
        {(fait?.sansSite || apercu?.plan?.sansSite || []).length > 0 && (
          <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 mb-3">
            <b className="flex items-center gap-1.5 mb-1"><AlertTriangle className="w-4 h-4" />{(fait?.sansSite || apercu.plan.sansSite).length} personne(s) sans site connu : pas d'entrée</b>
            La RH les fera entrer à leur arrivée sur un site (ou à la première demande d'un superviseur).
            <div className="mt-1 mot-entier">{(fait?.sansSite || apercu.plan.sansSite).join(", ")}</div>
          </div>
        )}
        {fait ? (
          <p className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex gap-2"><Check className="w-5 h-5 shrink-0" />C'est fait.{fait.rh?.personnel != null ? ` Fichier RH : ${fait.rh.personnel} site(s) recopié(s) dans la liste du personnel, ${fait.rh.salaries} dossier(s) mis à jour.` : ""}</p>
        ) : (
          <button disabled={envoi} onClick={appliquer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm flex items-center justify-center gap-1.5">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}Appliquer et activer</button>
        )}
      </>)}
    </Fenetre>
  );
}
