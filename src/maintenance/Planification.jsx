// =============================================================
// Planification de la maintenance (16/12/2026, Mme SOULAMA) : prochaines vidanges générées d'après le kilométrage
// journalier moyen (pointage des chauffeurs et compteurs de la Maintenance, 30 derniers jours).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, Gauge, Truck, RefreshCw, AlertTriangle, Info } from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau, ChargementZone } from "../habillage";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import { Carte, classeChamp } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { STATUTS_PLAN } from "../../functions/shared/maintenance/planification.js";

const COULEURS = { retard: "bg-red-100 text-red-700", semaine: "bg-orange-100 text-orange-700", mois: "bg-amber-100 text-amber-800", plus_tard: "bg-emerald-100 text-emerald-700", inconnu: "bg-slate-100 text-slate-600" };
const fmt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("fr-FR"));
const dateFr = (d) => (d ? d.split("-").reverse().join("/") : "—");

export default function Planification({ sites = [], onBack, onDossier }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [statut, setStatut] = useState("");
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("planificationMaintenance", {}).then((r) => { if (vivant) setDonnees(r); })
      .catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]);

  const plan = donnees?.plan || [];
  const duSite = useMemo(() => plan.filter((p) => !site || p.site === site), [plan, site]);
  const vus = useMemo(() => duSite.filter((p) => !statut || p.statut === statut), [duSite, statut]);
  const compte = (k) => duSite.filter((p) => p.statut === k).length;
  const sitesListe = useMemo(() => [...new Set([...sites, ...plan.map((p) => p.site).filter(Boolean)])].sort(), [sites, plan]);

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={CalendarDays} titre="Planification de la maintenance"
        sousTitre="Prochaines vidanges calculées d'après le kilométrage journalier moyen des 30 derniers jours." />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value={site} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} aria-label="Site" icone={Truck} className={classeChamp}>
          <option value="">Tous les sites</option>
          {sitesListe.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <button onClick={() => { setDonnees(null); setTour((t) => t + 1); }}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-ls-blue-700 shadow-sm">
          <RefreshCw size={16} /> Recalculer
        </button>
      </div>
      {erreur && <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex gap-2"><AlertTriangle size={18} className="shrink-0" />{erreur}</div>}
      {!donnees && !erreur && <ChargementZone texte="Calcul de la planification…" />}
      {donnees && (
        <>
          <Bandeau>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {["retard", "semaine", "mois", "inconnu"].map((k) => (
                <ChiffreBandeau key={k} valeur={compte(k)} libelle={STATUTS_PLAN[k].nom} sous={statut === k ? "Filtre actif · toucher pour retirer" : "Toucher pour filtrer"}
                  alerte={k === "retard" && compte(k) > 0} accent={statut === k} onClick={() => setStatut(statut === k ? "" : k)} />
              ))}
            </div>
          </Bandeau>
          <Carte titre={`${vus.length} engin(s)${statut ? ` · ${STATUTS_PLAN[statut].nom}` : ""}`} Icone={Gauge}>
            <Tableau
              lignes={vus}
              cle={(p) => p.engin.id}
              vide="Aucun engin pour ce choix."
              onLigne={onDossier ? (p) => onDossier(p.engin.id) : undefined}
              colonnes={[
                { titre: "Engin", rendu: (p) => <div><div className="font-mono font-bold text-slate-900">{p.engin.id}</div><div className="text-[11px] text-slate-500 mot-entier">{[p.engin.marque, p.site].filter(Boolean).join(" · ")}</div></div> },
                { titre: "Date prévue", rendu: (p) => { const e = p.prochaine; return e?.datePrevue ? <div><div className="font-bold">{dateFr(e.datePrevue)}</div>{e.joursRestants != null && <div className="text-[11px] text-slate-500">{e.joursRestants === 0 ? "à faire" : `dans ${e.joursRestants} j`}</div>}</div> : <span className="text-[11px] text-slate-500 mot-entier">{e?.manque || "—"}</span>; } },
                { titre: "État", rendu: (p) => <Pastille classe={COULEURS[p.statut]}>{STATUTS_PLAN[p.statut].nom}</Pastille> },
                { titre: "Dernier compteur", classe: "text-right", rendu: (p) => p.dernier ? <div><div className="font-chiffres">{fmt(p.dernier.valeur)} {p.unite}</div><div className="text-[11px] text-slate-500">{dateFr(p.dernier.date)}</div></div> : "—" },
                { titre: "Moyenne / jour", classe: "text-right", rendu: (p) => p.moyenne ? <span className="font-chiffres">{fmt(p.moyenne.moyenne)} {p.unite}</span> : "—" },
                { titre: "Prochaine vidange", classe: "text-right", rendu: (p) => { const e = p.prochaine; return e?.prochain != null ? <div><div className="font-chiffres">{fmt(e.prochain)} {p.unite}</div><div className={`text-[11px] ${e.reste < 0 ? "text-red-600 font-bold" : "text-slate-500"}`}>{e.reste < 0 ? `dépassée de ${fmt(-e.reste)}` : `reste ${fmt(e.reste)}`}</div></div> : "—"; } },
              ]}
            />
          </Carte>
          <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 flex gap-2">
            <Info size={16} className="shrink-0 text-ls-blue-600" />
            <span>Intervalle de vidange : 10 000 km ou 250 h. La moyenne vient des compteurs pointés par les chauffeurs (matin et fin de journée)
              et des compteurs saisis dans la Maintenance. Un engin sans vidange enregistrée avec son compteur, ou sans relevé récent, est « À compléter ».</span>
          </div>
        </>
      )}
    </div>
  );
}
