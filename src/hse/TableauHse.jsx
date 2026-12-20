// =====================================================================
// TABLEAU DE BORD DU HSE (Mme SOULAMA, 20/12/2026 : « fais pareil pour HSE », sur le modèle du tableau de bord de la
// Maintenance v524/v525). Phrase du jour, état général, urgences expliquées (ce que ça veut dire, ce qu'il faut faire),
// graphique des incidents de sécurité sur 7 jours, situation par site, chauffeurs, ÉPI et rapports. Tout chiffre se touche.
// Logique : functions/shared/hse/tableau.js ; serveur : functions/hse-tableau.js (commande tableauHse).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  ShieldCheck, ShieldAlert, AlertTriangle, Truck, ClipboardCheck, CalendarDays, ChevronRight, ChevronLeft, MapPin, Download, RefreshCw,
  Ban, Siren, Wine, Camera, FileWarning, HardHat, Boxes, GraduationCap, FileText, Users, BarChart3, ListOrdered, CheckCircle2, XCircle,
  Moon, Eye, Lightbulb, BadgeCheck, Gauge, Zap, Images,
} from "lucide-react";
import { EnTetePage, ChargementZone, ValeurAjustee } from "../habillage";
import { Carte, telechargerCsv } from "../caisse/ui";
import Select from "../Select";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { IllustrationHse } from "../IllustrationsModules";
import { explicationHse, ETATS_HSE, etatHse, phraseHse, lignesExportHse } from "../../functions/shared/hse/tableau.js";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const decaler = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jourLong = (d) => `${JOURS_LONGS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
const jourCourt = (d) => `${JOURS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
const virgule = (n) => String(n ?? 0).replace(".", ",");
const memeSite = (a, b) => String(a || "").toUpperCase() === String(b || "").toUpperCase();

const DECO = {
  refus_attente: [Ban, "rose"], bloques: [ShieldAlert, "rose"], points_graves: [AlertTriangle, "rose"], alcool: [Wine, "rose"],
  accidents: [Siren, "rose"], danger: [Camera, "rose"], rapports_retard: [FileWarning, "orange"],
  a_inspecter: [ClipboardCheck, "orange"], inspectes: [ClipboardCheck, "bleu"], acceptes: [CheckCircle2, "vert"], refuses: [XCircle, "rose"],
  controles_depart: [BadgeCheck, "bleu"], autres_points: [AlertTriangle, "orange"], fatigue: [Moon, "orange"], controles_hse: [Gauge, "bleu"], ameliorer: [Eye, "violet"],
  epi_signales: [HardHat, "orange"], ruptures: [Boxes, "rose"], formations: [GraduationCap, "vert"],
  rapports_attendus: [FileText, "bleu"], rapports_envoyes: [CheckCircle2, "vert"], a_viser: [FileText, "violet"],
};
const TEINTES = {
  rose: ["bg-red-50 border-red-100", "text-red-700"], orange: ["bg-orange-50 border-orange-100", "text-orange-700"],
  bleu: ["bg-ls-blue-50 border-ls-blue-100", "text-ls-blue-700"], violet: ["bg-violet-50 border-violet-100", "text-violet-700"],
  vert: ["bg-emerald-50 border-emerald-100", "text-emerald-700"],
};
const teinteDe = (t, n) => (n ? TEINTES[t] || TEINTES.bleu : ["bg-slate-50 border-slate-100", "text-slate-400"]);
const ICONES_LIEN = { inspection: ClipboardCheck, engin: Truck, controles: BadgeCheck, rapport: FileText, ticket: Siren, epi: HardHat, formation: GraduationCap, suivi: Camera };
const URGENCES = ["refus_attente", "bloques", "points_graves", "alcool", "accidents", "danger", "rapports_retard"];
const STATUT_RAPPORT = { non_commence: ["Pas commencé", "bg-red-50 text-red-700"], brouillon: ["Brouillon", "bg-orange-50 text-orange-700"], retourne: ["Retourné", "bg-orange-50 text-orange-700"], envoye: ["À viser", "bg-violet-50 text-violet-700"], vise: ["Visé", "bg-emerald-50 text-emerald-700"] };

/** Indicateurs réduits au site choisi */
function duSite(t, site) {
  if (!site) return t.indicateurs;
  const r = {};
  for (const [k, x] of Object.entries(t.indicateurs)) {
    const lignes = x.lignes.filter((l) => memeSite(l.site, site));
    r[k] = { ...x, lignes, valeur: lignes.length };
  }
  return r;
}

export default function TableauHse({ onToast, onOuvrir, onRapport }) {
  const [date, setDate] = useState(aujourdhui());
  const [t, setT] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState("");
  const [tour, setTour] = useState(0);
  const [barre, setBarre] = useState(6);
  const dt = useDetail();

  useEffect(() => {
    let vivant = true;
    setT(null); setErreur("");
    appeler("tableauHse", { date }).then((res) => { if (vivant) setT(res.tableau); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [date, tour]);

  const ind = useMemo(() => (t ? duSite(t, site) : {}), [t, site]);
  const sousTitre = `${jourLong(date)}${site ? ` · ${site}` : " · tous les sites"}`;
  const voir = (x, libelle) => x && dt.ouvrir({
    titre: libelle || explicationHse(x.cle)?.court || x.libelle, sous: sousTitre, vide: "Rien à signaler.",
    sens: explicationHse(x.cle)?.sens, faire: explicationHse(x.cle)?.faire,
    lignes: x.lignes.map((l) => ({ ...l, groupe: site ? "" : l.site || "Sans site", Icone: ICONES_LIEN[l.lien?.sorte] || DECO[x.cle]?.[0],
      onClick: l.lien && onOuvrir ? () => onOuvrir(l.lien) : undefined })),
  });

  if (erreur) return (
    <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
      <p>{erreur}</p>
      <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
    </div>
  );

  const ligneSite = site ? t?.sites.find((s) => memeSite(s.site, site)) : null;
  const total = site ? ligneSite?.vehicules || 0 : t?.totaux.vehicules || 0;
  const inspectes = site ? ligneSite?.inspectes || 0 : t?.totaux.inspectes || 0;
  const pct = total ? Math.round((inspectes / total) * 1000) / 10 : null;
  const urgences = URGENCES.map((k) => ind[k]).filter(Boolean);
  const nbUrgences = urgences.reduce((s, x) => s + x.lignes.length, 0);
  const graves = (ind.alcool?.valeur || 0) + (ind.accidents?.valeur || 0) + (ind.danger?.lignes || []).filter((l) => /Danger/.test(l.sous)).length;
  const etat = ETATS_HSE[etatHse(pct, nbUrgences, graves)];
  const { phrase, sous } = t ? phraseHse({ inspectes, total, urgences: nbUrgences, date, aujourdhui: aujourdhui() }) : {};
  const serie = (t?.serie || []).map((j) => { const lignes = site ? j.lignes.filter((l) => memeSite(l.site, site)) : j.lignes; return { ...j, lignes, n: lignes.length }; });
  const maxSerie = Math.max(1, ...serie.map((j) => j.n));
  const totSerie = serie.reduce((s, j) => s + j.n, 0);
  const voirJour = (j) => dt.ouvrir({
    titre: `Incidents de sécurité le ${jourLong(j.date)}`, sous: site || "Tous les sites", vide: "Aucun incident de sécurité ce jour-là.",
    sens: "Accidents, incidents de pneus, points graves avant départ, alcool positif ou refusé, conduite à risque.",
    faire: "Vérifier que chaque cas a eu sa mesure (arrêt, remplacement, réparation).",
    lignes: j.lignes.map((l) => ({ ...l, groupe: site ? "" : l.site || "Sans site", Icone: ICONES_LIEN[l.lien?.sorte] || ShieldAlert, onClick: l.lien && onOuvrir ? () => onOuvrir(l.lien) : undefined })),
  });
  const exporter = () => { if (!t) return; telechargerCsv(`Tableau_HSE_${date}.csv`, lignesExportHse({ ...t, indicateurs: ind })); onToast?.("Tableau téléchargé"); };

  const Ligne = ({ x, libelle }) => {
    if (!x) return null;
    const n = x.lignes.length;
    const [fond, texte] = teinteDe(DECO[x.cle]?.[1], n);
    return (
      <button onClick={() => voir(x, libelle)} className={`w-full flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left ${fond}`}>
        <span className={`font-chiffres tabular-nums text-lg font-black w-8 shrink-0 ${texte}`}>{n}</span>
        <span className="flex-1 min-w-0 text-[13px] font-bold text-slate-800 mot-entier leading-tight">{libelle || explicationHse(x.cle)?.court}</span>
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
    );
  };
  const Case = ({ x, libelle }) => {
    if (!x) return null;
    const n = x.lignes.length;
    const [I, tt] = DECO[x.cle] || [ShieldCheck, "bleu"];
    const [fond, texte] = teinteDe(tt, n);
    return (
      <button onClick={() => voir(x, libelle)} className={`rounded-2xl border p-3 text-left flex flex-col gap-1 min-h-[96px] ${fond}`}>
        <I className={`w-5 h-5 ${texte}`} />
        <span className={`font-chiffres tabular-nums text-2xl font-black leading-none mt-1 ${texte}`}>{n}</span>
        <span className="text-[12.5px] font-bold text-slate-800 leading-tight mot-entier">{libelle || explicationHse(x.cle)?.court}</span>
      </button>
    );
  };
  const CaseUrgence = ({ x }) => {
    const n = x.lignes.length;
    const [I, tt] = DECO[x.cle] || [AlertTriangle, "rose"];
    const [fond, texte] = teinteDe(tt, n);
    const e = explicationHse(x.cle) || {};
    return (
      <button onClick={() => voir(x)} className={`rounded-2xl border p-3 text-left flex flex-col gap-1.5 ${fond}`}>
        <span className="flex items-center gap-2">
          <span className={`w-9 h-9 rounded-xl bg-white/80 flex items-center justify-center shrink-0 ${texte}`}><I className="w-5 h-5" /></span>
          <span className={`font-chiffres tabular-nums text-2xl font-black leading-none ${texte}`}>{n}</span>
          <span className="flex-1 min-w-0 text-[13px] font-black text-slate-900 leading-tight mot-entier">{e.court}</span>
        </span>
        <span className="text-[12.5px] text-slate-600 leading-snug">{e.sens}</span>
        <span className={`text-[12.5px] font-bold leading-snug ${texte}`}>{e.faire}</span>
        <span className="mt-auto self-start rounded-full px-2.5 py-1 text-[11.5px] font-black flex items-center gap-1 bg-white text-ls-blue-700 shadow-sm">Voir le détail ({n}) <ChevronRight className="w-3.5 h-3.5" /></span>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <EnTetePage Icone={ShieldCheck} decor={<IllustrationHse />} titre="Tableau de bord HSE" sousTitre="Inspections, sécurité avant départ, chauffeurs, ÉPI et rapports : touchez un chiffre pour voir le détail"
        action={<button onClick={exporter} disabled={!t} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Download className="w-4 h-4" /> Télécharger (Excel)</button>} />

      {/* Lien rapide (20/12/2026) : le HSE fait son rapport du jour en un toucher */}
      {onRapport && (
        <button onClick={onRapport} className="w-full text-left rounded-3xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white p-4 shadow-lg flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><Zap className="w-6 h-6" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-lg font-black leading-tight">Faire mon rapport du jour</span>
            <span className="block text-sm font-bold text-white/90 flex items-center gap-1.5"><Images className="w-4 h-4 shrink-0" /> Activités, photos, contrôles des chauffeurs</span>
          </span>
          <ChevronRight className="w-6 h-6 shrink-0" />
        </button>
      )}

      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="grid sm:grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5">
            <button onClick={() => setDate(decaler(date, -1))} aria-label="Jour précédent" className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center shrink-0"><ChevronLeft className="w-4 h-4" /></button>
            <label className="flex-1 min-w-0 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 h-10">
              <CalendarDays className="w-4 h-4 text-ls-blue-600 shrink-0" />
              <input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className="flex-1 min-w-0 bg-transparent text-sm font-bold text-[#0B1E45] outline-none" />
            </label>
            <button onClick={() => setDate(decaler(date, 1))} disabled={date >= aujourdhui()} aria-label="Jour suivant" className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center shrink-0 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
            <option value="">Tous les sites</option>
            {(t?.sites || []).map((s) => <option key={s.site} value={s.site}>{s.site}</option>)}
          </Select>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>{date === aujourdhui() ? "En direct · aujourd'hui" : jourLong(date)}</span>
          <div className="flex gap-1.5">
            {date !== aujourdhui() && <button onClick={() => setDate(aujourdhui())} className="px-2.5 py-1.5 rounded-full bg-slate-100 font-bold text-slate-700">Aujourd'hui</button>}
            <button onClick={() => setTour((x) => x + 1)} className="px-2.5 py-1.5 rounded-full bg-ls-blue-50 text-ls-blue-700 font-bold flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Actualiser</button>
          </div>
        </div>
      </div>

      {!t ? <ChargementZone texte="Préparation du tableau de bord…" /> : (
        <>
          {/* Bandeau : phrase du jour et cercle des inspections */}
          <section className="relative overflow-hidden rounded-3xl bg-[#0F2A4D] text-white shadow-lg">
            <img src="/banniere-terrain.jpg" alt="" aria-hidden className="absolute inset-y-0 right-0 h-full w-[60%] object-cover object-right" />
            <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(90deg,#0F2A4D 0%,#0F2A4D 50%,rgba(15,42,77,.85) 62%,rgba(15,42,77,.15) 90%)" }} />
            <div className="relative p-4 sm:p-6 flex flex-wrap items-center gap-5">
              <div className="flex-1 basis-[300px] min-w-0">
                <span className="inline-block rounded-full bg-ls-orange-500 px-3 py-1 text-[11px] font-black text-[#10233F]">{date === aujourdhui() ? "EN DIRECT" : jourLong(date).toUpperCase()}</span>
                <h2 className="mt-2 text-xl sm:text-2xl font-black leading-tight">{site ? `HSE · ${site}` : "Sécurité de la journée"}</h2>
                <p className="mt-3 text-lg sm:text-[22px] font-bold leading-snug">{phrase}</p>
                <p className="text-[13.5px] text-blue-100 mt-0.5">{sous}</p>
                <span className="mt-2.5 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-black" style={{ background: etat.fond, color: etat.texte }}>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: etat.texte }} />{etat.mot}{nbUrgences ? ` · ${nbUrgences} urgence${nbUrgences > 1 ? "s" : ""}` : " · aucune urgence"}
                </span>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    [ind.controles_depart, "contrôles avant départ"],
                    [ind.controles_hse, "contrôles alcool et fatigue"],
                    [ind.accidents, "accidents et incidents"],
                    [ind.epi_signales, "ÉPI manquants signalés"],
                  ].map(([x, l]) => (
                    <button key={l} onClick={() => voir(x)} className="rounded-2xl bg-white/10 hover:bg-white/20 px-3 py-2.5 text-left min-w-0">
                      <ValeurAjustee className="font-chiffres tabular-nums text-2xl font-black leading-none">{x?.valeur ?? 0}</ValeurAjustee>
                      <span className="block text-[11px] text-blue-100 leading-tight mt-1">{l}</span>
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => voir(ind.a_inspecter)} aria-label="Voir les véhicules sans fiche"
                className="mx-auto shrink-0 w-44 h-44 sm:w-48 sm:h-48 rounded-full flex items-center justify-center shadow-2xl"
                style={{ background: `conic-gradient(${etat.jauge} 0 ${pct ?? 0}%, rgba(255,255,255,.18) ${pct ?? 0}% 100%)` }}>
                <span className="w-[136px] h-[136px] sm:w-[150px] sm:h-[150px] rounded-full bg-[#0F2A4D] flex flex-col items-center justify-center text-center">
                  <span className="font-chiffres tabular-nums text-4xl font-black leading-none">{pct == null ? "—" : `${virgule(Math.round(pct))} %`}</span>
                  <span className="text-[12px] text-blue-100 mt-1">inspectés</span>
                  <span className="font-chiffres tabular-nums text-sm font-black mt-1">{inspectes} / {total}</span>
                  <span className="text-[11px] text-orange-200 mt-1 font-bold">Voir les sans fiche</span>
                </span>
              </button>
            </div>
          </section>
          {dt.fenetre}

          {/* Urgences */}
          <section className={`rounded-3xl bg-white p-4 shadow-[0_4px_18px_rgba(15,40,90,0.08)] border ${nbUrgences ? "border-red-200" : "border-emerald-200"}`}>
            <div className="flex items-center gap-3 mb-3">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${nbUrgences ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}><ShieldAlert className="w-5 h-5" /></span>
              <div className="flex-1 min-w-0">
                <h3 className={`text-[15px] font-black leading-tight ${nbUrgences ? "text-red-800" : "text-emerald-800"}`}>{nbUrgences ? `Urgences : ${nbUrgences} point(s) à traiter maintenant` : "Aucune urgence de sécurité"}</h3>
                <p className="text-xs text-slate-500">Ce que ça veut dire et ce qu'il faut faire · touchez une tuile pour voir le détail</p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {urgences.filter((x) => x.lignes.length).map((x) => <CaseUrgence key={x.cle} x={x} />)}
            </div>
            {urgences.some((x) => !x.lignes.length) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="text-[11.5px] font-bold text-slate-500 self-center">Rien à signaler :</span>
                {urgences.filter((x) => !x.lignes.length).map((x) => (
                  <button key={x.cle} onClick={() => voir(x)} className="rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-emerald-800">✓ {explicationHse(x.cle)?.court}</button>
                ))}
              </div>
            )}
          </section>

          <div className="grid lg:grid-cols-2 gap-4">
            {/* Graphique des 7 jours */}
            <Carte titre="Incidents de sécurité sur 7 jours" Icone={BarChart3} classe="bg-red-50 text-red-700">
              <p className="text-xs text-slate-500 -mt-2">{site || "Tous les sites"} · accidents, points graves, alcool, conduite à risque · touchez une barre</p>
              <div className="flex items-end gap-1.5 h-40 pt-4">
                {serie.map((j, i) => (
                  <button key={j.date} onClick={() => { setBarre(i); voirJour(j); }} aria-label={`${jourLong(j.date)} : ${j.n} incident(s)`}
                    className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1">
                    <span className={`font-chiffres tabular-nums text-[13px] font-black ${i === barre ? "text-red-700" : "text-slate-600"}`}>{j.n}</span>
                    <span className={`w-full max-w-[44px] rounded-t-lg ${i === barre ? "bg-red-500" : "bg-ls-blue-200"}`} style={{ height: `${Math.max(4, (j.n / maxSerie) * 100)}%` }} />
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5 -mt-2">
                {serie.map((j, i) => <span key={j.date} className={`flex-1 min-w-0 text-center text-[10.5px] leading-tight ${i === barre ? "font-black text-red-700" : "text-slate-500"}`}>{jourCourt(j.date)}</span>)}
              </div>
              <p className="rounded-xl bg-ls-blue-50 px-3 py-2 text-[13px] text-[#0B1E45] leading-snug">
                {serie[barre] ? <><b>{jourLong(serie[barre].date)}</b> : {serie[barre].n} incident{serie[barre].n > 1 ? "s" : ""}. </> : null}
                Sur 7 jours : {totSerie} au total.
              </p>
            </Carte>

            {/* Situation par site */}
            <Carte titre="Situation par site" Icone={ListOrdered} classe="bg-emerald-50 text-emerald-700">
              <p className="text-xs text-slate-500 -mt-2">Le site le plus en difficulté en haut · touchez un site pour n'afficher que lui</p>
              <div className="hidden sm:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_56px_96px] gap-2 px-2 text-[10.5px] font-black text-slate-500">
                <span>Site</span><span>Véhicules inspectés</span><span className="text-right">Urgences</span><span className="text-right">Rapport</span>
              </div>
              <div className="space-y-1">
                {t.sites.map((l) => {
                  const c = l.pct == null ? "bg-slate-300" : l.pct < 50 ? "bg-red-500" : l.pct < 80 ? "bg-ls-orange-500" : "bg-emerald-600";
                  const [lib, coul] = STATUT_RAPPORT[l.rapport] || ["—", "bg-slate-100 text-slate-400"];
                  return (
                    <button key={l.site} onClick={() => setSite(site === l.site ? "" : l.site)}
                      className={`w-full rounded-xl border px-2 py-2 text-left grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_56px_96px] gap-x-2 gap-y-1 items-center ${site === l.site ? "border-ls-blue-300 bg-ls-blue-50" : "border-slate-100 hover:bg-slate-50"}`}>
                      <span className="text-[13px] font-bold text-[#0B1E45] mot-entier leading-tight">{l.site.replace("/", "/\u200B")}</span>
                      <span className="sm:hidden flex gap-1.5 justify-end text-[11px] font-black">
                        {l.urgences > 0 && <span className="rounded-full px-2 py-0.5 bg-red-50 text-red-700">{l.urgences} urg.</span>}
                        <span className={`rounded-full px-2 py-0.5 ${coul}`}>{lib}</span>
                      </span>
                      <span className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        <span className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden"><span className={`block h-full rounded-full ${c}`} style={{ width: `${l.pct ?? 0}%` }} /></span>
                        <span className="shrink-0 font-chiffres tabular-nums text-[12.5px] font-black whitespace-nowrap text-slate-700">{l.vehicules ? `${l.inspectes}/${l.vehicules}` : "—"}{l.pct != null ? ` · ${virgule(Math.round(l.pct))} %` : ""}</span>
                      </span>
                      <span className={`hidden sm:block text-right font-chiffres tabular-nums text-[13px] font-black ${l.urgences ? "text-red-700" : "text-slate-400"}`}>{l.urgences}</span>
                      <span className="hidden sm:flex justify-end"><span className={`rounded-full px-2 py-0.5 text-[10.5px] font-black whitespace-nowrap ${coul}`}>{lib}</span></span>
                    </button>
                  );
                })}
                {!t.sites.length && <p className="text-xs text-slate-500">Aucun site ce jour-là.</p>}
              </div>
              {site && <button onClick={() => setSite("")} className="w-full rounded-xl border border-slate-200 py-2 text-xs font-bold text-ls-blue-700">Revenir à tous les sites</button>}
            </Carte>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <Carte titre="Inspection des véhicules" Icone={ClipboardCheck} classe="bg-ls-blue-50 text-ls-blue-700">
              <p className="text-xs text-slate-500 -mt-2">Fiche du jour de chaque camion et engin</p>
              <div className="grid grid-cols-2 gap-2">
                <Case x={ind.a_inspecter} libelle="Sans fiche aujourd'hui" />
                <Case x={ind.inspectes} libelle="Fiches remplies" />
                <Case x={ind.acceptes} libelle="Acceptés au travail" />
                <Case x={ind.refuses} libelle="Refusés" />
              </div>
            </Carte>
            <Carte titre="Chauffeurs" Icone={Users} classe="bg-orange-50 text-orange-700">
              <p className="text-xs text-slate-500 -mt-2">Contrôles avant départ, alcool, fatigue et caméras</p>
              <div className="space-y-1.5">
                <Ligne x={ind.controles_depart} libelle="Ont répondu aux questions de sécurité" />
                <Ligne x={ind.autres_points} libelle="Autres points signalés (feux, klaxon…)" />
                <Ligne x={ind.controles_hse} libelle="Contrôlés par le HSE (alcool, fatigue)" />
                <Ligne x={ind.fatigue} libelle="Fatigués ou sommeil court" />
                <Ligne x={ind.ameliorer} libelle="Conduite à améliorer (caméras)" />
              </div>
            </Carte>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <Carte titre="ÉPI, stock et formations" Icone={HardHat} classe="bg-amber-50 text-amber-700">
              <div className="grid grid-cols-3 gap-2">
                <Case x={ind.epi_signales} libelle="ÉPI manquants signalés" />
                <Case x={ind.ruptures} libelle="ÉPI presque épuisés" />
                <Case x={ind.formations} libelle="Formations du mois" />
              </div>
            </Carte>
            <Carte titre="Rapports du jour" Icone={FileText} classe="bg-violet-50 text-violet-700">
              <div className="space-y-1.5">
                <Ligne x={ind.rapports_attendus} libelle="Rapports attendus (sites avec un HSE)" />
                <Ligne x={ind.rapports_envoyes} libelle="Envoyés ou visés" />
                <Ligne x={ind.a_viser} libelle="À viser par M. ANKRA" />
              </div>
            </Carte>
          </div>

          <Carte titre="À retenir" Icone={Lightbulb} classe="bg-amber-50 text-amber-700">
            <ul className="space-y-1.5">
              {t.aRetenir.map((p) => <li key={p} className="flex gap-2 text-[13px] text-slate-700 leading-snug"><span className="w-1.5 h-1.5 rounded-full bg-ls-orange-500 mt-1.5 shrink-0" />{p}</li>)}
            </ul>
            {site && <p className="text-[11px] text-slate-400">Points calculés pour tous les sites.</p>}
          </Carte>
        </>
      )}
    </div>
  );
}
