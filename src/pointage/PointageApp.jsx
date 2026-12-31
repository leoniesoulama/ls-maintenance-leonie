// =============================================================
// Module Pointage (étape 1, sans argent) : situation du jour de chaque salarié, pointage assisté par
// le responsable, équipe du jour, réglages de la Direction. Règles : functions/shared/pointage/.
// =============================================================
import { controlerDemandeRation } from "../../functions/shared/operations/liste-site.js";
import { estServiceMaintenance } from "../../functions/shared/rations/maintenance.js";
import { ouvrirPanne } from "../ouvrirPanne";
import { useVuePersistante } from "../vuePersistante";
import { usePlanning, useCasesPlanning } from "../planning/planning-service";
import { ecartPlanning, localisationManquante, MESSAGE_LOCALISATION_ECART } from "../../functions/shared/pointage/compteur.js";
import { droitDuJour } from "../../functions/shared/planning/grille.js";
import { ficheIndex } from "../../functions/shared/planning/index.js";
import { controleEntree } from "../../functions/shared/planning/entrees.js";
import DemandeEntree from "../planning/DemandeEntree";
import EntreesSite from "../planning/EntreesSite";
import { peutFaireEntree, estCoordinateur, estRh } from "../../functions/shared/planning/circuit-entrees.js";
import Select from "../Select";
import BoutonsPhoto from "./BoutonsPhoto";
import { CertificatMaladie, OrdresMission, EtiquettesDiscipline } from "./DisciplinePointage";
import { texteRetard } from "../../functions/shared/pointage/discipline.js";
import { montrerMessagePointage } from "./MessagePointage";
import { confirmer, avertir } from "../Dialogues";
import { estAutonome, MOTIF_CAMION_PARTAGE, MESSAGE_SEUL } from "../../functions/shared/pointage/autonome.js";
import { suivreConfigRH } from "../rh/rh-service";
import React, { useEffect, useMemo, useState } from "react";
import { IllustrationPointage } from "../IllustrationsModules";
import {
  User, Loader2, Camera, MapPin, Check, X, Users, Settings, CalendarCheck, Bell, Undo2, UserCheck, AlertTriangle, ClipboardList, Coins, Search,
  Truck, HardHat, Clock, Shuffle, Gauge, MessageSquare, ArrowRightLeft, CalendarDays, ChevronLeft, ChevronRight, ChevronDown,
  Pencil, Trash2, CheckCircle2, AlertCircle, SlidersHorizontal, Headphones, ClipboardCheck, Coffee, Thermometer, Palmtree, Plane, HelpCircle, Sun, Moon, Power, ShieldCheck, UserPlus, Save, Inbox } from "lucide-react";
import { Plus, Wrench, Utensils } from "lucide-react";
import { peutValiderSite, sitesValidesPar, SITE_MOBILE, LIBELLE_SITE_MOBILE, suppleancesActives, estValideurTitulaire } from "../../functions/shared/pointage/validateurs.js";
import { cleSansOrdre } from "../../functions/shared/planning/index.js";
import { Filter, Satellite, Image as ImageIcon, CircleGauge, Info, Building2, DoorOpen, FileCheck2, Briefcase, Send as IconeEnvoi, Layers } from "lucide-react";
import { Bandeau, ChiffreBandeau, Chargement, ChargementZone } from "../habillage";
import { defiler } from "../DetailChiffre";
import { CaseConfirmation, ChoixBoutons } from "../hse/habillageHse";
import MesActivites from "./MesActivites";
import Rations from "./Rations";
import RemiseRations from "./RemiseRations";
import { metierDe, peutValiderActivites, peutAssisterActivites } from "../../functions/shared/activites/index.js";
import { FenetrePanne } from "../maintenance/DeclarerPanne";
import FicheActivite from "../FicheActivite";
import { ficheJourPointage } from "../fiches";
import { habillagePointage } from "./HabillagePointage";
import Logo from "../Logo";
import { BarreBas, EnTeteModule, EnTetePage } from "../habillage";
import BonsTravail from "../bons/BonsTravail";
import ClotureSite from "./ClotureSite";
import ConfirmationReparation from "./ConfirmationReparation";
import PiecesIdentite from "./PiecesIdentite";
import QuestionsEpi from "./QuestionsEpi";
import QuestionsSecurite from "./QuestionsSecurite";
import { libelleQuestion } from "../../functions/shared/pointage/securite.js";
import AnnonceCamions from "./AnnonceCamions";
import { SITUATIONS_SUR_SITE } from "../../functions/shared/pointage/cloture.js";
import Remplacements, { FenetreRemplacer } from "../remplacements/Remplacements";
import { peutDesigner } from "../../functions/shared/remplacements.js";
import VerrouModule from "../VerrouModule";
import { suivreUtilisateurs, suivreSitesAjoutes, messageErreur, appeler } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  SITUATIONS, MOTIFS_CHOIX_SANS_CAMION, MOTIF_TRAVAIL, MOTIF_BENNAGE, MOTIF_COMMISSION, MOTIF_VILLA, MOTIF_BACHAGE, RATION_BACHAGE, MAX_JOURS_COMMISSION, FENETRE_COMMISSION_JOURS, ETATS_JOUR, situationsDuSite, situationsPour, estSuperviseurFonction, estNonChauffeur, estSiege, SIEGE, SITUATIONS_SIEGE, situationDe, controlerDeclaration, horloge, clePersonne,
  cadenceRappels, resumeJour, bilanEquipe, MESSAGE_ARRIVEE_FIN, nettoyerEquipe, ETATS_SOIR, soirAttendu, soirOuvert, veilleDe, finDeVeillePossible, HEURE_LIMITE_VEILLE, controlerFinDeJournee, ecartCompteur,
  participantsDe, attendusTous, avecComptes, sitesVisiblesPointage, estAdministratif, avecSuperviseurs, avecChauffeursDuPersonnel, membreConnecte, lecteurPointage, dernierSite, estResponsableNomme, avecCoordinateurs, MESSAGE_RATION_PANNE, MESSAGE_VERITE_COMPTEUR, MOTIF_PANNE,
  QUESTION_JOURNEE, QUESTION_EMPECHE, REPONSES_JOURNEE, MOTIFS_PANNE_SOIR, MOTIFS_ARRET_SOIR, AUTRE_MOTIF_SOIR, nettoyerJourneeSoir,
  photoAgentExigee, MESSAGE_PHOTO_AGENT, photoDeLaPersonne,
} from "../../functions/shared/pointage/index.js";
import { estCoursier, posteCoursier, peutConfirmerPresenceCoursier } from "../../functions/shared/coursiers/index.js";
import { suivreConfigOps, suivreAffectations } from "../operations/operations-service";
import { sitePrefere } from "../sitePrefere";
import { vueMonSite } from "../../functions/shared/pointage/mon-site.js";
import { rapprochementPointage } from "../../functions/shared/operations/index.js";
import { jourAvecAttente } from "../../functions/shared/pointage/attente.js";
import { nuitPermise, regleNuit, controlerService, serviceExige, SITUATIONS_NUIT, premierJourPasse, JOURS_MAX_PASSE, journeePointee, libelleHoraire, dateDuService, SITUATIONS_SECOND_SERVICE, secondServicePossible, autreService, estPorteChar } from "../../functions/shared/pointage/jour-nuit.js";
import { peutCorrigerPointage, peutSupprimerPointage, correctionPointage, estGestionnairePointage, correctionAuteur, texteReste, correctionSuperviseurPossible, annulationAuteur } from "../../functions/shared/pointage/correction.js";
import { pointer, suivreAttente, synchroniserPointage, retirerAttente } from "./attente-service";
import { ENGINS, REGISTRE, FAMILLES, getEngin, listeVivante } from "../data/parc";
import { estVehiculeSuperviseur } from "../../functions/shared/maintenance/vehicules-service.js";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { Carte, Champ, Fenetre, Visionneuse, classeChamp, formatDateHeure } from "../caisse/ui";
import { activerPushTelephone, pushActifPour } from "../push";
import {
  suivreConfigPointage, suivreEquipes, suivreMesJours, suivreJoursDuJour, suivreAlertesJours, envoyerPhotoPointage, positionPonctuelle, commandePointage,
  lireAffectationOps,
} from "./pointage-service";

const heureDe = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dateFr = (iso) => iso.split("-").reverse().join("/");

/** Étiquette de l'état d'une journée */
// v379 (maquettes de David du 11/12/2026) : étiquette à icône ; « Confirmée » pleine en vert, les autres teintées
const ICONES_ETAT_JOUR = { attendu: AlertTriangle, declaree: Clock, validee: Check, retournee: Undo2, non_renseignee: AlertTriangle };
function EtatJour({ etat, grand = false }) {
  const e = ETATS_JOUR[etat] || ETATS_JOUR.attendu;
  const I = ICONES_ETAT_JOUR[etat] || AlertTriangle;
  const plein = etat === "validee";
  return (
    <span className={`inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-full font-bold leading-4 ${grand ? "px-3 py-1 text-xs" : "px-2 py-0.5 text-[10.5px]"} ${plein ? "text-white shadow-sm bg-gradient-to-r from-emerald-600 to-emerald-700" : "border"}`}
      style={plein ? undefined : { backgroundColor: `${e.couleur}1A`, borderColor: `${e.couleur}40`, color: etat === "declaree" ? "#D97706" : e.couleur }}>
      <I className={grand ? "w-4 h-4" : "w-3 h-3"} strokeWidth={plein ? 3 : 2} />{e.libelle}
    </span>
  );
}

/** Icône de la fonction : engin (casque), conducteur / chauffeur (camion), sinon une personne */
function IconeFonction({ fonction }) {
  const f = String(fonction || "");
  const I = /bulldo|pelle|niveleu|engin|op[ée]rateur|chargeu|compact/i.test(f) ? HardHat : /chauff|conduct/i.test(f) ? CircleGauge : User;
  return <I className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

import { accesPointage, ROLES_RATIONS } from "./acces.js";
export { accesPointage };

export default function PointageApp({ session, onMenu, onToast }) {
  const [configBrute, setConfig] = useState(null);
  // Coordinateurs des Opérations = responsables du Pointage (05/11/2026) ; les Réglages gardent la liste enregistrée
  const [cfgOps, setCfgOps] = useState(null);
  useEffect(() => suivreConfigOps(setCfgOps), []);
  const configBase = useMemo(() => configBrute && avecCoordinateurs(configBrute, cfgOps), [configBrute, cfgOps]);
  const [equipes, setEquipes] = useState([]);
  useEffect(() => suivreConfigPointage(setConfig), []);
  useEffect(() => suivreEquipes(setEquipes), []);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const sites = tousLesSites(sitesAjoutes);
  const admin = session.roleCaisse === "DG" || !!session.support;
  // Liste unique des personnes attendues : les chauffeurs ne sont pas fixes sur un site
  const planning = usePlanning();
  // Valideur « là où il se trouve » (15/12/2026) : son site du jour = son entrée sur site (fiche du planning), comme le serveur
  // Suppléant du valideur absent (16/12/2026) : journées du jour, lues seulement pour un suppléant (même calcul que le serveur)
  const estSuppleant = !!configBase && Object.values(configBase.suppleantsSites || {}).some((l) => (l || []).some((x) => x.uid === session.uid));
  const [joursTitulaires, setJoursTitulaires] = useState([]);
  useEffect(() => (estSuppleant ? suivreJoursDuJour(horloge().date, session.uid, setJoursTitulaires) : undefined), [estSuppleant, session.uid]);
  const config = useMemo(() => {
    if (!configBase) return configBase;
    const avecSup = estSuppleant ? { ...configBase, suppleancesActives: suppleancesActives(configBase, joursTitulaires) } : configBase;
    return avecMobiles(avecSup);
  }, [configBase, estSuppleant, joursTitulaires, planning.docs]); // eslint-disable-line react-hooks/exhaustive-deps
  function avecMobiles(configBase) {
    const mobiles = configBase.validateursSites?.[SITE_MOBILE] || [];
    if (!mobiles.length) return configBase;
    const sitesMobiles = {};
    for (const x of mobiles) {
      const f = planning.docs.find((d) => !d.retire && cleSansOrdre(d.nom) === cleSansOrdre(x.nom));
      if (f?.site) sitesMobiles[x.uid] = f.site;
    }
    return { ...configBase, sitesMobiles };
  }
  // Chauffeurs ajoutés au personnel (Caisse > Paramètres) : attendus tout de suite (même calcul que le serveur)
  const [personnelCaisse, setPersonnelCaisse] = useState(null);
  useEffect(() => suivrePersonnel(setPersonnelCaisse), []);
  const tousLesParticipants = useMemo(() => avecChauffeursDuPersonnel(participantsDe(equipes), personnelCaisse?.personnel || []), [equipes, personnelCaisse]);
  // Comptes reliés par le nom (Planning → Pointage, 04/11/2026) : même calcul que le serveur
  const [comptes, setComptes] = useState([]);
  useEffect(() => suivreUtilisateurs(setComptes), []);
  const [configRH, setConfigRH] = useState(null);
  useEffect(() => suivreConfigRH(setConfigRH), []);
  // Site pilote : seuls ses inscrits au planning sont attendus ; les Réglages gardent la liste entière
  const participants = useMemo(() => avecComptes(avecSuperviseurs(attendusTous(tousLesParticipants, planning.docs), config || {}),
    comptes.map((c) => ({ uid: c.uid || c.id, nom: c.nom, actif: c.actif }))), [tousLesParticipants, planning.docs, config, comptes]);
  // Ma journée : la personne attendue (par son compte), ou le superviseur qui se pointe lui-même
  const moi = config?.actif ? membreConnecte(participants, session, config) : null;
  // Responsables : tous les superviseurs, pour tous les sites (ils changent de site)
  // RH (Mme SOULAMA, 13/12/2026) : lecture de tous les sites et de tout le personnel ; elle ne pointe pas et ne confirme pas
  const rhLecture = estResponsableNomme(session.nom) || (configRH?.habiliteUids || []).includes(session.uid);
  const responsable = admin || ((config?.superviseurUids || []).includes(session.uid) && !rhLecture);
  // RH habilitée : tous les pointages, tous les sites, en lecture (04/11/2026)
  const lecteur = !admin && !responsable && (rhLecture || lecteurPointage(session, configRH?.habiliteUids || []));
  // Réorganisation du 12/12/2026 : chaque service ne voit que le pointage de son site ; RH, Direction (null) : tous les sites
  const sitesPermis = useMemo(() => sitesVisiblesPointage(session, cfgOps, { habiliteUids: configRH?.habiliteUids || [], gestionnaireUids: config?.suppresseurUids || [] }), [session, cfgOps, configRH, config]);
  // Équipe du jour : toujours visible pour la Direction / le support ; pour les superviseurs, une fois en service
  const activites = !!metierDe(session) || peutValiderActivites(session) || peutAssisterActivites(session);
  // Valideur désigné d'un ou plusieurs sites (Mme SOULAMA, 14/12/2026) : confirme les pointages et envoie les rations de ses sites
  const valideur = (config?.validateurUids || []).includes(session.uid);
  const peutValider = (site) => peutValiderSite({ uid: session.uid, direction: admin, general: responsable }, config || {}, site);
  const rations = admin || (!!config?.actif && (responsable || valideur || ROLES_RATIONS.includes(session.roleCaisse)));
  // Demande de David du 09/11/2026 : l'Équipe du jour d'abord (écran d'arrivée), puis Ma journée, les Activités, les Rations
  // « Mon site » (Mme SOULAMA, 13/12/2026) : écran d'arrivée des superviseurs (sites attribués) ; RH et Direction : après l'Équipe du jour
  const equipeVue = admin || lecteur || (responsable && config?.actif);
  // Entrées sur site (13/12/2026) : le superviseur fait l'entrée, le coordinateur puis la RH la valident
  const entrees = !!cfgOps && (peutFaireEntree(session, { cfgOps, cfgPlanning: planning.cfg }) || estCoordinateur(session, cfgOps) || estRh(session, planning.cfg));
  // Bons de travail (13/12/2026) : les superviseurs voient les bons attendus par le service financier
  const bons = admin || (responsable && !!config?.actif) || entrees;
  // Remplacements (15/12/2026) : superviseurs, coordinateur, RH et Direction désignent un remplaçant
  const remplacer = !!cfgOps && (peutDesigner(session, { cfgOps, rhUids: [...(config?.rhUids || []), ...(configRH?.habiliteUids || [])] }) || estResponsableNomme(session.nom));
  const [aRemplacer, setARemplacer] = useState(null);
  const onRemplacer = remplacer ? (p) => setARemplacer(p) : null;
  const vues = (sitesPermis ? [equipeVue && "monsite", entrees && "entrees", equipeVue && "equipe"] : [equipeVue && "equipe", equipeVue && "monsite", entrees && "entrees"])
    .concat([bons && "bons", remplacer && "remplacements", moi && "jour", activites && "activites", rations && "rations", admin && "reglages"]).filter(Boolean);
  const [vue, setVue] = useVuePersistante("pointage", null);
  // Demande de ration proposée à la fin du pointage (13/12/2026) : ouvre les Rations sur le site et le jour pointés
  const [presetRation, setPresetRation] = useState(null);
  const versRations = rations ? (p) => { setPresetRation({ ...p, n: Date.now() }); setVue("rations"); } : null;
  const vueActive = vues.includes(vue) ? vue : vues[0] || null;
  // Équipe du jour et Réglages : code personnel à chaque ouverture du module (Direction et support dispensés)
  const [ouvert, setOuvert] = useState(!!session.support || session.roleCaisse === "DG");
  const verrou = (vueActive === "equipe" || vueActive === "monsite" || vueActive === "reglages" || (vueActive === "rations" && (responsable || valideur))) && !ouvert;
  const [enLigne, setEnLigne] = useState(navigator.onLine);
  useEffect(() => {
    const maj = () => setEnLigne(navigator.onLine);
    window.addEventListener("online", maj); window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  if (!config) {
    return <Chargement />;
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Habillage du 13/11/2026 (2e maquette de David) : en-tete bleu nuit arrondi, trait orange, compte en pastille */}
      <EnTeteModule module="POINTAGE" session={session} onMenu={onMenu} />

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {vueActive && <EnTetePage {...(PAGES_POINTAGE[vueActive] || PAGES_POINTAGE.jour)} decor={<IllustrationPointage />} />}
        {!vueActive && (
          <Carte><p className="text-sm text-slate-700">Le pointage n’est pas encore en service pour vous.</p></Carte>
        )}
        {vueActive === "jour" && <MaJournee session={session} config={config} sites={sites} administratif={estAdministratif(moi) || estAdministratif(session)} superviseur={estSuperviseurFonction(moi ? moi.fonction : session.poste)} fonction={moi ? moi.fonction : session.poste} categorie={moi ? moi.categorie : session.categorie} onToast={onToast} />}
        {vueActive === "activites" && <MesActivites session={session} onToast={onToast} />}
        {verrou && !enLigne && (vueActive === "equipe" || vueActive === "monsite") && <AssisteHorsLigne session={session} participants={participants} sites={sites} onToast={onToast} />}
        {!enLigne && vueActive === "rations" && <RemiseRations session={session} enLigne={false} sites={sites} sitesPilotes={config.sitesPilotes} onToast={onToast} />}
        {verrou && (enLigne || (vueActive !== "equipe" && vueActive !== "monsite" && vueActive !== "rations")) && <VerrouModule session={session} module="pointage" titre={vueActive === "monsite" ? "Mon site" : vueActive === "equipe" ? "Équipe du jour" : vueActive === "rations" ? "Rations" : "Réglages du pointage"} onOuvert={() => setOuvert(true)} onToast={onToast} />}
        {!verrou && (vueActive === "equipe" || vueActive === "monsite") && (!config.actif || !participants.length) && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {!participants.length ? <><b>Aucune personne attendue.</b> Ajoutez-les dans Réglages → « Personnes attendues », puis « Enregistrer la liste ».</> : null}
            {participants.length > 0 && !config.actif ? <><b>Pointage arrêté.</b> Cochez « Pointage en service » dans Réglages, puis « Enregistrer les réglages ».</> : null}
          </div>
        )}
        {!verrou && vueActive === "equipe" && <EquipeDuJour config={config} session={session} admin={admin || lecteur} lecture={lecteur} peutValider={peutValider} sitesValides={valideur ? sitesValidesPar(config, session.uid) : []} sitesPermis={sitesPermis} participants={participants} sites={sites} onToast={onToast} onDemandeRation={versRations} onRemplacer={onRemplacer} />}
        {!verrou && vueActive === "monsite" && <EquipeDuJour config={config} key="monsite" monSite session={session} admin={admin || lecteur} lecture={lecteur} peutValider={peutValider} sitesValides={valideur ? sitesValidesPar(config, session.uid) : []} sitesPermis={sitesPermis} participants={participants} sites={sites} onToast={onToast} onDemandeRation={versRations} onRemplacer={onRemplacer} />}
        {vueActive === "bons" && <BonsTravail session={session} onToast={onToast} onRemplacer={onRemplacer} />}
        {vueActive === "remplacements" && <Remplacements session={session} onToast={onToast} />}
        {aRemplacer && <FenetreRemplacer {...aRemplacer} onClose={() => setARemplacer(null)} onToast={onToast} onFait={() => { setARemplacer(null); setVue("remplacements"); }} />}
        {vueActive === "entrees" && <EntreesSite session={session} onToast={onToast} enTete={false} siteDefaut={sitePrefere()} />}
        {!verrou && enLigne && vueActive === "rations" && <Rations session={session} sites={sites} sitesPilotes={config.sitesPilotes} preset={presetRation} onToast={onToast} />}
        {!verrou && vueActive === "reglages" && <Reglages config={configBrute} participants={tousLesParticipants} attendus={participants.length} onToast={onToast} />}
      </main>

      {vues.length > 1 && (
        <BarreBas items={vues.map((v) => {
          const [I, l] = { monsite: [Building2, "Mon site"], entrees: [DoorOpen, "Entrées"], bons: [FileCheck2, "Bons"], remplacements: [UserPlus, "Remplacer"], jour: [CalendarCheck, "Ma journée"], activites: [ClipboardList, "Activités"], rations: [Coins, "Rations"], equipe: [Users, "Équipe du jour"], reglages: [Settings, "Réglages"] }[v];
          return { id: v, Icone: I, libelle: l, actif: vueActive === v, onClick: () => setVue(v) };
        })} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Mon site (13/12/2026)
/** Sections de « Mon site » : à pointer, pointés ici, attendus ici mais pointés ailleurs, en congé */
function SectionsMonSite({ vms, site, filtrer, carte }) {
  const blocs = [
    ["a-pointer", "Pas encore pointé", "Attendus à " + site + " aujourd'hui, sans pointage", AlertTriangle, "text-red-700 bg-red-50 border-red-200", vms.aPointer],
    ["pointes-ici", "Ont pointé sur le site", "À confirmer d'abord, puis confirmés", ClipboardCheck, "text-emerald-800 bg-emerald-50 border-emerald-200", vms.pointes],
    ["ailleurs", "Attendus ici, pointés ailleurs", "Le site déclaré au pointage n'est pas " + site, MapPin, "text-amber-800 bg-amber-50 border-amber-200", vms.ailleurs],
  ];
  return (
    <div className="space-y-4">
      {blocs.map(([id, titre, sous, I, teinte, liste]) => {
        const l = filtrer(liste);
        if (!liste.length && id === "ailleurs") return null;
        return (
          <section key={id} id={id} className="space-y-2 scroll-mt-24">
            <div className={`rounded-2xl border px-3 py-2 flex items-center gap-2.5 ${teinte}`}>
              <I className="w-5 h-5 shrink-0" />
              <span className="flex-1 min-w-0"><span className="block text-sm font-black">{titre}</span><span className="block text-[11px] opacity-80">{sous}</span></span>
              <span className="text-lg font-black font-chiffres tabular-nums">{liste.length}</span>
            </div>
            {l.length ? <ul className="space-y-2.5">{l.map(carte)}</ul> : (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />{liste.length ? "Aucun nom ne correspond à la recherche." : id === "a-pointer" ? "Tout le monde a pointé." : "Personne pour l'instant."}</div>
            )}
          </section>
        );
      })}
      {vms.conges.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
          <div className="text-xs font-black text-emerald-900 flex items-center gap-1.5"><Palmtree className="w-4 h-4" /> En congé ({vms.conges.length})</div>
          <div className="flex flex-wrap gap-1">{vms.conges.map((m) => <span key={m.cle} className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800 mot-entier">{m.nom}</span>)}</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Pointage assisté sans réseau
/** Sans réseau, le code personnel ne peut pas être vérifié : la liste du jour reste fermée, seule la saisie est possible */
// En-tête de chaque écran (habillage du 09/11/2026)
const PAGES_POINTAGE = {
  equipe: { Icone: Users, titre: "Équipe du jour", sousTitre: "Qui est là, sur quel site, qui reste à pointer ou à confirmer" },
  monsite: { Icone: Building2, titre: "Mon site", sousTitre: "Qui a pointé sur mon site, qui ne l'a pas encore fait" },
  bons: { Icone: FileCheck2, titre: "Bons de travail", sousTitre: "Bons attendus par le service financier, avec le décompte" },
  remplacements: { Icone: UserPlus, titre: "Remplacements", sousTitre: "Désigner un remplaçant du même métier, les moins sollicités d'abord ; transport à compléter" },
  entrees: { Icone: DoorOpen, titre: "Entrées sur site", sousTitre: "Le superviseur fait l'entrée, le coordinateur puis la RH la valident" },
  jour: { Icone: CalendarCheck, titre: "Ma journée", sousTitre: "Pointer le matin et le soir, voir si c'est confirmé" },
  activites: { Icone: ClipboardList, titre: "Mes activités", sousTitre: "Ce que vous avez fait aujourd'hui, à faire valider" },
  rations: { Icone: Coins, titre: "Rations", sousTitre: "Droits du jour, lots à payer et remise sur site" },
  reglages: { Icone: Settings, titre: "Réglages du pointage", sousTitre: "Mise en service, heures et personnes attendues" },
};
/** Nom en majuscule initiale (« SUPPORT TECHNIQUE » → « Support Technique ») pour la pastille du compte */
const nomAffiche = (n) => String(n || "").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (x) => x.toUpperCase());
// Habillage du 09/11/2026 : icône et couleur de chaque situation (apparence seulement)
const LOOK_SITUATION = {
  en_fonction_camion: [Truck, "bg-ls-blue-600"], sans_camion: [HardHat, "bg-sky-500"], demi_journee: [Clock, "bg-indigo-500"], mixte: [Shuffle, "bg-violet-500"],
  repos: [Coffee, "bg-teal-500"], malade: [Thermometer, "bg-rose-500"], conge: [Palmtree, "bg-emerald-500"], mission: [Plane, "bg-amber-500"], autre: [HelpCircle, "bg-slate-500"],
};
// Précision courte sous le nom de la tuile (une ligne) ; le libellé complet s'affiche sous la grille une fois choisi
const AIDE_SITUATION = {
  en_fonction_camion: "Camion / engin", sans_camion: "Sur site", demi_journee: "Sur site", mixte: "Siège, site, trajet",
  repos: "Sur site", malade: "Arrêt", conge: "Ou permission", mission: "Déplacement", autre: "À préciser",
};
/** Étape numérotée d'un formulaire */
const Etape = ({ n, titre, fait, children }) => (
  <div className="space-y-2">
    <div className="flex items-center gap-2">
      <span className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${fait ? "bg-emerald-600 text-white" : "bg-ls-blue-700 text-white"}`}>{fait ? <Check className="w-3.5 h-3.5" /> : n}</span>
      <span className="text-sm font-black text-slate-800">{titre}</span>
    </div>
    {children}
  </div>
);
function AssisteHorsLigne({ session, participants, sites, onToast }) {
  const [cle, setCle] = useState("");
  const m = participants.find((x) => x.cle === cle);
  return (
    <div className="space-y-3">
      <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <b>Pas de réseau.</b> Vous pouvez pointer pour une personne sans téléphone. Le pointage restera sur votre téléphone : au retour du réseau, ouvrez l'Équipe du jour et envoyez-le avec votre code personnel.
      </div>
      <Select value={cle} onChange={(e) => setCle(e.target.value)} className={classeChamp} aria-label="Personne">
        <option value="">Choisir la personne…</option>
        {participants.map((x) => <option key={x.cle} value={x.cle}>{x.nom}</option>)}
      </Select>
      {m && <FormSituation key={m.cle} uid={session.uid} donnees={{ cle: m.cle }} assiste administratif={estAdministratif(m)} superviseur={estSuperviseurFonction(m.fonction)} nonChauffeur={estNonChauffeur(m)} nomPersonne={m.nom} sites={sites} onToast={onToast} onFini={() => setCle("")} />}
    </div>
  );
}

// ---------------------------------------------------------------- Ma journée
export function MaJournee({ session, config, sites, administratif = false, superviseur: superviseurProp, fonction, categorie, onToast, onTransport = null }) {
  // Superviseur (16/12/2026) : sans camion, confirmé d'office par sa localisation
  const superviseur = superviseurProp ?? estSuperviseurFonction(session?.poste);
  // Personnel non chauffeur (26/12/2026) : maintenanciers, débâcheurs… (fonction et catégorie de la personne)
  const nonChauffeur = !superviseur && estNonChauffeur({ fonction: fonction ?? session?.poste, categorie: categorie ?? session?.categorie });
  // Service Maintenance (26/12/2026) : ration seulement avec pointage du matin et du soir, et au moins une saisie dans la journée
  const maintenance = estServiceMaintenance({ fonction: fonction ?? session?.poste, categorie: categorie ?? session?.categorie });
  const { date } = horloge();
  const cle = clePersonne({ uid: session.uid });
  const [jours, setJours] = useState(null);
  useEffect(() => suivreMesJours(session.uid, setJours), [session.uid]);
  // Hors connexion : les déclarations gardées sur le téléphone s'affichent comme si elles étaient parties
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const miennes = attente.filter((e) => !e.assiste);
  const jour = jourAvecAttente((jours || []).find((j) => j.date === date) || null, miennes, date);
  const etat = jour?.etat || "attendu";
  const [modifier, setModifier] = useState(false);
  // Correction de son propre pointage dans les 2 heures (18/12/2026) ; l'écran se met à jour chaque minute
  const [minute, setMinute] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setMinute(Date.now()), 60000); return () => clearInterval(t); }, []);
  const correction = jour?.declaration?.recuLe && !jour?.enAttente ? correctionAuteur(jour, session.uid, minute) : { ok: false };
  // Annulation par son auteur dans les 2 heures (25/12/2026, réseau instable) ; une déclaration encore sur le téléphone se retire
  const annulation = jour?.id && jour?.declaration?.recuLe && !jour?.enAttente ? annulationAuteur(jour, session.uid, minute) : { ok: false };
  const annuler = async () => {
    if (!(await confirmer("Votre pointage du jour sera annulé. Vous pourrez pointer de nouveau ensuite.", { titre: "Annuler mon pointage ?", ok: "Annuler mon pointage", danger: true }))) return;
    try { await commandePointage("annulerMonPointage", { id: jour.id }); setModifier(false); onToast("Pointage annulé : vous pouvez pointer de nouveau"); }
    catch (e) { onToast(e?.message || "Annulation impossible", "err"); }
  };
  const retirerDeLaFile = async (e) => {
    if (!(await confirmer("Ce pointage n'est pas encore parti. Il sera retiré de ce téléphone et ne sera pas envoyé.", { titre: "Retirer ce pointage ?", ok: "Retirer", danger: true }))) return;
    try { await retirerAttente(session.uid, e.id); onToast("Pointage retiré de ce téléphone"); } catch { onToast("Retrait impossible", "err"); }
  };
  const [notif, setNotif] = useState(() => pushActifPour(session.uid));
  // Lien avec les Opérations : le site d'affectation est proposé ; un écart sera signalé au responsable
  const [affOps, setAffOps] = useState(null);
  useEffect(() => { lireAffectationOps(session.nom).then(setAffOps); }, [session.nom]);
  const rappro = rapprochementPointage(affOps, null);
  const debut = heureDe(cadenceRappels(config)[0]);
  const soir = heureDe(cadenceRappels(config, "soir")[0]);
  const etatSoir = jour?.soir?.etat || "attendu";
  const [modifierSoir, setModifierSoir] = useState(false);
  // Service de nuit (08/11/2026) : la fin de service de la veille se pointe le lendemain matin, jusqu'à midi
  const jourVeille = (jours || []).find((j) => j.date === veilleDe(date));
  const finVeille = finDeVeillePossible() && soirOuvert(jourVeille) ? jourVeille : null;
  const [panne, setPanne] = useState(false);
  const [ficheJour, setFicheJour] = useState(null);
  const [secondOuvert, setSecondOuvert] = useState(false);

  const activer = async () => {
    try { await activerPushTelephone({ uid: session.uid, nom: session.nom, sujets: ["pointage"] }); setNotif(true); onToast("✅ Rappels de pointage activés sur ce téléphone"); }
    catch (e) { onToast("❌ " + (e?.message || "Activation impossible"), "err"); }
  };

  return (
    <div className="space-y-4">
      {!notif && typeof Notification !== "undefined" && (
        <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 p-3 flex items-start gap-3">
          <Bell className="w-5 h-5 text-ls-blue-700 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-2">
            <p className="text-sm text-ls-blue-900">Recevez les rappels de pointage sur ce téléphone : le matin à {debut} et le soir à {soir}.</p>
            <button onClick={activer} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold">Activer les rappels</button>
          </div>
        </div>
      )}
      {miennes.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>{miennes.length} pointage(s) gardé(s) sur ce téléphone.</b> Ils partiront seuls au retour du réseau. Gardez l'application installée et ne vous déconnectez pas avant l'envoi.
          <ul className="mt-2 space-y-1.5">
            {miennes.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/70 border border-amber-200 px-2.5 py-1.5">
                <span className="text-xs mot-entier">{e.type === "declarerFinDeJournee" ? "Fin de journée" : "Situation du jour"} · {dateFr(e.date)} à {new Date(e.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
                <button type="button" onClick={() => retirerDeLaFile(e)} className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border-2 border-red-200 text-red-700 text-xs font-bold"><Trash2 className="w-3.5 h-3.5" /> Retirer</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Carte titre={`Ma situation du ${dateFr(date)}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-sm font-bold text-slate-700">{jour?.site || "Site à indiquer"}</span>
          <EtatJour etat={etat} />
        </div>
        {jour?.situation && <p className="text-sm text-slate-800"><b>{situationDe(jour.situation)?.libelle}</b> — {resumeJour(jour)}</p>}
        {jour?.declaration?.assiste && <p className="text-xs text-slate-500">Pointé par {jour.declaration.par?.nom} ({jour.declaration.motifAssistance})</p>}
        {etat === "retournee" && jour?.decision?.motif && <p className="text-sm font-bold text-red-700">Retournée par {jour.decision.par?.nom} : {jour.decision.motif}</p>}
        {etat === "validee" && <p className="text-sm text-emerald-700 font-bold">{jour.decision?.auto ? `Confirmée d'office : ${jour.decision.motif}.` : `Confirmée par ${jour.decision?.par?.nom}.`}</p>}
        {etat === "declaree" && jour?.confirmationAuto && !jour.confirmationAuto.auto && <p className="text-xs font-bold text-amber-800">Superviseur : {jour.confirmationAuto.raison}. La journée sera confirmée par le valideur du site.</p>}
        {(jour?.tentatives || []).map((t) => <p key={t.id} className="text-xs font-bold text-amber-800">⚠ Pointage hors connexion non retenu : {t.motif}</p>)}
      </Carte>
      {jour && <DemandeRation jour={jour} onToast={onToast} />}
      {(etat === "attendu" || etat === "non_renseignee" || etat === "retournee") ? (
        <FormSituation uid={session.uid} onToast={onToast} onFini={() => setModifier(false)} donnees={{ cle }} sites={sites} administratif={administratif} superviseur={superviseur} nonChauffeur={nonChauffeur} maintenance={maintenance} nomPlanning={session.nom}
          siteParDefaut={jour?.site || (rappro && !rappro.transit ? rappro.siteAffecte : "") || dernierSite(jours)} siteAffecte={rappro && !rappro.transit ? rappro.siteAffecte : ""}
          siteImpose={estCoursier(session) ? SIEGE : ""} />
      ) : correction.ok && modifier ? (
        // Correction par son auteur dans les 2 heures (18/12/2026)
        <FormSituation uid={session.uid} onToast={onToast} onFini={() => setModifier(false)} donnees={{ cle, corriger: true }} sites={sites} administratif={administratif} superviseur={superviseur} nonChauffeur={nonChauffeur} nomPlanning={session.nom}
          siteParDefaut={jour?.site || ""} siteAffecte={rappro && !rappro.transit ? rappro.siteAffecte : ""} siteImpose={estCoursier(session) ? SIEGE : ""} corriger onAnnuler={() => setModifier(false)} />
      ) : etat === "declaree" || correction.ok ? (
        // Une seule fois par jour (13/12/2026) ; en cas d'erreur, correction par soi-même dans les 2 heures (18/12/2026)
        <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600 space-y-2">
          <p className="flex items-start gap-2"><Info className="w-4 h-4 shrink-0 text-ls-blue-600" />Vous êtes pointé(e) pour aujourd'hui{jour?.service === "nuit" ? " (service de nuit)" : ""}. {correction.ok ? "Une erreur ? Vous pouvez corriger votre pointage vous-même pendant 2 heures." : "En cas d'erreur, demandez à votre responsable de corriger la journée."}</p>
          {correction.ok && <BoutonCorriger reste={correction.reste} onClick={() => setModifier(true)} />}
          {annulation.ok && <BoutonAnnulerPointage reste={annulation.reste} onClick={annuler} />}
        </div>
      ) : null}
      {/* Porte-char (15/12/2026) : service de jour et service de nuit le même jour, enregistrés à part */}
      {jour && etat !== "retournee" && (jour.second?.situation && jour.second.etat !== "retournee" ? (
        <Carte titre={`Second service (${jour.second.service === "nuit" ? "nuit" : "jour"})`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-sm text-slate-800"><b>{situationDe(jour.second.situation)?.libelle}</b> — {resumeJour({ ...jour.second, date: jour.date })}</span>
            <EtatJour etat={jour.second.etat} />
          </div>
          {soirAttendu(jour.second) && (jour.second.soir?.etat !== "declaree"
            ? <FormFinDeJournee uid={session.uid} jour={{ ...jour.second, date: jour.date }} donnees={{ cle, second: true }} onToast={onToast} />
            : <p className="text-xs text-emerald-700 font-bold">Fin du second service pointée.</p>)}
        </Carte>
      ) : secondServicePossible({ ...jour, fonction: jour.fonction || session.poste }) && (
        secondOuvert
          ? <FormSituation uid={session.uid} onToast={onToast} onFini={() => setSecondOuvert(false)} donnees={{ cle, second: true }} serviceImpose={autreService(jour)} sites={sites} nomPlanning={session.nom} siteParDefaut={jour.site} />
          : <button onClick={() => setSecondOuvert(true)} className="w-full py-3 rounded-xl border-2 border-indigo-300 bg-indigo-50 text-indigo-900 font-bold text-sm flex items-center justify-center gap-2">
              {autreService(jour) === "nuit" ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />} Déclarer mon second service ({autreService(jour) === "nuit" ? "nuit" : "jour"}, porte-char)
            </button>
      ))}
      {/* Maladie (31/12/2026) : certificat médical à joindre dans les 48 heures */}
      <CertificatMaladie jours={jours || []} onToast={onToast} />
      {/* Ordres de mission du siège (31/12/2026) : les miens, et « Donner un ordre » pour un responsable */}
      <OrdresMission onToast={onToast} />
      {/* Avenant V94 (§2, T01) : la panne déclarée ici crée le ticket unique dans la Maintenance */}
      <button onClick={() => setPanne(true)} className="w-full py-3 rounded-xl border-2 border-red-300 bg-red-50 text-red-800 font-bold text-sm flex items-center justify-center gap-2">
        <AlertTriangle className="w-5 h-5" /> Déclarer une panne / un problème
      </button>
      {ficheJour && <FicheActivite fiche={ficheJourPointage({ ...ficheJour, nom: session.nom })} habillage={habillagePointage({ ...ficheJour, nom: session.nom })} auteur={session.nom} onClose={() => setFicheJour(null)} />}
      {panne && <FenetrePanne vehicule={jour?.details?.vehicule || ""} site={jour?.site || ""} chauffeurDefaut={session?.nom || ""} onToast={onToast} onClose={() => setPanne(false)} />}
      {finVeille && (
        <Carte titre={`Fin de service du ${dateFr(finVeille.date)} (service de nuit)`}>
          <p className="text-xs text-slate-600">Votre service d'hier n'est pas encore fermé : pointez le compteur de fin avant {HEURE_LIMITE_VEILLE} h.</p>
          <FormFinDeJournee uid={session.uid} jour={finVeille} donnees={{ cle, veille: true }} onToast={onToast} onTransport={onTransport} />
        </Carte>
      )}
      {soirAttendu(jour) && (
        <Carte titre={`Fin de journée (pointage du soir, à partir de ${soir})`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-sm text-slate-700">{jour.soir?.etat === "declaree" ? resumeJour(jour) : "Pas encore pointée"}</span>
            <EtatSoir etat={etatSoir} />
            <PastilleJournee journee={jour.soir?.journee} vehicule={jour.soir?.changement?.vehicule || jour.details?.vehicule} site={jour.site} chauffeur={jour.nom} />
          </div>
          {etatSoir !== "declaree" || modifierSoir ? (
            <FormFinDeJournee uid={session.uid} jour={jour} donnees={{ cle }} onToast={onToast} onFini={() => setModifierSoir(false)} onTransport={onTransport} />
          ) : (
            <button onClick={() => setModifierSoir(true)} className="w-full py-2 rounded-xl border-2 border-slate-300 bg-white font-bold text-sm text-slate-700">Corriger ma fin de journée</button>
          )}
        </Carte>
      )}
      <Carte titre="Mes derniers jours">
        {jours === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !jours.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun pointage pour l’instant.</p> : (
          <ul className="space-y-1.5 [&>li]:rounded-xl [&>li]:border [&>li]:border-slate-200 [&>li]:bg-white [&>li]:px-3">
            {jours.map((j) => (
              <li key={j.id} onClick={() => setFicheJour(j)} className="py-2 flex items-center justify-between gap-2 text-sm cursor-pointer hover:bg-slate-50">
                <span className="min-w-0"><b>{dateFr(j.date)}</b> <span className="text-slate-600">{resumeJour(j) || "—"}</span></span>
                <EtatJour etat={j.etat} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

/** Étiquette de l'état du pointage du soir */
/** Journée complète confirmée le soir (15/12/2026) : bon attendu, ou journée non complète avec son motif */
function PastilleJournee({ journee, vehicule = "", site = "", chauffeur = "" }) {
  if (!journee) return null;
  // v535 : une panne signalée en fin de journée se touche pour voir la panne
  if (!journee.complete && journee.panne && vehicule) {
    return (
      <button type="button" onClick={() => ouvrirPanne({ immat: vehicule, info: { site, cause: journee.motif === "Autre (à préciser)" ? journee.precision : journee.motif, chauffeur, source: "Fin de journée du chauffeur" } })}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-800 border border-red-200 mot-entier hover:bg-red-100">
        <AlertTriangle className="w-3 h-3" />Pas de bon · panne : {journee.motif === "Autre (à préciser)" ? journee.precision : journee.motif} · voir la panne ›
      </button>
    );
  }
  return journee.complete
    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"><Check className="w-3 h-3" />Journée complète · bon attendu</span>
    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 mot-entier"><AlertTriangle className="w-3 h-3" />Pas de bon · {journee.panne ? "panne" : "arrêt"} : {journee.motif === "Autre (à préciser)" ? journee.precision : journee.motif}</span>;
}

function EtatSoir({ etat }) {
  const e = ETATS_SOIR[etat] || ETATS_SOIR.attendu;
  return <span className="inline-flex items-center shrink-0 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold leading-5 text-white shadow-sm" style={{ backgroundColor: e.couleur }}>{e.libelle}</span>;
}

/**
 * Pointage du soir : compteur de fin pour un véhicule (≥ départ ; inchangé avec un motif), photo
 * obligatoire. Par la personne, ou par un responsable (motif obligatoire).
 */
const s0vehicule = (jour) => !!situationDe(jour?.situation)?.vehicule;

export function FormFinDeJournee({ uid, jour, donnees, regularisation = false, assisteAutonome = false, assiste = false, nomPersonne = "", onToast, onFini, onTransport = null }) {
  const [v, setV] = useState({ compteurFin: "", motifEcart: "", commentaire: "", motifAssistance: "" });
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState(null);
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState("");
  // Changement de camion pendant la journée (13/11/2026) : remise de l'ancien, prise du nouveau, fin sur le nouveau
  const [changer, setChangerBrut] = useState(false);
  // Journée complète confirmée le soir (Mme SOULAMA, 15/12/2026) : question obligatoire avec un camion, motif dans une
  // liste et « cela vous a-t-il empêché de faire la journée complète ? » en cas de panne ou d'arrêt ; kilométrage facultatif
  const [jr, setJr] = useState({ reponse: "", motif: "", precision: "", empeche: null });
  const setJ = (k, x) => setJr((y) => ({ ...y, [k]: x, ...(k === "reponse" ? { motif: "", precision: "", empeche: null } : {}) }));
  const journee = s0vehicule(jour) ? nettoyerJourneeSoir(jr) : null;
  const panne = !!journee && !journee.complete;
  const setChanger = (x) => setChangerBrut(x);
  const [ch, setCh] = useState({ vehicule: "", compteurRemise: "", compteurPrise: "" });
  const setC = (k, x) => setCh((y) => ({ ...y, [k]: x }));
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const s = situationDe(jour?.situation);
  const h0 = jour?.details?.unite === "h";
  const uniteNouveau = getEngin(ch.vehicule)?.compteur === "h" ? "h" : "km";
  const changement = changer ? { ...ch, unite: uniteNouveau } : null;
  const h = changer ? uniteNouveau === "h" : h0;
  const borne = changer ? Number(ch.compteurPrise) : Number(jour?.details?.compteur);
  const distance = changer
    ? (ch.compteurRemise !== "" && ch.compteurPrise !== "" && v.compteurFin !== "" && Number(ch.compteurRemise) >= Number(jour.details?.compteur) && Number(v.compteurFin) >= Number(ch.compteurPrise)
      ? Number(ch.compteurRemise) - Number(jour.details?.compteur) + Number(v.compteurFin) - Number(ch.compteurPrise) : null)
    : (v.compteurFin !== "" && Number(v.compteurFin) >= Number(jour?.details?.compteur) ? Number(v.compteurFin) - Number(jour.details?.compteur) : null);
  useEffect(() => { positionPonctuelle().then(setGps); }, []);
  const choisirPhoto = async (file, depuisGalerie = false) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  // Tongon (17/12/2026) : fin de journée par la personne elle-même, photo en direct, position dans la zone du site
  const autonomeSoir = estAutonome(jour?.site, jour?.date || horloge().date) && !(regularisation && assiste && donnees?.datePassee) && !(assisteAutonome && assiste);
  const erreurs = [...controlerFinDeJournee({ ...v, changement, ...(s?.vehicule ? { journee: jr } : {}), photo: photo ? { url: "x" } : null }, jour, { assiste, administratif: estSuperviseurFonction(jour?.fonction) }),
    ...(autonomeSoir && assiste ? [MESSAGE_SEUL] : []), ...(autonomeSoir && !photo ? ["Prenez une photo en direct pour pointer votre fin de journée."] : [])];
  const egal = !panne && s?.vehicule && v.compteurFin !== "" && Number(v.compteurFin) === borne && (!changer || Number(ch.compteurRemise) === Number(jour.details?.compteur));
  const envoyer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    try {
      const donneesSoir = { ...donnees, ...v, ...(changement ? { changement } : {}), ...(s?.vehicule ? { journee: jr } : {}), gps: gps || null, photoGalerie: galerie };
      setEnvoi("Enregistrement…");
      // Pointage du soir assisté : la journée du matin doit être connue du serveur, le réseau reste obligatoire
      if (assiste) {
        await commandePointage("declarerFinDeJournee", { ...donneesSoir, photo: await envoyerPhotoPointage(photo), heureAppareil: Date.now() });
        onToast(`Fin de journée de ${nomPersonne} enregistrée`);
      } else {
        const { enAttente, resultat } = await pointer({ uid, type: "declarerFinDeJournee", data: donneesSoir, photo });
        if (!enAttente && journee && !journee.complete) onToast("✅ Fin de journée enregistrée : tout le monde est prévenu");
        // Message de fin de service : « Bonne soirée ! » (v495)
        await montrerMessagePointage({ sorte: "soir", horsLigne: !!enAttente, lignes: [["Site", jour?.site || ""],
          ...(s?.vehicule && jr ? [["Journée", jr.reponse === "oui" ? "Complète, sans panne" : "Avec un problème signalé"]] : [])] });
        // Tongon (17/12/2026) : le soir du 12e jour de travail, proposer la demande de transport pour quitter le site
        const p = resultat?.proposerTransport;
        if (p) {
          const oui = await confirmer(`C'était votre ${p.rang}e jour de travail sur ${p.site} : votre rotation est terminée. À partir de demain, vous ne pourrez plus faire de demande de ration. Voulez-vous faire maintenant votre demande de transport pour quitter le site ?`,
            { titre: "Fin de votre rotation", ok: "Faire ma demande de transport" });
          if (oui && onTransport) onTransport();
          else if (oui) onToast("Ouvrez « Mon espace » puis « Mon transport » (Départ en repos).", "info");
        }
      }
      onFini?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(""); }
  };
  // Superviseur (Mme SOULAMA, 16/12/2026) : le soir, il confirme d'abord les camions de son site qui ont travaillé
  // Responsable des opérations (M. KAMARA, 16/12/2026) : même étape que les superviseurs, d'après son rôle dans les Opérations
  const siteTravail = !assiste && !donnees?.second && !donnees?.veille && jour?.site && jour.site !== "Hors site" && !estSiege(jour.site) ? jour.site : "";
  const [roleOps, setRoleOps] = useState(false);
  useEffect(() => {
    if (!siteTravail || estSuperviseurFonction(jour?.fonction)) return;
    appeler("apercuAnnonce", { site: siteTravail }).then((r) => setRoleOps(!!r.role)).catch(() => {});
  }, [siteTravail]);
  const siteSup = siteTravail && (estSuperviseurFonction(jour?.fonction) || roleOps) ? siteTravail : "";
  return (
    <div className="space-y-4">
      {siteSup && (
        <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50/50 p-3 space-y-2">
          <div className="text-sm font-black text-[#0B1E45] flex items-center gap-1.5"><Truck className="w-5 h-5 text-ls-blue-700" />Avant de valider votre journée : les camions de {siteSup}</div>
          <p className="text-xs text-slate-600">Confirmez chaque camion et engin qui a travaillé aujourd'hui (journée complète ou demi-journée). Les bons attendus suivent ; la Direction, le service financier et la RH sont prévenus.</p>
          <ClotureSite site={siteSup} date={jour.date} onToast={onToast} compact />
        </div>
      )}
      {s?.vehicule && (
        <Etape n={1} titre="Votre journée" fait={!!journee && (journee.complete || (!!journee.motif && journee.empeche !== null))}>
          <p className="text-sm font-black text-ls-blue-900">{QUESTION_JOURNEE}</p>
          <ChoixBoutons options={REPONSES_JOURNEE.map((r) => [r.k, r.libelle, r.k === "oui" ? Check : r.k === "panne" ? AlertTriangle : Clock])} value={jr.reponse} onChange={(x) => setJ("reponse", x)} colonnes={1} couleur={jr.reponse === "oui" ? "vert" : "orange"} />
          {(jr.reponse === "panne" || jr.reponse === "arret") && (
            <div className="space-y-2 rounded-2xl border-2 border-amber-200 bg-amber-50/60 p-2.5">
              <Champ label={jr.reponse === "panne" ? "Motif de la panne" : "Motif de l'arrêt"} requis>
                <Select value={jr.motif} onChange={(e) => setJ("motif", e.target.value)} className={classeChamp}>
                  <option value="">Choisir…</option>
                  {(jr.reponse === "panne" ? MOTIFS_PANNE_SOIR : MOTIFS_ARRET_SOIR).map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </Champ>
              {jr.motif === AUTRE_MOTIF_SOIR && (
                <Champ label="Précisez" requis><input value={jr.precision} onChange={(e) => setJ("precision", e.target.value)} className={classeChamp} /></Champ>
              )}
              <p className="text-sm font-black text-ls-blue-900">{QUESTION_EMPECHE}</p>
              <ChoixBoutons options={[["non", "Non, j'ai fait ma journée", Check], ["oui", "Oui, journée non complète", X]]} value={jr.empeche === true ? "oui" : jr.empeche === false ? "non" : ""} onChange={(x) => setJ("empeche", x === "oui")} colonnes={2} couleur={jr.empeche ? "orange" : "vert"} />
            </div>
          )}
          {journee?.complete && (
            <p className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 flex gap-2"><CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              Un bon sera attendu pour ce travail : {jour.details?.vehicule} · {String(jour.date || "").split("-").reverse().join("/")} · {jour.site}.</p>
          )}
          {journee && !journee.complete && journee.empeche === true && (
            <p className="rounded-2xl border-2 border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              Pas de bon pour cette journée : il apparaîtra en grisé avec le motif. {journee.panne ? `Tout le monde sera prévenu et la panne entre dans la Maintenance. ${MESSAGE_RATION_PANNE}` : "Votre superviseur sera informé."}</p>
          )}
        </Etape>
      )}
      {s?.vehicule && (
        <Etape n={2} titre={h ? "Horamètre de fin (facultatif)" : "Kilométrage de fin (facultatif)"} fait={distance !== null && (!egal || v.motifEcart.trim().length > 0)}>
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white p-3 flex items-center gap-3 shadow-sm">
            <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Gauge className="w-5 h-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] font-bold text-white/80">Départ de la journée</div>
              <div className="text-lg font-black leading-tight">{jour.details?.compteur} {h0 ? "h" : "km"}</div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-black whitespace-nowrap flex items-center gap-1"><Truck className="w-3.5 h-3.5" />{jour.details?.vehicule}</span>
          </div>
          <CaseConfirmation checked={changer} onChange={setChanger} couleur="bleu" titre="J'ai changé de camion pendant la journée"
            detail={`Vous avez laissé ${jour.details?.vehicule || "ce camion"} et terminé la journée sur un autre`} />
          {changer ? (
            <div className="space-y-2">
              <Champ label={`${h0 ? "Horamètre" : "Kilométrage"} de ${jour.details?.vehicule} quand vous l'avez laissé (${h0 ? "h" : "km"})`} requis>
                <input type="number" inputMode="numeric" min="0" value={ch.compteurRemise} onChange={(e) => setC("compteurRemise", e.target.value)} className={classeChamp} />
              </Champ>
              <div className="rounded-2xl border-2 border-ls-blue-100 bg-ls-blue-50/50 p-2.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><ArrowRightLeft className="w-4 h-4" />Nouveau camion</div>
                <Champ label="Camion / engin pris" requis>
                  <Select value={ch.vehicule} onChange={(e) => setC("vehicule", e.target.value)} className={classeChamp}>
                    <option value="">Choisir…</option>
                    {OPTIONS_ENGINS.map((g) => (
                      <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
                    ))}
                  </Select>
                </Champ>
                {ch.vehicule && <DernierReleve vehicule={ch.vehicule} saisie={ch.compteurPrise} peutCorriger={assiste} onToast={onToast} />}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Champ label={`${h ? "Horamètre" : "Kilométrage"} quand vous l'avez pris (${h ? "h" : "km"})`} requis>
                    <input type="number" inputMode="numeric" min="0" value={ch.compteurPrise} onChange={(e) => setC("compteurPrise", e.target.value)} className={classeChamp} />
                  </Champ>
                  <Champ label={`${h ? "Horamètre" : "Kilométrage"} de fin (${h ? "h" : "km"})`} requis>
                    <input type="number" inputMode="numeric" min="0" value={v.compteurFin} onChange={(e) => set("compteurFin", e.target.value)} className={`${classeChamp} font-black`} />
                  </Champ>
                </div>
              </div>
            </div>
          ) : (
            <Champ label={h ? "Horamètre de fin (h), facultatif" : "Kilométrage de fin (km), facultatif"}>
              <input type="number" inputMode="numeric" min="0" value={v.compteurFin} onChange={(e) => set("compteurFin", e.target.value)} className={`${classeChamp} text-lg font-black`} />
            </Champ>
          )}
          {distance !== null && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold"><Check className="w-3.5 h-3.5" />{h0 ? "Durée" : "Distance"} de la journée : {distance} {h0 ? "h" : "km"}{changer ? " (deux camions)" : ""}</p>
          )}
          <p className="text-[11px] font-bold text-red-700 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />Le soir, votre fin de journée est obligatoire pour avoir droit à la ration. Le compteur est facultatif, mais il aide la Maintenance (vidanges) ; s'il est saisi, il doit être exact. {MESSAGE_VERITE_COMPTEUR}</p>
          {egal && (
            <Champ label="Compteur inchangé : pourquoi ?" requis>
              <input value={v.motifEcart} onChange={(e) => set("motifEcart", e.target.value)} placeholder="ex. Attente du chargement, pas de déplacement" className={classeChamp} />
            </Champ>
          )}
        </Etape>
      )}
      {/* Siège = administratif (14/12/2026) : pas de photo sans camion */}
      {(autonomeSoir || !(!s?.vehicule && (estSiege(jour?.site) || estSuperviseurFonction(jour?.fonction)))) && (
      <Etape n={s?.vehicule ? 3 : 1} titre={autonomeSoir ? "Photo en direct (obligatoire à Tongon)" : s?.vehicule ? "Photo du compteur" : "Photo sur place"} fait={!!photo}>
        <BoutonsPhoto photo={photo} galerie={false} onChoix={choisirPhoto} cameraSeule />
        {apercu && <img src={apercu} alt="" className="w-full max-h-48 object-contain rounded-2xl bg-slate-100 border border-slate-200" />}
      </Etape>
      )}
      <Etape n={s?.vehicule ? 4 : (estSiege(jour?.site) || estSuperviseurFonction(jour?.fonction)) ? 1 : 2} titre="Commentaire (facultatif)" fait={v.commentaire.trim().length > 0}>
        <div className="relative">
          <MessageSquare className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={v.commentaire} onChange={(e) => set("commentaire", e.target.value)} placeholder="Un mot sur la journée" aria-label="Commentaire" className={`${classeChamp} pl-9`} />
        </div>
      </Etape>
      {assiste && (
        <Champ label="Pourquoi pointez-vous pour cette personne ?" requis>
          <input value={v.motifAssistance} onChange={(e) => set("motifAssistance", e.target.value)} className={classeChamp} />
        </Champ>
      )}
      {erreurs.length > 0 && <p className={`text-xs font-bold text-red-700 ${/pas possible/.test(erreurs[0]) ? "rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2" : ""}`}>{erreurs[0]}</p>}
      <p className={`text-xs flex items-center gap-1.5 rounded-xl px-3 py-2 ${gps ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-500"}`}>
        <MapPin className="w-3.5 h-3.5 shrink-0" /> {gps === undefined ? "Position en cours…" : gps ? `Position enregistrée (± ${Math.round(gps.precision || 0)} m)` : "Position non disponible (facultative)"}
      </p>
      <button onClick={envoyer} disabled={erreurs.length > 0 || !!envoi}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Moon className="w-5 h-5" />} {envoi || (assiste ? `Pointer la fin de journée de ${nomPersonne}` : "Pointer ma fin de journée")}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Formulaire de situation
const OPTIONS_ENGINS = listeVivante(() => FAMILLES.map((f) => ({ famille: f.label, engins: ENGINS.filter((e) => e.famille === f.id && e.compteur) })).filter((g) => g.engins.length));

/**
 * Dernier relevé connu du véhicule choisi (demande d'un superviseur du 08/11/2026) : s'il a été mal saisi, le compteur du
 * jour est refusé ; un responsable (pointage assisté) peut alors le corriger ici, avec la bonne valeur et un motif.
 */
function DernierReleve({ vehicule, saisie, peutCorriger, onToast }) {
  const [releve, setReleve] = useState(undefined);
  const [corriger, setCorriger] = useState(false);
  const [valeur, setValeur] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const lire = () => commandePointage("dernierCompteurPointage", { vehicule }).then((r) => setReleve(r?.releve || null)).catch(() => setReleve(null));
  useEffect(() => { setReleve(undefined); setCorriger(false); lire(); }, [vehicule]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!releve) return null;
  const u = releve.unite === "h" ? "h" : "km";
  const plusPetit = saisie !== "" && Number(saisie) < releve.valeur && releve.date < horloge().date;
  const valider = async () => {
    if (valeur === "" || motif.trim().length < 4) { onToast("Indiquez la bonne valeur et le motif", "err"); return; }
    setEnvoi(true);
    try {
      const r = await commandePointage("corrigerDernierCompteur", { vehicule, valeur: Number(valeur), motif });
      onToast(`Relevé corrigé : ${r.ancienne} → ${r.valeur} ${u}`);
      setCorriger(false); setValeur(""); setMotif(""); await lire();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <div className={`rounded-lg border p-2 space-y-2 text-xs ${plusPetit ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"}`}>
      <p className="text-slate-700">
        Dernier relevé de ce véhicule : <b>{releve.valeur} {u}</b>{releve.date ? ` le ${releve.date.split("-").reverse().join("/")}` : ""}
        {releve.fin ? " (fin de journée)" : ""}{releve.nom ? `, ${releve.nom}` : ""}
        {releve.corrige ? <span className="block text-[11px] text-slate-500">Corrigé par {releve.corrige.par?.nom} ({releve.corrige.ancienne} → {releve.corrige.nouvelle})</span> : null}
      </p>
      {plusPetit && <p className="font-bold text-red-700">Votre saisie est inférieure à ce relevé. S'il a été mal saisi, {peutCorriger ? "corrigez-le ci-dessous." : "demandez à votre superviseur de le corriger."}</p>}
      {peutCorriger && !corriger && (
        <button type="button" onClick={() => setCorriger(true)} className="font-bold text-ls-orange-700 underline">Ce relevé est faux : le corriger</button>
      )}
      {peutCorriger && corriger && (
        <div className="space-y-2">
          <Champ label={`Bonne valeur du relevé du ${releve.date.split("-").reverse().join("/")} (${u})`} requis>
            <input type="number" inputMode="numeric" min="0" value={valeur} onChange={(e) => setValeur(e.target.value)} className={classeChamp} />
          </Champ>
          <Champ label="Motif de la correction" requis>
            <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Compteur mal lu sur la photo" className={classeChamp} />
          </Champ>
          <div className="flex gap-2">
            <button type="button" onClick={() => setCorriger(false)} className="flex-1 py-2 rounded-xl border border-slate-300 font-bold text-slate-700">Annuler</button>
            <button type="button" onClick={valider} disabled={envoi} className="flex-1 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">{envoi ? "…" : "Corriger le relevé"}</button>
          </div>
          <p className="text-[11px] text-slate-500">La journée du relevé est corrigée aussi ; l'ancienne valeur, votre nom et le motif restent dans l'historique.</p>
        </div>
      )}
    </div>
  );
}

/**
 * Déclaration de la situation du jour. `donnees.cle` = personne pointée ; `assiste` = le responsable
 * pointe pour elle (motif obligatoire). Photo obligatoire (décision du 14/10/2026), GPS facultatif.
 */
/** Bouton « Annuler mon pointage » avec le temps qui reste (25/12/2026) */
export function BoutonAnnulerPointage({ reste, onClick, libelle = "Annuler mon pointage" }) {
  return (
    <button type="button" onClick={onClick} className="w-full py-2.5 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-sm font-black flex items-center justify-center gap-2">
      <Trash2 className="w-4 h-4" />{libelle}<span className="font-bold text-[11px] bg-red-50 rounded-full px-2 py-0.5">encore {texteReste(reste)}</span>
    </button>
  );
}
/** Bouton « Corriger mon pointage » avec le temps qui reste (18/12/2026) */
export function BoutonCorriger({ reste, onClick, libelle = "Corriger mon pointage" }) {
  return (
    <button type="button" onClick={onClick} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm">
      <Pencil className="w-4 h-4" />{libelle}<span className="font-bold text-[11px] bg-white/25 rounded-full px-2 py-0.5">encore {texteReste(reste)}</span>
    </button>
  );
}

export function FormSituation({ uid, donnees, regularisation = false, assisteAutonome = false, assiste = false, administratif = false, superviseur = false, nonChauffeur = false, maintenance = false, nomPersonne = "", nomPlanning = "", sites = [], siteParDefaut = "", siteAffecte = "", siteImpose = "", datePassee = "", serviceImpose = "", corriger = false, onAnnuler = null, onToast, onFini }) {
  // Second service d'un porte-char (15/12/2026) : l'autre service, une situation de travail
  const second = donnees?.second === true;
  const [v, setV] = useState({ site: siteImpose || siteParDefaut, precisionSite: "", situation: "", vehicule: "", compteur: "", motif: "", superviseurCommission: "", camionPartage: "", lieu: "", commentaire: "", motifAssistance: "", service: serviceImpose || "" });
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState(null);
  // Tongon (17/12/2026) : photo de l'immatriculation pour la ration de 5 000 F
  const [immat, setImmat] = useState(null);
  const [apercuImmat, setApercuImmat] = useState(null);
  // Photo de l'agent prise en direct (18/12/2026), sur tous les sites
  const [agent, setAgent] = useState(null);
  const [apercuAgent, setApercuAgent] = useState(null);
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState("");
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const s = situationDe(v.situation);
  const unite = getEngin(v.vehicule)?.compteur === "h" ? "h" : "km";
  useEffect(() => { positionPonctuelle().then(setGps); }, []);
  // Poste attribué par un échange entre deux chauffeurs (v613) : camion et service proposés
  const [poste, setPoste] = useState(null);
  useEffect(() => {
    const nom = nomPersonne || nomPlanning;
    if (second || datePassee || corriger || superviseur || administratif || !nom) return;
    appeler("monPosteChauffeur", { nom, cle: donnees?.cle || "" }).then((r) => {
      const a = r?.attribue;
      if (!a) return;
      setPoste(a);
      setV((y) => ({ ...y, vehicule: y.vehicule || a.camion || "", service: y.service || (serviceImpose ? "" : a.service || "") }));
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => apercu && URL.revokeObjectURL(apercu), [apercu]);
  // Écart avec le planning de la RH (09/11/2026) : localisation obligatoire
  const casesPlanning = useCasesPlanning();
  const ecart = ecartPlanning(casesPlanning, nomPersonne || nomPlanning, datePassee || horloge().date, v.situation, v.site);
  // Service de nuit : Tongon, Fonondara (13/12/2026), Tongon Machine et PFO Soubré pour le porte-char (14/12/2026) ; jamais jour et nuit le même jour
  const nuitPossible = nuitPermise(v.site);
  useEffect(() => { if (!nuitPossible && v.service === "nuit" && !serviceImpose) set("service", ""); }, [nuitPossible]);
  // « Travail de jour » ou « Travail de nuit » à choisir pour toute situation de travail (13/12/2026)
  const choixService = serviceExige(v.situation);
  // Nuit à PFO Soubré : porte-char seulement (14/12/2026) : famille du véhicule choisi
  const erreurService = controlerService({ service: v.service, site: v.site, situation: v.situation, famille: regleNuit(v.site)?.famille ? (getEngin(v.vehicule)?.famille || "") : undefined });
  // Entrées de site par la RH (12/12/2026) : pas de pointage sur un site où la RH n'a pas fait entrer la personne
  const planningEntree = usePlanning();
  const sansEntree = planningEntree.pret ? controleEntree({ cfg: planningEntree.cfg, index: planningEntree.index, nom: nomPersonne || nomPlanning, site: v.site, situation: v.situation }) : null;
  // Réorganisation du 12/12/2026 : localisation obligatoire pour tous, pointage assisté compris
  const sansLocalisation = gps !== undefined && !gps;
  const relocaliser = () => { setGps(undefined); positionPonctuelle(15000).then(setGps); };
  // Annonce du matin des camions (16/12/2026) : superviseurs et responsable des opérations, sur un site de travail
  const [annonceOk, setAnnonceOk] = useState(true);
  // Réparation à confirmer (16/12/2026) : camion pointé déclaré réparé, ou dernier chauffeur d'un camion réparé
  const [repReponses, setRepReponses] = useState({});
  const [repOk, setRepOk] = useState(true);
  const avecReparation = !second && !datePassee;
  // Pièces d'identité (16/12/2026) : CNI et permis réclamés au pointage ; bloquant à partir du 22/12/2026
  const [piecesOk, setPiecesOk] = useState(true);
  const avecPieces = !second && !datePassee;
  // ÉPI (20/12/2026) : questions du mois, obligatoires avant le pointage au travail (hors siège)
  const [epiRep, setEpiRep] = useState({ reponses: {}, taille: "" });
  const [epiOk, setEpiOk] = useState(true);
  const avecEpi = !second && !datePassee && !corriger;
  const [secuRep, setSecuRep] = useState({ reponses: {}, note: "" });
  const [secuOk, setSecuOk] = useState(true);
  const avecAnnonce = !assiste && !second && !datePassee && !!v.site && v.site !== "Hors site" && SITUATIONS_SUR_SITE.includes(v.situation);
  useEffect(() => { if (!avecAnnonce) setAnnonceOk(true); }, [avecAnnonce]);

  const choisirPhoto = async (file, depuisGalerie = false) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  const choisirAgent = async (file) => {
    if (!file) return;
    try { const b = await compresserImage(file); setAgent(b); setApercuAgent(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  const choisirImmat = async (file) => {
    if (!file) return;
    try { const b = await compresserImage(file); setImmat(b); setApercuImmat(URL.createObjectURL(b)); } catch { onToast("Photo illisible", "err"); }
  };
  // Siège = administratif (14/12/2026) : ni camion, ni repos sur site, ni motif, ni photo
  const siege = estSiege(v.site);
  // Pointage autonome à Tongon (Mme SOULAMA, 17/12/2026) : seul, photo de soi en direct, immatriculation pour 5 000 F,
  // position dans la zone du site ; journée confirmée d'office
  // Régularisation d'un jour passé à Tongon (19/12/2026) : Direction, support, gestionnaires des pointages
  const autonome = estAutonome(v.site, datePassee || horloge().date) && !(regularisation && assiste && datePassee) && !(assisteAutonome && assiste); // Landry (21/12/2026)
  useEffect(() => { if (siege && v.situation && !SITUATIONS_SIEGE.includes(v.situation)) set("situation", ""); }, [siege]);
  // Superviseur (Mme SOULAMA, 16/12/2026) : il travaille sans camion ; ni motif ni photo, la localisation fait foi
  const sup = superviseur && !second;
  // Personnel non chauffeur (26/12/2026) : « Au travail sur le site », sans la question des chauffeurs (motif posé d'office)
  const nonCh = nonChauffeur && !sup && !second;
  // Au siège, pas de travail de nuit : « Travail de jour » choisi d'office
  useEffect(() => { if (siege && choixService && !v.service) set("service", "jour"); }, [siege, choixService]);
  // Photo de l'agent (Mme SOULAMA, 18/12/2026) : sur tous les sites sauf Tongon, où la photo du pointage est déjà la sienne
  const avecPhotoAgent = !autonome && photoAgentExigee({ situation: v.situation, date: datePassee || horloge().date, passe: !!datePassee, second });
  const erreurs = [...controlerDeclaration({ ...v, unite, photo: photo || (siege && agent) ? { url: "x" } : null, gps: gps || null }, { assiste, administratif: administratif || siege, superviseur: sup, nonChauffeur: nonCh, registre: REGISTRE }), ...(erreurService ? [erreurService] : []),
    ...(autonome && s && assiste ? [MESSAGE_SEUL] : []),
    ...(autonome && s && !photo ? ["Prenez une photo de vous, en direct."] : []),
    ...(autonome && s?.vehicule && !immat ? ["Prenez en direct la photo de l'immatriculation du camion (obligatoire pour la ration de 5 000 F)."] : []),
    ...(avecPhotoAgent && !agent ? [MESSAGE_PHOTO_AGENT] : [])];

  const envoyer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    if (corriger && !navigator.onLine) { onToast("La correction d'un pointage demande le réseau. Réessayez avec une connexion.", "err"); return; }
    try {
      const declaration = {
        ...donnees, situation: v.situation, vehicule: v.vehicule, compteur: v.compteur, unite, motif: v.motif, ...(v.motif === MOTIF_COMMISSION ? { superviseurCommission: v.superviseurCommission } : {}),
        ...(v.motif === MOTIF_CAMION_PARTAGE ? { camionPartage: v.camionPartage } : {}), lieu: v.lieu,
        commentaire: v.commentaire, motifAssistance: v.motifAssistance, gps: gps || null, site: v.site, precisionSite: v.site === "Hors site" ? v.precisionSite : "", photoGalerie: galerie,
        ...(choixService ? { service: v.service, ...(v.service === "nuit" ? { nuit: true } : {}) } : {}), ...(datePassee ? { datePassee } : {}),
        ...(avecReparation && Object.values(repReponses).some((x) => ["oui", "non"].includes(x?.reponse))
          ? { reparations: Object.fromEntries(Object.entries(repReponses).filter(([, x]) => ["oui", "non"].includes(x?.reponse))) } : {}),
        ...(avecEpi && Object.keys(epiRep.reponses || {}).length ? { epi: epiRep } : {}),
        ...(avecEpi && Object.keys(secuRep.reponses || {}).length ? { securite: secuRep } : {}),
      };
      setEnvoi("Enregistrement…");
      const { enAttente, resultat } = await pointer({ uid, type: "declarerSituation", data: declaration, photo, photoImmat: autonome && s?.vehicule ? immat : null, photoAgent: avecPhotoAgent ? agent : null, assiste, nomPersonne });
      if (enAttente) { if (assiste || second || corriger) onToast(assiste ? `📴 Situation de ${nomPersonne} gardée sur ce téléphone` : "📴 Situation gardée sur ce téléphone : envoi au retour du réseau"); }
      else if (corriger) onToast(assiste ? `✅ Pointage de ${nomPersonne} corrigé` : "✅ Pointage corrigé.");
      else if (second || assiste) onToast(second ? "✅ Second service enregistré" : `Situation de ${nomPersonne} enregistrée${datePassee ? ` (${dateFr(datePassee)})` : ""}`);
      // Message de confirmation avec la pensée du jour (v495, demande de Mme SOULAMA du 18/12/2026)
      if (!assiste && !second && !corriger) {
        montrerMessagePointage({ sorte: "matin", horsLigne: !!enAttente, ...(maintenance ? { rappel: <>Ration du jour : entrez <b>vous-même vos travaux</b> dans l'application pendant la journée, puis pointez votre <b>fin de journée</b> ce soir. Sans saisie ou sans fin de journée, pas de ration.</> } : {}), lignes: [["Site", v.site === "Hors site" && v.precisionSite ? `Hors site (${v.precisionSite})` : v.site],
          ["Situation", situationDe(v.situation)?.libelle], ["Camion", v.vehicule || ""], ...(v.service === "nuit" ? [["Service", "Travail de nuit"]] : []),
          ...(resultat?.retard ? [["Retard", texteRetard(resultat.retard)]] : [])] });
      }
      if (resultat?.vehiculeEnPanne) await avertir(resultat.message, { titre: "Véhicule en panne" });
      onFini?.({ site: v.site, date: datePassee || horloge().date, nuit: v.service === "nuit" });
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally { setEnvoi(""); }
  };

  return (
    <Carte titre={corriger ? (assiste ? `Corriger le pointage de ${nomPersonne}` : "Corriger mon pointage") : second ? `${assiste ? `${nomPersonne} : second` : "Mon second"} service (${serviceImpose === "nuit" ? "nuit" : "jour"})` : assiste ? `Pointer pour ${nomPersonne}` : "Déclarer ma situation"}>
      {corriger && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 space-y-1.5">
          <p className="flex items-start gap-2"><Pencil className="w-4 h-4 shrink-0" />Refaites le pointage avec les bonnes informations : il remplacera le précédent. Tous les contrôles sont refaits (photo, position, compteur).</p>
          {onAnnuler && <button type="button" onClick={onAnnuler} className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900">Annuler la correction</button>}
        </div>
      )}
      {second && <p className="rounded-2xl border-2 border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900">Porte-char : service de jour et service de nuit le même jour. Ce second service est enregistré à part, avec sa propre fin de service et sa propre confirmation.</p>}
      {!second && !datePassee && (
        <p className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 px-3 py-2 text-xs font-bold text-ls-blue-900 flex items-start gap-2">
          <Clock className="w-4 h-4 shrink-0 text-ls-blue-600" />{assiste ? "Rappelez-lui : pointer son arrivée maintenant, et sa fin de service avant de partir. Sans les deux, la journée n'est pas complète." : MESSAGE_ARRIVEE_FIN}
        </p>
      )}
      {avecPieces && <PiecesIdentite cle={assiste ? donnees?.cle || "" : ""} onEtat={setPiecesOk} onToast={onToast} />}
      {datePassee && (
        <p className="rounded-2xl border-2 border-violet-300 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-900 flex items-start gap-2">
          <CalendarDays className="w-5 h-5 shrink-0 text-violet-600" />Jour passé : pointage du {dateFr(datePassee)}, enregistré comme fait après coup par vous.
        </p>
      )}
      <Etape n={1} titre={datePassee ? `Site où la personne était le ${dateFr(datePassee)}` : "Site où vous êtes aujourd’hui"} fait={!!v.site}>
      <div className="space-y-1">
        {siteImpose ? (
          <p className="rounded-xl border-2 border-ls-blue-200 bg-ls-blue-50 px-3 py-2.5 text-sm font-black text-ls-blue-800 flex items-center gap-2">
            <Building2 className="w-4 h-4 shrink-0" />{siteImpose}<span className="font-semibold text-[11px] text-ls-blue-700">· coursier : départ toujours du siège</span>
          </p>
        ) : (
        <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={`${classeChamp} ${v.site ? "" : "!border-red-400 !bg-red-50"}`}>
          <option value="">Choisir le site…</option>
          {sites.map((x) => <option key={x}>{x}</option>)}
        </Select>
        )}
        {v.site === "Hors site" && (
          <input value={v.precisionSite} onChange={(e) => set("precisionSite", e.target.value)} placeholder="Où êtes-vous ? ex. Korhogo, garage Sangaré"
            className={`${classeChamp} ${v.precisionSite.trim().length >= 3 ? "" : "!border-red-400 !bg-red-50"}`} aria-label="Précisez où vous êtes" />
        )}
        {!siteImpose && <span className="block text-[11px] font-normal text-slate-500">Obligatoire pour tous, même au siège (« Siège LS »). Hors site : précisez où vous êtes.</span>}
        {siteImpose && <span className="block text-[11px] font-normal text-slate-500">Votre présence au siège est confirmée par Mme YTE FATIMAH KPILE (RH).</span>}
        <DemandeEntree refus={sansEntree} origine={assiste ? "pointage assisté" : "pointage"} onToast={onToast} />
        {siteAffecte && !siege && <span className="block text-[11px] font-normal text-slate-500">Site d'affectation (Opérations) : {siteAffecte}</span>}
        {siteAffecte && v.site && !siege && v.site !== siteAffecte && (
          <span className="block text-xs font-bold text-amber-800">Différent de votre affectation : l'écart sera signalé à votre responsable.</span>
        )}
      </div>
      </Etape>
      <Etape n={2} titre="Situation du jour" fait={!!v.situation}>
      {/* Grille régulière 3 × 3 : tuiles de même taille, contenu centré ; le libellé complet du choix s'affiche dessous */}
      <div className="grid grid-cols-3 auto-rows-fr gap-2">
        {situationsPour(v.site, sup).filter((x) => !second || SITUATIONS_SECOND_SERVICE.includes(x.k)).map((x0) => {
          // Au siège, « Sur site sans camion » s'appelle « Au bureau » ; pour un superviseur, « Supervision »
          const x = siege && x0.k === "sans_camion" ? { ...x0, court: "Au bureau", libelle: "Au bureau (travail administratif)" }
            : sup && x0.k === "sans_camion" ? { ...x0, court: "Supervision", libelle: "Supervision du site (sans camion)" }
            : nonCh && x0.k === "sans_camion" ? { ...x0, court: "Au travail", libelle: "Au travail sur le site (sans camion)" }
            : sup && x0.k === "en_fonction_camion" ? { ...x0, court: "Véhicule de service", libelle: "Avec le véhicule de service des superviseurs (MAZDA, MITSUBISHI, JAC)" } : x0;
          const [I, fond] = siege && x.k === "sans_camion" ? [Briefcase, "bg-ls-blue-600"] : LOOK_SITUATION[x.k] || [HelpCircle, "bg-slate-500"];
          const pris = v.situation === x.k;
          const horsNuit = false;
          return (
            <button key={x.k} type="button" onClick={() => set("situation", x.k)} aria-pressed={pris} title={x.libelle} disabled={horsNuit}
              className={`relative h-full min-h-[96px] px-1.5 py-2.5 rounded-2xl border-2 flex flex-col items-center justify-center text-center gap-1.5 transition-all disabled:opacity-35 ${pris ? "border-ls-orange-500 bg-ls-orange-50 shadow-md" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
              <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-sm ${fond}`}><I className="w-5 h-5" /></span>
              <span className={`block w-full text-[13px] sm:text-sm font-black leading-tight ${pris ? "text-ls-orange-800" : "text-slate-800"}`}>{x.court}</span>
              {(siege && x.k === "sans_camion" ? "Siège" : sup && ["sans_camion", "en_fonction_camion"].includes(x.k) ? "Superviseur" : AIDE_SITUATION[x.k]) && <span className="block w-full text-[10.5px] sm:text-[11px] leading-tight text-slate-500 truncate">{siege && x.k === "sans_camion" ? "Siège" : sup && ["sans_camion", "en_fonction_camion"].includes(x.k) ? "Superviseur" : AIDE_SITUATION[x.k]}</span>}
              {pris && <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white flex items-center justify-center"><Check className="w-3 h-3" /></span>}
            </button>
          );
        })}
      </div>
      {s && s.libelle !== s.court && (
        <p className="mt-2 rounded-xl bg-ls-orange-50 border border-ls-orange-200 px-3 py-2 text-xs font-bold text-ls-orange-900 text-center">{siege && s.k === "sans_camion" ? "Au bureau (travail administratif)" : sup && s.k === "sans_camion" ? "Supervision du site (sans camion)" : nonCh && s.k === "sans_camion" ? "Au travail sur le site (sans camion)" : sup && s.k === "en_fonction_camion" ? "Avec le véhicule de service des superviseurs (MAZDA, MITSUBISHI, JAC)" : s.libelle}</p>
      )}
      {sup && !siege && <p className="mt-2 text-[11px] text-slate-600 text-center">Superviseur : sans camion, ou avec le véhicule de service (MAZDA, MITSUBISHI, JAC). {assiste ? "La journée reste à confirmer par le valideur du site." : "Votre journée est confirmée d'office si votre position est dans la zone du site."}</p>}
      {siege && <p className="mt-2 text-[11px] text-slate-500 text-center">Au siège : personnel administratif. Ni camion, ni travail de nuit, ni fin de journée à pointer. Une photo ou la localisation suffit.</p>}
      </Etape>
      {choixService && !siege && (
        <div className="space-y-1.5">
          <span className="block text-xs font-bold text-[#0B1E45]">Travail de jour ou de nuit ? <span className="text-red-600">*</span></span>
          <div className={`grid ${nuitPossible && !serviceImpose ? "grid-cols-2" : "grid-cols-1"} gap-2`} role="group" aria-label="Travail de jour ou de nuit">
            {[["jour", "Travail de jour", Sun, "from-amber-400 to-amber-500"], ["nuit", "Travail de nuit", Moon, "from-indigo-700 to-indigo-500"]]
              .filter(([k]) => (serviceImpose ? k === serviceImpose : k === "jour" || nuitPossible)).map(([k, l, I, deg]) => {
                const pris = v.service === k;
                return (
                  <button key={k} type="button" onClick={() => set("service", k)} aria-pressed={pris}
                    className={`py-2.5 rounded-2xl border-2 flex items-center justify-center gap-2 text-sm font-black transition ${pris ? `border-transparent bg-gradient-to-r ${deg} text-white shadow-md` : v.service ? "border-slate-200 bg-white text-slate-700" : "border-red-300 bg-red-50 text-slate-700"}`}>
                    <I className="w-4 h-4 shrink-0" />
                    <span className="flex flex-col items-center leading-tight">{l}{libelleHoraire(v.site, k) && <span className={`text-[11px] font-bold ${pris ? "text-white/90" : "text-slate-500"}`}>{libelleHoraire(v.site, k)}</span>}</span>
                  </button>
                );
              })}
          </div>
          {v.service === "nuit" && !datePassee && (() => { const h = horloge(); const d = dateDuService({ date: h.date, minutes: h.minutes, service: "nuit", site: v.site }); return d !== h.date
            ? <span className="block rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-[11px] font-bold text-indigo-900">La nuit a commencé hier à 18 h : ce pointage comptera pour la nuit du {dateFr(d)}.</span> : null; })()}
          <span className="block text-[11px] text-slate-500">À choisir à chaque pointage. Le travail de nuit existe seulement à Tongon, Tongon Machine, Fonondara et PFO Soubré (porte-char). Une personne ne se pointe qu'une fois par jour : de jour <b>ou</b> de nuit.</span>
        </div>
      )}
      {s && <div className="flex items-center gap-2 pt-1"><span className="w-6 h-6 rounded-full bg-ls-blue-700 text-white text-[11px] font-black flex items-center justify-center">3</span><span className="text-sm font-black text-slate-800">Détails</span></div>}

      {poste && (
        <div className="rounded-xl border border-purple-200 bg-purple-50 p-2.5 text-xs text-purple-900 flex items-start gap-2">
          <ArrowRightLeft className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Échange de postes{poste.avec ? ` avec ${poste.avec}` : ""} depuis le {String(poste.depuis || "").split("-").reverse().join("/")} : {[poste.camion && `camion ${poste.camion}`, poste.service && `travail de ${poste.service}`].filter(Boolean).join(", ")}.</span>
        </div>
      )}
      {s?.vehicule && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label={sup ? "Véhicule de service" : "Camion / engin"} requis>
            <Select value={v.vehicule} onChange={(e) => set("vehicule", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>
              {(sup ? [{ famille: "Véhicules de service des superviseurs", engins: ENGINS.filter((e) => estVehiculeSuperviseur(e.id, REGISTRE)) }] : OPTIONS_ENGINS).map((g) => (
                <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
              ))}
            </Select>
          </Champ>
          <Champ label={unite === "h" ? "Horamètre de départ (h)" : "Kilométrage de départ (km)"} requis>
            <input type="number" inputMode="numeric" min="0" value={v.compteur} onChange={(e) => set("compteur", e.target.value)} className={classeChamp} />
          </Champ>
        </div>
      )}
      {s?.vehicule && v.vehicule && (
        <DernierReleve vehicule={v.vehicule} saisie={v.compteur} peutCorriger={assiste} onToast={onToast} />
      )}
      {s?.vehicule && (
        <p className="text-[11px] font-bold text-red-700 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />Saisissez le compteur exact. {MESSAGE_VERITE_COMPTEUR}</p>
      )}
      {s?.motif && !siege && !sup && !nonCh && (
        <Champ label="Sans votre camion aujourd'hui, vous êtes :" requis>
          {/* Chauffeur sur site sans son camion (16/12/2026) : agent de bennage, commissionné par un superviseur, repos à la villa */}
          <ChoixBoutons options={[[MOTIF_BENNAGE, "Au déchargement (agent de bennage)", Truck], [MOTIF_COMMISSION, "Commissionné par un superviseur", IconeEnvoi], [MOTIF_BACHAGE, "Bâcheur / Débâcheur", Layers], [MOTIF_TRAVAIL, "Travail sur le site sans camion", Wrench], [MOTIF_VILLA, "Repos à la villa", Moon], [MOTIF_PANNE, "Mon camion est en panne", AlertTriangle], ...(autonome ? [[MOTIF_CAMION_PARTAGE, "Deuxième chauffeur sur un camion", Truck]] : [])]}
            value={MOTIFS_CHOIX_SANS_CAMION.includes(v.motif) ? v.motif : ""} onChange={(x) => set("motif", x)} colonnes={2} couleur="bleu" />
          <p className="mt-1.5 text-[11.5px] font-bold text-slate-500">Choisissez obligatoirement une de ces situations. Aide, attente, entretien ou formation sur le site = « Travail sur le site sans camion ».</p>
        </Champ>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_TRAVAIL && (
        <p className="rounded-2xl border-2 border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">Sur le site sans camion : ration de 2 500 F. Si vous avez fait du bennage ou des courses pour un superviseur, choisissez-le au-dessus (5 000 F).</p>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_COMMISSION && (
        <>
          <Champ label="Superviseur qui vous a commissionné" requis>
            <input value={v.superviseurCommission} onChange={(e) => set("superviseurCommission", e.target.value)} className={classeChamp} placeholder="Nom du superviseur" />
          </Champ>
          <p className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 px-3 py-2 text-sm font-bold text-ls-blue-900">Ration de 5 000 F. Les courses pour un superviseur : {MAX_JOURS_COMMISSION} jours au plus sur {FENETRE_COMMISSION_JOURS} jours.</p>
        </>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_CAMION_PARTAGE && (
        <>
          <Champ label="Camion sur lequel vous êtes deuxième chauffeur" requis>
            <Select value={v.camionPartage} onChange={(e) => set("camionPartage", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>
              {OPTIONS_ENGINS.map((g) => (
                <optgroup key={g.famille} label={g.famille}>{g.engins.map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</optgroup>
              ))}
            </Select>
          </Champ>
          <p className="rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">Deux chauffeurs ne touchent pas 5 000 F sur le même camion : le deuxième chauffeur touche 2 500 F. Pas de photo d'immatriculation.</p>
        </>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_BENNAGE && (
        <p className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">Ration de 5 000 F. Enregistrez chaque camion benné dans « Mes bennages ».</p>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_BACHAGE && (
        <p className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50 px-3 py-2 text-sm font-bold text-ls-blue-900">Chauffeur sans son camion qui bâche ou débâche les camions : ration de {RATION_BACHAGE.toLocaleString("fr-FR")} F.</p>
      )}
      {s?.motif && !siege && !sup && !nonCh && v.motif === MOTIF_VILLA && (
        <p className="rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">Repos à la villa : ration de repos (2 500 F).</p>
      )}
      {s?.motif && v.motif === MOTIF_PANNE && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900 flex gap-2"><AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />{MESSAGE_RATION_PANNE} Pensez à déclarer la panne.</p>
      )}
      {s?.lieu && <Champ label="Lieu de la mission" requis><input value={v.lieu} onChange={(e) => set("lieu", e.target.value)} className={classeChamp} /></Champ>}
      {s && (s.commentaire || !s.vehicule) && (
        <Champ label={s.commentaire ? "Précisez la situation" : "Commentaire (facultatif)"} requis={s.commentaire}>
          <input value={v.commentaire} onChange={(e) => set("commentaire", e.target.value)} className={classeChamp} />
        </Champ>
      )}
      {s?.k === "malade" && <p className="text-xs text-slate-500">Ne donnez aucun détail médical ici : le justificatif suit la procédure RH.</p>}

      {avecPhotoAgent && (
        <div className="space-y-2 rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50/60 p-3">
          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700"><User className="w-4 h-4 text-ls-blue-600" />{assiste ? `Photo de ${nomPersonne}, en direct` : "Photo de vous, en direct"}<span className="text-red-600"> *</span></span>
          <p className="text-[11px] text-slate-600">{assiste ? "Photographiez la personne, visage bien visible. Photo prise maintenant : la galerie n'est pas acceptée." : "Votre visage bien visible. Photo prise maintenant : la galerie n'est pas acceptée."}</p>
          <BoutonsPhoto photo={agent} galerie={false} onChoix={choisirAgent} cameraSeule capture={assiste ? "environment" : "user"} libelle={assiste ? "Photographier la personne" : "Prendre ma photo"} />
          {apercuAgent && <img src={apercuAgent} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
        </div>
      )}
      {siege && s && !avecPhotoAgent && (
        <div className="space-y-2">
          <span className="block text-xs font-bold text-slate-600">Photo ou localisation <span className="font-normal text-slate-500">(l’un des deux suffit au siège)</span></span>
          <BoutonsPhoto photo={photo} galerie={false} onChoix={choisirPhoto} cameraSeule />
          {apercu && <img src={apercu} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
        </div>
      )}
      {autonome && s && (
        <div className="space-y-2 rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50/60 p-3">
          <p className="text-xs font-bold text-ls-blue-900">À Tongon, vous vous pointez seul : votre position est vérifiée et votre journée est confirmée tout de suite si vous êtes sur le site. Photos prises en direct uniquement.</p>
          <span className="block text-xs font-bold text-slate-700">Photo de vous, en direct<span className="text-red-600"> *</span></span>
          <BoutonsPhoto photo={photo} galerie={false} onChoix={choisirPhoto} cameraSeule capture="user" libelle="Prendre ma photo" />
          {apercu && <img src={apercu} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
          {s.vehicule && (
            <>
              <span className="block text-xs font-bold text-slate-700">Photo de l'immatriculation du camion, en direct<span className="text-red-600"> *</span> <span className="font-normal text-slate-500">(ration de 5 000 F)</span></span>
              <BoutonsPhoto photo={immat} galerie={false} onChoix={choisirImmat} cameraSeule libelle="Photographier l'immatriculation" />
              {apercuImmat && <img src={apercuImmat} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
            </>
          )}
        </div>
      )}
      {!autonome && !siege && !sup && s?.photo && (s.vehicule || !administratif) && (
        <div className="space-y-2">
          <span className="block text-xs font-bold text-slate-600">{s.vehicule ? "Photo du compteur" : "Photo sur place"}<span className="text-red-600"> *</span></span>
          <BoutonsPhoto photo={photo} galerie={false} onChoix={choisirPhoto} cameraSeule />
          {apercu && <img src={apercu} alt="" className="w-full max-h-56 object-contain rounded-lg bg-slate-100" />}
        </div>
      )}
      {assiste && (
        <Champ label="Pourquoi pointez-vous pour cette personne ?" requis>
          <input value={v.motifAssistance} onChange={(e) => set("motifAssistance", e.target.value)} placeholder="ex. Téléphone en panne" className={classeChamp} />
        </Champ>
      )}
      {ecart && !siege && (
        <div className={`rounded-2xl border-2 p-3 text-sm space-y-2 ${sansLocalisation ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          <div className="flex items-start gap-2 font-bold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /><span>Différent du planning de la RH : {ecart}. L'écart sera signalé au responsable.</span></div>
          {sansLocalisation && gps !== undefined && (
            <button type="button" onClick={relocaliser} className="w-full py-3 bg-gradient-to-r from-red-600 to-red-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2"><MapPin className="w-4 h-4" /> Activer / réessayer la localisation</button>
          )}
        </div>
      )}
      <p className={`text-xs flex items-center gap-1.5 rounded-xl px-3 py-2 ${gps ? "bg-emerald-50 text-emerald-800" : siege && (photo || agent) ? "bg-amber-50 text-amber-800" : gps === undefined ? "bg-slate-50 text-slate-500" : "bg-red-50 text-red-800 font-bold"}`}>
        <MapPin className="w-3.5 h-3.5 shrink-0" /> {gps === undefined ? "Position en cours…" : gps ? `Position enregistrée (± ${Math.round(gps.precision || 0)} m)` : (siege ? (photo || agent ? "Position non disponible : la photo suffit au siège" : "Position non disponible : au siège, prenez une photo ou activez la localisation") : "Position non disponible : la localisation est obligatoire pour pointer")}
      </p>
      {sansLocalisation && (!ecart || siege) && (
        <button type="button" onClick={relocaliser} className="w-full py-3 bg-gradient-to-r from-red-600 to-red-500 rounded-2xl text-white font-black text-sm shadow-md flex items-center justify-center gap-2"><MapPin className="w-4 h-4" /> Activer / réessayer la localisation</button>
      )}
      {avecReparation && v.situation && <ConfirmationReparation vehicule={situationDe(v.situation)?.vehicule ? v.vehicule : ""} nom={nomPersonne || nomPlanning} situation={v.situation}
        valeur={repReponses} onChange={setRepReponses} onEtat={setRepOk} />}
      {avecEpi && v.situation && <QuestionsSecurite cle={assiste ? donnees?.cle || "" : ""} situation={v.situation} site={v.site} assiste={assiste} nomPersonne={nomPersonne}
        valeur={secuRep} onChange={setSecuRep} onEtat={setSecuOk} />}
      {avecEpi && v.situation && <QuestionsEpi cle={assiste ? donnees?.cle || "" : ""} situation={v.situation} site={v.site} assiste={assiste} nomPersonne={nomPersonne}
        valeur={epiRep} onChange={setEpiRep} onEtat={setEpiOk} />}
      {avecAnnonce && !siege && <AnnonceCamions key={v.site} site={v.site} onEtat={setAnnonceOk} onToast={onToast} />}
      {s && erreurs.length > 0 && <p className={`text-xs font-bold text-red-700 ${/pas possible/.test(erreurs[0]) ? "rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2" : ""}`}>{erreurs[0]}</p>}
      {avecEpi && !secuOk && <p className="text-xs font-bold text-red-700">Répondez d'abord aux questions de sécurité avant départ (ci-dessus) : le pointage sera ensuite possible.</p>}
      {avecEpi && !epiOk && <p className="text-xs font-bold text-red-700">Répondez d'abord aux questions sur les ÉPI (ci-dessus) : le pointage sera ensuite possible.</p>}
      {avecPieces && !piecesOk && <p className="text-xs font-bold text-red-700">Déposez d'abord la photo du recto et du verso des pièces demandées (en haut) : le pointage sera ensuite possible.</p>}
      {s && !annonceOk && <p className="text-xs font-bold text-ls-orange-700">Enregistrez d'abord les camions du site (ci-dessus) : votre pointage sera ensuite validé.</p>}
      <button onClick={envoyer} disabled={!s || erreurs.length > 0 || !!envoi || (sansLocalisation && !(siege && (photo || agent))) || !!sansEntree || !annonceOk || (avecReparation && !repOk) || (avecPieces && !piecesOk) || (avecEpi && !epiOk) || (avecEpi && !secuOk)}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} {envoi || "Enregistrer"}
      </button>
    </Carte>
  );
}

// ---------------------------------------------------------------- Équipe du jour
// Recherche d'un nom : sans accents ni majuscules, chaque mot tapé doit figurer dans le nom, dans n'importe quel ordre
const motsDe = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
export const nomCorrespond = (nom, texte) => { const n = motsDe(nom).join(""); return motsDe(texte).every((m) => n.includes(m)); };

function EquipeDuJour({ config = null, session, admin, lecture = false, peutValider = () => true, sitesValides = [], sitesPermis = null, participants: tousLesParticipants, sites, onToast, monSite = false, onDemandeRation = null, onRemplacer = null }) {
  // Calendrier (proposition d'un superviseur du 08/11/2026) : voir un autre jour, fermer le service de nuit de la veille
  const aujourdhui = horloge().date;
  const [date, setDate] = useState(aujourdhui);
  // v481 (16/12/2026) : coursiers confirmés par Mme YTE (et le support) ; le valideur titulaire d'un site confirme sa propre journée
  const peutDeciderJour = (j, m, site) => {
    if (posteCoursier(m?.fonction || j?.fonction)) return peutConfirmerPresenceCoursier({ nom: session.nom, support: !!session.support });
    if (j?.uid && j.uid === session.uid && !estValideurTitulaire(config || {}, site, session.uid)) return false;
    // Gestion des pointages, tous sites (18/12/2026)
    return peutValider(site) || estGestionnairePointage(session, config || {});
  };
  const passe = date < aujourdhui;
  const fermerVeille = date === veilleDe(aujourdhui) && finDeVeillePossible();
  // Jours passés (Mme SOULAMA, 13/12/2026) : un responsable pointe encore jusqu'à JOURS_MAX_PASSE jours en arrière
  const pointablePasse = passe && date >= premierJourPasse(aujourdhui);
  // Demande de ration proposée à la fin du pointage (13/12/2026)
  const [pointesIci, setPointesIci] = useState(0);
  const [questionRation, setQuestionRation] = useState(null);
  const [cloture, setCloture] = useState(false);
  const dejaDemande = React.useRef(new Set());
  const decaler = (n) => setDate((d) => { const x = new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10); return x > aujourdhui ? aujourdhui : x; });
  // Planning (SAF, 29/10/2026) : blocage activé → seules les personnes au travail ce jour-là au calendrier sont attendues sur site
  const planning = usePlanning();
  const casesPlanning = useCasesPlanning();
  const droitPlanning = (nom) => droitDuJour(planning.index, casesPlanning, nom, date, { situation: true });
  // Décision de David du 08/11/2026 : tout le personnel est proposé, planifié ou non ; le planning est seulement indiqué
  const [filtreSite, setFiltreSite] = useState("");
  const [recherche, setRecherche] = useState("");
  const [jours, setJours] = useState(null);
  useEffect(() => suivreJoursDuJour(date, admin ? null : session.uid, setJours), [date, admin, session.uid]);
  // « Mon site » (Mme SOULAMA, 13/12/2026) : le site choisi à la connexion, parmi les sites de la personne
  const sitesChoix = sitesPermis || sites;
  // Sans site retenu sur le téléphone (ou pendant la vision d'un collaborateur) : d'abord le site qu'il valide
  const [siteMS, setSiteMS] = useState(() => {
    const p = sitePrefere();
    if (sitesChoix.includes(p)) return p;
    return sitesValides.find((x) => x !== SITE_MOBILE && sitesChoix.includes(x)) || sitesChoix[0] || "";
  });
  useEffect(() => { if (monSite && siteMS && !sitesChoix.includes(siteMS)) setSiteMS(sitesChoix[0] || ""); }, [monSite, siteMS, sitesChoix.join("|")]);
  const [affectationsOps, setAffectationsOps] = useState([]);
  useEffect(() => (monSite ? suivreAffectations((l) => setAffectationsOps(l || [])) : undefined), [monSite]);
  // Congés validés par les RH (cahier RH V2, §09) : le nom seulement, jamais la nature ni le motif
  const [enConge, setEnConge] = useState([]);
  useEffect(() => { commandePointage("congesDuJourPointage", {}).then((r) => setEnConge(r?.cles || [])).catch(() => {}); }, [date]);
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const assistes = attente.filter((e) => e.assiste && !e.remise);
  const envoyerAssistes = async () => {
    const r = await synchroniserPointage(session.uid, { assistes: true });
    if (!r) onToast("❌ Pas de connexion Internet.", "err");
    else if (r.erreur) onToast("❌ " + messageErreur(r.erreur), "err");
    else onToast(r.nonRetenues.length ? `⚠ Non retenu : ${r.nonRetenues[0]}` : `✅ ${r.envoyes} pointage(s) envoyé(s)`, r.nonRetenues.length ? "err" : "ok");
  };
  const [alertes, setAlertes] = useState([]);
  useEffect(() => suivreAlertesJours(admin ? null : session.uid, setAlertes), [admin, session.uid]);
  const [assisteSoir, setAssisteSoir] = useState(null);
  // Service de nuit (08/11/2026) : fins de service de la veille à fermer le lendemain matin, jusqu'à midi
  const veille = veilleDe(aujourdhui);
  const [joursVeille, setJoursVeille] = useState([]);
  useEffect(() => suivreJoursDuJour(veille, admin ? null : session.uid, setJoursVeille), [veille, admin, session.uid]);
  const nomDe = new Map(tousLesParticipants.map((m) => [m.cle, m]));
  const aFermer = finDeVeillePossible() ? joursVeille.filter(soirOuvert).filter((j) => !monSite || j.site === siteMS).sort((a, b) => String(a.nom).localeCompare(String(b.nom))) : [];
  const parCle = new Map((jours || []).map((j) => [j.cle, j]));
  // Réorganisation du 12/12/2026 : un superviseur ne voit que ses sites (pointés sur ses sites, ou pas encore pointés
  // et prévus chez lui au planning, ou sans site prévu, pour pouvoir les pointer)
  const dansMesSites = (site) => !sitesPermis || sitesPermis.includes(site);
  const participants = sitesPermis ? tousLesParticipants.filter((m) => {
    const j = parCle.get(m.cle);
    if (j?.site) return dansMesSites(j.site);
    const p = ficheIndex(planning.index, m.nom)?.site || "";
    return !p || dansMesSites(p);
  }) : tousLesParticipants;
  const conges = participants.filter((m) => enConge.includes(m.cle) && !parCle.get(m.cle)?.situation);
  // Filtre : site déclaré ce jour (« __aucun » = pas encore déclaré). Signalement d'un superviseur du 08/11/2026 : avec son
  // site choisi, les chauffeurs pas encore pointés (donc sans site) disparaissaient et ne pouvaient plus être pointés ; ils
  // restent proposés, ceux que le planning met sur ce site d'abord
  const sitePlanning = (m) => ficheIndex(planning.index, m.nom)?.site || "";
  const rangSite = (m) => { const j = parCle.get(m.cle); return j?.site === filtreSite ? 0 : sitePlanning(m) === filtreSite ? 1 : 2; };
  const visibles = participants.filter((m) => {
    if (conges.includes(m)) return false;
    const j = parCle.get(m.cle);
    if (!filtreSite) return true;
    if (filtreSite === "__aucun") return !j?.site;
    return j?.site ? j.site === filtreSite : true;
  });
  if (filtreSite && filtreSite !== "__aucun") visibles.sort((a, b) => rangSite(a) - rangSite(b));
  // Chiffres du site : pointés sur ce site et pas encore pointés que le planning y met
  const duSite = filtreSite && filtreSite !== "__aucun" ? visibles.filter((m) => rangSite(m) < 2) : visibles;
  const b = bilanEquipe(duSite, (jours || []).filter((j) => duSite.some((m) => m.cle === j.cle)));
  const trouves = recherche.trim() ? visibles.filter((m) => nomCorrespond(m.nom, recherche)) : visibles;
  const sitesDuJour = [...new Set((jours || []).map((j) => j.site).filter(Boolean).filter(dansMesSites))].sort();
  const [assiste, setAssiste] = useState(null);
  const [retour, setRetour] = useState(null);
  const [zoom, setZoom] = useState(null);
  // Correction d'un pointage erroné (demande de David du 22/11/2026) : RAF, Direction, support
  const peutCorr = peutCorrigerPointage({ uid: session.uid, role: session.roleCaisse, support: !!session.support }, config || {});
  // Le superviseur valideur du site corrige aussi les pointages de son site (Mme SOULAMA, 20/12/2026 : « le superviseur doit
  // pouvoir corriger s'ils font une erreur afin de payer quand même »)
  const peutCorrJour = (j) => peutCorr || (!!j?.site && peutValider(j.site) && correctionSuperviseurPossible(j).ok);
  // Annulation d'un pointage assisté par le responsable qui l'a fait, dans les 2 heures (25/12/2026)
  const annulerAssiste = async (j) => {
    if (!(await confirmer(`Le pointage de ${j.nom} sera annulé. Vous pourrez le refaire ensuite.`, { titre: "Annuler ce pointage ?", ok: "Annuler le pointage", danger: true }))) return;
    try { await commandePointage("annulerMonPointage", { id: j.id }); onToast(`${j.nom} : pointage annulé`); }
    catch (e) { onToast(e?.message || "Annulation impossible", "err"); }
  };
  // Régularisation d'un jour passé à Tongon (19/12/2026)
  const peutRegulariser = !!session.support || session.roleCaisse === "DG" || estGestionnairePointage({ uid: session.uid }, config || {});
  // Pointage assisté permis même à Tongon (21/12/2026, Landry) : la journée reste à confirmer par le valideur du site
  const assisteAutonome = (config?.assistesAutonomeUids || []).includes(session.uid);
  // Suppression d'un pointage erroné, même confirmé : aussi les personnes désignées (M. SEKA, 15/12/2026)
  const peutSuppr = peutSupprimerPointage({ uid: session.uid, role: session.roleCaisse, support: !!session.support }, config);
  const vms = monSite && jours ? vueMonSite({ site: siteMS, date, participants: tousLesParticipants, jours, index: planning.index, cases: casesPlanning,
    affectations: affectationsOps.filter((a) => a.type === "personne" || a.cle?.startsWith("P_")), enConge }) : null;
  const filtreMS = (l) => (recherche.trim() ? l.filter((m) => nomCorrespond(m.nom, recherche)) : l);
  const siteRation = monSite ? siteMS : filtreSite && filtreSite !== "__aucun" ? filtreSite : "";
  const demanderRation = (site) => { dejaDemande.current.add(`${site}|${date}`); setQuestionRation({ site, date }); };
  // Mon site : quand la dernière personne attendue vient d'être pointée, l'application pose la question (une fois par site et par jour)
  useEffect(() => {
    if (!onDemandeRation || !monSite || !vms || !pointesIci || !siteMS || !peutValider(siteMS)) return;
    if (vms.chiffres.manquants === 0 && !dejaDemande.current.has(`${siteMS}|${date}`)) demanderRation(siteMS);
  }, [vms?.chiffres?.manquants, pointesIci]);
  const [aModifier, setAModifier] = useState(null);
  const [aSupprimer, setASupprimer] = useState(null);

  const decider = async (j, decision, motif = "") => {
    try { const r = await commandePointage("decisionPointage", { id: j.id, decision, motif, ...(j.__second ? { second: true } : {}) }); onToast(decision === "valider" ? `${j.nom}${j.__second ? " (second service)" : ""} : confirmé${r?.ration ? ` · ration de ${Number(r.ration.montant || 0).toLocaleString("fr-FR")} F ajoutée à la demande ${r.ration.num}` : ""}` : `${j.nom} : retourné`); setRetour(null); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const carte = (m) => {
            const j = parCle.get(m.cle);
            const etat = j?.etat || "attendu";
            // Valideur du site (14/12/2026) : seul lui confirme sur son site ; la Direction le supplée
            const peutDecider = j && ["declaree", "retournee"].includes(etat) && peutDeciderJour(j, m, j.site);
            const teinte = { validee: ["border-l-emerald-500", "bg-emerald-500"], declaree: ["border-l-amber-400", "bg-amber-400"], retournee: ["border-l-red-500", "bg-red-500"], non_renseignee: ["border-l-red-500", "bg-red-500"] }[etat] || ["border-l-slate-300", "bg-slate-400"];
            const [IconeSit, fondSit] = LOOK_SITUATION[j?.situation] || [];
            const alertesCarte = [
              planning.pret && !droitPlanning(m.nom).ok && droitPlanning(m.nom).libelle,
              j?.ecartSite && `Affecté(e) à ${j.affectationOps?.site} dans les Opérations`,
              j?.ecartPlanning && `Écart avec le planning : ${j.ecartPlanning}${j.gps ? " (localisé)" : ""}`,
              ...horsZoneJournee(j).map((x) => `Pointage hors zone (${x.moment}) : ${Math.round(x.km)} km des points de pointage du site${x.assiste ? " — pointage assisté, téléphone du superviseur" : ""}`),
            ].filter(Boolean);
            return (
              <li key={m.cle} className={`bg-white rounded-2xl border border-slate-200 border-l-[5px] ${teinte[0]} shadow-sm p-3 space-y-2.5`}>
                <div className="flex items-start gap-3">
                  <span className="relative shrink-0">
                    <span className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-black flex items-center justify-center">{initialesNom(m.nom)}</span>
                    <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${teinte[1]}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-slate-900 text-sm leading-tight mot-entier">{m.nom}</div>
                    <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0"><IconeFonction fonction={m.fonction} /><span className="truncate">{m.fonction || "—"}</span></div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <EtatJour etat={etat} />
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${j?.site ? "bg-ls-blue-50 text-ls-blue-800" : "bg-slate-100 text-slate-500"}`}><MapPin className="w-3 h-3" />{j?.site || (sitePlanning(m) ? `prévu(e) à ${sitePlanning(m)}` : "site à indiquer")}</span>
                      {!m.uid && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-500"><UserCheck className="w-3 h-3" />sans compte</span>}
                      {monSite && m.prevu && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-violet-50 text-violet-800"><CalendarDays className="w-3 h-3" />Prévu(e) à {m.prevu.site} · {m.prevu.source}</span>}
                      {j?.gps && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700"><Satellite className="w-3 h-3" />GPS</span>}
                      {j?.service === "nuit" && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-100 text-indigo-800"><Moon className="w-3 h-3" />Nuit</span>}
                      {j?.declaration?.apresCoup && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-violet-50 text-violet-800"><CalendarDays className="w-3 h-3" />Pointé après coup</span>}
                      {horsZoneJournee(j).length > 0 && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-red-100 text-red-800"><MapPin className="w-3 h-3" />Hors zone · {Math.round(Math.max(...horsZoneJournee(j).map((x) => x.km)))} km</span>}
                      {j?.securite && <span title={[...(j.securite.graves || []), ...(j.securite.autres || [])].map(libelleQuestion).join(" ; ") + (j.securite.note ? ` · ${j.securite.note}` : "")}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${j.securite.graves?.length ? "bg-red-100 text-red-800" : j.securite.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                        <ShieldCheck className="w-3 h-3" />{j.securite.graves?.length ? `Sécurité : ${j.securite.graves.length} point(s) grave(s)` : j.securite.ok ? "Sécurité OK" : `Sécurité : ${(j.securite.autres || []).length} remarque(s)`}</span>}
                    </div>
                  </div>
                </div>
                {alertesCarte.length > 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 space-y-0.5">
                    {alertesCarte.map((t) => <div key={t} className="text-xs font-bold text-amber-800 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{t}</div>)}
                  </div>
                )}
                {j?.situation && (
                  <div className="flex items-center gap-2.5 text-sm text-slate-800 rounded-xl bg-slate-50 p-2">
                    {/* Photo de la personne d'abord (18/12/2026), puis la photo du compteur */}
                    {photoDeLaPersonne(j) && <button onClick={() => setZoom(photoDeLaPersonne(j).url)} title="Photo de la personne" className="w-12 h-12 rounded-full overflow-hidden bg-slate-100 shrink-0 ring-2 ring-ls-blue-300 shadow-sm"><img src={photoDeLaPersonne(j).url} alt="" className="w-full h-full object-cover" /></button>}
                    {j.photo?.url && photoDeLaPersonne(j)?.url !== j.photo.url ? <button onClick={() => setZoom(j.photo.url)} title={j.details?.vehicule ? "Photo du compteur" : "Photo sur place"} className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 shrink-0 ring-2 ring-white shadow-sm"><img src={j.photo.url} alt="" className="w-full h-full object-cover" /></button>
                      : !photoDeLaPersonne(j) && IconeSit && <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${fondSit}`}><IconeSit className="w-5 h-5" /></span>}
                    <span className="min-w-0 font-semibold">
                      {resumeJour(j)}
                      <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 font-normal">
                        <span className="inline-flex items-center gap-1"><CalendarDays className="w-3 h-3" />{formatDateHeure(j.declaration?.recuLe)}</span>
                        {j.declaration?.assiste && <span className="inline-flex items-center gap-1"><User className="w-3 h-3" />pointé par {j.declaration.par?.nom}</span>}
                        {j.declaration?.horsLigne && <span>saisi hors connexion le {formatDateHeure(j.declaration.heureAppareil)}</span>}
                      </span>
                      {j.photo?.galerie && <span className="flex items-center gap-1 text-[11px] font-bold text-amber-800"><ImageIcon className="w-3 h-3" />Photo importée de la galerie</span>}
                      <span className="flex flex-wrap gap-1 mt-0.5"><EtiquettesDiscipline j={j} /></span>
                      {j.declaration?.horlogeSuspecte && <span className="block text-[11px] font-bold text-amber-800">⚠ Heure du téléphone incohérente : à vérifier</span>}
                    </span>
                  </div>
                )}
                {(j?.tentatives || []).map((t) => (
                  <p key={t.id} className="text-[11px] font-bold text-amber-800">⚠ Pointage hors connexion non retenu ({formatDateHeure(t.heureAppareil)}) : {t.motif}{t.situation ? ` · ${situationDe(t.situation)?.court || t.situation}` : ""}{t.vehicule ? ` · ${t.vehicule}` : ""}</p>
                ))}
                {(j?.rappels || []).length > 0 && etat === "attendu" && (
                  <details className="group text-[11px] text-orange-700">
                    <summary className="list-none cursor-pointer inline-flex items-center gap-1"><Bell className="w-3 h-3" />{j.rappels.length} rappel(s) envoyé(s)<ChevronRight className="w-3 h-3 transition-transform group-open:rotate-90" /></summary>
                    <ul className="mt-0.5 pl-4 space-y-0.5">
                      {j.rappels.map((r, i) => <li key={i}>Rappel {i + 1}{r.at ? ` à ${formatDateHeure(r.at).split(" ").pop()}` : ""}{r.remis === false ? " · aucun téléphone abonné" : ""}</li>)}
                    </ul>
                  </details>
                )}
                {soirAttendu(j) && (
                  <div className="flex items-center gap-2 text-xs">
                    <EtatSoir etat={j.soir?.etat || "attendu"} />
                    <PastilleJournee journee={j.soir?.journee} vehicule={j.soir?.changement?.vehicule || j.details?.vehicule} site={j.site} chauffeur={j.nom} />
                    {j.soir?.photo?.url && <button onClick={() => setZoom(j.soir.photo.url)} className="underline text-ls-blue-700">photo{j.soir.photo.galerie ? " (galerie)" : ""}</button>}
                    {ecartCompteur(j) !== null && <span className="text-slate-600">{ecartCompteur(j)} {j.details?.unite === "h" ? "h" : "km"}</span>}
                  </div>
                )}
                {/* Porte-char (15/12/2026) : second service du même jour, confirmé à part */}
                {j?.second?.situation && (() => { const j2 = { ...j.second, date: j.date }; const peut2 = ["declaree", "retournee"].includes(j2.etat) && peutDeciderJour(j, m, j2.site || j.site); return (
                  <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/60 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-indigo-900 flex items-center gap-1">{j2.service === "nuit" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}Second service ({j2.service === "nuit" ? "nuit" : "jour"}) : {situationDe(j2.situation)?.court} {j2.details?.vehicule ? `· ${j2.details.vehicule}` : ""}</span>
                      <EtatJour etat={j2.etat} />
                    </div>
                    {soirAttendu(j2) && <div className="flex items-center gap-2 text-xs"><EtatSoir etat={j2.soir?.etat || "attendu"} />{ecartCompteur(j2) !== null && <span className="text-slate-600">{ecartCompteur(j2)} {j2.details?.unite === "h" ? "h" : "km"}</span>}</div>}
                    <div className="flex gap-2 flex-wrap">
                      {!lecture && soirAttendu(j2) && j2.soir?.etat !== "declaree" && !passe && <button onClick={() => setAssisteSoir({ m, j: j2, second: true })} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-indigo-800 text-xs font-bold border border-indigo-200"><Moon className="w-4 h-4" /> Fin du second service</button>}
                      {peut2 && <button onClick={() => decider({ ...j, __second: true }, "valider")} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black"><Check className="w-4 h-4" /> Confirmer le second service</button>}
                      {peut2 && <button onClick={() => setRetour({ ...j, __second: true })} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border-2 border-red-200 text-red-700 text-xs font-bold"><Undo2 className="w-4 h-4" /> Retourner</button>}
                    </div>
                  </div>
                ); })()}
                {!lecture && !passe && j && secondServicePossible({ ...j, fonction: j.fonction || m.fonction }) && (
                  <button onClick={() => setAssiste({ ...m, second: true, serviceImpose: autreService(j), site: j.site })} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold">
                    {autreService(j) === "nuit" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />} Pointer son second service ({autreService(j) === "nuit" ? "nuit" : "jour"}, porte-char)
                  </button>
                )}
                {(j?.corrections || []).length > 0 && (() => { const c = j.corrections[j.corrections.length - 1]; return (
                  <p className="text-[11px] font-bold text-violet-800 flex items-start gap-1"><Pencil className="w-3 h-3 shrink-0 mt-0.5" />Modifié par {c.par?.nom} le {formatDateHeure(c.at)} · {c.motif}</p>
                ); })()}
                {(peutCorrJour(j) || peutSuppr) && j?.situation && (
                  <div className="flex gap-2">
                    {peutCorrJour(j) && <button onClick={() => setAModifier(j)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-bold"><Pencil className="w-4 h-4" /> Modifier le pointage</button>}
                    {peutSuppr && <button onClick={() => setASupprimer(j)} className={`${peutCorrJour(j) ? "" : "flex-1 "}flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold`}><Trash2 className="w-4 h-4" /> Supprimer</button>}
                  </div>
                )}
                {lecture && peutDecider && <div className="flex gap-2 flex-wrap pt-0.5">
                  <button onClick={() => decider(j, "valider")} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-xs font-black shadow-sm"><Check className="w-4 h-4" /> Confirmer</button>
                  <button onClick={() => setRetour(j)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold"><Undo2 className="w-4 h-4" /> Retourner</button>
                </div>}
                {lecture ? null : <div className="flex gap-2 flex-wrap pt-0.5">
                  {/* Une seule fois par jour (13/12/2026) : pas de « Pointer » sur une journée déjà pointée (sauf retournée) */}
                  {!journeePointee(j) && etat !== "validee" && (!passe || pointablePasse) && (
                    <button onClick={() => setAssiste(m)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-ls-blue-800 text-xs font-bold"><UserCheck className="w-4 h-4" /> {passe ? `Pointer le ${dateFr(date)} pour lui / elle` : "Pointer pour lui / elle"}</button>
                  )}
                  {/* Correction par son auteur dans les 2 heures (18/12/2026) : le responsable qui a pointé pour la personne */}
                  {!passe && j?.declaration?.assiste && (() => { const c = correctionAuteur(j, session.uid); return c.ok ? (
                    <button onClick={() => setAssiste({ ...m, corriger: true })} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold"><Pencil className="w-4 h-4" /> Corriger (encore {texteReste(c.reste)})</button>
                  ) : null; })()}
                  {!passe && j?.declaration?.assiste && annulationAuteur(j, session.uid).ok && (
                    <button onClick={() => annulerAssiste(j)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold"><Trash2 className="w-4 h-4" /> Annuler ce pointage</button>
                  )}
                  {soirAttendu(j) && j.soir?.etat !== "declaree" && (!passe || fermerVeille || pointablePasse) && (
                    <button onClick={() => setAssisteSoir({ m, j, veille: passe && fermerVeille, datePassee: passe && !fermerVeille ? date : "" })} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold"><Moon className="w-4 h-4" /> Fin de journée pour lui / elle</button>
                  )}
                  {peutDecider && <button onClick={() => decider(j, "valider")} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-xs font-black shadow-sm"><Check className="w-4 h-4" /> Confirmer</button>}
                  {peutDecider && <button onClick={() => setRetour(j)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold"><Undo2 className="w-4 h-4" /> Retourner</button>}
                </div>}
                {onRemplacer && (
                  <button onClick={() => onRemplacer({ personne: { nom: m.nom, site: j?.site || "" }, ...(j?.soir?.journee?.panne && j.soir.journee.empeche ? { motif: "Panne qui a bloqué la journée", origine: "panne" } : {}) })}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border-2 border-ls-orange-200 hover:bg-ls-orange-50 text-ls-orange-700 text-xs font-bold"><UserPlus className="w-4 h-4" /> Remplacer</button>
                )}
              </li>
            );
  };
  return (
    <div className="space-y-4">
      {lecture && <p className="text-xs rounded-lg bg-ls-blue-50 text-ls-blue-800 p-2">Consultation de tous les pointages (RH, service financier) : les pointages se font par les superviseurs et les personnes elles-mêmes.{sitesValides.length ? <> Vous confirmez les pointages de : <b>{sitesValides.join(", ")}</b>.</> : null}</p>}
      {!lecture && sitesValides.length > 0 && <p className="text-xs rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 p-2 flex items-start gap-1.5"><ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" /><span>Vous êtes le valideur des pointages et des rations de : <b>{sitesValides.join(", ")}</b>.</span></p>}
      {assistes.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-center gap-2">
          <span className="flex-1 min-w-0"><b>{assistes.length} pointage(s) assisté(s) à envoyer :</b> {assistes.map((e) => e.nomPersonne).join(", ")}</span>
          <button onClick={envoyerAssistes} className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold">Envoyer</button>
        </div>
      )}
      {alertes.length > 0 && <AlertesSansRepos alertes={alertes} />}
      {/* Carte du jour (2e maquette du 13/11/2026) : date → calendrier ; précédent, Aujourd'hui, suivant */}
      <div className="relative overflow-clip rounded-3xl bg-gradient-to-br from-ls-blue-900 via-ls-blue-800 to-ls-blue-600 text-white p-3.5 shadow-lg space-y-2.5">
        <span aria-hidden className="pointer-events-none absolute -bottom-10 -right-10 w-48 h-24 rounded-[100%] bg-white/10" />
        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-500 to-ls-blue-600 border border-white/20 flex items-center justify-center shrink-0 shadow-md"><CalendarDays className="w-5 h-5" /></span>
            <label className="relative min-w-0 cursor-pointer">
              <span className="block text-[11px] text-white/75">Jour affiché</span>
              <span className="flex items-center gap-1 text-lg font-black leading-tight whitespace-nowrap">{dateFr(date)}<ChevronDown className="w-4 h-4 text-white/80 shrink-0" /></span>
              <input type="date" value={date} max={aujourdhui} onChange={(e) => e.target.value && setDate(e.target.value > aujourdhui ? aujourdhui : e.target.value)}
                aria-label="Jour affiché" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
            </label>
          </div>
          <div className="flex items-center gap-1.5 ml-auto">
            <button type="button" onClick={() => decaler(-1)} aria-label="Jour précédent" className="w-9 h-9 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => setDate(aujourdhui)} disabled={!passe} aria-label="Aujourd'hui" title="Aujourd'hui" className="h-9 px-2.5 min-[420px]:px-3 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"><CalendarCheck className="w-4 h-4" /><span className="hidden min-[420px]:inline">Aujourd'hui</span></button>
            <button type="button" onClick={() => decaler(1)} disabled={!passe} aria-label="Jour suivant" className="w-9 h-9 rounded-xl border border-white/30 bg-white/5 hover:bg-white/15 flex items-center justify-center disabled:opacity-35"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
        {passe && (
          <p className="relative flex items-start gap-2 text-xs text-white/85 border-t border-white/10 pt-2.5">
            <Clock className="w-4 h-4 shrink-0 mt-px" />
            <span>{pointablePasse
              ? `Jour passé : vous pouvez encore pointer les personnes oubliées (jusqu'à ${JOURS_MAX_PASSE} jours en arrière) et confirmer les journées.${fermerVeille ? ` Fins de service de nuit à fermer avant ${HEURE_LIMITE_VEILLE} h.` : ""} Une personne ne se pointe qu'une fois par jour.`
              : `Jour passé de plus de ${JOURS_MAX_PASSE} jours : consultation et confirmation seulement. Un oubli plus ancien se régularise avec les RH.`}</span>
          </p>
        )}
      </div>
      {!lecture && !passe && aFermer.length > 0 && (
        <Carte titre={`Fins de service du ${dateFr(veille)} à fermer (${aFermer.length})`}>
          <p className="text-xs text-slate-600">Service de nuit ou fin de journée oubliée : pointez le compteur de fin avant {HEURE_LIMITE_VEILLE} h. Au-delà, à régulariser avec les RH.</p>
          <ul className="space-y-1.5 [&>li]:rounded-xl [&>li]:border [&>li]:border-slate-200 [&>li]:bg-white [&>li]:px-3">
            {aFermer.map((j) => (
              <li key={j.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>{j.nom}</b> <span className="block text-xs text-slate-500">{resumeJour(j)}{j.site ? ` · ${j.site}` : ""}</span></span>
                <button onClick={() => setAssisteSoir({ m: nomDe.get(j.cle) || { cle: j.cle, nom: j.nom }, j, veille: true })}
                  className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"><UserCheck className="w-4 h-4" /> Fermer</button>
              </li>
            ))}
          </ul>
        </Carte>
      )}
      {!monSite && !passe && conges.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
          <div className="text-xs font-black text-emerald-900 flex items-center gap-1.5"><Palmtree className="w-4 h-4" /> En congé ({conges.length})</div>
          <div className="flex flex-wrap gap-1">{conges.map((m) => <span key={m.cle} className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800">{m.nom}</span>)}</div>
        </div>
      )}
      {sitesPermis && !sitesPermis.length && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Aucun site ne vous est attribué.</b> Vous ne voyez que le pointage de vos sites : la Direction les coche dans Opérations &gt; Paramètres.
        </div>
      )}
      {monSite && (<>
        <div className="relative">
          <Select value={siteMS} onChange={(e) => setSiteMS(e.target.value)} icone={Building2} className={`${classeChamp} !rounded-2xl !py-3 font-bold text-slate-800 shadow-sm`} aria-label="Mon site" recherche={sitesChoix.length > 8}>
            {!sitesChoix.length && <option value="">Aucun site attribué</option>}
            {sitesChoix.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
        {siteMS && <div className="text-xs font-black text-ls-blue-800 px-1">{siteMS} – {dateFr(date)}</div>}
        {vms && (
          <div className="grid grid-cols-2 min-[460px]:grid-cols-4 gap-2 text-center">
            {[["Attendus", vms.chiffres.attendus, Users, "text-[#0B1E45]", "from-ls-blue-50 to-white border-ls-blue-200", "pointes-ici"],
              ["Ont pointé", vms.chiffres.pointes, ClipboardCheck, "text-amber-700", "from-amber-50 to-white border-amber-200", "pointes-ici"],
              ["Confirmés", vms.chiffres.confirmes, Check, "text-emerald-700", "from-emerald-50 to-white border-emerald-200", "pointes-ici"],
              ["Pas pointé", vms.chiffres.manquants, AlertTriangle, "text-red-700", "from-red-50 to-white border-red-200", "a-pointer"]].map(([l, n, I, c, fond, ancre]) => (
              <button key={l} type="button" onClick={() => document.getElementById(ancre)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className={`rounded-2xl border bg-gradient-to-b px-1 pt-2.5 pb-2 flex flex-col items-center gap-0.5 min-w-0 shadow-sm ${fond}`}>
                <I className={`w-6 h-6 ${c}`} />
                <span className={`text-2xl font-black leading-tight font-chiffres tabular-nums ${c}`}>{n}</span>
                <span className="text-[11px] font-bold text-slate-700 max-w-full">{l}</span>
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-600 px-1">Attendus sur le site : d'après le planning du jour, l'entrée RH ou l'affectation des Opérations. Toute personne qui a pointé sur ce site apparaît aussi.</p>
      </>)}
      {!monSite && (<>
      {sitesPermis && sitesPermis.length > 0 && <p className="text-xs text-slate-600 px-1">Vos sites : <b>{sitesPermis.join(", ")}</b>. Seuls les RH et la Direction voient tous les sites.</p>}
      <div className="relative" id="filtre-site-pointage">
      <Select value={filtreSite} onChange={(e) => setFiltreSite(e.target.value)} icone={MapPin} className={`${classeChamp} !rounded-2xl !py-3 font-bold text-slate-800 shadow-sm`} aria-label="Site">
        <option value="">{sitesPermis ? "Tous mes sites" : "Tous les sites"} ({participants.length - conges.length} personnes attendues)</option>
        {sitesDuJour.map((s) => <option key={s} value={s}>{s} ({(jours || []).filter((j) => j.site === s).length})</option>)}
        <option value="__aucun">Pas encore déclaré</option>
      </Select>
      </div>
      {/* Chiffres du jour (2e maquette du 13/11/2026) : quatre tuiles, puis l'avancement en anneau */}
      {filtreSite && filtreSite !== "__aucun" && <div className="text-xs font-black text-ls-blue-800 px-1">{filtreSite} – {dateFr(date)}</div>}
      <div className="grid grid-cols-4 gap-2 text-center">
        {[["Attendus", b.attendus, <Users key="i" className="w-6 h-6 text-ls-blue-700 fill-ls-blue-200" />, "text-[#0B1E45]", "from-ls-blue-50 to-white border-ls-blue-200", "bg-ls-blue-600"],
          ["Déclarés", b.declares, <span key="i" className="w-6 h-6 rounded-md bg-amber-500 text-white flex items-center justify-center"><ClipboardCheck className="w-4 h-4" /></span>, "text-amber-700", "from-amber-50 to-white border-amber-200", "bg-amber-500"],
          ["Confirmés", b.valides, <span key="i" className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center"><Check className="w-4 h-4" strokeWidth={3} /></span>, "text-[#0B1E45]", "from-emerald-50 to-white border-emerald-200", "bg-emerald-600"],
          ["Manquants", b.manquants, <span key="i" className="w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center text-sm font-black">!</span>, "text-red-700", "from-red-50 to-white border-red-200", "bg-red-500"]].map(([l, n, icone, c, fond, trait]) => (
          <div key={l} className={`rounded-2xl border bg-gradient-to-b px-1 pt-2.5 pb-2 flex flex-col items-center gap-0.5 min-w-0 shadow-sm ${fond}`}>
            {icone}
            <div className={`text-2xl font-black leading-tight ${c}`}>{n}</div>
            <div className="text-[11px] font-bold text-slate-700 truncate max-w-full">{l}</div>
            <span className={`mt-1 w-8 h-1 rounded-full ${trait}`} />
          </div>
        ))}
      </div>
      <section className="relative overflow-clip rounded-3xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3">
        <span aria-hidden className="pointer-events-none absolute -bottom-8 -right-8 w-40 h-16 rounded-[100%] bg-ls-blue-50" />
        {(() => {
          const pc = b.attendus ? Math.round((b.valides / b.attendus) * 100) : 0;
          const c = 2 * Math.PI * 26;
          return (
            <span className="relative w-16 h-16 shrink-0" title="Journées confirmées sur les attendus">
              <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="#E2E8F0" strokeWidth="7" />
                <circle cx="32" cy="32" r="26" fill="none" stroke="#16A34A" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(pc / 100) * c} ${c}`} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-sm font-black text-[#0B1E45]">{pc}%</span>
            </span>
          );
        })()}
        <span aria-hidden className="w-px self-stretch bg-slate-200 shrink-0" />
        <div className="relative min-w-0 flex-1">
          <div className="text-sm font-black text-[#0B1E45] whitespace-nowrap">Pointage du jour</div>
          <p className="text-xs text-slate-600">{b.soirAttendus > 0 ? <>Fin de journée : <b className="text-ls-blue-700">{b.soirPointes} pointé(s)</b> sur {b.soirAttendus}.</> : "Aucune fin de journée attendue."}</p>
        </div>
        <button type="button" onClick={() => document.getElementById("liste-equipe")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="relative shrink-0 flex items-center gap-1 px-2.5 py-2 rounded-full bg-gradient-to-r from-ls-blue-900 to-ls-blue-700 text-white text-xs font-bold shadow-sm"><ChevronRight className="w-4 h-4" /> Voir le détail</button>
      </section>
      {filtreSite && filtreSite !== "__aucun" && <p className="text-xs text-slate-600">Les personnes <b>pas encore pointées</b> restent dans la liste, quel que soit leur site : celles que le planning met à {filtreSite} d'abord, puis les autres.</p>}
      </>)}
      <div className="flex items-center gap-2 scroll-mt-24" id="liste-equipe">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un nom…"
            aria-label="Rechercher une personne par son nom" className={`${classeChamp} pl-9 pr-9`} />
          {recherche && <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-5 h-5" /></button>}
        </div>
        {!monSite && <button type="button" onClick={() => { const z = document.getElementById("filtre-site-pointage"); z?.scrollIntoView({ behavior: "smooth", block: "center" }); z?.querySelector("button, input")?.focus(); }}
          title="Filtrer par site" className="shrink-0 flex items-center gap-1.5 px-3.5 py-3 rounded-2xl bg-white border border-slate-200 shadow-sm text-sm font-bold text-[#0B1E45]"><SlidersHorizontal className="w-5 h-5 text-ls-blue-700" /> Filtres</button>}
      </div>
      {!monSite && recherche.trim() && <p className="text-xs text-slate-600">{trouves.length ? `${trouves.length} personne(s) trouvée(s)` : `Aucun nom ne correspond à « ${recherche.trim()} »${filtreSite ? " pour ce filtre de site" : ""}.`}</p>}
      {/* Annonce du matin des camions (16/12/2026) : visible et corrigeable depuis Mon site, le jour même */}
      {monSite && siteMS && !lecture && date === horloge().date && siteMS !== "Hors site" && !estSiege(siteMS) && <AnnonceCamions site={siteMS} onToast={onToast} toujours />}
      {monSite && siteMS && !lecture && (
        <button type="button" onClick={() => setCloture(true)}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm shadow-md">
          <Truck className="w-5 h-5" /> Clôturer la journée de {siteMS} : camions qui ont travaillé
        </button>
      )}
      {cloture && (
        <Fenetre titre={`Clôture de la journée : ${siteMS}`} Icone={Truck} sous={dateFr(date)} onClose={() => setCloture(false)}>
          <ClotureSite site={siteMS} date={date} onToast={onToast} />
        </Fenetre>
      )}
      {onDemandeRation && (siteRation ? peutValider(siteRation) : !lecture) && (pointesIci > 0 || monSite) && (
        <button type="button" onClick={() => (siteRation ? demanderRation(siteRation) : onToast("Choisissez d'abord le site (filtre « Site ») pour la demande de ration.", "err"))}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md">
          <ClipboardCheck className="w-5 h-5" /> J'ai terminé le pointage{siteRation ? ` de ${siteRation}` : ""}
        </button>
      )}
      {monSite ? (vms === null ? <ChargementZone /> : <SectionsMonSite vms={vms} site={siteMS} filtrer={filtreMS} carte={carte} />) : jours === null ? <ChargementZone /> : (
        <ul className="space-y-2.5">
          {trouves.map(carte)}
        </ul>
      )}
      {assiste && (
        <Fenetre titre={`${assiste.corriger ? "Corriger le pointage" : "Pointage assisté"} — ${assiste.nom}`} onClose={() => setAssiste(null)}>
          <FormSituation uid={session.uid} donnees={{ cle: assiste.cle, ...(assiste.second ? { second: true } : {}), ...(assiste.corriger ? { corriger: true } : {}) }} corriger={!!assiste.corriger} serviceImpose={assiste.serviceImpose || ""} assiste administratif={estAdministratif(assiste)} superviseur={!assiste.second && estSuperviseurFonction(assiste.fonction)} nonChauffeur={!assiste.second && estNonChauffeur(assiste)} nomPersonne={assiste.nom} sites={sites} siteParDefaut={parCle.get(assiste.cle)?.site || (monSite ? siteMS : filtreSite && filtreSite !== "__aucun" ? filtreSite : "")}
            datePassee={passe ? date : ""} regularisation={peutRegulariser} assisteAutonome={assisteAutonome} onToast={onToast} onFini={() => { setAssiste(null); setPointesIci((n) => n + 1); }} />
        </Fenetre>
      )}
      {assisteSoir && (
        <Fenetre titre={`Fin de ${assisteSoir.veille ? `service du ${dateFr(assisteSoir.j.date)}` : assisteSoir.datePassee ? `journée du ${dateFr(assisteSoir.datePassee)}` : "journée"} — ${assisteSoir.m.nom}`} onClose={() => setAssisteSoir(null)}>
          <FormFinDeJournee jour={assisteSoir.j} donnees={{ cle: assisteSoir.m.cle, ...(assisteSoir.second ? { second: true } : {}), ...(assisteSoir.veille ? { veille: true } : {}), ...(assisteSoir.datePassee ? { datePassee: assisteSoir.datePassee } : {}) }} assiste regularisation={peutRegulariser} assisteAutonome={assisteAutonome} nomPersonne={assisteSoir.m.nom} onToast={onToast} onFini={() => setAssisteSoir(null)} />
        </Fenetre>
      )}
      {questionRation && (
        <QuestionRation question={questionRation} jours={jours || []} session={session} peutValider={peutValider}
          onOui={() => { onDemandeRation?.(questionRation); setQuestionRation(null); }} onClose={() => setQuestionRation(null)} onToast={onToast} />
      )}
      {aModifier && <FenetreCorrection j={aModifier} sites={sites} onClose={() => setAModifier(null)} onToast={onToast} />}
      {aSupprimer && <FenetreSuppression j={aSupprimer} onClose={() => setASupprimer(null)} onToast={onToast} />}
      {retour && <FenetreRetour j={retour} onClose={() => setRetour(null)} onRetourner={(motif) => decider(retour, "retourner", motif)} />}
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/**
 * Fin du pointage (Mme SOULAMA, 13/12/2026) : « l'application lui demande s'il souhaite faire une demande de ration, oui ou non ».
 * Oui → Rations du site et du jour (calcul, oui / non par personne, envoi en Caisse ou ajout à une demande du site encore sans
 * validation). Seules les journées confirmées ont droit à la ration : les journées encore « déclarées » peuvent être
 * confirmées ici, d'un geste (jamais sa propre journée).
 */
export function QuestionRation({ question, jours, session, peutValider = () => true, onOui, onClose, onToast }) {
  const { site, date } = question;
  const aConfirmer = peutValider(site) ? jours.filter((j) => j.site === site && j.date === date && j.etat === "declaree" && !(j.uid && j.uid === session.uid)) : [];
  const confirmes = jours.filter((j) => j.site === site && j.date === date && j.etat === "validee").length;
  const [enCours, setEnCours] = useState(false);
  const confirmerTout = async () => {
    setEnCours(true);
    let ok = 0;
    let ajoutees = 0;
    for (const j of aConfirmer) {
      try { const r = await commandePointage("decisionPointage", { id: j.id, decision: "valider" }); ok += 1; if (r?.ration) ajoutees += 1; }
      catch (e) { onToast(`❌ ${j.nom} : ${messageErreur(e)}`, "err"); break; }
    }
    setEnCours(false);
    if (ok) onToast(`✅ ${ok} journée(s) confirmée(s)${ajoutees ? ` · ${ajoutees} ration(s) ajoutée(s) directement à la demande du jour` : ""}`);
  };
  return (
    <Fenetre titre={"Faire une demande de ration\u00a0?"} Icone={Coins} sous={`${site} · ${dateFr(date)}`} onClose={onClose}>
      <p className="text-sm text-slate-700">Le pointage de <b>{site}</b> du <b>{dateFr(date)}</b> est terminé. Voulez-vous faire maintenant la demande de ration&nbsp;?</p>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 py-2"><div className="text-xl font-black text-emerald-700 font-chiffres tabular-nums">{confirmes}</div><div className="text-[11px] font-bold text-emerald-900">Journées confirmées</div></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 py-2"><div className="text-xl font-black text-amber-700 font-chiffres tabular-nums">{aConfirmer.length}</div><div className="text-[11px] font-bold text-amber-900">À confirmer</div></div>
      </div>
      {aConfirmer.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="text-xs font-bold text-amber-900">Seules les journées confirmées ont droit à la ration. {aConfirmer.length} journée(s) pointée(s) sur ce site attendent votre confirmation.</p>
          <button type="button" onClick={confirmerTout} disabled={enCours}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black shadow-sm disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Confirmer ces {aConfirmer.length} journée(s)
          </button>
        </div>
      )}
      <p className="text-[11px] text-slate-500">La demande part dans la Caisse comme une demande normale (N1, RH, RAF, Direction). S'il existe déjà une demande de ration de ce site qui n'a encore reçu aucune validation, vous pourrez y ajouter ces rations.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className="py-3 rounded-2xl border-2 border-slate-200 bg-white text-slate-700 font-black text-sm flex items-center justify-center gap-1.5"><X className="w-4 h-4" /> Non</button>
        <button type="button" onClick={onOui} className="py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md flex items-center justify-center gap-1.5"><Check className="w-4 h-4" /> Oui, faire la demande</button>
      </div>
    </Fenetre>
  );
}

// v379 (maquette de David du 11/12/2026) : ligne de la fenêtre « Modifier le pointage » : pastille d'icône à gauche,
// libellé (astérisque rouge si obligatoire) puis le champ
const classeCorrection = "w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1E45] placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none";
function LigneCorrection({ Icone, label, requis, children }) {
  return (
    <div className="flex items-start gap-2">
      <span aria-hidden className="w-7 h-7 mt-0.5 rounded-lg bg-ls-blue-50 text-ls-blue-800 flex items-center justify-center shrink-0"><Icone className="w-4 h-4" /></span>
      <label className="flex-1 min-w-0 space-y-1">
        <span className="block text-sm font-bold text-slate-700 leading-tight pt-1">{label}{requis && <span className="text-red-600"> *</span>}</span>
        {children}
      </label>
    </div>
  );
}
function ChampUnite({ value, onChange, unite }) {
  return (
    <span className="flex w-full max-w-[260px] rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-ls-blue-500 focus-within:ring-2 focus-within:ring-ls-blue-100">
      <input type="number" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 px-3 py-2 text-sm text-[#0B1E45] font-chiffres focus:outline-none" />
      <span className="px-3 flex items-center bg-slate-50 border-l border-slate-200 text-sm text-slate-600">{unite}</span>
    </span>
  );
}

/** Modification d'un pointage par la RAF, la Direction ou le support : motif obligatoire, tout est tracé */
function FenetreCorrection({ j, sites, onClose, onToast }) {
  const d = j.details || {};
  const [f, setF] = useState({ situation: j.situation, site: j.site || "", vehicule: d.vehicule || "", compteur: d.compteur ?? "", unite: d.unite || "km",
    motifSansCamion: d.motif || "", lieu: d.lieu || "", commentaire: d.commentaire || "", compteurFin: j.soir?.compteurFin ?? "", motif: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const s = situationDe(f.situation);
  const c = correctionPointage(j, f, sites);
  const avecSoir = !!(s?.soir && s?.vehicule && j.soir?.etat === "declaree" && j.soir?.compteurFin != null);
  const vehicules = [...new Set([f.vehicule, ...ENGINS.map((e) => e.id)].filter(Boolean))];
  const enregistrer = async () => {
    setEnvoi(true);
    try { const r = await commandePointage("corrigerPointage", { id: j.id, ...f }); onToast(`✅ ${j.nom} : pointage modifié (${r?.resume || "enregistré"})`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Modifier le pointage" sous={j.nom} Icone={Clock} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl bg-violet-50 border border-violet-100 p-2.5 text-xs text-violet-900">
          <Info className="w-4 h-4 text-violet-700 shrink-0" />
          <p>Pointage du {dateFr(j.date)}{j.declaration?.par?.nom ? `, saisi par ${j.declaration.par.nom}` : ""}. La modification et son motif restent dans l'historique de la journée.</p>
        </div>
        <LigneCorrection Icone={ClipboardCheck} label="Situation" requis>
          <Select value={f.situation} onChange={(e) => set("situation", e.target.value)} className={classeCorrection}>
            {SITUATIONS.map((x) => <option key={x.k} value={x.k}>{x.libelle}</option>)}
          </Select>
        </LigneCorrection>
        <LigneCorrection Icone={MapPin} label="Site" requis={!!s?.surSite}>
          <Select value={f.site} onChange={(e) => set("site", e.target.value)} recherche className={classeCorrection}>
            <option value="">Aucun site</option>
            {sites.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </LigneCorrection>
        {s?.vehicule && <>
          <LigneCorrection Icone={Truck} label="Camion / engin" requis>
            <Select value={f.vehicule} onChange={(e) => set("vehicule", e.target.value)} recherche className={classeCorrection}>
              <option value="">Choisir</option>
              {vehicules.map((x) => <option key={x} value={x}>{getEngin(x) ? `${x} (${getEngin(x).marque})` : x}</option>)}
            </Select>
          </LigneCorrection>
          <LigneCorrection Icone={Gauge} label={`Compteur du matin (${f.unite === "h" ? "h" : "km"})`} requis>
            <ChampUnite value={f.compteur} onChange={(v) => set("compteur", v)} unite={f.unite === "h" ? "heures" : "km"} />
          </LigneCorrection>
          {avecSoir && <LigneCorrection Icone={Gauge} label="Compteur du soir" requis>
            <ChampUnite value={f.compteurFin} onChange={(v) => set("compteurFin", v)} unite={f.unite === "h" ? "heures" : "km"} />
          </LigneCorrection>}
        </>}
        {s?.motif && <LigneCorrection Icone={HelpCircle} label="Motif sans camion">
          <Select value={f.motifSansCamion} onChange={(e) => set("motifSansCamion", e.target.value)} className={classeCorrection}>
            <option value="">— Choisir la situation —</option>{[...MOTIFS_CHOIX_SANS_CAMION, ...(f.motifSansCamion && !MOTIFS_CHOIX_SANS_CAMION.includes(f.motifSansCamion) ? [f.motifSansCamion] : [])].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </LigneCorrection>}
        {s?.lieu && <LigneCorrection Icone={MapPin} label="Lieu"><input value={f.lieu} onChange={(e) => set("lieu", e.target.value)} className={classeCorrection} /></LigneCorrection>}
        {(s?.commentaire || f.commentaire) && <LigneCorrection Icone={MessageSquare} label="Précision" requis={!!s?.commentaire}><input value={f.commentaire} onChange={(e) => set("commentaire", e.target.value)} className={classeCorrection} /></LigneCorrection>}
        {s && !s.soir && j.soir && <p className="text-xs font-bold text-amber-700">La fin de journée déjà pointée sera retirée (pas de fin de journée pour cette situation).</p>}
        <LigneCorrection Icone={MessageSquare} label="Motif de la modification" requis>
          <textarea value={f.motif} onChange={(e) => set("motif", e.target.value.slice(0, 250))} maxLength={250} rows={3} placeholder="Ex. : Erreur du superviseur : mauvais camion" className={`${classeCorrection} resize-y`} />
          <span className="block text-right text-[11px] text-slate-500 font-chiffres">{f.motif.length} / 250</span>
        </LigneCorrection>
        {c.champs.length > 0 ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs space-y-0.5">
            {c.champs.map((x) => <div key={x.libelle}><b>{x.libelle}</b> : {x.avant} → <b className="text-violet-700">{x.apres}</b></div>)}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-xs text-amber-700"><Info className="w-4 h-4 text-orange-500 shrink-0" /><span className="font-bold">Aucun changement.</span></div>
        )}
        {c.erreurs.filter((x) => !/^Aucun changement/.test(x)).slice(0, 1).map((x) => <p key={x} className="text-xs font-bold text-red-700">{x}</p>)}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white border-2 border-slate-300 text-[#0B1E45] text-sm font-bold"><X className="w-4 h-4" /> Annuler</button>
          <button onClick={enregistrer} disabled={envoi || c.erreurs.length > 0 || f.motif.trim().length < 4}
            className="flex-[1.6] min-w-0 flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-gradient-to-r from-violet-700 to-violet-500 text-white text-sm font-black shadow-sm disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}<span className="mot-entier">Enregistrer la modification</span>
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Suppression d'un pointage : copie gardée dans les suppressions, la personne redevient à pointer ce jour-là */
function FenetreSuppression({ j, onClose, onToast }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const supprimer = async () => {
    setEnvoi(true);
    try { await commandePointage("supprimerPointage", { id: j.id, motif }); onToast(`${j.nom} : pointage du ${dateFr(j.date)} supprimé`); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Supprimer le pointage — ${j.nom}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm rounded-xl bg-red-50 border border-red-200 text-red-900 p-3">
          Pointage du <b>{dateFr(j.date)}</b> : {resumeJour(j)}{j.site ? ` · ${j.site}` : ""}. Il sera retiré de la journée (une copie est gardée pour la Direction) et la personne redeviendra « à pointer » ce jour-là.
        </p>
        <Champ label="Motif de la suppression" requis>
          <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Pointage en double, mauvaise personne" className={classeChamp} />
        </Champ>
        <button onClick={supprimer} disabled={envoi || motif.trim().length < 4}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-red-700 to-red-500 text-white text-sm font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Supprimer le pointage
        </button>
      </div>
    </Fenetre>
  );
}

function FenetreRetour({ j, onClose, onRetourner }) {
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre={`Retourner — ${j.nom}`} onClose={onClose}>
      <Champ label="Motif du retour" requis>
        <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Photo illisible, mauvais camion" className={classeChamp} />
      </Champ>
      <button onClick={() => onRetourner(motif)} disabled={motif.trim().length < 4}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">Retourner pour correction</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Réglages (Direction)
const initialesNom = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
/**
 * Valideur des pointages et des rations par site (Mme SOULAMA, 14/12/2026) : sur un site qui en a un, lui seul confirme
 * les journées et envoie les rations ; la Direction le supplée ; les autres sites gardent tous les responsables.
 */
function ValideursSites({ c, setC, sites, utilisateurs }) {
  const [site, setSite] = useState("");
  const [uid, setUid] = useState("");
  const v = c.validateursSites || {};
  const lignes = Object.entries(v).filter(([, l]) => (l || []).length).sort(([a], [b]) => a.localeCompare(b, "fr"));
  const maj = (s, l) => { const x = { ...v }; if (l.length) x[s] = l; else delete x[s]; setC({ ...c, validateursSites: x }); };
  const ajouter = () => {
    const u = utilisateurs.find((x) => x.uid === uid);
    if (!site || !u) return;
    const l = v[site] || [];
    if (!l.some((x) => x.uid === u.uid)) maj(site, [...l, { uid: u.uid, nom: u.nom }]);
    setUid("");
  };
  return (
    <Carte titre="Valideurs par site (pointage et rations)" Icone={ShieldCheck}>
      <p className="text-xs text-slate-500 -mt-1">Sur un site qui a un valideur, lui seul confirme les pointages et envoie les rations en Caisse ; la Direction peut le suppléer. Les autres superviseurs continuent de pointer. Un site sans valideur : tous les responsables. « {LIBELLE_SITE_MOBILE} » : la personne valide en plus sur le site de son entrée du jour.</p>
      {lignes.length ? (
        <ul className="space-y-1.5">
          {lignes.map(([s, l]) => (
            <li key={s} className="rounded-2xl border border-slate-200 bg-white p-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-black text-ls-blue-900 mot-entier min-w-[8rem]"><MapPin className="w-4 h-4 text-ls-orange-500 shrink-0" />{s === SITE_MOBILE ? LIBELLE_SITE_MOBILE : s}</span>
              {l.map((x) => (
                <span key={x.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(x.nom)}</span>
                  <span className="mot-entier">{x.nom}</span>
                  <button type="button" onClick={() => maj(s, l.filter((y) => y.uid !== x.uid))} className="w-5 h-5 rounded-full hover:bg-emerald-200 flex items-center justify-center" aria-label={`Retirer ${x.nom} de ${s}`}><X className="w-3 h-3" /></button>
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center">Aucun valideur désigné : tous les responsables confirment partout.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site">
          <option value="">Choisir le site…</option>
          <option value={SITE_MOBILE}>{LIBELLE_SITE_MOBILE}</option>
          {sites.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} aria-label="Valideur">
          <option value="">Choisir le valideur…</option>
          {utilisateurs.filter((u) => u.actif !== false).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
        </Select>
        <button type="button" disabled={!site || !uid} onClick={ajouter} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
      <SuppleantsSites c={c} setC={setC} utilisateurs={utilisateurs} />
      <p className="text-[11px] text-slate-500">N’oubliez pas « Enregistrer les réglages » en bas de la page.</p>
    </Carte>
  );
}

/** Suppléant du valideur (Mme SOULAMA, 16/12/2026 : « quand Stone n'est pas là, Landry peut le remplacer ») */
function SuppleantsSites({ c, setC, utilisateurs }) {
  const [site, setSite] = useState("");
  const [uid, setUid] = useState("");
  const v = c.suppleantsSites || {};
  const sitesTitulaires = Object.entries(c.validateursSites || {}).filter(([s, l]) => s !== SITE_MOBILE && (l || []).length).map(([s]) => s).sort((a, b) => a.localeCompare(b, "fr"));
  const lignes = Object.entries(v).filter(([, l]) => (l || []).length).sort(([a], [b]) => a.localeCompare(b, "fr"));
  const maj = (s, l) => { const x = { ...v }; if (l.length) x[s] = l; else delete x[s]; setC({ ...c, suppleantsSites: x }); };
  const ajouter = () => {
    const u = utilisateurs.find((x) => x.uid === uid);
    if (!site || !u) return;
    const l = v[site] || [];
    if (!l.some((x) => x.uid === u.uid)) maj(site, [...l, { uid: u.uid, nom: u.nom }]);
    setUid("");
  };
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
      <p className="text-sm font-black text-ls-blue-900 flex items-center gap-1.5"><UserCheck className="w-4 h-4 text-amber-600" /> Suppléant quand le valideur est absent</p>
      <p className="text-xs text-slate-600">Le suppléant valide les pointages et envoie les rations du site les jours où le valideur n’est pas au travail sur ce site (pas encore pointé, repos, malade, congé, mission, pointé ailleurs).</p>
      {lignes.map(([s, l]) => (
        <div key={s} className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ls-blue-900 mot-entier min-w-[8rem]"><MapPin className="w-4 h-4 text-ls-orange-500 shrink-0" />{s}</span>
          {l.map((x) => (
            <span key={x.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-white border border-amber-300 text-amber-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(x.nom)}</span>
              <span className="mot-entier">{x.nom}</span>
              <button type="button" onClick={() => maj(s, l.filter((y) => y.uid !== x.uid))} className="w-5 h-5 rounded-full hover:bg-amber-200 flex items-center justify-center" aria-label={`Retirer ${x.nom} de ${s}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      ))}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} aria-label="Site du valideur">
          <option value="">Choisir le site…</option>
          {sitesTitulaires.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} aria-label="Suppléant">
          <option value="">Choisir le suppléant…</option>
          {utilisateurs.filter((u) => u.actif !== false).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
        </Select>
        <button type="button" disabled={!site || !uid} onClick={ajouter} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
    </div>
  );
}

/** Personnes autorisées à supprimer un pointage erroné, même confirmé (Mme SOULAMA, 15/12/2026) */
function SuppresseursPointage({ c, setC, utilisateurs }) {
  const [uid, setUid] = useState("");
  const liste = c.suppresseurs || [];
  const maj = (l) => setC({ ...c, suppresseurs: l });
  const ajouter = () => {
    const u = utilisateurs.find((x) => x.uid === uid);
    if (u && !liste.some((x) => x.uid === u.uid)) maj([...liste, { uid: u.uid, nom: u.nom }]);
    setUid("");
  };
  return (
    <Carte titre="Gestion des pointages (tous les sites)" Icone={ShieldCheck}>
      <p className="text-xs text-slate-500 -mt-1">Ces personnes peuvent, sur tous les sites, confirmer, modifier ou supprimer un pointage, même déjà confirmé, avec un motif et leur code personnel. La RAF, la Direction et le support le peuvent toujours. Une journée déjà comprise dans une demande de rations ne se supprime pas et ne change ni de situation ni de site. Chacun peut aussi corriger son propre pointage pendant 2 heures.</p>
      {liste.length ? (
        <div className="flex flex-wrap gap-2">
          {liste.map((x) => (
            <span key={x.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-red-50 border border-red-200 text-red-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(x.nom)}</span>
              <span className="mot-entier">{x.nom}</span>
              <button type="button" onClick={() => maj(liste.filter((y) => y.uid !== x.uid))} className="w-5 h-5 rounded-full hover:bg-red-200 flex items-center justify-center" aria-label={`Retirer ${x.nom}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center">Personne en plus de la RAF, de la Direction et du support.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} aria-label="Personne autorisée">
          <option value="">Choisir la personne…</option>
          {utilisateurs.filter((u) => u.actif !== false).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
        </Select>
        <button type="button" disabled={!uid} onClick={ajouter} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
      <p className="text-[11px] text-slate-500">N’oubliez pas « Enregistrer les réglages » en bas de la page.</p>
    </Carte>
  );
}

/** Pointage assisté permis même à Tongon (Mme SOULAMA, 21/12/2026 : Landry) */
function AssistesTongonPointage({ c, setC, utilisateurs }) {
  const [uid, setUid] = useState("");
  const liste = c.assistesAutonome || [];
  const maj = (l) => setC({ ...c, assistesAutonome: l });
  const ajouter = () => {
    const u = utilisateurs.find((x) => x.uid === uid);
    if (u && !liste.some((x) => x.uid === u.uid)) maj([...liste, { uid: u.uid, nom: u.nom }]);
    setUid("");
  };
  return (
    <Carte titre="Pointer à la place d'une personne, même à Tongon" Icone={Users}>
      <p className="text-xs text-slate-500 -mt-1">À Tongon, chacun se pointe lui-même. Ces personnes peuvent quand même pointer à la place d'un chauffeur (pointage assisté, avec un motif et leur code personnel) ; la journée reste à confirmer par le valideur du site.</p>
      {liste.length ? (
        <div className="flex flex-wrap gap-2">
          {liste.map((x) => (
            <span key={x.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-red-50 border border-red-200 text-red-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(x.nom)}</span>
              <span className="mot-entier">{x.nom}</span>
              <button type="button" onClick={() => maj(liste.filter((y) => y.uid !== x.uid))} className="w-5 h-5 rounded-full hover:bg-red-200 flex items-center justify-center" aria-label={`Retirer ${x.nom}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center">Personne pour le moment.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} aria-label="Personne autorisée">
          <option value="">Choisir la personne…</option>
          {utilisateurs.filter((u) => u.actif !== false).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
        </Select>
        <button type="button" disabled={!uid} onClick={ajouter} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
      <p className="text-[11px] text-slate-500">N’oubliez pas « Enregistrer les réglages » en bas de la page.</p>
    </Carte>
  );
}

/** Rayon de pointage élargi pour certaines personnes (Mme SOULAMA, 18/12/2026 : M. Badji, 200 km) */
function MargesZonePointage({ c, setC, utilisateurs }) {
  const [uid, setUid] = useState("");
  const [km, setKm] = useState("200");
  const liste = c.margesZone || [];
  const maj = (l) => setC({ ...c, margesZone: l });
  const ajouter = () => {
    const u = utilisateurs.find((x) => x.uid === uid);
    const n = Math.min(300, Math.round(Number(km)));
    if (u && n > 0) maj([...liste.filter((x) => x.uid !== u.uid), { uid: u.uid, nom: u.nom, km: n }]);
    setUid("");
  };
  return (
    <Carte titre="Rayon de pointage élargi" Icone={MapPin}>
      <p className="text-xs text-slate-500 -mt-1">Pour une personne qui se déplace entre les sites : sa position est acceptée jusqu'à la distance choisie autour des zones de pointage de son site, au lieu de 5 km. Pas de refus à Tongon, pas de signalement « hors zone », et la journée d'un superviseur reste confirmée d'office dans ce rayon. 300 km au plus.</p>
      {liste.length ? (
        <div className="flex flex-wrap gap-2">
          {liste.map((x) => (
            <span key={x.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-sky-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(x.nom)}</span>
              <span className="mot-entier">{x.nom} · {x.km} km</span>
              <button type="button" onClick={() => maj(liste.filter((y) => y.uid !== x.uid))} className="w-5 h-5 rounded-full hover:bg-sky-200 flex items-center justify-center" aria-label={`Retirer ${x.nom}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center">Personne : 5 km pour tout le monde.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_7rem_auto] gap-2">
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} aria-label="Personne">
          <option value="">Choisir la personne…</option>
          {utilisateurs.filter((u) => u.actif !== false).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
        </Select>
        <input type="number" min="6" max="300" value={km} onChange={(e) => setKm(e.target.value)} className={classeChamp} aria-label="Rayon en km" placeholder="km" />
        <button type="button" disabled={!uid || !(Number(km) > 0)} onClick={ajouter} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
      <p className="text-[11px] text-slate-500">N’oubliez pas « Enregistrer les réglages » en bas de la page.</p>
    </Carte>
  );
}

/** Contrôles « hors zone » d'une journée (zones de pointage du site, 15/12/2026) */
const MOMENTS_ZONE = { matin: "matin", soir: "fin de journée", second: "second service", second_soir: "fin du second service" };
function horsZoneJournee(j) {
  const assiste = { matin: j?.declaration?.assiste, soir: j?.soir?.declaration?.assiste, second: j?.second?.declaration?.assiste, second_soir: j?.second?.soir?.declaration?.assiste };
  return Object.entries(j?.zoneControle || {}).filter(([, c]) => c?.statut === "hors_zone").map(([k, c]) => ({ moment: MOMENTS_ZONE[k] || k, km: Number(c.km) || 0, assiste: !!assiste[k] }));
}

/** Zones de pointage apprises pour chaque site (lecture) */
function ZonesPointage() {
  const [sites, setSites] = useState(null);
  useEffect(() => { commandePointage("zonesPointage", {}).then((r) => setSites(r?.sites || [])).catch(() => setSites([])); }, []);
  return (
    <Carte titre="Zones de pointage par site" Icone={MapPin}>
      <p className="text-xs text-slate-500 -mt-1">Lieux où l'on pointe habituellement, matin et soir, appris des pointages faits par les personnes elles-mêmes (GPS précis, au moins 3 personnes). Recalculés chaque jour jusqu'au 21/12/2026, figés à partir du 22/12/2026. Un pointage à plus de 5 km d'une zone de son site est signalé (dès le 16/12/2026) au valideur du site, aux coordinateurs, aux RH et à la Direction.</p>
      {sites === null ? <ChargementZone /> : !sites.length ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">Les zones seront calculées au prochain passage (toutes les 30 minutes).</div>
      ) : (
        <ul className="space-y-1.5">
          {sites.map((s) => (
            <li key={s.site} className="rounded-xl border border-slate-200 bg-white p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-800 mot-entier">{s.site}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${s.definitif ? "bg-emerald-100 text-emerald-800" : s.zones?.length ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{s.definitif ? "Définitive" : s.zones?.length ? "En apprentissage" : "Pas encore assez de pointages"}</span>
              </div>
              {(s.zones || []).map((z, i) => (
                <a key={i} href={`https://www.google.com/maps?q=${z.lat},${z.lng}`} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1.5 text-xs text-ls-blue-700 underline">
                  <MapPin className="w-3.5 h-3.5" />Zone {i + 1} : rayon {String(z.rayonKm).replace(".", ",")} km · {z.personnes} personnes · {z.points} pointages
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

function Reglages({ config, participants, attendus, onToast }) {
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const [c, setC] = useState(config);
  useEffect(() => setC(config), [config]);
  const [enCours, setEnCours] = useState(false);

  const enregistrerConfig = async () => {
    setEnCours(true);
    try { await commandePointage("enregistrerConfigPointage", c); onToast("Réglages du pointage enregistrés"); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const basculer = (liste, x) => (liste.includes(x) ? liste.filter((y) => y !== x) : [...liste, x]);

  return (
    <div className="space-y-4">
      {/* Habillage du 09/11/2026 : état en bandeau, réglages en cartes (mêmes champs, même enregistrement) */}
      <Bandeau>
        <div className="flex items-center gap-3">
          <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${config.actif ? "bg-emerald-400 text-emerald-950" : "bg-white/15"}`}><Power className="w-5 h-5" /></span>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75">État enregistré</div>
            <div className="text-xl font-black leading-tight">{config.actif ? "Pointage en service" : "Pointage arrêté"}</div>
            {config.actif && config.enServiceDepuis && <div className="text-xs text-white/80">depuis le {config.enServiceDepuis.split("-").reverse().join("/")}</div>}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Attendus" valeur={attendus} sous={config.sitesPilotes.length ? config.sitesPilotes.join(", ") : "tous sites"} onClick={() => defiler("pt-reg-attendus")} />
          <ChiffreBandeau libelle="Responsables" valeur={config.superviseurs.length} alerte={!config.superviseurs.length} onClick={() => defiler("pt-reg-responsables")} />
          <ChiffreBandeau libelle="Suivi RH" valeur={(config.rhUids || []).length} onClick={() => defiler("pt-reg-rh")} />
        </div>
        <p className="text-[11px] text-white/80">La validation des pointages se fait dans l’onglet <b className="text-white">Équipe du jour</b>.</p>
      </Bandeau>

      <Carte titre="Mise en service">
        <label className={`flex items-center gap-3 rounded-2xl border-2 p-3 cursor-pointer transition-colors ${c.actif ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
          <input type="checkbox" checked={c.actif} onChange={(e) => setC({ ...c, actif: e.target.checked })} className="sr-only peer" />
          <span aria-hidden className={`relative w-12 h-7 rounded-full shrink-0 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ls-blue-400 ${c.actif ? "bg-emerald-500" : "bg-slate-300"}`}>
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${c.actif ? "left-6" : "left-1"}`} />
          </span>
          <span className={`text-sm font-bold ${c.actif ? "text-emerald-800" : "text-slate-700"}`}>
            {c.actif ? "Pointage en service : rappels envoyés aux personnes attendues" : "Pointage arrêté : aucun rappel, aucun accès pour le personnel"}
          </span>
        </label>
        <p className="text-sm rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 text-ls-blue-900">
          <b>Sites en service : tous.</b> Sont attendues les personnes inscrites au planning par la RH, quel que soit leur site.
        </p>
      </Carte>

      <Carte titre="Horaires et rappels">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[["matin", Sun, "Matin", "bg-amber-50 border-amber-200", "text-amber-600", "heure", "fin", "Pointage", "Fin des rappels"], ["soir", Moon, "Soir", "bg-indigo-50 border-indigo-200", "text-indigo-600", "heureSoir", "finSoir", "Pointage", "Fin des rappels"]].map(([k, I, titre, fond, teinte, h, f, lh, lf]) => (
            <div key={k} className={`rounded-2xl border p-3 space-y-2 ${fond}`}>
              <div className="flex items-center gap-2 text-sm font-black text-slate-800"><I className={`w-5 h-5 ${teinte}`} />{titre}</div>
              <div className="grid grid-cols-2 gap-2">
                <Champ label={lh}><input type="time" value={c[h]} onChange={(e) => setC({ ...c, [h]: e.target.value })} className={classeChamp} aria-label={k === "matin" ? "Pointage du matin" : "Pointage du soir"} /></Champ>
                <Champ label={lf}><input type="time" value={c[f]} onChange={(e) => setC({ ...c, [f]: e.target.value })} className={classeChamp} aria-label={k === "matin" ? "Fin des rappels du matin" : "Fin des rappels du soir"} /></Champ>
              </div>
              <div className="flex flex-wrap gap-1">
                {cadenceRappels(c, k === "soir" ? "soir" : undefined).map((m) => <span key={m} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700"><Bell className="w-3 h-3" />{heureDe(m)}</span>)}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">Alerte aux responsables après le 2e rappel ; à la fin, « non renseignée » (jamais une absence).</p>
      </Carte>

      <Carte titre="Responsables de tous les sites" id="pt-reg-responsables">
        <p className="text-xs text-slate-500 -mt-1">Ils confirment les pointages, pointent pour ceux sans téléphone et reçoivent les alertes.</p>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <Select value="" onChange={(e) => { const u = utilisateurs.find((x) => x.uid === e.target.value); if (u) setC({ ...c, superviseurs: [...c.superviseurs, { uid: u.uid, nom: u.nom }] }); }} className={classeChamp}>
              <option value="">Ajouter un responsable…</option>
              {utilisateurs.filter((u) => u.actif !== false && !c.superviseurs.some((s) => s.uid === u.uid)).map((u) => <option key={u.uid} value={u.uid}>{u.nom}{u.poste ? ` — ${u.poste}` : ""}</option>)}
            </Select>
          </div>
          <button type="button" onClick={() => setC({ ...c, superviseurs: [...c.superviseurs, ...utilisateurs
            .filter((u) => u.actif !== false && /SUPERVISEUR/i.test(u.poste || "") && !c.superviseurs.some((s) => s.uid === u.uid))
            .map((u) => ({ uid: u.uid, nom: u.nom }))] })}
            className="shrink-0 px-3 rounded-xl bg-ls-blue-50 hover:bg-ls-blue-100 text-ls-blue-700 text-xs font-bold flex items-center gap-1"><UserPlus className="w-4 h-4" /><span className="hidden sm:inline">Tous les</span> superviseurs</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {c.superviseurs.map((s) => (
            <span key={s.uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-ls-orange-500 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(s.nom)}</span>
              {s.nom}<button onClick={() => setC({ ...c, superviseurs: c.superviseurs.filter((x) => x.uid !== s.uid) })} className="w-5 h-5 rounded-full hover:bg-ls-orange-200 flex items-center justify-center" aria-label={`Retirer ${s.nom}`}><X className="w-3 h-3" /></button>
            </span>
          ))}
          {!c.superviseurs.length && <span className="w-full rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />Aucun responsable : personne ne pourra confirmer ni pointer pour les autres.</span>}
        </div>
      </Carte>

      <ValideursSites c={c} setC={setC} sites={tousLesSites(sitesAjoutes)} utilisateurs={utilisateurs} />
      <ZonesPointage />
      <SuppresseursPointage c={c} setC={setC} utilisateurs={utilisateurs} />
      <AssistesTongonPointage c={c} setC={setC} utilisateurs={utilisateurs} />
      <MargesZonePointage c={c} setC={setC} utilisateurs={utilisateurs} />

      <Carte titre="RH : situations non renseignées" id="pt-reg-rh">
        <p className="text-xs text-slate-500 -mt-1">Ces personnes reçoivent le point des situations non renseignées en fin de journée.</p>
        <Select value="" onChange={(e) => e.target.value && setC({ ...c, rhUids: basculer(c.rhUids, e.target.value) })} className={classeChamp}>
          <option value="">Ajouter une personne…</option>
          {utilisateurs.filter((u) => u.actif !== false && !c.rhUids.includes(u.uid)).map((u) => <option key={u.uid} value={u.uid}>{u.nom}</option>)}
        </Select>
        <div className="flex flex-wrap gap-1.5">
          {c.rhUids.map((uid) => { const nom = utilisateurs.find((u) => u.uid === uid)?.nom || uid; return (
            <span key={uid} className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-900 text-xs font-bold">
              <span className="w-6 h-6 rounded-full bg-ls-blue-600 text-white text-[10px] font-black flex items-center justify-center">{initialesNom(nom)}</span>
              {nom}<button onClick={() => setC({ ...c, rhUids: basculer(c.rhUids, uid) })} className="w-5 h-5 rounded-full hover:bg-ls-blue-200 flex items-center justify-center" aria-label={`Retirer ${nom}`}><X className="w-3 h-3" /></button>
            </span>
          ); })}
        </div>
      </Carte>

      <div className="sticky bottom-20 z-20">
        <button onClick={enregistrerConfig} disabled={enCours} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {enCours ? "Enregistrement…" : "Enregistrer les réglages"}
        </button>
      </div>

      <Carte titre="Personnes attendues au pointage (tous sites)" id="pt-reg-attendus">
        <p className="text-xs text-slate-500">Les chauffeurs ne sont pas fixes sur un site : chacun indique chaque matin le site où il se trouve.</p>
        <EditeurEquipe participants={participants} utilisateurs={utilisateurs} personnel={personnel?.personnel || []} onToast={onToast} />
      </Carte>
    </div>
  );
}

/** Liste unique des personnes attendues (personnel ; le compte est rattaché par le nom). Responsables : Réglages. */
function EditeurEquipe({ participants, utilisateurs, personnel, onToast }) {
  const [membres, setMembres] = useState(participants || []);
  useEffect(() => setMembres(participants || []), [participants]);
  const [enCours, setEnCours] = useState(false);
  const [recherche, setRecherche] = useState("");
  const trouves = recherche.trim() ? membres.filter((m) => nomCorrespond(m.nom, recherche)) : membres;
  const compteDe = (nom) => utilisateurs.find((u) => u.actif !== false && u.nom === nom)?.uid || null;
  const candidats = useMemo(() => {
    const vus = new Set(membres.map((m) => m.nom));
    return personnel.filter((p) => !vus.has(p.nom)).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [personnel, membres]);
  const ajouter = (p) => setMembres((l) => [...l, { nom: p.nom, uid: compteDe(p.nom), fonction: p.poste || "" }]);
  // Ajout en bloc par catégorie de la paie (ex. tous les conducteurs)
  const categories = [...new Set(personnel.map((p) => p.categorie).filter(Boolean))].sort();
  const ajouterCategorie = (cat) => setMembres((l) => {
    const vus = new Set(l.map((m) => m.nom));
    return [...l, ...personnel.filter((p) => p.categorie === cat && !vus.has(p.nom)).map((p) => ({ nom: p.nom, uid: compteDe(p.nom), fonction: p.poste || "" }))];
  });
  const enregistrer = async () => {
    setEnCours(true);
    try {
      const e = nettoyerEquipe({ membres });
      await commandePointage("enregistrerEquipePointage", e);
      onToast(`Liste enregistrée : ${e.membres.length} personne(s) attendue(s) au pointage`);
    } catch (err) { onToast("❌ " + messageErreur(err), "err"); } finally { setEnCours(false); }
  };
  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-bold text-slate-600 mb-1">Personnes attendues au pointage ({membres.length})</div>
        {membres.length > 0 && (
          <div className="relative mb-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher dans la liste par nom"
              aria-label="Rechercher une personne attendue" className={`${classeChamp} pl-9 pr-9`} />
            {recherche && <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
          </div>
        )}
        {recherche.trim() && <p className="text-xs text-slate-600 mb-1">{trouves.length ? `${trouves.length} personne(s) trouvée(s) sur ${membres.length}` : `Personne de la liste ne correspond à « ${recherche.trim()} ».`}</p>}
        <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto border border-slate-200 rounded-2xl bg-white">
          {trouves.map((m) => (
            <li key={m.nom} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
              <span className="w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-800 text-[11px] font-black flex items-center justify-center shrink-0">{initialesNom(m.nom)}</span>
              <span className="min-w-0 flex-1">
                <span className="block mot-entier font-semibold text-slate-900">{m.nom}</span>
                <span className="block truncate text-xs text-slate-500">{m.fonction || "—"}</span>
              </span>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${m.uid ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{m.uid ? "compte" : "sans compte"}</span>
              <button onClick={() => setMembres((l) => l.filter((x) => x.nom !== m.nom))} className="w-7 h-7 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center shrink-0" aria-label={`Retirer ${m.nom}`}><X className="w-4 h-4" /></button>
            </li>
          ))}
          {!membres.length && <li className="px-2 py-2 text-xs text-slate-500">Personne pour l’instant.</li>}
        </ul>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {categories.map((cat) => (
            <button key={cat} type="button" onClick={() => ajouterCategorie(cat)} className="px-2.5 py-1 rounded-full bg-ls-blue-50 hover:bg-ls-blue-100 border border-ls-blue-100 text-ls-blue-700 text-[11px] font-bold">
              + {cat.toLowerCase()} ({personnel.filter((p) => p.categorie === cat).length})
            </button>
          ))}
        </div>
        <div className="mt-2">
          <Select value="" onChange={(e) => { const p = candidats.find((x) => x.nom === e.target.value); if (p) ajouter(p); }} className={classeChamp} recherche aria-label="Ajouter une personne">
            <option value="">Ajouter une personne…</option>
            {candidats.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{[p.poste, p.site].filter(Boolean).length ? ` — ${[p.poste, p.site].filter(Boolean).join(" · ")}` : ""}</option>)}
          </Select>
        </div>
      </div>
      <button onClick={enregistrer} disabled={enCours} className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-500 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
        {enCours ? "Enregistrement…" : "Enregistrer la liste"}
      </button>
    </div>
  );
}


// v379 (maquette de David du 11/12/2026) : « Jours travaillés sans repos » : trois compteurs par gravité, recherche,
// filtre, une ligne par personne (initiales, depuis le, relève, nombre de jours en pastille), détail en touchant la ligne.
const NIVEAUX_REPOS = [
  { k: "rouge", label: "≥ 30 jours", test: (n) => n >= 30, bord: "#DC2626", fond: "bg-red-50", encre: "text-red-600", rond: "bg-red-100/70" },
  { k: "orange", label: "22 – 29 jours", test: (n) => n >= 22 && n < 30, bord: "#F97316", fond: "bg-orange-50", encre: "text-orange-600", rond: "bg-orange-100/70" },
  { k: "jaune", label: "≤ 21 jours", test: (n) => n < 22, bord: "#FACC15", fond: "bg-amber-50", encre: "text-amber-600", rond: "bg-amber-100/70" },
];
const niveauRepos = (n) => NIVEAUX_REPOS.find((x) => x.test(n)) || NIVEAUX_REPOS[2];
const initialesRepos = (nom) => String(nom || "").trim().split(/\s+/).slice(0, 2).map((m) => m[0] || "").join("").toUpperCase();
function AlertesSansRepos({ alertes }) {
  const [q, setQ] = useState("");
  const [niveau, setNiveau] = useState("");
  // v496 (18/12/2026) : la liste (souvent plus de 70 noms) poussait l'équipe du jour hors de l'écran ; repliée par défaut
  const [ouvert, setOuvert] = useState(false);
  const tries = [...alertes].sort((a, b) => b.n - a.n);
  const nq = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const visibles = tries.filter((x) => (!niveau || niveauRepos(x.n).k === niveau)
    && (!nq || String(x.nom || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(nq)));
  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-8 h-8 rounded-xl bg-ls-blue-50 text-ls-blue-600 flex items-center justify-center shrink-0"><CalendarDays className="w-4 h-4" /></span>
        <div className="min-w-0">
          <h3 className="font-black text-sm text-[#0B1E45] leading-tight">Jours travaillés sans repos ({alertes.length})</h3>
          <p className="text-[11px] text-slate-500 leading-snug">Personnel ayant dépassé ou approchant le seuil de repos</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {NIVEAUX_REPOS.map((x) => {
          const nb = alertes.filter((a) => x.test(a.n)).length;
          return (
            <button key={x.k} type="button" onClick={() => { const n = niveau === x.k && ouvert ? "" : x.k; setNiveau(n); setOuvert(!!n || !ouvert); }} aria-pressed={ouvert && niveau === x.k}
              className={`rounded-xl ${x.fond} px-1.5 py-1.5 flex items-center justify-center gap-1.5 ${ouvert && niveau === x.k ? "ring-2 ring-offset-1" : ""}`} style={{ "--tw-ring-color": x.bord }}>
              <Users className={`w-3.5 h-3.5 shrink-0 ${x.encre}`} />
              <span className="min-w-0 text-center">
                <span className={`block font-black text-base leading-none font-chiffres ${x.encre}`}>{nb}</span>
                <span className="block text-[10.5px] text-slate-600 whitespace-nowrap font-chiffres">{x.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setOuvert(!ouvert)} aria-expanded={ouvert}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-ls-blue-700">
        {ouvert ? "Replier la liste" : `Voir la liste (${alertes.length})`}
        <ChevronRight className={`w-4 h-4 transition-transform ${ouvert ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {ouvert && <>
      <div className="flex gap-2">
        <label className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un employé..." aria-label="Rechercher un employé"
            className="w-full pl-8 pr-2 py-1.5 rounded-xl border border-slate-200 bg-white text-xs placeholder:text-slate-400 focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none" />
        </label>
        <div className="shrink-0">
          <Select value={niveau} onChange={(e) => setNiveau(e.target.value)} icone={Filter} recherche={false} aria-label="Gravité"
            className="px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800">
            <option value="">Tous</option>
            {NIVEAUX_REPOS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
          </Select>
        </div>
      </div>
      {!visibles.length ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucune personne pour cette recherche.</p>
      ) : (
        <ul className="space-y-1.5">
          {visibles.map((x) => {
            const nv = niveauRepos(x.n);
            const organiser = x.palier >= 22;
            return (
              <li key={x.id}>
                <details className="group rounded-xl bg-white border border-slate-100 border-l-4" style={{ borderLeftColor: nv.bord }}>
                  <summary className="list-none cursor-pointer flex items-center gap-2 px-2 py-1.5">
                    <span className={`w-8 h-8 rounded-full ${nv.fond} ${nv.encre} flex items-center justify-center shrink-0 font-black text-[11px]`}>{initialesRepos(x.nom)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-sm text-slate-900 leading-tight mot-entier">{x.nom}</span>
                      <span className="flex flex-wrap items-center gap-x-1 text-[11px] text-slate-500">
                        <CalendarDays className="w-3 h-3 shrink-0" /><span className="whitespace-nowrap">Depuis le {dateFr(x.debut)}</span>
                        <span aria-hidden>·</span><span className="whitespace-nowrap">Relève à {organiser ? "organiser" : "préparer"}</span>
                      </span>
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ${nv.fond} ${nv.encre} font-black text-xs whitespace-nowrap shrink-0`}>
                      <CalendarDays className="w-3.5 h-3.5" /><span className="font-chiffres">{x.incomplet ? "≥ " : ""}{x.n} jours</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-90" />
                  </summary>
                  <p className="px-2 pb-2 text-[11px] text-slate-600">
                    {x.incomplet ? `Au moins ${x.n} jours (historique incomplet)` : `${x.n} jours travaillés`} depuis le {dateFr(x.debut)}. {organiser ? "Seuil de 22 jours atteint : relève à organiser." : "Seuil préventif de 20 jours atteint : relève à préparer."} Alerte seulement : aucune affectation n'est bloquée. Un repos confirmé remet le compteur à zéro.
                  </p>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      </>}
    </section>
  );
}

// Demande de ration par la personne (Mme SOULAMA, 29/12/2026) : sa ligne est surlignée dans la liste du site des Opérations,
// le superviseur la valide (avec d'autres) et la demande part en Caisse.
function DemandeRation({ jour, onToast }) {
  const [enCours, setEnCours] = useState(false);
  const d = jour.demandeRation;
  if (d?.statut === "envoyee") return <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800 flex items-center gap-2"><Utensils className="w-4 h-4 shrink-0" />Votre ration est envoyée à la Caisse{d.num ? ` (${d.num})` : ""}.</p>;
  if (d) return <p className="rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-bold text-amber-900 flex items-center gap-2"><Utensils className="w-4 h-4 shrink-0" />Ration demandée : votre superviseur va la valider.</p>;
  if (controlerDemandeRation(jour)) return null;
  const demander = async () => {
    setEnCours(true);
    try { await appeler("demanderMaRation", {}); onToast("Votre demande de ration est envoyée à votre superviseur."); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  return (
    <button type="button" disabled={enCours} onClick={demander}
      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 text-white font-black text-[15px] shadow disabled:from-slate-300 disabled:to-slate-300 flex items-center justify-center gap-2">
      <Utensils className="w-5 h-5" />{enCours ? "Envoi…" : "Demander ma ration du jour"}
    </button>
  );
}
