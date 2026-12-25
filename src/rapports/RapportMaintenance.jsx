// =====================================================================
// RAPPORT DE LA MAINTENANCE (v515, Mme SOULAMA, 19/12/2026 : « pareil pour Boris et Loïc, un rapport d'activité basé sur la
// maintenance » ; indicateurs validés : « tout est parfait »). Chaque jour à 7 h (urgences du jour et bilan d'hier) et à
// 19 h (point du jour), et le cumul du mois. Six rubriques : urgences, disponibilité, pièces et achats, préventif,
// discipline de l'équipe, coûts. Tout chiffre se touche ; chaque ligne ouvre son ticket, son camion ou sa demande.
// v516 (20/12/2026) : présentation de la maquette validée par Mme SOULAMA (bandeau photo, cercle de disponibilité,
// urgences en tuiles, circuit des achats, coûts en barres) ; onglet « Préventif » (planification préventive sur 60 jours).
// Logique : functions/shared/rapports/maintenance.js ; serveur : functions/rapports-maintenance.js.
// =====================================================================
import BoutonsExport from "../ExportRapport";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Wrench, AlertTriangle, Truck, Gauge, Package, CalendarClock, ClipboardCheck, Wallet, MapPin, RefreshCw, Radio, Lightbulb, Clock,
  Sun, Moon, CalendarDays, ChevronRight, UserX, Timer, ShieldAlert, Repeat, FileWarning, Disc, Camera, Stethoscope, Hourglass, Boxes, ShoppingCart, Trophy,
  Users, ArrowRight, BarChart3, Info, Target, ListOrdered,
} from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, ValeurAjustee } from "../habillage";
import { Carte } from "../caisse/ui";
import { Tuile } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { IllustrationMaintenance } from "../IllustrationsModules";
import PreventifMaintenance from "./PreventifMaintenance";
import {
  indicateursDuSite, lignesExportMaintenance, titreRapportMaintenance, lignesExportMoisMaintenance, titreMoisMaintenance,
} from "../../functions/shared/rapports/maintenance.js";
import {
  explication, etatMaintenance, ETATS_MAINTENANCE, phraseMaintenance, voirCamions, serieDuSite, tableauSites,
} from "../../functions/shared/rapports/maintenance-explications.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const fr = (d) => String(d || "").split("-").reverse().join("/");
const heureDe = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");
const virgule = (n) => String(n ?? 0).replace(".", ",");
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jourLong = (d) => `${JOURS_LONGS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
const jourCourt = (d) => `${JOURS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Montant lisible court : 2,4 M ; 850 000 */
const court = (n) => { const v = Number(n) || 0; return v >= 1e5 ? `${virgule(Math.round(v / 1e5) / 10)} M` : Math.round(v).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " "); };
const montantDe = (s) => Number(String(s || "").replace(/[^0-9]/g, "")) || 0;

/** Icône et teinte de chaque indicateur */
const DECO = {
  sans_affectation: [UserX, "rose"], immo_48h: [Timer, "rose"], contestees: [ShieldAlert, "rose"], roulantes: [Truck, "orange"], hse_refus: [ShieldAlert, "orange"], a_mettre_a_jour: [AlertTriangle, "orange"],
  disponibilite: [Gauge, "bleu"], ouvertes: [Wrench, "rose"], declarees: [Wrench, "orange"], cloturees: [ClipboardCheck, "vert"], mttr: [Clock, "violet"], repetitives: [Repeat, "rose"],
  visa_technique: [ClipboardCheck, "bleu"], bloquees_circuit: [Hourglass, "ambre"], payees_non_recues: [Package, "orange"], recues_non_posees: [Boxes, "orange"],
  attente_piece: [Hourglass, "ardoise"], ecarts: [AlertTriangle, "ardoise"], ruptures: [Boxes, "ardoise"], troisieme_achat: [ShoppingCart, "rose"],
  vidanges_retard: [CalendarClock, "rose"], vidanges_semaine: [CalendarClock, "orange"], papiers: [FileWarning, "bleu"], pneus_uses: [Disc, "bleu"], lots_sans_series: [Disc, "violet"],
  sites_silencieux: [MapPin, "violet"], photos: [Camera, "violet"], diagnostics: [Stethoscope, "violet"], a_confirmer: [ClipboardCheck, "violet"],
  cout_jour: [Wallet, "vert"], cout_mois: [Wallet, "bleu"], top_couts: [Trophy, "orange"],
};
/** Fond et texte d'une tuile selon sa teinte (gris quand il n'y a rien) */
const TEINTES = {
  rose: ["bg-red-50 border-red-100", "text-red-700"], orange: ["bg-orange-50 border-orange-100", "text-orange-700"], ambre: ["bg-amber-50 border-amber-100", "text-amber-800"],
  bleu: ["bg-ls-blue-50 border-ls-blue-100", "text-ls-blue-700"], violet: ["bg-violet-50 border-violet-100", "text-violet-700"], vert: ["bg-emerald-50 border-emerald-100", "text-emerald-700"],
  ardoise: ["bg-slate-50 border-slate-200", "text-slate-800"],
};
const teinteDe = (t, n) => (n ? TEINTES[t] || TEINTES.ardoise : ["bg-slate-50 border-slate-100", "text-slate-400"]);
const ICONES_LIEN = { ticket: Wrench, panne: Wrench, engin: Truck, demande: ShoppingCart, stock: Boxes, lot: Disc, site: MapPin };

export default function RapportMaintenance({ session, onMenu, onToast, onOuvrir, integre = false, haut = null }) {
  const [vueDemandee] = useState(() => {
    try { const v = JSON.parse(sessionStorage.getItem("ls-vue-rapport_maintenance") || "null"); sessionStorage.removeItem("ls-vue-rapport_maintenance"); return v; }
    catch { return null; }
  });
  const [onglet, setOnglet] = useState(["mois", "preventif", "administratif"].includes(vueDemandee) ? vueDemandee : "jour");
  const [liste, setListe] = useState(null);
  const [choix, setChoix] = useState(vueDemandee === "direct" ? "direct" : "");
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState("");
  const [tour, setTour] = useState(0);
  const exportMois = useRef(null);
  const exportPrev = useRef(null);
  const exportAdmin = useRef(null);
  const dt = useDetail();
  const direction = session?.roleCaisse === "DG" || session?.support;
  const estBoris = session?.roleCaisse === "TECH";

  useEffect(() => {
    let vivant = true;
    appeler("listerRapportsMaintenance", {}).then((res) => {
      if (!vivant) return;
      setListe(res.liste || []);
      if (!choix) setChoix(res.liste?.[0]?.id || "direct");
    }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!choix) return undefined;
    let vivant = true;
    setR(null); setErreur("");
    const [date, moment] = choix === "direct" ? ["", "soir"] : choix.split("_");
    appeler("rapportMaintenance", choix === "direct" ? { direct: true } : { date, moment })
      .then((res) => { if (vivant) setR(res.rapport); })
      .catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [choix, tour]);

  const recalculer = async () => {
    if (!r || r.direct) { setTour((x) => x + 1); return; }
    try { await appeler("genererRapportMaintenance", { date: r.date, moment: r.moment }); setTour((x) => x + 1); onToast?.("Rapport recalculé"); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  // Téléchargement PDF ou Excel (21/12/2026) : le rapport de l'onglet affiché
  const exportSource = () => (onglet === "mois" ? exportMois.current : onglet === "preventif" ? exportPrev.current : onglet === "administratif" ? exportAdmin.current
    : r ? { nom: `Rapport_maintenance_${r.date}_${r.moment}`, lignes: () => lignesExportMaintenance(r) } : null);

  const options = useMemo(() => {
    const l = (liste || []).map((x) => ({ id: x.id, titre: x.titre }));
    if (choix && choix !== "direct" && !l.some((x) => x.id === choix)) { const [date, moment] = choix.split("_"); l.unshift({ id: choix, titre: titreRapportMaintenance({ date, moment }) }); }
    return l;
  }, [liste, choix]);
  const sites = useMemo(() => {
    if (!r) return [];
    const s = new Set(Object.keys(r.indicateurs?.disponibilite?.parSite || {}));
    for (const x of Object.values(r.indicateurs || {})) for (const l of x.lignes || []) if (l.site) s.add(l.site);
    return [...s].sort((a, b) => a.localeCompare(b, "fr"));
  }, [r]);
  const ind = r ? indicateursDuSite(r, site) : {};
  const sous = r ? `${r.titre}${site ? ` · ${site}` : " · tous les sites"}` : "";
  const voir = (x, libelle) => x && dt.ouvrir({
    titre: libelle || x.libelle, sous: [sous, x.note].filter(Boolean).join(" · "), vide: "Rien à signaler.",
    sens: explication(x.cle)?.sens, faire: explication(x.cle)?.faire,
    lignes: x.lignes.map((l) => ({ ...l, groupe: site ? "" : l.site || "Sans site", Icone: ICONES_LIEN[l.lien?.sorte] || DECO[x.cle]?.[0],
      onClick: l.lien?.id && onOuvrir ? () => onOuvrir(l.lien) : undefined })),
  });
  const urgences = Object.values(ind).filter((x) => x.section === "urgences");
  const nbUrgences = urgences.reduce((s, x) => s + x.lignes.length, 0);
  // Circuit des achats : les demandes bloquées plus loin, séparées par étape
  const partie = (x, re, libelle, cle) => (x ? { ...x, cle, libelle, lignes: x.lignes.filter((l) => re.test(l.sous || "")) } : null);
  const raf = partie(ind.bloquees_circuit, /Tano|administratif/i, "Chez la RAF (Mme Tano)", "chez_raf");
  const dir = partie(ind.bloquees_circuit, /Direction/i, "Chez la Direction", "chez_direction");
  const caisse = partie(ind.bloquees_circuit, /Caisse/i, "Validées, à payer par la Caisse", "chez_caisse");
  const parSite = r?.indicateurs?.disponibilite?.parSite || {};
  const dispoSite = site ? parSite[site] : null;
  const pct = site ? (dispoSite?.total ? Math.round((dispoSite.dispo / dispoSite.total) * 100) : null) : r?.indicateurs?.disponibilite?.pct;
  const sitesDispo = Object.entries(parSite).map(([s, v]) => ({ site: s, ...v, pct: v.total ? Math.round((v.dispo / v.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct);
  const cat = r?.indicateurs?.cout_mois?.parCategorie;
  const totalCat = cat ? (cat.panne || 0) + (cat.entretien || 0) + (cat.autre || 0) : 0;
  const top = ind.top_couts?.lignes || [];
  const maxTop = Math.max(1, ...top.map((l) => montantDe(l.valeur)));
  const [barre, setBarre] = useState(6);
  const serie = r?.serie ? serieDuSite(r.serie, site) : [];
  const maxSerie = Math.max(1, ...serie.map((j) => j.n));
  const totSerie = serie.reduce((t, j) => t + j.n, 0);
  const tableSites = r ? tableauSites(r) : [];
  const nbOuvertes = ind.ouvertes ? ind.ouvertes.lignes.length : site ? null : r?.totaux?.ouverts;
  const etat = ETATS_MAINTENANCE[etatMaintenance(pct, nbUrgences)];
  const { phrase, sous: sousPhrase } = r ? phraseMaintenance({
    dispo: site ? dispoSite?.dispo || 0 : r.totaux?.disponibles || 0, flotte: site ? dispoSite?.total || 0 : r.totaux?.flotte || 0,
    moment: r.moment, direct: r.direct, urgences: nbUrgences, ouvertes: nbOuvertes || 0,
  }) : {};
  const voirJour = (j) => dt.ouvrir({
    titre: `Pannes déclarées le ${jourLong(j.date)}`, sous: site || "Tous les sites", vide: "Aucune panne déclarée ce jour-là.",
    sens: "Camions arrêtés ou signalés ce jour-là.", faire: "Vérifiez qu'un maintenancier est affecté à chacune.",
    lignes: j.lignes.map((l) => ({ ...l, groupe: site ? "" : l.site || "Sans site", Icone: Wrench, onClick: l.lien?.id && onOuvrir ? () => onOuvrir(l.lien) : undefined })),
  });
  const pastille = !r ? "" : r.direct ? "EN DIRECT" : r.moment === "matin" ? "BILAN D'HIER · 7 H" : "POINT DU JOUR · 19 H";

  /** Une ligne cliquable : nombre, libellé, flèche */
  const Ligne = ({ x, libelle, teinte, badge }) => {
    if (!x) return null;
    const n = x.lignes.length;
    const [fond, texte] = teinteDe(teinte || DECO[x.cle]?.[1], n);
    return (
      <button onClick={() => voir(x, libelle)} className={`w-full flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left ${fond}`}>
        <span className={`font-chiffres tabular-nums text-lg font-black w-8 shrink-0 ${texte}`}>{n}</span>
        <span className="flex-1 min-w-0 text-[13px] font-bold text-slate-800 mot-entier leading-tight">{libelle || x.libelle}</span>
        {badge && n > 0 && <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10.5px] font-black text-ls-blue-700 shadow-sm">{badge}</span>}
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
    );
  };
  /** Une tuile cliquable : icône, nombre, libellé */
  const Case = ({ x, libelle, teinte }) => {
    if (!x) return null;
    const n = x.lignes.length;
    const [I, t] = DECO[x.cle] || [Wrench, "bleu"];
    const [fond, texte] = teinteDe(teinte || t, n);
    return (
      <button onClick={() => voir(x, libelle)} className={`rounded-2xl border p-3 text-left flex flex-col gap-1 min-h-[104px] ${fond}`}>
        <I className={`w-5 h-5 ${texte}`} />
        <span className={`font-chiffres tabular-nums text-2xl font-black leading-none mt-1 ${texte}`}>{n}</span>
        <span className="text-[12.5px] font-bold text-slate-800 leading-tight mot-entier">{libelle || x.libelle}</span>
      </button>
    );
  };

  /** Une tuile d'urgence : nombre, ce que ça veut dire, ce qu'il faut faire */
  const CaseUrgence = ({ x }) => {
    const n = x.lignes.length;
    const [I, t] = DECO[x.cle] || [AlertTriangle, "rose"];
    const [fond, texte] = teinteDe(t, n);
    const e = explication(x.cle) || {};
    return (
      <button onClick={() => voir(x, e.court || x.libelle)} className={`rounded-2xl border p-3 text-left flex flex-col gap-1.5 ${fond}`}>
        <span className="flex items-center gap-2">
          <span className={`w-9 h-9 rounded-xl bg-white/80 flex items-center justify-center shrink-0 ${texte}`}><I className="w-5 h-5" /></span>
          <span className={`font-chiffres tabular-nums text-2xl font-black leading-none ${texte}`}>{n}</span>
          <span className="flex-1 min-w-0 text-[13px] font-black text-slate-900 leading-tight mot-entier">{e.court || x.libelle}</span>
        </span>
        {e.sens && <span className="text-[12.5px] text-slate-600 leading-snug">{e.sens}</span>}
        <span className={`text-[12.5px] font-bold leading-snug ${n ? texte : "text-slate-400"}`}>{n ? e.faire : "Rien à faire pour le moment."}</span>
        <span className={`mt-auto self-start rounded-full px-2.5 py-1 text-[11.5px] font-black flex items-center gap-1 ${n ? "bg-white text-ls-blue-700 shadow-sm" : "bg-white/60 text-slate-400"}`}>{voirCamions(n)} {n > 0 && <ChevronRight className="w-3.5 h-3.5" />}</span>
      </button>
    );
  };

  return (
    <div className={integre ? "" : "min-h-screen bg-slate-50 pb-10"}>
      {!integre && <EnTeteModule module="Rapport Maintenance" session={session} onMenu={onMenu} cle="rapport_maintenance" recherche={false} />}
      <main className={integre ? "space-y-4" : "max-w-6xl mx-auto p-4 space-y-4"}>
        {haut}
        <EnTetePage Icone={Wrench} decor={<IllustrationMaintenance />} titre={integre ? "Tableau de bord de la Maintenance" : "Rapport de la Maintenance"} sousTitre={integre ? "Camions qui peuvent travailler, urgences, pannes, pièces et préventif : touchez un chiffre pour voir le détail" : "Chaque jour à 7 h (urgences et bilan d'hier) et à 19 h (point du jour), le cumul du mois, et la planification préventive"}
          action={<BoutonsExport obtenir={exportSource} auteur={session?.nom} rubrique="MAINTENANCE" onToast={onToast} />} />

        {/* v583 : « Préventif » (maintenance) et « Administratif » (papiers) séparés */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
          {[["jour", "Journalier", "Jour", Sun], ["mois", "Mensuel", "Mois", CalendarDays], ["preventif", "Préventif", "Préventif", Wrench], ["administratif", "Administratif", "Papiers", FileWarning]].map(([k, l, c, I]) => (
            <button key={k} onClick={() => setOnglet(k)} className={`py-2.5 rounded-full text-[12px] sm:text-sm font-black flex items-center justify-center gap-1 sm:gap-1.5 ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>
              <I className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="sm:hidden">{c}</span><span className="hidden sm:inline">{l}</span>
            </button>
          ))}
        </div>

        {onglet === "preventif" ? <PreventifMaintenance domaine="maintenance" onToast={onToast} onOuvrir={onOuvrir} exportRef={exportPrev} />
          : onglet === "administratif" ? <PreventifMaintenance domaine="administratif" onToast={onToast} onOuvrir={onOuvrir} exportRef={exportAdmin} />
          : onglet === "mois" ? <MoisMaintenance onToast={onToast} exportRef={exportMois} onOuvrir={onOuvrir}
            onOuvrirJour={(id) => { setChoix(id); setSite(""); setOnglet("jour"); window.scrollTo(0, 0); }} /> : <>
          <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
            <div className="grid sm:grid-cols-2 gap-2">
              <Select value={choix || ""} onChange={(e) => { setChoix(e.target.value); setSite(""); }} aria-label="Rapport" titre="Rapport" icone={Clock} className="w-full">
                <option value="direct">En direct — maintenant</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.titre}</option>)}
              </Select>
              <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
                <option value="">Tous les sites</option>
                {sites.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="flex items-center gap-1 min-w-0">
                {r?.direct ? <><Radio className="w-3.5 h-3.5 text-red-500 shrink-0" /> Calculé à l'instant</>
                  : r ? <>{r.moment === "matin" ? <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" /> : <Moon className="w-3.5 h-3.5 text-ls-blue-600 shrink-0" />} Préparé à {heureDe(r.genereLe)}{r.rattrape ? " (calculé après coup)" : ""}</> : null}
              </span>
              {(r?.direct || direction) && <button onClick={recalculer} className="px-2.5 py-1.5 rounded-full bg-ls-blue-50 text-ls-blue-700 font-bold flex items-center gap-1 shrink-0"><RefreshCw className="w-3.5 h-3.5" />{r?.direct ? "Actualiser" : "Recalculer"}</button>}
            </div>
          </div>

          {erreur ? (
            <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
              <p>{erreur}</p>
              <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
            </div>
          ) : !r ? <ChargementZone texte="Préparation du rapport…" /> : (
            <>
              {/* Bandeau photo : cercle de disponibilité et chiffres de la journée */}
              <section className="relative overflow-hidden rounded-3xl bg-[#0F2A4D] text-white shadow-lg">
                <img src="/banniere-atelier.jpg" alt="" aria-hidden className="absolute inset-y-0 right-0 h-full w-[60%] object-cover object-right" />
                <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(90deg,#0F2A4D 0%,#0F2A4D 50%,rgba(15,42,77,.85) 62%,rgba(15,42,77,.15) 90%)" }} />
                <div className="relative p-4 sm:p-6 flex flex-wrap items-center gap-5">
                  <div className="flex-1 basis-[300px] min-w-0">
                    <span className="inline-block rounded-full bg-ls-orange-500 px-3 py-1 text-[11px] font-black text-[#10233F]">{pastille}</span>
                    <h2 className="mt-2 text-xl sm:text-2xl font-black leading-tight">{site ? `Maintenance · ${site}` : "Rapport d'activité de la Maintenance"}</h2>
                    <p className="text-[13px] text-blue-100 mt-0.5">{r.titre}{site ? "" : " · tous les sites"}</p>
                    <p className="mt-3 text-lg sm:text-[22px] font-bold leading-snug">{phrase}</p>
                    <p className="text-[13.5px] text-blue-100 mt-0.5">{sousPhrase}</p>
                    <span className="mt-2.5 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-black" style={{ background: etat.fond, color: etat.texte }}>
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: etat.texte }} />{etat.mot}{nbUrgences ? ` · ${nbUrgences} urgence${nbUrgences > 1 ? "s" : ""}` : " · aucune urgence"}
                    </span>
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        [ind.declarees, ind.declarees?.lignes.length, r.moment === "matin" && !r.direct ? "pannes déclarées hier" : "pannes déclarées"],
                        [ind.cloturees, ind.cloturees?.lignes.length, "pannes clôturées"],
                        [ind.mttr, ind.mttr?.valeur, "pour réparer (moyenne 30 j)"],
                        [ind.cout_jour, court(ind.cout_jour?.montant), "pièces payées (F)"],
                      ].map(([x, v, l]) => (
                        <button key={l} onClick={() => voir(x)} className="rounded-2xl bg-white/10 hover:bg-white/20 px-3 py-2.5 text-left min-w-0">
                          <ValeurAjustee className="font-chiffres tabular-nums text-2xl font-black leading-none">{v ?? "—"}</ValeurAjustee>
                          <span className="block text-[11px] text-blue-100 leading-tight mt-1">{l}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <button onClick={() => voir(ind.disponibilite, "Camions et engins indisponibles")} aria-label="Voir les camions indisponibles"
                    className="mx-auto shrink-0 w-44 h-44 sm:w-48 sm:h-48 rounded-full flex items-center justify-center shadow-2xl"
                    style={{ background: `conic-gradient(${etat.jauge} 0 ${pct ?? 0}%, rgba(255,255,255,.18) ${pct ?? 0}% 100%)` }}>
                    <span className="w-[136px] h-[136px] sm:w-[150px] sm:h-[150px] rounded-full bg-[#0F2A4D] flex flex-col items-center justify-center text-center">
                      <span className="font-chiffres tabular-nums text-4xl font-black leading-none">{pct == null ? "—" : `${virgule(Math.round(pct))} %`}</span>
                      <span className="text-[12px] text-blue-100 mt-1">disponibles</span>
                      <span className="font-chiffres tabular-nums text-sm font-black mt-1">{ind.disponibilite?.valeur || "—"}</span>
                      <span className="text-[11px] text-orange-200 mt-1 font-bold">Voir les arrêtés</span>
                    </span>
                  </button>
                </div>
              </section>
              {dt.fenetre}

              {/* 1. Urgences */}
              <section className={`rounded-3xl bg-white p-4 shadow-[0_4px_18px_rgba(15,40,90,0.08)] border ${nbUrgences ? "border-red-200" : "border-emerald-200"}`}>
                <div className="flex items-center gap-3 mb-3">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${nbUrgences ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}><AlertTriangle className="w-5 h-5" /></span>
                  <div className="flex-1 min-w-0">
                    <h3 className={`text-[15px] font-black leading-tight ${nbUrgences ? "text-red-800" : "text-emerald-800"}`}>{nbUrgences ? `Urgences : ${nbUrgences} point(s) à traiter maintenant` : "Aucune urgence en ce moment"}</h3>
                    <p className="text-xs text-slate-500">Ce que ça veut dire et ce qu'il faut faire · touchez une tuile pour voir les camions</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {urgences.filter((x) => x.lignes.length).map((x) => <CaseUrgence key={x.cle} x={x} />)}
                </div>
                {urgences.some((x) => !x.lignes.length) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="text-[11.5px] font-bold text-slate-500 self-center">Rien à signaler :</span>
                    {urgences.filter((x) => !x.lignes.length).map((x) => (
                      <button key={x.cle} onClick={() => voir(x, explication(x.cle)?.court)} className="rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-emerald-800">✓ {explication(x.cle)?.court || x.libelle}</button>
                    ))}
                  </div>
                )}
              </section>

              <div className="grid lg:grid-cols-2 gap-4">
                {/* 2a. Graphique des 7 derniers jours */}
                {serie.length > 0 && (
                  <Carte titre="Pannes déclarées sur 7 jours" Icone={BarChart3} classe="bg-orange-50 text-orange-700">
                    <p className="text-xs text-slate-500 -mt-2">{site || "Tous les sites"} · touchez une barre pour voir les pannes du jour</p>
                    <div className="flex items-end gap-1.5 h-40 pt-4">
                      {serie.map((j, i) => (
                        <button key={j.date} onClick={() => { setBarre(i); voirJour(j); }} aria-label={`${jourLong(j.date)} : ${j.n} panne(s)`}
                          className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1">
                          <span className={`font-chiffres tabular-nums text-[13px] font-black ${i === barre ? "text-ls-orange-700" : "text-slate-600"}`}>{j.n}</span>
                          <span className={`w-full max-w-[44px] rounded-t-lg ${i === barre ? "bg-ls-orange-500" : "bg-ls-blue-200"}`} style={{ height: `${Math.max(4, (j.n / maxSerie) * 100)}%` }} />
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5 -mt-2">
                      {serie.map((j, i) => <span key={j.date} className={`flex-1 min-w-0 text-center text-[10.5px] leading-tight ${i === barre ? "font-black text-ls-orange-700" : "text-slate-500"}`}>{jourCourt(j.date)}</span>)}
                    </div>
                    <p className="rounded-xl bg-ls-blue-50 px-3 py-2 text-[13px] text-[#0B1E45] leading-snug">
                      {serie[barre] ? <><b>{jourLong(serie[barre].date)}</b> : {serie[barre].n} panne{serie[barre].n > 1 ? "s" : ""} déclarée{serie[barre].n > 1 ? "s" : ""}. </> : null}
                      Sur 7 jours : {totSerie} au total, soit {virgule(Math.round((totSerie / 7) * 10) / 10)} par jour.
                    </p>
                  </Carte>
                )}

                {/* 2b. Tableau des sites */}
                <Carte titre="Situation par site" Icone={ListOrdered} classe="bg-emerald-50 text-emerald-700" className={serie.length ? "" : "lg:col-span-2"}>
                  <p className="text-xs text-slate-500 -mt-2">Le site le plus en difficulté en haut · touchez un site pour n'afficher que lui</p>
                  <div className="hidden sm:grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_56px_56px] gap-2 px-2 text-[10.5px] font-black text-slate-500">
                    <span>Site</span><span>Peuvent travailler</span><span className="text-right">Pannes</span><span className="text-right">Urgences</span>
                  </div>
                  <div className="space-y-1">
                    {tableSites.map((l) => {
                      const c = l.pct == null ? "bg-slate-300" : l.pct < 70 ? "bg-red-500" : l.pct < 80 ? "bg-ls-orange-500" : "bg-emerald-600";
                      const tx = l.pct == null ? "text-slate-500" : l.pct < 70 ? "text-red-700" : l.pct < 80 ? "text-orange-700" : "text-emerald-800";
                      return (
                        <button key={l.site} onClick={() => setSite(site === l.site ? "" : l.site)}
                          className={`w-full rounded-xl border px-2 py-2 text-left grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_56px_56px] gap-x-2 gap-y-1 items-center ${site === l.site ? "border-ls-blue-300 bg-ls-blue-50" : "border-slate-100 hover:bg-slate-50"}`}>
                          <span className="text-[13px] font-bold text-[#0B1E45] mot-entier leading-tight">{l.site.replace("/", "/\u200B")}</span>
                          <span className="sm:hidden flex gap-1.5 justify-end text-[11px] font-black">
                            <span className={`rounded-full px-2 py-0.5 ${l.ouvertes ? "bg-orange-50 text-orange-700" : "bg-slate-100 text-slate-400"}`}>{ind.ouvertes ? l.ouvertes : "—"} panne{l.ouvertes > 1 ? "s" : ""}</span>
                            {l.urgences > 0 && <span className="rounded-full px-2 py-0.5 bg-red-50 text-red-700">{l.urgences} urg.</span>}
                          </span>
                          <span className="col-span-2 sm:col-span-1 flex items-center gap-2">
                            <span className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden"><span className={`block h-full rounded-full ${c}`} style={{ width: `${l.pct ?? 0}%` }} /></span>
                            <span className={`shrink-0 font-chiffres tabular-nums text-[12.5px] font-black whitespace-nowrap ${tx}`}>{l.total ? `${l.dispo}/${l.total}` : "—"}{l.pct != null ? ` · ${l.pct} %` : ""}</span>
                          </span>
                          <span className={`hidden sm:block text-right font-chiffres tabular-nums text-[13px] font-black ${l.ouvertes ? "text-orange-700" : "text-slate-400"}`}>{ind.ouvertes ? l.ouvertes : "—"}</span>
                          <span className={`hidden sm:block text-right font-chiffres tabular-nums text-[13px] font-black ${l.urgences ? "text-red-700" : "text-slate-400"}`}>{l.urgences}</span>
                        </button>
                      );
                    })}
                    {!tableSites.length && <p className="text-xs text-slate-500">Aucun site.</p>}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-1.5">
                    <Ligne x={ind.ouvertes} libelle={site ? `Pannes ouvertes · ${site}` : "Toutes les pannes ouvertes"} />
                    <Ligne x={ind.repetitives} libelle="Camions à 3 pannes ou plus en 30 jours" />
                  </div>
                  {site && <button onClick={() => setSite("")} className="w-full rounded-xl border border-slate-200 py-2 text-xs font-bold text-ls-blue-700">Revenir à tous les sites</button>}
                </Carte>
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                {/* 3. Pièces et achats */}
                <Carte titre="Pièces et achats" Icone={Package} classe="bg-orange-50 text-orange-700">
                  <p className="text-xs text-slate-500 -mt-2">Où les demandes d'achat sont bloquées</p>
                  <div className="space-y-1.5">
                    <Ligne x={ind.visa_technique} libelle="À viser par M. Boris" teinte="bleu" badge={estBoris ? "Votre tour" : undefined} />
                    <Ligne x={raf} teinte="ardoise" />
                    <Ligne x={dir} teinte="ardoise" />
                    <Ligne x={caisse} teinte="ardoise" />
                    <Ligne x={ind.payees_non_recues} libelle="Payées, pas encore reçues" />
                    <Ligne x={ind.recues_non_posees} libelle="Reçues, pas encore posées" />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
                    {[[ind.attente_piece, "en attente de pièce"], [ind.ecarts, "écarts de réception"], [ind.ruptures, "ruptures de stock"], [ind.troisieme_achat, "3e achat"]].map(([x, l]) => {
                      if (!x) return null;
                      const n = x.lignes.length; const [fond, texte] = teinteDe(DECO[x.cle]?.[1], n);
                      return <button key={l} onClick={() => voir(x)} className={`rounded-xl border px-2 py-2 text-center ${fond}`}><span className={`block font-chiffres tabular-nums font-black ${texte}`}>{n}</span><span className="block text-[11px] text-slate-600 leading-tight">{l}</span></button>;
                    })}
                  </div>
                </Carte>

                {/* 4. Maintenance préventive (v583 : sans les papiers, qui sont dans « Administratif ») */}
                <Carte titre="Maintenance préventive" Icone={CalendarClock} classe="bg-emerald-50 text-emerald-700">
                  <p className="text-xs text-slate-500 -mt-2">Entretien des engins qui arrive à échéance</p>
                  <div className="grid grid-cols-3 gap-2">
                    <Case x={ind.vidanges_retard} libelle="Vidanges en retard" />
                    <Case x={ind.vidanges_semaine} libelle="Vidanges dans 7 jours" />
                    <Case x={ind.pneus_uses} libelle="Pneus sous 3 mm" />
                  </div>
                  <Ligne x={ind.lots_sans_series} libelle="Lots de pneus sans numéros de série" />
                  <button onClick={() => { setOnglet("preventif"); window.scrollTo(0, 0); }} className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 py-2.5 text-[13px] font-black text-white flex items-center justify-center gap-1.5">
                    Planification de la maintenance préventive <ArrowRight className="w-4 h-4" />
                  </button>
                </Carte>
              </div>

              {/* 4 bis. Administratif : papiers des engins, toujours à part de la maintenance */}
              <Carte titre="Administratif : papiers des engins" Icone={FileWarning} classe="bg-sky-50 text-sky-800">
                <p className="text-xs text-slate-500 -mt-2">Visite technique, assurance, carte de transport</p>
                <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-center">
                  <Ligne x={ind.papiers} libelle="Papiers expirés ou à renouveler sous 30 jours" />
                  <button onClick={() => { setOnglet("administratif"); window.scrollTo(0, 0); }} className="rounded-xl bg-gradient-to-r from-[#13294B] to-[#1F4E79] px-4 py-2.5 text-[13px] font-black text-white flex items-center justify-center gap-1.5">
                    Planification administrative <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </Carte>

              <div className="grid lg:grid-cols-3 gap-4">
                {/* 5. Équipe et saisies */}
                <Carte titre="Équipe et saisies" Icone={Users} classe="bg-violet-50 text-violet-700">
                  <p className="text-xs text-slate-500 -mt-2">Ce que les sites n'ont pas fait</p>
                  <div className="space-y-1.5">
                    <Ligne x={ind.sites_silencieux} libelle={r.moment === "matin" && !r.direct ? "Sites sans saisie hier" : "Sites sans saisie aujourd'hui"} />
                    <Ligne x={ind.photos} libelle="Pannes sans photo depuis 7 jours" />
                    <Ligne x={ind.diagnostics} libelle="Diagnostics à compléter" />
                    <Ligne x={ind.a_confirmer} libelle="Réparations pas encore confirmées" />
                  </div>
                </Carte>

                {/* 6. Coûts */}
                <Carte titre="Coûts des pièces" Icone={Wallet} classe="bg-emerald-50 text-emerald-700" className="lg:col-span-2">
                  <p className="text-xs text-slate-500 -mt-2">Pièces payées, en francs CFA · touchez un chiffre pour le détail par camion</p>
                  <div className="flex flex-wrap gap-4">
                    <div className="flex-1 basis-[260px] min-w-0 space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => voir(ind.cout_jour)} className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-left min-w-0">
                          <span className="block text-[11px] text-slate-500">{r.moment === "matin" && !r.direct ? "Hier" : "Aujourd'hui"}</span>
                          <ValeurAjustee className="font-chiffres tabular-nums text-xl font-black text-slate-900">{F(ind.cout_jour?.montant)}</ValeurAjustee>
                        </button>
                        <button onClick={() => voir(ind.cout_mois)} className="rounded-2xl bg-[#0F2A4D] p-3 text-left text-white min-w-0">
                          <span className="block text-[11px] text-blue-100">Depuis le 1er du mois</span>
                          <ValeurAjustee className="font-chiffres tabular-nums text-xl font-black">{F(ind.cout_mois?.montant)}</ValeurAjustee>
                        </button>
                      </div>
                      {totalCat > 0 && (
                        <button onClick={() => voir(ind.cout_mois)} className="w-full text-left">
                          <span className="flex h-4 rounded-full overflow-hidden">
                            <span className="bg-red-500" style={{ width: `${(cat.panne / totalCat) * 100}%` }} />
                            <span className="bg-ls-blue-500" style={{ width: `${(cat.entretien / totalCat) * 100}%` }} />
                            <span className="bg-slate-300" style={{ width: `${(cat.autre / totalCat) * 100}%` }} />
                          </span>
                          <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-slate-600">
                            <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-500 mr-1" />Pannes {court(cat.panne)} ({Math.round((cat.panne / totalCat) * 100)} %)</span>
                            <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-ls-blue-500 mr-1" />Entretien {court(cat.entretien)} ({Math.round((cat.entretien / totalCat) * 100)} %)</span>
                            <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-300 mr-1" />Autres {court(cat.autre)}</span>
                          </span>
                        </button>
                      )}
                    </div>
                    <div className="flex-1 basis-[280px] min-w-0">
                      <button onClick={() => voir(ind.top_couts)} className="text-[13px] font-black text-[#0B1E45] mb-2 flex items-center gap-1"><Trophy className="w-4 h-4 text-ls-orange-600" /> Les 5 camions qui coûtent le plus ce mois</button>
                      <div className="space-y-1.5">
                        {top.map((l) => (
                          <button key={l.cle} onClick={() => l.lien?.id && onOuvrir?.(l.lien)} className="w-full flex items-center gap-2 text-left">
                            <span className="w-28 shrink-0 font-mono text-[12px] font-bold text-slate-900 whitespace-nowrap">{l.titre}</span>
                            <span className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden"><span className="block h-full rounded-full bg-ls-orange-500" style={{ width: `${(montantDe(l.valeur) / maxTop) * 100}%` }} /></span>
                            <span className="w-14 shrink-0 text-right font-chiffres tabular-nums text-[12.5px] font-black whitespace-nowrap">{court(montantDe(l.valeur))}</span>
                          </button>
                        ))}
                        {!top.length && <p className="text-xs text-slate-500">Aucune pièce payée ce mois.</p>}
                      </div>
                    </div>
                  </div>
                </Carte>
              </div>

              {!site && r.points?.length > 0 && (
                <section className="rounded-3xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-500 text-white p-4 sm:p-5 flex gap-3 shadow-lg">
                  <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><Lightbulb className="w-5 h-5" /></span>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-black mb-1.5">{r.moment === "matin" && !r.direct ? "À retenir ce matin" : "À retenir"}</h3>
                    <ul className="space-y-1 text-[13.5px] leading-snug">
                      {r.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-orange-400 shrink-0" /><span>{p}</span></li>)}
                    </ul>
                  </div>
                </section>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1">
                <p><b>État</b> (pannes ouvertes, immobilisations, pièces en attente, préventif) : au moment où le rapport est préparé.</p>
                <p><b>Journée</b> (pannes déclarées et clôturées, dépenses du jour) : {r.moment === "matin" && !r.direct ? "la journée d'hier" : "la journée d'aujourd'hui"}.</p>
                <p><b>Coûts</b> : pièces payées (demandes d'achat de la Maintenance et sorties du stock), séparées entre pannes et entretien.</p>
                <p className="flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Chaque chiffre se touche et ouvre la liste des camions, tickets ou demandes concernés.</p>
              </div>
            </>
          )}
        </>}
      </main>
    </div>
  );
}


/** Onglet Mensuel : additionne les rapports de chaque journée ; les journées manquantes sont calculées une par une */
function MoisMaintenance({ onOuvrirJour, onToast, exportRef, onOuvrir }) {
  const [mois, setMois] = useState("");
  const [proposes, setProposes] = useState([]);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [avance, setAvance] = useState(null);
  const enCours = useRef(false);
  const dt = useDetail();

  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("rapportMensuelMaintenance", mois ? { mois } : {}).then((res) => {
      if (!vivant) return;
      setR(res.rapport); setProposes(res.moisProposes || []);
      if (!mois) setMois(res.mois);
    }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [mois, tour]);

  const manquants = r?.manquants || [];
  useEffect(() => {
    if (!r || !manquants.length || enCours.current) return;
    enCours.current = true;
    let arrete = false;
    (async () => {
      const liste = [...manquants].reverse();
      setAvance({ fait: 0, total: liste.length });
      let erreurs = 0;
      for (let i = 0; i < liste.length && !arrete; i++) {
        try { await appeler("preparerJourMaintenance", { date: liste[i] }); } catch { erreurs++; }
        setAvance({ fait: i + 1, total: liste.length });
      }
      if (arrete) return;
      setAvance(null); enCours.current = false;
      if (erreurs) onToast?.(`${erreurs} journée(s) n'ont pas pu être calculées : réessayez plus tard.`, "err");
      setTour((x) => x + 1);
    })();
    return () => { arrete = true; enCours.current = false; setAvance(null); };
  }, [r?.mois]); // eslint-disable-line react-hooks/exhaustive-deps

  if (exportRef) exportRef.current = r ? { nom: `Rapport_maintenance_${r.mois}`, lignes: () => lignesExportMoisMaintenance(r) } : null;

  if (erreur) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
        <p>{erreur}</p>
        <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
      </div>
    );
  }
  if (!r) return <ChargementZone texte="Préparation du rapport du mois…" />;
  const t = r.totaux;
  const sous = r.titre;
  const lignesJours = (k) => r.jours.map((j) => ({ cle: j.date, titre: jourCourt(j.date), Icone: CalendarDays, alerte: k === "dispo" && j.pctDispo != null && j.pctDispo < 70,
    sous: j.rattrape ? "Calculé après coup (pas d'état du jour)" : `${j.disponibles} / ${j.flotte} disponibles · ${j.ouverts} panne(s) ouverte(s)`,
    valeur: k === "dispo" ? (j.pctDispo == null ? "—" : `${virgule(j.pctDispo)} %`) : k === "decl" ? String(j.declarees) : k === "clot" ? String(j.cloturees) : F(j.coutJour),
    onClick: () => onOuvrirJour?.(`${j.date}_${j.moment}`) }));
  const voir = (titre, lignes, vide = "Rien à afficher.") => dt.ouvrir({ titre, sous, lignes, vide });

  return (
    <div className="space-y-3">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3">
        <Select value={mois} onChange={(e) => { setMois(e.target.value); setR(null); }} aria-label="Mois" titre="Mois" icone={CalendarDays} className="w-full">
          {proposes.map((m) => <option key={m} value={m}>{titreMoisMaintenance(m).replace(/^./, (c) => c.toUpperCase())}</option>)}
        </Select>
      </div>
      {avance && (
        <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50 p-3 text-xs text-ls-blue-900">
          Calcul des journées sans rapport : {avance.fait} / {avance.total}
          <span className="block mt-1.5 h-2 rounded-full bg-white overflow-hidden"><span className="block h-full bg-ls-blue-500 rounded-full" style={{ width: `${Math.round((avance.fait / Math.max(1, avance.total)) * 100)}%` }} /></span>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Tuile libelle="Disponibilité moyenne" valeur={t.pctDispoMoyen == null ? "—" : `${virgule(t.pctDispoMoyen)} %`} sous={`${t.jours} jour(s)`} Icone={Gauge} teinte="bleu" onClick={() => voir("Disponibilité jour par jour", lignesJours("dispo"))} />
        <Tuile libelle="Pannes déclarées" valeur={t.declarees} sous={`${virgule(t.declareesParJour)} par jour`} Icone={Wrench} teinte="orange" onClick={() => voir("Pannes déclarées jour par jour", lignesJours("decl"))} />
        <Tuile libelle="Pannes clôturées" valeur={t.cloturees} sous={t.ouverts != null ? `${t.ouverts} encore ouvertes` : undefined} Icone={ClipboardCheck} teinte="vert" onClick={() => voir("Pannes clôturées jour par jour", lignesJours("clot"))} />
        <Tuile libelle="Durée moyenne de réparation" valeur={t.mttrHeures == null ? "—" : t.mttrHeures >= 48 ? `${virgule(Math.round((t.mttrHeures / 24) * 10) / 10)} j` : `${t.mttrHeures} h`} sous="30 derniers jours" Icone={Clock} teinte="violet" />
        <Tuile libelle="Pièces payées du mois" valeur={F(t.coutMois)} sous={t.parCategorie ? `Pannes ${F(t.parCategorie.panne)}` : undefined} Icone={Wallet} teinte="vert" onClick={() => voir("Pièces payées jour par jour", lignesJours("cout"))} />
        <Tuile libelle="Camions à 3 pannes ou plus" valeur={r.engins.filter((e) => e.pannes >= 3).length} sous="ce mois" Icone={Repeat} teinte="rose" alerte={r.engins.some((e) => e.pannes >= 3)}
          onClick={() => voir("Pannes du mois par camion", r.engins.map((e) => ({ cle: e.immat, titre: e.immat, sous: e.site, groupe: e.pannes >= 3 ? "3 pannes ou plus" : "Moins de 3 pannes",
            valeur: `${e.pannes}`, alerte: e.pannes >= 3, Icone: Truck, onClick: onOuvrir ? () => onOuvrir(e.lien) : undefined })), "Aucune panne ce mois.")} />
      </div>
      {dt.fenetre}
      {r.points?.length > 0 && (
        <Carte titre="Les points à retenir" Icone={Lightbulb}>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {r.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-orange-500 shrink-0" /><span>{p}</span></li>)}
          </ul>
        </Carte>
      )}
      <Carte titre="Jour par jour" Icone={CalendarDays}>
        <Tableau cle={(l) => l.date} lignes={[...r.jours].reverse()} largeurMin={420} onLigne={(l) => onOuvrirJour?.(`${l.date}_${l.moment}`)} vide="Aucun rapport ce mois."
          colonnes={[
            { titre: "Jour", rendu: (l) => <span className="font-bold whitespace-nowrap">{jourCourt(l.date)}</span> },
            { titre: "Dispo.", classe: "text-right", rendu: (l) => <span className={`font-chiffres ${l.pctDispo != null && l.pctDispo < 70 ? "text-red-600 font-black" : ""}`}>{l.pctDispo == null ? "—" : `${virgule(l.pctDispo)} %`}</span> },
            { titre: "Déclarées", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.declarees}</span> },
            { titre: "Clôturées", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.cloturees}</span> },
            { titre: "Pièces", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{F(l.coutJour)}</span> },
          ]} />
        <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un jour pour ouvrir son rapport.</p>
      </Carte>
      {r.sites.length > 0 && (
        <Carte titre="Par site" Icone={MapPin}>
          <Tableau cle={(l) => l.site} lignes={r.sites} largeurMin={360}
            colonnes={[
              { titre: "Site", rendu: (l) => <span className="font-black mot-entier text-[#0B1E45]">{l.site}</span> },
              { titre: "Déclarées", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.declarees}</span> },
              { titre: "Clôturées", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.cloturees}</span> },
              { titre: "Dispo. moy.", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.pctDispo == null ? "—" : `${virgule(l.pctDispo)} %`}</span> },
            ]} />
        </Carte>
      )}
      {r.topCouts.length > 0 && (
        <Carte titre="Les 5 camions qui ont coûté le plus" Icone={Trophy}>
          <div className="space-y-1.5">
            {r.topCouts.map((l, i) => (
              <button key={l.cle} onClick={() => l.lien && onOuvrir?.(l.lien)} className="w-full flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left">
                <span className="w-7 h-7 rounded-full bg-ls-orange-50 text-ls-orange-700 font-black text-xs flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="flex-1 min-w-0"><b className="block mot-entier text-sm text-slate-900">{l.titre}</b>{l.site && <span className="block text-[11px] text-slate-500">{l.site}</span>}</span>
                <b className="font-chiffres tabular-nums whitespace-nowrap">{l.valeur}</b>
              </button>
            ))}
          </div>
        </Carte>
      )}
      {r.manquants.length > 0 && !avance && <p className="text-xs text-slate-500">Journées sans rapport : {r.manquants.map(fr).join(", ")}.</p>}
    </div>
  );
}
