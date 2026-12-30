// =============================================================
// Recrutement > Tests en ligne (v594, Mme SOULAMA, 27/12/2026) : la RH prépare les tests (QCM, tests visuels avec image,
// réponses écrites), ouvre une séance (code à 6 chiffres donné au candidat), voit les résultats avec la photo et la
// position du candidat, note les réponses écrites. La note sur 100 va dans la fiche du candidat.
// v596 : questions orales (le candidat répond à voix haute) : la RH écoute, voit les hésitations mesurées et note.
// Commandes : functions/rh-tests-en-ligne.js.
// =============================================================
import React, { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Plus, KeyRound, ClipboardCheck, ListChecks, Image as ImageIcon, PenLine, Trash2, ArrowUp, ArrowDown, Check, X, MapPin, Clock, RefreshCw, Smartphone, AlertTriangle, Inbox, ChevronRight, Lock, Mic, Sparkles, Download, Shuffle, BookOpen, ShieldAlert, BarChart3, Copy, MessageCircle } from "lucide-react";
import Select from "../Select";
import { Carte, Champ, Fenetre, classeChamp, classeSaisie } from "../caisse/ui";
import { GrilleOnglets, ChoixBoutons } from "../hse/habillageHse";
import { BoutonRetour, ChargementZone } from "../habillage";
import { confirmer } from "../Dialogues";
import { appeler, messageErreur } from "../session";
import { envoyerImageTest } from "./rh-service";
import { cniMasquee } from "../../functions/shared/rh/recrutement.js";
import { lienCarte, totalPoints, noteeParRh, FLUIDITE, texteFluidite, DUREE_ORAL_DEFAUT, resultatsParPartie, eliminatoiresFausses } from "../../functions/shared/rh/tests-en-ligne.js";

const TestCandidat = lazy(() => import("../candidats/TestCandidat"));
const LETTRES = "ABCDEF";
const quand = (t) => (t ? new Date(t).toLocaleString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const heure = (t) => (t ? new Date(t).toLocaleTimeString("fr-FR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" }) : "");
const fmt = (n) => String(n).replace(".", ",");
const couleurNote = (n) => (n == null ? "bg-amber-100 text-amber-900" : n >= 70 ? "bg-emerald-100 text-emerald-800" : n >= 50 ? "bg-sky-100 text-sky-800" : "bg-red-100 text-red-700");
const vide = (texte) => <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />{texte}</div>;

export default function TestsEnLigne({ onToast }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState("resultats");
  const [ouvert, setOuvert] = useState(null); // { sorte: "passage" | "test", id }
  const [fenetre, setFenetre] = useState(null);
  const [surTelephone, setSurTelephone] = useState(false);
  const charger = useCallback(() => appeler("listerTestsEnLigne", {}).then((r) => { setD(r); setErreur(""); }).catch((e) => setErreur(messageErreur(e))), []);
  useEffect(() => { charger(); }, [charger]);

  if (!d) return erreur ? <p className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800">{erreur}</p> : <ChargementZone texte="Lecture des tests en ligne…" />;
  if (surTelephone) {
    return <div className="fixed inset-0 z-[60] overflow-y-auto"><Suspense fallback={<ChargementZone />}><TestCandidat version="Test passé sur le téléphone de la RH" onRetour={() => { setSurTelephone(false); charger(); }} /></Suspense></div>;
  }
  if (ouvert?.sorte === "passage") return <FichePassage id={ouvert.id} onRetour={() => { setOuvert(null); charger(); }} onToast={onToast} />;
  if (ouvert?.sorte === "test") return <EditeurTest test={d.tests.find((t) => t.id === ouvert.id)} types={d.types} onRetour={() => { setOuvert(null); charger(); }} onToast={onToast} />;

  const actives = d.seances.filter((s) => s.active);
  const aCorriger = d.passages.filter((p) => p.statut === "envoye");
  return (
    <div className="space-y-3">
      <GenerateurCode tests={d.tests} postes={d.postes} onFait={charger} onToast={onToast} />
      <button onClick={() => setSurTelephone(true)} className="w-full py-3 rounded-2xl bg-white border-2 border-purple-200 text-purple-800 font-bold flex items-center justify-center gap-2">
        <Smartphone className="w-4 h-4" /> Faire passer le test sur ce téléphone
      </button>
      {actives.length > 0 && <div className="rounded-2xl bg-purple-50 border border-purple-200 p-3 space-y-2">
        <p className="text-xs font-bold text-purple-800">Séances ouvertes : le candidat touche « Je suis candidat » à l'entrée de l'application et tape le code.</p>
        {actives.map((s) => <LigneSeance key={s.id} s={s} onFermer={async () => { await appeler("fermerSeanceTest", { id: s.id }).then(() => onToast?.("Séance fermée.")).catch((e) => onToast?.(messageErreur(e), "err")); charger(); }} />)}
      </div>}
      <GrilleOnglets colonnes={3} actif={vue} onChange={setVue} onglets={[
        { id: "resultats", libelle: `Résultats (${aCorriger.length} à corriger)`, Icone: ClipboardCheck, teinte: "vert" },
        { id: "seances", libelle: `Séances (${actives.length} ouverte${actives.length > 1 ? "s" : ""})`, Icone: KeyRound },
        { id: "tests", libelle: `Tests (${d.tests.length})`, Icone: ListChecks },
      ]} />
      <div className="flex justify-end"><button onClick={charger} className="text-xs font-bold text-ls-blue-700 flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Actualiser</button></div>

      {vue === "resultats" && (d.passages.length ? <div className="space-y-2">{d.passages.map((p) => (
        <button key={p.id} onClick={() => setOuvert({ sorte: "passage", id: p.id })} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3 hover:border-purple-300">
          <span className="w-10 h-10 rounded-full bg-purple-100 text-purple-800 font-black flex items-center justify-center shrink-0">{(p.candidat?.nom || "?").split(" ").slice(0, 2).map((x) => x[0]).join("")}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-[#0B1E45] mot-entier">{p.candidat?.nom}</span>
            <span className="block text-xs text-slate-500 mot-entier">{[p.titre, `CNI ${cniMasquee(p.candidat?.cni)}`, quand(p.debut), p.enRetard ? "envoyé après la fin du temps" : ""].filter(Boolean).join(" · ")}</span>
            {p.sortie && <span className="block text-xs font-bold text-red-700">A quitté l'application pendant le test</span>}
          </span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap ${p.statut === "en_cours" ? "bg-slate-100 text-slate-600" : couleurNote(p.note)}`}>
            {p.statut === "en_cours" ? "En cours" : p.note != null ? `${fmt(p.note)}/100` : `À corriger (${p.ecritsANoter})`}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      ))}</div> : vide("Aucun test passé pour l'instant : ouvrez une séance et donnez le code au candidat."))}

      {vue === "seances" && (d.seances.length ? <div className="space-y-2">{d.seances.map((s) => <LigneSeance key={s.id} s={s} />)}</div> : vide("Aucune séance : « Ouvrir une séance »."))}

      {vue === "tests" && <>
        {d.modeles?.length > 0 && <Modeles modeles={d.modeles} onOuvrir={(id) => setOuvert({ sorte: "test", id })} onSeance={(id) => setFenetre({ sorte: "seance", testId: id })} onFait={charger} onToast={onToast} />}
        <button onClick={() => setOuvert({ sorte: "test", id: null })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold flex items-center justify-center gap-2 shadow"><Plus className="w-4 h-4" /> Créer un test</button>
        {d.tests.length ? <div className="space-y-2">{d.tests.map((t) => (
          <button key={t.id} onClick={() => setOuvert({ sorte: "test", id: t.id })} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3 hover:border-purple-300">
            <span className="w-10 h-10 rounded-2xl bg-orange-100 text-ls-orange-600 flex items-center justify-center shrink-0"><ListChecks className="w-5 h-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-bold text-[#0B1E45] mot-entier">{t.titre}</span>
              <span className="block text-xs text-slate-500">{t.questions.length} questions · {t.total} points · {t.dureeMin} min</span></span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ))}</div> : vide("Aucun test : « Créer un test » (QCM, test visuel avec image, réponse écrite).")}
      </>}
      {fenetre?.sorte === "seance" && <FenetreSeance tests={d.tests} postes={d.postes} testDepart={fenetre.testId} onClose={() => setFenetre(null)} onFait={charger} onToast={onToast} />}
    </div>
  );
}

/** v606 : modèles de tests prêts à l'emploi (questions, images et corrigés préparés ; la RH installe puis peut modifier) */
function Modeles({ modeles, onOuvrir, onSeance, onFait, onToast }) {
  const [occupe, setOccupe] = useState("");
  const installer = async (m) => {
    setOccupe(m.id);
    try {
      const r = await appeler("installerModeleTestRH", { modele: m.id });
      onToast?.(r.deja ? "Ce test est déjà installé : vous pouvez l'ouvrir." : `Test « ${m.titre} » installé : ouvrez une séance pour le faire passer.`);
      await onFait();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setOccupe("");
  };
  return (
    <Carte titre="Tests prêts à l'emploi" Icone={Sparkles}>
      <div className="space-y-2">
        {modeles.map((m) => (
          <div key={m.id} className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3 space-y-2">
            <p className="font-bold text-[#0B1E45] mot-entier">{m.titre}</p>
            <p className="text-xs text-slate-600">{m.description}</p>
            <p className="text-xs font-bold text-purple-800">{m.nbQuestions} questions · {m.total} points · {m.dureeMin} min</p>
            {m.installe
              ? <>
                <p className="text-xs font-bold text-emerald-700 flex items-center gap-1"><Check className="w-3.5 h-3.5" />Prêt : déjà dans vos tests, rien à installer.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button onClick={() => onSeance(m.installe)} className="py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-purple-500 text-white text-sm font-bold flex items-center justify-center gap-2"><KeyRound className="w-4 h-4" />Ouvrir une séance avec ce test</button>
                  <button onClick={() => onOuvrir(m.installe)} className="py-2.5 rounded-xl bg-white border-2 border-purple-200 text-purple-800 text-sm font-bold flex items-center justify-center gap-2"><PenLine className="w-4 h-4" />Voir ou modifier le test</button>
                </div>
              </>
              : <button disabled={!!occupe} onClick={() => installer(m)} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-purple-500 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
                <Download className="w-4 h-4" />{occupe === m.id ? "Installation…" : "Remettre ce test (il avait été retiré)"}</button>}
          </div>
        ))}
      </div>
    </Carte>
  );
}

const DUREES_CODE = [["soir", "Jusqu'à ce soir"], ["2", "2 heures"], ["24", "24 heures"], ["72", "3 jours"]];
const ADRESSE_APPLI = "https://ls-maintenance-firebase.vercel.app";
/** v609 : message prêt à envoyer au candidat (WhatsApp, SMS, e-mail) */
export function messageCode(code, titre) {
  const fin = code.expire ? new Date(code.expire) : null;
  const valable = fin ? `Code valable jusqu'au ${fin.toLocaleDateString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit" })} à ${heure(code.expire)}.` : "";
  return [
    "Bonjour,",
    `Voici votre code pour le test en ligne de LS Logistic & Transport${titre ? ` (${titre})` : ""} : ${code.code}`,
    `1. Ouvrez ${ADRESSE_APPLI} sur votre téléphone.`,
    "2. Touchez « Je suis candidat (je viens postuler) » et tapez le code.",
    "3. Mettez le téléphone en silencieux : sortir de l'application termine le test.",
    valable,
  ].filter(Boolean).join("\n");
}
function PartageCode({ code, titre, onToast }) {
  const texte = messageCode(code, titre || code.titre);
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); onToast?.("Message copié : collez-le dans WhatsApp ou un SMS."); }
    catch { onToast?.("Copie impossible sur ce téléphone : recopiez le code à la main.", "err"); }
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button onClick={copier} className="py-2.5 rounded-xl bg-white border-2 border-purple-200 text-purple-800 text-sm font-bold flex items-center justify-center gap-2"><Copy className="w-4 h-4" />Copier le message</button>
      <a href={`https://wa.me/?text=${encodeURIComponent(texte)}`} target="_blank" rel="noreferrer" className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2"><MessageCircle className="w-4 h-4" />Envoyer par WhatsApp</a>
    </div>
  );
}

/** v609 (Mme SOULAMA, 29/12/2026 : « prévoir dans le module RH le générateur de code ») : en tête de l'onglet, choisir le test,
 *  la durée, générer le code, le partager. Même commande que la fenêtre « Ouvrir une séance ». */
function GenerateurCode({ tests, postes, onFait, onToast }) {
  const [testId, setTestId] = useState("");
  const [posteId, setPosteId] = useState("");
  const [duree, setDuree] = useState("soir");
  const [code, setCode] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const choisi = tests.find((t) => t.id === testId) || null;
  const generer = async () => {
    setOccupe(true);
    try { const r = await appeler("ouvrirSeanceTest", { testId, posteId, heures: duree === "soir" ? null : Number(duree) }); setCode({ ...r, titre: choisi?.titre }); onFait?.(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setOccupe(false);
  };
  return (
    <Carte titre="Générateur de code" Icone={KeyRound}>
      {code ? <div className="space-y-3">
        <div className="rounded-2xl bg-gradient-to-br from-purple-700 to-purple-500 text-white p-4 text-center">
          <p className="text-xs font-bold opacity-90 mot-entier">{code.titre}</p>
          <p className="font-chiffres font-black text-5xl tracking-[0.25em] py-2">{code.code}</p>
          <p className="text-xs opacity-90">Valable jusqu'à {heure(code.expire)}{new Date(code.expire).toISOString().slice(0, 10) !== new Date().toISOString().slice(0, 10) ? ` le ${quand(code.expire).slice(0, 5)}` : ""}</p>
        </div>
        <p className="text-xs text-slate-600">Donnez ce code au candidat : il ouvre l'application, touche « Je suis candidat (je viens postuler) » et le tape. Un même code sert à plusieurs candidats.</p>
        <PartageCode code={code} onToast={onToast} />
        <button onClick={() => { setCode(null); setTestId(""); }} className="w-full py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-bold flex items-center justify-center gap-2"><Plus className="w-4 h-4" />Générer un autre code</button>
      </div> : <div className="space-y-3">
        <p className="text-xs font-bold text-[#0B1E45]">1. Choisissez le test</p>
        {tests.length ? <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {tests.map((t) => (
            <button key={t.id} onClick={() => setTestId(t.id)} className={`text-left rounded-2xl border-2 p-3 flex items-start gap-2 ${testId === t.id ? "border-purple-600 bg-purple-50" : "border-slate-200 bg-white hover:border-purple-300"}`}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${testId === t.id ? "bg-purple-600 text-white" : "bg-purple-100 text-purple-700"}`}>{testId === t.id ? <Check className="w-4 h-4" /> : <ListChecks className="w-4 h-4" />}</span>
              <span className="min-w-0"><span className="block text-sm font-bold text-[#0B1E45] mot-entier">{t.titre}</span>
                <span className="block text-[11px] text-slate-500">{t.questions.length} questions · {t.total} pts · {t.dureeMin} min</span></span>
            </button>
          ))}
        </div> : vide("Aucun test pour l'instant : onglet « Tests » ci-dessous.")}
        <p className="text-xs font-bold text-[#0B1E45]">2. Le code reste valable</p>
        <ChoixBoutons value={duree} onChange={setDuree} couleur="bleu" colonnes={2} options={DUREES_CODE} />
        {postes?.length > 0 && <Champ label="Poste visé (facultatif)"><Select value={posteId} onChange={(e) => setPosteId(e.target.value)} recherche>
          <option value="">— Aucun poste précis —</option>{postes.map((p) => <option key={p.id} value={p.id}>{`${p.intitule}${p.site ? ` — ${p.site}` : ""}`}</option>)}</Select></Champ>}
        <button disabled={!testId || occupe} onClick={generer} className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          <KeyRound className="w-4 h-4" />{occupe ? "Création du code…" : "3. Générer le code"}</button>
      </div>}
    </Carte>
  );
}

function LigneSeance({ s, onFermer }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center gap-3">
      <span className={`rounded-xl px-3 py-2 font-chiffres font-black text-xl tracking-widest ${s.active ? "bg-gradient-to-br from-purple-700 to-purple-500 text-white" : "bg-slate-100 text-slate-400 line-through"}`}>{s.code}</span>
      <span className="min-w-0 flex-1 text-xs text-slate-600">
        <span className="block font-bold text-[#0B1E45] text-sm mot-entier">{s.titre}</span>
        {[s.poste, `${s.passages || 0} candidat(s)`, s.active ? `jusqu'à ${heure(s.expire)}${new Date(s.expire).toISOString().slice(0, 10) !== new Date().toISOString().slice(0, 10) ? ` le ${quand(s.expire).slice(0, 5)}` : ""}` : `ouverte le ${quand(s.at)}`].filter(Boolean).join(" · ")}
      </span>
      {onFermer && s.active && <button onClick={onFermer} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 flex items-center gap-1"><Lock className="w-3.5 h-3.5" />Fermer</button>}
    </div>
  );
}

function FenetreSeance({ tests, postes, testDepart, onClose, onFait, onToast }) {
  const [testId, setTestId] = useState(tests.find((t) => t.id === testDepart)?.id || tests[0]?.id || "");
  const [posteId, setPosteId] = useState("");
  const [duree, setDuree] = useState("soir");
  const [code, setCode] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const ouvrir = async () => {
    setOccupe(true);
    try { const r = await appeler("ouvrirSeanceTest", { testId, posteId, heures: duree === "soir" ? null : Number(duree) }); setCode(r); onFait(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setOccupe(false);
  };
  if (code) {
    return (
      <Fenetre titre="Code à donner au candidat" Icone={KeyRound} onClose={onClose}>
        <p className="text-center font-chiffres font-black text-5xl tracking-[0.25em] text-purple-800 py-3">{code.code}</p>
        <p className="text-sm text-slate-600 text-center">Valable jusqu'à {heure(code.expire)}{duree !== "soir" && Number(duree) >= 24 ? ` le ${quand(code.expire).slice(0, 5)}` : ""}. Le candidat ouvre l'application, touche « Je suis candidat (je viens postuler) » et tape ce code.</p>
        <PartageCode code={code} titre={tests.find((t) => t.id === testId)?.titre} onToast={onToast} />
        <button onClick={onClose} className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold">Compris</button>
      </Fenetre>
    );
  }
  return (
    <Fenetre titre="Ouvrir une séance de test" Icone={KeyRound} onClose={onClose}>
      <Champ label="Test à passer"><Select value={testId} onChange={(e) => setTestId(e.target.value)}>{tests.map((t) => <option key={t.id} value={t.id}>{t.titre}</option>)}</Select></Champ>
      <Champ label="Poste visé (facultatif)"><Select value={posteId} onChange={(e) => setPosteId(e.target.value)} recherche>
        <option value="">— Aucun poste précis —</option>{postes.map((p) => <option key={p.id} value={p.id}>{`${p.intitule}${p.site ? ` — ${p.site}` : ""}`}</option>)}</Select></Champ>
      <p className="text-xs font-bold text-[#0B1E45]">Le code reste valable</p>
      <ChoixBoutons value={duree} onChange={setDuree} couleur="bleu" colonnes={2} options={DUREES_CODE} />
      <button disabled={!testId || occupe} onClick={ouvrir} className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-700 to-purple-500 text-white font-bold flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300"><KeyRound className="w-4 h-4" />Créer le code</button>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Résultat d'un candidat
function FichePassage({ id, onRetour, onToast }) {
  const [r, setR] = useState(null);
  const [notes, setNotes] = useState({});
  const [commentaire, setCommentaire] = useState("");
  const [occupe, setOccupe] = useState(false);
  const charger = useCallback(() => appeler("passageTestEnLigne", { id }).then((x) => {
    setR(x); setNotes(Object.fromEntries(Object.entries(x.passage.ecrits || {}).map(([k, v]) => [k, String(v).replace(".", ",")]))); setCommentaire(x.passage.commentaire || "");
  }).catch((e) => onToast?.(messageErreur(e), "err")), [id, onToast]);
  useEffect(() => { charger(); }, [charger]);
  if (!r) return <ChargementZone texte="Lecture du test…" />;
  const p = r.passage;
  const qs = p.questions || [];
  const duree = p.fin ? Math.round((p.fin - p.debut) / 60000) : null;
  const parties = resultatsParPartie(qs, p.auto, p.ecrits || {});
  const elim = p.statut === "en_cours" ? [] : eliminatoiresFausses(qs, p.auto);
  const enregistrer = async () => {
    setOccupe(true);
    try { const x = await appeler("corrigerPassageTest", { id, notes, commentaire }); onToast?.(x.note != null ? `Note : ${fmt(x.note)}/100, ajoutée à la fiche du candidat.` : "Correction enregistrée."); await charger(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setOccupe(false);
  };
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Tests en ligne</BoutonRetour>
      <div className="rounded-3xl bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 text-white p-4 flex gap-4 items-center">
        {r.photo ? <a href={r.photo} target="_blank" rel="noreferrer"><img src={r.photo} alt="Photo du candidat" className="w-24 h-24 rounded-2xl object-cover border-2 border-white/40" /></a>
          : <span className="w-24 h-24 rounded-2xl bg-white/10 flex items-center justify-center text-xs text-white/70 text-center p-2">Photo indisponible</span>}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-lg font-black leading-tight mot-entier">{p.candidat?.nom}</p>
          <p className="text-xs text-white/80">{p.titre}{p.poste ? ` · ${p.poste}` : ""}</p>
          <p className="text-xs text-white/80">CNI {p.candidat?.cni} · Tél. {p.candidat?.telephone}</p>
          <span className={`inline-block rounded-full px-3 py-1 text-sm font-black ${p.statut === "en_cours" ? "bg-white/15" : couleurNote(p.note)}`}>
            {p.statut === "en_cours" ? "Test en cours" : p.note != null ? `${fmt(p.note)}/100` : "Réponses à noter"}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <Info Icone={Clock} titre="Commencé" valeur={quand(p.debut)} />
        <Info Icone={Clock} titre="Durée" valeur={duree != null ? `${duree} min / ${p.dureeMin}` : "—"} alerte={p.enRetard} />
        <Info Icone={Check} titre="QCM et visuels" valeur={p.auto ? `${fmt(p.auto.points)}/${p.auto.max} pts` : "—"} />
        <a href={lienCarte(p.gps)} target="_blank" rel="noreferrer" className="rounded-2xl bg-white border border-slate-200 p-2"><MapPin className="w-4 h-4 mx-auto text-ls-blue-700" /><p className="text-[11px] text-slate-500">Position</p><p className="text-xs font-bold text-ls-blue-700 underline">Voir sur la carte{p.gps?.precision ? ` (± ${p.gps.precision} m)` : ""}</p></a>
      </div>
      {p.sortie && <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Test terminé à {heure(p.sortie.at)} : {String(p.sortie.libelle || "a quitté l'application").toLowerCase()}. Seules les réponses données avant sont comptées.</p>}
      {p.enRetard && <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Test envoyé après la fin du temps.</p>}
      {elim.length > 0 && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 space-y-1">
        <p className="font-black flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 shrink-0" />{elim.length} question{elim.length > 1 ? "s" : ""} éliminatoire{elim.length > 1 ? "s" : ""} fausse{elim.length > 1 ? "s" : ""} (sécurité ou honnêteté)</p>
        {elim.map((q) => <p key={q.id} className="text-xs">• Question {qs.indexOf(q) + 1} : {q.texte.split("\n").at(-1)}</p>)}
        <p className="text-xs">À aborder en entretien avant toute décision, même avec une bonne note.</p>
      </div>}
      {parties.length > 1 && p.statut !== "en_cours" && <Carte titre="Résultat par partie" Icone={BarChart3}>
        <div className="space-y-2">{parties.map((x) => (
          <div key={x.partie}>
            <div className="flex items-center justify-between gap-2 text-sm"><span className="font-bold text-[#0B1E45] mot-entier">{x.partie}</span>
              <span className="font-chiffres font-black text-slate-700 whitespace-nowrap">{fmt(x.points)}/{x.max}{x.aNoter ? ` · ${x.aNoter} à noter` : ""}</span></div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${x.pourcent >= 70 ? "bg-emerald-500" : x.pourcent >= 50 ? "bg-sky-500" : "bg-red-500"}`} style={{ width: `${x.pourcent}%` }} /></div>
          </div>
        ))}</div>
      </Carte>}
      {r.guideRh && <Carte titre="Guide de décision (RH seulement)" Icone={BookOpen}><p className="text-sm text-slate-700 whitespace-pre-line">{r.guideRh}</p></Carte>}
      <Carte titre={`Réponses (${qs.length} questions, ${totalPoints(qs)} points)`} Icone={ListChecks}>
        <div className="space-y-3">
          {qs.map((q, i) => {
            const rep = p.reponses?.[q.id];
            const juste = p.auto?.detail?.[q.id];
            return (
              <div key={q.id} className={`rounded-2xl border p-3 space-y-2 ${noteeParRh(q) ? "border-purple-200 bg-purple-50/40" : juste ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50/40"}`}>
                {q.partie && (i === 0 || qs[i - 1].partie !== q.partie) && <p className="text-xs font-black text-purple-800">{q.partie}</p>}
                <p className="text-xs font-bold text-slate-500">Question {i + 1} · {q.points} pt{q.points > 1 ? "s" : ""}{q.type === "oral" ? " · orale" : ""}{!noteeParRh(q) && p.statut !== "en_cours" ? (juste ? " · juste" : " · fausse") : ""}{q.eliminatoire ? " · éliminatoire" : ""}</p>
                {q.texte && <p className="text-sm font-bold text-[#0B1E45] whitespace-pre-line">{q.texte}</p>}
                {q.image && r.images?.[q.id] && <img src={r.images[q.id]} alt="" className="max-h-40 rounded-xl border border-slate-200" />}
                {noteeParRh(q) ? <>
                  {q.type === "oral" ? <ReponseOrale o={p.oraux?.[q.id]} url={r.audios?.[q.id]} />
                    : <p className="text-sm whitespace-pre-line rounded-xl bg-white border border-slate-200 p-2 min-h-[2.5rem]">{rep?.texte || <span className="text-slate-400">Pas de réponse</span>}</p>}
                  {q.corrige && <details className="rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-xs text-emerald-900"><summary className="font-bold cursor-pointer">Corrigé et barème</summary><p className="mt-1 whitespace-pre-line">{q.corrige}</p></details>}
                  {p.statut !== "en_cours" && <label className="flex items-center gap-2 text-sm"><span className="font-bold text-[#0B1E45] whitespace-nowrap">Points :</span>
                    <input inputMode="decimal" value={notes[q.id] ?? ""} onChange={(e) => setNotes({ ...notes, [q.id]: e.target.value })} className={`${classeSaisie} w-20 shrink-0 text-center`} placeholder="—" />
                    <span className="text-slate-500">sur {q.points}</span></label>}
                </> : <div className="space-y-1">{q.choix.map((c, k) => {
                  const choisi = rep?.choix === k, bonne = q.bonne === k;
                  return (
                    <p key={k} className={`flex items-center gap-2 text-sm rounded-xl px-2 py-1.5 ${bonne ? "bg-emerald-100 text-emerald-900 font-bold" : choisi ? "bg-red-100 text-red-800" : "text-slate-600"}`}>
                      <span className="w-6 h-6 rounded-full bg-white/70 flex items-center justify-center text-xs font-black shrink-0">{LETTRES[k]}</span>
                      <span className="flex-1 mot-entier">{c}</span>
                      {bonne && <Check className="w-4 h-4" />}{choisi && !bonne && <X className="w-4 h-4" />}
                      {choisi && <span className="text-[10px] font-bold">choix du candidat</span>}
                    </p>
                  );
                })}{rep?.choix == null && p.statut !== "en_cours" && <p className="text-xs text-red-700">Pas de réponse</p>}</div>}
              </div>
            );
          })}
        </div>
      </Carte>
      {p.statut !== "en_cours" && <Carte titre="Correction" Icone={PenLine}>
        <Champ label="Commentaire (facultatif)"><textarea value={commentaire} onChange={(e) => setCommentaire(e.target.value)} rows={2} className={classeChamp} /></Champ>
        <button disabled={occupe} onClick={enregistrer} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300"><Check className="w-4 h-4" />Enregistrer la correction</button>
        <p className="text-xs text-slate-500">Quand toutes les réponses écrites et orales sont notées, la note sur 100 est ajoutée à la fiche du candidat (onglet Candidats).</p>
      </Carte>}
    </div>
  );
}
const COULEURS_FLUIDITE = { vert: "bg-emerald-100 text-emerald-800 border-emerald-200", orange: "bg-amber-100 text-amber-900 border-amber-200", rouge: "bg-red-100 text-red-800 border-red-200", gris: "bg-slate-100 text-slate-700 border-slate-200" };
function ReponseOrale({ o, url }) {
  if (!o) return <p className="text-sm rounded-xl bg-white border border-slate-200 p-2 text-slate-400">Pas de réponse orale</p>;
  const f = FLUIDITE[o.mesures?.niveau] || FLUIDITE.rien;
  return (
    <div className="space-y-2">
      {url ? <audio controls preload="metadata" src={url} className="w-full" /> : <p className="text-xs text-amber-800">Enregistrement indisponible pour l'instant : actualisez.</p>}
      <div className={`rounded-xl border p-2 space-y-1 ${COULEURS_FLUIDITE[f.couleur]}`}>
        <p className="text-sm font-black flex items-center gap-1.5"><Mic className="w-4 h-4" />{f.libelle}</p>
        <p className="text-xs">{texteFluidite(o.mesures)}</p>
        <p className="text-[11px] opacity-80">Mesuré d'après le volume du micro : c'est une indication. Écoutez avant de noter.{o.tardif ? " Arrivée juste après la fin du test." : ""}</p>
      </div>
    </div>
  );
}
const Info = ({ Icone, titre, valeur, alerte }) => (
  <div className={`rounded-2xl border p-2 ${alerte ? "bg-amber-50 border-amber-200" : "bg-white border-slate-200"}`}><Icone className="w-4 h-4 mx-auto text-ls-blue-700" /><p className="text-[11px] text-slate-500">{titre}</p><p className="text-xs font-bold text-[#0B1E45] font-chiffres">{valeur}</p></div>
);

// ---------------------------------------------------------------- Préparer un test
const nouvelleQuestion = (type) => ({ id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, type, texte: "", choix: noteeParRh({ type }) ? [] : ["", ""], bonne: null, image: null,
  points: noteeParRh({ type }) ? 5 : 1, ...(type === "oral" ? { dureeOral: DUREE_ORAL_DEFAUT } : {}) });

function EditeurTest({ test, types, onRetour, onToast }) {
  const [t, setT] = useState(() => test ? JSON.parse(JSON.stringify(test)) : { titre: "", consignes: "Lisez bien chaque question. Une seule réponse par question à choix. Le test est minuté.", dureeMin: 30, questions: [nouvelleQuestion("qcm")] });
  const [apercus, setApercus] = useState({});
  const [occupe, setOccupe] = useState(false);
  const [envoiImage, setEnvoiImage] = useState("");
  useEffect(() => { if (test?.id) appeler("imagesTestEnLigne", { id: test.id }).then((r) => setApercus(r.images || {})).catch(() => {}); }, [test?.id]);
  const majQ = (i, m) => setT((x) => ({ ...x, questions: x.questions.map((q, k) => (k === i ? { ...q, ...m } : q)) }));
  const deplacer = (i, d) => setT((x) => { const l = [...x.questions]; const [q] = l.splice(i, 1); l.splice(i + d, 0, q); return { ...x, questions: l }; });
  const image = async (i, e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setEnvoiImage(t.questions[i].id);
    try { const r = await envoyerImageTest(f); setApercus((a) => ({ ...a, [r.path]: r.apercu })); majQ(i, { image: { path: r.path } }); }
    catch (er) { onToast?.(messageErreur(er), "err"); }
    setEnvoiImage("");
  };
  const enregistrer = async () => {
    setOccupe(true);
    try { await appeler("enregistrerTestEnLigne", { ...t, id: test?.id }); onToast?.("Test enregistré."); onRetour(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setOccupe(false);
  };
  const retirer = async () => {
    if (!(await confirmer(`Retirer le test « ${test.titre} » ? Les résultats déjà passés restent.`, { titre: "Retirer un test", ok: "Retirer", danger: true }))) return;
    try { await appeler("retirerTestEnLigne", { id: test.id }); onToast?.("Test retiré."); onRetour(); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  const ICONES = { qcm: ListChecks, image: ImageIcon, ecrit: PenLine, oral: Mic };
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Tests en ligne</BoutonRetour>
      <Carte titre={test ? "Modifier le test" : "Créer un test"} Icone={ListChecks}>
        <Champ label="Nom du test"><input value={t.titre} onChange={(e) => setT({ ...t, titre: e.target.value })} className={classeChamp} placeholder="Ex. Test chauffeur poids lourd" /></Champ>
        <Champ label="Consignes affichées au candidat"><textarea value={t.consignes} onChange={(e) => setT({ ...t, consignes: e.target.value })} rows={3} className={classeChamp} /></Champ>
        <Champ label="Durée (minutes)"><input inputMode="numeric" value={t.dureeMin} onChange={(e) => setT({ ...t, dureeMin: e.target.value.replace(/\D/g, "").slice(0, 3) })} className={`${classeChamp} w-28`} /></Champ>
        <label className="flex items-start gap-2 rounded-xl border border-slate-200 p-2 text-sm"><input type="checkbox" checked={t.melanger === true} onChange={(e) => setT({ ...t, melanger: e.target.checked })} className="mt-1" />
          <span><span className="font-bold text-[#0B1E45] flex items-center gap-1"><Shuffle className="w-4 h-4" />Mélanger l'ordre des réponses pour chaque candidat</span><span className="text-xs text-slate-500">Deux candidats côte à côte n'ont pas la bonne réponse à la même lettre.</span></span></label>
        <Champ label="Guide de décision pour la RH (jamais montré au candidat)"><textarea value={t.guideRh || ""} onChange={(e) => setT({ ...t, guideRh: e.target.value })} rows={3} className={classeChamp} placeholder="Ex. 70/100 et plus : entretien. Une question éliminatoire fausse : à revoir." /></Champ>
        <p className="text-xs text-slate-500">{t.questions.length} questions · {totalPoints(t.questions.map((q) => ({ points: Number(q.points) || 1 })))} points. Les QCM et les tests visuels sont corrigés tout seuls ; les réponses écrites et orales sont notées par la RH.</p>
      </Carte>
      {t.questions.map((q, i) => {
        const I = ICONES[q.type];
        return (
          <div key={q.id} className="rounded-3xl bg-white border border-slate-200 shadow-sm p-4 space-y-2 border-l-4 !border-l-purple-500">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center"><I className="w-4 h-4" /></span>
              <p className="font-black text-[#0B1E45] flex-1">Question {i + 1}</p>
              <button disabled={i === 0} onClick={() => deplacer(i, -1)} aria-label="Monter" className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
              <button disabled={i === t.questions.length - 1} onClick={() => deplacer(i, 1)} aria-label="Descendre" className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
              <button onClick={() => setT({ ...t, questions: t.questions.filter((_, k) => k !== i) })} aria-label="Supprimer" className="p-1.5 rounded-lg border border-red-200 text-red-600"><Trash2 className="w-4 h-4" /></button>
            </div>
            <ChoixBoutons value={q.type} onChange={(v) => majQ(i, { type: v, choix: noteeParRh({ type: v }) ? [] : q.choix.length ? q.choix : ["", ""], bonne: noteeParRh({ type: v }) ? null : q.bonne, ...(v === "oral" && !q.dureeOral ? { dureeOral: DUREE_ORAL_DEFAUT } : {}) })} colonnes={2}
              options={[["qcm", "QCM", ListChecks], ["image", "Test visuel", ImageIcon], ["ecrit", "Réponse écrite", PenLine], ["oral", "Réponse orale", Mic]]} />
            <textarea value={q.texte} onChange={(e) => majQ(i, { texte: e.target.value })} rows={2} className={classeChamp} placeholder={q.type === "image" ? "Ex. Que signifie ce panneau ?" : q.type === "oral" ? "Ex. Présentez-vous et dites ce que vous faites avant de démarrer un camion." : "Écrivez la question…"} />
            {q.type === "oral" && <>
              <p className="text-xs text-slate-600 rounded-xl bg-purple-50 border border-purple-200 p-2 flex gap-1.5"><Mic className="w-4 h-4 shrink-0 text-purple-700" />Le candidat répond à voix haute, une seule fois. L'application mesure ses hésitations (temps avant de parler, pauses) ; vous écoutez et notez.</p>
              <p className="text-xs font-bold text-[#0B1E45]">Temps pour répondre</p>
              <ChoixBoutons value={String(q.dureeOral || DUREE_ORAL_DEFAUT)} onChange={(v) => majQ(i, { dureeOral: Number(v) })} colonnes={4} options={[["30", "30 s"], ["60", "1 min"], ["90", "1 min 30"], ["120", "2 min"]]} />
            </>}
            <input value={q.partie || ""} onChange={(e) => majQ(i, { partie: e.target.value })} className={`${classeChamp} text-xs`} placeholder="Partie (facultatif), ex. Partie A – Connaissances techniques" />
            {<label className="block cursor-pointer">
              <input type="file" accept="image/*" data-galerie className="hidden" onChange={(e) => image(i, e)} />
              {q.image ? <span className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">{apercus[q.image.path] ? <img src={apercus[q.image.path]} alt="" className="h-16 rounded-lg" /> : <ImageIcon className="w-6 h-6 text-slate-400" />}<span className="text-xs font-bold text-ls-blue-700">Changer l'image</span>
                <button type="button" onClick={(e) => { e.preventDefault(); majQ(i, { image: null }); }} className="ml-auto text-xs text-red-600 font-bold">Retirer</button></span>
                : <span className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-sm font-bold ${q.type === "image" ? "border-purple-300 text-purple-800 bg-purple-50" : "border-slate-200 text-slate-500"}`}>
                  <ImageIcon className="w-4 h-4" />{envoiImage === q.id ? "Envoi de l'image…" : q.type === "image" ? "Ajouter l'image (obligatoire)" : "Ajouter une image (facultatif)"}</span>}
            </label>}
            {!noteeParRh(q) && <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#0B1E45]">Réponses proposées (touchez la lettre de la bonne réponse)</p>
              {q.choix.map((c, k) => (
                <div key={k} className="flex items-center gap-2">
                  <button type="button" onClick={() => majQ(i, { bonne: k })} aria-label={`Bonne réponse ${LETTRES[k]}`} className={`w-9 h-9 rounded-full font-black shrink-0 ${q.bonne === k ? "bg-gradient-to-br from-emerald-600 to-emerald-500 text-white" : "bg-slate-100 text-slate-600"}`}>{q.bonne === k ? <Check className="w-4 h-4 mx-auto" /> : LETTRES[k]}</button>
                  <input value={c} onChange={(e) => majQ(i, { choix: q.choix.map((x, j) => (j === k ? e.target.value : x)) })} className={`${classeChamp} flex-1`} placeholder={`Réponse ${LETTRES[k]}`} />
                  {q.choix.length > 2 && <button type="button" onClick={() => majQ(i, { choix: q.choix.filter((_, j) => j !== k), bonne: q.bonne === k ? null : q.bonne > k ? q.bonne - 1 : q.bonne })} aria-label="Retirer la réponse" className="p-1.5 text-slate-400"><X className="w-4 h-4" /></button>}
                </div>
              ))}
              {q.choix.length < 6 && <button type="button" onClick={() => majQ(i, { choix: [...q.choix, ""] })} className="text-xs font-bold text-ls-blue-700 flex items-center gap-1"><Plus className="w-3.5 h-3.5" />Ajouter une réponse</button>}
            </div>}
            {noteeParRh(q) && <textarea value={q.corrige || ""} onChange={(e) => majQ(i, { corrige: e.target.value })} rows={2} className={`${classeChamp} text-xs`} placeholder="Corrigé et barème pour la RH (jamais montré au candidat)" />}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm"><span className="font-bold text-[#0B1E45] whitespace-nowrap">Points :</span>
                <input inputMode="numeric" value={q.points} onChange={(e) => majQ(i, { points: e.target.value.replace(/\D/g, "").slice(0, 2) })} className={`${classeChamp} w-16 text-center`} /></label>
              {!noteeParRh(q) && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={q.eliminatoire === true} onChange={(e) => majQ(i, { eliminatoire: e.target.checked })} className="accent-red-600" />
                <span className="font-bold text-red-700">Éliminatoire</span></label>}
            </div>
          </div>
        );
      })}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[["qcm", "+ QCM", ListChecks], ["image", "+ Test visuel", ImageIcon], ["ecrit", "+ Écrit", PenLine], ["oral", "+ Oral", Mic]].map(([k, l, I]) => (
          <button key={k} onClick={() => setT({ ...t, questions: [...t.questions, nouvelleQuestion(k)] })} className="py-2.5 rounded-2xl bg-white border-2 border-purple-200 text-purple-800 text-sm font-bold flex items-center justify-center gap-1"><I className="w-4 h-4" />{l}</button>
        ))}
      </div>
      <button disabled={occupe || !!envoiImage} onClick={enregistrer} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300"><Check className="w-5 h-5" />Enregistrer le test</button>
      {test && <button onClick={retirer} className="w-full py-2.5 rounded-2xl bg-white border border-red-200 text-red-700 font-bold flex items-center justify-center gap-2"><Trash2 className="w-4 h-4" />Retirer ce test</button>}
    </div>
  );
}
