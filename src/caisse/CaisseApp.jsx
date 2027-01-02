// =============================================================
// Module Caisse : demandes de dépenses, circuit de validation, paiement, reçu.
// Règles métier : functions/shared/caisse/ (mêmes fonctions que le serveur).
// =============================================================
import { Search, CircleCheck, Banknote as IcEspeces, FileText as IcCheque, ArrowLeftRight as IcVirement } from "lucide-react";
import { useVuePersistante } from "../vuePersistante";
import { consommerLien } from "../lienEntrant";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Clock, Download, Plus, ListChecks, Settings, CircleDot, Banknote, CalendarDays,
  Check, Receipt, Camera, Loader2, WifiOff, Wallet, Bell, CheckSquare, Square, History,
  CheckCircle2, FileWarning, CreditCard, X, MapPin, Layers, Timer, Bus, RotateCcw, Truck, User, Hourglass, ChevronDown, FileText, Coins, Car, Image as ImageIcon, XCircle, Circle, LayoutGrid, ThumbsUp, SlidersHorizontal,
} from "lucide-react";
import { CadreCaisseAA, accesAbidjanaise, adresseAbidjanaise, libelleAbidjanaise } from "../caisseaa/CaisseAA";
import { EnTeteModule, EnTetePageModerne, BarreBas, ValeurAjustee, Chargement, ChargementZone } from "../habillage";
import { suivreUtilisateurs, suivreSitesAjoutes, messageErreur } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import GardeErreur from "../GardeErreur.jsx";
import { nomPalier } from "../../functions/shared/caisse/circuit.js";
import { sitesEntrainement, estDemandeEntrainement } from "../../functions/shared/caisse/entrainement.js";
import {
  formatF, formatDate, aujourdhui, moisDe, decalerMois, libelleMois, norm, typeDe, peutVoirSolde, soldeBas, peutVoirOperations,
  etapeCourante, estDemandeur, aJustificatif, ETATS, etatDe, libelleEtat, justificatifsManquants,
  groupeAffichage, actionAttendue, classerParPriorite, peutValiderDirection, titresGroupes, peutValider, peutValiderPdrEnCaisse, fournisseurManquant, infosEnAttente, peutRepondreInfos, sansRecuEnAttente,
  estDemandeMaintenance, estRepriseMaintenance, alerteAchatMaintenance, TEXTE_ALERTE_MAINTENANCE, COULEUR_ALERTE_MAINTENANCE,
  voitToutesLesDemandes, TYPES_N1, estValideurRations, TYPES_VALIDEUR_RATIONS, FILTRE_DATE_VIDE, plageDuFiltre, filtreActif, filtrerParDateEtMontant, resumeFiltre, montantPaye, resteAPayer, acomptesDe,
  droitAjoutPersonne, chauffeursDemande, libelleConcernes, payeurDirection, peutDispenserJustificatif, motifDispenseDevine,
} from "../../functions/shared/caisse/index.js";
import MonCodeCaisse from "./CodeCaisse";
import {
  suivreConfigCaisse, suivreDemandesDuMois, suivreDemandesEnAttente, suivreDemandesATraiter, suivreMigrations,
  suivreMesDemandes, suivreDemandesTypesDuMois, suivreDemandesTypesEnAttente, suivreDemandesParPlage,
  suivrePersonnel, suivreSoldes, suivreMouvements, commandeCaisse,
} from "./caisse-service";
import { delaisCircuit, dureeLisible } from "../../functions/shared/caisse/delais.js";
import { IconeType, EtiquetteEtat, EtiquetteEtatDouce, FriseCompacte, TuileEtat, couleurEtat, nomsDesRoles, classeChamp, telechargerCsv, formatDateHeure, BoutonPdf, Fenetre, Champ } from "./ui";
import { exporterListeDemandes } from "./pdf";
import NouvelleDemande from "./NouvelleDemande";
import DetailDemande from "./DetailDemande";
import Parametres from "./Parametres";
import Pneus from "./Pneus";
import Solde, { AlerteSolde } from "./Solde";
import Operations from "./Operations";
import Historique from "./Historique";
import BlocPaiement from "./BlocPaiement";
import DelaisValidation from "./DelaisValidation";
import NumerosWave from "./NumerosWave";
import RationsHorsApp from "./RationsHorsApp";
import RotationsPreparees from "./RotationsPreparees";
import RechercheCaisse from "./RechercheCaisse";
import OutilsCaisse from "./OutilsCaisse";
import FenetreValidationDirection from "./ValidationDirection";
import IconeWave from "../IconeWave";
import { aPayer, blocsParType, typePaiement, libelleType } from "../../functions/shared/caisse/bloc-paiement.js";
import { voitOngletSuperviseur, compteSuperviseur } from "../../functions/shared/caisse/superviseur.js";
import { suivreConfigOps } from "../operations/operations-service";
import { activerPushTelephone, pushActifPour } from "../push";

export default function CaisseApp({ session, onMenu, onToast }) {
  const [configBase, setConfigBase] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  // Sites d'entraînement (v376) proposés jusqu'au 11/12/2026 17 h, après les sites réels
  const config = useMemo(() => configBase && { ...configBase, sites: [...tousLesSites(sitesAjoutes), ...sitesEntrainement()] }, [configBase, sitesAjoutes]);
  const [mois, setMois] = useState(moisDe(aujourdhui()));
  const [duMois, setDuMois] = useState(null);
  const [enAttente, setEnAttente] = useState([]);
  const [aTraiter, setATraiter] = useState([]);
  const [erreurLecture, setErreurLecture] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  // Superviseurs désignés dans les Opérations : ajout de chauffeurs (04/11/2026) ; illisible → rôle SUP seulement
  const [cfgOps, setCfgOps] = useState(null);
  useEffect(() => suivreConfigOps(setCfgOps), []);
  // Accueils du 16/12/2026 : « Demande de paiement » de l'accueil général, et notification qui ouvre la demande
  const [arrivee] = useState(() => {
    let nouvelle = null;
    let ouvrir = null; // « RH aujourd'hui » (16/12/2026) : demande ouverte depuis un autre module
    try {
      nouvelle = sessionStorage.getItem("ls-caisse-nouvelle"); sessionStorage.removeItem("ls-caisse-nouvelle");
      ouvrir = sessionStorage.getItem("ls-caisse-ouvrir"); sessionStorage.removeItem("ls-caisse-ouvrir");
    } catch { /* rien */ }
    const demande = consommerLien("demande") || ouvrir;
    // Alerte des retards de validation (21/12/2026) : ouvre l'écran des délais
    const vueLien = consommerLien("vue");
    return demande ? { vue: "detail", id: demande } : nouvelle ? { vue: "nouvelle", id: null } : vueLien === "delais" ? { vue: "delais", id: null } : vueLien === "waves" ? { vue: "waves", id: null } : vueLien === "hors_app" ? { vue: "hors_app", id: null } : vueLien === "rotations" ? { vue: "rotations", id: null } : { vue: null, id: null };
  });
  const [vue, setVue] = useVuePersistante("caisse", "liste", { exclure: ["detail", "nouvelle"], impose: arrivee.vue });
  const [detailId, setDetailId] = useState(arrivee.id);
  const [modif, setModif] = useState(null);
  // Onglet « En attente » du superviseur (14/12/2026) : fiches lues par commande, gardées ici pour la fiche ouverte
  const [extra, setExtra] = useState([]);
  const [retourVue, setRetourVue] = useState("liste");
  const [filtre, setFiltre] = useState({ statut: "afaire", site: "", service: "", q: "", dm: FILTRE_DATE_VIDE });
  const [online, setOnline] = useState(navigator.onLine);

  // Habilitation à payer et code de caisse : lus dans le profil (liste des comptes)
  const profil = utilisateurs.find((x) => x.uid === session.uid);
  const utilisateur = useMemo(() => ({
    uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support,
    payeur: profil?.payeur === true, codeCaisse: profil?.codeCaisse === true,
  }), [session.uid, session.nom, session.roleCaisse, session.support, profil?.payeur, profil?.codeCaisse]);
  // Ce que la personne peut lire (point 9) : tout, ou ses demandes (+ transport et ration pour le N1)
  const tout = voitToutesLesDemandes(utilisateur);
  // Types suivis hors de ses demandes : rations, transport, frais de route, prestations et carburant pour le N1 ; rations et transport pour le valideur RH (Mme SORO, 30/11/2026)
  const typesSuivis = utilisateur.roles.includes("N1") ? TYPES_N1 : estValideurRations(utilisateur) ? TYPES_VALIDEUR_RATIONS : null;
  const estN1 = !!typesSuivis;

  // Soldes : RAF, DG, caisse (et support) — les règles Firestore refusent les autres. `solde` = compte Wave
  const voitSolde = peutVoirSolde(utilisateur);
  const voitOperations = peutVoirOperations(utilisateur);
  // Bloc de paiement (14/12/2026) : caisse habilitée à payer, RAF, Direction, support
  const voitDelais = utilisateur.support || utilisateur.roles.some((r) => ["RAF", "DG"].includes(r));
  // Numéros Wave à vérifier (v580) : RAF, caisse, Direction, support
  const voitWaves = utilisateur.support || utilisateur.roles.some((r) => ["RAF", "DG", "CAISSE"].includes(r));
  const voitBloc = utilisateur.payeur || utilisateur.support || utilisateur.roles.some((r) => ["RAF", "DG"].includes(r));
  const [soldes, setSoldes] = useState({});
  const solde = soldes.wave;
  const [mouvements, setMouvements] = useState([]);
  useEffect(() => (voitSolde ? suivreSoldes(setSoldes) : undefined), [voitSolde]);
  useEffect(() => (voitSolde ? suivreMouvements(setMouvements) : undefined), [voitSolde]);

  useEffect(() => suivreConfigCaisse(setConfigBase), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);

  // Personnes proposées dans les listes : personnel de la paie + comptes absents de cette liste
  const personnes = useMemo(() => {
    const liste = (personnel?.personnel || []).map((p) => ({ nom: p.nom, categorie: p.categorie || "AUTRES", poste: p.poste || "", site: p.site || "", ...(p.telephone ? { telephone: p.telephone } : {}) }));
    const connus = new Set(liste.map((p) => norm(p.nom)));
    utilisateurs.filter((u) => u.actif !== false && !connus.has(norm(u.nom)))
      .forEach((u) => liste.push({ nom: u.nom, categorie: u.categorie || "AUTRES", poste: u.poste || "", site: u.site || "" }));
    return liste.sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, utilisateurs]);
  const [mes, setMes] = useState(null);
  useEffect(() => {
    if (tout) return suivreDemandesEnAttente(setEnAttente, setErreurLecture);
    if (estN1) return suivreDemandesTypesEnAttente(typesSuivis, setEnAttente, setErreurLecture);
    setEnAttente([]);
    return undefined;
  }, [tout, estN1]);
  useEffect(() => (tout ? suivreDemandesATraiter(setATraiter, setErreurLecture) : setATraiter([])), [tout]);
  useEffect(() => (tout ? setMes([]) : suivreMesDemandes(session.uid, setMes, setErreurLecture)), [tout, session.uid]);
  // Demandes écrites avant la v52 : l'état (à payer, justificatif en attente…) y est recopié une seule fois,
  // par le premier compte de Direction (ou le support) qui ouvre la Caisse
  const [migrations, setMigrations] = useState(null);
  useEffect(() => suivreMigrations(setMigrations), []);
  const migrationLancee = React.useRef(false);
  useEffect(() => {
    if (!migrations || migrations.etats || migrationLancee.current || !navigator.onLine) return;
    if (session.roleCaisse !== "DG") return;
    migrationLancee.current = true;
    commandeCaisse("recalculerEtatsDemandes", {}).catch((e) => console.error("États des demandes :", e));
  }, [migrations, session.roleCaisse]);
  // Lot 3 (une seule fois) : TRAORE IBRAHIMA valideur N1, habilitations à payer des comptes Caisse
  const profilsLances = React.useRef(false);
  useEffect(() => {
    if (!migrations || profilsLances.current || !navigator.onLine) return;
    if (migrations.profils && migrations.mouvements && migrations.finale && migrations.circuitN1Rh) return;
    if (session.roleCaisse !== "DG") return;
    profilsLances.current = true;
    if (!migrations.profils) commandeCaisse("migrerProfilsCaisse", {}).catch((e) => console.error("Profils Caisse :", e));
    // Lot 4 : compte et résumé de la demande dans les anciens mouvements (opérations journalières)
    if (!migrations.mouvements) commandeCaisse("completerMouvements", {}).catch((e) => console.error("Mouvements :", e));
    // v67 : validation finale de M. ou Mme SOULAMA ajoutée aux demandes déjà en circuit
    if (!migrations.finale) commandeCaisse("migrerValidationFinale", {}).catch((e) => console.error("Validation finale :", e));
    // v371 : rectification de la Direction (30/11/2026) : N1 valideur n° 1, Mme SORO n° 2 (rations, transport)
    if (!migrations.circuitN1Rh) commandeCaisse("ajusterCircuitsN1Rh", {}).catch((e) => console.error("Circuit N1 / RH :", e));
  }, [migrations, session.roleCaisse]);
  useEffect(() => {
    setDuMois(null);
    if (tout) return suivreDemandesDuMois(mois, setDuMois, setErreurLecture);
    if (estN1) return suivreDemandesTypesDuMois(typesSuivis, mois, setDuMois, setErreurLecture);
    setDuMois([]);
    return undefined;
  }, [mois, tout, estN1]);
  // Demandes du mois visibles : celles de la requête, plus ses propres demandes de ce mois
  const duMoisVu = useMemo(() => {
    if (tout) return duMois;
    if (duMois === null || mes === null) return null;
    const m = new Map();
    duMois.forEach((d) => m.set(d.id, d));
    mes.filter((d) => d.mois === mois).forEach((d) => m.set(d.id, d));
    return [...m.values()];
  }, [tout, duMois, mes, mois]);
  useEffect(() => {
    const maj = () => setOnline(navigator.onLine);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  // Toutes les demandes chargées (mois affiché + en attente, à payer, à justifier de tous les mois)
  // Filtre de dates (jour, période, mois) : demandes de la plage, quel que soit le mois affiché.
  // Demandeurs et coursiers ont déjà toutes leurs demandes (`mes`).
  const plage = plageDuFiltre(filtre.dm);
  const [dansPlage, setDansPlage] = useState([]);
  useEffect(() => {
    setDansPlage([]);
    if (!plage || (!tout && !estN1)) return undefined;
    return suivreDemandesParPlage(plage, filtre.dm.champ, tout ? null : typesSuivis, setDansPlage, setErreurLecture);
  }, [plage?.de, plage?.a, filtre.dm.champ, tout, estN1]);

  const toutes = useMemo(() => {
    const m = new Map();
    dansPlage.forEach((d) => m.set(d.id, d));
    aTraiter.forEach((d) => m.set(d.id, d));
    enAttente.forEach((d) => m.set(d.id, d));
    (mes || []).forEach((d) => m.set(d.id, d));
    (duMoisVu || []).forEach((d) => m.set(d.id, d));
    extra.forEach((d) => { if (!m.has(d.id)) m.set(d.id, d); });
    return [...m.values()];
  }, [duMoisVu, enAttente, aTraiter, mes, dansPlage, extra]);

  const ouvrir = (id) => { setRetourVue("liste"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); };
  const ongletSuperviseur = !tout && voitOngletSuperviseur({ uid: session.uid }, cfgOps);
  const ouvrirSuperviseur = async (id) => {
    try {
      const r = await commandeCaisse("demandeSuperviseur", { id });
      setExtra((x) => [r.demande, ...x.filter((d) => d.id !== id)]);
      setRetourVue("superviseur"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0);
    } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  const aller = (v) => { setVue(v); if (v !== "nouvelle") setModif(null); window.scrollTo(0, 0); };
  // v647 : bloc ouvert sur un type de paiement (Wave, chèque…)
  const [typeBloc, setTypeBloc] = useState("wave");
  const ouvrirBloc = (t = "wave") => { setTypeBloc(t); aller("bloc"); };

  if (!config) {
    return <Chargement />;
  }

  const estDG = utilisateur.roles.includes("DG");
  const nbAPayer = voitBloc ? toutes.filter(aPayer).length : 0;
  const contexte = { config, utilisateur, utilisateurs, personnes, toutes, onToast };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <EnTeteModule module="CAISSE" session={session} onMenu={onMenu} surRecherche={() => aller("recherche")} texteRecherche="Rechercher une demande (nom, n°, Wave, camion…)">
        {voitSolde && solde !== undefined && (
          <button onClick={() => aller("solde")} title="Solde Wave de la caisse"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-black border shrink-0 ${
              solde && soldeBas(solde.montant, config.seuilSolde) ? "bg-gradient-to-r from-red-600 to-red-500 border-red-300 text-white" : "bg-white/5 hover:bg-white/10 border-white/25 text-ls-orange-200"}`}>
            <Wallet className="w-4 h-4" />{solde && <span className="hidden min-[440px]:inline whitespace-nowrap">{formatF(solde.montant)}</span>}
          </button>
        )}
        {!online && (
          <span title="Hors connexion" className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-ls-orange-600/40 border border-ls-orange-300/40 text-ls-orange-100 text-xs font-bold shrink-0">
            <WifiOff className="w-3.5 h-3.5" /><span className="hidden sm:inline">Hors ligne</span>
          </span>
        )}
      </EnTeteModule>

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {voitSolde && vue !== "solde" && <AlerteSolde solde={solde} seuil={config.seuilSolde} onOuvrir={() => aller("solde")} />}
        {erreurLecture && (
          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">
            Lecture des demandes impossible ({erreurLecture.code || "erreur"}). Vérifiez votre connexion ou demandez à la Direction de vérifier votre rôle Caisse.
          </div>
        )}
        {vue === "liste" && <EnTetePageModerne Icone={ListChecks} titre="Demandes de dépenses" sousTitre={sousTitreCaisse(utilisateur)} decor={<IllustrationPortefeuille />} />}
        {vue === "rotations" && (
          <RotationsPreparees config={config} personnes={personnes} toutes={toutes} utilisateur={utilisateur} onToast={onToast} onRetour={() => aller("liste")}
            onOuvrirDemande={(id) => { setRetourVue("rotations"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); }} />
        )}
        {vue === "hors_app" && voitWaves && config && (
          <RationsHorsApp sites={config.sites} onToast={onToast} onRetour={() => aller("liste")} />
        )}
        {vue === "waves" && voitWaves && (
          <NumerosWave onToast={onToast} personnes={personnes} peutDebloquer={utilisateur.support || utilisateur.roles.some((r) => ["RAF", "DG"].includes(r))} onOuvrir={(id) => { setRetourVue("waves"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); }} onRetour={() => aller("liste")} />
        )}
        {vue === "delais" && voitDelais && (
          <DelaisValidation onOuvrir={(id) => { setRetourVue("delais"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); }} onRetour={() => aller("liste")} />
        )}
        {vue === "bloc" && voitBloc && (
          <BlocPaiement toutes={toutes} utilisateur={utilisateur} personnelWave={personnel?.personnel || null} typeDepart={typeBloc} onOuvrir={(id) => { setRetourVue("bloc"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); }} onRetour={() => aller("liste")} onToast={onToast} />
        )}
        {vue === "historique" && voitToutesLesDemandes(utilisateur) && (
          <Historique utilisateur={utilisateur} onOuvrir={ouvrir} onRetour={() => aller("liste")} onToast={onToast} />
        )}
        {vue === "recherche" && (
          <RechercheCaisse tout={tout} toutes={toutes} onOuvrir={(id) => { setRetourVue("recherche"); setDetailId(id); setVue("detail"); window.scrollTo(0, 0); }}
            Carte={({ d, onOuvrir }) => <CarteDemande d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />} />
        )}
        {vue === "outils" && (
          <OutilsCaisse haut={["OPS", "RAF", "DG"].includes(session.roleCaisse) ? <ProposerNotifications session={session} onToast={onToast} /> : null}
            rubriques={[
              { titre: "PAYER", outils: [
                voitBloc && { id: "bloc", titre: "Bloc de paiement", sous: nbAPayer ? `${nbAPayer} à payer` : "Rien à payer", Icone: Layers, teinte: "bg-emerald-50 text-emerald-700", badge: nbAPayer, onClick: () => aller("bloc") },
                voitWaves && { id: "waves", titre: "Numéros Wave", sous: "À vérifier", Icone: IconeWave, teinte: "bg-sky-50 text-sky-700", onClick: () => aller("waves") },
                voitWaves && { id: "hors_app", titre: "Rations hors appli", sous: "Payées par Wave direct", Icone: CircleCheck, teinte: "bg-emerald-50 text-emerald-700", onClick: () => aller("hors_app") },
                accesAbidjanaise(session) && { id: "aa", titre: libelleAbidjanaise(session), sous: "L'Abidjanaise", Icone: Wallet, teinte: "bg-violet-50 text-violet-700", onClick: () => aller("aa") },
              ] },
              { titre: "SUIVRE", outils: [
                voitDelais && { id: "delais", titre: "Délais de validation", sous: "Qui garde les demandes", Icone: Timer, teinte: "bg-amber-50 text-amber-700", onClick: () => aller("delais") },
                voitToutesLesDemandes(utilisateur) && { id: "historique", titre: "Historique des achats", sous: "Pièces · Fournisseurs", Icone: History, onClick: () => aller("historique") },
                (utilisateur.support || utilisateur.roles.length > 0) && { id: "rotations", titre: "Rotations à l'avance", sous: "Transport préparé", Icone: Bus, teinte: "bg-indigo-50 text-indigo-700", onClick: () => aller("rotations") },
                voitOperations && { id: "operations", titre: "Opérations journalières", sous: "Entrées · sorties", Icone: CalendarDays, onClick: () => aller("operations") },
                voitSolde && { id: "solde", titre: "Soldes", sous: solde ? formatF(solde.montant) : "Wave · espèces", Icone: Wallet, teinte: "bg-ls-orange-50 text-ls-orange-600", onClick: () => aller("solde") },
              ] },
              { titre: "RÉGLAGES", outils: [
                { id: "pneus", titre: "Pneus", sous: "Stock et lots", Icone: CircleDot, onClick: () => aller("pneus") },
                { id: "param", titre: "Paramètres", sous: estDG || session.support ? "Natures, circuits, personnel" : "Consultation · mon code", Icone: Settings, teinte: "bg-slate-100 text-slate-700", onClick: () => aller("param") },
              ] },
            ]} />
        )}
        {vue === "liste" && (
          <ListeDemandes {...contexte} mois={mois} setMois={setMois} duMois={duMoisVu} filtre={filtre} setFiltre={setFiltre}
            onOuvrir={ouvrir} onNouvelle={() => aller("nouvelle")} onBloc={voitBloc ? ouvrirBloc : null} />
        )}
        {/* Module HSE (SAF, 04/11/2026) : le profil HSE crée ses demandes dans le module HSE, nulle part ailleurs */}
        {vue === "nouvelle" && session.roleCaisse === "HSE" && !modif && (
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-1">
            <b className="block text-base">Vos demandes se font dans le module HSE</b>
            <p>Revenez au portail (menu de votre compte) et ouvrez la tuile « HSE » : la demande arrivera ici, dans la Caisse, au service HSE.</p>
          </div>
        )}
        {vue === "nouvelle" && !(session.roleCaisse === "HSE" && !modif) && (
          <NouvelleDemande {...contexte} key={modif?.id || "nouvelle"} modif={modif} online={online} serviceImpose={session.roleCaisse === "HSE" ? "HSE" : undefined}
            onAnnuler={() => (modif ? ouvrir(modif.id) : aller("liste"))}
            onEnvoyee={(id) => { setModif(null); ouvrir(id); }} />
        )}
        {vue === "detail" && detailId && (
          <GardeErreur key={detailId} onRetour={() => aller(retourVue)} libelleRetour="Retour aux demandes">
          <DetailDemande {...contexte} id={detailId} online={online} soldeWave={solde?.montant} personnelWave={personnel?.personnel || null}
            onRetour={() => aller(retourVue)} libelleRetour={retourVue === "superviseur" ? "En attente" : retourVue === "bloc" ? "Bloc de paiement" : retourVue === "delais" ? "Délais de validation" : retourVue === "waves" ? "Numéros Wave à vérifier" : retourVue === "rotations" ? "Rotations à l'avance" : retourVue === "recherche" ? "Recherche" : "Demandes"}
            onModifier={(d) => { setModif(d); setVue("nouvelle"); window.scrollTo(0, 0); }} />
          </GardeErreur>
        )}
        {vue === "solde" && voitSolde && (
          <Solde soldes={soldes} mouvements={mouvements} config={config} utilisateur={utilisateur} onToast={onToast} onRetour={() => aller("liste")}
            onOuvrirDemande={ouvrir} onOperations={voitOperations ? () => aller("operations") : null} />
        )}
        {vue === "operations" && voitOperations && (
          <Operations config={config} utilisateur={utilisateur} personnes={personnes} toutes={toutes} onOuvrirDemande={ouvrir} onRetour={() => aller("liste")} onToast={onToast} />
        )}
        {vue === "superviseur" && ongletSuperviseur && (
          <EnAttenteSuperviseur {...contexte} onOuvrir={ouvrirSuperviseur} />
        )}
        {vue === "pneus" && <Pneus {...contexte} />}
        {/* Caisse AA (14/12/2026) : la caisse de L'Abidjanaise, pour ses validations, sans quitter l'appli LS */}
        {vue === "aa" && accesAbidjanaise(session) && (<>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-black text-[#0B1E45]">{libelleAbidjanaise(session) === "Abidjanaise" ? "Chèques de L'Abidjanaise" : "Caisse de L'Abidjanaise"}</h2>
            <a href={adresseAbidjanaise(session)} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-ls-blue-700 underline">Nouvelle fenêtre</a>
          </div>
          <CadreCaisseAA src={adresseAbidjanaise(session)} className="h-[calc(100dvh-230px)] min-h-[420px] rounded-2xl border border-slate-200 shadow-sm overflow-hidden" />
        </>)}
        {vue === "param" && (utilisateur.payeur || payeurDirection(utilisateur)) && <MonCodeCaisse utilisateur={utilisateur} onToast={onToast} />}
        {vue === "param" && <Parametres {...contexte} personnel={personnel} sitesAjoutes={sitesAjoutes} lectureSeule={!estDG && !session.support} ajoutPersonne={droitAjoutPersonne({ ...utilisateur, support: session.support }, cfgOps)} />}
      </main>

      <BarreBas items={[
        { id: "liste", Icone: ListChecks, libelle: "Demandes", actif: (vue === "liste" && !(voitBloc && filtre.statut === "a_payer")) || vue === "recherche" || (vue === "detail" && !["superviseur", "bloc", "delais", "waves", "rotations"].includes(retourVue)), onClick: () => { setFiltre((f) => (f.statut === "a_payer" ? { ...f, statut: "afaire" } : f)); aller("liste"); } },
        ...(voitBloc ? [{ id: "apayer", Icone: CreditCard, libelle: "À payer", badge: nbAPayer || undefined, actif: vue === "liste" && filtre.statut === "a_payer", onClick: () => { setFiltre((f) => ({ ...f, statut: "a_payer" })); aller("liste"); } }] : []),
        { id: "nouvelle", Icone: Plus, libelle: "Nouvelle", actif: vue === "nouvelle", central: true, onClick: () => { setModif(null); aller("nouvelle"); } },
        ...(ongletSuperviseur ? [{ id: "superviseur", Icone: Hourglass, libelle: "En attente", actif: vue === "superviseur" || (vue === "detail" && retourVue === "superviseur"), onClick: () => aller("superviseur") }] : []),
        ...(voitSolde ? [{ id: "solde", Icone: Wallet, libelle: "Soldes", actif: vue === "solde" || vue === "operations", onClick: () => aller("solde") }] : []),
        { id: "outils", Icone: LayoutGrid, libelle: "Outils", actif: ["outils", "bloc", "delais", "waves", "hors_app", "rotations", "historique", "pneus", "param", "aa"].includes(vue) || (vue === "detail" && ["bloc", "delais", "waves", "rotations"].includes(retourVue)), onClick: () => aller("outils") },
      ]} />
    </div>
  );
}

/**
 * Onglet « En attente » du superviseur (Mme SOULAMA, 14/12/2026) : demandes de paiement de ses sites en attente
 * d'approbation, validées à payer, ou rejetées depuis moins de 14 jours ; lecture seule, pour s'assurer qu'elles avancent.
 */
function EnAttenteSuperviseur({ config, utilisateurs, onOuvrir, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [filtre, setFiltre] = useState("attente");
  const [site, setSite] = useState("");
  const [q, setQ] = useState("");
  const charger = () => { setDonnees(null); commandeCaisse("demandesSuperviseur", {}).then(setDonnees).catch((e) => { onToast?.(messageErreur(e), "err"); setDonnees({ demandes: [], sites: [] }); }); };
  useEffect(() => { charger(); }, []);
  const demandes = donnees?.demandes || [];
  const c = compteSuperviseur(demandes);
  const sites = useMemo(() => [...new Set(demandes.flatMap((d) => (d.sites?.length ? d.sites : String(d.site || "").split(",").map((x) => x.trim()))).filter(Boolean))].sort(), [demandes]);
  const liste = demandes
    .filter((d) => (filtre === "a_payer" ? ["a_payer", "paiement_partiel"].includes(etatDe(d)) : etatDe(d) === filtre))
    .filter((d) => !site || (d.sites?.length ? d.sites : String(d.site || "").split(",").map((x) => x.trim())).includes(site))
    .filter((d) => !q || norm(`${d.num} ${d.objet} ${d.benef} ${d.site} ${d.camion} ${chauffeursDemande(d).join(" ")}`).includes(norm(q)));
  return (
    <div className="space-y-3">
      <EnTetePageModerne Icone={Hourglass} titre="Demandes en attente" decor={<IllustrationPortefeuille />}
        sousTitre={donnees?.sites === null ? "Demandes de paiement de tous les sites" : `Demandes de paiement de vos sites${donnees?.sites?.length ? ` : ${donnees.sites.join(", ")}` : ""}, et les vôtres`} />
      <p className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-xs text-ls-blue-900">
        Consultation seulement : vérifiez que chaque demande avance (étape en cours, valideur attendu, paiement). Une demande rejetée reste visible 14 jours.
      </p>
      {!donnees ? <ChargementZone texte="Chargement des demandes…" /> : (<>
        <div className="grid grid-cols-2 gap-2">
          <TuileEtat Icone={Hourglass} label="À valider" nombre={c.attente} montant={formatF(c.montantAttente)} couleur={ETATS.attente.couleur} choisie={filtre === "attente"} onClick={() => setFiltre("attente")} />
          <TuileEtat Icone={Banknote} label="Validées, à payer" nombre={c.a_payer} montant={formatF(c.montantAPayer)} couleur={ETATS.a_payer.couleur} choisie={filtre === "a_payer"} onClick={() => setFiltre("a_payer")} />
          <TuileEtat Icone={XCircle} label="Rejetées (14 jours)" nombre={c.refuse} couleur={ETATS.refuse.couleur} choisie={filtre === "refuse"} onClick={() => setFiltre("refuse")} large />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site">
            <option value="">Tous mes sites</option>
            {sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N°, objet, bénéficiaire, camion…" className={`${classeChamp} pl-9`} />
          </div>
        </div>
        <div className="flex justify-end"><button onClick={charger} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#0B1E45] bg-white border-2 border-slate-200"><RotateCcw className="w-3.5 h-3.5" />Actualiser</button></div>
        {!liste.length ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Hourglass className="w-4 h-4" />Aucune demande ici.</div>
        ) : (
          <div className="space-y-2.5">{liste.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}</div>
        )}
      </>)}
    </div>
  );
}

/** Portefeuille et pièces (maquette de David du 22/11/2026), à la place du camion sur la page des demandes */
function IllustrationPortefeuille() {
  return (
    <svg viewBox="0 0 120 90" className="w-14 h-auto drop-shadow-md" aria-hidden>
      <defs>
        <linearGradient id="pf-bleu" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2E78D0" /><stop offset="1" stopColor="#123A7A" /></linearGradient>
        <linearGradient id="pf-or" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD45C" /><stop offset="1" stopColor="#E59A12" /></linearGradient>
      </defs>
      <rect x="22" y="8" width="58" height="30" rx="4" fill="#F4B63C" transform="rotate(-8 50 22)" />
      <rect x="28" y="10" width="58" height="30" rx="4" fill="#3B82F6" transform="rotate(-3 56 25)" />
      <rect x="10" y="20" width="80" height="58" rx="10" fill="url(#pf-bleu)" />
      <rect x="10" y="20" width="80" height="12" rx="6" fill="#ffffff" opacity="0.12" />
      <rect x="66" y="40" width="28" height="20" rx="6" fill="#123A7A" />
      <circle cx="75" cy="50" r="3.5" fill="#E97A28" />
      {[0, 1, 2, 3].map((i) => <ellipse key={`a${i}`} cx="96" cy={80 - i * 6} rx="14" ry="5" fill="url(#pf-or)" stroke="#C47F0E" strokeWidth="0.8" />)}
      {[0, 1, 2].map((i) => <ellipse key={`b${i}`} cx="76" cy={84 - i * 6} rx="12" ry="4.5" fill="url(#pf-or)" stroke="#C47F0E" strokeWidth="0.8" />)}
    </svg>
  );
}

/** Tuile d'état de la liste (maquette du 22/11/2026) : pastille, nombre, montant, flèche, vague de la couleur de l'état */
/**
 * Tuile d'état : dégradé du blanc vers la couleur de l'état, plus soutenu qu'en v329 (demande de David du 22/11/2026) ;
 * jamais de couleur assombrie vers le noir (le jaune et l orange tournaient au marron, refusé).
 * Dégradé mesuré en pixels depuis le coin bas droit (v337) : mêmes nuances sur téléphone et ordinateur, quelle que soit la largeur.
 */
const ICONES_GROUPES = { 1: Clock, 2: User, 3: Truck, 4: Hourglass, 5: ListChecks };

/** Sous-titre de la liste selon la personne connectée (« parlant », demande de David du 13/11/2026) */
function sousTitreCaisse(u) {
  const r = u.roles || [];
  if (r.includes("DG")) return "Valider les dépenses, suivre les paiements et les justificatifs";
  if (r.includes("RAF")) return u.payeur ? "Valider, payer et suivre les justificatifs" : "Valider les dépenses et suivre les justificatifs";
  if (r.includes("CAISSE")) return "Payer les demandes validées, joindre les reçus";
  if (r.includes("N1")) return "Rations, transport et frais de route à valider";
  if (u.support) return "Toutes les demandes : validation, paiement et justificatifs";
  return "Vos demandes, où elles en sont et les pièces à joindre";
}

/** Valideurs (rations, transport du personnel) : recevoir sur ce téléphone les demandes qui arrivent chez eux */
function ProposerNotifications({ session, onToast }) {
  const cle = `ls-caisse-notif-masquee-${session.uid}`;
  const [masque, setMasque] = useState(() => { try { return pushActifPour(session.uid) || !!localStorage.getItem(cle); } catch { return true; } });
  const [enCours, setEnCours] = useState(false);
  if (masque || typeof Notification === "undefined") return null;
  const fermer = () => { try { localStorage.setItem(cle, "1"); } catch { /* stockage indisponible */ } setMasque(true); };
  const activer = async () => {
    setEnCours(true);
    try {
      await activerPushTelephone({ uid: session.uid, nom: session.nom, sujets: ["caisse"] });
      onToast("✅ Notifications activées : vous serez prévenu des demandes à valider");
      setMasque(true);
    } catch (e) {
      onToast("❌ " + (e?.message || "Activation impossible"), "err");
    } finally { setEnCours(false); }
  };
  return (
    <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 flex items-start gap-3">
      <Bell className="w-5 h-5 text-ls-blue-700 shrink-0 mt-0.5" />
      <div className="flex-1 space-y-2">
        <p className="text-sm text-ls-blue-900"><b>Être prévenu sur ce téléphone</b> quand une demande de ration ou de transport attend votre validation.</p>
        <div className="flex gap-2">
          <button onClick={activer} disabled={enCours} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {enCours ? "Activation…" : "Activer les notifications"}
          </button>
          <button onClick={fermer} className="px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600">Plus tard</button>
        </div>
      </div>
    </div>
  );
}

/** Confirmation de la validation groupée : liste, total, note facultative ; résultat demande par demande */
function ValidationGroupee({ demandes, onClose, onFini, onToast }) {
  const [note, setNote] = useState("");
  const [enCours, setEnCours] = useState(false);
  const total = demandes.reduce((s, d) => s + (d.total || 0), 0);
  const valider = async () => {
    setEnCours(true);
    try {
      // Demandes d'achat de la Maintenance (RAF, Direction) : visa envoyé à la Maintenance, une par une
      const pdr = demandes.filter((d) => d.origine?.pdr && d.circuit?.[d.etape]?.maintenance);
      const autres = demandes.filter((d) => !pdr.includes(d));
      const r = autres.length ? await commandeCaisse("validerDemandesGroupe", { ids: autres.map((d) => d.id), note }) : { validees: [], erreurs: [] };
      for (const d of pdr) {
        try { await commandeCaisse("deciderDemandePieces", { id: d.origine.pdr, decision: "valider", note }); r.validees.push(d.id); }
        catch (e) { r.erreurs.push({ id: d.id, message: messageErreur(e) }); }
      }
      const num = (id) => demandes.find((d) => d.id === id)?.num || id;
      if (r.erreurs?.length) {
        onToast(`✅ ${r.validees.length} validée(s) · ❌ ${r.erreurs.length} non validée(s) : ${r.erreurs.map((e) => `${num(e.id)} (${e.message})`).join(" ; ")}`, "err");
      } else {
        onToast(`✅ ${r.validees.length} demande${r.validees.length > 1 ? "s" : ""} validée${r.validees.length > 1 ? "s" : ""}`);
      }
      onFini();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
      setEnCours(false);
    }
  };
  return (
    <Fenetre titre={`Valider ${demandes.length} demande${demandes.length > 1 ? "s" : ""}`} onClose={onClose}>
      <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-sm">
        {demandes.map((d) => (
          <li key={d.id} className="py-1.5 flex justify-between gap-2">
            <span className="min-w-0 truncate"><span className="font-mono text-xs text-slate-500">{d.num}</span> {d.objet}</span>
            <b className="whitespace-nowrap">{formatF(d.total)}</b>
          </li>
        ))}
      </ul>
      <div className="flex justify-between text-sm font-black text-slate-900 border-t-2 border-slate-200 pt-2"><span>Total</span><span>{formatF(total)}</span></div>
      <Champ label="Note (facultatif, ajoutée à chaque demande)">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} />
      </Champ>
      <p className="text-xs text-slate-500">Chaque demande est validée séparément, avec les mêmes contrôles qu’une à une. Pour refuser, ouvrez la demande (motif obligatoire).</p>
      <button onClick={valider} disabled={enCours}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2">
        {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {enCours ? "Validation en cours…" : `Valider les ${demandes.length} demandes`}
      </button>
    </Fenetre>
  );
}

/** Dispense en groupe : chaque demande garde son motif deviné (Ration, Transport, Ration et transport) ; décocher possible */
function DispenseGroupee({ demandes, onClose, onFini, onToast }) {
  const [exclues, setExclues] = useState([]);
  const [enCours, setEnCours] = useState(false);
  const choisies = demandes.filter((d) => !exclues.includes(d.id));
  const basculer = (id) => setExclues((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const regler = async () => {
    setEnCours(true);
    try {
      const faites = [], erreurs = [];
      for (let i = 0; i < choisies.length; i += 100) {
        const r = await commandeCaisse("dispenserJustificatifsGroupe", { ids: choisies.slice(i, i + 100).map((d) => d.id) });
        faites.push(...(r.faites || [])); erreurs.push(...(r.erreurs || []));
      }
      const num = (id) => demandes.find((d) => d.id === id)?.num || id;
      if (erreurs.length) onToast(`✅ ${faites.length} réglée(s) · ❌ ${erreurs.length} non réglée(s) : ${erreurs.map((e) => `${num(e.id)} (${e.message})`).join(" ; ")}`, "err");
      else onToast(`✅ ${faites.length} demande${faites.length > 1 ? "s" : ""} : plus aucun justificatif demandé`);
      onFini();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
      setEnCours(false);
    }
  };
  return (
    <Fenetre titre="Pas de justificatif : régler en groupe" Icone={CheckCircle2} onClose={onClose}>
      <p className="text-xs text-slate-600">Décochez une demande qui n’est pas vraiment une ration ou un transport : elle gardera son justificatif.</p>
      <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-sm">
        {demandes.map((d) => { const ok = !exclues.includes(d.id); return (
          <li key={d.id}>
            <button onClick={() => basculer(d.id)} className="w-full py-2 flex items-start gap-2 text-left">
              {ok ? <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" /> : <Square className="w-5 h-5 text-slate-400 shrink-0" />}
              <span className="flex-1 min-w-0">
                <span className="block mot-entier"><span className="font-mono text-xs text-slate-500">{d.num}</span> {d.objet}</span>
                <span className="block text-[11px] text-slate-500">{d.typeNom} · {d.site || "—"} · <b className="text-emerald-700">{motifDispenseDevine(d)}</b></span>
              </span>
              <b className="whitespace-nowrap">{formatF(d.total)}</b>
            </button>
          </li>
        ); })}
      </ul>
      <p className="text-xs text-slate-500">Chaque demande passe en « Payée – justifiée » (ou n’aura pas de justificatif après son paiement). Votre nom est gardé dans son historique.</p>
      <button onClick={regler} disabled={enCours || !choisies.length}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2">
        {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {enCours ? "En cours…" : `Régler les ${choisies.length} demande${choisies.length > 1 ? "s" : ""}`}
      </button>
    </Fenetre>
  );
}

/** Carte d'une demande dans les listes : bordure et étiquette à la couleur de l'état */
/** Nom court d'une étape du circuit (tuiles de la carte) */
function nomEtapeCircuit(x, utilisateurs) {
  if (x.finale) return "Direction";
  if (x.maintenance) return "Resp. maintenance";
  if (x.nom) return x.nom;
  if (x.niveau && x.niveau !== "N1") return x.niveau;
  return nomsDesRoles(x, utilisateurs);
}
function etapesDeLaCarte(d, utilisateurs) {
  return (d.circuit || []).map((x, i) => {
    const ici = i === d.etape;
    const etat = x.fait ? "fait" : ici && d.statut === "attente" ? "encours" : ici && d.statut === "refuse" ? "refuse" : "attente";
    return { titre: `N${i + 1} – ${nomEtapeCircuit(x, utilisateurs)}`, sous: { fait: "Validée", encours: "Validation en cours", refuse: "Rejetée", attente: "En attente" }[etat], etat };
  });
}

/** Délai de l'étape en cours (21/12/2026) : « 1 j 4 h », rouge au-delà de 24 h ; le paiement aussi */
function attenteCarte(d) {
  if (d.statut !== "attente" && !(d.statut === "valide" && !d.paiement)) return null;
  const { etapes, paiement } = delaisCircuit(d, Date.now());
  const e = etapes.find((x) => x.etat === "encours");
  if (e && e.ms != null && !d.infos?.attente) return { texte: dureeLisible(e.ms), retard: e.retard };
  if (paiement?.enCours) return { texte: `${dureeLisible(paiement.ms)} (paiement)`, retard: paiement.retard };
  return null;
}

/** Carte d'une demande : taille d'origine, icônes de la maquette de David (v380) */
// v647 : type de paiement bien visible (Wave, chèque, espèces, virement), même couleur que dans le bloc de paiement
const STYLE_TYPE_PAIE = {
  wave: { Icone: IconeWave, classe: "bg-sky-100 text-sky-800 border-sky-300", fond: "from-sky-500 to-sky-400" },
  cheque: { Icone: IcCheque, classe: "bg-purple-100 text-purple-800 border-purple-300", fond: "from-purple-700 to-purple-500" },
  especes: { Icone: IcEspeces, classe: "bg-emerald-100 text-emerald-800 border-emerald-300", fond: "from-emerald-600 to-emerald-500" },
  virement: { Icone: IcVirement, classe: "bg-ls-blue-50 text-ls-blue-800 border-ls-blue-200", fond: "from-ls-blue-700 to-ls-blue-500" },
};
function BadgeTypePaiement({ mode }) {
  const t = typePaiement(mode);
  const st = STYLE_TYPE_PAIE[t] || { Icone: Coins, classe: "bg-slate-100 text-slate-700 border-slate-200" };
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap ${st.classe}`}><st.Icone className="w-3.5 h-3.5" />{libelleType(t, mode)}</span>;
}
/** Onglet « À payer » : Wave et chèque en deux cartes séparées (bloc de paiement), puis un filtre par type */
function ParTypePaiement({ toutes, typePaie, onType, onBloc }) {
  const types = blocsParType(toutes || []);
  const de = (t) => types.find((x) => x.type === t) || { demandes: [], total: 0 };
  const principaux = ["wave", "cheque"];
  return (
    <section className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {principaux.map((t) => {
          const b = de(t); const st = STYLE_TYPE_PAIE[t];
          return (
            <div key={t} className={`rounded-3xl p-3 text-white bg-gradient-to-br ${st.fond} shadow-sm space-y-2`}>
              <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-2xl bg-white/25 flex items-center justify-center shrink-0"><st.Icone className="w-5 h-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black">{t === "wave" ? "Paiements Wave" : "Paiements par chèque"}</span>
                  <span className="block text-xs text-white/90">{b.demandes.length} demande(s) entièrement validée(s)</span>
                </span>
                <span className="font-chiffres text-base font-black whitespace-nowrap">{formatF(b.total)}</span>
              </div>
              <p className="text-[11px] text-white/90">{t === "wave" ? "Aucun paiement Wave sans numéro confirmé par la personne." : "Numéro du chèque noté au paiement ; le chèque est repris dans le Financier."}</p>
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={() => onType(typePaie === t ? "" : t)} className={`py-2 rounded-xl text-xs font-black ${typePaie === t ? "bg-white text-slate-900" : "bg-white/20"}`}>{typePaie === t ? "Voir tout" : "Voir la liste"}</button>
                {onBloc && <button onClick={() => onBloc(t)} disabled={!b.demandes.length} className="py-2 rounded-xl bg-white/20 text-xs font-black disabled:opacity-50 inline-flex items-center justify-center gap-1"><Layers className="w-3.5 h-3.5" />{t === "wave" ? "Bloc Wave" : "Bloc chèques"}</button>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[{ type: "", libelle: "Tous" }, ...types.map((x) => ({ type: x.type, libelle: x.libelle, n: x.demandes.length }))].map((o) => (
          <button key={o.type || "tous"} onClick={() => onType(o.type)}
            className={`px-3 py-1.5 rounded-full text-xs font-black border ${typePaie === o.type ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-transparent" : "bg-white text-slate-700 border-slate-200"}`}>
            {o.libelle}{o.n != null ? ` (${o.n})` : ""}
          </button>
        ))}
      </div>
    </section>
  );
}

function CarteDemande({ d, config, utilisateurs, onOuvrir }) {
  const t = typeDe(d.type, config);
  const manque = justificatifsManquants(d);
  const etapes = d.statut === "annule" ? [] : etapesDeLaCarte(d, utilisateurs);
  const concernes = chauffeursDemande(d);
  const nbPhotos = d.photos?.length || 0;
  return (
    <button onClick={() => onOuvrir(d.id)} style={{ borderLeftColor: couleurEtat(d) }}
      className="w-full text-left bg-white rounded-2xl border border-slate-200 border-l-[6px] shadow-sm overflow-hidden hover:shadow-md transition-shadow">
      {alerteAchatMaintenance(d) && (
        <div className="px-3 py-1 text-[11px] font-black text-white" style={{ backgroundColor: COULEUR_ALERTE_MAINTENANCE }}>{TEXTE_ALERTE_MAINTENANCE}</div>
      )}
      <div className="p-3 flex gap-3">
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-ls-blue-50 to-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0">
        <IconeType nom={t.icon} />
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono"><FileText className="w-3 h-3" />{d.num}</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap"><CalendarDays className="w-3 h-3" />{formatDate(d.date)}</span>
          <span className="truncate">{d.typeNom || t.nom}</span>
        </div>
        <div className="font-bold text-slate-900 text-sm leading-snug">{d.objet}</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
          {d.site && <span className="inline-flex items-center gap-1 min-w-0"><MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" /><span className="mot-entier">{d.site}</span></span>}
          {d.benef && <span className="inline-flex items-center gap-1 min-w-0"><User className="w-3.5 h-3.5 text-slate-400 shrink-0" /><span className="mot-entier">{d.benef}</span></span>}
          {d.camion && <span className="inline-flex items-center gap-1 min-w-0"><Car className="w-3.5 h-3.5 text-slate-400 shrink-0" /><span className="mot-entier">{d.camion}</span></span>}
        </div>
        {concernes.length > 0 && <div className="text-xs text-slate-700 truncate">{/^hse\b/i.test(String(d.service || "").trim()) ? "👤" : "🚚"} {libelleConcernes(d, concernes.length)} : <b>{concernes.join(", ")}</b></div>}
        <EtiquetteEtatDouce d={d} plein />
        {d.statut === "refuse" && d.refus && <div className="text-xs text-slate-700">Motif du rejet : {d.refus.motif}</div>}
        {infosEnAttente(d) && <div className="text-xs font-bold text-purple-800">❓ Informations demandées : {d.infos.echanges[d.infos.echanges.length - 1]?.texte}</div>}
        {acomptesDe(d).length > 0 && !d.paiement && <div className="text-xs font-bold" style={{ color: "#8E2BC4" }}>Payé {formatF(montantPaye(d))} · reste {formatF(resteAPayer(d))} ({acomptesDe(d).length} acompte{acomptesDe(d).length > 1 ? "s" : ""})</div>}
        {manque.length > 0 && <div className="text-xs font-bold" style={{ color: "#B35A1A" }}>À joindre : {manque.join(" et ")}</div>}
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
          {estRepriseMaintenance(d) && <span className="font-bold text-purple-700">Saisie Maintenance · {d.origine.maintenancier}</span>}
          {estDemandeEntrainement(d) && <span className="font-bold text-amber-700">Entraînement</span>}
          {d.repetition?.achats?.length > 0 && <span className="font-bold text-orange-700">Achat répété (90 j)</span>}
          {estDemandeMaintenance(d) && !estRepriseMaintenance(d) && (d.sansProforma
            ? <span className="font-bold text-orange-700">Sans proforma</span>
            : (d.proformas?.length > 0 && <span className="font-bold text-slate-700">Proformas : {d.proformas.length}</span>))}
          {nbPhotos > 0 && <span className="inline-flex items-center gap-1 font-bold text-ls-blue-800"><ImageIcon className="w-3 h-3" />{nbPhotos} pièce{nbPhotos > 1 ? "s" : ""} jointe{nbPhotos > 1 ? "s" : ""}</span>}
        </div>
      </div>
      <div className="shrink-0 flex flex-col items-end gap-1">
        <div className="inline-flex items-start gap-1 font-black text-base text-slate-900 whitespace-nowrap font-chiffres"><Coins className="w-4 h-4 mt-0.5 text-ls-blue-700" />{formatF(d.total)}</div>
        {d.mode && <BadgeTypePaiement mode={d.paiement?.mode || d.mode} />}
      </div>
      </div>
      {etapes.length > 0 && <div className="px-3 pb-3 -mt-1"><FriseCompacte etapes={etapes} attente={attenteCarte(d)} /></div>}
    </button>
  );
}

// Filtres de la liste. « paye » = payées (justifiées ou non). Les états à traiter se suivent sur tous les mois.
const FILTRES = [
  ["tous", "Toutes"], ["attente", "À valider"], ["paye_attente", "À compléter"], ["a_payer", "À payer"], ["paiement_partiel", "Paiement partiel"],
  ["paye", "Payées"], ["refuse", "Rejetées"], ["annule", "Annulées"],
];
const TOUS_LES_MOIS = ["attente", "a_payer", "paiement_partiel", "paye_attente"];
// v638 : onglets de la liste (maquette validée par Mme SOULAMA le 01/01/2027)
const ONGLETS = [
  ["afaire", "À faire"], ["autres", "Chez les autres"], ["attente", "À valider"], ["a_payer", "À payer"], ["paye_attente", "Justificatif"],
  ["paye", "Payées"], ["refuse", "Rejetées"], ["annule", "Annulées"], ["tous", "Toutes"],
];
// Demande de David du 13/11/2026 : cinq boutons disjoints ; « Payées » = payées et justifiées, les payées sans pièce
// justificative sont dans « À compléter »
const PAYEES = ["justifiee"];
// « À payer » comprend les demandes en paiement partiel (SAF, 23/10/2026)
const correspond = (d, f) => (f === "paye" ? PAYEES.includes(etatDe(d)) : f === "a_payer" ? ["a_payer", "paiement_partiel"].includes(etatDe(d)) : etatDe(d) === f);

/** Filtres par date (jour, période, mois ; création ou paiement) et par montant, avec « Réinitialiser » */
function FiltresDateMontant({ dm, paye, onChange, onReinitialiser }) {
  const [ouvert, setOuvert] = useState(filtreActif(dm));
  const set = (k, v) => onChange({ ...dm, [k]: v });
  const montant = (k) => (
    <input type="text" inputMode="numeric" value={dm[k] ? new Intl.NumberFormat("fr-FR").format(Number(dm[k])) : ""}
      onChange={(e) => set(k, e.target.value.replace(/\D/g, ""))} placeholder={k === "min" ? "Minimum" : "Maximum"} className={classeChamp} />
  );
  return (
    <div className="rounded-2xl border-2 border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2">
        <button onClick={() => setOuvert((o) => !o)} className="flex-1 min-w-0 flex items-center gap-2 text-sm font-black text-ls-blue-700 text-left">
          <CalendarDays className="w-5 h-5 shrink-0" /> <span className="min-w-0">Filtrer par date et montant</span> {filtreActif(dm) && <span className="w-2 h-2 rounded-full bg-ls-orange-500 shrink-0" />}
        </button>
        <span aria-hidden className="w-px h-7 bg-slate-200 shrink-0" />
        <button onClick={onReinitialiser} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#0B1E45] bg-white border-2 border-slate-200 hover:bg-slate-50"><RotateCcw className="w-3.5 h-3.5" /> Réinitialiser</button>
      </div>
      {ouvert && (
        <div className="px-3 pb-3 space-y-2">
          <div className="flex gap-1.5 flex-wrap">
            {[["", "Toutes dates"], ["jour", "Jour"], ["periode", "Période"], ["mois", "Mois"]].map(([k, l]) => (
              <button key={k} onClick={() => set("mode", k)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 ${dm.mode === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            ))}
          </div>
          {dm.mode === "jour" && <input type="date" value={dm.jour} onChange={(e) => set("jour", e.target.value)} className={classeChamp} aria-label="Jour" />}
          {dm.mode === "periode" && (
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={dm.debut} onChange={(e) => set("debut", e.target.value)} className={classeChamp} aria-label="Du" />
              <input type="date" value={dm.fin} min={dm.debut} onChange={(e) => set("fin", e.target.value)} className={classeChamp} aria-label="Au" />
            </div>
          )}
          {dm.mode === "mois" && <input type="month" value={dm.mois} onChange={(e) => set("mois", e.target.value)} className={classeChamp} aria-label="Mois" />}
          {dm.mode && paye && (
            <div className="flex gap-3 text-xs font-bold text-slate-700">
              <label className="flex items-center gap-1.5"><input type="radio" checked={dm.champ !== "paiement"} onChange={() => set("champ", "creation")} /> Date de création</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={dm.champ === "paiement"} onChange={() => set("champ", "paiement")} /> Date de paiement</label>
            </div>
          )}
          {dm.mode && !paye && <p className="text-[11px] text-slate-500">Date de création de la demande.</p>}
          <div className="grid grid-cols-2 gap-2">{montant("min")}{montant("max")}</div>
          <p className="text-[11px] text-slate-500">Montant total de la demande (F). Remplir seulement le minimum pour « plus de… ».</p>
        </div>
      )}
    </div>
  );
}

function ListeDemandes({ config, utilisateur, utilisateurs, toutes, mois, setMois, duMois, filtre, setFiltre, onOuvrir, onNouvelle, onToast, onBloc }) {
  const liste = duMois || [];
  const duMoisEn = (f) => liste.filter((d) => correspond(d, f));
  const somme = (l) => l.reduce((a, d) => a + (d.total || 0), 0);
  // « Justificatifs en attente » : toutes les demandes pour la caisse, la RAF et la Direction ; les siennes pour les autres
  const voitTousJustificatifs = ["CAISSE", "RAF", "DG"].some((r) => utilisateur.roles.includes(r));
  const visible = (d) => etatDe(d) !== "paye_attente" || voitTousJustificatifs || estDemandeur(d, utilisateur);
  const nbJustificatifs = toutes.filter((d) => etatDe(d) === "paye_attente" && visible(d)).length;

  // Avec un filtre de dates, le mois affiché ne compte plus : seule la plage choisie s'applique
  const parDates = !!plageDuFiltre(filtre.dm);
  const estDG = (utilisateur.roles || []).includes("DG") && !utilisateur.support;
  // v638 : onglets. « À faire » = ce qui attend la personne ; « Chez les autres » (Direction) = ce qu'elle peut
  // valider avant les autres valideurs ; les autres onglets = un état
  const itemsPour = (statut) => {
    let l;
    if (statut === "afaire") l = toutes.filter((d) => groupeAffichage(d, utilisateur) === 1);
    else if (statut === "autres") l = toutes.filter((d) => peutValiderDirection(d, utilisateur, config));
    else if (statut === "tous") l = toutes.filter((d) => parDates || d.mois === mois || d.statut === "attente" || groupeAffichage(d, utilisateur) < 4);
    else l = toutes.filter((d) => correspond(d, statut) && (parDates || TOUS_LES_MOIS.includes(statut) || d.mois === mois)
      && (statut !== "paye_attente" || visible(d)));
    l = filtrerParDateEtMontant(l, statut === "paye" || statut === "paye_attente" ? filtre.dm : { ...filtre.dm, champ: "creation" });
    if (filtre.site) l = l.filter((d) => (d.sites || [d.site]).includes(filtre.site));
    if (filtre.service) l = l.filter((d) => d.service === filtre.service);
    // v647 : « À payer » séparé par type de paiement (Wave, chèque, espèces, virement)
    if (statut === "a_payer" && filtre.typePaie) l = l.filter((d) => typePaiement(d.mode) === filtre.typePaie);
    return l;
  };
  const items = itemsPour(filtre.statut);
  const filtresActifs = filtreActif(filtre.dm) || !!filtre.site || !!filtre.service;
  const [filtresOuverts, setFiltresOuverts] = useState(filtresActifs);
  const [aValiderDirection, setAValiderDirection] = useState(null);
  // Classement selon la personne connectée : à faire par moi, mes demandes en cours, à venir, autres en attente, le reste
  const classees = classerParPriorite(items, utilisateur);
  const titres = titresGroupes(utilisateur);
  const groupes = [1, 2, 3, 4, 5].map((g) => ({ g, l: classees.filter((x) => x.g === g).map((x) => x.d) })).filter((x) => x.l.length);
  const avecTitres = groupes.some((x) => x.g < 5);
  // Validation groupée : demandes du groupe « à faire » que la personne peut valider maintenant (même règle que le serveur).
  // Une demande validable seulement par la validation « partout » de la Direction se valide depuis sa fiche.
  const validables = classees.filter((x) => x.g === 1).map((x) => x.d).filter((d) => (peutValider(d, utilisateur, config) && !fournisseurManquant(d)) || peutValiderPdrEnCaisse(d, utilisateur));
  const [choix, setChoix] = useState([]);
  const [confirmer, setConfirmer] = useState(false);
  const choisies = validables.filter((d) => choix.includes(d.id));
  // Informations demandées par un valideur, à fournir par la personne connectée (v108)
  const aCompleter = toutes.filter((d) => peutRepondreInfos(d, utilisateur));
  // Point 15 : opérations sans reçu à valider par la Direction
  // Demande de David du 13/11/2026 : les justificatifs manquants (sans reçu) ne sont plus en tête chez la Direction :
  // encadré après la liste, hors « À faire par moi »
  const sansRecu = (utilisateur.roles || []).includes("DG") ? toutes.filter(sansRecuEnAttente) : [];
  const nbAFaire = (groupes.find((x) => x.g === 1)?.l.length || 0) + aCompleter.length;
  // Un bouton choisi : en tête, seulement les demandes concernées (pas d'encadré au-dessus)
  const sansFiltre = filtre.statut === "tous" || filtre.statut === "afaire";
  // Dispense en groupe (01/01/2027) : rations / transports saisis sous une autre nature, onglet « Justificatif »
  const dispensables = filtre.statut === "paye_attente" ? items.filter((d) => peutDispenserJustificatif(d, utilisateur)) : [];
  const [dispenseGroupe, setDispenseGroupe] = useState(false);
  const basculer = (id) => setChoix((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const filtrer = (statut) => setFiltre((f) => ({ ...f, statut: f.statut === statut && statut !== "tous" ? "tous" : statut }));

  const exporter = () => {
    const signataire = (x) => x?.by?.nom || "";
    const lignes = [["N°", "Date", "Statut", "Nature", "Service", "Site", "Poste (tableau de bord)", "Libellé / Motif", "Camion",
      "Bénéficiaire", "N° Wave", "Montant (FCFA)", "Frais transfert (FCFA)", "Total (FCFA)", "Mode paiement", "Référence paiement",
      "Justificatif (photo)", "Payeur", "Validé par", "Palier", "Demandeur", "Date paiement", "Fournisseur", "Modèle véhicule", "Cause", "Observations", "Bénéficiaires rations", "Chauffeurs"]];
    [...liste].sort((a, b) => (a.num || "").localeCompare(b.num || "")).forEach((d) => lignes.push([
      d.num, formatDate(d.date), libelleEtat(d), d.typeNom, d.service, d.site, d.poste || "", d.objet, d.camion || "",
      d.benef, d.wave || (d.groupe || []).map((p) => `${p.nom} : ${p.wave || "—"} (${p.montant})`).join(" | "), d.montant, d.frais, d.total, d.paiement ? d.paiement.mode : d.mode, d.paiement ? d.paiement.ref : "",
      aJustificatif(d) ? "Oui" : "Non", signataire(d.paiement),
      (d.circuit || []).filter((s) => s.fait).map((s) => signataire(s.fait)).join(" + "), nomPalier(d.palier), d.demandeur?.nom || "",
      d.paiement ? formatDateHeure(d.paiement.at) : "", d.fournisseur || "", d.modele || "", d.cause || "",
      (d.obs || "") + (d.refus ? ` | Refus : ${d.refus.motif}` : ""),
      (d.beneficiaires || []).join(" + "),
      chauffeursDemande(d).join(" + "),
    ]));
    telechargerCsv(`caisse_LS_${mois}.csv`, lignes);
  };

  const [replies, setReplies] = useState([]);

  return (
    <div className="space-y-4">
      {/* Mois affiché : barre compacte (la maquette du 22/11/2026 retire le grand bandeau bleu) */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-2 flex items-center gap-2">
        <button onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent" className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center shrink-0"><ChevronLeft className="w-5 h-5 text-[#0B1E45]" /></button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-base font-black text-[#0B1E45] capitalize leading-tight">{libelleMois(mois)}</div>
          <div className="text-[11px] text-slate-500 truncate">{duMois === null ? "Chargement…" : `${liste.length} demande${liste.length > 1 ? "s" : ""} · ${formatF(somme(liste.filter((d) => !["refuse", "annule"].includes(etatDe(d)))))}`}</div>
        </div>
        <button onClick={() => setMois(decalerMois(mois, 1))} aria-label="Mois suivant" className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center shrink-0"><ChevronRight className="w-5 h-5 text-[#0B1E45]" /></button>
        {nbAFaire > 0 && (
          <button onClick={() => setFiltre((f) => ({ ...f, statut: "afaire" }))}
            className="shrink-0 px-3 py-2 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-xs font-black shadow-sm">{nbAFaire} à faire</button>
        )}
      </div>

      {/* v638 : onglets (maquette validée le 01/01/2027) au lieu des tuiles ; les filtres restent repliés */}
      <div className="-mx-4 px-4 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ONGLETS.filter(([k]) => k !== "autres" || estDG).map(([k, l]) => {
          const n = itemsPour(k).length + (k === "afaire" ? aCompleter.length : 0);
          const c = k === "paye" ? ETATS.justifiee.couleur : ETATS[k]?.couleur;
          const actif = filtre.statut === k;
          return (
            <button key={k} onClick={() => setFiltre((f) => ({ ...f, statut: k }))}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-bold border-2 ${actif ? "bg-[#0B1E45] border-[#0B1E45] text-white shadow-sm" : "bg-white border-slate-200 text-[#0B1E45]"}`}>
              {k === "afaire" ? <Clock className="w-3.5 h-3.5" /> : k === "autres" ? <ThumbsUp className="w-3.5 h-3.5" /> : c ? <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: c }} /> : null}
              {l}
              {n > 0 && k !== "tous" && <span className={`min-w-5 px-1.5 py-0.5 rounded-full text-[11px] font-black ${actif ? "bg-white text-[#0B1E45]" : k === "afaire" ? "bg-ls-orange-500 text-white" : "bg-slate-100 text-slate-700"}`}>{n}</span>}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <button onClick={() => setFiltresOuverts((o) => !o)}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border-2 ${filtresActifs ? "border-ls-orange-300 bg-ls-orange-50 text-ls-orange-800" : "border-slate-200 bg-white text-[#0B1E45]"}`}>
          <SlidersHorizontal className="w-4 h-4" /> Filtres{filtresActifs ? " (actifs)" : ""} {filtresOuverts ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
        {filtresActifs && <button onClick={() => setFiltre((f) => ({ ...f, site: "", service: "", q: "", dm: FILTRE_DATE_VIDE }))} className="flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-white border-2 border-slate-200 text-slate-600"><RotateCcw className="w-3.5 h-3.5" /> Effacer</button>}
        <span className="ml-auto text-xs text-slate-500 whitespace-nowrap">{items.length} · <b className="font-chiffres text-slate-700">{formatF(somme(items.filter((d) => !["refuse", "annule"].includes(etatDe(d)))))}</b></span>
      </div>
      {filtresOuverts && (
        <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {/* v368 : icône dans la liste (alignée avec le texte) */}
            <Select icone={MapPin} value={filtre.site} onChange={(e) => setFiltre((f) => ({ ...f, site: e.target.value }))} className={`${classeChamp} px-3 rounded-2xl text-sm`} aria-label="Site">
              <option value="">Tous les sites</option>
              {config.sites.map((x) => <option key={x}>{x}</option>)}
            </Select>
            {/* Service : « Maintenance » regroupe aussi les achats repris automatiquement du module Maintenance */}
            <Select icone={Layers} value={filtre.service || ""} onChange={(e) => setFiltre((f) => ({ ...f, service: e.target.value }))} className={`${classeChamp} px-3 rounded-2xl text-sm`} aria-label="Service">
              <option value="">Tous les services</option>
              {(config.services || []).map((x) => <option key={x.nom}>{x.nom}</option>)}
            </Select>
          </div>
          <FiltresDateMontant dm={filtre.dm} paye={filtre.statut === "paye" || filtre.statut === "paye_attente"}
            onChange={(dm) => setFiltre((f) => ({ ...f, dm }))}
            onReinitialiser={() => setFiltre((f) => ({ ...f, site: "", service: "", q: "", dm: FILTRE_DATE_VIDE }))} />
        </section>
      )}

      {/* Bloc de paiement (Mme SOULAMA, 02/01/2027) : Wave et chèque bien séparés dans « À payer » */}
      {filtre.statut === "a_payer" && (
        <ParTypePaiement toutes={toutes} typePaie={filtre.typePaie || ""} onType={(t) => setFiltre((f) => ({ ...f, typePaie: t }))} onBloc={onBloc} />
      )}
      {dispensables.length > 0 && (
        <section className="rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-3 space-y-2">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><CheckCircle2 className="w-5 h-5" /></span>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-emerald-900"><span>{dispensables.length} ration{dispensables.length > 1 ? "s" : ""} ou transport{dispensables.length > 1 ? "s" : ""} saisi{dispensables.length > 1 ? "s" : ""} sous une autre nature</span></h3>
              <p className="text-xs text-emerald-800">L’objet parle de ration ou de transport, mais la nature choisie était « Administratif », « Autre »… Aucun justificatif n’est demandé pour ces paiements.</p>
            </div>
          </div>
          <button onClick={() => setDispenseGroupe(true)} disabled={!navigator.onLine}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">
            <Check className="w-4 h-4" /> Les régler toutes d’un coup ({dispensables.length})
          </button>
        </section>
      )}
      {dispenseGroupe && (
        <DispenseGroupee demandes={dispensables} onToast={onToast}
          onClose={() => setDispenseGroupe(false)} onFini={() => setDispenseGroupe(false)} />
      )}

      <div id="a-faire" className="scroll-mt-20" />
      {sansFiltre && aCompleter.length > 0 && (
        <section className="rounded-2xl border-2 border-purple-300 bg-purple-50 p-3 space-y-2">
          <h3 className="text-sm font-black text-purple-900">❓ Informations demandées — à compléter par moi ({aCompleter.length})</h3>
          {aCompleter.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
        </section>
      )}
      {duMois === null ? (
        <ChargementZone texte="Chargement des demandes…" />
      ) : !items.length ? (
        <div className="text-center py-10 text-slate-500 space-y-2">
          {filtre.statut === "afaire" ? (<>
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
            <p><b>Rien à faire pour vous</b>{aCompleter.length ? " dans la liste : répondez aux informations demandées ci-dessus." : " pour le moment."}</p>
            <button onClick={() => setFiltre((f) => ({ ...f, statut: "tous" }))} className="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 text-[#0B1E45] font-bold text-sm">Voir toutes les demandes</button>
          </>) : filtre.statut === "autres" ? (
            <p><b>Aucune demande</b> en attente chez un autre valideur.</p>
          ) : (
          <p><b>Aucune demande</b> {parDates || TOUS_LES_MOIS.includes(filtre.statut) ? "" : `pour ${libelleMois(mois)}`}{filtre.statut !== "tous" || filtre.site || filtre.service || filtreActif(filtre.dm) ? " avec ces filtres" : ""}.</p>
          )}
          <button onClick={onNouvelle} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold text-sm">+ Nouvelle demande</button>
        </div>
      ) : (
        <div className="space-y-4">
          {groupes.map(({ g, l }) => (
            <section key={g} className={`space-y-2 ${g === 1 && avecTitres ? "rounded-3xl border border-ls-orange-200 bg-gradient-to-b from-ls-orange-50 to-white p-3 shadow-sm" : ""}`}>
              {avecTitres && g === 1 && (
                <h3 className="flex items-center gap-2 text-sm font-black text-ls-orange-800">
                  <span className="w-7 h-7 rounded-xl bg-ls-orange-500 text-white flex items-center justify-center"><Clock className="w-4 h-4" /></span>
                  <span className="flex-1">{titres[g]}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs bg-ls-orange-500 text-white">{l.length}</span>
                </h3>
              )}
              {avecTitres && g > 1 && (() => { const I = ICONES_GROUPES[g]; const ferme = replies.includes(g); return (
                <button onClick={() => setReplies((r) => (ferme ? r.filter((x) => x !== g) : [...r, g]))}
                  className="w-full flex items-center gap-3 p-3 rounded-3xl bg-white border border-slate-200 shadow-sm text-left hover:shadow-md transition-shadow">
                  <span className="w-11 h-11 rounded-2xl bg-ls-orange-50 text-ls-orange-500 flex items-center justify-center shrink-0"><I className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0 text-sm font-black text-[#0B1E45] leading-snug">{titres[g]}</span>
                  <span className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full bg-ls-orange-50 text-ls-orange-600 text-sm font-black">
                    {l.length} {ferme ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>
              ); })()}
              {g === 1 && validables.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button onClick={() => setChoix(choisies.length === validables.length ? [] : validables.map((d) => d.id))}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border-2 border-ls-orange-300 font-bold text-ls-orange-800">
                    {choisies.length === validables.length ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    {choisies.length === validables.length ? "Tout décocher" : `Tout cocher (${validables.length})`}
                  </button>
                  <span className="text-slate-600">Cochez les demandes à valider en une seule fois.</span>
                </div>
              )}
              {!replies.includes(g) && l.map((d) => {
                const v = validables.includes(d);
                const carte = <CarteDemande d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />;
                return (
                  <div key={d.id} className="space-y-1">
                    {g === 1 && <div className="text-xs font-black text-ls-orange-800">{actionAttendue(d, utilisateur)}</div>}
                    {v && validables.length > 1 ? (
                      <div className="flex items-stretch gap-2">
                        <button onClick={() => basculer(d.id)} aria-label={`Choisir ${d.num}`}
                          className={`shrink-0 w-11 rounded-xl border-2 flex items-center justify-center ${choix.includes(d.id) ? "bg-gradient-to-r from-emerald-600 to-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-300 text-slate-400"}`}>
                          <Check className="w-5 h-5" />
                        </button>
                        <div className="flex-1 min-w-0">{carte}</div>
                      </div>
                    ) : carte}
                    {/* v638 : la Direction valide avant les autres valideurs, en choisissant paiement ou accord d'avance */}
                    {filtre.statut === "autres" && (
                      <button onClick={() => setAValiderDirection(d)} disabled={!navigator.onLine}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><ThumbsUp className="w-4 h-4" /> Valider à la place des autres</button>
                    )}
                    {/* Demande du 21/10/2026 : bouton de validation visible directement sur la demande */}
                    {v && <button onClick={() => { setChoix([d.id]); setConfirmer(true); }} disabled={!navigator.onLine}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><Check className="w-4 h-4" /> Valider {d.num}</button>}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
      {sansFiltre && sansRecu.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
          <h3 className="text-sm font-black text-amber-900">🧾 Opérations sans reçu ({sansRecu.length}) — motif du demandeur à examiner</h3>
          {sansRecu.map((d) => <CarteDemande key={d.id} d={d} config={config} utilisateurs={utilisateurs} onOuvrir={onOuvrir} />)}
        </section>
      )}
      {choisies.length > 0 && (
        <div className="sticky bottom-20 z-20 rounded-xl bg-emerald-700 text-white p-3 shadow-xl flex items-center justify-between gap-2">
          <span className="text-sm"><b>{choisies.length}</b> demande{choisies.length > 1 ? "s" : ""} · <b>{formatF(choisies.reduce((s, d) => s + (d.total || 0), 0))}</b></span>
          <button onClick={() => setConfirmer(true)} disabled={!navigator.onLine}
            className="px-4 py-2 rounded-xl bg-white text-emerald-800 font-black text-sm disabled:opacity-50">Valider la sélection</button>
        </div>
      )}
      {aValiderDirection && (
        <FenetreValidationDirection d={aValiderDirection} utilisateurs={utilisateurs} onToast={onToast}
          onClose={() => setAValiderDirection(null)} onFini={() => setAValiderDirection(null)} />
      )}
      {confirmer && (
        <ValidationGroupee demandes={choisies} onToast={onToast}
          onClose={() => setConfirmer(false)} onFini={() => { setConfirmer(false); setChoix([]); }} />
      )}

      <BoutonPdf label="Exporter cette liste (PDF)" disabled={!items.length} onToast={onToast}
        onExporter={() => exporterListeDemandes(classees.map((x) => x.d), {
          titre: parDates ? "Demandes" : `Demandes ${libelleMois(mois)}`, auteur: utilisateur.nom,
          filtres: [`Filtre : ${FILTRES.find(([k]) => k === filtre.statut)?.[1] || "Toutes"}`, resumeFiltre(filtre.dm), filtre.site && `Site : ${filtre.site}`, filtre.service && `Service : ${filtre.service}`,
            filtre.q && `Recherche : ${filtre.q}`].filter(Boolean).join(" · "),
        })} />
      <button onClick={exporter} disabled={!liste.length}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm disabled:opacity-50">
        <Download className="w-4 h-4" /> Exporter le mois (CSV)
      </button>
    </div>
  );
}
