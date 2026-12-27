// =============================================================
// Maintenance V5 — lot M1 (cahier intégral V5.0 du 17/10/2026) : accueil en tuiles, tableau de disponibilité
// multi-sites, journal quotidien (« Enregistrer la journée »), remise en service à deux attestations, fiche de
// diagnostic d'une panne. Logique : functions/shared/maintenance/etats.js ; écritures : functions/maintenance-parc.js.
// =============================================================
import { peutAffecterPanne } from "../../functions/shared/maintenance/reparation.js";
import { memeNom } from "../../functions/shared/maintenance/bons-intervention.js";
import ClassementPanne from "./ClassementPanne";
import { MaintenancierPanne, DetailsPanne } from "./InfosPanne";
import { sitePrefere, retenirSite } from "../sitePrefere";
import Select from "../Select";
import { voitPannesChauffeurs } from "../../functions/shared/maintenance/pannes-chauffeurs.js";
import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, ClipboardCheck, AlertTriangle, ShieldAlert, CircleDot, Droplets, ShoppingCart, ClipboardList, PackageCheck, Bell, History,
  ChevronLeft, Loader2, Check, X, Plus, Camera, Gauge, FileText, UserX, Truck,
  Clock, MessageSquare, Stethoscope, RefreshCw, BadgeCheck, LogOut, Hourglass, UserCheck, Wrench,
  Filter, Layers, Building2, Activity, BarChart3 as BarChart3Icone, Users, ListChecks, PenLine, History as Releve, CalendarDays, MapPin, Siren, Inbox, CalendarCheck, MessageCircle } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour, ChargementZone } from "../habillage";
import { useDetail } from "../DetailChiffre";
import { Champ as ChampI, Banniere, Bloc, ChoixBoutons, CaseConfirmation, initiales } from "../hse/habillageHse";
import { messageErreur } from "../session";
import { Carte, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import SignaturePad from "../SignaturePad";
import { ENGINS } from "../data/parc";
import {
  ETATS, ORDRE_ETATS, RETOUR_ATTESTE, exigeAttestations, estIndisponible, etatAffiche, dureeImmobilisation, tableauDisponibilite, activite24h, controlerJournal,
  recapJournal, statutPhotos, LIBELLES_PHOTO, SYSTEMES, NOMS_SYSTEMES, GRAVITES, diagnosticComplet, cleMateriel, jourDe,
} from "../../functions/shared/maintenance/etats.js";
import { HORS_SITE, peutEcrireSur } from "../../functions/shared/operations/index.js";
import { suivreParc, suivreActivite, suivreJournauxSite, idJournal, commandeMnt } from "./maintenance-service";
import { commandeOps } from "../operations/operations-service";
import { useDemandesPieces } from "./DemandesPieces";
import { AnomaliesDG } from "./RapportsMaintenance";
import { peutDecider } from "../../functions/shared/maintenance/pieces.js";
import { corrigerTexte } from "../correction.js";
import { peutSortirDuSite } from "../../functions/shared/maintenance/registre.js";
import { parcDuJour, presencesDe, PAS_VU } from "../../functions/shared/maintenance/parc-jour.js";
import { useVehiculesJour } from "../vehiculesJour";
import PannesSite from "./PannesSite";
import { ouvrirPanne } from "../ouvrirPanne";

const aujourdhui = () => jourDe(Date.now());
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const pad = (n) => String(n).padStart(2, "0");
const maintenantLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const Pastille = ({ etat, petit }) => (
  <span className={`inline-block rounded-md font-bold whitespace-nowrap ${petit ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"}`}
    style={{ background: ETATS[etat]?.couleur || "#999", color: etat === "a_confirmer" ? "#3D2E00" : "#fff" }}>{ETATS[etat]?.nom || etat}</span>
);
async function lancer(onToast, type, data, message, ops = false) {
  try { const r = await (ops ? commandeOps : commandeMnt)(type, data); if (message) onToast("✅ " + message); return r || true; }
  catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
}
const couleurTaux = (t) => (t >= 80 ? "bg-emerald-500" : t >= 50 ? "bg-amber-400" : "bg-red-500");
const texteTaux = (t) => (t >= 80 ? "text-emerald-700" : t >= 50 ? "text-amber-700" : "text-red-700");
const categorieDe = (famille) => (famille === "CHANTIER" ? "engin" : ["VL", "MOTOS"].includes(famille) ? "liaison" : famille === "ATTELAGES" ? "attelage" : "camion");
export const CATEGORIES_MATERIEL = { camion: "Camions", engin: "Engins", liaison: "Véhicules de liaison" };

// ---------------------------------------------------------------- Droits (mêmes règles que le serveur)
export const estResponsableMnt = (s, cfg) => !!s && (s.support === true || s.roleMaintenance === "responsable" || (cfg?.maintenance || []).some((x) => x.uid === s.uid));
export const peutSaisirSite = (s, cfg, site) => !!s && !!cfg && (estResponsableMnt(s, cfg) || peutEcrireSur(s, cfg, site || HORS_SITE));

// ---------------------------------------------------------------- Abonnements partagés
/** `demo` (facultatif) : données fournies directement (aperçu des écrans), sans abonnement */
export function useParc(demo) {
  const [parc, setParc] = useState(demo?.parc ?? null);
  const [activite, setActivite] = useState(demo?.activite ?? []);
  useEffect(() => (demo ? undefined : suivreParc(setParc)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (demo ? undefined : suivreActivite(setActivite)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { parc, activite };
}

// ---------------------------------------------------------------- Accueil (réorganisation validée par Mme SOULAMA, 12/12/2026)
// Maquette « Accueil Maintenance », simplifiée le 12/12/2026 à la demande de Mme SOULAMA (« de prime abord,
// on n'a pas besoin de tout ; on entre ensuite dans les sections ») : l'accueil ne montre que 3 chiffres,
// « À faire pour vous » et 4 grandes portes (Déclarer, Suivre, Pièces et pneus, Parc et rapports). Chaque porte
// ouvre une page avec ses entrées, chacune expliquée en une ligne. Chacun ne voit que ce qui le concerne :
// pas de « Déclarer » en consultation, pilotage (rapports, coûts, contrôle des sites, vue Direction) pour
// la Direction, la RAF, M. Boris et les responsables Maintenance.
const PORTES = {
  declarer: { titre: "Déclarer", sous: "Ce qui arrive sur le terrain", Icone: AlertTriangle, degrade: "from-red-600 to-rose-500", clair: "bg-red-50 text-red-600" },
  suivre: { titre: "Suivre", sous: "Ce qui est en cours", Icone: LayoutDashboard, degrade: "from-ls-blue-700 to-ls-blue-500", clair: "bg-ls-blue-50 text-ls-blue-600" },
  pieces: { titre: "Pièces et pneus", sous: "Commander, stocker, poser", Icone: ShoppingCart, degrade: "from-purple-700 to-purple-500", clair: "bg-purple-50 text-purple-600" },
  parc: { titre: "Parc et rapports", sous: "La flotte et son historique", Icone: Truck, degrade: "from-emerald-600 to-emerald-500", clair: "bg-emerald-50 text-emerald-600" },
};
const CLE_PORTE = "ls-vue-mnt-porte";
const ecrirePorte = (v) => { try { if (v) sessionStorage.setItem(CLE_PORTE, JSON.stringify(v)); else sessionStorage.removeItem(CLE_PORTE); } catch { /* rien */ } };

function PagePorte({ porte, entrees, haut, onRetour }) {
  const p = PORTES[porte];
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Accueil</BoutonRetour>
      <div className={`rounded-3xl bg-gradient-to-br ${p.degrade} text-white px-4 py-3.5 flex items-center gap-3 shadow-md`}>
        <span className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><p.Icone className="w-6 h-6" /></span>
        <div className="min-w-0"><h1 className="text-xl font-black leading-tight">{p.titre}</h1><div className="text-xs text-white/85">{p.sous}</div></div>
      </div>
      {haut}
      <div className="space-y-2">
        {entrees.filter(Boolean).map((x) => !Array.isArray(x) ? (
          // v583 : intertitre (Maintenance / Administratif, jamais mélangés)
          <div key={`t-${x.titre}`} className="pt-2 first:pt-0 px-1 flex items-center gap-2">
            {x.Icone && <x.Icone className="w-4 h-4 text-slate-500" />}
            <span className="text-[12.5px] font-black text-[#0B1E45]">{x.titre}</span>
            {x.sous && <span className="text-[11px] text-slate-500 truncate">· {x.sous}</span>}
            <span className="flex-1 h-px bg-slate-200" />
          </div>
        ) : (([k, libelle, I, action, explication, nombre]) => (
          <button key={k} onClick={action} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 px-3 py-3 flex items-center gap-3 text-left active:scale-[0.99] transition-shadow">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${p.clair}`}><I className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black text-[#0B1E45] mot-entier leading-tight">{libelle}</span>
              <span className="block text-xs text-slate-500 leading-snug mt-0.5">{explication}</span>
            </span>
            {nombre > 0 && <span className="min-w-[24px] h-6 px-2 rounded-full bg-ls-orange-500 text-white text-xs font-black flex items-center justify-center font-chiffres">{nombre}</span>}
            <span className="text-xl font-black text-slate-300">›</span>
          </button>
        ))(x))}
      </div>
    </div>
  );
}

export function AccueilTuiles({ session, cfgOps, entries, sites, isAdmin, me, lectureSeule, estOuverte, entete, journee, onVue, onNouveau, onReferentiel, onSynthese, onSuiviPieces, demo, tableau = null }) {
  const { parc } = useParc(demo);
  const lues = useDemandesPieces();
  const demandes = demo?.demandes || lues || [];
  const [porte, setPorteBrute] = useState(() => demo?.porte ?? null);
  const setPorte = (v) => { ecrirePorte(v); setPorteBrute(v); window.scrollTo?.(0, 0); };
  const site = sitePrefere();
  const aApprouver = demandes.filter((d) => peutDecider(d, session)).length;
  const ouverte = estOuverte || ((e) => ["panne", "reparation", "attente_piece"].includes(e.type) && e.statut !== "termine");
  const pannes = entries.filter((e) => e.type === "panne" && e.statut !== "termine" && (!site || (e.site || "") === site)).length;
  const mesTaches = entries.filter((e) => ouverte(e) && e.maintenancier === me).length;
  const tachesOuvertes = entries.filter(ouverte).length;
  const photos = entries.filter((e) => ["orange", "rouge"].includes(statutPhotos(e))).length;
  const achats = isAdmin ? entries.filter((e) => e.validation_achat === "en_attente" || e.validation === "en_attente").length : 0;
  const mesSites = sites.filter((s) => peutSaisirSite(session, cfgOps, s) && (parc || []).some((m) => m.site === s));
  // Camions disponibles : même calcul que le tableau de bord (camions du jour : preuve du jour sur le site ; tous les sites = tout le parc)
  const jour = useVehiculesJour(undefined, demo?.vehicules);
  const parcJour = parc && jour.vehicules ? parcDuJour({ parc, vehicules: jour.vehicules }) : parc;
  const cartes = parcJour ? tableauDisponibilite(parcJour.filter((m) => m.categorie !== "attelage"), { site, categorie: "", maintenant: Date.now() })
    .filter((c) => (jour.vehicules ? !site || c.site !== PAS_VU : c.site !== "Non affecté")) : [];
  const total = cartes.reduce((n, c) => n + c.total, 0);
  const dispo = cartes.reduce((n, c) => n + c.etats.operationnel, 0);
  const pilotage = !!session && (session.support || ["DG", "RAF", "TECH"].includes(session.roleCaisse) || estResponsableMnt(session, cfgOps));
  const aller = (v) => () => onVue(v);
  // v583 : la planification s'ouvre sur le bon espace (maintenance préventive ou administratif)
  const allerPlanif = (domaine) => () => { try { sessionStorage.setItem("ls-vue-mnt-planif-domaine", JSON.stringify(domaine)); } catch { /* rien */ } onVue("planification"); };
  // Bons d'intervention (22/12/2026)
  const bonsOuverts = entries.filter((e) => e.bon_intervention && e.statut !== "termine" && !e._supprime);
  const bonsAAttribuer = peutAffecterPanne(session, cfgOps || {}) ? bonsOuverts.filter((e) => e.bon_intervention.statut === "a_attribuer").length : 0;
  const bonsARecevoir = bonsOuverts.filter((e) => e.bon_intervention.statut === "attribue" && (e.bon_intervention.maintenanciers || []).some((n) => memeNom(n, me))).length;

  const sections = {
    declarer: lectureSeule ? null : [
    ["mon_pointage", "Mon pointage", CalendarCheck, aller("mon_pointage"), "Pointer le matin et la fin de journée (plus besoin d'aller dans le module Pointage)"],
    ["panne", "Une panne", AlertTriangle, () => onNouveau("panne"), "Le camion ou l'engin ne roule plus ou fonctionne mal"],
    ["accident", "Un accident ou un incident", ShieldAlert, () => onNouveau("accident"), "Choc, sortie de route, blessé, dégât matériel"],
    ["entretien", "Un entretien ou un lavage", Droplets, () => onNouveau("maintenance_journaliere"), "Maintenance du jour, niveaux, graissage, lavage"],
    ["journal", "La journée du site", ClipboardCheck, aller("journal"), "Chaque matériel : en service ou non, ou rien à signaler"],
    ],
    suivre: [
    ["bons_intervention", "Bons d'intervention", ClipboardCheck, aller("bons_intervention"), "Chaque panne : maintenancier, temps prévu, « Avoir reçu », retards", bonsAAttribuer + bonsARecevoir],
    ["dispo", "Tableau de bord", LayoutDashboard, aller("dispo"), tableau ? "Camions qui peuvent travailler, urgences, pannes, pièces, préventif" : "État de chaque camion et engin, site par site"],
    tableau && ["dispo_sites", "Pannes en cours, site par site", MapPin, aller("dispo_sites"), "Déclarer « Réparé », changer l'état d'un camion, remise en service"],
    ["plan_entretien", "Plan de maintenance par engin", ClipboardList, aller("plan_entretien"), "Quoi contrôler, quoi changer et quand, pour chaque camion ; noter les travaux faits"],
    ["planification", "Planification de la maintenance préventive", CalendarDays, allerPlanif("maintenance"), "Vidanges, travaux du plan d'entretien, pneus : en retard, sous 7 jours, sous 30 jours"],
    ["releves_compteurs", "Kilomètres et compteurs horaires", Gauge, aller("releves_compteurs"), "Relevés km et heures de toute la flotte, PDF et Excel"],
    ["tickets", "Tickets de panne", Siren, aller("tickets"), "Toutes les pannes, accidents et incidents, avec leurs coûts", pannes],
    ["pannes_categories", "Pannes par catégorie", Layers, aller("pannes_categories"), "Système, organe, cause ; les pannes qui reviennent"],
    ["open", "Tâches ouvertes", ClipboardList, aller("open"), "Pannes, réparations et attentes de pièces à fermer", tachesOuvertes],
    ["alertes", "Alertes", Bell, aller("alertes"), "Échéances, vidanges, photos manquantes, ruptures de stock"],
    pilotage && ["sites", "Contrôle des sites", Building2, aller("sites"), "Quels sites ont saisi leur journée aujourd'hui"],
    ],
    pieces: [
    ["pieces", "Demandes d'achat", ShoppingCart, aller("pieces"), "Commander une pièce, viser, suivre jusqu'à la pose", aApprouver],
    onSuiviPieces && ["suivi_pieces", "Suivi des pièces", Truck, onSuiviPieces, "Achetée, déposée à la gare, arrivée sur le site, posée"],
    ["stock_general", "Stock général", PackageCheck, aller("stock_general"), "Toute la flotte : pneumatique, mécanique, électricité… ou par engin"],
    ["pneus", "Pneus", CircleDot, aller("pneus"), "Schéma de chaque camion, position de chaque pneu, historique"],
    ["referentiel", "Référentiel des pièces", FileText, onReferentiel, "Fiche de chaque pièce : référence, compatibilités"],
    pilotage && ["direction_pieces", "Vue Direction des pièces", Activity, aller("direction_pieces"), "Coûts, achats répétés, changements trop rapprochés"],
    ],
    parc: [
    { titre: "Maintenance", sous: "entretien des engins", Icone: Wrench },
    ["plan_entretien", "Plan de maintenance par engin", ClipboardList, aller("plan_entretien"), "Le plan préventif de chaque camion et engin, travaux faits et à faire"],
    ["planification", "Planification de la maintenance préventive", CalendarDays, allerPlanif("maintenance"), "Vidanges, plan d'entretien, pneus, besoins à acheter ; PDF et Excel"],
    ["entretien", "Vidanges et compteurs", Gauge, aller("entretien"), "Dernier relevé et prochaine vidange de chaque engin"],
    ["releves_compteurs", "Kilomètres et compteurs horaires", Gauge, aller("releves_compteurs"), "Tous les relevés km et heures, à télécharger en PDF ou en Excel"],
    ["pannes_categories", "Pannes par catégorie", Layers, aller("pannes_categories"), "Ce qui tombe en panne : système, organe, cause, pannes qui reviennent"],
    voitPannesChauffeurs(session) && ["chauffeurs_pannes", "Pannes par chauffeur", UserX, aller("chauffeurs_pannes"), "Les chauffeurs les plus concernés par les pannes"],
    { titre: "Administratif", sous: "papiers des engins", Icone: FileText },
    ["planification_admin", "Planification administrative", CalendarDays, allerPlanif("administratif"), "Visite technique, assurance, carte de transport : échéances et papiers sans date ; PDF et Excel"],
    ["administratif", "Documents des engins", FileText, aller("administratif"), "Touchez un engin pour voir ses papiers et les mettre à jour"],
    { titre: "Flotte et rapports", Icone: Truck },
    ["flotte", "Flotte : camions et engins", Truck, aller("flotte"), "Registre du parc : ajouter, modifier, retirer"],
    pilotage && ["rapports", "Rapports et coûts", History, aller("rapports"), "Disponibilité, délais des pièces, exports"],
    pilotage && ["synthese", "Synthèse et rapport du mois", BarChart3Icone, onSynthese, "Chiffres du mois, rapport à imprimer"],
    pilotage && ["stats", "Statistiques", Layers, aller("stats"), "Comparaison par site et par période"],
    (session?.support || session?.roleCaisse === "DG") && ["reprise_whatsapp", "Reprise du groupe WhatsApp", MessageCircle, aller("reprise_whatsapp"), "Historique de septembre à décembre : pannes, dépannages, pneus, graissages, vidanges"],
    ],
  };
  // Ancien écran « porte » encore gardé au rafraîchissement : il s'ouvre toujours
  if (porte && sections[porte]) return <PagePorte porte={porte} onRetour={() => setPorte(null)} haut={porte === "declarer" ? journee : null} entrees={sections[porte]} />;

  const aFaire = [
    bonsARecevoir > 0 && ["bons_recevoir", "Bons d'intervention à recevoir (« Avoir reçu »)", ClipboardCheck, aller("bons_intervention"), bonsARecevoir, "red"],
    bonsAAttribuer > 0 && ["bons_attribuer", "Bons d'intervention à attribuer", ClipboardCheck, aller("bons_intervention"), bonsAAttribuer, "red"],
    mesTaches > 0 && ["taches", "Vos tâches à fermer", AlertTriangle, aller("open"), mesTaches, "red"],
    aApprouver > 0 && ["achats", "Demandes d'achat à viser", ShoppingCart, aller("pieces"), aApprouver, "emerald"],
    achats > 0 && ["controle", "Saisies à valider (Contrôle)", ClipboardCheck, aller("control"), achats, "emerald"],
    !lectureSeule && mesSites.length > 0 && ["journal", `Journée du site à saisir : ${mesSites.join(", ")}`, ListChecks, aller("journal"), 0, "blue"],
    photos > 0 && ["photos", "Photos à compléter", Camera, aller("alertes"), photos, "amber"],
  ].filter(Boolean);
  const COULEURS_AFAIRE = {
    red: "border-red-200 bg-red-50 text-red-900 [&_.ic]:bg-red-600", emerald: "border-emerald-200 bg-emerald-50 text-emerald-900 [&_.ic]:bg-emerald-600",
    blue: "border-ls-blue-200 bg-ls-blue-50 text-[#0B1E45] [&_.ic]:bg-ls-blue-600", amber: "border-amber-200 bg-amber-50 text-amber-900 [&_.ic]:bg-amber-500",
  };
  const chiffre = (valeur, libelle, couleur, action) => (
    <button onClick={action} className="rounded-2xl bg-white border border-slate-200 shadow-sm px-1.5 py-2.5 text-center active:scale-[0.98]">
      <div className={`text-lg font-black leading-none font-chiffres tabular-nums ${couleur}`}>{valeur}</div>
      <div className="text-[10.5px] text-slate-600 mt-1 leading-tight">{libelle}</div>
    </button>
  );
  /* 26/12/2026 (Mme SOULAMA) : en entrant dans la Maintenance, le tableau de bord avec les informations les plus importantes
     (chaque chiffre se touche pour le détail), puis, en descendant, tous les modules pour aller vers les autres informations */
  const nombres = { declarer: 0, suivre: pannes, pieces: aApprouver, parc: 0 };
  const pointage = session && !session.support && session.roleCaisse !== "DG" && (
    <button onClick={aller("mon_pointage")} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 flex items-center gap-2.5 text-left text-sm font-bold text-[#0B1E45]">
      <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0"><CalendarCheck className="w-4 h-4" /></span>
      <span className="flex-1">Mon pointage du jour</span>
      <span className="text-lg font-black text-slate-300">›</span>
    </button>
  );
  const blocAFaire = aFaire.length === 0 ? (
    <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/60 px-3 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2"><Check className="w-4 h-4" />Rien en attente de votre part.</div>
  ) : (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-sm px-3 py-3">
      <h2 className="flex items-center gap-2 text-[15px] font-black text-[#0B1E45]"><span aria-hidden className="w-2.5 h-2.5 rounded-full bg-ls-orange-500" />À faire pour vous</h2>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {aFaire.map(([k, libelle, I, action, nombre, c]) => (
          <button key={k} onClick={action} className={`w-full rounded-xl border px-2.5 py-2 flex items-center gap-2.5 text-left text-sm font-bold ${COULEURS_AFAIRE[c]}`}>
            <span className="ic w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"><I className="w-4 h-4" /></span>
            <span className="flex-1 min-w-0 mot-entier leading-tight">{libelle}</span>
            {nombre > 0 && <span className="text-base font-black font-chiffres">{nombre}</span>}
            <span className="text-lg font-black opacity-60">›</span>
          </button>
        ))}
      </div>
    </section>
  );
  const modules = <ListeModules sections={sections} nombres={nombres} sauf={tableau ? ["dispo"] : []} />;

  if (tableau) return (
    <div className="space-y-4">
      {tableau(null)}
      {pointage}
      {!lectureSeule && journee}
      {blocAFaire}
      {modules}
    </div>
  );
  return (
    <div className="space-y-3">
      {entete}
      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><LayoutDashboard className="w-5 h-5" /></span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-black text-[#0B1E45] leading-tight">Tableau de bord</h2>
            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-rose-500" />{site || "Tous les sites"} · aujourd'hui · touchez un chiffre pour le détail</div>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-3 sm:grid-cols-6 gap-2">
          {chiffre(parc ? `${dispo} / ${total}` : "…", "Camions dispo.", "text-ls-blue-800", aller(tableau ? "dispo_sites" : "dispo"))}
          {chiffre(pannes, "Pannes ouvertes", pannes ? "text-red-700" : "text-slate-500", aller("tickets"))}
          {chiffre(tachesOuvertes, "Tâches à fermer", tachesOuvertes ? "text-amber-700" : "text-slate-500", aller("open"))}
          {chiffre(bonsAAttribuer + bonsARecevoir, "Bons d'intervention", bonsAAttribuer + bonsARecevoir ? "text-red-700" : "text-slate-500", aller("bons_intervention"))}
          {chiffre(aApprouver + achats, "Achats à viser", aApprouver + achats ? "text-ls-orange-700" : "text-slate-500", aller(aApprouver ? "pieces" : "control"))}
          {chiffre(photos, "Photos à compléter", photos ? "text-amber-700" : "text-slate-500", aller("alertes"))}
        </div>
      </section>
      {pointage}
      {!lectureSeule && journee}
      {blocAFaire}
      {modules}
    </div>
  );
}

/** Tous les modules de la Maintenance, rangés par rubrique, en descendant sous le tableau de bord (26/12/2026) */
function ListeModules({ sections, nombres = {}, sauf = [] }) {
  const vus = new Set(sauf);
  const rubriques = ["declarer", "suivre", "pieces", "parc"].map((k) => {
    const items = [];
    for (const x of (sections[k] || []).filter(Boolean)) {
      if (!Array.isArray(x)) { items.push(x); continue; }
      if (vus.has(x[0])) continue;
      vus.add(x[0]); items.push(x);
    }
    // un intertitre sans module derrière disparaît
    const propres = items.filter((x, i) => Array.isArray(x) || Array.isArray(items[i + 1]));
    return { k, items: propres };
  }).filter((r) => r.items.some(Array.isArray));
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 px-1 pt-2">
        <span className="text-[15px] font-black text-[#0B1E45]">Tous les modules de la Maintenance</span>
        <span className="flex-1 h-px bg-slate-200" />
      </div>
      {rubriques.map(({ k, items }) => {
        const p = PORTES[k];
        return (
          <div key={k} className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-visible">
            <div className={`rounded-t-3xl bg-gradient-to-br ${p.degrade} text-white px-3.5 py-2.5 flex items-center gap-2.5`}>
              <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><p.Icone className="w-5 h-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-black leading-tight">{p.titre}</div>
                <div className="text-[11px] text-white/85 leading-tight">{p.sous}</div>
              </div>
              {nombres[k] > 0 && <span className="min-w-[24px] h-6 px-2 rounded-full bg-white text-ls-orange-600 text-xs font-black flex items-center justify-center font-chiffres">{nombres[k]}</span>}
            </div>
            <div className="p-2.5 grid gap-2 sm:grid-cols-2">
              {items.map((x) => !Array.isArray(x) ? (
                <div key={`t-${x.titre}`} className="sm:col-span-2 pt-1 px-1 flex items-center gap-2">
                  {x.Icone && <x.Icone className="w-4 h-4 text-slate-500" />}
                  <span className="text-[12.5px] font-black text-[#0B1E45]">{x.titre}</span>
                  {x.sous && <span className="text-[11px] text-slate-500 mot-entier">· {x.sous}</span>}
                  <span className="flex-1 h-px bg-slate-200" />
                </div>
              ) : (([cle, libelle, I, action, explication, nombre]) => (
                <button key={cle} onClick={action} className="w-full rounded-2xl bg-white border border-slate-200 hover:shadow-md hover:border-ls-blue-200 px-3 py-2.5 flex items-center gap-3 text-left active:scale-[0.99] transition-shadow">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${p.clair}`}><I className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-black text-[#0B1E45] mot-entier leading-tight">{libelle}</span>
                    <span className="block text-xs text-slate-500 leading-snug mt-0.5">{explication}</span>
                  </span>
                  {nombre > 0 && <span className="min-w-[24px] h-6 px-2 rounded-full bg-ls-orange-500 text-white text-xs font-black flex items-center justify-center font-chiffres">{nombre}</span>}
                  <span className="text-xl font-black text-slate-300">›</span>
                </button>
              ))(x))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ---------------------------------------------------------------- Tableau de bord de disponibilité (§17, §18)
export function TableauDispo({ session, cfgOps, sites, entries, onBack, onToast, onOuvrirEntree, demo }) {
  const { parc: parcBrut, activite } = useParc(demo);
  const [site, setSite] = useState(() => sitePrefere());
  const [categorie, setCategorie] = useState("");
  const [detail, setDetail] = useState(null);
  const [init, setInit] = useState(false);
  // Camions du jour (Mme SOULAMA, 16/12/2026) : un matériel n'est sur un site que s'il y a une preuve aujourd'hui
  // (pointage d'un chauffeur, convoi, annonce ou clôture du superviseur, immobilisation) ; « Tous les sites » = tout le parc
  const jour = useVehiculesJour(undefined, demo?.vehicules);
  const maintenant = Date.now();
  const parJour = !!jour.vehicules;
  const presences = useMemo(() => (parJour ? presencesDe(jour.vehicules) : null), [parJour, jour.vehicules]);
  const parc = useMemo(() => (parcBrut && parJour ? parcDuJour({ parc: parcBrut, vehicules: jour.vehicules, maintenant }) : parcBrut), [parcBrut, parJour, jour.vehicules]); // eslint-disable-line react-hooks/exhaustive-deps
  const dtDispo = useDetail();
  if (parc === null) return <ChargementZone />;
  const SANS = parJour ? PAS_VU : "Non affecté";
  const cartes = tableauDisponibilite(parc.filter((m) => m.categorie !== "attelage"), { site, categorie, maintenant })
    .sort((a, b) => (a.site === SANS) - (b.site === SANS));
  // Avec les camions du jour : « Tous les sites » compte tout le parc, un site ce qui y est ce jour-là.
  // Sans eux (lecture impossible) : ancien calcul, matériels déclarés sur un site par les Opérations.
  const declares = cartes.filter((c) => c.site !== SANS);
  const nonDeclares = cartes.find((c) => c.site === SANS)?.total || 0;
  const comptes = parJour && !site ? cartes : declares;
  const total = comptes.reduce((s, c) => s + c.total, 0); const ops = comptes.reduce((s, c) => s + c.etats.operationnel, 0);
  const sousTraitants = declares.reduce((s, c) => s + (c.sousTraitants || 0), 0);
  const voirMateriels = (titre, filtre) => dtDispo.ouvrir({ titre, sous: site || "Tous les sites", vide: "Aucun matériel.",
    lignes: comptes.flatMap((c) => c.materiels.filter(filtre).map((m) => ({ cle: `${c.site}-${m.cle || m.immat}`, groupe: c.site, titre: m.immat || m.cle,
      sous: [ETATS[m.etatAffiche]?.nom || m.etatAffiche, m.marque, m.sousTraitant ? `Sous-traitant ${m.sousTraitant}` : "", m.motif].filter(Boolean).join(" · "),
      alerte: m.etatAffiche !== "operationnel",
      onClick: estIndisponible(m.etat) ? () => ouvrirPanne({ id: m.panneActive, immat: m.immat || m.cle, info: { site: c.site, cause: m.motif, depuis: m.episode?.debut || m.depuis } }) : () => setDetail(c.site) }))) });
  const photosRouges = (s) => entries.filter((e) => (e.site || "") === s && statutPhotos(e, maintenant) === "rouge").length;
  const peutInit = session && (session.support || session.roleCaisse === "DG" || estResponsableMnt(session, cfgOps));
  const initialiser = async () => {
    setInit(true);
    const engins = ENGINS.filter((e) => e.famille !== "ATTELAGES").map((e) => ({ immat: e.id, categorie: categorieDe(e.famille), marque: e.marque || "", famille: e.famille }));
    const r = await lancer(onToast, "initialiserParcMaintenance", { engins });
    if (r) onToast(`✅ Parc initialisé : ${r.crees} matériel(s) ajouté(s), état « à confirmer »`);
    setInit(false);
  };
  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={LayoutDashboard} titre="Disponibilité du parc" sousTitre="État des matériels par site, pannes et saisies des dernières 24 h" />
      {dtDispo.fenetre}
      <Bloc Icone={Filter} titre="Filtres" teinte="ardoise">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <ChampI label="Site">
            <Select value={site} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} className={classeChamp} aria-label="Site">
              <option value="">Tous les sites (tout le parc)</option>{[...new Set([...sites, ...cartes.map((c) => c.site).filter((x) => x !== SANS)])].map((s) => <option key={s} value={s}>{s}</option>)}
              <option value={HORS_SITE}>{HORS_SITE}</option><option value={SANS}>{SANS}</option>
            </Select>
          </ChampI>
          <ChampI label="Catégorie de matériel" Icone={Layers} teinte="orange">
            <Select value={categorie} onChange={(e) => setCategorie(e.target.value)} className={classeChamp} aria-label="Catégorie">
              <option value="">Tous les matériels</option>{Object.entries(CATEGORIES_MATERIEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </ChampI>
        </div>
      </Bloc>
      {!parc.length ? (
        <Carte titre="Parc à initialiser">
          <p className="text-sm text-slate-600 mb-2">Aucun matériel enregistré. Le parc part du registre des engins, chaque matériel à l'état « à confirmer » ; son site est celui de son affectation dans les Opérations.</p>
          {peutInit && <button disabled={init} onClick={initialiser} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md">{init ? "Initialisation…" : "Initialiser le parc depuis le registre"}</button>}
        </Carte>
      ) : (
        <Bandeau>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white/80 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{site || "Tous les sites"}</div>
              <div className="text-xl font-black leading-tight font-chiffres tabular-nums">{ops} / {total} opérationnels</div>
            </div>
            <div className="text-4xl font-black leading-none whitespace-nowrap font-chiffres tabular-nums">{total ? String(Math.round((ops / total) * 1000) / 10).replace(".", ",") : 0} %</div>
          </div>
          <div className="h-2.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${total ? (ops / total) * 100 : 0}%` }} /></div>
          <div className="grid grid-cols-3 gap-2">
            <ChiffreBandeau libelle="Opérationnels" valeur={ops} onClick={() => voirMateriels("Matériels opérationnels", (m) => m.etatAffiche === "operationnel")} />
            <ChiffreBandeau libelle="Autres états" valeur={total - ops} alerte={total - ops > 0 && ops / (total || 1) < 0.5} onClick={() => voirMateriels("Matériels dans un autre état", (m) => m.etatAffiche !== "operationnel")} />
            <ChiffreBandeau libelle="Sites" valeur={declares.length} sous={sousTraitants ? `${sousTraitants} sous-traitant(s)` : undefined}
              onClick={() => dtDispo.ouvrir({ titre: "Sites", vide: "Aucun site.", lignes: declares.map((c) => ({ cle: c.site, titre: c.site, sous: `${c.etats.operationnel} opérationnel(s) sur ${c.total}${c.sousTraitants ? ` · ${c.sousTraitants} sous-traitant(s)` : ""}`, valeur: `${String(c.taux).replace(".", ",")} %`, onClick: () => setDetail(c.site) })) })} />
          </div>
          {nonDeclares > 0 && !site && <div className="text-[11px] text-white/85 leading-snug">{parJour ? `Tout le parc. ${nonDeclares} matériel(s) sans preuve aujourd'hui (ni pointé, ni en convoi, ni annoncé par un superviseur, ni immobilisé) : sur aucun site.` : `${nonDeclares} matériel(s) non déclaré(s) sur un site par les Opérations (non comptés)`}</div>}
          {site && parJour && <div className="text-[11px] text-white/85 leading-snug">Sur le site aujourd'hui = pointé par un chauffeur, parti en convoi, annoncé ou confirmé par le superviseur, ou immobilisé sur ce site. Une affectation seule ne compte pas.</div>}
          {jour.illisible && <div className="text-[11px] text-white/85 leading-snug">Camions du jour illisibles : sites d'après les affectations des Opérations.</div>}
        </Bandeau>
      )}
      {parc.length > 0 && <PannesSite site={site === SANS ? "" : site} entries={entries} presences={presences} session={session} cfgOps={cfgOps} onToast={onToast} onOuvrirEntree={onOuvrirEntree} immobilisations={demo?.immobilisations} />}
      {session && (session.roleCaisse === "DG" || session.support || estResponsableMnt(session, cfgOps) || (cfgOps?.superviseurs || []).some((s) => s.uid === session.uid)) && (
        <AnomaliesDG parc={parc} onToast={onToast} dg={session.roleCaisse === "DG" || session.support} peutResoudre={(a) => !!session && (estResponsableMnt(session, cfgOps) || peutSaisirSite(session, cfgOps, a.site))} />
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        {cartes.map((c) => {
          const a = activite24h(activite, c.site, maintenant);
          return (
            <button key={c.site} onClick={() => setDetail(c.site)} className="text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 transition-shadow p-3 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><Building2 className="w-5 h-5" /></span>
                <b className="flex-1 min-w-0 text-ls-blue-800 mot-entier leading-tight">{c.site}</b>
                <span className={`text-lg font-black whitespace-nowrap ${texteTaux(c.taux)}`}>{String(c.taux).replace(".", ",")} %</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${couleurTaux(c.taux)}`} style={{ width: `${Math.min(100, c.taux || 0)}%` }} /></div>
              <div className="text-sm font-black text-slate-800">{c.etats.operationnel} / {c.total} opérationnels{c.sousTraitants ? <span className="text-xs font-bold text-slate-500"> (dont {c.sousTraitants} sous-traitant{c.sousTraitants > 1 ? "s" : ""})</span> : null}</div>
              {c.site === SANS && <div className="text-[11px] font-bold text-amber-700">{parJour ? "Aucune preuve aujourd'hui : sur aucun site" : "Pas d'affectation dans les Opérations : non comptés dans le total"}</div>}
              {ORDRE_ETATS.some((e) => e !== "operationnel" && c.etats[e]) && <div className="flex flex-wrap gap-1.5">{ORDRE_ETATS.filter((e) => e !== "operationnel" && c.etats[e]).map((e) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{c.etats[e]} {ETATS[e]?.nom || e}</span>)}</div>}
              <div className={`flex items-start gap-1.5 text-[11px] rounded-lg px-2 py-1.5 ${c.pannesActives || c.plus48 ? "bg-red-50 text-red-800" : "bg-slate-50 text-slate-600"}`}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span className="min-w-0">{c.pannesActives} panne(s) active(s){c.attentePanne ? ` · ${c.attentePanne} en attente de pièce (panne)` : ""}{c.plus48 ? ` · ${c.plus48} immobilisé(s) > 48 h` : ""}{photosRouges(c.site) ? ` · ${photosRouges(c.site)} dossier(s) photo rouge` : ""}</span>
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                <Activity className={`w-3.5 h-3.5 shrink-0 mt-px ${a.total ? "text-emerald-600" : "text-amber-600"}`} />
                <span className="min-w-0">{a.total ? `Saisies 24 h : ${a.total} (${a.creations} créations, ${a.misesAJour} mises à jour, ${a.ras} RAS) · ${a.materiels} matériel(s) · dernière ${formatDateHeure(a.derniere)}` : <b className="text-amber-700">Absence de saisie sur 24 h</b>}</span>
              </div>
            </button>
          );
        })}
      </div>
      {detail && <DetailSite site={detail} parc={parc.filter((m) => (m.site || "Non affecté") === detail && m.categorie !== "attelage" && (!categorie || m.categorie === categorie))} sans={SANS} presences={presences}
        session={session} cfgOps={cfgOps} entries={entries} onToast={onToast} onOuvrirEntree={onOuvrirEntree} immobilisations={demo?.immobilisations} onClose={() => setDetail(null)} />}
    </div>
  );
}

function DetailSite({ site, parc, sans = "Non affecté", presences, session, cfgOps, entries, onToast, onOuvrirEntree, immobilisations, onClose }) {
  const [changer, setChanger] = useState(null);
  const [attester, setAttester] = useState(null);
  const [sortir, setSortir] = useState(null);
  const maintenant = Date.now();
  const saisie = peutSaisirSite(session, cfgOps, site === sans ? HORS_SITE : site);
  const peutSortir = site !== sans && peutSortirDuSite(session, cfgOps);
  // Les matériels à traiter d'abord : indisponibles, puis à confirmer, puis opérationnels
  const ordre = ["panne", "attente_piece", "arret", "entretien", "lavage", "a_confirmer", "repos", "operationnel"];
  const lignes = [...parc].sort((a, b) => ordre.indexOf(etatAffiche(a, maintenant)) - ordre.indexOf(etatAffiche(b, maintenant)) || a.immat.localeCompare(b.immat));
  // Résumé des états du site (v285) : une pastille par état présent
  const resume = ordre.map((e) => [e, lignes.filter((m) => etatAffiche(m, maintenant) === e).length]).filter(([, n]) => n);
  return (
    <Fenetre titre={`${site} — ${parc.length} matériel(s)`} onClose={onClose}>
      {site !== sans && <div className="mb-3"><PannesSite site={site} entries={entries} presences={presences} session={session} cfgOps={cfgOps} onToast={onToast} onOuvrirEntree={onOuvrirEntree} immobilisations={immobilisations} /></div>}
      {resume.length > 1 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {resume.map(([e, n]) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{n} {ETATS[e]?.nom || e}</span>)}
        </div>
      )}
      <div className="space-y-3">
      {lignes.map((m) => {
        const etat = etatAffiche(m, maintenant);
        const couleur = ETATS[etat]?.couleur || "#94a3b8";
        const d = m.episode?.debut && estIndisponible(m.etat) ? dureeImmobilisation(m.episode.debut, maintenant) : null;
        const panne = m.panneActive && entries.find((e) => e.id === m.panneActive);
        const photos = panne ? statutPhotos(panne, maintenant) : null;
        const attestations = estIndisponible(m.etat) && RETOUR_ATTESTE.some((x) => x === m.etat || (m.episode?.motifs || []).some((y) => y.etat === x));
        const Visa = ({ libelle, v }) => (
          <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${v ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-amber-50 text-amber-800 border border-amber-200"}`}>
            {v ? <UserCheck className="w-3.5 h-3.5 shrink-0" /> : <Hourglass className="w-3.5 h-3.5 shrink-0" />}
            <span className="min-w-0"><span className="font-bold">{libelle}</span>{v ? ` · ${v.par.nom}` : " · en attente"}</span>
          </span>
        );
        return (
          <div key={m.cle} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 space-y-2" style={{ borderLeft: `4px solid ${couleur}` }}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${couleur}1A`, color: couleur }}><Truck className="w-5 h-5" /></span>
              <div className="flex-1 min-w-0">
                <div className="font-black text-slate-900 leading-tight">{m.immat}</div>
                {m.marque && <div className="text-[11px] text-slate-500 mot-entier">{m.marque}</div>}
                {m.preuves?.length > 0 && <div className="text-[11px] text-emerald-700 mot-entier">{m.preuves.slice(0, 2).join(" · ")}</div>}
                {m.siteParc !== undefined && m.siteParc && m.siteParc !== m.site && <div className="text-[11px] text-slate-500 mot-entier">Affecté à {m.siteParc}</div>}
              </div>
              <Pastille etat={etat} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {d ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 text-red-800 border border-red-200 px-2 py-1 font-bold"><Clock className="w-3.5 h-3.5" />{d.libelle}</span>
                  <span className="text-slate-500">depuis le {formatDateHeure(m.episode.debut)}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-500"><Clock className="w-3.5 h-3.5" />{m.confirmeLe ? `Confirmé le ${formatDateHeure(m.confirmeLe)}` : "Jamais confirmé"}</span>
              )}
            </div>
            {m.motif && (
              <div className="flex gap-2 rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2 text-[12px] text-slate-700">
                <MessageSquare className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" /><span className="min-w-0 mot-entier">{m.motif}</span>
              </div>
            )}
            {panne && (
              <button onClick={() => (onOuvrirEntree ? onOuvrirEntree(panne) : ouvrirPanne({ id: panne.id }))} className="w-full flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-2.5 py-2 text-left text-[12px] font-bold text-red-800 hover:bg-red-100">
                <Stethoscope className="w-4 h-4 shrink-0" />
                <span className="flex-1 min-w-0">Fiche panne{diagnosticComplet(panne) ? "" : " — diagnostic à compléter"}</span>
                {["orange", "rouge"].includes(photos) && <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] ${photos === "rouge" ? "bg-red-600 text-white" : "bg-orange-100 text-orange-800"}`}><Camera className="w-3 h-3" />{LIBELLES_PHOTO[photos]}</span>}
              </button>
            )}
            {panne && (
              <div className="rounded-xl bg-white border border-slate-200 px-2.5 py-1.5">
                <MaintenancierPanne e={panne} />
                <DetailsPanne e={panne} sansConstat={!!m.motif && m.motif === panne.description} max={4} className="!mt-1 !bg-transparent !border-0 !p-0" />
              </div>
            )}
            {!panne && estIndisponible(m.etat) && (
              <button onClick={() => ouvrirPanne({ id: m.panneActive, immat: m.immat || m.cle, info: { site, cause: m.motif, depuis: m.episode?.debut || m.depuis } })}
                className="w-full flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-2.5 py-2 text-left text-[12px] font-bold text-red-800 hover:bg-red-100">
                <Stethoscope className="w-4 h-4 shrink-0" /><span className="flex-1 min-w-0">Voir la panne</span>
              </button>
            )}
            {attestations && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[10.5px] font-bold text-slate-500"><Wrench className="w-3.5 h-3.5" />Remise en service</div>
                <div className="flex flex-wrap gap-1.5">
                  <Visa libelle="Superviseur" v={m.retour?.superviseur} />
                  <Visa libelle="Resp. Maintenance" v={m.retour?.responsable} />
                </div>
              </div>
            )}
            {(saisie || (estIndisponible(m.etat) && exigeAttestations(m)) || peutSortir) && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                {saisie && <button onClick={() => setChanger(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"><RefreshCw className="w-3.5 h-3.5" />Changer l'état</button>}
                {estIndisponible(m.etat) && exigeAttestations(m) && <button onClick={() => setAttester(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold hover:from-emerald-700"><BadgeCheck className="w-3.5 h-3.5" />Attester la remise en service</button>}
                {peutSortir && <button onClick={() => setSortir(m)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-300 text-red-700 text-xs font-bold hover:bg-red-50"><LogOut className="w-3.5 h-3.5" />Sortir du site</button>}
              </div>
            )}
          </div>
        );
      })}
      </div>
      {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun matériel.</p>}
      {changer && <FenetreEtat m={changer} onToast={onToast} onClose={() => setChanger(null)} />}
      {attester && <FenetreRetour m={attester} session={session} cfgOps={cfgOps} onToast={onToast} onClose={() => setAttester(null)} />}
      {sortir && <FenetreSortie m={sortir} site={site} onToast={onToast} onClose={() => setSortir(null)} />}
    </Fenetre>
  );
}

/** Demande du 09/11/2026 : sortir un matériel d'un site où aucune affectation des Opérations ne le rattache (RAF, Direction, responsable Maintenance) */
function FenetreSortie({ m, site, onToast, onClose }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`Sortir ${m.immat} de ${site}`} onClose={onClose}>
      <div className="flex gap-2 rounded-2xl bg-red-50 border border-red-200 p-3 mb-3 text-xs text-red-900">
        <LogOut className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Le matériel passe « Non affecté » : il ne compte plus dans le parc ni dans les immobilisations de {site}. Son état, ses pannes et son historique restent. Un matériel affecté à ce site dans les Opérations se sort par Opérations &gt; Affectations (refusé ici).</span>
      </div>
      <ChampI label="Motif" requis className="mb-3"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} placeholder="ex. pas sur ce site, rattaché par erreur à une panne" /></ChampI>
      <button disabled={motif.trim().length < 4 || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "sortirMaterielDuSite", { immat: m.immat, motif }, `${m.immat} sorti de ${site}`)) onClose(); else setEnvoi(false); }}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}{envoi ? "Envoi…" : "Sortir du site"}</button>
    </Fenetre>
  );
}

function FenetreEtat({ m, onToast, onClose }) {
  const [etat, setEtat] = useState("");
  const [motif, setMotif] = useState("");
  const [heure, setHeure] = useState(maintenantLocal());
  const [envoi, setEnvoi] = useState(false);
  const possibles = ORDRE_ETATS.filter((e) => e !== "a_confirmer" && e !== m.etat && !(e === "operationnel" && RETOUR_ATTESTE.some((x) => x === m.etat || (m.episode?.motifs || []).some((y) => y.etat === x))));
  return (
    <Fenetre titre={`${m.immat} — changer l'état`} onClose={onClose}>
      <div className="flex items-center gap-2 rounded-2xl bg-slate-50 border border-slate-200 p-3 mb-3">
        <span className="w-9 h-9 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0 text-xs text-slate-600">État actuel <span className="ml-1"><Pastille etat={m.etat} petit /></span><div className="text-[11px] text-slate-500 mt-0.5">Une panne se déclare de préférence par « Déclarer une panne » (fiche complète).</div></div>
      </div>
      <div className="space-y-3 mb-3">
        <ChampI label="Nouvel état" requis Icone={RefreshCw} teinte="bleu">
          <ChoixBoutons options={possibles.map((e) => [e, ETATS[e].nom])} value={etat} onChange={setEtat} colonnes={2} />
        </ChampI>
        <ChampI label="Motif" requis={estIndisponible(etat)}><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} placeholder={etat === "attente_piece" ? "Pièce attendue (nom ou référence provisoire)" : ""} /></ChampI>
        <ChampI label="Heure réelle" Icone={Clock} teinte="ciel"><input type="datetime-local" value={heure} onChange={(e) => setHeure(e.target.value)} className={classeChamp} /></ChampI>
      </div>
      <button disabled={!etat || (estIndisponible(etat) && motif.trim().length < 3) || envoi}
        onClick={async () => { setEnvoi(true); if (await lancer(onToast, "changerEtatMateriel", { immat: m.immat, etat, motif, at: new Date(heure).toISOString() }, "État enregistré")) onClose(); else setEnvoi(false); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer"}</button>
    </Fenetre>
  );
}

function FenetreRetour({ m, session, cfgOps, onToast, onClose }) {
  const roles = [!m.retour?.superviseur && (session.support || peutEcrireSur(session, cfgOps, m.site || HORS_SITE)) && "superviseur",
    !m.retour?.responsable && estResponsableMnt(session, cfgOps) && "responsable"].filter(Boolean);
  const [role, setRole] = useState(roles[0] || "");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Fenetre titre={`${m.immat} — remise en service`} onClose={onClose}>
      <div className="flex gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 mb-3 text-xs text-emerald-900">
        <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Deux attestations par deux personnes : le superviseur du site et le responsable Maintenance. Au second visa, le matériel redevient opérationnel et les Opérations et la Direction sont prévenues.</span>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {[["superviseur", "Superviseur"], ["responsable", "Resp. Maintenance"]].map(([k, l]) => {
          const v = m.retour?.[k];
          return (
            <div key={k} className={`rounded-xl border px-2.5 py-2 text-[11px] ${v ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
              <div className="flex items-center gap-1 font-bold">{v ? <UserCheck className="w-3.5 h-3.5" /> : <Hourglass className="w-3.5 h-3.5" />}{l}</div>
              <div className="mot-entier">{v ? v.par?.nom : "en attente"}</div>
            </div>
          );
        })}
      </div>
      {!roles.length ? <p className="text-sm text-slate-500">Vous n'avez pas d'attestation à donner sur ce matériel.</p> : (<div className="space-y-3">
        <ChampI label="J'atteste en tant que" Icone={UserCheck} teinte="vert">
          <ChoixBoutons options={roles.map((r) => [r, r === "superviseur" ? "Superviseur du site" : "Responsable Maintenance", r === "superviseur" ? MapPin : Wrench])} value={role} onChange={setRole} couleur="vert" colonnes={roles.length} />
        </ChampI>
        <ChampI label="Essai ou contrôle réalisé" requis Icone={ListChecks} teinte="sarcelle"><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></ChampI>
        <button disabled={note.trim().length < 3 || envoi}
          onClick={async () => { setEnvoi(true); const r = await lancer(onToast, "attesterRemiseEnService", { immat: m.immat, role, note }); if (r) { onToast(r.termine ? "✅ Remis en service" : "✅ Attestation enregistrée : en attente de la seconde"); onClose(); } else setEnvoi(false); }}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <BadgeCheck className="w-4 h-4" />}{envoi ? "Envoi…" : "Attester"}</button>
      </div>)}
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Journal quotidien (§6)
const brouillonCle = (site, date) => `mnt-journal-${site}-${date}`;
export function JournalJour({ session, cfgOps, sites, personnes, onBack, onToast, onPanneCreee, demo }) {
  const { parc } = useParc(demo);
  const mesSites = sites.concat(HORS_SITE).filter((s) => peutSaisirSite(session, cfgOps, s));
  const [site, setSite] = useState(mesSites[0] || "");
  const [date, setDate] = useState(aujourdhui());
  const [journaux, setJournaux] = useState([]);
  useEffect(() => (site && !demo ? suivreJournauxSite(site, setJournaux) : undefined), [site]); // eslint-disable-line react-hooks/exhaustive-deps
  const [debutSaisie] = useState(Date.now());
  const duSite = useMemo(() => (parc || []).filter((m) => m.site === site && m.categorie !== "attelage").sort((a, b) => a.immat.localeCompare(b.immat)), [parc, site]);
  const precedent = journaux.find((j) => j.date < date);
  const actuel = journaux.find((j) => j.date === date);
  const [etat, setEtatJ] = useState(null);
  // Brouillon local (hors connexion) ou reprise : lignes du parc du site, équipe du dernier relevé ; rien n'est confirmé d'office
  useEffect(() => {
    if (!site || parc === null) return;
    let b = null;
    try { b = JSON.parse(localStorage.getItem(brouillonCle(site, date)) || "null"); } catch {}
    setEtatJ(b || {
      memeParc: null, memeEquipe: null, equipeConfirmee: false, recapLu: false, signature: "", motifCorrection: "",
      lignes: duSite.map((m) => ({ immat: m.immat, ancien: m.etat || "a_confirmer", depuis: m.episode?.debut || m.depuis || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() })),
      equipe: (precedent?.equipe || []).map((p) => ({ ...p })),
    });
  }, [site, date, parc === null, precedent?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (etat && site) try { localStorage.setItem(brouillonCle(site, date), JSON.stringify(etat)); } catch {} }, [etat, site, date]);
  const [envoi, setEnvoi] = useState(false);
  const [ajout, setAjout] = useState("");
  const [panneACompleter, setPanneACompleter] = useState(null);
  if (!mesSites.length) return <div className="p-4"><BoutonRetour onClick={onBack}>Accueil</BoutonRetour><p className="mt-4 text-sm text-slate-600">Le journal est tenu par les superviseurs de site (désignés dans Opérations &gt; Réglages), les responsables des opérations et le responsable Maintenance.</p></div>;
  if (parc === null || !etat) return <ChargementZone />;
  const maj = (champs) => setEtatJ((x) => ({ ...x, ...champs }));
  const majLigne = (immat, champs) => setEtatJ((x) => {
    const k = x.lignes.findIndex((l) => l.immat === immat);
    const m = duSite.find((y) => y.immat === immat);
    const base = k >= 0 ? x.lignes[k] : { immat, ancien: m?.etat || "a_confirmer", depuis: m?.episode?.debut || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() };
    const lignes = k >= 0 ? x.lignes.map((l, j) => (j === k ? { ...base, ...champs } : l)) : [...x.lignes, { ...base, ...champs }];
    return { ...x, lignes, recapLu: false };
  });
  // Lignes alignées sur le parc courant du site (ajouts / retraits faits dans les Opérations)
  const lignes = duSite.map((m) => etat.lignes.find((l) => l.immat === m.immat) || { immat: m.immat, ancien: m.etat || "a_confirmer", depuis: m.episode?.debut || null, confirme: null, nouveau: "", motif: "", heure: maintenantLocal() });
  const journal = { site, date, lignes: lignes.map((l) => ({ ...l, heure: l.heure ? new Date(l.heure).toISOString() : "" })), equipeConfirmee: etat.equipeConfirmee, recapLu: etat.recapLu };
  const problemes = controlerJournal(journal);
  const recap = recapJournal(lignes);
  const retard = precedent && precedent.date < jourDe(Date.now() - 86400000 * 1.5);
  const renseignees = lignes.filter((l) => l.confirme !== null).length;
  const presents = etat.equipe.filter((p) => p.presence === "present").length;
  const maintenance = personnes.filter((p) => /MAINTENANCE|MECANI|PNEUMATI|ELECTRI|GRAISS|SOUDEU|HYDRAUL/i.test(`${p.categorie || ""} ${p.poste || ""}`));
  const signer = async () => {
    setEnvoi(true);
    // Correction orthographique automatique (LanguageTool) des motifs de chaque ligne et du motif de correction
    const lignesCorrigees = await Promise.all(journal.lignes.map(async (l) => (l.motif ? { ...l, motif: await corrigerTexte(l.motif) } : l)));
    const motifCorrection = etat.motifCorrection ? await corrigerTexte(etat.motifCorrection) : etat.motifCorrection;
    const r = await lancer(onToast, "signerJournal", { ...journal, lignes: lignesCorrigees, equipe: etat.equipe, signature: etat.signature, motifCorrection, debutSaisie });
    if (r) {
      try { localStorage.removeItem(brouillonCle(site, date)); } catch {}
      onToast(`✅ Journal de ${site} signé (version ${r.version})`);
      if (r.pannes?.length) setPanneACompleter(r.pannes[0]); else onBack();
    }
    setEnvoi(false);
  };
  const ajouterCamion = async () => {
    if (!ajout) return;
    const r = await lancer(onToast, "affecterRessource", { type: "vehicule", immat: ajout, contexte: site, at: new Date().toISOString() }, `${ajout} affecté à ${site}`, true);
    if (r) setAjout("");
  };
  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <Banniere Icone={ClipboardCheck} couleur="vert" titre="Enregistrer la journée" sousTitre="Relevé quotidien du parc et de l'équipe, signé par le superviseur"
        pastilles={[site, jourFr(date), `${lignes.length} matériel(s)`, `${presents} présent(s)`]}>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-bold text-white/85"><span>Matériels renseignés</span><span>{renseignees} / {lignes.length}</span></div>
          <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${lignes.length ? (renseignees / lignes.length) * 100 : 0}%` }} /></div>
        </div>
      </Banniere>
      <Bloc Icone={MapPin} titre="1. Identification" teinte="bleu">
        <div className="grid grid-cols-2 gap-2">
          <ChampI label="Site"><Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">{mesSites.map((s) => <option key={s} value={s}>{s}</option>)}</Select></ChampI>
          <ChampI label="Date"><input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className={classeChamp} aria-label="Date" /></ChampI>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
          <span className="w-7 h-7 rounded-full bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center text-[10px] font-black shrink-0">{initiales(session.nom)}</span>
          <span className="min-w-0">Superviseur : <b>{session.nom}</b> · début de saisie {formatDateHeure(debutSaisie)}</span>
        </div>
        {actuel && <p className="text-xs text-amber-800 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2">Journal déjà signé le {formatDateHeure(actuel.signeLe)} (version {actuel.version}) : une correction créera une nouvelle version.</p>}
      </Bloc>
      <Bloc Icone={Releve} titre="2. Reprise du dernier relevé" teinte="violet">
        {precedent ? <p className="text-sm">Dernier relevé signé : <b>{jourFr(precedent.date)}</b> à {formatDateHeure(precedent.signeLe).slice(-5)} par {precedent.superviseur?.nom}.</p> : <p className="text-sm text-slate-600">Aucun relevé précédent : la liste part du parc affecté au site.</p>}
        {retard && <p className="text-xs text-red-700 font-bold mt-1">⚠️ Saisie non reçue depuis le {jourFr(precedent.date)} : les jours manquants ne sont pas remplis automatiquement.</p>}
        <p className="text-[11px] text-slate-500">La reprise ne vaut jamais confirmation : chaque ligne est à confirmer ci-dessous.</p>
      </Bloc>
      <Bloc Icone={Truck} titre={`3. Même parc ? (${duSite.length} matériel(s) affecté(s) à ${site})`} teinte="orange">
        <ChoixBoutons options={[[true, "Oui, mêmes immatriculations", Check], [false, "Non, le parc a changé", RefreshCw]]} value={etat.memeParc} onChange={(v) => maj({ memeParc: v })} colonnes={2} />
        {etat.memeParc === false && (
          <div className="space-y-1.5 mt-2">
            <div className="flex gap-2">
              <Select value={ajout} onChange={(e) => setAjout(e.target.value)} className={classeChamp}><option value="">Ajouter un matériel au site…</option>{ENGINS.filter((e) => e.famille !== "ATTELAGES" && !duSite.some((m) => m.cle === cleMateriel(e.id))).map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select>
              <button onClick={ajouterCamion} disabled={!ajout} aria-label="Ajouter ce matériel" className="px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white shrink-0"><Plus className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] text-slate-500">Un matériel déjà affecté à un autre site est refusé (affectation exclusive, en rouge) : faire d'abord le transfert. Départ, retour HORS SITE et retrait se font dans Opérations &gt; Personnel &gt; Affectations, avec motif.</p>
          </div>
        )}
      </Bloc>
      <Bloc Icone={Users} titre="4. Équipe du jour" teinte="rose">
        <ChoixBoutons options={[[true, "Équipe inchangée", Check], [false, "Équipe modifiée", PenLine]]} value={etat.memeEquipe} onChange={(v) => maj({ memeEquipe: v, equipeConfirmee: false })} colonnes={2} />
        <div className="space-y-2">
          {etat.equipe.map((p, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${p.presence === "present" ? "bg-emerald-100 text-emerald-700" : p.presence === "absent" ? "bg-red-100 text-red-700" : "bg-slate-200 text-slate-600"}`}>{initiales(p.nom)}</span>
                <span className="flex-1 min-w-0 text-xs"><b className="block text-slate-800 mot-entier leading-tight">{p.nom}</b><span className="text-slate-500">{p.fonction}</span></span>
                <button onClick={() => maj({ equipe: etat.equipe.filter((_, j) => j !== i), equipeConfirmee: false })} aria-label="Retirer" className="p-1.5 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                <Select value={p.presence} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, presence: e.target.value } : x)), equipeConfirmee: false })} className={`${classeChamp} !py-1.5`} aria-label="Présence">
                  <option value="present">Présent</option><option value="absent">Absent</option><option value="repos">Repos</option><option value="remplacant">Remplaçant</option>
                </Select>
                <input type="time" value={p.debut || ""} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, debut: e.target.value } : x)) })} className={`${classeChamp} !py-1.5 !px-1.5`} aria-label="Début" />
                <input type="time" value={p.fin || ""} onChange={(e) => maj({ equipe: etat.equipe.map((x, j) => (j === i ? { ...x, fin: e.target.value } : x)) })} className={`${classeChamp} !py-1.5 !px-1.5`} aria-label="Fin" />
              </div>
            </div>
          ))}
        </div>
        <Select value="" onChange={(e) => { const p = maintenance.find((x) => x.nom === e.target.value); if (p) maj({ equipe: [...etat.equipe, { nom: p.nom, fonction: p.poste || "", presence: "present", debut: "07:00", fin: "17:00" }], equipeConfirmee: false }); }} className={classeChamp}>
          <option value="">+ Ajouter une personne (maintenance, pneumatique, électricité…)</option>
          {maintenance.filter((p) => !etat.equipe.some((x) => x.nom === p.nom)).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
        </Select>
        <CaseConfirmation checked={etat.equipeConfirmee} onChange={(v) => maj({ equipeConfirmee: v })} titre="J'ai vérifié les présences une par une" detail={`${presents} présent(s) sur ${etat.equipe.length}`} />
      </Bloc>
      <Bloc Icone={Truck} titre="5. État de chaque matériel" teinte="sarcelle">
        {lignes.map((l) => (
          <div key={l.immat} className={`rounded-2xl border p-2.5 space-y-2 ${l.confirme === true ? "border-emerald-200 bg-emerald-50/50" : l.confirme === false ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2 text-sm">
              <span aria-hidden className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${ETATS[l.ancien]?.couleur || "#94a3b8"}1A`, color: ETATS[l.ancien]?.couleur || "#94a3b8" }}><Truck className="w-4 h-4" /></span>
              <b className="flex-1 min-w-0 mot-entier">{l.immat}</b>
              <Pastille etat={l.ancien} petit />
            </div>
            {l.depuis && estIndisponible(l.ancien) ? <div className="flex items-center gap-1 text-[11px] text-red-700 font-bold"><Clock className="w-3.5 h-3.5" />Immobilisé : {dureeImmobilisation(l.depuis).libelle}</div> : null}
            <div className="flex items-center gap-2 text-xs">
              <span className="flex-1 text-slate-600 font-semibold">Même état aujourd'hui ?</span>
              <button onClick={() => majLigne(l.immat, { confirme: true })}
                className={`px-3 py-1.5 rounded-xl font-bold border-2 flex items-center gap-1 ${l.confirme === true ? "bg-gradient-to-r from-emerald-600 to-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}><Check className="w-3.5 h-3.5" />Oui</button>
              <button onClick={() => majLigne(l.immat, { confirme: false })}
                className={`px-3 py-1.5 rounded-xl font-bold border-2 flex items-center gap-1 ${l.confirme === false ? "bg-gradient-to-r from-amber-500 to-amber-400 border-amber-500 text-white" : "bg-white border-slate-200 text-slate-700"}`}><X className="w-3.5 h-3.5" />Non</button>
            </div>
            {l.confirme === false && (() => {
              const k = l.immat;
              const possibles = ORDRE_ETATS.filter((e) => e !== l.ancien && e !== "a_confirmer" && !(e === "operationnel" && RETOUR_ATTESTE.includes(l.ancien)));
              return (
                <div className="grid grid-cols-2 gap-1.5">
                  <Select value={l.nouveau} onChange={(e) => majLigne(k, { nouveau: e.target.value })} className={classeChamp}><option value="">Nouvel état…</option>{possibles.map((e) => <option key={e} value={e}>{ETATS[e].nom}</option>)}</Select>
                  <input type="datetime-local" value={l.heure} onChange={(e) => majLigne(k, { heure: e.target.value })} className={classeChamp} />
                  <input value={l.motif} onChange={(e) => majLigne(k, { motif: e.target.value })} placeholder={l.nouveau === "panne" ? "Constat (la fiche panne est créée tout de suite)" : "Motif"} className={`${classeChamp} col-span-2`} />
                  {RETOUR_ATTESTE.includes(l.ancien) && <p className="col-span-2 text-[11px] text-slate-500">Remise en service : par les deux attestations (Tableau de bord), pas par le journal.</p>}
                </div>
              );
            })()}
          </div>
        ))}
        {!lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun matériel affecté à ce site dans les Opérations.</p>}
      </Bloc>
      <Bloc Icone={PenLine} titre="6. Récapitulatif et signature" teinte="vert">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2"><div className="text-[10.5px] font-bold text-ls-blue-700">Matériels</div><div className="text-xl font-black text-ls-blue-800 font-chiffres tabular-nums">{lignes.length}</div></div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2"><div className="text-[10.5px] font-bold text-emerald-700">Présents</div><div className="text-xl font-black text-emerald-800 font-chiffres tabular-nums">{presents}</div></div>
        </div>
        {ORDRE_ETATS.some((e) => recap[e]) && <div className="flex flex-wrap gap-1.5">{ORDRE_ETATS.filter((e) => recap[e]).map((e) => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 py-0.5 text-[11px] font-bold text-slate-700"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ETATS[e]?.couleur || "#999" }} />{recap[e]} {ETATS[e]?.nom || e}</span>)}</div>}
        <CaseConfirmation checked={etat.recapLu} onChange={(v) => maj({ recapLu: v })} titre="J'ai relu le récapitulatif" />
        {actuel && <ChampI label="Motif de la correction (nouvelle version)" requis><input value={etat.motifCorrection} onChange={(e) => maj({ motifCorrection: e.target.value })} className={classeChamp} /></ChampI>}
        <SignaturePad value={etat.signature} onChange={(v) => maj({ signature: v })} nom={session.nom} label="Signature du superviseur" />
        {problemes.length > 0 && <p className="flex items-start gap-1.5 text-xs text-red-700 rounded-xl bg-red-50 border border-red-200 px-2.5 py-2"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /><span>{problemes[0]}{problemes.length > 1 ? ` (+${problemes.length - 1})` : ""}</span></p>}
        <button disabled={problemes.length > 0 || !etat.signature || envoi || (actuel && etat.motifCorrection.trim().length < 4)} onClick={signer}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {envoi ? "Envoi…" : "Enregistrer ma journée"}</button>
        {!navigator.onLine && <p className="text-xs text-amber-700">Hors connexion : le brouillon est gardé sur le téléphone ; envoyez-le au retour du réseau.</p>}
      </Bloc>
      {panneACompleter && (
        <Fenetre titre="Panne enregistrée" onClose={() => { setPanneACompleter(null); onBack(); }}>
          <p className="text-sm mb-3">La panne de <b>{panneACompleter.immat}</b> est enregistrée et le matériel est indisponible. Voulez-vous compléter officiellement la fiche de panne maintenant ?</p>
          <button onClick={() => { const p = panneACompleter; setPanneACompleter(null); onPanneCreee?.(p.id); }} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm mb-2 flex items-center justify-center gap-2"><Stethoscope className="w-4 h-4" />Oui, compléter</button>
          <button onClick={() => { setPanneACompleter(null); onBack(); }} className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">Plus tard (« diagnostic à compléter »)</button>
        </Fenetre>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Fiche de diagnostic d'une panne (§8)
export function FicheDiagnostic({ entree, onEnregistrer, onAjouterPhoto, onDemanderPieces, onClose }) {
  const [v, setV] = useState({ diag_systeme: "", diag_sous_systeme: "", diag_composant: "", diag_symptome: "", diag_cause_cat: "", diag_gravite: "", diag_cause: "", diag_action: "",
    immobilise: true, risque_hse: false, survenue_le: "", ...Object.fromEntries(Object.entries(entree).filter(([k]) => k.startsWith("diag_") || ["immobilise", "risque_hse", "survenue_le"].includes(k))) });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const st = statutPhotos(entree);
  return (
    <Fenetre titre={`Fiche panne — ${entree.camion}`} onClose={onClose}>
      {st && st !== "complet" && (
        <div className={`rounded-xl p-2.5 mb-3 text-xs font-bold flex items-center gap-2 ${st === "rouge" ? "bg-red-600 text-white" : st === "regularise" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
          <Camera className="w-4 h-4" /> {LIBELLES_PHOTO[st]}
          {onAjouterPhoto && st !== "regularise" && <label className="ml-auto underline cursor-pointer">Ajouter une photo<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onAjouterPhoto(entree, e.target.files[0])} /></label>}
        </div>
      )}
      {entree.type !== "panne" && <p className="text-sm text-slate-700 mb-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">{entree.description}</p>}
      {entree.type === "panne" && (<div className="space-y-3 mb-3">
      {entree.description && <div className="flex gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700"><MessageSquare className="w-4 h-4 text-slate-400 shrink-0 mt-px" /><span className="min-w-0 mot-entier">{entree.description}</span></div>}
      <Bloc Icone={Stethoscope} titre="Diagnostic" teinte="rose">
        <ClassementPanne valeur={v} onChange={(x) => setV((y) => ({ ...y, ...x }))} etape="maintenance" />
        <ChampI label="Gravité" Icone={Siren} teinte="rose">
          <ChoixBoutons options={Object.entries(GRAVITES)} value={v.diag_gravite} onChange={(x) => set("diag_gravite", x)} couleur="orange" colonnes={4} />
        </ChampI>
        <ChampI label="Survenue réelle (si connue)" Icone={CalendarDays} teinte="violet"><input type="datetime-local" value={v.survenue_le ? v.survenue_le.slice(0, 16) : ""} onChange={(e) => set("survenue_le", e.target.value)} className={classeChamp} /></ChampI>
      </Bloc>
      <Bloc Icone={Wrench} titre="Cause et action" teinte="orange">
        <ChampI label="Précision sur la cause" Icone={FileText} teinte="ambre"><input value={v.diag_cause} onChange={(e) => set("diag_cause", e.target.value)} className={classeChamp} /></ChampI>
        <ChampI label="Action demandée" Icone={ListChecks} teinte="sarcelle"><input value={v.diag_action} onChange={(e) => set("diag_action", e.target.value)} className={classeChamp} /></ChampI>
        <div className="space-y-2">
          <CaseConfirmation checked={!!v.immobilise} onChange={(x) => set("immobilise", x)} titre="Matériel immobilisé" detail="Le matériel ne peut pas travailler" couleur="bleu" />
          <CaseConfirmation checked={!!v.risque_hse} onChange={(x) => set("risque_hse", x)} titre="Risque HSE" detail="Danger pour les personnes ou l'environnement" couleur="bleu" />
        </div>
      </Bloc>
      </div>)}
      {onDemanderPieces && <button onClick={() => onDemanderPieces(entree)} className="w-full mb-2 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold text-sm flex items-center justify-center gap-2"><ShoppingCart className="w-4 h-4" />Demande d'achat pour cette {entree.type === "panne" ? "panne" : "intervention"}</button>}
      {entree.type === "panne" && <button disabled={envoi} onClick={async () => { setEnvoi(true); const ok = await onEnregistrer({ ...entree, ...v, diagnostic_a_completer: !diagnosticComplet(v) }); setEnvoi(false); if (ok) onClose(); }}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md flex items-center justify-center gap-2 shadow-sm">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer la fiche"}</button>}
    </Fenetre>
  );
}
