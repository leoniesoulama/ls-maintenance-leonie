// =============================================================
// Chiffre d'affaires par jour, par mois et pour le mois en cours (21/12/2026, Mme SOULAMA : « là où il y a les données du
// chiffre d'affaires, elles doivent être visibles par jour et par mois, et pour le mois en cours »).
// Lu dans les rapports d'activité gardés (commande caPeriodes) ; aujourd'hui = calcul en direct. Les journées passées qui
// n'ont pas encore de rapport sont calculées une par une, comme dans le rapport du mois.
// Logique : functions/shared/rapports/ca-periodes.js. Réservé aux personnes du rapport d'activité (contrôle serveur).
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { TrendingUp, CalendarDays, CalendarRange, Sun, RefreshCw, Radio, ChevronRight, FileText } from "lucide-react";
import { Carte } from "../caisse/ui";
import { ChargementZone, ValeurAjustee } from "../habillage";
import Select from "../Select";
import { appeler, messageErreur } from "../session";
import BoutonsExport from "../ExportRapport";
import { lignesExportCa } from "../../functions/shared/rapports/ca-periodes.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const fr = (d) => String(d || "").split("-").reverse().join("/");
const jourSemaine = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
const ONGLETS = [["courant", "Mois en cours", Sun], ["jour", "Par jour", CalendarDays], ["mois", "Par mois", CalendarRange]];

/**
 * @param site          "" = tous les sites
 * @param onOuvrirJour  (jour) → ouvrir le rapport de ce jour (facultatif)
 */
export default function CaPeriodes({ site = "", onOuvrirJour, onToast, auteur = "", titre = "Chiffre d'affaires par jour et par mois" }) {
  const [p, setP] = useState(null);
  const [erreur, setErreur] = useState("");
  const [refuse, setRefuse] = useState(false);
  const [tour, setTour] = useState(0);
  const [onglet, setOnglet] = useState("courant");
  const [mois, setMois] = useState("");
  const [calcul, setCalcul] = useState(null); // { fait, total }
  const vivant = useRef(true);
  useEffect(() => { vivant.current = true; return () => { vivant.current = false; }; }, []);

  useEffect(() => {
    let ok = true;
    setErreur("");
    appeler("caPeriodes", { site })
      .then((r) => { if (ok) { setP(r); setMois((m) => m || r.mois?.[0]?.mois || ""); } })
      .catch((e) => { if (!ok) return; if (/permission/.test(String(e?.code || ""))) setRefuse(true); else setErreur(messageErreur(e)); });
    return () => { ok = false; };
  }, [site, tour]);

  // Journées passées sans rapport du mois affiché : calculées une par une, puis relecture
  const moisVu = onglet === "jour" ? mois : p?.moisEnCours?.mois;
  const manquants = useMemo(() => (p?.mois || []).find((m) => m.mois === moisVu)?.manquants || [], [p, moisVu]);
  const essayes = useRef(new Set()); // une journée qui échoue n'est pas recalculée en boucle
  const enCours = useRef(false);
  const aCalculer = manquants.filter((d) => !essayes.current.has(d));
  useEffect(() => {
    if (enCours.current || !aCalculer.length) return;
    enCours.current = true;
    const liste = [...aCalculer];
    liste.forEach((d) => essayes.current.add(d));
    (async () => {
      setCalcul({ fait: 0, total: liste.length });
      for (let i = 0; i < liste.length && vivant.current; i++) {
        try { await appeler("preparerJourRapport", { date: liste[i] }); } catch { /* journée suivante */ }
        if (vivant.current) setCalcul({ fait: i + 1, total: liste.length });
      }
      enCours.current = false;
      if (vivant.current) { setCalcul(null); setTour((x) => x + 1); }
    })();
  }, [aCalculer.join(","), !!calcul]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = p?.moisEnCours;
  const joursDuMois = useMemo(() => {
    if (!p || !moisVu) return [];
    const [a, m] = moisVu.split("-").map(Number);
    const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const parDate = new Map((p.jours || []).map((j) => [j.date, j]));
    const l = [];
    for (let d = 1; d <= n; d++) {
      const date = `${moisVu}-${String(d).padStart(2, "0")}`;
      if (date > p.aujourdhui) break;
      l.push(parDate.get(date) || { date, manque: true });
    }
    return l;
  }, [p, moisVu]);
  const maxJour = Math.max(1, ...joursDuMois.map((j) => j.ca || 0));
  const maxMois = Math.max(1, ...(p?.mois || []).map((m) => m.ca || 0));

  if (refuse) return null; // pas autorisé à voir le chiffre d'affaires (contrôle serveur)
  // Avant octobre 2026, l'application n'a pas de rapport d'activité : le montant vient du Drive, sans rapport à ouvrir
  const avantRapports = (d) => !!p?.premierRapport && d < `${p.premierRapport}-01`;
  const ouvrable = (j) => !!onOuvrirJour && !j.manque && !avantRapports(j.date);
  const ouvrirJour = (j) => { if (ouvrable(j)) onOuvrirJour(j); };

  return (
    <Carte titre={titre} Icone={TrendingUp} classe="bg-ls-orange-100 text-ls-orange-700">
      <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-slate-100 mb-3">
        {ONGLETS.map(([k, l, I]) => (
          <button key={k} type="button" onClick={() => setOnglet(k)}
            className={`py-2 rounded-full text-[12px] sm:text-sm font-black flex items-center justify-center gap-1 ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>
            <I className="w-4 h-4 shrink-0" /> <span className="mot-entier leading-tight">{l}</span>
          </button>
        ))}
      </div>

      {erreur ? (
        <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-center justify-between gap-2">
          <span>{erreur}</span>
          <button type="button" onClick={() => setTour((x) => x + 1)} className="px-2.5 py-1.5 rounded-full bg-white border border-red-200 text-xs font-bold flex items-center gap-1 shrink-0"><RefreshCw className="w-3.5 h-3.5" />Réessayer</button>
        </div>
      ) : !p ? <ChargementZone texte="Lecture du chiffre d'affaires…" /> : (
        <div className="space-y-3">
          {calcul && (
            <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 text-[12px] text-ls-blue-900">
              Calcul des journées pas encore comptées : <b className="font-chiffres">{calcul.fait} / {calcul.total}</b>
              <span className="block mt-1 h-1.5 rounded-full bg-white overflow-hidden"><span className="block h-full bg-ls-blue-500" style={{ width: `${Math.round((calcul.fait / calcul.total) * 100)}%` }} /></span>
            </div>
          )}

          {onglet === "courant" && c && (
            <>
              <div className="rounded-2xl p-3.5 text-white bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 shadow-sm">
                <div className="text-[12.5px] font-bold text-white/90 first-letter:uppercase">{c.titre}{site ? ` · ${site}` : " · tous les sites"} (au {fr(p.aujourdhui)})</div>
                <ValeurAjustee className="font-chiffres tabular-nums text-3xl font-black leading-tight">{F(c.ca)}</ValeurAjustee>
                <div className="text-[11.5px] text-white/90 leading-snug">
                  {c.caLs < c.ca && <>Part LS <b className="font-chiffres">{F(c.caLs)}</b> · </>}
                  {c.jours} journée(s) comptée(s) sur {c.joursEcoules} · <b className="font-chiffres">{F(c.moyenne)}</b> par jour
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 auto-rows-fr">
                <Petit libelle="Aujourd'hui" valeur={c.aujourdhui ? F(c.aujourdhui.ca) : "—"} sous={c.aujourdhui?.direct ? "en direct" : c.aujourdhui ? "rapport de 20 h" : p.directIndisponible ? "pas encore calculé" : ""}
                  onClick={c.aujourdhui ? () => ouvrirJour(c.aujourdhui) : undefined} />
                <Petit libelle="Projection fin de mois" valeur={F(c.projection)} sous={`moyenne × ${c.joursDuMois} jours`} />
                {c.budgetADate > 0 && <Petit libelle="Budget à date" valeur={F(c.budgetADate)} sous={`réalisé ${String(c.tauxADate ?? 0).replace(".", ",")} %`} alerte={(c.tauxADate ?? 0) < 70} />}
              </div>
              {c.budget100 > 0 && (
                <div>
                  <div className="flex justify-between text-[11.5px] text-slate-600"><span>Budget du mois (100 %)</span><b className="font-chiffres">{F(c.budget100)}</b></div>
                  <div className="mt-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${(c.tauxADate ?? 0) >= 70 ? "bg-emerald-500" : "bg-ls-orange-500"}`} style={{ width: `${Math.min(100, Math.round((c.ca / c.budget100) * 100))}%` }} /></div>
                </div>
              )}
              <Barres jours={joursDuMois} max={maxJour} onJour={ouvrirJour} />
              <button type="button" onClick={() => { setMois(c.mois); setOnglet("jour"); }} className="w-full text-xs font-bold text-ls-blue-700 py-1 flex items-center justify-center gap-1">Voir le détail jour par jour <ChevronRight className="w-3.5 h-3.5" /></button>
            </>
          )}

          {onglet === "jour" && (
            <>
              <Select value={mois} onChange={(e) => setMois(e.target.value)} aria-label="Mois" titre="Mois" icone={CalendarDays} className="w-full">
                {(p.mois || []).map((m) => <option key={m.mois} value={m.mois}>{m.titre}{m.enCours ? " (en cours)" : ""}</option>)}
              </Select>
              {(() => { const m = (p.mois || []).find((x) => x.mois === mois); return m ? (
                <div className="flex items-baseline justify-between gap-2 px-1">
                  <span className="text-[12px] text-slate-600">{m.jours} journée(s) · moyenne <b className="font-chiffres">{F(m.moyenne)}</b></span>
                  <ValeurAjustee className="font-chiffres text-lg font-black text-ls-orange-600">{F(m.ca)}</ValeurAjustee>
                </div>) : null; })()}
              <div className="space-y-1">
                {[...joursDuMois].reverse().map((j) => (
                  <button key={j.date} type="button" disabled={!ouvrable(j)} onClick={() => ouvrirJour(j)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2.5 text-left disabled:cursor-default">
                    <span className="w-[74px] shrink-0">
                      <span className="block text-sm font-black text-[#0B1E45] font-chiffres">{fr(j.date).slice(0, 5)}</span>
                      <span className="block text-[11px] text-slate-500 first-letter:uppercase">{jourSemaine(j.date)}</span>
                    </span>
                    <span className="flex-1 min-w-0">
                      {j.manque ? <span className="text-[11.5px] text-slate-400 italic">{avantRapports(j.date) ? "Pas de saisie journalière dans le Drive" : "Pas encore calculé"}</span> : (
                        <span className="block h-2.5 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full rounded-full bg-ls-orange-500" style={{ width: `${Math.round(((j.ca || 0) / maxJour) * 100)}%` }} /></span>
                      )}
                      {!j.manque && <span className="block text-[11px] text-slate-500 mt-0.5">{j.vehicules} camion(s) / engin(s){j.direct ? <span className="text-red-600 font-bold"> · <Radio className="inline w-3 h-3" /> en direct</span> : ""}{j.drive ? <span className="text-emerald-700 font-bold"> · Drive</span> : ""}</span>}
                    </span>
                    {!j.manque && <span className="font-chiffres text-sm font-black whitespace-nowrap text-[#0B1E45]">{F(j.ca)}</span>}
                    {ouvrable(j) && <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />}
                  </button>
                ))}
              </div>
            </>
          )}

          {onglet === "mois" && (
            <div className="space-y-1.5">
              {(p.mois || []).map((m) => (
                <button key={m.mois} type="button" onClick={() => { setMois(m.mois); setOnglet("jour"); }}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left ${m.enCours ? "border-ls-orange-300 bg-ls-orange-50/60" : "border-slate-200 bg-white"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-[#0B1E45] first-letter:uppercase">{m.titre}{m.enCours ? <span className="ml-1.5 text-[10.5px] font-bold text-ls-orange-700">en cours</span> : null}</span>
                    <ValeurAjustee className="font-chiffres text-base font-black text-[#0B1E45]">{F(m.ca)}</ValeurAjustee>
                  </span>
                  <span className="block mt-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full rounded-full bg-ls-orange-500" style={{ width: `${Math.round(((m.ca || 0) / maxMois) * 100)}%` }} /></span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    {m.jours ? <>{m.jours} journée(s) comptée(s){m.joursDrive ? ` dont ${m.joursDrive} du Drive` : ""} · moyenne {F(m.moyenne)}</> : "Pas de saisie journalière (Drive ou application)"}
                    {m.manquants.length ? ` · ${m.manquants.length} pas encore calculée(s)` : ""}
                    {m.budget100 ? ` · budget ${F(m.budget100)}` : ""}
                  </span>
                  {m.factureHt != null && (
                    <span className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-100 px-2 py-1 text-[11.5px] text-emerald-900">
                      <span className="flex items-center gap-1"><FileText className="w-3.5 h-3.5 shrink-0" />Facturé (comptabilité) · {m.factures} facture(s){m.avoirs ? `, ${m.avoirs} avoir(s)` : ""}</span>
                      <span className="text-right leading-tight"><b className="font-chiffres">{F(m.factureHt)}</b> HT<span className="block text-[10.5px] text-emerald-700 font-chiffres">{F(m.factureTtc)} TTC</span></span>
                    </span>
                  )}
                </button>
              ))}
              <p className="text-[11px] text-slate-500">Touchez un mois pour le voir jour par jour.</p>
            </div>
          )}

          <BoutonsExport whatsapp={false} compact nom={`Chiffre_affaires_${site || "tous_sites"}_${p.aujourdhui}`} lignes={() => lignesExportCa(p)} auteur={auteur} rubrique="CHIFFRE D'AFFAIRES ESTIMÉ" onToast={onToast} />
          <p className="text-[11px] text-slate-500">Estimation, pas une facture. Une journée saisie dans les tableaux de bord du Drive (superviseurs) prend le chiffre du Drive{p.drive?.couverture && Object.keys(p.drive.couverture).length ? ` (saisies jusqu'au ${fr(Object.values(p.drive.couverture).sort().at(-1))})` : ""} ; les autres journées viennent de leur rapport d'activité (bilan de 8 h du lendemain, sinon point de 20 h) ; aujourd'hui est calculé en direct. Le facturé vient de la comptabilité (Drive) : une facture d'un mois peut porter sur le travail d'un mois précédent.</p>
        </div>
      )}
    </Carte>
  );
}

function Petit({ libelle, valeur, sous, onClick, alerte = false }) {
  const B = onClick ? "button" : "div";
  return (
    <B type={onClick ? "button" : undefined} onClick={onClick} className={`rounded-2xl border p-2.5 text-center flex flex-col items-center justify-center ${alerte ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <span className="text-[11px] font-bold text-slate-500">{libelle}</span>
      <ValeurAjustee className="font-chiffres text-base font-black text-[#0B1E45]">{valeur}</ValeurAjustee>
      {sous ? <span className="text-[10.5px] text-slate-500">{sous}</span> : null}
    </B>
  );
}

/** Petit graphique du mois : une barre par jour (toucher = rapport du jour) */
function Barres({ jours, max, onJour }) {
  if (!jours.length) return null;
  return (
    <div>
      <div className="flex items-end gap-[2px] h-20 px-0.5">
        {jours.map((j) => (
          <button key={j.date} type="button" title={`${fr(j.date)} : ${j.manque ? "pas encore calculé" : F(j.ca)}`} onClick={() => onJour(j)}
            className="flex-1 min-w-0 h-full flex items-end">
            <span className={`block w-full rounded-t ${j.manque ? "bg-slate-200" : j.direct ? "bg-red-400" : "bg-ls-orange-500"}`}
              style={{ height: j.manque ? "6%" : `${Math.max(4, Math.round(((j.ca || 0) / max) * 100))}%` }} />
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-slate-400 font-chiffres mt-0.5"><span>{fr(jours[0].date).slice(0, 5)}</span><span>{fr(jours[jours.length - 1].date).slice(0, 5)}</span></div>
    </div>
  );
}
