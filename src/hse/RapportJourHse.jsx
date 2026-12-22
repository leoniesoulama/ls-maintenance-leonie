// =============================================================
// Rapport journalier HSE dans l'application (Mme SOULAMA, 20/12/2026), à la place du rapport envoyé sur WhatsApp.
// Ce que l'application sait déjà est repris tout seul (pointage, inspections et refus, camions pointés sans fiche,
// contrôles avant départ, accidents) ; le HSE ajoute ses activités (avec la feuille de présence en photo) et le contrôle
// d'alcool et de fatigue de chaque chauffeur, à l'heure réelle. Visa de M. ANKRA, puis diffusion.
// Serveur : functions/hse-rapport-jour.js ; logique : functions/shared/hse/rapport-jour.js.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ShieldCheck, Users, Truck, Ban, AlertTriangle, Wine, Moon, ClipboardCheck, Plus, Trash2, Send, CheckCircle2, Undo2, FileText, Download,
  CalendarDays, ChevronLeft, ChevronRight, MapPin, Clock, User, Camera, Siren, Inbox, Pencil, MessageSquareText, Eye,
  Image as ImageIcon, Images, Share2, Copy, Minus, Zap, Tag, ListChecks, ChevronDown,
} from "lucide-react";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";
import { appeler, messageErreur } from "../session";
import { compresserImage } from "../caisse/caisse-service";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { Champ, ChoixBoutons, Tuile } from "./habillageHse";
import { ChargementZone, BoutonRetour } from "../habillage";
import BoutonsPhoto from "../pointage/BoutonsPhoto";
import Select from "../Select";
import { confirmer, demanderTexte } from "../Dialogues";
import { exporterFiche, envoyerFicheWhatsApp } from "../FicheActivite";
import { IconeWhatsApp, LienWhatsApp } from "../PartageWhatsApp";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { consommerLien } from "../lienEntrant";
import { CLE_RAPPORT_DIRECT } from "./acces.js";
import { ListeEtapes } from "./MaJourneeHse";
import {
  TYPES_ACTIVITE, RESULTATS_ALCOOL, NIVEAUX_FATIGUE, STATUTS_RAPPORT, HEURE_LIMITE_RAPPORT, nettoyerActivite, controlerActivite,
  THEMES_ACTIVITE, LIEUX_ACTIVITE, DUREES_ACTIVITE, OBSERVATIONS_RAPIDES, RAISONS_SANS_FICHE, CATEGORIES_PHOTO, MAX_PHOTOS_RAPPORT, etapesJourneeHse,
} from "../../functions/shared/hse/rapport-jour.js";
import { bloquerSiVoirComme } from "../voirComme";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const decaler = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const jour = (iso) => String(iso || "").split("-").reverse().join("/");
const hhmm = (ms) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
const quand = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");

const STYLE_STATUT = {
  non_commence: "bg-slate-100 text-slate-600", brouillon: "bg-amber-100 text-amber-800", envoye: "bg-ls-blue-100 text-ls-blue-800",
  vise: "bg-emerald-100 text-emerald-800", retourne: "bg-red-100 text-red-800",
};
const LIBELLE_STATUT = { ...STATUTS_RAPPORT, non_commence: "Pas commencé" };
const PastilleStatut = ({ statut }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${STYLE_STATUT[statut] || STYLE_STATUT.non_commence}`}>{LIBELLE_STATUT[statut] || statut}</span>
);
const STYLE_ALCOOL = { negatif: "bg-emerald-100 text-emerald-800", positif: "bg-red-600 text-white", refus: "bg-red-600 text-white" };
const STYLE_FATIGUE = { tres_alerte: "bg-emerald-100 text-emerald-800", alerte: "bg-sky-100 text-sky-800", legere: "bg-amber-100 text-amber-800", fatigue: "bg-red-100 text-red-800" };

async function envoyerPhoto(fichier, galerie) {
  const blob = await compresserImage(fichier);
  const path = `photos/hse/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = ref(storage, path);
  bloquerSiVoirComme(); await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { path, url: await getDownloadURL(r), ...(galerie ? { galerie: true } : {}) };
}

/** Choix de la date (pas après aujourd'hui) */
function BarreDate({ date, onChange }) {
  const auj = aujourdhui();
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-white border border-slate-200 shadow-sm p-2">
      <button onClick={() => onChange(decaler(date, -1))} className="w-9 h-9 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center" aria-label="Jour précédent"><ChevronLeft className="w-5 h-5" /></button>
      <label className="flex-1 min-w-0 flex items-center justify-center gap-1.5 text-sm font-black text-slate-800">
        <CalendarDays className="w-4 h-4 text-violet-600 shrink-0" />
        <input type="date" value={date} max={auj} onChange={(e) => e.target.value && onChange(e.target.value)} className="bg-transparent focus:outline-none" />
      </label>
      <button onClick={() => date < auj && onChange(decaler(date, 1))} disabled={date >= auj} className="w-9 h-9 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center disabled:opacity-30" aria-label="Jour suivant"><ChevronRight className="w-5 h-5" /></button>
      {date !== auj && <button onClick={() => onChange(auj)} className="px-3 py-1.5 rounded-full bg-ls-orange-500 text-white text-xs font-black">Aujourd'hui</button>}
    </div>
  );
}

/** Ajout d'une photo envoyée tout de suite dans photos/hse/ */
function AjoutPhoto({ libelle, onAjout }) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  return (
    <div>
      <BoutonsPhoto photo={false} avis={null} libelle={libelle} onChoix={async (f, gal) => {
        if (!f) return;
        setEnvoi(true); setErreur("");
        try { onAjout(await envoyerPhoto(f, gal)); } catch { setErreur("La photo n'a pas pu être envoyée : vérifiez le réseau et réessayez."); }
        setEnvoi(false);
      }} />
      {envoi && <p className="text-xs text-ls-blue-700 font-bold mt-1">Envoi de la photo…</p>}
      {erreur && <p className="text-xs text-red-700 font-bold mt-1">{erreur}</p>}
    </div>
  );
}
const Vignettes = ({ photos = [], onRetirer }) => (photos.length ? (
  <div className="flex flex-wrap gap-2">
    {photos.map((p, i) => (
      <div key={p.path} className="relative">
        <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Photo ${i + 1}`} className="w-20 h-20 object-cover rounded-xl border border-slate-200" /></a>
        {onRetirer && <button onClick={() => onRetirer(i)} className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center" aria-label="Retirer"><Trash2 className="w-3.5 h-3.5" /></button>}
      </div>
    ))}
  </div>
) : null);

/** Rubrique sans <label> : toucher le titre ne doit pas choisir le premier bouton */
const Rubrique = ({ titre, requis, Icone, children }) => (
  <div className="space-y-1.5 text-xs">
    <div className="flex items-center gap-1.5 font-black text-[#0B1E45]">
      <span aria-hidden className="w-5 h-5 rounded-md flex items-center justify-center bg-ls-blue-50 text-ls-blue-700">{Icone && <Icone className="w-3 h-3" />}</span>
      <span>{titre}{requis && <span className="text-red-600"> *</span>}</span>
    </div>
    {children}
  </div>
);

/** Liste déroulante avec « Autre (à écrire) » : on choisit le plus souvent, on n'écrit qu'en dernier recours */
function ListeOuTexte({ value, onChange, options, label, placeholder, autreLibelle = "Autre (à écrire)" }) {
  const dansListe = options.includes(value);
  const [autre, setAutre] = useState(!!value && !dansListe);
  const montrerAutre = autre || (!!value && !dansListe);
  return (
    <div className="space-y-1.5">
      <Select value={montrerAutre ? "__autre" : value} recherche={options.length > 6} aria-label={label} className={classeChamp}
        onChange={(e) => { const v = e.target.value; if (v === "__autre") { setAutre(true); if (dansListe) onChange(""); } else { setAutre(false); onChange(v); } }}>
        <option value="">— Choisir —</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value="__autre">{autreLibelle}</option>
      </Select>
      {montrerAutre && <input className={classeChamp} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />}
    </div>
  );
}
/** Nombre avec − / + (pas de clavier à ouvrir) */
function Compteur({ value, onChange, pas = 1, max = 1000 }) {
  const n = Number(value) || 0;
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={() => onChange(String(Math.max(0, n - pas)))} className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0" aria-label="Moins"><Minus className="w-4 h-4" /></button>
      <input type="number" min="0" inputMode="numeric" className={`${classeChamp} text-center font-chiffres font-black`} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => onChange(String(Math.min(max, n + pas)))} className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0" aria-label="Plus"><Plus className="w-4 h-4" /></button>
    </div>
  );
}
const heureMaintenant = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// ---------------------------------------------------------------- Fenêtres
function FenetreActivite({ initiale, onClose, onValider }) {
  const [a, setA] = useState(() => initiale || { type: "causerie", theme: "", texte: "", heure: heureMaintenant(), participants: "", duree: "15", lieu: "", photos: [], feuilles: [] });
  const [erreur, setErreur] = useState("");
  const t = TYPES_ACTIVITE[a.type] || {};
  const maj = (o) => setA((x) => ({ ...x, ...o }));
  const durees = DUREES_ACTIVITE.map(String);
  return (
    <Fenetre titre={initiale ? "Modifier l'activité" : "Ajouter une activité"} Icone={ClipboardCheck} onClose={onClose}>
      <div className="space-y-3">
        <Rubrique titre="Type d'activité" requis Icone={ClipboardCheck}>
          <ChoixBoutons colonnes={2} value={a.type} onChange={(v) => maj({ type: v })} options={Object.entries(TYPES_ACTIVITE).map(([k, x]) => [k, x.libelle])} />
        </Rubrique>
        <Champ label="Thème ou objet" requis Icone={Tag}>
          {(THEMES_ACTIVITE[a.type] || []).length
            ? <ListeOuTexte value={a.theme} onChange={(v) => maj({ theme: v })} options={THEMES_ACTIVITE[a.type]} label="Thème" autreLibelle="Autre thème (à écrire)" placeholder="Écrivez le thème" />
            : <input className={classeChamp} value={a.theme} onChange={(e) => maj({ theme: e.target.value })} placeholder="Ex. : rangement de l'atelier…" />}
        </Champ>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="Heure"><input type="time" className={classeChamp} value={a.heure} onChange={(e) => maj({ heure: e.target.value })} /></Champ>
          <Champ label="Lieu" Icone={MapPin}><ListeOuTexte value={a.lieu} onChange={(v) => maj({ lieu: v })} options={LIEUX_ACTIVITE} label="Lieu" autreLibelle="Autre lieu (à écrire)" placeholder="Écrivez le lieu" /></Champ>
        </div>
        {t.participants && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Participants" requis Icone={Users}><Compteur value={a.participants} onChange={(v) => maj({ participants: v })} /></Champ>
            <Champ label="Durée" requis Icone={Clock}>
              <Select value={durees.includes(String(a.duree)) ? String(a.duree) : ""} onChange={(e) => maj({ duree: e.target.value })} aria-label="Durée" className={classeChamp}>
                <option value="">— Choisir —</option>
                {DUREES_ACTIVITE.map((m) => <option key={m} value={String(m)}>{m < 60 ? `${m} minutes` : `${m / 60 >= 1 && m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60}`}`}</option>)}
              </Select>
            </Champ>
          </div>
        )}
        <Champ label="Ce qui a été fait" requis={a.type === "autre"}>
          <textarea rows={2} className={classeChamp} value={a.texte} onChange={(e) => maj({ texte: e.target.value })} placeholder="Facultatif, sauf pour « Autre activité »" />
        </Champ>
        {t.feuille && (
          <Rubrique titre="Feuille de présence signée (photo)" requis Icone={FileText}>
            <Vignettes photos={a.feuilles} onRetirer={(i) => maj({ feuilles: a.feuilles.filter((_, j) => j !== i) })} />
            {a.feuilles.length < 6 && <AjoutPhoto libelle="Photo de la feuille" onAjout={(p) => setA((x) => ({ ...x, feuilles: [...x.feuilles, p] }))} />}
          </Rubrique>
        )}
        <Rubrique titre="Photos de l'activité (reprises dans la galerie des réseaux sociaux)" Icone={Camera}>
          <Vignettes photos={a.photos} onRetirer={(i) => maj({ photos: a.photos.filter((_, j) => j !== i) })} />
          {a.photos.length < 6 && <AjoutPhoto libelle="Ajouter une photo" onAjout={(p) => setA((x) => ({ ...x, photos: [...x.photos, p] }))} />}
        </Rubrique>
        {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p>}
        <button onClick={() => { const n = nettoyerActivite(a); const e = controlerActivite(n); if (e) setErreur(e); else onValider(n); }}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2">
          <CheckCircle2 className="w-5 h-5" /> Valider l'activité
        </button>
        <p className="text-[11px] text-slate-500">L'activité est gardée dans le rapport quand vous touchez « Enregistrer » ou « Envoyer ».</p>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Photos du jour (réutilisables pour les réseaux sociaux)
/** Une photo : catégorie, légende, « bonne pour les réseaux », ouvrir, retirer */
function FenetrePhoto({ photo, peutModifier, onClose, onEnregistrer, onRetirer }) {
  const [p, setP] = useState({ categorie: photo.categorie || "autre", legende: photo.legende || "", reseaux: !!photo.reseaux });
  const [envoi, setEnvoi] = useState(false);
  const copier = async () => { try { await navigator.clipboard.writeText(p.legende || CATEGORIES_PHOTO[p.categorie] || ""); } catch { /* rien */ } };
  return (
    <Fenetre titre="Photo du rapport" Icone={ImageIcon} sous={[photo.site, jour(photo.date)].filter(Boolean).join(" · ")} onClose={onClose}>
      <div className="space-y-3">
        <a href={photo.url} target="_blank" rel="noreferrer" className="block"><img src={photo.url} alt={p.legende || "Photo"} className="w-full max-h-[50vh] object-contain rounded-2xl bg-slate-100" /></a>
        {peutModifier ? (
          <>
            <Champ label="Catégorie" Icone={Tag}>
              <Select value={p.categorie} onChange={(e) => setP({ ...p, categorie: e.target.value })} aria-label="Catégorie" className={classeChamp}>
                {Object.entries(CATEGORIES_PHOTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Champ>
            <Champ label="Légende (texte pour la publication)"><textarea rows={2} className={classeChamp} value={p.legende} onChange={(e) => setP({ ...p, legende: e.target.value })} placeholder="Ex. : Quart d'heure sécurité ce matin à Tongon avec l'équipe de nuit." /></Champ>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800">
              <input type="checkbox" checked={p.reseaux} onChange={(e) => setP({ ...p, reseaux: e.target.checked })} className="w-5 h-5" />
              <Share2 className="w-4 h-4 text-ls-orange-600" /> Bonne pour les réseaux sociaux
            </label>
          </>
        ) : (
          <div className="text-sm space-y-1"><div className="font-black text-slate-900">{CATEGORIES_PHOTO[p.categorie]}</div>{p.legende && <p className="text-slate-700 mot-entier">{p.legende}</p>}</div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <a href={photo.url} target="_blank" rel="noreferrer" download className="py-2.5 rounded-xl bg-white border border-slate-200 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-1.5"><Download className="w-4 h-4" /> Ouvrir / enregistrer</a>
          <button onClick={copier} className="py-2.5 rounded-xl bg-white border border-slate-200 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-1.5"><Copy className="w-4 h-4" /> Copier la légende</button>
        </div>
        {peutModifier && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button disabled={envoi} onClick={async () => { setEnvoi(true); await onRetirer(); setEnvoi(false); }} className="py-3 rounded-2xl bg-white border-2 border-red-200 text-red-700 font-black flex items-center justify-center gap-2"><Trash2 className="w-5 h-5" /> Retirer la photo</button>
            <button disabled={envoi} onClick={async () => { setEnvoi(true); await onEnregistrer(p); setEnvoi(false); }} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300"><CheckCircle2 className="w-5 h-5" /> Enregistrer</button>
          </div>
        )}
        <p className="text-[11px] text-slate-500">Sur téléphone : ouvrez la photo puis appuyez longuement dessus pour l'enregistrer dans la galerie.</p>
      </div>
    </Fenetre>
  );
}
const GrillePhotos = ({ photos, onOuvrir }) => (
  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
    {photos.map((p) => (
      <button key={p.path} onClick={() => onOuvrir(p)} className="relative text-left rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-square">
        <img src={p.url} alt={p.legende || "Photo"} loading="lazy" className="w-full h-full object-cover" />
        {p.reseaux && <span className="absolute top-1 right-1 w-6 h-6 rounded-full bg-ls-orange-500 text-white flex items-center justify-center shadow" title="Bonne pour les réseaux"><Share2 className="w-3.5 h-3.5" /></span>}
        <span className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent text-white text-[10px] font-bold px-1.5 pt-3 pb-1 mot-entier">{CATEGORIES_PHOTO[p.categorie] || "Photo"}</span>
      </button>
    ))}
  </div>
);
/** Photos du jour du rapport : prises ou choisies en plusieurs à la fois, enregistrées tout de suite */
function PhotosDuJour({ date, site, photos, peutModifier, onChange, onToast }) {
  const [categorie, setCategorie] = useState("equipe");
  const [reseaux, setReseaux] = useState(true);
  const [envoi, setEnvoi] = useState(null);
  const [ouverte, setOuverte] = useState(null);
  const ajouter = async (fichiers, galerie) => {
    const l = [...(fichiers || [])].slice(0, Math.max(0, MAX_PHOTOS_RAPPORT - photos.length));
    if (!l.length) return;
    const faites = [];
    for (let i = 0; i < l.length; i++) {
      setEnvoi({ n: i + 1, total: l.length });
      try { faites.push({ ...(await envoyerPhoto(l[i], galerie)), categorie, reseaux }); } catch { onToast?.("Une photo n'a pas pu être envoyée : vérifiez le réseau.", "err"); }
    }
    try { if (faites.length) { const r = await appeler("photosRapportHse", { date, site, ajouter: faites }); onChange(r.photos); onToast?.(`${faites.length} photo(s) ajoutée(s)`, "ok"); } }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(null);
  };
  const changer = async (data) => {
    try { const r = await appeler("photosRapportHse", { date, site, ...data }); onChange(r.photos); setOuverte(null); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  return (
    <Carte titre={`Photos du jour (${photos.length})`} Icone={Images}>
      <p className="text-[11px] text-slate-500">Les photos sont enregistrées tout de suite, même après l'envoi ou le visa du rapport. Cochez « bonne pour les réseaux sociaux » pour les retrouver dans la galerie de la communication.</p>
      {photos.length ? <GrillePhotos photos={photos} onOuvrir={setOuverte} />
        : <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucune photo pour l'instant.</p>}
      {peutModifier && photos.length < MAX_PHOTOS_RAPPORT && (
        <div className="space-y-2 rounded-2xl bg-ls-blue-50/60 border border-ls-blue-100 p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
            <Champ label="Catégorie des prochaines photos" Icone={Tag}>
              <Select value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Catégorie des photos" className={classeChamp}>
                {Object.entries(CATEGORIES_PHOTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Champ>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800">
              <input type="checkbox" checked={reseaux} onChange={(e) => setReseaux(e.target.checked)} className="w-5 h-5" />
              <Share2 className="w-4 h-4 text-ls-orange-600" /> Bonnes pour les réseaux
            </label>
          </div>
          <div className="grid grid-cols-2 auto-rows-fr gap-2">
            <label className="min-h-[64px] flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm text-center cursor-pointer shadow">
              <Camera className="w-5 h-5" /> Prendre une photo
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { ajouter(e.target.files, false); e.target.value = ""; }} />
            </label>
            <label className="min-h-[64px] flex flex-col items-center justify-center gap-1 rounded-2xl bg-white border-2 border-ls-blue-200 text-ls-blue-700 font-black text-sm text-center cursor-pointer">
              <Images className="w-5 h-5" /> Choisir plusieurs photos
              <input type="file" accept="image/*" multiple data-galerie="" hidden onChange={(e) => { ajouter(e.target.files, true); e.target.value = ""; }} />
            </label>
          </div>
          {envoi && <p className="text-xs text-ls-blue-700 font-bold">Envoi de la photo {envoi.n} sur {envoi.total}…</p>}
        </div>
      )}
      {ouverte && <FenetrePhoto photo={{ ...ouverte, site, date }} peutModifier={peutModifier} onClose={() => setOuverte(null)}
        onEnregistrer={(p) => changer({ modifier: { path: ouverte.path, ...p } })} onRetirer={() => changer({ retirer: ouverte.path })} />}
    </Carte>
  );
}

/** Galerie des photos des rapports, pour la communication et les réseaux sociaux */
export function GaleriePhotosHse({ onRetour }) {
  const [periode, setPeriode] = useState("7");
  const [site, setSite] = useState("");
  const [categorie, setCategorie] = useState("");
  const [reseaux, setReseaux] = useState(true);
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouverte, setOuverte] = useState(null);
  useEffect(() => {
    let fini = false;
    setD(null); setErreur("");
    const fin = aujourdhui();
    appeler("galeriePhotosHse", { depuis: decaler(fin, -(Number(periode) - 1)), jusqua: fin, site, categorie, reseaux })
      .then((r) => !fini && setD(r)).catch((e) => !fini && setErreur(messageErreur(e)));
    return () => { fini = true; };
  }, [periode, site, categorie, reseaux]);
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Rapports du jour</BoutonRetour>
      <div className="rounded-3xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white p-4 shadow-lg">
        <div className="flex items-center gap-2 text-lg font-black"><Share2 className="w-5 h-5" /> Photos HSE pour la communication</div>
        <p className="text-xs text-white/90">Photos des rapports journaliers du HSE, réutilisables pour nos réseaux sociaux. Touchez une photo pour l'ouvrir, l'enregistrer et copier sa légende.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl bg-white border border-slate-200 shadow-sm p-3">
        <Champ label="Période" Icone={CalendarDays}>
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label="Période" className={classeChamp}>
            <option value="1">Aujourd'hui</option><option value="7">7 derniers jours</option><option value="30">30 derniers jours</option><option value="62">2 derniers mois</option>
          </Select>
        </Champ>
        <Champ label="Site" Icone={MapPin}>
          <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" className={classeChamp}>
            <option value="">Tous les sites</option>
            {(d?.sites || []).map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Champ>
        <Champ label="Catégorie" Icone={Tag}>
          <Select value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Catégorie" className={classeChamp}>
            <option value="">Toutes les catégories</option>
            {Object.entries(CATEGORIES_PHOTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
        <label className="sm:col-span-3 flex items-center gap-2 text-sm font-bold text-slate-800">
          <input type="checkbox" checked={reseaux} onChange={(e) => setReseaux(e.target.checked)} className="w-5 h-5" /> Seulement les photos « bonnes pour les réseaux »
        </label>
      </div>
      {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p>}
      {!d && !erreur && <ChargementZone texte="Chargement des photos…" />}
      {d && (d.photos.length ? (
        <Carte titre={`${d.total} photo(s)`} Icone={Images}>
          <GrillePhotos photos={d.photos} onOuvrir={setOuverte} />
          {d.total > d.photos.length && <p className="text-[11px] text-slate-500">Les {d.photos.length} plus récentes sont affichées : choisissez un site ou une catégorie.</p>}
        </Carte>
      ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucune photo sur cette période.</p>)}
      {ouverte && <FenetrePhoto photo={ouverte} peutModifier={false} onClose={() => setOuverte(null)} />}
    </div>
  );
}

function FenetreControle({ date, site, pointes, onClose, onFait, onToast }) {
  const [cle, setCle] = useState("");
  const [nomLibre, setNomLibre] = useState("");
  const [c, setC] = useState({ alcool: "", fatigue: "", sommeil: "", note: "" });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const p = pointes.find((x) => x.cle === cle);
  const nom = cle === "__autre" ? nomLibre : p?.nom || "";
  const grave = c.alcool && c.alcool !== "negatif" || c.fatigue === "fatigue";
  return (
    <Fenetre titre="Contrôle d'un chauffeur" Icone={Wine} sous={`${site} · ${jour(date)}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="rounded-xl bg-ls-blue-50 text-ls-blue-800 text-xs font-bold px-3 py-2 flex items-center gap-2"><Clock className="w-4 h-4 shrink-0" />L'heure est enregistrée automatiquement au moment où vous touchez « Enregistrer » : saisissez le contrôle au moment où vous le faites.</p>
        <Champ label="Chauffeur ou opérateur contrôlé" requis Icone={User}>
          <Select value={cle} onChange={(e) => setCle(e.target.value)} recherche aria-label="Chauffeur contrôlé" className={classeChamp}>
            <option value="">— Choisir —</option>
            <optgroup label={`Pointés sur ${site}`}>
              {pointes.map((x) => <option key={x.cle} value={x.cle}>{x.nom}{x.vehicule ? ` — ${x.vehicule}` : ""}{x.nuit ? " · nuit" : ""}</option>)}
            </optgroup>
            <optgroup label="Autre"><option value="__autre">Personne non pointée sur le site</option></optgroup>
          </Select>
        </Champ>
        {cle === "__autre" && (
          <Champ label="Nom de la personne" requis>
            <input className={classeChamp} value={nomLibre} onChange={(e) => setNomLibre(e.target.value)} placeholder="NOM Prénom" />
            <p className="text-[11px] text-amber-700 font-bold mt-1">Cette personne n'est pas pointée sur le site aujourd'hui : ce sera signalé dans le rapport.</p>
          </Champ>
        )}
        <Rubrique titre="Test d'alcool" requis Icone={Wine}>
          <ChoixBoutons colonnes={3} value={c.alcool} onChange={(v) => setC({ ...c, alcool: v })} options={Object.entries(RESULTATS_ALCOOL).map(([k, l]) => [k, l])} />
        </Rubrique>
        <Rubrique titre="État de vigilance" requis Icone={Eye}>
          <ChoixBoutons colonnes={2} value={c.fatigue} onChange={(v) => setC({ ...c, fatigue: v })} options={Object.entries(NIVEAUX_FATIGUE).map(([k, l]) => [k, l])} />
        </Rubrique>
        <Rubrique titre="A dormi au moins 7 heures ?" requis Icone={Moon}>
          <ChoixBoutons colonnes={2} value={c.sommeil} onChange={(v) => setC({ ...c, sommeil: v })} options={[["oui", "Oui"], ["non", "Non"]]} />
        </Rubrique>
        <Champ label={grave ? "Mesure prise (obligatoire)" : "Remarque"} requis={!!grave}>
          <textarea rows={2} className={classeChamp} value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} placeholder={grave ? "Ex. : retiré du volant, remplacé par…" : ""} />
        </Champ>
        {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p>}
        <button disabled={envoi || !nom} onClick={async () => {
          setEnvoi(true); setErreur("");
          try {
            const r = await appeler("controleChauffeurHse", { date, site, cle: p?.cle || "", nom, fonction: p?.fonction || "", vehicule: p?.vehicule || "", ...c });
            onToast?.(r.alerte === "urgent" ? "Contrôle enregistré : alerte urgente envoyée" : "Contrôle enregistré", r.alerte ? "info" : "ok");
            onFait();
          } catch (e) { setErreur(messageErreur(e)); }
          setEnvoi(false);
        }} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
          <CheckCircle2 className="w-5 h-5" /> {envoi ? "Enregistrement…" : "Enregistrer le contrôle"}
        </button>
      </div>
    </Fenetre>
  );
}

/** Nom comparé sans accents, sans majuscules, mots dans n'importe quel ordre */
const cleNom = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");

/**
 * Contrôles à la suite (21/12/2026, Mme SOULAMA : « faire plusieurs rapports à la suite pour faciliter ») :
 * tous les pointés du site pas encore contrôlés, l'un sous l'autre. « RAS » enregistre d'un geste (négatif, alerte,
 * a dormi 7 h) ; « Détailler » pour un autre résultat. Chaque ligne s'enregistre seule, à l'heure du serveur.
 */
function LigneControleSerie({ p, date, site, onFait, onToast }) {
  const [ouvert, setOuvert] = useState(false);
  const [c, setC] = useState({ alcool: "", fatigue: "", sommeil: "", note: "" });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [fait, setFait] = useState(null);
  const grave = (c.alcool && c.alcool !== "negatif") || c.fatigue === "fatigue";
  const envoyer = async (valeurs) => {
    setEnvoi(true); setErreur("");
    try {
      const r = await appeler("controleChauffeurHse", { date, site, cle: p.cle || "", nom: p.nom, fonction: p.fonction || "", vehicule: p.vehicule || "", ...valeurs });
      setFait({ ...valeurs, at: Date.now() });
      if (r.alerte) onToast?.(r.alerte === "urgent" ? `${p.nom} : alerte urgente envoyée` : `${p.nom} : contrôle enregistré`, "info");
      onFait();
    } catch (e) { setErreur(messageErreur(e)); }
    setEnvoi(false);
  };
  if (fait) {
    return (
      <li className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center gap-2">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-black text-slate-900 text-sm mot-entier">{p.nom}</div>
          <div className="text-[11px] text-emerald-800 font-bold">Contrôlé à {hhmm(fait.at)} · {RESULTATS_ALCOOL[fait.alcool]} · {NIVEAUX_FATIGUE[fait.fatigue]}</div>
        </div>
      </li>
    );
  }
  return (
    <li className="rounded-2xl border border-slate-200 bg-white shadow-sm px-3 py-2.5 space-y-2">
      <div className="flex items-start gap-2">
        <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0">{p.vehicule ? <Truck className="w-5 h-5" /> : <User className="w-5 h-5" />}</span>
        <div className="flex-1 min-w-0">
          <div className="font-black text-slate-900 mot-entier">{p.nom}</div>
          <div className="text-[11px] text-slate-500 mot-entier">{p.vehicule ? `Au volant : ${p.vehicule}` : p.fonction || "Pointé sur le site"}{p.nuit ? " · nuit" : ""}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={envoi} onClick={() => envoyer({ alcool: "negatif", fatigue: "alerte", sommeil: "oui", note: "" })}
          className="min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black flex flex-col items-center justify-center leading-tight disabled:from-slate-300 disabled:to-slate-300">
          <span className="flex items-center gap-1"><CheckCircle2 className="w-4 h-4" />{envoi && !ouvert ? "Enregistrement…" : "RAS"}</span>
          <span className="text-[10px] font-bold text-white/85">Négatif · alerte · a dormi</span>
        </button>
        <button type="button" onClick={() => setOuvert((o) => !o)}
          className={`min-h-[44px] rounded-xl border-2 text-xs font-black flex items-center justify-center gap-1 ${ouvert ? "border-ls-orange-400 bg-ls-orange-50 text-ls-orange-700" : "border-slate-200 bg-white text-slate-700"}`}>
          <AlertTriangle className="w-4 h-4" />Autre résultat<ChevronDown className={`w-4 h-4 transition-transform ${ouvert ? "rotate-180" : ""}`} />
        </button>
      </div>
      {ouvert && (
        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-bold text-slate-600">Test d'alcool</div>
          <ChoixBoutons colonnes={3} value={c.alcool} onChange={(v) => setC({ ...c, alcool: v })} options={Object.entries(RESULTATS_ALCOOL).map(([k, l]) => [k, l])} />
          <div className="text-[11px] font-bold text-slate-600">État de vigilance</div>
          <ChoixBoutons colonnes={2} value={c.fatigue} onChange={(v) => setC({ ...c, fatigue: v })} options={Object.entries(NIVEAUX_FATIGUE).map(([k, l]) => [k, l])} />
          <div className="text-[11px] font-bold text-slate-600">A dormi au moins 7 heures ?</div>
          <ChoixBoutons colonnes={2} value={c.sommeil} onChange={(v) => setC({ ...c, sommeil: v })} options={[["oui", "Oui"], ["non", "Non"]]} />
          <textarea rows={2} className={classeChamp} value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })}
            placeholder={grave ? "Mesure prise (obligatoire) : retiré du volant, remplacé par…" : "Remarque (facultatif)"} />
          <button type="button" disabled={envoi || !c.alcool || !c.fatigue || !c.sommeil || (grave && c.note.trim().length < 3)} onClick={() => envoyer(c)}
            className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
            <CheckCircle2 className="w-4 h-4" />{envoi ? "Enregistrement…" : "Enregistrer ce contrôle"}
          </button>
        </div>
      )}
      {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold px-3 py-2">{erreur}</p>}
    </li>
  );
}

function FenetreControlesSerie({ date, site, pointes, controles, onClose, onToast }) {
  // La liste est figée à l'ouverture : une ligne enregistrée reste affichée en vert
  const [liste] = useState(() => {
    const deja = new Set((controles || []).filter((c) => !c.annule).map((c) => cleNom(c.nom)));
    return pointes.filter((p) => !deja.has(cleNom(p.nom))).sort((a, b) => (!!b.vehicule - !!a.vehicule) || a.nom.localeCompare(b.nom));
  });
  const [faits, setFaits] = useState(0);
  const auVolant = liste.filter((p) => p.vehicule);
  const autres = liste.filter((p) => !p.vehicule);
  const ligne = (p) => <LigneControleSerie key={p.cle || p.nom} p={p} date={date} site={site} onToast={onToast} onFait={() => setFaits((n) => n + 1)} />;
  return (
    <Fenetre titre="Contrôler les chauffeurs à la suite" Icone={ListChecks} sous={`${site} · ${jour(date)}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-3 py-2.5 space-y-1.5">
          <div className="text-sm font-black">{faits} contrôlé(s) sur {liste.length}</div>
          <div className="h-1.5 rounded-full bg-white/25 overflow-hidden"><div className="h-full bg-white" style={{ width: `${liste.length ? Math.round((faits / liste.length) * 100) : 100}%` }} /></div>
          <div className="text-[11px] text-white/90 flex items-start gap-1.5"><Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />Touchez « RAS » quand le test est négatif et la personne en forme : c'est enregistré tout de suite, à l'heure du serveur. Contrôlez chaque personne au moment où vous faites le test.</div>
        </div>
        {!liste.length ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-5 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Toutes les personnes pointées sur le site sont déjà contrôlées.</p>
        ) : (
          <>
            {auVolant.length > 0 && <div className="text-xs font-black text-ls-blue-800 flex items-center gap-1.5"><Truck className="w-4 h-4" />Au volant aujourd'hui ({auVolant.length})</div>}
            {auVolant.length > 0 && <ul className="space-y-2">{auVolant.map(ligne)}</ul>}
            {autres.length > 0 && <div className="text-xs font-black text-slate-600 flex items-center gap-1.5"><Users className="w-4 h-4" />Autres personnes pointées ({autres.length})</div>}
            {autres.length > 0 && <ul className="space-y-2">{autres.map(ligne)}</ul>}
          </>
        )}
        <button type="button" onClick={onClose} className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white text-slate-700 font-black">J'ai terminé</button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- PDF
function sectionsPdf(r, faits, resume) {
  const f = faits || {};
  return [
    { titre: "Rapport", lignes: [["Site", r.site], ["Date", jour(r.date)], ["Statut", LIBELLE_STATUT[r.statut]], ["Rédigé par", r.par?.nom], ["Envoyé le", quand(r.envoyeLe)],
      ["Visa", r.visa ? `${r.visa.decision === "viser" ? "Visé" : "Retourné"} par ${r.visa.par?.nom} le ${quand(r.visa.at)}${r.visa.motif ? ` : ${r.visa.motif}` : ""}` : ""]] },
    { titre: "Enregistré dans l'application", lignes: [
      ["Personnes pointées sur le site", `${f.personnes?.pointes ?? 0} (dont ${f.personnes?.confirmes ?? 0} confirmées)`],
      ["Au travail / de nuit / avec un camion", `${f.personnes?.auTravail ?? 0} / ${f.personnes?.nuit ?? 0} / ${f.personnes?.avecCamion ?? 0}`],
      ["Inspections HSE", `${f.inspections?.total ?? 0} (${f.inspections?.acceptees ?? 0} acceptées)`],
      ["Contrôles avant départ (réponses)", f.controlesDepart?.reponses ?? 0]] },
    { titre: "Véhicules refusés à l'inspection", tableau: { head: ["Véhicule", "Résultat", "Statut", "Observations"], body: (f.inspections?.refusees || []).map((x) => [x.immat, x.resultat, x.statut, x.observations]) } },
    { titre: "Camions pointés sans fiche d'inspection", liste: (f.sansFiche || []).filter((x) => x.pointe).map((x) => `${x.immat}${x.chauffeurs?.length ? ` — ${x.chauffeurs.join(", ")}` : ""}`) },
    { titre: "Explication (camions sans fiche)", lignes: [["Explication du HSE", r.explicationSansFiche]] },
    { titre: "Accidents et incidents", liste: (f.accidents || []).map((a) => `${a.type}${a.camion ? ` — ${a.camion}` : ""} : ${a.description}`) },
    { titre: "Points graves des contrôles avant départ", liste: (f.controlesDepart?.graves || []).map((g) => `${g.nom}${g.vehicule ? ` (${g.vehicule})` : ""} : ${(g.points || []).join(", ")}`) },
    { titre: `Contrôles alcool et fatigue (${resume.total})`, tableau: { head: ["Heure", "Chauffeur", "Véhicule", "Alcool", "Vigilance", "Sommeil 7 h", "Remarque"],
      body: (r.controles || []).filter((c) => !c.annule).map((c) => [hhmm(c.at), `${c.nom}${c.pointe === false ? " (non pointé)" : ""}`, c.vehicule, RESULTATS_ALCOOL[c.alcool], NIVEAUX_FATIGUE[c.fatigue], c.sommeil === "oui" ? "Oui" : "Non", c.note]) } },
    { titre: "Activités", tableau: { head: ["Heure", "Activité", "Thème", "Participants", "Durée", "Lieu"],
      body: (r.activites || []).map((a) => [a.heure, TYPES_ACTIVITE[a.type]?.libelle, a.theme, a.participants || "", a.duree ? `${a.duree} min` : "", a.lieu]) } },
    { titre: "Observations", lignes: [["Observations", r.observations]] },
  ];
}

// ---------------------------------------------------------------- Rapport d'un site
function RapportSite({ date, site, onRetour, onToast, auteur, section = "", onInspections }) {
  const [lienWa, setLienWa] = useState("");
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [brouillon, setBrouillon] = useState(null);
  const [fenetre, setFenetre] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [photos, setPhotos] = useState([]);
  // Enregistrement automatique (20/12/2026) : plus de bouton « Enregistrer le brouillon » à ne pas oublier
  const dernier = useRef("");
  const [sauve, setSauve] = useState(null);
  const sectionFaite = useRef(false);
  const charger = async () => {
    setErreur("");
    try {
      const r = await appeler("rapportHseJour", { date, site });
      const b = { activites: r.rapport.activites || [], observations: r.rapport.observations || "", explicationSansFiche: r.rapport.explicationSansFiche || "" };
      dernier.current = JSON.stringify(b);
      setD(r); setPhotos(r.rapport.photos || []); setBrouillon(b);
    } catch (e) { setErreur(messageErreur(e)); }
  };
  useEffect(() => { setD(null); charger(); }, [date, site]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!brouillon || !d?.droits?.rediger) return undefined;
    const j = JSON.stringify(brouillon);
    if (j === dernier.current) return undefined;
    const t = setTimeout(async () => {
      setSauve({ etat: "encours" });
      try { await appeler("enregistrerRapportHse", { date, site, ...brouillon, auto: true }); dernier.current = j; setSauve({ etat: "ok", at: Date.now() }); }
      catch (e) { setSauve({ etat: "err", msg: messageErreur(e) }); }
    }, 1200);
    return () => clearTimeout(t);
  }, [brouillon]); // eslint-disable-line react-hooks/exhaustive-deps
  // Arrivée depuis « Ma journée » : on va droit à l'étape (et on ouvre la fenêtre du contrôle ou de l'activité)
  const allerA = (cle) => setTimeout(() => document.getElementById(`rapport-${cle}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  useEffect(() => {
    if (!d || sectionFaite.current || !section) return;
    sectionFaite.current = true;
    if (section === "controles" && d.droits.controler) setFenetre({ sorte: d.pointes?.length ? "serie" : "controle" });
    else if (section === "activites" && d.droits.rediger) setFenetre({ sorte: "activite" });
    allerA(section);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  if (erreur) return <><BoutonRetour onClick={onRetour}>Rapports du jour</BoutonRetour><p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p></>;
  if (!d || !brouillon) return <ChargementZone texte="Chargement du rapport…" />;
  const { rapport: r, faits: f, ecarts, resume, pointes, droits } = d;
  const sansFiche = (f.sansFiche || []).filter((x) => x.pointe);
  const refusees = f.inspections?.refusees || [];
  const enregistrer = async (envoyer) => {
    if (envoyer && !(await confirmer(`Envoyer le rapport HSE de ${site} du ${jour(date)} au responsable HSE pour visa ? Vous ne pourrez plus le modifier, sauf s'il vous le retourne.`, { titre: "Envoyer le rapport", ok: "Envoyer" }))) return;
    setEnvoi(true);
    try {
      await appeler("enregistrerRapportHse", { date, site, ...brouillon, envoyer });
      onToast?.(envoyer ? "Rapport envoyé au responsable HSE" : "Rapport enregistré", "ok");
      await charger();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const viser = async (decision) => {
    let motif = "";
    if (decision === "retourner") {
      motif = await demanderTexte("Que faut-il corriger ?", { titre: "Retourner le rapport", ok: "Retourner", min: 5 });
      if (!motif) return;
    } else if (!(await confirmer(`Viser le rapport HSE de ${site} du ${jour(date)} ? Il sera envoyé à la Direction, aux Opérations, à la Maintenance et au superviseur du site.`, { titre: "Viser le rapport", ok: "Viser et diffuser" }))) return;
    setEnvoi(true);
    try { await appeler("viserRapportHse", { date, site, decision, motif }); onToast?.(decision === "viser" ? "Rapport visé et diffusé" : "Rapport retourné au HSE", "ok"); await charger(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const annulerControle = async (c) => {
    const motif = await demanderTexte(`Pourquoi annuler le contrôle de ${c.nom} ?`, { titre: "Annuler un contrôle", ok: "Annuler le contrôle", min: 4 });
    if (!motif) return;
    try { await appeler("annulerControleHse", { date, site, id: c.id, motif }); await charger(); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  const fichePdf = () => ({ titre: `Rapport journalier HSE — ${site}`, sousTitre: `${jour(date)} · ${LIBELLE_STATUT[r.statut]}`, rubrique: "SERVICE HSE",
    nomFichier: `rapport-hse-${site}-${date}`, auteur,
    sections: sectionsPdf(r, f, resume),
    photos: [
      ...photos.map((p) => ({ ...p, libelle: `${CATEGORIES_PHOTO[p.categorie] || "Photo"}${p.legende ? ` — ${p.legende}` : ""}` })),
      ...(r.activites || []).flatMap((a) => [...(a.feuilles || []).map((p) => ({ ...p, libelle: `Feuille de présence — ${a.theme}` })), ...(a.photos || []).map((p) => ({ ...p, libelle: a.theme }))]),
    ] });
  const pdf = () => exporterFiche(fichePdf());
  // Envoi au groupe WhatsApp de LS (22/12/2026) : le PDF et le résumé
  const whatsapp = async () => { try { const x = await envoyerFicheWhatsApp(fichePdf()); setLienWa(x?.bloque ? x.lien : ""); if (x?.message) onToast?.(x.message); } catch (e) { onToast?.(messageErreur(e), "err"); } };
  const controles = (r.controles || []).slice().sort((a, b) => b.at - a.at);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BoutonRetour onClick={onRetour}>Rapports du jour</BoutonRetour>
        <span className="flex gap-1.5">
          <button onClick={pdf} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><Download className="w-4 h-4" /> PDF</button>
          <button onClick={whatsapp} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#128C7E] to-[#25D366] shadow-sm text-sm font-bold text-white"><IconeWhatsApp className="w-4 h-4" /> WhatsApp</button>
        </span>
      </div>
      {lienWa && <LienWhatsApp lien={lienWa} onClose={() => setLienWa("")} />}
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white/75">Rapport journalier HSE</div>
            <div className="text-xl font-black leading-tight mot-entier">{site}</div>
            <div className="text-sm font-bold text-white/90">{jour(date)}</div>
          </div>
          <PastilleStatut statut={r.statut} />
        </div>
        <div className="text-xs text-white/85 space-y-0.5">
          {r.par?.nom && <div>Rédigé par {r.par.nom}{r.envoyeLe ? ` · envoyé le ${quand(r.envoyeLe)}` : ""}</div>}
          {r.visa && <div>{r.visa.decision === "viser" ? "Visé" : "Retourné"} par {r.visa.par?.nom} le {quand(r.visa.at)}{r.visa.motif ? ` : ${r.visa.motif}` : ""}</div>}
          {r.statut !== "vise" && r.statut !== "envoye" && date === aujourdhui() && <div className="font-bold">À envoyer avant {HEURE_LIMITE_RAPPORT} h.</div>}
        </div>
      </div>
      {r.statut === "retourne" && r.visa?.motif && (
        <p className="rounded-2xl border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-800"><b>Retourné par {r.visa.par?.nom} :</b> {r.visa.motif}</p>
      )}
      {(droits.rediger || droits.controler) && (
        <div className="space-y-1">
          <div className="text-xs font-black text-[#0B1E45]">Votre rapport en 4 étapes</div>
          <ListeEtapes compact etapes={etapesJourneeHse({ rapport: { ...r, activites: brouillon.activites }, faits: d.faitsActuels || f, photos })}
            onEtape={(cle) => (cle === "inspections" && onInspections ? onInspections(date === new Date().toISOString().slice(0, 10) ? site : null) : allerA(cle))} />
        </div>
      )}

      <Carte id="rapport-inspections" titre="Ce que l'application a enregistré" Icone={ShieldCheck}>
        <p className="text-[11px] text-slate-500">Repris tout seul du pointage, des inspections, des contrôles avant départ et des saisies de la Maintenance : rien à ressaisir.</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <Tuile libelle="Personnes pointées" valeur={f.personnes?.pointes ?? 0} sous={`${f.personnes?.auTravail ?? 0} au travail · ${f.personnes?.nuit ?? 0} de nuit`} Icone={Users} />
          <Tuile libelle="Inspections HSE" valeur={f.inspections?.total ?? 0} sous={`${f.inspections?.acceptees ?? 0} acceptée(s)`} Icone={ClipboardCheck} teinte="vert" />
          <Tuile libelle="Véhicules refusés" valeur={refusees.length} Icone={Ban} alerte={refusees.length > 0} />
          <Tuile libelle="Camions pointés sans fiche" valeur={sansFiche.length} Icone={Truck} alerte={sansFiche.length > 0} />
          <Tuile libelle="Points graves avant départ" valeur={(f.controlesDepart?.graves || []).length} sous={`${f.controlesDepart?.reponses ?? 0} réponse(s)`} Icone={AlertTriangle} alerte={(f.controlesDepart?.graves || []).length > 0} />
          <Tuile libelle="Accidents et incidents" valeur={(f.accidents || []).length} Icone={Siren} alerte={(f.accidents || []).length > 0} />
        </div>
        {refusees.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-black text-red-700">Véhicules refusés à l'inspection</div>
            {refusees.map((x) => (
              <div key={x.immat} className="rounded-2xl border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm">
                <div className="font-black text-slate-900">{x.immat} <span className="text-xs font-bold text-red-700">· note {x.resultat || "?"} · {x.statut === "refus_attente" ? "attend la décision de la Direction" : x.statut === "refus_confirme" ? "bloqué" : "refus levé"}</span></div>
                {x.observations && <div className="text-xs text-slate-700 mot-entier">{x.observations}</div>}
              </div>
            ))}
          </div>
        )}
        {sansFiche.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-black text-red-700">Camions pointés par un chauffeur sans fiche d'inspection</div>
            <div className="flex flex-wrap gap-1.5">
              {sansFiche.map((x) => <span key={x.immat} className="px-2 py-1 rounded-full bg-red-50 border border-red-200 text-xs font-bold text-red-800">{x.immat}{x.chauffeurs?.length ? ` · ${x.chauffeurs.join(", ")}` : ""}</span>)}
            </div>
          </div>
        )}
        {(f.accidents || []).length > 0 && <ul className="text-sm space-y-1">{f.accidents.map((a, i) => <li key={i} className="rounded-xl bg-red-50 px-3 py-2"><b>{a.type}</b>{a.camion ? ` — ${a.camion}` : ""} : {a.description}</li>)}</ul>}
        {(f.controlesDepart?.graves || []).length > 0 && <ul className="text-sm space-y-1">{f.controlesDepart.graves.map((g, i) => <li key={i} className="rounded-xl bg-amber-50 px-3 py-2"><b>{g.nom}</b>{g.vehicule ? ` (${g.vehicule})` : ""} : {(g.points || []).join(", ")}</li>)}</ul>}
      </Carte>

      <Carte id="rapport-controles" titre={`2. Contrôles alcool et fatigue (${resume.total})`} Icone={Wine}>
        <div className="grid grid-cols-3 gap-2">
          <Tuile libelle="Négatifs" valeur={resume.negatifs} Icone={CheckCircle2} teinte="vert" />
          <Tuile libelle="Positifs ou refus" valeur={resume.positifs + resume.refus} Icone={Ban} alerte={resume.positifs + resume.refus > 0} />
          <Tuile libelle="Fatigués / sommeil court" valeur={resume.fatigues + resume.sommeilCourt} Icone={Moon} alerte={resume.fatigues + resume.sommeilCourt > 0} />
        </div>
        {droits.controler && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button onClick={() => setFenetre({ sorte: "serie" })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2 px-2 text-center">
              <ListChecks className="w-5 h-5 shrink-0" /> Contrôler à la suite
            </button>
            <button onClick={() => setFenetre({ sorte: "controle" })} className="w-full py-3 rounded-2xl border-2 border-ls-orange-300 bg-white text-ls-orange-700 font-black flex items-center justify-center gap-2 px-2 text-center">
              <Plus className="w-5 h-5 shrink-0" /> Une seule personne
            </button>
          </div>
        )}
        {controles.length ? (
          <ul className="space-y-1.5">
            {controles.map((c) => (
              <li key={c.id} className={`rounded-2xl border px-3 py-2 text-sm ${c.annule ? "border-slate-200 bg-slate-50 opacity-60" : c.alcool !== "negatif" ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
                <div className="flex items-start gap-2">
                  <span className="text-xs font-black text-ls-blue-700 font-chiffres tabular-nums pt-0.5">{hhmm(c.at)}</span>
                  <div className="flex-1 min-w-0">
                    <div className={`font-black text-slate-900 mot-entier ${c.annule ? "line-through" : ""}`}>{c.nom}{c.vehicule ? <span className="font-bold text-slate-500"> · {c.vehicule}</span> : null}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${STYLE_ALCOOL[c.alcool]}`}>Alcool : {RESULTATS_ALCOOL[c.alcool]}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${STYLE_FATIGUE[c.fatigue]}`}>{NIVEAUX_FATIGUE[c.fatigue]}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${c.sommeil === "non" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>Sommeil 7 h : {c.sommeil === "oui" ? "oui" : "non"}</span>
                      {c.pointe === false && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">Non pointé sur le site</span>}
                    </div>
                    {c.note && <div className="text-xs text-slate-600 mt-1 mot-entier">{c.note}</div>}
                    {c.annule && <div className="text-[11px] text-slate-500 mt-1">Annulé par {c.annule.par?.nom} : {c.annule.motif}</div>}
                  </div>
                  {droits.controler && !c.annule && <button onClick={() => annulerControle(c)} className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0" aria-label="Annuler le contrôle"><Trash2 className="w-4 h-4" /></button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucun contrôle saisi.</p>}
        {(ecarts.sansAlcootest || []).length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs">
            <div className="font-black text-amber-800 mb-1">Au volant sans contrôle ({ecarts.sansAlcootest.length})</div>
            <div className="text-amber-900 mot-entier">{ecarts.sansAlcootest.map((x) => `${x.nom}${x.vehicule ? ` (${x.vehicule})` : ""}`).join(" · ")}</div>
          </div>
        )}
      </Carte>

      <Carte id="rapport-activites" titre={`3. Mes activités (${brouillon.activites.length})`} Icone={ClipboardCheck}>
        {brouillon.activites.length ? (
          <ul className="space-y-2">
            {brouillon.activites.map((a, i) => (
              <li key={a.id} className="rounded-2xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white px-3 py-2 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-ls-blue-700">{TYPES_ACTIVITE[a.type]?.libelle}{a.heure ? ` · ${a.heure}` : ""}{a.lieu ? ` · ${a.lieu}` : ""}</div>
                    <div className="font-black text-slate-900 mot-entier">{a.theme}</div>
                    {(a.participants > 0 || a.duree > 0) && <div className="text-xs text-slate-600">{a.participants ? `${a.participants} participant(s)` : ""}{a.participants && a.duree ? " · " : ""}{a.duree ? `${a.duree} min` : ""}</div>}
                  </div>
                  {droits.rediger && (
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => setFenetre({ sorte: "activite", index: i })} className="w-8 h-8 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center" aria-label="Modifier"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setBrouillon({ ...brouillon, activites: brouillon.activites.filter((_, j) => j !== i) })} className="w-8 h-8 rounded-full bg-red-50 text-red-600 flex items-center justify-center" aria-label="Retirer"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  )}
                </div>
                {a.texte && <p className="text-xs text-slate-700 mot-entier">{a.texte}</p>}
                <Vignettes photos={[...(a.feuilles || []), ...(a.photos || [])]} />
              </li>
            ))}
          </ul>
        ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucune activité.</p>}
        {droits.rediger && (
          <button onClick={() => setFenetre({ sorte: "activite" })} className="w-full py-3 rounded-2xl border-2 border-dashed border-ls-blue-300 bg-ls-blue-50 text-ls-blue-700 font-black flex items-center justify-center gap-2">
            <Plus className="w-5 h-5" /> Ajouter une activité
          </button>
        )}
      </Carte>

      <PhotosDuJour date={date} site={site} photos={photos} peutModifier={!!droits.photos} onChange={setPhotos} onToast={onToast} />

      <Carte titre="Observations" Icone={MessageSquareText}>
        {sansFiche.length > 0 && (
          <Champ label={`Pourquoi ${sansFiche.length} camion(s) ont travaillé sans fiche d'inspection ?`} requis>
            {droits.rediger
              ? <ListeOuTexte value={brouillon.explicationSansFiche} onChange={(v) => setBrouillon({ ...brouillon, explicationSansFiche: v })} options={RAISONS_SANS_FICHE} label="Raison" autreLibelle="Autre raison (à écrire)" placeholder="Écrivez la raison" />
              : <p className="text-sm text-slate-700">{brouillon.explicationSansFiche || "—"}</p>}
          </Champ>
        )}
        <Champ label="Observations du jour">
          {droits.rediger && (
            <div className="flex flex-wrap gap-1.5 mb-1.5">
              {OBSERVATIONS_RAPIDES.map((o) => {
                const deja = brouillon.observations.includes(o);
                return (
                  <button key={o} type="button" disabled={deja} onClick={() => setBrouillon((b) => ({ ...b, observations: `${b.observations.trim()}${b.observations.trim() ? " " : ""}${o}` }))}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${deja ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-white border-slate-200 text-ls-blue-700"}`}>
                    {deja ? "✓ " : "+ "}{o}
                  </button>
                );
              })}
            </div>
          )}
          <textarea rows={3} disabled={!droits.rediger} className={classeChamp} value={brouillon.observations} onChange={(e) => setBrouillon({ ...brouillon, observations: e.target.value })} placeholder="Touchez les phrases ci-dessus, ou écrivez." />
        </Champ>
      </Carte>

      {droits.rediger && (
        <div id="rapport-envoi" className="scroll-mt-4 rounded-3xl border-2 border-ls-blue-200 bg-ls-blue-50/60 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-black text-[#0B1E45]"><Send className="w-4 h-4 text-ls-blue-600" />4. Envoyer mon rapport</div>
          <p className={`text-xs font-bold ${sauve?.etat === "err" ? "text-red-700" : "text-slate-600"}`}>
            {sauve?.etat === "encours" ? "Enregistrement…" : sauve?.etat === "err" ? `Pas encore enregistré : ${sauve.msg}` : sauve?.etat === "ok" ? `✓ Enregistré automatiquement à ${hhmm(sauve.at)}` : "Tout ce que vous ajoutez est enregistré automatiquement."}
            {" "}Quand tout est fait, envoyez le rapport à M. ANKRA{date === aujourdhui() ? ` avant ${HEURE_LIMITE_RAPPORT} h` : ""}.
          </p>
          <button disabled={envoi} onClick={() => enregistrer(true)} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-base flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
            <Send className="w-5 h-5" /> Envoyer mon rapport
          </button>
          {sauve?.etat === "err" && <button disabled={envoi} onClick={() => enregistrer(false)} className="w-full py-2.5 rounded-2xl bg-white border-2 border-ls-blue-200 text-ls-blue-700 font-black">Réessayer d'enregistrer</button>}
        </div>
      )}
      {droits.viser && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button disabled={envoi} onClick={() => viser("retourner")} className="py-3 rounded-2xl bg-white border-2 border-red-200 text-red-700 font-black flex items-center justify-center gap-2"><Undo2 className="w-5 h-5" /> Retourner au HSE</button>
          <button disabled={envoi} onClick={() => viser("viser")} className="py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><CheckCircle2 className="w-5 h-5" /> Viser et diffuser</button>
        </div>
      )}
      {(r.histo || []).length > 0 && (
        <Carte titre="Historique" Icone={Clock}>
          <ul className="space-y-1 text-xs text-slate-600">{r.histo.slice().reverse().map((h, i) => <li key={i}><b>{quand(h.at)}</b> · {h.par?.nom} · {h.action}</li>)}</ul>
        </Carte>
      )}

      {fenetre?.sorte === "activite" && (
        <FenetreActivite initiale={fenetre.index != null ? brouillon.activites[fenetre.index] : null} onClose={() => setFenetre(null)}
          onValider={(a) => {
            const l = [...brouillon.activites];
            if (fenetre.index != null) l[fenetre.index] = a; else l.push(a);
            setBrouillon({ ...brouillon, activites: l }); setFenetre(null);
          }} />
      )}
      {fenetre?.sorte === "serie" && (
        <FenetreControlesSerie date={date} site={site} pointes={pointes} controles={r.controles} onToast={onToast} onClose={() => { setFenetre(null); charger(); }} />
      )}
      {fenetre?.sorte === "controle" && (
        <FenetreControle date={date} site={site} pointes={pointes} onToast={onToast} onClose={() => setFenetre(null)} onFait={() => { setFenetre(null); charger(); }} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Liste des rapports du jour

export default function RapportJourHse({ session, onToast, onInspections }) {
  const lienDate = useMemo(() => consommerLien("date"), []);
  const [galerie, setGalerie] = useState(false);
  const lienSite = useMemo(() => consommerLien("site"), []);
  const [date, setDate] = useState(lienDate && lienDate <= aujourdhui() ? lienDate : aujourdhui());
  const [site, setSite] = useState(lienSite || "");
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState("");
  const [autre, setAutre] = useState("");
  const [section, setSection] = useState("");
  useEffect(() => {
    if (site) return;
    let fini = false;
    setListe(null); setErreur("");
    appeler("rapportsHseJour", { date }).then((r) => !fini && setListe(r)).catch((e) => !fini && setErreur(messageErreur(e)));
    return () => { fini = true; };
  }, [date, site]);
  // Lien rapide : dès que la liste est lue, ouvrir le rapport de son site du jour
  useEffect(() => {
    if (!liste) return;
    let direct = null;
    try {
      const v = sessionStorage.getItem(CLE_RAPPORT_DIRECT);
      if (v) { direct = v === "1" ? {} : JSON.parse(v); sessionStorage.removeItem(CLE_RAPPORT_DIRECT); }
    } catch { /* rien */ }
    const cible = direct && (direct.site || liste.monSite);
    if (cible) { retenirSite(cible); setSection(direct.section || ""); setSite(cible); }
  }, [liste]);
  const auteur = session?.nom || "";
  if (galerie) return <GaleriePhotosHse onRetour={() => setGalerie(false)} />;
  if (site) return <RapportSite date={date} site={site} auteur={auteur} section={section} onInspections={onInspections} onToast={onToast} onRetour={() => { setSite(""); setSection(""); }} />;
  const ouvrir = (s) => { retenirSite(s); setSite(s); };
  const autres = (liste?.sitesPointes || []).filter((s) => !(liste?.sites || []).some((x) => x.site === s));
  const prefere = sitePrefere();
  return (
    <div className="space-y-4">
      <BarreDate date={date} onChange={setDate} />
      {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold px-3 py-2">{erreur}</p>}
      {!liste && !erreur && <ChargementZone texte="Chargement des rapports…" />}
      {liste && (
        <>
          {liste.rediger && date === aujourdhui() && (liste.monSite ? (
            <button onClick={() => ouvrir(liste.monSite)} className="w-full text-left rounded-3xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white p-4 shadow-lg flex items-center gap-3">
              <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><Zap className="w-6 h-6" /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-lg font-black leading-tight">Faire mon rapport du jour</span>
                <span className="block text-sm font-bold text-white/90 mot-entier">{liste.monSite} · activités, photos, contrôles des chauffeurs</span>
              </span>
              <ChevronRight className="w-6 h-6 shrink-0" />
            </button>
          ) : (
            <p className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm px-3 py-2">Vous n'êtes pas encore pointé(e) sur un site aujourd'hui : pointez votre arrivée, ou choisissez le site ci-dessous.</p>
          ))}
          <button onClick={() => setGalerie(true)} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 flex items-center gap-3 text-left">
            <span className="w-10 h-10 rounded-xl bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center shrink-0"><Share2 className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0"><b className="block text-sm text-slate-900">Photos pour les réseaux sociaux</b><span className="block text-xs text-slate-500">Toutes les photos des rapports HSE, à enregistrer et partager</span></span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
          {liste.aViser.length > 0 && (
            <Carte titre={`À viser par vous (${liste.aViser.length})`} Icone={CheckCircle2}>
              <ul className="space-y-2">
                {liste.aViser.map((x) => (
                  <li key={x.id}><button onClick={() => { setDate(x.date); ouvrir(x.site); }} className="w-full text-left rounded-2xl border-l-4 border-ls-blue-500 border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-ls-blue-600 shrink-0" />
                    <span className="flex-1 min-w-0"><b className="block text-sm text-slate-900 mot-entier">{x.site} · {jour(x.date)}</b><span className="text-xs text-slate-500">Envoyé par {x.par} le {quand(x.envoyeLe)}</span></span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button></li>
                ))}
              </ul>
            </Carte>
          )}
          <Carte titre={`Rapports du ${jour(date)}`} Icone={FileText}>
            {liste.sites.length ? (
              <ul className="space-y-2">
                {liste.sites.slice().sort((a, b) => (b.site === prefere) - (a.site === prefere)).map((x) => (
                  <li key={x.site}><button onClick={() => ouvrir(x.site)} className="w-full text-left rounded-2xl border border-slate-200 bg-white px-3 py-2.5 flex items-center gap-3 shadow-sm">
                    <span className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><MapPin className="w-5 h-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-black text-sm text-slate-900 mot-entier">{x.site}</span>
                      <span className="block text-xs text-slate-500 mot-entier">{x.par || x.auteurs.map((a) => a.nom).join(", ") || "HSE"} · {x.controles} contrôle(s) · {x.activites} activité(s)</span>
                    </span>
                    <PastilleStatut statut={x.statut} />
                  </button></li>
                ))}
              </ul>
            ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucun compte HSE pointé sur un site ce jour-là.</p>}
            {autres.length > 0 && (
              <div className="flex gap-2 items-end">
                <div className="flex-1 min-w-0">
                  <Champ label="Ouvrir le rapport d'un autre site" Icone={MapPin}>
                    <Select value={autre} onChange={(e) => setAutre(e.target.value)} aria-label="Autre site" className={classeChamp}>
                      <option value="">— Choisir —</option>
                      {autres.map((s) => <option key={s} value={s}>{s}</option>)}
                    </Select>
                  </Champ>
                </div>
                <button disabled={!autre} onClick={() => ouvrir(autre)} className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Ouvrir</button>
              </div>
            )}
            <p className="text-[11px] text-slate-500">Un rapport est attendu sur chaque site où un compte HSE est pointé au travail. Rappel à {HEURE_LIMITE_RAPPORT - 1} h, alerte à la Direction et au responsable HSE s'il n'est pas envoyé à {HEURE_LIMITE_RAPPORT} h.</p>
          </Carte>
        </>
      )}
    </div>
  );
}
