// =============================================================
// Onglet « Besoins à acheter » de la Planification (v577, Mme SOULAMA, 24/12/2026) : pour les interventions prévues
// (vidanges et travaux du plan d'entretien), les consommables à remplacer, comparés au stock du site ; seul ce qui
// manque part dans la demande d'achat, préparée dans le formulaire de la Maintenance (à compléter puis soumettre).
// Logique : functions/shared/maintenance/besoins-preventif.js (chargée à la demande, avec le plan).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { ShoppingCart, PackageCheck, PackageX, MapPin, CalendarClock, RefreshCw, Info, Truck, AlertTriangle } from "lucide-react";
import { ChargementZone, Bandeau, ChiffreBandeau } from "../habillage";
import { Carte, classeChamp } from "../caisse/ui";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import BoutonsExport from "../ExportRapport";
import { ChoixBoutons } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { getEngin } from "../data/parc";

let moduleBesoins = null;
const chargerBesoins = () => (moduleBesoins ||= import("../../functions/shared/maintenance/besoins-preventif.js"));
const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "—");
const unite = (u, n) => (u === "litre" ? "L" : u === "kit" ? (n > 1 ? "kits" : "kit") : n > 1 ? "pièces" : "pièce");

export default function BesoinsAcheter({ stock = [], onDemande, onToast }) {
  const [M, setM] = useState(null);
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [jours, setJours] = useState(30);
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [retires, setRetires] = useState({});

  useEffect(() => { chargerBesoins().then(setM).catch((e) => setErreur(messageErreur(e))); }, []);
  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("planPreventifMaintenance", {}).then((r) => { if (vivant) setD(r); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]);

  const tous = useMemo(() => (M && d ? M.besoinsPreventif({ taches: d.taches || [], getEngin, stock, jours }) : null), [M, d, stock, jours]);
  const sites = tous?.sites || [];
  const siteVu = site && sites.includes(site) ? site : "";
  const res = useMemo(() => (M && d ? M.besoinsPreventif({ taches: d.taches || [], getEngin, stock, jours, site: siteVu }) : null), [M, d, stock, jours, siteVu]);

  if (erreur) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
        <p className="flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{erreur}</p>
        <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
      </div>
    );
  }
  if (!res) return <ChargementZone texte="Calcul des besoins…" />;

  const parSite = res.sites.map((s) => ({ site: s, lignes: res.lignes.filter((l) => l.site === s) }));
  const sous = `${siteVu || "Tous les sites"} · interventions en retard et des ${jours} prochains jours`;
  const choisies = (lignes) => lignes.filter((l) => l.aAcheter > 0 && !retires[l.cle]);

  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-500">Ce qu'il faut acheter pour les vidanges et les travaux du plan d'entretien prévus, une fois déduit ce qui est déjà en stock sur le site.</div>
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" /> Interventions à préparer</div>
        <ChoixBoutons value={String(jours)} onChange={(v) => setJours(Number(v))}
          options={M.HORIZONS_BESOINS.map((j) => [String(j), `Retard + ${j} j`, CalendarClock])} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={siteVu} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} aria-label="Site" icone={MapPin} className={classeChamp}>
            <option value="">Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <button onClick={() => { setD(null); setTour((x) => x + 1); }} className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-ls-blue-700 shadow-sm">
            <RefreshCw size={16} /> Recalculer
          </button>
        </div>
      </div>

      <Bandeau>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau valeur={res.totaux.aAcheter} libelle="Articles à acheter" alerte={res.totaux.aAcheter > 0} />
          <ChiffreBandeau valeur={res.totaux.couverts} libelle="Couverts par le stock" />
          <ChiffreBandeau valeur={res.totaux.engins} libelle="Engins concernés" />
          <ChiffreBandeau valeur={res.sites.length} libelle="Sites" />
        </div>
      </Bandeau>

      {!res.lignes.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <PackageCheck className="w-8 h-8 text-emerald-500" />
          Rien à acheter pour les interventions de cette période.
        </div>
      )}

      {parSite.map(({ site: s, lignes }) => {
        const pret = choisies(lignes);
        return (
          <Carte key={s} titre={`${s} · ${lignes.length} article(s)`} Icone={MapPin}>
            <Tableau
              lignes={lignes}
              cle={(l) => l.cle}
              colonnes={[
                { titre: "", rendu: (l) => l.aAcheter > 0 ? (
                  <input type="checkbox" checked={!retires[l.cle]} onChange={() => setRetires((r) => ({ ...r, [l.cle]: !r[l.cle] }))} aria-label={`Prendre ${l.designation}`} />
                ) : <PackageCheck className="w-4 h-4 text-emerald-600" /> },
                { titre: "Article", rendu: (l) => <div><div className="font-bold text-slate-900 mot-entier">{l.designation}</div><div className="text-[11px] text-slate-500 mot-entier">{l.modele || "Modèle non précisé"}</div></div> },
                { titre: "Pour", rendu: (l) => <div className="text-[11px] text-slate-600 mot-entier"><span className="font-mono">{l.engins.slice(0, 4).join(", ")}</span>{l.engins.length > 4 ? ` +${l.engins.length - 4}` : ""}</div> },
                { titre: "Besoin", classe: "text-right", rendu: (l) => <span className="font-chiffres">{fmt(l.qte)} {unite(l.unite, l.qte)}{l.estime ? " *" : ""}</span> },
                { titre: "En stock", classe: "text-right", rendu: (l) => <span className="font-chiffres" title={l.articlesStock.map((a) => `${a.part} : ${a.quantite}`).join(" · ")}>{fmt(l.enStock)}</span> },
                { titre: "À acheter", classe: "text-right", rendu: (l) => l.aAcheter > 0
                  ? <Pastille classe="bg-red-100 text-red-700">{fmt(l.aAcheter)} {unite(l.unite, l.aAcheter)}</Pastille>
                  : <Pastille classe="bg-emerald-100 text-emerald-700">En stock</Pastille> },
              ]}
            />
            {pret.length > 0 ? (
              <button onClick={() => onDemande?.(M.demandeDepuisBesoins(pret, { site: s, jours }))} disabled={!onDemande}
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-black text-white shadow-md bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
                <ShoppingCart className="w-4 h-4" /> Faire la demande d'achat ({pret.length} article{pret.length > 1 ? "s" : ""})
              </button>
            ) : (
              <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-xs text-emerald-800 flex gap-2"><PackageCheck className="w-4 h-4 shrink-0" />Tout est en stock sur ce site{lignes.some((l) => l.aAcheter > 0) ? " (ou les articles manquants ont été décochés)" : ""}.</div>
            )}
          </Carte>
        );
      })}

      {res.lignes.length > 0 && <BoutonsExport obtenir={() => ({ nom: `Besoins_a_acheter_${d.aujourdhui}`, lignes: () => M.lignesExportBesoins(res, sous) })} rubrique="MAINTENANCE" onToast={onToast} />}

      <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 flex gap-2">
        <Info size={16} className="shrink-0 text-ls-blue-600" />
        <span>Les quantités viennent du plan de maintenance ; celles marquées * sont estimées (bidon habituel) : vérifiez-les avant d'envoyer.
          Le stock compté est celui du magasin du site, article par article (« Filtre à huile », « Huile moteur 15W40 »…). La demande s'ouvre préparée :
          ajoutez la référence exacte, le fournisseur et le prix, puis soumettez-la. Les contrôles (niveaux, serrages, mesures) n'ont rien à acheter.</span>
      </div>
      {res.sansArticle.length > 0 && (
        <div className="text-[11px] text-slate-400 flex items-center gap-1"><Truck className="w-3.5 h-3.5" /><PackageX className="w-3.5 h-3.5" /> {res.sansArticle.length} intervention(s) sans pièce à acheter (contrôles, mesures, réglages).</div>
      )}
    </div>
  );
}
