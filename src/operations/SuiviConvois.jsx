// =============================================================
// Suivi des convois (v509, demande de Mme SOULAMA du 19/12/2026) — écran de l'agent de vidéosurveillance et de suivi.
// Tableau de bord (4 indicateurs cliquables, missions actives, recherche par plaque), fiche de mission (véhicules, étapes,
// chronologie, alertes), saisies (événement, alerte, correction), relève, rapport de mission (PDF).
// Logique : functions/shared/suivi-convois/index.js ; serveur : functions/suivi-convois.js ; file d'attente : suivi-service.js.
// =============================================================
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Cctv, Truck, Route, Bell, Timer, Plus, ArrowRightLeft, Send, MapPinned, Flag, Clock, Moon, Wrench, WifiOff, AlertTriangle, PackageOpen,
  PackageCheck, Paperclip, History, FileText, Save, Ban, CircleAlert, Check, PenLine, MapPin, User, Users, ClipboardList, Download, RefreshCw, CloudOff, Trash2,
  Eye, HardHat, ShieldAlert, Briefcase, PhoneCall,
} from "lucide-react";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ, ChoixBoutons, CaseConfirmation, Tuile, Recherche, Bloc } from "../hse/habillageHse";
import { EnTetePage, BoutonRetour, ChargementZone } from "../habillage";
import { appeler, messageErreur } from "../session";
import { confirmer, demanderTexte } from "../Dialogues";
import { ENGINS } from "../data/parc";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  TYPES_EVENEMENT, SOURCES, STATUTS_VEHICULE, STATUTS_MISSION, MOTIFS_ALERTE, LIBELLES_ETAPE, versChamp, versMs, dateHeure, heureCourte,
  nettoyerMission, controlerMission, nettoyerEvenement, controlerEvenement, nettoyerAlerte, controlerAlerte, etatVehicule, tableauSuivi,
  correspondMission, contenuReleve, rapportMission, etapesOuvertes, alerteOuverte,
  APPRECIATIONS, EPI_CHAUFFEUR, ETATS_EPI, RISQUES_CONDUITE, GROUPES_RISQUE, MESURES_COMPORTEMENT, nettoyerComportement, appreciationMinimale,
  resumeComportement, syntheseComportement,
} from "../../functions/shared/suivi-convois/index.js";
import { envoyerSuivi, viderFileSuivi, lireFile, nouvelId, deposerPieceSuivi, ouvrirPieceSuivi } from "./suivi-service";
import { exporterRapportMission } from "./pdf-suivi";

const ICONES_TYPE = {
  depart: Send, passage: MapPinned, arret: Timer, reprise: Route, entree_site: Flag, attente: Clock, stationnement: Moon, panne: Wrench,
  perte_signal: WifiOff, incident: AlertTriangle, dechargement: PackageOpen, reception: PackageCheck, comportement: Eye,
};
const BOUTON = "inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";
const BLEU = `${BOUTON} bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white`;
const ORANGE = `${BOUTON} bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 text-white`;
const ROUGE = `${BOUTON} bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 text-white`;
const VERT = `${BOUTON} bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white`;
const VIOLET = `${BOUTON} bg-gradient-to-r from-purple-700 to-purple-500 hover:from-purple-800 text-white`;
const CLAIR = `${BOUTON} bg-white border border-slate-200 text-slate-700 hover:border-ls-blue-200`;

function Pastille({ couleur, children }) {
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-black text-white whitespace-nowrap" style={{ backgroundColor: couleur }}>{children}</span>;
}
function useBrouillon(cle, initial) {
  const [v, setV] = useState(() => { try { return JSON.parse(localStorage.getItem(cle) || "null") || initial(); } catch { return initial(); } });
  useEffect(() => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* mémoire pleine */ } }, [cle, v]);
  const effacer = () => { try { localStorage.removeItem(cle); } catch { /* rien */ } };
  return [v, setV, effacer];
}
/** Liste avec choix « Autre » (saisie libre) : client, lieu de départ, destination, plaque hors registre, personne */
function ChoixOuTexte({ value, onChange, options, label, autre = "Autre (saisir)", placeholder = "" }) {
  const connue = options.some((o) => o.v === value);
  const [libre, setLibre] = useState(!!value && !connue);
  if (libre) {
    return (
      <div className="space-y-1">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={classeChamp} />
        {options.length > 0 && <button type="button" onClick={() => { setLibre(false); onChange(""); }} className="text-[11px] font-bold text-ls-blue-700">Choisir dans la liste</button>}
      </div>
    );
  }
  const groupes = [...new Set(options.map((o) => o.g || ""))];
  return (
    <Select value={connue ? value : ""} aria-label={label} recherche onChange={(e) => { if (e.target.value === "__autre") { setLibre(true); onChange(""); } else onChange(e.target.value); }} className={classeChamp}>
      <option value="">— Choisir —</option>
      {groupes.map((g) => (g ? (
        <optgroup key={g} label={g}>{options.filter((o) => o.g === g).map((o) => <option key={o.v} value={o.v}>{o.l || o.v}</option>)}</optgroup>
      ) : options.filter((o) => !o.g).map((o) => <option key={o.v} value={o.v}>{o.l || o.v}</option>)))}
      <option value="__autre">{autre}</option>
    </Select>
  );
}

// ================================================================ Écran principal
export default function SuiviConvois({ session, onToast, onRetour, missionInitiale = null }) {
  const uid = session?.uid;
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ecran, setEcran] = useState(missionInitiale ? { e: "mission", id: missionInitiale } : { e: "tableau" });
  const [filtre, setFiltre] = useState("");
  const [q, setQ] = useState("");
  const [fen, setFen] = useState(null);
  const [file, setFile] = useState(() => lireFile(uid));
  const [maintenant, setMaintenant] = useState(Date.now());
  const charger = useCallback(async () => {
    try { setD(await appeler("listerSuiviConvois", {})); setErreur(""); } catch (e) { setErreur(messageErreur(e)); }
  }, []);
  const vider = useCallback(async () => {
    if (!lireFile(uid).length || !navigator.onLine) return;
    const r = await viderFileSuivi(uid);
    if (r.envoyes) { onToast(`${r.envoyes} enregistrement(s) en attente envoyé(s)`); charger(); }
    for (const x of r.refus) onToast(`${x.libelle} : ${x.message}`, "err");
  }, [uid, charger, onToast]);
  useEffect(() => { charger(); vider(); const i = setInterval(() => { charger(); vider(); }, 60000); return () => clearInterval(i); }, [charger, vider]);
  useEffect(() => { const i = setInterval(() => setMaintenant(Date.now()), 30000); return () => clearInterval(i); }, []);
  useEffect(() => {
    const maj = () => setFile(lireFile(uid));
    const enLigne = () => vider();
    window.addEventListener("ls-suivi-file", maj);
    window.addEventListener("online", enLigne);
    return () => { window.removeEventListener("ls-suivi-file", maj); window.removeEventListener("online", enLigne); };
  }, [uid, vider]);
  // Événements gardés sur le téléphone (réseau coupé) : comptés tout de suite, marqués « Enregistrement en attente »
  const donnees = useMemo(() => {
    if (!d) return null;
    const enAttente = file.filter((x) => x.type === "ajouterEvenementSuivi" && !d.evenements.some((e) => e.id === x.data.id))
      .map((x) => ({ ...nettoyerEvenement(x.data.evenement), id: x.data.id, saisiLe: x.at, par: { uid, nom: session?.nom }, _attente: true }));
    return { ...d, evenements: [...d.evenements, ...enAttente] };
  }, [d, file, uid, session?.nom]);
  const fait = () => { charger(); };
  if (!donnees) return erreur ? <Erreur texte={erreur} onRetour={onRetour} onRecharger={charger} /> : <ChargementZone texte="Chargement du suivi des convois…" />;
  const droits = donnees.droits || {};
  const mission = (id) => donnees.missions.find((m) => m.id === id);
  const action = (sorte, m, vehicule = null, extra = {}) => setFen({ sorte, m, vehicule, ...extra });
  const fenetres = fen && (
    <>
      {fen.sorte === "evenement" && <FenetreEvenement m={fen.m} vehicule={fen.vehicule} typeInitial={fen.type} evenements={donnees.evenements} uid={uid} onClose={() => setFen(null)} onFait={fait} onToast={onToast} />}
      {fen.sorte === "observation" && <FenetreObservation m={fen.m} vehicule={fen.vehicule} evenements={donnees.evenements} uid={uid} onClose={() => setFen(null)} onFait={fait} onToast={onToast} />}
      {fen.sorte === "alerte" && <FenetreAlerte m={fen.m} vehicule={fen.vehicule} uid={uid} onClose={() => setFen(null)} onFait={fait} onToast={onToast} />}
      {fen.sorte === "suite" && <FenetreSuite alerte={fen.alerte} onClose={() => setFen(null)} onFait={fait} onToast={onToast} />}
      {fen.sorte === "correction" && <FenetreCorrection evt={fen.evt} m={fen.m} onClose={() => setFen(null)} onFait={fait} onToast={onToast} />}
    </>
  );
  const bandeauFile = file.length > 0 && (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2.5 flex items-center gap-2.5 text-sm">
      <CloudOff className="w-5 h-5 text-amber-700 shrink-0" />
      <span className="flex-1 min-w-0 text-amber-900"><b>Enregistrement en attente</b> : {file.length} saisie(s) gardée(s) sur ce téléphone, envoyée(s) dès le retour du réseau.</span>
      <button onClick={vider} className={CLAIR}><RefreshCw className="w-3.5 h-3.5" />Réessayer</button>
    </div>
  );

  if (ecran.e === "mission" && mission(ecran.id)) {
    return (<>{bandeauFile}<FicheMission m={mission(ecran.id)} d={donnees} maintenant={maintenant} droits={droits} onAction={action}
      onRetour={() => setEcran({ e: "tableau" })} onRapport={() => setEcran({ e: "rapport", id: ecran.id })} onModifier={() => setEcran({ e: "form", id: ecran.id })}
      onToast={onToast} recharger={charger} />{fenetres}</>);
  }
  if (ecran.e === "form") {
    return (<FormulaireMission m={ecran.id ? mission(ecran.id) : null} agents={donnees.agents || []} session={session} onToast={onToast}
      onRetour={() => setEcran(ecran.id ? { e: "mission", id: ecran.id } : { e: "tableau" })} onEnregistre={(id) => { charger(); setEcran({ e: "mission", id }); }} />);
  }
  if (ecran.e === "rapport" && mission(ecran.id)) {
    return <RapportMission m={mission(ecran.id)} d={donnees} maintenant={maintenant} droits={droits} session={session} onToast={onToast} recharger={charger} onRetour={() => setEcran({ e: "mission", id: ecran.id })} />;
  }
  if (ecran.e === "releve") {
    return <Releve d={donnees} maintenant={maintenant} session={session} droits={droits} onToast={onToast} onFait={charger} onRetour={() => setEcran({ e: "tableau" })} />;
  }
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Opérations</BoutonRetour>
      <EnTetePage Icone={Cctv} titre="Suivi des convois" sousTitre="Où est chaque véhicule, dernière information confirmée, action à faire"
        action={droits.saisie ? <>
          <button onClick={() => setEcran({ e: "form", id: null })} className={ORANGE}><Plus className="w-4 h-4" />Nouvelle mission</button>
          <button onClick={() => setEcran({ e: "releve" })} className={BLEU}><ArrowRightLeft className="w-4 h-4" />Passer la relève</button>
        </> : null} />
      {bandeauFile}
      <TableauDeBord d={donnees} maintenant={maintenant} droits={droits} filtre={filtre} setFiltre={setFiltre} q={q} setQ={setQ}
        onAction={action} onOuvrir={(id) => { setEcran({ e: "mission", id }); window.scrollTo(0, 0); }} onReleve={() => setEcran({ e: "releve" })} />
      {fenetres}
    </div>
  );
}

function Erreur({ texte, onRetour, onRecharger }) {
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Opérations</BoutonRetour>
      <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2"><CircleAlert className="w-5 h-5 shrink-0" /><span>{texte}</span></div>
      <button onClick={onRecharger} className={BLEU}><RefreshCw className="w-4 h-4" />Réessayer</button>
    </div>
  );
}

// ================================================================ Tableau de bord
function TableauDeBord({ d, maintenant, droits, filtre, setFiltre, q, setQ, onAction, onOuvrir, onReleve }) {
  const t = useMemo(() => tableauSuivi(d, maintenant), [d, maintenant]);
  const parMission = useMemo(() => {
    const m = new Map();
    for (const e of d.evenements) { if (!m.has(e.mission)) m.set(e.mission, []); m.get(e.mission).push(e); }
    return m;
  }, [d.evenements]);
  const brouillons = d.missions.filter((m) => m.statut === "brouillon").filter((m) => correspondMission(m, q));
  const closes = d.missions.filter((m) => ["cloturee", "annulee"].includes(m.statut)).filter((m) => correspondMission(m, q)).sort((a, b) => (b.majLe || 0) - (a.majLe || 0));
  const actives = t.enCours.filter((m) => correspondMission(m, q)).sort((a, b) => (b.majLe || 0) - (a.majLe || 0));
  const bascule = (k) => setFiltre(filtre === k ? "" : k);
  const derniere = (d.releves || [])[0];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="Convois en cours" valeur={t.enCours.length} Icone={Route} teinte="bleu" actif={filtre === "encours"} onClick={() => bascule("encours")} />
        <Tuile libelle="Véhicules en attente de déchargement" valeur={t.attente.length} Icone={Clock} teinte="orange" actif={filtre === "attente"} onClick={() => bascule("attente")} />
        <Tuile libelle="Alertes ouvertes" valeur={t.alertes.length} Icone={Bell} teinte="rose" alerte={t.alertes.length > 0} actif={filtre === "alertes"} onClick={() => bascule("alertes")} />
        <Tuile libelle="Points de suivi échus" valeur={t.points.length} Icone={Timer} teinte="violet" alerte={t.points.length > 0} actif={filtre === "points"} onClick={() => bascule("points")} />
      </div>
      <Recherche value={q} onChange={setQ} placeholder="Plaque (moteur ou remorque), référence, client, site…" />
      {derniere && (
        <button onClick={onReleve} className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 flex items-center gap-2 text-left">
          <ArrowRightLeft className="w-4 h-4 text-ls-blue-600 shrink-0" />
          <span className="flex-1 min-w-0">Dernière relève : <b className="text-slate-800">{derniere.sortant?.nom}</b> → <b className="text-slate-800">{derniere.entrant?.nom}</b> · {dateHeure(derniere.at)}</span>
          <span className="font-black text-slate-400">›</span>
        </button>
      )}
      {filtre === "alertes" && (
        <Bloc Icone={Bell} titre={`Alertes ouvertes (${t.alertes.length})`} teinte="rose">
          {!t.alertes.length ? <Vide texte="Aucune alerte ouverte." /> : t.alertes.map((a) => (
            <LigneAlerte key={a.id} a={a} maintenant={maintenant} droits={droits} onOuvrir={() => onOuvrir(a.mission)} onSuite={() => onAction("suite", null, null, { alerte: a })} />
          ))}
        </Bloc>
      )}
      {filtre === "points" && (
        <Bloc Icone={Timer} titre={`Points de suivi échus (${t.points.length})`} teinte="violet">
          {!t.points.length ? <Vide texte="Aucun point de suivi échu." /> : t.points.map((p) => (
            <button key={p.cle} onClick={() => p.mission && onOuvrir(p.mission.id)} className="w-full text-left rounded-xl border-2 border-red-200 bg-red-50 px-3 py-2 text-sm">
              <b className="text-red-800 mot-entier">{p.libelle}</b>
              <span className="block text-[11px] text-slate-600">{p.mission?.ref} · {p.mission?.client}{p.vehicule?.position ? ` · dernière position : ${p.vehicule.position.lieu} à ${heureCourte(p.vehicule.position.at, maintenant)}` : ""}</span>
            </button>
          ))}
        </Bloc>
      )}
      {filtre === "attente" && (
        <Bloc Icone={Clock} titre={`Véhicules en attente de déchargement (${t.attente.length})`} teinte="orange">
          {!t.attente.length ? <Vide texte="Aucun véhicule en attente de déchargement." /> : t.attente.map((v) => (
            <CarteVehicule key={`${v.mission.id}-${v.id}`} m={v.mission} ev={v} maintenant={maintenant} droits={droits} onAction={onAction} onOuvrir={() => onOuvrir(v.mission.id)} avecMission />
          ))}
        </Bloc>
      )}
      {(!filtre || filtre === "encours") && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><Route className="w-4 h-4 text-ls-blue-600" />Missions en cours ({actives.length})</h2>
          {!actives.length ? <Vide texte={q ? "Aucune mission en cours ne correspond à la recherche." : "Aucune mission en cours."} /> : actives.map((m) => (
            <CarteMission key={m.id} m={m} evts={parMission.get(m.id) || []} alertes={d.alertes} maintenant={maintenant} droits={droits} onAction={onAction} onOuvrir={() => onOuvrir(m.id)} />
          ))}
        </section>
      )}
      {(!filtre || filtre === "encours") && <BilanComportement evenements={d.evenements.filter((e) => t.enCours.some((m) => m.id === e.mission))} missions={t.enCours} maintenant={maintenant} onOuvrir={onOuvrir} />}
      {!filtre && brouillons.length > 0 && (
        <Bloc Icone={PenLine} titre={`Brouillons (${brouillons.length})`} teinte="ardoise">
          {brouillons.map((m) => <LigneMission key={m.id} m={m} onOuvrir={() => onOuvrir(m.id)} />)}
        </Bloc>
      )}
      {!filtre && closes.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
          <summary className="text-sm font-black text-[#0B1E45] cursor-pointer">Missions closes (30 derniers jours) · {closes.length}</summary>
          <div className="mt-2 space-y-1.5">{closes.map((m) => <LigneMission key={m.id} m={m} onOuvrir={() => onOuvrir(m.id)} />)}</div>
        </details>
      )}
    </div>
  );
}
/** Bilan du comportement des chauffeurs observés (missions en cours) : le plus à risque d'abord */
function BilanComportement({ evenements, missions, maintenant, onOuvrir, titre = "Comportement des chauffeurs (missions en cours)" }) {
  const bilan = useMemo(() => syntheseComportement(evenements, missions), [evenements, missions]);
  if (!bilan.length) return null;
  return (
    <Bloc Icone={Eye} titre={`${titre} · ${bilan.length}`} teinte="violet">
      {bilan.map((b) => {
        const A = APPRECIATIONS[b.pire];
        return (
          <details key={b.conducteur} className="rounded-xl border-2 bg-white px-3 py-2" style={{ borderColor: `${A.couleur}55` }}>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-center gap-2"><User className="w-4 h-4 text-purple-600 shrink-0" /><b className="text-sm mot-entier">{b.conducteur}</b><span className="flex-1" /><Pastille couleur={A.couleur}>{A.court}</Pastille></div>
              <div className="text-[11px] text-slate-600 mt-0.5">{b.total} observation(s) · {b.bon} bon · {b.ameliorer} à améliorer · <span className={b.risque + b.danger ? "text-red-700 font-black" : ""}>{b.risque + b.danger} à risque</span> · {b.plaques.join(", ")}</div>
              {Object.keys(b.epi).length > 0 && <div className="text-[11px] text-orange-800 mot-entier"><HardHat className="inline w-3 h-3" /> {Object.entries(b.epi).map(([k, n]) => `${k} : non ×${n}`).join(" · ")}</div>}
            </summary>
            <div className="mt-2 space-y-1">
              {b.observations.map((o) => (
                <button key={o.id} onClick={() => { const m = missions.find((x) => x.ref === o.ref); if (m && onOuvrir) onOuvrir(m.id); }} className="w-full text-left text-[11.5px] text-slate-700 rounded-lg bg-slate-50 px-2 py-1.5 mot-entier">
                  <b>{heureCourte(o.at, maintenant)}</b> · <span className="font-mono">{o.plaque}</span> · {o.resume}{o.mesures?.length ? ` · mesure : ${o.mesures.join(", ")}` : ""}{o.faits ? ` — ${o.faits}` : ""}
                </button>
              ))}
            </div>
          </details>
        );
      })}
    </Bloc>
  );
}
const Vide = ({ texte }) => <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white px-3 py-4 text-center text-sm text-slate-500 flex flex-col items-center gap-1.5"><Truck className="w-6 h-6 text-slate-300" />{texte}</div>;
function LigneMission({ m, onOuvrir }) {
  const s = STATUTS_MISSION[m.statut] || STATUTS_MISSION.brouillon;
  return (
    <button onClick={onOuvrir} className="w-full text-left rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2 text-sm hover:border-ls-blue-200">
      <span className="flex-1 min-w-0"><b className="font-mono">{m.ref}</b> · {m.client || "Client à préciser"}
        <span className="block text-[11px] text-slate-500 mot-entier">{m.objet || "Objet à préciser"} · {(m.vehicules || []).map((v) => v.plaque).filter(Boolean).join(", ") || "aucun véhicule"}</span></span>
      <Pastille couleur={s.couleur}>{s.libelle}</Pastille>
    </button>
  );
}

function CarteMission({ m, evts, alertes, maintenant, droits, onAction, onOuvrir }) {
  const ouvertes = alertes.filter((a) => a.mission === m.id && alerteOuverte(a)).length;
  return (
    <div className="rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <button onClick={onOuvrir} className="w-full text-left px-3 py-2.5 bg-gradient-to-r from-ls-blue-50 to-white border-b border-slate-100 flex items-start gap-2">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0"><Route className="w-4 h-4" /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-black text-[#0B1E45]"><span className="font-mono">{m.ref}</span> · {m.client}</span>
          <span className="block text-[11px] text-slate-600 mot-entier">{m.objet} · départ {m.depart}{m.chefConvoi ? ` · chef de convoi ${m.chefConvoi}` : ""}</span>
        </span>
        {ouvertes > 0 && <Pastille couleur="#DC2626">{ouvertes} alerte(s)</Pastille>}
        <span className="text-lg font-black text-slate-400">›</span>
      </button>
      <div className="p-2.5 space-y-2">
        {(m.vehicules || []).map((v) => <CarteVehicule key={v.id} m={m} ev={etatVehicule(v, evts, maintenant)} maintenant={maintenant} droits={droits} onAction={onAction} onOuvrir={onOuvrir} />)}
      </div>
    </div>
  );
}

/** Fiche d'un véhicule : plaque, destination en cours, dernier lieu confirmé et son heure, statut, prochain point, actions */
function CarteVehicule({ m, ev, maintenant, droits, onAction, onOuvrir, avecMission = false }) {
  const s = STATUTS_VEHICULE[ev.statut] || STATUTS_VEHICULE.a_partir;
  const v = (m.vehicules || []).find((x) => x.id === ev.id);
  const pos = ev.position;
  const attente = ev.dernier?._attente || ev.derniereObservation?._attente;
  const obs = ev.derniereObservation?.comportement;
  const A = obs ? APPRECIATIONS[obs.appreciation] : null;
  return (
    <div className="rounded-2xl border-2 bg-white px-3 py-2.5 space-y-1.5" style={{ borderColor: `${s.couleur}55` }}>
      <button onClick={onOuvrir} className="w-full text-left space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Truck className="w-4 h-4 shrink-0" style={{ color: s.couleur }} />
          <b className="font-mono text-[15px] text-slate-900">{ev.plaque}</b>
          {ev.remorque && <span className="font-mono text-xs text-slate-500">+ {ev.remorque}</span>}
          <span className="flex-1" />
          <Pastille couleur={s.couleur}>{s.libelle}</Pastille>
        </div>
        {avecMission && <div className="text-[11px] text-slate-500">{m.ref} · {m.client}</div>}
        <div className="text-xs text-slate-700"><b>Destination :</b> {ev.destination || "toutes les étapes sont faites"}{ev.enCours?.reste ? ` · reste ${ev.enCours.reste} à décharger` : ""}</div>
        <div className="text-xs text-slate-700 flex items-start gap-1">
          <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-ls-blue-600" />
          {pos ? (
            <span className="mot-entier">{ev.perteSignal ? <b className="text-rose-700">Dernière position confirmée à {heureCourte(pos.at, maintenant)} : </b> : <b>{heureCourte(pos.at, maintenant)} · </b>}
              {pos.lieu} <span className="text-[10.5px] text-slate-500">(Position déclarée · {SOURCES[pos.source] || pos.source}{pos.contact ? ` : ${pos.contact}` : ""})</span></span>
          ) : <span className="text-slate-500">Aucune position déclarée pour l'instant</span>}
        </div>
        {ev.consigne && <div className="text-[11.5px] rounded-lg bg-indigo-50 text-indigo-900 px-2 py-1 mot-entier"><b>Consigne :</b> {[ev.consigne.motif, ev.consigne.consigne].filter(Boolean).join(" — ")}{ev.consigne.consignePar ? ` (${ev.consigne.consignePar})` : ""}</div>}
        <div className={`text-xs flex items-center gap-1 ${ev.pointEchu ? "text-red-700 font-black" : "text-slate-700"}`}>
          <Timer className="w-3.5 h-3.5 shrink-0" />
          {ev.prochainPoint ? <>Prochain point : {heureCourte(ev.prochainPoint, maintenant)}{ev.pointEchu ? " — ÉCHU" : ""}</> : <>Prochain point : {!ev.enCours ? "—" : ev.enCours.statut === "dechargee" ? `réception à confirmer à ${ev.destination}` : ["arrivee", "partielle"].includes(ev.enCours.statut) ? `déchargement à ${ev.destination}` : `arrivée à ${ev.destination}`}</>}
        </div>
        <div className="text-xs text-slate-700 flex items-start gap-1">
          <Eye className="w-3.5 h-3.5 mt-0.5 shrink-0 text-purple-600" />
          {obs ? (
            <span className="mot-entier"><b>Chauffeur {obs.conducteur}</b> <Pastille couleur={A?.couleur || "#64748B"}>{A?.court}</Pastille> <span className="text-[11px] text-slate-500 whitespace-nowrap">observé {heureCourte(ev.derniereObservation.at, maintenant)}</span>
              {resumeComportement(obs).includes(" — ") && <span className="block text-[11px] text-slate-600">{resumeComportement(obs).split(" — ")[1]}</span>}</span>
          ) : <span className="text-slate-500">Chauffeur pas encore observé à la caméra intérieure</span>}
        </div>
        {attente && <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1"><CloudOff className="w-3.5 h-3.5" />Enregistrement en attente</div>}
      </button>
      {droits.saisie && m.statut === "en_cours" && v && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
          <button onClick={() => onAction("evenement", m, v)} className={BLEU}><Plus className="w-3.5 h-3.5 shrink-0" /><span className="leading-tight">Ajouter un événement</span></button>
          <button onClick={() => onAction("alerte", m, v)} className={ROUGE}><Bell className="w-3.5 h-3.5 shrink-0" /><span className="leading-tight">Signaler une alerte</span></button>
          <button onClick={() => onAction("evenement", m, v, { type: ev.enCours && ["dechargee"].includes(ev.enCours.statut) ? "reception" : "dechargement" })} disabled={!ev.enCours} className={VERT}>
            <PackageCheck className="w-3.5 h-3.5 shrink-0" /><span className="leading-tight">{ev.enCours?.statut === "dechargee" ? "Confirmer la réception" : "Confirmer un déchargement"}</span></button>
          <button onClick={() => onAction("observation", m, v)} className={VIOLET}><Eye className="w-3.5 h-3.5 shrink-0" /><span className="leading-tight">Observer le chauffeur</span></button>
        </div>
      )}
    </div>
  );
}

function LigneAlerte({ a, maintenant, droits, onOuvrir, onSuite }) {
  const echue = Number.isFinite(a.echeance) && a.echeance <= maintenant;
  return (
    <div className="rounded-xl border-2 border-red-200 bg-white px-3 py-2 space-y-1 text-sm">
      <button onClick={onOuvrir} className="w-full text-left">
        <div className="flex flex-wrap items-center gap-2"><Bell className="w-4 h-4 text-red-600" /><b className="font-mono">{a.plaque}</b><b className="text-red-800">{a.motif}</b><span className="flex-1" /><span className="text-[11px] text-slate-500">{a.ref}</span></div>
        {a.detail && <p className="text-xs text-slate-700 mot-entier">{a.detail}</p>}
        <p className="text-[11px] text-slate-600">Détectée {dateHeure(a.detecteeLe)} · prévenu : {a.prevenu}{a.transmisLe ? ` (${heureCourte(a.transmisLe, maintenant)})` : ""} · responsable : <b>{a.responsable}</b></p>
        {a.consigne && <p className="text-[11px] text-slate-600 mot-entier">Consigne : {a.consigne}</p>}
        {(a.suites || []).slice(-2).map((s, i) => <p key={i} className="text-[11px] text-slate-600 mot-entier">↳ {heureCourte(s.at, maintenant)} {s.par?.nom} : {s.texte}</p>)}
        <p className={`text-[11px] font-black ${echue ? "text-red-700" : "text-slate-700"}`}>Prochain point : {heureCourte(a.echeance, maintenant)}{echue ? " — ÉCHU" : ""}</p>
      </button>
      {droits.saisie && <button onClick={onSuite} className={CLAIR}><PenLine className="w-3.5 h-3.5" />Suite donnée / résoudre</button>}
    </div>
  );
}

// ================================================================ Fiche de mission
function FicheMission({ m, d, maintenant, droits, onAction, onRetour, onRapport, onModifier, onToast, recharger }) {
  const evts = d.evenements.filter((e) => e.mission === m.id);
  const alertes = d.alertes.filter((a) => a.mission === m.id);
  const s = STATUTS_MISSION[m.statut] || STATUTS_MISSION.brouillon;
  const ouvertes = etapesOuvertes(m, evts);
  const [envoi, setEnvoi] = useState(false);
  const commande = async (type, data, message) => {
    setEnvoi(true);
    try { await appeler(type, data); onToast(message); await recharger(); return true; } catch (e) { onToast(messageErreur(e), "err"); return false; } finally { setEnvoi(false); }
  };
  const lancer = () => commande("lancerMissionSuivi", { id: m.id }, "Mission lancée : le suivi commence");
  const cloturer = async () => {
    if (ouvertes.length) { onToast(`Clôture impossible : ${ouvertes.map((o) => `${o.plaque} à ${o.destination}`).join(", ")} pas encore réceptionné(e).`, "err"); return; }
    if (await confirmer("Clôturer la mission ? Le rapport final sera figé.", { titre: "Clôturer la mission", ok: "Clôturer" })) commande("cloturerMissionSuivi", { id: m.id }, "Mission clôturée");
  };
  const annulerMission = async () => {
    const motif = await demanderTexte("Pourquoi annuler cette mission ?", { titre: "Annuler la mission", ok: "Annuler la mission", min: 4 });
    if (motif) commande("annulerMissionSuivi", { id: m.id, motif }, "Mission annulée");
  };
  const annulerEtape = async (v, e) => {
    const motif = await demanderTexte(`Annuler la livraison de ${v.plaque} à ${e.destination} ? Indiquez le motif.`, { titre: "Annuler une étape", ok: "Annuler l'étape", min: 4 });
    if (motif) commande("annulerEtapeSuivi", { mission: m.id, vehicule: v.id, etape: e.id, motif }, "Étape annulée");
  };
  const chrono = [...evts].sort((a, b) => (b.at - a.at) || ((b.saisiLe || 0) - (a.saisiLe || 0)));
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Suivi des convois</BoutonRetour>
      <div className="rounded-3xl bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 text-white p-4 shadow-lg space-y-2">
        <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-lg font-black">{m.ref}</span><Pastille couleur={s.couleur}>{s.libelle}</Pastille></div>
        <div className="text-base font-black leading-tight">{m.client || "Client à préciser"}</div>
        <div className="text-sm text-white/85 mot-entier">{m.objet || "Objet à préciser"}</div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {[["Départ", `${m.depart || "—"} · ${dateHeure(m.departPrevu)}`], ["Chef de convoi", [m.chefConvoi, m.telChef].filter(Boolean).join(" — ") || "—"], ["Agent du suivi", m.agent?.nom || "—"]].map(([k, val]) => (
            <span key={k} className="px-2 py-1 rounded-full bg-white/10 border border-white/20"><b>{k} :</b> {val}</span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button onClick={onRapport} className={BLEU}><FileText className="w-4 h-4" />Voir le rapport</button>
        {droits.saisie && ["brouillon", "en_cours"].includes(m.statut) && <button onClick={onModifier} className={CLAIR}><PenLine className="w-4 h-4" />Modifier la mission</button>}
        {droits.saisie && m.statut === "brouillon" && <button onClick={lancer} disabled={envoi} className={ORANGE}><Send className="w-4 h-4" />Lancer la mission</button>}
        {droits.saisie && m.statut === "en_cours" && <button onClick={cloturer} disabled={envoi} className={VERT}><Check className="w-4 h-4" />Clôturer</button>}
        {droits.validation && ["brouillon", "en_cours"].includes(m.statut) && <button onClick={annulerMission} disabled={envoi} className={CLAIR}><Ban className="w-4 h-4" />Annuler la mission</button>}
      </div>
      {m.statut === "brouillon" && <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">Brouillon : complétez la mission puis touchez « Lancer la mission » pour commencer la saisie des événements.</div>}
      {m.annulation && <div className="rounded-2xl border-2 border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-900">Mission annulée le {dateHeure(m.annulation.at)} par {m.annulation.par?.nom} : {m.annulation.motif}</div>}
      <section className="space-y-2">
        <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><Truck className="w-4 h-4 text-ls-blue-600" />Véhicules et étapes</h2>
        {(m.vehicules || []).map((v) => {
          const ev = etatVehicule(v, evts, maintenant);
          return (
            <div key={v.id} className="space-y-2">
              <CarteVehicule m={m} ev={ev} maintenant={maintenant} droits={droits} onAction={onAction} onOuvrir={() => {}} />
              <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 space-y-1">
                <div><b>Chauffeur :</b> {v.chauffeur || "—"}{v.telChauffeur ? ` — ${v.telChauffeur}` : ""}{v.equipage?.length ? ` · équipage : ${v.equipage.join(", ")}` : ""}</div>
                {v.chargement && <div className="mot-entier"><b>Chargement :</b> {v.chargement}</div>}
                {ev.etapes.map((e, i) => (
                  <div key={e.id} className={`rounded-xl border px-2.5 py-2 ${e.statut === "receptionnee" ? "border-emerald-200 bg-emerald-50/50" : e.statut === "annulee" ? "border-purple-200 bg-purple-50/50" : "border-slate-200"}`}>
                    <div className="flex flex-wrap items-center gap-2"><b className="text-slate-800">Étape {i + 1} : {e.destination}</b><span className="flex-1" /><span className="text-[10.5px] font-black text-slate-600">{LIBELLES_ETAPE[e.statut]}</span></div>
                    {e.lignes.map((l) => (
                      <div key={l.id} className="flex flex-wrap gap-x-2"><span className="flex-1 min-w-0 mot-entier">{l.designation}{l.reference ? ` (${l.reference})` : ""}</span>
                        <span>prévu <b>{l.quantite}</b> · livré <b className="text-emerald-700">{l.livre}</b>{l.reste ? <> · reste <b className="text-orange-700">{l.reste}</b></> : null}</span></div>
                    ))}
                    <div className="text-[10.5px] text-slate-500 mt-1">Départ {e.depart ? heureCourte(e.depart.at, maintenant) : "—"} · entrée {e.entree ? heureCourte(e.entree.at, maintenant) : "—"} · fin de déchargement {e.finDechargement ? heureCourte(e.finDechargement.at, maintenant) : "—"} · réception {e.reception ? `${heureCourte(e.reception.at, maintenant)} (${e.reception.receptionnaire})` : "—"}</div>
                    {e.annulee && <div className="text-[11px] text-purple-800 mt-1">Annulée par {e.annulee.par?.nom} : {e.annulee.motif}</div>}
                    {droits.validation && m.statut === "en_cours" && !["receptionnee", "annulee"].includes(e.statut) && (
                      <button onClick={() => annulerEtape(v, e)} className="mt-1 text-[11px] font-bold text-purple-700">Annuler cette étape (motif)</button>
                    )}
                  </div>
                ))}
                {(v.corrections || []).map((c, i) => <div key={i} className="text-[10.5px] text-slate-500 mot-entier">Correction {dateHeure(c.at)} par {c.par?.nom} : {c.champ} « {c.avant} » → « {c.apres} » — {c.motif}</div>)}
              </div>
            </div>
          );
        })}
      </section>
      {alertes.length > 0 && (
        <Bloc Icone={Bell} titre={`Alertes (${alertes.length})`} teinte="rose">
          {alertes.sort((a, b) => (b.detecteeLe || 0) - (a.detecteeLe || 0)).map((a) => (alerteOuverte(a)
            ? <LigneAlerte key={a.id} a={a} maintenant={maintenant} droits={droits && m.statut === "en_cours" ? droits : {}} onOuvrir={() => {}} onSuite={() => onAction("suite", m, null, { alerte: a })} />
            : <div key={a.id} className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs text-slate-700"><b className="font-mono">{a.plaque}</b> · {a.motif} — résolue le {dateHeure(a.resolution?.at)} : {a.resolution?.texte}</div>))}
        </Bloc>
      )}
      <Bloc Icone={History} titre={`Chronologie (${chrono.length})`} teinte="bleu">
        {!chrono.length ? <Vide texte="Aucun événement saisi." /> : chrono.map((e) => (
          <LigneEvenement key={e.id} e={e} m={m} maintenant={maintenant} peutCorriger={droits.saisie && m.statut === "en_cours" && !e._attente && !e.annule}
            onCorriger={() => onAction("correction", m, null, { evt: e })} onToast={onToast} />
        ))}
      </Bloc>
      {(m.histo || []).length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
          <summary className="text-sm font-black text-[#0B1E45] cursor-pointer">Historique de la mission</summary>
          <div className="mt-2 space-y-1">{[...m.histo].reverse().map((h, i) => <div key={i} className="text-[11px] text-slate-600 mot-entier">{dateHeure(h.at)} · {h.par?.nom} : {h.action}{h.motif ? ` (motif : ${h.motif})` : ""}</div>)}</div>
        </details>
      )}
    </div>
  );
}

function LigneEvenement({ e, m, peutCorriger, onCorriger, onToast }) {
  const T = TYPES_EVENEMENT[e.type] || { libelle: e.type };
  const I = ICONES_TYPE[e.type] || Clock;
  const v = (m.vehicules || []).find((x) => x.id === e.vehicule);
  const etape = v?.etapes.find((x) => x.id === e.etape);
  const ouvrir = async (p) => { try { await ouvrirPieceSuivi(p); } catch (err) { onToast(messageErreur(err), "err"); } };
  const c = e.type === "comportement" ? e.comportement : null;
  const A = c ? APPRECIATIONS[c.appreciation] : null;
  const rouge = T.alerte || ["risque", "danger"].includes(c?.appreciation);
  return (
    <div className={`rounded-xl border px-3 py-2 text-sm space-y-0.5 ${e.annule ? "border-slate-200 bg-slate-50 opacity-70" : rouge ? "border-red-200 bg-red-50/40" : c ? "border-purple-200 bg-purple-50/30" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <I className={`w-4 h-4 shrink-0 ${rouge ? "text-red-600" : c ? "text-purple-600" : "text-ls-blue-600"}`} />
        <b className={e.annule ? "line-through" : ""}>{T.libelle}</b>
        <b className="font-mono text-xs">{v?.plaque || e.plaque}</b>
        {etape && <span className="text-[11px] text-slate-500">→ {etape.destination}</span>}
        <span className="flex-1" />
        {e._attente && <span className="text-[10.5px] font-black text-amber-700">Enregistrement en attente</span>}
      </div>
      <div className="text-[11.5px] text-slate-700"><b>Fait : {dateHeure(e.at)}</b> · saisi {dateHeure(e.saisiLe)}{e.par?.nom ? ` par ${e.par.nom}` : ""}{e._attente ? "" : " · Enregistré"}</div>
      {e.lieu && <div className="text-[11.5px] text-slate-700 mot-entier"><MapPin className="inline w-3 h-3" /> {e.lieu} <span className="text-slate-500">(Position déclarée · {SOURCES[e.source] || e.source}{e.contact ? ` : ${e.contact}` : ""})</span></div>}
      {!e.lieu && e.source && <div className="text-[11.5px] text-slate-500">Source : {SOURCES[e.source]}{e.contact ? ` : ${e.contact}` : ""}</div>}
      {c && <ResumeObservation c={c} A={A} />}
      {e.faits && <div className="text-[12px] text-slate-800 mot-entier whitespace-pre-line">{e.faits}</div>}
      {(e.motif || e.consigne || e.consignePar) && <div className="text-[11.5px] text-indigo-900 mot-entier">{[e.motif && `Motif : ${e.motif}`, e.consigne && `Consigne : ${e.consigne}`, e.consignePar && `donnée par ${e.consignePar}`].filter(Boolean).join(" · ")}</div>}
      {e.type === "dechargement" && <div className="text-[11.5px] text-emerald-800">Déchargé : {(e.livres || []).map((l) => `${l.quantite} ${etape?.items.find((x) => x.id === l.item)?.designation || ""}`).join(", ")}</div>}
      {e.type === "reception" && <div className="text-[11.5px] text-emerald-800">Réceptionnaire : <b>{e.receptionnaire}</b>{e.bonNumero ? ` · bon ${e.bonNumero}` : ""}</div>}
      {Number.isFinite(e.prochainPoint) && <div className="text-[11.5px] text-slate-700">Prochain point : {dateHeure(e.prochainPoint)}</div>}
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {e.piece && <button onClick={() => ouvrir(e.piece)} className="inline-flex items-center gap-1 text-[11px] font-bold text-ls-blue-700"><Paperclip className="w-3 h-3" />{e.piece.nom || "Pièce jointe"}</button>}
        {e.pieceBon && <button onClick={() => ouvrir(e.pieceBon)} className="inline-flex items-center gap-1 text-[11px] font-bold text-ls-blue-700"><Paperclip className="w-3 h-3" />Bon : {e.pieceBon.nom || "photo"}</button>}
        {peutCorriger && <button onClick={onCorriger} className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600"><PenLine className="w-3 h-3" />Corriger</button>}
      </div>
      {(e.corrections || []).map((c, i) => (
        <div key={i} className="text-[10.5px] text-slate-500 mot-entier">{c.annulation ? "Annulé" : "Corrigé"} le {dateHeure(c.at)} par {c.par?.nom} — motif : {c.motif}
          {c.avant && ` · avant : ${Object.entries(c.avant).map(([k, val]) => `${LIBELLES_CHAMPS[k] || k} = ${["at", "prochainPoint"].includes(k) ? dateHeure(val) : Array.isArray(val) ? val.map((x) => x.quantite).join("+") : val ?? "—"}`).join(", ")}`}</div>
      ))}
    </div>
  );
}
/** Détail d'une observation : chauffeur, appréciation, comportements, ÉPI, mesures */
function ResumeObservation({ c, A }) {
  const risques = (c.risques || []).map((k) => (k === "autre" ? c.autre : RISQUES_CONDUITE.find((x) => x.cle === k)?.libelle)).filter(Boolean);
  return (
    <div className="space-y-0.5 text-[11.5px]">
      <div className="flex flex-wrap items-center gap-1.5"><b className="text-slate-800">Chauffeur : {c.conducteur}</b><Pastille couleur={A?.couleur || "#64748B"}>{A?.libelle}</Pastille></div>
      {risques.length > 0 && <div className="text-red-800 mot-entier"><ShieldAlert className="inline w-3 h-3" /> {risques.join(" · ")}</div>}
      <div className="text-slate-600 mot-entier"><HardHat className="inline w-3 h-3" /> {EPI_CHAUFFEUR.map((x) => `${x.libelle} : ${ETATS_EPI[c.epi?.[x.cle]] || "—"}`).join(" · ")}</div>
      {(c.mesures || []).length > 0 && <div className="text-indigo-900 mot-entier"><PhoneCall className="inline w-3 h-3" /> Mesure : {c.mesures.join(", ")}{c.consigne ? ` — ${c.consigne}` : ""}</div>}
    </div>
  );
}
const LIBELLES_CHAMPS = { at: "heure du fait", lieu: "lieu", faits: "faits", source: "source", contact: "contact", prochainPoint: "prochain point", receptionnaire: "réceptionnaire", bonNumero: "n° du bon", livres: "quantités", motif: "motif", consigne: "consigne", consignePar: "consigne donnée par", etape: "étape", aDestination: "à destination" };

// ================================================================ Saisie d'un événement
function FenetreEvenement({ m, vehicule, typeInitial, evenements, uid, onClose, onFait, onToast }) {
  const ev = etatVehicule(vehicule, evenements.filter((e) => e.mission === m.id));
  const [f, setF, effacer] = useBrouillon(`ls-suivi-evt-${m.id}-${vehicule.id}`, () => ({
    id: nouvelId("e"), type: typeInitial || "", etape: ev.enCours?.id || vehicule.etapes[0]?.id || "", at: versChamp(Date.now()), lieu: "", faits: "", source: "", contact: "",
    prochainPoint: "", motif: "", consignePar: "", consigne: "", aDestination: false, receptionnaire: "", bonNumero: "", livres: {}, alerteOn: true,
    al: { prevenu: "", transmisLe: "", consigne: "", responsable: "", echeance: "" },
  }));
  useEffect(() => { if (typeInitial && f.type !== typeInitial) setF((x) => ({ ...x, type: typeInitial })); }, [typeInitial]); // eslint-disable-line react-hooks/exhaustive-deps
  const [piece, setPiece] = useState(null);
  const [pieceBon, setPieceBon] = useState(null);
  const [ko, setKo] = useState([]);
  const [etat, setEtat] = useState("");
  const maj = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const etatEt = ev.etapes.find((x) => x.id === f.etape);
  const T = TYPES_EVENEMENT[f.type];
  // Déchargement : le solde restant est proposé ligne par ligne
  useEffect(() => {
    if (f.type !== "dechargement" || !etatEt) return;
    setF((x) => (Object.keys(x.livres || {}).length ? x : { ...x, livres: Object.fromEntries(etatEt.lignes.map((l) => [l.id, String(l.reste)])) }));
  }, [f.type, f.etape]); // eslint-disable-line react-hooks/exhaustive-deps
  const donnees = () => ({
    mission: m.id, vehicule: vehicule.id, etape: f.etape, type: f.type, at: f.at, lieu: f.lieu, faits: f.faits, source: f.source, contact: f.contact,
    prochainPoint: f.prochainPoint, motif: f.motif, consignePar: f.consignePar, consigne: f.consigne, aDestination: f.aDestination,
    receptionnaire: f.receptionnaire, bonNumero: f.bonNumero, livres: Object.entries(f.livres || {}).map(([item, q]) => ({ item, quantite: q })),
  });
  const alerte = T?.alerte && f.alerteOn ? {
    motif: { panne: "Panne", perte_signal: "Perte de signal", incident: "Incident sur la route" }[f.type], detail: f.faits, detecteeLe: f.at,
    prevenu: f.al.prevenu, transmisLe: f.al.transmisLe, consigne: f.al.consigne, responsable: f.al.responsable, echeance: f.al.echeance,
  } : null;
  const envoyer = async () => {
    const e = nettoyerEvenement(donnees());
    const points = controlerEvenement(e, { mission: m, evenements: evenements.filter((x) => x.mission === m.id) });
    if (alerte) points.push(...controlerAlerte(nettoyerAlerte({ ...alerte, mission: m.id, vehicule: vehicule.id })).map((x) => `Alerte : ${x}`));
    setKo(points);
    if (points.length) return;
    setEtat("envoi");
    try {
      const p = piece ? await deposerPieceSuivi(m.id, piece) : null;
      const pb = pieceBon ? await deposerPieceSuivi(m.id, pieceBon) : null;
      const r = await envoyerSuivi(uid, "ajouterEvenementSuivi", { id: f.id, evenement: { ...donnees(), piece: p, pieceBon: pb }, alerte }, `${T.libelle} — ${vehicule.plaque}`);
      effacer();
      if (r.attente) onToast("Enregistrement en attente : la saisie part dès le retour du réseau", "info");
      else onToast(r.alerte?.erreur ? `Enregistré, mais l'alerte n'a pas été créée : ${r.alerte.erreur}` : "Enregistré", r.alerte?.erreur ? "err" : "ok");
      onFait(); onClose();
    } catch (err) { setEtat(""); onToast(messageErreur(err), "err"); }
  };
  const typesProposes = Object.entries(TYPES_EVENEMENT).filter(([, t]) => !t.observation).map(([k, t]) => [k, t.court, ICONES_TYPE[k]]);
  return (
    <Fenetre titre={`Événement — ${vehicule.plaque}`} sous={`${m.ref} · ${m.client}`} Icone={Plus} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Type d'événement" requis><ChoixBoutons options={typesProposes} value={f.type} onChange={(v) => setF((x) => ({ ...x, type: v }))} colonnes={3} /></Champ>
        {vehicule.etapes.length > 1 && (
          <Champ label="Étape de livraison">
            <Select value={f.etape} onChange={maj("etape")} aria-label="Étape" className={classeChamp}>
              {vehicule.etapes.map((e, i) => <option key={e.id} value={e.id}>{`Étape ${i + 1} : ${e.destination}${ev.etapes[i] ? ` (${LIBELLES_ETAPE[ev.etapes[i].statut]})` : ""}`}</option>)}
            </Select>
          </Champ>
        )}
        <Champ label="Date et heure réelles du fait (heure d'Abidjan)" requis><input type="datetime-local" value={f.at} onChange={maj("at")} className={classeChamp} /></Champ>
        <Champ label={T?.sansPosition ? "Dernier lieu connu (facultatif)" : ["stationnement", "attente"].includes(f.type) ? "Lieu exact" : "Lieu"} requis={!T?.sansPosition}>
          <input value={f.lieu} onChange={maj("lieu")} placeholder="Ville, carrefour, portail du site…" className={classeChamp} />
        </Champ>
        <Champ label="Source de l'information" requis><ChoixBoutons options={Object.entries(SOURCES).map(([k, l]) => [k, l])} value={f.source} onChange={(v) => setF((x) => ({ ...x, source: v }))} colonnes={2} /></Champ>
        <Champ label={f.source === "autre" ? "Nom du contact (obligatoire)" : "Nom ou téléphone du contact (facultatif)"}><input value={f.contact} onChange={maj("contact")} className={classeChamp} /></Champ>
        <Champ label="Faits observés ou rapportés"><textarea value={f.faits} onChange={maj("faits")} rows={3} className={classeChamp} /></Champ>
        {["stationnement", "attente"].includes(f.type) && (
          <Bloc Icone={Moon} titre={f.type === "stationnement" ? "Stationnement de nuit" : "Attente de déchargement"} teinte="indigo">
            {f.type === "stationnement" && <CaseConfirmation checked={f.aDestination} onChange={(v) => setF((x) => ({ ...x, aDestination: v }))} couleur="bleu" titre="Le véhicule est arrivé à destination" detail="Il attend son déchargement (compté dans « En attente de déchargement »)" />}
            <Champ label="Motif" requis><input value={f.motif} onChange={maj("motif")} placeholder="Déchargement de nuit interdit, site fermé…" className={classeChamp} /></Champ>
            <Champ label="Personne ayant donné la consigne" requis><input value={f.consignePar} onChange={maj("consignePar")} placeholder="HSE du site, superviseur…" className={classeChamp} /></Champ>
            <Champ label="Consigne"><input value={f.consigne} onChange={maj("consigne")} className={classeChamp} /></Champ>
          </Bloc>
        )}
        {f.type === "dechargement" && etatEt && (
          <Bloc Icone={PackageOpen} titre="Engins ou quantités réellement déchargés" teinte="vert">
            {etatEt.lignes.map((l) => (
              <div key={l.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1 min-w-0 mot-entier">{l.designation} <span className="text-[11px] text-slate-500">(prévu {l.quantite}, déjà {l.livre}, reste {l.reste})</span></span>
                <input type="number" min="0" max={l.reste} inputMode="decimal" value={f.livres?.[l.id] ?? ""} onChange={(e) => setF((x) => ({ ...x, livres: { ...x.livres, [l.id]: e.target.value } }))} className={`${classeChamp} !w-24`} />
              </div>
            ))}
            <p className="text-[11px] text-slate-500">Déchargement partiel : saisissez ce qui a été livré, le solde reste visible sur l'étape.</p>
          </Bloc>
        )}
        {f.type === "reception" && (
          <Bloc Icone={PackageCheck} titre="Réception confirmée" teinte="vert">
            <Champ label="Nom du réceptionnaire" requis><input value={f.receptionnaire} onChange={maj("receptionnaire")} className={classeChamp} /></Champ>
            <Champ label="Référence du bon (si disponible)"><input value={f.bonNumero} onChange={maj("bonNumero")} className={classeChamp} /></Champ>
            <Champ label="Photo du bon (si disponible)"><input type="file" accept="image/*,application/pdf" onChange={(e) => setPieceBon(e.target.files?.[0] || null)} className={classeChamp} /></Champ>
          </Bloc>
        )}
        <Champ label={["stationnement", "attente"].includes(f.type) ? "Date et heure du prochain point" : "Prochain point de suivi (facultatif)"} requis={["stationnement", "attente"].includes(f.type)}>
          <input type="datetime-local" value={f.prochainPoint} onChange={maj("prochainPoint")} className={classeChamp} />
        </Champ>
        {T?.alerte && (
          <>
            <CaseConfirmation checked={f.alerteOn} onChange={(v) => setF((x) => ({ ...x, alerteOn: v }))} couleur="rouge" titre="Ouvrir une alerte" detail="Suivie jusqu'à sa résolution ; les personnes concernées sont prévenues" />
            {f.alerteOn && (
              <Bloc Icone={Bell} titre="Alerte" teinte="rose">
                <ChampsAlerte a={f.al} onChange={(al) => setF((x) => ({ ...x, al }))} sansMotif />
              </Bloc>
            )}
          </>
        )}
        <Champ label="Pièce jointe (photo ou PDF, facultatif)"><input type="file" accept="image/*,application/pdf" onChange={(e) => setPiece(e.target.files?.[0] || null)} className={classeChamp} /></Champ>
        {ko.length > 0 && <ListeKo ko={ko} />}
        <button onClick={envoyer} disabled={etat === "envoi"} className={`${BLEU} w-full !py-3 !text-sm`}><Save className="w-4 h-4" />{etat === "envoi" ? "Enregistrement…" : "Enregistrer l'événement"}</button>
        <p className="text-[11px] text-slate-500 text-center">L'auteur et l'heure de saisie sont enregistrés automatiquement. Sans réseau, la saisie est gardée sur ce téléphone (« Enregistrement en attente »).</p>
      </div>
    </Fenetre>
  );
}
// ================================================================ Observation du chauffeur (caméras intérieures, v510)
const SOURCES_OBSERVATION = ["camera_int", "chef_convoi", "superviseur", "hse"];
function FenetreObservation({ m, vehicule, evenements, uid, onClose, onFait, onToast }) {
  const ev = etatVehicule(vehicule, evenements.filter((e) => e.mission === m.id));
  const personnes = [...new Set([vehicule.chauffeur, ...(vehicule.equipage || [])].filter(Boolean))];
  const [f, setF, effacer] = useBrouillon(`ls-suivi-obs-${m.id}-${vehicule.id}`, () => ({
    id: nouvelId("o"), at: versChamp(Date.now()), conducteur: vehicule.chauffeur || "", source: "camera_int", epi: {}, risques: [], autre: "",
    appreciation: "", mesures: [], consigne: "", faits: "", lieu: "",
  }));
  const [piece, setPiece] = useState(null);
  const [ko, setKo] = useState([]);
  const [etat, setEtat] = useState("");
  const maj = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const comportement = nettoyerComportement(f);
  const minimum = appreciationMinimale(comportement);
  // L'appréciation suit ce qui est coché : elle ne peut pas être meilleure que le minimum
  useEffect(() => {
    if (f.appreciation && APPRECIATIONS[f.appreciation].rang < APPRECIATIONS[minimum].rang) setF((x) => ({ ...x, appreciation: minimum }));
  }, [minimum]); // eslint-disable-line react-hooks/exhaustive-deps
  const basculer = (k, val) => setF((x) => ({ ...x, [k]: x[k].includes(val) ? x[k].filter((y) => y !== val) : [...x[k], val] }));
  const donnees = () => ({
    mission: m.id, vehicule: vehicule.id, etape: ev.enCours?.id || "", type: "comportement", at: f.at, lieu: f.lieu, faits: f.faits, source: f.source,
    comportement: { conducteur: f.conducteur, epi: f.epi, risques: f.risques, autre: f.autre, appreciation: f.appreciation, mesures: f.appreciation === "bon" ? [] : f.mesures, consigne: f.consigne },
  });
  const envoyer = async () => {
    const e = nettoyerEvenement(donnees());
    const points = controlerEvenement(e, { mission: m, evenements: evenements.filter((x) => x.mission === m.id) });
    setKo(points);
    if (points.length) return;
    setEtat("envoi");
    try {
      const p = piece ? await deposerPieceSuivi(m.id, piece) : null;
      const r = await envoyerSuivi(uid, "ajouterEvenementSuivi", { id: f.id, evenement: { ...donnees(), piece: p } }, `Observation du chauffeur — ${vehicule.plaque}`);
      effacer();
      if (r.attente) onToast("Enregistrement en attente : la saisie part dès le retour du réseau", "info");
      else onToast(["risque", "danger"].includes(f.appreciation) ? "Enregistré : le HSE, le coordinateur et le responsable des opérations sont prévenus" : f.appreciation === "ameliorer" ? "Enregistré : le HSE est prévenu" : "Enregistré");
      onFait(); onClose();
    } catch (err) { setEtat(""); onToast(messageErreur(err), "err"); }
  };
  const segment = (actif, couleur) => `flex-1 min-h-[34px] px-1.5 rounded-lg border-2 text-[11px] font-bold transition ${actif ? `${couleur} text-white` : "bg-white border-slate-200 text-slate-600"}`;
  return (
    <Fenetre titre={`Observer le chauffeur — ${vehicule.plaque}`} sous={`${m.ref} · caméra intérieure`} Icone={Eye} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-[11.5px] text-slate-600 rounded-xl bg-purple-50 border border-purple-100 px-3 py-2">Ce que vous voyez dans la cabine : ÉPI, petits comportements qui mettent en risque la sécurité ou l'activité. <b>Un bon comportement s'enregistre aussi</b> : il compte dans le bilan du chauffeur.</p>
        <Champ label="Chauffeur observé" requis>
          {personnes.length > 1
            ? <ChoixBoutons options={personnes.map((n) => [n, n, User])} value={f.conducteur} onChange={(v) => setF((x) => ({ ...x, conducteur: v }))} colonnes={personnes.length > 2 ? 2 : personnes.length} />
            : <input value={f.conducteur} onChange={maj("conducteur")} className={classeChamp} />}
        </Champ>
        <Champ label="Date et heure de l'observation (heure d'Abidjan)" requis><input type="datetime-local" value={f.at} onChange={maj("at")} className={classeChamp} /></Champ>
        <Bloc Icone={HardHat} titre="ÉPI et ceinture" teinte="orange">
          {EPI_CHAUFFEUR.map((x) => (
            <div key={x.cle} className="space-y-1">
              <div className="text-xs font-bold text-slate-700">{x.libelle}{x.grave ? <span className="text-[10.5px] font-normal text-red-700"> (non attachée = à risque)</span> : null}</div>
              <div className="flex gap-1.5">
                {[["oui", "bg-emerald-600 border-emerald-600"], ["non", "bg-red-600 border-red-600"], ["nv", "bg-slate-500 border-slate-500"]].map(([k, coul]) => (
                  <button key={k} type="button" onClick={() => setF((y) => ({ ...y, epi: { ...y.epi, [x.cle]: k } }))} className={segment(f.epi[x.cle] === k, coul)}>{ETATS_EPI[k]}</button>
                ))}
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setF((y) => ({ ...y, epi: Object.fromEntries(EPI_CHAUFFEUR.map((x) => [x.cle, "oui"])) }))} className={CLAIR}><Check className="w-3.5 h-3.5" />Tout est porté</button>
        </Bloc>
        <Bloc Icone={ShieldAlert} titre="Petits comportements à risque (s'il y en a)" teinte="rose">
          {Object.entries(GROUPES_RISQUE).map(([g, titre]) => (
            <div key={g} className="space-y-1">
              <div className="text-[11px] font-black text-slate-500 flex items-center gap-1">{g === "activite" ? <Briefcase className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}{titre}{g === "activite" ? " de l'entreprise" : ""}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {RISQUES_CONDUITE.filter((x) => x.groupe === g).map((x) => {
                  const on = f.risques.includes(x.cle);
                  return (
                    <button key={x.cle} type="button" onClick={() => basculer("risques", x.cle)} className={`text-left px-2.5 py-2 rounded-xl border-2 text-xs font-bold flex items-start gap-2 ${on ? "border-red-500 bg-red-50 text-red-900" : "border-slate-200 bg-white text-slate-700"}`}>
                      <span className={`mt-0.5 w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center ${on ? "bg-red-600 border-red-600" : "border-slate-300"}`}>{on && <Check className="w-3 h-3 text-white" />}</span>
                      <span className="mot-entier">{x.libelle}{x.grave ? <span className="block text-[10px] font-normal text-red-700">Grave : au moins « à risque »</span> : null}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {f.risques.includes("autre") && <Champ label="Préciser l'autre comportement" requis><input value={f.autre} onChange={maj("autre")} className={classeChamp} /></Champ>}
        </Bloc>
        <Champ label="Appréciation du comportement" requis>
          <div className="grid grid-cols-2 gap-1.5">
            {Object.entries(APPRECIATIONS).map(([k, a]) => {
              const interdit = a.rang < APPRECIATIONS[minimum].rang;
              const on = f.appreciation === k;
              return (
                <button key={k} type="button" disabled={interdit} onClick={() => setF((x) => ({ ...x, appreciation: k }))}
                  className={`min-h-[42px] px-2 rounded-xl border-2 text-xs font-black transition ${interdit ? "opacity-35 border-slate-200 bg-slate-50 text-slate-400" : on ? "text-white shadow-sm" : "bg-white text-slate-700"}`}
                  style={on && !interdit ? { backgroundColor: a.couleur, borderColor: a.couleur } : !interdit ? { borderColor: `${a.couleur}66` } : undefined}>{a.libelle}</button>
              );
            })}
          </div>
          {minimum !== "bon" && <p className="text-[11px] text-slate-500 mt-1">D'après ce qui est coché : au mieux « {APPRECIATIONS[minimum].libelle} ».</p>}
        </Champ>
        {f.appreciation && f.appreciation !== "bon" && (
          <Bloc Icone={PhoneCall} titre="Mesure prise" teinte="indigo">
            <div className="grid grid-cols-2 gap-1.5">
              {MESURES_COMPORTEMENT.map((x) => {
                const on = f.mesures.includes(x);
                return <button key={x} type="button" onClick={() => basculer("mesures", x)} className={`min-h-[38px] px-2 rounded-xl border-2 text-[11.5px] font-bold ${on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{x}</button>;
              })}
            </div>
            <Champ label="Consigne donnée (facultatif)"><input value={f.consigne} onChange={maj("consigne")} placeholder="Ex. : se garer au prochain parking et se reposer 30 min" className={classeChamp} /></Champ>
          </Bloc>
        )}
        <Champ label="Ce que vous avez vu"><textarea value={f.faits} onChange={maj("faits")} rows={3} placeholder="Décrivez la scène en quelques mots" className={classeChamp} /></Champ>
        <Champ label="Source"><ChoixBoutons options={SOURCES_OBSERVATION.map((k) => [k, SOURCES[k]])} value={f.source} onChange={(v) => setF((x) => ({ ...x, source: v }))} colonnes={2} /></Champ>
        <Champ label="Lieu au moment de l'observation (facultatif)"><input value={f.lieu} onChange={maj("lieu")} className={classeChamp} /></Champ>
        <Champ label="Capture de la caméra (photo, facultatif)"><input type="file" accept="image/*,application/pdf" onChange={(e) => setPiece(e.target.files?.[0] || null)} className={classeChamp} /></Champ>
        {ko.length > 0 && <ListeKo ko={ko} />}
        <button onClick={envoyer} disabled={etat === "envoi"} className={`${VIOLET} w-full !py-3 !text-sm`}><Save className="w-4 h-4" />{etat === "envoi" ? "Enregistrement…" : "Enregistrer l'observation"}</button>
        <p className="text-[11px] text-slate-500 text-center">« À améliorer » prévient le HSE ; « à risque » et « danger immédiat » préviennent aussi le coordinateur et le responsable des opérations.</p>
      </div>
    </Fenetre>
  );
}
const ListeKo = ({ ko }) => (
  <div className="rounded-2xl border-2 border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 space-y-0.5">
    <b className="flex items-center gap-1"><CircleAlert className="w-4 h-4" />À compléter :</b>{ko.map((x, i) => <div key={i} className="mot-entier">• {x}</div>)}
  </div>
);
function ChampsAlerte({ a, onChange, sansMotif = false }) {
  const maj = (k) => (e) => onChange({ ...a, [k]: e.target.value });
  return (
    <div className="space-y-2">
      {!sansMotif && <Champ label="Motif" requis><Select value={a.motif || ""} onChange={maj("motif")} aria-label="Motif" className={classeChamp}><option value="">— Choisir —</option>{MOTIFS_ALERTE.map((x) => <option key={x} value={x}>{x}</option>)}</Select></Champ>}
      {!sansMotif && <Champ label="Heure de détection" requis><input type="datetime-local" value={a.detecteeLe || ""} onChange={maj("detecteeLe")} className={classeChamp} /></Champ>}
      {!sansMotif && <Champ label="Faits"><textarea value={a.detail || ""} onChange={maj("detail")} rows={2} className={classeChamp} /></Champ>}
      <Champ label="Personne ou service prévenu" requis><input value={a.prevenu} onChange={maj("prevenu")} placeholder="Coordinateur, Maintenance, HSE…" className={classeChamp} /></Champ>
      <Champ label="Heure de transmission"><input type="datetime-local" value={a.transmisLe} onChange={maj("transmisLe")} className={classeChamp} /></Champ>
      <Champ label="Consigne reçue"><input value={a.consigne} onChange={maj("consigne")} className={classeChamp} /></Champ>
      <Champ label="Responsable de l'action" requis><input value={a.responsable} onChange={maj("responsable")} className={classeChamp} /></Champ>
      <Champ label="Échéance du prochain point" requis><input type="datetime-local" value={a.echeance} onChange={maj("echeance")} className={classeChamp} /></Champ>
    </div>
  );
}
function FenetreAlerte({ m, vehicule, uid, onClose, onFait, onToast }) {
  const [a, setA, effacer] = useBrouillon(`ls-suivi-alerte-${m.id}-${vehicule.id}`, () => ({ id: nouvelId("a"), motif: "", detail: "", detecteeLe: versChamp(Date.now()), prevenu: "", transmisLe: "", consigne: "", responsable: "", echeance: "" }));
  const [ko, setKo] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    const pts = controlerAlerte(nettoyerAlerte(a));
    setKo(pts);
    if (pts.length) return;
    setEnvoi(true);
    try {
      const { id, ...reste } = a;
      const r = await envoyerSuivi(uid, "signalerAlerteSuivi", { id, alerte: { ...reste, mission: m.id, vehicule: vehicule.id } }, `Alerte — ${vehicule.plaque}`);
      effacer();
      onToast(r.attente ? "Enregistrement en attente : l'alerte part dès le retour du réseau" : "Alerte enregistrée, personnes concernées prévenues", r.attente ? "info" : "ok");
      onFait(); onClose();
    } catch (e) { setEnvoi(false); onToast(messageErreur(e), "err"); }
  };
  return (
    <Fenetre titre={`Signaler une alerte — ${vehicule.plaque}`} sous={`${m.ref} · ${m.client}`} Icone={Bell} onClose={onClose}>
      <div className="space-y-3">
        <ChampsAlerte a={a} onChange={setA} />
        {ko.length > 0 && <ListeKo ko={ko} />}
        <button onClick={envoyer} disabled={envoi} className={`${ROUGE} w-full !py-3 !text-sm`}><Bell className="w-4 h-4" />{envoi ? "Envoi…" : "Enregistrer l'alerte"}</button>
      </div>
    </Fenetre>
  );
}
function FenetreSuite({ alerte, onClose, onFait, onToast }) {
  const [texte, setTexte] = useState("");
  const [echeance, setEcheance] = useState("");
  const [responsable, setResponsable] = useState("");
  const [resoudre, setResoudre] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await appeler("suivreAlerteSuivi", { id: alerte.id, texte, resoudre, echeance: versMs(echeance), responsable });
      onToast(resoudre ? "Alerte résolue" : "Suite enregistrée"); onFait(); onClose();
    } catch (e) { setEnvoi(false); onToast(messageErreur(e), "err"); }
  };
  return (
    <Fenetre titre={`Alerte — ${alerte.plaque}`} sous={`${alerte.motif} · responsable : ${alerte.responsable}`} Icone={Bell} onClose={onClose}>
      <div className="space-y-3">
        <CaseConfirmation checked={resoudre} onChange={setResoudre} titre="L'alerte est résolue" detail="Elle sort des alertes ouvertes ; elle reste dans le rapport de mission" />
        <Champ label={resoudre ? "Comment l'alerte a été résolue" : "Suite donnée (personne prévenue, consigne, décision)"} requis><textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} className={classeChamp} /></Champ>
        {!resoudre && <>
          <Champ label="Nouveau responsable de l'action (facultatif)"><input value={responsable} onChange={(e) => setResponsable(e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Nouvelle échéance du prochain point (facultatif)"><input type="datetime-local" value={echeance} onChange={(e) => setEcheance(e.target.value)} className={classeChamp} /></Champ>
        </>}
        <button onClick={envoyer} disabled={envoi || texte.trim().length < 2} className={`${resoudre ? VERT : BLEU} w-full !py-3 !text-sm`}><Save className="w-4 h-4" />{envoi ? "Envoi…" : resoudre ? "Marquer résolue" : "Enregistrer la suite"}</button>
      </div>
    </Fenetre>
  );
}
function FenetreCorrection({ evt, m, onClose, onFait, onToast }) {
  const v = (m.vehicules || []).find((x) => x.id === evt.vehicule);
  const etape = v?.etapes.find((x) => x.id === evt.etape);
  const [f, setF] = useState({
    at: versChamp(evt.at), lieu: evt.lieu || "", faits: evt.faits || "", source: evt.source || "", contact: evt.contact || "", prochainPoint: versChamp(evt.prochainPoint),
    receptionnaire: evt.receptionnaire || "", bonNumero: evt.bonNumero || "", motifEvt: evt.motif || "", consignePar: evt.consignePar || "", consigne: evt.consigne || "",
    livres: Object.fromEntries((evt.livres || []).map((l) => [l.item, String(l.quantite)])),
  });
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const maj = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const envoyer = async (annuler = false) => {
    setEnvoi(true);
    try {
      const champs = { at: f.at, lieu: f.lieu, faits: f.faits, source: f.source, contact: f.contact, prochainPoint: f.prochainPoint, receptionnaire: f.receptionnaire, bonNumero: f.bonNumero,
        motif: f.motifEvt, consignePar: f.consignePar, consigne: f.consigne, livres: Object.entries(f.livres).map(([item, quantite]) => ({ item, quantite })) };
      await appeler("corrigerEvenementSuivi", { id: evt.id, motif, ...(annuler ? { annuler: true } : { champs }) });
      onToast(annuler ? "Événement annulé (il reste visible, barré)" : "Correction enregistrée (l'ancienne valeur est conservée)"); onFait(); onClose();
    } catch (e) { setEnvoi(false); onToast(messageErreur(e), "err"); }
  };
  return (
    <Fenetre titre={`Corriger — ${TYPES_EVENEMENT[evt.type]?.libelle}`} sous={`${v?.plaque || ""} · fait du ${dateHeure(evt.at)}`} Icone={PenLine} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Date et heure réelles du fait"><input type="datetime-local" value={f.at} onChange={maj("at")} className={classeChamp} /></Champ>
        <Champ label="Lieu"><input value={f.lieu} onChange={maj("lieu")} className={classeChamp} /></Champ>
        <Champ label="Source"><Select value={f.source} onChange={maj("source")} aria-label="Source" className={classeChamp}>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
        <Champ label="Contact"><input value={f.contact} onChange={maj("contact")} className={classeChamp} /></Champ>
        <Champ label="Faits"><textarea value={f.faits} onChange={maj("faits")} rows={3} className={classeChamp} /></Champ>
        {["stationnement", "attente"].includes(evt.type) && <>
          <Champ label="Motif"><input value={f.motifEvt} onChange={maj("motifEvt")} className={classeChamp} /></Champ>
          <Champ label="Consigne donnée par"><input value={f.consignePar} onChange={maj("consignePar")} className={classeChamp} /></Champ>
          <Champ label="Consigne"><input value={f.consigne} onChange={maj("consigne")} className={classeChamp} /></Champ>
        </>}
        {evt.type === "dechargement" && etape && etape.items.map((it) => (
          <Champ key={it.id} label={`${it.designation} déchargé(s)`}><input type="number" min="0" value={f.livres[it.id] ?? ""} onChange={(e) => setF((x) => ({ ...x, livres: { ...x.livres, [it.id]: e.target.value } }))} className={classeChamp} /></Champ>
        ))}
        {evt.type === "reception" && <>
          <Champ label="Réceptionnaire"><input value={f.receptionnaire} onChange={maj("receptionnaire")} className={classeChamp} /></Champ>
          <Champ label="Référence du bon"><input value={f.bonNumero} onChange={maj("bonNumero")} className={classeChamp} /></Champ>
        </>}
        <Champ label="Prochain point"><input type="datetime-local" value={f.prochainPoint} onChange={maj("prochainPoint")} className={classeChamp} /></Champ>
        <Champ label="Motif de la correction" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Heure confirmée par le chef de convoi…" className={classeChamp} /></Champ>
        <p className="text-[11px] text-slate-500">L'ancienne valeur, votre nom, la date et le motif sont conservés et visibles dans la chronologie et le rapport.</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => envoyer(true)} disabled={envoi || motif.trim().length < 4} className={CLAIR}><Trash2 className="w-4 h-4" />Annuler l'événement</button>
          <button onClick={() => envoyer(false)} disabled={envoi || motif.trim().length < 4} className={BLEU}><Save className="w-4 h-4" />Enregistrer</button>
        </div>
      </div>
    </Fenetre>
  );
}

// ================================================================ Création et modification d'une mission
const nouveauVehicule = () => ({ id: nouvelId("v"), plaque: "", remorque: "", chauffeur: "", telChauffeur: "", equipage: [], chargement: "", etapes: [nouvelleEtape()] });
const nouvelleEtape = () => ({ id: nouvelId("t"), destination: "", contact: "", items: [nouvelItem()] });
const nouvelItem = () => ({ id: nouvelId("i"), designation: "", reference: "", quantite: "", unite: "engin(s)" });

function FormulaireMission({ m, agents, session, onRetour, onEnregistre, onToast }) {
  const enCours = m?.statut === "en_cours";
  const [f, setF, effacer] = useBrouillon(`ls-suivi-form-${m?.id || "nouvelle"}`, () => (m ? {
    id: m.id, client: m.client || "", objet: m.objet || "", depart: m.depart || "", departPrevu: versChamp(m.departPrevu), chefConvoi: m.chefConvoi || "", telChef: m.telChef || "",
    agent: m.agent?.uid || "", vehicules: (m.vehicules || []).map((v) => ({ ...v, etapes: v.etapes.map((e) => ({ ...e, items: e.items.map((x) => ({ ...x, quantite: String(x.quantite) })) })) })),
  } : { id: nouvelId("m"), client: "", objet: "", depart: "", departPrevu: "", chefConvoi: "", telChef: "", agent: session?.uid || "", vehicules: [nouveauVehicule()] }));
  const [ref, setRef] = useState(null);
  const [motif, setMotif] = useState("");
  const [ko, setKo] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { appeler("referentielsSuivi", {}).then(setRef).catch(() => setRef({ clients: [], personnel: [] })); }, []);
  const personnel = ref?.personnel || [];
  const chauffeur = (p) => /CHAUFF|CONDUC/i.test(`${p.poste} ${p.categorie}`);
  const optPersonnes = useMemo(() => [...personnel].sort((a, b) => (chauffeur(b) - chauffeur(a)) || a.nom.localeCompare(b.nom)).map((p) => ({ v: p.nom, l: `${p.nom}${p.poste ? ` — ${p.poste}` : ""}`, g: chauffeur(p) ? "Chauffeurs et conducteurs" : "Autres personnes" })), [personnel]);
  const optSites = useMemo(() => tousLesSites().map((s) => ({ v: s })), []);
  const optEngins = useMemo(() => ENGINS.map((e) => ({ v: e.id, l: `${e.id}${e.marque ? ` — ${e.marque}` : ""}`, g: e.famille === "PORTE-CHAR" ? "Porte-chars" : e.compteur ? "Camions et engins" : "Attelages et remorques" })), []);
  const optRemorques = useMemo(() => ENGINS.filter((e) => !e.compteur || ["ATTELAGES", "PORTE-CHAR"].includes(e.famille)).map((e) => ({ v: e.id, l: `${e.id}${e.marque ? ` — ${e.marque}` : ""}`, g: e.compteur ? "Porte-chars" : "Attelages et remorques" })), []);
  const telDe = (nom) => personnel.find((p) => p.nom === nom)?.telephone || "";
  const agentsListe = [...agents, ...(agents.some((a) => a.uid === session?.uid) || !session?.uid ? [] : [{ uid: session.uid, nom: session.nom }])];
  const majV = (i, champs) => setF((x) => ({ ...x, vehicules: x.vehicules.map((v, k) => (k === i ? { ...v, ...champs } : v)) }));
  const majE = (i, j, champs) => majV(i, { etapes: f.vehicules[i].etapes.map((e, k) => (k === j ? { ...e, ...champs } : e)) });
  const majI = (i, j, k, champs) => majE(i, j, { items: f.vehicules[i].etapes[j].items.map((x, n) => (n === k ? { ...x, ...champs } : x)) });
  const mission = () => {
    const a = agentsListe.find((x) => x.uid === f.agent);
    return { ...f, agent: a ? { uid: a.uid, nom: a.nom } : null };
  };
  const enregistrer = async (lancer = false) => {
    const n = nettoyerMission(mission());
    const pts = lancer || enCours ? controlerMission(n) : [];
    setKo(pts);
    if (pts.length) return;
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerMissionSuivi", { id: f.id, mission: mission(), motif });
      if (lancer) await appeler("lancerMissionSuivi", { id: f.id });
      effacer();
      onToast(lancer ? `Mission ${r.ref} lancée` : r.inchange ? "Rien n'a changé" : `Mission ${r.ref} enregistrée`);
      onEnregistre(f.id);
    } catch (e) { setEnvoi(false); onToast(messageErreur(e), "err"); }
  };
  if (!ref) return <ChargementZone texte="Chargement des listes (clients, personnel)…" />;
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>{m ? "Mission" : "Suivi des convois"}</BoutonRetour>
      <EnTetePage Icone={ClipboardList} titre={m ? `Mission ${m.ref}` : "Nouvelle mission"} sousTitre={m ? STATUTS_MISSION[m.statut]?.libelle : "La référence est donnée à l'enregistrement ; le brouillon peut rester incomplet"} />
      <Bloc Icone={ClipboardList} titre="Mission" teinte="bleu">
        <Champ label="Client" requis><ChoixOuTexte value={f.client} onChange={(v) => setF((x) => ({ ...x, client: v }))} options={(ref.clients || []).map((c) => ({ v: c }))} label="Client" autre="Nouveau client (saisir)" /></Champ>
        <Champ label="Objet de la mission" requis><input value={f.objet} onChange={(e) => setF((x) => ({ ...x, objet: e.target.value }))} placeholder="Transfert de six engins de Korhogo vers Tongon et Niellé" className={classeChamp} /></Champ>
        <Champ label="Point de départ" requis><ChoixOuTexte value={f.depart} onChange={(v) => setF((x) => ({ ...x, depart: v }))} options={optSites} label="Point de départ" autre="Autre lieu (saisir)" /></Champ>
        <Champ label="Départ prévu (heure d'Abidjan)" requis><input type="datetime-local" value={f.departPrevu} onChange={(e) => setF((x) => ({ ...x, departPrevu: e.target.value }))} className={classeChamp} /></Champ>
        <Champ label="Chef de convoi" requis><ChoixOuTexte value={f.chefConvoi} onChange={(v) => setF((x) => ({ ...x, chefConvoi: v, telChef: x.telChef || telDe(v) }))} options={optPersonnes} label="Chef de convoi" autre="Autre personne (saisir)" /></Champ>
        <Champ label="Contact du chef de convoi"><input value={f.telChef} onChange={(e) => setF((x) => ({ ...x, telChef: e.target.value }))} inputMode="tel" className={classeChamp} /></Champ>
        <Champ label="Agent chargé du suivi" requis>
          <Select value={f.agent} onChange={(e) => setF((x) => ({ ...x, agent: e.target.value }))} aria-label="Agent chargé du suivi" className={classeChamp}>
            <option value="">— Choisir —</option>{agentsListe.map((a) => <option key={a.uid} value={a.uid}>{a.nom}</option>)}
          </Select>
        </Champ>
      </Bloc>
      {f.vehicules.map((v, i) => (
        <Bloc key={v.id} Icone={Truck} titre={`Véhicule ${i + 1}${v.plaque ? ` — ${v.plaque}` : ""}`} teinte="orange">
          <Champ label="Plaque du véhicule moteur" requis><ChoixOuTexte value={v.plaque} onChange={(x) => majV(i, { plaque: x })} options={optEngins} label="Véhicule moteur" autre="Hors registre (saisir la plaque)" /></Champ>
          <Champ label="Remorque ou porte-char attelé"><ChoixOuTexte value={v.remorque} onChange={(x) => majV(i, { remorque: x })} options={optRemorques} label="Remorque" autre="Hors registre (saisir)" /></Champ>
          <Champ label="Chauffeur" requis><ChoixOuTexte value={v.chauffeur} onChange={(x) => majV(i, { chauffeur: x, telChauffeur: v.telChauffeur || telDe(x) })} options={optPersonnes} label="Chauffeur" autre="Autre personne (saisir)" /></Champ>
          <Champ label="Contact du chauffeur"><input value={v.telChauffeur} onChange={(e) => majV(i, { telChauffeur: e.target.value })} inputMode="tel" className={classeChamp} /></Champ>
          <Champ label="Équipage"><ListeCoches options={optPersonnes.map((o) => ({ valeur: o.v, libelle: o.l }))} valeurs={v.equipage || []} onChange={(x) => majV(i, { equipage: x })} titre="Équipage" vide="Aucun équipier" className={classeChamp} /></Champ>
          <Champ label="Chargement"><input value={v.chargement} onChange={(e) => majV(i, { chargement: e.target.value })} placeholder="Ex. 2 engins sur porte-char" className={classeChamp} /></Champ>
          {v.etapes.map((e, j) => (
            <div key={e.id} className="rounded-2xl border-2 border-dashed border-slate-200 p-2.5 space-y-2">
              <div className="flex items-center gap-2"><Flag className="w-4 h-4 text-emerald-600" /><b className="text-sm flex-1">Étape {j + 1}</b>
                {v.etapes.length > 1 && <button onClick={() => majV(i, { etapes: v.etapes.filter((_, k) => k !== j) })} className="text-[11px] font-bold text-red-600">Retirer</button>}</div>
              <Champ label="Destination" requis><ChoixOuTexte value={e.destination} onChange={(x) => majE(i, j, { destination: x })} options={optSites} label="Destination" autre="Autre destination (saisir)" placeholder="Niellé, client…" /></Champ>
              <Champ label="Contact sur place"><input value={e.contact || ""} onChange={(x) => majE(i, j, { contact: x.target.value })} className={classeChamp} /></Champ>
              {e.items.map((it, k) => (
                <div key={it.id} className="grid grid-cols-6 gap-1.5 items-end">
                  <label className="col-span-6 sm:col-span-3 text-[11px] font-bold text-slate-600">Engin ou marchandise<input value={it.designation} onChange={(x) => majI(i, j, k, { designation: x.target.value })} className={classeChamp} /></label>
                  <label className="col-span-3 sm:col-span-1 text-[11px] font-bold text-slate-600">Référence<input value={it.reference} onChange={(x) => majI(i, j, k, { reference: x.target.value })} className={classeChamp} /></label>
                  <label className="col-span-2 sm:col-span-1 text-[11px] font-bold text-slate-600">Quantité<input type="number" min="0" inputMode="decimal" value={it.quantite} onChange={(x) => majI(i, j, k, { quantite: x.target.value })} className={classeChamp} /></label>
                  <button onClick={() => majE(i, j, { items: e.items.length > 1 ? e.items.filter((_, n) => n !== k) : e.items })} className="col-span-1 h-10 text-red-600 text-xs font-bold" aria-label="Retirer la ligne"><Trash2 className="w-4 h-4 mx-auto" /></button>
                </div>
              ))}
              <button onClick={() => majE(i, j, { items: [...e.items, nouvelItem()] })} className={CLAIR}><Plus className="w-3.5 h-3.5" />Ajouter un engin ou une marchandise</button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => majV(i, { etapes: [...v.etapes, nouvelleEtape()] })} className={CLAIR}><Flag className="w-3.5 h-3.5" />Ajouter une destination</button>
            {f.vehicules.length > 1 && <button onClick={() => setF((x) => ({ ...x, vehicules: x.vehicules.filter((_, k) => k !== i) }))} className={CLAIR}><Trash2 className="w-3.5 h-3.5" />Retirer ce véhicule</button>}
          </div>
        </Bloc>
      ))}
      <button onClick={() => setF((x) => ({ ...x, vehicules: [...x.vehicules, nouveauVehicule()] }))} className={`${CLAIR} w-full`}><Truck className="w-4 h-4" />Ajouter un véhicule</button>
      <p className="text-[11px] text-slate-500">Un véhicule qui livre deux sites s'ajoute une seule fois, puis reçoit deux destinations. Le chauffeur et la remorque restent ceux de la mission, même s'ils changent ensuite dans le parc.</p>
      {enCours && <Champ label="Motif du changement (obligatoire pour une plaque, une remorque, un chauffeur, une destination ou le client)"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
      {ko.length > 0 && <ListeKo ko={ko} />}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => enregistrer(false)} disabled={envoi} className={CLAIR}><Save className="w-4 h-4" />{enCours ? "Enregistrer les changements" : "Enregistrer en brouillon"}</button>
        {!enCours && <button onClick={() => enregistrer(true)} disabled={envoi} className={ORANGE}><Send className="w-4 h-4" />Enregistrer et lancer</button>}
      </div>
    </div>
  );
}

// ================================================================ Relève
function Releve({ d, maintenant, session, droits, onToast, onFait, onRetour }) {
  const c = useMemo(() => contenuReleve(d, maintenant), [d, maintenant]);
  const [entrant, setEntrant] = useState("");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [vue, setVue] = useState(null);
  const id = useMemo(() => nouvelId("r"), []);
  const transmettre = async () => {
    setEnvoi(true);
    try { await appeler("passerReleveSuivi", { id, entrant, note }); onToast("Relève transmise : l'agent entrant est prévenu"); onFait(); onRetour(); } catch (e) { setEnvoi(false); onToast(messageErreur(e), "err"); }
  };
  const contenu = vue?.contenu || c;
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={vue ? () => setVue(null) : onRetour}>{vue ? "Relève" : "Suivi des convois"}</BoutonRetour>
      <EnTetePage Icone={ArrowRightLeft} titre={vue ? `Relève du ${dateHeure(vue.at)}` : "Passer la relève"} sousTitre={vue ? `${vue.sortant?.nom} → ${vue.entrant?.nom}` : "Ce que l'agent entrant doit reprendre, plaque par plaque"} />
      <Bloc Icone={Truck} titre={`Véhicules encore suivis (${contenu.vehicules.length})`} teinte="orange">
        {!contenu.vehicules.length ? <Vide texte="Aucun véhicule en route ni en attente." /> : contenu.vehicules.map((v) => (
          <div key={`${v.mission}-${v.plaque}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
            <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-sm">{v.plaque}</b>{v.remorque && <span className="font-mono text-slate-500">+ {v.remorque}</span>}<span className="flex-1" /><Pastille couleur={STATUTS_VEHICULE[v.statut]?.couleur || "#64748B"}>{STATUTS_VEHICULE[v.statut]?.libelle || v.statut}</Pastille></div>
            <div className="text-slate-600">{v.ref} · destination {v.destination || "—"}{v.reste ? ` · reste ${v.reste} à décharger` : ""}</div>
            <div className="text-slate-700 mot-entier"><MapPin className="inline w-3 h-3" /> {v.lieu || "Aucune position"}{v.lieuAt ? ` · ${dateHeure(v.lieuAt)}` : ""}{v.source ? ` (Position déclarée · ${SOURCES[v.source]})` : ""}</div>
            {v.consigne && <div className="text-indigo-900 mot-entier">Consigne : {v.consigne}</div>}
            <div className={`mot-entier ${["risque", "danger"].includes(v.comportement?.appreciation) ? "text-red-800 font-bold" : "text-slate-600"}`}><Eye className="inline w-3 h-3" /> {v.comportement ? `Chauffeur ${v.comportement.conducteur} · ${dateHeure(v.comportement.at)} · ${v.comportement.resume}` : "Chauffeur pas encore observé"}</div>
            <div className="font-bold text-slate-800">Prochain point : {v.prochainPoint ? dateHeure(v.prochainPoint) : "—"}</div>
          </div>
        ))}
      </Bloc>
      <Bloc Icone={Bell} titre={`Alertes ouvertes (${contenu.alertes.length})`} teinte="rose">
        {!contenu.alertes.length ? <Vide texte="Aucune alerte ouverte." /> : contenu.alertes.map((a) => (
          <div key={a.id} className="rounded-xl border border-red-200 bg-white px-3 py-2 text-xs"><b className="font-mono">{a.plaque}</b> · <b className="text-red-800">{a.motif}</b> · responsable {a.responsable} · prochain point {dateHeure(a.echeance)}{a.consigne ? ` · consigne : ${a.consigne}` : ""}</div>
        ))}
      </Bloc>
      <Bloc Icone={ClipboardList} titre={`Actions à reprendre (${contenu.actions.length})`} teinte="violet">
        {!contenu.actions.length ? <Vide texte="Rien à reprendre." /> : contenu.actions.map((a, i) => <div key={i} className="text-xs text-slate-800 mot-entier">• {a}</div>)}
      </Bloc>
      {vue?.note && <Bloc Icone={PenLine} titre="Note de l'agent sortant" teinte="bleu"><p className="text-sm whitespace-pre-line">{vue.note}</p></Bloc>}
      {!vue && droits.saisie && (
        <Bloc Icone={Users} titre="Transmission" teinte="bleu">
          <Champ label="Agent sortant"><div className="text-sm font-bold">{session?.nom}</div></Champ>
          <Champ label="Agent entrant" requis>
            <Select value={entrant} onChange={(e) => setEntrant(e.target.value)} aria-label="Agent entrant" className={classeChamp}>
              <option value="">— Choisir —</option>{(d.agents || []).filter((a) => a.uid !== session?.uid).map((a) => <option key={a.uid} value={a.uid}>{a.nom}</option>)}
            </Select>
          </Champ>
          <Champ label="Note pour l'agent entrant"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={classeChamp} /></Champ>
          <button onClick={transmettre} disabled={envoi || !entrant} className={`${BLEU} w-full !py-3 !text-sm`}><ArrowRightLeft className="w-4 h-4" />{envoi ? "Envoi…" : "Transmettre la relève"}</button>
          <p className="text-[11px] text-slate-500">L'heure de transmission est enregistrée ; l'agent entrant est prévenu par la cloche.</p>
        </Bloc>
      )}
      {!vue && (d.releves || []).length > 0 && (
        <Bloc Icone={History} titre="Relèves précédentes" teinte="ardoise">
          {d.releves.map((r) => (
            <button key={r.id} onClick={() => setVue(r)} className="w-full text-left rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs flex items-center gap-2">
              <span className="flex-1">{dateHeure(r.at)} · <b>{r.sortant?.nom}</b> → <b>{r.entrant?.nom}</b> · {r.contenu?.vehicules?.length || 0} véhicule(s), {r.contenu?.alertes?.length || 0} alerte(s)</span><span className="font-black text-slate-400">›</span>
            </button>
          ))}
        </Bloc>
      )}
    </div>
  );
}

// ================================================================ Rapport de mission
function RapportMission({ m, d, maintenant, droits, session, onToast, recharger, onRetour }) {
  const r = useMemo(() => rapportMission(m, { evenements: d.evenements, alertes: d.alertes, releves: d.releves }, maintenant), [m, d, maintenant]);
  const [c, setC] = useState({ conclusion: m.rapport?.conclusion || "", observations: m.rapport?.observations || "", consignes: m.rapport?.consignes || "" });
  const [envoi, setEnvoi] = useState(false);
  const modifiable = droits.saisie && m.statut === "en_cours";
  const enregistrer = async () => {
    setEnvoi(true);
    try { await appeler("enregistrerRapportSuivi", { id: m.id, ...c }); onToast("Conclusion enregistrée"); await recharger(); } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const pdf = async () => {
    try { await exporterRapportMission({ ...r, conclusion: modifiable ? { ...r.conclusion, ...c } : r.conclusion }, { auteur: session?.nom }); } catch (e) { onToast(messageErreur(e), "err"); }
  };
  const cloturer = async () => {
    if (!(await confirmer("Clôturer la mission ? Le rapport final sera figé.", { titre: "Clôturer la mission", ok: "Clôturer" }))) return;
    setEnvoi(true);
    try { await appeler("cloturerMissionSuivi", { id: m.id }); onToast("Mission clôturée : rapport final"); await recharger(); } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const h = (ms) => (Number.isFinite(ms) ? dateHeure(ms) : "—");
  const id = r.identification;
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Mission</BoutonRetour>
      <EnTetePage Icone={FileText} titre={r.intermediaire ? "Rapport intermédiaire – mission ouverte" : "Rapport final de mission"} sousTitre={`${id.ref} · ${id.client}`}
        action={<button onClick={pdf} className={BLEU}><Download className="w-4 h-4" />Télécharger le PDF</button>} />
      {r.intermediaire && r.ouvertes.length > 0 && (
        <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-900 space-y-0.5">
          <b>Livraisons encore à effectuer ou à confirmer :</b>
          {r.ouvertes.map((o) => <div key={`${o.vehicule}-${o.etape}`} className="mot-entier">• <b className="font-mono">{o.plaque}</b> — {o.destination} : {LIBELLES_ETAPE[o.statut]}{o.reste ? ` (reste ${o.reste})` : ""}</div>)}
        </div>
      )}
      <Bloc Icone={ClipboardList} titre="1. Identification de la mission" teinte="bleu">
        {[["Référence", id.ref], ["Client", id.client], ["Objet", id.objet], ["Départ prévu", h(id.departPrevu)], ["Premier fait", h(id.debut)], [r.intermediaire ? "Dernière mise à jour" : "Clôture", h(id.fin)],
          ["Itinéraire", id.itineraire], ["Chef de convoi", id.chefConvoi || "—"], ["Agent rédacteur", id.redacteur || "—"]].map(([k, v]) => (
          <div key={k} className="flex gap-2 text-sm"><span className="w-32 shrink-0 text-slate-500 font-bold text-xs pt-0.5">{k}</span><span className="flex-1 min-w-0 mot-entier">{v}</span></div>
        ))}
      </Bloc>
      <Bloc Icone={Flag} titre="2. Bilan par destination" teinte="vert">
        {r.bilan.map((b) => (
          <div key={b.destination} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm space-y-0.5">
            <b>{b.destination}</b> · {b.arrives} / {b.vehicules} véhicule(s) arrivé(s)
            <div className="text-xs text-emerald-800">Livré : {b.livre}</div>
            <div className="text-xs text-orange-800">Encore attendu : {b.attendu}</div>
            <div className="text-[11px] text-slate-500">{b.plaques.map((p) => `${p.plaque} (${LIBELLES_ETAPE[p.statut]})`).join(" · ")}</div>
          </div>
        ))}
      </Bloc>
      <Bloc Icone={Truck} titre="3. Détail par immatriculation" teinte="orange">
        {r.detail.map((v) => (
          <div key={v.plaque} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
            <div className="text-sm"><b className="font-mono">{v.plaque}</b>{v.remorque ? <span className="font-mono text-slate-500"> + {v.remorque}</span> : null} · {STATUTS_VEHICULE[v.statut]?.libelle}</div>
            <div>Chauffeur : {v.chauffeur || "—"}{v.equipage?.length ? ` · équipage : ${v.equipage.join(", ")}` : ""}</div>
            {v.chargement && <div>Chargement : {v.chargement}</div>}
            {v.etapes.map((e, i) => (
              <div key={i} className="rounded-lg bg-slate-50 px-2 py-1.5">
                <b>{e.destination}</b> — {LIBELLES_ETAPE[e.statut]}{e.annulee ? ` (motif : ${e.annulee})` : ""}
                <div className="grid grid-cols-2 gap-x-2 text-[11px] text-slate-600 mt-0.5">
                  <span>Départ : {h(e.depart)}</span><span>Entrée sur site : {h(e.entree)}</span>
                  <span>Fin de déchargement : {h(e.finDechargement)}</span><span>Réception : {h(e.reception)}</span>
                  <span className="col-span-2">Réceptionnaire : {e.receptionnaire || "—"}{e.bon ? ` · bon ${e.bon}` : ""}</span>
                  <span className="col-span-2">Livré : {e.livre}{e.reste ? ` · reste : ${e.reste}` : ""}</span>
                </div>
              </div>
            ))}
            {v.corrections.map((c2, i) => <div key={i} className="text-[10.5px] text-slate-500">Correction {h(c2.at)} par {c2.par?.nom} : {c2.champ} « {c2.avant} » → « {c2.apres} » — {c2.motif}</div>)}
          </div>
        ))}
      </Bloc>
      <Bloc Icone={AlertTriangle} titre="4. Incidents, alertes et suites données" teinte="rose">
        {!r.incidents.length ? <Vide texte="Aucun incident." /> : r.incidents.map((x, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
            <div><b>{h(x.at)}</b> · <b className="font-mono">{x.plaque}</b> · <b>{x.titre}</b> · <span className={x.statut === "Ouverte" ? "text-red-700 font-black" : "text-emerald-700 font-bold"}>{x.statut}</span></div>
            {x.faits && <div className="mot-entier">{x.faits}</div>}
            <div className="text-slate-600">Prévenu : {x.prevenu || "—"}{x.transmisLe ? ` (${h(x.transmisLe)})` : ""}{x.responsable ? ` · responsable : ${x.responsable}` : ""}</div>
            {x.decisions.map((t2, k) => <div key={k} className="text-slate-600 mot-entier">↳ {t2}</div>)}
            {x.resolution && <div className="text-emerald-800 mot-entier">Résolution : {x.resolution}</div>}
          </div>
        ))}
      </Bloc>
      <Bloc Icone={Eye} titre="Comportement des chauffeurs (caméras intérieures)" teinte="ambre">
        {!r.comportement.length ? <Vide texte="Aucune observation du chauffeur pour cette mission." /> : r.comportement.map((b) => (
          <div key={b.conducteur} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
            <div className="flex flex-wrap items-center gap-2"><b className="text-sm">{b.conducteur}</b><Pastille couleur={APPRECIATIONS[b.pire].couleur}>{APPRECIATIONS[b.pire].court}</Pastille><span className="text-slate-500">{b.plaques.join(", ")}</span></div>
            <div className="text-slate-600">{b.total} observation(s) : {b.bon} bon, {b.ameliorer} à améliorer, {b.risque} à risque, {b.danger} danger immédiat</div>
            {Object.keys(b.risques).length > 0 && <div className="text-red-800 mot-entier">Comportements relevés : {Object.entries(b.risques).map(([k, n]) => `${k} (×${n})`).join(" · ")}</div>}
            {Object.keys(b.epi).length > 0 && <div className="text-orange-800 mot-entier">ÉPI non portés : {Object.entries(b.epi).map(([k, n]) => `${k} (×${n})`).join(" · ")}</div>}
            {b.observations.filter((o) => o.appreciation !== "bon").map((o) => <div key={o.id} className="text-slate-600 mot-entier">↳ {h(o.at)} · {o.resume}{o.mesures?.length ? ` · mesure : ${o.mesures.join(", ")}` : ""}</div>)}
          </div>
        ))}
      </Bloc>
      <Bloc Icone={PenLine} titre="5. Conclusion et relève" teinte="violet">
        {[["conclusion", "Conclusion de mission"], ["observations", "Observations"], ["consignes", "Consignes éventuelles"]].map(([k, l]) => (
          <Champ key={k} label={l}>{modifiable ? <textarea value={c[k]} onChange={(e) => setC((x) => ({ ...x, [k]: e.target.value }))} rows={3} className={classeChamp} />
            : <p className="text-sm whitespace-pre-line">{r.conclusion?.[k] || "—"}</p>}</Champ>
        ))}
        {modifiable && <button onClick={enregistrer} disabled={envoi} className={BLEU}><Save className="w-4 h-4" />Enregistrer la conclusion</button>}
        <div className="text-xs text-slate-600">Dernière mise à jour : {h(r.derniereMaj)}{r.derniereReleve ? ` · dernière relève ${h(r.derniereReleve.at)} : ${r.derniereReleve.sortant?.nom} → ${r.derniereReleve.entrant?.nom}` : ""}</div>
        {r.suivis.map((s) => (
          <div key={s.plaque} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"><b className="font-mono">{s.plaque}</b> · {s.statut} · {s.derniere} · prochain point : <b>{h(s.prochainPoint)}</b></div>
        ))}
      </Bloc>
      {droits.saisie && m.statut === "en_cours" && (
        r.cloturable
          ? <button onClick={cloturer} disabled={envoi} className={`${VERT} w-full !py-3 !text-sm`}><Check className="w-4 h-4" />Clôturer la mission (rapport final)</button>
          : <p className="text-xs text-slate-500 text-center">La clôture sera possible quand chaque étape sera réceptionnée, ou annulée avec un motif par le coordinateur.</p>
      )}
      <p className="text-[11px] text-slate-400 text-center flex items-center justify-center gap-1"><User className="w-3 h-3" />Rapport généré à partir des saisies du suivi ; seuls la conclusion, les observations et les consignes se rédigent ici.</p>
    </div>
  );
}
