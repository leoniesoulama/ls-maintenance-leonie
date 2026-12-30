// =============================================================
// Test en ligne d'un candidat (v594, Mme SOULAMA, 27/12/2026) : « Je suis candidat » à l'entrée de l'application.
// 1. Code donné par la RH  2. Nom, n° de CNI, téléphone  3. Photo prise avec l'appareil photo + localisation
// 4. Le test (QCM, tests visuels avec image, réponses écrites), minuté  5. « Test envoyé » (ni note ni bonnes réponses).
// Sans compte : commandes testCandidatOuvrir / testCandidatEnvoyer (functions/rh-tests-en-ligne.js).
// Les réponses sont gardées sur le téléphone pendant le test (rechargement, coupure du réseau).
// v596 : questions orales (le candidat répond à voix haute, une seule fois ; le micro est essayé avant le test).
// =============================================================
import React, { useEffect, useRef, useState } from "react";
import { KeyRound, User, Camera, MapPin, Clock, ChevronLeft, ChevronRight, Send, CheckCircle2, AlertTriangle, Loader2, ClipboardCheck, ZoomIn, X, ShieldAlert, PhoneOff, Ban, Mic, Square, RefreshCw } from "lucide-react";
import { FondPhoto } from "../AccueilProfils";
import Logo from "../Logo";
import { BoutonRetour } from "../habillage";
import { appeler, messageErreur } from "../session";
import { peutEnregistrer, essaiMicro, demarrer, enBase64, morceaux } from "./enregistreur";

/** Réponses orales enregistrées mais pas encore arrivées (réseau coupé) : renvoyées avant l'envoi du test */
const ORAUX_A_ENVOYER = new Map();

const CLE = "ls-test-candidat";
const lireEtat = () => { try { return JSON.parse(sessionStorage.getItem(CLE) || "null"); } catch { return null; } };
const garderEtat = (v) => { try { v ? sessionStorage.setItem(CLE, JSON.stringify(v)) : sessionStorage.removeItem(CLE); } catch { /* stockage plein */ } };
const LETTRES = "ABCDEF";

/** Photo réduite (720 px, JPEG) envoyée au serveur avec l'ouverture du test */
async function photoReduite(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
    const r = Math.min(1, 720 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.75);
  } finally { URL.revokeObjectURL(url); }
}

const Carte = ({ children, className = "" }) => <div className={`w-full rounded-3xl bg-white p-4 shadow-xl space-y-3 ${className}`}>{children}</div>;
const Titre = ({ Icone, n, children, sous }) => (
  <div className="flex items-start gap-3">
    <span className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0"><Icone className="w-5 h-5" /></span>
    <div className="min-w-0"><p className="text-[11px] font-bold text-purple-700">{n}</p><h2 className="text-[15px] font-black text-[#0B1E45] leading-tight">{children}</h2>
      {sous && <p className="text-xs text-slate-500 mt-0.5">{sous}</p>}</div>
  </div>
);
const champ = "w-full rounded-xl border border-slate-300 px-3 py-3 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-purple-400";
const BoutonPrincipal = ({ children, ...p }) => (
  <button {...p} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-black flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">{children}</button>
);
const Erreur = ({ texte }) => (texte ? <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{texte}</p> : null);

export default function TestCandidat({ version, onRetour }) {
  const [etat, setEtat] = useState(() => lireEtat());
  const [etape, setEtape] = useState(() => (lireEtat()?.passageId ? "test" : "code"));
  const [code, setCode] = useState("");
  const [id, setId] = useState({ nom: "", cni: "", telephone: "" });
  const [photo, setPhoto] = useState(null);
  const [gps, setGps] = useState(null);
  const [gpsEtat, setGpsEtat] = useState("");
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [regles, setRegles] = useState(false);
  const [sorti, setSorti] = useState(false);
  const [info, setInfo] = useState(null);
  const [micro, setMicro] = useState(false);

  const maj = (m) => setEtat((e) => { const n = { ...e, ...(typeof m === "function" ? m(e) : m) }; garderEtat(n); return n; });
  const verifierCode = async () => {
    setOccupe(true); setErreur("");
    try { setInfo(await appeler("testCandidatInfo", { code })); setEtape("identite"); }
    catch (e) { setErreur(messageErreur(e)); }
    setOccupe(false);
  };

  const localiser = () => {
    setGpsEtat("recherche"); setErreur("");
    if (!navigator.geolocation) { setGpsEtat("refus"); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }); setGpsEtat("ok"); },
      () => setGpsEtat("refus"),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  };
  const choisirPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setPhoto(await photoReduite(f)); setErreur(""); } catch { setErreur("Photo illisible : reprenez-la."); }
  };
  const commencer = async () => {
    setOccupe(true); setErreur("");
    try {
      const r = await appeler("testCandidatOuvrir", { code, ...id, photo, gps });
      const n = { ...r, reponses: lireEtat()?.passageId === r.passageId ? lireEtat().reponses : {}, idx: 0 };
      garderEtat(n); setEtat(n); setEtape("test");
    } catch (e) { setErreur(messageErreur(e)); }
    setOccupe(false);
  };
  const recommencer = () => { garderEtat(null); setEtat(null); onRetour(); };

  if (etape === "fin") {
    return (
      <FondPhoto>
        <Carte className="max-w-md text-center">
          {!sorti && <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />}
          {sorti ? <>
            <Ban className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="text-xl font-black text-[#0B1E45]">Test terminé</h1>
            <p className="text-sm text-slate-600">Vous avez quitté l'application pendant le test : il est terminé, comme prévu dans les règles. Les réponses déjà données ont été envoyées. La personne des ressources humaines de LS Logistic & Transport vous contactera.</p>
          </> : <>
            <h1 className="text-xl font-black text-[#0B1E45]">Test envoyé</h1>
            <p className="text-sm text-slate-600">Merci. Vos réponses sont bien arrivées. La personne des ressources humaines de LS Logistic & Transport vous contactera.</p>
          </>}
          <BoutonPrincipal onClick={recommencer}>Terminer</BoutonPrincipal>
        </Carte>
      </FondPhoto>
    );
  }
  if (etape === "test" && etat?.passageId) return <Epreuve etat={etat} maj={maj} onEnvoye={(s) => { garderEtat(null); setEtat(null); setSorti(!!s); setEtape("fin"); }} />;

  const identiteOk = id.nom.trim().split(/\s+/).length >= 2 && id.cni.replace(/[^A-Za-z0-9]/g, "").length >= 5 && id.telephone.replace(/\D/g, "").length === 10;
  return (
    <FondPhoto>
      <div className="w-full max-w-md space-y-3">
        <div className="flex items-center gap-3">
          <span className="bg-white/95 rounded-2xl p-2 shadow-lg"><Logo size={40} /></span>
          <div className="text-white min-w-0">
            <p className="text-[11px] font-black tracking-[0.2em] text-ls-orange-300">LS LOGISTIC & TRANSPORT</p>
            <h1 className="text-xl font-black leading-tight">Test de recrutement</h1>
          </div>
        </div>
        <BoutonRetour onClick={etape === "code" ? onRetour : () => setEtape(etape === "photo" ? "identite" : "code")}>{etape === "code" ? "Accueil" : "Retour"}</BoutonRetour>

        {etape === "code" && <Carte>
          <Titre Icone={KeyRound} n="Étape 1 sur 3" sous="La personne des ressources humaines vous donne un code à 6 chiffres.">Code du test</Titre>
          <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000" aria-label="Code du test" className={`${champ} text-center text-3xl font-black tracking-[0.4em] font-chiffres`} />
          <Erreur texte={erreur} />
          <BoutonPrincipal disabled={code.length !== 6 || occupe} onClick={verifierCode}>{occupe ? <Loader2 className="w-5 h-5 animate-spin" /> : null}Continuer <ChevronRight className="w-5 h-5" /></BoutonPrincipal>
        </Carte>}

        {etape === "identite" && <Carte>
          <Titre Icone={User} n="Étape 2 sur 3" sous="Écrivez comme sur votre pièce d'identité.">Qui êtes-vous ?</Titre>
          {info && <p className="rounded-xl bg-purple-50 border border-purple-200 p-2 text-xs text-purple-900"><b>{info.titre}</b> · {info.nbQuestions} questions · {info.dureeMin} min{info.oral ? ` · dont ${info.oral} à l'oral (micro)` : ""}</p>}
          <label className="block"><span className="text-xs font-bold text-[#0B1E45]">Nom et prénoms</span>
            <input value={id.nom} onChange={(e) => setId({ ...id, nom: e.target.value })} autoComplete="name" className={champ} placeholder="Ex. KOUASSI JEAN MARC" /></label>
          <label className="block"><span className="text-xs font-bold text-[#0B1E45]">N° de votre CNI (ou autre pièce d'identité)</span>
            <input value={id.cni} onChange={(e) => setId({ ...id, cni: e.target.value.toUpperCase() })} className={champ} autoComplete="off" /></label>
          <label className="block"><span className="text-xs font-bold text-[#0B1E45]">Numéro de téléphone</span>
            <input value={id.telephone} onChange={(e) => setId({ ...id, telephone: e.target.value.replace(/\D/g, "").slice(0, 10) })} inputMode="tel" autoComplete="tel" className={`${champ} font-chiffres`} placeholder="07 00 00 00 00" /></label>
          <BoutonPrincipal disabled={!identiteOk} onClick={() => setEtape("photo")}>Continuer <ChevronRight className="w-5 h-5" /></BoutonPrincipal>
        </Carte>}

        {etape === "photo" && <Carte>
          <Titre Icone={Camera} n="Étape 3 sur 3" sous={info?.oral ? "Votre photo, votre position et le micro sont obligatoires." : "Votre photo et votre position sont obligatoires."}>Photo et localisation</Titre>
          <label className="block cursor-pointer">
            <input type="file" accept="image/*" capture="user" data-camera-seule className="hidden" onChange={choisirPhoto} />
            {photo
              ? <span className="flex items-center gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-2"><img src={photo} alt="Votre photo" className="w-20 h-20 rounded-xl object-cover" /><span className="text-sm font-bold text-emerald-800">Photo prise · toucher pour la reprendre</span></span>
              : <span className="flex flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-purple-300 bg-purple-50 p-5 text-purple-800 font-bold"><Camera className="w-8 h-8" />Prendre ma photo</span>}
          </label>
          <button onClick={localiser} className={`w-full rounded-2xl p-3 flex items-center gap-3 border-2 text-left ${gpsEtat === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : gpsEtat === "refus" ? "border-red-300 bg-red-50 text-red-800" : "border-dashed border-purple-300 bg-purple-50 text-purple-800"}`}>
            {gpsEtat === "recherche" ? <Loader2 className="w-6 h-6 animate-spin shrink-0" /> : <MapPin className="w-6 h-6 shrink-0" />}
            <span className="text-sm font-bold">{gpsEtat === "ok" ? "Position enregistrée" : gpsEtat === "recherche" ? "Recherche de votre position…" : gpsEtat === "refus" ? "Localisation refusée ou introuvable : activez-la dans le téléphone, puis touchez ici" : "Activer ma localisation"}</span>
          </button>
          {info?.oral > 0 && <EssaiMicro ok={micro} onOk={setMicro} />}
          <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 space-y-2">
            <p className="font-black text-red-800 flex items-center gap-2"><ShieldAlert className="w-5 h-5 shrink-0" />Règles du test : à lire</p>
            <ul className="text-sm text-red-900 space-y-1.5">
              <li className="flex gap-2"><Clock className="w-4 h-4 shrink-0 mt-0.5" />Le test est minuté : le temps commence dès que vous touchez « Commencer le test ».</li>
              <li className="flex gap-2"><Ban className="w-4 h-4 shrink-0 mt-0.5" />Interdit de sortir de l'application pendant le test : pas de Google, pas d'autre site, pas d'intelligence artificielle (ChatGPT ou autre), pas de message pour demander les réponses.</li>
              <li className="flex gap-2"><X className="w-4 h-4 shrink-0 mt-0.5" /><span><b>Dès que vous sortez de l'application, le test se ferme et il est terminé.</b> Les réponses déjà données sont envoyées, les autres sont perdues.</span></li>
              {info?.oral > 0 && <li className="flex gap-2"><Mic className="w-4 h-4 shrink-0 mt-0.5" /><span>Questions orales : vous répondez à voix haute, <b>une seule fois</b>. L'enregistrement commence quand vous touchez le bouton. Mettez-vous dans un endroit calme et parlez clairement.</span></li>}
              <li className="flex gap-2"><PhoneOff className="w-4 h-4 shrink-0 mt-0.5" />Nous vous recommandons de ne pas décrocher d'appel pendant le test : mettez le téléphone en mode silencieux ou « Ne pas déranger » avant de commencer.</li>
            </ul>
            <label className="flex items-start gap-2 rounded-xl bg-white border border-red-200 p-2 cursor-pointer">
              <input type="checkbox" checked={regles} onChange={(e) => setRegles(e.target.checked)} className="w-5 h-5 mt-0.5 accent-red-600" />
              <span className="text-sm font-bold text-[#0B1E45]">J'ai lu et j'accepte : si je sors de l'application, mon test est terminé.</span>
            </label>
          </div>
          <Erreur texte={erreur} />
          <BoutonPrincipal disabled={!photo || !gps || !regles || occupe || (info?.oral > 0 && !micro)} onClick={commencer}>{occupe ? <Loader2 className="w-5 h-5 animate-spin" /> : <ClipboardCheck className="w-5 h-5" />} Commencer le test</BoutonPrincipal>
        </Carte>}
        <p className="text-center text-[11px] text-white/60">{version}</p>
      </div>
    </FondPhoto>
  );
}

function Epreuve({ etat, maj, onEnvoye }) {
  const { questions = [], titre, consignes, finPrevue } = etat;
  const [idx, setIdx] = useState(Math.min(etat.idx || 0, Math.max(0, questions.length - 1)));
  const [reste, setReste] = useState(() => finPrevue - Date.now());
  const [revue, setRevue] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const envoye = useRef(false);
  const reponses = etat.reponses || {};
  const oraux = etat.oraux || {};
  const q = questions[idx];
  const [enregistrement, setEnregistrement] = useState(false);
  const arretRef = useRef(null); // arrête l'enregistrement en cours (et l'envoie)
  const envoisRef = useRef(new Map()); // question → envoi en cours
  const majOral = (qid, statut) => maj((e) => ({ oraux: { ...(e.oraux || {}), [qid]: statut } }));
  const envoyerOral = (qid, d) => {
    if (envoisRef.current.has(qid)) return envoisRef.current.get(qid);
    const pr = (async () => {
      const parts = morceaux(d.b64);
      for (let i = 0; i < parts.length; i++) {
        await appeler("testCandidatOral", { passageId: etat.passageId, jeton: etat.jeton, questionId: qid, envoi: d.envoi, mime: d.mime, parties: parts.length, partie: i, morceau: parts[i],
          ...(i === parts.length - 1 ? { niveaux: d.niveaux, reflexion: d.reflexion } : {}) });
      }
    })();
    envoisRef.current.set(qid, pr);
    pr.then(() => { ORAUX_A_ENVOYER.delete(qid); majOral(qid, "envoye"); }, () => majOral(qid, "a_envoyer")).finally(() => envoisRef.current.delete(qid));
    return pr;
  };
  // Première fois qu'une question orale s'affiche : temps de lecture avant d'enregistrer
  useEffect(() => { if (q?.type === "oral" && !etat.vues?.[q.id]) maj((e) => ({ vues: { ...(e.vues || {}), [q.id]: Date.now() } })); }, [q?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reponsesRef = useRef(reponses);
  reponsesRef.current = reponses;
  const envoyer = async (sortie = etat.sortie || null) => {
    if (envoye.current) return;
    envoye.current = true; setEnvoi(true); setErreur("");
    // Réponses orales : on arrête l'enregistrement en cours et on attend les envois (25 s au plus)
    try { if (arretRef.current) await Promise.race([arretRef.current(), new Promise((r) => setTimeout(r, 25000))]); } catch { /* envoi raté : gardé */ }
    for (const [qid, d] of ORAUX_A_ENVOYER) if (!envoisRef.current.has(qid)) envoyerOral(qid, d).catch(() => {});
    const enCours = [...envoisRef.current.values()];
    if (enCours.length) await Promise.race([Promise.allSettled(enCours), new Promise((r) => setTimeout(r, 25000))]);
    try { await appeler("testCandidatEnvoyer", { passageId: etat.passageId, jeton: etat.jeton, reponses: reponsesRef.current, ...(sortie ? { sortie } : {}) }); window.__lsTestCandidatEnCours = false; onEnvoye(sortie); }
    catch (e) { envoye.current = false; setErreur(`${messageErreur(e)} Vos réponses sont gardées : touchez « Envoyer » de nouveau.`); }
    setEnvoi(false);
  };
  // Sortie de l'application (autre application, Google, appel décroché, écran éteint, rechargement) : le test est terminé (v595)
  const sortieRef = useRef(etat.sortie || null);
  const quitter = (raison) => {
    if (envoye.current || (raison === "retour" && !sortieRef.current)) return;
    if (!sortieRef.current) { sortieRef.current = { raison, at: Date.now() }; maj({ sortie: sortieRef.current }); }
    envoyer(sortieRef.current);
  };
  useEffect(() => {
    window.__lsTestCandidatEnCours = true;
    // La page a été rechargée ou rouverte pendant le test : c'est une sortie
    if (etat.demarre && !etat.sortie) quitter("rechargement");
    else if (etat.sortie) envoyer(etat.sortie);
    else maj({ demarre: true });
    // Caché : test terminé ; de retour : nouvel essai d'envoi si le réseau avait manqué
    const cache = () => quitter(document.visibilityState === "hidden" ? "sortie" : "retour");
    const part = () => quitter("fermeture");
    document.addEventListener("visibilitychange", cache);
    window.addEventListener("pagehide", part);
    return () => { document.removeEventListener("visibilitychange", cache); window.removeEventListener("pagehide", part); window.__lsTestCandidatEnCours = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setInterval(() => setReste(finPrevue - Date.now()), 1000);
    return () => clearInterval(t);
  }, [finPrevue]);
  useEffect(() => { if (reste <= 0 && !envoye.current) envoyer(null); }, [reste <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { maj({ idx }); }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  const repondre = (v) => maj({ reponses: { ...reponses, [q.id]: v } });
  const estRepondue = (x) => (x.type === "oral" ? oraux[x.id] === "envoye" || oraux[x.id] === "a_envoyer"
    : reponses[x.id] && (x.type === "ecrit" ? String(reponses[x.id].texte || "").trim() : Number.isInteger(reponses[x.id].choix)));
  const repondues = questions.filter(estRepondue).length;
  const sec = Math.max(0, Math.floor(reste / 1000));
  const horloge = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="sticky top-0 z-10 bg-[#0B1E45] text-white px-4 py-3 shadow">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="min-w-0 flex-1"><p className="text-[11px] text-white/70">Test de recrutement · LS Logistic & Transport</p><p className="font-black leading-tight mot-entier">{titre}</p></div>
          <span className={`rounded-full px-3 py-1.5 font-chiffres font-black text-lg flex items-center gap-1.5 ${sec < 120 ? "bg-red-600" : "bg-white/15"}`}><Clock className="w-4 h-4" />{horloge}</span>
        </div>
        <p className="max-w-2xl mx-auto mt-1 text-[11px] font-bold text-ls-orange-300 flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" />Ne quittez pas l'application : si vous sortez, le test est terminé.</p>
        <div className="max-w-2xl mx-auto mt-2 h-1.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full bg-ls-orange-500" style={{ width: `${questions.length ? (repondues / questions.length) * 100 : 0}%` }} /></div>
      </div>
      <div className="max-w-2xl mx-auto p-4 space-y-3">
        {consignes && idx === 0 && !revue && <p className="rounded-2xl bg-purple-50 border border-purple-200 p-3 text-sm text-purple-900 whitespace-pre-line">{consignes}</p>}
        {etat.sortie && <div className="rounded-3xl bg-white p-4 shadow space-y-3 text-center">
          <Ban className="w-10 h-10 text-red-600 mx-auto" />
          <p className="font-black text-[#0B1E45]">Vous avez quitté l'application : le test est terminé.</p>
          <Erreur texte={erreur} />
          <button onClick={() => envoyer(etat.sortie)} disabled={envoi} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Envoyer mes réponses</button>
        </div>}
        {!etat.sortie && !revue && q && <div className="rounded-3xl bg-white p-4 shadow space-y-3">
          {q.partie && <p className="text-xs font-black text-[#0B1E45] bg-purple-50 rounded-lg px-2 py-1 inline-block">{q.partie}</p>}
          <p className="text-xs font-bold text-purple-700">Question {idx + 1} sur {questions.length} · {q.points} point{q.points > 1 ? "s" : ""}</p>
          {q.texte && <p className="text-base font-bold text-[#0B1E45] whitespace-pre-line">{q.texte}</p>}
          {(q.type === "image" || q.image) && (q.image
            ? <button onClick={() => setZoom(q.image)} className="relative block w-full"><img src={q.image} alt="Image du test" className="w-full max-h-80 object-contain rounded-2xl bg-slate-50 border border-slate-200" />
              <span className="absolute bottom-2 right-2 rounded-full bg-white/90 p-1.5 shadow"><ZoomIn className="w-4 h-4 text-slate-700" /></span></button>
            : <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">Image indisponible : prévenez la personne des ressources humaines.</p>)}
          {q.type === "oral"
            ? <QuestionOrale key={q.id} q={q} statut={oraux[q.id]} vueLe={etat.vues?.[q.id] || Date.now()} envoyerOral={envoyerOral} majOral={majOral}
                arretRef={arretRef} setEnregistrement={setEnregistrement} />
            : q.type === "ecrit"
            ? <textarea value={reponses[q.id]?.texte || ""} onChange={(e) => repondre({ texte: e.target.value })} rows={6} placeholder="Écrivez votre réponse ici…" className={`${champ} text-sm`} />
            : <div className="space-y-2">{q.choix.map((c, i) => {
                const pris = reponses[q.id]?.choix === i;
                return (
                  <button key={i} onClick={() => repondre({ choix: i })} className={`w-full flex items-center gap-3 rounded-2xl border-2 p-3 text-left ${pris ? "border-purple-600 bg-purple-50" : "border-slate-200 bg-white hover:border-purple-300"}`}>
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center font-black shrink-0 ${pris ? "bg-gradient-to-br from-purple-700 to-purple-500 text-white" : "bg-slate-100 text-slate-700"}`}>{LETTRES[i]}</span>
                    <span className="text-sm font-semibold text-slate-800 mot-entier">{c}</span>
                  </button>
                );
              })}</div>}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button disabled={idx === 0 || enregistrement} onClick={() => setIdx(idx - 1)} className="py-3 rounded-2xl bg-white border border-slate-300 font-bold text-slate-700 flex items-center justify-center gap-1 disabled:opacity-40"><ChevronLeft className="w-5 h-5" />Précédente</button>
            {idx < questions.length - 1
              ? <button disabled={enregistrement} onClick={() => setIdx(idx + 1)} className="disabled:opacity-40 py-3 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-black flex items-center justify-center gap-1">Suivante<ChevronRight className="w-5 h-5" /></button>
              : <button disabled={enregistrement} onClick={() => setRevue(true)} className="disabled:opacity-40 py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-1">Terminer<ChevronRight className="w-5 h-5" /></button>}
          </div>
        </div>}
        {!etat.sortie && revue && <div className="rounded-3xl bg-white p-4 shadow space-y-3">
          <h2 className="text-[15px] font-black text-[#0B1E45]">Vérifier avant d'envoyer</h2>
          <p className="text-sm text-slate-600">{repondues} question(s) répondue(s) sur {questions.length}. Touchez un numéro pour revenir à la question.</p>
          <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
            {questions.map((x, i) => (
              <button key={x.id} onClick={() => { setIdx(i); setRevue(false); }} className={`h-10 rounded-xl font-black font-chiffres ${estRepondue(x) ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}>{i + 1}</button>
            ))}
          </div>
          {repondues < questions.length && <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">{questions.length - repondues} question(s) sans réponse (en rouge).</p>}
          <Erreur texte={erreur} />
          <button onClick={() => envoyer()} disabled={envoi} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Envoyer mon test
          </button>
          <button onClick={() => setRevue(false)} className="w-full py-2.5 rounded-2xl bg-white border border-slate-300 font-bold text-slate-700">Revenir aux questions</button>
        </div>}
        {!etat.sortie && !revue && erreur && <Erreur texte={erreur} />}
        {reste <= 0 && <p className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">Le temps est fini : vos réponses sont envoyées.</p>}
      </div>
      {zoom && <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-3" onClick={() => setZoom(null)}>
        <img src={zoom} alt="Image agrandie" className="max-w-full max-h-full object-contain" />
        <button aria-label="Fermer" className="absolute top-3 right-3 rounded-full bg-white p-2"><X className="w-5 h-5" /></button>
      </div>}
    </div>
  );
}

/** Essai du micro avant le test : le téléphone demande l'autorisation une fois, avant que le temps commence (v596) */
function EssaiMicro({ ok, onOk }) {
  const [etat, setEtat] = useState(ok ? "ok" : "");
  const [niveau, setNiveau] = useState(0);
  const [entendu, setEntendu] = useState(false);
  if (!peutEnregistrer()) {
    return <p className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800 flex gap-2"><Mic className="w-5 h-5 shrink-0" />Ce téléphone ne peut pas enregistrer la voix pour les questions orales. Prévenez la personne des ressources humaines : elle peut vous faire passer le test sur son téléphone.</p>;
  }
  const essayer = async () => {
    setEtat("essai"); setEntendu(false);
    try { const r = await essaiMicro(setNiveau); setEntendu(r.max >= 12); setEtat("ok"); onOk(true); }
    catch { setEtat("refus"); onOk(false); }
    setNiveau(0);
  };
  return (
    <div className={`rounded-2xl border-2 p-3 space-y-2 ${etat === "ok" ? "border-emerald-300 bg-emerald-50" : etat === "refus" ? "border-red-300 bg-red-50" : "border-dashed border-purple-300 bg-purple-50"}`}>
      <button onClick={essayer} disabled={etat === "essai"} className="w-full flex items-center gap-3 text-left">
        {etat === "essai" ? <Loader2 className="w-6 h-6 animate-spin shrink-0 text-purple-700" /> : <Mic className={`w-6 h-6 shrink-0 ${etat === "ok" ? "text-emerald-700" : etat === "refus" ? "text-red-700" : "text-purple-700"}`} />}
        <span className={`text-sm font-bold ${etat === "ok" ? "text-emerald-800" : etat === "refus" ? "text-red-800" : "text-purple-800"}`}>
          {etat === "essai" ? "Dites votre nom à voix haute…" : etat === "ok" ? (entendu ? "Micro prêt : nous vous entendons" : "Micro autorisé · parlez plus fort pendant les questions orales") : etat === "refus" ? "Micro refusé : autorisez le micro pour ce site, puis touchez ici" : "Autoriser le micro et faire un essai (obligatoire)"}
        </span>
      </button>
      {etat === "essai" && <div className="h-2 rounded-full bg-white overflow-hidden"><div className="h-full bg-purple-600 transition-all" style={{ width: `${niveau}%` }} /></div>}
    </div>
  );
}

/** Question orale : le candidat touche « Je suis prêt », parle, puis « J'ai fini » ; une seule fois (v596) */
function QuestionOrale({ q, statut, vueLe, envoyerOral, majOral, arretRef, setEnregistrement }) {
  const [phase, setPhase] = useState(statut === "envoye" ? "envoye" : statut === "a_envoyer" ? "erreur" : "attente");
  const [niveau, setNiveau] = useState(0);
  const [secs, setSecs] = useState(0);
  const [msg, setMsg] = useState("");
  const ctrl = useRef(null);
  const reflexion = useRef(0);
  const limite = q.dureeOral || 60;
  useEffect(() => { if (statut === "envoye") setPhase("envoye"); }, [statut]);

  const finir = async () => {
    const c = ctrl.current;
    if (!c) return;
    ctrl.current = null; arretRef.current = null; setEnregistrement(false); setPhase("envoi");
    try {
      const { blob, mime, niveaux } = await c.arreter();
      const d = { b64: await enBase64(blob), mime, niveaux, reflexion: reflexion.current, envoi: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` };
      ORAUX_A_ENVOYER.set(q.id, d);
      majOral(q.id, "a_envoyer");
      await envoyerOral(q.id, d);
      setPhase("envoye");
    } catch (e) { setMsg(messageErreur(e)); setPhase("erreur"); }
  };
  const commencer = async () => {
    setMsg("");
    try {
      reflexion.current = Math.max(0, Date.now() - vueLe);
      ctrl.current = await demarrer((n, k) => { setNiveau(n); setSecs(Math.floor(k / 10)); });
      arretRef.current = finir;
      setSecs(0); setPhase("enregistre"); setEnregistrement(true);
    } catch { setPhase("micro"); }
  };
  useEffect(() => { if (phase === "enregistre" && secs >= limite) finir(); }, [secs]); // eslint-disable-line react-hooks/exhaustive-deps
  const renvoyer = async () => {
    const d = ORAUX_A_ENVOYER.get(q.id);
    if (!d) { setMsg("L'enregistrement n'est plus sur ce téléphone. Continuez le test."); return; }
    setPhase("envoi"); setMsg("");
    try { await envoyerOral(q.id, d); setPhase("envoye"); } catch (e) { setMsg(messageErreur(e)); setPhase("erreur"); }
  };
  const reste = Math.max(0, limite - secs);
  return (
    <div className="space-y-2">
      {phase === "attente" && <>
        <p className="rounded-xl bg-purple-50 border border-purple-200 p-3 text-sm text-purple-900 flex gap-2"><Mic className="w-4 h-4 shrink-0 mt-0.5" /><span>Répondez à voix haute. Vous avez {limite} secondes, <b>une seule fois</b>. Lisez bien la question, puis touchez le bouton quand vous êtes prêt.</span></p>
        <button onClick={commencer} className="w-full py-4 rounded-2xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black flex items-center justify-center gap-2 shadow"><Mic className="w-5 h-5" />Je suis prêt : enregistrer ma réponse</button>
      </>}
      {phase === "enregistre" && <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 space-y-3">
        <p className="flex items-center gap-2 font-black text-red-700"><span className="w-3 h-3 rounded-full bg-red-600 animate-pulse" />Enregistrement en cours · parlez maintenant</p>
        <div className="h-3 rounded-full bg-white overflow-hidden"><div className="h-full bg-gradient-to-r from-emerald-500 to-red-500 transition-all" style={{ width: `${niveau}%` }} /></div>
        <p className="text-center font-chiffres font-black text-3xl text-[#0B1E45]">{String(Math.floor(reste / 60)).padStart(2, "0")}:{String(reste % 60).padStart(2, "0")}</p>
        <button disabled={secs < 2} onClick={finir} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#0B1E45] to-ls-blue-700 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300"><Square className="w-5 h-5" />J'ai fini</button>
      </div>}
      {phase === "envoi" && <p className="rounded-2xl bg-sky-50 border border-sky-200 p-3 text-sm font-bold text-sky-800 flex items-center gap-2"><Loader2 className="w-5 h-5 animate-spin" />Envoi de votre réponse…</p>}
      {phase === "envoye" && <p className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-sm font-bold text-emerald-800 flex items-center gap-2"><CheckCircle2 className="w-5 h-5" />Réponse orale enregistrée. Passez à la question suivante.</p>}
      {phase === "erreur" && <div className="space-y-2">
        <Erreur texte={`${msg || "Votre réponse n'est pas encore arrivée."} Elle est gardée sur ce téléphone.`} />
        <button onClick={renvoyer} className="w-full py-3 rounded-2xl bg-white border-2 border-purple-200 text-purple-800 font-bold flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Réessayer l'envoi</button>
      </div>}
      {phase === "micro" && <div className="space-y-2">
        <Erreur texte="Le micro ne répond pas. Vérifiez qu'il n'est pas utilisé par une autre application, puis réessayez." />
        <button onClick={() => setPhase("attente")} className="w-full py-3 rounded-2xl bg-white border-2 border-purple-200 text-purple-800 font-bold flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Réessayer</button>
      </div>}
    </div>
  );
}
