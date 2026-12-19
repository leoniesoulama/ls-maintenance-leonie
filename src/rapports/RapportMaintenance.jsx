// =====================================================================
// RAPPORT DE LA MAINTENANCE (v515, Mme SOULAMA, 19/12/2026 : « pareil pour Boris et Loïc, un rapport d'activité basé sur la
// maintenance » ; indicateurs validés : « tout est parfait »). Chaque jour à 7 h (urgences du jour et bilan d'hier) et à
// 19 h (point du jour), et le cumul du mois. Six rubriques : urgences, disponibilité, pièces et achats, préventif,
// discipline de l'équipe, coûts. Tout chiffre se touche ; chaque ligne ouvre son ticket, son camion ou sa demande.
// Logique : functions/shared/rapports/maintenance.js ; serveur : functions/rapports-maintenance.js.
// =====================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Wrench, AlertTriangle, Truck, Gauge, Package, CalendarClock, ClipboardCheck, Wallet, MapPin, Download, RefreshCw, Radio, Lightbulb, Clock,
  Sun, Moon, CalendarDays, ChevronRight, UserX, Timer, ShieldAlert, Repeat, FileWarning, Disc, Camera, Stethoscope, Hourglass, Boxes, ShoppingCart, Trophy,
} from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, ValeurAjustee } from "../habillage";
import { Carte, telechargerCsv } from "../caisse/ui";
import { Tuile } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { IllustrationMaintenance } from "../IllustrationsModules";
import {
  SECTIONS_MAINTENANCE, indicateursDuSite, lignesExportMaintenance, titreRapportMaintenance, lignesExportMoisMaintenance, titreMoisMaintenance,
} from "../../functions/shared/rapports/maintenance.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const fr = (d) => String(d || "").split("-").reverse().join("/");
const heureDe = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");
const virgule = (n) => String(n ?? 0).replace(".", ",");
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const jourCourt = (d) => `${JOURS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Icône et teinte de chaque indicateur */
const DECO = {
  sans_affectation: [UserX, "rose"], immo_48h: [Timer, "rose"], contestees: [ShieldAlert, "rose"], roulantes: [Truck, "orange"], hse_refus: [ShieldAlert, "rose"], a_mettre_a_jour: [AlertTriangle, "ambre"],
  disponibilite: [Gauge, "bleu"], declarees: [Wrench, "orange"], cloturees: [ClipboardCheck, "vert"], mttr: [Clock, "violet"], repetitives: [Repeat, "rose"],
  visa_technique: [ClipboardCheck, "orange"], bloquees_circuit: [Hourglass, "ambre"], payees_non_recues: [Package, "bleu"], recues_non_posees: [Boxes, "violet"],
  attente_piece: [Hourglass, "rose"], ecarts: [AlertTriangle, "ambre"], ruptures: [Boxes, "rose"], troisieme_achat: [ShoppingCart, "rose"],
  vidanges_retard: [CalendarClock, "rose"], vidanges_semaine: [CalendarClock, "orange"], papiers: [FileWarning, "ambre"], pneus_uses: [Disc, "rose"], lots_sans_series: [Disc, "violet"],
  sites_silencieux: [MapPin, "rose"], photos: [Camera, "ambre"], diagnostics: [Stethoscope, "violet"], a_confirmer: [ClipboardCheck, "bleu"],
  cout_jour: [Wallet, "vert"], cout_mois: [Wallet, "bleu"], top_couts: [Trophy, "orange"],
};
const ICONES_SECTION = { urgences: AlertTriangle, disponibilite: Gauge, pieces: Package, preventif: CalendarClock, discipline: ClipboardCheck, couts: Wallet };
const ICONES_LIEN = { ticket: Wrench, engin: Truck, demande: ShoppingCart, stock: Boxes, lot: Disc, site: MapPin };

export default function RapportMaintenance({ session, onMenu, onToast, onOuvrir }) {
  const [vueDemandee] = useState(() => {
    try { const v = JSON.parse(sessionStorage.getItem("ls-vue-rapport_maintenance") || "null"); sessionStorage.removeItem("ls-vue-rapport_maintenance"); return v; }
    catch { return null; }
  });
  const [onglet, setOnglet] = useState(vueDemandee === "mois" ? "mois" : "jour");
  const [liste, setListe] = useState(null);
  const [choix, setChoix] = useState(vueDemandee === "direct" ? "direct" : "");
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState("");
  const [tour, setTour] = useState(0);
  const exportMois = useRef(null);
  const dt = useDetail();
  const direction = session?.roleCaisse === "DG" || session?.support;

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
  const exporter = () => {
    if (onglet === "mois") { exportMois.current?.(); return; }
    if (!r) return;
    telechargerCsv(`Rapport_maintenance_${r.date}_${r.moment}.csv`, lignesExportMaintenance(r));
    onToast?.("Rapport téléchargé");
  };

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
  const voir = (x) => dt.ouvrir({
    titre: x.libelle, sous: [sous, x.note].filter(Boolean).join(" · "), vide: "Rien à signaler.",
    lignes: x.lignes.map((l) => ({ ...l, groupe: site ? "" : l.site || "Sans site", Icone: ICONES_LIEN[l.lien?.sorte] || DECO[x.cle]?.[0],
      onClick: l.lien?.id && onOuvrir ? () => onOuvrir(l.lien) : undefined })),
  });
  const urgences = Object.values(ind).filter((x) => x.section === "urgences");
  const nbUrgences = urgences.reduce((s, x) => s + x.lignes.length, 0);

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Rapport Maintenance" session={session} onMenu={onMenu} cle="rapport_maintenance" recherche={false} />
      <main className="max-w-4xl mx-auto p-4 space-y-3">
        <EnTetePage Icone={Wrench} decor={<IllustrationMaintenance />} titre="Rapport de la Maintenance" sousTitre="Chaque jour à 7 h (urgences et bilan d'hier) et à 19 h (point du jour), et le cumul du mois : pannes, pièces, préventif, équipe, coûts"
          action={<button onClick={exporter} disabled={onglet === "jour" && !r} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Download className="w-4 h-4" /> Télécharger (Excel)</button>} />

        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
          {[["jour", "Journalier", Sun], ["mois", "Mensuel", CalendarDays]].map(([k, l, I]) => (
            <button key={k} onClick={() => setOnglet(k)} className={`py-2.5 rounded-full text-sm font-black flex items-center justify-center gap-1.5 ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>
              <I className="w-4 h-4" /> {l}
            </button>
          ))}
        </div>

        {onglet === "mois" ? <MoisMaintenance onToast={onToast} exportRef={exportMois} onOuvrir={onOuvrir}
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
              {/* 1. Urgences, en tête */}
              <section className={`rounded-3xl p-3 sm:p-4 shadow-lg text-white ${nbUrgences ? "bg-gradient-to-br from-red-700 to-red-500" : "bg-gradient-to-br from-emerald-700 to-emerald-500"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-white/90"><AlertTriangle className="w-5 h-5" /> Urgences{site ? ` · ${site}` : ""}</span>
                  <ValeurAjustee className="font-chiffres tabular-nums text-3xl font-black leading-none">{nbUrgences}</ValeurAjustee>
                </div>
                <p className="text-xs text-white/85 mt-0.5">{nbUrgences ? "À traiter tout de suite. Touchez une ligne pour voir le détail." : "Aucune urgence en ce moment."}</p>
                <div className="mt-2 space-y-1.5">
                  {urgences.map((x) => {
                    const [I] = DECO[x.cle] || [AlertTriangle];
                    const n = x.lignes.length;
                    return (
                      <button key={x.cle} onClick={() => voir(x)} className={`w-full flex items-center gap-2 rounded-2xl px-3 py-2 text-left ${n ? "bg-white text-red-800" : "bg-white/15 text-white/90"}`}>
                        <I className="w-4 h-4 shrink-0" />
                        <span className="flex-1 min-w-0 text-[13px] font-bold mot-entier leading-tight">{x.libelle}</span>
                        <span className={`font-chiffres tabular-nums font-black text-base px-2 rounded-full ${n ? "bg-red-100" : ""}`}>{n}</span>
                        <ChevronRight className="w-4 h-4 shrink-0 opacity-60" />
                      </button>
                    );
                  })}
                </div>
              </section>
              {dt.fenetre}

              {!site && r.points?.length > 0 && (
                <Carte titre="Les points à retenir" Icone={Lightbulb}>
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {r.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-orange-500 shrink-0" /><span>{p}</span></li>)}
                  </ul>
                </Carte>
              )}

              {/* 2 à 6 : rubriques en tuiles */}
              {SECTIONS_MAINTENANCE.filter((s) => s.cle !== "urgences").map((s) => {
                const liste = Object.values(ind).filter((x) => x.section === s.cle);
                return (
                  <Carte key={s.cle} titre={s.titre} Icone={ICONES_SECTION[s.cle]}>
                    <p className="text-xs text-slate-500 -mt-1 mb-2">{s.sous}</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {liste.map((x) => {
                        const [I, teinte] = DECO[x.cle] || [Wrench, "bleu"];
                        const chiffre = ["disponibilite", "mttr", "cout_jour", "cout_mois"].includes(x.cle);
                        const sousTuile = x.cle === "disponibilite" ? (site ? "camions et engins" : `${virgule(x.pct ?? 0)} % de la flotte`)
                          : x.cle === "mttr" ? "pannes clôturées, 30 j" : chiffre ? `${x.lignes.length} camion(s)` : undefined;
                        return <Tuile key={x.cle} libelle={x.libelle} valeur={x.valeur} sous={sousTuile} Icone={I} teinte={teinte}
                          alerte={!chiffre && x.alerte !== false && x.lignes.length > 0 && ["rose"].includes(teinte)} onClick={() => voir(x)} />;
                      })}
                    </div>
                    {s.cle === "couts" && ind.cout_mois?.note && <p className="text-xs text-slate-500 mt-2">Ce mois : {ind.cout_mois.note}</p>}
                  </Carte>
                );
              })}

              {!site && Object.keys(r.indicateurs?.disponibilite?.parSite || {}).length > 0 && (
                <Carte titre="Disponibilité par site" Icone={MapPin}>
                  <Tableau cle={(l) => l.site} largeurMin={320} onLigne={(l) => setSite(l.site)}
                    lignes={Object.entries(r.indicateurs.disponibilite.parSite).map(([s, v]) => ({ site: s, ...v, pct: v.total ? Math.round((v.dispo / v.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct)}
                    colonnes={[
                      { titre: "Site", rendu: (l) => <span className="font-black mot-entier text-[#0B1E45]">{l.site}</span> },
                      { titre: "Disponibles", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{l.dispo} / {l.total}</span> },
                      { titre: "%", classe: "text-right", rendu: (l) => <span className={`font-chiffres font-black ${l.pct < 70 ? "text-red-600" : "text-emerald-700"}`}>{l.pct} %</span> },
                    ]} />
                  <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un site pour n'afficher que ses chiffres.</p>
                </Carte>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1">
                <p><b>État</b> (pannes ouvertes, immobilisations, pièces en attente, préventif) : au moment où le rapport est préparé.</p>
                <p><b>Journée</b> (pannes déclarées et clôturées, dépenses du jour) : {r.moment === "matin" ? "la journée d'hier" : "la journée d'aujourd'hui"}.</p>
                <p><b>Coûts</b> : pièces payées (demandes d'achat de la Maintenance et sorties du stock), séparées entre pannes et entretien.</p>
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

  if (exportRef) exportRef.current = r ? () => { telechargerCsv(`Rapport_maintenance_${r.mois}.csv`, lignesExportMoisMaintenance(r)); onToast?.("Rapport du mois téléchargé"); } : null;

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
