// =============================================================
// Accueil des Opérations rangé en portes (validé par Mme SOULAMA le 12/12/2026, comme la Maintenance) : 3 chiffres,
// « À faire pour vous », puis 4 portes : Convois et bons, Sites et personnel, Camions et engins, Rapports et alertes.
// Une porte ouvre la liste de ses écrans (une ligne d'explication et un compteur chacun). Rien n'est retiré : toutes les
// vues de l'ancien accueil (16 tuiles, 10 chiffres, activité par site) restent accessibles depuis une porte.
// =============================================================
import React, { useMemo } from "react";
import {
  Route, ListChecks, FileText, LineChart, Fuel, Wallet, Users, Send, Flag, ArrowRightLeft, ShieldCheck, MapPinned, Truck, AlertTriangle,
  Wrench, ShoppingCart, Boxes, LayoutDashboard, BarChart3, Bell, Settings, ClipboardList, Check, FolderOpen, CalendarDays, DoorOpen,
} from "lucide-react";
import { BoutonRetour } from "../habillage";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { syntheseAccueil, bornesAccueil } from "../../functions/shared/operations/accueil.js";
import { nonLues } from "./ControleOps";
import { ouvrirModule } from "./AccueilOps";

export const PORTES_OPS = {
  convois: { titre: "Convois et bons", sous: "Convois, journées, BL et production", Icone: Route, degrade: "from-emerald-600 to-emerald-500", clair: "bg-emerald-50 text-emerald-600" },
  personnel: { titre: "Sites et personnel", sous: "Qui est où, départs et arrivées", Icone: Users, degrade: "from-purple-700 to-purple-500", clair: "bg-purple-50 text-purple-600" },
  camions: { titre: "Camions et engins", sous: "États, pannes, pièces et stock", Icone: Truck, degrade: "from-ls-orange-500 to-amber-500", clair: "bg-orange-50 text-ls-orange-600" },
  rapports: { titre: "Rapports et alertes", sous: "Tableau de bord, rapports, alertes", Icone: BarChart3, degrade: "from-ls-blue-700 to-ls-blue-500", clair: "bg-ls-blue-50 text-ls-blue-600" },
};

const COULEURS_AFAIRE = {
  red: "border-red-200 bg-red-50 text-red-900 [&_.ic]:bg-red-600", emerald: "border-emerald-200 bg-emerald-50 text-emerald-900 [&_.ic]:bg-emerald-600",
  blue: "border-ls-blue-200 bg-ls-blue-50 text-[#0B1E45] [&_.ic]:bg-ls-blue-600", amber: "border-amber-200 bg-amber-50 text-amber-900 [&_.ic]:bg-amber-500",
  purple: "border-purple-200 bg-purple-50 text-purple-900 [&_.ic]:bg-purple-600",
};
const nf = (n) => Number(n || 0).toLocaleString("fr-FR");

/** Entrées de chaque porte : [clé, libellé, icône, vue (ou action), explication, nombre] */
function entreesPorte(porte, { onVue, onPanne, peutRH, peutRegler, compteurs }) {
  const c = compteurs;
  return {
    convois: [
      ["convois", "Créer ou suivre un convoi", Route, "convois", "Camions, chauffeurs, départ et arrivée", c.convoisOuverts],
      ["journalier", "Camion journalier", ListChecks, "journalier", "Production à la journée sur les sites sans convoi", 0],
      ["bl", "BL et documents", FileText, "bl", "Un bon par camion : manquants, photos, validation", c.blManquants],
      ["production", "Production et rentabilité", LineChart, "production", "Tonnage, voyages, jours, CA estimé", 0],
      ["carburant", "Carburant", Fuel, "carburant", "Demandes de carburant de la Caisse", 0],
      ["depenses", "Dépenses des opérations", Wallet, "depenses", "Toutes les dépenses du service Opération", 0],
    ],
    personnel: [
      ["entrees", "Entrées sur site", DoorOpen, "entrees", "Superviseur, puis coordinateur et RH : qui entre sur quel site", 0],
      ["sites", "Affectations par site", ArrowRightLeft, "sites", "Qui est sur chaque site : personnel, camions, engins", 0],
      ["departs", "Départs", Send, "chauffeurs", "Pré-enregistrer et faire partir un chauffeur", c.departs],
      ["arrivees", "Arrivées", Flag, "arrivees", "Confirmer l'arrivée sur le site d'accueil", c.arrivees],
      ["equipes", "Équipes du jour", ClipboardList, "equipes", "Maintenance et HSE présents sur chaque site", 0],
      ["hse", "HSE et incidents", ShieldCheck, "hse", "Accidents, incidents de pneus, équipes HSE", 0],
      peutRH && ["rh", "Signaler aux RH", Flag, "rh", "Maladie, demande d'explication, signalement", 0],
      ["planning", "Planning du personnel", CalendarDays, () => ouvrirModule("planning"), "Ouvre le module Planning", 0],
    ],
    camions: [
      ["suivi", "Suivi des camions", MapPinned, "suivi", "Où est chaque camion et ce qu'il fait", 0],
      ["etats", "États des camions", Truck, "camions", "En service, entretien, lavage, panne, arrêt", 0],
      ["panne", "Déclarer une panne", AlertTriangle, onPanne, "Signalement rapide à la Maintenance", 0],
      ["maintenance", "Pannes et maintenance", Wrench, "maintenance", "Immobilisés, pannes ouvertes, anomalies", c.immobilises],
      ["pieces", "Demandes de pièces", ShoppingCart, () => ouvrirModule("maintenance", "pieces"), "Ouvre les demandes d'achat de la Maintenance", 0],
      ["stock", "Stock et consommables", Boxes, "stock", "Disponibilité par site (lecture)", 0],
      ["flotte", "Dossier de chaque engin", FolderOpen, () => ouvrirModule("flotte"), "Ouvre le module Flotte : papiers, conducteurs, pannes", 0],
    ],
    rapports: [
      ["synthese", "Synthèse de la période", LayoutDashboard, "synthese", "Les 10 chiffres et l'activité de chaque site", 0],
      ["tableau", "Tableau de bord et exports", BarChart3, "tableau", "Disponibilité du parc, personnel du jour, exports", 0],
      ["rapports", "Rapports journaliers", ClipboardList, "rapports", "Rapports des sites et attestations de lecture", 0],
      ["alertes", "Alertes", Bell, "alertes", "Alertes d'exploitation et conducteurs à confirmer", c.alertes],
      peutRegler && ["reglages", "Paramètres", Settings, "reglages", "Rôles, sites à convoi, unités et tarifs", 0],
    ],
  }[porte].filter(Boolean).map(([k, l, I, v, e, n]) => [k, l, I, typeof v === "function" ? v : () => onVue(v), e, n]);
}

export function PagePorteOps({ porte, onRetour, ctx, filtre, donnees, ...opts }) {
  const p = PORTES_OPS[porte];
  const compteurs = useCompteursOps(ctx, filtre, donnees);
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Accueil</BoutonRetour>
      <div className={`rounded-3xl bg-gradient-to-br ${p.degrade} text-white px-4 py-3.5 flex items-center gap-3 shadow-md`}>
        <span className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><p.Icone className="w-6 h-6" /></span>
        <div className="min-w-0"><h1 className="text-xl font-black leading-tight">{p.titre}</h1><div className="text-xs text-white/85">{p.sous}</div></div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {entreesPorte(porte, { ...opts, compteurs }).map(([k, libelle, I, action, explication, nombre]) => (
          <button key={k} onClick={action} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 px-3 py-3 flex items-center gap-3 text-left active:scale-[0.99] transition-shadow">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${p.clair}`}><I className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black text-[#0B1E45] mot-entier leading-tight">{libelle}</span>
              <span className="block text-xs text-slate-500 leading-snug mt-0.5">{explication}</span>
            </span>
            {nombre > 0 && <span className="min-w-[24px] h-6 px-2 rounded-full bg-ls-orange-500 text-white text-xs font-black flex items-center justify-center font-chiffres">{nombre}</span>}
            <span className="text-xl font-black text-slate-300">›</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Compteurs communs à l'accueil et aux portes, pour le site choisi */
export function useCompteursOps(ctx, filtre, donnees) {
  const { u, cfg, actives, convois, personnes, alertes, pres, tentatives, ecriture } = ctx;
  return useMemo(() => {
    const { du, au } = bornesAccueil(filtre.periode, Date.now(), filtre.date);
    const s = syntheseAccueil({ contexte: filtre.site, du, au, actives, parc: donnees.parc || [], convois, personnes, pointage: donnees.pointage, alertes,
      anomalies: donnees.anomalies, tarifs: cfg.tarifs, tarifsJour: cfg.tarifsJour, tarifsHeure: cfg.tarifsHeure, tarifsVoyage: cfg.tarifsVoyage, tarifsMois: cfg.tarifsMois });
    const surSite = (site) => !filtre.site || site === filtre.site;
    const mesSites = new Set(ecriture);
    const convoisOuverts = convois.filter((c) => ["prevu", "en_route"].includes(c.statut) && surSite(c.site)).length;
    const aCompleter = convois.filter((c) => c.statut === "prevu" && c.aCompleter?.length && surSite(c.site)).length;
    const enRoute = convois.filter((c) => c.statut === "en_route" && surSite(c.site) && mesSites.has(c.site)).length;
    const departs = pres.filter((p) => p.etat === "prevu" && surSite(p.origine || p.destination)).length;
    const arrivees = pres.filter((p) => p.etat === "parti" && mesSites.has(p.destination) && surSite(p.destination)).length;
    const refusees = tentatives.filter((t) => Date.now() - t.at < 7 * 86400000).length;
    return { s, convoisOuverts, aCompleter, enRoute, departs, arrivees, refusees, blManquants: s.blManquants, immobilises: s.immobilises, alertes: nonLues(alertes, u) };
  }, [ctx, filtre, donnees]); // eslint-disable-line react-hooks/exhaustive-deps
}

const jourPointe = (d) => (!d || d === new Date().toISOString().slice(0, 10) ? "aujourd'hui" : `le ${d.slice(8, 10)}/${d.slice(5, 7)}`);

export function AccueilPortesOps({ ctx, filtre, donnees, onVue, onPorte, onPresents }) {
  const c = useCompteursOps(ctx, filtre, donnees);
  const { s } = c;
  const aFaire = [
    c.refusees > 0 && ["refus", "Affectations refusées (7 derniers jours)", AlertTriangle, () => onVue("alertes"), c.refusees, "red"],
    c.arrivees > 0 && ["arrivees", "Arrivées à confirmer sur vos sites", Flag, () => onVue("arrivees"), c.arrivees, "purple"],
    c.aCompleter > 0 && ["completer", "Convois à compléter avant le départ", Route, () => onVue("convois"), c.aCompleter, "amber"],
    c.enRoute > 0 && ["route", "Convois en route : arrivée à saisir", Route, () => onVue("convois"), c.enRoute, "emerald"],
    c.blManquants > 0 && ["bl", "BL manquants à régulariser", FileText, () => onVue("bl"), c.blManquants, "amber"],
    c.alertes > 0 && ["alertes", "Alertes non lues", Bell, () => onVue("alertes"), c.alertes, "red"],
  ].filter(Boolean);
  const dispo = (s.production || 0) + (s.disponibles || 0);
  const chiffre = (valeur, libelle, sous, couleur, action) => (
    <button onClick={action} className="rounded-2xl bg-white border border-slate-200 shadow-sm px-1.5 py-2.5 text-center active:scale-[0.98]">
      <div className={`text-lg font-black leading-none font-chiffres tabular-nums ${couleur}`}>{valeur}</div>
      <div className="text-[10.5px] text-slate-700 font-bold mt-1 leading-tight">{libelle}</div>
      <div className="text-[10px] text-slate-500 leading-tight">{sous}</div>
    </button>
  );
  const nombres = { convois: c.convoisOuverts + c.blManquants, personnel: c.arrivees + c.departs, camions: c.immobilises, rapports: c.alertes };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
        {chiffre(`${nf(dispo)} / ${nf(s.camions)}`, "Camions disponibles", `${nf(s.immobilises)} immobilisé(s)`, "text-emerald-700", () => onVue("suivi"))}
        {chiffre(nf(s.convois), "Convois réalisés", `${nf(s.tonnage)} t transportées`, "text-ls-blue-800", () => onVue("production"))}
        {chiffre(nf(s.personnel ?? s.chauffeurs), "Personnes affectées", `${nf(s.chauffeursEnService)} chauffeur(s) en service`, "text-purple-700", () => onVue("sites"))}
        {/* Pointage → Opérations (13/12/2026) : pointés du jour affiché, confirmés ou en attente de validation du superviseur */}
        {chiffre(nf(s.pointes), `Pointés ${jourPointe(ctx.datePointage)}`, `${nf(s.pointesConfirmes)} confirmé(s) · ${nf(s.pointesEnAttente)} en attente`, "text-rose-700", onPresents)}
      </div>
      {!aFaire.length ? (
        <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/60 px-3 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2"><Check className="w-4 h-4" />Rien en attente de votre part.</div>
      ) : (
        <section className="rounded-3xl bg-white border border-slate-200 shadow-sm px-3 py-3">
          <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45]"><span aria-hidden className="w-2.5 h-2.5 rounded-full bg-ls-orange-500" />À faire pour vous</h2>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {aFaire.map(([k, libelle, I, action, nombre, couleur]) => (
              <button key={k} onClick={action} className={`w-full rounded-xl border px-2.5 py-2 flex items-center gap-2.5 text-left text-sm font-bold ${COULEURS_AFAIRE[couleur]}`}>
                <span className="ic w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"><I className="w-4 h-4" /></span>
                <span className="flex-1 min-w-0 mot-entier leading-tight">{libelle}</span>
                {nombre > 0 && <span className="text-base font-black font-chiffres">{nombre}</span>}
                <span className="text-lg font-black opacity-60">›</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="grid grid-cols-2 gap-2.5 auto-rows-fr">
        {Object.entries(PORTES_OPS).map(([k, p]) => (
          <button key={k} onClick={() => onPorte(k)} className={`relative rounded-3xl bg-gradient-to-br ${p.degrade} text-white p-3.5 min-h-[118px] flex flex-col items-center justify-center text-center gap-2 shadow-md active:scale-[0.98]`}>
            {nombres[k] > 0 && <span className="absolute top-2 right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-white text-ls-orange-600 text-xs font-black flex items-center justify-center font-chiffres">{nombres[k]}</span>}
            <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center"><p.Icone className="w-6 h-6" /></span>
            <span className="text-[15px] font-black leading-tight">{p.titre}</span>
            <span className="text-[11px] text-white/85 leading-tight">{p.sous}</span>
          </button>
        ))}
      </div>
      {filtre.site === HORS_SITE && <p className="text-[11px] text-slate-500 text-center">Hors site : camions et personnes en transit ou en mission.</p>}
    </div>
  );
}
