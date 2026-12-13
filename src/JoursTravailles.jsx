// =============================================================
// Jours travaillés (Mme SOULAMA, 13/12/2026) : nombre de jours qu'un camion, un engin ou une personne a travaillé, avec le
// détail quand on clique dessus. Utilisé par le dossier d'un engin (module Flotte), le dossier RH d'un salarié, « Mon
// dossier RH », l'espace chauffeur et la fiche d'une personne du Planning. Logique : functions/shared/jours-travailles.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { CalendarCheck, CalendarDays, ChevronDown, ChevronRight, MapPin, Moon, Truck, Users, AlertTriangle, RefreshCw, Inbox, Wallet } from "lucide-react";
import { Carte } from "./caisse/ui";
import { ChargementZone, ValeurAjustee } from "./habillage";
import { appeler, messageErreur } from "./session";
import { totauxJours, LIBELLES_SOURCE } from "../functions/shared/jours-travailles.js";

const nb = (n) => String(n ?? 0).replace(".", ",");
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const libelleJours = (n) => `${nb(n)} jour${n > 1 ? "s" : ""}`;
const nomMois = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const dateLongue = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

function TuileChiffre({ libelle, valeur, sous, actif, onClick, teinte }) {
  return (
    <button onClick={onClick} className={`rounded-2xl border-2 p-2.5 text-center min-w-0 flex flex-col items-center justify-center gap-0.5 shadow-sm transition ${actif ? "border-ls-orange-500 bg-ls-orange-50" : "border-slate-200 bg-white hover:border-ls-blue-200"}`}>
      <span className="text-[10.5px] font-bold text-slate-500 leading-tight">{libelle}</span>
      <ValeurAjustee className={`font-chiffres tabular-nums text-xl font-black leading-tight ${teinte || "text-[#0B1E45]"}`}>{valeur}</ValeurAjustee>
      {sous && <span className="text-[10.5px] text-slate-500 leading-tight">{sous}</span>}
    </button>
  );
}

function LigneJour({ j, sorte }) {
  const qui = sorte === "engin" ? (j.conducteurs || []).join(", ") : j.engin;
  return (
    <li className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-black text-[#0B1E45] first-letter:uppercase">{dateLongue(j.date)}{j.valeur < 1 ? " · demi-journée" : ""}</span>
        <span className={`shrink-0 text-[11px] font-black px-2 py-0.5 rounded-full ${j.statut === "confirme" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{j.statut === "confirme" ? "Confirmé" : "À confirmer"}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">
        {j.site && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-emerald-600" />{j.site}</span>}
        {qui && <span className="inline-flex items-center gap-1 mot-entier">{sorte === "engin" ? <Users className="w-3.5 h-3.5 text-ls-orange-600" /> : <Truck className="w-3.5 h-3.5 text-ls-blue-600" />}{qui}</span>}
        {j.libelle && <span className="mot-entier">{j.libelle}</span>}
        {j.nuit && <span className="inline-flex items-center gap-1 text-indigo-700"><Moon className="w-3.5 h-3.5" />Nuit</span>}
        {j.panne && <span className="inline-flex items-center gap-1 text-red-700"><AlertTriangle className="w-3.5 h-3.5" />Panne en fin de journée</span>}
        {j.km != null && <span className="font-chiffres">{Math.round(j.km).toLocaleString("fr-FR")} km</span>}
        {j.ration > 0 && <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><Wallet className="w-3.5 h-3.5" />Ration notée : <span className="font-chiffres">{fcfa(j.ration)}</span></span>}
      </div>
      <div className="mt-1 text-[11px] text-slate-400">{(j.sources || [j.source]).filter(Boolean).map((s) => LIBELLES_SOURCE[s] || s).join(" · ")}</div>
    </li>
  );
}

/**
 * Détail des jours travaillés : tuiles (ce mois, 12 mois, à confirmer), puis mois par mois (toucher un mois = ses jours)
 * et répartition par site. `donnees` = { jours, depuis, aujourdhui, prevus? }.
 */
export function DetailJoursTravailles({ donnees, sorte = "personne", ouvertDepart = false }) {
  const jours = donnees?.jours || [];
  const t = useMemo(() => totauxJours(jours), [jours]);
  const moisCourant = String(donnees?.aujourdhui || new Date().toISOString()).slice(0, 7);
  const ceMois = t.mois.find((m) => m.mois === moisCourant);
  const [filtre, setFiltre] = useState(ouvertDepart ? "tout" : null);
  const [ouverts, setOuverts] = useState(() => new Set([moisCourant]));
  const basculer = (m) => setOuverts((s) => { const n = new Set(s); n.has(m) ? n.delete(m) : n.add(m); return n; });
  const choisir = (f) => { setFiltre((x) => (x === f ? null : f)); if (f === "mois") setOuverts(new Set([moisCourant])); };
  const moisAffiches = filtre === "mois" ? t.mois.filter((m) => m.mois === moisCourant)
    : filtre === "confirmer" ? t.mois.map((m) => ({ ...m, liste: m.liste.filter((j) => j.statut !== "confirme") })).filter((m) => m.liste.length) : t.mois;
  const avecRations = sorte === "personne";
  const depuis = donnees?.depuis ? donnees.depuis.split("-").reverse().join("/") : "";
  return (
    <div className="space-y-3">
      <div className={`grid gap-2 auto-rows-fr ${avecRations ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
        <TuileChiffre libelle="Ce mois-ci" valeur={nb(ceMois?.jours || 0)} sous="jour(s)" actif={filtre === "mois"} onClick={() => choisir("mois")} />
        <TuileChiffre libelle="12 derniers mois" valeur={nb(t.total)} sous={depuis ? `depuis le ${depuis}` : "jour(s)"} actif={filtre === "tout"} onClick={() => choisir("tout")} />
        <TuileChiffre libelle="À confirmer" valeur={nb(t.aConfirmer)} sous="non confirmés" teinte={t.aConfirmer ? "text-amber-700" : undefined} actif={filtre === "confirmer"} onClick={() => choisir("confirmer")} />
        {avecRations && <TuileChiffre libelle="Rations notées (superviseur)" valeur={fcfa(t.rations)} sous="sur 12 mois" teinte="text-emerald-700" actif={filtre === "tout"} onClick={() => choisir("tout")} />}
      </div>
      {!filtre ? <p className="text-center text-[11px] text-slate-500">Touchez un chiffre pour voir le détail jour par jour.</p> : (
        <div className="space-y-2">
          {!moisAffiches.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />Aucun jour à afficher.</p>}
          {moisAffiches.map((m) => {
            const ouvert = ouverts.has(m.mois);
            const n = filtre === "confirmer" ? m.liste.reduce((s, j) => s + j.valeur, 0) : m.jours;
            return (
              <div key={m.mois} className="rounded-2xl border border-slate-200 bg-slate-50/60">
                <button onClick={() => basculer(m.mois)} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
                  {ouvert ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
                  <CalendarDays className="w-4 h-4 text-ls-blue-600" />
                  <span className="flex-1 font-black text-sm text-[#0B1E45] first-letter:uppercase">{nomMois(m.mois)}</span>
                  <span className="text-right">
                    <span className="block font-chiffres font-black text-sm text-[#0B1E45]">{libelleJours(n)}</span>
                    {avecRations && m.rations > 0 && filtre !== "confirmer" && <span className="block font-chiffres text-[11px] font-bold text-emerald-700">{fcfa(m.rations)} de rations</span>}
                  </span>
                </button>
                {ouvert && <ul className="px-2 pb-2 space-y-1.5">{m.liste.map((j) => <LigneJour key={j.date} j={j} sorte={sorte} />)}</ul>}
              </div>
            );
          })}
          {filtre !== "confirmer" && t.sites.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {t.sites.map((s) => <span key={s.site} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold"><MapPin className="w-3.5 h-3.5" />{s.site} : {libelleJours(s.jours)}</span>)}
            </div>
          )}
          {sorte === "personne" && donnees?.prevus > 0 && (
            <p className="text-[11px] text-slate-500">{donnees.prevus} jour(s) prévus au planning par la RH, sans pointage ni relevé du Drive, ne sont pas comptés.</p>
          )}
          <p className="text-[11px] text-slate-400">
            {sorte === "engin" ? "Comptés : convois et journées de production, pointages des chauffeurs sur cet engin, planning du Drive. Un même jour ne compte qu'une fois."
              : "Comptés : journées pointées au travail (déclarées ou confirmées ; demi-journée = 0,5) et jours au travail relevés dans le fichier superviseur du Drive. Repos, congés, maladie et pointages retournés ne comptent pas. Rations : montants notés par le superviseur dans son fichier (les sommes payées par la Caisse sont dans l'historique complet)."}
          </p>
        </div>
      )}
    </div>
  );
}

/** Carte « Jours travaillés » d'une personne : lue par la commande joursTravaillesPersonne (matricule, nom, ou soi-même) */
export function JoursTravaillesPersonne({ matricule, nom, titre = "Jours travaillés", ouvertDepart = false }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let fini = false;
    setD(null); setErreur("");
    appeler("joursTravaillesPersonne", { ...(matricule ? { matricule } : {}), ...(nom ? { nom } : {}) })
      .then((r) => { if (!fini) setD(r); }).catch((e) => { if (!fini) setErreur(messageErreur(e)); });
    return () => { fini = true; };
  }, [matricule, nom, n]);
  return (
    <Carte titre={titre} Icone={CalendarCheck} classe="bg-emerald-100 text-emerald-700">
      {erreur ? (
        <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{erreur}</span>
          <button onClick={() => setN((x) => x + 1)} className="px-3 py-1.5 rounded-xl bg-white border border-red-200 font-bold text-xs inline-flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Réessayer</button>
        </div>
      ) : !d ? <ChargementZone texte="Calcul des jours travaillés…" /> : <DetailJoursTravailles donnees={d} sorte="personne" ouvertDepart={ouvertDepart} />}
    </Carte>
  );
}
