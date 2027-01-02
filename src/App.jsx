import GardeErreur from "./GardeErreur.jsx";
import { nomsExternesCourants, GROUPE_EXTERNES } from "../functions/shared/maintenance/intervenants-externes.js";
import { suivreIntervenantsExternes, surChangementExternes } from "./data/externes";
import BoutonNouveauPrestataire from "./maintenance/NouveauPrestataire";
import { definirContexteAide } from "./aide/store";
import { noterPas, enregistrerSetter } from "./navigation";
import { DELAI_ROULANTE_JOURS, estRoulante, libelleRoulante, delaiDepasse } from "../functions/shared/maintenance/panne-roulante.js";
import Select from "./Select";
import { LIEN_ENTRANT, consommerLien } from "./lienEntrant";
import { waveRemiseAPlusTard } from "./wave/plusTard";
import { useVuePersistante } from "./vuePersistante";
import { corrigerChamps } from "./correction.js";
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { IllustrationMaintenance } from "./IllustrationsModules";
import { createPortal } from "react-dom";
import fichesInitiales from "./data/fiches-engins-initial.json";
import { FAMILLES, ENGINS, REGISTRE, getEngin, enginId, suivreRegistreParc, surChangementParc } from "./data/parc";
import { estVehiculeSuperviseur, estEncadrementVehicule } from "../functions/shared/maintenance/vehicules-service.js";
import { indexEncadrement, estEncadrementNom } from "../functions/shared/maintenance/reparateurs-autorises.js";
import { FlotteParc } from "./maintenance/FlotteParc";
import { normaliserSerie } from "../functions/shared/caisse/pneus.js";
import { ETATS as ETATS_CAISSE } from "../functions/shared/caisse/etat.js";
import SignaturePad, { SignatureAffichee } from "./SignaturePad";
import Scanner, { lireQr } from "./qr/Scanner";
import Etiquettes from "./qr/Etiquettes";
import { tousLesSites } from "../functions/shared/sites.js";
import Logo from "./Logo";
import { useDetail } from "./DetailChiffre";
import { Bandeau, ChiffreBandeau, BarreBas, EnTetePage, ValeurAjustee, EnTeteModule, PASTILLE_ENTETE, PASTILLE_CLAIRE, Chargement, BoutonRetour, Toast } from "./habillage";
import Connexion from "./Connexion";
import AccueilProfils from "./AccueilProfils";
import { profilDeLaVisite, choisirProfil, dernierProfil, arriveeFaite, marquerArrivee, pointageConfirme } from "./profilAccueil";
import { doitConfirmerPointage, profilDe } from "../functions/shared/terrain.js";
import { horloge as horlogePointage } from "../functions/shared/pointage/index.js";
import Comptes from "./Comptes";
import { AccueilGeneral, EspaceAtelier, EspaceCoursier } from "./accueils/Accueils";
import BandeauReparations from "./maintenance/BandeauReparations";
import { definirProfilVoix, direReussite } from "./voixClic";
import { voixPourEspace } from "../functions/shared/voix-clic.js";
import DossierAdministratif from "./accueils/DossierAdministratif";
import { espaceDe, estEncadrement, premierePageService, agentSuiviCompte } from "../functions/shared/espaces.js";
import { arreterDemo } from "./demo/demo";
import { cibleVoirComme, surChangementVoirComme, arreterVoirComme, voirCommeActif } from "./voirComme";
import { peutVoirComme, sessionDuCompte } from "../functions/shared/voir-comme.js";
import { voitRapportQuotidien } from "../functions/shared/rapports/quotidien.js";
import { voitRapportMaintenance } from "../functions/shared/rapports/acces-maintenance.js";
import { voitRapportHse } from "../functions/shared/hse/rapport-jour.js";
import { peutSaisirSuivi } from "../functions/shared/suivi-convois/index.js";
const MaJourneeAtelier = lazy(() => import("./pointage/PointageApp").then((m) => ({ default: m.MaJournee })));
const CaisseApp = lazy(() => import("./caisse/CaisseApp"));
const TestCandidat = lazy(() => import("./candidats/TestCandidat"));
const PointageApp = lazy(() => import("./pointage/PointageApp"));
import { accesPointage } from "./pointage/acces.js";
import { avecCoordinateurs } from "../functions/shared/pointage/index.js";
import { synchroniserPointage } from "./pointage/attente-service";
import { suivreConfigPointage, suivreEquipes, suivreMonCompte, commandePointage } from "./pointage/pointage-service";
import { dernierReleveConnu, controleCompteur, texteReleve } from "../functions/shared/maintenance/compteurs-proposes.js";
const RhApp = lazy(() => import("./rh/RhApp"));
import { accesRH } from "../functions/shared/rh/index.js";
import { accesRhAujourdhui, ouvreRhAujourdhui } from "../functions/shared/rh/aujourdhui.js";
const MonDossier = lazy(() => import("./rh/DossiersRH").then((m) => ({ default: m.MonDossier })));
import { TYPES_INCIDENT_PNEU } from "../functions/shared/rh/tracabilite.js";
import { suivrePersonnel, definirLecteurCaisse } from "./caisse/caisse-service";
import { personnesOps, estChauffeur } from "../functions/shared/operations/index.js";
const FinancierApp = lazy(() => import("./financier/FinancierApp"));
const TresorerieApp = lazy(() => import("./tresorerie/TresorerieApp"));
import { accesFinancier } from "../functions/shared/financier/index.js";
const HseApp = lazy(() => import("./hse/HseApp"));
import { accesHse, estValideurHse, redigeRapportHse, ouvrirMonRapportHse } from "./hse/acces.js";
const DepensesMaintenance = lazy(() => import("./financier/Depenses").then((m) => ({ default: m.DepensesMaintenance })));
import { voitDepensesMaintenance } from "./financier/accesDepenses.js";
import { AccueilTuiles, TableauDispo, JournalJour, FicheDiagnostic } from "./maintenance/ParcMaintenance";
import Planification from "./maintenance/Planification";
import RelevesCompteurs from "./maintenance/RelevesCompteurs";
import RepriseWhatsAppMnt from "./maintenance/RepriseWhatsAppMnt";
import PlanEngins from "./maintenance/PlanEngins";
import { intervalleVidange } from "../functions/shared/maintenance/vidanges-plan.js";
import BonsIntervention from "./maintenance/BonsIntervention";
import { DemandesPieces } from "./maintenance/DemandesPieces";
import { choisirSitePrefere } from "./sitePrefere";
import { correspondRecherche } from "../functions/shared/caisse/outils.js";
import { ListeTickets } from "./maintenance/Tickets";
import { PiecesDirection } from "./maintenance/PiecesDirection";
import { PannesChauffeurs } from "./maintenance/PannesChauffeurs";
import { PannesCategories } from "./maintenance/PannesCategories";
const PlanningApp = lazy(() => import("./planning/PlanningApp"));
import { suivreMonPlanning } from "./planning/planning-service";
import { estPneu, MESSAGE_PNEU, MESSAGE_ACHAT_PAR_DEMANDE } from "../functions/shared/maintenance/pieces.js";
import { etatTicket, chronologie, ETAPES_CYCLE, intervenantsDe, peutAgirSurTache } from "../functions/shared/maintenance/cycle.js";
import { trouverPanne } from "../functions/shared/maintenance/trouver-panne.js";
import { cleMateriel } from "../functions/shared/maintenance/etats.js";
import { EVT_PANNE, ouvrirPanne } from "./ouvrirPanne";
import { StockGeneral, RAYONS, dansRayon } from "./maintenance/StockGeneral";
import { OngletPneumatiques, ReprisePneus, BoutonReceptionLot, SeparerFiche } from "./maintenance/PneusStock";
import Tableau, { Pastille } from "./Tableau";
import { plusieursSeries, extraireSeries, MESSAGE_UNE_SERIE } from "../functions/shared/caisse/pneus.js";
import { CarteJournee, ControleSites } from "./maintenance/JourneeSites";
import FicheActivite from "./FicheActivite";
import { MaintenancierPanne, DetailsPanne, ResumePanne } from "./maintenance/InfosPanne";
import BoutonsExport from "./ExportRapport";
import { lignesRapportPannes, estPanneDuRapport } from "../functions/shared/maintenance/rapport-pannes.js";
import { HoteActionsPanne, BoutonsPanne, panneOuverte } from "./maintenance/ActionsPanne";
import { ouvrirActionPanne } from "./ouvrirPanne";
import BoutonFinService from "./pointage/BoutonFinService";
import { peutAffecterPanne, estSuppleantMaintenance } from "../functions/shared/maintenance/reparation.js";
import { habillageMouvementPneu } from "./maintenance/HabillagePneus";
import { habillageSaisie } from "./maintenance/HabillageSaisie";
import SyntheseNotifications, { estDirectionNotif, ouvrirNotificationsFiltre } from "./SyntheseNotifications";
import AlerteChargement from "./AlerteChargement";
import { ficheEntree, dateLisible } from "./fiches";
import { commandeMnt } from "./maintenance/maintenance-service";
import { PNEU_CONFIGS, pneuConfigs, schemaPneus, TIRE_W, TIRE_H } from "../functions/shared/maintenance/schema-pneus.js";
import { RapportsMaintenance } from "./maintenance/RapportsMaintenance";
import { statutPhotos, LIBELLES_PHOTO, TYPES_ACCIDENT, GRAVITES, diagnosticComplet } from "../functions/shared/maintenance/etats.js";
import { manquesCategoriePanne } from "../functions/shared/maintenance/categories-pannes.js";
import ClassementPanne from "./maintenance/ClassementPanne";
import { PlanPneus3D, LegendePneus, FOND_PLAN } from "./maintenance/Images3D";
const OperationsApp = lazy(() => import("./operations/OperationsApp"));
// Module Flotte (12/12/2026) : dossier complet de chaque engin
const FlotteApp = lazy(() => import("./flotte/FlotteApp"));
const ParametresApp = lazy(() => import("./parametres/ParametresApp"));
const CaisseAA = lazy(() => import("./caisseaa/CaisseAA"));
import { estChequesAA } from "./caisseaa/acces";
import { useAccesPilotage } from "./pilotage/acces";
// Accueil par profil et espace chauffeur (v400, Mme SOULAMA, 12/12/2026)
const EspaceTerrain = lazy(() => import("./terrain/EspaceTerrain"));
const ChoixCollaborateur = lazy(() => import("./vision/ChoixCollaborateur"));
const DemoChauffeur = lazy(() => import("./demo/DemoChauffeur"));
// Module Coursier (14/12/2026) : demandes de course pour tous ; les coursiers n'ont que la Caisse et ce module
const CoursiersApp = lazy(() => import("./coursiers/CoursiersApp"));
// Répertoire des fournisseurs et clients (16/12/2026) : Caisse, Maintenance, Financier, coursiers, démarches commerciales
const RepertoireApp = lazy(() => import("./repertoire/RepertoireApp"));
const RapportsApp = lazy(() => import("./rapports/RapportsApp"));
const RapportJour = lazy(() => import("./rapports/RapportJour"));
const RapportSoir = lazy(() => import("./rapports/RapportSoir"));
const PilotageApp = lazy(() => import("./pilotage/PilotageApp"));
const RapportMaintenance = lazy(() => import("./rapports/RapportMaintenance"));
const RapportHseApp = lazy(() => import("./hse/RapportHseApp"));
const RapportCameraApp = lazy(() => import("./operations/RapportCamera"));
const ControlePersonnelFlotte = lazy(() => import("./controles/ControleSites"));
const RegularisationRations = lazy(() => import("./pointage/RegularisationRations"));
const ReparateursACompleter = lazy(() => import("./maintenance/ReparateursACompleter"));
const ReparationsAConfirmer = lazy(() => import("./maintenance/ReparationsAConfirmer"));
const SuiviPieces = lazy(() => import("./suivi/SuiviPieces"));
const ConfirmationPointage = lazy(() => import("./pointage/ConfirmationPointage"));
const ConfirmationWave = lazy(() => import("./wave/ConfirmationWave"));
const SensibilisationCloche = lazy(() => import("./sensibilisation/SensibilisationCloche"));
import { doitVoirSensibilisation } from "../functions/shared/sensibilisation.js";
import { clocheVueSurCeTelephone } from "./sensibilisation/vue";
const QuestionInspections = lazy(() => import("./hse/QuestionInspections"));
const MonPointage = lazy(() => import("./pointage/MonPointage"));
import { estGestionnaireParametres } from "../functions/shared/parametres.js";
import { accesFlotte } from "../functions/shared/flotte/dossier.js";
import { estCoursier, modulesDuCoursier } from "../functions/shared/coursiers/index.js";
import { peutAjouterDocument } from "../functions/shared/flotte/documents.js";
import { accesOps } from "../functions/shared/operations/index.js";
import { suivreConfigOps } from "./operations/operations-service";
import { suivreConfigParametres } from "./session";
import { suivreConfigRH } from "./rh/rh-service";
import VignetteArticle from "./IconeArticle";
import { FenetreAffectation, PastilleAffectation, ChoixAffectation, erreurAffectation } from "./maintenance/AffectationStock";
import { affectationDe, filtreAffectation, enginsAffilies, libelleAffectation, nettoyerAffectation, ligneHistorique, rangPourEngin } from "../functions/shared/maintenance/affectation-stock.js";
import {
  suivreSession, suivreAnnuaire, seDeconnecter, changerMonCode, messageErreur, appeler, rafraichirSession, LONGUEUR_MIN_MDP,
  suivreSitesAjoutes,
  LIBELLES_ROLE_CAISSE,
} from "./session";
import { activerPushTelephone, oublierPushLocal } from "./push";
import { app as firebaseApp, VAPID_PUBLIC_KEY } from "./firebase";
import AvisRefus from "./AvisRefus";
import {
  Wrench, AlertTriangle, Package, ShoppingCart, PackageOpen,
  CheckCircle2, Clock, Hourglass, ChevronRight, Trash2, Filter,
  Download, Search, ListChecks, BarChart3, User, Calendar,
  Truck as TruckIcon, MapPin, Plus, Save, History as HistoryIcon,
  Camera, WifiOff, Wifi, X, Loader2, Lock, AlertCircle, Timer, QrCode, ScanLine,
  Boxes, Minus, Warehouse, ShieldCheck, Check, ClipboardCheck, Pencil, ChevronLeft,
  TrendingUp, TrendingDown, ArrowLeft, Layers,
  CalendarCheck, Droplet, PackageX, Gauge, FileText, Bell, LogOut, KeyRound, Users, Wallet, LayoutGrid,
  CircleDot, ArrowLeftRight, Lightbulb, Sparkles, Flag, UserCheck, Activity,
  Store, Hash, CalendarClock, Banknote, ShieldAlert, Recycle, Repeat, ChevronDown, Stethoscope,
} from "lucide-react";
import { EyeOff, FolderOpen, Link2 } from "lucide-react";
import { CalendarDays, Settings as IconeRouage, Coins as IconePieces, CalendarCheck2, Bike as IconeCoursier } from "lucide-react";
import { BarreEtapes, PointsEtape, Recapitulatif, TEINTES_ETAPES, DEGRADES_ETAPES } from "./EtapesSaisie";
import {
  subscribeEntries,
  saveEntry as saveEntryFS,
  deleteEntry as deleteEntryFS,
  uploadPhoto,
  newId,
  subscribeStock,
  subscribePneus,
  subscribeJournalPneus,
  commitPneus,
  pneuDocId,
  createStockItem,
  updateStockItem,
  adjustStockQuantityById,
  deleteStockItem,
  queuePhoto,
  nomActuel,
  deletePushToken,
  flushPendingPhotos,
  countPendingPhotos,
} from "./firestore-service";
import { Fenetre, EnTeteFenetre } from "./caisse/ui";
import { confirmer, demanderTexte, avertir } from "./Dialogues";

// =====================================================================
// CONFIG
// =====================================================================
// Registre du parc (ENGINS, FAMILLES, getEngin, enginId) : voir src/data/parc.js

// Fiche de chaque engin (VIN, échéances de départ, documents Drive) : voir FICHES ENGINS
const FICHES_ENGINS = fichesInitiales.fiches;

/** Libellé d'une famille avec son nombre d'engins : « Citernes (3) » */
const familleLabel = (f) => `${f.label} (${ENGINS.filter((e) => e.famille === f.id).length})`;

const enginLabel = (e) => `${e.id}${e.aImmatriculer ? " (immat. à compléter)" : ""} — ${e.marque}`;

// Intervalle de vidange par type de compteur — valeurs par défaut À CONFIRMER
// avec le responsable maintenance (cadences constructeur par modèle).
const INTERVALLE_VIDANGE = { km: 10000, h: 250 };

// Sites actifs (proposés à la saisie). CML, PFO Odienné et ORYX Gaz ne sont plus
// des partenaires : retirés de la saisie, mais toujours affichés là où ils ont des données.
// Sites : liste commune Maintenance / Caisse (functions/shared/sites.js) + sites ajoutés
// par l'administrateur (config/sites), mise à jour à chaque rendu comme le personnel.
let SITES = tousLesSites();

/** Sites actifs + anciens sites encore présents dans les données (consultation, synthèse) */
const sitesAvecHistorique = (...listes) => {
  const anciens = new Set();
  listes.flat().forEach((x) => { if (x?.site && !SITES.includes(x.site)) anciens.add(x.site); });
  return [...SITES, ...[...anciens].sort()];
};

let MAINTENANCIERS_GROUPES = [
  {
    categorie: "Direction",
    membres: [
      "SOULAMA LÉONIE (Directrice Générale)",
    ],
  },
  {
    categorie: "Superviseurs",
    membres: [
      "ASSEKE BOKA RAOUL",
      "SEKA ASSOH YANNICK MAX",
    ],
  },
  {
    categorie: "Assistants superviseur",
    membres: [
      "KOITA SIDI",
      "OUATTARA IBRAHIMA",
      "CAMARA MAMADOU (Assistant superviseur à Kasséré)",
      "GOTRE BI IRIE FABRICE (Assistant superviseur à Tongon)",
    ],
  },
  {
    categorie: "Service maintenance",
    membres: [
      "ANOMAN ASSEMIEN BORIS DIDIER (Responsable Maintenance et Parc)",
      "BOUANDZI ISAAC LOIC KEVANE (Assistant Maintenance et Parc)",
      "YAO KOUAME MICKAEL (Électro-mécanicien)",
      "BAMBA LOSSENI (Mécanicien)",
      "COULIBALY KATCHEGNININ DRISSA (Mécanicien)",
      "DIANDA DAOUDA (Mécanicien)",
      "KOSSOU ANICET (Pneumaticien)",
      "NANAN ADAMA (Pneumaticien CML)",
      "COULIBALY YAYA (Aide-pneumaticien CML)",
      "N'CHO NESSERE YAVO (Graisseur)",
      "TRAORE NAMORY (Coursier maintenancier)",
    ],
  },
];

// Liste plate dérivée, utilisée pour les filtres et autres besoins
// qui n'ont pas besoin du groupement par catégorie.
let MAINTENANCIERS = MAINTENANCIERS_GROUPES.flatMap((g) => g.membres);

/** Un superviseur ne se déclare jamais maintenancier (26/12/2026) : noms de l'encadrement, tenus à jour par App */
let ENCADREMENT_REP = new Map();
function definirEncadrementRep(index) { ENCADREMENT_REP = index; }
const estEncadre = (m) => estEncadrementNom(m, ENCADREMENT_REP);
/** Groupes du personnel sans l'encadrement (on garde les noms déjà choisis pour pouvoir les retirer) */
const groupesSansEncadrement = (garder = []) => [...MAINTENANCIERS_GROUPES
  .map((g) => ({ ...g, membres: g.membres.filter((m) => !estEncadre(m) || garder.includes(m)) }))
  .filter((g) => g.membres.length),
  // Prestataires extérieurs (garage, atelier, soudeurs hors de la mine), demande de Loïc du 28/12/2026
  // v601 : avec ceux enregistrés dans l'application (rubrique « Autre »)
  { categorie: GROUPE_EXTERNES, membres: nomsExternesCourants() }];

/** Avec les comptes : le personnel proposé dans les listes vient de l'annuaire (par catégorie) */
let personnelSignature = "";
function definirPersonnel(annuaire) {
  const actifs = (annuaire || []).filter((p) => p.actif !== false);
  const sig = actifs.map((p) => `${p.nom}|${p.categorie}`).join(";");
  if (!actifs.length || sig === personnelSignature) return;
  personnelSignature = sig;
  const g = {};
  actifs.forEach((p) => { (g[p.categorie || "AUTRES"] ||= []).push(p.nom); });
  MAINTENANCIERS_GROUPES = Object.entries(g).map(([categorie, membres]) => ({
    categorie: categorie.charAt(0) + categorie.slice(1).toLowerCase(), membres,
  }));
  MAINTENANCIERS = MAINTENANCIERS_GROUPES.flatMap((x) => x.membres);
}

// Event types — only "panne" and "reparation" generate "open tasks"
// that must be closed
const EVENT_TYPES = [
  { id: "panne", label: "Panne", icon: AlertTriangle,
    bgGradient: "from-red-600 to-red-700", bg: "bg-red-600",
    border: "border-red-700", text: "text-white",
    hint: "Camion immobilisé ou défaillance détectée",
    requiresClosure: true },
  { id: "reparation", label: "Réparation", icon: Wrench,
    bgGradient: "from-ls-blue-600 to-ls-blue-700", bg: "bg-ls-blue-600",
    border: "border-ls-blue-700", text: "text-white",
    hint: "Intervention de réparation effectuée",
    requiresClosure: true },
  { id: "maintenance_journaliere", label: "Maintenance journalière", icon: CalendarCheck,
    bgGradient: "from-teal-600 to-teal-700", bg: "bg-teal-600",
    border: "border-teal-700", text: "text-white",
    hint: "Contrôle quotidien préventif du camion",
    requiresClosure: false },
  { id: "vidange", label: "Vidange", icon: Droplet,
    bgGradient: "from-amber-500 to-amber-600", bg: "bg-amber-500",
    border: "border-amber-600", text: "text-white",
    hint: "Vidange effectuée (noter le kilométrage)",
    requiresClosure: false },
  { id: "releve_compteur", label: "Relevé de compteur", icon: Gauge,
    bgGradient: "from-cyan-600 to-cyan-700", bg: "bg-cyan-600",
    border: "border-cyan-700", text: "text-white",
    hint: "Relevé hebdomadaire du kilométrage ou des heures moteur (photo du tableau de bord conseillée)",
    requiresClosure: false },
  { id: "document_admin", label: "Visite technique / assurance", icon: FileText,
    bgGradient: "from-indigo-600 to-indigo-700", bg: "bg-indigo-600",
    border: "border-indigo-700", text: "text-white",
    hint: "Renouvellement d'une visite technique, d'une assurance ou d'une carte de transport (photo du justificatif)",
    requiresClosure: false },
  { id: "attente_piece", label: "En attente de pièces", icon: PackageX,
    bgGradient: "from-yellow-500 to-yellow-600", bg: "bg-yellow-500",
    border: "border-yellow-600", text: "text-white",
    hint: "Camion immobilisé en attendant des pièces (fermer à l'arrivée)",
    requiresClosure: true },
  { id: "piece_changee", label: "Pièce changée (sortie)", icon: PackageOpen,
    bgGradient: "from-ls-orange-500 to-ls-orange-600", bg: "bg-ls-orange-500",
    border: "border-ls-orange-600", text: "text-white",
    hint: "Pièce montée sur un camion : prise du stock ou achetée directement",
    requiresClosure: false },
  { id: "rebut", label: "Mise au rebut", icon: Trash2,
    bgGradient: "from-slate-600 to-slate-700", bg: "bg-slate-600",
    border: "border-slate-700", text: "text-white",
    hint: "Pièce du stock inutilisable, retirée définitivement (casse, usure, péremption)",
    requiresClosure: false },
  { id: "piece_recue", label: "Pièce reçue (entrée en stock)", icon: Package,
    bgGradient: "from-emerald-600 to-emerald-700", bg: "bg-emerald-600",
    border: "border-emerald-700", text: "text-white",
    hint: "Pièce achetée ou livrée qui entre dans un magasin",
    requiresClosure: false },
  // Non proposé à la saisie : créé par l'onglet Stock (responsables)
  { id: "ajustement_stock", label: "Ajustement d'inventaire", icon: Boxes, cache: true,
    bgGradient: "from-slate-500 to-slate-600", bg: "bg-slate-500",
    border: "border-slate-600", text: "text-white",
    hint: "Correction de quantité après inventaire physique, avec motif",
    requiresClosure: false },
  // Maintenance V5 (§9) : accident / incident matériel, indépendant de la panne ; photos non bloquantes
  { id: "accident", label: "Accident / incident", icon: ShieldCheck,
    bgGradient: "from-rose-700 to-rose-800", bg: "bg-rose-700",
    border: "border-rose-800", text: "text-white",
    hint: "Collision, choc, incendie, fuite, quasi-accident… : déclaré tout de suite, photos à compléter ensuite",
    requiresClosure: false },
  // Maintenance V5 (§12) : lavage, jamais une panne ; indisponibilité seulement si réelle
  { id: "lavage", label: "Lavage", icon: Droplet,
    bgGradient: "from-sky-600 to-sky-700", bg: "bg-sky-600",
    border: "border-sky-700", text: "text-white",
    hint: "Lavage du matériel (opérateur, type) ; cocher « indisponible » seulement si le matériel ne peut pas travailler",
    requiresClosure: false },
  // Lot RH2 (cahier RH V2.0, §14) : dommage de pneu ; la Maintenance reste la source de l'événement technique
  { id: "incident_pneu", label: "Incident pneu", icon: AlertCircle,
    bgGradient: "from-rose-600 to-rose-700", bg: "bg-rose-600",
    border: "border-rose-700", text: "text-white",
    hint: "Crevaison, éclatement, coupure… : type, position, photo et circonstances (le conducteur est rattaché par les Opérations)",
    requiresClosure: false },
  // Avenant V94 (§3) : tout achat passe par Maintenance > Demandes d'achat ; le type reste pour l'historique
  { id: "achat", label: "Achat hors stock", icon: ShoppingCart, cache: true,
    bgGradient: "from-purple-700 to-purple-800", bg: "bg-purple-700",
    border: "border-purple-800", text: "text-white",
    hint: "Achat consommé directement, qui n'entre pas dans le stock (montant en FCFA)",
    requiresClosure: false },
];

// Types d'intervention qui reçoivent un ordre de travail (OT) numéroté
const OT_TYPES = ["panne", "reparation", "vidange"];

const TachesContexte = createContext({ peutAgir: () => true, onModifier: null, onDetail: null, gerePanne: false });
/** Toucher une carte ouvre sa fiche détaillée, sauf sur un bouton, un lien ou un champ de la carte */
/** v506 : lignes du détail d'un chiffre (une saisie de la Maintenance → sa fiche) */
const ligneSaisieDetail = (e, onDetail) => ({
  cle: e.id,
  titre: `${EVENT_TYPES.find((t) => t.id === e.type)?.label || e.type || "Saisie"}${e.camion ? ` · ${e.camion}` : ""}${e.piece ? ` · ${e.piece}` : ""}`,
  sous: [typeof e.ts === "string" ? e.ts.slice(0, 16).replace("T", " ").split(" ").map((x, k) => (k ? x : x.split("-").reverse().join("/"))).join(" ") : "", e.site, String(e.maintenancier || "").split(" (")[0], e.description].filter(Boolean).join(" · "),
  valeur: e.montant ? `${Math.round(Number(e.montant) || 0).toLocaleString("fr-FR")} F` : undefined,
  onClick: onDetail ? () => onDetail(e) : undefined,
});
const lignesSaisiesDetail = (liste, onDetail) => [...liste].sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || ""))).map((e) => ligneSaisieDetail(e, onDetail));
const ouvrirSiCarte = (onDetail, entry) => (e) => { if (!onDetail || e.target.closest("button, a, input, select, textarea, label")) return; onDetail(entry); };

// Sorties de stock : doivent être validées par l'admin avant de décrémenter le stock
const OUTFLOW_TYPES = ["piece_changee", "rebut"];

// Types pour lesquels on relève les compteurs du camion (km / heures moteur)
const COUNTER_TYPES = ["releve_compteur", "panne", "reparation", "maintenance_journaliere", "vidange", "attente_piece", "piece_changee"];

const OT_NATURES = ["Correctif", "Préventif"];

// Signature tracée au doigt (réponse de David du 16/10/2026) : fermeture d'une intervention (`signature_fermeture`)
// et mouvements de stock (`signature` : pièce changée, mise au rebut, pièce reçue, réception dans l'onglet Stock)
const TYPES_SIGNES = ["piece_changee", "rebut", "piece_recue"];
const signatureDe = (image, nom) => (image ? { image, nom, at: new Date().toISOString() } : null);

// Achat répété (rapport d'évolution du 15/10/2026) : même pièce pour le même engin dans les 90 jours → motif obligatoire,
// repris dans la Caisse (la Direction technique et le HSE sont prévenus) ; les éléments filtrants ne sont pas concernés
const JOURS_REPETITION_ACHAT = 90;
const estFiltrant = (piece) => /filtr|d[ée]canteur/i.test(String(piece || ""));
function achatsRepetesMaintenance(entries, { piece, camion, id }) {
  if (!piece || !camion || estFiltrant(piece)) return [];
  const debut = Date.now() - JOURS_REPETITION_ACHAT * 86400000;
  const ms = (t) => (typeof t === "string" ? Date.parse(t) || 0 : typeof t?.seconds === "number" ? t.seconds * 1000 : 0);
  const cle = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  return entries.filter((e) => e.id !== id && cle(e.piece) === cle(piece) && enginId(e.camion) === enginId(camion)
    && (e.type === "achat" || (e.type === "piece_changee" && e.provenance === "achat_direct"))
    && e.validation_achat !== "rejetee" && e.validation !== "rejetee" && ms(e.ts) >= debut);
}

// Appoint pendant la maintenance journalière (rapport d'évolution du 15/10/2026) : liquide à choisir, quantité en litres facultative
const LIQUIDES_APPOINT = ["Huile moteur", "Huile hydraulique", "Huile de boîte / pont", "Liquide de refroidissement", "Liquide de frein", "AdBlue", "Autre"];
const litres = (v) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return v === "" || v == null || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
};
const libelleAppoints = (l) => (l || []).map((a) => `${a.liquide}${a.litres ? ` ${String(a.litres).replace(".", ",")} L` : ""}`).join(" · ");
const OT_PRIORITES = ["Normale", "Urgente"];


const STATUSES = [
  { id: "en_cours", label: "En cours", icon: Hourglass, color: "bg-ls-orange-500 text-white" },
  { id: "en_attente", label: "En attente", icon: Clock, color: "bg-slate-400 text-white" },
  { id: "termine", label: "Terminé", icon: CheckCircle2, color: "bg-emerald-500 text-white" },
];

// ⚠️ CODE ADMIN — À CHANGER : c'est le code secret que Leonie utilise pour
// valider les sorties de pièces, supprimer sans limite et faire les contrôles.
const ADMIN_PIN = "1955";
// Recherche sans majuscules ni accents, plusieurs mots, plaques sans tirets (formation du 19/10/2026, point 16)
const contient = (texte, q) => correspondRecherche({ libelle: texte }, q);

// Délai au-delà duquel un maintenancier ne peut plus supprimer (24 h, en ms)
const DELETE_LOCK_MS = 24 * 60 * 60 * 1000;

/** Un enregistrement est-il verrouillé pour la suppression par un maintenancier ? */
const isDeleteLocked = (entry) => {
  if (!entry?.ts) return false;
  return Date.now() - new Date(entry.ts).getTime() > DELETE_LOCK_MS;
};

/** Une sortie de pièce (pièce changée ou rebut) est-elle en attente de validation ? */
const isPendingValidation = (entry) =>
  OUTFLOW_TYPES.includes(entry?.type) && entry?.validation !== "validee" && entry?.validation !== "rejetee";

/** Cette sortie fait-elle baisser le stock ? (pas le cas d'une pièce achetée directement) */
const isStockOutflow = (entry) =>
  entry?.type === "rebut" || (entry?.type === "piece_changee" && entry?.provenance !== "achat_direct");

const COMMON_PARTS = [
  "Pneu", "Chambre à air", "Jante", "Filtre à air", "Filtre à huile",
  "Filtre à gasoil", "Décanteur", "Bidon huile moteur", "Bidon huile vérin",
  "Bidon huile frein", "Ferado", "Plaquette de frein", "Mâchoire",
  "Tambour de frein", "Disque d'embrayage", "Plateau d'embrayage",
  "Butée d'embrayage", "Ressort / Lame de ressort", "Axe de ressort",
  "Silentbloc", "Rotule", "Tirant", "Vérin de direction", "Croix de cardan",
  "Cardan", "Courroie", "Pompe à eau", "Radiateur", "Durite",
  "Liquide de refroidissement", "Joint", "Joint spi", "Garniture",
  "Batterie", "Alternateur", "Démarreur", "Ampoule", "Feu arrière",
  "Feu stop", "Clignotant", "Phare", "Câble électrique", "Fusible",
  "Klaxon", "Rétroviseur", "Pare-brise", "Bouchon de roue", "Clé de roue",
  "Bip de recul", "Tuyau / Flexible", "Graisse", "Colle Bostik", "Autre pièce",
];

// Catégories / types de pièce ou matériel (pour le stock)
const PART_CATEGORIES = [
  "Pneumatique",
  "Freinage",
  "Embrayage",
  "Suspension",
  "Direction",
  "Transmission / Pont",
  "Refroidissement",
  "Électrique / Batterie",
  "Filtration",
  "Huiles & lubrifiants",
  "Carrosserie",
  "Joints & garnitures",
  "Outillage",
  "Consommables",
  "Autre",
];

// Check-list de la maintenance journalière (préventive)
// Le maintenancier coche chaque étape qu'il a vérifiée/réalisée.
const DAILY_CHECKLIST = [
  { group: "Niveaux", items: [
    { id: "niveau_huile", label: "Niveau d'huile moteur" },
    { id: "niveau_eau", label: "Niveau eau / liquide de refroidissement" },
    { id: "niveau_frein", label: "Niveau liquide de frein" },
    { id: "niveau_direction", label: "Niveau direction assistée" },
    { id: "niveau_gasoil", label: "Niveau gasoil" },
    { id: "niveau_lave_glace", label: "Niveau lave-glace" },
  ]},
  { group: "Pneumatiques", items: [
    { id: "pression_pneus", label: "Pression des pneus" },
    { id: "usure_pneus", label: "État / usure des pneus" },
    { id: "ecrous_roues", label: "Serrage des écrous de roue" },
  ]},
  { group: "Freinage & direction", items: [
    { id: "frein_service", label: "Frein de service" },
    { id: "frein_parking", label: "Frein de parking / à main" },
    { id: "frein_moteur", label: "Frein moteur" },
    { id: "direction", label: "Direction (jeu, fluidité)" },
  ]},
  { group: "Éclairage & signalisation", items: [
    { id: "phares", label: "Phares (codes / route)" },
    { id: "clignotants", label: "Clignotants" },
    { id: "feux_stop", label: "Feux stop" },
    { id: "feux_recul", label: "Feux de recul" },
    { id: "gyrophare", label: "Gyrophare (si équipé)" },
    { id: "klaxon", label: "Klaxon" },
  ]},
  { group: "Cabine & sécurité", items: [
    { id: "essuie_glaces", label: "Essuie-glaces" },
    { id: "retroviseurs", label: "Rétroviseurs" },
    { id: "ceinture", label: "Ceinture de sécurité" },
    { id: "extincteur", label: "Extincteur / triangle / gilet" },
    { id: "docs_bord", label: "Documents de bord" },
  ]},
  { group: "Lavage", items: [
    { id: "lavage_exterieur", label: "Lavage extérieur" },
    { id: "lavage_cabine", label: "Nettoyage cabine" },
    { id: "lavage_moteur", label: "Lavage moteur / châssis" },
  ]},
  { group: "Inspection visuelle", items: [
    { id: "fuites", label: "Aucune fuite (huile, gasoil, liquides)" },
    { id: "batterie", label: "Batterie (cosses, fixation)" },
    { id: "carrosserie", label: "Carrosserie / benne / citerne" },
    { id: "attelage", label: "Sellette d'attelage (si semi-remorque)" },
    { id: "echappement", label: "Système d'échappement" },
  ]},
];

// Formation du 19/10/2026 (point 13) : options de la maintenance journalière (cochent leurs éléments de la check-list)
const PRESTATIONS_JOUR = [
  { id: "lavage", label: "Lavage", groupe: "Lavage" },
  { id: "pneus", label: "Vérification des pneus", groupe: "Pneumatiques" },
  { id: "niveaux", label: "Vérification des niveaux", groupe: "Niveaux" },
  { id: "freins", label: "Vérification des freins", groupe: "Freinage & direction" },
];
// Types de dépannage d'une panne ou d'une réparation (point 13 : soudure et électricité ajoutées)
const TYPES_DEPANNAGE = ["Mécanique", "Électricité", "Soudure", "Pneumatique", "Hydraulique", "Carrosserie", "Autre"];
// Saisie groupée (point 13) : plusieurs engins en une saisie, une fiche par engin
// Vidange et panne ajoutées le 01/01/2027 (Mme SOULAMA : « pour vidange ou panne possibilité de sélectionner plusieurs objets ») :
// compteur de chaque engin pour la vidange, chauffeur de chaque engin pour la panne
const TYPES_GROUPABLES = ["maintenance_journaliere", "lavage", "reparation", "vidange", "panne"];
/** Unité du compteur d'un engin pour la saisie groupée : "km", "heures" ou null (attelage) */
const uniteCompteurEngin = (c) => { const e = getEngin(c); if (e && !e.compteur) return null; return e?.compteur === "h" ? "heures" : "km"; };
// Saisie en étapes (demandes de David du 10/11/2026) : panne, réparation, journalière (v279), puis tous les types (v280)
// Étape 1 : types rangés par famille (v281) ; un type visible absent d'ici tombe dans le dernier groupe
const GROUPES_TYPES = [
  { titre: "Interventions", Icone: Wrench, teinte: "bleu", ids: ["panne", "reparation", "maintenance_journaliere", "vidange", "lavage"] },
  { titre: "Incidents", Icone: ShieldAlert, teinte: "rose", ids: ["accident", "incident_pneu"] },
  { titre: "Stock et administratif", Icone: Boxes, teinte: "orange", ids: ["piece_changee", "piece_recue", "rebut", "attente_piece", "releve_compteur", "document_admin"] },
];
const ETAPES_SAISIE = [
  { n: 1, titre: "Type", sous: "Que s’est-il passé ?", Icone: LayoutGrid, teinte: "bleu" },
  { n: 2, titre: "Engin", sous: "Engin et lieu", Icone: TruckIcon, teinte: "orange" },
  { n: 3, titre: "Détails", sous: "Ce qui a été fait", Icone: ListChecks, teinte: "violet" },
  { n: 4, titre: "Envoi", sous: "Photo, signature, récapitulatif", Icone: Save, teinte: "vert" },
];

// Check-list de la vidange (huiles + filtres + vérifications)
const VIDANGE_CHECKLIST = [
  { group: "Vidanges effectuées", items: [
    { id: "v_huile_moteur", label: "Vidange huile moteur" },
    { id: "v_boite", label: "Vidange boîte de vitesses" },
    { id: "v_pont", label: "Vidange pont arrière / différentiel" },
    { id: "v_direction", label: "Vidange direction assistée" },
    { id: "v_refroidissement", label: "Vidange liquide de refroidissement" },
  ]},
  { group: "Filtres remplacés", items: [
    { id: "f_huile", label: "Filtre à huile" },
    { id: "f_gasoil", label: "Filtre à gasoil" },
    { id: "f_air", label: "Filtre à air" },
    { id: "f_habitacle", label: "Filtre habitacle / cabine" },
    { id: "f_decanteur", label: "Décanteur / pré-filtre eau" },
  ]},
  { group: "Compléments & contrôles", items: [
    { id: "graissage", label: "Graissage (cardans, axes, points de graissage)" },
    { id: "bouchon_serre", label: "Bouchon de vidange serré + joint neuf" },
    { id: "niveau_apres", label: "Niveau d'huile vérifié après remplissage" },
    { id: "test_fuites", label: "Vérification d'absence de fuite après essai" },
    { id: "test_moteur", label: "Essai moteur (pas de bruit ni fumée anormale)" },
  ]},
];

// =====================================================================
// HELPERS
// =====================================================================
const fmtFCFA = (n) =>
  n == null ? "—" : new Intl.NumberFormat("fr-FR").format(n) + " FCFA";

const fmtDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
};

const fmtDateShort = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "2-digit",
  });
};

const fmtDuration = (msOrMin, isMin = false) => {
  if (msOrMin == null || msOrMin === "") return "—";
  const min = isMin ? Number(msOrMin) : Math.floor(Number(msOrMin) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh === 0 ? `${d}j` : `${d}j ${rh}h`;
};

const elapsedSince = (iso) => {
  if (!iso) return null;
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, diff);
};

const isOpen = (entry) => {
  if (!entry) return false;
  const typeObj = EVENT_TYPES.find((t) => t.id === entry.type);
  if (!typeObj?.requiresClosure) return false;
  return entry.statut !== "termine";
};

const fmtNum = (n) => new Intl.NumberFormat("fr-FR").format(n);

/** Garde uniquement les chiffres d'une saisie ("245 300 km" → 245300), null si vide */
const toNum = (v) => {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits === "" ? null : Number(digits);
};

/** Prochain numéro d'OT de l'année : OT-2026-0001, OT-2026-0002… */
const nextOtNumber = (entries) => {
  const prefix = `OT-${new Date().getFullYear()}-`;
  const max = entries.reduce((m, e) => {
    if (typeof e.ot_numero !== "string" || !e.ot_numero.startsWith(prefix)) return m;
    return Math.max(m, Number(e.ot_numero.slice(prefix.length)) || 0);
  }, 0);
  return prefix + String(max + 1).padStart(4, "0");
};

/** Dernier relevé connu d'un compteur ("km" ou "heures") pour un camion */
const lastCounter = (entries, camion, field) => {
  if (!camion) return null;
  let best = null;
  for (const e of entries) {
    if (e[field] == null || enginId(e.camion) !== enginId(camion)) continue;
    if (!best || String(e.ts || "") > String(best.ts || "")) best = e;
  }
  return best ? { value: Number(best[field]), ts: best.ts } : null;
};

/** Montant d'achat d'une entrée (achat, entrée en stock, pièce achetée directement) */
const achatMontant = (e) => {
  if (e.type === "achat" || e.type === "piece_recue") return Number(e.montant) || 0;
  if (e.type === "piece_changee" && e.provenance === "achat_direct") return Number(e.montant) || 0;
  return 0;
};

/** Quantité d'un achat (1 si non renseignée) */
const quantiteAchat = (e) => Math.max(1, Number(e.quantite) || 1);
/** Prix unitaire d'un achat : enregistré (entrée en stock), sinon montant total ÷ quantité */
const prixUnitaireAchat = (e) => {
  if (Number(e.prix_unitaire) > 0) return Number(e.prix_unitaire);
  const total = achatMontant(e);
  return total ? Math.round(total / quantiteAchat(e)) : 0;
};

const sumDepenses = (e) =>
  (Array.isArray(e.ot_depenses) ? e.ot_depenses : []).reduce((s, d) => s + (Number(d.montant) || 0), 0);

/** Pièces sorties rattachées à un OT (hors sorties refusées) */
const otPieces = (entries, otNumero) =>
  otNumero
    ? entries.filter((e) => e.ot_numero === otNumero && e.type === "piece_changee" && e.validation !== "rejetee")
    : [];

// =====================================================================
// MAIN COMPONENT
// =====================================================================
/** Vues Maintenance ouvrables par un lien (« /?vue=dispo ») */
const VUES_LIEN = ["plan_entretien", "bons_intervention", "dispo", "journal", "pieces", "rapports", "pneus", "entretien", "administratif", "sites", "tickets", "direction_pieces", "chauffeurs_pannes", "pannes_categories", "flotte"];
export default function App() {
  const [view, setView] = useVuePersistante("maintenance", () => {
    // Lien d'une notification Maintenance (ex. « /?vue=dispo ») : ouvre directement la vue
    const v = LIEN_ENTRANT.get("vue");
    return VUES_LIEN.includes(v) ? v : "home";
  }, { exclure: ["new"], impose: VUES_LIEN.includes(LIEN_ENTRANT.get("vue")) && (!LIEN_ENTRANT.get("module") || LIEN_ENTRANT.get("module") === "maintenance") ? LIEN_ENTRANT.get("vue") : null });
  // Maintenance V5 : fiche de diagnostic ouverte (panne)
  const [ficheDiagId, setFicheDiagId] = useState(null);
  // Maintenance V5, lot M2 : demande de pièces ouverte depuis une panne (préremplie)
  const [piecesPreset, setPiecesPreset] = useState(null);
  // Demande de pièce lancée depuis l'espace atelier : la fermeture ramène à l'espace atelier
  const [retourAtelier, setRetourAtelier] = useState(false);
  const [piecesOuvrir, setPiecesOuvrir] = useState(null);
  const [ficheRapport, setFicheRapport] = useState(null);
  const [piecesReferentiel, setPiecesReferentiel] = useState(false);
  // Stock général (v394) : rayon et magasin choisis, gardés au rafraîchissement
  const lireStock = () => { try { return JSON.parse(sessionStorage.getItem("ls-vue-mnt-rayon") || "null") || {}; } catch { return {}; } };
  const [stockChoix, setStockChoix] = useState(() => { const v = lireStock(); return typeof v === "string" ? { rayon: v } : v; });
  const ouvrirStock = (rayon, site, onglet) => {
    const v = { rayon: rayon || null, site: site || null };
    setStockChoix(v);
    try { sessionStorage.setItem("ls-vue-mnt-rayon", JSON.stringify(v)); sessionStorage.setItem("ls-vue-mnt-stock", JSON.stringify(onglet || "articles")); } catch { /* rien */ }
    setView("stock");
  };
  const [accueilCle, setAccueilCle] = useState(0); // « Accueil » de la barre du bas : retour aux 4 portes
  const [entries, setEntries] = useState([]);
  const [stock, setStock] = useState([]);
  const [meChoisi, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [closeTarget, setCloseTargetBrut] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  // Fiche détaillée d'une activité (demande de Léonie du 18/10/2026)
  const [ficheId, setFicheId] = useState(null);
  // Fiche d'une panne ouverte depuis n'importe quel écran (v535)
  const [panneRef, setPanneRef] = useState(null);
  useEffect(() => {
    const f = (e) => { if (e?.detail) setPanneRef(e.detail); };
    window.addEventListener(EVT_PANNE, f);
    return () => window.removeEventListener(EVT_PANNE, f);
  }, []);
  const [otTargetId, setOtTargetId] = useState(null);
  const [newPreset, setNewPreset] = useState(null);
  const [parcTab, setParcTab] = useState("compteurs");
  const [pneus, setPneus] = useState({});
  const [journalPneus, setJournalPneus] = useState([]);
  const [adminPin, setIsAdmin] = useState(
    () => sessionStorage.getItem("ls-admin") === "1"
  );
  const [pinModal, setPinModal] = useState(false);
  // Connexion individuelle : session (undefined = en cours), annuaire public (undefined = en cours)
  const [sessionVraie, setSession] = useState(undefined);
  // Vision d'un collaborateur (v543) : la Direction voit l'application comme lui, en consultation seulement.
  // `session` = celle du collaborateur pendant la vision : modules, accueil, première page et listes sont les siens.
  const [voir, setVoir] = useState(() => cibleVoirComme());
  useEffect(() => surChangementVoirComme(() => { setVoir(cibleVoirComme()); setModule(null); }), []);
  const [compteVu, setCompteVu] = useState(undefined);
  const uidVu = voir?.uid;
  useEffect(() => { setCompteVu(undefined); return uidVu ? suivreMonCompte(uidVu, (c) => setCompteVu(c || null)) : undefined; }, [uidVu]);
  const visionValide = !!voir && !!sessionVraie && peutVoirComme(sessionVraie) && voir.par === sessionVraie.uid;
  // Un autre compte connecté (ou la déconnexion) arrête la vision
  useEffect(() => { if (voir && sessionVraie !== undefined && !visionValide) arreterVoirComme(); }, [voir, sessionVraie, visionValide]);
  const session = useMemo(
    () => (visionValide ? sessionDuCompte(voir.uid, compteVu || { nom: voir.nom }) : sessionVraie),
    [visionValide, voir, compteVu, sessionVraie]
  );
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [annuaire, setAnnuaire] = useState(undefined);
  const [activation, setActivation] = useState(false);
  const [module, setModule] = useState(() => {
    // Lien d'une notification (ex. « /?module=pointage ») : ouvre directement le module
    const demande = LIEN_ENTRANT.get("module");
    if (demande) return demande;
    // Lien vers son propre accueil (« /?espace=dossier », « /?espace=intervention&id=… ») : l'accueil de la personne
    if (LIEN_ENTRANT.get("espace")) return null;
    try { return sessionStorage.getItem("ls-module"); } catch { return null; }
  });
  // Pointage : accès selon les équipes des sites en service (lu après connexion)
  const [configPointage, setConfigPointage] = useState(null);
  const [equipesPointage, setEquipesPointage] = useState([]);
  const [monCompte, setMonCompte] = useState(null);
  // RH : RAF, Direction, support et personnes habilitées (rh_config/config)
  const [configRH, setConfigRH] = useState(null);
  // Opérations : Direction, RAF, support et rôles Opérations (ops_config/config)
  const [configOps, setConfigOps] = useState(null);
  const [configParametres, setConfigParametres] = useState(null);
  const [menuOuvert, setMenuOuvert] = useState(false);
  // Synthèse des notifications (demande de Mme SOULAMA du 21/10/2026)
  const [notifsOuvert, setNotifsOuvert] = useState(false);
  // « Mon dossier administratif » ouvert depuis l'accueil général (22/12/2026 : accessible à tout moment pour tout salarié)
  const [dossierOuvert, setDossierOuvert] = useState(false);
  // Lien d'une notification « /?notifications=retard » (lecture au bout de 24 h, 21/12/2026) : ouvre la synthèse filtrée
  const sessionPrete = !!session;
  useEffect(() => {
    if (!sessionPrete) return;
    const f = consommerLien("notifications");
    if (f) { ouvrirNotificationsFiltre(f); setNotifsOuvert(true); }
  }, [sessionPrete]);
  const [pendingPhotos, setPendingPhotos] = useState(0);
  const [notifStatut, setNotifStatut] = useState(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const [pushToken, setPushToken] = useState(() => {
    try { return localStorage.getItem("ls-push-token"); } catch { return null; }
  });

  // Mode « comptes » dès qu'au moins un compte existe : identité et droits viennent de la session.
  // Sinon (avant la bascule) : ancien fonctionnement, nom choisi dans la liste + code admin.
  const modeComptes = Array.isArray(annuaire) && annuaire.length > 0;
  if (modeComptes) definirPersonnel(annuaire);
  SITES = tousLesSites(sitesAjoutes);
  const me = modeComptes ? (session ? nomActuel(session.nom) : null) : meChoisi;
  const isAdmin = modeComptes ? session?.roleMaintenance === "responsable" : adminPin;
    // Accueil par profil (v400) : photo des Lions de LS et « Je suis… » avant la connexion
  const [profilVisite, setProfilVisite] = useState(() => profilDeLaVisite());
  const [, setPointageTic] = useState(0);
  // Confirmation du numéro Wave (v582) : demandée à l'entrée tant qu'elle n'est pas faite ; lien d'une notification ou
  // bouton du dossier administratif l'ouvrent aussi
  const [waveOuvert, setWaveOuvert] = useState(false);
  const [waveTic, setWaveTic] = useState(0);
  const [clocheTic, setClocheTic] = useState(0);
  useEffect(() => {
    const ouvrir = () => setWaveOuvert(true);
    window.addEventListener("ls-confirmer-wave", ouvrir);
    return () => window.removeEventListener("ls-confirmer-wave", ouvrir);
  }, []);
  useEffect(() => { if (sessionPrete && consommerLien("wave")) setWaveOuvert(true); }, [sessionPrete]);
  useEffect(() => { if (session === null) setProfilVisite(profilDeLaVisite()); }, [session]);
  // Formation du 19/10/2026 (point 3) : service financier sans rôle Maintenance (ou rôle « consultation ») = consultation seule
  const lectureSeule = modeComptes && !!session && (!session.roleMaintenance || session.roleMaintenance === "consultation");
  const [ouverture, setOuverture] = useState(0);
  const changerModuleBrut = (m) => {
    setModule(m);
    try { m ? sessionStorage.setItem("ls-module", m) : sessionStorage.removeItem("ls-module"); } catch {}
  };
  // Flèche « retour » (16/12/2026) : changer de module est noté, le retour rouvre le module d'avant
  const choisirModule = (m) => { noterPas("__module", module ?? null, m ?? null); changerModuleBrut(m); };
  useEffect(() => enregistrerSetter("__module", changerModuleBrut), []);
  // Bouton « Accueil » des en-têtes : l'accueil de la personne (et les 4 portes de la Maintenance)
  useEffect(() => {
    const allerAccueilApp = () => {
      try { sessionStorage.removeItem("ls-vue-mnt-porte"); } catch { /* rien */ }
      setAccueilCle((n) => n + 1);
      setView("home");
      setMenuOuvert(false);
      setNotifsOuvert(false);
      choisirModuleRef.current(null);
      window.scrollTo(0, 0);
    };
    // Ouvrir un module depuis un écran (« Rations à rétablir » depuis Pointage > Rations, 20/12/2026)
    const ouvrirModuleApp = (e) => { if (e?.detail) { setMenuOuvert(false); choisirModuleRef.current(e.detail); } };
    window.addEventListener("ls-accueil", allerAccueilApp);
    window.addEventListener("ls-ouvrir-module", ouvrirModuleApp);
    return () => { window.removeEventListener("ls-accueil", allerAccueilApp); window.removeEventListener("ls-ouvrir-module", ouvrirModuleApp); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choisirModuleRef = useRef(choisirModule);
  choisirModuleRef.current = choisirModule;
  // L'adresse suit le module ouvert (09/11/2026) : un rafraîchissement rouvre ce module, pas celui d'un ancien lien
  useEffect(() => {
    try {
      module ? sessionStorage.setItem("ls-module", module) : sessionStorage.removeItem("ls-module");
      const voulu = module ? `/?module=${encodeURIComponent(module)}` : "/";
      if (window.location.pathname + window.location.search !== voulu) window.history.replaceState(window.history.state, "", voulu);
    } catch { /* navigateur ancien */ }
  }, [module]);
  // Première page selon le service (Mme SOULAMA, 19/12/2026) : plus de choix du site à l'entrée ; après la connexion, chacun
  // arrive une fois sur la première page de son service (Opérations, Caisse, HSE, RH aujourd'hui, Maintenance). Le calcul est
  // fait plus bas dans le rendu (arriveeServiceRef) ; cet effet l'applique une seule fois par connexion (clé « ls-vue-… »).
  const arriveeServiceRef = useRef(null);
  const [compteLu, setCompteLu] = useState(false);
  useEffect(() => {
    const a = arriveeServiceRef.current;
    if (!a?.pret) return;
    try {
      if (sessionStorage.getItem("ls-vue-arrivee-service")) return;
      sessionStorage.setItem("ls-vue-arrivee-service", "1");
      if (LIEN_ENTRANT.get("module") || LIEN_ENTRANT.get("espace") || (a.moduleOuvert && !a.cible?.toujours) || !a.cible) return;
      if (a.cible.vue) sessionStorage.setItem(`ls-vue-${a.cible.module}`, JSON.stringify(a.cible.vue));
    } catch { return; }
    choisirModuleRef.current(a.cible.module);
  });

  const uidSession = session?.uid;
  useEffect(() => (uidSession ? suivreConfigPointage(setConfigPointage) : undefined), [uidSession]);
  useEffect(() => (uidSession ? suivreMonCompte(uidSession, (c) => { setMonCompte(c); setCompteLu(true); }) : undefined), [uidSession]);
  useEffect(() => (uidSession ? suivreEquipes(setEquipesPointage) : undefined), [uidSession]);
  // Planning → Pointage (04/11/2026) : une personne planifiée sous le nom de son compte ouvre le Pointage
  const [monPlanning, setMonPlanning] = useState(null);
  const nomSession = session?.nom || "";
  useEffect(() => (uidSession && nomSession ? suivreMonPlanning(nomSession, setMonPlanning) : undefined), [uidSession, nomSession]);
  useEffect(() => (uidSession ? suivreConfigRH(setConfigRH) : undefined), [uidSession]);
  useEffect(() => (uidSession ? suivreConfigOps(setConfigOps) : undefined), [uidSession]);
  useEffect(() => (uidSession ? suivreConfigParametres(setConfigParametres) : undefined), [uidSession]);
  // Registre modifiable du parc (v184) : appliqué partout dès qu'il change
  useEffect(() => (uidSession ? suivreRegistreParc() : undefined), [uidSession]);
  // v374 : listes de camions déjà affichées mises à jour quand le registre change
  const [, setVersionParc] = useState(0);
  useEffect(() => surChangementParc(() => setVersionParc((v) => v + 1)), []);
  // Intervenants externes enregistrés (v601) : listes des maintenanciers tenues à jour
  useEffect(() => (uidSession ? suivreIntervenantsExternes() : undefined), [uidSession]);
  useEffect(() => surChangementExternes(() => setVersionParc((v) => v + 1)), []);

  // Compte les photos en attente d'envoi
  const refreshPending = async () => {
    setPendingPhotos(await countPendingPhotos());
  };

  // Envoie les photos en attente (au démarrage si en ligne, et à chaque retour réseau)
  const syncPendingPhotos = async () => {
    if (!navigator.onLine) return;
    const before = await countPendingPhotos();
    if (before === 0) return;
    showToast(`Envoi de ${before} photo${before > 1 ? "s" : ""} en attente…`, "info");
    await flushPendingPhotos();
    const after = await countPendingPhotos();
    setPendingPhotos(after);
    if (after === 0) showToast("Toutes les photos sont synchronisées ✓");
  };

  useEffect(() => {
    refreshPending();
    syncPendingPhotos();
  }, []);

  const enterAdmin = (pin) => {
    if (pin === ADMIN_PIN) {
      setIsAdmin(true);
      sessionStorage.setItem("ls-admin", "1");
      setPinModal(false);
      showToast("Mode administrateur activé ✓");
      return true;
    }
    showToast("Code incorrect", "err");
    return false;
  };

  const demanderDroits = () => {
    if (modeComptes) showToast("Réservé aux responsables (rôle attribué par la Direction)", "err");
    else setPinModal(true);
  };

  const exitAdmin = () => {
    setIsAdmin(false);
    sessionStorage.removeItem("ls-admin");
    showToast("Mode administrateur désactivé");
  };

  useEffect(() => {
    const saved = localStorage.getItem("ls-me");
    if (saved) setMe(nomActuel(saved));
  }, []);

  useEffect(() => suivreSession(setSession), []);
  // Pointages gardés sur le téléphone : au démarrage, au retour du réseau et toutes les 2 minutes (le signal « en ligne » ne suffit pas sur réseau faible)
  useEffect(() => {
    if (!session?.uid) return undefined;
    const envoyer = async () => {
      const r = await synchroniserPointage(session.uid);
      if (r?.envoyes) showToast(r.nonRetenues.length ? `⚠ Pointage hors connexion non retenu : ${r.nonRetenues[0]}` : `✅ ${r.envoyes} pointage(s) envoyé(s)`, r.nonRetenues.length ? "err" : "ok");
    };
    envoyer();
    window.addEventListener("online", envoyer);
    const minuterie = setInterval(envoyer, 120000);
    return () => { window.removeEventListener("online", envoyer); clearInterval(minuterie); };
  }, [session?.uid]);
  useEffect(() => suivreAnnuaire(setAnnuaire), []);
  // Formation du 19/10/2026 (point 12) : chauffeur concerné d'une intervention pneumatique, pris dans la liste du personnel
  const [personnelMnt, setPersonnelMnt] = useState(null);
  useEffect(() => (session?.uid ? suivrePersonnel(setPersonnelMnt) : undefined), [session?.uid]);
  const chauffeursMnt = useMemo(() => personnesOps(personnelMnt?.personnel || [], []).filter(estChauffeur).map((p) => p.nom).sort(), [personnelMnt]);
  // Superviseurs et responsables : conducteurs possibles des véhicules de service (21/12/2026)
  const encadrementMnt = useMemo(() => personnesOps(personnelMnt?.personnel || [], []).filter((p) => estEncadrementVehicule(p) && !estChauffeur(p)).map((p) => p.nom).sort(), [personnelMnt]);
  // Un superviseur ne se déclare jamais maintenancier (26/12/2026)
  const indexEncadrementRep = useMemo(() => indexEncadrement({ personnel: personnelMnt?.personnel || [],
    comptes: monCompte ? [{ nom: monCompte.nom || session?.nom, poste: monCompte.poste, categorie: monCompte.categorie }] : [], cfgOps: configOps || {} }),
  [personnelMnt, monCompte, configOps, session?.nom]);
  definirEncadrementRep(indexEncadrementRep);
  const encadrementRep = useMemo(() => [...new Set([...encadrementMnt, ...indexEncadrementRep.values()])], [encadrementMnt, indexEncadrementRep]);
  // Qui a réparé une panne (21/12/2026) : la Maintenance de la liste du personnel, sans superviseurs ni responsables
  const maintenanciersMnt = useMemo(() => personnesOps(personnelMnt?.personnel || [], []).filter((p) => /MAINT/i.test(p.categorie) && !estEncadrementVehicule(p)).map((p) => ({ nom: p.nom, poste: p.poste })).sort((a, b) => a.nom.localeCompare(b.nom)), [personnelMnt]);
  // Sites ajoutés par l'administrateur : lisibles une fois connecté
  useEffect(() => (session?.uid ? suivreSitesAjoutes(setSitesAjoutes) : undefined), [session?.uid]);

  useEffect(() => {
    const unsub = subscribeEntries((items) => {
      setEntries(items);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeStock((items) => setStock(items));
    return () => unsub();
  }, []);

  useEffect(() => {
    const u1 = subscribePneus(setPneus);
    const u2 = subscribeJournalPneus(setJournalPneus);
    return () => { u1(); u2(); };
  }, []);

  useEffect(() => {
    const handleOnline = () => { setOnline(true); syncPendingPhotos(); };
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Refus expliqués clairement (08/11/2026) : une erreur s'ouvre dans une fenêtre qui reste affichée (« J'ai compris »)
  const [refus, setRefus] = useState(null);
  const showToast = (msg, type = "ok") => {
    if (type === "err") { setRefus(String(msg ?? "")); return; }
    setToast({ msg, type });
    if (type === "ok") direReussite(msg);
    setTimeout(() => setToast(null), 3000);
  };

  /** Envoie une photo si possible ; sinon la met en file d'attente (renvoie null) */
  const envoyerOuMettreEnAttente = async (file, id) => {
    if (navigator.onLine) {
      try {
        return await uploadPhoto(file, id);
      } catch (e) {
        console.warn("Envoi photo impossible, mise en attente :", e);
      }
    }
    try {
      await queuePhoto("entries", id, file);
      refreshPending();
    } catch (e) {
      showToast("❌ Photo non enregistrée : " + (e?.message || "erreur"), "err");
    }
    return null;
  };

  // Écriture refusée par le serveur après coup (ex. saisie faite hors-ligne)
  useEffect(() => {
    const onErreur = (ev) => {
      const { libelle, code, message } = ev.detail || {};
      const msg = `❌ Une saisie faite sans réseau a été refusée par le serveur (${libelle}) : ${code || message || "erreur inconnue"}`;
      showToast(msg, "err");
      avertir(msg);
    };
    window.addEventListener("ls-erreur-ecriture", onErreur);
    return () => window.removeEventListener("ls-erreur-ecriture", onErreur);
  }, []);

  const TYPES_CORRIGES = ["panne", "reparation", "attente_piece", "accident", "incident_pneu"];
  const handleSave = async (entry, photoFile, autres = null) => {
    const id = entry.id || newId();

    let photoURL = entry.photoURL || null;
    let photoPending = false;

    // Photo : envoi direct si réseau ; sinon (ou en cas d'échec) elle est gardée
    // sur le téléphone et envoyée automatiquement au retour de la connexion.
    if (photoFile) {
      photoURL = await envoyerOuMettreEnAttente(photoFile, id);
      photoPending = !photoURL;
    }

    // Correction orthographique automatique des tickets (LanguageTool ; texte d'origine gardé dans description_original)
    if (TYPES_CORRIGES.includes(entry.type)) entry = await corrigerChamps(entry, ["description"]);
    // Préparer l'enregistrement
    const entryToSave = { ...entry, id, photoURL, photoPending };
    if (OUTFLOW_TYPES.includes(entry.type) && !entry.validation) {
      entryToSave.validation = "en_attente";
    }
    if (isAchat(entry) && !entry.validation_achat) {
      entryToSave.validation_achat = "en_attente";
    }
    // Numéro d'ordre de travail attribué au moment de l'enregistrement
    if (OT_TYPES.includes(entry.type) && !entry.ot_numero) {
      entryToSave.ot_numero = nextOtNumber(autres ? [...entries, ...autres] : entries);
    }
    if (autres) autres.unshift(entryToSave);

    // Écriture : confirmée par le serveur, ou gardée sur le téléphone sans réseau
    let statut;
    try {
      statut = await saveEntryFS(entryToSave);
    } catch (e) {
      const msg = "❌ Échec enregistrement Firebase : " + (e?.message || "erreur inconnue");
      showToast(msg, "err");
      avertir(msg + "\n\nCode : " + (e?.code || "n/a"));
      throw e;
    }

    // Mise à jour automatique du stock (pièce reçue = entrée immédiate dans le magasin)
    const qte = Number(entry.quantite) || 0;
    if (entry.type === "piece_recue" && entry.site && entry.piece && qte > 0) {
      const emplacement = entry.emplacement || null;
      const match = stock.find((s) => s.site === entry.site && s.part === entry.piece
        && (!emplacement || (s.emplacement || null) === emplacement));
      try {
        if (match) {
          await adjustStockQuantityById(match.id, +qte, me);
          if (entry.prix_unitaire) await updateStockItem(match.id, { prix_unitaire: entry.prix_unitaire });
        } else {
          await createStockItem({
            site: entry.site, part: entry.piece, kind: "Pièce",
            category: null, serial: null, quantity: qte,
            receivedAt: entry.ts, destination: "Stock",
            emplacement, prix_unitaire: entry.prix_unitaire || null,
            camion: null, photoURL: null, updatedBy: me,
          });
        }
      } catch (e) {
        console.error("Erreur mise à jour stock :", e);
      }
    }
    // Pièce changée / rebut : le stock sera décrémenté à la validation

    // Succès confirmé par Firebase
    const msg = statut === "en_attente"
      ? "📱 Enregistré sur le téléphone — envoi automatique au retour du réseau"
      : OUTFLOW_TYPES.includes(entry.type) || isAchat(entry)
      ? "✅ Enregistré — en attente de validation"
      : entryToSave.ot_numero ? `✅ Enregistré — ordre de travail ${entryToSave.ot_numero}`
      : "✅ Enregistré dans Firebase";
    showToast(msg, statut === "en_attente" ? "info" : "ok");
    return id;
  };

  // Formation du 19/10/2026 (point 1) : suppression réservée à la Direction générale, avec motif ; copie conservée
  const peutSupprimer = !modeComptes || session?.roleCaisse === "DG" || session?.support === true;
  const handleDelete = async (id, photoURL) => {
    const entry = entries.find((e) => e.id === id);
    if (modeComptes) {
      if (!peutSupprimer) { showToast("Suppression réservée à la Direction générale", "err"); return; }
      const motif = (await demanderTexte("Motif de la suppression (gardé dans l'historique des suppressions).", { titre: "Supprimer la saisie", ok: "Supprimer", danger: true, min: 4, placeholder: "4 caractères au moins" }));
      if (!motif || motif.trim().length < 4) return;
      try { await commandeMnt("supprimerSaisie", { collection: "entries", id, motif }); showToast("Supprimé (copie conservée)"); }
      catch (e) { showToast("❌ " + messageErreur(e), "err"); }
      return;
    }
    // Verrouillage 24 h pour les maintenanciers (l'admin peut toujours corriger)
    if (!isAdmin && entry && isDeleteLocked(entry)) {
      showToast("Verrouillé : suppression impossible après 24 h", "err");
      return;
    }
    try {
      await deleteEntryFS(id, photoURL);
      showToast("Supprimé");
    } catch (e) {
      showToast("Erreur de suppression", "err");
    }
  };

  // Valider une sortie de pièce (admin) → décrémente le stock
  const handleValidateOutflow = async (entry) => {
    // Pièce achetée directement = achat : justificatif exigé. Sortie du stock : pas de facture.
    const raison = raisonRefusValidation(entry, me, { justificatif: entry.provenance === "achat_direct" });
    if (raison) {
      avertir(raison);
      return;
    }
    try {
      await saveEntryFS({
        ...entry, validation: "validee",
        validatedBy: me, validatedAt: new Date().toISOString(),
      });
    } catch (e) {
      showToast("❌ Échec validation : " + (e?.message || "erreur"), "err");
      avertir("Échec validation :\n" + (e?.message || "erreur inconnue"));
      return;
    }
    const qte = Number(entry.quantite) || 0;
    if (isStockOutflow(entry) && qte > 0) {
      // Article choisi dans le stock (n'importe quel magasin), sinon ancienne correspondance site + nom
      const stockId = entry.stockId
        || stock.find((s) => s.site === entry.site && s.part === entry.piece)?.id;
      if (stockId) {
        try { await adjustStockQuantityById(stockId, -qte, me); }
        catch (e) { console.error("Erreur maj stock:", e); }
      }
    }
    showToast(isStockOutflow(entry) ? "✅ Sortie validée — stock mis à jour" : "✅ Sortie validée");
  };

  // Relevé rapide depuis l'écran Parc (sans photo)
  const handleQuickReleve = async (engin, value) => {
    try {
      await handleSave({
        ts: new Date().toISOString(), type: "releve_compteur", maintenancier: me,
        camion: engin.id, site: null, description: null, statut: "termine",
        km: engin.compteur === "km" ? value : null,
        heures: engin.compteur === "h" ? value : null,
      });
      return true;
    } catch {
      return false;
    }
  };

  // Opération du module pneus (écriture atomique pneus + journal)
  const handleCommitPneus = async (op, photo) => {
    try {
      // Photo (pneu, DOT ou avarie) : rattachée au pneu concerné et à la ligne de journal.
      // Sans réseau, elle est mise en attente et rattachée au pneu à l'envoi.
      if (photo?.file && photo.serial) {
        const id = pneuDocId(photo.serial);
        let url = null;
        if (navigator.onLine) {
          try { url = await uploadPhoto(photo.file, `pneu-${id}`); } catch (e) { console.warn("Photo pneu :", e); }
        }
        if (!url) {
          try { await queuePhoto("pneus", id, photo.file); refreshPending(); } catch {}
        }
        op = {
          ...op,
          set: (op.set || []).map((t) => (t.serial === photo.serial ? { ...t, photoURL: url || t.photoURL || null, photoPending: !url } : t)),
          journal: (op.journal || []).map((l) => (url ? { ...l, photoURL: url } : l)),
        };
      }
      const statut = await commitPneus(op);
      showToast(statut === "en_attente"
        ? "📱 Opération pneu gardée sur le téléphone — envoi au retour du réseau"
        : "✅ Opération pneu enregistrée", statut === "en_attente" ? "info" : "ok");
      return true;
    } catch (e) {
      const msg = e?.code === "permission-denied"
        ? "Accès refusé par Firebase : les règles Firestore du module pneus doivent être publiées."
        : "Échec enregistrement : " + (e?.message || "erreur inconnue");
      showToast("❌ " + msg, "err");
      avertir(msg);
      return false;
    }
  };

  // Validation / refus d'un achat par une personne nommée
  const handleValidateAchat = async (entry) => {
    const raison = raisonRefusValidation(entry, me);
    if (raison) {
      avertir(raison);
      return;
    }
    if (await handleUpdateEntry({
      ...entry, validation_achat: "validee", achat_valide_par: me, achat_valide_le: new Date().toISOString(),
    })) showToast("✅ Achat validé");
  };

  const handleRejectAchat = async (entry, motif) => {
    if (await handleUpdateEntry({
      ...entry, validation_achat: "rejetee", achat_valide_par: me,
      achat_valide_le: new Date().toISOString(), achat_motif_refus: motif || null,
    })) showToast("Achat refusé");
  };

  // Ajout (ou remplacement) de la photo du justificatif sur une entrée existante
  const handleAddJustificatif = async (entry, file) => {
    const photoURL = await envoyerOuMettreEnAttente(file, entry.id);
    if (!photoURL) {
      // Sans réseau : la photo partira toute seule et sera rattachée à l'entrée
      await handleUpdateEntry({ ...entry, photoPending: true, justificatif_ajoute_par: me });
      showToast("📱 Justificatif gardé sur le téléphone — envoi au retour du réseau", "info");
      return;
    }
    if (await handleUpdateEntry({ ...entry, photoURL, photoPending: false, justificatif_ajoute_par: me })) {
      showToast("✅ Justificatif ajouté");
    }
  };

  // Mise à jour d'une entrée existante (ex. ajout d'une dépense sur un OT)
  // Fermeture et modification d'une tâche ouverte : réservées à son auteur (peutAgirSurTache)
  const refusTache = (entry) => showToast(`🔒 Seul(e) ${String(entry.maintenancier || "l'auteur").split(" (")[0]} (qui a ouvert la tâche) peut la modifier ou la fermer.`, "err");
  // 21/12/2026 : Loïc (suppléant de M. Boris) agit sur toutes les tâches ; une panne se ferme par « Fermer la panne »
  // (qui a réparé, date définitive, réparation complète ou non)
  const responsableTaches = isAdmin || estSuppleantMaintenance({ nom: me });
  const gerePanne = peutAffecterPanne(session, configOps || {});
  const setCloseTarget = (entry) => {
    if (entry && panneOuverte(entry) && gerePanne) { ouvrirActionPanne({ action: "fermer", id: entry.id }); return; }
    if (entry && !peutAgirSurTache(entry, me, responsableTaches)) { refusTache(entry); return; }
    setCloseTargetBrut(entry);
  };
  const ouvrirModification = (entry) => { if (!peutAgirSurTache(entry, me, responsableTaches)) { refusTache(entry); return; } setEditTarget(entry); };
  const handleUpdateEntry = async (entry) => {
    try {
      await saveEntryFS(entry);
      return true;
    } catch (e) {
      showToast("❌ Échec enregistrement : " + (e?.message || "erreur"), "err");
      return false;
    }
  };

  // Refuser une sortie de pièce (admin) → pas de mouvement de stock
  const handleRejectOutflow = async (entry) => {
    try {
      await saveEntryFS({
        ...entry, validation: "rejetee",
        validatedBy: me, validatedAt: new Date().toISOString(),
      });
      showToast("Sortie refusée");
    } catch (e) {
      showToast("❌ Échec refus : " + (e?.message || "erreur"), "err");
    }
  };

  // Cocher / décocher une pièce lors d'un contrôle
  const handleToggleControlled = async (entry) => {
    const now = !entry.controlled;
    try {
      await saveEntryFS({
        ...entry, controlled: now,
        controlledBy: now ? me : null,
        controlledAt: now ? new Date().toISOString() : null,
      });
    } catch (e) {
      showToast("❌ Échec contrôle : " + (e?.message || "erreur"), "err");
    }
  };

  const handleClose = async (entry, closeData) => {
    if (!peutAgirSurTache(entry, me, responsableTaches)) { refusTache(entry); return; }
    closeData = await corrigerChamps(closeData, ["resolution_note"]);
    const updated = {
      ...entry,
      statut: "termine",
      closed_at: closeData.closed_at,
      closed_by: closeData.closed_by,
      resolution_note: closeData.resolution_note,
      ...(closeData.resolution_note_original ? { resolution_note_original: closeData.resolution_note_original } : {}),
      signature_fermeture: closeData.signature || null,
      duration_ms: new Date(closeData.closed_at).getTime() - new Date(entry.ts).getTime(),
    };
    try {
      const statut = await saveEntryFS(updated);
      setCloseTarget(null);
      showToast(statut === "en_attente" ? "📱 Tâche fermée sur le téléphone — envoi au retour du réseau" : "✅ Tâche fermée",
        statut === "en_attente" ? "info" : "ok");
    } catch (e) {
      showToast("❌ Échec fermeture : " + (e?.message || "erreur"), "err");
      avertir("Échec fermeture :\n" + (e?.message || "erreur inconnue"));
    }
  };

  // Centre d'alertes (recalculé quand les données changent)
  const alertes = useMemo(
    () => calculerAlertes({ entries, stock, pneus, journalPneus, isAdmin }),
    [entries, stock, pneus, journalPneus, isAdmin]
  );

  const activerNotifications = async () => {
    if (typeof Notification === "undefined") return;
    setNotifStatut(await Notification.requestPermission());
  };

  // Notifications « push » : reçues même application fermée (Cloud Functions)
  const activerPush = async () => {
    try {
      // Sujets Maintenance, plus « caisse » pour les comptes Caisse (valideur suivant : functions/notifications-caisse.js)
      const token = await activerPushTelephone({
        uid: session?.uid || null, nom: me,
        sujets: [...(isAdmin ? ["pannes", "validations"] : ["pannes"]), ...(session?.roleCaisse ? ["caisse"] : [])],
      }).finally(() => typeof Notification !== "undefined" && setNotifStatut(Notification.permission));
      setPushToken(token);
      showToast("✅ Notifications activées sur ce téléphone");
    } catch (e) {
      showToast("❌ " + (e?.message || "Activation impossible"), "err");
    }
  };

  const desactiverPush = async () => {
    if (!pushToken) return;
    try {
      await deletePushToken(pushToken);
      const { getMessaging, deleteToken } = await import("firebase/messaging");
      await deleteToken(getMessaging(firebaseApp)).catch(() => {});
    } catch (e) {
      console.warn("Désactivation push :", e);
    }
    oublierPushLocal();
    setPushToken(null);
    showToast("Notifications désactivées sur ce téléphone");
  };

  // Notification sur le téléphone à l'arrivée d'une nouvelle panne saisie par quelqu'un d'autre
  // (fonctionne tant que l'application est ouverte ou en arrière-plan récent)
  const pannesConnues = React.useRef(null);
  useEffect(() => {
    if (loading) return;
    const pannes = entries.filter((e) => e.type === "panne");
    if (pannesConnues.current === null) {
      pannesConnues.current = new Set(pannes.map((e) => e.id));
      return;
    }
    pannes.forEach((e) => {
      if (pannesConnues.current.has(e.id)) return;
      pannesConnues.current.add(e.id);
      if (e.reprise || e.maintenancier === me || notifStatut !== "granted") return; // historique repris : jamais de notification
      const titre = `🚨 Panne : ${enginId(e.camion) || "engin non précisé"}`;
      const corps = [e.site, e.description, e.maintenancier && `Signalée par ${e.maintenancier.split(" (")[0]}`]
        .filter(Boolean).join("\n");
      navigator.serviceWorker?.ready
        .then((reg) => reg.showNotification(titre, { body: corps, icon: "/icon-192.png", tag: `panne-${e.id}` }))
        .catch(() => { try { new Notification(titre, { body: corps }); } catch {} });
    });
  }, [entries, loading, me, notifStatut]);

  const saveMe = (name) => {
    localStorage.setItem("ls-me", name);
    setMe(name);
  };

  const handleStockAdd = async (data, photoFile) => {
    const id = newId();
    const isOnline = navigator.onLine;
    let photoURL = null;
    let photoPending = false;
    if (photoFile) {
      if (isOnline) {
        try { photoURL = await uploadPhoto(photoFile, id); }
        catch { try { await queuePhoto("stock", id, photoFile); photoPending = true; refreshPending(); } catch {} }
      } else {
        try { await queuePhoto("stock", id, photoFile); photoPending = true; refreshPending(); } catch {}
      }
    }
    const { signature: imageSignature, ...article } = data;
    createStockItem({ ...article, id, photoURL, photoPending, updatedBy: me }).catch(() => {});
    // Trace de l'entrée en stock dans le journal des mouvements (le stock est déjà à jour)
    saveEntryFS({
      ts: data.receivedAt || new Date().toISOString(),
      type: "piece_recue", maintenancier: me, statut: "termine",
      site: data.site, piece: data.part, quantite: Number(data.quantity) || 0,
      emplacement: data.emplacement || null, prix_unitaire: data.prix_unitaire || null,
      // Avenant V94 : une entrée au Stock n'est jamais un achat repris dans la Caisse (les achats passent par une demande)
      montant: null,
      camion: data.camion || null, stockId: id, origine: "reception_stock", signature: signatureDe(imageSignature, me),
    }).catch(() => {});
    showToast(
      photoPending ? "Ajouté hors-ligne — photo envoyée au retour du réseau"
      : isOnline ? "Article ajouté au stock ✓" : "Ajouté hors-ligne — sera synchronisé"
    );
  };

  // Ajustement d'inventaire (responsables) : nouvelle quantité + motif, tracé dans le journal
  const handleStockAdjust = async (item, nouvelleQte, motif) => {
    const avant = Number(item.quantity) || 0;
    const delta = nouvelleQte - avant;
    if (!delta) return;
    adjustStockQuantityById(item.id, delta, me).catch(() => {});
    saveEntryFS({
      ts: new Date().toISOString(), type: "ajustement_stock", maintenancier: me, statut: "termine",
      site: item.site, stock_site: item.site, stockId: item.id, emplacement: item.emplacement || null,
      piece: item.part, quantite: delta, quantite_avant: avant, quantite_apres: nouvelleQte,
      description: motif,
    }).catch(() => {});
    showToast(`Stock ajusté : ${avant} → ${nouvelleQte}`);
  };

  const handleStockDelete = async (item) => {
    deleteStockItem(item.id, item.photoURL).catch(() => {});
    saveEntryFS({
      ts: new Date().toISOString(), type: "ajustement_stock", maintenancier: me, statut: "termine",
      site: item.site, stock_site: item.site, stockId: item.id, emplacement: item.emplacement || null,
      piece: item.part, quantite: -(Number(item.quantity) || 0), quantite_avant: Number(item.quantity) || 0,
      quantite_apres: 0, description: "Article retiré du stock (suppression de la fiche)",
    }).catch(() => {});
    showToast("Article retiré du stock");
  };

  const VERSION = `VERSION 649 — 02/01/2027`;
  const chargement = <Chargement />;
  // Module Pilotage : Direction, Mme Tano ; deux autres comptes de la caisse selon le serveur (hook avant tout retour)
  const accesPilotage = useAccesPilotage(modeComptes ? session : null);

  // Activation de la connexion par compte (Direction, premier lancement)
  if (activation && !modeComptes) return <Connexion annuaire={[]} version={VERSION} />;
  if (annuaire === undefined || (modeComptes && session === undefined)) return chargement;
  if (modeComptes && !session && !profilVisite) {
    return <AccueilProfils version={VERSION} onChoisir={(p) => { choisirProfil(p); setProfilVisite(p); }} />;
  }
  // Candidat (v594) : test en ligne avec le code donné par la RH, sans compte ni connexion
  if (modeComptes && !session && profilVisite === "candidat") {
    return <Suspense fallback={chargement}><TestCandidat version={VERSION} onRetour={() => { choisirProfil(null); setProfilVisite(null); }} /></Suspense>;
  }
  if (modeComptes && !session) {
    return <Connexion annuaire={annuaire} version={VERSION} profil={profilVisite}
      onChangerProfil={() => { choisirProfil(null); setProfilVisite(null); }} />;
  }
  // Compte désactivé, ou connecté sans aucun rôle (ex. accès support pas encore activé) :
  // jamais l'ancien écran de choix du nom, toujours une sortie possible
  const sansRole = modeComptes && session && !session.roleMaintenance && !session.roleCaisse && !session.terrain;
  if (modeComptes && session && (!session.actif || sansRole)) {
    return (
      <div className="min-h-screen bg-ls-blue-700 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-6 max-w-sm text-center space-y-3">
          <p className="font-bold text-slate-800">
            {!session.actif ? "Ce compte est désactivé." : "Ce compte n'a encore aucun accès. Déconnectez-vous puis reconnectez-vous."}
          </p>
          <button onClick={seDeconnecter} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold">Se déconnecter</button>
        </div>
      </div>
    );
  }
  if (!me) return <Onboarding onSelect={saveMe} onActiverComptes={() => setActivation(true)} />;

  // « Ai-je pointé aujourd'hui ? » (v400) : tout le personnel sauf la Direction, une fois par jour sur ce téléphone
  if (modeComptes && session && configPointage === null) return chargement;
  if (modeComptes && session && !visionValide && doitConfirmerPointage(session, configPointage) && !pointageConfirme(session.uid, horlogePointage().date)) {
    return (
      <Suspense fallback={<Chargement />}>
        <ConfirmationPointage session={session} categorie={monCompte?.categorie || ""} onToast={showToast}
          onFini={() => setPointageTic((n) => n + 1)} onDeconnexion={() => { choisirModule(null); seDeconnecter(); }} />
        {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
        <Toast toast={toast} />
      </Suspense>
    );
  }
  // Numéro Wave (v582) : tout le personnel sauf la Direction et le support, tant qu'il n'est pas confirmé (« Plus tard » :
  // redemandé le lendemain) ; ouvert aussi par le lien d'une notification ou le dossier administratif
  const waveAConfirmer = modeComptes && session && !visionValide && compteLu && monCompte && !session.support
    && session.roleCaisse !== "DG" && !monCompte.waveConfirme && !waveRemiseAPlusTard(session.uid) && waveTic === 0;
  if (modeComptes && session && !visionValide && !session.support && (waveOuvert || waveAConfirmer)) {
    return (
      <Suspense fallback={<Chargement />}>
        <ConfirmationWave session={session} onFini={() => { setWaveOuvert(false); setWaveTic((n) => n + 1); }}
          onDeconnexion={waveOuvert ? null : () => { choisirModule(null); seDeconnecter(); }} />
        {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
        <Toast toast={toast} />
      </Suspense>
    );
  }
  // « Consultez toujours la cloche » (v627) : montrée une fois à chaque membre de LS (sauf le support), jusqu'à ce qu'il coche « J'ai compris »
  if (modeComptes && session && !visionValide && compteLu && clocheTic === 0 && doitVoirSensibilisation(session, monCompte) && !clocheVueSurCeTelephone(session.uid)) {
    return (
      <Suspense fallback={<Chargement />}>
        <SensibilisationCloche session={session} onFini={() => setClocheTic((n) => n + 1)} onOuvrirCloche={() => setNotifsOuvert(true)} />
        {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
        <Toast toast={toast} />
      </Suspense>
    );
  }
  // Compte terrain (chauffeur, opérateur, débâcheur) : son espace seulement, le pointage y est intégré
  // v631 : un agent de suivi des convois (Opérations › Paramètres) garde ses modules même sur un compte de chauffeur ou d'opérateur
  const terrainSeul = modeComptes && !!session?.terrain && !session.roleMaintenance && !session.roleCaisse && !agentSuiviCompte(session, { cfgOps: configOps });
  // Portail : choix du module (Maintenance, Caisse, Pointage) selon les accès de la personne
  const modulesCalcules = terrainSeul ? ["terrain", "coursiers", "regularisation", "reparations_conf"] : modeComptes
    ? [(session.roleMaintenance || ["CAISSE", "RAF"].includes(session.roleCaisse)) && "maintenance", session.roleCaisse && "caisse",
      accesPointage({ ...session, poste: monCompte?.poste, categorie: monCompte?.categorie }, configPointage && avecCoordinateurs(configPointage, configOps), equipesPointage,
        { inscrit: !!monPlanning && !monPlanning.retire, habiliteUids: configRH?.habiliteUids || [] }) && "pointage", configRH && (accesRH(session, configRH) || accesRhAujourdhui(session, configRH)) && "rh", configOps && accesOps(session, configOps) && "operations", accesFinancier(session) && "financier",
      // Comptabilité et trésorerie (22/12/2026) : tableau de bord et onglets du service financier
      accesFinancier(session) && "tresorerie",
      // Module HSE (SAF, 04/11/2026) : profil HSE, comptabilité, Direction, support ; service RH (05/11/2026)
      accesHse(session, configRH) && "hse",
      // Flotte : dossier de chaque engin (Direction, finances, Maintenance, Opérations)
      accesFlotte(session, configOps) && "flotte",
      // Paramètres (12/12/2026) : le responsable désigné par la Direction, la Direction, le support
      estGestionnaireParametres(session, configParametres) && "parametres",
      // Caisse AA (14/12/2026) : la caisse de L'Abidjanaise dans l'appli LS, pour la Direction
      (session.roleCaisse === "DG" && !session.support || estChequesAA(session)) && "caisseaa",
      // Planning du personnel (dossier RH du 31/10/2026) : les gestionnaires le tiennent, tout compte le consulte et voit « Mon planning »
      "planning",
      // Mon dossier RH : le salarié avec un mot de passe personnel (les gestionnaires RH passent par le module RH)
      configRH && !accesRH(session, configRH) && annuaire?.find?.((p) => p.uid === session?.uid)?.motDePasse === "personnel" && "dossier",
      // Module Coursier (14/12/2026) : chaque collaborateur demande ses courses et voit celles des coursiers
      "coursiers",
      // Suivi des pièces (20/12/2026) : achat, gare, arrivée sur site, pose ; les actions dépendent de la personne (serveur)
      "suivi_pieces",
      // Rations à rétablir (20/12/2026) : le chauffeur coche, le superviseur confirme ; ce que chacun voit est décidé par le serveur
      "regularisation",
      // Pannes fermées sans le nom du réparateur (21/12/2026) : chacun voit celles qu'il a fermées (serveur)
      "reparateurs",
      // Réparations à confirmer (30/12/2026) : chauffeur de la panne, superviseur du site, HSE à Tongon et Fonondara (serveur)
      "reparations_conf",
      // Répertoire des fournisseurs et clients (16/12/2026) : tout compte ; montants seulement pour ceux qui voient la Caisse
      "repertoire",
      // Rapports d'activité (16/12/2026) : camions et salariés au travail par rapport à la flotte et à l'effectif ; encadrement
      estEncadrement(session, { cfgOps: configOps, cfgRH: configRH, cfgParametres: configParametres, cfgPointage: configPointage }) && "rapports",
      // Contrôle des sites (17/12/2026) : questionnaire urgent personnel et flotte, comparatif ; encadrement
      estEncadrement(session, { cfgOps: configOps, cfgRH: configRH, cfgParametres: configParametres, cfgPointage: configPointage }) && "controle",
      // Démonstration chauffeur (21/12/2026) : un chauffeur fictif pour former les chauffeurs, rien n'est enregistré ; encadrement
      estEncadrement(session, { cfgOps: configOps, cfgRH: configRH, cfgParametres: configParametres, cfgPointage: configPointage }) && "demo_chauffeur",
      // Vision d'un collaborateur (21/12/2026) : la Direction voit l'application comme un collaborateur, en consultation
      peutVoirComme(session) && "voir_comme",
      // Rapport d'activité quotidien (19/12/2026) : 8 h et 20 h ; Direction, service financier, responsable des opérations, coordinateur
      voitRapportQuotidien(session, configOps || {}) && "rapport_jour",
      // Rapport du soir (26/12/2026) : chaque jour à 21 h 30, PDF des collaborateurs sans saisie, camions en panne, HSE non fait ; Direction
      (session.roleCaisse === "DG" || session.support) && "rapport_soir",
      // Pilotage (20/12/2026) : activité de toute l'entreprise, coefficients d'exploitation ; Direction, Mme Tano, deux personnes nommées (serveur)
      accesPilotage && "pilotage",
      // Rapport de la Maintenance (v515) : 7 h et 19 h ; M. Boris, Loïc, responsable Maintenance, Direction
      voitRapportMaintenance(session) && "rapport_maintenance",
      // Rapport journalier HSE (20/12/2026) : visé par M. ANKRA, diffusé à la Direction, aux Opérations, à la Maintenance
      voitRapportHse(session, configOps || {}) && "rapport_hse",
      // Rapport caméras (v620, 30/12/2026) : module épuré des agents de suivi des convois (fatigue, ÉPI, comportement)
      peutSaisirSuivi(session, configOps || {}) && "suivi_camera"].filter(Boolean)
    : ["maintenance"];
  // Les coursiers n'ont besoin que de la Caisse et de leur module (Mme SOULAMA, 14/12/2026)
  const modules = modeComptes && session && estCoursier({ ...session, poste: monCompte?.poste }) && !terrainSeul ? modulesDuCoursier(modulesCalcules) : modulesCalcules;
  // Accueil selon le profil (maquette du 16/12/2026) : terrain, atelier ou accueil général, lu dans le compte
  const cfgsEspace = { cfgOps: configOps, cfgRH: configRH, cfgParametres: configParametres, cfgPointage: configPointage };
  const espace = modeComptes && session ? espaceDe(session, monCompte || {}, cfgsEspace) : null;
  // Voix à chaque toucher (v589) : chauffeurs, opérateurs, benneurs, maintenanciers, coursiers
  definirProfilVoix(voixPourEspace(espace)); // sans hook : des retours anticipés précèdent ; l'avis aux boutons est différé
  if (modeComptes && session && !arriveeFaite()) marquerArrivee();
  // Compte terrain : son espace d'abord ; les courses s'ouvrent depuis son espace (14/12/2026)
  const moduleActif = modules.includes(module) ? module : terrainSeul ? "terrain" : modules.length === 1 && !["atelier", "coursier", "benneur"].includes(espace) ? modules[0] : null;
  // Démonstration chauffeur : arrêtée dès que l'écran de démonstration n'est plus ouvert (les vraies commandes reprennent)
  if (moduleActif !== "demo_chauffeur") arreterDemo();
  // Première page du service (19/12/2026) : calculée ici, appliquée une fois par l'effet plus haut
  arriveeServiceRef.current = modeComptes && session ? {
    pret: !!configOps && !!configRH && (compteLu || session.support === true) && (!visionValide || compteVu !== undefined),
    moduleOuvert: !!module,
    cible: premierePageService(session, monCompte || {}, cfgsEspace, modules, { ouvreRh: !!configRH && ouvreRhAujourdhui(session, configRH) }),
  } : null;
  /** Ouvre un module (et son écran) depuis l'accueil général : rubrique, résultat de recherche */
  const ouvrirCible = (c) => {
    if (!c?.module) return;
    try {
      if (c.site) choisirSitePrefere(c.site);
      if (c.engin) sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(c.engin));
      // Tableau de la flotte (v527) : la liste, pas le dernier dossier ouvert
      else if (c.module === "flotte" && c.vue === "liste") sessionStorage.removeItem("ls-vue-flotte-engin");
      if (c.vue && c.module !== "maintenance") {
        // Vue faite d'un objet (Planning) : complétée, pas remplacée (le reste de l'état est gardé)
        let v = c.vue;
        if (typeof v === "object") { try { v = { ...(JSON.parse(sessionStorage.getItem(`ls-vue-${c.module}`) || "{}") || {}), ...v }; } catch { /* état illisible */ } }
        sessionStorage.setItem(`ls-vue-${c.module}`, JSON.stringify(v));
      }
    } catch { /* stockage indisponible */ }
    if (c.module === "maintenance") setView(c.vue || "home");
    // Module déjà ouvert : il est rechargé pour afficher l'écran demandé (recherche, mode d'emploi)
    setOuverture((n) => n + 1);
    choisirModule(c.module);
    window.scrollTo(0, 0);
  };
  /** Rapport de la Maintenance (v515) : une ligne ouvre son ticket, son camion, sa demande d'achat, le stock ou le site */
  const ouvrirDepuisRapport = (lien) => {
    if (!lien?.id) return;
    if (lien.sorte === "panne") { ouvrirPanne({ id: lien.entree, immat: lien.id, info: lien.info }); return; }
    const versMaintenance = (v) => { choisirModule("maintenance"); setView(v); window.scrollTo(0, 0); };
    if (lien.sorte === "ticket") {
      const e = entries.find((x) => x.id === lien.id);
      if (e) setFicheRapport(e); else if (modules.includes("maintenance")) versMaintenance("tickets");
    } else if (lien.sorte === "engin") {
      if (modules.includes("flotte")) ouvrirCible({ module: "flotte", engin: getEngin(lien.id)?.id || lien.id });
      else if (modules.includes("maintenance")) versMaintenance("dispo_sites");
    } else if (lien.sorte === "demande" && modules.includes("maintenance")) {
      setPiecesPreset(null); setPiecesReferentiel(false); setPiecesOuvrir(lien.id); versMaintenance("pieces");
    } else if ((lien.sorte === "stock" || lien.sorte === "lot") && modules.includes("maintenance")) versMaintenance("stock_general");
    else if (lien.sorte === "site" && modules.includes("maintenance")) versMaintenance("sites");
  };
  /* v525 : le tableau de bord de la Maintenance (maquette « Dynamique ») dans le module Maintenance, pour ceux qui voient le rapport */
  const tableauNeuf = !!(modeComptes && session && voitRapportMaintenance(session));
  const ouvrirDansMaintenance = (lien) => {
    if (!lien?.id) return;
    if (lien.sorte === "panne") { ouvrirPanne({ id: lien.entree, immat: lien.id, info: lien.info }); return; }
    if (lien.sorte === "ticket") { if (entries.some((x) => x.id === lien.id)) setFicheId(lien.id); else ouvrirPanne({ id: lien.id }); }
    else if (lien.sorte === "engin") {
      if (modules.includes("flotte")) ouvrirCible({ module: "flotte", engin: getEngin(lien.id)?.id || lien.id });
      else setView("dispo_sites");
    } else if (lien.sorte === "demande") { setPiecesPreset(null); setPiecesReferentiel(false); setPiecesOuvrir(lien.id); setView("pieces"); }
    else if (lien.sorte === "stock" || lien.sorte === "lot") setView("stock_general");
    else if (lien.sorte === "site") setView("sites");
    window.scrollTo(0, 0);
  };
  const tableauMaintenance = (haut) => (
    <Suspense fallback={<Chargement />}>
      <RapportMaintenance integre haut={haut} session={session} onToast={showToast} onOuvrir={ouvrirDansMaintenance} />
    </Suspense>
  );
  // Paiements du service financier : listes de la Caisse filtrées selon la personne (22/12/2026)
  definirLecteurCaisse(session);
  definirContexteAide({ modules, engins: ENGINS, personnes: (annuaire || []).filter((p) => p.actif !== false), sites: SITES, espace, ouvrir: ouvrirCible, session });
  const piedPanne = (e) => (e && ["panne", "accident"].includes(e.type) ? <BoutonsPanne e={e} session={session} cfgOps={configOps} /> : null);
  const ficheSaisie = (e, fermer, pied = null) => (
    <FicheActivite auteur={me ? String(me).split(" (")[0] : ""} onClose={fermer} pied={pied ?? piedPanne(e)}
      habillage={habillageSaisie({ e, typeObj: EVENT_TYPES.find((t) => t.id === e.type), statut: STATUSES.find((x) => x.id === e.statut), etat: etatTicket(e) })}
      fiche={ficheEntree(e, { types: EVENT_TYPES, statuts: STATUSES, checklists: { maintenance_journaliere: DAILY_CHECKLIST, vidange: VIDANGE_CHECKLIST } })} />
  );
  // v535 : la fiche de la panne, partout où un camion est dit en panne
  const fichePanneGlobale = (() => {
    if (!panneRef) return null;
    const fermer = () => setPanneRef(null);
    const { entree, recentes } = trouverPanne(entries, panneRef, (p) => cleMateriel(getEngin(p)?.id || p));
    if (entree) return ficheSaisie(entree, fermer);
    const i = panneRef.info || {};
    const immat = getEngin(panneRef.immat)?.id || panneRef.immat || "";
    const lib = (t) => EVENT_TYPES.find((x) => x.id === t)?.label || t;
    const fiche = {
      titre: `Panne — ${immat}`,
      sousTitre: i.site || "",
      rubrique: "MAINTENANCE",
      nomFichier: `Panne ${immat}`,
      sections: [
        { titre: "Ce qui est connu", lignes: [
          ["Camion ou engin", immat], ["Site", i.site], ["Cause", i.cause], ["Depuis", i.depuis ? dateLisible(i.depuis, false) : ""],
          ["Immobilisé depuis", i.jours ? `${i.jours} jour(s)` : ""], ["Signalée par", i.source], ["Chauffeur", i.chauffeur],
          ["Fiche de panne", "Aucune panne ouverte dans la Maintenance pour ce camion. Si la panne est réelle, la Maintenance doit la déclarer (Déclarer une panne) ; sinon, remettre l'état du camion à jour."],
        ] },
        recentes.length ? { titre: "Dernières pannes de ce camion", tableau: { head: ["Date", "N°", "Type", "Description", "État"],
          body: recentes.map((e) => [dateLisible(e.ts, false), e.ticket_numero || e.ot_numero || "", lib(e.type), e.description || "", e.statut === "termine" ? "Fermée" : "Ouverte"]) } } : null,
      ].filter(Boolean),
    };
    const pied = recentes.length ? (
      <div className="flex flex-wrap gap-2">
        {recentes.map((e) => (
          <button key={e.id} onClick={() => ouvrirPanne({ id: e.id })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-ls-blue-700">
            Voir {e.ticket_numero || e.ot_numero || lib(e.type)} du {dateLisible(e.ts, false)} ›
          </button>
        ))}
      </div>
    ) : null;
    return <FicheActivite auteur={me ? String(me).split(" (")[0] : ""} onClose={fermer} pied={pied} fiche={fiche} />;
  })();
  // 21/12/2026 : affecter un maintenancier / fermer une panne, depuis tous les écrans
  const hotePanne = <HoteActionsPanne entries={entries} groupes={MAINTENANCIERS_GROUPES} session={session} cfgOps={configOps} onToast={showToast} maintenanciers={maintenanciersMnt} exclus={encadrementRep} />;
  const fenetresAccueil = (
    <>
      {fichePanneGlobale}
      {hotePanne}
      <AlerteChargement actif={!!uidSession} />
      {menuOuvert && (
        <MenuUtilisateur session={session} poste={monCompte?.poste} motDePassePersonnel={annuaire?.find?.((p) => p.uid === session?.uid)?.motDePasse === "personnel"}
          onPortail={null}
          onComptes={(session?.roleCaisse === "DG" || session?.roleCaisse === "RAF" || session?.support) && modules.includes("maintenance")
            ? () => { setMenuOuvert(false); choisirModule("maintenance"); setView("comptes"); } : null}
          onDeconnexion={() => { setMenuOuvert(false); choisirModule(null); seDeconnecter(); }}
          onToast={showToast} onSession={setSession}
          onNotifications={() => { setMenuOuvert(false); setNotifsOuvert(true); }}
          onClose={() => setMenuOuvert(false)} />
      )}
      {notifsOuvert && <SyntheseNotifications session={session} onToast={showToast} onClose={() => setNotifsOuvert(false)} />}
      {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
      <Toast toast={toast} />
    </>
  );
  // Espace coursier (16/12/2026) : ses courses, la Caisse, son dossier administratif, rien d'autre
  if (modeComptes && !moduleActif && espace === "coursier") {
    return (<>
      <EspaceCoursier session={session} onMenu={() => setMenuOuvert(true)} onCloche={() => setNotifsOuvert(true)}
        onCourses={() => choisirModule("coursiers")} onCaisse={modules.includes("caisse") ? () => choisirModule("caisse") : null}
        onPieces={modules.includes("suivi_pieces") ? () => choisirModule("suivi_pieces") : null}
        Dossier={<DossierAdministratif session={session} onToast={showToast} />} />
      {fenetresAccueil}
    </>);
  }
  // Benneur avec un compte qui n'est pas « terrain » (16/12/2026) : le même espace (pointage, bennages, dossier)
  if (modeComptes && !moduleActif && espace === "benneur") {
    return (<>
      <Suspense fallback={<Chargement />}><EspaceTerrain session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
        onCourses={modules.includes("coursiers") ? () => choisirModule("coursiers") : null} onCloche={() => setNotifsOuvert(true)} benneur /></Suspense>
      {fenetresAccueil}
    </>);
  }
  if (modeComptes && !moduleActif && espace === "atelier") {
    return (<>
      <EspaceAtelier session={session} entries={loading ? null : entries} libelleType={(t) => EVENT_TYPES.find((x) => x.id === t)?.label || t}
        onMenu={() => setMenuOuvert(true)} onCloche={() => setNotifsOuvert(true)} onToast={showToast}
        rendreFiche={(e, fermer, pied) => ficheSaisie(e, fermer, <div className="space-y-2">{pied}{piedPanne(e)}</div>)}
        onDemanderPiece={modules.includes("maintenance") ? (e) => {
          setPiecesOuvrir(null); setPiecesReferentiel(false); setRetourAtelier(true);
          setPiecesPreset(e ? { site: e.site || "", immat: getEngin(e.camion)?.id || e.camion || "", origine: e.type === "accident" ? "accident" : e.type === "incident_pneu" ? "pneus" : "panne",
            lien: ["panne", "accident", "incident_pneu"].includes(e.type) ? e.id : null, immobilise: e.type === "panne", urgence: e.type === "panne" ? "urgente" : "normale",
            motif: [e.ticket_numero || e.ot_numero, e.description].filter(Boolean).join(" — ") } : { typeDemande: "pieces" });
          setView("pieces"); choisirModule("maintenance");
        } : null}
        onFicheVehicule={modules.includes("flotte") ? (e) => { try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(getEngin(e.camion)?.id || e.camion)); } catch { /* rien */ } choisirModule("flotte"); } : null}
        onOuvrirMaintenance={modules.includes("maintenance") ? () => { setView("home"); choisirModule("maintenance"); } : null}
        onPieces={modules.includes("suivi_pieces") ? () => choisirModule("suivi_pieces") : null}
        onTravail={(e, photo) => handleSave(e, photo)} sites={SITES.filter((x) => x !== "Hors site")}
        Pointage={configPointage ? <Suspense fallback={<Chargement />}><MaJourneeAtelier session={{ ...session, poste: monCompte?.poste, categorie: monCompte?.categorie }} config={configPointage} sites={SITES} onToast={showToast} /></Suspense> : <Chargement />}
        Dossier={<DossierAdministratif session={session} onToast={showToast} />}
        autres={modules.filter((m) => !["maintenance", "pointage", "dossier", "suivi_pieces"].includes(m)).map((k) => ({ k, titre: TITRES_MODULES[k] || k }))}
        onModule={(k) => choisirModule(k)} />
      {fenetresAccueil}
    </>);
  }
  if (modeComptes && !moduleActif) {
    return (<>
      <AccueilGeneral session={session} modules={modules} encadrement={estEncadrement(session, cfgsEspace)} version={VERSION}
        sites={SITES.filter((x) => x !== "Hors site")} engins={ENGINS} personnes={(annuaire || []).filter((p) => p.actif !== false)}
        onOuvrir={ouvrirCible} onToast={showToast} onMenu={() => setMenuOuvert(true)} onCloche={() => setNotifsOuvert(true)}
        tete={!visionValide ? <div className="space-y-2"><BoutonFinService session={session} config={configPointage} onToast={showToast} /><BandeauReparations onOuvrir={() => choisirModule("reparations_conf")} /></div> : null}
        onDossier={() => setDossierOuvert(true)}
        onDemandePaiement={() => { try { sessionStorage.setItem("ls-caisse-nouvelle", "1"); } catch { /* rien */ } choisirModule("caisse"); }}
        onRapportHse={redigeRapportHse(session) && (modules.includes("hse") || modules.includes("rapport_hse")) ? () => {
          ouvrirMonRapportHse();
          if (modules.includes("hse")) { try { sessionStorage.setItem("ls-vue-hse", JSON.stringify("rapport")); } catch { /* rien */ } choisirModule("hse"); } else choisirModule("rapport_hse");
        } : null} />
      {fenetresAccueil}
      {dossierOuvert && (
        <div className="fixed inset-0 z-[80] bg-slate-50 overflow-y-auto">
          <main className="max-w-2xl mx-auto p-4 space-y-4 pb-16">
            <BoutonRetour onClick={() => setDossierOuvert(false)}>Accueil général</BoutonRetour>
            <EnTetePage Icone={FolderOpen} titre="Mon dossier administratif" sousTitre="Fiches de paie, jours de travail, documents, prêt ou avance : à tout moment" />
            <DossierAdministratif session={session} onToast={showToast} />
          </main>
        </div>
      )}
      {/* Inspection des véhicules (13/12/2026) : le HSE est invité à remplir les fiches du jour */}
      {(session?.roleCaisse === "HSE" || estValideurHse(session)) && modules.includes("hse") && (
        <Suspense fallback={null}>
          <QuestionInspections session={session} onOui={() => { try { sessionStorage.setItem("ls-vue-hse", JSON.stringify("inspections")); sessionStorage.setItem("ls-hse-inspections-suite", JSON.stringify({ site: "" })); } catch { /* rien */ } choisirModule("hse"); }} />
        </Suspense>
      )}
    </>);
  }
  if (moduleActif === "coursiers" || moduleActif === "terrain" || moduleActif === "caisse" || moduleActif === "pointage" || moduleActif === "rh" || moduleActif === "operations" || moduleActif === "dossier" || moduleActif === "financier" || moduleActif === "tresorerie" || moduleActif === "planning" || moduleActif === "hse" || moduleActif === "flotte" || moduleActif === "parametres" || moduleActif === "caisseaa" || moduleActif === "repertoire" || moduleActif === "rapports" || moduleActif === "rapport_jour" || moduleActif === "rapport_soir" || moduleActif === "pilotage" || moduleActif === "rapport_maintenance" || moduleActif === "rapport_hse" || moduleActif === "suivi_camera" || moduleActif === "controle" || moduleActif === "suivi_pieces" || moduleActif === "regularisation" || moduleActif === "reparateurs" || moduleActif === "reparations_conf" || moduleActif === "demo_chauffeur" || moduleActif === "voir_comme") {
    return (
      <>
        <AlerteChargement actif={!!uidSession} />
        <GardeErreur key={`${moduleActif}-${ouverture}`} onRetour={() => choisirModule(null)} libelleRetour="Retour à l'accueil">
        <Suspense fallback={<Chargement />}>
        {moduleActif === "coursiers"
          ? <CoursiersApp session={{ ...session, poste: monCompte?.poste }} onMenu={() => setMenuOuvert(true)} onToast={showToast} onRetour={terrainSeul ? () => choisirModule("terrain") : espace === "coursier" ? () => choisirModule(null) : null} />
          : moduleActif === "voir_comme" ? <ChoixCollaborateur session={session} onMenu={() => setMenuOuvert(true)} />
          : moduleActif === "demo_chauffeur"
          ? <DemoChauffeur session={session} onToast={showToast} onQuitter={() => choisirModule(null)} />
          : moduleActif === "terrain"
          ? <EspaceTerrain session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} onCourses={() => choisirModule("coursiers")} onRegul={() => choisirModule("regularisation")} onReparations={() => choisirModule("reparations_conf")}
              onCloche={() => setNotifsOuvert(true)} benneur={espace === "benneur"} />
          : moduleActif === "caisse"
          ? <CaisseApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "rh" ? <RhApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} onCloche={() => setNotifsOuvert(true)}
              onOuvrirDemande={modules.includes("caisse") ? (id) => { try { sessionStorage.setItem("ls-caisse-ouvrir", id); } catch { /* rien */ } choisirModule("caisse"); } : null}
              autresModules={["pointage", "planning"].filter((m) => modules.includes(m))} onModule={choisirModule} />
          : moduleActif === "financier" ? <FinancierApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "tresorerie" ? <TresorerieApp session={session} payeur={!!monCompte?.payeur} modules={modules} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onOuvrir={(c) => (modules.includes(c.module) ? ouvrirCible(c) : showToast("Ce module n'est pas ouvert pour votre compte.", "err"))} />
          : moduleActif === "hse" ? <HseApp session={session} configRH={configRH} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "planning" ? <PlanningApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "dossier" ? <MonDossier session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "operations" ? <OperationsApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "caisseaa" ? <CaisseAA session={session} onMenu={() => setMenuOuvert(true)} />
          : moduleActif === "repertoire" ? <RepertoireApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onOuvrirDemande={modules.includes("caisse") ? (id) => { try { sessionStorage.setItem("ls-caisse-ouvrir", id); } catch { /* rien */ } choisirModule("caisse"); } : null} />
          : moduleActif === "rapports" ? <RapportsApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "rapport_jour" ? <RapportJour session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "rapport_soir" ? <RapportSoir session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "pilotage" ? <PilotageApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} onOuvrir={(c) => (modules.includes(c.module) ? ouvrirCible(c) : showToast("Ce module n'est pas ouvert pour votre compte.", "err"))} />
          : moduleActif === "rapport_maintenance" ? <>
            <RapportMaintenance session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} onOuvrir={ouvrirDepuisRapport} />
            {ficheRapport && ficheSaisie(ficheRapport, () => setFicheRapport(null))}
          </>
          : moduleActif === "rapport_hse" ? <RapportHseApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "suivi_camera" ? <RapportCameraApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "regularisation" ? <RegularisationRations session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onRetour={terrainSeul ? () => choisirModule("terrain") : espace === "coursier" || espace === "atelier" || espace === "benneur" ? () => choisirModule(null) : null} libelleRetour="Mon espace" />
          : moduleActif === "reparations_conf" ? <ReparationsAConfirmer session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onRetour={terrainSeul ? () => choisirModule("terrain") : () => choisirModule(null)} libelleRetour={terrainSeul || ["coursier", "atelier", "benneur"].includes(espace) ? "Mon espace" : "Accueil"} />
          : moduleActif === "reparateurs" ? <ReparateursACompleter session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onRetour={espace === "coursier" || espace === "atelier" || espace === "benneur" ? () => choisirModule(null) : null} libelleRetour="Mon espace" />
          : moduleActif === "controle" ? <ControlePersonnelFlotte session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "suivi_pieces" ? <SuiviPieces session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast}
              onRetour={espace === "coursier" || espace === "atelier" ? () => choisirModule(null) : null} libelleRetour="Mon espace" />
          : moduleActif === "parametres" ? <ParametresApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} />
          : moduleActif === "flotte" ? <FlotteApp session={session} onMenu={() => setMenuOuvert(true)} onToast={showToast} entries={entries} pneus={pneus} journalPneus={journalPneus}
              rendreFiche={(e, fermer) => (
                <FicheActivite auteur={me ? String(me).split(" (")[0] : ""} onClose={fermer} pied={piedPanne(e)}
                  habillage={habillageSaisie({ e, typeObj: EVENT_TYPES.find((t) => t.id === e.type), statut: STATUSES.find((x) => x.id === e.statut), etat: etatTicket(e) })}
                  fiche={ficheEntree(e, { types: EVENT_TYPES, statuts: STATUSES, checklists: { maintenance_journaliere: DAILY_CHECKLIST, vidange: VIDANGE_CHECKLIST } })} />
              )}
              peutAjouter={peutAjouterDocument(session, configOps)} />
          : <PointageApp session={{ ...session, poste: monCompte?.poste, categorie: monCompte?.categorie }} onMenu={() => setMenuOuvert(true)} onToast={showToast} />}
        </Suspense>
        </GardeErreur>
        {menuOuvert && (
          <MenuUtilisateur session={session} poste={monCompte?.poste} motDePassePersonnel={annuaire?.find?.((p) => p.uid === session?.uid)?.motDePasse === "personnel"}
            onPortail={modules.length > 1 ? () => { setMenuOuvert(false); choisirModule(null); } : null}
            onComptes={(session?.roleCaisse === "DG" || session?.roleCaisse === "RAF" || session?.support) && modules.includes("maintenance")
              ? () => { setMenuOuvert(false); choisirModule("maintenance"); setView("comptes"); } : null}
            onDeconnexion={() => { setMenuOuvert(false); choisirModule(null); seDeconnecter(); }}
            onToast={showToast}
            onSession={setSession}
            onNotifications={() => { setMenuOuvert(false); setNotifsOuvert(true); }}
            onClose={() => setMenuOuvert(false)} />
        )}
        {notifsOuvert && session && (
          <SyntheseNotifications session={session} onToast={showToast} onClose={() => setNotifsOuvert(false)} />
        )}
        {fichePanneGlobale}
        {hotePanne}
        {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
        <Toast toast={toast} />
      </>
    );
  }

  if (loading) {
    return (
      <Chargement />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AlerteChargement actif={!!uidSession} />
      <Header me={me} online={online} isAdmin={isAdmin} pendingPhotos={pendingPhotos}
        pendingWrites={entries.filter((e) => e._enAttente).length}
        alertesRouges={alertes.filter((x) => x.niveau === "rouge").length}
        onAlertes={() => setView("alertes")}
        modeComptes={modeComptes}
        onAdminClick={() => (isAdmin ? exitAdmin() : setPinModal(true))}
        onChangeUser={() => {
          if (modeComptes) { setMenuOuvert(true); return; }
          localStorage.removeItem("ls-me");
          setMe(null);
        }} />

      {menuOuvert && (
        <MenuUtilisateur session={session} poste={monCompte?.poste} motDePassePersonnel={annuaire?.find?.((p) => p.uid === session?.uid)?.motDePasse === "personnel"}
          onPortail={modules.length > 1 ? () => { setMenuOuvert(false); choisirModule(null); } : null}
          onComptes={session?.roleCaisse === "DG" || session?.roleCaisse === "RAF" || session?.support ? () => { setMenuOuvert(false); setView("comptes"); } : null}
          onDeconnexion={() => { setMenuOuvert(false); choisirModule(null); seDeconnecter(); }}
          onToast={showToast}
          onSession={setSession}
          onNotifications={() => { setMenuOuvert(false); setNotifsOuvert(true); }}
          onClose={() => setMenuOuvert(false)} />
      )}
      {notifsOuvert && session && (
        <SyntheseNotifications session={session} onToast={showToast} onClose={() => setNotifsOuvert(false)} />
      )}


      <TachesContexte.Provider value={{ peutAgir: (e) => peutAgirSurTache(e, me, responsableTaches) || (panneOuverte(e) && gerePanne), onModifier: ouvrirModification, onDetail: (e) => setFicheId(e.id), gerePanne, peutModifier: (e) => peutAgirSurTache(e, me, responsableTaches) }}>
      <main className="pb-24 max-w-5xl mx-auto">
        {view === "home" && (
          <Home entries={entries} me={me}
            tuiles={modeComptes && session ? (
              /* 26/12/2026 (Mme SOULAMA) : tableau de bord en haut (chaque chiffre se touche), puis tous les modules en descendant */
              <AccueilTuiles key={accueilCle} tableau={tableauNeuf ? tableauMaintenance : null} session={session} cfgOps={configOps} entries={entries} sites={SITES} isAdmin={isAdmin} me={me} lectureSeule={lectureSeule} estOuverte={isOpen}
                entete={<EnTetePage Icone={Wrench} decor={<IllustrationMaintenance />} titre="Maintenance de la flotte" sousTitre="Le tableau de bord en haut, puis tous les modules en descendant" />}
                journee={<CarteJournee session={session} sites={SITES} onAjouter={() => { setNewPreset(null); setView("new"); }} onToast={showToast} />}
                onVue={(v) => { setPiecesReferentiel(false); setView(v); }}
                onNouveau={(t) => { setNewPreset({ type: t }); setView("new"); }}

                onReferentiel={() => { setPiecesPreset(null); setPiecesOuvrir(null); setPiecesReferentiel(true); setView("pieces"); }}
                onSuiviPieces={modules.includes("suivi_pieces") ? () => choisirModule("suivi_pieces") : null}
                onSynthese={() => setView("synthese")} />
            ) : null}
            onNew={() => { setNewPreset(null); setView("new"); }}
            onSeeAll={() => setView("history")}
            onOpenTasks={() => setView("open")}
            onSynthese={() => setView("synthese")}
            onOpenOt={(entry) => setOtTargetId(entry.id)}
            onCloseTask={(entry) => setCloseTarget(entry)} onToast={showToast} />
        )}
        {view === "synthese" && (
          <SyntheseView entries={entries} stock={stock} journalPneus={journalPneus} me={me} isAdmin={isAdmin}
            onUnlock={demanderDroits} onDepenses={modeComptes && voitDepensesMaintenance(session) ? () => setView("depenses") : null}
            onBack={() => setView("home")} />
        )}
        {view === "new" && lectureSeule && <div className="p-6 text-center text-sm text-slate-600">Accès en consultation : pas de saisie dans la Maintenance.</div>}
        {view === "new" && !lectureSeule && (
          <NewEntry me={me} entries={entries} stock={stock} preset={newPreset} chauffeurs={chauffeursMnt} encadrement={encadrementMnt}
            onSave={async (entry, photoFile) => {
              // Saisie groupée (formation du 19/10/2026, point 13) : une fiche par engin, liées par `groupe_saisie`
              const liste = entry.camions_groupe;
              if (liste?.length) {
                const faits = []; const groupe = newId();
                const { compteurs_groupe: cg = {}, chauffeurs_groupe: chg = null, compteurs_alertes: cal = {}, ...commun } = entry;
                for (const c of liste) {
                  const u = uniteCompteurEngin(c); const v = cg[c] ? Number(cg[c]) : null;
                  await handleSave({ ...commun, camion: c, camions_groupe: undefined, groupe_saisie: groupe, groupe_engins: liste,
                    km: u === "km" ? v : null, heures: u === "heures" ? v : null,
                    ...(chg ? { chauffeur_nom: String(chg[c] || "").trim() } : {}), ...(cal[c] ? { compteur_alerte: cal[c] } : {}) }, photoFile, faits);
                }
                showToast(`✅ ${liste.length} fiches enregistrées (saisie groupée)`);
              } else await handleSave(entry, photoFile);
              setView("home");
            }}
            onCancel={() => setView("home")} onDemandeAchat={() => setView("pieces")} />
        )}
        {view === "open" && (
          <OpenTasksView entries={entries}
            onClose={(entry) => setCloseTarget(entry)}
            onBack={() => setView("home")} />
        )}
        {view === "history" && (
          <HistoryView entries={entries} onDelete={peutSupprimer ? handleDelete : null}
            isAdmin={isAdmin}
            onOpenOt={(entry) => setOtTargetId(entry.id)}
            onAddJustificatif={handleAddJustificatif} onFiche={(e) => setFicheDiagId(e.id)}
            onCloseTask={(entry) => setCloseTarget(entry)} />
        )}
        {view === "stock_general" && (
          <StockGeneral stock={stock} entries={entries} pneus={pneus} onBack={() => setView("home")}
            onRayon={(r, site) => ouvrirStock(r, site)}
            onSite={(site) => ouvrirStock(null, site)}
            onTout={(site) => ouvrirStock(null, site)}
            onPneus={() => setView("stock_pneus")}
            onMouvements={(site) => ouvrirStock(null, site, "mouvements")}
            onHse={modeComptes && session && accesHse(session, configRH) ? () => { try { sessionStorage.setItem("ls-vue-hse", JSON.stringify("stocks")); } catch { /* rien */ } choisirModule("hse"); } : null} />
        )}
        {view === "stock_pneus" && (
          <div className="p-4 space-y-3">
            <BoutonRetour onClick={() => setView("stock_general")}>Stock général</BoutonRetour>
            <EnTetePage Icone={CircleDot} titre="Stock · Pneumatique" sousTitre="Pneus en stock par site, lots reçus, numéros à compléter, pneus en attente de pose" />
            <button onClick={() => ouvrirStock("pneumatique")}
              className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3 text-left hover:border-ls-blue-200">
              <span className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"><Boxes className="w-5 h-5" /></span>
              <span className="flex-1 min-w-0"><b className="block text-sm text-[#0B1E45]">Chambres, valves et autres articles</b><span className="text-xs text-slate-500">Articles du rayon pneumatique sans n° de série</span></span>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
            <PneusView mode="stock" entries={entries} pneus={pneus} journalPneus={journalPneus} me={me} isAdmin={isAdmin} chauffeurs={chauffeursMnt} encadrement={encadrementMnt}
              onCommit={handleCommitPneus} lots={{ session, cfgOps: configOps, sites: SITES, onToast: showToast, stock }} />
          </div>
        )}
        {view === "stock" && stockChoix.site && !stockChoix.rayon && Object.values(pneus || {}).some((p) => ["STOCK", "REPARATION", "RECHAPAGE"].includes(p.location) && p.lieu === stockChoix.site) && (
          <div className="px-4 pt-4 -mb-2 max-w-5xl mx-auto">
            <button onClick={() => setView("stock_pneus")} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3 text-left hover:border-ls-blue-200">
              <span className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"><CircleDot className="w-5 h-5" /></span>
              <span className="flex-1 min-w-0"><b className="block text-sm text-[#0B1E45]">Pneus en stock à {stockChoix.site} : {Object.values(pneus || {}).filter((p) => ["STOCK", "REPARATION", "RECHAPAGE"].includes(p.location) && p.lieu === stockChoix.site).length}</b><span className="text-xs text-slate-500">Voir le stock des pneus, les lots et les pneus en attente de pose</span></span>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          </div>
        )}
        {view === "stock" && (
          <StockView key={`${stockChoix.rayon || "tout"}-${stockChoix.site || "flotte"}`} rayon={stockChoix.rayon} siteDepart={stockChoix.site} onBack={() => setView("stock_general")} stock={stock} entries={entries} isAdmin={isAdmin} pneus={pneus} session={session} cfgOps={configOps} sites={SITES} onToast={showToast}
            onAdd={handleStockAdd}
            onAdjust={handleStockAdjust}
            onDelete={handleStockDelete}
            lectureSeule={lectureSeule} me={me} personnel={personnelMnt?.personnel || []} />
        )}
        {view === "control" && (
          <ControlView entries={entries} me={me} isAdmin={isAdmin}
            onValidateAchat={handleValidateAchat}
            onRejectAchat={handleRejectAchat}
            onAddJustificatif={handleAddJustificatif}
            onUnlock={demanderDroits}
            onValidate={handleValidateOutflow}
            onReject={handleRejectOutflow}
            onToggleControlled={handleToggleControlled} />
        )}
        {view === "stats" && <Stats entries={entries} />}
        {view === "mon_pointage" && session && (
          <div className="p-4 space-y-3 max-w-3xl mx-auto">
            <BoutonRetour onClick={() => setView("home")}>Accueil</BoutonRetour>
            <EnTetePage Icone={CalendarCheck2} titre="Mon pointage" sousTitre="Matin et fin de journée : votre journée compte pour le salaire et la ration." />
            <Suspense fallback={<Chargement />}><MonPointage session={session} categorie={monCompte?.categorie || ""} onToast={showToast} /></Suspense>
          </div>
        )}
        {view === "depenses" && <Suspense fallback={<Chargement />}><DepensesMaintenance onBack={() => setView("synthese")} /></Suspense>}
        {view === "bons_intervention" && <BonsIntervention me={me} onBack={() => setView("home")} onToast={showToast} />}
        {view === "reprise_whatsapp" && <RepriseWhatsAppMnt onBack={() => setView("home")} onToast={showToast} />}
        {view === "releves_compteurs" && <RelevesCompteurs sites={SITES} onBack={() => setView("home")} onToast={showToast} onDossier={modules.includes("flotte") ? (id) => { try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(id)); } catch { /* rien */ } choisirModule("flotte"); } : null} />}
        {view === "plan_entretien" && <PlanEngins onBack={() => setView("home")} onToast={showToast} onDossier={modules.includes("flotte") ? (id) => { try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(id)); } catch { /* rien */ } choisirModule("flotte"); } : null} />}
        {view === "planification" && <Planification sites={SITES} onToast={showToast} stock={stock} onDocuments={() => setView("administratif")} onDemande={modeComptes && session && !lectureSeule ? (p) => { setPiecesOuvrir(null); setPiecesReferentiel(false); setPiecesPreset(p); setView("pieces"); } : null} onBack={() => setView("home")} onDossier={modules.includes("flotte") ? (id) => { try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(id)); } catch { /* rien */ } choisirModule("flotte"); } : null} />}
        {view === "dispo" && tableauNeuf && (
          <div className="p-4">{tableauMaintenance(
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BoutonRetour onClick={() => setView("home")}>Accueil</BoutonRetour>
              <button onClick={() => setView("dispo_sites")} className="rounded-full bg-white border border-slate-200 shadow-sm px-3 py-2 text-xs font-black text-ls-blue-800 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-rose-500" /> Pannes en cours, site par site</button>
            </div>
          )}</div>
        )}
        {(view === "dispo_sites" || (view === "dispo" && !tableauNeuf)) && <TableauDispo session={session} cfgOps={configOps} sites={SITES} entries={entries} onBack={() => setView("home")} onToast={showToast}
          onOuvrirEntree={(e) => setFicheDiagId(e.id)} />}
        {view === "journal" && <JournalJour session={session} cfgOps={configOps} sites={SITES} personnes={(annuaire || []).filter((p) => p.actif !== false)}
          onBack={() => setView("home")} onToast={showToast} onPanneCreee={(id) => { setView("home"); setFicheDiagId(id); }} />}
        {view === "rapports" && <RapportsMaintenance session={session} sites={SITES} entries={entries} journalPneus={journalPneus} onBack={() => setView("home")} onToast={showToast} onDetail={(e) => setFicheId(e.id)} />}
        {view === "pannes_categories" && <PannesCategories entries={entries} sites={SITES} onBack={() => setView("home")} onDetail={(e) => setFicheId(e.id)} onToast={showToast} />}
        {view === "chauffeurs_pannes" && <PannesChauffeurs entries={entries} sites={SITES} onBack={() => setView("home")} onDetail={(e) => setFicheId(e.id)} onOuvrirDemande={(id) => { setPiecesOuvrir(id); setView("pieces"); }} />}
        {view === "direction_pieces" && <PiecesDirection session={session || {}} entries={entries} stock={stock} sites={SITES} onBack={() => setView("home")} onToast={showToast} />}
        {view === "flotte" && <FlotteParc session={session || {}} cfgOps={configOps} onBack={() => setView("home")} onToast={showToast}
          onDossier={modules.includes("flotte") ? (id) => { try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(id)); } catch { /* rien */ } choisirModule("flotte"); } : null} />}
        {view === "tickets" && <ListeTickets session={session || {}} cfgOps={configOps} entries={entries} sites={SITES} onBack={() => setView("home")} />}
        {view === "sites" && <ControleSites session={session || {}} sites={SITES} entries={entries} onBack={() => setView("home")} onToast={showToast} />}
        {view === "pieces" && <DemandesPieces key={piecesPreset ? JSON.stringify(piecesPreset) : piecesReferentiel ? "referentiel" : "liste"} session={session} cfgOps={configOps} sites={SITES} entries={entries} stock={stock} preset={piecesPreset} ouvrir={piecesOuvrir} referentielDirect={piecesReferentiel}
          onBack={() => { setPiecesPreset(null); setPiecesOuvrir(null); setPiecesReferentiel(false); setView("home"); if (retourAtelier) { setRetourAtelier(false); choisirModule(null); } }} onToast={showToast} />}
        {ficheDiagId && entries.find((e) => e.id === ficheDiagId) && (
          <FicheDiagnostic entree={entries.find((e) => e.id === ficheDiagId)} onClose={() => setFicheDiagId(null)}
            onEnregistrer={async (e) => { const ok = await handleUpdateEntry(e); if (ok) showToast("✅ Fiche panne enregistrée"); return ok; }}
            onAjouterPhoto={(e, f) => handleAddJustificatif(e, f)}
            onDemanderPieces={modeComptes && session ? (e) => { setFicheDiagId(null); setPiecesPreset({ site: e.site || "", immat: getEngin(e.camion)?.id || e.camion || "", origine: e.type === "accident" ? "accident" : e.type === "incident_pneu" ? "pneus" : "panne", lien: e.id, immobilise: true, urgence: "urgente", motif: e.description || "" }); setView("pieces"); } : null} />
        )}
        {view === "comptes" && modeComptes && <Comptes session={session} />}
        {view === "alertes" && (
          <AlertesView alertes={alertes} notifStatut={notifStatut} onActiverNotif={activerNotifications}
            pushActif={!!pushToken} pushDispo={!!VAPID_PUBLIC_KEY} onActiverPush={activerPush} onDesactiverPush={desactiverPush}
            onAction={(act) => act?.panne ? setFicheId(act.panne) : setView(act?.view === "parc" ? ({ fiches: "administratif", compteurs: "entretien", pneus: "pneus" }[act.parcTab] || "entretien") : act?.view || "home")} />
        )}
        {/* Ancien onglet « Parc » réparti en trois rubriques de l'accueil (demande du 17/10/2026) */}
        {["entretien", "pneus", "administratif"].includes(view) && (
          <div className="pt-4">
            <div className="px-4 space-y-3">
              <BoutonRetour onClick={() => setView("home")}>Accueil</BoutonRetour>
              <EnTetePage Icone={view === "administratif" ? ShieldCheck : view === "entretien" ? Gauge : TruckIcon}
                titre={{ entretien: "Suivi entretien", pneus: "Pneus", administratif: "Documents des engins" }[view]}
                sousTitre={{ entretien: "Compteurs et vidanges par engin", pneus: "Schéma de chaque camion, position de chaque pneu, historique", administratif: "Touchez un engin pour voir ses papiers" }[view]} />
              {view === "administratif" && (
                <button onClick={() => { try { sessionStorage.setItem("ls-vue-mnt-planif-domaine", JSON.stringify("administratif")); } catch { /* rien */ } setView("planification"); }}
                  className="w-full rounded-2xl bg-gradient-to-r from-[#13294B] to-[#1F4E79] p-3 text-left text-white shadow flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><CalendarDays className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><b className="block text-[14px]">Planification administrative</b><span className="block text-[11.5px] text-blue-100">Échéances de tous les papiers, conformité de la flotte, PDF et Excel</span></span>
                  <span className="text-xl font-black text-white/60">›</span>
                </button>
              )}
            </div>
            {view === "administratif" ? (
              <FichesView entries={entries} pneus={pneus}
                onMaj={(camion, doc_type) => { setNewPreset({ type: "document_admin", camion, doc_type }); setView("new"); }} />
            ) : view === "entretien" ? (
              <ParcView entries={entries} journalPneus={journalPneus}
                onQuickReleve={handleQuickReleve}
                onNewReleve={(camion) => { setNewPreset({ type: "releve_compteur", camion }); setView("new"); }} />
            ) : (
              <div className="p-4">
                <PneusView entries={entries} pneus={pneus} journalPneus={journalPneus} me={me} isAdmin={isAdmin} chauffeurs={chauffeursMnt} encadrement={encadrementMnt}
                  onCommit={handleCommitPneus} lots={{ session, cfgOps: configOps, sites: SITES, onToast: showToast, stock }} />
              </div>
            )}
          </div>
        )}
      </main>
      </TachesContexte.Provider>
      {ficheId && entries.find((x) => x.id === ficheId) && (
        <FicheActivite auteur={me ? String(me).split(" (")[0] : ""} onClose={() => setFicheId(null)} pied={piedPanne(entries.find((x) => x.id === ficheId))}
          habillage={(() => { const e = entries.find((x) => x.id === ficheId); return habillageSaisie({ e, typeObj: EVENT_TYPES.find((t) => t.id === e.type), statut: STATUSES.find((s) => s.id === e.statut), etat: etatTicket(e) }); })()}
          fiche={ficheEntree(entries.find((x) => x.id === ficheId), { types: EVENT_TYPES, statuts: STATUSES, checklists: { maintenance_journaliere: DAILY_CHECKLIST, vidange: VIDANGE_CHECKLIST } })} />
      )}
      {editTarget && (
        <ModifierTacheModal entry={editTarget} me={me}
          onSave={async (maj) => { if (await handleUpdateEntry(maj)) { showToast("Tâche modifiée ✓"); setEditTarget(null); } }}
          onCancel={() => setEditTarget(null)} />
      )}

      <BottomNav view={view} setView={(v) => { if (v === "new") setNewPreset(null); if (v === "home") { try { sessionStorage.removeItem("ls-vue-mnt-porte"); } catch { /* rien */ } setAccueilCle((n) => n + 1); } setView(v); }} saisie={!lectureSeule}
        tachesCount={entries.filter((e) => isOpen(e) && e.maintenancier === me).length}
        pendingCount={entries.filter((e) => isPendingValidation(e) || isAchatEnAttente(e)).length} />

      {/* PIN modal */}
      {pinModal && (
        <PinModal onSubmit={enterAdmin} onCancel={() => setPinModal(false)} />
      )}

      {/* Close task modal */}
      {closeTarget && (
        <CloseTaskModal entry={closeTarget} me={me}
          onSave={(data) => handleClose(closeTarget, data)}
          onCancel={() => setCloseTarget(null)} />
      )}

      {/* Ordre de travail (relu en direct depuis entries pour voir les mises à jour) */}
      {otTargetId && entries.find((e) => e.id === otTargetId) && (
        <OtModal entry={entries.find((e) => e.id === otTargetId)} entries={entries}
          me={me} isAdmin={isAdmin} onUpdate={handleUpdateEntry}
          onClose={() => setOtTargetId(null)} />
      )}

      {fichePanneGlobale}
      {hotePanne}
      {refus !== null && <AvisRefus message={refus} onClose={() => setRefus(null)} />}
      <Toast toast={toast} />
    </div>
  );
}

// =====================================================================
// ONBOARDING
// =====================================================================
function Onboarding({ onSelect, onActiverComptes }) {
  const [custom, setCustom] = useState("");
  return (
    <div className="min-h-screen bg-gradient-to-br from-ls-blue-700 via-ls-blue-600 to-ls-blue-800 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8 bg-white rounded-2xl p-6 shadow-2xl">
          <Logo size={120} withText />
          <p className="text-slate-500 text-sm italic mt-2">
            We do it better than anyone
          </p>
          <div className="mt-3">
            <span className="inline-block bg-fuchsia-600 text-white text-xs font-black px-3 py-1 rounded-full tracking-wider shadow">
              VERSION 65 — {new Date().toISOString().slice(0, 10)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-2xl">
          <h2 className="text-[#0B1E45] font-black mb-2 text-xl leading-tight">
            Carnet de bord
          </h2>
          <p className="text-slate-500 text-sm mb-4">Identifiez-vous pour commencer</p>
          <div className="space-y-5 mb-4">
            {MAINTENANCIERS_GROUPES.map((groupe) => (
              <div key={groupe.categorie}>
                <h3 className="text-slate-400 text-xs font-black mb-2">
                  {groupe.categorie}
                </h3>
                <div className="space-y-2">
                  {groupe.membres.map((m) => (
                    <button key={m} onClick={() => onSelect(m)}
                      className="w-full text-left px-4 py-3 rounded-xl bg-slate-100 hover:bg-ls-orange-500 hover:text-white text-slate-800 font-medium transition-colors border border-slate-200 hover:border-ls-orange-600 flex items-center justify-between">
                      <span>{m}</span>
                      <ChevronRight className="w-4 h-4 opacity-50" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-4">
            <label className="text-slate-600 text-xs font-bold mb-1 block">
              ou saisissez votre nom
            </label>
            <div className="flex gap-2">
              <input type="text" value={custom} onChange={(e) => setCustom(e.target.value)}
                placeholder="Votre nom"
                className="flex-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-ls-blue-500" />
              <button onClick={() => custom.trim() && onSelect(custom.trim())}
                disabled={!custom.trim()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none hover:from-ls-orange-600">
                OK
              </button>
            </div>
          </div>
          <button onClick={onActiverComptes}
            className="mt-4 w-full text-xs text-slate-400 underline">
            Direction : activer la connexion par compte
          </button>
        </div>
      </div>
    </div>
  );
}


/** Nom court de chaque module (liens « Mes autres services » de l'espace atelier) */
const TITRES_MODULES = { caisse: "Caisse", coursiers: "Courses", planning: "Planning", flotte: "Flotte", operations: "Opérations", rh: "RH",
  hse: "HSE", financier: "Financier", parametres: "Paramètres", caisseaa: "Caisse AA", terrain: "Mon espace", repertoire: "Répertoire", rapports: "Rapports", rapport_jour: "Rapport d'activité", rapport_soir: "Rapport du soir", pilotage: "Pilotage", rapport_maintenance: "Rapport Maintenance", rapport_hse: "Rapport HSE", suivi_camera: "Rapport caméras", controle: "Contrôle des sites", suivi_pieces: "Suivi des pièces", demo_chauffeur: "Démonstration chauffeur", voir_comme: "Voir comme un collaborateur" };

/** Menu du compte : rôles, changement de module, comptes (Direction), code, déconnexion */
/** Icône d'une ligne du menu du compte (habillage du 09/11/2026) */
function IconeMenu({ Icone, rouge = false }) {
  return (
    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${rouge ? "bg-red-50 text-red-600" : "bg-ls-blue-50 text-ls-blue-700"}`}>
      <Icone className="w-5 h-5" />
    </span>
  );
}

function MenuUtilisateur({ session, poste, motDePassePersonnel = false, onPortail, onComptes, onNotifications, onDeconnexion, onToast, onClose, onSession }) {
  const [codeOuvert, setCodeOuvert] = useState(false);
  const [roleTest, setRoleTest] = useState(session?.roleCaisse || "");
  const [roleEnCours, setRoleEnCours] = useState(false);
  const changerRoleTest = async (role) => {
    setRoleTest(role);
    setRoleEnCours(true);
    try {
      await appeler("changerRoleTest", { roleCaisse: role || null });
      const s = await rafraichirSession();
      if (s) onSession(s);
      onToast(`Rôle Caisse de test : ${LIBELLES_ROLE_CAISSE[role] || "aucun"}`);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
      setRoleTest(session?.roleCaisse || "");
    } finally {
      setRoleEnCours(false);
    }
  };
  const [ancien, setAncien] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);
  const okCode = ancien.length > 0 && nouveau.length >= LONGUEUR_MIN_MDP && nouveau === confirmation && nouveau !== ancien;
  const changer = async () => {
    setEnCours(true);
    try {
      await changerMonCode(ancien, nouveau);
      onToast("✅ Mot de passe modifié");
      onClose();
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };
  const ligne = "w-full text-left px-3 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:bg-slate-50 hover:border-ls-blue-200 transition font-bold text-slate-800 flex items-center gap-3";
  const fleche = <ChevronRight className="w-4 h-4 ml-auto text-slate-300 shrink-0" />;
  const champCode = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base font-bold focus:outline-none focus:ring-2 focus:ring-ls-blue-200";
  const initialesCompte = String(session?.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
  // Vision d'un collaborateur (v543) : ni mot de passe, ni code, ni déconnexion du collaborateur
  if (voirCommeActif()) return createPortal(
    <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-end sm:items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-slate-50 w-full max-w-sm rounded-t-3xl sm:rounded-3xl p-4 space-y-2.5 max-h-[92vh] overflow-y-auto">
        <div className="relative rounded-3xl bg-gradient-to-br from-purple-700 to-purple-500 text-white px-10 pt-4 pb-4 shadow-lg flex flex-col items-center text-center gap-2">
          <span className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center font-black text-xl shrink-0">{initialesCompte}</span>
          <div className="min-w-0 max-w-full">
            <div className="text-xs font-bold text-white/80">Vous voyez l'application comme</div>
            <div className="font-black text-lg leading-tight mot-entier">{session?.nom}</div>
            {poste && <div className="mt-1 text-sm font-semibold text-white/80 mot-entier">{poste}</div>}
          </div>
          <button onClick={onClose} className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-white/15" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        {onNotifications && <button onClick={onNotifications} className={ligne}><Bell className="w-5 h-5 text-ls-blue-700 shrink-0" /> Ses notifications {fleche}</button>}
        <button onClick={() => { onClose(); arreterVoirComme(); window.dispatchEvent(new CustomEvent("ls-ouvrir-module", { detail: "voir_comme" })); }} className={ligne}>
          <Users className="w-5 h-5 text-purple-700 shrink-0" /> Voir un autre collaborateur {fleche}
        </button>
        <button onClick={() => { onClose(); arreterVoirComme(); }} className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-black shadow-md flex items-center justify-center gap-2">
          <EyeOff className="w-5 h-5" /> Quitter la vision
        </button>
      </div>
    </div>, document.body);
  return createPortal(
    <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-end sm:items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-slate-50 w-full max-w-sm rounded-t-3xl sm:rounded-3xl p-4 space-y-2.5 max-h-[92vh] overflow-y-auto">
        <div className="relative rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white px-10 pt-4 pb-4 shadow-lg flex flex-col items-center text-center gap-2">
          <span className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center font-black text-xl shrink-0">{initialesCompte}</span>
          <div className="min-w-0 max-w-full">
            <div className="font-black text-lg leading-tight mot-entier">{session?.nom}</div>
            {(poste || session?.support) && (
              <div className="mt-1 text-sm font-semibold text-white/80 mot-entier">{poste || "Support technique"}</div>
            )}
          </div>
          <button onClick={onClose} className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-white/15" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        {session?.support && (
          <div className="rounded-2xl bg-purple-50 border border-purple-200 border-l-[5px] border-l-purple-500 p-3 space-y-1.5">
            <div className="text-xs font-black text-purple-800">Support : rôle Caisse</div>
            <Select value={roleTest} disabled={roleEnCours} onChange={(e) => changerRoleTest(e.target.value)}
              className="w-full px-2 py-2 rounded-xl border border-purple-200 bg-white text-sm font-medium">
              <option value="">Aucun</option>
              {Object.entries(LIBELLES_ROLE_CAISSE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <p className="text-[11px] text-purple-900">Compte invisible dans les listes, mais vos saisies et validations portent le nom « SUPPORT TECHNIQUE » : annulez vos essais.</p>
          </div>
        )}
        {onPortail && <button onClick={onPortail} className={ligne}><IconeMenu Icone={LayoutGrid} /> Changer de module{fleche}</button>}
        {onNotifications && <button onClick={onNotifications} className={ligne}><IconeMenu Icone={Bell} /> {estDirectionNotif(session) ? "Synthèse des notifications" : "Mes notifications"}{fleche}</button>}
        {onComptes && <button onClick={onComptes} className={ligne}><IconeMenu Icone={Users} /> Comptes du personnel{fleche}</button>}
        {codeOuvert ? (
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
            <div className="flex items-center gap-2 text-sm font-black text-slate-800"><IconeMenu Icone={KeyRound} /> Nouveau mot de passe</div>
            <input type="password" autoComplete="current-password" value={ancien} onChange={(e) => setAncien(e.target.value)} placeholder="Mot de passe actuel" className={champCode} />
            <input type="password" autoComplete="new-password" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder={`Nouveau (${LONGUEUR_MIN_MDP} caractères minimum)`} className={champCode} />
            <input type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="Retapez le nouveau" className={champCode} />
            <button onClick={changer} disabled={!okCode || enCours}
              className="w-full py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
              {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer le nouveau mot de passe
            </button>
          </div>
        ) : (
          (session?.roleCaisse === "DG" || session?.support || motDePassePersonnel) && (
            <button onClick={() => setCodeOuvert(true)} className={ligne}><IconeMenu Icone={KeyRound} /> Changer mon mot de passe{fleche}</button>
          )
        )}
        <button onClick={onDeconnexion} className={`${ligne} !text-red-700 mt-1`}><IconeMenu Icone={LogOut} rouge /> Se déconnecter</button>
      </div>
    </div>,
    document.body
  );
}
// =====================================================================
// HEADER
// =====================================================================
function Header({ me, online, isAdmin, modeComptes, pendingPhotos = 0, pendingWrites = 0, alertesRouges = 0, onAlertes, onAdminClick, onChangeUser }) {
  return (
    <EnTeteModule module="MAINTENANCE" session={{ nom: String(me || "").split(" (")[0] }} onMenu={onChangeUser} largeur="max-w-5xl" nomMasqueMobile
      titreCompte={modeComptes ? "Mon compte" : "Changer d'utilisateur"}>
      {online ? (
        <span className={`${PASTILLE_ENTETE} hidden sm:flex bg-emerald-500/15 border-emerald-300/30 text-emerald-200`}>
          <Wifi className="w-3.5 h-3.5" /> En ligne
        </span>
      ) : (
        <span title="Hors connexion" className={`${PASTILLE_ENTETE} bg-ls-orange-600/40 border-ls-orange-300/40 text-ls-orange-100`}>
          <WifiOff className="w-3.5 h-3.5" /><span className="hidden sm:inline">Hors ligne</span>
        </span>
      )}
      {pendingWrites > 0 && (
        <span className={`${PASTILLE_CLAIRE} text-ls-orange-200`} title={`${pendingWrites} saisie(s) en attente d'envoi`}>
          <Loader2 className="w-3.5 h-3.5" /> {pendingWrites}
        </span>
      )}
      {pendingPhotos > 0 && (
        <span className={`${PASTILLE_CLAIRE} text-ls-orange-200`} title={`${pendingPhotos} photo(s) en attente d'envoi`}>
          <Camera className="w-3.5 h-3.5" /> {pendingPhotos}
        </span>
      )}
      <button onClick={onAlertes} title="Alertes" className={PASTILLE_CLAIRE}>
        <Bell className="w-4 h-4 text-ls-orange-300" />
        {alertesRouges > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">
            {alertesRouges > 99 ? "99+" : alertesRouges}
          </span>
        )}
      </button>
      {!modeComptes && <button onClick={onAdminClick}
        className={isAdmin ? `${PASTILLE_ENTETE} bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 border-ls-orange-300 text-white` : `${PASTILLE_CLAIRE} text-ls-orange-300`}
        title={isAdmin ? "Mode admin actif — cliquer pour quitter" : "Mode administrateur"}>
        <Lock className="w-4 h-4" />
        {isAdmin && <span className="hidden sm:inline">Admin</span>}
      </button>}
    </EnTeteModule>
  );
}

// =====================================================================
// PIN MODAL — saisie du code administrateur
// =====================================================================
function PinModal({ onSubmit, onCancel }) {
  const [pin, setPin] = useState("");
  const submit = () => pin && onSubmit(pin);
  // v353 : même fenêtre que les confirmations (Fenetre, boutons Annuler / Valider de la charte)
  return (
    <Fenetre titre="Code administrateur" sous="Réservé à la responsable" Icone={Lock} onClose={onCancel}>
      <input type="password" inputMode="numeric" value={pin} autoFocus
        onChange={(e) => setPin(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="Entrez le code"
        className="w-full px-4 py-3 rounded-xl border border-slate-200 shadow-sm text-center text-2xl tracking-widest font-bold font-chiffres focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onCancel} className="flex-1 py-3 rounded-xl bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5 hover:bg-slate-50"><X className="w-4 h-4" /> Annuler</button>
        <button type="button" onClick={submit} disabled={!pin}
          className="flex-[2] py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-md"><Check className="w-4 h-4" /> Valider</button>
      </div>
    </Fenetre>
  );
}

// =====================================================================
// HOME
// =====================================================================
function Home({ entries, me, tuiles, onNew, onSeeAll, onOpenTasks, onCloseTask, onSynthese, onOpenOt }) {
  const openTasks = entries.filter(isOpen);
  const myOpenTasks = openTasks.filter((e) => e.maintenancier === me);
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = entries.filter((e) => typeof e.ts === "string" && e.ts.slice(0, 10) === today).length;
  const week = new Date(Date.now() - 7 * 86400000).toISOString();
  const weekCount = entries.filter((e) => e.ts && e.ts >= week).length;
  const dtHome = useDetail();
  const ctxHome = useContext(TachesContexte);

  // Sort open tasks by oldest first (most urgent)
  const openSorted = [...openTasks].sort((a, b) => (a.ts || "").localeCompare(b.ts || ""));

  const dateDuJour = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // Réorganisation du 12/12/2026 : avec les comptes, l'accueil est celui de la maquette (rubriques) ;
  // la saisie passe par « + Saisir » de la barre du bas, l'activité récente par « Historique »
  if (tuiles) return <div className="p-4">{tuiles}</div>;
  return (
    <div className="p-4 space-y-4">
      {dtHome.fenetre}
      <EnTetePage Icone={Wrench} decor={<IllustrationMaintenance />} titre="Maintenance de la flotte" sousTitre="Pannes, entretiens, pièces et état des engins, jour après jour" />
      {/* Bandeau du jour (habillage du 09/11/2026) : mêmes chiffres que les anciennes cartes */}
      <Bandeau>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75 first-letter:uppercase">{dateDuJour}</div>
            <div className="text-xl font-black leading-tight truncate">Bonjour{me ? ` ${String(me).replace(/\s*\(.*\)\s*$/, "")}` : ""}</div>
            <div className="text-xs text-white/80">Maintenance de la flotte</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><Wrench className="w-5 h-5" /></span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Aujourd'hui" valeur={todayCount} sous={todayCount > 1 ? "saisies" : "saisie"}
            onClick={() => dtHome.ouvrir({ titre: "Saisies d'aujourd'hui", lignes: lignesSaisiesDetail(entries.filter((e) => typeof e.ts === "string" && e.ts.slice(0, 10) === today), ctxHome.onDetail) })} />
          <ChiffreBandeau libelle="Cette semaine" valeur={weekCount} sous={weekCount > 1 ? "saisies" : "saisie"}
            onClick={() => dtHome.ouvrir({ titre: "Saisies des 7 derniers jours", lignes: lignesSaisiesDetail(entries.filter((e) => e.ts && e.ts >= week), ctxHome.onDetail) })} />
          <ChiffreBandeau libelle="À fermer" valeur={openTasks.length} alerte={openTasks.length > 0}
            sous={openTasks.length > 0 ? "Toucher pour voir" : "Rien à fermer"} onClick={openTasks.length > 0 ? onOpenTasks : undefined} />
        </div>
      </Bandeau>

      {tuiles}

      <button onClick={onNew}
        className="w-full bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-400 hover:to-ls-orange-500 text-white font-black py-6 rounded-2xl shadow-xl shadow-ls-orange-500/30 flex items-center justify-center gap-3 transition-all active:scale-[0.98]">
        <Plus className="w-7 h-7" strokeWidth={3} />
        <span className="text-xl ">Nouvelle entrée</span>
      </button>

      <button onClick={onSynthese}
        className="w-full bg-gradient-to-br from-ls-blue-700 to-ls-blue-800 hover:from-ls-blue-600 hover:to-ls-blue-700 text-white font-bold py-4 rounded-2xl shadow-lg flex items-center justify-center gap-3 transition-all active:scale-[0.98] border border-ls-blue-500">
        <BarChart3 className="w-6 h-6 text-ls-orange-400" strokeWidth={2.5} />
        <span className="text-lg ">Synthèse</span>
        <Lock className="w-4 h-4 text-ls-orange-300 ml-1" />
      </button>


      {/* MES TÂCHES OUVERTES — section pinnée */}
      {myOpenTasks.length > 0 && (
        <section className="bg-gradient-to-br from-red-50 to-ls-orange-50 border-2 border-red-300 rounded-2xl p-3">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-black text-red-900 text-base tracking-tight flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              Vos tâches à fermer ({myOpenTasks.length})
            </h2>
          </div>
          <p className="text-xs text-red-800 mb-3 italic">
            Vous devez clôturer ces tâches pour mesurer le temps d'intervention.
          </p>
          <div className="space-y-2">
            {myOpenTasks.slice(0, 3).map((e) => (
              <OpenTaskCard key={e.id} entry={e} onClose={() => onCloseTask(e)} />
            ))}
          </div>
        </section>
      )}

      {/* Other open tasks */}
      {openTasks.length > myOpenTasks.length && (
        <section className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm">
          <h3 className="flex items-center gap-2 font-black text-slate-700 text-sm mb-2"><span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500" />
            Autres tâches ouvertes ({openTasks.length - myOpenTasks.length})
          </h3>
          <div className="space-y-2">
            {openTasks
              .filter((e) => e.maintenancier !== me)
              .slice(0, 3)
              .map((e) => (
                <OpenTaskCard key={e.id} entry={e} onClose={() => onCloseTask(e)} dim />
              ))}
          </div>
          {openTasks.length > 6 && (
            <button onClick={onOpenTasks}
              className="text-sm text-ls-blue-600 font-bold mt-3 hover:underline flex items-center gap-1">
              Voir toutes les tâches ouvertes <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </section>
      )}

      <section>
        <div className="flex items-center justify-between mb-2 px-1">
          <h2 className="flex items-center gap-2 font-black text-slate-900 text-lg tracking-tight"><span aria-hidden className="w-1 h-5 rounded-full bg-ls-orange-500" />Activité récente</h2>
          <button onClick={onSeeAll}
            className="text-sm text-ls-blue-600 font-bold hover:underline flex items-center gap-1">
            Tout voir <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {entries.length === 0 ? <EmptyState /> : (
          <div className="space-y-2">
            {entries.slice(0, 5).map((e) => <EntryCard key={e.id} entry={e} compact onOpenOt={onOpenOt} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="bg-white rounded-xl p-8 text-center border-2 border-dashed border-slate-200">
      <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 mb-3">
        <ListChecks className="w-6 h-6 text-slate-400" />
      </div>
      <p className="text-slate-500 font-medium">Aucune entrée pour le moment.</p>
      <p className="text-slate-400 text-sm mt-1">
        Tapez sur <span className="font-bold">Nouvelle entrée</span> pour commencer.
      </p>
    </div>
  );
}

// =====================================================================
// OPEN TASK CARD — version compacte avec compteur de durée
// =====================================================================
// Saisies où l'on montre qui intervient et le détail de la panne (21/12/2026)
const INTERVENTIONS_PANNE = ["panne", "accident", "incident_pneu", "reparation", "attente_piece"];

function OpenTaskCard({ entry, onClose, dim }) {
  const { peutAgir, onModifier, onDetail, gerePanne, peutModifier } = useContext(TachesContexte);
  const autorise = peutAgir(entry);
  const estPanne = panneOuverte(entry) && gerePanne;
  const type = EVENT_TYPES.find((t) => t.id === entry.type);
  const Icon = type?.icon || AlertTriangle;
  const elapsed = elapsedSince(entry.ts);
  const isUrgent = elapsed > 24 * 3600 * 1000; // 24h

  return (
    <div onClick={ouvrirSiCarte(onDetail, entry)} className={`bg-white rounded-2xl p-3 border border-l-[5px] shadow-sm flex items-center gap-3 ${onDetail ? "cursor-pointer hover:shadow-md transition" : ""} ${
      isUrgent ? "border-red-200 border-l-red-500" : "border-slate-200 border-l-ls-orange-400"
    } ${dim ? "opacity-75" : ""}`}>
      <div className={`shrink-0 w-10 h-10 rounded-xl ${type?.bg || "bg-slate-500"} flex items-center justify-center shadow-sm`}>
        <Icon className="w-4 h-4 text-white" strokeWidth={2.5} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-black text-slate-900 text-sm">{type?.label}</span>
          {entry.camion && (
            <span className="font-mono text-xs font-bold bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-ls-orange-300 px-2 py-0.5 rounded-full">
              {enginId(entry.camion)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className={`text-[11px] flex items-center gap-1 font-bold rounded-full px-2 py-0.5 ${
            isUrgent ? "bg-red-50 text-red-700" : "bg-ls-orange-50 text-ls-orange-700"
          }`}>
            <Timer className="w-3 h-3" /> Ouvert depuis {fmtDuration(elapsed)}
          </span>
          {entry.ot_priorite === "Urgente" && (
            <span className="text-[11px] flex items-center gap-1 font-black rounded-full px-2 py-0.5 bg-red-600 text-white"><Flag className="w-3 h-3" /> Urgente</span>
          )}
        </div>
        <div className="flex items-center gap-x-2.5 gap-y-0.5 mt-1 flex-wrap text-[11px] text-slate-500">
          {entry.site && <span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-rose-500" />{entry.site}</span>}
          {(entry.ticket_numero || entry.ot_numero) && <span className="flex items-center gap-1 font-mono font-bold text-slate-600"><Hash className="w-3 h-3 text-indigo-500" />{entry.ticket_numero || entry.ot_numero}</span>}
          {entry.maintenancier && <span className="flex items-center gap-1"><User className="w-3 h-3 text-slate-400" />{entry.maintenancier.split(" (")[0]}</span>}
        </div>
        {entry.description && <p className="text-sm font-bold text-slate-900 mt-1 line-clamp-1">{entry.description}</p>}
        {INTERVENTIONS_PANNE.includes(entry.type) && <MaintenancierPanne e={entry} className="mt-0.5" />}
      </div>
      {autorise ? (
        <div className="shrink-0 flex flex-col gap-1">
          <button onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black flex items-center gap-1.5 shadow-md">
            <Lock className="w-4 h-4" />
            Fermer
          </button>
          {estPanne && <button onClick={() => ouvrirActionPanne({ action: "affecter", id: entry.id })} className="px-3 py-1 rounded-xl bg-white border border-ls-blue-200 text-ls-blue-700 text-xs font-bold inline-flex items-center justify-center gap-1"><Users className="w-3.5 h-3.5" />Attribuer</button>}
          {onModifier && (!peutModifier || peutModifier(entry)) && <button onClick={() => onModifier(entry)} className="px-3 py-1 rounded-xl bg-white border border-ls-blue-200 text-ls-blue-700 text-xs font-bold">Modifier</button>}
        </div>
      ) : (
        <span className="shrink-0 text-[11px] text-slate-500 text-right max-w-[7.5rem] rounded-xl bg-slate-50 border border-slate-200 px-2 py-1">🔒 Fermeture par {String(entry.maintenancier || "l'auteur").split(" (")[0]}</span>
      )}
    </div>
  );
}

// =====================================================================
// OPEN TASKS LIST VIEW
// =====================================================================
function OpenTasksView({ entries, onClose, onBack }) {
  const openTasks = entries.filter(isOpen)
    .sort((a, b) => (a.ts || "").localeCompare(b.ts || ""));

  return (
    <div className="p-4 space-y-4">
      <BoutonRetour onClick={onBack}>Retour</BoutonRetour>
      <EnTetePage Icone={Hourglass} titre="Tâches ouvertes" sousTitre="Pannes et réparations non clôturées, de la plus ancienne à la plus récente." />

      {openTasks.length === 0 ? (
        <div className="bg-emerald-50 border-2 border-dashed border-emerald-200 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-2" />
          <p className="font-bold text-emerald-900">Toutes les tâches sont fermées 🎉</p>
        </div>
      ) : (
        <div className="space-y-2">
          {openTasks.map((e) => (
            <OpenTaskCard key={e.id} entry={e} onClose={() => onClose(e)} />
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// MODIFICATION D'UNE TÂCHE OUVERTE (par son auteur : décision du 18/10/2026)
// =====================================================================
function ModifierTacheModal({ entry, me, onSave, onCancel }) {
  const engin = getEngin(entry.camion);
  const [f, setF] = useState({
    description: entry.description || "", site: entry.site || "", camion: entry.camion || "",
    km: entry.km ?? "", heures: entry.heures ?? "", ot_nature: entry.ot_nature || "", ot_priorite: entry.ot_priorite || "",
    ot_intervenants: Array.isArray(entry.ot_intervenants) ? entry.ot_intervenants : [],
  });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const estOt = OT_TYPES.includes(entry.type);
  const champs = ["description", "site", "camion", "km", "heures", ...(estOt ? ["ot_nature", "ot_priorite", "ot_intervenants"] : [])];
  const libelles = { description: "description", site: "site", camion: "engin", km: "kilométrage", heures: "heures", ot_nature: "nature", ot_priorite: "priorité", ot_intervenants: "intervenants" };
  const normal = (k, v) => (k === "km" || k === "heures" ? (v === "" || v == null ? null : Number(v)) : v);
  const changes = champs.filter((k) => JSON.stringify(normal(k, f[k]) ?? "") !== JSON.stringify(entry[k] ?? ""));
  const enregistrer = async () => {
    if (!changes.length || f.description.trim().length < 3) return;
    setEnvoi(true);
    const maj = Object.fromEntries(changes.map((k) => [k, normal(k, f[k])]));
    await onSave({ ...entry, ...maj, modifie_par: me, modifie_le: new Date().toISOString(),
      modifications: [...(Array.isArray(entry.modifications) ? entry.modifications : []), { at: new Date().toISOString(), par: me, champs: changes.map((k) => libelles[k]) }] });
    setEnvoi(false);
  };
  return createPortal(
    <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <EnTeteFenetre collant titre="Modifier la tâche ouverte" sous={`${entry.camion ? enginId(entry.camion) : "Sans engin"}${entry.site ? ` · ${entry.site}` : ""}`} Icone={Pencil} teinte={TEINTES_ETAPES.bleu} onClose={onCancel} />
        <div className="p-4 space-y-3">
        <p className="text-xs text-slate-600 rounded-xl bg-slate-50 px-3 py-2">{EVENT_TYPES.find((t) => t.id === entry.type)?.label}{entry.ticket_numero ? ` · ${entry.ticket_numero}` : ""}{entry.ot_numero ? ` · ${entry.ot_numero}` : ""} · ouverte par {String(entry.maintenancier || "").split(" (")[0]}. Les modifications sont tracées.</p>
        <div>
          <SectionLabel>Engin</SectionLabel>
          <EnginSelect value={f.camion} onChange={(v) => set("camion", v)} />
        </div>
        <div>
          <SectionLabel>Site</SectionLabel>
          <Select value={f.site} onChange={(e) => set("site", e.target.value)} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white font-medium">
            <option value="">—</option>{SITES.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </div>
        {(!engin || engin.compteur) && (
          <div className="grid grid-cols-2 gap-2">
            {(!engin || engin.compteur === "km") && <div><SectionLabel>Kilométrage</SectionLabel><input type="number" inputMode="numeric" value={f.km} onChange={(e) => set("km", e.target.value)} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200" /></div>}
            {(!engin || engin.compteur === "h") && <div><SectionLabel>Heures moteur</SectionLabel><input type="number" inputMode="numeric" value={f.heures} onChange={(e) => set("heures", e.target.value)} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200" /></div>}
          </div>
        )}
        <div>
          <SectionLabel>Description <span className="text-red-600">*</span></SectionLabel>
          <textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={3} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200" />
        </div>
        {estOt && (<>
          <div className="grid grid-cols-2 gap-2">
            <div><SectionLabel icone={Layers} teinte="violet">Nature</SectionLabel><Select value={f.ot_nature} onChange={(e) => set("ot_nature", e.target.value)} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white"><option value="">—</option>{OT_NATURES.map((n) => <option key={n} value={n}>{n}</option>)}</Select></div>
            <div><SectionLabel icone={Flag} teinte="rose">Priorité</SectionLabel><Select value={f.ot_priorite} onChange={(e) => set("ot_priorite", e.target.value)} className="w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white"><option value="">—</option>{OT_PRIORITES.map((n) => <option key={n} value={n}>{n}</option>)}</Select></div>
          </div>
          <div><SectionLabel icone={Users} teinte="bleu">Intervenants</SectionLabel><IntervenantsPicker value={f.ot_intervenants} onChange={(v) => set("ot_intervenants", v)} /></div>
        </>)}
        {Array.isArray(entry.modifications) && entry.modifications.length > 0 && (
          <div className="text-[11px] text-slate-500">Déjà modifiée : {entry.modifications.map((m) => `${fmtDate(m.at)} par ${String(m.par || "").split(" (")[0]} (${(m.champs || []).join(", ")})`).join(" ; ")}</div>
        )}
        <button disabled={envoi || !changes.length || f.description.trim().length < 3} onClick={enregistrer}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black shadow-md flex items-center justify-center gap-2"><Save className="w-5 h-5" />{envoi ? "Enregistrement…" : changes.length ? `Enregistrer (${changes.length} modification${changes.length > 1 ? "s" : ""})` : "Aucune modification"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// =====================================================================
// CLOSE TASK MODAL
// =====================================================================
function CloseTaskModal({ entry, me, onSave, onCancel }) {
  const now = new Date();
  // Format for datetime-local input
  const nowLocal = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);

  const [closedAt, setClosedAt] = useState(nowLocal);
  const [resolutionNote, setResolutionNote] = useState("");

  const type = EVENT_TYPES.find((t) => t.id === entry.type);

  // Calculate live duration preview
  const previewDuration = useMemo(() => {
    if (!entry.ts || !closedAt) return null;
    const startMs = new Date(entry.ts).getTime();
    const endMs = new Date(closedAt).getTime();
    return endMs - startMs;
  }, [entry.ts, closedAt]);

  const [signature, setSignature] = useState("");
  const canSave = closedAt && (
    previewDuration === null || previewDuration >= 0
  ) && !!signature;

  const handleSave = () => {
    onSave({
      closed_at: new Date(closedAt).toISOString(),
      closed_by: me,
      resolution_note: resolutionNote.trim() || null,
      signature: signatureDe(signature, me),
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/80 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <EnTeteFenetre collant titre="Fermer la tâche" sous="Mesurer le temps d'intervention" Icone={Lock} teinte={TEINTES_ETAPES.vert} onClose={onCancel} />

        {/* Recap */}
        <div className="m-4 mb-0 p-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white">
          <div className="flex items-start gap-3">
            {type && (
              <div className={`shrink-0 w-11 h-11 rounded-xl ${type.bg} flex items-center justify-center shadow-sm`}>
                {(() => { const I = type.icon; return <I className="w-5 h-5 text-white" />; })()}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-900">{type?.label}</span>
                {entry.camion && (
                  <span className="font-mono text-xs bg-ls-blue-700 text-ls-orange-400 px-1.5 py-0.5 rounded">
                    {enginId(entry.camion)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-x-2.5 gap-y-0.5 mt-1 flex-wrap text-[11px] text-slate-500">
                {entry.site && <span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-rose-500" />{entry.site}</span>}
                {(entry.ticket_numero || entry.ot_numero) && <span className="flex items-center gap-1 font-mono font-bold text-slate-600"><Hash className="w-3 h-3 text-indigo-500" />{entry.ticket_numero || entry.ot_numero}</span>}
                {entry.ot_priorite && <span className={`flex items-center gap-1 font-bold ${entry.ot_priorite === "Urgente" ? "text-red-600" : ""}`}><Flag className="w-3 h-3" />{entry.ot_priorite}</span>}
              </div>
              <p className="text-xs text-slate-600 mt-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-sky-600 shrink-0" /> Ouverte le {fmtDate(entry.ts)} par {entry.maintenancier?.split(" (")[0]}
              </p>
              {entry.description && (
                <p className="text-sm font-bold text-slate-900 mt-2 rounded-xl bg-white border-l-[3px] border-violet-300 px-2.5 py-1.5">{entry.description}</p>
              )}
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="p-4 space-y-4">
          <div>
            <SectionLabel icone={CalendarClock} teinte="vert">Date et heure de fermeture</SectionLabel>
            <input type="datetime-local" value={closedAt}
              onChange={(e) => setClosedAt(e.target.value)}
              max={nowLocal}
              className="w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white font-medium" />
            {previewDuration !== null && (
              <div className={`mt-2 px-3 py-2.5 rounded-xl flex items-center gap-3 ${
                previewDuration < 0
                  ? "bg-red-50 text-red-800 border border-red-200"
                  : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm"
              }`}>
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${previewDuration < 0 ? "bg-red-100" : "bg-white/20"}`}><Timer className="w-5 h-5" /></span>
                {previewDuration < 0
                  ? <span className="font-bold text-sm">Date invalide (avant l'ouverture)</span>
                  : <span className="min-w-0"><span className="block text-[11px] text-white/80">Durée totale de l'intervention</span><span className="block font-black text-lg leading-tight">{fmtDuration(previewDuration)}</span></span>}
              </div>
            )}
          </div>

          <div>
            <SectionLabel icone={FileText} teinte="violet">Note de résolution <span className="text-slate-400 font-normal">(facultatif)</span></SectionLabel>
            <textarea value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Comment la panne a-t-elle été résolue ? Pièces remplacées, action menée…"
              rows={3}
              className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white resize-none" />
          </div>

          <div>
            <SignaturePad value={signature} onChange={setSignature} label="Signature de l'intervenant" nom={String(me || "").split(" (")[0]} />
            {!signature && <p className="mt-1 text-xs text-red-600 font-medium">Signez pour pouvoir fermer la tâche.</p>}
          </div>

          <div className="rounded-xl bg-white border border-slate-200 border-l-4 border-l-amber-500 p-3 text-xs text-slate-700 flex gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>En fermant la tâche, vous validez qu'elle est terminée ; le temps écoulé est enregistré comme durée d'intervention.</span>
          </div>
        </div>

        <div className="sticky bottom-0 p-4 border-t border-slate-100 flex gap-2 bg-white/95 backdrop-blur">
          <button onClick={onCancel}
            className="flex-1 px-4 py-3 rounded-2xl bg-white border-2 border-slate-200 font-bold text-slate-700">
            Annuler
          </button>
          <button onClick={handleSave} disabled={!canSave}
            className="flex-[2] px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black shadow-lg flex items-center justify-center gap-2">
            <Lock className="w-5 h-5" />
            Fermer la tâche
          </button>
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// ENTRY CARD
// =====================================================================
function EntryCard({ entry, compact, onDelete, onCloseTask, isAdmin, onOpenOt, onAddJustificatif, onFiche }) {
  const tache = useContext(TachesContexte);
  const type = EVENT_TYPES.find((t) => t.id === entry.type) || EVENT_TYPES[0];
  const Icon = type.icon;
  const status = STATUSES.find((s) => s.id === entry.statut);
  const [showPhoto, setShowPhoto] = useState(false);
  const open = isOpen(entry);
  const elapsed = open ? elapsedSince(entry.ts) : null;
  const locked = false; // suppression : Direction seule (formation du 19/10/2026) — le bouton n'est affiché qu'à elle

  return (
    <>
    <div onClick={ouvrirSiCarte(tache.onDetail, entry)} title="Voir le détail"
      className={`bg-white rounded-2xl shadow-sm border overflow-hidden ${tache.onDetail ? "cursor-pointer hover:shadow-md active:scale-[0.995] transition" : ""} ${
      open ? "border-red-300" : "border-slate-200"
    }`}>
      <div className={`h-1.5 bg-gradient-to-r ${type.bgGradient}`} />
      <div className="p-3">
        <div className="flex items-start gap-3">
          <div className={`shrink-0 w-11 h-11 rounded-2xl ${type.bg} flex items-center justify-center shadow-md`}>
            <Icon className="w-5 h-5 text-white" strokeWidth={2.5} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-black text-slate-900">{type.label}</span>
              {entry.camion && (
                <span className="font-mono text-xs font-bold bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-ls-orange-300 px-2 py-0.5 rounded-full shadow-sm">
                  {enginId(entry.camion)}
                </span>
              )}
              {status && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${status.color}`}>
                  {status.label}
                </span>
              )}
              {open && (
                <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-red-100 text-red-800 flex items-center gap-1">
                  <Timer className="w-3 h-3" /> {fmtDuration(elapsed)}
                </span>
              )}
            </div>
            {entry.piece && (
              <div className="text-sm text-slate-700 mt-1">
                <span className="font-medium">{entry.piece}</span>
                {entry.quantite > 1 && <span className="text-slate-500"> × {entry.quantite}</span>}
              </div>
            )}
            {(OUTFLOW_TYPES.includes(entry.type) || entry.type === "piece_recue") && (entry.provenance || entry.stock_site || entry.emplacement || entry.ancienne_piece) && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {entry.type === "piece_changee" && entry.provenance === "achat_direct" && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">Achetée directement</span>
                )}
                {entry.type !== "piece_recue" && entry.provenance !== "achat_direct" && entry.stock_site && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center gap-1">
                    <Warehouse className="w-3 h-3" /> Du stock : {entry.stock_site}{entry.emplacement ? ` · ${entry.emplacement}` : ""}
                  </span>
                )}
                {entry.type === "piece_recue" && entry.emplacement && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 flex items-center gap-1">
                    <Warehouse className="w-3 h-3" /> {entry.emplacement}
                  </span>
                )}
                {entry.ancienne_piece && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    Ancienne pièce : {entry.ancienne_piece === "rebut" ? "mise au rebut" : "conservée (réparable)"}
                  </span>
                )}
              </div>
            )}
            {(entry.ot_numero || entry.ticket_numero || entry.km != null || entry.heures != null) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {entry.ticket_numero && <span className="text-xs font-bold px-2 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 flex items-center gap-1 font-mono"><Hash className="w-3 h-3" />{entry.ticket_numero}</span>}
                {entry.ot_numero && (
                  onOpenOt ? (
                    <button onClick={() => onOpenOt(entry)}
                      className="text-xs font-bold px-2.5 py-1 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white flex items-center gap-1 shadow-sm">
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      {OT_TYPES.includes(entry.type) ? `Ordre de travail ${entry.ot_numero}` : `Lié à ${entry.ot_numero}`}
                    </button>
                  ) : (
                    <span className="text-xs font-bold px-2 py-1 rounded-full bg-ls-blue-50 text-ls-blue-700">{entry.ot_numero}</span>
                  )
                )}
                {entry.km != null && (
                  <span className="text-xs font-mono font-bold px-2 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1"><Gauge className="w-3 h-3" />{fmtNum(entry.km)} km</span>
                )}
                {entry.heures != null && (
                  <span className="text-xs font-mono font-bold px-2 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1"><Gauge className="w-3 h-3" />{fmtNum(entry.heures)} h</span>
                )}
              </div>
            )}
            {INTERVENTIONS_PANNE.includes(entry.type) && <ResumePanne e={entry} />}
            {entry.description && (
              <div className={`text-sm font-bold text-slate-900 mt-1.5 ${INTERVENTIONS_PANNE.includes(entry.type) ? "whitespace-pre-line" : "line-clamp-2"} rounded-xl bg-slate-50 border-l-[3px] border-violet-300 px-2.5 py-1.5`}>{entry.description}</div>
            )}
            {INTERVENTIONS_PANNE.includes(entry.type) && !entry.doublon_de && (
              <div className="mt-1.5">
                <MaintenancierPanne e={entry} masquerAucun={entry.type === "panne"} />
                <DetailsPanne e={entry} sans={["constat", ...(entry.resolution_note ? ["travaux"] : [])]} max={12} />
              </div>
            )}
            {entry.resolution_note && (
              <div className={`text-sm text-emerald-800 mt-1.5 ${INTERVENTIONS_PANNE.includes(entry.type) ? "" : "line-clamp-2"} rounded-xl bg-emerald-50 border-l-[3px] border-emerald-400 px-2.5 py-1.5`}>
                <CheckCircle2 className="w-3.5 h-3.5 inline -mt-0.5 mr-1" />{entry.resolution_note}
              </div>
            )}
            {Array.isArray(entry.checklist) && entry.checklist.length > 0 && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold bg-teal-50 text-teal-800 border border-teal-200 px-2 py-1 rounded-full">
                <ClipboardCheck className="w-3.5 h-3.5" />
                Check-list : {entry.checklist.length} étape{entry.checklist.length > 1 ? "s" : ""} vérifiée{entry.checklist.length > 1 ? "s" : ""}
              </div>
            )}
            {(entry.signature?.image || entry.signature_fermeture?.image) && (
              <div className="mt-2 flex flex-wrap gap-2">
                <SignatureAffichee s={entry.signature} />
                <SignatureAffichee s={entry.signature_fermeture} titre="Intervention signée par" />
              </div>
            )}
            {statutPhotos(entry) && statutPhotos(entry) !== "complet" && (
              <div className={`mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full ${statutPhotos(entry) === "rouge" ? "bg-red-600 text-white" : statutPhotos(entry) === "regularise" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-amber-50 text-amber-900 border border-amber-300"}`}>
                <Camera className="w-3.5 h-3.5" /> {LIBELLES_PHOTO[statutPhotos(entry)]}
              </div>
            )}
            {estRoulante(entry) && (
              <div className={`mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full border ${delaiDepasse(entry) ? "bg-red-50 text-red-800 border-red-300" : "bg-amber-50 text-amber-900 border-amber-300"}`}><TruckIcon className="w-3.5 h-3.5" /> {libelleRoulante(entry)}</div>
            )}
            {entry.type === "panne" && entry.statut !== "termine" && !entry.doublon_de && !intervenantsDe(entry).length && (
              <div className="mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full bg-red-50 text-red-800 border border-red-200"><Wrench className="w-3.5 h-3.5" /> Affectation Maintenance en attente</div>
            )}
            {entry.doublon_de && (
              <div className="mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">Rattachée à la panne déjà ouverte</div>
            )}
            {entry.type === "panne" && !diagnosticComplet(entry) && (
              <div className="mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200"><Stethoscope className="w-3.5 h-3.5" /> Diagnostic à compléter</div>
            )}
            {onFiche && ["panne", "accident", "incident_pneu"].includes(entry.type) && (
              <button onClick={() => onFiche(entry)} className="mt-2 mr-1 inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white">{entry.type === "panne" ? "Fiche panne" : "Fiche"} &amp; photos</button>
            )}
            {entry.type === "accident" && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold bg-rose-50 text-rose-900 border border-rose-200 px-2 py-1 rounded-full">
                {TYPES_ACCIDENT[entry.accident_type] || "Accident"} · gravité {GRAVITES[entry.accident_gravite] || "?"}{entry.accident_immobilise ? " · immobilisé" : " · sans immobilisation"}{entry.accident_hse ? " · déclaration HSE" : ""}
              </div>
            )}
            {entry.type === "incident_pneu" && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold bg-rose-50 text-rose-900 border border-rose-200 px-2 py-1 rounded-full">
                {TYPES_INCIDENT_PNEU[entry.incident_type] || "Incident"} · position {entry.position_pneu || "?"}{entry.serie_pneu ? ` · n° ${entry.serie_pneu}` : ""}{entry.cout_incident ? ` · ${new Intl.NumberFormat("fr-FR").format(entry.cout_incident)} F` : ""}{entry.panne_liee ? " · panne liée" : ""}
              </div>
            )}
            {Array.isArray(entry.appoints) && entry.appoints.length > 0 && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200 px-2 py-1 rounded-full">
                <Droplet className="w-3.5 h-3.5" /> Appoint : {libelleAppoints(entry.appoints)}
              </div>
            )}
            {entry.type === "attente_piece" && (entry.fournisseur || entry.date_prevue) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {entry.fournisseur && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium bg-yellow-50 text-yellow-800 border border-yellow-300 px-2 py-1 rounded-full">
                    <Store className="w-3 h-3" /> {entry.fournisseur}
                  </span>
                )}
                {entry.date_prevue && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium bg-yellow-50 text-yellow-800 border border-yellow-300 px-2 py-1 rounded-full">
                    <CalendarClock className="w-3 h-3" /> Prévu : {entry.date_prevue.split("-").reverse().join("/")}
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center gap-x-3 gap-y-1 mt-2.5 pt-2 border-t border-slate-100 text-xs text-slate-500 flex-wrap">
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3 text-sky-600" />
                {compact ? fmtDateShort(entry.ts) : fmtDate(entry.ts)}
              </span>
              {entry.site && (
                <span className="flex items-center gap-1 font-medium text-slate-600">
                  <MapPin className="w-3 h-3 text-rose-500" />{entry.site}{entry.lieu ? ` · ${entry.lieu}` : ""}
                </span>
              )}
              {entry.maintenancier && (
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3 text-slate-400" />{entry.maintenancier.split(" (")[0]}
                </span>
              )}
              {entry.duration_ms && (
                <span className="flex items-center gap-1 font-bold text-emerald-700">
                  <Timer className="w-3 h-3" />Durée: {fmtDuration(entry.duration_ms)}
                </span>
              )}
              {entry.duree_min && !entry.duration_ms && (
                <span className="flex items-center gap-1 font-medium text-slate-700">
                  <Clock className="w-3 h-3" />{fmtDuration(entry.duree_min, true)}
                </span>
              )}
              {entry.montant && (
                <span className="flex items-center gap-1 font-bold text-purple-700">
                  <Banknote className="w-3 h-3" />{fmtFCFA(entry.montant)}
                </span>
              )}
              {entry.photoURL && (
                <button onClick={() => setShowPhoto(true)}
                  className="flex items-center gap-1 font-medium text-ls-blue-600 hover:underline">
                  <Camera className="w-3 h-3" /> Voir photo
                </button>
              )}
            </div>
            {/* Badge validation pour les sorties de pièces (pièce changée, rebut) */}
            {OUTFLOW_TYPES.includes(entry.type) && (
              <div className="mt-2">
                {entry.validation === "validee" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                    <Check className="w-3 h-3" /> Sortie validée{entry.validatedBy && entry.validatedBy !== "Admin" ? ` par ${entry.validatedBy.split(" (")[0]}` : ""}
                  </span>
                ) : entry.validation === "rejetee" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                    <X className="w-3 h-3" /> Sortie refusée
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-ls-orange-100 text-ls-orange-700 text-xs font-bold">
                    <Clock className="w-3 h-3" /> En attente de validation
                  </span>
                )}
              </div>
            )}
            {entry.caisse?.num && <div className="mt-2"><BadgeCaisse c={entry.caisse} /></div>}
            {entry._enAttente && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200 px-2 py-1 rounded-full">
                <Loader2 className="w-3.5 h-3.5" /> Pas encore envoyé — partira au retour du réseau
              </div>
            )}
            {/* Validation des achats */}
            {isAchat(entry) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {entry.validation_achat === "validee" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                    <Check className="w-3 h-3" /> Achat validé par {(entry.achat_valide_par || "").split(" (")[0]}
                  </span>
                ) : entry.validation_achat === "rejetee" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                    <X className="w-3 h-3" /> Achat refusé{entry.achat_motif_refus ? ` : ${entry.achat_motif_refus}` : ""}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold">
                    <Clock className="w-3 h-3" /> Achat à valider
                  </span>
                )}
                {!entry.photoURL && (
                  <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">Justificatif manquant</span>
                )}
                {!entry.photoURL && onAddJustificatif && entry.validation_achat !== "rejetee" && (
                  <JustificatifButton entry={entry} onAdd={onAddJustificatif} small />
                )}
              </div>
            )}
            {/* Close button if open */}
            {open && onCloseTask && tache.peutAgir(entry) && (
              <div className="mt-2 flex gap-1.5">
                <button onClick={() => onCloseTask(entry)}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm">
                  <Lock className="w-3 h-3" /> {panneOuverte(entry) && tache.gerePanne ? "Fermer la panne" : "Fermer la tâche"}
                </button>
                {panneOuverte(entry) && tache.gerePanne && <button onClick={() => ouvrirActionPanne({ action: "affecter", id: entry.id })} className="px-3.5 py-1.5 rounded-full bg-white border border-ls-blue-200 text-ls-blue-700 text-xs font-bold inline-flex items-center gap-1"><Users className="w-3 h-3" />Attribuer</button>}
                {tache.onModifier && (!tache.peutModifier || tache.peutModifier(entry)) && <button onClick={() => tache.onModifier(entry)} className="px-3.5 py-1.5 rounded-full bg-white border border-ls-blue-200 text-ls-blue-700 text-xs font-bold">Modifier</button>}
              </div>
            )}
            {open && onCloseTask && !tache.peutAgir(entry) && (
              <div className="mt-2 text-[11px] text-slate-500">🔒 Modification et fermeture par {String(entry.maintenancier || "l'auteur").split(" (")[0]}</div>
            )}
          </div>
          {onDelete && (
            locked ? (
              <div className="shrink-0 p-2 text-slate-300" title="Verrouillé : suppression impossible après 24 h">
                <Lock className="w-4 h-4" />
              </div>
            ) : (
              <button onClick={async (ev) => {
                ev.stopPropagation();
                if ((await confirmer("Supprimer cette saisie ?", { titre: "Supprimer la saisie", ok: "Supprimer" }))) onDelete(entry.id, entry.photoURL);
              }}
                className="shrink-0 p-2 rounded-full hover:bg-red-50 text-slate-400 hover:text-red-600">
                <Trash2 className="w-4 h-4" />
              </button>
            )
          )}
        </div>
      </div>
    </div>

    {showPhoto && entry.photoURL && (
      <div className="fixed inset-0 bg-black z-50 flex items-center justify-center p-4"
        onClick={() => setShowPhoto(false)}>
        <button className="absolute top-4 right-4 p-2 rounded-full bg-white/20 text-white">
          <X className="w-6 h-6" />
        </button>
        <img src={entry.photoURL} alt="Pièce ou panne"
          className="max-w-full max-h-full object-contain rounded-xl" />
      </div>
    )}
    </>
  );
}

// =====================================================================
// NEW ENTRY FORM
// =====================================================================
/** Types où un montant d'achat est saisi : achat hors stock, pièce changée achetée directement */
const needsMontantAchat = (type, provenance) =>
  type === "achat" || (type === "piece_changee" && provenance === "achat_direct");

/** Derniers relevés des chauffeurs (pointage) pour les engins choisis ; relus quand la liste change (01/01/2027) */
function useRelevesChauffeurs(ids) {
  const [releves, setReleves] = useState({});
  const cle = [...new Set(ids.filter(Boolean).map((c) => getEngin(c)?.id || c))].sort().join("|");
  useEffect(() => {
    if (!cle) return;
    let fini = false;
    const vehicules = cle.split("|").map((id) => ({ id, alias: getEngin(id)?.alias || [] }));
    commandePointage("derniersCompteursEngins", { vehicules })
      .then((r) => { if (!fini) setReleves((m) => ({ ...m, ...(r?.releves || {}) })); })
      .catch(() => {});
    return () => { fini = true; };
  }, [cle]);
  return releves;
}

function NewEntry({ me, entries, stock, preset, onSave, onCancel, onDemandeAchat, chauffeurs = [], encadrement = [] }) {
  const [type, setType] = useState(preset?.type || "");
  const [camion, setCamion] = useState(preset?.camion || "");
  const [site, setSite] = useState("");
  const [lieuHorsSite, setLieuHorsSite] = useState("");
  const [description, setDescription] = useState("");
  const [piece, setPiece] = useState("");
  const [pieceCustom, setPieceCustom] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [montant, setMontant] = useState("");
  const [duree, setDuree] = useState("");
  const [statut, setStatut] = useState("en_cours");
  const [km, setKm] = useState("");
  const [fournisseur, setFournisseur] = useState("");
  const [datePrevue, setDatePrevue] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState([]);
  // Compteurs
  const [heures, setHeures] = useState("");
  // Ordre de travail
  const [otNature, setOtNature] = useState("Correctif");
  const [otPriorite, setOtPriorite] = useState("Normale");
  const [intervenants, setIntervenants] = useState(estEncadre(me) ? [] : [me]);
  // Un superviseur ne se déclare jamais maintenancier : il est retiré des intervenants dès que la liste est connue
  useEffect(() => { if (estEncadre(me)) setIntervenants((l) => l.filter((m) => !estEncadre(m))); }, [me, ENCADREMENT_REP.size]);
  // Mouvements de stock
  const [provenance, setProvenance] = useState("stock");
  const [stockId, setStockId] = useState("");
  const [ancienne, setAncienne] = useState("");
  const [otLink, setOtLink] = useState("");
  const [emplacement, setEmplacement] = useState("");
  const [prixUnitaire, setPrixUnitaire] = useState("");
  const [motifRepetition, setMotifRepetition] = useState("");
  const [signature, setSignature] = useState("");
  // Maintenance journalière : appoints (liquide + litres)
  const [appoints, setAppoints] = useState([]);
  // Document administratif
  // Achat : paiement et rattachement
  const [modePaiement, setModePaiement] = useState("");
  const [payePar, setPayePar] = useState("");
  const [achatGeneral, setAchatGeneral] = useState(false);
  const [docType, setDocType] = useState(preset?.doc_type || "vt");
  // Accident / incident (V5 §9) ; entretien ou lavage qui rend le matériel indisponible (§12)
  const [accidentType, setAccidentType] = useState("");
  const [accidentGravite, setAccidentGravite] = useState("");
  const [accidentImmobilise, setAccidentImmobilise] = useState(false);
  const [accidentEtat, setAccidentEtat] = useState("panne");
  const [accidentHse, setAccidentHse] = useState(false);
  const [accidentTemoins, setAccidentTemoins] = useState("");
  const [accidentMesures, setAccidentMesures] = useState("");
  const [indisponible, setIndisponible] = useState(false);
  // Panne déclarée, le camion travaille encore (16/12/2026) : 7 jours au plus, alertes quotidiennes
  const [roule, setRoule] = useState(false);
  const [lavageType, setLavageType] = useState("");
  // Incident pneu
  const [incidentType, setIncidentType] = useState("");
  const [positionPneu, setPositionPneu] = useState("");
  const [seriePneu, setSeriePneu] = useState("");
  const [coutIncident, setCoutIncident] = useState("");
  const [dateIncident, setDateIncident] = useState("");
  const [panneLiee, setPanneLiee] = useState("");
  const [chauffeurPneu, setChauffeurPneu] = useState("");
  // Classement de la panne (v563) : système, sous-système, organe, symptôme, cause
  const [classement, setClassement] = useState({ diag_systeme: "", diag_sous_systeme: "", diag_composant: "", diag_symptome: "", diag_cause_cat: "" });
  const manquesPanne = type === "panne" ? manquesCategoriePanne(classement, "maintenance") : [];
  const [intervenantPneu, setIntervenantPneu] = useState(MAINTENANCIERS.includes(me) && !estEncadre(me) ? me : "");
  // Formation du 19/10/2026 (point 13) : options de la journalière, types de dépannage, saisie groupée
  const [prestationsJour, setPrestationsJour] = useState([]);
  const [typesDepannage, setTypesDepannage] = useState([]);
  const [groupe, setGroupe] = useState(false);
  const [camionsGroupe, setCamionsGroupe] = useState([]);
  const [compteursGroupe, setCompteursGroupe] = useState({});
  const [chauffeursGroupe, setChauffeursGroupe] = useState({});
  const [dateEffet, setDateEffet] = useState("");
  const [dateExpiration, setDateExpiration] = useState("");
  // Étapes (panne, réparation, journalière) : « Suivant » ne bloque jamais, une étape quittée affiche ses points manquants
  const [etape, setEtape] = useState(preset?.type ? 2 : 1);
  const [vus, setVus] = useState(() => new Set());

  const isDaily = type === "maintenance_journaliere";
  const isVidange = type === "vidange";
  const isAttente = type === "attente_piece";
  const activeChecklistDef = isDaily ? DAILY_CHECKLIST : isVidange ? VIDANGE_CHECKLIST : null;
  const hasChecklist = !!activeChecklistDef;
  const allChecklistItems = activeChecklistDef ? activeChecklistDef.flatMap((g) => g.items.map((i) => i.id)) : [];
  const checklistColor = isDaily ? "teal" : "amber";

  // Groupes de la check-list dépliés (v281) : le premier au départ, le suivant s'ouvre quand un groupe est complet
  const [ouverts, setOuverts] = useState([]);
  useEffect(() => { setOuverts(activeChecklistDef ? [activeChecklistDef[0].group] : []); }, [type]);
  const basculerGroupe = (nom) => setOuverts((o) => (o.includes(nom) ? o.filter((x) => x !== nom) : [...o, nom]));
  const apresCoche = (group, apres) => {
    if (!group.items.every((i) => apres.includes(i.id))) return;
    const suivant = activeChecklistDef.find((g) => g.group !== group.group && !g.items.every((i) => apres.includes(i.id)));
    setOuverts((o) => [...o.filter((x) => x !== group.group), ...(suivant && !o.includes(suivant.group) ? [suivant.group] : [])]);
  };
  const toggleCheck = (id, group) => {
    const apres = checklist.includes(id) ? checklist.filter((x) => x !== id) : [...checklist, id];
    setChecklist(apres);
    if (group) apresCoche(group, apres);
  };
  const cocherGroupe = (group) => {
    const ids = group.items.map((i) => i.id);
    const complet = ids.every((x) => checklist.includes(x));
    const apres = complet ? checklist.filter((x) => !ids.includes(x)) : [...new Set([...checklist, ...ids])];
    setChecklist(apres);
    if (!complet) apresCoche(group, apres);
  };
  const checkAll = () => setChecklist(allChecklistItems);
  const uncheckAll = () => setChecklist([]);

  // Réinitialiser la check-list quand on change de type
  useEffect(() => { setChecklist([]); setPrestationsJour([]); setTypesDepannage([]); if (!TYPES_GROUPABLES.includes(type)) setGroupe(false); }, [type]);
  const basculerPrestation = (p) => {
    const ids = (DAILY_CHECKLIST.find((g) => g.group === p.groupe)?.items || []).map((i) => i.id);
    const actif = prestationsJour.includes(p.id);
    setPrestationsJour((l) => (actif ? l.filter((x) => x !== p.id) : [...l, p.id]));
    setChecklist((l) => (actif ? l.filter((x) => !ids.includes(x)) : [...new Set([...l, ...ids])]));
  };
  const groupable = TYPES_GROUPABLES.includes(type);
  const enGroupe = groupable && groupe;
  const aEngin = enGroupe ? camionsGroupe.length >= 2 : !!camion;

  useEffect(() => {
    setOtNature(type === "vidange" ? "Préventif" : "Correctif");
    setStockId("");
  }, [type]);

  useEffect(() => {
    if (type === "reparation") setStatut("en_cours");
    else if (type === "panne") setStatut("en_cours");
    else if (type === "piece_recue") setStatut("termine");
    else if (type === "piece_changee") setStatut("termine");
    else if (type === "achat") setStatut("termine");
    else if (type === "rebut") setStatut("termine");
    else if (type === "releve_compteur") setStatut("termine");
    else if (["document_admin", "incident_pneu", "accident", "lavage"].includes(type)) setStatut("termine");
  }, [type]);

  const typeObj = EVENT_TYPES.find((t) => t.id === type);
  const isRebut = type === "rebut";
  const isRecue = type === "piece_recue";
  const isOt = OT_TYPES.includes(type);
  // Pièce choisie dans le stock (n'importe quel magasin) : pièce changée « du stock » ou rebut
  const pickFromStock = isRebut || (type === "piece_changee" && provenance === "stock");
  const stockItem = pickFromStock ? stock.find((s) => s.id === stockId) : null;
  const isDocAdmin = type === "document_admin";
  const docSansEcheance = DOC_SANS_ECHEANCE.some((d) => d.id === docType);
  const isIncidentPneu = type === "incident_pneu";
  const isAccident = type === "accident";
  const isLavage = type === "lavage";
  // Pannes récentes de l'engin, pour lier un pneu éclaté à la panne qu'il a causée (une seule panne comptée)
  const pannesEngin = useMemo(() => (isIncidentPneu && camion
    ? entries.filter((e) => e.type === "panne" && enginId(e.camion) === enginId(camion)).slice(0, 10) : []), [isIncidentPneu, camion, entries]);
  // Achat soumis à validation : achat hors stock, pièce achetée directement, entrée en stock avec prix
  const estAchat = needsMontantAchat(type, provenance) || (type === "piece_recue" && toNum(prixUnitaire) > 0);
  const needsPiece = type && type !== "panne" && type !== "reparation" && type !== "releve_compteur" && !isDocAdmin && !isIncidentPneu && !isAccident && !isLavage;
  const needsMontant = type === "achat" || (type === "piece_changee" && provenance === "achat_direct");
  const needsDuree = type === "reparation";
  const finalPiece = pickFromStock ? (stockItem?.part || "") : piece === "Autre pièce" ? pieceCustom : piece;
  // Achat répété : même pièce pour le même engin dans les 90 jours (éléments filtrants exclus) → motif obligatoire
  const repetitions = useMemo(() => (estAchat && camion ? achatsRepetesMaintenance(entries, { piece: finalPiece, camion }) : []),
    [estAchat, camion, finalPiece, entries]);
  // Un pneu (enveloppe) ne se suit que dans Pneumatiques : pas d'entrée, de sortie ni de rebut comme une pièce
  const pneuCommePiece = ["piece_recue", "piece_changee", "rebut"].includes(type) && estPneu(finalPiece);
  const requiresClosure = typeObj?.requiresClosure;
  const engin = getEngin(camion);
  // Un attelage n'a pas de compteur ; sinon on n'affiche que le compteur de l'engin (km ou heures)
  const showCounters = COUNTER_TYPES.includes(type) && !(engin && !engin.compteur) && !enGroupe;
  const showKm = !engin || engin.compteur === "km";
  const showHeures = !engin || engin.compteur === "h";
  const isReleve = type === "releve_compteur";
  const counterRequired = isVidange || isReleve;
  const compteursGroupeManquants = enGroupe ? camionsGroupe.filter((c) => uniteCompteurEngin(c) && !compteursGroupe[c]) : [];
  const chauffeursGroupeManquants = enGroupe && type === "panne" ? camionsGroupe.filter((c) => !String(chauffeursGroupe[c] || "").trim()) : [];
  const chauffeurPanneManque = type === "panne" && (enGroupe ? chauffeursGroupeManquants.length > 0 : !chauffeurPneu.trim());
  const compteurManque = counterRequired && (enGroupe ? compteursGroupeManquants.length > 0 : !km && !heures);
  // Dernier relevé connu : le plus récent entre la saisie de la Maintenance et le pointage du chauffeur (proposé)
  const relevesChauffeurs = useRelevesChauffeurs(COUNTER_TYPES.includes(type) ? (enGroupe ? camionsGroupe : [camion]) : []);
  const releveDe = (c, u) => c ? dernierReleveConnu(lastCounter(entries, c, u), relevesChauffeurs[getEngin(c)?.id || c], u) : null;
  const lastKm = releveDe(camion, "km");
  const lastHeures = releveDe(camion, "heures");
  // Le relevé du chauffeur est proposé dans la case vide (à vérifier) ; la cohérence est signalée sans bloquer
  useEffect(() => {
    if (enGroupe || !COUNTER_TYPES.includes(type)) return;
    if (lastKm?.propose && !km && (!engin || engin.compteur === "km")) setKm(String(lastKm.valeur));
    if (lastHeures?.propose && !heures && (!engin || engin.compteur === "h")) setHeures(String(lastHeures.valeur));
  }, [lastKm?.valeur, lastHeures?.valeur, camion, type, enGroupe]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!enGroupe || !COUNTER_TYPES.includes(type)) return;
    const ajout = {};
    for (const c of camionsGroupe) { const u = uniteCompteurEngin(c); const r = u && releveDe(c, u); if (r?.propose && !compteursGroupe[c]) ajout[c] = String(r.valeur); }
    if (Object.keys(ajout).length) setCompteursGroupe((m) => ({ ...ajout, ...m }));
  }, [relevesChauffeurs, camionsGroupe.join("|"), type, enGroupe]); // eslint-disable-line react-hooks/exhaustive-deps
  const alerteCompteur = enGroupe ? null
    : (km && controleCompteur(km, lastKm, "km")) || (heures && controleCompteur(heures, lastHeures, "heures")) || null;
  const alertesGroupe = enGroupe ? Object.fromEntries(camionsGroupe.map((c) => { const u = uniteCompteurEngin(c); const a = u && controleCompteur(compteursGroupe[c], releveDe(c, u), u); return [c, a?.message || null]; }).filter(([, m]) => m)) : {};
  const stockDispo = Number(stockItem?.quantity) || 0;
  const qteTooHigh = pickFromStock && stockItem && Number(quantite) > stockDispo;
  // OT récents du camion, pour rattacher une pièce changée à une intervention
  const otChoices = useMemo(
    () => entries
      .filter((e) => e.ot_numero && OT_TYPES.includes(e.type) && (!camion || enginId(e.camion) === enginId(camion)))
      .slice(0, 15),
    [entries, camion]
  );
  const manqueMecanicien = ["reparation", "vidange"].includes(type) && estEncadre(me) && !intervenants.filter((m) => !estEncadre(m)).length;
  const canSubmit = type
    && (type === "panne" ? camion : true)
    && (needsPiece ? finalPiece : true)
    && (needsMontant ? montant : true)
    && (pickFromStock ? stockItem && !qteTooHigh : true)
    && (isRebut ? description.trim().length > 0 : true)
    && (isRecue ? site : true)
    && (isDaily ? (description.trim().length > 0 && checklist.length > 0 && aEngin) : true)
    && (isDaily ? appoints.every((a) => a.liquide) : true)
    && (isVidange ? (description.trim().length > 0 && checklist.length > 0 && aEngin && !compteurManque) : true)
    && (isReleve ? (camion && (km || heures)) : true)
    && (isDocAdmin ? (camion && (dateExpiration || docSansEcheance)) : true)
    && (isIncidentPneu ? (camion && incidentType && positionPneu.trim() && description.trim().length > 0 && chauffeurPneu.trim() && intervenantPneu) : true)
    && (isAccident ? (camion && accidentType && accidentGravite && description.trim().length > 0) : true)
    // SAF, 29/10/2026 : chauffeur présent sur le camion obligatoire pour déclarer une panne
    && (type === "panne" ? !chauffeurPanneManque : true)
    && (type === "panne" ? !manquesPanne.length : true)
    && (isLavage ? aEngin : true)
    && (enGroupe ? camionsGroupe.length >= 2 : true)
    // Un superviseur ne se déclare jamais maintenancier (26/12/2026) : réparation ou vidange saisie par un superviseur = le mécanicien est choisi
    && (manqueMecanicien ? false : true)
    && (estAchat ? fournisseur.trim().length > 0 : true)
    && (repetitions.length ? motifRepetition.trim().length >= 4 : true)
    && (TYPES_SIGNES.includes(type) ? !!signature : true)
    && !pneuCommePiece
    && (type === "achat" ? ((camion || achatGeneral) && site) : true)
    && (isAttente ? (finalPiece && fournisseur.trim().length > 0 && datePrevue && camion) : true)
    && !saving;

  const enEtapes = true;
  const vis = (n) => etape === n;
  const enginExige = type === "panne" || isDaily || isLavage || isVidange || isReleve || isDocAdmin || isIncidentPneu || isAccident || isAttente;
  const enginManque = (enginExige && !aEngin) || (type === "achat" && !camion && !achatGeneral);
  const siteManque = (isRecue || type === "achat") && !site;
  const descManque = (hasChecklist || isRebut || isIncidentPneu || isAccident) && !description.trim();
  const koEtapes = { 1: [], 2: [], 3: [], 4: [] };
  if (manqueMecanicien) koEtapes[3].push("Choisir le mécanicien qui a fait le travail (un superviseur ne peut pas être déclaré maintenancier)");
  if (!type) koEtapes[1].push("Choisir le type de tâche");
  if (enginManque) koEtapes[2].push(enGroupe ? "Ajouter au moins deux engins" : type === "achat" ? "Choisir l’engin ou cocher « achat général »" : "Choisir l’engin");
  if (siteManque) koEtapes[2].push(isRecue ? "Choisir le magasin (site) qui reçoit la pièce" : "Choisir le site");
  if (compteurManque) koEtapes[2].push("Saisir le kilométrage ou les heures moteur");
  if (chauffeurPanneManque) koEtapes[2].push(enGroupe ? `Choisir le chauffeur présent sur chaque engin (${chauffeursGroupeManquants.join(", ")})` : "Choisir le chauffeur présent sur le camion");
  for (const m of manquesPanne) koEtapes[3].push(`Indiquer ${m}`);
  if (isAccident && !accidentType) koEtapes[3].push("Choisir la nature de l’accident");
  if (isAccident && !accidentGravite) koEtapes[3].push("Choisir la gravité");
  if (isIncidentPneu && !incidentType) koEtapes[3].push("Choisir le type d’incident");
  if (isIncidentPneu && !positionPneu.trim()) koEtapes[3].push("Indiquer la position du pneu");
  if (isIncidentPneu && !chauffeurPneu.trim()) koEtapes[3].push("Choisir le chauffeur concerné");
  if (isIncidentPneu && !intervenantPneu) koEtapes[3].push("Choisir le maintenancier intervenant");
  if (isDocAdmin && !dateExpiration && !docSansEcheance) koEtapes[3].push("Saisir la date d’expiration");
  if (pickFromStock && !stockItem) koEtapes[3].push("Choisir l’article du stock");
  else if (needsPiece && !finalPiece) koEtapes[3].push(isAttente ? "Choisir la pièce attendue" : "Choisir la pièce");
  if (qteTooHigh) koEtapes[3].push(`Quantité supérieure au stock disponible (${stockDispo})`);
  if (pneuCommePiece) koEtapes[3].push("Un pneu se saisit dans Pneumatiques, pas comme une pièce");
  if (isAttente && !fournisseur.trim()) koEtapes[3].push("Indiquer le fournisseur");
  if (isAttente && !datePrevue) koEtapes[3].push("Indiquer la date prévue de réception");
  if (needsMontant && !montant) koEtapes[3].push("Saisir le montant");
  if (estAchat && !isAttente && !fournisseur.trim()) koEtapes[3].push("Indiquer le fournisseur");
  if (repetitions.length && motifRepetition.trim().length < 4) koEtapes[3].push("Donner le motif de ce nouvel achat");
  if (hasChecklist && !checklist.length) koEtapes[3].push("Cocher au moins un point de la check-list");
  if (isDaily && !appoints.every((a) => a.liquide)) koEtapes[3].push("Choisir le liquide de chaque appoint");
  if (descManque) koEtapes[3].push(isRebut ? "Donner le motif de la mise au rebut" : isDaily ? "Décrire ce que vous avez fait"
    : isVidange ? "Détailler la vidange (huile, quantité, prochain entretien)" : "Décrire les circonstances");
  if (TYPES_SIGNES.includes(type) && !signature) koEtapes[4].push("Signer le mouvement de stock");
  const allerA = (n) => {
    if (!type && n > 1) return;
    setVus((x) => new Set([...x, etape]));
    setEtape(n);
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch { /* ancien navigateur */ }
  };
  const nomCourt = (x) => String(x || "").split(" (")[0];
  const ouiNon = (v) => (v ? "Oui" : "Non");
  const recapSaisie = !type ? [] : [
    { e: 1, Icone: typeObj?.icon || LayoutGrid, teinte: "bleu", lib: "Type", val: typeObj?.label },
    { e: 2, Icone: TruckIcon, teinte: "bleu", lib: enGroupe ? "Engins" : "Engin", val: enGroupe ? camionsGroupe.join(", ") : camion || (type === "achat" && achatGeneral ? "Achat général (atelier)" : ""), manque: enginManque },
    { e: 2, Icone: isRecue ? Store : MapPin, teinte: "rose", lib: isRecue ? "Magasin" : "Site", val: site === "Hors site" && lieuHorsSite.trim() ? `Hors site · ${lieuHorsSite.trim()}` : site, manque: siteManque },
    ...(showCounters ? [{ e: 2, Icone: Gauge, teinte: "ambre", lib: "Compteur", val: [km && `${km} km`, heures && `${heures} h`].filter(Boolean).join(" · "), manque: compteurManque }] : []),
    ...(enGroupe && COUNTER_TYPES.includes(type) ? [{ e: 2, Icone: Gauge, teinte: "ambre", lib: "Compteurs", val: camionsGroupe.filter((c) => compteursGroupe[c]).map((c) => `${c} : ${compteursGroupe[c]} ${uniteCompteurEngin(c) === "heures" ? "h" : "km"}`).join(" · "), manque: compteurManque }] : []),
    ...(type === "panne" ? [{ e: 2, Icone: UserCheck, teinte: "sarcelle", lib: enGroupe ? "Chauffeurs présents" : "Chauffeur présent", val: enGroupe ? camionsGroupe.filter((c) => chauffeursGroupe[c]).map((c) => `${c} : ${chauffeursGroupe[c]}`).join(" · ") : chauffeurPneu.trim(), manque: chauffeurPanneManque }] : []),
    ...(isAccident ? [
      { e: 3, Icone: ShieldAlert, teinte: "rose", lib: "Nature", val: TYPES_ACCIDENT[accidentType], manque: !accidentType },
      { e: 3, Icone: Flag, teinte: "rose", lib: "Gravité", val: GRAVITES[accidentGravite], manque: !accidentGravite },
      { e: 3, Icone: AlertTriangle, teinte: "ambre", lib: "Matériel immobilisé", val: accidentImmobilise ? (accidentEtat === "arret" ? "Oui · arrêt complet" : "Oui · en panne") : "Non" },
      { e: 3, Icone: ShieldCheck, teinte: "vert", lib: "Déclaration HSE", val: ouiNon(accidentHse) },
    ] : []),
    ...(isIncidentPneu ? [
      { e: 3, Icone: AlertCircle, teinte: "rose", lib: "Type d’incident", val: TYPES_INCIDENT_PNEU[incidentType], manque: !incidentType },
      { e: 3, Icone: CircleDot, teinte: "ardoise", lib: "Position · n° de série", val: [positionPneu.trim(), seriePneu.trim()].filter(Boolean).join(" · "), manque: !positionPneu.trim() },
      { e: 3, Icone: UserCheck, teinte: "sarcelle", lib: "Chauffeur concerné", val: chauffeurPneu.trim(), manque: !chauffeurPneu.trim() },
      { e: 3, Icone: Wrench, teinte: "orange", lib: "Maintenancier intervenant", val: nomCourt(intervenantPneu), manque: !intervenantPneu },
    ] : []),
    ...(isDocAdmin ? [
      { e: 3, Icone: FileText, teinte: "indigo", lib: "Document", val: DOCS_SAISIE.find((d) => d.id === docType)?.label },
      { e: 3, Icone: CalendarClock, teinte: "rose", lib: "Expiration", val: dateExpiration ? fmtJour(dateExpiration) : "", manque: !dateExpiration },
    ] : []),
    ...(isLavage && lavageType.trim() ? [{ e: 3, Icone: Droplet, teinte: "ciel", lib: "Type de lavage", val: lavageType.trim() }] : []),
    ...(isLavage || isDaily ? [{ e: 3, Icone: AlertTriangle, teinte: "ambre", lib: "Matériel indisponible", val: ouiNon(indisponible) }] : []),
    ...(isOt ? [
      ...(type === "panne" || type === "reparation" ? [{ e: 3, Icone: Wrench, teinte: "orange", lib: "Type de dépannage", val: typesDepannage.join(", ") }] : []),
      { e: 3, Icone: Flag, teinte: otPriorite === "Urgente" ? "rose" : "indigo", lib: "Nature · priorité", val: `${otNature} · ${otPriorite}` },
      { e: 3, Icone: Users, teinte: "bleu", lib: "Intervenants", val: (intervenants || []).map(nomCourt).join(", ") },
    ] : []),
    ...(isDaily ? [
      { e: 3, Icone: Sparkles, teinte: "sarcelle", lib: "Prestations du jour", val: prestationsJour.map((id) => PRESTATIONS_JOUR.find((x) => x.id === id)?.label || id).join(", ") },
      { e: 3, Icone: Droplet, teinte: "ambre", lib: "Appoints", val: appoints.filter((a) => a.liquide).map((a) => `${a.liquide}${a.litres ? ` ${a.litres} L` : ""}`).join(", ") },
    ] : []),
    ...(hasChecklist ? [{ e: 3, Icone: ListChecks, teinte: "vert", lib: "Check-list", val: checklist.length ? `${checklist.length} / ${allChecklistItems.length} points cochés` : "", manque: !checklist.length }] : []),
    ...(needsPiece ? [{ e: 3, Icone: pickFromStock ? Boxes : Package, teinte: "orange", lib: pickFromStock ? "Article du stock" : isAttente ? "Pièce attendue" : "Pièce", val: finalPiece ? `${finalPiece} × ${quantite}` : "", manque: !finalPiece || qteTooHigh || pneuCommePiece }] : []),
    ...(isRecue ? [{ e: 3, Icone: Store, teinte: "vert", lib: "Localisation dans le magasin", val: emplacement.trim() }] : []),
    ...(type === "piece_changee" ? [
      { e: 3, Icone: Recycle, teinte: "ardoise", lib: "Ancienne pièce", val: ancienne === "rebut" ? "Mise au rebut" : ancienne === "conservee" ? "Conservée (réparable)" : "" },
      { e: 3, Icone: ClipboardCheck, teinte: "bleu", lib: "Ordre de travail", val: otLink },
    ] : []),
    ...(isAttente ? [
      { e: 3, Icone: Store, teinte: "ambre", lib: "Fournisseur", val: fournisseur.trim(), manque: !fournisseur.trim() },
      { e: 3, Icone: CalendarClock, teinte: "ambre", lib: "Réception prévue", val: datePrevue ? fmtJour(datePrevue) : "", manque: !datePrevue },
    ] : []),
    ...(needsMontant ? [
      { e: 3, Icone: Banknote, teinte: "violet", lib: "Montant total", val: montant ? fmtFCFA(toNum(montant)) : "", manque: !montant },
      { e: 3, Icone: Store, teinte: "violet", lib: "Fournisseur", val: fournisseur.trim(), manque: !fournisseur.trim() },
    ] : []),
    ...(repetitions.length ? [{ e: 3, Icone: Repeat, teinte: "orange", lib: "Motif du nouvel achat", val: motifRepetition.trim(), manque: motifRepetition.trim().length < 4 }] : []),
    ...(needsDuree && duree ? [{ e: 3, Icone: Timer, teinte: "ciel", lib: "Durée estimée", val: fmtDuration(Number(duree), true) }] : []),
    { e: 3, Icone: FileText, teinte: "violet", lib: isDaily ? "Ce que vous avez fait" : isRebut ? "Motif de la mise au rebut" : "Description", val: description.trim(), manque: descManque },
    { e: 3, Icone: Activity, teinte: "indigo", lib: "Statut", val: STATUSES.find((x) => x.id === statut)?.label },
    { e: 4, Icone: Camera, teinte: "ciel", lib: "Photo", val: photoFile ? "1 photo jointe" : "Aucune" },
    ...(TYPES_SIGNES.includes(type) ? [{ e: 4, Icone: Pencil, teinte: "ardoise", lib: "Signature", val: signature ? "Signée" : "", manque: !signature }] : []),
  ];

  const handlePhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setPhotoPreview(e.target.result);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    if (saving) return;
    setSaving(true);
    const qte = needsPiece ? Number(quantite) || 1 : null;
    const pu = isRecue ? toNum(prixUnitaire)
      : pickFromStock ? (Number(stockItem?.prix_unitaire) || null) : null;
    const entry = {
      ts: new Date().toISOString(),
      type,
      maintenancier: me,
      camion: (enGroupe ? camionsGroupe[0] : camion) || null,
      camions_groupe: enGroupe ? camionsGroupe : undefined,
      compteurs_groupe: enGroupe && COUNTER_TYPES.includes(type) ? compteursGroupe : undefined,
      compteurs_alertes: enGroupe && Object.keys(alertesGroupe).length ? alertesGroupe : undefined,
      compteur_alerte: !enGroupe && showCounters && alerteCompteur ? alerteCompteur.message : undefined,
      chauffeurs_groupe: enGroupe && type === "panne" ? chauffeursGroupe : undefined,
      site: site || null,
      ...(site === "Hors site" && lieuHorsSite.trim() ? { lieu: lieuHorsSite.trim() } : {}),
      description: description.trim() || null,
      piece: needsPiece ? finalPiece : null,
      quantite: qte,
      // Montant : saisi (achat), ou calculé quantité × prix unitaire (stock)
      montant: needsMontant ? toNum(montant) : pu ? pu * qte : null,
      duree_min: needsDuree && duree ? Number(duree) : null,
      statut,
      km: showCounters ? toNum(km) : null,
      heures: showCounters ? toNum(heures) : null,
      closed_at: null,
      closed_by: null,
      resolution_note: null,
      duration_ms: null,
      checklist: hasChecklist ? checklist : null,
      motif_repetition: repetitions.length ? motifRepetition.trim() : undefined,
      signature: TYPES_SIGNES.includes(type) ? signatureDe(signature, me) : undefined,
      appoints: isDaily ? appoints.filter((a) => a.liquide).map((a) => ({ liquide: a.liquide, litres: litres(a.litres) })) : undefined,
      fournisseur: isAttente || isRecue || needsMontant ? fournisseur.trim() || null : null,
      // Paiement (séparation demandeur / payeur / validateur)
      mode_paiement: estAchat ? modePaiement || null : undefined,
      paye_par: estAchat ? payePar || null : undefined,
      achat_general: type === "achat" ? achatGeneral && !camion : undefined,
      date_prevue: isAttente ? datePrevue : null,
      // Ordre de travail (le numéro est attribué à l'enregistrement)
      ot_numero: type === "piece_changee" ? otLink || null : undefined,
      ot_nature: isOt ? otNature : undefined,
      ot_priorite: isOt ? otPriorite : undefined,
      ot_intervenants: isOt ? intervenants.filter((m) => !estEncadre(m)) : undefined,
      // Mouvement de stock
      provenance: type === "piece_changee" ? provenance : undefined,
      stockId: pickFromStock ? stockId : undefined,
      stock_site: pickFromStock ? stockItem?.site : undefined,
      emplacement: pickFromStock ? stockItem?.emplacement || null : isRecue ? emplacement.trim() || null : undefined,
      prix_unitaire: pu || undefined,
      ancienne_piece: type === "piece_changee" ? ancienne || null : undefined,
      // Document administratif (VT, assurance, carte de transport)
      doc_type: isDocAdmin ? docType : undefined,
      date_effet: isDocAdmin ? dateEffet || null : undefined,
      date_expiration: isDocAdmin ? dateExpiration : undefined,
      // Incident pneu (cahier RH V2.0, §14) : pas de montant d'achat (rien n'est repris dans la Caisse)
      incident_type: isIncidentPneu ? incidentType : undefined,
      position_pneu: isIncidentPneu ? positionPneu.trim() : undefined,
      serie_pneu: isIncidentPneu ? seriePneu.trim() || null : undefined,
      cout_incident: isIncidentPneu ? toNum(coutIncident) : undefined,
      date_incident: isIncidentPneu ? (dateIncident ? new Date(dateIncident).toISOString() : new Date().toISOString()) : undefined,
      panne_liee: isIncidentPneu ? panneLiee || null : undefined,
      // Formation du 19/10/2026 (point 12) : intervention liée au maintenancier, attribuée au chauffeur (dossier RH)
      chauffeur_nom: isIncidentPneu || type === "panne" ? chauffeurPneu.trim() : undefined,
      intervenant_pneu: isIncidentPneu ? String(intervenantPneu).split(" (")[0] : undefined,
      prestations_jour: isDaily && prestationsJour.length ? prestationsJour.map((id) => PRESTATIONS_JOUR.find((p) => p.id === id)?.label || id) : undefined,
      types_depannage: (type === "panne" || type === "reparation") && typesDepannage.length ? typesDepannage : undefined,
      ...(type === "panne" ? Object.fromEntries(Object.entries(classement).filter(([, v]) => String(v || "").trim())) : {}),
      // Accident / incident (V5 §9) : l'immobilisation rend le matériel indisponible (panne ou arrêt complet)
      accident_type: isAccident ? accidentType : undefined,
      accident_gravite: isAccident ? accidentGravite : undefined,
      accident_immobilise: isAccident ? accidentImmobilise : undefined,
      etat_resultant: isAccident && accidentImmobilise ? accidentEtat : undefined,
      accident_hse: isAccident ? accidentHse : undefined,
      accident_temoins: isAccident ? accidentTemoins.trim() || null : undefined,
      accident_mesures: isAccident ? accidentMesures.trim() || null : undefined,
      lavage_type: isLavage ? lavageType || null : undefined,
      // Entretien ou lavage qui rend le matériel indisponible (sinon : événement parallèle, matériel opérationnel)
      indisponible: isLavage || isDaily ? indisponible : undefined,
      ...(type === "panne" && roule ? { roule: true, roule_depuis: Date.now() } : {}),
    };
    try {
      await onSave(entry, photoFile);
    } catch {
      setSaving(false);
    }
  };

  return (
    <div className="saisie-v341 p-4 space-y-3 max-w-3xl mx-auto [&>section]:bg-white [&>section]:rounded-3xl [&>section]:border [&>section]:border-slate-100 [&>section]:shadow-[0_4px_18px_rgba(15,40,90,0.08)] [&>section]:p-4">
      {/* Habillage v341 (même style que la demande d'achat, demande de David du 23/11/2026) */}
      <BoutonRetour onClick={onCancel}>Accueil</BoutonRetour>
      <section className="!p-0 relative !rounded-3xl overflow-hidden !shadow-lg !border-0 bg-gradient-to-r from-ls-blue-800 via-ls-blue-700 to-ls-blue-600 text-white">
        <img src="/camion-entete.jpg" alt="" aria-hidden className="pointer-events-none absolute right-0 top-0 h-full w-auto max-w-[50%] object-cover object-left opacity-80 [mask-image:linear-gradient(to_right,transparent,black_45%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_45%)]" />
        <svg aria-hidden viewBox="0 0 160 60" preserveAspectRatio="none" className="absolute right-0 bottom-0 w-32 h-9">
          <defs><linearGradient id="saisie-vague" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FF9A3C" stopOpacity="0" /><stop offset="0.35" stopColor="#FF8A2B" /><stop offset="1" stopColor="#F57A1C" /></linearGradient></defs>
          <path d="M0 60 C55 58 115 42 160 6 L160 60 Z" fill="url(#saisie-vague)" />
        </svg>
        <div className="relative flex items-center gap-3 px-4 py-4 min-h-[96px]">
          <span className="w-14 h-14 rounded-2xl bg-white shadow-md flex items-center justify-center shrink-0"><ClipboardCheck className="w-7 h-7 text-ls-orange-500" strokeWidth={2.4} /></span>
          <span aria-hidden className="w-px self-stretch bg-white/25 shrink-0" />
          <div className="min-w-0 [text-shadow:0_1px_6px_rgba(11,30,69,0.6)]">
            <h2 className="text-xl font-black leading-tight">Saisie Maintenance</h2>
            <p className="text-xs text-white/90 truncate">{String(me || "").split(" (")[0]}</p>
            {typeObj && (() => { const Icon = typeObj.icon; return <span className={`mt-1.5 inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-white text-xs font-black shadow ${typeObj.bg} [text-shadow:none]`}><Icon className="w-3.5 h-3.5" />{typeObj.label}</span>; })()}
          </div>
        </div>
      </section>
      {enEtapes && <BarreEtapes etapes={ETAPES_SAISIE} etape={etape} ko={koEtapes} vus={vus} onAller={allerA} />}
      {/* Type */}
      {vis(1) && (
      <section>
        <SectionLabel icone={LayoutGrid} teinte="bleu" sous="Choisissez ce que vous déclarez">Type de tâche</SectionLabel>
        <div className="space-y-3" role="radiogroup" aria-label="Type de tâche">
          {GROUPES_TYPES.map((g, gi) => {
            const visibles = EVENT_TYPES.filter((t) => !t.cache);
            const liste = visibles.filter((t) => g.ids.includes(t.id)
              || (gi === GROUPES_TYPES.length - 1 && !GROUPES_TYPES.some((x) => x.ids.includes(t.id))));
            if (!liste.length) return null;
            return (
              <div key={g.titre}>
                <div className="flex items-center gap-2 mb-1.5">
                  <span aria-hidden className={`w-5 h-5 rounded-md flex items-center justify-center ${TEINTES_ETAPES[g.teinte]}`}><g.Icone className="w-3 h-3" /></span>
                  <span className="text-[11px] font-black text-slate-500">{g.titre}</span>
                  <span aria-hidden className="flex-1 h-px bg-slate-100" />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {liste.map((t) => {
                    const Icon = t.icon; const pris = type === t.id;
                    return (
                      <button key={t.id} type="button" role="radio" aria-checked={pris} onClick={() => setType(t.id)}
                        className={`relative flex flex-col items-center justify-center gap-1.5 p-2 min-h-[78px] rounded-2xl border-2 text-[11px] font-bold text-center leading-tight transition-all ${
                          pris ? `${t.border} bg-gradient-to-br ${t.bgGradient} ${t.text} shadow-md` : "border-slate-100 bg-white text-slate-700 shadow-sm hover:border-slate-300"}`}>
                        <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${pris ? "bg-white/20" : `${t.bg} text-white`}`}><Icon className="w-5 h-5" strokeWidth={2.4} /></span>
                        {t.label}
                        {pris && <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white text-slate-900 flex items-center justify-center"><Check className="w-2.5 h-2.5" /></span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        {typeObj && <p className="text-xs text-slate-600 mt-2 rounded-xl bg-slate-50 px-3 py-2">{typeObj.hint}</p>}
        {onDemandeAchat && (
          <button type="button" onClick={onDemandeAchat} className="mt-2 w-full text-left px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 text-xs">
            🛒 <b>Un achat (pièce, consommable, prestation) ?</b> {MESSAGE_ACHAT_PAR_DEMANDE} <u>Ouvrir les demandes d'achat</u>
          </button>
        )}
        {requiresClosure && (
          <div className="mt-2 px-3 py-2 rounded-lg bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-900 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Cette tâche devra être <strong>fermée</strong> ultérieurement pour mesurer la durée totale d'intervention.</span>
          </div>
        )}
      </section>
      )}

      {type && (
        <>
          {/* Camion */}
          {vis(2) && (
          <section>
            <SectionLabel icone={TruckIcon} teinte="bleu" sous="Matériel concerné par la saisie">
              Immatriculation {type === "piece_recue" || type === "rebut" ? "(optionnel)" : ""}
            </SectionLabel>
            {groupable && (
              <label className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700">
                <input type="checkbox" checked={groupe} onChange={(e) => { setGroupe(e.target.checked); if (e.target.checked && camion && !camionsGroupe.includes(camion)) setCamionsGroupe([camion]); }} className="w-5 h-5" />
                Saisie groupée : plusieurs engins (une fiche par engin)
              </label>
            )}
            {enGroupe ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {camionsGroupe.map((c) => (
                    <span key={c} className="px-2 py-1 rounded-lg bg-ls-blue-700 text-white text-xs font-mono font-bold flex items-center gap-1">{c}
                      <button type="button" onClick={() => setCamionsGroupe((l) => l.filter((x) => x !== c))} aria-label={`Retirer ${c}`} className="ml-1 font-black">×</button></span>
                  ))}
                  {!camionsGroupe.length && <span className="text-xs text-slate-500">Ajoutez au moins deux engins.</span>}
                </div>
                <EnginSelect value="" emptyLabel="+ Ajouter un engin" onChange={(v) => { if (v && !camionsGroupe.includes(v)) setCamionsGroupe((l) => [...l, v]); }} />
                <p className="text-[11px] text-slate-500">{camionsGroupe.length} engin(s) : la même saisie (check-list, description, photo) est enregistrée pour chacun. {COUNTER_TYPES.includes(type) ? "Le compteur se saisit pour chaque engin." : ""}{type === "panne" ? " Le chauffeur aussi : une panne et un bon d'intervention par engin." : ""}</p>
              </div>
            ) : (
            <EnginSelect value={camion} onChange={(v) => { setCamion(v); if (v) setAchatGeneral(false); }} />
            )}
            {type === "achat" && !camion && (
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={achatGeneral} onChange={(e) => setAchatGeneral(e.target.checked)}
                  className="w-5 h-5" />
                Achat général (atelier, sans engin précis)
              </label>
            )}
            {engin && (
              <p className="text-xs text-slate-500 mt-2 italic">
                {FAMILLES.find((f) => f.id === engin.famille)?.label} · {engin.marque}
                {engin.attelage ? ` · attelage ${engin.attelage}` : ""}
              </p>
            )}
          </section>
          )}

          {/* Site */}
          {vis(2) && (
          <section>
            <SectionLabel icone={isRecue ? Store : MapPin} teinte="rose">
              {isRecue ? <>Magasin (site) qui reçoit la pièce <span className="text-red-600">*</span></> : "Site"}
            </SectionLabel>
            <Select value={site} onChange={(e) => setSite(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl border bg-white ${
                isRecue && !site ? "border-red-300" : "border-slate-200"
              } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`}>
              <option value="">— Sélectionner un site —</option>
              {SITES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            {site === "Hors site" && <input value={lieuHorsSite} onChange={(e) => setLieuHorsSite(e.target.value)} placeholder="Lieu (ville, axe) — ex. entre Abidjan et Bouaké"
              className="mt-2 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />}
          </section>
          )}

          {/* Compteurs : kilométrage + heures moteur */}
          {enGroupe && COUNTER_TYPES.includes(type) && vis(2) && camionsGroupe.length > 0 && (
            <section>
              <SectionLabel icone={Gauge} teinte="ambre" sous="Kilométrage ou heures moteur de chaque engin">
                Compteurs {counterRequired ? <span className="text-red-600">*</span> : <span className="text-slate-400 normal-case font-normal">(optionnel)</span>}
              </SectionLabel>
              <div className="space-y-2">
                {camionsGroupe.map((c) => { const u = uniteCompteurEngin(c); return (
                  <div key={c} className="grid grid-cols-[7rem_1fr] gap-2 items-end">
                    <span className="font-mono text-xs font-bold text-[#0B1E45] pb-3">{c}</span>
                    {u ? (
                      <CounterInput value={compteursGroupe[c] || ""} onChange={(v) => setCompteursGroupe((m) => ({ ...m, [c]: v }))}
                        unit={u === "heures" ? "h" : "km"} unite={u} label={u === "heures" ? "Heures moteur" : "Kilométrage"} last={releveDe(c, u)}
                        required={counterRequired && !compteursGroupe[c]} />
                    ) : <span className="text-xs text-slate-500 pb-3">Attelage : pas de compteur</span>}
                  </div>
                ); })}
              </div>
            </section>
          )}
          {showCounters && vis(2) && (
            <section>
              <SectionLabel icone={Gauge} teinte="ambre" sous="Kilométrage et / ou heures moteur relevés">
                Compteurs {counterRequired
                  ? <span className="text-red-600">*</span>
                  : <span className="text-slate-400 normal-case font-normal">(optionnel)</span>}
              </SectionLabel>
              <div className={`grid gap-2 ${showKm && showHeures ? "grid-cols-2" : "grid-cols-1"}`}>
                {showKm && (
                  <CounterInput value={km} onChange={setKm} unit="km" unite="km" label="Kilométrage" last={lastKm}
                    required={counterRequired && !km && !heures} />
                )}
                {showHeures && (
                  <CounterInput value={heures} onChange={setHeures} unit="h" unite="heures" label="Heures moteur" last={lastHeures}
                    required={counterRequired && !km && !heures} />
                )}
              </div>
            </section>
          )}

          {/* Accident / incident (V5 §9) */}
          {isAccident && vis(3) && (
            <section className="!border-l-4 !border-l-rose-500 space-y-3">
              <div>
                <SectionLabel icone={ShieldAlert} teinte="rose">Nature <span className="text-red-600">*</span></SectionLabel>
                <div className="grid grid-cols-3 gap-1.5">
                  {Object.entries(TYPES_ACCIDENT).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setAccidentType(k)}
                      className={`py-2 rounded-xl text-xs font-bold border-2 ${accidentType === k ? "bg-gradient-to-r from-red-600 to-red-500 text-white border-rose-700" : "bg-white text-slate-600 border-slate-200"}`}>{l}</button>
                  ))}
                </div>
              </div>
              <div>
                <SectionLabel icone={Flag} teinte="rose">Gravité <span className="text-red-600">*</span></SectionLabel>
                <div className="grid grid-cols-4 gap-1.5">
                  {Object.entries(GRAVITES).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setAccidentGravite(k)}
                      className={`py-2 rounded-xl text-xs font-bold border-2 ${accidentGravite === k ? "bg-gradient-to-r from-red-600 to-red-500 text-white border-rose-700" : "bg-white text-slate-600 border-slate-200"}`}>{l}</button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={accidentImmobilise} onChange={(e) => setAccidentImmobilise(e.target.checked)} /> Le matériel ne peut plus travailler (immobilisé)</label>
              {accidentImmobilise && (
                <Select value={accidentEtat} onChange={(e) => setAccidentEtat(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                  <option value="panne">En panne (réparation nécessaire)</option><option value="arret">À l'arrêt complet (expertise, immobilisation administrative…)</option>
                </Select>
              )}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={accidentHse} onChange={(e) => setAccidentHse(e.target.checked)} /> Déclaration HSE faite / à faire</label>
              <input value={accidentTemoins} onChange={(e) => setAccidentTemoins(e.target.value)} placeholder="Conducteur et témoins concernés (si connus)" className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
              <input value={accidentMesures} onChange={(e) => setAccidentMesures(e.target.value)} placeholder="Mesures immédiates prises" className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
              <p className="text-xs text-rose-900 italic">En cas de danger ou de blessure : protéger les personnes d'abord (procédure HSE). Les photos peuvent être ajoutées plus tard ; aucun diagnostic médical ici.</p>
            </section>
          )}
          {type === "panne" && vis(3) && (
            <section className="!border-l-4 !border-l-amber-500 space-y-2">
              <label className="flex items-start gap-2 text-sm font-bold"><input type="checkbox" className="mt-0.5" checked={roule} onChange={(e) => setRoule(e.target.checked)} /> Le camion peut encore travailler (réparation sous {DELAI_ROULANTE_JOURS} jours)</label>
              <p className="text-xs text-amber-900">Il n'est pas immobilisé : le chauffeur continue de pointer avec. La Maintenance et les Opérations reçoivent une alerte chaque jour ; après {DELAI_ROULANTE_JOURS} jours, la Direction aussi.</p>
            </section>
          )}
          {(isLavage || isDaily) && vis(3) && (
            <section className="!border-l-4 !border-l-sky-500 space-y-2">
              {isLavage && <input value={lavageType} onChange={(e) => setLavageType(e.target.value)} placeholder="Type de lavage (complet, châssis, cabine…)" className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />}
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={indisponible} onChange={(e) => setIndisponible(e.target.checked)} /> Le matériel est indisponible pendant {isLavage ? "le lavage" : "l'entretien"}</label>
              <p className="text-xs text-sky-900">Sinon le matériel reste opérationnel (événement parallèle). La fin se déclare dans le Tableau de bord (« Changer l'état »).</p>
            </section>
          )}

          {/* Incident pneu */}
          {isIncidentPneu && vis(3) && (
            <section className="!border-l-4 !border-l-rose-500 space-y-3">
              <div>
                <SectionLabel icone={AlertCircle} teinte="rose">Type d'incident <span className="text-red-600">*</span></SectionLabel>
                <div className="grid grid-cols-3 gap-1.5">
                  {Object.entries(TYPES_INCIDENT_PNEU).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setIncidentType(k)}
                      className={`py-2.5 rounded-xl text-xs font-bold border-2 ${incidentType === k ? "bg-gradient-to-r from-red-600 to-red-500 text-white border-rose-700" : "bg-white text-slate-600 border-slate-200"}`}>{l}</button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <SectionLabel icone={CircleDot} teinte="ardoise">Position du pneu <span className="text-red-600">*</span></SectionLabel>
                  <input value={positionPneu} onChange={(e) => setPositionPneu(e.target.value)} placeholder="Ex. E1G, R2DE…"
                    className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!positionPneu.trim() ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
                </div>
                <div>
                  <SectionLabel icone={Hash} teinte="ardoise">N° de série (si connu)</SectionLabel>
                  <input value={seriePneu} onChange={(e) => setSeriePneu(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
                </div>
                <div>
                  <SectionLabel icone={CalendarClock} teinte="ciel">Date et heure de l'incident</SectionLabel>
                  <input type="datetime-local" value={dateIncident} onChange={(e) => setDateIncident(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
                </div>
                <div>
                  <SectionLabel icone={Banknote} teinte="vert">Coût (FCFA)</SectionLabel>
                  <input value={coutIncident} inputMode="numeric" onChange={(e) => setCoutIncident(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
                </div>
              </div>
              {pannesEngin.length > 0 && (
                <div>
                  <SectionLabel icone={AlertTriangle} teinte="rose">Panne causée par cet incident (facultatif)</SectionLabel>
                  <Select value={panneLiee} onChange={(e) => setPanneLiee(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                    <option value="">Aucune</option>
                    {pannesEngin.map((p) => <option key={p.id} value={p.id}>{fmtJour(String(p.ts).slice(0, 10))} — {p.description || "Panne"}</option>)}
                  </Select>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <SectionLabel icone={UserCheck} teinte="sarcelle">Chauffeur concerné <span className="text-red-600">*</span></SectionLabel>
                  <ChoixChauffeur value={chauffeurPneu} onChange={setChauffeurPneu} chauffeurs={chauffeurs} engin={camion} encadrement={encadrement}
                    className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!chauffeurPneu.trim() ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
                </div>
                <div>
                  <SectionLabel icone={Wrench} teinte="orange">Maintenancier intervenant <span className="text-red-600">*</span></SectionLabel>
                  <Select value={intervenantPneu} onChange={(e) => setIntervenantPneu(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!intervenantPneu ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`}>
                    <option value="">—</option>
                    {groupesSansEncadrement().map((g) => <optgroup key={g.categorie} label={g.categorie}>{g.membres.map((m) => <option key={m} value={m}>{m.split(" (")[0]}</option>)}</optgroup>)}
                  </Select>
                  <BoutonNouveauPrestataire className="mt-1.5" onAjoute={(nom) => setIntervenantPneu(nom)} />
                </div>
              </div>
              <p className="text-xs text-rose-900 italic">Décrivez les circonstances (rubrique Description, obligatoire) et joignez une photo du pneu. L'incident figure dans le dossier RH du chauffeur ; le nombre d'incidents n'établit jamais une faute.</p>
            </section>
          )}

          {/* Document administratif */}
          {isDocAdmin && vis(3) && (
            <section className="!border-l-4 !border-l-indigo-500 space-y-3">
              <div>
                <SectionLabel icone={FileText} teinte="indigo">Document</SectionLabel>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {DOCS_SAISIE.map((d) => (
                    <button key={d.id} type="button" onClick={() => setDocType(d.id)}
                      className={`py-2.5 rounded-xl text-xs font-bold border-2 ${
                        docType === d.id ? "bg-gradient-to-r from-indigo-600 to-indigo-500 text-white border-indigo-700" : "bg-white text-slate-600 border-slate-200"
                      }`}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <SectionLabel icone={Calendar} teinte="ciel">Date d'effet</SectionLabel>
                  <input type="date" value={dateEffet} onChange={(e) => setDateEffet(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
                </div>
                <div>
                  <SectionLabel icone={CalendarClock} teinte="rose">Expiration {docSansEcheance ? <span className="text-slate-400 font-normal">(sans objet)</span> : <span className="text-red-600">*</span>}</SectionLabel>
                  <input type="date" value={dateExpiration} onChange={(e) => setDateExpiration(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!dateExpiration && !docSansEcheance ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
                </div>
              </div>
              {camion && (() => {
                const eng = getEngin(camion);
                const actuelle = eng && echeancesEngin(eng, entries).find((e) => e.id === docType);
                return actuelle ? (
                  <p className="text-xs text-indigo-900">
                    Échéance actuelle : <b>{actuelle.date ? fmtJour(actuelle.date) : "non renseignée"}</b>
                    {actuelle.source ? ` (${actuelle.source})` : ""}
                  </p>
                ) : null;
              })()}
              <p className="text-xs text-indigo-900 italic">📷 Joignez la photo du procès-verbal ou de l'attestation (rubrique Photo plus bas).</p>
            </section>
          )}

          {/* Pièce changée : toujours prise du stock (avenant V94 : « achetée directement » passe par une demande d'achat) */}
          {type === "piece_changee" && vis(3) && (
            <section className="!border-l-4 !border-l-ls-blue-500 text-xs text-ls-blue-900">
              <b>Pièce prise du stock.</b> Une pièce à acheter passe par une demande d'achat (Maintenance &gt; Demandes d'achat) :
              elle entre en stock à sa réception, puis se monte ici.
            </section>
          )}

          {/* Choix de l'article dans le stock (tous magasins) */}
          {pickFromStock && vis(3) && (
            <section>
              <SectionLabel icone={Boxes} teinte="orange">
                Article du stock <span className="text-red-600">*</span>
              </SectionLabel>
              <StockPicker stock={stock} value={stockId} onChange={setStockId} preferSite={site} engin={camion} />
            </section>
          )}

          {/* Piece */}
          {needsPiece && vis(3) && (
            <section>
              {!pickFromStock && (
                <>
                  <SectionLabel icone={Package} teinte="orange">
                    {isAttente ? <>Pièce attendue <span className="text-red-600">*</span></> : "Pièce"}
                  </SectionLabel>
                  <Select value={piece} onChange={(e) => setPiece(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border bg-white ${
                      isAttente && !finalPiece ? "border-red-300" : "border-slate-200"
                    } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`}>
                    <option value="">— Sélectionner une pièce —</option>
                    {COMMON_PARTS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </Select>
                  {piece === "Autre pièce" && (
                    <input type="text" value={pieceCustom} onChange={(e) => setPieceCustom(e.target.value)}
                      placeholder="Préciser le nom de la pièce"
                      className="w-full mt-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
                  )}
                </>
              )}
              <div className="mt-2 flex items-center gap-2">
                <label className="text-sm font-medium text-slate-700">Quantité :</label>
                <button onClick={() => setQuantite(Math.max(1, Number(quantite) - 1))}
                  className="w-10 h-10 rounded-xl bg-slate-200 font-bold text-xl">-</button>
                <input type="number" value={quantite} min={1}
                  onChange={(e) => setQuantite(e.target.value)}
                  className="w-20 px-2 py-2 text-center rounded-lg border border-slate-200 font-bold text-lg" />
                <button onClick={() => setQuantite(Number(quantite) + 1)}
                  className="w-10 h-10 rounded-xl bg-slate-200 font-bold text-xl">+</button>
              </div>
              {qteTooHigh && (
                <div className="mt-1 text-xs text-red-600 font-medium px-1">
                  Quantité supérieure au stock disponible ({stockDispo}).
                </div>
              )}
            </section>
          )}

          {/* Entrée en stock : emplacement + prix */}
          {isRecue && vis(3) && (
            <section className="!border-l-4 !border-l-emerald-500 space-y-3">
              <SectionLabel icone={Store} teinte="vert">Entrée en stock</SectionLabel>
              <div>
                <SectionLabel icone={Store} teinte="vert">Localisation de la pièce <span className="text-slate-400 normal-case font-normal">(dans le magasin, optionnel)</span></SectionLabel>
                <EmplacementInput value={emplacement} onChange={setEmplacement} stock={stock} site={site} onSite={setSite} />
              </div>
              <p className="text-xs text-emerald-900">
                Entrée sans achat (retour, transfert, pièce récupérée). Une pièce <b>achetée</b> entre en stock à la réception
                de sa demande d'achat, avec son prix : ne la saisissez pas ici.
              </p>
            </section>
          )}

          {/* Pièce changée : devenir de l'ancienne pièce + rattachement à un OT */}
          {type === "piece_changee" && vis(3) && (
            <section className="space-y-3">
              <div>
                <SectionLabel icone={Recycle} teinte="ardoise">Ancienne pièce démontée <span className="text-slate-400 normal-case font-normal">(optionnel)</span></SectionLabel>
                <div className="grid grid-cols-2 gap-2">
                  {[["rebut", "Mise au rebut"], ["conservee", "Conservée (réparable)"]].map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setAncienne(ancienne === id ? "" : id)}
                      className={`py-2.5 rounded-xl font-bold border-2 text-sm ${
                        ancienne === id ? "bg-slate-700 text-white border-slate-700" : "bg-white text-slate-600 border-slate-200"
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <SectionLabel icone={ClipboardCheck} teinte="bleu">Ordre de travail <span className="text-slate-400 normal-case font-normal">(optionnel)</span></SectionLabel>
                <Select value={otLink} onChange={(e) => setOtLink(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                  <option value="">— Aucun —</option>
                  {otChoices.map((e) => (
                    <option key={e.id} value={e.ot_numero}>
                      {e.ot_numero} · {EVENT_TYPES.find((t) => t.id === e.type)?.label} · {e.camion || "—"} · {fmtDateShort(e.ts)}
                    </option>
                  ))}
                </Select>
                {camion && otChoices.length === 0 && (
                  <p className="text-xs text-slate-500 mt-1 italic">Aucun ordre de travail pour ce camion.</p>
                )}
              </div>
            </section>
          )}

          {type === "panne" && vis(2) && (
            <section>
              <SectionLabel icone={UserCheck} teinte="sarcelle">{enGroupe ? "Chauffeur présent sur chaque engin" : "Chauffeur présent sur le camion"} <span className="text-red-600">*</span></SectionLabel>
              {enGroupe ? (
                <div className="space-y-2">
                  {camionsGroupe.map((c) => (
                    <div key={c}>
                      <div className="font-mono text-xs font-bold text-[#0B1E45] mb-1">{c}</div>
                      <ChoixChauffeur value={chauffeursGroupe[c] || ""} onChange={(v) => setChauffeursGroupe((m) => ({ ...m, [c]: v }))} chauffeurs={chauffeurs} engin={c} encadrement={encadrement}
                        className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!String(chauffeursGroupe[c] || "").trim() ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
                    </div>
                  ))}
                  {chauffeursGroupeManquants.length > 0 && <p className="text-xs text-red-700">Obligatoire : la panne ne peut pas être déclarée sans le chauffeur de chaque engin.</p>}
                </div>
              ) : (<>
              <ChoixChauffeur value={chauffeurPneu} onChange={setChauffeurPneu} chauffeurs={chauffeurs} engin={camion} encadrement={encadrement}
                className={`w-full px-3 py-2.5 rounded-xl border bg-white ${!chauffeurPneu.trim() ? "border-red-300" : "border-slate-200"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
              {!chauffeurPneu.trim() && <p className="text-xs text-red-700 mt-1">Obligatoire : la panne ne peut pas être déclarée sans le chauffeur.</p>}
              </>)}
            </section>
          )}
          {type === "panne" && vis(3) && (
            <section>
              <SectionLabel icone={Layers} teinte="rose" sous="Pour savoir ce qui tombe le plus souvent en panne">Ce qui est en panne <span className="text-red-600">*</span></SectionLabel>
              <ClassementPanne valeur={classement} onChange={setClassement} etape="maintenance" />
            </section>
          )}
          {/* Ordre de travail : nature, priorité, intervenants, dépenses */}
          {(type === "panne" || type === "reparation") && vis(3) && (
            <section>
              <SectionLabel icone={Wrench} teinte="orange">Type de dépannage <span className="text-slate-400 normal-case font-normal">(plusieurs possibles)</span></SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {TYPES_DEPANNAGE.map((t) => (
                  <button key={t} type="button" onClick={() => setTypesDepannage((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t]))}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border-2 ${typesDepannage.includes(t) ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-700" : "bg-white text-slate-600 border-slate-200"}`}>{t}</button>
                ))}
              </div>
            </section>
          )}
          {isOt && vis(3) && (
            <section className="!border-l-4 !border-l-ls-blue-500 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <SectionLabel icone={ClipboardCheck} teinte="bleu">Ordre de travail</SectionLabel>
                <span className="text-xs font-mono font-bold text-ls-blue-700 bg-white px-2 py-1 rounded-lg border border-ls-blue-200">
                  N° {nextOtNumber(entries)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <SectionLabel icone={Layers} teinte="violet">Nature</SectionLabel>
                  <Select value={otNature} onChange={(e) => setOtNature(e.target.value)}
                    className="w-full px-3 py-2.5.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                    {OT_NATURES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>
                </div>
                <div>
                  <SectionLabel icone={Flag} teinte="rose">Priorité</SectionLabel>
                  <Select value={otPriorite} onChange={(e) => setOtPriorite(e.target.value)}
                    className={`w-full px-3 py-2.5.5 rounded-xl border bg-white ${
                      otPriorite === "Urgente" ? "border-red-400 text-red-700" : "border-slate-200"
                    } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`}>
                    {OT_PRIORITES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>
                </div>
              </div>
              <div>
                <SectionLabel icone={Users} teinte="bleu">Intervenants</SectionLabel>
                <IntervenantsPicker value={intervenants} onChange={setIntervenants} />
              </div>
              <p className="text-xs text-slate-500">Dépenses : une demande d'achat liée à ce ticket (Maintenance &gt; Demandes d'achat, « Ticket lié »).</p>
            </section>
          )}

          {isAttente && vis(3) && (
            <section className="!border-l-4 !border-l-amber-500 space-y-3">
              <SectionLabel icone={PackageX} teinte="ambre">Suivi de la commande</SectionLabel>
              <div>
                <SectionLabel icone={Store} teinte="ambre">Fournisseur <span className="text-red-600">*</span></SectionLabel>
                <input type="text" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)}
                  placeholder="Ex : SOCIDA, ORYX, fournisseur Abidjan…"
                  className={`w-full px-3 py-2.5 rounded-xl border bg-white ${
                    !fournisseur.trim() ? "border-red-300" : "border-slate-200"
                  } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
              </div>
              <div>
                <SectionLabel icone={CalendarClock} teinte="ambre">Date prévue de réception <span className="text-red-600">*</span></SectionLabel>
                <input type="date" value={datePrevue} onChange={(e) => setDatePrevue(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border bg-white ${
                    !datePrevue ? "border-red-300" : "border-slate-200"
                  } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
              </div>
              <p className="text-xs text-yellow-800 italic">
                ⚠ Pensez à <b>fermer cette tâche</b> dès que les pièces arrivent — la durée d'immobilisation sera calculée automatiquement.
              </p>
            </section>
          )}

          {needsMontant && vis(3) && (
            <section>
              <SectionLabel icone={Banknote} teinte="violet">Montant total (FCFA)</SectionLabel>
              <div className="relative">
                <input type="text" inputMode="numeric"
                  value={montant ? new Intl.NumberFormat("fr-FR").format(Number(String(montant).replace(/\D/g, ""))) : ""}
                  onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))}
                  placeholder="0"
                  className="w-full px-4 py-4 rounded-xl border-2 border-purple-300 bg-purple-50 text-2xl font-black text-purple-900 text-right" />
                <span className="absolute right-4 bottom-2 text-purple-700 font-bold text-sm pointer-events-none">FCFA</span>
              </div>
              {needsPiece && Number(quantite) > 1 && Number(montant) > 0 && (
                <p className="text-sm text-purple-800 mt-1.5">
                  Total pour {quantite} unités, soit <b>{fmtFCFA(Math.round(Number(montant) / Number(quantite)))}</b> par unité.
                </p>
              )}
              <input type="text" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)}
                placeholder="Fournisseur *"
                className={`w-full mt-2 px-3 py-2.5 rounded-xl border bg-white ${
                  !fournisseur.trim() ? "border-red-300" : "border-slate-200"
                } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
            </section>
          )}

          {estAchat && repetitions.length > 0 && vis(3) && (
            <section className="!border-l-4 !border-l-orange-500 !bg-orange-50 !border-orange-200 space-y-2">
              <div className="text-sm font-bold text-orange-900">
                {finalPiece} déjà acheté(e) pour {enginId(camion)} dans les {JOURS_REPETITION_ACHAT} derniers jours ({repetitions.length} fois : {repetitions.map((e) => fmtDateShort(e.ts)).join(", ")})
              </div>
              <SectionLabel icone={Repeat} teinte="orange">Motif de ce nouvel achat <span className="text-red-600">*</span></SectionLabel>
              <textarea rows={2} value={motifRepetition} onChange={(e) => setMotifRepetition(e.target.value)}
                placeholder="ex. Pièce défectueuse, casse sur le chantier…"
                className={`w-full px-3 py-2.5.5 rounded-xl border bg-white ${motifRepetition.trim().length >= 4 ? "border-slate-200" : "border-red-300"} text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
              <p className="text-xs text-orange-800">La Direction technique et le HSE seront prévenus.</p>
            </section>
          )}

          {estAchat && vis(3) && (
            <section className="!border-l-4 !border-l-violet-500 space-y-3">
              <SectionLabel icone={Wallet} teinte="violet">Paiement</SectionLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <SectionLabel icone={Wallet} teinte="violet">Mode</SectionLabel>
                  <Select value={modePaiement} onChange={(e) => setModePaiement(e.target.value)}
                    className="w-full px-3 py-2.5.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                    <option value="">—</option>
                    {MODES_PAIEMENT.map((m) => <option key={m}>{m}</option>)}
                  </Select>
                </div>
                <div>
                  <SectionLabel icone={User} teinte="violet">Payé par</SectionLabel>
                  <Select value={payePar} onChange={(e) => setPayePar(e.target.value)}
                    className="w-full px-3 py-2.5.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
                    <option value="">—</option>
                    {MAINTENANCIERS_GROUPES.map((g) => (
                      <optgroup key={g.categorie} label={g.categorie}>
                        {g.membres.map((m) => <option key={m} value={m}>{m.split(" (")[0]}</option>)}
                      </optgroup>
                    ))}
                  </Select>
                </div>
              </div>
              <p className="text-xs text-purple-900">
                L'achat sera validé par un responsable <b>autre que vous et que la personne qui a payé</b>.
                Sans photo de la facture, du reçu ou du devis, il ne pourra pas être validé.
              </p>
            </section>
          )}

          {needsDuree && vis(3) && (
            <section>
              <SectionLabel icone={Timer} teinte="ciel">Durée estimée (minutes, optionnel)</SectionLabel>
              <p className="text-xs text-slate-500 mb-2 italic">
                Le temps réel sera mesuré à la fermeture de la tâche.
              </p>
              <div className="flex gap-2 mb-2 flex-wrap">
                {[15, 30, 60, 120, 180, 240].map((m) => (
                  <button key={m} onClick={() => setDuree(m)}
                    className={`flex-1 min-w-[60px] py-2 rounded-xl text-sm font-bold ${
                      Number(duree) === m ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:border-slate-400"
                    }`}>
                    {fmtDuration(m, true)}
                  </button>
                ))}
              </div>
              <input type="number" value={duree} onChange={(e) => setDuree(e.target.value)}
                placeholder="Autre (en minutes)"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
            </section>
          )}

          {pneuCommePiece && vis(3) && (
            <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800 font-bold">🛞 {MESSAGE_PNEU}</div>
          )}
          {vis(4) && (
          <section>
            <SectionLabel icone={Camera} teinte="ciel">Photo {type === "panne" || type === "piece_changee" ? "(recommandé)" : type === "releve_compteur" ? "du tableau de bord (recommandé)" : isDocAdmin ? "du justificatif (recommandé)" : estAchat ? "de la facture / du reçu (exigée pour la validation)" : "(optionnel)"}</SectionLabel>
            <label className="flex flex-col items-center justify-center w-full px-3 py-6 rounded-xl border border-dashed border-slate-300 bg-white hover:border-slate-400 cursor-pointer text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none">
              {photoPreview ? (
                <div className="relative w-full">
                  <img src={photoPreview} alt="Aperçu"
                    className="max-h-48 mx-auto rounded-lg" />
                  <button onClick={(e) => {
                    e.preventDefault();
                    setPhotoFile(null);
                    setPhotoPreview(null);
                  }}
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-gradient-to-r from-red-600 to-red-500 text-white shadow-lg">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <Camera className="w-8 h-8 text-slate-400 mb-2" />
                  <span className="text-sm text-slate-600 font-medium">Prendre / choisir une photo</span>
                </>
              )}
              <input type="file" accept="image/*"
                className="hidden" onChange={handlePhoto} />
            </label>
          </section>
          )}
          {enEtapes && etape === 4 && (
            <section>
              <SectionLabel icone={ClipboardCheck} teinte="vert">Récapitulatif <span className="text-slate-400 normal-case font-normal">(touchez une ligne pour la modifier)</span></SectionLabel>
              <Recapitulatif lignes={recapSaisie} onAller={allerA} />
            </section>
          )}

          {isDaily && vis(3) && (
            <section>
              <SectionLabel icone={Sparkles} teinte="sarcelle">Prestations du jour <span className="text-slate-400 normal-case font-normal">(cochent la check-list)</span></SectionLabel>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESTATIONS_JOUR.map((p) => (
                  <button key={p.id} type="button" onClick={() => basculerPrestation(p)}
                    className={`py-2.5 rounded-xl text-xs font-bold border-2 ${prestationsJour.includes(p.id) ? "bg-gradient-to-r from-teal-600 to-teal-500 text-white border-teal-700" : "bg-white text-slate-600 border-slate-200"}`}>{p.label}</button>
                ))}
              </div>
            </section>
          )}
          {isDaily && vis(3) && <SectionAppoint appoints={appoints} onChange={setAppoints} />}

          {hasChecklist && vis(3) && (
            <section>
              <div className="flex items-center justify-between mb-2">
                <SectionLabel icone={ListChecks} teinte="vert">
                  {isDaily ? "Check-list de contrôle" : "Check-list de vidange"} <span className="text-red-600">*</span>
                </SectionLabel>
                <div className={`text-xs font-bold px-2 py-1 rounded-lg border ${
                  isDaily ? "text-teal-700 bg-teal-50 border-teal-200" : "text-amber-800 bg-amber-50 border-amber-300"
                }`}>
                  {checklist.length} / {allChecklistItems.length} cochés
                </div>
              </div>
              <div className="flex gap-2 mb-3">
                <button type="button" onClick={checkAll}
                  className={`flex-1 text-xs font-bold px-3 py-2 rounded-xl text-white ${
                    isDaily ? "bg-gradient-to-r from-teal-600 to-teal-500 hover:from-teal-700 " : "bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-600 "
                  }`}>
                  ✓ Tout cocher
                </button>
                <button type="button" onClick={uncheckAll}
                  className="flex-1 text-xs font-bold px-3 py-2 rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300">
                  Tout décocher
                </button>
              </div>
              <div className="space-y-3">
                {activeChecklistDef.map((group) => {
                  const faits = group.items.filter((i) => checklist.includes(i.id)).length;
                  const complet = faits === group.items.length;
                  const ouvert = ouverts.includes(group.group);
                  return (
                  <div key={group.group} className={`border-2 rounded-xl overflow-hidden ${complet ? "border-emerald-300" : "border-slate-200"}`}>
                    <div className={`flex items-stretch ${complet ? "bg-emerald-50" : `bg-gradient-to-r ${isDaily ? "from-teal-50 to-slate-50" : "from-amber-50 to-slate-50"}`}`}>
                      <button type="button" onClick={() => basculerGroupe(group.group)} aria-expanded={ouvert}
                        className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 text-left">
                        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${complet ? "bg-emerald-500 text-white" : "bg-white border border-slate-200 text-slate-400"}`}>
                          {complet ? <Check className="w-4 h-4" strokeWidth={3} /> : <ChevronDown className={`w-4 h-4 transition-transform ${ouvert ? "" : "-rotate-90"}`} />}
                        </span>
                        <span className={`flex-1 min-w-0 text-xs font-black ${complet ? "text-emerald-800" : isDaily ? "text-teal-800" : "text-amber-800"}`}>{group.group}</span>
                        <span className={`shrink-0 text-[11px] font-black px-2 py-0.5 rounded-full ${complet ? "bg-emerald-500 text-white" : faits ? "bg-white text-slate-700 border border-slate-200" : "bg-white text-slate-400 border border-slate-200"}`}>{faits}/{group.items.length}</span>
                      </button>
                      <button type="button" onClick={() => cocherGroupe(group)}
                        className="shrink-0 px-3 text-[11px] font-bold text-slate-600 border-l border-slate-200 hover:bg-white/70">{complet ? "Aucun" : "Tout"}</button>
                    </div>
                    {ouvert && (
                    <div className="divide-y divide-slate-100 border-t border-slate-200">
                      {group.items.map((item) => {
                        const isChecked = checklist.includes(item.id);
                        return (
                          <button key={item.id} type="button" onClick={() => toggleCheck(item.id, group)}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                              isChecked ? "bg-emerald-50" : "bg-white hover:bg-slate-50"
                            }`}>
                            <div className={`w-6 h-6 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
                              isChecked
                                ? "bg-emerald-500 border-emerald-600"
                                : "bg-white border-slate-300"
                            }`}>
                              {isChecked && <Check className="w-4 h-4 text-white" strokeWidth={3} />}
                            </div>
                            <span className={`text-sm ${isChecked ? "text-emerald-900 font-medium" : "text-slate-700"}`}>
                              {item.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    )}
                  </div>
                  );
                })}
              </div>
              {checklist.length === 0 && (
                <div className="mt-2 text-xs text-red-600 font-medium px-1">
                  Veuillez cocher au moins une étape effectuée.
                </div>
              )}
            </section>
          )}

          {vis(3) && (
          <section>
            <SectionLabel icone={FileText} teinte="violet" sous="Ce qui a été constaté ou fait">
              {isDaily
                ? <>Détail de ce que vous avez fait <span className="text-red-600">*</span></>
                : isVidange
                ? <>Détails (type d'huile, quantité, prochain entretien) <span className="text-red-600">*</span></>
                : isRebut
                ? <>Motif de la mise au rebut <span className="text-red-600">*</span></>
                : isOt
                ? "Travaux demandés / constat"
                : "Description / Détails"}
            </SectionLabel>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === "panne" ? "Décrivez la panne (ex: pneu position 8 crevé après le 3ème voyage)"
                : type === "reparation" ? "Détails de l'intervention"
                : isDaily ? "Ex : réservoir d'eau rempli, pression pneus AV 8 bars / AR 9 bars, anomalie : feu stop droit grillé à remplacer"
                : isVidange ? "Ex : Total Rubia 15W40 — 25 L + filtre à huile + filtre gasoil ; prochaine vidange à 268 000 km"
                : type === "attente_piece" ? "Pièces attendues + fournisseur + date prévue"
                : isRebut ? "Ex : pneu éclaté, filtre périmé, pièce cassée au déchargement"
                : "Notes complémentaires"
              }
              rows={hasChecklist ? 4 : 3}
              className={`w-full px-3 py-2.5 rounded-xl border bg-white resize-none ${
                (hasChecklist || isRebut) && !description.trim() ? "border-red-300" : "border-slate-200"
              } text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none`} />
            {hasChecklist && !description.trim() && (
              <div className="mt-1 text-xs text-red-600 font-medium px-1">
                {isDaily
                  ? "Le détail de l'intervention est obligatoire pour une maintenance journalière."
                  : "Le détail de la vidange est obligatoire (type d'huile, quantité, prochain entretien)."}
              </div>
            )}
            {isVidange && !km && !heures && (
              <div className="mt-1 text-xs text-amber-700 font-medium px-1">
                ⚠ Renseignez le <b>kilométrage</b> ou les <b>heures moteur</b> du camion (rubrique « Compteurs » plus haut).
              </div>
            )}
            {isRebut && !description.trim() && (
              <div className="mt-1 text-xs text-red-600 font-medium px-1">
                Le motif de la mise au rebut est obligatoire.
              </div>
            )}
          </section>
          )}

          {vis(3) && (
          <section>
            <SectionLabel icone={Activity} teinte="indigo" sous="Où en est l'intervention maintenant ?">Statut initial</SectionLabel>
            <div className="grid grid-cols-3 gap-2">
              {STATUSES.map((s) => {
                const Icon = s.icon;
                const active = statut === s.id;
                // For required-closure types, don't allow "termine" at creation
                const disabled = requiresClosure && s.id === "termine";
                return (
                  <button key={s.id} onClick={() => !disabled && setStatut(s.id)}
                    disabled={disabled}
                    className={`py-3 rounded-xl border-2 flex flex-col items-center gap-1 ${
                      active ? `${s.color} border-current shadow-sm`
                      : disabled ? "bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed"
                      : "bg-white border-slate-200 text-slate-600"
                    }`}>
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-bold">{s.label}</span>
                  </button>
                );
              })}
            </div>
            {requiresClosure && (
              <p className="text-xs text-ls-orange-700 mt-2 italic">
                ⚠ Le statut "Terminé" ne peut être défini qu'à la fermeture de la tâche.
              </p>
            )}
          </section>
          )}
        </>
      )}

      {TYPES_SIGNES.includes(type) && vis(4) && (
        <section className="pt-2">
          <SignaturePad value={signature} onChange={setSignature} label="Signature (mouvement de stock)" nom={String(me || "").split(" (")[0]} />
        </section>
      )}

      {enEtapes && <PointsEtape points={koEtapes[etape]} visible={vus.has(etape)} />}
      <div className="sticky bottom-20 z-20 pt-2 flex gap-2 bg-slate-50/90 backdrop-blur -mx-4 px-4 py-2 border-t border-slate-200/70">
        {enEtapes && etape > 1 ? (
          <button onClick={() => allerA(etape - 1)}
            className="flex-1 px-4 py-3.5 rounded-2xl bg-white border-2 border-slate-200 hover:bg-slate-50 font-bold text-slate-700 flex items-center justify-center gap-1">
            <ArrowLeft className="w-4 h-4" /> Retour
          </button>
        ) : (
        <button onClick={onCancel}
          className="flex-1 px-4 py-3.5 rounded-2xl bg-white border-2 border-slate-200 hover:bg-slate-50 font-bold text-slate-700">
          Annuler
        </button>
        )}
        {enEtapes && etape < ETAPES_SAISIE.length ? (
          <button onClick={() => allerA(etape + 1)} disabled={!type}
            className={`flex-[2] px-4 py-3.5 rounded-2xl bg-gradient-to-r ${DEGRADES_ETAPES[ETAPES_SAISIE[etape].teinte]} disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black shadow-lg flex items-center justify-center gap-2`}>
            {type ? <>Suivant : {ETAPES_SAISIE[etape].titre} <ChevronRight className="w-5 h-5" /></> : "Choisissez le type"}
          </button>
        ) : (
        <button onClick={handleSubmit} disabled={!canSubmit}
          className="flex-[2] px-4 py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black shadow-lg flex items-center justify-center gap-2">
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        )}
      </div>
    </div>
  );
}

// Habillage du 09/11/2026 : « 2. Immatriculation » → pastille numérotée ; sinon petit trait orange (apparence seulement)
function SectionLabel({ children, icone: Icone, teinte = "bleu", sous }) {
  const kids = React.Children.toArray(children);
  const m = typeof kids[0] === "string" ? kids[0].match(/^(\d+)\.\s*/) : null;
  return (
    <label className="ls-label flex items-center gap-2 text-[13px] font-black text-[#0B1E45] mb-2 px-0.5">
      {Icone ? <span aria-hidden className={`ls-label-pastille w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${TEINTES_ETAPES[teinte] || TEINTES_ETAPES.bleu}`}><Icone className="w-4 h-4" /></span>
        : m ? <span className="ls-label-pastille w-7 h-7 rounded-lg bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white text-[11px] font-black flex items-center justify-center shrink-0 shadow-sm">{m[1]}</span>
        : <span aria-hidden className="w-1 h-3.5 rounded-full bg-ls-orange-500 shrink-0" />}
      <span className="min-w-0 leading-tight">{m ? [kids[0].slice(m[0].length), ...kids.slice(1)] : kids}{sous && <span className="block text-xs font-medium text-slate-500 mt-0.5">{sous}</span>}</span>
    </label>
  );
}

// =====================================================================
// CHAMPS RÉUTILISABLES (engins, compteurs, montants, stock, OT)
// =====================================================================

/** Liste déroulante des engins du registre, groupés par famille */
function EnginSelect({ value, onChange, compact, emptyLabel = "— Sélectionner un engin —" }) {
  return (
    <div className="relative">
      <Select value={enginId(value) || ""} onChange={(e) => onChange(e.target.value)} icone={compact ? undefined : TruckIcon}
        className={compact
          ? "w-full px-2 py-2 rounded-lg border border-slate-200 text-sm bg-white"
          : "w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 shadow-sm cursor-pointer hover:border-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none"}>
        <option value="">{emptyLabel}</option>
        {/* v374 : plaque enregistrée hors du registre (retirée, ancienne écriture) gardée visible au lieu d'un champ vide */}
        {value && !getEngin(value) && <option value={value}>{value}</option>}
        {FAMILLES.map((f) => (
          <optgroup key={f.id} label={familleLabel(f)}>
            {ENGINS.filter((e) => e.famille === f.id).map((e) => (
              <option key={e.id} value={e.id}>{compact ? e.id : enginLabel(e)}</option>
            ))}
          </optgroup>
        ))}
      </Select>
    </div>
  );
}

/** Chauffeur concerné (formation du 19/10/2026, point 12) : liste du personnel, sinon saisie libre */
function ChoixChauffeur({ value, onChange, chauffeurs, className, engin = "", encadrement = [] }) {
  if (!chauffeurs.length) return <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder="Nom du chauffeur" className={className} />;
  // Véhicule de service des superviseurs (21/12/2026) : superviseurs et responsables proposés en tête
  const sup = estVehiculeSuperviseur(engin, REGISTRE) ? encadrement.filter((n) => !chauffeurs.includes(n)) : [];
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} recherche>
      <option value="">{sup.length ? "— Choisir le conducteur —" : "— Choisir le chauffeur —"}</option>
      {value && !chauffeurs.includes(value) && !sup.includes(value) && <option value={value}>{value}</option>}
      {sup.length > 0 && <optgroup label="Superviseurs et responsables (véhicule de service)">{sup.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>}
      {sup.length > 0 ? <optgroup label="Chauffeurs">{chauffeurs.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>
        : chauffeurs.map((n) => <option key={n} value={n}>{n}</option>)}
    </Select>
  );
}

/** Saisie d'un compteur (km ou heures) avec rappel du dernier relevé du camion */
function CounterInput({ value, onChange, unit, unite, label, last, required }) {
  const n = toNum(value);
  // `last` : { valeur, date, source, nom, propose } (dernierReleveConnu) ou ancien { value, ts }
  const dernier = last ? (last.valeur != null ? last : { valeur: last.value, date: String(last.ts || "").slice(0, 10), source: "saisie" }) : null;
  const u = unite || (unit === "h" ? "heures" : "km");
  const alerte = n != null ? controleCompteur(n, dernier, u) : null;
  const propose = dernier?.propose && n === dernier.valeur;
  return (
    <div>
      <div className="text-[11px] font-bold text-slate-500 mb-1 px-1">{label}</div>
      <div className="relative">
        <input type="text" inputMode="numeric"
          value={n != null ? fmtNum(n) : ""}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          placeholder={dernier ? fmtNum(dernier.valeur) : "0"}
          className={`w-full px-3 py-2.5 rounded-xl border bg-white text-sm font-bold text-slate-900 shadow-sm pr-10 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none ${
            required ? "border-red-300" : alerte ? "border-red-400 bg-red-50" : propose ? "border-sky-300 bg-sky-50" : "border-slate-200"
          }`} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-mono pointer-events-none">{unit}</span>
      </div>
      {alerte ? (
        <div className="text-[11px] mt-1 px-1 text-red-700 font-bold">⚠ {alerte.message}</div>
      ) : propose ? (
        <div className="text-[11px] mt-1 px-1 text-sky-800">Proposé d'après le chauffeur : {texteReleve(dernier, u)}. Vérifiez le compteur et corrigez si besoin.</div>
      ) : dernier ? (
        <div className="text-[11px] mt-1 px-1 text-slate-500">Dernier relevé : {texteReleve(dernier, u)}</div>
      ) : null}
    </div>
  );
}

/** Saisie d'un montant en FCFA (chiffres uniquement, affiché avec séparateurs) */
function MoneyInput({ value, onChange, placeholder = "0", className = "" }) {
  const n = toNum(value);
  return (
    <div className={`relative ${className}`}>
      <input type="text" inputMode="numeric"
        value={n != null ? fmtNum(n) : ""}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        placeholder={placeholder}
        className="w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white font-bold text-slate-900 text-right pr-16" />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-bold pointer-events-none">FCFA</span>
    </div>
  );
}

/** Appoint (maintenance journalière) : une ligne par liquide ; quantité en litres facultative, décimales acceptées */
function SectionAppoint({ appoints, onChange }) {
  const maj = (i, champs) => onChange(appoints.map((a, j) => (j === i ? { ...a, ...champs } : a)));
  return (
    <section className="!border-l-4 !border-l-amber-500 space-y-2">
      <SectionLabel icone={Droplet} teinte="ambre">Appoint <span className="text-slate-400 normal-case font-normal">(si vous avez rajouté un liquide)</span></SectionLabel>
      {appoints.map((a, i) => (
        <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2 items-center">
          <Select value={a.liquide} onChange={(e) => maj(i, { liquide: e.target.value })}
            className={`px-3 py-2.5 rounded-lg border-2 bg-white font-medium ${a.liquide ? "border-slate-200" : "border-red-300"}`}>
            <option value="">Choisir le liquide</option>
            {LIQUIDES_APPOINT.map((l) => <option key={l}>{l}</option>)}
          </Select>
          <div className="relative">
            <input type="text" inputMode="decimal" value={a.litres} onChange={(e) => maj(i, { litres: e.target.value.replace(/[^\d.,]/g, "") })}
              placeholder="Quantité" className="w-full px-3 py-2.5 pr-7 rounded-lg border-2 border-slate-200 bg-white font-medium" />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">L</span>
          </div>
          <button type="button" onClick={() => onChange(appoints.filter((_, j) => j !== i))} aria-label="Retirer" className="p-2 rounded-xl text-slate-500 hover:bg-white"><X className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...appoints, { liquide: "", litres: "" }])}
        className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border-2 border-amber-300 text-amber-900 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter un appoint</button>
      <p className="text-xs text-amber-900">Quantité en litres, facultative (ex. 2,5).</p>
    </section>
  );
}

/** Localisation de la pièce dans le magasin (texte libre), avec suggestions des localisations déjà utilisées */
function EmplacementInput({ value, onChange, stock, site, onSite }) {
  const [scan, setScan] = useState(false);
  const scanne = (texte) => {
    setScan(false);
    const q = lireQr(texte);
    if (q.sorte !== "localisation") { avertir("Ce n'est pas une étiquette de localisation LS."); return; }
    onChange(q.localisation);
    if (onSite && q.site && q.site !== site) onSite(q.site);
  };
  const suggestions = useMemo(() => {
    const set = new Set();
    stock.forEach((s) => { if (s.emplacement && (!site || s.site === site)) set.add(s.emplacement); });
    return [...set].sort();
  }, [stock, site]);
  return (
    <>
      <div className="flex gap-2">
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)}
          list="ls-emplacements"
          placeholder="Ex : Magasin principal — Étagère B3"
          className="flex-1 min-w-0 px-3 py-3 rounded-xl border-2 border-slate-200 bg-white font-medium" />
        <button type="button" onClick={() => setScan(true)} aria-label="Scanner une étiquette de localisation"
          className="shrink-0 px-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white"><ScanLine className="w-5 h-5" /></button>
      </div>
      {scan && <Scanner titre="Scanner l'étiquette de la localisation" onResultat={scanne} onClose={() => setScan(false)} />}
      <datalist id="ls-emplacements">
        {suggestions.map((s) => <option key={s} value={s} />)}
      </datalist>
    </>
  );
}

/** Choix d'un article dans le stock de n'importe quel magasin (le site de l'intervention en premier) */
function StockPicker({ stock, value, onChange, preferSite, engin }) {
  const [search, setSearch] = useState("");
  const [scan, setScan] = useState(false);
  const scanne = (texte) => {
    setScan(false);
    const q = lireQr(texte);
    if (q.sorte === "localisation") { setSearch(q.localisation); return; }
    const it = q.sorte === "article" ? stock.find((x) => x.id === q.id) : null;
    if (!it) { avertir("Étiquette non reconnue : ce n'est pas un article du stock LS."); return; }
    if (it.destination === "Camion" || !((Number(it.quantity) || 0) > 0)) { avertir(`${it.part} (${it.site}) : plus de quantité disponible dans le stock.`); return; }
    onChange(it.id);
  };
  const items = useMemo(() => {
    const s = search.trim().toLowerCase();
    return stock
      .filter((it) => it.destination !== "Camion" && (Number(it.quantity) || 0) > 0)
      .filter((it) => !s || contient([it.part, it.site, it.emplacement, it.category, it.serial, libelleAffectation(it.affectation)].filter(Boolean).join(" "), s))
      // v634 : les articles affiliés à ce camion d'abord, puis les libres, puis ceux réservés à autre chose
      .sort((a, b) =>
        rangPourEngin(a, engin) - rangPourEngin(b, engin)
        || (b.site === preferSite) - (a.site === preferSite)
        || String(a.part).localeCompare(String(b.part))
        || String(a.site).localeCompare(String(b.site)));
  }, [stock, search, preferSite, engin]);
  const selected = stock.find((it) => it.id === value);

  if (selected) {
    return (
      <div className="rounded-xl border-2 border-ls-blue-500 bg-ls-blue-50 p-3 flex items-start gap-3">
        <VignetteArticle photoURL={selected.photoURL} nom={selected.part} categorie={selected.category} />
        <div className="flex-1 min-w-0">
          <div className="font-bold text-slate-900">{selected.part}</div>
          <div className="text-xs text-slate-600 mt-0.5">
            <MapPin className="w-3 h-3 inline -mt-0.5" /> {selected.site}
            {selected.emplacement ? ` · ${selected.emplacement}` : ""}
          </div>
          {affectationDe(selected) && rangPourEngin(selected, engin) === 2 && (
            <div className="text-xs font-bold text-ls-orange-700 mt-0.5">Attention : article réservé à {libelleAffectation(selected.affectation)}.</div>
          )}
          <div className="text-xs font-bold text-ls-blue-700 mt-0.5">
            Disponible : {Number(selected.quantity) || 0}
            {selected.prix_unitaire ? ` · ${fmtFCFA(selected.prix_unitaire)} / unité` : ""}
          </div>
        </div>
        <button type="button" onClick={() => onChange("")}
          className="text-xs font-bold text-ls-blue-700 underline shrink-0">Changer</button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-red-300 bg-white overflow-hidden">
      <div className="relative border-b border-slate-200">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Chercher une pièce dans tous les magasins…"
          className="w-full pl-9 pr-24 py-3 bg-white" />
        <button type="button" onClick={() => setScan(true)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold">
          <ScanLine className="w-4 h-4" /> Scanner
        </button>
        {scan && <Scanner titre="Scanner l'étiquette de la pièce" onResultat={scanne} onClose={() => setScan(false)} />}
      </div>
      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
        {items.length === 0 ? (
          <div className="p-4 text-sm text-slate-500 text-center">
            Aucune pièce disponible{search ? " pour cette recherche" : " en stock"}.
          </div>
        ) : items.map((it) => (
          <button key={it.id} type="button" onClick={() => onChange(it.id)}
            className="w-full text-left px-3 py-2.5 hover:bg-ls-blue-50 flex items-center gap-2">
            <VignetteArticle photoURL={it.photoURL} nom={it.part} categorie={it.category} taille="sm" />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 truncate">{it.part}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {it.site}{it.emplacement ? ` · ${it.emplacement}` : ""}
                {it.site === preferSite ? " · (ce site)" : ""}
              </div>
              {affectationDe(it) && <div className="mt-0.5">{rangPourEngin(it, engin) === 0
                ? <span className="text-[11px] font-black text-emerald-700">✓ Pour ce camion</span>
                : <span className="text-[11px] font-bold text-ls-orange-700">Réservé à : {libelleAffectation(it.affectation)}</span>}</div>}
            </div>
            <span className="text-xs font-black px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              {Number(it.quantity) || 0} dispo
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Sélection des intervenants d'un OT (puces cliquables, par groupe) */
function IntervenantsPicker({ value, onChange }) {
  const toggle = (m) => onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m]);
  return (
    <details className="bg-white rounded-xl border-2 border-slate-200">
      <summary className="px-3 py-2.5 cursor-pointer text-sm font-medium text-slate-700">
        {value.length === 0 ? "Choisir les intervenants"
          : value.map((m) => m.split(" (")[0]).join(", ")}
      </summary>
      <div className="px-3 pb-3 space-y-3">
        <p className="text-[11px] text-slate-500 italic">Les superviseurs, coordinateurs et responsables ne sont pas proposés : choisissez le mécanicien qui fait le travail.</p>
        {groupesSansEncadrement(value).map((g) => (
          <div key={g.categorie}>
            <div className="text-[11px] font-black text-slate-400 mb-1.5">{g.categorie}</div>
            <div className="flex flex-wrap gap-1.5">
              {g.membres.map((m) => (
                <button key={m} type="button" onClick={() => toggle(m)}
                  className={`text-xs font-bold px-2.5 py-1.5 rounded-xl border ${
                    value.includes(m) ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-700" : "bg-white text-slate-600 border-slate-200"
                  }`}>
                  {m.split(" (")[0]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {/* Rubrique « Autre » (v601) : un prestataire extérieur absent de la liste s'enregistre d'abord */}
        <BoutonNouveauPrestataire onAjoute={(nom) => { if (!value.includes(nom)) onChange([...value, nom]); }} />
      </div>
    </details>
  );
}


// =====================================================================
// ORDRE DE TRAVAIL — fiche consultable, complétable et imprimable
// =====================================================================
function OtModal({ entry, entries, me, isAdmin, onUpdate, onClose }) {
  const [saving, setSaving] = useState(false);
  const [affectes, setAffectes] = useState(null);

  // Impression : on masque l'application pour n'imprimer que l'OT
  useEffect(() => {
    document.body.classList.add("ot-printing");
    return () => document.body.classList.remove("ot-printing");
  }, []);

  // Une pièce rattachée ouvre la fiche de son OT
  const ot = OT_TYPES.includes(entry.type)
    ? entry
    : entries.find((e) => e.ot_numero === entry.ot_numero && OT_TYPES.includes(e.type)) || entry;
  const type = EVENT_TYPES.find((t) => t.id === ot.type);
  const truck = getEngin(ot.camion);
  const depenses = Array.isArray(ot.ot_depenses) ? ot.ot_depenses : [];
  const pieces = otPieces(entries, ot.ot_numero);
  const totalDepenses = sumDepenses(ot);
  const totalPieces = pieces.reduce((s, p) => s + (Number(p.montant) || 0), 0);
  const canEdit = OT_TYPES.includes(ot.type);

  const removeLine = async (i) => {
    if (!(await confirmer("Supprimer cette dépense de l'ordre de travail ?", { titre: "Supprimer la dépense", ok: "Supprimer" }))) return;
    await onUpdate({ ...ot, ot_depenses: depenses.filter((_, j) => j !== i) });
  };

  const Field = ({ label, Icone, teinte = "bleu", children }) => (
    <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 min-w-0 flex gap-2">
      {Icone && <span aria-hidden className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${TEINTES_ETAPES[teinte]}`}><Icone className="w-3.5 h-3.5" /></span>}
      <div className="min-w-0">
        <div className="text-[10px] font-bold text-slate-400">{label}</div>
        <div className="text-sm font-bold text-slate-900 mot-entier">{children || "—"}</div>
      </div>
    </div>
  );
  const Titre = ({ Icone, teinte, children }) => (
    <div className="font-black text-sm text-ls-blue-700 mb-2 flex items-center gap-2">
      <span aria-hidden className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${TEINTES_ETAPES[teinte]}`}><Icone className="w-3.5 h-3.5" /></span>{children}
    </div>
  );

  return createPortal(
    <div className="ot-portal fixed inset-0 bg-slate-900/80 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="ot-sheet bg-white w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        {/* Barre d'actions (non imprimée) */}
        <div className="no-print sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-4 py-3 flex items-center gap-2.5 rounded-t-3xl">
          <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><ClipboardCheck className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-black leading-tight">Ordre de travail</span>
            <span className="block text-[11px] text-white/80 font-mono truncate">{ot.ot_numero}{ot.camion ? ` · ${enginId(ot.camion)}` : ""}</span>
          </span>
          <button onClick={() => window.print()}
            className="px-3 py-2 rounded-xl bg-white text-ls-blue-700 font-bold text-sm flex items-center gap-1.5 shadow-sm">
            <Download className="w-4 h-4" /> <span className="hidden sm:inline">Imprimer / </span>PDF
          </button>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/20" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* En-tête */}
          <div className="flex items-center gap-3 border-b-2 border-ls-blue-700 pb-3">
            <Logo size={44} />
            <div className="flex-1">
              <div className="text-xs font-bold text-slate-500 ">LS Logistic & Transport — Service maintenance</div>
              <div className="font-black text-xl text-ls-blue-700 ">Ordre de travail</div>
            </div>
            <div className="text-right">
              <div className="font-mono font-black text-lg text-ls-orange-600">{ot.ot_numero}</div>
              {ot.ticket_numero && <div className="font-mono text-xs font-bold text-rose-700">Ticket {ot.ticket_numero}</div>}
              <div className="text-xs text-slate-500">{fmtDate(ot.ts)}</div>
            </div>
          </div>

          {/* Identification */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <Field label="Véhicule" Icone={TruckIcon} teinte="bleu">{enginId(ot.camion)}{truck ? <span className="block text-xs font-medium text-slate-500">{truck.marque}</span> : null}</Field>
            <Field label="Site" Icone={MapPin} teinte="rose">{ot.site}</Field>
            <Field label="Type" Icone={type?.icon || Wrench} teinte="orange">{type?.label}</Field>
            <Field label="Kilométrage" Icone={Gauge} teinte="ambre">{ot.km != null ? `${fmtNum(ot.km)} km` : null}</Field>
            <Field label="Heures moteur" Icone={Timer} teinte="ambre">{ot.heures != null ? `${fmtNum(ot.heures)} h` : null}</Field>
            <Field label="Nature / priorité" Icone={Flag} teinte={ot.ot_priorite === "Urgente" ? "rose" : "indigo"}>
              {ot.ot_nature}{ot.ot_nature && ot.ot_priorite ? " · " : ""}{ot.ot_priorite && <span className={ot.ot_priorite === "Urgente" ? "text-red-600" : ""}>{ot.ot_priorite}</span>}
            </Field>
            <Field label="Demandé par" Icone={User} teinte="ardoise">{ot.maintenancier?.split(" (")[0]}</Field>
            <Field label="Intervenants" Icone={Users} teinte="bleu">
              {Array.isArray(ot.ot_intervenants) && ot.ot_intervenants.length
                ? ot.ot_intervenants.map((m) => m.split(" (")[0]).join(", ") : null}
            </Field>
            <Field label="Statut" Icone={Activity} teinte={ot.statut === "termine" ? "vert" : "indigo"}>
              {STATUSES.find((s) => s.id === ot.statut)?.label}
              {ot.closed_at ? <span className="block text-xs font-medium text-slate-500">
                Fermé le {fmtDate(ot.closed_at)}{ot.duration_ms ? ` · ${fmtDuration(ot.duration_ms)}` : ""}
              </span> : null}
            </Field>
          </div>

          {/* Avenant V94 (§2.1) : maintenanciers réellement affectés et cycle horodaté du ticket */}
          {ot.type === "panne" && (
            <div className="rounded-xl border-2 border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-black text-sm text-ls-blue-700 flex items-center gap-2"><span aria-hidden className={`w-6 h-6 rounded-lg flex items-center justify-center ${TEINTES_ETAPES.indigo}`}><Activity className="w-3.5 h-3.5" /></span>Suivi du ticket</div>
                {etatTicket(ot) && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full text-white" style={{ background: etatTicket(ot).couleur }}>{etatTicket(ot).nom}</span>}
              </div>
              <ol className="text-xs">
                {chronologie(ot).map((c, i, l) => (
                  <li key={i} className="relative flex gap-2.5 pb-2">
                    {i < l.length - 1 && <span aria-hidden className="absolute left-[5px] top-3 bottom-0 w-0.5 bg-ls-blue-100" />}
                    <span className={`relative mt-1 w-3 h-3 rounded-full shrink-0 ${i === l.length - 1 ? "bg-ls-orange-500" : "bg-ls-blue-500"}`} />
                    <span className="min-w-0"><b className="text-slate-900">{ETAPES_CYCLE[c.etape] || c.etape}</b>{c.par?.nom ? ` · ${String(c.par.nom).split(" (")[0]}` : ""}{c.note ? ` · ${c.note}` : ""}
                      <span className="block text-slate-500">{fmtDate(new Date(c.at).toISOString())}</span></span>
                  </li>
                ))}
              </ol>
              {ot.statut !== "termine" && (
                <button className="no-print w-full py-2 rounded-xl border-2 border-slate-300 bg-white text-slate-700 font-bold text-sm"
                  onClick={async () => { try { await commandeMnt("signalerSansEvolution", { id: ot.id }); avertir("Noté : panne en attente, aucune évolution aujourd'hui."); } catch (e) { avertir(e?.message || "Échec"); } }}>
                  Aucune évolution aujourd'hui (le ticket reste ouvert)
                </button>
              )}
              {ot.statut !== "termine" && (
                <div className="no-print space-y-2">
                  <SectionLabel icone={Users} teinte="bleu">Maintenanciers affectés à l'OT</SectionLabel>
                  <IntervenantsPicker value={affectes ?? (Array.isArray(ot.ot_intervenants) ? ot.ot_intervenants : [])} onChange={setAffectes} />
                  {affectes !== null && (
                    <button disabled={saving} onClick={async () => { setSaving(true); const ok = await onUpdate({ ...ot, ot_intervenants: affectes, affecte_par: me }); setSaving(false); if (ok) setAffectes(null); }}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm">Enregistrer l'affectation</button>
                  )}
                  <p className="text-[11px] text-slate-500">Chaque maintenancier affecté voit sa participation dans son dossier RH (trace de prise en charge, jamais une imputation).</p>
                </div>
              )}
            </div>
          )}

          {/* Travaux */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl border-2 border-slate-200 border-l-4 border-l-violet-400 p-3">
              <div className="text-[10px] font-bold text-violet-700 mb-1 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Travaux demandés / constat</div>
              <div className="text-sm text-slate-800 whitespace-pre-wrap">{ot.description || "—"}</div>
            </div>
            <div className="rounded-xl border-2 border-slate-200 border-l-4 border-l-emerald-400 p-3">
              <div className="text-[10px] font-bold text-emerald-700 mb-1 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Travaux réalisés</div>
              <div className="text-sm text-slate-800 whitespace-pre-wrap">
                {ot.resolution_note || (ot.type === "vidange" && Array.isArray(ot.checklist)
                  ? VIDANGE_CHECKLIST.flatMap((g) => g.items).filter((i) => ot.checklist.includes(i.id)).map((i) => i.label).join(", ")
                  : "—")}
              </div>
            </div>
          </div>

          {/* Pièces */}
          <div>
            <Titre Icone={Package} teinte="orange">Pièces utilisées</Titre>
            {pieces.length === 0 ? (
              <p className="text-sm text-slate-500 italic">
                Aucune pièce rattachée. Enregistrez une « Pièce changée » en choisissant cet ordre de travail.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] text-slate-400 border-b border-slate-200">
                    <th className="py-1.5">Pièce</th><th>Qté</th><th>Provenance</th><th className="text-right">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {pieces.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100">
                      <td className="py-1.5 font-medium">{p.piece}{p.validation !== "validee" ? <span className="text-[10px] text-ls-orange-600 font-bold"> (à valider)</span> : null}</td>
                      <td>{p.quantite}</td>
                      <td className="text-xs">{p.provenance === "achat_direct" ? "Achat direct" : `Stock ${p.stock_site || p.site || ""}`}</td>
                      <td className="text-right font-bold">{p.montant ? fmtFCFA(p.montant) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Dépenses */}
          <div>
            <Titre Icone={Wallet} teinte="violet">Dépenses</Titre>
            {depenses.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Aucune dépense enregistrée.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] text-slate-400 border-b border-slate-200">
                    <th className="py-1.5">Libellé</th><th>Catégorie</th><th className="text-right">Montant</th><th className="no-print w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {depenses.map((d, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="py-1.5 font-medium">{d.libelle}</td>
                      <td className="text-xs">{d.categorie}</td>
                      <td className="text-right font-bold">{fmtFCFA(d.montant)}</td>
                      <td className="no-print text-right">
                        {isAdmin && (
                          <button onClick={() => removeLine(i)} className="p-1 text-slate-400 hover:text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {canEdit && (
              <p className="no-print mt-2 text-xs text-slate-500">Nouvelle dépense : demande d'achat liée à ce ticket (Maintenance &gt; Demandes d'achat). Les dépenses ci-dessus sont l'historique.</p>
            )}
          </div>

          {/* Totaux */}
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white p-3 grid grid-cols-3 gap-2 text-center shadow-md">
            <div><div className="text-[11px] opacity-80 flex items-center justify-center gap-1"><Package className="w-3 h-3" />Pièces</div><div className="font-black">{fmtFCFA(totalPieces)}</div></div>
            <div><div className="text-[11px] opacity-80 flex items-center justify-center gap-1"><Wallet className="w-3 h-3" />Dépenses</div><div className="font-black">{fmtFCFA(totalDepenses)}</div></div>
            <div><div className="text-[11px] opacity-80 flex items-center justify-center gap-1"><Banknote className="w-3 h-3" />Coût total</div><div className="font-black text-ls-orange-300">{fmtFCFA(totalPieces + totalDepenses)}</div></div>
          </div>

          {/* Signatures (utile à l'impression) */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            {["Signature intervenant", "Visa responsable maintenance"].map((s, i) => (
              <div key={s} className="rounded-xl border-2 border-dashed border-slate-300 h-20 p-2 text-[11px] font-bold text-slate-400 relative">
                {s}
                {i === 0 && ot.signature_fermeture?.image && (
                  <>
                    <img src={ot.signature_fermeture.image} alt="Signature" className="absolute inset-x-2 bottom-4 h-10 mx-auto" />
                    <span className="absolute left-2 bottom-1 normal-case font-normal text-slate-600">{String(ot.signature_fermeture.nom || "").split(" (")[0]} · {fmtDate(ot.signature_fermeture.at)}</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =====================================================================
// HISTORY VIEW
// =====================================================================
function HistoryView({ entries, onDelete, onCloseTask, isAdmin, onOpenOt, onAddJustificatif, onFiche, onToast }) {
  const [filterType, setFilterType] = useState("all");
  const [filterCamion, setFilterCamion] = useState("");
  const [filterMaint, setFilterMaint] = useState("");
  const [filterStatut, setFilterStatut] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (filterType !== "all" && e.type !== filterType) return false;
      if (filterCamion && enginId(e.camion) !== filterCamion) return false;
      if (filterMaint && e.maintenancier !== filterMaint) return false;
      if (filterStatut !== "all" && e.statut !== filterStatut) return false;
      if (search) {
        const hay = [e.description, e.piece, e.camion, e.site, e.maintenancier, e.resolution_note,
          e.ot_numero, e.ticket_numero, e.stock_site, e.emplacement].filter(Boolean).join(" ");
        if (!contient(hay, search)) return false;
      }
      return true;
    });
  }, [entries, filterType, filterCamion, filterMaint, filterStatut, search]);

  const pannesAffichees = useMemo(() => filtered.filter(estPanneDuRapport), [filtered]);

  const exportCSV = () => {
    const headers = ["Date ouverture", "Date fermeture", "Durée totale", "Type", "N° OT", "Maintenancier",
      "Fermée par", "Camion", "Site", "Pièce", "Quantité", "Montant FCFA",
      "Provenance pièce", "Magasin pièce", "Localisation de la pièce", "Ancienne pièce",
      "Durée estimée min", "Kilométrage", "Heures moteur", "Dépenses OT FCFA",
      "Statut", "Description", "Résolution", "URL Photo",
      "Fournisseur", "Mode de paiement", "Payé par", "Validation achat", "Validé par", "Appoint"];
    const rows = filtered.map((e) => [
      fmtDate(e.ts), fmtDate(e.closed_at),
      e.duration_ms ? fmtDuration(e.duration_ms) : "",
      EVENT_TYPES.find((t) => t.id === e.type)?.label || e.type,
      e.ot_numero || "",
      e.maintenancier || "", e.closed_by || "",
      enginId(e.camion) || "", e.site || "",
      e.piece || "", e.quantite ?? "", e.montant ?? "",
      e.type === "piece_changee" ? (e.provenance === "achat_direct" ? "Achat direct" : "Stock") : "",
      e.stock_site || "", e.emplacement || "",
      e.ancienne_piece === "rebut" ? "Mise au rebut" : e.ancienne_piece === "conservee" ? "Conservée" : "",
      e.duree_min ?? "", e.km ?? "", e.heures ?? "",
      sumDepenses(e) || "",
      STATUSES.find((s) => s.id === e.statut)?.label || e.statut,
      (e.description || "").replace(/[\r\n]+/g, " | "),
      (e.resolution_note || "").replace(/[\r\n]+/g, " | "),
      e.photoURL || "",
      e.fournisseur || "", e.mode_paiement || "", (e.paye_par || "").split(" (")[0],
      isAchat(e) ? (e.validation_achat === "validee" ? "Validé" : e.validation_achat === "rejetee" ? "Refusé" : "À valider") : "",
      (e.achat_valide_par || (e.validatedBy !== "Admin" ? e.validatedBy : "") || "").split(" (")[0],
      libelleAppoints(e.appoints),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LS_Maintenance_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 space-y-4">
      <EnTetePage Icone={HistoryIcon} titre="Historique" sousTitre="Toutes les saisies de la Maintenance"
        action={<button onClick={exportCSV} disabled={filtered.length === 0}
          className="px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-sm text-ls-blue-700 font-bold text-sm flex items-center gap-1.5 disabled:opacity-50">
          <Download className="w-4 h-4" /> CSV
        </button>} />

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher : engin, pièce, OT, ticket, description…"
          className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
      </div>

      <details className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm">
        <summary className="font-bold text-sm cursor-pointer flex items-center gap-2 text-slate-700">
          <span className="w-7 h-7 rounded-lg bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center"><Filter className="w-4 h-4" /></span> Filtres
          {[filterType !== "all", filterStatut !== "all", !!filterCamion, !!filterMaint].filter(Boolean).length > 0 && <span className="text-[11px] font-black rounded-full bg-ls-orange-500 text-white px-2 py-0.5">{[filterType !== "all", filterStatut !== "all", !!filterCamion, !!filterMaint].filter(Boolean).length}</span>}
        </summary>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Select value={filterType} onChange={(e) => setFilterType(e.target.value)}
            className="px-2 py-2 rounded-lg border border-slate-200 text-sm">
            <option value="all">Tous types</option>
            {EVENT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>
          <Select value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)}
            className="px-2 py-2 rounded-lg border border-slate-200 text-sm">
            <option value="all">Tous statuts</option>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
          <EnginSelect value={filterCamion} onChange={setFilterCamion} compact emptyLabel="Tous les engins" />
          <Select value={filterMaint} onChange={(e) => setFilterMaint(e.target.value)}
            className="px-2 py-2 rounded-lg border border-slate-200 text-sm">
            <option value="">Tous maintenanciers</option>
            {MAINTENANCIERS.map((m) => <option key={m} value={m}>{m.split(" (")[0]}</option>)}
          </Select>
        </div>
      </details>

      <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
        <span className="rounded-full bg-ls-blue-50 border border-ls-blue-100 text-ls-blue-800 px-2.5 py-0.5">{filtered.length} entrée{filtered.length > 1 ? "s" : ""}</span>
      </div>

      {/* Rapport des pannes affichées : PDF avec le détail de chaque panne, Excel, WhatsApp (22/12/2026) */}
      {pannesAffichees.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0"><FileText className="w-5 h-5" /></span>
            <span className="min-w-0">
              <span className="block font-black text-[14px] text-[#0B1E45]">Rapport des pannes affichées ({pannesAffichees.length})</span>
              <span className="block text-[11.5px] text-slate-500">Le détail de chaque panne, à télécharger ou à envoyer au groupe WhatsApp de LS</span>
            </span>
          </div>
          <BoutonsExport compact rubrique="MAINTENANCE" onToast={onToast}
            nom={`Pannes_${new Date().toISOString().slice(0, 10)}`}
            lignes={() => lignesRapportPannes(pannesAffichees, { titre: filterStatut === "all" ? "Rapport des pannes" : `Pannes : ${STATUSES.find((x) => x.id === filterStatut)?.label || filterStatut}`,
              sousTitre: [filterCamion && `Engin ${filterCamion}`, search && `Recherche « ${search} »`, `Arrêté le ${new Date().toLocaleString("fr-FR")}`].filter(Boolean).join(" · ") })} />
        </div>
      )}

      {filtered.length === 0 ? <EmptyState /> : (
        <div className="space-y-2">
          {filtered.map((e) => (
            <EntryCard key={e.id} entry={e} onDelete={onDelete} onCloseTask={onCloseTask} isAdmin={isAdmin} onOpenOt={onOpenOt}
              onAddJustificatif={onAddJustificatif} onFiche={onFiche} />
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// STATS
// =====================================================================
function Stats({ entries }) {
  const byType = useMemo(() => {
    const m = {};
    for (const e of entries) m[e.type] = (m[e.type] || 0) + 1;
    return m;
  }, [entries]);

  const totalMontant = entries.reduce((s, e) => s + achatMontant(e), 0);
  const totalDepenses = entries.reduce((s, e) => s + sumDepenses(e), 0);

  // Average closure time for pannes & reparations
  const closedTasks = entries.filter((e) =>
    (e.type === "panne" || e.type === "reparation") && e.duration_ms);
  const avgDurationMs = closedTasks.length
    ? closedTasks.reduce((s, e) => s + Number(e.duration_ms), 0) / closedTasks.length
    : 0;

  // Longest closed task
  const longestTask = closedTasks.reduce((acc, e) =>
    (!acc || Number(e.duration_ms) > Number(acc.duration_ms)) ? e : acc, null);

  const openTasksCount = entries.filter(isOpen).length;
  const dtSt = useDetail();
  const ctxSt = useContext(TachesContexte);
  const voir = (titre, liste) => dtSt.ouvrir({ titre, vide: "Aucune saisie.", lignes: lignesSaisiesDetail(liste, ctxSt.onDetail) });

  const byMaint = useMemo(() => {
    const m = {};
    for (const e of entries) {
      if (!e.maintenancier) continue;
      m[e.maintenancier] = (m[e.maintenancier] || 0) + 1;
    }
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const byCamion = useMemo(() => {
    const m = {};
    for (const e of entries) {
      if (!e.camion) continue;
      const id = enginId(e.camion);
      m[id] = (m[id] || 0) + 1;
    }
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [entries]);

  return (
    <div className="p-4 space-y-4">
      <EnTetePage Icone={BarChart3} titre="Statistiques" sousTitre="Durées de fermeture, activité et pièces les plus utilisées" />
      {dtSt.fenetre}

      {/* Key metrics on closure */}
      <section className="bg-gradient-to-br from-ls-blue-700 to-ls-blue-800 rounded-xl p-4 text-white shadow-lg">
        <h3 className="font-bold text-sm text-ls-orange-300 mb-3 flex items-center gap-2">
          <Timer className="w-4 h-4" /> Temps d'intervention
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <button type="button" onClick={() => dtSt.ouvrir({ titre: "Tâches fermées et leur durée", lignes: [...closedTasks].sort((a, b) => b.duration_ms - a.duration_ms).map((e) => ({ ...ligneSaisieDetail(e, ctxSt.onDetail), valeur: fmtDuration(e.duration_ms) })) })} className="text-left">
              <div className="text-3xl font-black font-chiffres tabular-nums">{fmtDuration(avgDurationMs)}</div>
              <div className="text-xs opacity-80 mt-1">Durée moyenne (sur {closedTasks.length} tâches fermées)</div>
            </button>
          </div>
          <div>
            <button type="button" onClick={() => voir("Tâches encore ouvertes", entries.filter(isOpen))} className="text-left">
              <div className="text-3xl font-black font-chiffres tabular-nums">{openTasksCount}</div>
              <div className="text-xs opacity-80 mt-1">Tâches encore ouvertes</div>
            </button>
          </div>
        </div>
        {longestTask && (
          <div className="mt-3 pt-3 border-t border-ls-blue-500">
            <div className="text-xs opacity-80">Plus longue tâche fermée :</div>
            <button type="button" onClick={() => ctxSt.onDetail?.(longestTask)} className="text-sm font-bold mt-1 text-left underline decoration-white/40">
              {longestTask.camion} · {fmtDuration(longestTask.duration_ms)}
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <BigStat label="Total entrées" value={entries.length} color="bg-ls-blue-700" onClick={() => voir("Toutes les saisies", entries)} />
        <BigStat label="Total achats" value={fmtFCFA(totalMontant)} color="bg-purple-700" small onClick={() => voir("Achats", entries.filter((e) => achatMontant(e) > 0))} />
        <BigStat label="Dépenses OT" value={fmtFCFA(totalDepenses)} color="bg-ls-orange-500" small onClick={() => voir("Dépenses d'OT", entries.filter((e) => sumDepenses(e) > 0))} />
        <BigStat label="Ordres de travail" value={entries.filter((e) => e.ot_numero && OT_TYPES.includes(e.type)).length} color="bg-ls-blue-600" onClick={() => voir("Ordres de travail", entries.filter((e) => e.ot_numero && OT_TYPES.includes(e.type)))} />
        <BigStat label="Tâches fermées" value={closedTasks.length} color="bg-emerald-600" onClick={() => voir("Tâches fermées", closedTasks)} />
        <BigStat label="En cours" value={openTasksCount} color="bg-red-600" onClick={() => voir("Tâches en cours", entries.filter(isOpen))} />
      </div>

      <section className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <h3 className="font-bold text-ls-blue-700 mb-3 text-sm ">Par type d'événement</h3>
        <div className="space-y-2">
          {EVENT_TYPES.map((t) => {
            const Icon = t.icon;
            const count = byType[t.id] || 0;
            const max = Math.max(...Object.values(byType), 1);
            const pct = (count / max) * 100;
            return (
              <button type="button" key={t.id} onClick={() => voir(t.label, entries.filter((e) => e.type === t.id))} className="w-full text-left flex items-center gap-3 rounded-lg hover:bg-slate-50">
                <div className={`w-8 h-8 rounded-lg ${t.bg} flex items-center justify-center shrink-0`}>
                  <Icon className="w-4 h-4 text-white" strokeWidth={2.5} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700">{t.label}</span>
                    <span className="font-bold text-slate-900">{count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${t.bg} transition-all`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {byMaint.length > 0 && (
        <section className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <h3 className="font-bold text-ls-blue-700 mb-3 text-sm ">Activité par maintenancier</h3>
          <div className="space-y-2">
            {byMaint.slice(0, 8).map(([m, c]) => (
              <button type="button" key={m} onClick={() => voir(`Saisies de ${m.split(" (")[0]}`, entries.filter((e) => e.maintenancier === m))} className="w-full text-left flex justify-between items-center py-2 border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <span className="text-sm font-medium text-slate-700 mot-entier pr-2">
                  {m.split(" (")[0]}
                </span>
                <span className="bg-ls-blue-700 text-ls-orange-400 px-2 py-0.5 rounded font-mono text-xs font-bold">{c}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {byCamion.length > 0 && (
        <section className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <h3 className="font-bold text-ls-blue-700 mb-3 text-sm ">Top camions</h3>
          <div className="space-y-2">
            {byCamion.map(([p, c]) => (
              <button type="button" key={p} onClick={() => voir(`Saisies du ${p}`, entries.filter((e) => e.camion && enginId(e.camion) === p))} className="w-full text-left flex justify-between items-center py-2 border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <span className="font-mono font-bold text-slate-900">{p}</span>
                <span className="bg-ls-orange-100 text-ls-orange-900 px-2 py-0.5 rounded font-mono text-xs font-bold">{c}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function BigStat({ label, value, color, small, onClick }) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise type={onClick ? "button" : undefined} onClick={onClick} className={`${color} rounded-xl p-4 text-white shadow-lg text-left ${onClick ? "hover:brightness-110 active:scale-[0.99]" : ""}`}>
      <div className={`font-black ${small ? "text-lg" : "text-3xl"} leading-tight`}>{value}</div>
      <div className="text-xs opacity-80 mt-1 font-medium">{label}</div>
    </Balise>
  );
}

// =====================================================================
// PNEUS — suivi par position (dossier technique « LS PneuSuivi · Positions » v1.0)
// Un pneu = un document `pneus/{serial}` ; les positions d'un camion se déduisent
// des pneus dont location = CAMION. Chaque opération écrit aussi des lignes dans
// `journal_pneus` (ajout seul).
// =====================================================================
const PNEU_ETATS = ["NEUF", "RECHAPE", "OCCASION", "REPARE"];
const PNEU_ETAT_COULEUR = { NEUF: "#10b981", RECHAPE: "#3b82f6", OCCASION: "#f59e0b", REPARE: "#8b5cf6" };
const PNEU_DESTINATIONS = ["STOCK", "REPARATION", "RECHAPAGE", "REBUT", "FOURNISSEUR"];
const PNEU_LIEU_LABEL = {
  CAMION: "Monté", STOCK: "En stock", REPARATION: "En réparation",
  RECHAPAGE: "En rechapage", REBUT: "Rebut", FOURNISSEUR: "Fournisseur (garantie)",
};
const PNEU_MOTIFS = [
  "CREVAISON", "ECLATEMENT", "USURE", "COUPURE / ENTAILLE", "HERNIE / DEFORMATION",
  "USURE IRREGULIERE", "PERMUTATION PREVENTIVE", "AUTRE",
];
const PNEU_SCULPTURE_ALERTE = 3; // mm : en dessous, le pneu est signalé


const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const nowHHMM = () => new Date().toTimeString().slice(0, 5);
// Même normalisation que la Caisse (registre de pneus unique) : majuscules, espaces simplifiés
const normSerial = (s) => normaliserSerie(s);

/** Ligne de journal commune à toutes les opérations */
const pneuJournalBase = (ctx) => ({
  ts: new Date(`${ctx.date}T${ctx.heure}:00`).toISOString(),
  date: ctx.date, heure: ctx.heure,
  site: ctx.site || "", immat: ctx.immat || "", km: ctx.km ?? null,
  pneumaticien: ctx.pneumaticien || "", superviseur: ctx.superviseur || "", chauffeur: ctx.chauffeur || "",
  bon: ctx.bon || "", obs: ctx.obs || "", saisiPar: ctx.saisiPar || "",
});

// ---------- Règles métier : chaque fonction renvoie { set, remove, journal } ou lève une Error ----------

/** Pneu posé : pris en stock ou nouveau n° (créé automatiquement) */
function pneuAPoser(pneus, pose, ctx, position) {
  const serial = normSerial(pose.serial);
  if (!serial) throw new Error("Indiquez le n° de série du pneu posé.");
  const existant = pneus[serial];
  if (existant && existant.location === "CAMION") {
    throw new Error(`Le pneu ${serial} est déjà monté sur ${existant.immat} (${existant.position}).`);
  }
  if (existant && existant.location !== "STOCK") {
    throw new Error(`Le pneu ${serial} est « ${PNEU_LIEU_LABEL[existant.location]} » : remettez-le d'abord en stock.`);
  }
  return {
    ...(existant || { serial, dateEntree: ctx.date, note: "" }),
    etat: pose.etat || existant?.etat || "NEUF",
    dimension: pose.dimension ?? existant?.dimension ?? "",
    marque: normSerial(pose.marque ?? existant?.marque ?? ""),
    sculpture: pose.sculpture ?? existant?.sculpture ?? null,
    location: "CAMION", immat: ctx.immat, position, lieu: "",
    datePose: ctx.date, kmPose: ctx.km ?? null,
  };
}

/** Pneu démonté : part vers sa destination */
const pneuRetire = (tire, info, ctx) => ({
  ...tire,
  location: info.destination, immat: "", position: "",
  sculpture: info.sculpture ?? tire.sculpture ?? null,
  lieu: info.destination === "STOCK" ? (ctx.site || tire.lieu || "") : tire.lieu || "",
  dateRetrait: ctx.date, kmRetrait: ctx.km ?? null,
});

function opChanger(pneus, ctx, position, retire, retireInfo, pose) {
  if (retire && !retireInfo.destination) throw new Error("Choisissez la destination du pneu retiré.");
  const nouveau = pneuAPoser(pneus, pose, ctx, position);
  if (retire && nouveau.serial === retire.serial) throw new Error("Le pneu posé est le même que le pneu retiré.");
  const set = [nouveau];
  if (retire) set.push(pneuRetire(retire, retireInfo, ctx));
  return {
    set,
    journal: [{
      ...pneuJournalBase(ctx),
      type: `${retire ? "CHANGEMENT" : "POSE"} - PNEU ${nouveau.etat}`,
      position,
      serieRetire: retire?.serial || "", motif: retireInfo.motif || "",
      sculptRetire: retire ? retireInfo.sculpture ?? null : null,
      destination: retire ? retireInfo.destination : "",
      seriePose: nouveau.serial, etatPose: nouveau.etat,
      dimension: [nouveau.marque, nouveau.dimension].filter(Boolean).join(" / "),
      sculptPose: nouveau.sculpture ?? null,
    }],
  };
}

function opPermuter(ctx, a, b, tA, tB, motif) {
  if (!tA && !tB) throw new Error("Les deux positions sont vides.");
  const set = [];
  const journal = [];
  for (const [t, from, to] of [[tA, a, b], [tB, b, a]]) {
    if (!t) continue;
    set.push({ ...t, position: to });
    journal.push({
      ...pneuJournalBase(ctx), type: "PERMUTATION", position: from, positionDest: to,
      serieRetire: t.serial, motif: motif || "", sculptRetire: t.sculpture ?? null,
    });
  }
  return { set, journal };
}

function opReparer(ctx, position, tire, mode, motif) {
  if (mode === "place") {
    return {
      set: [{ ...tire, etat: "REPARE" }],
      journal: [{ ...pneuJournalBase(ctx), type: "REPARATION / CREVAISON", position, serieRetire: tire.serial, motif: motif || "" }],
    };
  }
  return opRetirer(ctx, position, tire, { motif, destination: "REPARATION", sculpture: tire.sculpture ?? null });
}

function opRetirer(ctx, position, tire, info) {
  if (!info.destination) throw new Error("Choisissez la destination du pneu retiré.");
  return {
    set: [pneuRetire(tire, info, ctx)],
    journal: [{
      ...pneuJournalBase(ctx), type: "RETRAIT SANS REMPLACEMENT", position,
      serieRetire: tire.serial, motif: info.motif || "", sculptRetire: info.sculpture ?? null,
      destination: info.destination,
    }],
  };
}

function opModifier(pneus, ctx, tire, changes) {
  const serial = normSerial(changes.serial);
  if (!serial) throw new Error("Le n° de série est obligatoire.");
  if (serial !== tire.serial && pneus[serial]) throw new Error(`Le n° ${serial} existe déjà.`);
  const next = { ...tire, ...changes, serial, marque: normSerial(changes.marque) };
  const champs = ["serial", "etat", "dimension", "marque", "sculpture", "dateEntree", "lieu", "note"];
  const diff = champs
    .filter((k) => String(tire[k] ?? "") !== String(next[k] ?? ""))
    .map((k) => `${k} : ${tire[k] ?? "—"} → ${next[k] ?? "—"}`);
  if (diff.length === 0) throw new Error("Aucune modification.");
  return {
    set: [next],
    remove: serial !== tire.serial ? [tire.serial] : [],
    journal: [{
      ...pneuJournalBase({ ...ctx, immat: tire.immat || "" }), type: "MODIFICATION",
      position: tire.position || "", seriePose: serial, obs: [diff.join(" ; "), ctx.obs].filter(Boolean).join(" — "),
    }],
  };
}

function opEntreeStock(pneus, ctx, data) {
  const serial = normSerial(data.serial);
  if (!serial) throw new Error("Le n° de série est obligatoire.");
  if (plusieursSeries(serial)) throw new Error(MESSAGE_UNE_SERIE);
  const existant = pneus[serial];
  if (existant) {
    throw new Error(`Le pneu ${serial} existe déjà (${PNEU_LIEU_LABEL[existant.location]}${existant.immat ? ` sur ${existant.immat}` : ""}).`);
  }
  const tire = {
    serial, etat: data.etat || "NEUF", dimension: data.dimension || "", marque: normSerial(data.marque),
    sculpture: data.sculpture ?? null, location: "STOCK", immat: "", position: "",
    dateEntree: data.dateEntree || ctx.date, lieu: data.lieu || ctx.site || "", note: data.note || "",
  };
  return {
    set: [tire],
    journal: [{
      ...pneuJournalBase({ ...ctx, immat: "", km: null }), type: "STOCK - ENTREE",
      seriePose: serial, etatPose: tire.etat,
      dimension: [tire.marque, tire.dimension].filter(Boolean).join(" / "), sculptPose: tire.sculpture,
    }],
  };
}

function opMouvementStock(ctx, tire, vers) {
  if (tire.location === "CAMION") throw new Error("Pneu monté : utilisez le schéma du camion.");
  if (tire.location === vers) throw new Error("Le pneu est déjà à cet emplacement.");
  let etat = tire.etat;
  if (vers === "STOCK" && tire.location === "REPARATION") etat = "REPARE";
  if (vers === "STOCK" && tire.location === "RECHAPAGE") etat = "RECHAPE";
  return {
    set: [{ ...tire, location: vers, etat, lieu: vers === "STOCK" ? (ctx.site || tire.lieu || "") : tire.lieu || "" }],
    journal: [{
      ...pneuJournalBase({ ...ctx, immat: "", km: null }), type: `STOCK - ${tire.location} → ${vers}`,
      seriePose: tire.serial, etatPose: etat,
    }],
  };
}

/** Dernier kilométrage connu d'un engin (relevés, interventions et opérations pneus) */
function kmConnu(entries, journalPneus, immat) {
  const a = lastCounter(entries, immat, "km");
  const l = journalPneus.find((j) => j.km != null && enginId(j.immat) === enginId(immat));
  const b = l ? { value: Number(l.km), ts: l.ts } : null;
  if (!a) return b;
  if (!b) return a;
  return String(b.ts) > String(a.ts) ? b : a;
}

// ---------- Export CSV au format de l'onglet SAISIE du classeur SUIVI_PNEUS ----------
const PNEU_CSV_COLONNES = [
  ["DATE", (l) => (l.date ? l.date.split("-").reverse().join("/") : "")],
  ["HEURE", (l) => l.heure], ["SITE", (l) => l.site], ["CAMION", (l) => l.immat],
  ["KM COMPTEUR", (l) => l.km], ["TYPE D'INTERVENTION", (l) => l.type],
  ["POSITION (ORIGINE)", (l) => l.position], ["POSITION DESTINATION", (l) => l.positionDest],
  ["N° SERIE PNEU RETIRE / DEPLACE", (l) => l.serieRetire], ["MOTIF", (l) => l.motif],
  ["SCULPTURE RETIRE (mm)", (l) => l.sculptRetire], ["DESTINATION PNEU RETIRE", (l) => l.destination],
  ["N° SERIE PNEU POSE", (l) => l.seriePose], ["ETAT PNEU POSE", (l) => l.etatPose],
  ["MARQUE / DIMENSION", (l) => l.dimension], ["SCULPTURE POSE (mm)", (l) => l.sculptPose],
  ["PNEUMATICIEN", (l) => l.pneumaticien], ["CHAUFFEUR", (l) => l.chauffeur], ["SUPERVISEUR", (l) => l.superviseur],
  ["N° BON / FACTURE", (l) => l.bon], ["OBSERVATIONS", (l) => l.obs],
];

function exportJournalPneusCSV(lignes) {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [...lignes].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  const csv = [PNEU_CSV_COLONNES.map(([h]) => h).join(";"),
    ...rows.map((l) => PNEU_CSV_COLONNES.map(([, f]) => cell(f(l))).join(";"))].join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `LS_Journal_pneus_${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Import de l'inventaire initial (pneus en place au 04/08/2026), par lots.
 *  Les n° déjà présents dans la base sont ignorés : l'import peut être relancé. */
async function importerInventaireInitial(pneus, me, onCommit) {
  const { default: data } = await import("./data/pneus-inventaire-initial.json");
  const aImporter = data.pneus.filter((t) => !pneus[t.serial]);
  if (aImporter.length === 0) {
    avertir("Tous les pneus de l'inventaire initial sont déjà dans la base.", { titre: "Inventaire des pneus" });
    return;
  }
  if (!(await confirmer(`Importer ${aImporter.length} pneus montés (source : ${data.meta.source}) ?`, { titre: "Importer l'inventaire des pneus", ok: "Importer" }))) return;
  const heure = nowHHMM();
  for (let i = 0; i < aImporter.length; i += 200) {
    const lot = aImporter.slice(i, i + 200);
    const ok = await onCommit({
      set: lot.map((t) => ({
        serial: t.serial, etat: t.etat, dimension: t.dimension, marque: t.marque, sculpture: null,
        location: "CAMION", immat: enginId(t.immat), position: t.position, lieu: "",
        dateEntree: t.datePose || "", datePose: t.datePose || "", kmPose: t.kmPose ?? null,
        note: ["Inventaire initial", t.note].filter(Boolean).join(" — "),
      })),
      journal: lot.map((t) => ({
        ...pneuJournalBase({ date: todayISO(), heure, site: t.site, immat: enginId(t.immat), km: t.kmPose ?? null, saisiPar: me }),
        type: "MISE A JOUR INITIALE", position: t.position, seriePose: t.serial, etatPose: t.etat,
        dimension: [t.marque, t.dimension].filter(Boolean).join(" / "),
        obs: `Import ${data.meta.source}${t.note ? ` — ${t.note}` : ""}`,
      })),
    });
    if (!ok) return;
  }
}

// ---------- Écran ----------
function PneusView({ entries, pneus, journalPneus, me, isAdmin, onCommit, lots, chauffeurs = [], encadrement = [], mode = "camion" }) {
  // 12/12/2026 (Mme SOULAMA) : « Pneus » = schéma et position de chaque pneu (+ journal) ;
  // le stock des pneus est dans Stock général › Pneumatique (mode « stock »)
  const [tabGarde, setTab] = useVuePersistante("mnt-pneus", "schema");
  const tab = mode === "stock" ? "stock" : tabGarde === "stock" ? "schema" : tabGarde;
  const [sheet, setSheet] = useState(null); // { kind, ...contexte }

  return (
    <div className="space-y-4">
      {mode !== "stock" && <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["schema", "Camion"], ["journal", "Journal"]].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`py-2 rounded-full font-bold text-xs transition ${tab === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>}

      {tab === "schema" && (
        <PneusSchemaTab entries={entries} pneus={pneus} journalPneus={journalPneus} openSheet={setSheet} />
      )}
      {/* Avenant V94b : plusieurs pneus reçus → réception d'un lot (une ligne par pneu : série, camion, position) */}
      {tab === "stock" && lots?.session && <OngletPneumatiques session={lots.session} cfgOps={lots.cfgOps} sites={lots.sites || []} pneus={pneus} site="" onToast={lots.onToast} />}
      {tab === "stock" && <PneusStockTab pneus={pneus} openSheet={setSheet} admin={isAdmin} lots={lots} />}
      {isAdmin && tab === "stock" && (
        <button onClick={() => importerInventaireInitial(pneus, me, onCommit)}
          className="w-full py-2.5 rounded-full border-2 border-dashed border-ls-blue-300 text-ls-blue-700 font-bold text-sm bg-white">
          Admin : importer l'inventaire initial (pneus en place)
        </button>
      )}
      {tab === "journal" && <PneusJournalTab journalPneus={journalPneus} />}

      {sheet && (
        <PneuSheet sheet={sheet} pneus={pneus} entries={entries} journalPneus={journalPneus} me={me} chauffeurs={chauffeurs} encadrement={encadrement}
          onCommit={onCommit} onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

function PneusSchemaTab({ entries, pneus, journalPneus, openSheet }) {
  const [immat, setImmat] = useState("");
  const [sel, setSel] = useState([]);
  const engin = getEngin(immat);
  const configs = pneuConfigs(engin);
  const schema = useMemo(() => schemaPneus(configs), [configs.join("+")]);

  const montes = useMemo(() => {
    const m = {};
    Object.values(pneus).forEach((t) => {
      if (t.location === "CAMION" && immat && enginId(t.immat) === enginId(immat)) m[t.position] = t;
    });
    return m;
  }, [pneus, immat]);

  useEffect(() => { setSel([]); }, [immat]);

  // v564 : numéros lus sur les pneus par les chauffeurs (déclaration d'une panne de pneus, 90 derniers jours)
  const vus = useMemo(() => {
    const m = {}; const limite = Date.now() - 90 * 86400000;
    for (const e of entries || []) {
      if (!e.pneu_position || !e.pneu_serie_vue || !immat || enginId(e.camion) !== enginId(immat)) continue;
      const t = typeof e.ts === "string" ? Date.parse(e.ts) || 0 : e.ts?.seconds ? e.ts.seconds * 1000 : 0;
      if (t < limite || (montes[e.pneu_position] && montes[e.pneu_position].serial === e.pneu_serie_vue)) continue;
      if (!m[e.pneu_position] || m[e.pneu_position].t < t) m[e.pneu_position] = { serie: e.pneu_serie_vue, par: e.chauffeur_nom || e.maintenancier || "", t };
    }
    return m;
  }, [entries, immat, montes]);
  const km = kmConnu(entries, journalPneus, immat);
  const nbPositions = schema.tires.length;
  const nbEquipes = schema.tires.filter((t) => montes[t.code]).length;
  const nbUses = schema.tires.filter((t) => montes[t.code]?.sculpture != null && montes[t.code].sculpture < PNEU_SCULPTURE_ALERTE).length;

  const tap = (code) => {
    if (sel.length === 0) return setSel([code]);
    if (sel[0] === code) return setSel([]);
    setSel([sel[0], code]);
    openSheet({ kind: "permuter", immat, a: sel[0], b: code, onDone: () => setSel([]) });
  };

  const selTire = sel.length === 1 ? montes[sel[0]] : null;
  const open = (kind) => openSheet({ kind, immat, position: sel[0], tire: selTire, onDone: () => setSel([]) });

  return (
    <div className="space-y-3">
      <EnginSelect value={immat} onChange={setImmat} />

      {!immat ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Choisissez un engin pour afficher ses pneus.
        </div>
      ) : configs.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Pas de schéma pneus pour cet engin ({engin?.famille === "CHANTIER" ? "engin de chantier" : !engin?.compteur ? "attelage : ses pneus sont sur le schéma du tracteur" : "configuration à définir"}).
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-sm">
              <div className="font-black text-lg text-slate-900">{nbEquipes}/{nbPositions}</div>
              <div className="text-[11px] text-slate-500">Positions équipées</div>
            </div>
            <div className={`rounded-2xl p-2 border shadow-sm ${nbUses ? "bg-red-50 border-red-200 border-l-[5px] border-l-red-500" : "bg-white border-slate-200"}`}>
              <div className={`font-black text-lg ${nbUses ? "text-red-700" : "text-slate-900"}`}>{nbUses}</div>
              <div className="text-[11px] text-slate-500">Sculpture &lt; {PNEU_SCULPTURE_ALERTE} mm</div>
            </div>
            <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-sm">
              <div className="font-black text-sm text-slate-900 mt-1">{km ? `${fmtNum(km.value)} km` : "—"}</div>
              <div className="text-[11px] text-slate-500">Dernier km</div>
            </div>
          </div>

          {/* v564 : plan des pneus en 3D (touchez un pneu ; deux pneus = rotation) */}
          <div className="rounded-2xl border border-[#262C35] p-2" style={{ background: FOND_PLAN }}>
            <PlanPneus3D immat={immat} montes={montes} choisis={sel} onToucher={tap} vus={Object.fromEntries(Object.entries(vus).map(([k, x]) => [k, x.serie]))} />
            <LegendePneus />
            <p className="text-[11px] text-slate-400 text-center mt-1">Touchez un pneu. Pour une rotation, touchez deux pneus.</p>
          </div>

          {sel.length === 1 && (
            <div className="bg-white rounded-2xl border border-yellow-300 border-l-[5px] border-l-yellow-400 shadow-sm p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-500 ">Position {sel[0]}</div>
                  {selTire ? (
                    <>
                      <div className="font-mono font-black text-slate-900">{selTire.serial}</div>
                      <div className="text-xs text-slate-600">
                        {selTire.etat} · {[selTire.marque, selTire.dimension].filter(Boolean).join(" ") || "—"}
                        {selTire.sculpture != null ? ` · ${selTire.sculpture} mm` : ""}
                      </div>
                      <div className="text-xs text-slate-500">
                        Posé le {selTire.datePose ? selTire.datePose.split("-").reverse().join("/") : "—"}
                        {selTire.kmPose != null ? ` à ${fmtNum(selTire.kmPose)} km` : ""}
                        {selTire.kmPose != null && km ? ` · ${fmtNum(Math.max(0, km.value - selTire.kmPose))} km parcourus` : ""}
                      </div>
                      {selTire.photoURL && (
                        <a href={selTire.photoURL} target="_blank" rel="noreferrer" className="text-xs font-bold text-ls-blue-700 underline">📷 Voir la photo</a>
                      )}
                    </>
                  ) : <div className="text-sm text-slate-500 italic">Position vide</div>}
                  {vus[sel[0]] && (
                    <div className="mt-1 text-xs rounded-lg bg-sky-50 border border-sky-200 text-sky-900 px-2 py-1">
                      N° lu sur le pneu par {vus[sel[0]].par || "un chauffeur"} le {new Date(vus[sel[0]].t).toLocaleDateString("fr-FR")} : <b className="font-mono">{vus[sel[0]].serie}</b>
                    </div>
                  )}
                </div>
                <button onClick={() => setSel([])} className="p-1 text-slate-400"><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {selTire ? (
                  <>
                    <button onClick={() => open("changer")} className="py-2.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shadow-md">Changer le pneu</button>
                    <button onClick={() => open("reparer")} className="py-2.5 rounded-full bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold text-sm shadow-md">Réparer / crevaison</button>
                    <button onClick={() => open("modifier")} className="py-2.5 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-sm">Modifier les infos</button>
                    <button onClick={() => open("retirer")} className="py-2.5 rounded-full bg-white border border-red-200 shadow-sm text-red-700 font-bold text-sm">Retirer sans remplacer</button>
                  </>
                ) : (
                  <button onClick={() => openSheet({ kind: "poser", immat, position: sel[0], tire: null, serieVue: vus[sel[0]]?.serie || "", onDone: () => setSel([]) })} className="col-span-2 py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm shadow-md">{vus[sel[0]] ? `Enregistrer le pneu ${vus[sel[0]].serie}` : "Poser un pneu"}</button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 italic">Touchez un 2ᵉ pneu pour les permuter.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PneusStockTab({ pneus, openSheet, admin, lots }) {
  const [lieu, setLieu] = useState("STOCK");
  const [search, setSearch] = useState("");
  const tous = Object.values(pneus);
  const compte = (l) => tous.filter((t) => t.location === l).length;
  const liste = tous
    .filter((t) => t.location === lieu)
    .filter((t) => {
      const q = search.trim().toLowerCase();
      return !q || contient([t.serial, t.marque, t.dimension, t.lieu, t.immat].filter(Boolean).join(" "), q);
    })
    .sort((a, b) => String(a.serial).localeCompare(String(b.serial)));

  return (
    <div className="space-y-3">
      <button onClick={() => openSheet({ kind: "entree" })}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
        <Plus className="w-5 h-5" /> Entrée d'un seul pneu
      </button>
      <div className="grid grid-cols-3 gap-1.5">
        {["STOCK", "REPARATION", "RECHAPAGE", "REBUT", "FOURNISSEUR", "CAMION"].map((l) => (
          <button key={l} onClick={() => setLieu(l)}
            className={`rounded-2xl p-2 text-left border-2 shadow-sm transition ${lieu === l ? "border-ls-blue-600 bg-ls-blue-50" : "border-slate-200 bg-white"}`}>
            <div className="font-black text-slate-900">{compte(l)}</div>
            <div className="text-[10px] text-slate-500 font-bold leading-tight">{PNEU_LIEU_LABEL[l]}</div>
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="N° de série, marque, dimension, lieu…"
          className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
      </div>
      <Tableau lignes={liste} cle={(t) => t.serial} vide={`Aucun pneu « ${PNEU_LIEU_LABEL[lieu]} ».`} largeurMin={760}
        classeLigne={(t) => (plusieursSeries(t.serial) ? "!bg-red-50" : "")}
        colonnes={[
          { titre: "N° de série", rendu: (t) => plusieursSeries(t.serial) ? (
            <div className="max-w-[16rem]">
              <Pastille classe="bg-red-600 text-white">{extraireSeries(t.serial).length} numéros dans une seule fiche</Pastille>
              <div className="text-[11px] text-red-800 font-mono truncate mt-0.5" title={t.serial}>{extraireSeries(t.serial).slice(0, 3).join(", ")}…</div>
              {admin && lots?.session && <SeparerFiche fiche={t} stock={lots.stock} sites={lots.sites} onToast={lots.onToast} />}
            </div>
          ) : <span className="font-mono font-bold text-slate-900 whitespace-nowrap">{t.serial}</span> },
          { titre: "État", rendu: (t) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: PNEU_ETAT_COULEUR[t.etat] || "#64748b" }} />{t.etat || "—"}</span> },
          { titre: "Marque", rendu: (t) => t.marque || "—" },
          { titre: "Dimension", rendu: (t) => <span className="whitespace-nowrap">{t.dimension || "—"}</span> },
          { titre: "Sculpt.", classe: "text-right", rendu: (t) => (t.sculpture != null && t.sculpture !== "" ? `${t.sculpture} mm` : "—") },
          { titre: lieu === "CAMION" ? "Camion / position" : "Lieu", rendu: (t) => <span className="whitespace-nowrap">{t.location === "CAMION" ? `${enginId(t.immat)} · ${t.position}` : t.lieu || "—"}</span> },
          { titre: "Entrée", rendu: (t) => <span className="whitespace-nowrap">{t.dateEntree ? t.dateEntree.split("-").reverse().join("/") : "—"}</span> },
          { titre: "Lot", rendu: (t) => <span className="text-xs text-slate-500 whitespace-nowrap">{t.lot || ""}{t.photoURL ? <a href={t.photoURL} target="_blank" rel="noreferrer" className="ml-1 font-bold text-ls-blue-700">📷</a> : null}</span> },
          { titre: "Actions", rendu: (t) => (t.location === "CAMION" || plusieursSeries(t.serial) ? <span className="text-xs text-slate-400">{t.location === "CAMION" ? "Schéma du camion" : ""}</span> : (
            <div className="flex items-center gap-1">
              <Select value="" onChange={(e) => e.target.value && openSheet({ kind: "mouvement", tire: t, vers: e.target.value })} aria-label={`Déplacer ${t.serial}`}
                className="text-[11px] font-bold px-1.5 py-1 rounded-lg bg-slate-100 text-slate-700 border-0">
                <option value="">Déplacer…</option>
                {PNEU_DESTINATIONS.filter((d) => d !== t.location).map((d) => <option key={d} value={d}>{d === "STOCK" ? "Retour en stock" : PNEU_LIEU_LABEL[d]}</option>)}
              </Select>
              <button onClick={() => openSheet({ kind: "modifier", tire: t })} className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-ls-blue-50 text-ls-blue-700">Modifier</button>
            </div>
          )) },
        ]} />
    </div>
  );
}

function PneusJournalTab({ journalPneus }) {
  const [immat, setImmat] = useState("");
  const [search, setSearch] = useState("");
  const [ouverte, setOuverte] = useState(null); // fiche d'une opération (règle v105 : toute activité ouvre sa fiche)
  const lignes = journalPneus.filter((l) => {
    if (immat && enginId(l.immat) !== immat) return false;
    const q = search.trim().toLowerCase();
    return !q || contient([l.type, l.serieRetire, l.seriePose, l.motif, l.pneumaticien, l.site, l.immat].filter(Boolean).join(" "), q);
  });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <EnginSelect value={immat} onChange={setImmat} compact emptyLabel="Tous les engins" />
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher…" className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
        </div>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500 font-mono ">{lignes.length} ligne{lignes.length > 1 ? "s" : ""}</span>
        <button onClick={() => exportJournalPneusCSV(lignes)} disabled={!lignes.length}
          className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-sm font-bold text-xs flex items-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>
      <Tableau lignes={lignes} vide="Aucune opération enregistrée." largeurMin={900} hauteurMax="70vh" onLigne={setOuverte}
        colonnes={[
          { titre: "Date", rendu: (l) => <span className="whitespace-nowrap">{l.date ? l.date.split("-").reverse().join("/") : ""} {l.heure}</span> },
          { titre: "Opération", rendu: (l) => <span className="font-bold text-slate-900">{l.type}</span> },
          { titre: "Engin · position", rendu: (l) => <span className="whitespace-nowrap">{l.immat ? <b className="font-mono">{enginId(l.immat)}</b> : "Stock"}{l.position ? ` · ${l.position}${l.positionDest ? ` → ${l.positionDest}` : ""}` : ""}</span> },
          { titre: "Pneu posé / concerné", rendu: (l) => (l.seriePose ? <span className="font-mono whitespace-nowrap">{l.seriePose}{l.etatPose ? <span className="text-slate-500 font-sans"> ({l.etatPose})</span> : null}</span> : "—") },
          { titre: "Pneu retiré", rendu: (l) => (l.serieRetire ? <span className="whitespace-nowrap"><span className="font-mono">{l.serieRetire}</span>{l.motif ? ` · ${l.motif}` : ""}{l.destination ? ` → ${l.destination}` : ""}</span> : "—") },
          { titre: "Km", classe: "text-right", rendu: (l) => (l.km != null ? fmtNum(l.km) : "—") },
          { titre: "Site", rendu: (l) => l.site || "—" },
          { titre: "Intervenants · observations", rendu: (l) => (
            <span className="text-xs text-slate-600">{[l.pneumaticien && l.pneumaticien.split(" (")[0], l.chauffeur && `chauffeur ${l.chauffeur}`, l.superviseur && `sup. ${l.superviseur.split(" (")[0]}`, l.bon && `bon ${l.bon}`, l.obs].filter(Boolean).join(" · ") || "—"}
              {l.photoURL && <a href={l.photoURL} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="ml-1 font-bold text-ls-blue-700">📷</a>}</span>
          ) },
        ]} />
      {ouverte && <FicheActivite fiche={fichePneu(ouverte)} habillage={habillageMouvementPneu(ouverte)} onClose={() => setOuverte(null)} />}
    </div>
  );
}

/** Fiche d'une opération du registre des pneus */
function fichePneu(l) {
  const d = l.date ? l.date.split("-").reverse().join("/") : "";
  return {
    titre: `Pneu — ${l.type || "opération"}`, sousTitre: [d, l.heure, l.immat ? enginId(l.immat) : "Stock"].filter(Boolean).join(" · "),
    rubrique: "OPÉRATION PNEU", nomFichier: `pneu-${l.date || ""}-${l.seriePose || l.serieRetire || ""}`,
    sections: [
      { titre: "Opération", lignes: [["Opération", l.type], ["Date", `${d} ${l.heure || ""}`.trim()], ["Engin", l.immat ? enginId(l.immat) : "Stock"],
        ["Position", l.position ? `${l.position}${l.positionDest ? ` → ${l.positionDest}` : ""}` : ""], ["Kilométrage", l.km != null ? fmtNum(l.km) : ""], ["Site", l.site], ["N° de bon", l.bon]] },
      { titre: "Pneus", lignes: [["Pneu posé / concerné", l.seriePose ? `${l.seriePose}${l.etatPose ? ` (${l.etatPose})` : ""}` : ""], ["Pneu retiré", l.serieRetire],
        ["Motif", l.motif], ["Sculpture du retiré", l.sculptRetire], ["Destination", l.destination]] },
      { titre: "Intervenants", lignes: [["Pneumaticien", l.pneumaticien ? l.pneumaticien.split(" (")[0] : ""], ["Chauffeur", l.chauffeur], ["Superviseur", l.superviseur ? l.superviseur.split(" (")[0] : ""], ["Origine", l.origine]] },
      { titre: "Observations", liste: l.obs ? [l.obs] : [] },
    ],
    photos: l.photoURL ? [{ url: l.photoURL, libelle: "Photo" }] : [],
  };
}

/** Feuille d'action (monte du bas) : un formulaire par type d'opération */
function PneuSheet({ sheet, pneus, entries, journalPneus, me, chauffeurs = [], encadrement = [], onCommit, onClose }) {
  const { kind } = sheet;
  const surCamion = ["changer", "poser", "reparer", "retirer", "permuter"].includes(kind);
  const last = surCamion ? kmConnu(entries, journalPneus, sheet.immat) : null;
  const t = sheet.tire;
  const [f, setF] = useState({
    date: todayISO(), heure: nowHHMM(), km: last ? String(last.value) : "", site: "",
    pneumaticien: estEncadre(me) ? "" : /neumaticien/i.test(me) ? me : MAINTENANCIERS.includes(me) ? me : "", superviseur: "", bon: "", obs: "", chauffeur: "",
    motif: kind === "permuter" ? "PERMUTATION PREVENTIVE" : "", sculptRetire: "", destination: "",
    mode: "place", poseSource: sheet.serieVue ? "nouveau" : "stock", poseSerial: sheet.serieVue || "",
    etat: t?.etat || "NEUF", dimension: t?.dimension || "", marque: t?.marque || "",
    sculpture: t?.sculpture != null ? String(t.sculpture) : "",
    serial: t?.serial || "", dateEntree: t?.dateEntree || todayISO(), lieu: t?.lieu || "", note: t?.note || "",
  });
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState(null);
  const avecPhoto = !["permuter", "mouvement"].includes(kind);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const num = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));

  const stockDispo = Object.values(pneus).filter((p) => p.location === "STOCK")
    .sort((a, b) => String(a.serial).localeCompare(String(b.serial)));
  const dimensions = [...new Set(["12.00R20", ...Object.values(pneus).map((p) => p.dimension).filter(Boolean)])];
  const marques = [...new Set(Object.values(pneus).map((p) => p.marque).filter(Boolean))];
  const kmBas = surCamion && last && toNum(f.km) != null && toNum(f.km) < last.value;

  const titre = {
    changer: `Changer le pneu ${sheet.position}`, poser: `Poser un pneu en ${sheet.position}`,
    reparer: `Réparer ${sheet.position}`, retirer: `Retirer ${sheet.position}`,
    permuter: `Permuter ${sheet.a} ↔ ${sheet.b}`, modifier: `Modifier ${t?.serial}`,
    entree: "Entrée en stock", mouvement: `${t?.serial} → ${PNEU_LIEU_LABEL[sheet.vers]}`,
  }[kind];

  const submit = async () => {
    const ctx = {
      date: f.date, heure: f.heure, site: f.site, immat: sheet.immat || "", km: toNum(f.km),
      pneumaticien: f.pneumaticien, superviseur: f.superviseur, bon: f.bon.trim(), obs: f.obs.trim(), saisiPar: me, chauffeur: f.chauffeur.trim(),
    };
    let op;
    try {
      if (surCamion && ctx.km == null) throw new Error("Le kilométrage est obligatoire.");
      // Formation du 19/10/2026 (point 12) : chaque intervention est liée au maintenancier et attribuée au chauffeur (dossier RH)
      if (surCamion && !ctx.pneumaticien) throw new Error("Indiquez le maintenancier (pneumaticien) qui fait l'intervention.");
      if (surCamion && !ctx.chauffeur) throw new Error("Indiquez le chauffeur concerné (il figure dans son dossier RH).");
      const pose = f.poseSource === "stock"
        ? { serial: f.poseSerial }
        : { serial: f.poseSerial, etat: f.etat, dimension: f.dimension.trim(), marque: f.marque, sculpture: num(f.sculpture) };
      const retireInfo = { motif: f.motif, sculpture: num(f.sculptRetire), destination: f.destination };
      const montes = {};
      Object.values(pneus).forEach((p) => {
        if (p.location === "CAMION" && enginId(p.immat) === enginId(sheet.immat)) montes[p.position] = p;
      });
      if (kind === "changer") op = opChanger(pneus, ctx, sheet.position, t, retireInfo, pose);
      else if (kind === "poser") op = opChanger(pneus, ctx, sheet.position, null, {}, pose);
      else if (kind === "reparer") op = opReparer(ctx, sheet.position, t, f.mode, f.motif);
      else if (kind === "retirer") op = opRetirer(ctx, sheet.position, t, retireInfo);
      else if (kind === "permuter") op = opPermuter(ctx, sheet.a, sheet.b, montes[sheet.a], montes[sheet.b], f.motif);
      else if (kind === "modifier") op = opModifier(pneus, ctx, t, {
        serial: f.serial, etat: f.etat, dimension: f.dimension.trim(), marque: f.marque,
        sculpture: num(f.sculpture), dateEntree: f.dateEntree, lieu: f.lieu.trim(), note: f.note.trim(),
      });
      else if (kind === "entree") op = opEntreeStock(pneus, ctx, {
        serial: f.serial, etat: f.etat, dimension: f.dimension.trim(), marque: f.marque,
        sculpture: num(f.sculpture), dateEntree: f.dateEntree, lieu: f.lieu.trim(), note: f.note.trim(),
      });
      else if (kind === "mouvement") op = opMouvementStock(ctx, t, sheet.vers);
    } catch (e) {
      avertir(e.message);
      return;
    }
    // Pneu auquel rattacher la photo : le pneu retiré lors d'un changement (avarie), sinon le pneu concerné
    const cible = kind === "changer" ? t?.serial : op.set?.[0]?.serial;
    setSaving(true);
    const ok = await onCommit(op, photo && cible ? { file: photo, serial: cible } : null);
    setSaving(false);
    if (ok) {
      sheet.onDone?.();
      onClose();
    }
  };

  const fieldCls = "w-full px-3 py-2.5 rounded-lg border-2 border-slate-200 bg-white font-medium text-sm";
  const Lbl = ({ children }) => <div className="text-[11px] font-bold text-slate-500 mb-1">{children}</div>;
  const PersonSelect = ({ k, label }) => (
    <div>
      <Lbl>{label}</Lbl>
      <Select value={f[k]} onChange={(e) => set(k, e.target.value)} className={fieldCls}>
        <option value="">—</option>
        {(k === "pneumaticien" ? groupesSansEncadrement() : MAINTENANCIERS_GROUPES).map((g) => (
          <optgroup key={g.categorie} label={g.categorie}>
            {g.membres.map((m) => <option key={m} value={m}>{m.split(" (")[0]}</option>)}
          </optgroup>
        ))}
      </Select>
      {k === "pneumaticien" && <BoutonNouveauPrestataire className="mt-1.5" onAjoute={(nom) => set(k, nom)} />}
    </div>
  );
  const TireFields = ({ withSerial }) => (
    <div className="space-y-2">
      {withSerial && (
        <div>
          <Lbl>N° de série / DOT *</Lbl>
          <input type="text" value={f.serial} onChange={(e) => set("serial", e.target.value.toUpperCase())}
            className={`${fieldCls} font-mono`} placeholder="Ex : DOT2526-201" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Lbl>État</Lbl>
          <Select value={f.etat} onChange={(e) => set("etat", e.target.value)} className={fieldCls}>
            {PNEU_ETATS.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </div>
        <div>
          <Lbl>Sculpture (mm)</Lbl>
          <input type="text" inputMode="decimal" value={f.sculpture} onChange={(e) => set("sculpture", e.target.value)} className={fieldCls} />
        </div>
        <div>
          <Lbl>Dimension</Lbl>
          <input type="text" list="ls-pneu-dim" value={f.dimension} onChange={(e) => set("dimension", e.target.value)} className={fieldCls} placeholder="12.00R20" />
        </div>
        <div>
          <Lbl>Marque</Lbl>
          <input type="text" list="ls-pneu-marques" value={f.marque} onChange={(e) => set("marque", e.target.value.toUpperCase())} className={fieldCls} />
        </div>
      </div>
      <datalist id="ls-pneu-dim">{dimensions.map((d) => <option key={d} value={d} />)}</datalist>
      <datalist id="ls-pneu-marques">{marques.map((d) => <option key={d} value={d} />)}</datalist>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-end sm:items-center justify-center" role="dialog"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="bg-white w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <EnTeteFenetre collant titre={titre} Icone={CircleDot} teinte={TEINTES_ETAPES.bleu} onClose={onClose} />

        <div className="p-4 space-y-4">
          {surCamion && <div className="text-xs text-slate-500">Engin : <b className="font-mono text-slate-800">{enginId(sheet.immat)}</b></div>}

          {/* Pneu retiré */}
          {(kind === "changer" || kind === "retirer") && (
            <div className="rounded-2xl border border-red-200 border-l-[5px] border-l-red-500 bg-red-50 p-3 space-y-2">
              <div className="text-xs font-black text-red-800">Pneu retiré : <span className="font-mono">{t.serial}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Lbl>Motif</Lbl>
                  <Select value={f.motif} onChange={(e) => set("motif", e.target.value)} className={fieldCls}>
                    <option value="">—</option>{PNEU_MOTIFS.map((m) => <option key={m}>{m}</option>)}
                  </Select>
                </div>
                <div>
                  <Lbl>Sculpture (mm)</Lbl>
                  <input type="text" inputMode="decimal" value={f.sculptRetire} onChange={(e) => set("sculptRetire", e.target.value)} className={fieldCls} />
                </div>
              </div>
              <div>
                <Lbl>Destination *</Lbl>
                <div className="grid grid-cols-3 gap-1.5">
                  {PNEU_DESTINATIONS.map((d) => (
                    <button key={d} type="button" onClick={() => set("destination", d)}
                      className={`py-2 rounded-full text-[11px] font-bold border-2 ${f.destination === d ? "bg-gradient-to-r from-red-600 to-red-500 text-white border-red-700" : "bg-white text-slate-600 border-slate-200"}`}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Pneu posé */}
          {(kind === "changer" || kind === "poser") && (
            <div className="rounded-2xl border border-emerald-200 border-l-[5px] border-l-emerald-500 bg-emerald-50 p-3 space-y-2">
              <div className="text-xs font-black text-emerald-800">Pneu posé</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[["stock", `Du stock (${stockDispo.length})`], ["nouveau", "Nouveau n°"]].map(([id, label]) => (
                  <button key={id} type="button" onClick={() => set("poseSource", id)}
                    className={`py-2 rounded-full text-xs font-bold border-2 ${f.poseSource === id ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white border-emerald-700" : "bg-white text-slate-600 border-slate-200"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {f.poseSource === "stock" ? (
                <Select value={f.poseSerial} onChange={(e) => set("poseSerial", e.target.value)} className={`${fieldCls} font-mono`}>
                  <option value="">— Choisir un pneu en stock —</option>
                  {stockDispo.map((p) => (
                    <option key={p.serial} value={p.serial}>
                      {p.serial} · {p.etat} · {p.dimension || "?"}{p.sculpture != null ? ` · ${p.sculpture} mm` : ""}{p.lieu ? ` · ${p.lieu}` : ""}
                    </option>
                  ))}
                </Select>
              ) : (
                <>
                  <div>
                    <Lbl>N° de série / DOT *</Lbl>
                    <input type="text" value={f.poseSerial} onChange={(e) => set("poseSerial", e.target.value.toUpperCase())}
                      className={`${fieldCls} font-mono`} placeholder="Ex : DOT2526-201" />
                  </div>
                  {TireFields({ withSerial: false })}
                </>
              )}
            </div>
          )}

          {kind === "reparer" && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                {[["place", "Réparé sur place"], ["envoye", "Envoyé en réparation"]].map(([id, label]) => (
                  <button key={id} type="button" onClick={() => set("mode", id)}
                    className={`py-2.5 rounded-full text-xs font-bold border-2 ${f.mode === id ? "bg-gradient-to-r from-purple-700 to-purple-500 text-white border-purple-700" : "bg-white text-slate-600 border-slate-200"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                {f.mode === "place" ? "Le pneu reste monté, son état passe à REPARE." : "La position est libérée, le pneu part en réparation (onglet Stock pneus)."}
              </p>
              <div>
                <Lbl>Motif</Lbl>
                <Select value={f.motif} onChange={(e) => set("motif", e.target.value)} className={fieldCls}>
                  <option value="">—</option>{PNEU_MOTIFS.map((m) => <option key={m}>{m}</option>)}
                </Select>
              </div>
            </div>
          )}

          {kind === "permuter" && (() => {
            const montes = {};
            Object.values(pneus).forEach((p) => {
              if (p.location === "CAMION" && enginId(p.immat) === enginId(sheet.immat)) montes[p.position] = p;
            });
            return (
              <div className="space-y-2">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
                  <div><b>{sheet.a}</b> : <span className="font-mono">{montes[sheet.a]?.serial || "vide"}</span> → {sheet.b}</div>
                  <div><b>{sheet.b}</b> : <span className="font-mono">{montes[sheet.b]?.serial || "vide"}</span> → {sheet.a}</div>
                </div>
                <div>
                  <Lbl>Motif</Lbl>
                  <Select value={f.motif} onChange={(e) => set("motif", e.target.value)} className={fieldCls}>
                    {PNEU_MOTIFS.map((m) => <option key={m}>{m}</option>)}
                  </Select>
                </div>
              </div>
            );
          })()}

          {(kind === "modifier" || kind === "entree") && (
            <div className="space-y-2">
              {TireFields({ withSerial: true })}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Lbl>Date d'entrée</Lbl>
                  <input type="date" value={f.dateEntree} onChange={(e) => set("dateEntree", e.target.value)} className={fieldCls} />
                </div>
                <div>
                  <Lbl>Lieu de stockage</Lbl>
                  <input type="text" list="ls-pneu-lieux" value={f.lieu} onChange={(e) => set("lieu", e.target.value)} className={fieldCls} />
                  <datalist id="ls-pneu-lieux">{SITES.map((s) => <option key={s} value={s} />)}</datalist>
                </div>
              </div>
              <div>
                <Lbl>Note</Lbl>
                <input type="text" value={f.note} onChange={(e) => set("note", e.target.value)} className={fieldCls} />
              </div>
            </div>
          )}

          {kind === "mouvement" && (
            <p className="text-sm text-slate-700">
              Le pneu <b className="font-mono">{t.serial}</b> passe de « {PNEU_LIEU_LABEL[t.location]} » à « {PNEU_LIEU_LABEL[sheet.vers]} ».
              {sheet.vers === "STOCK" && t.location === "REPARATION" ? " Son état passera à REPARE." : ""}
              {sheet.vers === "STOCK" && t.location === "RECHAPAGE" ? " Son état passera à RECHAPE." : ""}
            </p>
          )}

          {avecPhoto && (
            <label className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-3 cursor-pointer">
              <Camera className="w-5 h-5 text-slate-500 shrink-0" />
              <span className="flex-1 text-sm text-slate-700">
                {photo ? <b>Photo prête : {photo.name || "image"}</b>
                  : kind === "changer" ? "Photo de l'avarie du pneu retiré (optionnel)"
                  : "Photo du pneu / du DOT / de l'avarie (optionnel)"}
              </span>
              {photo && (
                <button type="button" onClick={(e) => { e.preventDefault(); setPhoto(null); }} className="text-xs font-bold text-red-600">Retirer</button>
              )}
              <input type="file" accept="image/*" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(f); e.target.value = ""; }} />
            </label>
          )}

          {/* Contexte de l'opération */}
          <div className="rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Lbl>Date</Lbl>
                <input type="date" value={f.date} max={todayISO()} onChange={(e) => set("date", e.target.value)} className={fieldCls} />
              </div>
              <div>
                <Lbl>Heure</Lbl>
                <input type="time" value={f.heure} onChange={(e) => set("heure", e.target.value)} className={fieldCls} />
              </div>
              {surCamion && (
                <div>
                  <Lbl>Km compteur *</Lbl>
                  <input type="text" inputMode="numeric" value={toNum(f.km) != null ? fmtNum(toNum(f.km)) : ""}
                    onChange={(e) => set("km", e.target.value.replace(/\D/g, ""))}
                    className={`${fieldCls} ${kmBas ? "!border-amber-400" : toNum(f.km) == null ? "!border-red-300" : ""}`} />
                  {last && <div className={`text-[10px] mt-0.5 ${kmBas ? "text-amber-700 font-bold" : "text-slate-500"}`}>
                    {kmBas ? "⚠ inférieur au " : ""}dernier : {fmtNum(last.value)} km</div>}
                </div>
              )}
              <div className={surCamion ? "" : "col-span-2"}>
                <Lbl>Site</Lbl>
                <Select value={f.site} onChange={(e) => set("site", e.target.value)} className={fieldCls}>
                  <option value="">—</option>{SITES.map((s) => <option key={s}>{s}</option>)}
                </Select>
              </div>
              <PersonSelect k="pneumaticien" label={surCamion ? "Maintenancier / pneumaticien *" : "Pneumaticien"} />
              {surCamion && (
                <div>
                  <Lbl>Chauffeur concerné *</Lbl>
                  <ChoixChauffeur value={f.chauffeur} onChange={(v) => set("chauffeur", v)} chauffeurs={chauffeurs} engin={sheet.immat} encadrement={encadrement} className={`${fieldCls} ${!f.chauffeur ? "!border-red-300" : ""}`} />
                </div>
              )}
              <PersonSelect k="superviseur" label="Superviseur" />
              <div>
                <Lbl>N° bon / facture</Lbl>
                <input type="text" value={f.bon} onChange={(e) => set("bon", e.target.value)} className={fieldCls} />
              </div>
              <div>
                <Lbl>Observations</Lbl>
                <input type="text" value={f.obs} onChange={(e) => set("obs", e.target.value)} className={fieldCls} />
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 p-4 border-t border-slate-100 flex gap-2 bg-slate-50">
          <button onClick={onClose} className="flex-1 py-3 rounded-full bg-white border border-slate-200 shadow-sm font-bold text-slate-700">Annuler</button>
          <button onClick={submit} disabled={saving}
            className="flex-[2] py-3 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {kind === "permuter" ? "Confirmer la permutation" : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =====================================================================
// FICHES ENGINS — identité et échéances administratives
// Valeurs de départ : src/data/fiches-engins-initial.json (fiche parc du 05/10/2026).
// Une entrée « document_admin » plus récente (avec photo du justificatif)
// remplace la valeur de départ : l'historique et la preuve restent dans `entries`.
// =====================================================================
const DOC_ADMIN_TYPES = [
  { id: "vt", label: "Visite technique", champ: "vt_expiration" },
  { id: "assurance", label: "Assurance", champ: "assurance_echeance" },
  { id: "carte_transport", label: "Carte de transport", champ: "carte_transport_echeance" },
];
// Papiers sans échéance (12/12/2026, module Flotte) : enregistrés avec leur photo, sans date d'expiration
const DOC_SANS_ECHEANCE = [{ id: "carte_grise", label: "Carte grise" }];
const DOCS_SAISIE = [...DOC_ADMIN_TYPES, ...DOC_SANS_ECHEANCE];
const ECHEANCE_ALERTE_JOURS = 30;
const FAMILLES_TRANSPORT = ["SEMI-REMORQUES", "BENNES", "CITERNES", "PLATEAUX", "PORTE-CHAR", "TRACTEURS"];

/** Le document concerne-t-il cet engin ? (pas de VT pour un engin de chantier, carte de transport : camions) */
const docApplicable = (engin, docId) => {
  if (!engin) return false;
  if (docId === "vt") return engin.famille !== "CHANTIER";
  if (docId === "carte_transport") return FAMILLES_TRANSPORT.includes(engin.famille);
  return true;
};

const statutEcheance = (date) => {
  if (!date) return "absente";
  const jours = Math.floor((new Date(date).getTime() - Date.now()) / 86400000);
  if (jours < 0) return "expiree";
  if (jours <= ECHEANCE_ALERTE_JOURS) return "bientot";
  return "ok";
};
const ECHEANCE_STYLE = {
  expiree: { c: "bg-red-100 text-red-700 border-red-300", t: "Expirée" },
  bientot: { c: "bg-amber-100 text-amber-800 border-amber-300", t: "Bientôt" },
  ok: { c: "bg-emerald-100 text-emerald-800 border-emerald-300", t: "Valide" },
  absente: { c: "bg-slate-100 text-slate-500 border-slate-300", t: "Non renseignée" },
};
const fmtJour = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

/** Échéances d'un engin : dernière saisie dans l'application, sinon valeur de la fiche parc */
function echeancesEngin(engin, entries) {
  const fiche = FICHES_ENGINS[engin.id] || {};
  return DOC_ADMIN_TYPES.filter((d) => docApplicable(engin, d.id)).map((d) => {
    const saisie = entries.find((e) => e.type === "document_admin" && e.doc_type === d.id
      && e.date_expiration && enginId(e.camion) === engin.id);
    const date = saisie ? saisie.date_expiration : fiche[d.champ] || null;
    return {
      ...d, date, statut: statutEcheance(date), saisie,
      source: saisie ? `Saisie du ${fmtDateShort(saisie.ts)} par ${(saisie.maintenancier || "").split(" (")[0]}` : date ? "Fiche parc du 05/10/2026" : null,
    };
  });
}

/** VIN partagés par plusieurs engins (erreur de saisie à corriger, cf. audit A4) */
const VIN_EN_DOUBLE = (() => {
  const m = {};
  Object.entries(FICHES_ENGINS).forEach(([id, f]) => { if (f.vin) (m[f.vin] ||= []).push(id); });
  return Object.fromEntries(Object.entries(m).filter(([, ids]) => ids.length > 1));
})();

function FichesView({ entries, pneus, onMaj }) {
  const [filtre, setFiltre] = useState("a_traiter");
  const [famille, setFamille] = useState("");
  const [search, setSearch] = useState("");
  const [ouvert, setOuvert] = useState(null);

  const lignes = useMemo(
    () => ENGINS.map((engin) => ({ engin, echeances: echeancesEngin(engin, entries) })),
    [entries]
  );

  const visibles = lignes.filter((l) => {
    if (famille && l.engin.famille !== famille) return false;
    if (filtre === "a_traiter" && !l.echeances.some((e) => e.statut !== "ok")) return false;
    const q = search.trim().toLowerCase();
    if (q && !contient(`${l.engin.id} ${l.engin.marque} ${(l.engin.alias || []).join(" ")} ${FICHES_ENGINS[l.engin.id]?.vin || ""}`, q)) return false;
    return true;
  });

  // Documents administratifs visibles seulement en ouvrant l'engin (Mme SOULAMA, 13/12/2026) : la liste ne montre que
  // l'engin et s'il y a quelque chose à traiter ; les dates et justificatifs sont dans la fiche de l'engin.
  return (
    <div className="p-4 space-y-4">
      <p className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50/60 px-3 py-2 text-xs text-ls-blue-900 flex items-center gap-2"><FileText className="w-4 h-4 shrink-0" />Touchez un engin pour voir ses documents (visite technique, assurance, carte de transport) et les mettre à jour.</p>
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["a_traiter", "À traiter"], ["tous", "Tous les engins"]].map(([id, label]) => (
          <button key={id} onClick={() => setFiltre(id)}
            className={`py-2 rounded-full font-bold text-xs transition ${filtre === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Select value={famille} onChange={(e) => setFamille(e.target.value)}
          className="px-2 py-2.5 rounded-lg border border-slate-200 bg-white text-sm">
          <option value="">Toutes familles</option>
          {FAMILLES.map((f) => <option key={f.id} value={f.id}>{familleLabel(f)}</option>)}
        </Select>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Immat., marque, VIN…"
            className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
        </div>
      </div>

      <div className="text-xs text-slate-500 font-mono ">
        {visibles.length} engin{visibles.length > 1 ? "s" : ""}
      </div>

      <div className="space-y-2">
        {visibles.map(({ engin, echeances }) => (
          <button key={engin.id} onClick={() => setOuvert(engin.id)}
            className="w-full text-left bg-white rounded-2xl p-3 border border-slate-200 shadow-sm hover:border-ls-blue-300 hover:shadow-md transition">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-black text-slate-900">{engin.id}</span>
              <span className="text-xs text-slate-500 truncate">{engin.marque}</span>
            </div>
            {(() => {
              const n = echeances.filter((e) => e.statut !== "ok").length;
              const exp = echeances.some((e) => e.statut === "expiree");
              return (
                <div className="flex items-center justify-between gap-2 mt-1.5">
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${!n ? "bg-emerald-50 text-emerald-800 border-emerald-200" : exp ? "bg-red-50 text-red-800 border-red-200" : "bg-amber-50 text-amber-900 border-amber-200"}`}>
                    {!n ? "Documents à jour" : `${n} document${n > 1 ? "s" : ""} à traiter`}
                  </span>
                  <span className="text-[11px] font-bold text-ls-blue-700">Voir les documents ›</span>
                </div>
              );
            })()}
          </button>
        ))}
      </div>

      {ouvert && (
        <FicheEnginModal engin={getEngin(ouvert)} entries={entries} pneus={pneus}
          onMaj={(docId) => { setOuvert(null); onMaj(ouvert, docId); }}
          onClose={() => setOuvert(null)} />
      )}
    </div>
  );
}

function FicheEnginModal({ engin, entries, pneus, onMaj, onClose }) {
  const fiche = FICHES_ENGINS[engin.id] || {};
  const echeances = echeancesEngin(engin, entries);
  const releve = engin.compteur ? lastCounter(entries, engin.id, engin.compteur === "h" ? "heures" : "km") : null;
  const nbPneus = Object.values(pneus).filter((t) => t.location === "CAMION" && enginId(t.immat) === engin.id).length;
  const ouvertes = entries.filter((e) => isOpen(e) && enginId(e.camion) === engin.id).length;
  const doublon = fiche.vin && VIN_EN_DOUBLE[fiche.vin]?.filter((id) => id !== engin.id);
  const historique = entries.filter((e) => e.type === "document_admin" && enginId(e.camion) === engin.id);

  const Ligne = ({ label, children }) => (
    <div className="flex justify-between gap-3 py-1.5 border-b border-slate-100 text-sm">
      <span className="text-slate-500 shrink-0">{label}</span>
      <span className="font-medium text-slate-900 text-right break-all">{children || "—"}</span>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-end sm:items-center justify-center" role="dialog">
      <div className="bg-white w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <div className="sticky top-0 z-10 bg-gradient-to-r from-ls-blue-700 to-ls-blue-600 text-white px-4 py-3 flex items-center gap-2 shadow-md rounded-t-3xl">
          <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><TruckIcon className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h3 className="font-chiffres font-black text-base leading-tight truncate">{engin.id}</h3>
            <p className="text-[11px] text-white/80 truncate">{engin.marque}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-black text-ls-blue-700">Échéances</div>
            {echeances.map((e) => (
              <div key={e.id} className={`rounded-2xl border p-3 shadow-sm ${ECHEANCE_STYLE[e.statut].c}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{e.label}</span>
                  <span className="text-xs font-black ">{ECHEANCE_STYLE[e.statut].t}</span>
                </div>
                <div className="text-lg font-black">{e.date ? fmtJour(e.date) : "—"}</div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-[11px] opacity-80">{e.source || "Aucune information"}</span>
                  <button onClick={() => onMaj(e.id)}
                    className="text-xs font-bold px-3 py-1.5 rounded-full bg-white/80 border border-current shrink-0">
                    Mettre à jour
                  </button>
                </div>
                {e.saisie?.photoURL && (
                  <a href={e.saisie.photoURL} target="_blank" rel="noreferrer" className="text-[11px] font-bold underline">Voir le justificatif</a>
                )}
              </div>
            ))}
          </div>

          <div>
            <div className="text-xs font-black text-ls-blue-700 mb-1">Identification</div>
            <Ligne label="Famille">{FAMILLES.find((f) => f.id === engin.famille)?.label}</Ligne>
            <Ligne label="Autres écritures">{(engin.alias || []).join(", ")}</Ligne>
            <Ligne label="VIN / châssis">
              {fiche.vin}
              {doublon?.length ? <span className="block text-xs font-bold text-red-600">⚠ même VIN que {doublon.join(", ")}</span> : null}
            </Ligne>
            <Ligne label="Attelage">{engin.attelage}</Ligne>
            <Ligne label="1ʳᵉ mise en circulation">{fiche.mise_circulation ? fmtJour(fiche.mise_circulation) : null}</Ligne>
            <Ligne label="Site (GMAO)">{fiche.site}</Ligne>
            <Ligne label="Criticité">{fiche.criticite}</Ligne>
            <Ligne label="Dashcam">{fiche.dashcam}</Ligne>
          </div>

          <div>
            <div className="text-xs font-black text-ls-blue-700 mb-1">Suivi</div>
            <Ligne label="Dernier relevé">
              {releve ? `${fmtNum(releve.value)} ${engin.compteur} (${fmtDateShort(releve.ts)})` : null}
            </Ligne>
            <Ligne label="Pneus montés">{nbPneus ? String(nbPneus) : null}</Ligne>
            <Ligne label="Tâches ouvertes">{String(ouvertes)}</Ligne>
          </div>

          {fiche.docs?.length > 0 && (
            <div>
              <div className="text-xs font-black text-ls-blue-700 mb-1">Documents sur le Drive</div>
              {fiche.docs.map((d, i) => (
                <a key={i} href={d.lien} target="_blank" rel="noreferrer"
                  className="block py-1.5 border-b border-slate-100 text-sm text-ls-blue-700 underline">
                  {d.type}
                </a>
              ))}
            </div>
          )}

          {historique.length > 0 && (
            <div>
              <div className="text-xs font-black text-ls-blue-700 mb-1">Historique des mises à jour</div>
              {historique.map((e) => (
                <div key={e.id} className="py-1.5 border-b border-slate-100 text-xs text-slate-700">
                  {DOCS_SAISIE.find((d) => d.id === e.doc_type)?.label} → {fmtJour(e.date_expiration)}
                  <span className="text-slate-400"> · saisi le {fmtDateShort(e.ts)} par {(e.maintenancier || "").split(" (")[0]}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// =====================================================================
// PARC — compteurs et vidanges par engin (relevé hebdomadaire)
// =====================================================================
const RELEVE_OK_JOURS = 7;      // relevé à jour
const RELEVE_RETARD_JOURS = 30; // au-delà : en retard

/** Pour chaque engin à compteur : dernier relevé, dernière vidange et statuts.
 *  Les relevés viennent des entrées (tous types) et des opérations pneus. */
function calculerSuiviParc(entries, journalPneus = []) {
  const m = {};
  for (const e of entries) {
    const eng = getEngin(e.camion);
    if (!eng || !eng.compteur) continue;
    const val = e[eng.compteur === "h" ? "heures" : "km"];
    const s = (m[eng.id] ||= { releve: null, vidange: null });
    if (val != null && (!s.releve || String(e.ts) > String(s.releve.ts))) s.releve = { value: Number(val), ts: e.ts };
    if (e.type === "vidange" && (!s.vidange || String(e.ts) > String(s.vidange.ts))) {
      s.vidange = { value: val != null ? Number(val) : null, ts: e.ts };
    }
  }
  for (const l of journalPneus) {
    const eng = getEngin(l.immat);
    if (!eng || eng.compteur !== "km" || l.km == null) continue;
    const s = (m[eng.id] ||= { releve: null, vidange: null });
    if (!s.releve || String(l.ts) > String(s.releve.ts)) s.releve = { value: Number(l.km), ts: l.ts };
  }
  const now = Date.now();
  return ENGINS.filter((e) => e.compteur).map((eng) => {
    const s = m[eng.id] || {};
    const age = s.releve ? Math.floor((now - new Date(s.releve.ts).getTime()) / 86400000) : null;
    const releveStatut = age == null ? "jamais" : age <= RELEVE_OK_JOURS ? "ok" : age <= RELEVE_RETARD_JOURS ? "bientot" : "retard";
    const intervalle = intervalleVidange(eng).intervalle;
    const depuis = s.vidange?.value != null && s.releve ? s.releve.value - s.vidange.value : null;
    const vidangeStatut = !s.vidange ? "inconnue"
      : depuis == null ? "inconnue"
      : depuis >= intervalle ? "depassee" : depuis >= intervalle * 0.9 ? "bientot" : "ok";
    return { eng, ...s, age, releveStatut, depuis, intervalle, vidangeStatut };
  });
}

function ParcView({ entries, journalPneus = [], onQuickReleve, onNewReleve }) {
  const [famille, setFamille] = useState("");
  const [filtre, setFiltre] = useState("tous");
  const [search, setSearch] = useState("");

  const lignes = useMemo(() => calculerSuiviParc(entries, journalPneus), [entries, journalPneus]);

  const visibles = lignes.filter((l) => {
    if (famille && l.eng.famille !== famille) return false;
    if (filtre === "a_relever" && l.releveStatut === "ok") return false;
    if (filtre === "vidange" && l.vidangeStatut !== "depassee" && l.vidangeStatut !== "bientot") return false;
    const q = search.trim().toLowerCase();
    if (q && !contient(`${l.eng.id} ${l.eng.marque} ${(l.eng.alias || []).join(" ")}`, q)) return false;
    return true;
  });

  const nbOk = lignes.filter((l) => l.releveStatut === "ok").length;
  const nbRetard = lignes.filter((l) => l.releveStatut === "retard" || l.releveStatut === "jamais").length;
  const nbVidange = lignes.filter((l) => l.vidangeStatut === "depassee").length;

  const badge = {
    ok: "bg-emerald-100 text-emerald-800",
    bientot: "bg-amber-100 text-amber-800",
    retard: "bg-red-100 text-red-700",
    jamais: "bg-red-100 text-red-700",
  };

  return (
    <div className="p-4 space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => setFiltre("tous")} className="bg-gradient-to-r from-emerald-600 to-emerald-500 rounded-xl p-3 text-white text-left">
          <div className="text-2xl font-black font-chiffres tabular-nums">{nbOk}<span className="text-sm opacity-80">/{lignes.length}</span></div>
          <div className="text-[11px] opacity-90 mt-1">Relevés &lt; {RELEVE_OK_JOURS} j</div>
        </button>
        <button onClick={() => setFiltre("a_relever")} className={`rounded-xl p-3 text-white text-left ${nbRetard ? "bg-gradient-to-r from-red-600 to-red-500" : "bg-slate-400"}`}>
          <div className="text-2xl font-black font-chiffres tabular-nums">{nbRetard}</div>
          <div className="text-[11px] opacity-90 mt-1">Sans relevé &gt; {RELEVE_RETARD_JOURS} j</div>
        </button>
        <button onClick={() => setFiltre("vidange")} className={`rounded-xl p-3 text-white text-left ${nbVidange ? "bg-gradient-to-r from-amber-500 to-amber-400" : "bg-slate-400"}`}>
          <div className="text-2xl font-black font-chiffres tabular-nums">{nbVidange}</div>
          <div className="text-[11px] opacity-90 mt-1">Vidanges dépassées</div>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["tous", "Tous"], ["a_relever", "À relever"], ["vidange", "Vidange à faire"]].map(([id, label]) => (
          <button key={id} onClick={() => setFiltre(id)}
            className={`py-2 rounded-full font-bold text-xs transition ${filtre === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Select value={famille} onChange={(e) => setFamille(e.target.value)}
          className="px-2 py-2.5 rounded-lg border border-slate-200 bg-white text-sm">
          <option value="">Toutes familles</option>
          {FAMILLES.filter((f) => f.id !== "ATTELAGES").map((f) => <option key={f.id} value={f.id}>{familleLabel(f)}</option>)}
        </Select>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Immat., marque…"
            className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
        </div>
      </div>

      <div className="text-xs text-slate-500 font-mono ">
        {visibles.length} engin{visibles.length > 1 ? "s" : ""}
      </div>

      <div className="space-y-2">
        {visibles.map((l) => (
          <ParcCard key={l.eng.id} ligne={l} badge={badge}
            onQuickReleve={onQuickReleve} onNewReleve={onNewReleve} />
        ))}
      </div>

      <p className="text-xs text-slate-500 italic text-center pt-2">
        💡 Relevé conseillé chaque semaine. Intervalle de vidange : celui du plan de maintenance de chaque engin
        (bennes {fmtNum(INTERVALLE_VIDANGE.km)} km, Renault, Volvo et DAF 15 000 km, Mercedes 20 000 km, pick-up 5 000 km, motos 2 000 km, engins {INTERVALLE_VIDANGE.h} h).
      </p>
    </div>
  );
}

function ParcCard({ ligne: l, badge, onQuickReleve, onNewReleve }) {
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const unit = l.eng.compteur;

  const save = async () => {
    const n = toNum(val);
    if (n == null || saving) return;
    if (l.releve && n < l.releve.value
      && !(await confirmer(`${fmtNum(n)} ${unit} est inférieur au dernier relevé (${fmtNum(l.releve.value)} ${unit}). Enregistrer quand même ?`, { titre: "Relevé inférieur au précédent", ok: "Enregistrer quand même" }))) return;
    setSaving(true);
    const ok = await onQuickReleve(l.eng, n);
    setSaving(false);
    if (ok) setVal("");
  };

  const vid = {
    ok: { c: "text-emerald-700", t: "Vidange OK" },
    bientot: { c: "text-amber-700 font-bold", t: "Vidange bientôt" },
    depassee: { c: "text-red-700 font-bold", t: "Vidange dépassée" },
    inconnue: { c: "text-slate-500", t: "Vidange : aucune donnée exploitable" },
  }[l.vidangeStatut];

  return (
    <div className="bg-white rounded-xl p-3 border-2 border-slate-200">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="font-mono font-black text-slate-900">
            {l.eng.id}{l.eng.aImmatriculer && <span className="font-sans text-[11px] font-bold text-amber-700"> (immat. à compléter)</span>}
          </div>
          <div className="text-xs text-slate-500 truncate">{l.eng.marque}</div>
        </div>
        <span className={`shrink-0 text-[11px] font-bold px-2 py-1 rounded-full ${badge[l.releveStatut]}`}>
          {l.releveStatut === "jamais" ? "Jamais relevé" : l.age === 0 ? "Relevé aujourd'hui" : `Relevé il y a ${l.age} j`}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
        <div>
          <div className="text-slate-400 font-bold text-[10px]">Compteur</div>
          <div className="font-black text-slate-900 text-sm">
            {l.releve ? `${fmtNum(l.releve.value)} ${unit}` : "—"}
          </div>
          {l.releve && <div className="text-slate-500">{fmtDateShort(l.releve.ts)}</div>}
        </div>
        <div>
          <div className="text-slate-400 font-bold text-[10px]">Dernière vidange</div>
          {l.vidange ? (
            <>
              <div className="font-bold text-slate-900">
                {fmtDateShort(l.vidange.ts)}{l.vidange.value != null ? ` · ${fmtNum(l.vidange.value)} ${unit}` : ""}
              </div>
              <div className={vid.c}>
                {vid.t}{l.depuis != null ? ` · ${fmtNum(l.depuis)} / ${fmtNum(l.intervalle)} ${unit}` : ""}
              </div>
            </>
          ) : <div className="text-slate-500">Aucune enregistrée</div>}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
        <div className="relative flex-1">
          <input type="text" inputMode="numeric"
            value={toNum(val) != null ? fmtNum(toNum(val)) : ""}
            onChange={(e) => setVal(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            placeholder={l.releve ? `Nouveau relevé (> ${fmtNum(l.releve.value)})` : "Nouveau relevé"}
            className="w-full px-3 py-2.5 rounded-lg border-2 border-slate-200 bg-white font-bold pr-9" />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-mono pointer-events-none">{unit}</span>
        </div>
        <button onClick={save} disabled={toNum(val) == null || saving}
          className="px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-300 text-white font-bold text-sm flex items-center gap-1">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} OK
        </button>
        <button onClick={() => onNewReleve(l.eng.id)} title="Relevé avec photo"
          className="px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600">
          <Camera className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// =====================================================================
// ALERTES — calculées à partir des données (aucun serveur nécessaire)
// niveau : "rouge" (à traiter) ou "orange" (à surveiller)
// action : { view, parcTab } pour ouvrir l'écran concerné
// =====================================================================
const TACHE_LONGUE_JOURS = 7;     // tâche ouverte depuis plus longtemps : immobilisation à suivre
const PANNE_RECENTE_HEURES = 48;  // pannes récentes mises en avant

function calculerAlertes({ entries, stock, pneus, journalPneus, isAdmin }) {
  const a = [];
  const now = Date.now();
  const heures = (ts) => (now - new Date(ts).getTime()) / 3600000;
  const engin = (c) => enginId(c) || "engin non précisé";

  // Pannes récentes et tâches ouvertes depuis longtemps
  entries.filter(isOpen).forEach((e) => {
    const h = heures(e.ts);
    const label = EVENT_TYPES.find((t) => t.id === e.type)?.label || e.type;
    if (e.type === "panne" && h <= PANNE_RECENTE_HEURES) {
      a.push({ id: `panne-${e.id}`, niveau: "rouge", groupe: "Pannes", ts: e.ts,
        titre: `Panne : ${engin(e.camion)}`, detail: [e.site, e.description].filter(Boolean).join(" — "),
        action: { view: "open", panne: e.id } });
    } else if (h > TACHE_LONGUE_JOURS * 24) {
      a.push({ id: `longue-${e.id}`, niveau: "orange", groupe: "Immobilisations", ts: e.ts,
        titre: `${label} ouverte depuis ${fmtDuration(now - new Date(e.ts).getTime())} : ${engin(e.camion)}`,
        detail: e.description || "", action: { view: "open", panne: e.id } });
    }
  });

  // Validations (responsables)
  if (isAdmin) {
    const sorties = entries.filter(isPendingValidation).length;
    const achats = entries.filter(isAchatEnAttente);
    if (sorties) a.push({ id: "valid-sorties", niveau: "orange", groupe: "Validations",
      titre: `${sorties} sortie${sorties > 1 ? "s" : ""} de pièces à valider`, action: { view: "control" } });
    if (achats.length) a.push({ id: "valid-achats", niveau: "orange", groupe: "Validations",
      titre: `${achats.length} achat${achats.length > 1 ? "s" : ""} à valider`,
      detail: fmtFCFA(achats.reduce((s, e) => s + (Number(e.montant) || 0), 0)), action: { view: "control" } });
  }
  const sansJustif = entries.filter((e) => isAchatEnAttente(e) && !e.photoURL && !e.photoPending).length;
  if (sansJustif) a.push({ id: "justif", niveau: "orange", groupe: "Validations",
    titre: `${sansJustif} achat${sansJustif > 1 ? "s" : ""} sans justificatif (facture / reçu)`, action: { view: "history" } });

  // Échéances administratives
  ENGINS.forEach((eng) => {
    echeancesEngin(eng, entries).forEach((ech) => {
      if (ech.statut === "expiree" || ech.statut === "bientot") {
        a.push({ id: `ech-${eng.id}-${ech.id}`, niveau: ech.statut === "expiree" ? "rouge" : "orange", groupe: "Administratif (papiers)",
          titre: `${ech.label} ${ech.statut === "expiree" ? "expirée" : "bientôt expirée"} : ${eng.id}`,
          detail: `Échéance ${fmtJour(ech.date)}`, action: { view: "parc", parcTab: "fiches" } });
      }
    });
  });

  // Vidanges et relevés de compteur
  const suivi = calculerSuiviParc(entries, journalPneus);
  suivi.forEach((l) => {
    if (l.vidangeStatut === "depassee" || l.vidangeStatut === "bientot") {
      a.push({ id: `vid-${l.eng.id}`, niveau: l.vidangeStatut === "depassee" ? "rouge" : "orange", groupe: "Vidanges",
        titre: `Vidange ${l.vidangeStatut === "depassee" ? "dépassée" : "bientôt"} : ${l.eng.id}`,
        detail: `${fmtNum(l.depuis)} / ${fmtNum(l.intervalle)} ${l.eng.compteur} depuis la dernière vidange`,
        action: { view: "parc", parcTab: "compteurs" } });
    }
  });
  const sansReleve = suivi.filter((l) => l.releveStatut === "retard" || l.releveStatut === "jamais").length;
  if (sansReleve) a.push({ id: "releves", niveau: "orange", groupe: "Compteurs",
    titre: `${sansReleve} engin${sansReleve > 1 ? "s" : ""} sans relevé de compteur depuis plus de ${RELEVE_RETARD_JOURS} jours`,
    action: { view: "parc", parcTab: "compteurs" } });

  // Pneus usés
  Object.values(pneus).forEach((t) => {
    if (t.location === "CAMION" && t.sculpture != null && t.sculpture < PNEU_SCULPTURE_ALERTE) {
      a.push({ id: `pneu-${t.serial}`, niveau: "rouge", groupe: "Pneus",
        titre: `Pneu usé (${t.sculpture} mm) : ${enginId(t.immat)} ${t.position}`, detail: t.serial,
        action: { view: "parc", parcTab: "pneus" } });
    }
  });

  // Ruptures de stock
  const ruptures = stock.filter((it) => it.destination !== "Camion" && (Number(it.quantity) || 0) <= 0).length;
  if (ruptures) a.push({ id: "ruptures", niveau: "orange", groupe: "Stock",
    titre: `${ruptures} article${ruptures > 1 ? "s" : ""} en rupture de stock`, action: { view: "stock" } });

  const ordre = { rouge: 0, orange: 1 };
  return a.sort((x, y) => ordre[x.niveau] - ordre[y.niveau] || String(y.ts || "").localeCompare(String(x.ts || "")));
}

const ALERTE_GROUPES = ["Pannes", "Validations", "Vidanges", "Pneus", "Immobilisations", "Compteurs", "Stock", "Administratif (papiers)"];
// Icône et teinte de chaque groupe d'alertes (présentation seule, v305)
const ALERTE_ICONES = {
  Pannes: [AlertTriangle, "bg-red-100 text-red-700"], Validations: [CheckCircle2, "bg-emerald-100 text-emerald-700"], "Administratif (papiers)": [CalendarClock, "bg-sky-100 text-sky-800"],
  Vidanges: [Wrench, "bg-teal-100 text-teal-700"], Pneus: [CircleDot, "bg-slate-200 text-slate-700"], Immobilisations: [Hourglass, "bg-amber-100 text-amber-700"],
  Compteurs: [Gauge, "bg-sky-100 text-sky-700"], Stock: [Package, "bg-ls-orange-100 text-ls-orange-700"],
};

function AlertesView({ alertes, onAction, notifStatut, onActiverNotif, pushActif, pushDispo, onActiverPush, onDesactiverPush }) {
  const [groupe, setGroupe] = useState("");
  const rouges = alertes.filter((x) => x.niveau === "rouge").length;
  const visibles = groupe ? alertes.filter((x) => x.groupe === groupe) : alertes;
  const parGroupe = (g) => alertes.filter((x) => x.groupe === g).length;
  const dtAl = useDetail();
  const voirAlertes = (titre, liste) => dtAl.ouvrir({ titre, vide: "Aucune alerte.", lignes: liste.map((x) => ({ cle: x.id, titre: x.titre, sous: x.detail, groupe: x.groupe, alerte: x.niveau === "rouge", onClick: () => onAction(x.action) })) });

  return (
    <div className="p-4 space-y-4 max-w-3xl mx-auto">
      <EnTetePage Icone={Bell} titre="Alertes" sousTitre="Pannes, validations, échéances et stock à surveiller" />

      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="À traiter" valeur={rouges} sous="urgent" alerte={rouges > 0} onClick={() => voirAlertes("Alertes à traiter", alertes.filter((x) => x.niveau === "rouge"))} />
          <ChiffreBandeau libelle="À surveiller" valeur={alertes.length - rouges} accent={alertes.length - rouges > 0} onClick={() => voirAlertes("Alertes à surveiller", alertes.filter((x) => x.niveau !== "rouge"))} />
          <ChiffreBandeau libelle="Total" valeur={alertes.length} sous={`${ALERTE_GROUPES.filter(parGroupe).length} groupe(s)`} onClick={() => voirAlertes("Toutes les alertes", alertes)} />
        </div>
      </Bandeau>
      {dtAl.fenetre}

      {pushDispo ? (
        pushActif ? (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-3 shadow-sm">
            <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><Bell className="w-4 h-4" /></span>
            <div className="flex-1 text-sm text-emerald-900">
              <b>Notifications activées</b> sur ce téléphone, même application fermée.
            </div>
            <button onClick={onDesactiverPush} className="text-xs font-bold text-emerald-800 underline shrink-0">Désactiver</button>
          </div>
        ) : (
          <button onClick={onActiverPush}
            className="w-full py-3 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2 shadow-md">
            <Bell className="w-5 h-5" /> Recevoir les notifications sur ce téléphone
          </button>
        )
      ) : notifStatut === "default" && (
        <button onClick={onActiverNotif}
          className="w-full py-3 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2 shadow-md">
          <Bell className="w-5 h-5" /> Recevoir une notification à chaque nouvelle panne
        </button>
      )}
      {notifStatut === "denied" && (
        <p className="text-xs text-slate-500 -mt-2">Notifications bloquées : autorisez-les dans les réglages du navigateur pour ce site.</p>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        <button onClick={() => setGroupe("")}
          className={`rounded-2xl p-2 border-2 flex flex-col items-center justify-center gap-1 min-h-[72px] text-center transition ${!groupe ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-md" : "bg-white border-slate-200 text-slate-700"}`}>
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${!groupe ? "bg-white/20" : "bg-ls-blue-100 text-ls-blue-700"}`}><Bell className="w-4 h-4" /></span>
          <span className="text-[11px] font-bold leading-tight">Toutes ({alertes.length})</span>
        </button>
        {ALERTE_GROUPES.filter(parGroupe).map((g) => {
          const [I, teinte] = ALERTE_ICONES[g] || [Bell, "bg-slate-100 text-slate-600"];
          return (
            <button key={g} onClick={() => setGroupe(g)}
              className={`rounded-2xl p-2 border-2 flex flex-col items-center justify-center gap-1 min-h-[72px] text-center transition ${groupe === g ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white shadow-md" : "bg-white border-slate-200 text-slate-700"}`}>
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${groupe === g ? "bg-white/20" : teinte}`}><I className="w-4 h-4" /></span>
              <span className="text-[11px] font-bold leading-tight mot-entier">{g} ({parGroupe(g)})</span>
            </button>
          );
        })}
      </div>

      {visibles.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-emerald-200">
          <span className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2"><CheckCircle2 className="w-8 h-8" /></span>
          <p className="text-slate-600 font-bold">Aucune alerte.</p>
          <p className="text-xs text-slate-400">Tout est en ordre pour ce filtre.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibles.map((x) => {
            const [I, teinte] = ALERTE_ICONES[x.groupe] || [Bell, "bg-slate-100 text-slate-600"];
            const rouge = x.niveau === "rouge";
            return (
              <button key={x.id} onClick={() => onAction(x.action)}
                className={`w-full text-left bg-white rounded-2xl p-3 border border-l-[5px] shadow-sm hover:shadow-md transition-shadow flex items-start gap-3 ${rouge ? "border-red-200 border-l-red-600" : "border-amber-200 border-l-amber-500"}`}>
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${teinte}`}><I className="w-4 h-4" /></span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black text-slate-400">{x.groupe}</span>
                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${rouge ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}`}>{rouge ? "À traiter" : "À surveiller"}</span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm mot-entier">{x.titre}</div>
                  {x.detail && <div className="text-xs text-slate-500 line-clamp-2">{x.detail}</div>}
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-2.5" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// STOCK VIEW — inventaire des pièces / matériels par site
// =====================================================================
const MOTIFS_AJUSTEMENT = ["Inventaire physique", "Erreur de saisie", "Perte / vol", "Casse", "Autre"];

/** Ajustement d'une quantité de stock : nouvelle quantité + motif obligatoire */
function AjustementStock({ item, onAdjust, onClose }) {
  const [qte, setQte] = useState(String(Number(item.quantity) || 0));
  const [motif, setMotif] = useState(MOTIFS_AJUSTEMENT[0]);
  const [precision, setPrecision] = useState("");
  const n = qte === "" ? null : Math.max(0, Math.round(Number(qte)));
  const ok = n != null && !Number.isNaN(n) && n !== (Number(item.quantity) || 0) && (motif !== "Autre" || precision.trim());
  return (
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-[11px] font-bold text-slate-500 mb-1">Quantité comptée</div>
          <input type="number" min={0} value={qte} onChange={(e) => setQte(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border-2 border-slate-200 font-black text-lg" />
        </div>
        <div>
          <div className="text-[11px] font-bold text-slate-500 mb-1">Motif</div>
          <Select value={motif} onChange={(e) => setMotif(e.target.value)}
            className="w-full px-2 py-2.5 rounded-lg border-2 border-slate-200 bg-white text-sm font-medium">
            {MOTIFS_AJUSTEMENT.map((m) => <option key={m}>{m}</option>)}
          </Select>
        </div>
      </div>
      <input type="text" value={precision} onChange={(e) => setPrecision(e.target.value)}
        placeholder={motif === "Autre" ? "Préciser le motif *" : "Précision (optionnel)"}
        className="w-full px-3 py-2 rounded-lg border-2 border-slate-200 text-sm" />
      <div className="flex gap-2">
        <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
        <button disabled={!ok} onClick={() => { onAdjust(item, n, [motif, precision.trim()].filter(Boolean).join(" — ")); onClose(); }}
          className="flex-[2] py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold text-sm">
          Enregistrer l'ajustement
        </button>
      </div>
    </div>
  );
}

function StockView({ stock, entries, isAdmin, pneus, session, cfgOps, sites, onToast, onAdd, onAdjust, onDelete, rayon, siteDepart, onBack, lectureSeule = false, personnel = [], me = "" }) {
  const tache = useContext(TachesContexte);
  // v634 : affiliation des articles (camion ou engin, logement, personne)
  const [filtreAff, setFiltreAff] = useState("tous");
  const [modeLot, setModeLot] = useState(false);
  const [choixLot, setChoixLot] = useState([]);
  const [aAffilier, setAAffilier] = useState(null); // articles de la fenêtre « Affilier »
  const [affRecep, setAffRecep] = useState({ type: "" });
  const precisionsLogement = useMemo(() => [...new Set(stock.map((it) => affectationDe(it)).filter((a) => a?.type === "logement" && a.precision).map((a) => a.precision))].sort(), [stock]);
  const [ajuste, setAjuste] = useState(null); // id de l'article en cours d'ajustement
  const [site, setSite] = useState(siteDepart || "__all__");
  const allSites = site === "__all__";
  const [tabGarde, setTab] = useVuePersistante("mnt-stock", "articles");
  const tab = tabGarde === "pneus" ? "articles" : tabGarde;
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [scanStock, setScanStock] = useState(false);
  const [etiquettes, setEtiquettes] = useState(false);
  const scanne = (texte) => {
    setScanStock(false);
    const q = lireQr(texte);
    if (q.sorte === "article") {
      const it = stock.find((x) => x.id === q.id);
      if (!it) { avertir("Article introuvable : il a peut-être été retiré du stock."); return; }
      setSite(it.site); setTab("articles"); setSearch(it.part);
    } else if (q.sorte === "localisation") {
      setSite(q.site); setTab("articles"); setSearch(q.localisation);
    } else avertir("Ce QR code n'est pas une étiquette LS.");
  };

  // Champs du formulaire de réception
  const today = new Date().toISOString().slice(0, 10);
  const blank = {
    kind: "Pièce",
    category: "",
    part: "",
    partCustom: "",
    serial: "",
    quantity: 1,
    receivedAt: today,
    destination: "Stock",
    camion: "",
    magasin: allSites ? "" : site,
    emplacement: "",
    prixUnitaire: "",
  };
  const [form, setForm] = useState(blank);
  const [signatureRecep, setSignatureRecep] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const siteStock = useMemo(() => {
    const s = search.trim().toLowerCase();
    return stock
      .filter((it) => allSites || it.site === site)
      .filter((it) => dansRayon(it, rayon))
      .filter((it) => filtreAffectation(it, filtreAff))
      .filter((it) => !s || contient([it.part, it.site, it.emplacement, it.category, it.serial, libelleAffectation(it.affectation)].filter(Boolean).join(" "), s))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }, [stock, site, allSites, search, rayon, filtreAff]);
  // Articles du magasin et du rayon, avant le filtre d'affiliation (pour les compteurs du filtre)
  const baseAff = useMemo(() => stock.filter((it) => (allSites || it.site === site) && dansRayon(it, rayon)), [stock, site, allSites, rayon]);
  const nonAffilies = baseAff.filter((it) => !affectationDe(it)).length;
  const enginsAff = useMemo(() => enginsAffilies(baseAff), [baseAff]);

  // Journal des mouvements : entrées (+) et sorties (−) issues des enregistrements
  const mouvements = useMemo(() => {
    const s = search.trim().toLowerCase();
    return entries
      .filter((e) => e.type === "piece_recue" || e.type === "rebut" || e.type === "ajustement_stock"
        || (e.type === "piece_changee" && e.provenance !== "achat_direct"))
      .map((e) => ({ ...e, magasin: e.type === "piece_recue" ? e.site : e.stock_site || e.site }))
      .filter((e) => allSites || e.magasin === site)
      .filter((e) => !s || contient([e.piece, e.magasin, e.emplacement, e.camion, e.ot_numero].filter(Boolean).join(" "), s));
  }, [entries, site, allSites, search]);

  const exportMouvements = () => {
    const headers = ["Date", "Sens", "Type", "Pièce", "Quantité", "Magasin", "Localisation de la pièce",
      "Camion", "OT", "Montant FCFA", "Statut", "Par", "Motif / description"];
    const rows = mouvements.map((e) => [
      fmtDate(e.ts),
      e.type === "ajustement_stock" ? (e.quantite >= 0 ? "Ajustement +" : "Ajustement −") : e.type === "piece_recue" ? "Entrée" : "Sortie",
      EVENT_TYPES.find((t) => t.id === e.type)?.label || e.type,
      e.piece || "", e.quantite != null ? Math.abs(e.quantite) : "", e.magasin || "", e.emplacement || "",
      e.camion || "", e.ot_numero || "", e.montant ?? "",
      e.type === "piece_recue" ? "Entré en stock"
        : e.type === "ajustement_stock" ? `Ajusté (${e.quantite_avant ?? "?"} → ${e.quantite_apres ?? "?"})`
        : e.validation === "validee" ? "Validée" : e.validation === "rejetee" ? "Refusée" : "À valider",
      (e.maintenancier || "").split(" (")[0],
      (e.description || "").replace(/[\r\n]+/g, " | "),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LS_Mouvements_stock_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalArticles = siteStock.length;
  const totalUnites = siteStock.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  const ruptures = siteStock.filter((it) => (Number(it.quantity) || 0) === 0).length;
  const dtStock = useDetail();
  const voirArticles = (titre, liste) => dtStock.ouvrir({ titre, vide: "Aucun article.", lignes: [...liste].sort((a, b) => String(a.part || "").localeCompare(String(b.part || ""), "fr")).map((it) => ({
    cle: it.id, titre: it.part || "Article", sous: [it.site, it.category, it.emplacement].filter(Boolean).join(" · "), valeur: `${Number(it.quantity) || 0}`, alerte: (Number(it.quantity) || 0) === 0,
    onClick: () => { setSite(it.site || site); setTab("articles"); setSearch(it.part || ""); } })) });

  const finalPart = form.part === "Autre pièce" ? form.partCustom.trim() : form.part;
  // Un pneu (enveloppe) ne s'enregistre pas comme pièce : registre Pneumatiques (un numéro de série par pneu)
  const pneuCommePiece = estPneu(finalPart);
  // Avenant V94 (T11) : la même entrée (pièce, magasin, quantité) déjà enregistrée il y a moins de 15 minutes est un doublon probable
  const doublonRecent = finalPart && form.magasin ? entries.find((e) => e.type === "piece_recue" && String(e.piece || "").trim().toLowerCase() === finalPart.trim().toLowerCase()
    && e.site === form.magasin && Number(e.quantite) === Number(form.quantity) && Date.now() - ((typeof e.ts === "string" ? Date.parse(e.ts) : e.ts?.seconds ? e.ts.seconds * 1000 : e.ts?.toMillis?.()) || 0) < 15 * 60000) : null;
  const [pasDoublon, setPasDoublon] = useState(false);
  const erreurAffRecep = form.destination === "Stock" && affRecep?.type ? erreurAffectation(affRecep, personnel, sites) : null;
  const canSave = finalPart && form.magasin && (form.destination !== "Camion" || form.camion) && !!signatureRecep && !pneuCommePiece && (!doublonRecent || pasDoublon) && !erreurAffRecep;

  const onPhoto = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhotoFile(f);
    setPhotoPreview(URL.createObjectURL(f));
  };

  const resetForm = () => {
    setForm({ ...blank, magasin: allSites ? "" : site, receivedAt: new Date().toISOString().slice(0, 10) });
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const handleSubmit = () => {
    if (!canSave) return;
    onAdd(
      {
        site: form.magasin,
        emplacement: form.emplacement.trim() || null,
        prix_unitaire: toNum(form.prixUnitaire),
        kind: form.kind,
        category: form.category || null,
        part: finalPart,
        serial: form.serial.trim() || null,
        quantity: Number(form.quantity) || 0,
        receivedAt: form.receivedAt ? new Date(form.receivedAt).toISOString() : null,
        destination: form.destination,
        camion: form.destination === "Camion" ? form.camion : null,
        ...(form.destination === "Stock" && affRecep?.type && nettoyerAffectation(affRecep)
          ? { affectation: nettoyerAffectation(affRecep), affectation_histo: [ligneHistorique(null, affRecep, me)] } : {}),
        signature: signatureRecep,
      },
      photoFile
    );
    setSignatureRecep("");
    setAffRecep({ type: "" });
    resetForm();
    setShowAdd(false);
  };

  const exportCSV = () => {
    const headers = ["Magasin (site)", "Localisation de la pièce", "Type", "Catégorie", "Désignation", "N° série",
      "Quantité", "Prix unitaire FCFA", "Valeur FCFA", "Date réception", "Destination", "Camion", "Affilié à", "Par"];
    const rows = [...stock]
      .sort((a, b) => (a.site || "").localeCompare(b.site || ""))
      .map((it) => [
        it.site || "", it.emplacement || "", it.kind || "", it.category || "", it.part || "",
        it.serial || "", it.quantity ?? 0, it.prix_unitaire ?? "",
        it.prix_unitaire ? it.prix_unitaire * (Number(it.quantity) || 0) : "",
        it.receivedAt ? fmtDate(it.receivedAt).split(" ")[0] : "",
        it.destination || "", it.camion || "",
        affectationDe(it) ? `${{ engin: "Engin", logement: "Logement", personne: "Personne" }[affectationDe(it).type]} : ${libelleAffectation(it.affectation)}` : "",
        (it.updatedBy || "").split(" (")[0],
      ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LS_Stock_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fieldCls =
    "w-full px-3 py-3 rounded-xl border-2 border-slate-200 bg-white font-medium text-slate-900";

  return (
    <div className="p-4 space-y-4">
      {onBack && <BoutonRetour onClick={onBack}>Stock général</BoutonRetour>}
      <EnTetePage Icone={rayon ? RAYONS[rayon].Icone : Warehouse} titre={rayon ? `Stock · ${RAYONS[rayon].titre}` : siteDepart ? `Stock · ${siteDepart}` : "Stock : tous les articles"}
        sousTitre={rayon ? RAYONS[rayon].sous : siteDepart ? "Tous les articles et mouvements de ce magasin" : "Tous les articles, entrées et sorties, tous magasins"}
        action={<button onClick={exportCSV} disabled={stock.length === 0}
          className="px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-ls-blue-700 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 shrink-0">
          <Download className="w-4 h-4" /> Export
        </button>} />

      {/* Sélecteur de site + recherche (habillage du 09/11/2026) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div>
        <label className="flex items-center gap-2 text-xs font-black text-ls-blue-700 mb-2">
          <span aria-hidden className="w-1 h-4 rounded-full bg-ls-orange-500 shrink-0" />Magasin (site)
        </label>
        <div className="relative">
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Magasin"
            className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 bg-white font-bold text-slate-900 cursor-pointer">
            <option value="__all__">Tous les magasins</option>
            {sitesAvecHistorique(stock).map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
      </div>

      {/* Recherche (pièce, emplacement, magasin…) */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Où se trouve une pièce ? Rechercher…"
          className="w-full pl-9 rounded-xl border border-slate-200 bg-white text-sm shadow-sm placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none py-2.5 pr-3" />
      </div>
      {/* v634 : filtre par affiliation (camion ou engin, logement, personne) */}
      {tab === "articles" && (
        <Select value={filtreAff} onChange={(e) => setFiltreAff(e.target.value)} icone={Link2} aria-label="Affiliation"
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
          <option value="tous">Toutes les affiliations</option>
          <option value="aucune">{`Non affiliés (${nonAffilies})`}</option>
          <option value="engin">Affiliés à un camion ou engin</option>
          <option value="logement">Affiliés à un logement</option>
          <option value="personne">Affiliés à une personne</option>
          {enginsAff.length > 0 && (
            <optgroup label="Pour un camion ou engin précis">
              {enginsAff.map((e) => <option key={e.plaque} value={`engin:${e.plaque}`}>{`${e.plaque} — ${e.articles} article${e.articles > 1 ? "s" : ""}`}</option>)}
            </optgroup>
          )}
        </Select>
      )}
      </div>

      {/* Onglets : articles / mouvements */}
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-2xl">
        {[["articles", "Articles", Boxes], ["mouvements", "Entrées / sorties", ArrowLeftRight]].map(([id, label, I]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors flex flex-col sm:flex-row items-center justify-center gap-1 ${
              tab === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"
            }`}>
            <I className="w-4 h-4" />{label}
          </button>
        ))}
      </div>

      {/* Avenant V94b : même source que le registre Pneumatiques (pas de stock parallèle) */}
      {tab === "mouvements" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ls-blue-50 px-3 py-1 text-xs font-bold text-ls-blue-800">
              <ArrowLeftRight className="w-3.5 h-3.5" />{mouvements.length} mouvement{mouvements.length > 1 ? "s" : ""}
            </span>
            <button onClick={exportMouvements} disabled={mouvements.length === 0}
              className="px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-ls-blue-700 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50">
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          </div>
          <Tableau lignes={mouvements} cle={(e) => e.id} vide="Aucun mouvement enregistré." largeurMin={820} hauteurMax="70vh"
            onLigne={tache.onDetail || undefined}
            classeLigne={(e) => (e.validation === "rejetee" ? "opacity-60" : "")}
            colonnes={[
              { titre: "Date", rendu: (e) => <span className="whitespace-nowrap">{fmtDateShort(e.ts)}</span> },
              { titre: "Sens", classe: "text-center", rendu: (e) => { const entree = e.type === "piece_recue" || (e.type === "ajustement_stock" && e.quantite > 0);
                return <span className={`inline-block min-w-[2.6rem] text-center font-black rounded-full px-2 py-0.5 ${entree ? "bg-emerald-100 text-emerald-700" : e.type === "rebut" ? "bg-slate-200 text-slate-700" : "bg-ls-orange-100 text-ls-orange-700"}`}>{entree ? "+" : "−"}{e.quantite != null ? Math.abs(e.quantite) : ""}</span>; } },
              { titre: "Pièce", rendu: (e) => <b className="text-slate-900">{e.piece || "Pièce"}</b> },
              { titre: "Mouvement", rendu: (e) => <span className="text-xs">{e.type === "ajustement_stock" ? `Ajustement (${e.quantite_avant ?? e.ancienne_quantite ?? "?"} → ${e.quantite_apres ?? e.nouvelle_quantite ?? "?"}) : ${e.description || "—"}`
                : e.type === "piece_recue" ? "Entrée" : e.type === "rebut" ? "Mise au rebut" : "Sortie pour camion"}</span> },
              { titre: "Camion · OT", rendu: (e) => <span className="text-xs whitespace-nowrap">{[e.camion, e.ot_numero].filter(Boolean).join(" · ") || "—"}</span> },
              { titre: "Magasin", rendu: (e) => <span className="text-xs whitespace-nowrap">{e.magasin || "—"}{e.emplacement ? ` · ${e.emplacement}` : ""}</span> },
              { titre: "Par", rendu: (e) => <span className="text-xs whitespace-nowrap">{(e.maintenancier || "").split(" (")[0]}</span> },
              { titre: "Statut", rendu: (e) => (e.type === "piece_recue" || e.type === "ajustement_stock" ? <span className="text-xs text-slate-400">—</span>
                : <Pastille classe={e.validation === "validee" ? "bg-emerald-100 text-emerald-700" : e.validation === "rejetee" ? "bg-red-100 text-red-700" : "bg-ls-orange-100 text-ls-orange-700"}>{e.validation === "validee" ? "Validée" : e.validation === "rejetee" ? "Refusée" : "À valider"}</Pastille>) },
              { titre: "Montant", classe: "text-right", rendu: (e) => <span className="whitespace-nowrap">{e.montant ? fmtFCFA(e.montant) : "—"}</span> },
            ]} />
        </div>
      )}

      {dtStock.fenetre}
      {tab === "articles" && (<>

      {/* Résumé du site */}
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Articles" valeur={totalArticles} onClick={() => voirArticles("Articles du stock", siteStock)} />
          <ChiffreBandeau libelle="Unités totales" valeur={totalUnites} accent onClick={() => voirArticles("Unités en stock", siteStock.filter((it) => (Number(it.quantity) || 0) > 0))} />
          <ChiffreBandeau libelle="En rupture" valeur={ruptures} alerte={ruptures > 0} onClick={() => voirArticles("Articles en rupture", siteStock.filter((it) => (Number(it.quantity) || 0) === 0))} />
        </div>
      </Bandeau>

      {/* QR codes : trouver un article ou une localisation, imprimer les étiquettes */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setScanStock(true)} className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm">
          <ScanLine className="w-5 h-5" /> Scanner
        </button>
        <button onClick={() => setEtiquettes(true)} className="py-3 rounded-xl bg-white border-2 border-slate-200 shadow-sm text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-2">
          <QrCode className="w-5 h-5" /> Étiquettes QR
        </button>
      </div>
      {scanStock && <Scanner titre="Scanner une pièce ou une localisation" onResultat={scanne} onClose={() => setScanStock(false)} />}
      {etiquettes && <Etiquettes stock={allSites ? stock : stock.filter((it) => it.site === site)} onClose={() => setEtiquettes(false)} />}

      {/* Bouton ajouter */}
      <button onClick={() => { setShowAdd(!showAdd); if (!showAdd) resetForm(); }}
        className={`w-full py-3.5 rounded-xl font-black flex items-center justify-center gap-2 ${showAdd ? "bg-white border-2 border-slate-200 text-slate-700" : "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white shadow-md"}`}>
        {showAdd ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
        {showAdd ? "Fermer le formulaire" : "Réceptionner une pièce / matériel"}
      </button>

      {/* Formulaire de réception détaillé */}
      {showAdd && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200 border-t-4 border-t-ls-orange-500 shadow-sm space-y-4">
          {/* Pièce ou matériel */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Pièce ou matériel
            </label>
            <div className="grid grid-cols-2 gap-2">
              {["Pièce", "Matériel"].map((k) => (
                <button key={k} onClick={() => set("kind", k)}
                  className={`py-3 rounded-xl font-bold border-2 transition-colors ${
                    form.kind === k
                      ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-700 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200"
                  }`}>
                  {k}
                </button>
              ))}
            </div>
          </div>

          {/* Type / catégorie */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Type / catégorie
            </label>
            <Select value={form.category} onChange={(e) => set("category", e.target.value)}
              className={fieldCls}>
              <option value="">— Choisir le type —</option>
              {PART_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>

          {/* Désignation */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Désignation
            </label>
            <Select value={form.part} onChange={(e) => set("part", e.target.value)}
              className={fieldCls}>
              <option value="">— Choisir la désignation —</option>
              {COMMON_PARTS.map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
            {form.part === "Autre pièce" && (
              <input type="text" value={form.partCustom}
                onChange={(e) => set("partCustom", e.target.value)}
                placeholder="Préciser la désignation"
                className={`${fieldCls} mt-2`} />
            )}
          </div>

          {/* Numéro de série */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Numéro de série <span className="text-slate-400 normal-case font-normal">(facultatif)</span>
            </label>
            <input type="text" value={form.serial}
              onChange={(e) => set("serial", e.target.value)}
              placeholder="Ex : SN-12345"
              className={fieldCls} />
          </div>

          {/* Quantité */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Quantité
            </label>
            <div className="flex items-center gap-2">
              <button onClick={() => set("quantity", Math.max(0, Number(form.quantity) - 1))}
                className="w-11 h-11 rounded-xl bg-slate-200 font-bold flex items-center justify-center">
                <Minus className="w-5 h-5" />
              </button>
              <input type="number" value={form.quantity} min={0}
                onChange={(e) => set("quantity", e.target.value)}
                className="w-24 px-2 py-2 text-center rounded-lg border-2 border-slate-200 font-bold text-lg" />
              <button onClick={() => set("quantity", Number(form.quantity) + 1)}
                className="w-11 h-11 rounded-xl bg-ls-blue-100 text-ls-blue-700 font-bold flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Magasin + emplacement */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Magasin (site) <span className="text-red-600">*</span>
            </label>
            <Select value={form.magasin} onChange={(e) => set("magasin", e.target.value)}
              className={`${fieldCls} ${!form.magasin ? "!border-red-300" : ""}`}>
              <option value="">— Choisir le magasin —</option>
              {SITES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Localisation de la pièce <span className="text-slate-400 normal-case font-normal">(facultatif)</span>
            </label>
            <EmplacementInput value={form.emplacement} onChange={(v) => set("emplacement", v)} onSite={(s) => set("magasin", s)}
              stock={stock} site={form.magasin} />
          </div>

          {/* Prix unitaire */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Prix unitaire <span className="text-slate-400 normal-case font-normal">(facultatif)</span>
            </label>
            <MoneyInput value={form.prixUnitaire} onChange={(v) => set("prixUnitaire", v)} />
          </div>

          {/* Date de réception */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Date de réception
            </label>
            <div className="relative">
              <input type="date" value={form.receivedAt}
                onChange={(e) => set("receivedAt", e.target.value)}
                className={`${fieldCls} pl-11`} />
              <Calendar className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Photo */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Photo <span className="text-slate-400 normal-case font-normal">(facultatif)</span>
            </label>
            {photoPreview ? (
              <div className="relative inline-block">
                <img src={photoPreview} alt="" className="h-28 rounded-lg border-2 border-slate-200 object-cover" />
                <button onClick={() => { setPhotoFile(null); setPhotoPreview(null); }}
                  className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-gradient-to-r from-red-600 to-red-500 text-white flex items-center justify-center">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 py-4 rounded-2xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 text-ls-blue-700 font-bold cursor-pointer hover:bg-ls-blue-50">
                <Camera className="w-5 h-5" /> Prendre / choisir une photo
                <input type="file" accept="image/*" onChange={onPhoto} className="hidden" />
              </label>
            )}
          </div>

          {/* Destination */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">
              Destination
            </label>
            <div className="grid grid-cols-2 gap-2">
              {["Stock", "Camion"].map((d) => (
                <button key={d} onClick={() => set("destination", d)}
                  className={`py-3 rounded-xl font-bold border-2 flex items-center justify-center gap-2 transition-colors ${
                    form.destination === d
                      ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white border-ls-blue-700 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200"
                  }`}>
                  {d === "Stock" ? <Warehouse className="w-4 h-4" /> : <TruckIcon className="w-4 h-4" />}
                  {d}
                </button>
              ))}
            </div>
            {form.destination === "Camion" && (
              <div className="mt-2">
                <EnginSelect value={form.camion} onChange={(v) => set("camion", v)} />
              </div>
            )}
          </div>

          {/* v634 : l'article reste en stock mais il est réservé (camion ou engin, logement, personne) */}
          {form.destination === "Stock" && (
            <div className="rounded-2xl border border-ls-blue-100 bg-ls-blue-50/40 p-3">
              <ChoixAffectation value={affRecep} onChange={setAffRecep} personnel={personnel} sites={sites} avecAucune precisions={precisionsLogement} />
              {erreurAffRecep && <p className="mt-2 text-xs font-bold text-red-700">{erreurAffRecep}</p>}
            </div>
          )}

          <SignaturePad value={signatureRecep} onChange={setSignatureRecep} label="Signature (réception)" />

          {/* Boutons */}
          <div className="flex gap-2 pt-1">
            <button onClick={() => { resetForm(); setShowAdd(false); }}
              className="flex-1 py-3 rounded-xl bg-white border-2 border-slate-200 font-bold text-slate-700">
              Annuler
            </button>
            {pneuCommePiece && <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800 font-bold mb-2">🛞 {MESSAGE_PNEU}</div>}
            {doublonRecent && (
              <label className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 mb-2 flex items-start gap-2">
                <input type="checkbox" checked={pasDoublon} onChange={(e) => setPasDoublon(e.target.checked)} className="mt-1" />
                <span><b>Même entrée déjà enregistrée</b> par {(doublonRecent.maintenancier || "").split(" (")[0]} il y a moins de 15 minutes ({doublonRecent.quantite} × {doublonRecent.piece}, {doublonRecent.site}). Cochez seulement s'il s'agit d'une autre livraison.</span>
              </label>
            )}
            <button onClick={handleSubmit} disabled={!canSave}
              className="flex-[2] py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black shadow-md disabled:shadow-none flex items-center justify-center gap-2">
              <Save className="w-5 h-5" /> Enregistrer
            </button>
          </div>
        </div>
      )}

      {/* v634 : affilier plusieurs articles d'un coup (ex. l'inventaire des filtres) */}
      {!lectureSeule && siteStock.length > 0 && (
        <div className={`rounded-2xl border p-3 ${modeLot ? "border-ls-orange-300 bg-ls-orange-50" : "border-slate-200 bg-white shadow-sm"}`}>
          {!modeLot ? (
            <button onClick={() => { setModeLot(true); setChoixLot([]); }} className="w-full py-2.5 rounded-xl bg-white border-2 border-ls-blue-200 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-2">
              <Link2 className="w-4 h-4" /> Affilier plusieurs articles à un camion, un logement ou une personne
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-700"><b>Cochez les articles</b> dans le tableau, puis touchez « Affilier ». {nonAffilies > 0 && filtreAff !== "aucune" && <button onClick={() => setFiltreAff("aucune")} className="underline font-bold text-ls-blue-700">Voir seulement les non affiliés</button>}</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setChoixLot([...new Set([...choixLot, ...siteStock.map((it) => it.id)])])} className="px-3 py-1.5 rounded-full text-xs font-black text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500">Tout cocher ({siteStock.length})</button>
                <button onClick={() => setChoixLot([])} className="px-3 py-1.5 rounded-full text-xs font-black text-slate-700 bg-white border border-slate-200">Tout décocher</button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button onClick={() => { setModeLot(false); setChoixLot([]); }} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 font-bold text-slate-700 text-sm">Annuler</button>
                <button disabled={choixLot.length === 0} onClick={() => setAAffilier(stock.filter((it) => choixLot.includes(it.id)))}
                  className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2">
                  <Link2 className="w-4 h-4" /> Affilier {choixLot.length} article{choixLot.length > 1 ? "s" : ""}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {aAffilier && <FenetreAffectation articles={aAffilier} personnel={personnel} sites={sites} me={me} onToast={onToast} precisions={precisionsLogement}
        onClose={() => setAAffilier(null)} onFait={() => { setModeLot(false); setChoixLot([]); }} />}

      {/* Liste du stock : tableau (demande de David, 17/10/2026) */}
      <Tableau lignes={siteStock} cle={(it) => it.id} largeurMin={720}
        vide="Aucune pièce en stock sur ce site. Réceptionnez une pièce, ou enregistrez une « Pièce reçue » pour ce site."
        classeLigne={(it) => ((Number(it.quantity) || 0) === 0 ? "!bg-red-50" : "")}
        detail={(it) => (ajuste === it.id || (estPneu(it.part) && Number(it.quantity) > 0)) ? (
          <div className="space-y-2">
            {ajuste === it.id && <AjustementStock item={it} onAdjust={onAdjust} onClose={() => setAjuste(null)} />}
            {estPneu(it.part) && Number(it.quantity) > 0 && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-900">
                <b>Pneus saisis comme pièce.</b> Ils doivent être suivis un par un dans Pneumatiques.
                {isAdmin && <ReprisePneus item={it} onToast={onToast} />}
              </div>
            )}
          </div>
        ) : null}
        colonnes={[
          ...(modeLot ? [{ titre: "", rendu: (it) => (
            <input type="checkbox" checked={choixLot.includes(it.id)} aria-label={`Choisir ${it.part}`}
              onChange={(e) => setChoixLot(e.target.checked ? [...choixLot, it.id] : choixLot.filter((x) => x !== it.id))} className="w-5 h-5" />
          ) }] : []),
          { titre: "Article", rendu: (it) => (
            <div className="flex items-center gap-2 min-w-[12rem]">
              <div className="w-9 h-9 shrink-0 overflow-hidden rounded-md"><VignetteArticle photoURL={it.photoURL} nom={it.part} categorie={it.category} alerte={(Number(it.quantity) || 0) === 0} /></div>
              <div className="min-w-0"><div className="font-bold text-slate-900">{it.part}</div>{it.serial ? <div className="text-[11px] text-slate-500">N° {it.serial}</div> : null}</div>
            </div>
          ) },
          { titre: "Catégorie", rendu: (it) => <span className="text-xs">{[it.kind, it.category].filter(Boolean).join(" · ") || "—"}</span> },
          { titre: allSites ? "Magasin · localisation" : "Localisation", rendu: (it) => <span className="text-xs whitespace-nowrap">{[allSites ? it.site : null, it.emplacement].filter(Boolean).join(" · ") || "—"}{it.destination === "Camion" && it.camion ? ` · ${it.camion}` : ""}</span> },
          { titre: "Affilié à", rendu: (it) => (
            <div className="flex flex-col items-start gap-1 min-w-[8rem]">
              <PastilleAffectation it={it} vide={<span className="text-xs text-slate-400">Non affilié</span>} />
              {!lectureSeule && !modeLot && (
                <button onClick={() => setAAffilier([it])} className="px-2 py-0.5 rounded-full bg-white border border-ls-blue-200 text-ls-blue-700 text-[11px] font-bold inline-flex items-center gap-1">
                  <Link2 className="w-3 h-3" />{affectationDe(it) ? "Modifier" : "Affilier"}
                </button>
              )}
            </div>
          ) },
          { titre: "Qté", classe: "text-right", rendu: (it) => <b className={(Number(it.quantity) || 0) === 0 ? "text-red-700" : "text-slate-900"}>{Number(it.quantity) || 0}</b> },
          { titre: "Prix unit.", classe: "text-right", rendu: (it) => <span className="whitespace-nowrap">{it.prix_unitaire ? fmtFCFA(it.prix_unitaire) : "—"}</span> },
          { titre: "Reçu le", rendu: (it) => <span className="whitespace-nowrap text-xs">{it.receivedAt ? fmtDate(it.receivedAt).split(" ")[0] : "—"}</span> },
          ...(isAdmin ? [{ titre: "Actions", rendu: (it) => (
            <div className="flex items-center gap-1">
              {ajuste !== it.id && <button onClick={() => setAjuste(it.id)} className="px-2.5 py-1 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 text-[11px] font-bold inline-flex items-center gap-1"><Pencil className="w-3 h-3" />Ajuster</button>}
              <button onClick={async () => { if ((await confirmer(`Retirer "${it.part}" du stock ? La suppression sera tracée dans les entrées / sorties.`, { titre: "Retirer l'article du stock", ok: "Retirer" }))) onDelete(it); }} aria-label={`Retirer ${it.part}`}
                className="w-7 h-7 rounded-xl hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
            </div>
          ) }] : []),
        ]} />

      </>)}

      <p className="text-xs text-slate-600 rounded-2xl bg-ls-blue-50/60 border border-ls-blue-100 px-3 py-2.5 flex items-start gap-2">
        <Lightbulb className="w-4 h-4 shrink-0 text-ls-orange-500 mt-px" /><span>Le stock se met à jour automatiquement : une « Pièce reçue » l'augmente ; une « Pièce changée » prise du stock ou une « Mise au rebut » le diminue après validation.</span>
      </p>
    </div>
  );
}

// =====================================================================
// RAPPORT MENSUEL DE MAINTENANCE (audit G1 / C1) — imprimable / PDF
// Pannes, immobilisations, disponibilité, coûts par engin et par site,
// compteurs, vidanges, stock et pneus, échéances. Calculé depuis les données.
// =====================================================================
const IMMO_TYPES = ["panne", "attente_piece", "reparation"]; // tâches qui immobilisent l'engin
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Mois précédent (le rapport porte en général sur le mois écoulé) au format AAAA-MM */
const moisPrecedent = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Coût d'une entrée imputable à un engin : achats directs, pièces du stock consommées, dépenses d'OT */
function coutsEntree(e, debut, fin) {
  const dansMois = (ts) => ts && new Date(ts) >= debut && new Date(ts) < fin;
  const c = { achats: 0, piecesStock: 0, depenses: 0 };
  if (dansMois(e.ts)) {
    if (e.type === "achat" && e.validation_achat !== "rejetee") c.achats += Number(e.montant) || 0;
    if (e.type === "piece_changee" && e.validation !== "rejetee") {
      if (e.provenance === "achat_direct") c.achats += Number(e.montant) || 0;
      else c.piecesStock += Number(e.montant) || 0;
    }
  }
  (Array.isArray(e.ot_depenses) ? e.ot_depenses : []).forEach((d) => {
    if (dansMois(d.date || e.ts)) c.depenses += Number(d.montant) || 0;
  });
  return c;
}

function calculerRapport({ entries, stock, journalPneus, mois, site }) {
  const debut = new Date(`${mois}-01T00:00:00`);
  const fin = new Date(debut.getFullYear(), debut.getMonth() + 1, 1);
  const finEffective = new Date(Math.min(fin.getTime(), Date.now()));
  const duSite = (e) => !site || e.site === site;
  const dansMois = (ts) => ts && new Date(ts) >= debut && new Date(ts) < fin;
  const liste = entries.filter((e) => duSite(e) && dansMois(e.ts));

  // Activité
  const parType = {};
  liste.forEach((e) => { parType[e.type] = (parType[e.type] || 0) + 1; });
  const fermees = entries.filter((e) => duSite(e) && IMMO_TYPES.includes(e.type) && dansMois(e.closed_at) && e.duration_ms);
  const dureeMoy = fermees.length ? fermees.reduce((s, e) => s + Number(e.duration_ms), 0) / fermees.length : 0;
  const ouvertesFin = entries.filter((e) => duSite(e) && isOpen(e) && new Date(e.ts) < fin).length;

  // Immobilisations : tâches qui chevauchent le mois, fusionnées par engin pour ne pas compter deux fois
  const intervalles = {};
  entries.forEach((e) => {
    if (!duSite(e) || !IMMO_TYPES.includes(e.type) || !e.ts || !e.camion) return;
    const a = Math.max(new Date(e.ts).getTime(), debut.getTime());
    const b = Math.min(e.closed_at ? new Date(e.closed_at).getTime() : Date.now(), finEffective.getTime());
    if (b > a) (intervalles[enginId(e.camion)] ||= []).push([a, b]);
  });
  const immoParEngin = {};
  Object.entries(intervalles).forEach(([id, liste2]) => {
    liste2.sort((x, y) => x[0] - y[0]);
    let total = 0;
    let [ca, cb] = liste2[0];
    for (const [a, b] of liste2.slice(1)) {
      if (a <= cb) cb = Math.max(cb, b);
      else { total += cb - ca; [ca, cb] = [a, b]; }
    }
    total += cb - ca;
    immoParEngin[id] = total;
  });
  const parc = ENGINS.filter((e) => e.compteur).length;
  const heuresMois = Math.max(0, finEffective.getTime() - debut.getTime());
  const immoTotal = Object.values(immoParEngin).reduce((s, v) => s + v, 0);
  const disponibilite = heuresMois > 0 ? Math.max(0, 1 - immoTotal / (parc * heuresMois)) : null;

  // Coûts par engin et par site
  const parEngin = {};
  const parSite = {};
  const totaux = { achats: 0, piecesStock: 0, depenses: 0 };
  entries.forEach((e) => {
    if (!duSite(e)) return;
    const c = coutsEntree(e, debut, fin);
    const t = c.achats + c.piecesStock + c.depenses;
    if (!t) return;
    totaux.achats += c.achats; totaux.piecesStock += c.piecesStock; totaux.depenses += c.depenses;
    const id = e.camion ? enginId(e.camion) : e.achat_general ? "Achats généraux (atelier)" : "Sans engin";
    const pe = (parEngin[id] ||= { achats: 0, piecesStock: 0, depenses: 0, total: 0 });
    pe.achats += c.achats; pe.piecesStock += c.piecesStock; pe.depenses += c.depenses; pe.total += t;
    const ps = (parSite[e.site || "Site non précisé"] ||= { total: 0 });
    ps.total += t;
  });
  liste.forEach((e) => {
    if (!e.camion) return;
    const id = enginId(e.camion);
    const pe = (parEngin[id] ||= { achats: 0, piecesStock: 0, depenses: 0, total: 0 });
    pe.interventions = (pe.interventions || 0) + (["releve_compteur", "document_admin"].includes(e.type) ? 0 : 1);
    if (e.type === "panne") pe.pannes = (pe.pannes || 0) + 1;
  });
  Object.entries(immoParEngin).forEach(([id, ms]) => {
    (parEngin[id] ||= { achats: 0, piecesStock: 0, depenses: 0, total: 0 }).immo = ms;
  });
  const lignesEngins = Object.entries(parEngin)
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => b.total - a.total || (b.immo || 0) - (a.immo || 0));

  // Achats du mois (y compris entrées en stock), validés ou non
  const achatsMois = liste.filter(isAchat);
  const achatsValides = achatsMois.filter((e) => e.validation_achat === "validee").reduce((s, e) => s + (Number(e.montant) || 0), 0);
  const achatsAttente = achatsMois.filter(isAchatEnAttente).reduce((s, e) => s + (Number(e.montant) || 0), 0);
  const entreesStock = liste.filter((e) => e.type === "piece_recue").reduce((s, e) => s + (Number(e.montant) || 0), 0);

  // Compteurs et vidanges
  const suivi = calculerSuiviParc(entries, journalPneus);
  const relevesMois = new Set();
  entries.forEach((e) => { if (dansMois(e.ts) && (e.km != null || e.heures != null) && e.camion) relevesMois.add(enginId(e.camion)); });
  journalPneus.forEach((l) => { if (dansMois(l.ts) && l.km != null && l.immat) relevesMois.add(enginId(l.immat)); });

  // Pneus et stock
  const pneusMois = journalPneus.filter((l) => dansMois(l.ts) && (!site || l.site === site || !l.site));
  const pneusParType = {};
  pneusMois.forEach((l) => {
    const t = l.type.startsWith("CHANGEMENT") ? "Changements" : l.type.startsWith("POSE") ? "Poses"
      : l.type === "PERMUTATION" ? "Permutations" : l.type.startsWith("REPARATION") ? "Réparations"
      : l.type === "RETRAIT SANS REMPLACEMENT" ? "Retraits" : null;
    if (t) pneusParType[t] = (pneusParType[t] || 0) + 1;
  });

  // Échéances (situation à la date du rapport)
  const echeances = { expirees: 0, bientot: 0 };
  ENGINS.forEach((eng) => echeancesEngin(eng, entries).forEach((x) => {
    if (x.statut === "expiree") echeances.expirees += 1;
    if (x.statut === "bientot") echeances.bientot += 1;
  }));

  return {
    debut, fin, liste, parType, dureeMoy, nbFermees: fermees.length, ouvertesFin,
    immoTotal, parc, disponibilite, nbEnginsImmo: Object.keys(immoParEngin).length,
    totaux, lignesEngins, parSite: Object.entries(parSite).sort((a, b) => b[1].total - a[1].total),
    achatsValides, achatsAttente, entreesStock,
    relevesMois: relevesMois.size, nbEnginsCompteur: suivi.length,
    vidangesMois: liste.filter((e) => e.type === "vidange").length,
    vidangesDepassees: suivi.filter((l) => l.vidangeStatut === "depassee").map((l) => l.eng.id),
    sortiesStock: liste.filter((e) => e.type === "piece_changee" && e.provenance !== "achat_direct" && e.validation !== "rejetee").length,
    rebuts: liste.filter((e) => e.type === "rebut" && e.validation !== "rejetee").length,
    pneusParType, echeances,
    pannes: liste.filter((e) => e.type === "panne").sort((a, b) => String(a.ts).localeCompare(String(b.ts))),
  };
}

function exportCoutsEnginsCSV(r, mois) {
  const headers = ["Engin", "Interventions", "Pannes", "Immobilisation (h)", "Achats FCFA", "Pièces du stock FCFA", "Dépenses OT FCFA", "Total FCFA"];
  const rows = r.lignesEngins.map((l) => [
    l.id, l.interventions || 0, l.pannes || 0, l.immo ? Math.round(l.immo / 3600000) : 0,
    l.achats, l.piecesStock, l.depenses, l.total,
  ]);
  const csv = [headers, ...rows].map((x) => x.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `LS_Couts_par_engin_${mois}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function RapportMensuel({ entries, stock, journalPneus, me, onClose }) {
  const [mois, setMois] = useState(moisPrecedent);
  const [site, setSite] = useState("");
  const r = useMemo(() => calculerRapport({ entries, stock, journalPneus, mois, site }), [entries, stock, journalPneus, mois, site]);
  const [annee, m] = mois.split("-").map(Number);
  const titreMois = `${MOIS_FR[m - 1].charAt(0).toUpperCase()}${MOIS_FR[m - 1].slice(1)} ${annee}`;
  const totalCouts = r.totaux.achats + r.totaux.piecesStock + r.totaux.depenses;

  useEffect(() => {
    document.body.classList.add("ot-printing");
    return () => document.body.classList.remove("ot-printing");
  }, []);

  const Bloc = ({ titre, children }) => (
    <section className="space-y-2 break-inside-avoid">
      <h3 className="font-black text-sm text-ls-blue-700 border-b-2 border-ls-blue-100 pb-1">{titre}</h3>
      {children}
    </section>
  );
  const Chiffre = ({ label, value, accent }) => (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2">
      <div className={`text-lg font-black ${accent || "text-slate-900"}`}>{value}</div>
      <div className="text-[11px] text-slate-500 leading-tight">{label}</div>
    </div>
  );
  const typeLabel = (id) => EVENT_TYPES.find((t) => t.id === id)?.label || id;

  return createPortal(
    <div className="ot-portal fixed inset-0 bg-slate-900/80 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="ot-sheet bg-white w-full max-w-3xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
        <div className="no-print sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 space-y-2 rounded-t-3xl">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-ls-blue-700" />
            <span className="font-black text-ls-blue-700 flex-1">Rapport mensuel</span>
            <button onClick={() => window.print()}
              className="px-3 py-2 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm shadow-md flex items-center gap-1.5">
              <Download className="w-4 h-4" /> Imprimer / PDF
            </button>
            <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100"><X className="w-5 h-5" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="month" value={mois} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setMois(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 shadow-sm font-bold text-sm" />
            <Select value={site} onChange={(e) => setSite(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 shadow-sm font-bold text-sm bg-white">
              <option value="">Tous les sites</option>
              {sitesAvecHistorique(entries).map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5 text-sm">
          {/* En-tête */}
          <div className="flex items-center gap-3 border-b-2 border-ls-blue-700 pb-3">
            <Logo size={44} />
            <div className="flex-1">
              <div className="text-xs font-bold text-slate-500 ">LS Logistic & Transport — Service maintenance</div>
              <div className="font-black text-xl text-ls-blue-700 ">Rapport mensuel de maintenance</div>
              <div className="font-bold text-slate-700">{titreMois}{site ? ` — ${site}` : " — tous les sites"}</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Établi le {fmtDate(new Date().toISOString())} par {(me || "").split(" (")[0]} à partir des saisies de l'application LS Maintenance.
            {r.fin > new Date() ? " Mois en cours : chiffres provisoires." : ""}
          </p>

          <Bloc titre="1. Activité">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Chiffre label="Pannes signalées" value={r.parType.panne || 0} accent="text-red-700" />
              <Chiffre label="Réparations" value={r.parType.reparation || 0} />
              <Chiffre label="Vidanges" value={r.parType.vidange || 0} />
              <Chiffre label="Maintenances journalières" value={r.parType.maintenance_journaliere || 0} />
              <Chiffre label="Tâches fermées dans le mois" value={r.nbFermees} />
              <Chiffre label="Durée moyenne d'intervention" value={r.dureeMoy ? fmtDuration(r.dureeMoy) : "—"} />
              <Chiffre label="Tâches encore ouvertes en fin de mois" value={r.ouvertesFin} accent={r.ouvertesFin ? "text-amber-700" : undefined} />
              <Chiffre label="Total des saisies" value={r.liste.length} />
            </div>
          </Bloc>

          <Bloc titre="2. Disponibilité de la flotte">
            <div className="grid grid-cols-3 gap-2">
              <Chiffre label={`Disponibilité estimée (${r.parc} engins à compteur)`}
                value={r.disponibilite == null ? "—" : `${(r.disponibilite * 100).toFixed(1)} %`}
                accent={r.disponibilite != null && r.disponibilite < 0.9 ? "text-red-700" : "text-emerald-700"} />
              <Chiffre label="Immobilisation cumulée" value={r.immoTotal ? fmtDuration(r.immoTotal) : "0"} />
              <Chiffre label="Engins immobilisés au moins une fois" value={r.nbEnginsImmo} />
            </div>
            <p className="text-[11px] text-slate-500">
              Immobilisation = durée des pannes, réparations et attentes de pièces sur le mois (tâches ouvertes comptées jusqu'à aujourd'hui), sans double compte par engin. Objectif de l'entreprise : 90 %.
            </p>
          </Bloc>

          <Bloc titre="3. Coûts de maintenance">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Chiffre label="Achats directs (hors stock)" value={fmtFCFA(r.totaux.achats)} />
              <Chiffre label="Pièces prises dans le stock" value={fmtFCFA(r.totaux.piecesStock)} />
              <Chiffre label="Dépenses des ordres de travail" value={fmtFCFA(r.totaux.depenses)} />
              <Chiffre label="Total" value={fmtFCFA(totalCouts)} accent="text-ls-blue-700" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Chiffre label="Achats validés dans le mois" value={fmtFCFA(r.achatsValides)} />
              <Chiffre label="Achats non validés" value={fmtFCFA(r.achatsAttente)} accent={r.achatsAttente ? "text-amber-700" : undefined} />
              <Chiffre label="Entrées en stock (achats)" value={fmtFCFA(r.entreesStock)} />
            </div>
            <p className="text-[11px] text-slate-500">
              Les pièces prises dans le stock sont valorisées au prix unitaire de l'article quand il est connu. Les entrées en stock sont des achats mais ne sont pas imputées à un engin (elles le seront à leur sortie).
            </p>
          </Bloc>

          <Bloc titre="4. Coût et immobilisation par engin">
            {r.lignesEngins.length === 0 ? <p className="text-slate-500 italic">Aucune donnée sur le mois.</p> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[10px] text-slate-400 border-b border-slate-200">
                        <th className="py-1">Engin</th><th>Interv.</th><th>Pannes</th><th>Immob.</th><th className="text-right">Coût</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.lignesEngins.map((l) => (
                        <tr key={l.id} className="border-b border-slate-100">
                          <td className="py-1 font-mono font-bold">{l.id}</td>
                          <td>{l.interventions || 0}</td>
                          <td>{l.pannes || 0}</td>
                          <td>{l.immo ? fmtDuration(l.immo) : "—"}</td>
                          <td className="text-right font-bold">{l.total ? fmtFCFA(l.total) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button onClick={() => exportCoutsEnginsCSV(r, mois)}
                  className="no-print px-3 py-1.5 rounded-xl bg-ls-blue-700 text-ls-orange-400 font-bold text-xs flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </>
            )}
          </Bloc>

          {!site && (
            <Bloc titre="5. Coût par site">
              {r.parSite.length === 0 ? <p className="text-slate-500 italic">Aucune donnée sur le mois.</p> : (
                <table className="w-full text-xs">
                  <tbody>
                    {r.parSite.map(([nom, v]) => (
                      <tr key={nom} className="border-b border-slate-100">
                        <td className="py-1">{nom}</td>
                        <td className="text-right font-bold">{fmtFCFA(v.total)}</td>
                        <td className="text-right text-slate-500 w-14">{totalCouts ? `${Math.round((v.total / totalCouts) * 100)} %` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Bloc>
          )}

          <Bloc titre={`${site ? "5" : "6"}. Compteurs, vidanges, stock et pneus`}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Chiffre label="Engins relevés dans le mois" value={`${r.relevesMois} / ${r.nbEnginsCompteur}`}
                accent={r.relevesMois < r.nbEnginsCompteur ? "text-amber-700" : "text-emerald-700"} />
              <Chiffre label="Vidanges effectuées" value={r.vidangesMois} />
              <Chiffre label="Vidanges dépassées (aujourd'hui)" value={r.vidangesDepassees.length}
                accent={r.vidangesDepassees.length ? "text-red-700" : undefined} />
              <Chiffre label="Sorties de pièces / rebuts" value={`${r.sortiesStock} / ${r.rebuts}`} />
            </div>
            {r.vidangesDepassees.length > 0 && (
              <p className="text-xs text-red-700">Vidanges dépassées : {r.vidangesDepassees.join(", ")}</p>
            )}
            <p className="text-xs text-slate-700">
              Pneus : {Object.keys(r.pneusParType).length
                ? Object.entries(r.pneusParType).map(([t, n]) => `${t} ${n}`).join(" · ")
                : "aucune opération enregistrée"}
            </p>
          </Bloc>

          <Bloc titre={`${site ? "6" : "7"}. Échéances administratives (au ${fmtDate(new Date().toISOString()).split(" ")[0]})`}>
            <p className="text-xs text-slate-700">
              <b className={r.echeances.expirees ? "text-red-700" : ""}>{r.echeances.expirees}</b> document(s) expiré(s)
              (visite technique, assurance, carte de transport) et <b>{r.echeances.bientot}</b> à échéance sous 30 jours.
              Détail : Parc → Fiches & échéances.
            </p>
          </Bloc>

          <Bloc titre={`${site ? "7" : "8"}. Pannes du mois`}>
            {r.pannes.length === 0 ? <p className="text-slate-500 italic">Aucune panne signalée.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] text-slate-400 border-b border-slate-200">
                      <th className="py-1">Date</th><th>Engin</th><th>Site</th><th>Description</th><th>Durée</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.pannes.map((e) => (
                      <tr key={e.id} className="border-b border-slate-100 align-top">
                        <td className="py-1 whitespace-nowrap">{fmtDateShort(e.ts)}</td>
                        <td className="font-mono font-bold whitespace-nowrap">{enginId(e.camion) || "—"}</td>
                        <td>{e.site || "—"}</td>
                        <td>{e.description || "—"}{e.ot_numero ? <span className="text-slate-400"> ({e.ot_numero})</span> : null}</td>
                        <td className="whitespace-nowrap">{e.duration_ms ? fmtDuration(e.duration_ms) : <span className="text-amber-700 font-bold">ouverte</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Bloc>

          <div className="grid grid-cols-2 gap-3 pt-2 break-inside-avoid">
            {["Responsable maintenance et parc", "Visa de la Direction générale"].map((x) => (
              <div key={x} className="rounded-xl border-2 border-dashed border-slate-300 h-24 p-2 text-[11px] font-bold text-slate-400">{x}</div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =====================================================================
// SYNTHÈSE — tableau de bord consultable (lecture seule, protégé par code)
// =====================================================================
function SyntheseView({ entries, stock, journalPneus = [], me, isAdmin, onUnlock, onBack, onDepenses }) {
  const [rapportOuvert, setRapportOuvert] = useState(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [period, setPeriod] = useState("mois");
  const [customFrom, setCustomFrom] = useState(todayStr);
  const [customTo, setCustomTo] = useState(todayStr);
  const [siteFilter, setSiteFilter] = useState("__all__");

  // Calcul de la plage de dates [from, to] selon la période choisie
  const { from, to } = useMemo(() => {
    const now = new Date();
    const d = (date) => date.toISOString().slice(0, 10);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    switch (period) {
      case "jour": return { from: d(now), to: d(now) };
      case "semaine": return { from: d(new Date(Date.now() - 6 * 86400000)), to: d(now) };
      case "mois": return { from: d(startOfMonth), to: d(now) };
      case "mois_dernier": {
        const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const e = new Date(now.getFullYear(), now.getMonth(), 0);
        return { from: d(s), to: d(e) };
      }
      case "trimestre": return { from: d(new Date(Date.now() - 89 * 86400000)), to: d(now) };
      case "annee": return { from: d(new Date(now.getFullYear(), 0, 1)), to: d(now) };
      case "tout": return { from: "2000-01-01", to: d(now) };
      case "perso": return { from: customFrom, to: customTo };
      default: return { from: d(startOfMonth), to: d(now) };
    }
  }, [period, customFrom, customTo]);

  // Période précédente de même durée (pour comparaison)
  const prevRange = useMemo(() => {
    const fromD = new Date(from), toD = new Date(to);
    const days = Math.round((toD - fromD) / 86400000) + 1;
    const prevTo = new Date(fromD.getTime() - 86400000);
    const prevFrom = new Date(prevTo.getTime() - (days - 1) * 86400000);
    return { from: prevFrom.toISOString().slice(0, 10), to: prevTo.toISOString().slice(0, 10) };
  }, [from, to]);

  const inRange = (e, a, b) => typeof e.ts === "string" && e.ts.slice(0, 10) >= a && e.ts.slice(0, 10) <= b;
  const bySite = (list) => siteFilter === "__all__" ? list : list.filter((e) => e.site === siteFilter);

  const periodList = useMemo(
    () => bySite(entries.filter((e) => inRange(e, from, to))),
    [entries, from, to, siteFilter]
  );
  const prevList = useMemo(
    () => bySite(entries.filter((e) => inRange(e, prevRange.from, prevRange.to))),
    [entries, prevRange, siteFilter]
  );

  const metrics = (list) => {
    const m = { total: list.length, panne: 0, reparation: 0, piece_changee: 0,
      piece_recue: 0, achat: 0, maintenance_journaliere: 0, vidange: 0,
      attente_piece: 0, rebut: 0, achatsFCFA: 0, depensesFCFA: 0, achatsAttenteFCFA: 0 };
    list.forEach((e) => {
      if (m[e.type] !== undefined) m[e.type] += 1;
      m.achatsFCFA += achatMontant(e);
      m.depensesFCFA += sumDepenses(e);
      if (isAchatEnAttente(e)) m.achatsAttenteFCFA += Number(e.montant) || 0;
    });
    const durList = list.filter((e) => (e.type === "panne" || e.type === "reparation" || e.type === "attente_piece") && e.duration_ms);
    m.avgDur = durList.length ? durList.reduce((s, e) => s + e.duration_ms, 0) / durList.length : 0;
    m.open = list.filter(isOpen).length;
    m.pending = list.filter(isPendingValidation).length;
    return m;
  };

  const cur = useMemo(() => metrics(periodList), [periodList]);
  const dtSyn = useDetail();
  const ctxSyn = useContext(TachesContexte);
  const voirSaisies = (titre, liste) => dtSyn.ouvrir({ titre, sous: `${siteFilter === "__all__" ? "Tous les sites" : siteFilter}`, vide: "Aucune saisie sur cette période.", lignes: lignesSaisiesDetail(liste, ctxSyn.onDetail) });
  const deType = (t, liste = periodList) => liste.filter((e) => e.type === t);
  const duSite = (site) => entries.filter((e) => inRange(e, from, to) && e.site === site);
  const voirStock = (titre, liste) => dtSyn.ouvrir({ titre, vide: "Aucun article.", lignes: [...liste].sort((a, b) => String(a.part || "").localeCompare(String(b.part || ""), "fr")).map((it) => ({ cle: it.id, titre: it.part || "Article", sous: [it.category, it.emplacement].filter(Boolean).join(" · "), valeur: `${Number(it.quantity) || 0}`, alerte: (Number(it.quantity) || 0) === 0 })) });
  const prev = useMemo(() => metrics(prevList), [prevList]);

  const pct = (c, p) => {
    if (!p) return c > 0 ? 100 : 0;
    return Math.round(((c - p) / p) * 100);
  };

  // Données par site (sur la période)
  const perSite = useMemo(() => {
    const list = entries.filter((e) => inRange(e, from, to));
    return sitesAvecHistorique(entries, stock).map((s) => {
      const l = list.filter((e) => e.site === s);
      const mm = metrics(l);
      const st = stock.filter((x) => x.site === s);
      return {
        site: s, total: mm.total, panne: mm.panne, reparation: mm.reparation,
        piece_changee: mm.piece_changee, achatsFCFA: mm.achatsFCFA,
        stockArticles: st.length,
        stockUnites: st.reduce((a, x) => a + (Number(x.quantity) || 0), 0),
      };
    }).filter((r) => r.total > 0 || r.stockArticles > 0);
  }, [entries, stock, from, to]);

  const periodLabels = {
    jour: "Aujourd'hui", semaine: "7 derniers jours", mois: "Ce mois-ci",
    mois_dernier: "Mois dernier", trimestre: "3 derniers mois",
    annee: "Cette année", tout: "Tout l'historique", perso: "Personnalisé",
  };

  // ---- Accès protégé par code ----
  if (!isAdmin) {
    return (
      <div className="p-4">
        <BoutonRetour onClick={onBack} className="mb-4">Retour</BoutonRetour>
        <div className="bg-white rounded-3xl p-8 text-center border border-slate-200 shadow-sm mt-2">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 shadow-md flex items-center justify-center mx-auto mb-4">
            <BarChart3 className="w-8 h-8 text-ls-orange-400" />
          </div>
          <h2 className="font-black text-xl text-[#0B1E45] leading-tight mb-2">Synthèse</h2>
          <p className="text-slate-500 mb-4">
            Tableau de bord réservé. L'accès est protégé par un code.
          </p>
          <button onClick={onUnlock}
            className="px-6 py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md inline-flex items-center gap-2">
            <Lock className="w-5 h-5" /> Entrer le code
          </button>
        </div>
      </div>
    );
  }

  const CompCard = ({ label, value, prevValue, fcfa, liste }) => {
    const p = pct(value, prevValue);
    const up = p > 0, flat = p === 0;
    return (
      <button type="button" onClick={() => voirSaisies(label, liste || [])} className="text-left bg-white rounded-2xl p-3 border border-slate-200 shadow-sm min-w-0 hover:border-ls-blue-200 hover:shadow-md transition">
        <div className="text-xs text-slate-500 font-medium">{label}</div>
        <ValeurAjustee className="text-xl font-black text-slate-900 mt-1">
          {fcfa ? fmtFCFA(value) : value}
        </ValeurAjustee>
        <div className={`flex items-center gap-1 text-xs font-bold mt-1 ${
          flat ? "text-slate-400" : up ? "text-red-600" : "text-emerald-600"
        }`}>
          {flat ? <Minus className="w-3 h-3" /> : up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {p > 0 ? "+" : ""}{p}% <span className="text-slate-400 font-normal">vs préc.</span>
        </div>
      </button>
    );
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
        <span className="text-xs px-2.5 py-1 rounded-full bg-white border border-slate-200 shadow-sm text-slate-500 font-bold flex items-center gap-1">
          <Lock className="w-3 h-3" /> Lecture seule
        </span>
      </div>

      <EnTetePage Icone={BarChart3} titre="Synthèse" sousTitre="Activité, coûts et stock de la Maintenance" />

      <button onClick={() => setRapportOuvert(true)}
        className="w-full py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
        <FileText className="w-5 h-5" /> Rapport mensuel (imprimable / PDF)
      </button>
      {onDepenses && (
        <button onClick={onDepenses} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
          <BarChart3 className="w-5 h-5" /> Tableau des dépenses de maintenance
        </button>
      )}
      {rapportOuvert && (
        <RapportMensuel entries={entries} stock={stock} journalPneus={journalPneus} me={me}
          onClose={() => setRapportOuvert(false)} />
      )}

      {/* Filtres période + site */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1.5">Période</label>
          <div className="relative">
            <Select value={period} onChange={(e) => setPeriod(e.target.value)}
              className="w-full px-3 py-2.5 pl-10 rounded-xl border border-slate-200 bg-white font-bold text-slate-900 appearance-none">
              {Object.entries(periodLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        </div>
        {period === "perso" && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Du</label>
              <input type="date" value={customFrom} max={customTo}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-slate-200 font-medium text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Au</label>
              <input type="date" value={customTo} min={customFrom} max={todayStr}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-slate-200 font-medium text-sm" />
            </div>
          </div>
        )}
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1.5">Site</label>
          <div className="relative">
            <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} icone={MapPin} aria-label="Site"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-bold text-slate-900">
              <option value="__all__">Tous les sites</option>
              {sitesAvecHistorique(entries, stock).map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Du <b>{fmtDate(from).split(" ")[0]}</b> au <b>{fmtDate(to).split(" ")[0]}</b>
          {siteFilter !== "__all__" ? <> · <b>{siteFilter}</b></> : <> · <b>tous les sites</b></>}
        </p>
      </div>

      {/* Synthèse globale + comparaison */}
      <div>
        <h3 className="font-black text-ls-blue-700 mb-2 flex items-center gap-2">
          <Layers className="w-5 h-5" /> Vue d'ensemble
          <span className="text-xs font-normal text-slate-400">(vs période précédente)</span>
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <CompCard label="Total entrées" value={cur.total} prevValue={prev.total} liste={periodList} />
          <CompCard label="Achats (FCFA)" value={cur.achatsFCFA} prevValue={prev.achatsFCFA} fcfa liste={periodList.filter((e) => achatMontant(e) > 0)} />
          <CompCard label="Dépenses OT (FCFA)" value={cur.depensesFCFA} prevValue={prev.depensesFCFA} fcfa liste={periodList.filter((e) => sumDepenses(e) > 0)} />
          <CompCard label="Achats non validés (FCFA)" value={cur.achatsAttenteFCFA} prevValue={prev.achatsAttenteFCFA} fcfa liste={periodList.filter(isAchatEnAttente)} />
          <CompCard label="Pannes" value={cur.panne} prevValue={prev.panne} liste={deType("panne")} />
          <CompCard label="Réparations" value={cur.reparation} prevValue={prev.reparation} liste={deType("reparation")} />
          <CompCard label="Maintenance journ." value={cur.maintenance_journaliere} prevValue={prev.maintenance_journaliere} liste={deType("maintenance_journaliere")} />
          <CompCard label="Vidanges" value={cur.vidange} prevValue={prev.vidange} liste={deType("vidange")} />
          <CompCard label="En attente pièces" value={cur.attente_piece} prevValue={prev.attente_piece} liste={deType("attente_piece")} />
          <CompCard label="Pièces changées" value={cur.piece_changee} prevValue={prev.piece_changee} liste={deType("piece_changee")} />
          <CompCard label="Pièces reçues" value={cur.piece_recue} prevValue={prev.piece_recue} liste={deType("piece_recue")} />
          <CompCard label="Mises au rebut" value={cur.rebut} prevValue={prev.rebut} liste={deType("rebut")} />
        </div>
      </div>

      {/* Indicateurs complémentaires */}
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Tâches ouvertes" valeur={cur.open} onClick={() => voirSaisies("Tâches ouvertes", periodList.filter(isOpen))} />
          <ChiffreBandeau libelle="Sorties à valider" valeur={cur.pending} accent={cur.pending > 0} onClick={() => voirSaisies("Sorties à valider", periodList.filter(isPendingValidation))} />
          <ChiffreBandeau libelle="Durée moy. interv." valeur={cur.avgDur ? fmtDuration(cur.avgDur) : "—"}
            onClick={() => dtSyn.ouvrir({ titre: "Durée des interventions", vide: "Aucune intervention fermée.", lignes: periodList.filter((e) => (e.type === "panne" || e.type === "reparation" || e.type === "attente_piece") && e.duration_ms).sort((a, b) => b.duration_ms - a.duration_ms).map((e) => ({ ...ligneSaisieDetail(e, ctxSyn.onDetail), valeur: fmtDuration(e.duration_ms) })) })} />
        </div>
      </Bandeau>
      {dtSyn.fenetre}

      {/* Détail par site (uniquement si "tous les sites") — v379 : maquette de David du 11/12/2026 */}
      {siteFilter === "__all__" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex-1 min-w-[180px] font-black text-ls-blue-700 flex items-center gap-2"><BarChart3 className="w-5 h-5 shrink-0" /> Comparaison par site</h3>
            <Select value={period} onChange={(e) => setPeriod(e.target.value)} icone={Calendar} aria-label="Période" recherche={false}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0B1E45]">
              {Object.entries(periodLabels).map(([k, v]) => <option key={k} value={k}>Période : {v}</option>)}
            </Select>
          </div>
          {perSite.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              Aucune donnée sur cette période.
            </div>
          ) : (
            <div className="space-y-2">
              {perSite.sort((a, b) => b.total - a.total).map((r, i) => {
                const c = COULEURS_SITES_STATS[i % COULEURS_SITES_STATS.length];
                return (
                  <div key={r.site} style={{ borderLeftColor: c.bord }} className="bg-white rounded-2xl border border-slate-200 border-l-4 shadow-sm overflow-hidden">
                    <button onClick={() => setSiteFilter(r.site)} className="w-full flex items-center gap-1.5 px-3 py-2 text-left" style={{ background: c.fond }}>
                      <MapPin className="w-4 h-4 text-ls-blue-600 shrink-0" />
                      <span className="flex-1 min-w-0 font-bold text-slate-900 mot-entier">{r.site}</span>
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                    <div className="grid grid-cols-3 gap-2 p-3 pt-2">
                      <TuileSite Icone={Package} teinte="bleu" label="Entrées" value={r.total} onClick={() => voirSaisies(`Entrées — ${r.site}`, duSite(r.site))} />
                      <TuileSite Icone={AlertTriangle} teinte="orange" label="Pannes" value={r.panne} onClick={() => voirSaisies(`Pannes — ${r.site}`, deType("panne", duSite(r.site)))} />
                      <TuileSite Icone={Wrench} teinte="vert" label="Réparations" value={r.reparation} onClick={() => voirSaisies(`Réparations — ${r.site}`, deType("reparation", duSite(r.site)))} />
                      <TuileSite Icone={IconeRouage} teinte="violet" label="Pièces chg." value={r.piece_changee} onClick={() => voirSaisies(`Pièces changées — ${r.site}`, deType("piece_changee", duSite(r.site)))} />
                      <TuileSite Icone={IconePieces} teinte="gris" label="Achats FCFA" value={fmtFCFA(r.achatsFCFA)} onClick={() => voirSaisies(`Achats — ${r.site}`, duSite(r.site).filter((e) => achatMontant(e) > 0))} />
                      <TuileSite Icone={Boxes} teinte="bleu" label="Stock (u.)" value={r.stockUnites} onClick={() => voirStock(`Stock — ${r.site}`, stock.filter((x) => x.site === r.site))} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Stock du site sélectionné */}
      {siteFilter !== "__all__" && (
        <div>
          <h3 className="font-black text-ls-blue-700 mb-2 flex items-center gap-2">
            <Warehouse className="w-5 h-5" /> Stock actuel — {siteFilter}
          </h3>
          {(() => {
            const st = stock.filter((x) => x.site === siteFilter);
            const units = st.reduce((a, x) => a + (Number(x.quantity) || 0), 0);
            const rupt = st.filter((x) => (Number(x.quantity) || 0) === 0).length;
            return (
              <div className="grid grid-cols-3 gap-2">
                <SyntheseCell label="Articles" value={st.length} box onClick={() => voirStock(`Articles — ${siteFilter}`, st)} />
                <SyntheseCell label="Unités" value={units} box onClick={() => voirStock(`Unités en stock — ${siteFilter}`, st.filter((x) => (Number(x.quantity) || 0) > 0))} />
                <SyntheseCell label="Ruptures" value={rupt} box onClick={() => voirStock(`Ruptures — ${siteFilter}`, st.filter((x) => (Number(x.quantity) || 0) === 0))} />
              </div>
            );
          })()}
        </div>
      )}

      <p className="text-xs text-slate-400 italic text-center pt-2">
        🔒 Cette synthèse est en lecture seule : aucune donnée ne peut être modifiée ici.
      </p>
    </div>
  );
}

const COULEURS_SITES_STATS = [
  { bord: "#2E78D0", fond: "#EEF4FC" }, { bord: "#F5B400", fond: "#FFF8E6" }, { bord: "#22C55E", fond: "#EEFBF2" }, { bord: "#A78BFA", fond: "#F4F1FE" },
];
const TEINTES_TUILE_SITE = {
  bleu: "bg-ls-blue-50 text-ls-blue-700", orange: "bg-orange-50 text-orange-500", vert: "bg-emerald-50 text-emerald-600", violet: "bg-violet-50 text-violet-600", gris: "bg-slate-100 text-slate-700",
};
/** Tuile d'un chiffre de site (Stats > Comparaison par site, v379) : icône teintée, valeur, libellé */
function TuileSite({ Icone, teinte, label, value, onClick }) {
  const t = TEINTES_TUILE_SITE[teinte] || TEINTES_TUILE_SITE.bleu;
  const fond = t.split(" ")[0];
  const Balise = onClick ? "button" : "div";
  return (
    <Balise type={onClick ? "button" : undefined} onClick={onClick} className={`rounded-xl px-1 py-1.5 flex flex-col items-center text-center min-w-0 ${fond} ${onClick ? "hover:ring-2 hover:ring-ls-blue-200 active:scale-[0.98]" : ""}`}>
      <Icone className={`w-4 h-4 shrink-0 ${t.split(" ")[1]}`} />
      <span className={`block font-black text-slate-900 leading-tight font-chiffres whitespace-nowrap ${String(value).length > 9 ? "text-xs" : "text-lg"}`}>{value}</span>
      <span className="block text-[11px] text-slate-500 leading-tight mot-entier">{label}</span>
    </Balise>
  );
}

function SyntheseCell({ label, value, small, box, onClick }) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise type={onClick ? "button" : undefined} onClick={onClick} className={`${box ? "bg-white rounded-2xl p-3 border border-slate-200 shadow-sm" : ""} ${onClick ? "text-left hover:border-ls-blue-200" : ""}`}>
      <div className={`font-black text-slate-900 ${small ? "text-sm" : "text-lg"}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </Balise>
  );
}


// =====================================================================
// VALIDATION DES ACHATS (audit D1 / D4)
// Un achat doit avoir un fournisseur et un justificatif (photo de la facture,
// du reçu ou du devis). Il est validé par une personne nommée, qui ne peut
// être ni le demandeur ni la personne qui a payé.
// =====================================================================
const MODES_PAIEMENT = ["Espèces", "Wave", "Orange Money", "MTN MoMo", "Moov Money", "Virement", "Chèque"];

/** Achats soumis à validation (la pièce achetée directement passe par la validation des sorties) */
const isAchat = (e) => e?.type === "achat" || (e?.type === "piece_recue" && Number(e.montant) > 0);
const isAchatEnAttente = (e) => isAchat(e) && e.validation_achat !== "validee" && e.validation_achat !== "rejetee";

/** Raison pour laquelle `me` ne peut pas valider cet achat / cette sortie (null si possible) */
const raisonRefusValidation = (e, me, { justificatif = true } = {}) => {
  if (e.maintenancier && e.maintenancier === me) return "Vous avez saisi cet achat : un autre responsable doit le valider.";
  if (e.paye_par && e.paye_par === me) return "Vous avez payé cet achat : un autre responsable doit le valider.";
  if (justificatif && !e.photoURL) return "Justificatif manquant : ajoutez la photo de la facture, du reçu ou du devis.";
  return null;
};

/** Bouton « Ajouter le justificatif » (photo) pour une entrée existante */
function JustificatifButton({ entry, onAdd, small }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className={`inline-flex items-center gap-1.5 font-bold rounded-full cursor-pointer ${
      small ? "text-xs px-2.5 py-1.5" : "text-sm px-3.5 py-2"
    } ${busy ? "bg-slate-200 text-slate-500" : "bg-amber-100 border border-amber-300 text-amber-900 hover:bg-amber-200"}`}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
      {entry.photoURL ? "Remplacer le justificatif" : "Ajouter le justificatif"}
      <input type="file" accept="image/*" className="hidden" disabled={busy}
        onChange={async (ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = "";
          if (!f) return;
          setBusy(true);
          await onAdd(entry, f);
          setBusy(false);
        }} />
    </label>
  );
}

/** Où en est le paiement dans la Caisse (résumé recopié par le serveur : functions/reprise-maintenance.js) */
function BadgeCaisse({ c }) {
  const couleur = ETATS_CAISSE[c.etat]?.couleur || "#64748B";
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-slate-900"
      style={{ backgroundColor: `${couleur}26`, border: `1px solid ${couleur}` }}>
      <Wallet className="w-3 h-3" /> Caisse {c.num} · {c.libelle || ETATS_CAISSE[c.etat]?.libelle || ""}
    </span>
  );
}

function AchatsAValider({ entries, me, onValidate, onReject, onAddJustificatif }) {
  const [vue, setVue] = useVuePersistante("mnt-achats", "attente");
  const attente = entries.filter(isAchatEnAttente);
  const traites = entries.filter((e) => isAchat(e) && !isAchatEnAttente(e)).slice(0, 30);
  const liste = vue === "attente" ? attente : traites;
  const total = attente.reduce((s, e) => s + (Number(e.montant) || 0), 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        {[["attente", `En attente (${attente.length})`], ["traites", "Déjà traités"]].map(([id, label]) => (
          <button key={id} onClick={() => setVue(id)}
            className={`py-2 rounded-full font-bold text-xs ${vue === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>
      {vue === "attente" && attente.length > 0 && (
        <p className="text-sm text-slate-600 rounded-2xl bg-purple-50 border border-purple-100 px-3 py-2.5">
          <span className="block text-base font-black text-purple-900">{attente.length} achat{attente.length > 1 ? "s" : ""} à valider · {fmtFCFA(total)}</span>
          Vous validez en tant que <b className="text-slate-800">{me.split(" (")[0]}</b>.
          Une fois validé, l'achat passe à la Caisse (RAF puis paiement).
        </p>
      )}
      {liste.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-slate-200">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
          <p className="text-slate-500 font-medium">{vue === "attente" ? "Aucun achat en attente." : "Aucun achat traité."}</p>
        </div>
      ) : liste.map((e) => {
        const raison = raisonRefusValidation(e, me);
        const type = EVENT_TYPES.find((t) => t.id === e.type);
        return (
          <div key={e.id} className={`bg-white rounded-2xl p-4 border border-l-[5px] shadow-sm ${
            e.validation_achat === "validee" ? "border-emerald-200 border-l-emerald-500" : e.validation_achat === "rejetee" ? "border-red-200 border-l-red-500" : "border-purple-200 border-l-purple-500"
          }`}>
            <div className="flex items-start gap-3">
              {e.photoURL ? (
                <a href={e.photoURL} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={e.photoURL} alt="Justificatif" className="w-14 h-14 rounded-xl object-cover ring-1 ring-slate-200 shadow-sm" />
                </a>
              ) : (
                <div className="shrink-0 w-14 h-14 rounded-xl bg-amber-50 border-2 border-dashed border-amber-300 flex items-center justify-center text-amber-700 text-[10px] font-bold text-center leading-tight p-1">
                  Pas de justificatif
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">{e.piece || e.description || type?.label}</span>
                  <span className="font-black text-purple-800 shrink-0">{fmtFCFA(e.montant)}</span>
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {type?.label}{e.quantite > 1 ? ` · × ${e.quantite}` : ""}
                  {" · "}{e.camion ? enginId(e.camion) : e.achat_general ? "Achat général (atelier)" : <span className="text-red-600 font-bold">engin non renseigné</span>}
                  {e.site ? ` · ${e.site}` : ""}
                </div>
                <div className="my-1.5 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-xl bg-purple-50 border border-purple-100 py-1"><div className="text-[10px] font-bold text-purple-500">Quantité</div><div className="text-sm font-black text-purple-900">{quantiteAchat(e)}</div></div>
                  <div className="rounded-xl bg-purple-50 border border-purple-100 py-1"><div className="text-[10px] font-bold text-purple-500">Prix unitaire</div><div className="text-sm font-black text-purple-900">{fmtFCFA(prixUnitaireAchat(e))}</div></div>
                  <div className="rounded-xl bg-gradient-to-br from-purple-600 to-purple-500 py-1 shadow-sm"><div className="text-[10px] font-bold text-white/80">Total</div><div className="text-sm font-black text-white">{fmtFCFA(achatMontant(e))}</div></div>
                </div>
                <div className="text-xs text-slate-600">
                  Fournisseur : {e.fournisseur ? <b>{e.fournisseur}</b> : <span className="text-red-600 font-bold">non renseigné</span>}
                </div>
                <div className="text-xs text-slate-500">
                  Demandé par {(e.maintenancier || "—").split(" (")[0]} le {fmtDateShort(e.ts)}
                  {e.paye_par ? ` · payé par ${e.paye_par.split(" (")[0]}` : ""}
                  {e.mode_paiement ? ` (${e.mode_paiement})` : ""}
                </div>
                {e.caisse?.num && <div className="mt-1"><BadgeCaisse c={e.caisse} /></div>}
                {e.validation_achat === "validee" && (
                  <div className="text-xs font-bold text-emerald-700 mt-1">✓ Validé par {(e.achat_valide_par || "").split(" (")[0]} le {fmtDateShort(e.achat_valide_le)}</div>
                )}
                {e.validation_achat === "rejetee" && (
                  <div className="text-xs font-bold text-red-700 mt-1">
                    ✗ Refusé par {(e.achat_valide_par || "").split(" (")[0]} le {fmtDateShort(e.achat_valide_le)}
                    {e.achat_motif_refus ? ` : ${e.achat_motif_refus}` : ""}
                  </div>
                )}
              </div>
            </div>
            {vue === "attente" && (
              <>
                {raison && <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-3">{raison}</p>}
                <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-slate-100">
                  {!e.photoURL && <JustificatifButton entry={e} onAdd={onAddJustificatif} />}
                  <button onClick={async () => {
                    const motif = (await demanderTexte(`Motif du refus de l'achat « ${e.piece || e.description || "achat"} » (facultatif).`, { titre: "Refuser l'achat", ok: "Refuser", danger: true, min: 0 }));
                    if (motif !== null) onReject(e, motif.trim());
                  }}
                    className="flex-1 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 font-bold flex items-center justify-center gap-2 shadow-sm">
                    <X className="w-4 h-4" /> Refuser
                  </button>
                  <button onClick={() => onValidate(e)} disabled={!!raison}
                    className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
                    <Check className="w-4 h-4" /> Valider l'achat
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// =====================================================================
// CONTROL VIEW — validation des sorties + contrôle des pièces changées
// =====================================================================
function ControlView({ entries, me, isAdmin, onUnlock, onValidate, onReject, onToggleControlled,
  onValidateAchat, onRejectAchat, onAddJustificatif }) {
  const [tab, setTab] = useVuePersistante("mnt-controle", "valider");

  const changedPieces = useMemo(
    () => entries
      .filter((e) => OUTFLOW_TYPES.includes(e.type))
      .sort((a, b) => (b.ts || "").localeCompare(a.ts || "")),
    [entries]
  );
  const pending = changedPieces.filter(isPendingValidation);
  const controlList = changedPieces.filter((e) => e.validation === "validee");
  const controlledCount = controlList.filter((e) => e.controlled).length;
  const achatsAttente = entries.filter(isAchatEnAttente).length;

  // Accès réservé à l'admin
  if (!isAdmin) {
    return (
      <div className="p-4">
        <div className="bg-white rounded-3xl p-8 text-center border border-slate-200 shadow-sm mt-6">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 shadow-md flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8 text-ls-orange-400" />
          </div>
          <h2 className="font-black text-xl text-[#0B1E45] leading-tight mb-2">Espace de contrôle</h2>
          <p className="text-slate-500 mb-2">
            Cet espace est réservé à la responsable.
          </p>
          {pending.length + achatsAttente > 0 && (
            <p className="inline-block rounded-full bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-700 text-sm font-bold px-3 py-1 mb-4">
              {pending.length} sortie{pending.length > 1 ? "s" : ""} et {achatsAttente} achat{achatsAttente > 1 ? "s" : ""} en attente de validation
            </p>
          )}
          <button onClick={onUnlock}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none inline-flex items-center gap-2">
            <Lock className="w-5 h-5" /> Entrer le code admin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      <EnTetePage Icone={ClipboardCheck} titre="Contrôle" sousTitre="Sorties de pièces, achats et vérification physique" />

      {/* Onglets internes */}
      <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
        <button onClick={() => setTab("valider")}
          className={`py-2.5 rounded-full font-bold text-sm transition-colors flex items-center justify-center gap-2 ${
            tab === "valider" ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" : "text-slate-500"
          }`}>
          Sorties
          {pending.length > 0 && (
            <span className="min-w-[20px] h-5 px-1 rounded-full bg-ls-orange-500 text-white text-xs font-black flex items-center justify-center">
              {pending.length}
            </span>
          )}
        </button>
        <button onClick={() => setTab("achats")}
          className={`py-2.5 rounded-full font-bold text-sm transition-colors flex items-center justify-center gap-2 ${
            tab === "achats" ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" : "text-slate-500"
          }`}>
          Achats
          {achatsAttente > 0 && (
            <span className="min-w-[20px] h-5 px-1 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">
              {achatsAttente}
            </span>
          )}
        </button>
        <button onClick={() => setTab("verif")}
          className={`py-2.5 rounded-full font-bold text-sm transition-colors ${
            tab === "verif" ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" : "text-slate-500"
          }`}>
          Vérification
        </button>
      </div>

      {tab === "achats" && (
        <AchatsAValider entries={entries} me={me}
          onValidate={onValidateAchat} onReject={onRejectAchat} onAddJustificatif={onAddJustificatif} />
      )}

      {/* ----- À VALIDER ----- */}
      {tab === "valider" && (
        pending.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-slate-200">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="text-slate-500 font-medium">Aucune sortie en attente.</p>
            <p className="text-slate-400 text-sm mt-1">Toutes les pièces sorties ont été validées.</p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-slate-600 rounded-2xl bg-ls-orange-50 border border-ls-orange-100 px-3 py-2.5">
              <span className="block text-base font-black text-ls-orange-800">{pending.length} sortie{pending.length > 1 ? "s" : ""} à valider</span>
              Validez chaque sortie de pièce. La validation décrémente le stock du magasin d'origine (sauf pièce achetée directement).
            </p>
            {pending.map((e) => (
              <div key={e.id} className="bg-white rounded-2xl p-4 border border-ls-orange-200 border-l-[5px] border-l-ls-orange-500 shadow-sm">
                <div className="flex items-start gap-3">
                  <VignetteArticle photoURL={e.photoURL} nom={e.piece} taille="lg" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                      {e.piece || "Pièce"}
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        e.type === "rebut" ? "bg-slate-200 text-slate-700" : "bg-ls-orange-100 text-ls-orange-700"
                      }`}>
                        {e.type === "rebut" ? "Mise au rebut" : e.provenance === "achat_direct" ? "Achat direct" : "Sortie du stock"}
                      </span>
                    </div>
                    <div className="text-sm text-slate-600">
                      {e.quantite ? `Quantité : ${e.quantite}` : ""}
                      {(e.camion || e.immatriculation) ? ` · ${e.camion || e.immatriculation}` : ""}
                      {e.ot_numero ? ` · ${e.ot_numero}` : ""}
                    </div>
                    {isStockOutflow(e) && e.stock_site && (
                      <div className="text-xs text-ls-blue-700 font-medium mt-0.5">
                        Magasin : {e.stock_site}{e.emplacement ? ` · ${e.emplacement}` : ""}
                      </div>
                    )}
                    <div className="text-xs text-slate-500 mt-1">
                      {e.site || "—"} · {e.maintenancier?.split(" (")[0] || "—"} · {fmtDate(e.ts).split(" ")[0]}
                    </div>
                    {e.description && (
                      <div className="text-xs text-slate-600 mt-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5">« {e.description} »</div>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 mt-3 pt-3 border-t border-slate-100">
                  <button onClick={async () => { if ((await confirmer(`Refuser la sortie de « ${e.piece} » ?`, { titre: "Refuser la sortie de pièce", ok: "Refuser" }))) onReject(e); }}
                    className="flex-1 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 font-bold flex items-center justify-center gap-2 shadow-sm">
                    <X className="w-4 h-4" /> Refuser
                  </button>
                  <button onClick={() => onValidate(e)}
                    className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
                    <Check className="w-4 h-4" /> Valider la sortie
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* ----- VÉRIFICATION (contrôle physique) ----- */}
      {tab === "verif" && (
        <>
          <Bandeau>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold text-white/80">Pièces vérifiées</div>
                <div className="text-3xl font-black leading-tight font-chiffres tabular-nums">{controlledCount} <span className="text-white/60 text-xl">/ {controlList.length}</span></div>
              </div>
              <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center"><ClipboardCheck className="w-6 h-6 text-ls-orange-300" /></span>
            </div>
            <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-emerald-400" style={{ width: `${controlList.length ? (controlledCount / controlList.length) * 100 : 0}%` }} /></div>
          </Bandeau>
          {controlList.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-slate-200">
              <PackageOpen className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-slate-500 font-medium">Aucune pièce changée validée à contrôler.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">
                Cochez chaque pièce au fur et à mesure du contrôle physique.
              </p>
              {controlList.map((e) => (
                <button key={e.id} onClick={() => onToggleControlled(e)}
                  className={`w-full text-left rounded-2xl p-3 border shadow-sm flex items-center gap-3 transition-colors ${
                    e.controlled ? "bg-emerald-50 border-emerald-200" : "bg-white border-slate-200 hover:bg-slate-50"
                  }`}>
                  <div className={`shrink-0 w-7 h-7 rounded-full border-2 flex items-center justify-center ${
                    e.controlled ? "bg-emerald-500 border-emerald-500" : "border-slate-300"
                  }`}>
                    {e.controlled && <Check className="w-5 h-5 text-white" strokeWidth={3} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-slate-900">{e.piece || "Pièce"}</div>
                    <div className="text-xs text-slate-500">
                      {e.type === "rebut" ? "Rebut · " : ""}{(e.camion || e.immatriculation) ? `${e.camion || e.immatriculation} · ` : ""}{e.site || e.stock_site || "—"} · {fmtDate(e.ts).split(" ")[0]}
                    </div>
                    {e.controlled && e.controlledBy && (
                      <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                        Vérifié par {e.controlledBy.split(" (")[0]}
                      </div>
                    )}
                  </div>
                  <VignetteArticle photoURL={e.photoURL} nom={e.piece} taille="sm" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// =====================================================================
// BOTTOM NAV
// =====================================================================
function BottomNav({ view, setView, pendingCount = 0, tachesCount = 0, saisie = true }) {
  // Réorganisation du 12/12/2026 (maquette) : Accueil, Mes tâches, + Saisir, Contrôle, Historique ;
  // Tableau, Stock et Stats sont rangés dans les rubriques de l'accueil
  const tabs = [
    { id: "home", label: "Accueil", icon: ListChecks },
    { id: "open", label: "Tâches", icon: Timer, badge: tachesCount },
    ...(saisie ? [{ id: "new", label: "Saisir", icon: Plus, central: true }] : []),
    { id: "control", label: "Contrôle", icon: ClipboardCheck, badge: pendingCount },
    { id: "planification", label: "Planif.", icon: CalendarDays },
    { id: "history", label: "Historique", icon: HistoryIcon },
  ];
  return (
    <BarreBas large z="z-40" items={tabs.map((t) => ({
      id: t.id, Icone: t.icon, libelle: t.label, badge: t.badge, central: t.central, onClick: () => setView(t.id),
      actif: view === t.id || (t.id === "home" && !["open", "new", "control", "history", "planification"].includes(view)),
    }))} />
  );
}
