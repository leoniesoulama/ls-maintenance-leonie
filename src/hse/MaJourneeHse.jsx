// =============================================================
// Ma journée HSE (Mme SOULAMA, 20/12/2026 : « le module HSE n'est pas clair, il ne saura pas où faire le rapport
// d'activité, ça doit être instinctif »). Première page de l'agent HSE : son site du jour et 4 étapes numérotées,
// dans l'ordre où il les fait, chacune avec son état (fait / à faire) et un seul bouton qui ouvre l'endroit exact :
// 1 inspecter les véhicules, 2 contrôler les chauffeurs, 3 ajouter ses activités et photos, 4 envoyer le rapport.
// =============================================================
import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, AlertTriangle, ChevronRight, MapPin, ClipboardCheck, Wine, Camera, Send, Clock, LayoutDashboard, Fingerprint, RefreshCw } from "lucide-react";
import { appeler, messageErreur } from "../session";
import { ChargementZone } from "../habillage";
import { Carte, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { etapesJourneeHse, HEURE_LIMITE_RAPPORT } from "../../functions/shared/hse/rapport-jour.js";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dateLongue = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const ICONES = { inspections: ClipboardCheck, controles: Wine, activites: Camera, envoi: Send };
const BOUTONS = { inspections: "Inspecter à la suite", controles: "Contrôler les chauffeurs", activites: "Ajouter une activité", envoi: "Relire et envoyer" };
const STYLE = {
  fait: { bord: "border-emerald-300", fond: "bg-emerald-50", rond: "bg-emerald-500 text-white", texte: "text-emerald-700", Etat: CheckCircle2, mot: "Fait" },
  afaire: { bord: "border-ls-orange-300", fond: "bg-white", rond: "bg-ls-orange-500 text-white", texte: "text-ls-orange-700", Etat: Circle, mot: "À faire" },
  corriger: { bord: "border-red-300", fond: "bg-red-50", rond: "bg-red-600 text-white", texte: "text-red-700", Etat: AlertTriangle, mot: "À corriger" },
  rien: { bord: "border-slate-200", fond: "bg-white", rond: "bg-slate-300 text-white", texte: "text-slate-500", Etat: Circle, mot: "Rien pour l'instant" },
};

/** Les 4 étapes : grandes cartes (Ma journée) ou rangée compacte (en tête du rapport) */
export function ListeEtapes({ etapes, onEtape, compact = false }) {
  if (compact) {
    return (
      <div className="grid grid-cols-4 gap-1.5">
        {etapes.map((e) => {
          const s = STYLE[e.etat];
          return (
            <button key={e.cle} onClick={() => onEtape?.(e.cle)} className={`rounded-2xl border-2 ${s.bord} ${s.fond} px-1 py-2 flex flex-col items-center gap-1 text-center`}>
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-black ${s.rond}`}>{e.etat === "fait" ? <CheckCircle2 className="w-4 h-4" /> : e.numero}</span>
              <span className="text-[10.5px] font-black leading-tight text-[#0B1E45] mot-entier">{e.titre.replace(/ \(.*\)$/, "")}</span>
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <ol className="space-y-2.5">
      {etapes.map((e) => {
        const s = STYLE[e.etat];
        const Icone = ICONES[e.cle];
        return (
          <li key={e.cle}>
            <button onClick={() => onEtape?.(e.cle)} className={`w-full text-left rounded-3xl border-2 ${s.bord} ${s.fond} p-3 shadow-sm flex items-center gap-3`}>
              <span className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-black shrink-0 ${s.rond}`}>
                {e.etat === "fait" ? <CheckCircle2 className="w-7 h-7" /> : e.numero}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5 text-base font-black text-[#0B1E45] leading-tight mot-entier"><Icone className="w-4 h-4 shrink-0 text-ls-blue-600" />{e.titre}</span>
                <span className={`block text-xs font-bold mt-0.5 mot-entier ${s.texte}`}>{s.mot} · {e.detail}</span>
              </span>
              <span className={`hidden sm:inline-flex px-3 py-2 rounded-xl text-xs font-black whitespace-nowrap ${e.etat === "fait" ? "bg-white text-emerald-700 border border-emerald-200" : "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white"}`}>
                {e.etat === "fait" ? "Voir" : BOUTONS[e.cle]}
              </span>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 sm:hidden" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function MaJourneeHse({ onEtape, onTableau, onPointer }) {
  const [liste, setListe] = useState(null);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [choix, setChoix] = useState("");
  const [tour, setTour] = useState(0);
  const date = aujourdhui();
  const site = liste?.monSite || "";
  useEffect(() => {
    let fini = false;
    setErreur("");
    appeler("rapportsHseJour", { date })
      .then(async (l) => {
        if (fini) return;
        setListe(l);
        if (l.monSite) {
          const r = await appeler("rapportHseJour", { date, site: l.monSite });
          if (!fini) setDonnees(r);
        }
      })
      .catch((e) => !fini && setErreur(messageErreur(e)));
    return () => { fini = true; };
  }, [tour]); // eslint-disable-line react-hooks/exhaustive-deps

  if (erreur) return <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p>;
  if (!liste || (site && !donnees)) return <ChargementZone texte="Préparation de votre journée…" />;

  const etapes = donnees ? etapesJourneeHse({ rapport: donnees.rapport, faits: donnees.faits, photos: donnees.rapport.photos || [] }) : null;
  const faites = etapes ? etapes.filter((e) => e.etat === "fait").length : 0;
  const statut = donnees?.rapport?.statut;
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 text-white p-4 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75 first-letter:uppercase">{dateLongue(date)}</div>
            <div className="text-xl font-black leading-tight">Ma journée HSE</div>
            {site
              ? <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-sm font-bold"><MapPin className="w-4 h-4" />{site}</div>
              : <div className="mt-1 text-sm font-bold text-amber-200">Pas encore pointé(e) sur un site</div>}
          </div>
          <button onClick={() => { setDonnees(null); setListe(null); setTour((t) => t + 1); }} className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label="Actualiser"><RefreshCw className="w-4 h-4" /></button>
        </div>
        {etapes && (
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold text-white/85">
              <span>{faites} étape{faites > 1 ? "s" : ""} sur 4</span>
              {statut !== "envoye" && statut !== "vise" && <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />Rapport avant {HEURE_LIMITE_RAPPORT} h</span>}
            </div>
            <div className="h-2.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-ls-orange-500" style={{ width: `${(faites / 4) * 100}%` }} /></div>
          </div>
        )}
      </div>

      {etapes ? (
        <>
          <p className="text-sm font-bold text-slate-700">Touchez une étape. Tout ce que vous ajoutez est enregistré tout de suite ; à la fin, touchez « Envoyer mon rapport ».</p>
          <ListeEtapes etapes={etapes} onEtape={(cle) => onEtape(cle, site)} />
        </>
      ) : (
        <Carte titre="Commencez par pointer votre arrivée" Icone={Fingerprint}>
          <p className="text-sm text-slate-700">Votre rapport se fait sur le site où vous êtes pointé(e) aujourd'hui. Pointez votre arrivée, puis revenez ici.</p>
          {onPointer && (
            <button onClick={onPointer} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2">
              <Fingerprint className="w-5 h-5" /> Pointer mon arrivée
            </button>
          )}
          {(liste.sitesPointes || []).length > 0 && (
            <div className="flex gap-2 items-end pt-1">
              <div className="flex-1 min-w-0">
                <Select value={choix} onChange={(e) => setChoix(e.target.value)} aria-label="Ou choisir le site du rapport" className={classeChamp}>
                  <option value="">Ou choisir le site du rapport…</option>
                  {liste.sitesPointes.map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </div>
              <button disabled={!choix} onClick={() => onEtape("activites", choix)} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Ouvrir</button>
            </div>
          )}
        </Carte>
      )}

      {onTableau && (
        <button onClick={onTableau} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 flex items-center gap-3 text-left">
          <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><LayoutDashboard className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0"><b className="block text-sm text-slate-900">Tableau de bord HSE</b><span className="block text-xs text-slate-500">Tous les sites : inspections, chauffeurs, ÉPI, rapports</span></span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      )}
    </div>
  );
}
