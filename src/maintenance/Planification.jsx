// =============================================================
// Planification de la maintenance (16/12/2026, Mme SOULAMA) : prochaines vidanges générées d'après le kilométrage
// journalier moyen (pointage des chauffeurs et compteurs de la Maintenance, 30 derniers jours).
// v576 (24/12/2026, Mme SOULAMA : « c'est là-bas qu'on peut voir toutes les planifications ») : trois onglets :
// Toutes les échéances (vidanges, plan d'entretien, papiers, pneus : PreventifMaintenance), Vidanges, Plan par engin.
// v583 (25/12/2026, Mme SOULAMA : « tu as mélangé la planification administrative et la planification maintenance
// préventive ; il faut séparer et il faut qu'il y ait la possibilité de les télécharger ») : deux espaces bien séparés,
// choisis en tête : « Maintenance préventive » (échéances, vidanges, plan par engin, besoins à acheter) et
// « Administratif » (papiers des engins : VT, assurance, carte de transport). Chacun se télécharge en PDF, Excel, WhatsApp.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Gauge, Truck, RefreshCw, AlertTriangle, Info, CalendarClock, Droplets, ClipboardList, ShoppingCart, Wrench, FileWarning, FolderOpen, Check } from "lucide-react";
import PreventifMaintenance from "../rapports/PreventifMaintenance";
import PlanEngins from "./PlanEngins";
import BesoinsAcheter from "./BesoinsAcheter";
import BoutonsExport from "../ExportRapport";
import { GrilleOnglets } from "../hse/habillageHse";
import { useVuePersistante } from "../vuePersistante";
import { ouvrirPanne } from "../ouvrirPanne";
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

/** Les deux espaces de la planification, jamais mélangés */
const DOMAINES = [
  { id: "maintenance", titre: "Maintenance préventive", sous: "Vidanges, plan d'entretien, pneus, achats", Icone: Wrench, degrade: "from-ls-blue-700 to-ls-blue-500", clair: "bg-ls-blue-50 text-ls-blue-700" },
  { id: "administratif", titre: "Administratif", sous: "Papiers : visite technique, assurance, carte de transport", Icone: FileWarning, degrade: "from-[#13294B] to-[#1F4E79]", clair: "bg-sky-50 text-sky-800" },
];
export const CLE_DOMAINE_PLANIF = "mnt-planif-domaine";

const ONGLETS = [
  { id: "echeances", libelle: "Échéances", Icone: CalendarClock, teinte: "bleu" },
  { id: "vidanges", libelle: "Vidanges", Icone: Droplets, teinte: "orange" },
  { id: "plan", libelle: "Plan par engin", Icone: ClipboardList, teinte: "vert" },
  { id: "besoins", libelle: "Besoins à acheter", Icone: ShoppingCart, teinte: "orange" },
];

export default function Planification({ sites = [], onBack, onDossier, onToast, stock = [], onDemande, onDocuments }) {
  const [domaine, setDomaine] = useVuePersistante(CLE_DOMAINE_PLANIF, "maintenance");
  const [onglet, setOnglet] = useVuePersistante("mnt-planif-onglet", "echeances");
  const exportRef = useRef(null);
  const exportAdmin = useRef(null);
  const admin = domaine === "administratif";
  const ouvrir = (l) => {
    if (l?.sorte === "ticket" && l.id) ouvrirPanne({ id: l.id });
    else if (l?.sorte === "engin" && l.id && onDossier) onDossier(l.id);
  };
  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={CalendarDays} titre="Planification"
        sousTitre="Deux planifications séparées : la maintenance préventive des engins, et l'administratif (leurs papiers)." />
      <div className="grid grid-cols-2 gap-2">
        {DOMAINES.map((x) => {
          const actif = domaine === x.id;
          return (
            <button key={x.id} onClick={() => setDomaine(x.id)}
              className={`relative rounded-2xl p-3 text-left flex flex-col sm:flex-row sm:items-center gap-2 border transition ${actif ? `bg-gradient-to-br ${x.degrade} text-white border-transparent shadow-lg` : "bg-white border-slate-200 text-[#0B1E45] shadow-sm hover:border-ls-blue-200"}`}>
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${actif ? "bg-white/20" : x.clair}`}><x.Icone className="w-5 h-5" /></span>
              <span className="min-w-0">
                <b className="block text-[13.5px] sm:text-[15px] leading-tight">{x.titre}</b>
                <span className={`block text-[11px] leading-snug ${actif ? "text-white/85" : "text-slate-500"}`}>{x.sous}</span>
              </span>
              {actif && <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-white text-ls-blue-700 flex items-center justify-center"><Check className="w-3.5 h-3.5" /></span>}
            </button>
          );
        })}
      </div>
      {admin ? (
        <>
          <PreventifMaintenance domaine="administratif" onToast={onToast} onOuvrir={ouvrir} exportRef={exportAdmin} />
          <TitreTelechargement>Télécharger la planification administrative</TitreTelechargement>
          <BoutonsExport obtenir={() => exportAdmin.current} rubrique="MAINTENANCE" onToast={onToast} />
          {onDocuments && (
            <button onClick={onDocuments} className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-800 flex items-center justify-center shrink-0"><FolderOpen className="w-5 h-5" /></span>
              <span className="flex-1 min-w-0"><b className="block text-[13.5px] text-[#0B1E45]">Documents des engins</b><span className="block text-[11.5px] text-slate-500">Mettre à jour un papier : justificatif et nouvelle date d'échéance</span></span>
              <span className="text-xl font-black text-slate-300">›</span>
            </button>
          )}
        </>
      ) : (
        <>
          <GrilleOnglets onglets={ONGLETS} actif={onglet} onChange={setOnglet} colonnes={4} />
          {onglet === "echeances" && (
            <>
              <PreventifMaintenance domaine="maintenance" onToast={onToast} onOuvrir={ouvrir} exportRef={exportRef} />
              <TitreTelechargement>Télécharger la planification de la maintenance préventive</TitreTelechargement>
              <BoutonsExport obtenir={() => exportRef.current} rubrique="MAINTENANCE" onToast={onToast} />
            </>
          )}
          {onglet === "vidanges" && <Vidanges sites={sites} onDossier={onDossier} onToast={onToast} />}
          {onglet === "plan" && <PlanEngins sansEnTete onToast={onToast} onDossier={onDossier} />}
          {onglet === "besoins" && <BesoinsAcheter stock={stock} onDemande={onDemande} onToast={onToast} />}
        </>
      )}
    </div>
  );
}

function TitreTelechargement({ children }) {
  return <div className="pt-1 px-1 text-[12.5px] font-black text-[#0B1E45] flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-ls-blue-600" /> {children}</div>;
}

/** Lignes de l'export des vidanges */
function lignesVidanges(vus, sous) {
  return [
    [`Planification des vidanges — ${sous}`], [],
    ["Engin", "Marque", "Site", "État", "Date prévue", "Jours restants", "Dernier compteur", "Date du relevé", "Moyenne par jour", "Prochaine vidange", "Reste", "Unité"],
    ...vus.map((p) => [p.engin.id, p.engin.marque || "", p.site || "", STATUTS_PLAN[p.statut]?.nom || p.statut,
      p.prochaine?.datePrevue ? dateFr(p.prochaine.datePrevue) : (p.prochaine?.manque || ""), p.prochaine?.joursRestants ?? "",
      p.dernier ? Math.round(p.dernier.valeur) : "", p.dernier ? dateFr(p.dernier.date) : "", p.moyenne ? Math.round(p.moyenne.moyenne) : "",
      p.prochaine?.prochain != null ? Math.round(p.prochaine.prochain) : "", p.prochaine?.reste != null ? Math.round(p.prochaine.reste) : "", p.unite || ""]),
  ];
}

function Vidanges({ sites = [], onDossier, onToast }) {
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
    <div className="space-y-3">
      <div className="text-xs text-slate-500">Prochaine vidange de chaque engin, calculée d'après le kilométrage journalier moyen des 30 derniers jours.</div>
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
          <BoutonsExport obtenir={() => ({ nom: `Planification_vidanges_${new Date().toISOString().slice(0, 10)}`, lignes: () => lignesVidanges(vus, `${site || "Tous les sites"}${statut ? ` · ${STATUTS_PLAN[statut].nom}` : ""}`) })} rubrique="MAINTENANCE" onToast={onToast} />
          <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 flex gap-2">
            <Info size={16} className="shrink-0 text-ls-blue-600" />
            <span>Intervalle de vidange : celui du plan de maintenance de chaque engin (par exemple 15 000 km pour Renault, Volvo et DAF, 20 000 km pour Mercedes, 250 h pour les engins). La moyenne vient des compteurs pointés par les chauffeurs (matin et fin de journée)
              et des compteurs saisis dans la Maintenance. Un engin sans vidange enregistrée avec son compteur, ou sans relevé récent, est « À compléter ».</span>
          </div>
        </>
      )}
    </div>
  );
}
