// =============================================================
// Stock général de la flotte (Mme SOULAMA, 12/12/2026) : un seul stock pour toute la flotte, tous les magasins.
// On entre par un rayon (pneumatique, mécanique, électricité…) ou par engin (ce qui a été posé sur chaque
// camion). Les rayons regroupent les catégories des articles du stock (PART_CATEGORIES) ; un article sans
// catégorie connue tombe dans « Autres ». Les pneus viennent du registre des pneus (une fiche par n° de série).
// =============================================================
import React, { useMemo, useState } from "react";
import {
  CircleDot, Cog, Zap, Droplets, Wrench, Hammer, Boxes, Truck, ArrowLeftRight, HardHat, MapPin, PackageX, Inbox, Warehouse, List,
} from "lucide-react";
import Select from "../Select";
import { EnTetePage, BoutonRetour } from "../habillage";
import { Fenetre } from "../caisse/ui";
import Tableau from "../Tableau";
import { getEngin, enginId } from "../data/parc";
import { affectationDe } from "../../functions/shared/maintenance/affectation-stock.js";

export const RAYONS = {
  pneumatique: { titre: "Pneumatique", sous: "Pneus, chambres, valves", Icone: CircleDot, teinte: "bg-slate-100 text-slate-700", categories: ["Pneumatique"] },
  mecanique: { titre: "Mécanique", sous: "Freins, embrayage, suspension, pont…", Icone: Cog, teinte: "bg-ls-blue-50 text-ls-blue-700",
    categories: ["Freinage", "Embrayage", "Suspension", "Direction", "Transmission / Pont", "Refroidissement", "Joints & garnitures"] },
  electricite: { titre: "Électricité", sous: "Batteries, éclairage, câblage", Icone: Zap, teinte: "bg-amber-50 text-amber-700", categories: ["Électrique / Batterie"] },
  huiles: { titre: "Huiles et filtration", sous: "Huiles, graisses, filtres", Icone: Droplets, teinte: "bg-emerald-50 text-emerald-700", categories: ["Filtration", "Huiles & lubrifiants"] },
  carrosserie: { titre: "Carrosserie", sous: "Tôlerie, rétroviseurs, bâches", Icone: Wrench, teinte: "bg-purple-50 text-purple-700", categories: ["Carrosserie"] },
  outillage: { titre: "Outillage et consommables", sous: "Outils, visserie, consommables", Icone: Hammer, teinte: "bg-orange-50 text-ls-orange-700", categories: ["Outillage", "Consommables"] },
  autres: { titre: "Autres", sous: "Articles sans catégorie", Icone: Boxes, teinte: "bg-rose-50 text-rose-700", categories: [] },
};
const CATEGORIES_CONNUES = Object.values(RAYONS).flatMap((r) => r.categories);
/** Rayon d'un article du stock d'après sa catégorie */
export const rayonDe = (categorie) => Object.keys(RAYONS).find((k) => RAYONS[k].categories.includes(categorie)) || "autres";
export const dansRayon = (it, rayon) => !rayon || rayonDe(it.category) === rayon || (rayon === "autres" && !CATEGORIES_CONNUES.includes(it.category));

const nombre = (n) => new Intl.NumberFormat("fr-FR").format(n || 0);

export function StockGeneral({ stock = [], entries = [], pneus = {}, onRayon, onSite, onTout, onPneus, onMouvements, onHse, onBack }) {
  const [site, setSite] = useState("");
  const [engin, setEngin] = useState(null);
  const sites = useMemo(() => [...new Set([...stock.map((it) => it.site), ...Object.values(pneus || {}).filter((p) => p.location !== "CAMION").map((p) => p.lieu)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [stock, pneus]);
  const articles = stock.filter((it) => !site || it.site === site);
  const listePneus = Object.values(pneus || {});
  const enStockPneu = (p) => ["STOCK", "REPARATION", "RECHAPAGE"].includes(p.location);
  // Par site (magasin) : articles, unités, ruptures et pneus en stock de chaque magasin
  const parSite = useMemo(() => {
    const m = {};
    const de = (s) => (m[s] ||= { site: s, articles: 0, unites: 0, ruptures: 0, pneus: 0 });
    stock.forEach((it) => { if (!it.site) return; const x = de(it.site); x.articles++; x.unites += Number(it.quantity) || 0; if (!(Number(it.quantity) > 0)) x.ruptures++; });
    listePneus.filter((p) => enStockPneu(p) && p.lieu).forEach((p) => { de(p.lieu).pneus++; });
    return Object.values(m).sort((a, b) => a.site.localeCompare(b.site, "fr"));
  }, [stock, pneus]); // eslint-disable-line react-hooks/exhaustive-deps
  const pneusStock = listePneus.filter((p) => enStockPneu(p) && (!site || p.lieu === site)).length;
  const pneusMontes = listePneus.filter((p) => p.location === "CAMION").length;
  const parRayon = (k) => {
    const l = articles.filter((it) => dansRayon(it, k));
    return { articles: l.length, unites: l.reduce((s, it) => s + (Number(it.quantity) || 0), 0), ruptures: l.filter((it) => !(Number(it.quantity) > 0)).length };
  };
  // Par engin : pièces posées (sorties du stock) et pneus montés
  const engins = useMemo(() => {
    const m = {};
    const de = (immat) => { const id = enginId(immat); return (m[id] ||= { id, pieces: [], pneus: [], reserves: [] }); };
    // v634 : articles du stock affiliés à l'engin (réservés pour lui, encore en magasin)
    stock.filter((it) => !site || it.site === site).forEach((it) => { const a = affectationDe(it); if (a?.type === "engin") a.engins.forEach((x) => de(x).reserves.push(it)); });
    entries.filter((e) => e.type === "piece_changee" && e.camion && (!site || (e.stock_site || e.site) === site))
      .forEach((e) => de(e.camion).pieces.push(e));
    listePneus.filter((p) => p.location === "CAMION" && p.immat).forEach((p) => de(p.immat).pneus.push(p));
    return Object.values(m).map((x) => ({ ...x, derniere: x.pieces.map((e) => String(e.ts || "")).sort().pop() || "" }))
      .sort((a, b) => (b.pieces.length + b.reserves.length) - (a.pieces.length + a.reserves.length) || a.id.localeCompare(b.id));
  }, [entries, pneus, site, stock]); // eslint-disable-line react-hooks/exhaustive-deps
  const [voirEngins, setVoirEngins] = useState(false);

  const tuile = (k, { Icone, titre, sous, teinte }, chiffres, action) => (
    <button key={k} onClick={action} className="rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 p-3 flex flex-col items-center justify-center text-center gap-1.5 min-h-[128px] active:scale-[0.98]">
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${teinte}`}><Icone className="w-5 h-5" /></span>
      <span className="text-sm font-black text-[#0B1E45] leading-tight">{titre}</span>
      <span className="text-[11px] text-slate-500 leading-tight">{sous}</span>
      {chiffres}
    </button>
  );

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Pièces et pneus</BoutonRetour>
      <EnTetePage Icone={Boxes} titre="Stock général" sousTitre="Toute la flotte, tous les magasins : par rayon, par site ou par engin" />
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3">
        <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Magasin">
          <option value="">Toute la flotte (tous les magasins)</option>
          {sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>

      <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45] px-1 pt-1"><span aria-hidden className="w-2.5 h-2.5 rounded-full bg-ls-blue-700" />Maintenance</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
        {tuile("pneumatique", RAYONS.pneumatique,
          <span className="text-xs font-bold text-slate-700"><b className="font-chiffres">{nombre(pneusStock)}</b> en stock · <b className="font-chiffres">{nombre(pneusMontes)}</b> monté{pneusMontes > 1 ? "s" : ""}{parRayon("pneumatique").articles > 0 && <> · <b className="font-chiffres">{parRayon("pneumatique").articles}</b> autre{parRayon("pneumatique").articles > 1 ? "s" : ""} article{parRayon("pneumatique").articles > 1 ? "s" : ""}</>}</span>, onPneus)}
        {Object.entries(RAYONS).filter(([k]) => k !== "pneumatique").map(([k, r]) => {
          const c = parRayon(k);
          if (k === "autres" && !c.articles) return null;
          return tuile(k, r, (
            <span className="text-xs font-bold text-slate-700">
              <b className="font-chiffres">{nombre(c.articles)}</b> article{c.articles > 1 ? "s" : ""}
              {c.ruptures > 0 && <span className="ml-1 inline-flex items-center gap-0.5 text-red-600"><PackageX className="w-3 h-3" />{c.ruptures}</span>}
            </span>
          ), () => onRayon(k, site || null));
        })}
      </div>

      <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45] px-1 pt-1"><span aria-hidden className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Par site</h2>
      {parSite.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />Aucun magasin n'a encore d'article.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
          {parSite.map((x) => tuile(`site-${x.site}`, { Icone: Warehouse, titre: x.site, sous: x.articles ? `${nombre(x.unites)} unité${x.unites > 1 ? "s" : ""} en stock` : "Pneus seulement", teinte: "bg-emerald-50 text-emerald-700" }, (
            <span className="text-xs font-bold text-slate-700">
              <b className="font-chiffres">{nombre(x.articles)}</b> article{x.articles > 1 ? "s" : ""}
              {x.pneus > 0 && <> · <b className="font-chiffres">{nombre(x.pneus)}</b> pneu{x.pneus > 1 ? "s" : ""}</>}
              {x.ruptures > 0 && <span className="ml-1 inline-flex items-center gap-0.5 text-red-600"><PackageX className="w-3 h-3" />{x.ruptures}</span>}
            </span>
          ), () => onSite(x.site)))}
        </div>
      )}

      <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45] px-1 pt-1"><span aria-hidden className="w-2.5 h-2.5 rounded-full bg-ls-orange-500" />Autres façons de voir</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 auto-rows-fr">
        {tuile("engins", { Icone: Truck, titre: "Par engin", sous: "Réservé en stock et posé sur chaque camion", teinte: "bg-ls-blue-50 text-ls-blue-700" },
          <span className="text-xs font-bold text-slate-700"><b className="font-chiffres">{engins.length}</b> engin{engins.length > 1 ? "s" : ""}</span>, () => setVoirEngins(true))}
        {tuile("tout", { Icone: List, titre: "Tous les articles", sous: "La liste complète, avec recherche", teinte: "bg-slate-100 text-slate-700" },
          <span className="text-xs font-bold text-slate-700"><b className="font-chiffres">{nombre(articles.length)}</b> article{articles.length > 1 ? "s" : ""}</span>, () => onTout(site || null))}
        {tuile("mouvements", { Icone: ArrowLeftRight, titre: "Entrées et sorties", sous: "Tout ce qui est entré ou sorti du stock", teinte: "bg-emerald-50 text-emerald-700" }, null, () => onMouvements(site || null))}
        {onHse && tuile("hse", { Icone: HardHat, titre: "HSE : ÉPI et sécurité", sous: "Stock et dotations du service HSE", teinte: "bg-amber-50 text-amber-700" }, null, onHse)}
      </div>

      {voirEngins && (
        <Fenetre titre="Stock par engin" Icone={Truck} onClose={() => setVoirEngins(false)}>
          {engins.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />Aucune pièce posée, réservée ni pneu monté pour l'instant.</div>
          ) : (
            <Tableau colonnes={[
              { titre: "Engin", rendu: (x) => <span className="font-mono font-bold text-ls-blue-800">{x.id}</span> },
              { titre: "Modèle", rendu: (x) => getEngin(x.id)?.marque || "—" },
              { titre: "En stock pour lui", classe: "text-right", rendu: (x) => x.reserves.length },
              { titre: "Pièces posées", classe: "text-right", rendu: (x) => x.pieces.length },
              { titre: "Pneus montés", classe: "text-right", rendu: (x) => x.pneus.length },
              { titre: "Dernière pose", rendu: (x) => (x.derniere ? x.derniere.slice(0, 10).split("-").reverse().join("/") : "—") },
            ]} lignes={engins} cle={(x) => x.id} largeurMin={420} onLigne={(x) => setEngin(x)} />
          )}
        </Fenetre>
      )}
      {engin && (
        <Fenetre titre={`Engin ${engin.id}`} Icone={Truck} sous={getEngin(engin.id)?.marque || ""} onClose={() => setEngin(null)} z="z-[70]">
          <h3 className="text-sm font-black text-[#0B1E45] mb-1.5">En stock, réservé à cet engin ({engin.reserves.length})</h3>
          {engin.reserves.length === 0 ? <p className="text-xs text-slate-500 mb-3">Aucun article du stock affilié à cet engin.</p> : (
            <div className="mb-3"><Tableau colonnes={[
              { titre: "Article", rendu: (it) => <b>{it.part}</b> },
              { titre: "Qté", classe: "text-right", rendu: (it) => <b className={(Number(it.quantity) || 0) === 0 ? "text-red-700" : ""}>{Number(it.quantity) || 0}</b> },
              { titre: "Magasin", rendu: (it) => [it.site, it.emplacement].filter(Boolean).join(" · ") || "—" },
            ]} lignes={[...engin.reserves].sort((a, b) => String(a.part).localeCompare(String(b.part), "fr"))} cle={(it) => it.id} largeurMin={360} /></div>
          )}
          <h3 className="text-sm font-black text-[#0B1E45] mb-1.5">Pièces posées ({engin.pieces.length})</h3>
          {engin.pieces.length === 0 ? <p className="text-xs text-slate-500 mb-3">Aucune pièce sortie du stock pour cet engin.</p> : (
            <Tableau colonnes={[
              { titre: "Date", rendu: (e) => String(e.ts || "").slice(0, 10).split("-").reverse().join("/") },
              { titre: "Pièce", rendu: (e) => e.piece || "—" },
              { titre: "Qté", classe: "text-right", rendu: (e) => e.quantite ?? "—" },
              { titre: "Magasin", rendu: (e) => e.stock_site || e.site || "—" },
              { titre: "OT", rendu: (e) => e.ot_numero || "—" },
            ]} lignes={[...engin.pieces].sort((a, b) => String(b.ts).localeCompare(String(a.ts)))} cle={(e) => e.id} largeurMin={420} />
          )}
          <h3 className="text-sm font-black text-[#0B1E45] mt-3 mb-1.5">Pneus montés ({engin.pneus.length})</h3>
          {engin.pneus.length === 0 ? <p className="text-xs text-slate-500">Aucun pneu enregistré sur cet engin.</p> : (
            <Tableau colonnes={[
              { titre: "Position", rendu: (p) => <span className="font-mono font-bold">{p.position || "—"}</span> },
              { titre: "N° de série", rendu: (p) => <span className="font-mono">{p.serial}</span> },
              { titre: "Dimension", rendu: (p) => [p.marque, p.dimension].filter(Boolean).join(" ") || "—" },
              { titre: "État", rendu: (p) => p.etat || "—" },
            ]} lignes={[...engin.pneus].sort((a, b) => String(a.position).localeCompare(String(b.position)))} cle={(p) => p.serial} largeurMin={380} />
          )}
        </Fenetre>
      )}
    </div>
  );
}
