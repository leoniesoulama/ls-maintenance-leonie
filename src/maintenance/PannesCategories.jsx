// Pannes par catégorie (v563, « affiner de la même manière pour l'enregistrement des pannes ») : mois, site ; pannes,
// immobilisantes, roulent encore, reviennent (même engin, même système, moins de 30 jours), jours d'immobilisation ; par
// système, organe, symptôme, cause, origine de la cause, site, engin ; chaque chiffre ouvre ses pannes ; PDF / Excel.
import React, { useMemo, useState } from "react";
import { Layers, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import Select from "../Select";
import { Carte, classeChamp } from "../caisse/ui";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour } from "../habillage";
import { useDetail } from "../DetailChiffre";
import BoutonsExport from "../ExportRapport";
import { pannesParCategorie, lignesExportPannes } from "../../functions/shared/maintenance/categories-pannes.js";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const titreMois = (m) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const decaler = (m, n) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const bornes = (m) => ({ debut: Date.parse(`${m}-01T00:00:00Z`), fin: Date.parse(`${decaler(m, 1)}-01T00:00:00Z`) });
const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
const AXES = [["parSysteme", "Système"], ["parOrgane", "Organe"], ["parSymptome", "Symptôme"], ["parCause", "Cause"], ["parOrigine", "Origine"], ["parSite", "Site"], ["parEngin", "Engin"]];
const CHAMP = { parSysteme: "systeme", parSymptome: "symptome", parCause: "cause", parOrigine: "origine", parSite: "site" };

export function PannesCategories({ entries, sites, onBack, onDetail, onToast }) {
  const actuel = new Date().toISOString().slice(0, 7);
  const [mois, setMois] = useState(actuel);
  const [site, setSite] = useState("");
  const [axe, setAxe] = useState("parSysteme");
  const dt = useDetail();
  const r = useMemo(() => pannesParCategorie(entries || [], { ...bornes(mois), site }), [entries, mois, site]);

  const lignes = (filtre) => r.lignes.filter(filtre).map((x) => ({
    cle: x.id, titre: `${x.camion}${x.numero ? ` · ${x.numero}` : ""}`, valeur: x.roule ? "roule" : `${x.jours} j`, alerte: !!x.recidive,
    sous: [jour(x.ts), x.site, [x.systeme, x.sous, x.organe].filter(Boolean).join(" › ") || "Non classée", x.symptome, x.cause, x.recidive && `revient (panne du ${jour(x.recidive.ts)})`, x.description].filter(Boolean).join(" · "),
    onClick: onDetail ? () => onDetail(x) : undefined,
  }));
  const appartient = (c, x) => {
    if (c.cle === "?") {
      if (axe === "parOrgane") return !x.organe;
      if (axe === "parEngin") return !x.camion;
      return !x[CHAMP[axe]];
    }
    if (axe === "parOrgane") return `${x.organe} (${x.systeme})` === c.libelle;
    if (axe === "parEngin") return x.camion.toUpperCase().replace(/[^A-Z0-9]/g, "") === c.cle;
    return x[CHAMP[axe]] === c.libelle;
  };
  const ouvrir = (c) => dt.ouvrir({ titre: c.libelle, sous: `${titreMois(mois)} · ${c.nombre} panne(s) · ${c.jours} j d'immobilisation`, lignes: lignes((x) => appartient(c, x)), vide: "Aucune panne." });
  const ouvrirFiltre = (titre, filtre) => dt.ouvrir({ titre, sous: titreMois(mois), lignes: lignes(filtre), vide: "Aucune panne." });
  const liste = r[axe] || [];
  const max = Math.max(1, ...liste.map((c) => c.nombre));

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={Layers} titre="Pannes par catégorie" sousTitre="Ce qui tombe en panne, pourquoi, et combien de jours" />
      <Carte titre="Mois et site">
        <div className="flex items-center gap-2">
          <button onClick={() => setMois(decaler(mois, -1))} aria-label="Mois précédent" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
          <span className="flex-1 text-center font-black text-[#0B1E45] capitalize">{titreMois(mois)}</span>
          <button onClick={() => setMois(decaler(mois, 1))} disabled={mois >= actuel} aria-label="Mois suivant" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">
          <option value="">Tous les sites</option>
          {(sites || []).map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Carte>
      <Bandeau className="!p-3">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <ChiffreBandeau libelle="Pannes" valeur={r.total} onClick={() => ouvrirFiltre("Toutes les pannes", () => true)} />
          <ChiffreBandeau libelle="Immobilisantes" valeur={r.immobilisantes} onClick={() => ouvrirFiltre("Pannes qui immobilisent le camion", (x) => !x.roule)} />
          <ChiffreBandeau libelle="Roulent encore" valeur={r.roulantes} onClick={() => ouvrirFiltre("Camions en panne qui travaillent encore", (x) => x.roule)} />
          <ChiffreBandeau libelle="Reviennent (30 j)" valeur={r.recidives} accent={r.recidives > 0} onClick={() => ouvrirFiltre("Pannes qui reviennent : même engin, même système", (x) => !!x.recidive)} />
          <ChiffreBandeau libelle="Jours d'immobilisation" valeur={r.joursImmobilisation} onClick={() => ouvrirFiltre("Pannes qui immobilisent le camion", (x) => !x.roule)} />
        </div>
      </Bandeau>
      {(r.nonClassees > 0 || r.sansOrgane > 0) && (
        <button onClick={() => ouvrirFiltre("Pannes à classer", (x) => !x.organe)} className="w-full text-left rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{r.nonClassees > 0 ? `${r.nonClassees} panne(s) sans système` : ""}{r.nonClassees > 0 && r.sansOrgane > 0 ? " · " : ""}{r.sansOrgane > 0 ? `${r.sansOrgane} sans organe précis` : ""} : complétez la fiche panne (déclarées avant cette version, ou par un chauffeur).</span>
        </button>
      )}
      <Carte titre="Répartition" Icone={Layers}>
        <div className="flex flex-wrap gap-1.5 mb-3 bg-white rounded-2xl p-1 border border-slate-200 w-fit">
          {AXES.map(([k, l]) => (
            <button key={k} onClick={() => setAxe(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${axe === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "text-slate-600"}`}>{l}</button>
          ))}
        </div>
        {!liste.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucune panne ce mois-ci.</div>}
        <div className="space-y-1.5">
          {liste.map((c) => (
            <button key={c.cle} onClick={() => ouvrir(c)} className="w-full text-left rounded-xl bg-white border border-slate-200 hover:border-ls-blue-300 p-2.5">
              <span className="flex items-baseline gap-2">
                <span className="flex-1 min-w-0 text-sm font-bold text-[#0B1E45] mot-entier">{c.libelle}</span>
                <span className="text-sm font-black font-chiffres tabular-nums text-ls-blue-700 whitespace-nowrap">{c.nombre} panne{c.nombre > 1 ? "s" : ""}</span>
              </span>
              <span className="block text-[11px] text-slate-500">{c.jours} jour(s) d'immobilisation</span>
              <span className="block h-1.5 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><span className="block h-full bg-ls-blue-500 rounded-full" style={{ width: `${Math.max(3, (c.nombre / max) * 100)}%` }} /></span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <BoutonsExport nom={`Pannes par categorie ${mois}`} lignes={() => lignesExportPannes(r, `Pannes par catégorie — ${titreMois(mois)}${site ? ` — ${site}` : ""}`)} rubrique="MAINTENANCE" onToast={onToast} />
        </div>
      </Carte>
      {dt.fenetre}
    </div>
  );
}
