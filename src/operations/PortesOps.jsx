// =============================================================
// Accueil des Opérations : depuis le 16/12/2026, maquette « Accueil Opérations » (10 indicateurs cliquables, AccueilOperations.jsx),
// puis « À faire pour vous » et 4 portes : Convois et bons, Sites et personnel, Camions et engins, Rapports et alertes.
// Une porte ouvre la liste de ses écrans (une ligne d'explication et un compteur chacun). Rien n'est retiré : toutes les
// vues de l'ancien accueil (16 tuiles, 10 chiffres, activité par site) restent accessibles depuis une porte.
// =============================================================
import { ouvrirPanne } from "../ouvrirPanne";
import React, { useEffect, useMemo, useState } from "react";
import {
  Route, ListChecks, FileText, LineChart, Fuel, Wallet, Users, Send, Flag, ArrowRightLeft, ShieldCheck, MapPinned, Truck, AlertTriangle,
  Wrench, ShoppingCart, Boxes, LayoutDashboard, BarChart3, Bell, Settings, ClipboardList, Check, FolderOpen, CalendarDays, DoorOpen,
  HardHat, Bed, Thermometer, Plane, HelpCircle, UserX, CircleCheck, MapPin,
  Cctv, ChevronRight, Banknote as IconeCa, UserCog, Bus, BedDouble,
} from "lucide-react";
import { BoutonRetour } from "../habillage";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { syntheseAccueil, bornesAccueil, vehiculesDuPointage, synthesePointageJour } from "../../functions/shared/operations/accueil.js";
import { suivrePresentsDuJour } from "../pointage/pointage-service";
import { commandeOps } from "./operations-service";
import { lancer } from "./ui-ops";
import { ETATS as ETATS_MNT } from "../../functions/shared/maintenance/etats.js";
import { Tuile } from "../hse/habillageHse";
import Tableau from "../Tableau";
import { nonLues } from "./ControleOps";
import { ouvrirModule } from "./AccueilOps";
import AccueilOperations, { Detail } from "./AccueilOperations";
import ListeSiteOps from "./ListeSiteOps";
import OngletRepliable from "../OngletRepliable";
import ChauffeursRepos, { useChauffeursRepos } from "./ChauffeursRepos";
import { ListeArrivees } from "./ArriveesTransport";
import { useArriveesTransport } from "./arriveesTransport";
import { indicateursAccueilOps } from "../../functions/shared/operations/indicateurs-accueil.js";
import { estimerCA, caPrevuJour } from "../../functions/shared/operations/grille-ca.js";
import { lignesExploitation } from "../../functions/shared/operations/export-exploitation.js";
import CaPeriodes from "../rapports/CaPeriodes";
import BoutonsExport from "../ExportRapport";
import { voitRapportQuotidien } from "../../functions/shared/rapports/quotidien.js";
import { flotteIntegrale } from "../../functions/shared/rapports/index.js";
import { ENGINS } from "../data/parc";
import { useDetail } from "../DetailChiffre";
import { ValeurAjustee } from "../habillage";
import { cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { useVuePersistante } from "../vuePersistante";
import FicheActivite from "../FicheActivite";
import { ficheConvoi, ficheEntree, ficheBonTravail } from "../fiches";
import { habillageConvoi } from "./HabillageConvoi";
import { FenetreRemise } from "../bons/BonsTravail";
import { peutRemettreBon } from "../../functions/shared/bons/index.js";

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
      ["suivi_convois", "Suivi des convois", Cctv, "suivi_convois", "Vidéosurveillance : où est chaque véhicule, alertes, relève, rapports de mission", 0],
      ["convois", "Créer ou suivre un convoi", Route, "convois", "Camions, chauffeurs, départ et arrivée", c.convoisOuverts],
      ["journalier", "Camion journalier", ListChecks, "journalier", "Production à la journée sur les sites sans convoi", 0],
      ["bl", "BL et documents", FileText, "bl", "Un bon par camion : manquants, photos, validation", c.blManquants],
      ["production", "Production et rentabilité", LineChart, "production", "Tonnage, voyages, jours, CA estimé", 0],
      ["carburant", "Carburant", Fuel, "carburant", "Demandes de carburant de la Caisse", 0],
      ["depenses", "Dépenses des opérations", Wallet, "depenses", "Toutes les dépenses du service Opération", 0],
    ],
    personnel: [
      ["entrees", "Entrées sur site", DoorOpen, "entrees", "Superviseur, puis coordinateur et RH : qui entre sur quel site", 0],
      ["sites", "Rotation par site", ArrowRightLeft, "sites", "Qui est sur chaque site : personnel, camions, engins", 0],
      ["gestion_chauffeurs", "Gestion des chauffeurs", UserCog, "gestion_chauffeurs", "Retrait d'urgence, échange de postes, chauffeurs en repos à rappeler, suivi RH", 0],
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
    const s = syntheseAccueil({ contexte: filtre.site, du, au, actives, parc: donnees.parc || [], convois, personnes, pointage: donnees.pointage, vehiculesPointes: vehiculesDuPointage(ctx.joursPointage || []), alertes,
      anomalies: donnees.anomalies, tarifs: cfg.tarifs, tarifsJour: cfg.tarifsJour, tarifsHeure: cfg.tarifsHeure, tarifsVoyage: cfg.tarifsVoyage, tarifsMois: cfg.tarifsMois });
    const surSite = (site) => !filtre.site || site === filtre.site;
    const mesSites = new Set(ecriture);
    const convoisOuverts = convois.filter((c) => ["prevu", "en_route"].includes(c.statut) && surSite(c.contexte || c.site)).length;
    const aCompleter = convois.filter((c) => c.statut === "prevu" && c.aCompleter?.length && surSite(c.contexte || c.site)).length;
    const enRoute = convois.filter((c) => c.statut === "en_route" && surSite(c.contexte || c.site) && mesSites.has(c.contexte || c.site)).length;
    const departs = pres.filter((p) => p.etat === "prevu" && surSite(p.origine || p.destination)).length;
    const arrivees = pres.filter((p) => p.etat === "parti" && mesSites.has(p.destination) && surSite(p.destination)).length;
    const refusees = tentatives.filter((t) => Date.now() - t.at < 7 * 86400000).length;
    return { s, convoisOuverts, aCompleter, enRoute, departs, arrivees, refusees, blManquants: s.blManquants, immobilises: s.immobilises, alertes: nonLues(alertes, u) };
  }, [ctx, filtre, donnees]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Accueil des Opérations (maquette du 16/12/2026) : bandeau, Site et Date, 4 cartes et 10 indicateurs cliquables, détail
 * sous les cartes ; puis « À faire pour vous » et les 4 portes (toutes les sections restent accessibles).
 */
export function AccueilPortesOps({ ctx, filtre, donnees, onVue, onPorte, onFiltre }) {
  const c = useCompteursOps(ctx, filtre, donnees);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const date = ctx.datePointage || aujourdhui;
  // 29/12/2026 (Mme SOULAMA) : la liste du site d'abord ; le reste dans des onglets repliés, ouverts d'un toucher
  const [onglet, setOnglet] = useVuePersistante("ops-onglet", "");
  const basculer = (k) => setOnglet(onglet === k ? "" : k);
  // 29/12/2026 (Mme SOULAMA) : chauffeurs en repos tous sites (dernier site) et en attente de rotation, dans des onglets
  // repliés ; jours de suite « sans camion » pour la liste du site
  const repos = useChauffeursRepos(date);
  const arrivees = useArriveesTransport(filtre.site || "");
  // Camions immobilisés (15/12/2026) : Maintenance + pointage des chauffeurs (liste du serveur), « à vérifier » à part
  const [immo, setImmo] = useState(undefined);
  const [aVerifier, setAVerifier] = useState([]);
  useEffect(() => {
    commandeOps("listerImmobilisations", {}).then((r) => { setImmo(r.liste || []); setAVerifier(r.aVerifier || []); }).catch(() => setImmo(null));
  }, []);
  // Ce que les superviseurs ont dit des camions (16/12/2026) : annonce du matin, confirmation du soir
  const [camionsJour, setCamionsJour] = useState(null);
  useEffect(() => {
    let vivant = true;
    const lire = () => commandeOps("etatCamionsJour", { date }).then((r) => vivant && setCamionsJour(r)).catch(() => vivant && setCamionsJour(null));
    lire();
    const t = setInterval(lire, 5 * 60 * 1000);
    return () => { vivant = false; clearInterval(t); };
  }, [date]);
  // Bons de travail du jour (19/12/2026) : comptés avec les BL des convois (undefined = en lecture, null = illisibles)
  const [bonsTravail, setBonsTravail] = useState(undefined);
  const [tourBons, setTourBons] = useState(0);
  const [remiseBon, setRemiseBon] = useState(null);
  useEffect(() => { setBonsTravail(undefined); }, [date]);
  useEffect(() => {
    let vivant = true;
    const lire = () => commandeOps("bonsDuJour", { date }).then((r) => vivant && setBonsTravail(r.bons || [])).catch(() => vivant && setBonsTravail(null));
    lire();
    const t = setInterval(lire, 5 * 60 * 1000);
    return () => { vivant = false; clearInterval(t); };
  }, [date, tourBons]);
  // 21/12/2026 (Mme SOULAMA) : ajouter le bon directement depuis la liste des bons de l'accueil
  const actionBon = { peut: (l) => !!l.bon && peutRemettreBon(ctx.u, l.bon, ctx.cfg || {}), ajouter: (l) => setRemiseBon(l.bon) };
  const ind = useMemo(() => indicateursAccueilOps({ site: filtre.site, date, aujourdhui, actives: ctx.actives, personnes: ctx.personnes, jours: ctx.joursPointage,
    parc: donnees.parc || [], convois: ctx.convois, alertes: ctx.alertes, immobilisations: immo === undefined ? null : immo, camionsJour, bonsTravail }),
  [filtre.site, date, aujourdhui, ctx.actives, ctx.personnes, ctx.joursPointage, donnees.parc, ctx.convois, ctx.alertes, immo, camionsJour, bonsTravail]);
  const [fiche, setFiche] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const ouvrirVehicule = (l) => {
    const p = (donnees.pannes || []).filter((e) => e.type === "panne" && e.statut !== "termine" && cleMateriel(e.camion) === cleMateriel(l.nom))
      .sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")))[0];
    if (p) { setFiche({ f: ficheEntree(p) }); return; }
    // v535 : un camion immobilisé montre sa panne (ticket, ou ce que le pointage en dit), pas seulement son dossier
    if (l.etat === "immobilise") { ouvrirPanne({ immat: l.nom, info: { site: l.site, cause: l.cause, depuis: l.depuis, jours: l.jours, chauffeur: l.chauffeur } }); return; }
    try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(l.nom)); } catch { /* rien */ }
    ouvrirModule("flotte");
  };
  const onLigne = (k, l) => {
    if (["vehicules", "immobilises", "disponibles"].includes(k)) ouvrirVehicule(l);
    else if (k === "convois") setFiche({ f: ficheConvoi(l.convoi), h: habillageConvoi(l.convoi) });
    else if (k === "bons") setFiche(l.convoiObj ? { f: ficheConvoi(l.convoiObj), h: habillageConvoi(l.convoiObj) } : { f: ficheBonTravail(l.bon) });
    else if (k === "alertes" || k === "prioritaires") onVue("alertes");
  };
  const aVerifierSite = aVerifier.filter((x) => !filtre.site || x.site === filtre.site);
  const jj = (d) => String(d || "").split("-").reverse().join("/");
  const piedDetail = (k) => {
    if (k === "immobilises") return (
      <div className="mt-3 space-y-2">
        {aVerifierSite.length > 0 && (
          <details className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
            <summary className="text-[12px] font-bold text-amber-900 cursor-pointer">{aVerifierSite.length} état{aVerifierSite.length > 1 ? "s" : ""} de la Maintenance à mettre à jour (non comptés)</summary>
            <p className="text-[11px] text-amber-900 mt-1">En panne pour la Maintenance, mais vus au travail depuis (pointage, convoi, clôture du superviseur, bennage ou planning du Drive) : la Maintenance doit remettre leur état à jour.</p>
            <div className="mt-1.5 space-y-1">
              {aVerifierSite.map((x) => (
                <div key={`v-${x.site}-${x.immat}`} role="button" tabIndex={0} title="Voir la panne"
                  onClick={() => ouvrirPanne({ id: x.panne, immat: x.immat, info: { site: x.site, cause: x.cause, depuis: x.depuis, jours: x.jours, chauffeur: x.chauffeur, source: `Maintenance (vu au travail : ${x.preuve || "pointage"})` } })}
                  className="rounded-lg bg-white border border-amber-100 px-2 py-1.5 text-[12px] cursor-pointer hover:bg-amber-50">
                  <b className="font-mono text-slate-900">{x.immat}</b>{!filtre.site && x.site ? <span className="text-slate-500"> · {x.site}</span> : null}
                  <span className="block text-slate-600 mot-entier">En panne depuis le {jj(x.depuis)} ({x.cause}) · au travail le {jj(x.dernierTravail)} ({(x.preuve || "pointage").toLowerCase()}){x.chauffeur ? ` · ${x.chauffeur}` : ""}</span>
                </div>
              ))}
            </div>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onVue("maintenance")} className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-ls-blue-700">Voir les pannes ouvertes ›</button>
          <button disabled={envoi} onClick={async () => { setEnvoi(true); await lancer(ctx.onToast, "envoyerImmobilisations", {}, "Liste envoyée à la Direction, aux Opérations et à la Maintenance"); setEnvoi(false); }}
            className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-bold disabled:from-slate-300 disabled:to-slate-300">Envoyer la liste maintenant</button>
        </div>
      </div>
    );
    if (k === "surplace" || k === "autravail" || k === "pasautravail") return (
      <div className="mt-3 space-y-1.5">
        <p className="text-[11.5px] text-slate-500">Seules les personnes qui ont pointé sur le site sont comptées. Les personnes affectées au site mais pas encore pointées (au siège, chez elles ou ailleurs) n'y sont pas.</p>
        <button onClick={() => onVue("sites")} className="w-full text-xs font-bold text-ls-blue-700 py-1.5">Ouvrir la rotation du site ›</button>
      </div>
    );
    if (k === "bons") return (
      <div className="mt-3 space-y-1.5">
        {ind.bons.sansBon?.length > 0 && (
          <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <summary className="text-[12px] font-bold text-slate-700 cursor-pointer">{ind.bons.sansBon.length} journée{ind.bons.sansBon.length > 1 ? "s" : ""} sans bon (non complète{ind.bons.sansBon.length > 1 ? "s" : ""})</summary>
            <div className="mt-1.5 space-y-1">
              {ind.bons.sansBon.map((b) => (
                <button key={b.cle} onClick={() => setFiche({ f: ficheBonTravail(b.bon) })} className="w-full text-left rounded-lg bg-white border border-slate-100 px-2 py-1.5 text-[12px]">
                  <b className="font-mono text-slate-900">{b.immat}</b>{!filtre.site && b.site ? <span className="text-slate-500"> · {b.site}</span> : null}
                  <span className="block text-slate-600 mot-entier">{b.motif || "Journée non complète"}{b.chauffeurs?.length ? ` · ${b.chauffeurs.join(", ")}` : ""}</span>
                </button>
              ))}
            </div>
          </details>
        )}
        <p className="text-[11.5px] text-slate-500">Un bon de travail naît de chaque journée complète d'un camion (confirmée par le chauffeur le soir ou par le superviseur). Le BL saisi dans un convoi complète le bon du même camion.</p>
        <button onClick={() => onVue("bl")} className="w-full text-xs font-bold text-ls-blue-700 py-1.5">BL et documents : bons manquants, photos ›</button>
      </div>
    );
    return null;
  };
  // Chiffre d'affaires estimé du jour (21/12/2026, Mme SOULAMA : « le chiffre d'affaires est visible nulle part ») :
  // camions et engins au travail (bon de travail, superviseur, convoi, pointage) × grille du Drive, comme le rapport d'activité
  const voitCa = voitRapportQuotidien(ctx.u, ctx.cfg || {});
  const ca = useMemo(() => {
    if (!voitCa) return null;
    const lignes = ind?.vehicules?.lignes || [];
    const auTravail = lignes.filter((v) => v.etat === "travail");
    const convoisJour = (ctx.convois || []).filter((cv) => cv.date === date && (!filtre.site || cv.contexte === filtre.site));
    const est = estimerCA({ vehicules: auTravail.map((v) => ({ nom: v.nom, cle: v.cle, type: v.type, site: v.site, sousTraitant: v.sousTraitant || "" })),
      convois: convoisJour, flotte: flotteIntegrale(ENGINS, donnees.parc || []), cfg: ctx.cfg || {} });
    return { ...est, auTravail: auTravail.length, prevu: filtre.site ? null : caPrevuJour(date, est.parCentre) };
  }, [voitCa, ind, ctx.convois, ctx.cfg, date, filtre.site, donnees.parc]);
  const dtCa = useDetail();
  const F = (n) => `${new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0))} F`;
  const carteCa = ca && (
    <button type="button" onClick={() => dtCa.ouvrir({ titre: "Chiffre d'affaires estimé", sous: `${filtre.site || "Tous les sites"} · ${date.split("-").reverse().join("/")}`, unite: "F",
      vide: "Aucun camion ni engin au travail ce jour-là.",
      sens: "Chaque camion ou engin au travail (bon de travail, superviseur, convoi ou pointage) × le tarif de son activité (grille du Drive) ; quantité réelle du convoi quand elle est saisie.",
      lignes: [...ca.lignes.map((l, i) => ({ cle: `l${i}`, groupe: l.site, titre: l.nom, sous: [l.libelle, l.calcul, l.sousTraitant ? `sous-traitant ${l.sousTraitant}, part LS ${F(l.partLs)}` : ""].filter(Boolean).join(" · "), valeur: F(l.montant) })),
        ...ca.nonChiffres.map((n, i) => ({ cle: `n${i}`, groupe: "Pas chiffrés", titre: n.nom, sous: `${n.site} · ${n.raison}`, alerte: true }))] })}
      className="w-full text-left rounded-3xl shadow-sm overflow-hidden text-white" style={{ background: "linear-gradient(60deg,#a83a00 0%,#c95112 45%,#e8701f 100%)" }}>
      <div className="px-4 py-3.5 flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><IconeCa className="w-6 h-6" /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-bold text-white/90">Chiffre d'affaires estimé{filtre.site ? ` · ${filtre.site}` : ""}</div>
          <ValeurAjustee className="font-chiffres font-black text-[28px] leading-tight">{F(ca.total)}</ValeurAjustee>
          <div className="text-[11.5px] text-white/85 mot-entier">{ca.auTravail} camion(s) et engin(s) au travail{ca.partSousTraitants ? ` · part LS ${F(ca.partLs)}` : ""}{ca.nonChiffres.length ? ` · ${ca.nonChiffres.length} pas chiffré(s)` : ""}</div>
          {ca.prevu?.total100 ? <div className="text-[11.5px] text-white/85">Budget du jour : {F(ca.prevu.total100)} · réalisé {Math.round((ca.total / ca.prevu.total100) * 1000) / 10} %</div> : null}
        </div>
        <ChevronRight className="w-5 h-5 text-white/80 shrink-0" />
      </div>
    </button>
  );
  const aFaire = [
    c.refusees > 0 && ["refus", "Affectations refusées (7 derniers jours)", AlertTriangle, () => onVue("alertes"), c.refusees, "red"],
    c.arrivees > 0 && ["arrivees", "Arrivées à confirmer sur vos sites", Flag, () => onVue("arrivees"), c.arrivees, "purple"],
    c.aCompleter > 0 && ["completer", "Convois à compléter avant le départ", Route, () => onVue("convois"), c.aCompleter, "amber"],
    c.enRoute > 0 && ["route", "Convois en route : arrivée à saisir", Route, () => onVue("convois"), c.enRoute, "emerald"],
    c.blManquants > 0 && ["bl", "BL manquants à régulariser", FileText, () => onVue("bl"), c.blManquants, "amber"],
    c.alertes > 0 && ["alertes", "Alertes non lues", Bell, () => onVue("alertes"), c.alertes, "red"],
  ].filter(Boolean);
  const nombres = { convois: c.convoisOuverts + c.blManquants, personnel: c.arrivees + c.departs, camions: c.immobilises, rapports: c.alertes };
  const exporter = { auteur: ctx.u?.nom, onToast: ctx.onToast, donnees: () => ({ ind, site: filtre.site || "", date }) };
  const detail = (k, extra = {}) => <Detail k={k} x={ind?.[k]} tousSites={!filtre.site} onLigne={(l) => onLigne(k, l)} pied={piedDetail(k)} exporter={exporter} {...extra} />;
  const nbAlertes = ind?.alertes?.nombre || 0;
  return (
    <>
      <AccueilOperations site={filtre.site} sites={ctx.contextes || []} onSite={(s) => onFiltre({ site: s })}
        date={date} aujourdhui={aujourdhui} onDate={(d) => onFiltre(d === aujourdhui ? { periode: "jour", date: "" } : { periode: "date", date: d })}
        ind={ind} choix="" onChoix={() => {}} onLigne={onLigne} sansCartes exporter={exporter}>
        {dtCa.fenetre}
        {remiseBon && <FenetreRemise bon={remiseBon} onClose={() => setRemiseBon(null)} onFait={() => { setRemiseBon(null); setTourBons((n) => n + 1); }} onToast={ctx.onToast} />}
        <ListeSiteOps ctx={ctx} ind={ind} site={filtre.site || ""} date={date} parc={donnees.parc || []} onToast={ctx.onToast} sansCamion={repos.sansCamion} sansArrivees />
        <p className="px-1 pt-1 text-[12px] font-bold text-slate-500">Touchez un onglet pour l'ouvrir.</p>
        <div className="space-y-2.5">
          <OngletRepliable titre="Chauffeurs en repos (tous sites)" sous="Depuis quand, et le dernier site de chacun" Icone={BedDouble} classe="bg-emerald-50 text-emerald-700"
            valeur={repos.lu ? repos.repos.length : null} ouvert={onglet === "repos"} onBasculer={() => basculer("repos")}>
            <ChauffeursRepos etat={repos} onGestion={() => onVue("gestion_chauffeurs")} />
          </OngletRepliable>
          <OngletRepliable titre="En attente de rotation (transport payé)" sous={`Chauffeurs montés sur ${filtre.site || "un site"}, rotation à faire par la RH (Mme Soro)`} Icone={Bus} classe="bg-violet-50 text-violet-700"
            valeur={arrivees.lu ? arrivees.liste.length : null} ouvert={onglet === "arrivees"} onBasculer={() => basculer("arrivees")}>
            <ListeArrivees site={filtre.site || ""} etat={arrivees} onToast={ctx.onToast} sansEnTete />
          </OngletRepliable>
          <OngletRepliable titre="Camions immobilisés" sous="En panne, depuis quand, la cause et le maintenancier" Icone={Wrench} classe="bg-red-50 text-red-700"
            valeur={ind?.immobilises?.nombre ?? null} alerte={(ind?.immobilises?.nombre || 0) > 0} ouvert={onglet === "immobilises"} onBasculer={() => basculer("immobilises")}>
            {detail("immobilises")}
          </OngletRepliable>
          {voitCa && (
            <OngletRepliable titre="Chiffre d'affaires" sous="Du jour, par jour, par mois et le mois en cours" Icone={IconeCa} classe="bg-orange-50 text-orange-800"
              valeur={ca ? F(ca.total) : null} ouvert={onglet === "ca"} onBasculer={() => basculer("ca")}>
              {carteCa}
              <CaPeriodes site={filtre.site || ""} auteur={ctx.u?.nom} onToast={ctx.onToast} />
            </OngletRepliable>
          )}
          <OngletRepliable titre="Rapport d'exploitation" sous={`Les chiffres et les listes du ${jj(date)}${filtre.site ? ` · ${filtre.site}` : ""}`} Icone={FileText} classe="bg-ls-blue-50 text-ls-blue-700"
            valeur="PDF · Excel" ouvert={onglet === "rapport"} onBasculer={() => basculer("rapport")}>
            <p className="text-[11.5px] text-slate-500">Les chiffres et les listes de cet écran{voitCa ? ", avec le chiffre d'affaires estimé" : ""}.</p>
            <BoutonsExport compact nom={`Rapport_exploitation_${filtre.site || "tous_sites"}_${date}`} auteur={ctx.u?.nom} rubrique="OPÉRATIONS · EXPLOITATION" onToast={ctx.onToast}
              lignes={() => lignesExploitation({ ind, site: filtre.site || "", date, ca })} />
          </OngletRepliable>
          <OngletRepliable titre="Convois et bons" sous="Convois réalisés et bons de livraison du jour" Icone={Route} classe="bg-emerald-50 text-emerald-700"
            valeur={`${ind?.convois?.nombre || 0} convoi(s) · ${ind?.bons?.nombre || 0} bon(s)`} ouvert={onglet === "convois"} onBasculer={() => basculer("convois")}>
            {detail("convois")}
            {detail("bons", { actionBon })}
          </OngletRepliable>
          <OngletRepliable titre="Alertes" sous="Alertes d'exploitation en cours" Icone={Bell} classe="bg-amber-50 text-amber-800"
            valeur={nbAlertes} alerte={nbAlertes > 0} ouvert={onglet === "alertes"} onBasculer={() => basculer("alertes")}>
            {detail("alertes")}
          </OngletRepliable>
          <OngletRepliable titre="À faire pour vous" sous="Arrivées, convois, BL, alertes non lues" Icone={ClipboardList} classe="bg-purple-50 text-purple-700"
            valeur={aFaire.length || null} alerte={aFaire.length > 0} ouvert={onglet === "afaire"} onBasculer={() => basculer("afaire")}>
            {!aFaire.length ? (
              <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/60 px-3 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2"><Check className="w-4 h-4" />Rien en attente de votre part.</div>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {aFaire.map(([k, libelle, I, action, nombre, couleur]) => (
                  <button key={k} onClick={action} className={`w-full rounded-xl border px-2.5 py-2 flex items-center gap-2.5 text-left text-sm font-bold ${COULEURS_AFAIRE[couleur]}`}>
                    <span className="ic w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"><I className="w-4 h-4" /></span>
                    <span className="flex-1 min-w-0 mot-entier leading-tight">{libelle}</span>
                    {nombre > 0 && <span className="text-base font-black font-chiffres">{nombre}</span>}
                    <span className="text-lg font-black opacity-60">›</span>
                  </button>
                ))}
              </div>
            )}
          </OngletRepliable>
          <OngletRepliable titre="Toutes les sections" sous="Convois et bons, sites et personnel, camions et engins, rapports" Icone={LayoutDashboard} classe="bg-slate-100 text-slate-700"
            ouvert={onglet === "sections"} onBasculer={() => basculer("sections")}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 auto-rows-fr">
              {Object.entries(PORTES_OPS).map(([k, p]) => (
                <button key={k} onClick={() => onPorte(k)} className={`relative rounded-3xl bg-gradient-to-br ${p.degrade} text-white p-3 min-h-[100px] flex flex-col items-center justify-center text-center gap-1.5 shadow-md active:scale-[0.98]`}>
                  {nombres[k] > 0 && <span className="absolute top-2 right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-white text-ls-orange-600 text-xs font-black flex items-center justify-center font-chiffres">{nombres[k]}</span>}
                  <span className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center"><p.Icone className="w-5 h-5" /></span>
                  <span className="text-[14px] font-black leading-tight">{p.titre}</span>
                  <span className="text-[10.5px] text-white/85 leading-tight">{p.sous}</span>
                </button>
              ))}
            </div>
          </OngletRepliable>
        </div>
        {filtre.site === HORS_SITE && <p className="text-[11px] text-slate-500 text-center">Hors site : camions et personnes en transit ou en mission.</p>}
      </AccueilOperations>
      {fiche && <FicheActivite fiche={fiche.f} habillage={fiche.h} auteur={ctx.u?.nom} onClose={() => setFiche(null)} />}
    </>
  );
}


// ---------------------------------------------------------------- Tableau de bord du site (Mme SOULAMA, 13/12/2026)
// « Un tableau de bord des véhicules en panne et au travail, et du nombre de personnes sur site au travail ou autre :
// tout ce qui concerne la gestion du site doit être visible en tableau de bord. »
const ETATS_VEH = {
  travail: { libelle: "Au travail", Icone: CircleCheck, teinte: "vert", puce: "bg-emerald-100 text-emerald-800" },
  panne: { libelle: "En panne / immobilisés", Icone: Wrench, teinte: "rose", puce: "bg-red-100 text-red-800" },
  disponible: { libelle: "Disponibles (sans travail)", Icone: Truck, teinte: "bleu", puce: "bg-ls-blue-100 text-ls-blue-800" },
};
/**
 * Tableau de bord du site (Mme SOULAMA, 15/12/2026) : « le nombre de personnes en travail, sans camion, de camions en
 * travail et immobilisés, basé sur le jour d'avant, avec la possibilité de voir le jour même ». Le pointage et les convois
 * sont ceux du jour choisi ; l'état « immobilisé » est l'état actuel de la Maintenance (elle ne garde pas l'état d'hier).
 */
const isoJour = (decalage) => new Date(Date.now() + decalage * 86400000).toISOString().slice(0, 10);
export function TableauSiteOps({ ctx, donnees, site, onPresents, onSite, onVue }) {
  const [quand, setQuand] = useState("hier");
  const date = quand === "hier" ? isoJour(-1) : isoJour(0);
  const [jours, setJours] = useState(undefined);
  const uid = ctx.u?.uid;
  useEffect(() => { setJours(undefined); return uid ? suivrePresentsDuJour(date, uid, setJours) : undefined; }, [date, uid]);
  const s = useMemo(() => {
    const j = Array.isArray(jours) ? jours : [];
    return syntheseAccueil({ contexte: site, du: date, au: date, actives: ctx.actives, parc: donnees.parc || [], convois: ctx.convois, personnes: ctx.personnes,
      pointage: { parSite: synthesePointageJour(j) }, vehiculesPointes: vehiculesDuPointage(j) });
  }, [jours, site, date, ctx.actives, ctx.convois, ctx.personnes, donnees.parc]);
  const jour = quand === "hier" ? `d'hier (${date.slice(8, 10)}/${date.slice(5, 7)})` : "d'aujourd'hui";
  const [voir, setVoir] = useState("");
  // Camions immobilisés (15/12/2026) : Maintenance + pointage des chauffeurs, avec le nombre de jours et la cause
  const [immo, setImmo] = useState(null);
  const [aVerifier, setAVerifier] = useState([]);
  const chargerImmo = () => commandeOps("listerImmobilisations", {}).then((r) => { setImmo(r.liste || []); setAVerifier(r.aVerifier || []); }).catch(() => setImmo(null));
  useEffect(() => { chargerImmo(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const immoSite = (immo || []).filter((x) => !site || x.site === site);
  const nbImmo = immo ? immoSite.length : s.immobilises;
  const aVerifierSite = aVerifier.filter((x) => !site || x.site === site);
  const jj = (d) => String(d).split("-").reverse().join("/");
  const [envoi, setEnvoi] = useState(false);
  const vehicules = s.vehicules || [];
  const compte = (e) => vehicules.filter((v) => v.etat === e).length;
  const liste = voir ? vehicules.filter((v) => v.etat === voir) : [];
  const parSite = !site && (s.sites || []).filter((l) => l.camions || l.personnel || l.pointes);
  return (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-3">
      <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45]">
        <span className="w-10 h-10 rounded-2xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><LayoutDashboard className="w-5 h-5" /></span>
        <span className="min-w-0 mot-entier">Tableau de bord · {site || "tous les sites"}<span className="block text-[11px] font-semibold text-slate-500">Véhicules et personnes {jour}</span></span>
      </h2>
      <div className="flex gap-1 rounded-full bg-slate-100 p-1 w-fit">
        {[["hier", "Hier"], ["jour", "Aujourd'hui"]].map(([k, l]) => (
          <button key={k} onClick={() => setQuand(k)} className={`px-4 py-1.5 rounded-full text-xs font-bold ${quand === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>{l}</button>
        ))}
      </div>
      {jours === undefined && <p className="text-[11px] text-slate-500">Chargement du pointage…</p>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
        <Tuile libelle="Personnes au travail" valeur={nf(s.travail)} Icone={HardHat} teinte="vert" onClick={onPresents} />
        <Tuile libelle="Personnes sans camion" valeur={nf(s.sansCamion)} Icone={UserX} teinte="ambre" onClick={onPresents} />
        <Tuile libelle="Camions au travail" valeur={nf(s.production)} Icone={Truck} teinte="bleu" actif={voir === "travail"} onClick={() => setVoir(voir === "travail" ? "" : "travail")} />
        <Tuile libelle="Camions immobilisés" valeur={nf(nbImmo)} Icone={Wrench} teinte="rose" alerte={nbImmo > 0} actif={voir === "immo"} onClick={() => setVoir(voir === "immo" ? "" : "immo")} />
      </div>
      <p className="text-[10.5px] text-slate-500">Personnes et camions au travail : pointage et convois du jour choisi. Immobilisés : aujourd'hui, d'après la Maintenance et le pointage des chauffeurs.</p>
      {voir === "immo" && (
        <div className="rounded-2xl border border-red-200 bg-red-50/40 p-2 space-y-1.5">
          {immo === null && <p className="text-center text-xs text-slate-500 py-2">Lecture des immobilisations…</p>}
          {immo && !immoSite.length && <p className="text-center text-xs text-slate-500 py-2">Aucun camion immobilisé.</p>}
          {immoSite.map((x) => (
            <div key={`${x.site}-${x.immat}`} className="rounded-xl bg-white border border-red-100 px-2.5 py-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <b className="font-mono text-slate-900">{x.immat}</b>
              {!site && x.site && <span className="text-[11px] text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" />{x.site}</span>}
              <span className="ml-auto px-2 py-0.5 rounded-full text-[11px] font-black bg-red-100 text-red-800 font-chiffres">{x.jours} j</span>
              <span className="basis-full text-[12px] text-slate-700">{x.cause}</span>
              <span className="basis-full text-[10.5px] text-slate-500">Depuis le {x.depuis.split("-").reverse().join("/")} · {x.sources.map((y) => (y === "maintenance" ? "Maintenance" : "pointage du chauffeur")).join(" et ")}{x.chauffeur ? ` · ${x.chauffeur}` : ""}</span>
            </div>
          ))}
          {aVerifierSite.length > 0 && (
            <details className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2">
              <summary className="text-[12px] font-bold text-amber-900 cursor-pointer">{aVerifierSite.length} état{aVerifierSite.length > 1 ? "s" : ""} de la Maintenance à mettre à jour (non comptés)</summary>
              <p className="text-[11px] text-amber-900 mt-1">En panne pour la Maintenance, mais vus au travail depuis (pointage, convoi, clôture du superviseur, bennage ou planning du Drive) : la Maintenance doit remettre leur état à jour.</p>
              <div className="mt-1.5 space-y-1">
                {aVerifierSite.map((x) => (
                  <div key={`v-${x.site}-${x.immat}`} className="rounded-lg bg-white border border-amber-100 px-2 py-1.5 text-[12px]">
                    <b className="font-mono text-slate-900">{x.immat}</b>{!site && x.site ? <span className="text-slate-500"> · {x.site}</span> : null}
                    <span className="block text-slate-600 mot-entier">En panne depuis le {jj(x.depuis)} ({x.cause}) · au travail le {jj(x.dernierTravail)} ({(x.preuve || "pointage").toLowerCase()}){x.chauffeur ? ` · ${x.chauffeur}` : ""}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={() => onVue("maintenance")} className="flex-1 text-xs font-bold text-ls-blue-700 py-1.5">Voir les pannes ouvertes ›</button>
            <button disabled={envoi} onClick={async () => { setEnvoi(true); await lancer(ctx.onToast, "envoyerImmobilisations", {}, "Liste envoyée à la Direction, aux Opérations et à la Maintenance"); setEnvoi(false); }}
              className="flex-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-bold disabled:from-slate-300 disabled:to-slate-300">Envoyer la liste maintenant</button>
          </div>
        </div>
      )}
      <div>
        <div className="text-xs font-black text-slate-600 mb-1.5 flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" />Véhicules affectés : {nf(s.camions)}</div>
        <div className="grid grid-cols-3 gap-2 auto-rows-fr">
          {Object.entries(ETATS_VEH).map(([k, e]) => (
            <Tuile key={k} libelle={e.libelle} valeur={nf(compte(k))} Icone={e.Icone} teinte={e.teinte} alerte={k === "panne" && compte(k) > 0} actif={voir === k}
              onClick={() => setVoir(voir === k ? "" : k)} />
          ))}
        </div>
        {voir && (
          <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-2 space-y-1.5">
            {liste.length ? liste.map((v) => (
              <div key={`${v.site}-${v.nom}`} className="rounded-xl bg-white border border-slate-200 px-2.5 py-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <b className="font-mono text-slate-900">{v.nom}</b>
                {v.sousTraitant && <span className="text-[11px] text-slate-500">({v.sousTraitant})</span>}
                {!site && <span className="text-[11px] text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" />{v.site}</span>}
                <span className={`ml-auto px-2 py-0.5 rounded-full text-[11px] font-bold ${ETATS_VEH[v.etat].puce}`}>
                  {v.etat === "panne" ? (ETATS_MNT[v.etatMaintenance]?.libelle || "Immobilisé") : v.etat === "travail" ? (v.source === "convoi" ? "En convoi" : "Déclaré au pointage") : "Sans travail"}
                </span>
                {v.etat === "panne" && v.motif && <span className="basis-full text-[11px] text-slate-600">{v.motif}</span>}
              </div>
            )) : <p className="text-center text-xs text-slate-500 py-2">Aucun véhicule.</p>}
            {voir === "panne" && <button onClick={() => onVue("maintenance")} className="w-full text-xs font-bold text-ls-blue-700 py-1">Voir les pannes ouvertes ›</button>}
          </div>
        )}
      </div>
      <div>
        <div className="text-xs font-black text-slate-600 mb-1.5 flex items-center gap-1.5"><Users className="w-3.5 h-3.5" />Personnes sur site : {nf(s.personnel)} affectée(s) · {nf(s.pointes)} pointée(s)</div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 auto-rows-fr">
          <Tuile libelle="Au travail" valeur={nf(s.travail)} Icone={HardHat} teinte="vert" onClick={onPresents} />
          <Tuile libelle="Repos" valeur={nf(s.repos)} Icone={Bed} teinte="bleu" onClick={onPresents} />
          <Tuile libelle="Malades" valeur={nf(s.malades)} Icone={Thermometer} teinte="rose" alerte={s.malades > 0} onClick={onPresents} />
          <Tuile libelle="Congé" valeur={nf(s.conges)} Icone={Plane} teinte="violet" onClick={onPresents} />
          <Tuile libelle="Autre" valeur={nf(s.autres)} Icone={HelpCircle} teinte="ambre" onClick={onPresents} />
          <Tuile libelle="Pas encore pointé" valeur={nf(s.nonPointes)} Icone={UserX} teinte="orange" alerte={s.nonPointes > 0} onClick={() => onVue("sites")} />
        </div>
      </div>
      {parSite && parSite.length > 0 && (
        <Tableau largeurMin={520} lignes={parSite} cle={(l) => l.site} onLigne={(l) => onSite && onSite(l.site)}
          colonnes={[
            { titre: "Site", rendu: (l) => <b className="mot-entier">{l.site}</b> },
            { titre: "Au travail", classe: "text-right", rendu: (l) => <span className="text-emerald-700 font-bold">{l.production}</span> },
            { titre: "En panne", classe: "text-right", rendu: (l) => <span className={l.immobilises ? "text-red-700 font-bold" : ""}>{l.immobilises}</span> },
            { titre: "Dispo.", classe: "text-right", rendu: (l) => l.disponibles },
            { titre: "Pers. au travail", classe: "text-right", rendu: (l) => l.travail },
            { titre: "Repos / congé", classe: "text-right", rendu: (l) => l.repos + l.conges },
            { titre: "Malades", classe: "text-right", rendu: (l) => <span className={l.malades ? "text-red-700 font-bold" : ""}>{l.malades}</span> },
            { titre: "Non pointés", classe: "text-right", rendu: (l) => Math.max(0, l.personnel - l.pointes) },
          ]} />
      )}
      {parSite && parSite.length > 0 && <p className="text-[11px] text-slate-500 text-center">Touchez un site pour n'afficher que lui.</p>}
    </section>
  );
}
