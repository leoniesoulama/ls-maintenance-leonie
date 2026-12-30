// =====================================================================
// OBJECTIFS DU SERVICE RH (Mme SOULAMA, 30/12/2026) : chaque objectif mesuré tout seul, en vert (atteint), orange
// (presque) ou rouge (à corriger) ; toucher un objectif montre la liste de ce qui reste à faire. Rapport d'activité du
// jour ou du mois en PDF, Excel ou WhatsApp. Chaque jour ouvré à 18 h, l'équipe RH reçoit son niveau par notification.
// Logique : functions/shared/rh/objectifs.js ; serveur : functions/rh-objectifs.js.
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import { Target, ChevronLeft, ChevronRight, RefreshCw, Star, FolderOpen, Clock, Truck, Wallet, UserPlus, Activity, CalendarRange, ChevronRight as Fleche } from "lucide-react";
import { ChargementZone, ValeurAjustee } from "../habillage";
import { Carte } from "../caisse/ui";
import { useDetail } from "../DetailChiffre";
import { appeler, messageErreur } from "../session";
import BoutonsExport from "../ExportRapport";
import { GROUPES_OBJECTIFS, ETATS_OBJECTIF, PRIORITAIRES, lignesRapportJour, lignesRapportMois } from "../../functions/shared/rh/objectifs.js";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const ICONES_GROUPE = { dossiers: FolderOpen, pointage: Clock, flux: Truck, paie: Wallet, recrutement: UserPlus };
const FOND = { ok: "bg-emerald-50 border-emerald-200", moyen: "bg-orange-50 border-orange-200", ko: "bg-red-50 border-red-200", neutre: "bg-slate-50 border-slate-200" };
const PASTILLE = { ok: "bg-emerald-600", moyen: "bg-orange-500", ko: "bg-red-600", neutre: "bg-slate-400" };
const TEXTE = { ok: "text-emerald-700", moyen: "text-orange-700", ko: "text-red-700", neutre: "text-slate-500" };

function Onglet({ actif, onClick, children }) {
  return <button type="button" onClick={onClick} className={`flex-1 px-3 py-2 rounded-full text-sm font-bold ${actif ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>{children}</button>;
}

/** Une ligne d'objectif : niveau, libellé, résultat ; toucher = liste de ce qui reste */
function LigneObjectif({ o, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`w-full text-left rounded-2xl border p-3 flex items-center gap-3 ${FOND[o.etat]} hover:brightness-95`}>
      <span className={`w-3 h-3 rounded-full shrink-0 ${PASTILLE[o.etat]}`} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-bold text-[#0B1E45] text-sm mot-entier">{o.priorite && <Star className="w-3.5 h-3.5 text-ls-orange-500 fill-ls-orange-400 shrink-0" />}<span>{o.libelle}</span></span>
        <span className="block text-[11px] text-slate-600 mt-0.5">Cible : {o.cible}{o.sous ? ` · ${o.sous}` : ""}</span>
      </span>
      <span className="text-right shrink-0">
        <span className={`block font-black font-chiffres tabular-nums text-sm ${TEXTE[o.etat]}`}>{o.texte}</span>
        <span className={`block text-[10px] font-bold ${TEXTE[o.etat]}`}>{ETATS_OBJECTIF[o.etat]?.libelle}</span>
      </span>
      <Fleche className="w-4 h-4 text-slate-400 shrink-0" />
    </button>
  );
}

function Jour({ onToast, session, ouvrirDossier, onOuvrirDemande, dateDepart }) {
  const [date, setDate] = useState(dateDepart || aujourdhui());
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const detail = useDetail();
  useEffect(() => {
    let vivant = true;
    setR(null); setErreur("");
    appeler("objectifsRH", { date, ...(tour ? { direct: true } : {}) }).then((x) => vivant && setR(x)).catch((e) => vivant && setErreur(messageErreur(e)));
    return () => { vivant = false; };
  }, [date, tour]);

  const ouvrir = (o) => detail.ouvrir({
    titre: o.libelle, sous: `${o.texte} · cible : ${o.cible}`, sens: o.sens, faire: o.faire, vide: "Rien à faire : objectif atteint.",
    lignes: (o.lignes || []).map((l, i) => ({
      cle: `${o.cle}-${i}`, titre: l.titre, sous: [l.sous, l.site].filter(Boolean).join(" · "), valeur: l.valeur || "", alerte: !!l.alerte,
      onClick: l.demande && onOuvrirDemande ? () => { detail.fermer(); onOuvrirDemande(l.demande); }
        : l.matricule && ouvrirDossier ? () => { detail.fermer(); ouvrirDossier(l.matricule); } : undefined,
    })),
  });
  const groupes = useMemo(() => Object.keys(GROUPES_OBJECTIFS).map((g) => ({ g, liste: (r?.objectifs || []).filter((o) => o.groupe === g) })).filter((x) => x.liste.length), [r]);
  const prio = (r?.objectifs || []).filter((o) => PRIORITAIRES.includes(o.cle));
  const estAuj = date === aujourdhui();

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-2 flex items-center gap-2">
        <button type="button" onClick={() => setDate(decaler(date, -1))} aria-label="Jour précédent" className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center shrink-0"><ChevronLeft className="w-5 h-5" /></button>
        <input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className="min-w-0 flex-1 px-2 py-2 rounded-xl border border-slate-200 text-sm text-center font-semibold" />
        <button type="button" onClick={() => !estAuj && setDate(decaler(date, 1))} disabled={estAuj} aria-label="Jour suivant" className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center shrink-0 disabled:opacity-40"><ChevronRight className="w-5 h-5" /></button>
        {!estAuj && <button type="button" onClick={() => setDate(aujourdhui())} className="px-3 py-2 rounded-full bg-ls-blue-50 text-ls-blue-700 text-xs font-bold shrink-0">Aujourd'hui</button>}
      </div>
      {erreur && <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">{erreur}</div>}
      {!r && !erreur && <ChargementZone texte="Mesure des objectifs…" />}
      {r && (<>
        <div className="rounded-3xl p-4 text-white bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 shadow">
          <div className="flex items-center gap-4">
            <div className="relative w-24 h-24 shrink-0">
              <svg viewBox="0 0 36 36" className="w-24 h-24 -rotate-90" aria-hidden>
                <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.9" fill="none" stroke={r.pourcent >= 80 ? "#34d399" : r.pourcent >= 50 ? "#fb923c" : "#f87171"} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${r.pourcent} 100`} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-2xl font-black font-chiffres">{r.pourcent}%</span>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white/70">Objectifs du {fr(r.date)}</div>
              <div className="text-xl font-black leading-tight"><span className="font-chiffres">{r.atteints}</span> sur <span className="font-chiffres">{r.mesures}</span> atteints</div>
              <div className="text-xs text-white/80 mt-1">{r.garde ? "Relevé de 18 h" : estAuj ? `Situation à ${r.heure}` : "Recalculé pour ce jour"}{r.aCorriger ? ` · ${r.aCorriger} à corriger` : ""}</div>
              {r.garde && <button type="button" onClick={() => setTour((t) => t + 1)} className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-full bg-white/15"><RefreshCw className="w-3 h-3" />Recalculer</button>}
            </div>
          </div>
          <p className="text-[11px] text-white/70 mt-3">L'équipe RH reçoit ce niveau chaque jour ouvré à 18 h. Toucher un objectif pour voir ce qu'il reste à faire.</p>
        </div>
        {!!prio.length && (
          <Carte titre="Les 3 objectifs prioritaires" Icone={Star}>
            <div className="grid grid-cols-3 gap-2">
              {prio.map((o) => (
                <button key={o.cle} type="button" onClick={() => ouvrir(o)} className={`rounded-2xl border p-2 text-center flex flex-col items-center justify-center min-h-[96px] ${FOND[o.etat]}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${PASTILLE[o.etat]}`} />
                  <ValeurAjustee className={`mt-1 text-base font-black font-chiffres ${TEXTE[o.etat]}`}>{o.texte}</ValeurAjustee>
                  <span className="text-[11px] font-semibold text-slate-700 leading-tight mot-entier">{o.libelle}</span>
                </button>
              ))}
            </div>
          </Carte>
        )}
        {groupes.map(({ g, liste }) => (
          <Carte key={g} titre={GROUPES_OBJECTIFS[g].libelle} Icone={ICONES_GROUPE[g]}>
            <div className="space-y-2">{liste.map((o) => <LigneObjectif key={o.cle} o={o} onClick={() => ouvrir(o)} />)}</div>
          </Carte>
        ))}
        <Carte titre="Activité de l'équipe RH ce jour-là" Icone={Activity}>
          {!(r.activite || []).length ? <p className="text-sm text-slate-500">Aucune personne suivie.</p> : (
            <div className="space-y-2">
              {r.activite.map((a) => (
                <button key={a.nom} type="button" onClick={() => detail.ouvrir({ titre: a.nom, sous: `${a.total} action(s) dans l'application`, vide: "Aucune action enregistrée ce jour-là.",
                  lignes: a.detail.map((x, i) => ({ cle: i, titre: x })) })}
                  className="w-full text-left rounded-2xl border border-slate-200 bg-white p-3 flex items-center gap-3 hover:bg-slate-50">
                  <span className="w-9 h-9 rounded-full bg-ls-blue-100 text-ls-blue-800 font-black text-xs flex items-center justify-center shrink-0">{a.nom.split(" ").map((m) => m[0]).slice(0, 2).join("")}</span>
                  <span className="min-w-0 flex-1"><span className="block font-bold text-sm text-[#0B1E45] mot-entier">{a.nom}</span>
                    <span className="block text-[11px] text-slate-600 mot-entier">{a.detail.slice(0, 3).join(" · ") || "Aucune action enregistrée"}</span></span>
                  <span className="font-black font-chiffres text-lg text-ls-blue-700 shrink-0">{a.total}</span>
                </button>
              ))}
              <p className="text-[11px] text-slate-500">Actions enregistrées par l'application (validations, confirmations, saisies…), pas le temps de travail.</p>
            </div>
          )}
        </Carte>
        <Carte titre="Rapport d'activité du jour" Icone={Target}>
          <BoutonsExport nom={`Objectifs-RH-${r.date}`} lignes={() => lignesRapportJour(r, { activite: r.activite || [] })} auteur={session?.nom || ""} rubrique="RESSOURCES HUMAINES" onToast={onToast} />
        </Carte>
      </>)}
      {detail.fenetre}
    </div>
  );
}

function Mois({ onToast, session }) {
  const [mois, setMois] = useState(aujourdhui().slice(0, 7));
  const [h, setH] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    let vivant = true;
    setH(null); setErreur("");
    appeler("historiqueObjectifsRH", { mois }).then((x) => vivant && setH(x)).catch((e) => vivant && setErreur(messageErreur(e)));
    return () => { vivant = false; };
  }, [mois]);
  const releves = h?.releves || [];
  const cles = useMemo(() => {
    const m = new Map();
    for (const r of releves) for (const o of r.objectifs || []) if (!m.has(o.cle)) m.set(o.cle, o.libelle);
    return [...m.entries()];
  }, [releves]);
  const moyenne = releves.length ? Math.round(releves.reduce((s, r) => s + (r.pourcent || 0), 0) / releves.length) : null;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-2 flex items-center gap-2">
        <CalendarRange className="w-5 h-5 text-ls-blue-600 shrink-0 ml-1" />
        <input type="month" value={mois} max={aujourdhui().slice(0, 7)} onChange={(e) => e.target.value && setMois(e.target.value)} className="min-w-0 flex-1 px-2 py-2 rounded-xl border border-slate-200 text-sm font-semibold" />
      </div>
      {erreur && <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">{erreur}</div>}
      {!h && !erreur && <ChargementZone texte="Lecture des relevés…" />}
      {h && !releves.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          <Target className="w-8 h-8 mx-auto mb-2 text-slate-400" />Aucun relevé ce mois-ci. Le premier relevé est fait le prochain jour ouvré à 18 h.
        </div>
      )}
      {!!releves.length && (<>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center"><div className="text-2xl font-black font-chiffres text-ls-blue-700">{releves.length}</div><div className="text-xs font-semibold text-slate-600">relevés de 18 h</div></div>
          <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center"><div className={`text-2xl font-black font-chiffres ${moyenne >= 80 ? "text-emerald-700" : moyenne >= 50 ? "text-orange-600" : "text-red-700"}`}>{moyenne} %</div><div className="text-xs font-semibold text-slate-600">score moyen</div></div>
        </div>
        <Carte titre="Jours où chaque objectif est atteint" Icone={Target}>
          <div className="space-y-2">
            {cles.map(([k, lib]) => {
              const etats = releves.map((r) => (r.objectifs || []).find((o) => o.cle === k)?.etat).filter((e) => e && e !== "neutre");
              const ok = etats.filter((e) => e === "ok").length;
              const p = etats.length ? Math.round((ok / etats.length) * 100) : 0;
              return (
                <div key={k} className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm"><span className="font-semibold text-[#0B1E45] mot-entier">{lib}</span><span className="font-black font-chiffres shrink-0">{ok} / {etats.length}</span></div>
                  <div className="h-2 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><div className={`h-full ${p >= 80 ? "bg-emerald-500" : p >= 50 ? "bg-orange-400" : "bg-red-500"}`} style={{ width: `${p}%` }} /></div>
                </div>
              );
            })}
          </div>
        </Carte>
        <Carte titre="Jour par jour" Icone={CalendarRange}>
          <div className="space-y-1.5">
            {releves.map((r) => (
              <div key={r.date} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
                <span className="font-bold text-sm w-20 shrink-0">{fr(r.date).slice(0, 5)}</span>
                <span className="flex gap-0.5 flex-wrap min-w-0 flex-1">{(r.objectifs || []).map((o) => <span key={o.cle} title={o.libelle} className={`w-3 h-3 rounded-sm ${PASTILLE[o.etat]}`} />)}</span>
                <span className="font-black font-chiffres text-sm shrink-0">{r.atteints}/{r.mesures}</span>
              </div>
            ))}
          </div>
        </Carte>
        <Carte titre="Rapport d'activité du mois" Icone={Target}>
          <BoutonsExport nom={`Objectifs-RH-${mois}`} lignes={() => lignesRapportMois(releves, mois)} auteur={session?.nom || ""} rubrique="RESSOURCES HUMAINES" onToast={onToast} />
        </Carte>
      </>)}
    </div>
  );
}

export default function ObjectifsRH({ session, onToast, ouvrirDossier, onOuvrirDemande, dateDepart }) {
  const [onglet, setOnglet] = useState("jour");
  return (
    <div className="space-y-3">
      <div className="rounded-full bg-white border border-slate-200 p-1 flex gap-1">
        <Onglet actif={onglet === "jour"} onClick={() => setOnglet("jour")}>Jour</Onglet>
        <Onglet actif={onglet === "mois"} onClick={() => setOnglet("mois")}>Mois</Onglet>
      </div>
      {onglet === "jour" ? <Jour session={session} onToast={onToast} ouvrirDossier={ouvrirDossier} onOuvrirDemande={onOuvrirDemande} dateDepart={dateDepart} />
        : <Mois session={session} onToast={onToast} />}
    </div>
  );
}
