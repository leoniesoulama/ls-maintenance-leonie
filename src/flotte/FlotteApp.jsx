// =============================================================
// Module Flotte (Mme SOULAMA, 12/12/2026) : le dossier complet de chaque camion et engin, au même endroit.
//   Documents (dossiers carte grise, facture d'achat, VT, assurance, carte de transport, autres : DocumentsEngin.jsx), conducteurs (convois,
//   journées de production, pointages), sites (affectations, états, immobilisations), pannes, réparations, entretien
//   (vidanges, journalières, lavages, relevés), pneus, pièces posées, dépenses.
// Rien n'est ressaisi ici : les saisies restent faites dans la Maintenance, les Opérations, le Pointage et la Caisse.
// Lecture : saisies, stock et pneus déjà chargés par l'application ; conduite, sites et dépenses par la commande
// serveur `dossierEngin` (functions/dossier-engin.js). Logique : functions/shared/flotte/dossier.js.
// =============================================================
import { ouvrirPanne } from "../ouvrirPanne";
import React, { useEffect, useMemo, useState } from "react";
import {
  Truck, FileText, Users, MapPin, AlertTriangle, Wrench, Droplets, CircleDot, Package, Wallet, Gauge, CalendarDays,
  RefreshCw, Inbox, History, Clock, ChevronRight, CalendarCheck, ClipboardCheck, Lock,
  Route as IconeRoute, TrendingUp,
} from "lucide-react";
import FicheActivite from "../FicheActivite";
import { ficheInspection, PastilleInspection } from "../hse/InspectionsHse";
import { EnTeteModule, EnTetePage, BoutonRetour, ChargementZone } from "../habillage";
import { IllustrationOperations } from "../IllustrationsModules";
import Select from "../Select";
import Tableau, { Pastille } from "../Tableau";
import { Carte, classeChamp } from "../caisse/ui";
import { GrilleOnglets, Tuile, Recherche, initiales } from "../hse/habillageHse";
import DocumentsEngin from "./DocumentsEngin";
import { MaintenancierPanne, DetailsPanne, estPanneAffichable } from "../maintenance/InfosPanne";
import { resumeIntervention } from "../../functions/shared/maintenance/intervention.js";
import { trouverPanne } from "../../functions/shared/maintenance/trouver-panne.js";
import FichiersFlotte from "./FichiersFlotte";
import RelevesCompteurs from "../maintenance/RelevesCompteurs";
import { DetailJoursTravailles } from "../JoursTravailles";
import { BandeauCA, DetailCA } from "../ChiffreAffaires";
import { useVuePersistante } from "../vuePersistante";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { siteActuel } from "../../functions/shared/sites.js";
import { appeler, messageErreur } from "../session";
import { REGISTRE, FAMILLES, surChangementParc, getEngin } from "../data/parc";
import fichesInitiales from "../data/fiches-engins-initial.json";
import { suivreParc } from "../maintenance/maintenance-service";
import { useVehiculesJour } from "../vehiculesJour";
import { presencesDe } from "../../functions/shared/maintenance/parc-jour.js";
import { correspondRecherche } from "../../functions/shared/caisse/index.js";
import { cleMateriel, ETATS } from "../../functions/shared/maintenance/etats.js";
import { COMPTEURS } from "../../functions/shared/maintenance/registre.js";
import { clesEngin, estDeLengin, saisiesEngin, conducteursEngin, resumeEngin, dernierCompteur } from "../../functions/shared/flotte/dossier.js";

const FICHES = fichesInitiales.fiches || {};
const familleDe = (id) => FAMILLES.find((f) => f.id === id)?.label || id || "—";
const tsVal = (v) => (v == null ? 0 : typeof v === "number" ? v : v.seconds ? v.seconds * 1000 : Date.parse(v) || 0);
const jj = (v) => { const t = tsVal(v); if (!t) return "—"; const d = new Date(t); return d.toLocaleDateString("fr-FR"); };
const jjh = (v) => { const t = tsVal(v); if (!t) return "—"; const d = new Date(t); return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`; };
const iso = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const nombre = (n) => (n == null ? "—" : Math.round(Number(n)).toLocaleString("fr-FR"));
const plaque = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const TYPES = {
  panne: "Panne", accident: "Accident / incident", incident_pneu: "Incident pneu", reparation: "Réparation", attente_piece: "Attente de pièces",
  vidange: "Vidange", maintenance_journaliere: "Maintenance journalière", lavage: "Lavage", piece_changee: "Pièce posée", rebut: "Mise au rebut",
  releve_compteur: "Relevé de compteur", document_admin: "Document",
};
const SECTIONS = [
  { id: "documents", libelle: "Documents", Icone: FileText, teinte: "indigo" },
  { id: "conducteurs", libelle: "Qui l'a conduit", Icone: Users, teinte: "orange" },
  // Kilomètres enregistrés par les chauffeurs au pointage (16/12/2026)
  { id: "kilometres", libelle: "Kilomètres", Icone: IconeRoute, teinte: "bleu" },
  { id: "sites", libelle: "Sites et états", Icone: MapPin, teinte: "vert" },
  { id: "pannes", libelle: "Pannes", Icone: AlertTriangle, teinte: "rose" },
  { id: "reparations", libelle: "Réparations", Icone: Wrench, teinte: "bleu" },
  { id: "entretien", libelle: "Vidanges et entretien", Icone: Droplets, teinte: "sarcelle" },
  { id: "pneus", libelle: "Pneus", Icone: CircleDot, teinte: "ardoise" },
  { id: "pieces", libelle: "Pièces posées", Icone: Package, teinte: "violet" },
  { id: "depenses", libelle: "Dépenses", Icone: Wallet, teinte: "ambre" },
  // Inspections quotidiennes du HSE (13/12/2026)
  { id: "inspections", libelle: "Inspections HSE", Icone: ClipboardCheck, teinte: "violet" },
];

function Vide({ children }) {
  return <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-300" />{children}</div>;
}
function EtatPastille({ etat }) {
  const e = ETATS[etat];
  if (!e) return null;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold text-white whitespace-nowrap" style={{ background: e.couleur }}>{e.nom}</span>;
}

/** Liste de saisies de la Maintenance : une carte par saisie, qui ouvre sa fiche complète */
function ListeSaisies({ lignes, vide, onOuvrir, reparations = false }) {
  if (!lignes.length) return <Vide>{vide}</Vide>;
  return (
    <div className="space-y-2">
      {lignes.map((e) => {
        const ouverte = ["panne", "accident", "reparation", "attente_piece"].includes(e.type) && e.statut !== "termine" && !e.closed_at;
        const intervention = INTERVENTIONS.includes(e.type);
        return (
          <button key={e.id} onClick={() => onOuvrir(e)} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm p-3 hover:border-ls-blue-200 flex gap-3">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ouverte ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}>
              {e.type === "vidange" || e.type === "lavage" ? <Droplets className="w-5 h-5" /> : e.type === "piece_changee" || e.type === "rebut" ? <Package className="w-5 h-5" /> : e.type === "releve_compteur" ? <Gauge className="w-5 h-5" /> : ["panne", "accident", "incident_pneu"].includes(e.type) ? <AlertTriangle className="w-5 h-5" /> : <Wrench className="w-5 h-5" />}
            </span>
            <span className="flex-1 min-w-0">
              <span className="flex flex-wrap items-center gap-1.5">
                <b className="text-sm text-[#0B1E45]">{reparations && estPanneAffichable(e) ? `Réparation · ${TYPES[e.type] || e.type}` : TYPES[e.type] || e.type}</b>
                {(e.ticket_numero || e.ot_numero) && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{e.ticket_numero || e.ot_numero}</span>}
                {ouverte && <Pastille classe="bg-red-100 text-red-700">En cours</Pastille>}
              </span>
              {(e.description || e.piece) && <span className="block text-sm text-slate-800 mot-entier">{e.piece ? `${e.quantite ? `${e.quantite} × ` : ""}${e.piece}` : ""}{e.piece && e.description ? " — " : ""}{e.description || ""}</span>}
              {intervention && <MaintenancierPanne e={e} className="mt-0.5" />}
              {intervention && <DetailsPanne e={e} sansConstat={!!e.description} max={5} />}
              <span className="block text-[11px] text-slate-500 mt-0.5">{jjh(e.ts)} · {e.site || "—"} · {intervention ? "déclarée par " : ""}{String(e.maintenancier || "").split(" (")[0]}{(e.km ?? e.heures) != null ? ` · ${nombre(e.km ?? e.heures)} ${e.km != null ? "km" : "h"}` : ""}{e.closed_at ? ` · fermée le ${jj(e.closed_at)}` : ""}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-300 self-center shrink-0" />
          </button>
        );
      })}
    </div>
  );
}

// Saisies où un maintenancier intervient : son nom et le détail sont affichés (21/12/2026)
const msUn = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || 0 : t?.seconds ? t.seconds * 1000 : 0);
const msSaisie = (e) => msUn(e.closed_at) || msUn(e.ts);
const INTERVENTIONS = ["panne", "accident", "incident_pneu", "reparation", "attente_piece"];

export function Dossier({ engin, etatParc, entries, pneus, journalPneus, rendreFiche, session, peutAjouter, onToast, onRetour, demo = null }) {
  const [sectionGardee, setSection] = useVuePersistante("flotte-section", demo?.section || "documents");
  const section = sectionGardee === "papiers" ? "documents" : sectionGardee;
  const [distant, setDistant] = useState(demo?.distant || null);
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(0);
  const [ficheOuverte, setFicheOuverte] = useState(null);
  const [inspOuverte, setInspOuverte] = useState(null);
  const cles = useMemo(() => clesEngin(engin), [engin]);
  useEffect(() => {
    if (demo) return undefined;
    let fini = false;
    setDistant(null); setErreur("");
    appeler("dossierEngin", { immat: engin.id })
      .then((r) => { if (!fini) setDistant(r); })
      .catch((e) => { if (!fini) setErreur(messageErreur(e)); });
    return () => { fini = true; };
  }, [engin.id, charge]);

  const saisies = useMemo(() => saisiesEngin(entries, cles), [entries, cles]);
  // Réparations : saisies de réparation + pannes réparées (en tout ou en partie), avec qui a réparé (21/12/2026)
  const reparationsDossier = useMemo(() => [...saisies.reparations, ...saisies.pannes.filter((p) => {
    const r = resumeIntervention(p);
    return (r.ferme && !p.doublon_de) || r.partielles.length;
  })].sort((a, b) => msSaisie(b) - msSaisie(a)), [saisies]);
  const conduite = distant?.conduite || [];
  const resume = resumeEngin({ saisies, conduite });
  const compteur = dernierCompteur({ entries, conduite, cles });
  const conducteurs = useMemo(() => conducteursEngin(conduite), [conduite]);
  const fiche = FICHES[engin.id] || Object.entries(FICHES).find(([k]) => cles.has(plaque(k)))?.[1] || {};
  const montes = Object.values(pneus || {}).filter((p) => p.location === "CAMION" && estDeLengin(p.immat, cles)).sort((a, b) => String(a.position).localeCompare(String(b.position)));
  const journalPneusEngin = (journalPneus || []).filter((j) => estDeLengin(j.immat, cles)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 80);
  const etat = distant?.etat || etatParc || null;
  const site = etat?.site || distant?.sites?.find((s) => s.enCours)?.site || "—";
  const unite = engin.compteur === "h" ? "h" : "km";
  const enAttente = !distant && !erreur;



  const blocDistant = (contenu) => (enAttente ? <ChargementZone texte="Chargement du dossier…" />
    : erreur ? <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /><span className="flex-1">{erreur}</span>
      <button onClick={() => setCharge((n) => n + 1)} className="px-3 py-1.5 rounded-xl bg-white border border-red-200 font-bold text-xs inline-flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Réessayer</button></div>
    : contenu());

  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Tous les engins</BoutonRetour>
      <div className="rounded-3xl bg-gradient-to-br from-[#0B1E45] via-ls-blue-800 to-ls-blue-600 text-white p-4 shadow-lg">
        <div className="flex items-start gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><Truck className="w-6 h-6" /></span>
          <div className="min-w-0 flex-1">
            <div className="font-mono text-xl font-black leading-tight">{engin.id}</div>
            <div className="text-sm font-bold text-white/90 mot-entier">{engin.marque || "—"}</div>
            <div className="flex flex-wrap gap-1.5 mt-1.5 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-full bg-white/15">{familleDe(engin.famille)}</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{site}</span>
              {compteur && <span className="px-2 py-0.5 rounded-full bg-white/15 inline-flex items-center gap-1"><Gauge className="w-3 h-3" /><span className="font-chiffres">{nombre(compteur.valeur)}</span> {compteur.unite || unite} · {jj(compteur.at)}</span>}
              {engin.retire && <span className="px-2 py-0.5 rounded-full bg-red-500/80">Retiré de la flotte</span>}
              {distant?.engin?.sousTraitant && <span className="px-2 py-0.5 rounded-full bg-amber-400/90 text-amber-950">Sous-traitant : {distant.engin.sousTraitant}</span>}
            </div>
          </div>
          {etat?.etat && <EtatPastille etat={etat.etat} />}
        </div>
      </div>

      {/* Chiffre d'affaires estimé (20/12/2026) : seulement pour les personnes du rapport d'activité (le serveur tranche) */}
      {distant?.chiffreAffaires && <BandeauCA ca={distant.chiffreAffaires} actif={section === "ca"} onClick={() => setSection("ca")} />}

      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 auto-rows-fr">
        {/* Jours travaillés (13/12/2026) : toute la largeur sur téléphone, même taille que les autres sur ordinateur */}
        <div className="col-span-2 sm:col-span-1 grid">
          <Tuile Icone={CalendarCheck} teinte="vert" libelle="Jours travaillés (12 mois)" valeur={enAttente ? "…" : String(distant?.joursTravailles?.total ?? 0).replace(".", ",")}
            sous={enAttente ? "" : `dont ${String(distant?.joursTravailles?.ceMois ?? 0).replace(".", ",")} ce mois-ci`} actif={section === "jours"} onClick={() => setSection("jours")} />
        </div>
        <div className="col-span-2 sm:col-span-1 grid">
          <Tuile Icone={IconeRoute} teinte="bleu" libelle={`${distant?.kilometres?.unite === "h" ? "Heures" : "Kilomètres"} des chauffeurs`}
            valeur={enAttente ? "…" : nombre(distant?.kilometres?.total ?? 0)}
            sous={enAttente ? "" : `${distant?.kilometres?.journees ?? 0} journée(s) pointée(s)`} actif={section === "kilometres"} onClick={() => setSection("kilometres")} />
        </div>
        <Tuile Icone={AlertTriangle} teinte="rose" libelle="Pannes sur 12 mois" valeur={resume.pannes12mois} sous={resume.ouvertes ? `${resume.ouvertes} en cours` : "Aucune en cours"} alerte={resume.ouvertes > 0} onClick={() => setSection("pannes")} />
        <Tuile Icone={Droplets} teinte="sarcelle" libelle="Dernière vidange" valeur={resume.derniereVidange ? iso(resume.derniereVidange) : "—"} onClick={() => setSection("entretien")} />
        <Tuile Icone={Users} teinte="orange" libelle="Conducteurs" valeur={enAttente ? "…" : conducteurs.length} sous={enAttente ? "" : `${resume.joursConduits} jour(s) conduits`} onClick={() => setSection("conducteurs")} />
        <Tuile Icone={Wallet} teinte="ambre" libelle="Dépenses payées" valeur={enAttente ? "…" : fcfa(distant?.depenses?.paye)} sous={distant?.depenses?.engage ? `+ ${fcfa(distant.depenses.engage)} engagés` : ""} onClick={() => setSection("depenses")} />
      </div>

      <GrilleOnglets colonnes={3} actif={section} onChange={setSection} onglets={SECTIONS.map((s) => ({ ...s,
        badge: s.id === "pannes" ? resume.ouvertes : 0 }))} />

      {section === "documents" && (
        <DocumentsEngin engin={engin} session={session} peutAjouter={peutAjouter} deposes={distant?.documents || []} chargement={enAttente}
          saisies={saisies.documents} fiche={fiche} cles={cles} onRecharger={() => setCharge((n) => n + 1)} onToast={onToast}
          identite={(
            <Carte titre="Identité de l'engin" Icone={Truck}>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                {[["Immatriculation", engin.id], ["Anciennes écritures", (engin.alias || []).join(", ") || "—"], ["Famille", familleDe(engin.famille)], ["Marque et modèle", engin.marque || "—"],
                  ["Compteur", engin.compteur ? COMPTEURS[engin.compteur] : "Sans compteur"], ["Attelage", engin.attelage || "—"], ["N° de châssis (VIN)", fiche.vin || "—"],
                  ["Mise en circulation", iso(fiche.mise_circulation)], ["Caméra embarquée", fiche.dashcam || "—"], ["Criticité", fiche.criticite || "—"]].map(([l, v]) => (
                  <div key={l} className="flex justify-between gap-3 border-b border-slate-100 py-1"><dt className="text-slate-500">{l}</dt><dd className="font-bold text-slate-900 text-right mot-entier">{v}</dd></div>
                ))}
              </dl>
            </Carte>
          )} />
      )}

      {section === "ca" && blocDistant(() => (distant.chiffreAffaires ? (
        <Carte titre="Chiffre d'affaires estimé" Icone={TrendingUp} classe="bg-ls-orange-100 text-ls-orange-700">
          <DetailCA ca={distant.chiffreAffaires} sorte="engin" nom={engin?.id || engin?.nom || ""} auteur={session?.nom} onToast={onToast} />
        </Carte>
      ) : <Vide>Le chiffre d'affaires est réservé à la Direction, aux finances et aux responsables des opérations.</Vide>))}

      {section === "jours" && blocDistant(() => (
        <Carte titre="Jours travaillés" Icone={CalendarCheck} classe="bg-emerald-100 text-emerald-700">
          <DetailJoursTravailles donnees={distant.joursTravailles} sorte="engin" ouvertDepart />
        </Carte>
      ))}

      {section === "kilometres" && blocDistant(() => {
        const k = distant.kilometres || { total: 0, parMois: [], parChauffeur: [], lignes: [], unite: "km" };
        const u = k.unite || "km";
        return (
          <>
            <Carte titre={`Kilomètres enregistrés par les chauffeurs : ${nombre(k.total)} ${u}`} Icone={IconeRoute}>
              <p className="text-xs text-slate-500 mb-2">Chaque journée pointée avec ce camion : compteur du matin → compteur de fin de journée (changement de camion compris). Les relevés impossibles ne sont pas comptés.</p>
              {!k.parMois.length ? <Vide>Aucun kilomètre pointé par un chauffeur sur cet engin.</Vide> : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {k.parMois.map((m) => (
                    <div key={m.mois} className="rounded-2xl border border-slate-200 bg-white p-3 text-center">
                      <div className="text-[11px] font-bold text-slate-500">{m.mois.split("-").reverse().join("/")}</div>
                      <div className="font-chiffres text-lg font-black text-[#0B1E45]">{nombre(m.km)} <span className="text-xs font-bold">{u}</span></div>
                    </div>
                  ))}
                </div>
              )}
            </Carte>
            {k.parChauffeur.length > 0 && (
              <Carte titre="Par chauffeur" Icone={Users}>
                <Tableau lignes={k.parChauffeur} cle={(c) => c.nom} largeurMin={300} colonnes={[
                  { titre: "Chauffeur", rendu: (c) => <span className="font-bold mot-entier">{c.nom}</span> },
                  { titre: "Journées", classe: "text-right", rendu: (c) => c.jours },
                  { titre: u === "h" ? "Heures" : "Kilomètres", classe: "text-right", rendu: (c) => `${nombre(c.km)} ${u}` },
                ]} />
              </Carte>
            )}
            {k.lignes.length > 0 && (
              <Carte titre="Journée par journée" Icone={CalendarCheck}>
                <Tableau lignes={k.lignes} cle={(l, i) => `${l.date}-${l.nom}-${i}`} largeurMin={420} hauteurMax={420} colonnes={[
                  { titre: "Date", rendu: (l) => iso(l.date) },
                  { titre: "Chauffeur", rendu: (l) => <span className="mot-entier">{l.nom || "—"}</span> },
                  { titre: "Compteurs", classe: "text-right", rendu: (l) => `${nombre(l.depart)} → ${nombre(l.fin)}` },
                  { titre: "Distance", classe: "text-right", rendu: (l) => <span>{nombre(l.km)} {l.unite}{l.service === "second" ? <Pastille classe="bg-indigo-100 text-indigo-700 ml-1">2e service</Pastille> : null}</span> },
                ]} />
              </Carte>
            )}
          </>
        );
      })}

      {section === "conducteurs" && blocDistant(() => (
        <>
          <Carte titre={`Conducteurs (${conducteurs.length})`} Icone={Users}>
            {!conducteurs.length ? <Vide>Aucun conducteur connu sur les {Math.round((Date.now() - (distant.depuis || Date.now())) / 86400000)} derniers jours.</Vide> : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {conducteurs.map((c) => (
                  <div key={c.nom} className="rounded-2xl border border-slate-200 bg-white p-3 flex items-center gap-3">
                    <span className="w-10 h-10 rounded-full bg-ls-orange-100 text-ls-orange-700 font-black text-sm flex items-center justify-center shrink-0">{initiales(c.nom)}</span>
                    <span className="min-w-0">
                      <b className="block text-sm text-[#0B1E45] mot-entier">{c.nom}</b>
                      <span className="block text-[11px] text-slate-500">{c.jours} jour(s) · du {iso(c.premier)} au {iso(c.dernier)}{c.confirmes < c.jours ? " · en partie à confirmer" : ""}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Carte>
          <Carte titre="Journal de conduite" Icone={CalendarDays}>
            <p className="text-[11px] text-slate-500">Convois et journées de production (Opérations) et journées pointées sur cet engin (Pointage), sur les 400 derniers jours. Un pointage non confirmé par un convoi est « à confirmer ».</p>
            <Tableau lignes={conduite} cle={(l, i) => `${l.date}-${l.nom}-${i}`} largeurMin={620} vide="Aucune conduite enregistrée."
              colonnes={[
                { titre: "Date", rendu: (l) => iso(l.date) },
                { titre: "Conducteur", rendu: (l) => <span className="mot-entier">{l.nom}{l.suppleantDe ? <span className="block text-[11px] text-slate-500">suppléant de {l.suppleantDe}</span> : null}</span> },
                { titre: "Source", rendu: (l) => <Pastille classe={l.source === "pointage" ? (l.statut === "a_confirmer" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800") : "bg-emerald-100 text-emerald-800"}>
                  {l.source === "convoi" ? "Convoi" : l.source === "journee" ? "Journée de production" : l.statut === "a_confirmer" ? "Pointage à confirmer" : "Pointage confirmé"}</Pastille> },
                { titre: "Site / trajet", rendu: (l) => <span className="mot-entier">{[l.site, l.trajet].filter(Boolean).join(" · ") || "—"}{l.convoi ? <span className="block font-mono text-[11px] text-slate-500">{l.convoi}</span> : null}</span> },
                { titre: "Distance", classe: "text-right", rendu: (l) => (l.km != null ? `${nombre(l.km)} ${unite}` : "—") },
              ]} />
          </Carte>
        </>
      ))}

      {section === "sites" && (
        <>
          <Carte titre="État actuel (Maintenance)" Icone={Gauge}>
            {etat?.etat ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <EtatPastille etat={etat.etat} /><span>depuis le <b>{jjh(etat.depuis)}</b></span>{etat.motif && <span className="text-slate-600 mot-entier">· {etat.motif}</span>}
                <span className="text-slate-600">· site : <b>{etat.site || "Non affecté"}</b></span>
              </div>
            ) : <Vide>État non renseigné dans la Maintenance.</Vide>}
          </Carte>
          {blocDistant(() => (
            <>
              <Carte titre="Sites (affectations des Opérations)" Icone={MapPin}>
                <Tableau lignes={distant.sites || []} cle={(s, i) => `${s.site}-${s.du}-${i}`} largeurMin={520} vide="Aucune affectation enregistrée dans les Opérations."
                  colonnes={[
                    { titre: "Site", rendu: (s) => <span className="font-bold mot-entier">{s.site}{s.lieu ? <span className="block text-[11px] font-normal text-slate-500">{s.lieu}</span> : null}</span> },
                    { titre: "Du", rendu: (s) => jj(s.du) },
                    { titre: "Au", rendu: (s) => (s.enCours ? <Pastille classe="bg-emerald-100 text-emerald-800">En cours</Pastille> : jj(s.au)) },
                    { titre: "Mission / motif", rendu: (s) => <span className="mot-entier">{[s.mission, s.motif].filter(Boolean).join(" · ") || "—"}</span> },
                  ]} />
              </Carte>
              <Carte titre="Immobilisations" Icone={Clock}>
                <Tableau lignes={distant.immobilisations || []} cle={(x, i) => `${x.debut}-${i}`} largeurMin={460} vide="Aucune immobilisation terminée enregistrée."
                  colonnes={[
                    { titre: "Du", rendu: (x) => jjh(x.debut) },
                    { titre: "Au", rendu: (x) => (x.fin ? jjh(x.fin) : "—") },
                    { titre: "Durée", classe: "text-right", rendu: (x) => (x.debut && x.fin ? `${Math.max(1, Math.round((x.fin - x.debut) / 86400000))} j` : "—") },
                    { titre: "Motifs", rendu: (x) => <span className="mot-entier">{x.motifs.join(" · ") || "—"}</span> },
                  ]} />
              </Carte>
              <Carte titre="Changements d'état" Icone={History}>
                <Tableau lignes={distant.historiqueEtats || []} cle={(h, i) => `${h.at}-${i}`} largeurMin={520} vide="Aucun changement d'état enregistré."
                  colonnes={[
                    { titre: "Date", rendu: (h) => jjh(h.at) },
                    { titre: "Changement", rendu: (h) => <span className="inline-flex flex-wrap items-center gap-1">{h.de ? <EtatPastille etat={h.de} /> : null}<span>→</span><EtatPastille etat={h.vers} /></span> },
                    { titre: "Motif", rendu: (h) => <span className="mot-entier">{h.motif || "—"}</span> },
                    { titre: "Par", rendu: (h) => <span className="mot-entier">{h.par || "—"}</span> },
                  ]} />
              </Carte>
            </>
          ))}
        </>
      )}

      {section === "pannes" && <Carte titre={`Pannes et incidents (${saisies.pannes.length})`} Icone={AlertTriangle}><ListeSaisies lignes={saisies.pannes} onOuvrir={setFicheOuverte} vide="Aucune panne ni incident enregistré." /></Carte>}
      {section === "reparations" && <Carte titre={`Réparations (${reparationsDossier.length})`} Icone={Wrench}><ListeSaisies reparations lignes={reparationsDossier} onOuvrir={setFicheOuverte} vide="Aucune réparation enregistrée." /></Carte>}
      {section === "entretien" && (
        <>
          <Carte titre={`Vidanges, journalières et lavages (${saisies.entretien.length})`} Icone={Droplets}><ListeSaisies lignes={saisies.entretien} onOuvrir={setFicheOuverte} vide="Aucun entretien enregistré." /></Carte>
          <Carte titre={`Relevés de compteur (${saisies.releves.length})`} Icone={Gauge}><ListeSaisies lignes={saisies.releves} onOuvrir={setFicheOuverte} vide="Aucun relevé enregistré." /></Carte>
        </>
      )}
      {section === "pieces" && <Carte titre={`Pièces posées et retirées (${saisies.pieces.length})`} Icone={Package}><ListeSaisies lignes={saisies.pieces} onOuvrir={setFicheOuverte} vide="Aucune pièce posée sur cet engin." /></Carte>}

      {section === "pneus" && (
        <>
          <Carte titre={`Pneus montés (${montes.length})`} Icone={CircleDot}>
            <Tableau lignes={montes} cle={(p) => p.serial} largeurMin={460} vide="Aucun pneu enregistré sur cet engin."
              colonnes={[
                { titre: "Position", rendu: (p) => <span className="font-mono font-bold">{p.position || "—"}</span> },
                { titre: "N° de série", rendu: (p) => <span className="font-mono">{p.serial}</span> },
                { titre: "Marque, dimension", rendu: (p) => [p.marque, p.dimension].filter(Boolean).join(" ") || "—" },
                { titre: "Sculpture", classe: "text-right", rendu: (p) => (p.sculpture != null ? `${p.sculpture} mm` : "—") },
              ]} />
          </Carte>
          <Carte titre="Journal des pneus de l'engin" Icone={History}>
            <Tableau lignes={journalPneusEngin} cle={(j, i) => j.id || i} largeurMin={520} vide="Aucune opération de pneu sur cet engin."
              colonnes={[
                { titre: "Date", rendu: (j) => iso(j.date) },
                { titre: "Opération", rendu: (j) => <span className="mot-entier">{j.type || "—"}</span> },
                { titre: "Position", rendu: (j) => <span className="font-mono">{j.position || j.positionDe || "—"}</span> },
                { titre: "Pneus", rendu: (j) => <span className="font-mono text-[11px]">{[j.serieRetire && `retiré ${j.serieRetire}`, j.seriePose && `posé ${j.seriePose}`].filter(Boolean).join(" · ") || j.serie || "—"}</span> },
                { titre: "Par", rendu: (j) => <span className="mot-entier">{j.pneumaticien || j.saisiPar || "—"}</span> },
              ]} />
          </Carte>
        </>
      )}

      {section === "depenses" && blocDistant(() => (
        <Carte titre="Dépenses de l'engin" Icone={Wallet}>
          <div className="grid grid-cols-2 gap-2">
            <Tuile Icone={Wallet} teinte="vert" libelle="Payé" valeur={fcfa(distant.depenses?.paye)} />
            <Tuile Icone={Clock} teinte="ambre" libelle="Engagé, pas encore payé" valeur={fcfa(distant.depenses?.engage)} />
          </div>
          <Tableau lignes={distant.depenses?.lignes || []} cle={(l) => `${l.sorte}-${l.id}`} largeurMin={560} vide="Aucune dépense rattachée à cet engin."
            colonnes={[
              { titre: "Date", rendu: (l) => iso(l.date) },
              { titre: "N°", rendu: (l) => <span className="font-mono text-[11px] font-bold">{l.num}</span> },
              { titre: "Objet", rendu: (l) => <span className="mot-entier">{l.libelle}{l.sorte === "achat" ? <span className="block text-[11px] text-slate-500">Demande d'achat de la Maintenance</span> : null}</span> },
              { titre: "Montant", classe: "text-right", rendu: (l) => <span className={`font-chiffres ${l.exclu ? "line-through text-slate-400" : ""}`}>{fcfa(l.montant)}</span> },
              { titre: "État", rendu: (l) => <Pastille classe={l.exclu ? "bg-slate-200 text-slate-600" : l.paye ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}>{l.exclu ? "Refusée / annulée" : l.paye ? "Payée" : "En cours"}</Pastille> },
            ]} />
        </Carte>
      ))}

      {section === "inspections" && blocDistant(() => (
        <Carte titre={`Inspections HSE (${(distant.inspections || []).length})`} Icone={ClipboardCheck} classe="bg-violet-100 text-violet-700">
          {distant.blocageHse && (
            <div className="rounded-2xl border-2 border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 flex items-start gap-2">
              <Lock className="w-4 h-4 mt-0.5 shrink-0" />
              <span>Véhicule bloqué par le HSE (refus validé par la Direction) depuis le {new Date(distant.blocageHse.depuis).toLocaleDateString("fr-FR")}{distant.blocageHse.motif ? ` : ${distant.blocageHse.motif}` : ""}. Une nouvelle inspection acceptée le remet au travail.</span>
            </div>
          )}
          <Tableau lignes={distant.inspections || []} cle={(x) => x.id} largeurMin={520} vide="Aucune inspection enregistrée pour cet engin." onLigne={setInspOuverte}
            colonnes={[
              { titre: "Date", rendu: (x) => iso(x.date) },
              { titre: "Site", rendu: (x) => <span className="mot-entier">{x.site}</span> },
              { titre: "Inspecteur", rendu: (x) => <span className="mot-entier">{x.par?.nom}</span> },
              { titre: "Score", classe: "text-right", rendu: (x) => <span className="font-chiffres">{x.score?.pourcent ?? 0} %</span> },
              { titre: "Statut", rendu: (x) => <PastilleInspection statut={x.statut} /> },
            ]} />
        </Carte>
      ))}
      {inspOuverte && <FicheActivite fiche={ficheInspection(inspOuverte)} auteur={session?.nom} onClose={() => setInspOuverte(null)} />}

      {distant?.manques?.length > 0 && <p className="text-[11px] text-amber-700">Partie du dossier non lue : {distant.manques.join(", ")}.</p>}
      {ficheOuverte && rendreFiche && rendreFiche(ficheOuverte, () => setFicheOuverte(null))}
    </div>
  );
}

const AUCUN_SITE = "__aucun";

export default function FlotteApp({ session, onMenu, entries = [], pneus = {}, journalPneus = [], rendreFiche, peutAjouter = false, onToast }) {
  const [, setVersion] = useState(0);
  useEffect(() => surChangementParc(() => setVersion((v) => v + 1)), []);
  const [etats, setEtats] = useState([]);
  useEffect(() => suivreParc(setEtats), []);
  const etatDe = useMemo(() => new Map(etats.map((m) => [m.cle, m])), [etats]);
  const [enginId, setEnginId] = useVuePersistante("flotte-engin", null);
  // « Fichiers de la flotte » (16/12/2026) : tous les documents de tous les engins
  const [vueFlotte, setVueFlotte] = useVuePersistante("flotte", "liste");
  const [recherche, setRecherche] = useState("");
  const [famille, setFamille] = useState("");
  // Tableau de bord : chiffres du site choisi (site de la connexion par défaut), toute la flotte avec « Tous les sites ».
  // Camions du jour (Mme SOULAMA, 16/12/2026, comme les personnes) : un engin n'est sur un site que s'il y a une preuve
  // ce jour-là (pointé par un chauffeur, parti en convoi, annoncé ou confirmé par le superviseur, immobilisé sur le site).
  const [site, setSite] = useState(() => sitePrefere());
  const [voir, setVoir] = useState("service");
  const [date, setDate] = useState("");
  const jour = useVehiculesJour(date || undefined);
  const parJour = !!jour.vehicules;
  const presences = useMemo(() => (parJour ? presencesDe(jour.vehicules) : null), [parJour, jour.vehicules]);
  const presenceDe = (e) => (presences ? presences.get(cleMateriel(e.id)) || (e.alias || []).map((a) => presences.get(cleMateriel(a))).find(Boolean) || null : null);

  const engin = enginId ? REGISTRE.find((e) => e.id === enginId || (e.alias || []).some((a) => plaque(a) === plaque(enginId))) : null;
  const siteChoisi = site && site !== AUCUN_SITE ? siteActuel(site) : site;
  const sites = [...new Set([...etats.map((m) => m.site && siteActuel(m.site)), ...(jour.vehicules || []).map((v) => v.site), siteChoisi !== AUCUN_SITE ? siteChoisi : ""].filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const siteDe = (e) => {
    if (parJour) return presenceDe(e)?.site || "";
    const s = etatDe.get(cleMateriel(e.id))?.site; return s ? siteActuel(s) : "";
  };
  const immobilise = (e) => (parJour && presenceDe(e) ? presenceDe(e).etat === "immobilise" : ["panne", "attente_piece", "arret"].includes(etatDe.get(cleMateriel(e.id))?.etat));
  const auTravail = (e) => presenceDe(e)?.etat === "travail";
  const modeSite = parJour && !!siteChoisi; // un site, ou « sans preuve ce jour-là »
  const dansPerimetre = (e) => (!famille || e.famille === famille)
    && (!siteChoisi || (siteChoisi === AUCUN_SITE ? !siteDe(e) : siteDe(e) === siteChoisi))
    && (!modeSite || !e.retire);
  const perimetre = REGISTRE.filter(dansPerimetre);
  // Véhicules présents sur le site mais absents du registre (sous-traitants, hors registre)
  const connus = new Set(REGISTRE.flatMap((e) => [cleMateriel(e.id), ...(e.alias || []).map(cleMateriel)]));
  const horsRegistre = parJour && siteChoisi && siteChoisi !== AUCUN_SITE && !famille ? (jour.vehicules || []).filter((v) => v.site === siteChoisi && !connus.has(v.cle)) : [];
  const nbService = perimetre.filter((e) => !e.retire).length;
  const enPanne = perimetre.filter((e) => !e.retire && immobilise(e)).length + horsRegistre.filter((v) => v.etat === "immobilise").length;
  const nbTravail = perimetre.filter((e) => auTravail(e)).length + horsRegistre.filter((v) => v.etat === "travail").length;
  const nbRetires = perimetre.filter((e) => e.retire).length;
  const voirEff = modeSite && voir === "retires" ? "service" : voir;
  const garder = (e) => (voirEff === "retires" ? e.retire : !e.retire) && (voirEff !== "immobilises" || immobilise(e)) && (voirEff !== "travail" || auTravail(e));
  const lignes = perimetre.filter((e) => garder(e)
    && (!recherche.trim() || correspondRecherche([e.id, e.marque, ...(e.alias || []), familleDe(e.famille)].join(" "), recherche)));
  const horsLignes = horsRegistre.filter((v) => (voirEff !== "immobilises" || v.etat === "immobilise") && (voirEff !== "travail" || v.etat === "travail")
    && (!recherche.trim() || correspondRecherche([v.nom, v.sousTraitant].join(" "), recherche)));
  const libellePerimetre = !siteChoisi ? "Tous les sites (tout le parc)" : siteChoisi === AUCUN_SITE ? (parJour ? "Sur aucun site ce jour-là" : "Engins non affectés") : siteChoisi;
  const jourLib = jour.date ? (jour.date === jour.aujourdhui ? "aujourd'hui" : `le ${jour.date.split("-").reverse().join("/")}`) : "";

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Flotte" session={session} onMenu={onMenu} largeur="max-w-5xl" />
      <main className="max-w-5xl mx-auto px-4 py-4 space-y-3">
        {vueFlotte === "fichiers" && !engin ? (
          <FichiersFlotte onRetour={() => setVueFlotte("liste")} onEngin={(id) => setEnginId(id)} />
        ) : vueFlotte === "releves" && !engin ? (
          <div className="-m-4"><RelevesCompteurs onBack={() => setVueFlotte("liste")} libelleRetour="Flotte" onToast={onToast} onDossier={(id) => { setVueFlotte("liste"); setEnginId(id); }} /></div>
        ) : engin ? (
          <Dossier key={engin.id} engin={engin} etatParc={etatDe.get(cleMateriel(engin.id))} entries={entries} pneus={pneus} journalPneus={journalPneus}
            rendreFiche={rendreFiche} session={session} peutAjouter={peutAjouter} onToast={onToast} onRetour={() => setEnginId(null)} />
        ) : (
          <>
            <EnTetePage Icone={Truck} decor={<IllustrationOperations />} titre="Flotte : le dossier de chaque engin" sousTitre="Papiers, conducteurs, sites, pannes, entretien, pneus et dépenses" />
            <button onClick={() => setVueFlotte("fichiers")} className="w-full py-3 px-4 rounded-2xl bg-white border-2 border-slate-200 text-[#0B1E45] font-bold text-sm flex items-center gap-3 shadow-sm">
              <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center"><FileText className="w-5 h-5" /></span>
              <span className="flex-1 text-left">Fichiers de la flotte<span className="block text-[11px] font-normal text-slate-500">Tous les documents de tous les engins dans une seule liste</span></span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
            <button onClick={() => setVueFlotte("releves")} className="w-full py-3 px-4 rounded-2xl bg-white border-2 border-slate-200 text-[#0B1E45] font-bold text-sm flex items-center gap-3 shadow-sm">
              <span className="w-9 h-9 rounded-xl bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center"><Gauge className="w-5 h-5" /></span>
              <span className="flex-1 text-left">Kilomètres et compteurs horaires<span className="block text-[11px] font-normal text-slate-500">Tous les relevés km et heures, à télécharger en PDF ou en Excel</span></span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
            <p className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#0B1E45] text-center"><MapPin className="w-3.5 h-3.5 text-ls-orange-500 shrink-0" />Chiffres : {libellePerimetre}{famille ? ` · ${familleDe(famille)}` : ""}{modeSite && jourLib ? ` · ${jourLib}` : ""}</p>
            {modeSite ? (
              <div className="grid grid-cols-3 gap-2 auto-rows-fr">
                <Tuile Icone={Truck} teinte="bleu" libelle={siteChoisi === AUCUN_SITE ? "Sans preuve" : "Sur le site"} valeur={nbService + horsRegistre.length} actif={voirEff === "service"} onClick={() => setVoir("service")} />
                <Tuile Icone={CalendarCheck} teinte="vert" libelle="Au travail" valeur={nbTravail} actif={voirEff === "travail"} onClick={() => setVoir(voirEff === "travail" ? "service" : "travail")} />
                <Tuile Icone={AlertTriangle} teinte="rose" libelle="Immobilisés" valeur={enPanne} alerte={enPanne > 0} actif={voirEff === "immobilises"} onClick={() => setVoir(voirEff === "immobilises" ? "service" : "immobilises")} />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 auto-rows-fr">
                <Tuile Icone={Truck} teinte="bleu" libelle="En service" valeur={nbService} actif={voirEff === "service"} onClick={() => setVoir("service")} />
                <Tuile Icone={AlertTriangle} teinte="rose" libelle="Immobilisés" valeur={enPanne} alerte={enPanne > 0} actif={voirEff === "immobilises"} onClick={() => setVoir(voirEff === "immobilises" ? "service" : "immobilises")} />
                <Tuile Icone={History} teinte="ardoise" libelle="Retirés" valeur={nbRetires} actif={voirEff === "retires"} onClick={() => setVoir("retires")} />
              </div>
            )}
            {modeSite && <p className="text-[11px] text-slate-500 text-center leading-snug">Sur le site = pointé par un chauffeur, parti en convoi, annoncé ou confirmé par le superviseur, ou immobilisé sur ce site ce jour-là. Une affectation seule ne compte pas.</p>}
            {jour.illisible && <p className="text-[11px] text-amber-700 text-center">Camions du jour illisibles : sites d'après la Maintenance.</p>}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
              <Recherche value={recherche} onChange={setRecherche} placeholder="Immatriculation, marque…" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Select value={famille} onChange={(e) => setFamille(e.target.value)} className={classeChamp} aria-label="Famille">
                  <option value="">Toutes les familles</option>
                  {FAMILLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </Select>
                <Select value={siteChoisi} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} className={classeChamp} aria-label="Site" icone={MapPin}>
                  <option value="">Tous les sites (tout le parc)</option>
                  {sites.map((s) => <option key={s} value={s}>{s}</option>)}
                  <option value={AUCUN_SITE}>{parJour ? "Sur aucun site ce jour-là" : "Non affectés"}</option>
                </Select>
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 shadow-sm">
                  <CalendarDays className="w-4 h-4 text-ls-blue-600 shrink-0" />
                  <input type="date" value={date || jour.aujourdhui || ""} max={jour.aujourdhui || undefined} onChange={(e) => setDate(e.target.value)} aria-label="Jour"
                    className="flex-1 min-w-0 py-2.5 text-sm bg-transparent outline-none" />
                </label>
              </div>
            </div>
            {!lignes.length && !horsLignes.length ? <Vide>Aucun engin ne correspond.</Vide> : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {lignes.map((e) => {
                  const m = etatDe.get(cleMateriel(e.id));
                  const p = presenceDe(e);
                  return (
                    <div key={e.cle} role="button" tabIndex={0} onClick={() => setEnginId(e.id)} onKeyDown={(ev) => { if (ev.key === "Enter") setEnginId(e.id); }}
                      className="text-left rounded-2xl bg-white border border-slate-200 shadow-sm p-3 hover:border-ls-blue-200 flex items-center gap-3 cursor-pointer">
                      <span className="w-11 h-11 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-mono font-black text-[#0B1E45]">{e.id}</span>
                        <span className="block text-xs text-slate-600 mot-entier">{e.marque || "—"} · {familleDe(e.famille)}</span>
                        <span className="flex flex-wrap items-center gap-1 mt-1 text-[11px] text-slate-500"><MapPin className="w-3 h-3" />{parJour ? (p?.site || "Sur aucun site ce jour-là") : (m?.site || "Non affecté")}{m?.etat && <EtatPastille etat={m.etat} />}</span>
                        {p?.preuves?.length > 0 && <span className="block text-[11px] text-emerald-700 mot-entier">{p.preuves.slice(0, 2).join(" · ")}</span>}
                        {immobilise(e) && (
                          <button onClick={(ev) => { ev.stopPropagation(); ouvrirPanne({ id: m?.panneActive, immat: e.id, info: { site: p?.site || m?.site, cause: m?.motif || p?.cause, depuis: m?.episode?.debut || m?.depuis } }); }}
                            className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-red-50 border border-red-200 px-2 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100">
                            <AlertTriangle className="w-3.5 h-3.5" />Voir la panne
                          </button>
                        )}
                        {immobilise(e) && (() => {
                          // Qui intervient sur la panne et ce qu'elle est (21/12/2026)
                          const pa = trouverPanne(entries, { id: m?.panneActive, immat: e.id }, (x) => cleMateriel(getEngin(x)?.id || x)).entree;
                          return pa ? <span className="block mt-1"><MaintenancierPanne e={pa} />{pa.description && <span className="block text-[11px] text-slate-700 mot-entier">{pa.description}</span>}</span> : null;
                        })()}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </div>
                  );
                })}
                {horsLignes.map((v) => (
                  <div key={v.cle} className="rounded-2xl bg-white border border-dashed border-slate-300 p-3 flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-mono font-black text-[#0B1E45]">{v.nom}</span>
                      <span className="block text-xs text-slate-600 mot-entier">{v.sousTraitant ? `Sous-traitant ${v.sousTraitant}` : "Hors registre de la flotte"} · {v.type}</span>
                      {v.preuves?.length > 0 && <span className="block text-[11px] text-emerald-700 mot-entier">{v.preuves.slice(0, 2).join(" · ")}</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
