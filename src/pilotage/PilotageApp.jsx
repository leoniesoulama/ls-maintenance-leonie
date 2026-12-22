// =====================================================================
// MODULE PILOTAGE (Mme SOULAMA, 20/12/2026) : rapport d'activité de toute l'entreprise et services qui n'ont rien
// fait ; coefficients d'exploitation (directe 60 % au plus du CA HT, global 80 %), par site et par immatriculation,
// six niveaux d'appréciation ; ratio maintenance / CA par type d'équipement ; simulation ; objectifs 2027 ; saisie
// mensuelle de la masse salariale (Direction, Mme Tano). Accès : M. et Mme SOULAMA, Mme Tano, deux personnes de la
// comptabilité (contrôle côté serveur). Logique : functions/shared/pilotage ; serveur : functions/pilotage-direction.js.
// =====================================================================
import { ouvrirPanne } from "../ouvrirPanne";
import BoutonsExport from "../ExportRapport";
import CaPeriodes from "../rapports/CaPeriodes";
import React, { useEffect, useMemo, useState } from "react";
import {
  Activity, Gauge, Truck, Calculator, Target, Banknote, ChevronLeft, ChevronRight, AlertTriangle, CheckCircle2, Users, Wrench, Wallet,
  Lightbulb, RefreshCw, ShieldCheck, Clock, Bike, Landmark, Settings, UserX, BarChart3, Building2, MapPin, PenLine, Info,
  Lock, CalendarDays, ExternalLink, TrendingUp,
} from "lucide-react";
import { EnTeteModule, EnTetePage, BarreBas, ChargementZone, ValeurAjustee } from "../habillage";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { Tuile, Champ, ChoixBoutons } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { useVuePersistante } from "../vuePersistante";
import {
  CATEGORIES_CHARGES, APPRECIATIONS, TYPES_EQUIPEMENT, simulation, titrePeriode, lignesExportPilotage, lignesExportEngins, MESSAGE_PAS_DE_REPORT,
  OBJECTIFS_2027, fusionnerObjectifs,
} from "../../functions/shared/pilotage/index.js";
import { libelleAction } from "../../functions/shared/pilotage/activite.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const P = (n) => (n == null ? "—" : `${String(n).replace(".", ",")} %`);
const heure = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");
const jourFr = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const ICONES_SERVICES = { operations: Truck, maintenance: Wrench, hse: ShieldCheck, caisse: Wallet, rh: Users, pointage: Clock, coursiers: Bike, financier: Landmark, administration: Settings };

/** Pastille d'appréciation */
function Appreciation({ a, grand = false }) {
  if (!a) return null;
  return <span className={`inline-flex items-center rounded-full font-black whitespace-nowrap ${grand ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]"}`} style={{ color: a.couleur, background: a.fond, border: `1px solid ${a.couleur}33` }}>{a.libelle}</span>;
}
/** Barre d'une part du CA par rapport à son objectif */
function BarrePart({ part, objectif }) {
  const max = Math.max(objectif || 0, part || 0, 1) * 1.25;
  const depasse = objectif != null && part != null && part > objectif;
  return (
    <div className="relative h-2.5 rounded-full bg-slate-100 overflow-hidden">
      <div className={`h-full rounded-full ${depasse ? "bg-gradient-to-r from-red-500 to-red-400" : "bg-gradient-to-r from-emerald-600 to-emerald-400"}`} style={{ width: `${Math.min(100, ((part || 0) / max) * 100)}%` }} />
      {objectif != null && <span aria-hidden className="absolute top-0 bottom-0 w-0.5 bg-[#0B1E45]" style={{ left: `${(objectif / max) * 100}%` }} />}
    </div>
  );
}
function Erreur({ texte }) {
  return texte ? <div className="rounded-2xl border border-red-200 bg-red-50 text-red-800 text-sm p-3 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{texte}</div> : null;
}
function Points({ points = [] }) {
  if (!points.length) return null;
  const couleur = { alerte: "border-red-200 bg-red-50 text-red-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-900", info: "border-ls-blue-100 bg-ls-blue-50 text-ls-blue-900" };
  return (
    <Carte titre="Les points à retenir" Icone={Lightbulb} classe="bg-amber-100 text-amber-700">
      <ul className="space-y-2">{points.map((p, i) => <li key={i} className={`rounded-xl border px-3 py-2 text-sm ${couleur[p.niveau] || couleur.info}`}>{p.texte}</li>)}</ul>
    </Carte>
  );
}

// =====================================================================
export default function PilotageApp({ session, onMenu, onToast, onOuvrir }) {
  const [vue, setVue] = useVuePersistante("pilotage", "activite");
  const [droits, setDroits] = useState(null);
  const [rentab, setRentab] = useState(null);
  const [periode, setPeriode] = useState("");
  const [tourRentab, setTourRentab] = useState(0);
  const [erreurRentab, setErreurRentab] = useState("");

  useEffect(() => {
    let vivant = true;
    appeler("accesPilotage", {}).then((r) => { if (vivant) setDroits(r); }).catch((e) => { if (vivant) setDroits({ ok: false, erreur: messageErreur(e) }); });
    return () => { vivant = false; };
  }, []);

  // Coefficients : partagés par les onglets Rentabilité et Engins
  useEffect(() => {
    if (!droits?.ok || !["rentabilite", "engins"].includes(vue)) return undefined;
    let vivant = true;
    setErreurRentab("");
    appeler("pilotageRentabilite", periode ? { periode } : {})
      .then((r) => { if (!vivant) return; setRentab(r); if (!periode) setPeriode(r.periode); })
      .catch((e) => { if (vivant) setErreurRentab(messageErreur(e)); });
    return () => { vivant = false; };
  }, [droits?.ok, vue, periode, tourRentab]); // eslint-disable-line react-hooks/exhaustive-deps

  const onglets = [
    { id: "activite", Icone: Activity, libelle: "Activité" },
    { id: "rentabilite", Icone: Gauge, libelle: "Rentabilité" },
    { id: "engins", Icone: Truck, libelle: "Engins" },
    { id: "simulation", Icone: Calculator, libelle: "Simulation" },
    { id: "objectifs", Icone: Target, libelle: "Objectifs" },
    { id: "salaires", Icone: Banknote, libelle: "Salaires" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <EnTeteModule module="PILOTAGE" session={session} onMenu={onMenu} largeur="max-w-6xl" recherche={false} />
      <main className="max-w-6xl mx-auto px-4 py-4 space-y-4">
        {!droits ? <ChargementZone texte="Vérification de l'accès…" />
          : !droits.ok ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-2">
              <Lock className="w-8 h-8 mx-auto text-slate-400" />
              <p className="font-black text-[#0B1E45]">Module réservé</p>
              <p className="text-sm text-slate-600">{droits.erreur || "Le module Pilotage est réservé à M. et Mme SOULAMA et au service financier désigné par la Direction."}</p>
            </div>
          ) : vue === "activite" ? <Activite onOuvrir={onOuvrir} />
          : vue === "rentabilite" ? <Rentabilite r={rentab} erreur={erreurRentab} periode={periode} setPeriode={(p) => { setRentab(null); setPeriode(p); }} recharger={() => { setRentab(null); setTourRentab((n) => n + 1); }} onToast={onToast} />
          : vue === "engins" ? <Engins r={rentab} erreur={erreurRentab} periode={periode} setPeriode={(p) => { setRentab(null); setPeriode(p); }} onOuvrir={onOuvrir} />
          : vue === "simulation" ? <Simulation />
          : vue === "objectifs" ? <Objectifs peutRegler={!!droits.objectifs} onToast={onToast} recharger={() => setTourRentab((n) => n + 1)} />
          : <Salaires onToast={onToast} recharger={() => { setRentab(null); setTourRentab((n) => n + 1); }} />}
      </main>
      {droits?.ok && <BarreBas large items={onglets.map((o) => ({ ...o, actif: vue === o.id, onClick: () => { setVue(o.id); window.scrollTo(0, 0); } }))} />}
    </div>
  );
}

// =====================================================================
// Activité de toute l'entreprise
function Activite({ onOuvrir }) {
  const [date, setDate] = useState("");
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const dt = useDetail();
  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("pilotageActivite", date ? { date } : {}).then((res) => { if (!vivant) return; setR(res); if (!date) setDate(res.date); })
      .catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [date, tour]); // eslint-disable-line react-hooks/exhaustive-deps
  const aujourdhui = r?.aujourdhui;
  const changer = (n) => { setR(null); setDate(ajouterJours(date, n)); };
  const t = r?.rapport?.totaux || {};
  const a = r?.activite;
  const voirSites = (titre, champ, format = (x) => x) => dt.ouvrir({ titre, sous: jourFr(date), lignes: (r?.rapport?.sites || []).filter((s) => s[champ]).sort((x, y) => (y[champ] || 0) - (x[champ] || 0)).map((s) => ({ cle: s.site, titre: s.site, valeur: format(s[champ]), Icone: MapPin })), vide: "Rien ce jour-là." });
  const voirService = (s) => dt.ouvrir({
    titre: s.libelle, sous: `${jourFr(date)} · ${s.volume} au total`,
    sens: s.inactif ? "Aucune action ni donnée enregistrée par ce service ce jour-là." : null,
    faire: s.sansActivite.length ? `Sans aucune action : ${s.sansActivite.map((x) => x.nom).join(", ")}.` : null,
    lignes: [
      ...s.indicateurs.map((i) => ({ cle: `i-${i.k}`, groupe: "Données du jour", titre: i.libelle, valeur: i.valeur, Icone: BarChart3 })),
      ...s.responsables.map((p) => ({ cle: `r-${p.uid}`, groupe: "Responsables", titre: p.nom, sous: p.poste || "", valeur: p.actions ? `${p.actions} action(s)${p.derniere ? ` · ${heure(p.derniere)}` : ""}` : "Aucune action", alerte: !p.actions, Icone: Users })),
      ...s.liste.map((x, i) => ({ cle: `a-${i}`, groupe: "Actions de la journée", titre: libelleAction(x.type), sous: [x.nom, x.detail].filter(Boolean).join(" · "), valeur: heure(x.at), Icone: Activity })),
    ],
    vide: "Rien ce jour-là.",
  });
  return (
    <>
      <EnTetePage Icone={Activity} titre="Activité de l'entreprise" sousTitre="Ce qu'a produit chaque site et ce qu'a fait chaque service, et qui n'a rien fait" />
      <div className="bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 text-white rounded-3xl p-3 flex items-center gap-2 shadow-md">
        <button onClick={() => changer(-1)} className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center" aria-label="Jour précédent"><ChevronLeft className="w-5 h-5" /></button>
        <div className="flex-1 min-w-0 text-center">
          <p className="text-[11px] text-white/70 font-bold">Jour affiché</p>
          <input type="date" value={date} max={aujourdhui || undefined} onChange={(e) => { if (e.target.value) { setR(null); setDate(e.target.value); } }} className="bg-transparent text-white font-black text-center w-full [color-scheme:dark]" />
          <p className="text-[11px] text-white/80 first-letter:uppercase">{jourFr(date)}</p>
        </div>
        <button onClick={() => changer(1)} disabled={!date || date >= aujourdhui} className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 flex items-center justify-center" aria-label="Jour suivant"><ChevronRight className="w-5 h-5" /></button>
        <button onClick={() => { setR(null); setTour((n) => n + 1); }} className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center" aria-label="Actualiser"><RefreshCw className="w-4 h-4" /></button>
      </div>
      <Erreur texte={erreur} />
      {!r && !erreur ? <ChargementZone texte="Calcul de l'activité…" /> : r && (
        <>
          {r.rapport ? (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <p className="text-xs font-black text-slate-500">Production et flotte {r.rapport.direct ? "(en direct)" : r.rapport.titre ? `· ${r.rapport.titre}` : ""}</p>
                {onOuvrir && <button onClick={() => onOuvrir({ module: "rapport_jour" })} className="text-xs font-bold text-ls-blue-700 inline-flex items-center gap-1">Rapport complet <ExternalLink className="w-3.5 h-3.5" /></button>}
              </div>
              <button onClick={() => voirSites("Chiffre d'affaires estimé par site", "ca", F)} className="w-full text-left rounded-2xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white p-4">
                <p className="text-xs font-bold text-white/85">Chiffre d'affaires estimé</p>
                <ValeurAjustee className="font-chiffres tabular-nums text-3xl sm:text-4xl font-black">{F(t.ca)}</ValeurAjustee>
                {t.caLs != null && t.caLs !== t.ca && <p className="text-xs text-white/85">dont part LS : {F(t.caLs)}</p>}
              </button>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Tuile libelle="Camions et engins au travail" valeur={`${t.vehiculesTravail || 0} / ${t.flotte || 0}`} Icone={Truck} teinte="bleu" onClick={() => voirSites("Camions et engins au travail par site", "camionsTravail")} />
                <Tuile libelle="Personnes au travail" valeur={t.personnes || 0} Icone={Users} teinte="violet" onClick={() => voirSites("Personnes au travail par site", "personnes")} />
                <Tuile libelle="En panne" valeur={t.enPanne || 0} Icone={Wrench} teinte="rose" alerte={(t.enPanne || 0) > 0} onClick={() => dt.ouvrir({ titre: "Camions et engins en panne", lignes: (r.rapport.pannes || []).map((p, i) => ({ cle: i, titre: p.immat, sous: [p.site, p.cause, p.maintenancier].filter(Boolean).join(" · "), valeur: p.jours ? `${p.jours} j` : "", Icone: Wrench, alerte: true,
                  onClick: () => ouvrirPanne({ id: p.panne, immat: p.immat, info: { site: p.site, cause: p.cause, depuis: p.depuis, jours: p.jours, chauffeur: p.chauffeur } }) })), vide: "Aucune panne." })} />
                <Tuile libelle="Dépenses payées" valeur={F(t.depensesPayees)} Icone={Wallet} teinte="vert" onClick={() => voirSites("Dépenses payées par site", "depensesPayees", F)} />
              </div>
            </div>
          ) : <div className="rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3">Pas de rapport d'activité pour ce jour.</div>}

          {a && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Tuile libelle="Services actifs" valeur={`${a.totaux.servicesActifs} / ${a.totaux.services}`} Icone={CheckCircle2} teinte="vert" />
                <Tuile libelle="Services sans activité" valeur={a.totaux.servicesInactifs} Icone={AlertTriangle} teinte="rose" alerte={a.totaux.servicesInactifs > 0} onClick={() => document.getElementById("pil-services")?.scrollIntoView({ behavior: "smooth" })} />
                <Tuile libelle="Responsables actifs" valeur={`${a.totaux.responsablesActifs} / ${a.totaux.responsables}`} Icone={Users} teinte="bleu" onClick={() => dt.ouvrir({ titre: "Responsables actifs", lignes: a.actifs.map((p) => ({ cle: p.uid, titre: p.nom, sous: p.poste, valeur: `${p.actions} action(s)`, Icone: Users })), vide: "Personne." })} />
                <Tuile libelle="Responsables sans action" valeur={a.journalComplet ? a.totaux.responsablesInactifs : "—"} Icone={UserX} teinte="rose" alerte={a.totaux.responsablesInactifs > 0} onClick={() => document.getElementById("pil-inactifs")?.scrollIntoView({ behavior: "smooth" })} />
              </div>
              <Points points={a.points} />
              <Carte titre="Activité par service" Icone={Building2} id="pil-services">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {a.services.map((s) => {
                    const I = ICONES_SERVICES[s.k] || Activity;
                    return (
                      <button key={s.k} onClick={() => voirService(s)} className={`text-left rounded-2xl border-2 p-3 transition hover:border-ls-blue-300 ${s.inactif ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
                        <div className="flex items-center gap-2">
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${s.inactif ? "bg-red-100 text-red-700" : "bg-ls-blue-100 text-ls-blue-700"}`}><I className="w-5 h-5" /></span>
                          <span className="flex-1 min-w-0 font-black text-[#0B1E45] text-sm mot-entier">{s.libelle}</span>
                          <span className={`font-chiffres text-lg font-black ${s.inactif ? "text-red-700" : "text-[#0B1E45]"}`}>{s.volume}</span>
                        </div>
                        {s.inactif ? <p className="mt-2 text-xs font-black text-red-700">Aucune activité enregistrée</p> : (
                          <ul className="mt-2 space-y-0.5 text-[12px] text-slate-600">
                            {s.actions > 0 && <li>{s.actions} action(s) dans l'application</li>}
                            {s.indicateurs.filter((i) => i.valeur).map((i) => <li key={i.k}>{i.libelle} : <b>{i.valeur}</b></li>)}
                          </ul>
                        )}
                        {a.journalComplet && s.sansActivite.length > 0 && <p className="mt-1.5 text-[11.5px] text-red-700 font-bold mot-entier">Sans action : {s.sansActivite.map((x) => x.nom).join(", ")}</p>}
                      </button>
                    );
                  })}
                </div>
              </Carte>
              <Carte titre="Responsables sans aucune action" Icone={UserX} classe="bg-rose-100 text-rose-700" id="pil-inactifs">
                {!a.journalComplet ? (
                  <p className="text-sm text-slate-600 flex gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5 text-ls-blue-600" />Le relevé des actions par personne commence le jour de la mise en ligne de cette version. Pour les jours d'avant, seuls les compteurs des services sont connus.</p>
                ) : !a.inactifs.length ? <p className="text-sm text-emerald-700 font-bold">Chaque responsable a au moins une action ce jour-là.</p> : (
                  <ul className="divide-y divide-slate-100">
                    {a.inactifs.map((p) => (
                      <li key={p.uid} className="py-2 flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-rose-100 text-rose-700 font-black text-xs flex items-center justify-center shrink-0">{p.nom.split(" ").slice(0, 2).map((x) => x[0]).join("")}</span>
                        <span className="flex-1 min-w-0"><span className="block font-bold text-sm text-[#0B1E45] mot-entier">{p.nom}</span><span className="block text-[11.5px] text-slate-500">{[p.poste, p.services.map((k) => a.services.find((s) => s.k === k)?.libelle).filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </Carte>
            </>
          )}
        </>
      )}
      {dt.fenetre}
    </>
  );
}

// =====================================================================
// Choix de la période (mois ou trimestre)
function ChoixPeriode({ r, periode, setPeriode }) {
  const trimestre = /-T\d$/.test(periode || "");
  const mois = r?.moisProposes || [];
  const trims = r?.trimestresProposes || [];
  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-3 grid sm:grid-cols-2 gap-3">
      <ChoixBoutons options={[["mois", "Mensuel", CalendarDays], ["trimestre", "Trimestriel", BarChart3]]} value={trimestre ? "trimestre" : "mois"}
        onChange={(v) => setPeriode(v === "trimestre" ? (trims[0] || periode) : (mois[0] || periode))} />
      <Select value={periode || ""} onChange={(e) => setPeriode(e.target.value)} aria-label="Période" titre="Période" icone={CalendarDays} className="w-full">
        {(trimestre ? trims : mois).map((p) => <option key={p} value={p}>{titrePeriode(p)}</option>)}
      </Select>
    </div>
  );
}

/** Jours sans rapport d'activité : le chiffre d'affaires est incomplet ; on peut les calculer un par un */
function JoursManquants({ r, recharger, onToast }) {
  const [avance, setAvance] = useState(null);
  const n = r?.manquants?.length || 0;
  if (!n) return null;
  const lancer = async () => {
    const liste = [...r.manquants];
    for (let i = 0; i < liste.length; i++) {
      setAvance(`${i + 1} / ${liste.length}`);
      try { await appeler("preparerJourRapport", { date: liste[i] }); } catch (e) { onToast?.(messageErreur(e), "err"); break; }
    }
    setAvance(null); recharger();
  };
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center gap-3">
      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
      <p className="flex-1 min-w-[12rem] text-sm text-amber-900">{n} jour(s) sans rapport d'activité : le chiffre d'affaires de la période est incomplet.</p>
      <button onClick={lancer} disabled={!!avance} className="px-4 py-2 rounded-xl text-sm font-black text-white bg-gradient-to-r from-amber-500 to-amber-400 disabled:from-slate-300 disabled:to-slate-300">{avance ? `Calcul ${avance}…` : "Calculer les jours manquants"}</button>
    </div>
  );
}

// =====================================================================
// Rentabilité : coefficients d'exploitation par site
export function Rentabilite({ r, erreur, periode, setPeriode, recharger, onToast }) {
  const dt = useDetail();
  if (erreur) return <><EnTetePage Icone={Gauge} titre="Coefficients d'exploitation" sousTitre="Charges directes sur le chiffre d'affaires HT, par site" /><Erreur texte={erreur} /></>;
  if (!r) return <><EnTetePage Icone={Gauge} titre="Coefficients d'exploitation" sousTitre="Charges directes sur le chiffre d'affaires HT, par site" /><ChargementZone texte="Calcul des coefficients…" /></>;
  const e = r.ensemble; const g = r.global; const o = r.objectifs;
  const voirDepenses = (titre, details, cat) => dt.ouvrir({
    titre, sous: titrePeriode(r.periode),
    lignes: (cat ? details.filter((d) => d.categorie === cat) : details).slice(0, 200).map((d, i) => ({ cle: i, groupe: CATEGORIES_CHARGES.find((c) => c.k === d.categorie)?.court, titre: d.libelle, sous: [d.num, d.type].filter(Boolean).join(" · "), valeur: F(d.montant), Icone: Wallet })),
    vide: "Aucune dépense payée.",
  });
  const voirSite = (s) => dt.ouvrir({
    titre: s.site, sous: `${titrePeriode(r.periode)} · ${s.appreciation.libelle}`,
    sens: `Chiffre d'affaires ${F(s.ca)} · charges directes ${F(s.direct)} · coefficient ${P(s.coef)} · marge directe ${F(s.marge)}.`,
    faire: s.ecarts.length ? `Au-dessus de l'objectif : ${s.ecarts.map((x) => `${x.libelle} ${P(x.part)} (objectif ${P(x.objectif)})`).join(", ")}.` : null,
    lignes: [
      ...o.categories.map((c) => ({ cle: c.k, groupe: "Charges par nature", titre: c.libelle, sous: c.objectif == null ? "Sans objectif" : `Objectif ${P(c.objectif)}`, valeur: `${F(s[c.k])} · ${P(s.parts[c.k])}`, alerte: c.objectif != null && s.parts[c.k] > c.objectif, Icone: Wallet })),
      ...s.details.slice(0, 100).map((d, i) => ({ cle: `d${i}`, groupe: "Plus grosses dépenses", titre: d.libelle, sous: [d.num, CATEGORIES_CHARGES.find((c) => c.k === d.categorie)?.court].filter(Boolean).join(" · "), valeur: F(d.montant), Icone: Wallet })),
    ],
  });
  return (
    <>
      <EnTetePage Icone={Gauge} titre="Coefficients d'exploitation" sousTitre={`Charges directes sur le chiffre d'affaires HT : objectif ${o.objectifDirect} % au plus, marge directe ${o.margeDirecte} %`}
        action={<BoutonsExport whatsapp={false} nom={`Pilotage_${r.periode}`} lignes={() => [[`Coefficients d'exploitation — ${titrePeriode(r.periode)}`], [], ...lignesExportPilotage(r, r.periode)]} rubrique="PILOTAGE · RENTABILITÉ" onToast={onToast} />} />
      <ChoixPeriode r={r} periode={periode} setPeriode={setPeriode} />
      <JoursManquants r={r} recharger={recharger} onToast={onToast} />

      <div className="rounded-3xl p-4 text-white shadow-md bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 grid sm:grid-cols-[1.2fr_1fr] gap-4 items-center">
        <div>
          <p className="text-xs font-bold text-white/75">Coefficient d'exploitation directe · ensemble des sites · {titrePeriode(r.periode)}</p>
          <div className="flex items-end gap-3 flex-wrap mt-1">
            <ValeurAjustee className="font-chiffres tabular-nums text-5xl font-black">{P(e.coef)}</ValeurAjustee>
            <Appreciation a={e.appreciation} grand />
          </div>
          <p className="text-xs text-white/80 mt-1">Objectif : {o.objectifDirect} % au plus · {r.jours} jour(s) de chiffre d'affaires sur {r.joursAttendus}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Chiffre d'affaires HT", F(e.ca)], ["Charges directes", F(e.direct)], ["Marge directe", F(e.marge)]].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-white/10 p-2"><p className="text-[10.5px] text-white/75 font-bold leading-tight">{l}</p><ValeurAjustee className="font-chiffres font-black text-sm">{v}</ValeurAjustee></div>
          ))}
        </div>
      </div>
      {!r.salairesSaisis && <div className="rounded-2xl border border-red-200 bg-red-50 text-red-800 text-sm p-3 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Masse salariale de la période non saisie : le coefficient est incomplet. Onglet « Salaires ».</div>}

      <Points points={r.points} />
      {/* 21/12/2026 : chiffre d'affaires par jour, par mois et pour le mois en cours */}
      <CaPeriodes onToast={onToast} />

      <Carte titre="Charges directes par nature" Icone={Wallet}>
        <p className="text-xs text-slate-500 mb-3">Part de chaque charge dans le chiffre d'affaires, et son objectif (trait foncé). Toucher une ligne pour voir les dépenses.</p>
        <div className="space-y-3">
          {o.categories.map((c) => (
            <button key={c.k} onClick={() => voirDepenses(c.libelle, e.details.length ? e.details : r.sites.flatMap((s) => s.details), c.k)} className="w-full text-left space-y-1">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="flex-1 min-w-0 text-sm font-bold text-[#0B1E45] mot-entier">{c.libelle}</span>
                <span className="font-chiffres text-sm font-black">{F(e[c.k])}</span>
                <span className={`font-chiffres text-xs font-black ${c.objectif != null && e.parts[c.k] > c.objectif ? "text-red-600" : "text-emerald-700"}`}>{P(e.parts[c.k])}</span>
                <span className="text-[11px] text-slate-500">{c.objectif == null ? "sans objectif" : `obj. ${P(c.objectif)}`}</span>
              </div>
              <BarrePart part={e.parts[c.k]} objectif={c.objectif} />
            </button>
          ))}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <span className="flex-1 text-sm font-black text-[#0B1E45]">Total des charges directes</span>
            <span className="font-chiffres font-black">{F(e.direct)}</span>
            <span className="font-chiffres text-xs font-black">{P(e.coef)}</span>
            <span className="text-[11px] text-slate-500">obj. {P(o.objectifDirect)}</span>
          </div>
        </div>
      </Carte>

      <Carte titre="Coefficients par site" Icone={MapPin}>
        <Tableau lignes={r.sites} cle={(s) => s.site} onLigne={voirSite} largeurMin={640} vide="Aucun site avec chiffre d'affaires ou dépenses."
          colonnes={[
            { titre: "Site", rendu: (s) => <span className="font-bold text-[#0B1E45] mot-entier">{s.site}{!s.salaireSaisi && s.ca > 0 && <span className="block text-[10.5px] text-red-600 font-bold">salaires non saisis</span>}</span> },
            { titre: "CA HT", classe: "text-right", rendu: (s) => F(s.ca) },
            { titre: "Charges", classe: "text-right", rendu: (s) => F(s.direct) },
            { titre: "Coef.", classe: "text-right", rendu: (s) => P(s.coef) },
            { titre: "Appréciation", rendu: (s) => <Appreciation a={s.appreciation} /> },
            { titre: "Maint. + pneus", classe: "text-right", rendu: (s) => P(s.ratioMaintenance) },
            { titre: "Marge directe", classe: "text-right", rendu: (s) => <span className={s.marge < 0 ? "text-red-600" : ""}>{F(s.marge)}</span> },
          ]} />
      </Carte>

      <Carte titre="Coefficient global (amortissements et frais de structure compris)" Icone={TrendingUp}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Tuile libelle="Coefficient global" valeur={P(g.coef)} sous={`objectif ${P(g.objectif)}`} Icone={Gauge} teinte={g.atteint ? "vert" : "rose"} alerte={g.coef != null && !g.atteint} />
          <Tuile libelle="Marge d'exploitation globale" valeur={F(g.marge)} sous={`${P(g.margePct)} · objectif ${P(o.objectifs2027.marge)}`} Icone={TrendingUp} teinte="vert" />
          <Tuile libelle="Siège (dépenses de la Caisse)" valeur={F(g.structureCaisse)} Icone={Building2} teinte="ambre" onClick={() => voirDepenses("Dépenses du siège", g.detailsStructure)} />
          <Tuile libelle="Amortissements + frais de structure" valeur={F(g.amortissements + g.fraisStructure)} sous={g.completee ? "saisis" : "non saisis"} Icone={Landmark} teinte="violet" alerte={!g.completee} />
        </div>
      </Carte>

      {(r.drive || r.facture) && (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-3 sm:p-4 space-y-2 text-[12.5px] text-emerald-900">
          <b className="block text-sm">Données reprises du Drive</b>
          {r.drive?.joursCa > 0 && <span className="block">Chiffre d'affaires : {r.drive.joursCa} journée(s) d'après la saisie des superviseurs (tableaux de bord du Drive), qui remplace le calcul de l'application.</span>}
          {r.drive?.chargesDrive > 0 && <span className="block">Charges : sorties de caisse du Drive{Object.keys(r.drive.couvertureCaisse || {}).length ? ` jusqu'au ${String(Object.values(r.drive.couvertureCaisse).sort().at(-1)).split("-").reverse().join("/")}` : ""} ({F(r.drive.chargesDrive)} au total), puis paiements de la Caisse de l'application.</span>}
          {r.drive?.exclusDetail?.length > 0 && (
            <button type="button" onClick={() => dt.ouvrir({ titre: "Sorties de caisse non comptées comme charges", sous: "Drive, sur la période", lignes: r.drive.exclusDetail.map((x, i) => ({ cle: `x${i}`, titre: x.raison, valeur: F(x.montant) })) })}
              className="block text-left underline font-bold">Non comptées comme charges : {F(r.drive.exclusDetail.reduce((t, x) => t + x.montant, 0))} (avances, prêts, sous-traitance déjà déduite du CA, flux entre sociétés…)</button>
          )}
          {r.facture && <span className="block">Facturé sur la période (comptabilité) : <b className="font-chiffres">{F(r.facture.ht)}</b> HT · <span className="font-chiffres">{F(r.facture.ttc)}</span> TTC. Une facture peut porter sur le travail d'un mois précédent.</span>}
        </div>
      )}
      <EchelleAppreciation />
      <p className="text-[11.5px] text-slate-500 leading-relaxed">Chiffre d'affaires : estimation des rapports d'activité quotidiens (part revenant à LS : les sous-traitants sont comptés pour la part de LS). Charges : paiements de la Caisse de la période (acomptes compris), répartis par site et par immatriculation ; une demande sur plusieurs sites est partagée à parts égales. Les avances et prêts au personnel ne sont pas des charges.{r.salairesCaisseIgnores ? ` Salaires payés en Caisse non recomptés (masse salariale saisie) : ${F(r.salairesCaisseIgnores)}.` : ""}{r.sansDemande?.length ? ` ${r.sansDemande.length} paiement(s) sans demande retrouvée.` : ""}</p>
      {dt.fenetre}
    </>
  );
}

function EchelleAppreciation() {
  return (
    <Carte titre="Échelle d'appréciation des sites" Icone={Target}>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {APPRECIATIONS.map((a, i) => (
          <div key={a.k} className="rounded-2xl p-2.5 text-center" style={{ background: a.fond, border: `1px solid ${a.couleur}33` }}>
            <p className="font-chiffres text-sm font-black" style={{ color: a.couleur }}>{i === 0 ? "< 45 %" : a.max === Infinity ? "> 80 %" : `${APPRECIATIONS[i - 1].max} à ${a.max} %`}</p>
            <p className="text-xs font-black" style={{ color: a.couleur }}>{a.libelle}</p>
          </div>
        ))}
      </div>
    </Carte>
  );
}

// =====================================================================
// Engins : ratio maintenance (pneus compris) / CA par immatriculation
export function Engins({ r, erreur, periode, setPeriode, onOuvrir }) {
  const [type, setType] = useState("");
  const [statut, setStatut] = useState("");
  const dt = useDetail();
  const tete = <EnTetePage Icone={Truck} titre="Maintenance par camion et engin" sousTitre="Maintenance et pneus sur le chiffre d'affaires de chaque immatriculation, selon son type d'équipement" />;
  if (erreur) return <>{tete}<Erreur texte={erreur} /></>;
  if (!r) return <>{tete}<ChargementZone texte="Calcul…" /></>;
  const liste = r.engins.filter((e) => (!type || e.typeEquipement === type) && (!statut || e.statut.k === statut));
  const voir = (e) => dt.ouvrir({
    titre: e.nom, sous: `${e.typeLibelle}${e.site ? ` · ${e.site}` : ""} · ${titrePeriode(r.periode)}`,
    sens: `Chiffre d'affaires ${F(e.ca)} sur ${e.jours} jour(s) · maintenance ${F(e.maintenance)} · pneus ${F(e.pneus)} · ratio ${P(e.ratio)}${e.min != null ? ` (objectif ${e.min} à ${e.max} %)` : ""}.`,
    faire: e.statut.k === "bas" ? MESSAGE_PAS_DE_REPORT : ["haut", "tres_haut"].includes(e.statut.k) ? "Vérifier les pannes répétées et l'état du camion avec la Maintenance." : null,
    lignes: e.details.map((d, i) => ({ cle: i, titre: d.libelle, sous: [d.num, CATEGORIES_CHARGES.find((c) => c.k === d.categorie)?.court].filter(Boolean).join(" · "), valeur: F(d.montant), Icone: Wrench })),
    vide: "Aucune dépense de maintenance rattachée à cette immatriculation.",
  });
  return (
    <>
      {tete}
      <ChoixPeriode r={r} periode={periode} setPeriode={setPeriode} />
      <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50 text-ls-blue-900 text-sm p-3 flex gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5" />{MESSAGE_PAS_DE_REPORT}</div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Tuile libelle="Tous les types" valeur={r.engins.length} Icone={Truck} teinte="bleu" actif={!type} onClick={() => setType("")} />
        {r.parType.map((t) => (
          <Tuile key={t.k} libelle={t.libelle} valeur={P(t.ratio)} sous={t.min == null ? `${t.engins} engin(s)` : `objectif ${t.min} à ${t.max} % · ${t.engins} engin(s)`} Icone={Truck}
            teinte={t.statut.k === "norme" ? "vert" : t.statut.k === "bas" ? "ciel" : "ambre"} alerte={t.statut.k === "tres_haut"} actif={type === t.k} onClick={() => setType(type === t.k ? "" : t.k)} />
        ))}
      </div>
      <div className="bg-white rounded-3xl border border-slate-200 p-3">
        <Select value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Statut" titre="Statut" className="w-full">
          <option value="">Tous les statuts</option>
          <option value="tres_haut">Très au-dessus</option>
          <option value="haut">Au-dessus de l'objectif</option>
          <option value="norme">Dans la norme</option>
          <option value="bas">Bas : vérifier que l'entretien est fait</option>
          <option value="sans_ca">Pas de chiffre d'affaires</option>
          <option value="libre">Sans objectif</option>
        </Select>
      </div>
      <Carte titre={`Camions et engins (${liste.length})`} Icone={Truck}>
        <div className="mb-2 max-w-md ml-auto"><BoutonsExport whatsapp={false} compact nom={`Pilotage_engins_${r.periode}`} lignes={() => [[`Ratio maintenance des engins — ${titrePeriode(r.periode)}`], [], ...lignesExportEngins({ engins: liste }, r.periode)]} rubrique="PILOTAGE · ENGINS" /></div>
        <Tableau lignes={liste} cle={(e) => e.cle} onLigne={voir} largeurMin={680} vide="Aucun camion ni engin pour ce filtre."
          colonnes={[
            { titre: "Immatriculation", rendu: (e) => <span className="font-mono font-bold text-[#0B1E45]">{e.nom}{onOuvrir && !e.horsRegistre && <button onClick={(ev) => { ev.stopPropagation(); onOuvrir({ module: "flotte", engin: e.nom }); }} className="ml-1.5 text-ls-blue-600 align-middle" title="Dossier de l'engin"><ExternalLink className="w-3.5 h-3.5 inline" /></button>}</span> },
            { titre: "Type", rendu: (e) => <span className="text-xs mot-entier">{e.typeLibelle}</span> },
            { titre: "Site", rendu: (e) => <span className="text-xs mot-entier">{e.site}</span> },
            { titre: "CA HT", classe: "text-right", rendu: (e) => F(e.ca) },
            { titre: "Maint. + pneus", classe: "text-right", rendu: (e) => F(e.maintenance + e.pneus) },
            { titre: "Ratio", classe: "text-right", rendu: (e) => P(e.ratio) },
            { titre: "Statut", rendu: (e) => <span className="text-xs font-black whitespace-nowrap" style={{ color: e.statut.couleur }}>{e.statut.libelle}</span> },
          ]} />
      </Carte>
      {dt.fenetre}
    </>
  );
}

// =====================================================================
// Simulation de rentabilité d'un site
export function Simulation() {
  const [v, setV] = useState({ ca: "100000000", maintenancePct: "15", autresPct: "45" });
  const s = useMemo(() => simulation({ ca: Number(String(v.ca).replace(/\s/g, "")) || 0, maintenancePct: v.maintenancePct, autresPct: v.autresPct }), [v]);
  return (
    <>
      <EnTetePage Icone={Calculator} titre="Simulation de rentabilité d'un site" sousTitre="Chiffre d'affaires mensuel HT, part de la maintenance et des autres charges : la marge directe et l'appréciation" />
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 grid sm:grid-cols-3 gap-3">
        <Champ label="Chiffre d'affaires mensuel HT (F)"><input inputMode="numeric" value={v.ca} onChange={(e) => setV({ ...v, ca: e.target.value.replace(/[^\d\s]/g, "") })} className={classeChamp} /></Champ>
        <Champ label="Maintenance et pneumatiques (%)"><input inputMode="decimal" value={v.maintenancePct} onChange={(e) => setV({ ...v, maintenancePct: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Autres charges directes (%)"><input inputMode="decimal" value={v.autresPct} onChange={(e) => setV({ ...v, autresPct: e.target.value })} className={classeChamp} /></Champ>
      </div>
      <div className="rounded-3xl p-4 text-white shadow-md bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 space-y-3">
        <div className="flex items-end gap-3 flex-wrap">
          <div><p className="text-xs font-bold text-white/75">Coefficient d'exploitation directe</p><p className="font-chiffres text-4xl font-black">{P(s.coef)}</p></div>
          <Appreciation a={s.appreciation} grand />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {[["Chiffre d'affaires", F(s.ca)], ["Maintenance", F(s.maintenance)], ["Autres charges", F(s.autres)], ["Marge directe", `${F(s.marge)} · ${P(s.margePct)}`]].map(([l, x]) => (
            <div key={l} className="rounded-2xl bg-white/10 p-2"><p className="text-[10.5px] text-white/75 font-bold">{l}</p><ValeurAjustee className="font-chiffres font-black text-sm">{x}</ValeurAjustee></div>
          ))}
        </div>
      </div>
      <button onClick={() => setV({ ca: "100000000", maintenancePct: "15", autresPct: "45" })} className="text-sm font-bold text-ls-blue-700">Revenir à l'exemple (100 000 000 F, 15 % + 45 %)</button>
      <EchelleAppreciation />
    </>
  );
}

// =====================================================================
// Objectifs (normes internes ; la Direction peut les affiner)
function Objectifs({ peutRegler, onToast, recharger }) {
  const [o, setO] = useState(null);
  const [edition, setEdition] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    let vivant = true;
    appeler("objectifsPilotage", {}).then((r) => { if (vivant) setO(r.objectifs); }).catch(() => { if (vivant) setO(fusionnerObjectifs()); });
    return () => { vivant = false; };
  }, []);
  if (!o) return <><EnTetePage Icone={Target} titre="Objectifs et normes" sousTitre="Coefficients recommandés, seuils et objectifs 2027" /><ChargementZone /></>;
  const ouvrirEdition = () => setEdition({
    categories: Object.fromEntries(o.categories.filter((c) => c.objectif != null).map((c) => [c.k, String(c.objectif)])),
    equipements: Object.fromEntries(o.equipements.map((t) => [t.k, { min: String(t.min), max: String(t.max) }])),
    objectifs2027: Object.fromEntries(Object.entries(o.objectifs2027).map(([k, x]) => [k, String(x)])),
  });
  const enregistrer = async () => {
    setEnvoi(true);
    try { const r = await appeler("enregistrerObjectifsPilotage", edition); setO(r.objectifs); setEdition(null); onToast?.("Objectifs enregistrés.", "ok"); recharger(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const LIBELLES_2027 = { maintenancePneus: ["Maintenance et pneumatiques", "maximum en moyenne"], direct: ["Coefficient d'exploitation directe", "cible"], global: ["Coefficient d'exploitation global", "amortissements et frais de structure compris"], marge: ["Marge d'exploitation globale", "avant intérêts et impôts"] };
  return (
    <>
      <EnTetePage Icone={Target} titre="Objectifs et normes" sousTitre="Normes internes de gestion de LS, à affiner à partir des charges réelles de 2026"
        action={peutRegler ? <button onClick={ouvrirEdition} className="px-4 py-2 rounded-xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 inline-flex items-center gap-2"><PenLine className="w-4 h-4" /> Modifier les objectifs</button> : null} />
      <Carte titre="Objectifs 2027" Icone={Target}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {Object.entries(o.objectifs2027).map(([k, x]) => (
            <div key={k} className="rounded-2xl bg-gradient-to-br from-ls-blue-50 to-white border border-ls-blue-100 p-3 text-center">
              <p className="font-chiffres text-3xl font-black text-ls-blue-800">{P(x)}</p>
              <p className="text-xs font-black text-[#0B1E45]">{LIBELLES_2027[k]?.[0]}</p>
              <p className="text-[11px] text-slate-500">{LIBELLES_2027[k]?.[1]}</p>
            </div>
          ))}
        </div>
      </Carte>
      <Carte titre="Coefficients d'exploitation recommandés" Icone={Wallet}>
        <Tableau lignes={[...o.categories.filter((c) => c.objectif != null), { k: "total", libelle: "Total des charges directes", objectif: o.objectifDirect, total: true }, { k: "marge", libelle: "Marge opérationnelle directe", objectif: o.margeDirecte, total: true }]}
          cle={(c) => c.k} largeurMin={300} classeLigne={(c) => (c.total ? "font-black" : "")}
          colonnes={[{ titre: "Nature des charges", rendu: (c) => <span className="mot-entier">{c.libelle}</span> }, { titre: "Objectif sur CA HT", classe: "text-right", rendu: (c) => P(c.objectif) }]} />
        <p className="text-[11.5px] text-slate-500 mt-2">La marge directe couvre ensuite les amortissements des équipements, les frais de structure, les charges financières et les impôts. Le carburant, en général payé par les clients sur les sites, est suivi à part quand LS le paie.</p>
      </Carte>
      <EchelleAppreciation />
      <Carte titre="Ratio de maintenance (pneus compris) par type d'équipement" Icone={Wrench}>
        <Tableau lignes={o.equipements} cle={(t) => t.k} largeurMin={300}
          colonnes={[{ titre: "Type d'équipement", rendu: (t) => <span className="mot-entier">{t.libelle}</span> }, { titre: "Ratio maintenance / CA HT", classe: "text-right", rendu: (t) => `${P(t.min)} à ${P(t.max)}` }]} />
        <p className="text-[11.5px] text-slate-500 mt-2">Seuils à adapter à l'ancienneté des machines et aux conditions d'exploitation. {MESSAGE_PAS_DE_REPORT}</p>
      </Carte>
      <div className="rounded-2xl border border-slate-200 bg-white text-sm text-slate-600 p-3 flex gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5 text-ls-blue-600" />Pour comparaison, la Banque mondiale juge acceptable un coefficient global de 90 à 95 % dans le transport routier classique, les meilleures entreprises approchant 80 %. Les objectifs de LS sont plus ambitieux, le carburant n'étant pas à sa charge sur la plupart des sites. Évaluation mensuelle et trimestrielle, par site et par immatriculation.</div>

      {edition && (
        <Fenetre titre="Modifier les objectifs" Icone={Target} onClose={() => setEdition(null)}>
          <div className="space-y-4">
            <p className="text-xs font-black text-slate-500">Charges directes (% du CA HT)</p>
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES_CHARGES.filter((c) => c.objectif != null).map((c) => (
                <Champ key={c.k} label={c.court}><input inputMode="decimal" value={edition.categories[c.k] ?? ""} onChange={(e) => setEdition({ ...edition, categories: { ...edition.categories, [c.k]: e.target.value } })} className={classeChamp} /></Champ>
              ))}
            </div>
            <p className="text-xs font-black text-slate-500">Ratio maintenance / CA (%, minimum et maximum)</p>
            {TYPES_EQUIPEMENT.map((t) => (
              <div key={t.k} className="grid grid-cols-[1fr_5rem_5rem] gap-2 items-end">
                <span className="text-xs font-bold text-[#0B1E45] pb-2 mot-entier">{t.libelle}</span>
                {["min", "max"].map((m) => <input key={m} aria-label={`${t.libelle} ${m}`} inputMode="decimal" value={edition.equipements[t.k]?.[m] ?? ""} onChange={(e) => setEdition({ ...edition, equipements: { ...edition.equipements, [t.k]: { ...edition.equipements[t.k], [m]: e.target.value } } })} className={classeChamp} />)}
              </div>
            ))}
            <p className="text-xs font-black text-slate-500">Objectifs 2027 (%)</p>
            <div className="grid grid-cols-2 gap-2">
              {Object.keys(OBJECTIFS_2027).map((k) => (
                <Champ key={k} label={LIBELLES_2027[k][0]}><input inputMode="decimal" value={edition.objectifs2027[k] ?? ""} onChange={(e) => setEdition({ ...edition, objectifs2027: { ...edition.objectifs2027, [k]: e.target.value } })} className={classeChamp} /></Champ>
              ))}
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEdition(null)} className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold">Annuler</button>
              <button onClick={enregistrer} disabled={envoi} className="px-4 py-2 rounded-xl text-sm font-black text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
            </div>
          </div>
        </Fenetre>
      )}
    </>
  );
}

// =====================================================================
// Saisie mensuelle : masse salariale chargée par site, amortissements, frais de structure
function Salaires({ onToast, recharger }) {
  const [mois, setMois] = useState("");
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    let vivant = true;
    setD(null); setErreur("");
    appeler("saisiePilotage", mois ? { mois } : {}).then((r) => {
      if (!vivant) return;
      setD(r); if (!mois) setMois(r.mois);
      setForm({ salaires: Object.fromEntries(Object.entries(r.saisie.salaires || {}).map(([s, v]) => [s, String(v)])), amortissements: r.saisie.amortissements ? String(r.saisie.amortissements) : "", fraisStructure: r.saisie.fraisStructure ? String(r.saisie.fraisStructure) : "", note: r.saisie.note || "" });
    }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [mois]);
  const nombre = (s) => Number(String(s || "").replace(/[^\d]/g, "")) || 0;
  const total = form ? Object.values(form.salaires).reduce((t, x) => t + nombre(x), 0) : 0;
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await appeler("enregistrerSaisiePilotage", { mois, salaires: Object.fromEntries(Object.entries(form.salaires).map(([s, x]) => [s, nombre(x)])), amortissements: nombre(form.amortissements), fraisStructure: nombre(form.fraisStructure), note: form.note });
      onToast?.("Saisie enregistrée.", "ok"); recharger();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const lecture = d && !d.peutSaisir;
  return (
    <>
      <EnTetePage Icone={Banknote} titre="Masse salariale et frais de structure" sousTitre="Chaque mois, par site : salaires et charges sociales du personnel opérationnel. Saisis par la Direction ou Mme Tano" />
      <Erreur texte={erreur} />
      {!d || !form ? !erreur && <ChargementZone /> : (
        <>
          <div className="bg-white rounded-3xl border border-slate-200 p-3">
            <Select value={mois} onChange={(e) => setMois(e.target.value)} aria-label="Mois" titre="Mois" icone={CalendarDays} className="w-full">
              {d.moisProposes.map((m) => <option key={m} value={m}>{titrePeriode(m)}</option>)}
            </Select>
          </div>
          {lecture && <div className="rounded-2xl border border-slate-200 bg-slate-50 text-slate-600 text-sm p-3 flex gap-2"><Lock className="w-4 h-4 shrink-0 mt-0.5" />Consultation : la saisie est faite par la Direction ou Mme Tano.</div>}
          <Carte titre={`Salaires et charges sociales par site · ${titrePeriode(mois)}`} Icone={Users}>
            <p className="text-xs text-slate-500 mb-3">Montant chargé du mois (salaires, primes, CNPS…). Le siège compte dans les frais de structure, pas dans le coefficient direct des sites.</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {d.sites.map((s) => (
                <label key={s} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <MapPin className="w-4 h-4 text-ls-blue-600 shrink-0" />
                  <span className="flex-1 min-w-0 text-sm font-bold text-[#0B1E45] mot-entier">{s}</span>
                  <input inputMode="numeric" disabled={lecture} value={form.salaires[s] ?? ""} placeholder="0" aria-label={`Salaires ${s}`}
                    onChange={(e) => setForm({ ...form, salaires: { ...form.salaires, [s]: e.target.value.replace(/[^\d\s]/g, "") } })}
                    className="w-36 text-right font-chiffres border border-slate-200 rounded-lg px-2 py-1.5 text-sm disabled:bg-slate-50" />
                </label>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-ls-blue-50 px-3 py-2"><span className="text-sm font-black text-[#0B1E45]">Total du mois</span><span className="font-chiffres font-black text-ls-blue-800">{F(total)}</span></div>
          </Carte>
          <Carte titre="Frais de structure du mois" Icone={Landmark}>
            <div className="grid sm:grid-cols-2 gap-3">
              <Champ label="Amortissements des équipements (F)"><input inputMode="numeric" disabled={lecture} value={form.amortissements} onChange={(e) => setForm({ ...form, amortissements: e.target.value.replace(/[^\d\s]/g, "") })} className={classeChamp} /></Champ>
              <Champ label="Autres frais de structure (F)"><input inputMode="numeric" disabled={lecture} value={form.fraisStructure} onChange={(e) => setForm({ ...form, fraisStructure: e.target.value.replace(/[^\d\s]/g, "") })} className={classeChamp} /></Champ>
            </div>
            <Champ label="Note" className="mt-3"><textarea disabled={lecture} rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={classeChamp} /></Champ>
          </Carte>
          {!lecture && <button onClick={enregistrer} disabled={envoi} className="w-full py-3.5 rounded-2xl text-white font-black bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 shadow-md">{envoi ? "Enregistrement…" : "Enregistrer la saisie du mois"}</button>}
          {d.saisie.histo?.length > 0 && (
            <Carte titre="Historique de la saisie" Icone={Clock}>
              <ul className="space-y-1.5 text-sm">{[...d.saisie.histo].reverse().map((h, i) => <li key={i} className="text-slate-600"><b className="text-[#0B1E45]">{h.action}</b> par {h.par?.nom || "?"} le {new Date(h.at).toLocaleDateString("fr-FR")} · masse {F(h.masse)}</li>)}</ul>
            </Carte>
          )}
        </>
      )}
    </>
  );
}
