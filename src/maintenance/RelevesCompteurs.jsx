// =============================================================
// Kilomètres et compteurs horaires de toute la flotte, à télécharger en PDF ou en Excel (22/12/2026, Mme SOULAMA :
// « possibilité d'extraire l'ensemble km et horodateur en PDF et Excel »). Période au choix (6 mois au plus), site,
// recherche d'un engin ou d'un chauffeur. Le serveur rend 31 jours par appel : la période est lue morceau par morceau.
// =============================================================
import React, { useMemo, useState } from "react";
import { Gauge, Truck, CalendarDays, Search, AlertTriangle, Clock, Route, ListChecks, Download } from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau, ChargementZone } from "../habillage";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import { Carte, classeChamp } from "../caisse/ui";
import BoutonsExport from "../ExportRapport";
import { appeler, messageErreur } from "../session";
import { REGISTRE } from "../data/parc";
import {
  deplier, syntheseReleves, totauxReleves, filtrerReleves, lignesExportReleves, decouperPeriode, controlerPeriode, indexRegistre, cleVehicule, MAX_JOURS_PERIODE,
} from "../../functions/shared/maintenance/releves-compteurs.js";

const iso = (d) => d.toISOString().slice(0, 10);
const fr = (d) => (d ? d.split("-").reverse().join("/") : "—");
const fmt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("fr-FR"));
const PAR_PAGE = 200;

function bornes(periode) {
  const now = new Date();
  const auj = iso(now);
  const y = now.getUTCFullYear(); const m = now.getUTCMonth();
  if (periode === "7j") return [iso(new Date(now.getTime() - 6 * 86400000)), auj];
  if (periode === "30j") return [iso(new Date(now.getTime() - 29 * 86400000)), auj];
  if (periode === "mois_dernier") return [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 0)))];
  if (periode === "3mois") return [iso(new Date(Date.UTC(y, m - 2, 1))), auj];
  return [iso(new Date(Date.UTC(y, m, 1))), auj];
}

export default function RelevesCompteurs({ sites = [], onBack, libelleRetour = "Accueil", onDossier, onToast }) {
  const [periode, setPeriode] = useState("mois");
  const [libre, setLibre] = useState(() => bornes("mois"));
  const [du, au] = periode === "libre" ? libre : bornes(periode);
  const [site, setSite] = useState("");
  const [source, setSource] = useState("");
  const [recherche, setRecherche] = useState("");
  const [engin, setEngin] = useState("");
  const [charge, setCharge] = useState(null); // { du, au, rows }
  const [avance, setAvance] = useState(null);
  const [erreur, setErreur] = useState("");
  const [page, setPage] = useState(1);
  const idx = useMemo(() => indexRegistre(REGISTRE), [charge]); // eslint-disable-line react-hooks/exhaustive-deps

  const ko = controlerPeriode(du, au, iso(new Date()));
  const afficher = async () => {
    if (ko || avance) return;
    setErreur(""); setCharge(null); setEngin(""); setPage(1);
    const tranches = decouperPeriode(du, au);
    const rows = []; const manques = new Set();
    try {
      for (let i = 0; i < tranches.length; i++) {
        setAvance({ fait: i, total: tranches.length });
        const r = await appeler("relevesCompteurs", { du: tranches[i][0], au: tranches[i][1] });
        rows.push(...(r?.releves || []).map(deplier));
        (r?.manques || []).forEach((x) => manques.add(x));
      }
      setCharge({ du, au, rows, manques: [...manques] });
    } catch (e) { setErreur(messageErreur(e)); }
    setAvance(null);
  };

  const filtres = useMemo(() => (charge ? filtrerReleves(charge.rows, { site, source, recherche, registre: idx }) : []), [charge, site, source, recherche, idx]);
  const synthese = useMemo(() => syntheseReleves(filtres, idx), [filtres, idx]);
  const detail = useMemo(() => (engin ? filtres.filter((r) => cleVehicule(idx.get(r.cle)?.id || r.vehicule) === cleVehicule(engin)) : filtres), [filtres, engin, idx]);
  const t = totauxReleves(synthese, filtres);
  const sitesListe = useMemo(() => [...new Set([...sites, ...(charge?.rows || []).map((r) => r.site).filter(Boolean)])].sort(), [sites, charge]);
  const libFiltres = [site, source === "pointage" ? "pointage des chauffeurs" : source === "maintenance" ? "saisies de la Maintenance" : "", recherche && `« ${recherche} »`, engin && `engin ${engin}`]
    .filter(Boolean).join(" · ");

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>{libelleRetour}</BoutonRetour>
      <EnTetePage Icone={Gauge} titre="Kilomètres et compteurs horaires"
        sousTitre="Tous les compteurs pointés par les chauffeurs et notés par la Maintenance, à télécharger en PDF ou en Excel." />

      <Carte titre="Période et filtres" Icone={CalendarDays}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label="Période" icone={CalendarDays} className={classeChamp}>
            <option value="mois">Ce mois-ci</option>
            <option value="mois_dernier">Le mois dernier</option>
            <option value="7j">Les 7 derniers jours</option>
            <option value="30j">Les 30 derniers jours</option>
            <option value="3mois">Les 3 derniers mois</option>
            <option value="libre">Dates au choix…</option>
          </Select>
          <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" icone={Truck} className={classeChamp}>
            <option value="">Tous les sites</option>
            {sitesListe.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          {periode === "libre" && (
            <div className="sm:col-span-2 grid grid-cols-2 gap-2">
              <label className="text-xs font-bold text-[#0B1E45]">Du<input type="date" value={libre[0]} max={iso(new Date())} onChange={(e) => setLibre([e.target.value, libre[1]])} className={`${classeChamp} mt-1`} /></label>
              <label className="text-xs font-bold text-[#0B1E45]">Au<input type="date" value={libre[1]} max={iso(new Date())} onChange={(e) => setLibre([libre[0], e.target.value])} className={`${classeChamp} mt-1`} /></label>
            </div>
          )}
          <Select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source" icone={ListChecks} className={classeChamp}>
            <option value="">Pointage et Maintenance</option>
            <option value="pointage">Pointage des chauffeurs seulement</option>
            <option value="maintenance">Saisies de la Maintenance seulement</option>
          </Select>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={recherche} onChange={(e) => { setRecherche(e.target.value); setPage(1); }} placeholder="Plaque, marque ou chauffeur" className={`${classeChamp} pl-9`} />
          </div>
        </div>
        <p className="text-xs text-slate-600 mt-2">Du <b>{fr(du)}</b> au <b>{fr(au)}</b>. Au plus {MAX_JOURS_PERIODE} jours (6 mois) en une fois.</p>
        {ko && <p className="text-xs font-bold text-red-600 mt-1">{ko}</p>}
        <button onClick={afficher} disabled={!!ko || !!avance}
          className="mt-3 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 py-3 text-sm font-bold text-white shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          <Download size={16} /> {charge ? "Recharger les relevés" : "Afficher les relevés"}
        </button>
      </Carte>

      {avance && <ChargementZone texte={avance.total > 1 ? `Lecture des relevés… ${avance.fait + 1} / ${avance.total}` : "Lecture des relevés…"} />}
      {erreur && <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex gap-2"><AlertTriangle size={18} className="shrink-0" />{erreur}</div>}

      {charge && !avance && (
        <>
          {charge.manques?.length > 0 && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">Non lu : {charge.manques.join(", ")}. Réessayez dans un instant.</div>}
          <Bandeau>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <ChiffreBandeau valeur={t.engins} libelle="Engins" sous={`${t.enginsKm} en km · ${t.enginsH} en heures`} />
              <ChiffreBandeau valeur={fmt(t.km)} libelle="Kilomètres parcourus" sous="journées pointées" />
              <ChiffreBandeau valeur={fmt(t.heures)} libelle="Heures de travail" sous="engins à compteur horaire" />
              <ChiffreBandeau valeur={t.releves} libelle="Relevés" sous={t.incoherents ? `${t.incoherents} incohérent(s)` : "aucun incohérent"} alerte={t.incoherents > 0} />
            </div>
          </Bandeau>
          <BoutonsExport nom={`Releves_compteurs_${du}_${au}`} rubrique="KILOMÈTRES ET COMPTEURS" onToast={onToast}
            lignes={() => lignesExportReleves({ rows: detail, synthese: engin ? syntheseReleves(detail, idx) : synthese, du: charge.du, au: charge.au, filtres: libFiltres })} />

          <Carte titre={`Par engin (${synthese.length})`} Icone={Truck}>
            <p className="text-xs text-slate-500 mb-2">Touchez un engin pour ne voir que ses relevés, et le télécharger seul.</p>
            <Tableau
              lignes={synthese}
              cle={(s) => `${s.engin}|${s.unite}`}
              vide="Aucun relevé pour ce choix."
              onLigne={(s) => { setEngin(engin === s.engin ? "" : s.engin); setPage(1); }}
              classeLigne={(s) => (engin === s.engin ? "bg-orange-50" : "")}
              colonnes={[
                { titre: "Engin", rendu: (s) => <div><div className="font-mono font-bold text-slate-900 whitespace-nowrap">{s.engin}</div><div className="text-[11px] text-slate-500 mot-entier">{[s.marque, s.sites.join(", ")].filter(Boolean).join(" · ")}</div></div> },
                { titre: "Premier relevé", classe: "text-right", rendu: (s) => s.premier ? <div><div className="font-chiffres whitespace-nowrap">{fmt(s.premier.v)} {s.unite}</div><div className="text-[11px] text-slate-500">{fr(s.premier.date)}</div></div> : "—" },
                { titre: "Dernier relevé", classe: "text-right", rendu: (s) => s.dernier ? <div><div className="font-chiffres whitespace-nowrap">{fmt(s.dernier.v)} {s.unite}</div><div className="text-[11px] text-slate-500">{fr(s.dernier.date)}</div></div> : "—" },
                { titre: "Parcouru", classe: "text-right", rendu: (s) => <div><div className="font-chiffres font-bold whitespace-nowrap">{fmt(s.parcouru)} {s.unite}</div><div className="text-[11px] text-slate-500">{s.journees} journée(s)</div></div> },
                { titre: "Moyenne / journée", classe: "text-right", rendu: (s) => (s.moyenne != null ? <span className="font-chiffres whitespace-nowrap">{fmt(s.moyenne)} {s.unite}</span> : "—") },
                { titre: "Chauffeurs", classe: "text-right", rendu: (s) => <span className="font-chiffres">{s.chauffeurs}</span> },
                { titre: "", rendu: (s) => (s.incoherents ? <Pastille classe="bg-red-100 text-red-700">{s.incoherents} incohérent(s)</Pastille> : null) },
              ]}
            />
          </Carte>

          <Carte titre={`${engin ? `Relevés de ${engin}` : "Tous les relevés"} (${detail.length})`} Icone={Route}>
            {engin && (
              <div className="flex flex-wrap gap-2 mb-2">
                <button onClick={() => setEngin("")} className="rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-ls-blue-700">Tous les engins</button>
                {onDossier && <button onClick={() => onDossier(engin)} className="rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 px-3 py-1.5 text-xs font-bold text-white">Dossier de l'engin</button>}
              </div>
            )}
            <Tableau
              lignes={detail.slice(0, page * PAR_PAGE)}
              cle={(r, i) => `${r.date}|${r.vehicule}|${r.source}|${i}`}
              vide="Aucun relevé pour ce choix."
              largeurMin={720}
              colonnes={[
                { titre: "Date", rendu: (r) => <div><div className="font-bold whitespace-nowrap">{fr(r.date)}</div>{r.service && <div className="text-[11px] text-slate-500">{r.service}</div>}</div> },
                { titre: "Engin", rendu: (r) => <span className="font-mono font-bold whitespace-nowrap">{r.vehicule}</span> },
                { titre: "Début", classe: "text-right", rendu: (r) => <span className="font-chiffres whitespace-nowrap">{r.depart != null ? `${fmt(r.depart)} ${r.unite}` : "—"}</span> },
                { titre: "Fin / relevé", classe: "text-right", rendu: (r) => <span className="font-chiffres whitespace-nowrap">{(r.releve ?? r.fin) != null ? `${fmt(r.releve ?? r.fin)} ${r.unite}` : "—"}</span> },
                { titre: "Parcouru", classe: "text-right", rendu: (r) => (r.parcouru != null ? <span className="font-chiffres font-bold whitespace-nowrap">{fmt(r.parcouru)} {r.unite}</span>
                  : r.incoherent ? <Pastille classe="bg-red-100 text-red-700">{r.incoherent}</Pastille>
                    : r.source === "pointage" ? <span className="text-[11px] text-slate-500">fin non pointée</span> : "—") },
                { titre: "Chauffeur / auteur", rendu: (r) => <span className="mot-entier">{r.nom || "—"}</span> },
                { titre: "Site", rendu: (r) => <span className="mot-entier">{r.site || "—"}</span> },
                { titre: "Source", rendu: (r) => <Pastille classe={r.source === "pointage" ? "bg-ls-blue-50 text-ls-blue-700" : "bg-emerald-50 text-emerald-700"}>
                  {r.source === "pointage" ? (r.changement ? "Pointage · changement" : `Pointage · ${r.etat.toLowerCase()}`) : "Maintenance"}</Pastille> },
              ]}
            />
            {detail.length > page * PAR_PAGE && (
              <button onClick={() => setPage((p) => p + 1)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-ls-blue-700">
                <Clock size={14} className="inline mr-1" />Afficher {Math.min(PAR_PAGE, detail.length - page * PAR_PAGE)} de plus (le PDF et l'Excel contiennent tout)
              </button>
            )}
          </Carte>
        </>
      )}
    </div>
  );
}
