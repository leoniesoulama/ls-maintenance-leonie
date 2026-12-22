// Dépenses du service financier par catégorie détaillée (v561) : mois, total, par catégorie, par service, par site, par
// charge du Pilotage ; chaque chiffre ouvre ses paiements ; export PDF / Excel.
import React, { useEffect, useState } from "react";
import { Tags, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { Carte } from "../caisse/ui";
import { ChargementZone, ValeurAjustee } from "../habillage";
import { useDetail, fcfa } from "../DetailChiffre";
import BoutonsExport from "../ExportRapport";
import { appeler, messageErreur } from "../session";
import { lignesExportCategories } from "../../functions/shared/caisse/categories-finance.js";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const titreMois = (m) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const decaler = (m, n) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const jour = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/") : "");

export default function DepensesCategories({ onOuvrirDemande, onToast }) {
  const actuel = new Date().toISOString().slice(0, 7);
  const [mois, setMois] = useState(actuel);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState("parCategorie");
  const dt = useDetail();
  useEffect(() => {
    let actif = true; setR(null); setErreur("");
    appeler("depensesFinanceParCategorie", { mois }).then((x) => actif && setR(x)).catch((e) => actif && setErreur(messageErreur(e)));
    return () => { actif = false; };
  }, [mois]);

  const lignesDe = (filtre) => (r?.lignes || []).filter(filtre).map((x, i) => ({
    cle: `${x.demande}-${i}`, titre: x.objet || x.categorie, valeur: fcfa(x.montant),
    sous: [jour(x.at), x.num, x.fournisseur, x.ref && `réf. ${x.ref}`, x.categorie, x.service, x.site, x.engins.length ? x.engins.join(", ") : ""].filter(Boolean).join(" · "),
    onClick: onOuvrirDemande ? () => onOuvrirDemande(x.demande) : undefined,
  }));
  const champ = { parCategorie: (c, x) => (c.cle === "?" ? !x.groupe && x.categorie === c.libelle : x.categorie === c.libelle),
    parService: (c, x) => (x.service || "Service non indiqué") === c.libelle, parSite: (c, x) => (x.site || "Site non indiqué") === c.libelle,
    parCharge: (c, x) => (x.charge || "Catégorie non indiquée") === c.libelle || (c.cle === "aucune" && x.charge === "Pas une charge du mois") };
  const ouvrir = (c) => dt.ouvrir({ titre: c.libelle, sous: `${titreMois(mois)} · ${fcfa(c.montant)}`, lignes: lignesDe((x) => champ[vue](c, x)), vide: "Aucun paiement." });
  const liste = r?.[vue] || [];
  const max = Math.max(1, ...liste.map((c) => c.montant));

  return (
    <Carte titre="Dépenses du service financier par catégorie" Icone={Tags} classe="bg-violet-100 text-violet-700">
      <div className="flex items-center gap-2 mb-3">
        <button onClick={() => setMois(decaler(mois, -1))} aria-label="Mois précédent" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
        <span className="flex-1 text-center font-black text-[#0B1E45] capitalize">{titreMois(mois)}</span>
        <button onClick={() => setMois(decaler(mois, 1))} disabled={mois >= actuel} aria-label="Mois suivant" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
      </div>
      {!r && !erreur && <ChargementZone />}
      {erreur && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">{erreur}</div>}
      {r && (<>
        <button onClick={() => dt.ouvrir({ titre: "Tous les paiements du service financier", sous: titreMois(mois), lignes: lignesDe(() => true), vide: "Aucun paiement ce mois-ci." })}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-700 to-violet-500 text-white p-3 text-left">
          <span className="block text-xs font-bold opacity-90">Payé ce mois par la Caisse (service financier)</span>
          <ValeurAjustee className="block text-2xl font-black font-chiffres tabular-nums">{fcfa(r.total)}</ValeurAjustee>
          <span className="block text-[11px] opacity-90">{r.lignes.length} objet(s) payé(s)</span>
        </button>
        {r.nonCategorise > 0 && (
          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {fcfa(r.nonCategorise)} payés sans catégorie (demandes faites avant la v561).
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 my-3 bg-white rounded-full p-1 border border-slate-200 w-fit">
          {[["parCategorie", "Catégorie"], ["parService", "Service"], ["parSite", "Site"], ["parCharge", "Pilotage"]].map(([k, l]) => (
            <button key={k} onClick={() => setVue(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${vue === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "text-slate-600"}`}>{l}</button>
          ))}
        </div>
        {!liste.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucun paiement du service financier ce mois-ci.</div>}
        <div className="space-y-1.5">
          {liste.map((c) => (
            <button key={c.cle} onClick={() => ouvrir(c)} className="w-full text-left rounded-xl bg-white border border-slate-200 hover:border-violet-300 p-2.5">
              <span className="flex items-baseline gap-2">
                <span className="flex-1 min-w-0 text-sm font-bold text-[#0B1E45] mot-entier">{c.libelle}</span>
                <span className="text-sm font-black font-chiffres tabular-nums text-violet-700 whitespace-nowrap">{fcfa(c.montant)}</span>
              </span>
              {vue === "parCategorie" && c.groupe && <span className="block text-[11px] text-slate-500">{c.groupe}{c.compte ? ` · compte ${c.compte}` : ""}</span>}
              <span className="block h-1.5 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><span className="block h-full bg-violet-500 rounded-full" style={{ width: `${Math.max(3, (c.montant / max) * 100)}%` }} /></span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <BoutonsExport nom={`Depenses par categorie ${mois}`} lignes={() => lignesExportCategories(r, `Dépenses du service financier par catégorie — ${titreMois(mois)}`)} rubrique="COMPTABILITÉ" onToast={onToast} />
        </div>
      </>)}
      {dt.fenetre}
    </Carte>
  );
}
