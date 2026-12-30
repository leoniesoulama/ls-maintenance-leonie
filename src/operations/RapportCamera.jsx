// =============================================================
// Rapport caméras (v620, 30/12/2026) : module épuré des agents de suivi des convois (M. Mpayoulou et son collègue).
// Une ligne par camion du jour avec son chauffeur ; quatre cases : fatigue, ÉPI, comportement, suivi (100 % ou panne).
// Toucher la ligne = faire le rapport du chauffeur. Logique : functions/shared/suivi-convois/rapport-camera.js.
// =============================================================
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Video, ChevronLeft, ChevronRight, Check, X, Minus, Moon, ShieldCheck, Smile, Radar, AlertTriangle, Plus, Truck, MapPin, Loader2, Repeat, UserRound } from "lucide-react";
import {
  FATIGUES, APPRECIATIONS, EPI_CHAUFFEUR, ETATS_EPI, MESURES_COMPORTEMENT, COMPORTEMENTS_CAMERA, nettoyerObservationCamera,
  controlerObservationCamera, appreciationMinimaleCamera, casesObservation, chiffresCamera, lignesExportCamera, resumeObservation,
  modificationConstatee, texteModification,
} from "../../functions/shared/suivi-convois/rapport-camera.js";
import { indexSuiviCamions, estProblemeSuivi, libelleSuivi } from "../../functions/shared/operations/suivi-camions.js";
import { cleConducteur } from "../../functions/shared/suivi-convois/index.js";
import { cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";
import { appeler, messageErreur } from "../session";
import { Fenetre } from "../caisse/ui";
import { EnTeteModule, EnTetePage, ChargementZone } from "../habillage";
import { Tuile, Recherche } from "../hse/habillageHse";
import Select from "../Select";
import BoutonsExport from "../ExportRapport";
import { ENGINS } from "../data/parc";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { FenetreSuivi } from "./ListeSiteOps";
import { demanderTexte } from "../Dialogues";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const jj = (d) => String(d || "").split("-").reverse().join("/");
const heure = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16) : "");
const identifiant = () => `cam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default function RapportCameraApp({ session, onMenu, onToast }) {
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <EnTeteModule module="Rapport caméras" cle="suivi_camera" session={session} onMenu={onMenu} recherche={false} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        <EnTetePage Icone={Video} titre="Rapport des convois" sousTitre="Quel chauffeur avec quel camion : fatigue, ÉPI et comportement vus aux caméras" />
        <RapportCamera onToast={onToast} />
      </main>
    </div>
  );
}

export function RapportCamera({ onToast }) {
  const [date, setDate] = useState(aujourdhui());
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("");
  const [donnees, setDonnees] = useState(null);
  const [suivi, setSuivi] = useState({ index: new Map(), peut: false });
  const [ouvert, setOuvert] = useState(null);
  const [suiviOuvert, setSuiviOuvert] = useState(null);
  const [autre, setAutre] = useState(false);

  const lire = useCallback(() => {
    appeler("camionsSuiviCamera", { date }).then(setDonnees).catch((e) => setDonnees({ erreur: messageErreur(e) }));
    appeler("confirmationsSuiviCamions", { date }).then((x) => setSuivi({ index: indexSuiviCamions(x.confirmations || []), peut: !!x.peut })).catch(() => {});
  }, [date]);
  useEffect(() => { setDonnees(null); lire(); const t = setInterval(lire, 120000); return () => clearInterval(t); }, [lire]);

  const camions = donnees?.camions || [];
  const observations = donnees?.observations || [];
  const sites = useMemo(() => [...new Set(camions.map((c) => c.site).filter(Boolean))].sort(), [camions]);
  const siteVu = site && sites.includes(site) ? site : "";
  const duSite = camions.filter((c) => !siteVu || c.site === siteVu);
  const obsSite = observations.filter((o) => !siteVu || o.site === siteVu);
  const ch = chiffresCamera(duSite, obsSite);
  const visibles = duSite.filter((c) => {
    if (q && !correspondRecherche(`${c.immat} ${c.chauffeurs.join(" ")} ${c.site}`, q)) return false;
    const k = casesObservation(c.derniere);
    if (filtre === "aobserver") return !c.nombre;
    if (filtre === "fatigue") return FATIGUES[k?.fatigue]?.rang >= 2;
    if (filtre === "risque") return ["risque", "danger"].includes(k?.comportement);
    return true;
  });
  const parSite = useMemo(() => {
    const m = new Map();
    for (const c of visibles) { const s = c.site || "Site non indiqué"; if (!m.has(s)) m.set(s, []); m.get(s).push(c); }
    return [...m.entries()];
  }, [visibles]);
  const peut = !!donnees?.peutSaisir && date === aujourdhui();

  const annuler = async (o) => {
    const motif = await demanderTexte("Pourquoi annuler cette observation ?", { titre: "Annuler l'observation", ok: "Annuler l'observation", min: 4 });
    if (!motif) return;
    try { await appeler("annulerObservationCamera", { id: o.id, motif }); onToast("Observation annulée."); lire(); } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#0B1E45] text-white px-3 py-2.5 flex items-center gap-2">
        <button type="button" onClick={() => setDate(decaler(date, -1))} aria-label="Jour précédent" className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center"><ChevronLeft className="w-5 h-5" /></button>
        <div className="flex-1 min-w-0 text-center">
          <span className="block text-[11px] opacity-70">Jour affiché</span>
          <input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-transparent text-white font-black text-[15px] text-center" />
        </div>
        <button type="button" disabled={date >= aujourdhui()} onClick={() => setDate(decaler(date, 1))} aria-label="Jour suivant" className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
        {date !== aujourdhui() && <button type="button" onClick={() => setDate(aujourdhui())} className="px-2.5 py-1.5 rounded-full bg-white text-[#0B1E45] text-[11px] font-black">Aujourd'hui</button>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value={siteVu} onChange={(e) => { setSite(e.target.value); if (e.target.value) retenirSite(e.target.value); }} icone={MapPin} aria-label="Site" className="w-full">
          <option value="">Tous les sites</option>
          {sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Recherche value={q} onChange={setQ} placeholder="Camion ou chauffeur…" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile valeur={ch.camions} libelle="Camions du jour" Icone={Truck} onClick={() => setFiltre("")} actif={!filtre} />
        <Tuile valeur={ch.aObserver} libelle="À observer" Icone={Video} onClick={() => setFiltre(filtre === "aobserver" ? "" : "aobserver")} actif={filtre === "aobserver"} />
        <Tuile valeur={ch.fatigues} libelle="Chauffeurs fatigués" Icone={Moon} onClick={() => setFiltre(filtre === "fatigue" ? "" : "fatigue")} actif={filtre === "fatigue"} alerte={ch.fatigues > 0} />
        <Tuile valeur={ch.risques} libelle="Comportements à risque" Icone={AlertTriangle} onClick={() => setFiltre(filtre === "risque" ? "" : "risque")} actif={filtre === "risque"} alerte={ch.risques > 0} />
      </div>

      {!donnees ? <ChargementZone texte="Camions du jour…" /> : donnees.erreur ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{donnees.erreur}</p>
      ) : !visibles.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500">
          <Truck className="w-8 h-8 mx-auto mb-1 text-slate-300" />
          {camions.length ? "Aucun camion avec ce filtre." : "Aucun camion pointé ni parti en convoi ce jour-là pour l'instant."}
        </div>
      ) : parSite.map(([s, liste]) => (
        <div key={s} className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center gap-2 px-3.5 py-2.5 bg-sky-50 text-sky-900">
            <MapPin className="w-4 h-4 shrink-0" />
            <span className="text-[15px] font-black mot-entier">{s}</span>
            <span className="px-2 py-0.5 rounded-full bg-white text-[12px] font-black font-chiffres">{liste.length}</span>
            <span className="flex-1" />
            {["Fatigue", "ÉPI", "Conduite", "Convoi"].map((t) => <span key={t} className="w-10 text-center text-[10px] font-black text-slate-600">{t}</span>)}
          </div>
          {liste.map((c) => {
            const k = casesObservation(c.derniere);
            const conf = suivi.index.get(cleMateriel(c.immat));
            return (
              <div key={c.cle} className="flex items-center gap-2.5 px-3 py-2 border-t border-slate-100">
                <Photos chauffeurs={c.chauffeurs} photos={c.photos} />
                <button type="button" onClick={() => peut ? setOuvert(c) : onToast(date !== aujourdhui() ? "Les rapports se font le jour même." : "Réservé aux agents de suivi des convois.", "info")}
                  className="flex-1 min-w-0 text-left">
                  <span className="block font-mono text-[14px] font-black text-[#0B1E45]">{c.immat}</span>
                  <span className="block text-[13px] font-bold text-slate-700 mot-entier">{c.chauffeurs.join(", ") || "Chauffeur non indiqué"}</span>
                  <span className="block text-[11px] text-slate-500 mot-entier">
                    {c.trajet || c.sources[0] || ""}{c.services.includes("nuit") ? " · Nuit" : ""}
                    {c.nombre ? ` · ${c.nombre} rapport${c.nombre > 1 ? "s" : ""}, dernier à ${heure(c.derniere?.at)}` : " · Pas encore observé"}
                  </span>
                </button>
                <CaseFatigue k={k} />
                <CaseEpi k={k} />
                <CaseConduite k={k} />
                <CaseSuivi conf={conf} onClick={suivi.peut && date === aujourdhui() ? () => setSuiviOuvert({ camion: c.immat, site: c.site, nom: c.chauffeurs[0] || "", service: c.services.includes("jour") || !c.services.length ? "jour" : "nuit" }) : undefined} />
              </div>
            );
          })}
        </div>
      ))}

      {peut && (
        <button type="button" onClick={() => setAutre(true)} className="w-full rounded-2xl border-2 border-dashed border-sky-300 bg-white px-4 py-3 text-sm font-black text-sky-800 flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" />Un camion qui n'est pas dans la liste
        </button>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="w-10 h-10 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center"><Video className="w-5 h-5" /></span>
          <span className="flex-1 text-[15px] font-black text-[#0B1E45]">Rapport du jour{siteVu ? ` — ${siteVu}` : ""}</span>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[12px] font-black font-chiffres">{obsSite.filter((o) => !o.annule).length}</span>
        </div>
        {!obsSite.length ? <p className="text-sm text-slate-500">Aucun rapport ce jour-là.</p> : obsSite.map((o) => {
          const c = o.comportement || {};
          return (
            <div key={o.id} className={`rounded-xl border px-3 py-2 ${o.annule ? "border-slate-200 bg-slate-50 opacity-60" : "border-slate-200"}`} style={o.annule ? undefined : { borderLeft: `4px solid ${APPRECIATIONS[c.appreciation]?.couleur || "#94a3b8"}` }}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-chiffres text-[12px] font-black text-slate-500">{heure(o.at)}</span>
                <span className="font-mono text-[13px] font-black text-[#0B1E45]">{o.plaque}</span>
                <span className="text-[13px] font-bold text-slate-700 mot-entier">{c.conducteur}</span>
                {o.modification && <span className="text-[11px] font-black text-orange-700">Changement constaté</span>}
                {o.annule && <span className="text-[11px] font-black text-slate-500">Annulée : {o.annulation?.motif}</span>}
              </div>
              <p className="text-[12.5px] text-slate-700">{resumeObservation(o)}</p>
              {o.modification && <p className="text-[11.5px] font-bold text-orange-800">🔁 {texteModification(o.modification)}</p>}
              {(c.mesures || []).length > 0 && <p className="text-[11.5px] text-slate-500">Mesure : {c.mesures.join(", ")}</p>}
              {o.note && <p className="text-[11.5px] text-slate-500 italic">{o.note}</p>}
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="flex-1">Par {o.par?.nom || "—"}</span>
                {!o.annule && (o.par?.uid === donnees?.moi || donnees?.peutAnnulerTout) && <button type="button" onClick={() => annuler(o)} className="font-bold text-red-600 hover:underline">Annuler</button>}
              </div>
            </div>
          );
        })}
        {(duSite.length > 0 || obsSite.some((o) => !o.annule)) && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 space-y-2">
            <p className="text-[12.5px] font-bold text-emerald-900">Envoyez le rapport du jour d'ici, sur le groupe WhatsApp de LS. Ne tapez plus de message à la main.</p>
            <BoutonsExport nom={`Rapport-cameras-${date}${siteVu ? `-${siteVu}` : ""}`} lignes={() => lignesExportCamera(obsSite, { date, site: siteVu, camions: duSite, confirmations: suivi.index })} rubrique="SUIVI DES CONVOIS" onToast={onToast} />
          </div>
        )}
      </div>

      {ouvert && <FenetreObservation camion={ouvert} camions={camions} chauffeursJour={donnees?.chauffeurs || []} personnel={donnees?.personnel || []}
        onClose={() => setOuvert(null)} onFait={(m) => { setOuvert(null); onToast(m); lire(); }} onToast={onToast} />}
      {autre && <FenetreAutreCamion sites={sites} siteDefaut={siteVu} camions={camions} onClose={() => setAutre(false)} onChoisi={(c) => { setAutre(false); setOuvert(c); }} />}
      {suiviOuvert && <FenetreSuivi ligne={suiviOuvert} date={date} conf={suivi.index.get(cleMateriel(suiviOuvert.camion))} onClose={() => setSuiviOuvert(null)}
        onFait={(m) => { setSuiviOuvert(null); lire(); onToast(m); }} onToast={onToast} />}
    </div>
  );
}

// ---------------------------------------------------------------- Photos des chauffeurs (v624)
const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("");
export function Visage({ nom, photo, taille = 40, onClick }) {
  const st = { width: taille, height: taille };
  const contenu = photo
    ? <img src={photo} alt={nom} loading="lazy" className="w-full h-full object-cover" />
    : <span className="w-full h-full flex items-center justify-center bg-slate-200 text-slate-600 font-black" style={{ fontSize: taille * 0.34 }}>{initiales(nom)}</span>;
  return onClick
    ? <button type="button" onClick={onClick} aria-label={`Photo de ${nom}`} className="shrink-0 rounded-full overflow-hidden ring-2 ring-white shadow" style={st}>{contenu}</button>
    : <span className="shrink-0 rounded-full overflow-hidden ring-2 ring-white shadow block" style={st}>{contenu}</span>;
}
function Photos({ chauffeurs = [], photos = {} }) {
  const [grande, setGrande] = useState(null);
  if (!chauffeurs.length) return <Visage nom="?" taille={40} />;
  return (
    <span className="flex -space-x-3 shrink-0">
      {chauffeurs.slice(0, 2).map((n) => <Visage key={n} nom={n} photo={photos?.[n]} taille={40} onClick={photos?.[n] ? () => setGrande(n) : undefined} />)}
      {grande && (
        <Fenetre titre={grande} Icone={UserRound} onClose={() => setGrande(null)}>
          <img src={photos[grande]} alt={grande} className="w-full rounded-2xl" />
          <p className="mt-2 text-[12px] text-slate-500">Photo de son pointage d'aujourd'hui.</p>
        </Fenetre>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- Cases d'une ligne
const Case = ({ couleur, children, titre }) => (
  <span title={titre} className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-white" style={{ background: couleur || "#e2e8f0" }}>{children}</span>
);
function CaseFatigue({ k }) {
  const f = FATIGUES[k?.fatigue];
  return f ? <Case couleur={f.couleur} titre={f.libelle}><Moon className="w-5 h-5" /></Case> : <Case titre="Pas encore observé"><Minus className="w-4 h-4 text-slate-400" /></Case>;
}
function CaseEpi({ k }) {
  if (!k) return <Case titre="Pas encore observé"><Minus className="w-4 h-4 text-slate-400" /></Case>;
  if (k.epi === "non") return <Case couleur="#DC2626" titre={`Manque : ${k.epiManquants.join(", ")}`}><X className="w-5 h-5" strokeWidth={3} /></Case>;
  if (k.epi === "oui") return <Case couleur="#059669" titre="ÉPI portés"><Check className="w-5 h-5" strokeWidth={3} /></Case>;
  return <Case couleur="#94a3b8" titre="Pas visible"><ShieldCheck className="w-5 h-5" /></Case>;
}
function CaseConduite({ k }) {
  const a = APPRECIATIONS[k?.comportement];
  return a ? <Case couleur={a.couleur} titre={a.libelle}><Smile className="w-5 h-5" /></Case> : <Case titre="Pas encore observé"><Minus className="w-4 h-4 text-slate-400" /></Case>;
}
function CaseSuivi({ conf, onClick }) {
  const pb = estProblemeSuivi(conf);
  const contenu = !conf ? <Radar className="w-4 h-4 text-slate-400" /> : pb ? <AlertTriangle className="w-5 h-5" /> : <Check className="w-5 h-5" strokeWidth={3} />;
  const couleur = !conf ? "" : pb ? "#DC2626" : "#059669";
  const titre = !conf ? "Convoi à confirmer" : libelleSuivi(conf);
  return onClick ? <button type="button" onClick={onClick} aria-label={titre} className="shrink-0"><Case couleur={couleur} titre={titre}>{contenu}</Case></button> : <Case couleur={couleur} titre={titre}>{contenu}</Case>;
}

// ---------------------------------------------------------------- Rapport d'un chauffeur
function Titre({ n, children, sous }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-6 h-6 shrink-0 rounded-full bg-[#0B1E45] text-white text-[12px] font-black flex items-center justify-center">{n}</span>
      <span><span className="block text-[14px] font-black text-[#0B1E45]">{children}</span>{sous && <span className="block text-[11.5px] text-slate-500">{sous}</span>}</span>
    </div>
  );
}

function FenetreObservation({ camion: depart, camions = [], chauffeursJour = [], personnel = [], onClose, onFait, onToast }) {
  // v624 : l'agent constate. Il peut changer le chauffeur sur le camion, ou le camion avec le chauffeur.
  const [immat, setImmat] = useState(depart.immat);
  const [changerCamion, setChangerCamion] = useState(false);
  const [autreChauffeur, setAutreChauffeur] = useState(false);
  const ligne = camions.find((c) => cleMateriel(c.immat) === cleMateriel(immat));
  const camion = ligne || { ...depart, immat, chauffeurs: cleMateriel(immat) === cleMateriel(depart.immat) ? depart.chauffeurs : [], photos: cleMateriel(immat) === cleMateriel(depart.immat) ? depart.photos : {} };
  const [chauffeur, setChauffeur] = useState(depart.chauffeurs[0] || "");
  const [fatigue, setFatigue] = useState("");
  const [epi, setEpi] = useState({});
  const [appreciation, setAppreciation] = useState("");
  const [risques, setRisques] = useState([]);
  const [autre, setAutre] = useState("");
  const [mesures, setMesures] = useState([]);
  const [note, setNote] = useState("");
  const [plus, setPlus] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [id] = useState(identifiant);

  const prevuImmat = depart.chauffeurs?.length || depart.sources?.length ? depart.immat : "";
  const brut = { immat: camion.immat, chauffeur, site: camion.site || depart.site, service: camion.services?.includes("nuit") ? "nuit" : "jour", convoi: camion.convoi, fatigue, comportement: { appreciation, epi, risques, autre, mesures }, note, prevuImmat };
  const modif = modificationConstatee({ prevuImmat, immat: camion.immat, chauffeur, camions });
  const photoDe = (n) => camion.photos?.[n] || chauffeursJour.find((x) => cleConducteur(x.nom) === cleConducteur(n))?.photo || "";
  const infoDe = (n) => chauffeursJour.find((x) => cleConducteur(x.nom) === cleConducteur(n));
  const o = nettoyerObservationCamera(brut);
  const min = appreciationMinimaleCamera({ epi, risques }, fatigue);
  const ko = controlerObservationCamera(o);
  // L'appréciation suit ce qui est coché : jamais meilleure que le minimum
  useEffect(() => { if (appreciation && APPRECIATIONS[appreciation].rang < APPRECIATIONS[min].rang) setAppreciation(min); }, [min, appreciation]);
  const basculer = (liste, set, v) => set(liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);
  const besoinMesure = (appreciation && appreciation !== "bon") || fatigue === "somnolent";

  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerObservationCamera", { id, observation: brut });
      const qui = r.prevenus ? ` ${r.prevenus > 1 ? "Les personnes concernées sont prévenues" : "La personne concernée est prévenue"}.` : "";
      onFait(`Rapport enregistré.${r.modification ? " Changement constaté : les Opérations et la Direction sont prévenues ; le service financier, la RH et le superviseur qui a déclaré la conduite reçoivent une alerte urgente pour la ration." : ""}${qui}`);
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };

  return (
    <Fenetre titre={`Rapport : ${camion.immat}`} sous={[camion.site, camion.trajet].filter(Boolean).join(" · ")} Icone={Video} onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-2">
          <Titre n="1" sous="Ce que vous voyez à la caméra : vérifiez la photo">Camion et chauffeur au volant</Titre>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#0B1E45] shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-mono text-[15px] font-black text-[#0B1E45]">{camion.immat}</span>
              {camion.site && <span className="block text-[11.5px] text-slate-500">{camion.site}</span>}
            </span>
            <button type="button" onClick={() => setChangerCamion(!changerCamion)} className="px-3 py-1.5 rounded-full bg-white border border-slate-300 text-[12px] font-black text-[#0B1E45] flex items-center gap-1"><Repeat className="w-3.5 h-3.5" />Changer de camion</button>
          </div>
          {changerCamion && (
            <Select value={immat} onChange={(e) => { if (e.target.value) { setImmat(e.target.value); setChangerCamion(false); } }} recherche aria-label="Camion constaté" className="w-full">
              <option value="">Choisir le camion que vous voyez…</option>
              <optgroup label="Camions du jour">
                {camions.map((c) => <option key={c.cle} value={c.immat}>{c.immat} — {c.chauffeurs.join(", ") || "sans chauffeur"}</option>)}
              </optgroup>
              <optgroup label="Tous les camions et engins">
                {ENGINS.filter((e) => !camions.some((c) => cleMateriel(c.immat) === cleMateriel(e.id))).map((e) => <option key={e.id} value={e.id}>{e.id}{e.marque ? ` — ${e.marque}` : ""}</option>)}
              </optgroup>
            </Select>
          )}

          <span className="block text-[12px] font-black text-slate-600">{camion.chauffeurs.length ? "Pointé sur ce camion : touchez le bon chauffeur" : "Personne n'est pointé sur ce camion : choisissez le chauffeur"}</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[...new Set([...camion.chauffeurs, ...(chauffeur && !camion.chauffeurs.some((n) => cleConducteur(n) === cleConducteur(chauffeur)) ? [chauffeur] : [])])].map((n) => {
              const actif = cleConducteur(n) === cleConducteur(chauffeur);
              const info = infoDe(n);
              return (
                <button key={n} type="button" onClick={() => setChauffeur(n)}
                  className={`rounded-2xl border-2 px-2.5 py-2 flex items-center gap-2.5 text-left ${actif ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                  <Visage nom={n} photo={photoDe(n)} taille={64} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-black text-[#0B1E45] mot-entier">{n}</span>
                    <span className="block text-[11px] text-slate-500">{photoDe(n) ? "Photo de son pointage du jour" : "Pas de photo aujourd'hui"}</span>
                    {info?.vehicule && cleMateriel(info.vehicule) !== cleMateriel(camion.immat) && <span className="block text-[11px] font-bold text-orange-700">Pointé sur {info.vehicule}</span>}
                  </span>
                  {actif && <Check className="w-5 h-5 text-emerald-600 shrink-0" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
          {!autreChauffeur ? (
            <button type="button" onClick={() => setAutreChauffeur(true)} className="text-[12.5px] font-bold text-sky-700 hover:underline flex items-center gap-1"><Repeat className="w-3.5 h-3.5" />Ce n'est pas lui : choisir un autre chauffeur</button>
          ) : (
            <Select value="" onChange={(e) => { if (e.target.value) { setChauffeur(e.target.value); setAutreChauffeur(false); } }} recherche aria-label="Chauffeur constaté" className="w-full">
              <option value="">Choisir le chauffeur que vous voyez…</option>
              <optgroup label="Pointés aujourd'hui (avec photo)">
                {chauffeursJour.map((x) => <option key={x.cle} value={x.nom}>{x.nom}{x.vehicule ? ` — ${x.vehicule}` : ""}{x.site ? ` · ${x.site}` : ""}</option>)}
              </optgroup>
              <optgroup label="Autres chauffeurs (pas pointés)">
                {personnel.filter((p) => !chauffeursJour.some((x) => cleConducteur(x.nom) === cleConducteur(p.nom))).map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
              </optgroup>
            </Select>
          )}
          {modif && (
            <p className="rounded-xl bg-orange-50 border border-orange-300 px-3 py-2 text-[12.5px] font-bold text-orange-900">
              Changement constaté : {texteModification(modif)}. À l'enregistrement : les Opérations et la Direction sont prévenues, et une alerte urgente part au service financier (ration du jour), à la RH et au superviseur qui a déclaré ce chauffeur en conduite. Vérifiez bien les photos avant d'enregistrer.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Titre n="2" sous="Le plus important : regardez ses yeux et sa tête">Fatigue</Titre>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(FATIGUES).map(([k, f]) => (
              <button key={k} type="button" onClick={() => setFatigue(k)} className={`rounded-2xl border-2 px-2 py-3 text-center ${fatigue === k ? "text-white" : "bg-white border-slate-200 text-slate-800"}`}
                style={fatigue === k ? { background: f.couleur, borderColor: f.couleur } : undefined}>
                <Moon className="w-6 h-6 mx-auto mb-0.5" style={fatigue === k ? undefined : { color: f.couleur }} />
                <span className="block text-[13px] font-black">{f.libelle}</span>
                <span className="block text-[11px] opacity-80">{f.aide}</span>
              </button>
            ))}
          </div>
          {fatigue === "somnolent" && <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] font-bold text-red-800">Faites arrêter le camion tout de suite. La Direction, les Opérations et le HSE seront prévenus.</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex-1"><Titre n="3">ÉPI</Titre></span>
            <button type="button" onClick={() => setEpi(Object.fromEntries(EPI_CHAUFFEUR.map((x) => [x.cle, "oui"])))} className="px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-[12px] font-black">Tout est porté</button>
          </div>
          {EPI_CHAUFFEUR.map((x) => (
            <div key={x.cle} className="flex flex-wrap items-center gap-1.5">
              <span className="flex-1 min-w-[140px] text-[13px] font-bold text-slate-700">{x.libelle}</span>
              {Object.entries(ETATS_EPI).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setEpi({ ...epi, [x.cle]: k })}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-bold border ${epi[x.cle] === k ? (k === "oui" ? "bg-emerald-600 border-emerald-600 text-white" : k === "non" ? "bg-red-600 border-red-600 text-white" : "bg-slate-500 border-slate-500 text-white") : "bg-white border-slate-300 text-slate-700"}`}>{l}</button>
              ))}
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <Titre n="4">Comportement au volant</Titre>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(APPRECIATIONS).map(([k, a]) => {
              const interdit = a.rang < APPRECIATIONS[min].rang;
              return (
                <button key={k} type="button" disabled={interdit} onClick={() => { setAppreciation(k); if (k !== "bon") setPlus(true); }}
                  className={`rounded-xl border-2 px-2 py-2.5 text-[13px] font-black disabled:opacity-30 ${appreciation === k ? "text-white" : "bg-white border-slate-200 text-slate-800"}`}
                  style={appreciation === k ? { background: a.couleur, borderColor: a.couleur } : undefined}>{a.libelle}</button>
              );
            })}
          </div>
          <button type="button" onClick={() => setPlus(!plus)} className="text-[12.5px] font-bold text-sky-700 hover:underline">{plus ? "Masquer" : "Quelque chose à signaler ? (téléphone, ceinture, passager…)"}</button>
          {plus && (
            <div className="flex flex-wrap gap-1.5">
              {COMPORTEMENTS_CAMERA.map((x) => (
                <button key={x.cle} type="button" onClick={() => basculer(risques, setRisques, x.cle)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-bold border text-left ${risques.includes(x.cle) ? "bg-orange-600 border-orange-600 text-white" : "bg-white border-slate-300 text-slate-700"}`}>{x.libelle}</button>
              ))}
              {risques.includes("autre") && <input value={autre} onChange={(e) => setAutre(e.target.value)} placeholder="Précisez" maxLength={200} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />}
            </div>
          )}
        </div>

        {besoinMesure && (
          <div className="space-y-1.5">
            <Titre n="5">Mesure prise</Titre>
            <div className="flex flex-wrap gap-1.5">
              {MESURES_COMPORTEMENT.map((m) => (
                <button key={m} type="button" onClick={() => basculer(mesures, setMesures, m)} className={`px-3 py-1.5 rounded-full text-[12px] font-bold border ${mesures.includes(m) ? "bg-[#0B1E45] border-[#0B1E45] text-white" : "bg-white border-slate-300 text-slate-700"}`}>{m}</button>
              ))}
            </div>
          </div>
        )}

        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} placeholder="Note (facultative)"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-500" />

        {ko.length > 0 && (fatigue || appreciation) && <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] text-amber-900">À compléter : {ko.join(" ; ")}.</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 px-3 py-3 rounded-xl border border-slate-300 bg-white font-bold text-sm">Annuler</button>
          <button type="button" disabled={ko.length > 0 || envoi} onClick={envoyer}
            className="flex-[2] px-3 py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm disabled:from-slate-300 disabled:to-slate-300 flex items-center justify-center gap-2">
            {envoi && <Loader2 className="w-4 h-4 animate-spin" />}Enregistrer le rapport
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

function FenetreAutreCamion({ sites, siteDefaut, camions = [], onClose, onChoisi }) {
  const [immat, setImmat] = useState("");
  const [site, setSite] = useState(siteDefaut || "");
  return (
    <Fenetre titre="Un autre camion" Icone={Truck} onClose={onClose}>
      <div className="space-y-3">
        <Select value={immat} onChange={(e) => setImmat(e.target.value)} recherche aria-label="Camion" className="w-full">
          <option value="">Choisir le camion…</option>
          {ENGINS.filter((e) => !camions.some((c) => cleMateriel(c.immat) === cleMateriel(e.id))).map((e) => <option key={e.id} value={e.id}>{e.id}{e.marque ? ` — ${e.marque}` : ""}</option>)}
        </Select>
        <input value={site} onChange={(e) => setSite(e.target.value)} list="sites-camera" placeholder="Site (facultatif)" maxLength={60}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-500" />
        <datalist id="sites-camera">{sites.map((s) => <option key={s} value={s} />)}</datalist>
        <p className="text-[12px] text-slate-500">Vous choisirez ensuite le chauffeur, avec sa photo.</p>
        <button type="button" disabled={!immat} onClick={() => onChoisi({ cle: immat, immat, chauffeurs: [], photos: {}, site, services: ["jour"], sources: [], convoi: "", trajet: "" })}
          className="w-full px-3 py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm disabled:from-slate-300 disabled:to-slate-300">Faire le rapport</button>
      </div>
    </Fenetre>
  );
}
