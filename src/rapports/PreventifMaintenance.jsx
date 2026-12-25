// =====================================================================
// Échéances de la Maintenance (v516, Mme SOULAMA, 20/12/2026 : « ajouter dans ce module maintenance un onglet
// planification préventive »).
// v583 (25/12/2026, Mme SOULAMA : « tu as mélangé la planification administrative et la planification maintenance
// préventive ; il faut séparer et pouvoir les télécharger ; améliore la présentation inspirée du top 3 des applications
// de gestion de flotte américaines ») : un seul domaine à la fois (prop `domaine`) :
// - maintenance : vidanges, travaux du plan d'entretien, pneus (60 jours) ;
// - administratif : visite technique, assurance, carte de transport (90 jours, et les papiers sans date).
// Présentation inspirée de Fleetio, Samsara et Motive : taux de conformité de la flotte, rappels classés En retard /
// Sous 7 jours / Sous 30 jours / Plus tard / À compléter, barre d'avancement de chaque échéance, liste filtrable.
// Logique : functions/shared/maintenance/preventif.js ; commande planPreventifMaintenance (rapports-maintenance.js).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarClock, Droplets, FileText, ShieldCheck, CreditCard, Disc, MapPin, RefreshCw, Truck, ChevronRight, ChevronDown, Info, Wrench,
  PieChart, ClipboardList, AlertTriangle, Clock, CheckCircle2, HelpCircle, Filter, X, FileWarning,
} from "lucide-react";
import PlanEngins from "../maintenance/PlanEngins";
import { ChargementZone } from "../habillage";
import { Carte } from "../caisse/ui";
import { Recherche } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { getEngin } from "../data/parc";
import {
  TYPES_PREVENTIF, PERIODES_PREVENTIF, DOMAINES_PREVENTIF, resumePreventif, lignesExportPreventif, duDomaine, typesDuDomaine, conformite,
} from "../../functions/shared/maintenance/preventif.js";

const fr = (d) => String(d || "").split("-").reverse().join("/");
const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const ICONES_TYPE = { vidange: Droplets, vt: FileText, assurance: ShieldCheck, carte_transport: CreditCard, pneu: Disc, plan: ClipboardList };
const COULEURS_TYPE = { vidange: "bg-amber-50 text-amber-700", vt: "bg-ls-blue-50 text-ls-blue-700", assurance: "bg-indigo-50 text-indigo-700", carte_transport: "bg-sky-50 text-sky-700", pneu: "bg-slate-100 text-slate-700", plan: "bg-emerald-50 text-emerald-700" };

/** Statuts des rappels (comme Fleetio : en retard, bientôt, à venir), chacun regroupant des périodes */
const STATUTS = [
  { k: "retard", nom: "En retard", sous: "À faire tout de suite", periodes: ["retard"], Icone: AlertTriangle, couleur: "#DC2626", fond: "bg-red-50", texte: "text-red-700", barre: "bg-red-500", pastille: "bg-red-100 text-red-700" },
  { k: "bientot", nom: "Sous 7 jours", sous: "Cette semaine", periodes: ["semaine"], Icone: Clock, couleur: "#EA580C", fond: "bg-orange-50", texte: "text-orange-700", barre: "bg-orange-500", pastille: "bg-orange-100 text-orange-700" },
  { k: "mois", nom: "Sous 30 jours", sous: "Dans 8 à 30 jours", periodes: ["suivante", "mois"], Icone: CalendarClock, couleur: "#D97706", fond: "bg-amber-50", texte: "text-amber-800", barre: "bg-amber-400", pastille: "bg-amber-100 text-amber-800" },
  { k: "plus_tard", nom: "Plus tard", sous: "Dans plus de 30 jours", periodes: ["plus_tard"], Icone: CheckCircle2, couleur: "#16A34A", fond: "bg-emerald-50", texte: "text-emerald-700", barre: "bg-emerald-500", pastille: "bg-emerald-100 text-emerald-700" },
  { k: "a_completer", nom: "À compléter", sous: "Date impossible à calculer", periodes: ["a_completer"], Icone: HelpCircle, couleur: "#64748B", fond: "bg-slate-50", texte: "text-slate-600", barre: "bg-slate-300", pastille: "bg-slate-100 text-slate-600" },
];
const STATUT_DE = Object.fromEntries(STATUTS.flatMap((s) => s.periodes.map((p) => [p, s])));
const quand = (t) => (t.periode === "a_completer" ? "À compléter" : t.periode === "retard" ? (t.j < 0 ? `En retard de ${-t.j} j` : "Maintenant") : t.j === 0 ? "Aujourd'hui" : `Dans ${t.j} j`);
const PAR_STATUT = 15;

export default function PreventifMaintenance({ domaine = "maintenance", onToast, onOuvrir, exportRef }) {
  const D = DOMAINES_PREVENTIF[domaine] || DOMAINES_PREVENTIF.maintenance;
  const admin = domaine === "administratif";
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [type, setType] = useState("");
  const [statut, setStatut] = useState("");
  const [q, setQ] = useState("");
  const [ouverts, setOuverts] = useState({});
  const [planEngin, setPlanEngin] = useState(null); // null : échéances ; "" : liste des engins ; plaque : plan de l'engin
  const dt = useDetail();

  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("planPreventifMaintenance", {}).then((r) => { if (vivant) setD(r); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]);
  useEffect(() => { setType(""); setStatut(""); }, [domaine]);

  const toutes = useMemo(() => duDomaine(d?.taches || [], domaine), [d, domaine]);
  const types = typesDuDomaine(domaine);
  const sites = useMemo(() => [...new Set([...(d?.taches || []).map((t) => t.site), ...Object.keys(d?.flotte?.parSite || {})].filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [d]);
  const siteVu = site && sites.includes(site) ? site : "";
  const duSite = useMemo(() => toutes.filter((t) => (!siteVu || t.site === siteVu) && (!type || t.type === type)), [toutes, siteVu, type]);
  const vues = useMemo(() => {
    const m = sansAccent(q).replace(/[^a-z0-9]/g, "");
    return duSite.filter((t) => (!statut || STATUT_DE[t.periode]?.k === statut)
      && (!m || sansAccent(`${t.engin} ${getEngin(t.engin)?.marque || ""}`).replace(/[^a-z0-9]/g, "").includes(m)));
  }, [duSite, statut, q]);
  const resume = useMemo(() => resumePreventif(duSite), [duSite]);
  const resumeSites = useMemo(() => resumePreventif(toutes.filter((t) => !type || t.type === type)).sites, [toutes, type]);
  const flotte = siteVu ? (d?.flotte?.parSite?.[siteVu] || 0) : (d?.flotte?.total || 0);
  const conf = useMemo(() => conformite(duSite, flotte, domaine), [duSite, flotte, domaine]);
  const horizon = admin ? (d?.horizonAdministratif || 90) : (d?.horizon || 60);
  const nbStatut = (s) => duSite.filter((t) => s.periodes.includes(t.periode)).length;
  const sous = `${siteVu || "Tous les sites"}${type ? ` · ${TYPES_PREVENTIF[type]?.nom}` : ""}${statut ? ` · ${STATUTS.find((s) => s.k === statut)?.nom}` : ""} · ${horizon} prochains jours`;

  if (exportRef) exportRef.current = d ? { nom: `${admin ? "Planification_administrative" : "Planification_maintenance_preventive"}_${d.aujourdhui}`, lignes: () => lignesExportPreventif(vues, sous, domaine) } : null;

  const ouvrirTache = (t) => (t.type === "plan" ? setPlanEngin(t.engin) : onOuvrir && t.engin ? onOuvrir({ sorte: "engin", id: t.engin }) : undefined);
  const ligneDetail = (t) => ({ cle: t.cle, titre: `${t.engin} · ${TYPES_PREVENTIF[t.type]?.nom || t.type}`, sous: [t.detail, t.date ? `prévu le ${fr(t.date)}` : ""].filter(Boolean).join(" · "),
    valeur: quand(t), groupe: t.site || "Sans site", alerte: t.periode === "retard", Icone: ICONES_TYPE[t.type] || Truck,
    onClick: () => { dt.fermer?.(); ouvrirTache(t); } });
  const voir = (titre, liste) => dt.ouvrir({ titre, sous, vide: "Rien de prévu.", lignes: liste.map(ligneDetail) });
  const voirSaisies = (titre, liste) => dt.ouvrir({ titre, sous: `Mois en cours${siteVu ? ` · ${siteVu}` : ""}`, vide: "Aucune saisie.",
    lignes: liste.map((e) => ({ cle: e.cle, titre: `${e.titre}${e.ticket ? ` · ${e.ticket}` : ""}`, sous: [fr(e.date), e.site, e.detail].filter(Boolean).join(" · "), Icone: e.type === "vidange" ? Droplets : Wrench,
      onClick: onOuvrir && e.cle ? () => onOuvrir({ sorte: "ticket", id: e.cle }) : undefined })) });

  if (planEngin !== null) {
    return <PlanEngins enginDepart={planEngin} libelleRetour="Échéances de maintenance" onBack={() => { setPlanEngin(null); setD(null); setTour((x) => x + 1); }} onToast={onToast}
      onDossier={onOuvrir ? (id) => onOuvrir({ sorte: "engin", id }) : null} />;
  }
  if (erreur) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
        <p>{erreur}</p>
        <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
      </div>
    );
  }
  if (!d) return <ChargementZone texte={admin ? "Calcul des échéances des papiers…" : "Calcul des échéances de maintenance…"} />;

  const part = d.part || {};
  const prev = (part.preventifs || []).filter((e) => !siteVu || e.site === siteVu);
  const pannes = (part.pannes || []).filter((e) => !siteVu || e.site === siteVu);
  const pctPart = prev.length + pannes.length ? Math.round((prev.length / (prev.length + pannes.length)) * 100) : null;
  const couleurConf = conf.pct == null ? "#94A3B8" : conf.pct >= 90 ? "#22C55E" : conf.pct >= 70 ? "#F59E0B" : "#EF4444";

  return (
    <div className="space-y-4">
      {/* 1. Santé de la flotte : taux de conformité et rappels par statut */}
      <section className={`rounded-3xl p-4 text-white shadow-lg bg-gradient-to-br ${admin ? "from-[#13294B] to-[#1F4E79]" : "from-[#0F2A4D] to-ls-blue-700"}`}>
        <div className="flex items-center gap-2 mb-3">
          {admin ? <FileWarning className="w-5 h-5 text-sky-300" /> : <Wrench className="w-5 h-5 text-ls-orange-400" />}
          <h3 className="flex-1 min-w-0 text-[15px] font-black leading-tight">{D.nom}<span className="block text-[11.5px] font-semibold text-blue-100">{D.sous} · {horizon} prochains jours</span></h3>
          <button onClick={() => { setD(null); setTour((x) => x + 1); }} className="shrink-0 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11.5px] font-bold flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" /> Actualiser</button>
        </div>
        <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-center">
          <button onClick={() => voir(admin ? "Engins avec un papier en retard ou sans date" : "Engins avec une échéance en retard",
            duSite.filter((t) => t.periode === "retard" || (admin && t.periode === "a_completer")))}
            className="flex items-center gap-3 text-left mx-auto sm:mx-0">
            <span className="w-24 h-24 rounded-full flex items-center justify-center shrink-0"
              style={{ background: `conic-gradient(${couleurConf} 0 ${conf.pct ?? 0}%, rgba(255,255,255,.15) ${conf.pct ?? 0}% 100%)` }}>
              <span className="w-[76px] h-[76px] rounded-full bg-[#0F2A4D] flex flex-col items-center justify-center">
                <span className="font-chiffres tabular-nums text-[22px] font-black leading-none">{conf.pct == null ? "—" : `${conf.pct}%`}</span>
                <span className="text-[9.5px] text-blue-100 mt-0.5">conformité</span>
              </span>
            </span>
            <span className="min-w-0">
              <b className="block text-[13.5px] leading-tight">{conf.aJour} sur {conf.total} engins</b>
              <span className="block text-[11.5px] text-blue-100 leading-snug">{admin ? "ont tous leurs papiers valables et datés" : "n'ont aucune échéance en retard"}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-sky-200">Voir les autres <ChevronRight className="w-3.5 h-3.5" /></span>
            </span>
          </button>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {STATUTS.map((s) => {
              const n = nbStatut(s); const actif = statut === s.k;
              return (
                <button key={s.k} onClick={() => setStatut(actif ? "" : s.k)}
                  className={`relative rounded-2xl px-3 py-2.5 text-left overflow-hidden transition ${actif ? "bg-white text-slate-900 ring-2 ring-ls-orange-400" : "bg-white/10 hover:bg-white/20"} ${s.k === "a_completer" ? "col-span-2 sm:col-span-1" : ""}`}>
                  <span className="absolute left-0 top-0 bottom-0 w-1.5" style={{ background: s.couleur }} />
                  <span className="flex items-center gap-1.5"><s.Icone className="w-4 h-4" style={{ color: actif ? s.couleur : undefined }} />
                    <span className="font-chiffres tabular-nums text-2xl font-black leading-none">{n}</span></span>
                  <span className="block text-[12px] font-bold mt-1 leading-tight">{s.nom}</span>
                  <span className={`block text-[10.5px] leading-tight ${actif ? "text-slate-500" : "text-blue-100"}`}>{actif ? "Filtre actif · toucher pour retirer" : s.sous}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
      {dt.fenetre}

      {/* 2. Filtres : recherche, site, type */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="grid sm:grid-cols-2 gap-2">
          <Recherche value={q} onChange={setQ} placeholder="Rechercher un engin (plaque, marque)…" />
          <Select value={siteVu} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
            <option value="">Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {[{ k: "", nom: "Tout" }, ...types].map((t) => {
            const I = t.k ? ICONES_TYPE[t.k] : Filter; const n = t.k ? toutes.filter((x) => x.type === t.k && (!siteVu || x.site === siteVu)).length : toutes.filter((x) => !siteVu || x.site === siteVu).length;
            return (
              <button key={t.k || "tout"} onClick={() => setType(t.k)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold flex items-center gap-1.5 border ${type === t.k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-transparent shadow" : "bg-white text-[#0B1E45] border-slate-200"}`}>
                <I className="w-3.5 h-3.5" />{t.nom}<span className={`font-chiffres rounded-full px-1.5 text-[10.5px] ${type === t.k ? "bg-white/25" : "bg-slate-100 text-slate-600"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        {(statut || q) && (
          <button onClick={() => { setStatut(""); setQ(""); }} className="w-full rounded-xl bg-ls-blue-50 border border-ls-blue-100 py-2 text-[12.5px] font-bold text-ls-blue-800 flex items-center justify-center gap-1.5">
            <X className="w-4 h-4" /> Retirer les filtres ({vues.length} échéance(s) affichée(s))
          </button>
        )}
      </div>

      {!admin && (
        <button onClick={() => setPlanEngin("")} className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 p-3 text-left text-white shadow flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><ClipboardList className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0"><b className="block text-[14px]">Plan complet par engin</b><span className="block text-[11.5px] text-emerald-50">Tous les points à contrôler ou changer, quand et par qui ; noter les travaux faits</span></span>
          <ChevronRight className="w-5 h-5 shrink-0" />
        </button>
      )}

      {/* 3. Répartition */}
      <div className={`grid gap-4 ${admin ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
        {!admin && (
          <Carte titre="Part du préventif ce mois" Icone={PieChart} classe="bg-emerald-50 text-emerald-700">
            <p className="text-xs text-slate-500 -mt-2">Entretiens faits comparés aux pannes déclarées</p>
            <div className="flex items-center gap-4">
              <div className="w-24 h-24 rounded-full flex items-center justify-center shrink-0"
                style={{ background: `conic-gradient(#16A34A 0 ${pctPart ?? 0}%, #F26B5B ${pctPart ?? 0}% 100%)` }}>
                <span className="w-[72px] h-[72px] rounded-full bg-white flex items-center justify-center font-chiffres tabular-nums text-xl font-black text-slate-900">{pctPart == null ? "—" : `${pctPart} %`}</span>
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <button onClick={() => voirSaisies("Entretiens faits ce mois", prev)} className="w-full flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2 text-left">
                  <span className="font-chiffres tabular-nums font-black text-emerald-700 w-7">{prev.length}</span><span className="flex-1 text-[12.5px] font-bold">entretiens faits</span><ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
                <button onClick={() => voirSaisies("Pannes déclarées ce mois", pannes)} className="w-full flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-left">
                  <span className="font-chiffres tabular-nums font-black text-red-700 w-7">{pannes.length}</span><span className="flex-1 text-[12.5px] font-bold">pannes déclarées</span><ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>
            <p className="text-[11.5px] text-slate-500">Plus cette part monte, moins les camions s'arrêtent en panne.</p>
          </Carte>
        )}

        <Carte titre={admin ? "Par document" : "Par type de travail"} Icone={admin ? FileText : Wrench} classe={admin ? "bg-ls-blue-50 text-ls-blue-700" : "bg-amber-50 text-amber-700"}>
          <div className="space-y-2">
            {types.map((t) => {
              const liste = toutes.filter((x) => x.type === t.k && (!siteVu || x.site === siteVu)); const I = ICONES_TYPE[t.k];
              return (
                <button key={t.k} onClick={() => voir(t.nom, liste)} className="w-full rounded-2xl border border-slate-200 bg-white p-2.5 text-left space-y-1.5">
                  <span className="flex items-center gap-2">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${COULEURS_TYPE[t.k]}`}><I className="w-4 h-4" /></span>
                    <span className="flex-1 min-w-0 text-[13px] font-black text-[#0B1E45]">{t.nom}</span>
                    <span className="font-chiffres tabular-nums text-lg font-black">{liste.length}</span>
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  </span>
                  <BarreEmpilee liste={liste} />
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
                    {STATUTS.map((s) => { const n = liste.filter((x) => s.periodes.includes(x.periode)).length; return n ? <span key={s.k} className="flex items-center gap-1"><i className="w-2 h-2 rounded-full inline-block" style={{ background: s.couleur }} />{n} {s.nom.toLowerCase()}</span> : null; })}
                  </span>
                </button>
              );
            })}
          </div>
        </Carte>

        <Carte titre="Par site" Icone={MapPin} classe="bg-ls-blue-50 text-ls-blue-700">
          <Tableau cle={(l) => l.site} lignes={resumeSites} largeurMin={280} vide="Rien de prévu." onLigne={(l) => { const s = l.site === "Sans site" ? "" : l.site; retenirSite(s); setSite(s); }}
            colonnes={[
              { titre: "Site", rendu: (l) => <span className={`font-black mot-entier ${l.site === siteVu ? "text-ls-orange-600" : "text-[#0B1E45]"}`}>{l.site}</span> },
              { titre: "Retard", classe: "text-right", rendu: (l) => <span className={`font-chiffres font-black ${l.retard ? "text-red-600" : "text-slate-400"}`}>{l.retard}</span> },
              { titre: "7 j", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.semaine}</span> },
              admin ? { titre: "Sans date", classe: "text-right", rendu: (l) => <span className={`font-chiffres ${l.a_completer ? "text-slate-700 font-bold" : "text-slate-400"}`}>{l.a_completer}</span> }
                : { titre: "Total", classe: "text-right", rendu: (l) => <span className="font-chiffres font-bold">{l.total}</span> },
            ]} />
          <p className="text-xs text-slate-500 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un site pour n'afficher que lui.</p>
        </Carte>
      </div>

      {/* 4. Liste des rappels, statut par statut */}
      <div className="flex items-center gap-2 px-1">
        <CalendarClock className="w-5 h-5 text-ls-blue-600" />
        <h3 className="flex-1 text-[15px] font-black text-[#0B1E45]">{admin ? "Échéances des papiers" : "Échéances de maintenance"} · {vues.length}</h3>
      </div>
      {STATUTS.map((s) => {
        const liste = vues.filter((t) => s.periodes.includes(t.periode));
        if (!liste.length) return null;
        const tout = ouverts[s.k] || liste.length <= PAR_STATUT;
        return (
          <section key={s.k} className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <button onClick={() => voir(s.nom, liste)} className={`w-full flex items-center gap-2 px-3 py-2.5 text-left border-b border-slate-100 ${s.fond}`}>
              <s.Icone className={`w-4 h-4 ${s.texte}`} />
              <b className={`flex-1 text-[13.5px] ${s.texte}`}>{s.nom}<span className="font-semibold text-slate-500 text-[11.5px]"> · {s.sous}</span></b>
              <span className={`font-chiffres tabular-nums rounded-full px-2 py-0.5 text-[12px] font-black ${s.pastille}`}>{liste.length}</span>
            </button>
            <div className="divide-y divide-slate-100">
              {(tout ? liste : liste.slice(0, PAR_STATUT)).map((t) => <LigneEcheance key={t.cle} t={t} s={s} onClick={() => ouvrirTache(t)} />)}
            </div>
            {!tout && (
              <button onClick={() => setOuverts((o) => ({ ...o, [s.k]: true }))} className="w-full border-t border-slate-100 py-2.5 text-xs font-bold text-ls-blue-700 flex items-center justify-center gap-1">
                <ChevronDown className="w-4 h-4" /> Voir les {liste.length - PAR_STATUT} autres
              </button>
            )}
          </section>
        );
      })}
      {!vues.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          <CalendarClock className="w-8 h-8 mx-auto mb-2 text-slate-300" /> Rien de prévu sur les {horizon} prochains jours pour ce choix.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 flex gap-2">
        <Info className="w-4 h-4 shrink-0 text-ls-blue-600" />
        {admin ? (
          <span>Papiers des engins : visite technique, assurance, carte de transport. Échéance = dernière date saisie (Maintenance, « Documents des engins » ou dossier Flotte), sinon la fiche de départ du parc.
            « À compléter » : aucune date enregistrée pour ce papier ; ajoutez le justificatif avec sa date d'échéance dans le dossier de l'engin.
            La barre montre la part de l'année écoulée (papier valable un an). Conformité = engins dont tous les papiers sont valables et datés. Touchez une ligne pour ouvrir le dossier de l'engin.</span>
        ) : (
          <span>Vidanges : intervalle du plan de maintenance de chaque engin (bennes 10 000 km, Renault, Volvo et DAF 15 000 km ou 1 an, Mercedes 20 000 km ou 1 an, pick-up 5 000 km ou 6 mois, motos 2 000 km ou 1 mois, engins 250 h), date calculée d'après les compteurs pointés par les chauffeurs et saisis dans la Maintenance (moyenne des 30 derniers jours) ;
            la barre montre la part de l'intervalle déjà roulée. Pneus : moins de 3 mm (en retard sous 2 mm). Plan : les autres travaux du plan de chaque engin, une fois notés « faits » une première fois.
            « À compléter » : il manque le compteur de la dernière vidange ou des relevés récents. Les papiers (VT, assurance, carte de transport) sont dans la planification administrative.</span>
        )}
      </div>
    </div>
  );
}

/** Barre empilée des statuts d'une liste de rappels */
function BarreEmpilee({ liste }) {
  if (!liste.length) return <span className="block h-2 rounded-full bg-slate-100" />;
  return (
    <span className="flex h-2 rounded-full overflow-hidden bg-slate-100">
      {STATUTS.map((s) => { const n = liste.filter((x) => s.periodes.includes(x.periode)).length; return n ? <i key={s.k} style={{ width: `${(n / liste.length) * 100}%`, background: s.couleur }} /> : null; })}
    </span>
  );
}

/** Une échéance : engin, travail, barre d'avancement, quand */
function LigneEcheance({ t, s, onClick }) {
  const I = ICONES_TYPE[t.type] || Truck;
  const e = getEngin(t.engin);
  const pct = t.avancement == null ? null : Math.min(100, Math.round(t.avancement * 100));
  return (
    <button onClick={onClick} className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex gap-3 min-w-0">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${COULEURS_TYPE[t.type]}`}><I className="w-5 h-5" /></span>
      <span className="flex-1 min-w-0 space-y-1">
        <span className="flex items-start gap-2">
          <span className="flex-1 min-w-0">
            <b className="font-mono text-[13.5px] text-slate-900 whitespace-nowrap">{t.engin}</b>
            <span className="block text-[11.5px] text-slate-500 mot-entier">{[e?.marque || t.marque, t.site].filter(Boolean).join(" · ") || "—"}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-black ${s.pastille}`}>{quand(t)}</span>
            {t.date && <span className="block text-[10.5px] text-slate-500 mt-0.5">{t.periode === "retard" && t.j < 0 ? "depuis le" : "le"} {fr(t.date)}</span>}
          </span>
        </span>
        <span className="block text-[12px] text-slate-700 leading-snug mot-entier"><b>{TYPES_PREVENTIF[t.type]?.nom}</b> · {t.detail}</span>
        {pct != null && (
          <span className="flex items-center gap-2">
            <span className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"><i className={`block h-full ${s.barre}`} style={{ width: `${pct}%` }} /></span>
            <span className="font-chiffres tabular-nums text-[10.5px] text-slate-500 w-9 text-right">{pct} %</span>
          </span>
        )}
      </span>
    </button>
  );
}
