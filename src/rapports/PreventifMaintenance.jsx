// =====================================================================
// Onglet « Préventif » du rapport de la Maintenance (v516, Mme SOULAMA, 20/12/2026 : « ajouter dans ce module
// maintenance un onglet planification préventive »). Ce qui doit être fait avant la panne, sur 60 jours : vidanges,
// papiers (visite technique, assurance, carte de transport), pneus à remplacer ; rangé par période, par site et par
// type ; part du préventif du mois. Tout chiffre se touche ; chaque ligne ouvre le dossier du camion.
// Logique : functions/shared/maintenance/preventif.js ; commande planPreventifMaintenance (rapports-maintenance.js).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import { CalendarClock, Droplets, FileText, ShieldCheck, CreditCard, Disc, MapPin, RefreshCw, Truck, ChevronRight, ChevronDown, Info, Wrench, PieChart, ClipboardList } from "lucide-react";
import PlanEngins from "../maintenance/PlanEngins";
import { ChargementZone, ValeurAjustee } from "../habillage";
import { Carte } from "../caisse/ui";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { TYPES_PREVENTIF, GROUPES_PREVENTIF, PERIODES_PREVENTIF, resumePreventif, lignesExportPreventif } from "../../functions/shared/maintenance/preventif.js";

const fr = (d) => String(d || "").split("-").reverse().join("/");
const ICONES_TYPE = { vidange: Droplets, vt: FileText, assurance: ShieldCheck, carte_transport: CreditCard, pneu: Disc, plan: ClipboardList };
const COULEURS_TYPE = { vidange: "bg-amber-50 text-amber-700", vt: "bg-ls-blue-50 text-ls-blue-700", assurance: "bg-indigo-50 text-indigo-700", carte_transport: "bg-sky-50 text-sky-700", pneu: "bg-slate-100 text-slate-700", plan: "bg-emerald-50 text-emerald-700" };
/** Couleurs des périodes : fond de la tuile, texte, liseré de la carte */
const COULEURS_PERIODE = {
  retard: ["bg-red-50 border-red-200", "text-red-700", "border-l-red-500"],
  semaine: ["bg-orange-50 border-orange-200", "text-orange-700", "border-l-orange-500"],
  suivante: ["bg-amber-50 border-amber-200", "text-amber-800", "border-l-amber-400"],
  mois: ["bg-ls-blue-50 border-ls-blue-100", "text-ls-blue-700", "border-l-ls-blue-500"],
  plus_tard: ["bg-emerald-50 border-emerald-100", "text-emerald-700", "border-l-emerald-500"],
  a_completer: ["bg-slate-50 border-slate-200", "text-slate-600", "border-l-slate-300"],
};
const quand = (t) => (t.periode === "a_completer" ? "À compléter" : t.periode === "retard" ? (t.j < 0 ? `Depuis ${-t.j} j` : "Maintenant") : t.j === 0 ? "Aujourd'hui" : `Dans ${t.j} j`);
const PAR_PERIODE = 12;

export default function PreventifMaintenance({ onToast, onOuvrir, exportRef }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [groupe, setGroupe] = useState("");
  const [ouverts, setOuverts] = useState({});
  const [planEngin, setPlanEngin] = useState(null); // null : calendrier ; "" : liste des engins ; plaque : plan de l'engin
  const dt = useDetail();

  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("planPreventifMaintenance", {}).then((r) => { if (vivant) setD(r); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]);

  const toutes = d?.taches || [];
  const sites = useMemo(() => [...new Set(toutes.map((t) => t.site).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [toutes]);
  const siteVu = site && sites.includes(site) ? site : "";
  const duSite = useMemo(() => toutes.filter((t) => !siteVu || t.site === siteVu), [toutes, siteVu]);
  const vues = useMemo(() => duSite.filter((t) => !groupe || TYPES_PREVENTIF[t.type]?.groupe === groupe), [duSite, groupe]);
  const resume = useMemo(() => resumePreventif(vues), [vues]);
  const resumeSites = useMemo(() => resumePreventif(toutes.filter((t) => !groupe || TYPES_PREVENTIF[t.type]?.groupe === groupe)).sites, [toutes, groupe]);
  const sous = `${siteVu || "Tous les sites"}${groupe ? ` · ${GROUPES_PREVENTIF.find((g) => g.k === groupe)?.nom}` : ""} · 60 prochains jours`;

  if (exportRef) exportRef.current = d ? { nom: `Planification_preventive_${d.aujourdhui}`, lignes: () => lignesExportPreventif(vues, sous) } : null;

  const ligneDetail = (t) => ({ cle: t.cle, titre: `${t.engin} · ${TYPES_PREVENTIF[t.type]?.nom || t.type}`, sous: [t.detail, t.date ? `prévu le ${fr(t.date)}` : ""].filter(Boolean).join(" · "),
    valeur: quand(t), groupe: siteVu ? PERIODES_PREVENTIF.find((p) => p.k === t.periode)?.nom : t.site || "Sans site", alerte: t.periode === "retard",
    Icone: ICONES_TYPE[t.type] || Truck, onClick: t.type === "plan" ? () => { dt.fermer(); setPlanEngin(t.engin); } : onOuvrir && t.engin ? () => onOuvrir({ sorte: "engin", id: t.engin }) : undefined });
  const voir = (titre, liste) => dt.ouvrir({ titre, sous, vide: "Rien de prévu.", lignes: liste.map(ligneDetail) });
  const voirSaisies = (titre, liste) => dt.ouvrir({ titre, sous: `Mois en cours${siteVu ? ` · ${siteVu}` : ""}`, vide: "Aucune saisie.",
    lignes: liste.map((e) => ({ cle: e.cle, titre: `${e.titre}${e.ticket ? ` · ${e.ticket}` : ""}`, sous: [fr(e.date), e.site, e.detail].filter(Boolean).join(" · "), Icone: e.type === "vidange" ? Droplets : Wrench,
      onClick: onOuvrir && e.cle ? () => onOuvrir({ sorte: "ticket", id: e.cle }) : undefined })) });

  if (planEngin !== null) {
    return <PlanEngins enginDepart={planEngin} libelleRetour="Planification préventive" onBack={() => { setPlanEngin(null); setD(null); setTour((x) => x + 1); }} onToast={onToast}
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
  if (!d) return <ChargementZone texte="Calcul de la planification préventive…" />;

  const part = d.part || {};
  const prev = (part.preventifs || []).filter((e) => !siteVu || e.site === siteVu);
  const pannes = (part.pannes || []).filter((e) => !siteVu || e.site === siteVu);
  const pctPart = prev.length + pannes.length ? Math.round((prev.length / (prev.length + pannes.length)) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="grid sm:grid-cols-[1fr_auto] gap-2">
          <Select value={siteVu} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
            <option value="">Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <button onClick={() => { setD(null); setTour((x) => x + 1); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-ls-blue-700 flex items-center justify-center gap-1.5"><RefreshCw className="w-4 h-4" /> Actualiser</button>
        </div>
        <div className="grid grid-cols-5 gap-1 p-1 rounded-full bg-slate-100">
          {[["", "Tout"], ...GROUPES_PREVENTIF.map((g) => [g.k, g.nom])].map(([k, l]) => (
            <button key={k || "tout"} onClick={() => setGroupe(k)} className={`py-2 rounded-full text-[11.5px] sm:text-[12.5px] font-black ${groupe === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>{l}</button>
          ))}
        </div>
      </div>

      <button onClick={() => setPlanEngin("")} className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 p-3 text-left text-white shadow flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><ClipboardList className="w-5 h-5" /></span>
        <span className="flex-1 min-w-0"><b className="block text-[14px]">Plan complet par engin</b><span className="block text-[11.5px] text-emerald-50">Tous les points à contrôler ou changer, quand et par qui ; noter les travaux faits</span></span>
        <ChevronRight className="w-5 h-5 shrink-0" />
      </button>

      {/* Bandeau : les six périodes */}
      <section className="rounded-3xl bg-gradient-to-br from-[#0F2A4D] to-ls-blue-700 p-4 text-white shadow-lg">
        <div className="flex items-center gap-2 mb-3">
          <CalendarClock className="w-5 h-5 text-ls-orange-400" />
          <h3 className="flex-1 text-[15px] font-black">Planification préventive · {resume.total} tâche(s)</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PERIODES_PREVENTIF.map((p) => {
            const n = resume.periodes[p.k];
            return (
              <button key={p.k} onClick={() => voir(p.nom, vues.filter((t) => t.periode === p.k))}
                className={`rounded-2xl px-3 py-2.5 text-left ${p.k === "retard" && n ? "bg-red-500/90" : "bg-white/10 hover:bg-white/20"}`}>
                <ValeurAjustee className="font-chiffres tabular-nums text-2xl font-black leading-none">{n}</ValeurAjustee>
                <span className="block text-[12px] font-bold mt-1 leading-tight">{p.nom}</span>
                <span className="block text-[10.5px] text-blue-100 leading-tight">{p.sous}</span>
              </button>
            );
          })}
        </div>
      </section>
      {dt.fenetre}

      <div className="grid lg:grid-cols-3 gap-4">
        {/* Part du préventif du mois */}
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

        {/* Par type */}
        <Carte titre="Par type" Icone={Wrench} classe="bg-amber-50 text-amber-700">
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(TYPES_PREVENTIF).map(([k, t]) => {
              const liste = vues.filter((x) => x.type === k); const I = ICONES_TYPE[k];
              const retard = liste.filter((x) => x.periode === "retard").length;
              return (
                <button key={k} onClick={() => voir(t.nom, liste)} className={`rounded-2xl border p-2.5 text-left ${liste.length ? "bg-white border-slate-200" : "bg-slate-50 border-slate-100"}`}>
                  <span className={`inline-flex w-8 h-8 rounded-lg items-center justify-center ${COULEURS_TYPE[k]}`}><I className="w-4 h-4" /></span>
                  <span className="block font-chiffres tabular-nums text-xl font-black mt-1">{liste.length}</span>
                  <span className="block text-[12px] font-bold text-slate-700 leading-tight">{t.nom}</span>
                  {retard > 0 && <span className="block text-[11px] font-bold text-red-600">dont {retard} en retard</span>}
                </button>
              );
            })}
          </div>
        </Carte>

        {/* Par site */}
        <Carte titre="Par site" Icone={MapPin} classe="bg-ls-blue-50 text-ls-blue-700">
          <Tableau cle={(l) => l.site} lignes={resumeSites} largeurMin={280} vide="Rien de prévu." onLigne={(l) => { retenirSite(l.site === "Sans site" ? "" : l.site); setSite(l.site === "Sans site" ? "" : l.site); }}
            colonnes={[
              { titre: "Site", rendu: (l) => <span className={`font-black mot-entier ${l.site === siteVu ? "text-ls-orange-600" : "text-[#0B1E45]"}`}>{l.site}</span> },
              { titre: "Retard", classe: "text-right", rendu: (l) => <span className={`font-chiffres font-black ${l.retard ? "text-red-600" : "text-slate-400"}`}>{l.retard}</span> },
              { titre: "7 j", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.semaine}</span> },
              { titre: "Total", classe: "text-right", rendu: (l) => <span className="font-chiffres font-bold">{l.total}</span> },
            ]} />
          <p className="text-xs text-slate-500 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un site pour n'afficher que lui.</p>
        </Carte>
      </div>

      {/* Calendrier : période par période */}
      {PERIODES_PREVENTIF.map((p) => {
        const liste = vues.filter((t) => t.periode === p.k);
        if (!liste.length) return null;
        const [fond, texte, lisere] = COULEURS_PERIODE[p.k];
        const tout = ouverts[p.k] || liste.length <= PAR_PERIODE;
        return (
          <section key={p.k} className="space-y-2">
            <button onClick={() => voir(p.nom, liste)} className={`w-full flex items-center gap-2 rounded-2xl border px-3 py-2 text-left ${fond}`}>
              <span className={`font-chiffres tabular-nums text-lg font-black ${texte}`}>{liste.length}</span>
              <span className="flex-1 min-w-0"><b className={`block text-[14px] ${texte}`}>{p.nom}</b><span className="block text-[11px] text-slate-500">{p.sous}</span></span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {(tout ? liste : liste.slice(0, PAR_PERIODE)).map((t) => {
                const I = ICONES_TYPE[t.type] || Truck;
                return (
                  <button key={t.cle} onClick={() => (t.type === "plan" ? setPlanEngin(t.engin) : onOuvrir?.({ sorte: "engin", id: t.engin }))}
                    className={`rounded-2xl border border-slate-200 border-l-4 ${lisere} bg-white p-3 text-left shadow-sm flex gap-2.5 min-w-0`}>
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${COULEURS_TYPE[t.type]}`}><I className="w-4 h-4" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2">
                        <b className="font-mono text-[13px] text-slate-900 whitespace-nowrap">{t.engin}</b>
                        <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-black ${fond} ${texte}`}>{quand(t)}</span>
                      </span>
                      <span className="block text-[12px] font-bold text-slate-700">{TYPES_PREVENTIF[t.type]?.nom}{t.site ? ` · ${t.site}` : ""}</span>
                      <span className="block text-[11.5px] text-slate-500 leading-snug mot-entier">{t.detail}</span>
                      {t.date && t.periode !== "retard" && <span className="block text-[11px] text-slate-500">Prévu le {fr(t.date)}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            {!tout && (
              <button onClick={() => setOuverts((o) => ({ ...o, [p.k]: true }))} className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-ls-blue-700 flex items-center justify-center gap-1">
                <ChevronDown className="w-4 h-4" /> Voir les {liste.length - PAR_PERIODE} autres
              </button>
            )}
          </section>
        );
      })}
      {!vues.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          <CalendarClock className="w-8 h-8 mx-auto mb-2 text-slate-300" /> Rien de prévu sur les 60 prochains jours pour ce choix.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 flex gap-2">
        <Info className="w-4 h-4 shrink-0 text-ls-blue-600" />
        <span>Vidanges : intervalle du plan de maintenance de chaque engin (bennes 10 000 km, Renault, Volvo et DAF 15 000 km ou 1 an, Mercedes 20 000 km ou 1 an, pick-up 5 000 km ou 6 mois, motos 2 000 km ou 1 mois, engins 250 h), date calculée d'après les compteurs pointés par les chauffeurs et saisis dans la Maintenance (moyenne des 30 derniers jours).
          Papiers : dernière échéance saisie (Maintenance ou dossier Flotte), sinon la fiche de départ. Pneus : moins de 3 mm (en retard sous 2 mm). Plan : les autres travaux du plan de chaque engin, une fois notés « faits » une première fois.
          « À compléter » : il manque le compteur de la dernière vidange ou des relevés récents. Touchez une carte pour ouvrir le dossier du camion.</span>
      </div>
    </div>
  );
}
